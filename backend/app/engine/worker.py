"""One owned process per operation. MLX is never imported into the HTTP server."""
import contextlib
import json
import os
import sys
import time
from pathlib import Path

def emit(status, **detail):
    sys.__stdout__.write(json.dumps({'status':status, **detail}, ensure_ascii=False) + '\n')
    sys.__stdout__.flush()

def generate(job):
    # Offline is set before any model imports; a missing file cannot trigger a download.
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['TRANSFORMERS_OFFLINE'] = '1'
    import mlx.core as mx
    from PIL import Image
    from flux3_mlx import Flux3Klein
    from app.services.models import require_model
    params = job['payload']
    emit('CHECKING_MODEL')
    model = require_model(params['model'])
    pup = require_model('pup' + params['upsampler']) if params.get('upsampler') else None
    emit('LOADING_MODEL')
    mx.reset_peak_memory()
    started = time.monotonic()
    pipe = Flux3Klein.from_pretrained(model, upsampler=pup, low_memory=params['low_memory'])
    load_s = time.monotonic() - started
    original_encode = pipe.pipeline.encode_prompts
    def encode(prompts):
        emit('ENCODING_PROMPT')
        return original_encode(prompts)
    pipe.pipeline.encode_prompts = encode
    original_decode = pipe.pipeline.vae.decode
    def decode(*args, **kwargs):
        emit('DECODING')
        return original_decode(*args, **kwargs)
    pipe.pipeline.vae.decode = decode
    emit('PREPARING')
    images = []
    for path in job['inputs']:
        with Image.open(path) as im:
            images.append(im.convert('RGB'))
    image, record = pipe(params['prompt'], images=images, width=params['width'], height=params['height'], steps=params['steps'], seed=params['seed'], callback=lambda i,n:emit('GENERATING', step=i, total=n))
    emit('SAVING')
    output = Path(job['work']) / 'result.png'
    image.save(output, format='PNG')
    record.update(load_s=round(load_s,3), duration_s=round(time.monotonic()-started,3), peak_memory_gb=round(mx.get_peak_memory()/1e9,3), model_revision=Path(model).name)
    (Path(job['work']) / 'record.json').write_text(json.dumps(record, ensure_ascii=False))
    emit('SAVING', record=record)

def download(job):
    from huggingface_hub import snapshot_download
    from app.services.models import CATALOG
    emit('DOWNLOADING_MODEL')
    snapshot_download(CATALOG[job['payload']['model']][2], allow_patterns=['*.json','*.safetensors','*.txt','*.model','*.jinja','LICENSE*','NOTICE*'], ignore_patterns=['gallery/*'])
    emit('COMPLETED')

if __name__ == '__main__':
    job = json.loads(Path(sys.argv[1]).read_text())
    try:
        with contextlib.redirect_stdout(sys.stderr):
            (download if job['payload'].get('operation') == 'download' else generate)(job)
    except BaseException as error:
        message = str(error)
        if job['payload'].get('operation') == 'download':
            message = 'Не удалось загрузить модель. Проверьте подключение и разрешение сетевого доступа приложения. Затем нажмите «Продолжить загрузку». Уже полученные файлы сохраняются.'
        elif 'memory' in message.lower() or 'alloc' in message.lower():
            message = 'Недостаточно памяти. Уменьшите разрешение, включите экономию памяти или закройте ресурсоёмкие приложения.'
        elif isinstance(error, (FileNotFoundError, OSError)):
            message = 'Не удалось прочитать модель или сохранить файл. Проверьте раздел «Диагностика» и доступное место.'
        elif not isinstance(error, ValueError):
            message = f'Ошибка движка ({type(error).__name__}). Проверьте комплектность модели и раздел «Диагностика».'
        emit('FAILED', error=message[:700])
        sys.exit(1)
