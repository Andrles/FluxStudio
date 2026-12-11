import asyncio
import json
import os
import secrets
import shutil
import signal
import time
import uuid
from pathlib import Path
from PIL import Image
from app.core.config import DATA, PYTHON, ROOT, TERMINAL, WORKER_COMMAND
from app.services.files import managed, export_bytes
from app.services.models import require_model

class JobManager:
    def __init__(self, store):
        self.store = store
        self.queue = asyncio.Queue(maxsize=32)
        self.process = None
        self.active = None
        self.cancelled = set()
        self.runner = None
        self.stopping = False
    async def start(self):
        for identifier in self.store.interrupted:
            if len(identifier) == 32 and all(c in '0123456789abcdef' for c in identifier):
                folder = DATA/'work'/identifier
                if folder.is_dir() and not folder.is_symlink() and folder.resolve().parent == (DATA/'work').resolve():
                    shutil.rmtree(folder)
        self.runner = asyncio.create_task(self.run())
    async def submit(self, params, operation='generate'):
        if self.queue.full() or self.stopping:
            raise ValueError('Очередь заполнена. Дождитесь завершения задач.')
        if operation != 'download':
            require_model(params['model'])
            if params.get('upsampler'):
                require_model('pup'+params['upsampler'])
            for identifier in params['inputs']:
                if not managed('inputs',identifier).is_file():
                    raise ValueError('Исходное изображение не найдено')
            if params['seed'] is None:
                params['seed'] = secrets.randbits(32)
        params['operation'] = operation
        identifier = uuid.uuid4().hex
        self.store.create(identifier, params)
        self.queue.put_nowait(identifier)
        return self.store.get(identifier)
    async def cancel(self, identifier):
        job = self.store.get(identifier)
        if not job:
            raise KeyError(identifier)
        if job['status'] in TERMINAL:
            return job
        self.cancelled.add(identifier)
        # State is committed only after the owned process has exited and work files are removed.
        process = self.process
        if self.active == identifier and process and process.returncode is None:
            try:
                process.terminate()
            except ProcessLookupError:
                pass
            try:
                await asyncio.wait_for(process.wait(), 5)
            except asyncio.TimeoutError:
                process.kill()
                await process.wait()
        elif self.active != identifier:
            self.store.update(identifier, 'CANCELLED')
        return self.store.get(identifier)
    async def stop(self):
        self.stopping = True
        if self.active:
            await self.cancel(self.active)
        if self.runner:
            self.runner.cancel()
            try:
                await self.runner
            except asyncio.CancelledError:
                pass
        for job in self.store.jobs(100):
            if job['status'] not in TERMINAL:
                self.store.update(job['id'], 'CANCELLED')
    async def run(self):
        while True:
            identifier = await self.queue.get()
            try:
                if identifier not in self.cancelled:
                    await self.execute(identifier)
            finally:
                self.cancelled.discard(identifier)
                self.queue.task_done()
    async def execute(self, identifier):
        self.active = identifier
        work = DATA / 'work' / identifier
        work.mkdir(mode=0o700)
        job = self.store.get(identifier)
        job['work'] = str(work)
        job['inputs'] = [str(managed('inputs', i)) for i in job['payload'].get('inputs', [])]
        (work/'job.json').write_text(json.dumps(job, ensure_ascii=False))
        self.store.update(identifier, 'CHECKING_MODEL', started=time.time())
        try:
            env = dict(os.environ, PYTHONPATH=str(ROOT/'backend'), PYTHONUNBUFFERED='1', HF_HUB_DISABLE_TELEMETRY='1', DO_NOT_TRACK='1', TOKENIZERS_PARALLELISM='false')
            with (DATA/'logs'/'worker.log').open('w') as log:
                self.process = await asyncio.create_subprocess_exec(*WORKER_COMMAND, str(work/'job.json'), cwd=str(ROOT), env=env, stdout=asyncio.subprocess.PIPE, stderr=log, limit=256*1024)
                if identifier in self.cancelled:
                    self.process.terminate()
                async for line in self.process.stdout:
                    try:
                        event = json.loads(line)
                    except ValueError:
                        continue
                    status = event.pop('status', None)
                    if status == 'COMPLETED':
                        continue
                    self.store.update(identifier, status, **event)
                code = await self.process.wait()
            if identifier in self.cancelled:
                self.store.update(identifier, 'CANCELLED')
            elif code or self.store.get(identifier)['status'] == 'FAILED':
                current = self.store.get(identifier)
                self.store.update(identifier, 'FAILED', error=current['detail'].get('error', 'Движок завершился до сохранения результата. Возможно, системе не хватило памяти.'))
            elif job['payload']['operation'] == 'download':
                require_model(job['payload']['model'])
                self.store.update(identifier, 'COMPLETED')
            else:
                record = json.loads((work/'record.json').read_text())
                output = managed('images',identifier)
                thumb = managed('thumbnails',identifier)
                with Image.open(work/'result.png') as image:
                    image.thumbnail((384,384),Image.Resampling.LANCZOS)
                    temp = thumb.with_suffix('.tmp')
                    image.save(temp, format='PNG')
                    os.replace(temp,thumb)
                os.replace(work/'result.png',output)
                detail = dict(record, output=str(output), thumbnail=str(thumb))
                self.store.update(identifier, 'COMPLETED', **detail)
                settings = self.store.settings()
                if settings.output_folder:
                    try:
                        folder = Path(settings.output_folder).expanduser().resolve()
                        folder.mkdir(parents=True, exist_ok=True)
                        destination = folder / f'flux-{identifier}.{settings.export_format}'
                        temp = destination.with_suffix('.tmp')
                        temp.write_bytes(export_bytes(output,settings.export_format))
                        os.replace(temp,destination)
                        self.store.update(identifier, export_path=str(destination))
                    except OSError:
                        self.store.update(identifier, export_error='Автоэкспорт не выполнен. Результат сохранён в галерее.')
        except asyncio.CancelledError:
            if self.process and self.process.returncode is None:
                self.process.kill()
                await self.process.wait()
            self.store.update(identifier, 'CANCELLED')
            raise
        except Exception as exc:
            message = str(exc) if isinstance(exc, ValueError) else f'Не удалось выполнить задачу ({type(exc).__name__}). Проверьте диагностику.'
            self.store.update(identifier, 'FAILED', error=message)
        finally:
            shutil.rmtree(work)
            self.process = None
            self.active = None
