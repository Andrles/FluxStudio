"""Frozen runtime: same owned server/worker lifecycle, without an external Python."""
import json
import multiprocessing
import os
import runpy
import sys
from pathlib import Path

if __name__ == '__main__':
    multiprocessing.freeze_support()
    root = Path(os.environ.get('FLUX_STUDIO_ROOT', Path(sys.executable).resolve().parents[2] / 'project'))
    os.environ['FLUX_STUDIO_ROOT'] = str(root)
    if len(sys.argv) > 1 and sys.argv[1] == '--worker':
        if len(sys.argv) != 3:
            raise SystemExit('Expected one owned job file')
        sys.argv = ['app.engine.worker', sys.argv[2]]
        runpy.run_module('app.engine.worker', run_name='__main__')
    elif len(sys.argv) > 1 and sys.argv[1] == '--probe-metal':
        import mlx.core as mx
        print(mx.metal.is_available())
    elif len(sys.argv) > 1 and sys.argv[1] == '--check-runtime':
        import importlib.metadata as metadata
        import mlx.core as mx
        from flux3_mlx import Flux3Klein
        from tokenizers import Tokenizer
        from PIL import Image
        # Run one genuine Metal expression, without loading or fetching any weights.
        value = mx.sum(mx.arange(8)).item()
        print(json.dumps({'metal':mx.metal.is_available(),'metal_sum':value,'python':sys.version.split()[0], 'packages':{name:metadata.version(name) for name in ['flux3-mlx','mlx','fastapi','uvicorn','pillow']}}))
    else:
        runpy.run_path(str(root / 'scripts/server.py'), run_name='__main__')
