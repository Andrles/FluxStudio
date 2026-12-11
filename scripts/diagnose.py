#!/usr/bin/env python3
import importlib.metadata
import json
import platform
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from app.services.models import inspect_model, CATALOG
print(json.dumps({'python':sys.version,'architecture':platform.machine(),'macos':platform.mac_ver()[0],'packages':{n:importlib.metadata.version(n) for n in ('flux3-mlx','mlx','fastapi','uvicorn')},'models':[inspect_model(k) for k in CATALOG]},ensure_ascii=False,indent=2))
