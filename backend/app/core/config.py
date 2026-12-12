import os
import sys
from pathlib import Path

ROOT = Path(os.environ.get('FLUX_STUDIO_ROOT', Path(__file__).resolve().parents[3])).resolve()
DATA = Path(os.environ.get('FLUX_STUDIO_DATA', Path.home() / 'Library/Application Support/FLUX Studio')).expanduser().resolve()
FROZEN = bool(getattr(sys, 'frozen', False))
PYTHON = Path(sys.executable) if FROZEN else Path(os.environ.get('FLUX_STUDIO_PYTHON', Path.home() / 'AI/flux3-mlx/.venv313/bin/python'))
WORKER_COMMAND = [str(PYTHON), '--worker'] if FROZEN else [str(PYTHON), '-m', 'app.engine.worker']
METAL_COMMAND = [str(PYTHON), '--probe-metal'] if FROZEN else [str(PYTHON), '-c', 'import mlx.core as mx; print(mx.metal.is_available())']
PORT = int(os.environ.get('FLUX_STUDIO_PORT', '7863'))
ORIGIN = f'http://127.0.0.1:{PORT}'
VERSION = '0.3.0'
TERMINAL = {'COMPLETED', 'FAILED', 'CANCELLED'}

def initialize():
    DATA.mkdir(parents=True, exist_ok=True, mode=0o700)
    DATA.chmod(0o700)
    for folder in ('images', 'thumbnails', 'inputs', 'work', 'logs'):
        (DATA / folder).mkdir(exist_ok=True, mode=0o700)
