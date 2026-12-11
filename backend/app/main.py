import asyncio
import hmac
import json
import os
import secrets
import subprocess
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Query
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware
from app.core.config import DATA, ROOT, ORIGIN, PORT, TERMINAL, VERSION, initialize
from app.schemas.requests import Generation, Settings, Favorite, Download, Template
from app.schemas.responses import JobResponse, ModelResponse
from app.services.store import Store
from app.services.jobs import JobManager
from app.services.models import CATALOG, inspect_model, cache_root
from app.services.files import managed, import_image, export_bytes
from app.services.system import system_report

@asynccontextmanager
async def lifespan(app):
    initialize()
    app.state.token = secrets.token_urlsafe(32)
    app.state.store = Store()
    app.state.manager = JobManager(app.state.store)
    await app.state.manager.start()
    yield
    await app.state.manager.stop()
    app.state.store.close()

app = FastAPI(title='FLUX Studio', version=VERSION, lifespan=lifespan, docs_url=None, redoc_url=None, max_body_size=26*1024*1024, telemetry={'tracing':False,'metrics':False,'logs':False,'operation_spans':False,'auto_configure':False})
app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1','localhost'])

@app.middleware('http')
async def local_security(request: Request, call_next):
    origin = request.headers.get('origin')
    if origin and origin != ORIGIN:
        return JSONResponse({'detail':'Недопустимый Origin'},status_code=403)
    if request.headers.get('sec-fetch-site') == 'cross-site':
        return JSONResponse({'detail':'Межсайтовый запрос отклонён'},status_code=403)
    if request.url.path.startswith('/api/') and request.url.path not in ('/api/health','/api/session'):
        token = request.cookies.get('flux_session','')
        if not hmac.compare_digest(token, getattr(request.app.state,'token','invalid')):
            return JSONResponse({'detail':'Откройте приложение, чтобы создать локальную сессию'},status_code=401)
    if request.url.path == '/api/session' and (not request.headers.get('x-flux-studio') or request.method != 'POST'):
        return JSONResponse({'detail':'Недопустимая сессия'},status_code=403)
    if request.method in ('POST','PATCH','DELETE'):
        if request.headers.get('x-flux-studio') != '1':
            return JSONResponse({'detail':'Отсутствует заголовок приложения'},status_code=403)
        try:
            length = int(request.headers.get('content-length','0') or '0')
        except ValueError:
            return JSONResponse({'detail':'Некорректный Content-Length'},status_code=400)
        if length < 0:
            return JSONResponse({'detail':'Некорректный Content-Length'},status_code=400)
        if length > 26*1024*1024:
            return JSONResponse({'detail':'Файл слишком большой'},status_code=413)
    response = await call_next(request)
    response.headers.update({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'Cache-Control':'no-store'})
    return response

@app.exception_handler(ValueError)
async def bad_request(request, error):
    return JSONResponse({'detail':str(error)},status_code=400)

@app.get('/api/health')
def health():
    return {'status':'ok','version':VERSION}

@app.post('/api/session')
def session(request:Request):
    response = JSONResponse({'status':'ok'})
    response.set_cookie('flux_session',request.app.state.token, httponly=True, samesite='strict', max_age=86400)
    return response

@app.get('/api/system')
def system(request:Request):
    return system_report(request.app.state.store) | {'worker_active':request.app.state.manager.process is not None}

@app.get('/api/models',response_model=list[ModelResponse])
def models(request:Request):
    active = request.app.state.manager.active
    job = request.app.state.store.get(active) if active else None
    return [inspect_model(key) | {'active':bool(job and job['payload']['model']==key)} for key in CATALOG]

@app.post('/api/models/download',status_code=202,response_model=JobResponse,response_model_exclude_none=True)
async def download(body:Download,request:Request):
    for job in request.app.state.store.jobs():
        if job['status'] not in TERMINAL and job['payload'].get('operation')=='download' and job['payload']['model']==body.model:
            return job
    return await request.app.state.manager.submit(body.model_dump(), 'download')

@app.post('/api/generate',status_code=202,response_model=JobResponse,response_model_exclude_none=True)
async def generate(body:Generation,request:Request):
    if body.inputs:
        raise ValueError('Для исходных изображений используйте /api/edit')
    return await request.app.state.manager.submit(body.model_dump())

@app.post('/api/edit',status_code=202,response_model=JobResponse,response_model_exclude_none=True)
async def edit(body:Generation,request:Request):
    if not body.inputs:
        raise ValueError('Добавьте исходное изображение')
    return await request.app.state.manager.submit(body.model_dump(),'edit')

@app.get('/api/jobs',response_model=list[JobResponse],response_model_exclude_none=True)
def jobs(request:Request):
    return request.app.state.store.jobs()

def get_job(request,identifier):
    job = request.app.state.store.get(identifier)
    if not job:
        raise HTTPException(404,'Задача не найдена')
    return job

@app.get('/api/jobs/{identifier}',response_model=JobResponse,response_model_exclude_none=True)
def job(identifier:str,request:Request):
    return get_job(request,identifier)

@app.post('/api/jobs/{identifier}/cancel',response_model=JobResponse,response_model_exclude_none=True)
async def cancel(identifier:str,request:Request):
    try:
        return await request.app.state.manager.cancel(identifier)
    except KeyError:
        raise HTTPException(404,'Задача не найдена')

@app.get('/api/jobs/{identifier}/events')
async def events(identifier:str,request:Request):
    get_job(request,identifier)
    async def stream():
        previous = None
        while not await request.is_disconnected():
            current = request.app.state.store.get(identifier)
            if not current:
                break
            encoded = json.dumps(current, ensure_ascii=False)
            if previous != encoded:
                yield 'data: ' + encoded + '\n\n'
                previous = encoded
            else:
                yield ': heartbeat\n\n'
            if current['status'] in TERMINAL:
                break
            await asyncio.sleep(.5)
    return StreamingResponse(stream(),media_type='text/event-stream',headers={'X-Accel-Buffering':'no'})

@app.post('/api/inputs',status_code=201)
async def upload(file:UploadFile=File(...)):
    content = await file.read(25*1024*1024+1)
    await file.close()
    return await asyncio.to_thread(import_image,content)

@app.get('/api/inputs/{identifier}')
def input_file(identifier:str):
    path = managed('inputs',identifier)
    if not path.is_file():
        raise HTTPException(404,'Изображение не найдено')
    return FileResponse(path,media_type='image/png')

@app.get('/api/gallery',response_model=list[JobResponse],response_model_exclude_none=True)
def gallery(request:Request,q:str=Query('',max_length=200),favorite:bool=False,model:Literal['','6bit','8bit']='',resolution:str=Query('',max_length=20),order:Literal['asc','desc']='desc',offset:int=Query(0,ge=0),limit:int=Query(60,ge=1,le=100)):
    return request.app.state.store.gallery(q,favorite,model,resolution,order,offset,limit)

@app.get('/api/gallery/{identifier}',response_model=JobResponse,response_model_exclude_none=True)
def gallery_item(identifier:str,request:Request):
    return get_job(request,identifier)

@app.get('/api/gallery/{identifier}/image')
def image(identifier:str,request:Request,thumbnail:bool=False):
    item = get_job(request,identifier)
    if item['status']!='COMPLETED' or not item['detail'].get('output'):
        raise HTTPException(404,'Результат ещё не создан')
    path = managed('thumbnails' if thumbnail else 'images',identifier)
    if not path.is_file():
        raise HTTPException(404,'Файл не найден')
    return FileResponse(path,media_type='image/png')

@app.get('/api/gallery/{identifier}/export')
def export(identifier:str,request:Request,format:Literal['png','jpeg','webp']='png'):
    image(identifier,request)
    content = export_bytes(managed('images',identifier),format)
    return Response(content,media_type='image/'+format,headers={'Content-Disposition':f'attachment; filename="flux-{identifier}.{format}"'})

@app.post('/api/gallery/{identifier}/edit')
def reuse_input(identifier:str,request:Request):
    image(identifier,request)
    return import_image(managed('images',identifier).read_bytes())

@app.post('/api/gallery/{identifier}/reveal')
def reveal(identifier:str,request:Request):
    image(identifier,request)
    subprocess.run(['/usr/bin/open','-R',str(managed('images',identifier))],check=True)
    return {'status':'ok'}

@app.patch('/api/gallery/{identifier}',response_model=JobResponse,response_model_exclude_none=True)
def favorite(identifier:str,body:Favorite,request:Request):
    get_job(request,identifier)
    request.app.state.store.favorite(identifier,body.favorite)
    return get_job(request,identifier)

@app.delete('/api/gallery/{identifier}')
def delete(identifier:str,request:Request):
    item = get_job(request,identifier)
    if item['status'] not in TERMINAL:
        raise HTTPException(409,'Сначала отмените задачу')
    for folder in ('images','thumbnails'):
        managed(folder,identifier).unlink(missing_ok=True)
    request.app.state.store.delete(identifier)
    return {'status':'deleted'}

@app.get('/api/settings',response_model=Settings)
def settings(request:Request):
    return request.app.state.store.settings()

@app.patch('/api/settings',response_model=Settings)
def save_settings(body:Settings,request:Request):
    if body.width*body.height>2097152:
        raise ValueError('Максимум 2 мегапикселя')
    if body.output_folder:
        folder = Path(body.output_folder).expanduser()
        if not folder.is_absolute() or any(part.startswith('.') for part in folder.parts if part not in ('/','..')) or '..' in folder.parts:
            raise ValueError('Выберите абсолютный путь к обычной папке изображений')
        if folder.is_symlink():
            raise ValueError('Выберите папку без символической ссылки')
    request.app.state.store.save_settings(body)
    return body

@app.get('/api/templates')
def templates(request:Request):
    return request.app.state.store.templates()

@app.post('/api/templates',status_code=201)
def template(body:Template,request:Request):
    identifier=uuid.uuid4().hex
    request.app.state.store.add_template(identifier,body.name,body.prompt)
    return {'id':identifier,**body.model_dump()}

@app.post('/api/logs/open')
def open_logs():
    subprocess.run(['/usr/bin/open',str(DATA/'logs')],check=True)
    return {'status':'ok'}


@app.post('/api/server/stop')
def stop_server(request:Request):
    shutdown = getattr(request.app.state,'shutdown',None)
    if shutdown:
        shutdown()
    return {'status':'stopping'}


@app.post('/api/models/cache/open')
def open_model_cache():
    folder = cache_root()
    if not folder.is_dir():
        raise ValueError('Кеш моделей ещё не создан')
    subprocess.run(['/usr/bin/open',str(folder)],check=True)
    return {'status':'ok'}

@app.delete('/api/history')
def clear_history(request:Request):
    identifiers = request.app.state.store.terminal_ids()
    for identifier in identifiers:
        for folder in ('images','thumbnails'):
            managed(folder,identifier).unlink(missing_ok=True)
        request.app.state.store.delete(identifier)
    return {'deleted':len(identifiers)}

if (ROOT/'frontend/dist').is_dir():
    app.mount('/',StaticFiles(directory=ROOT/'frontend/dist',html=True),name='frontend')
