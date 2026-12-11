import json
import os
import struct
from pathlib import Path

CATALOG = {
    '6bit': ('FLUX 3 Image Klein', '6-bit', 'VisualInference/FLUX-3-Image-Klein-MLX-6bit', 8.4, '16 ГБ с экономией памяти'),
    '8bit': ('FLUX 3 Image Klein', '8-bit', 'VisualInference/FLUX-3-Image-Klein-MLX-8bit', 9.6, '24 ГБ и более'),
    'pup4bit': ('Prompt Upsampler', '4-bit', 'VisualInference/FLUX-3-Image-Klein-pup-MLX-4bit', None, 'Запускается отдельно от основной модели'),
    'pup8bit': ('Prompt Upsampler', '8-bit', 'VisualInference/FLUX-3-Image-Klein-pup-MLX-8bit', None, 'Требует больше памяти, чем 4-bit'),
}

def cache_root():
    if os.environ.get('HF_HUB_CACHE'):
        return Path(os.environ['HF_HUB_CACHE']).expanduser()
    return Path(os.environ.get('HF_HOME', Path.home() / '.cache/huggingface')).expanduser() / 'hub'

def safetensors_complete(path):
    try:
        with path.open('rb') as f:
            header_size = struct.unpack('<Q', f.read(8))[0]
            if header_size > 64 * 1024 * 1024:
                return False
            header = json.loads(f.read(header_size))
        end = max(v['data_offsets'][1] for k, v in header.items() if k != '__metadata__')
        return path.stat().st_size == 8 + header_size + end
    except (OSError, ValueError, KeyError, struct.error):
        return False

def inspect_model(key):
    name, bits, repo, size, memory = CATALOG[key]
    folder = cache_root() / ('models--' + repo.replace('/', '--'))
    snapshots = sorted((folder / 'snapshots').glob('*'), key=lambda p:p.stat().st_mtime, reverse=True) if folder.exists() else []
    root = None
    missing = []
    for snapshot in snapshots:
        required = ['config.json', 'tokenizer.json', 'tokenizer_config.json'] if key.startswith('pup') else ['config.json', 'transformer/config.json', 'transformer/model.safetensors', 'vae/ae.safetensors', 'text_encoder/config.json', 'text_encoder/tokenizer.json', 'text_encoder/tokenizer_config.json']
        absent = [f for f in required if not (snapshot / f).is_file()]
        weight_dir = snapshot if key.startswith('pup') else snapshot / 'text_encoder'
        weights = list(weight_dir.glob('*.safetensors'))
        if not weights or not all(safetensors_complete(p) for p in weights):
            absent.append('веса текстовой модели')
        index = weight_dir / 'model.safetensors.index.json'
        if index.is_file():
            try:
                for shard in set(json.loads(index.read_text())['weight_map'].values()):
                    if not safetensors_complete(weight_dir / shard):
                        absent.append(shard)
            except (ValueError, KeyError):
                absent.append('индекс весов')
        for rel in ['transformer/model.safetensors', 'vae/ae.safetensors'] if not key.startswith('pup') else []:
            if (snapshot / rel).is_file() and not safetensors_complete(snapshot / rel):
                absent.append(rel)
        root, missing = snapshot, absent
        if not absent:
            break
    files = {p.resolve() for p in folder.rglob('*') if p.is_file()} if folder.exists() else set()
    total = sum(p.stat().st_size for p in files)
    incomplete = any(folder.rglob('*.incomplete')) if folder.exists() else False
    return {'id':key, 'name':name, 'quantization':bits, 'repo':repo, 'expected_gb':size, 'bytes':total, 'path':str(root or folder), 'ready':bool(root and not missing), 'status':'ready' if root and not missing else 'partial' if folder.exists() else 'missing', 'incomplete':incomplete, 'missing':missing, 'memory':memory, 'recommended':key=='6bit', 'compatible':key!='8bit'}

def require_model(key):
    info = inspect_model(key)
    if not info['ready']:
        raise ValueError(f"Модель {info['name']} {info['quantization']} ещё не загружена полностью. Откройте раздел «Модели».")
    return info['path']
