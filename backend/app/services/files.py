import io
import os
import uuid
from pathlib import Path
from PIL import Image, ImageOps, UnidentifiedImageError
from app.core.config import DATA

Image.MAX_IMAGE_PIXELS = 32_000_000

def managed(folder, identifier, suffix='.png'):
    # Client IDs are opaque and never interpreted as paths.
    if len(identifier) != 32 or any(c not in '0123456789abcdef' for c in identifier):
        raise ValueError('Некорректный идентификатор')
    path = DATA / folder / (identifier + suffix)
    if path.resolve().parent != (DATA / folder).resolve():
        raise ValueError('Недопустимый путь')
    return path

def import_image(content):
    if len(content) > 25 * 1024 * 1024:
        raise ValueError('Максимальный размер файла — 25 МБ')
    try:
        with Image.open(io.BytesIO(content)) as probe:
            if probe.format not in {'PNG','JPEG','WEBP'} or min(probe.size) < 64 or probe.width * probe.height > 32_000_000:
                raise ValueError('Используйте PNG, JPEG или WebP от 64 пикселей, до 32 мегапикселей')
            probe.verify()
        with Image.open(io.BytesIO(content)) as source:
            image = ImageOps.exif_transpose(source).convert('RGB')
            image.thumbnail((2048,2048), Image.Resampling.LANCZOS)
            identifier = uuid.uuid4().hex
            target = managed('inputs',identifier)
            temp = target.with_suffix('.tmp')
            image.save(temp, format='PNG')
            os.replace(temp,target)
            return {'id':identifier, 'width':image.width, 'height':image.height, 'url':f'/api/inputs/{identifier}'}
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValueError('Файл не является безопасным поддерживаемым изображением') from exc

def export_bytes(path, format):
    with Image.open(path) as image:
        content = io.BytesIO()
        image.convert('RGB').save(content, format={'png':'PNG','jpeg':'JPEG','webp':'WEBP'}[format], quality=95)
        return content.getvalue()
