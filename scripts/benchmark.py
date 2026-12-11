"""Development benchmark: two real calls reusing one pipeline; no network."""
import gc
import json
import os
import time
from pathlib import Path
os.environ['HF_HUB_OFFLINE']='1';os.environ['TRANSFORMERS_OFFLINE']='1';os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
import sys
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'backend'))
import mlx.core as mx
from flux3_mlx import Flux3Klein
from app.services.models import require_model
pipe=Flux3Klein.from_pretrained(require_model('6bit'),low_memory=True)
report=[]
for i in range(2):
    mx.reset_peak_memory();start=time.monotonic()
    image,record=pipe('Photorealistic black BMW M5 on a coastal road at sunset, natural light',width=768,height=768,steps=16,seed=42,callback=lambda step,total:print(f'run {i+1}: {step}/{total}',flush=True))
    duration=time.monotonic()-start
    gc.collect();mx.clear_cache()
    report.append({'run':i+1,'duration_s':round(duration,3),'peak_memory_gb':round(mx.get_peak_memory()/1e9,3),'idle_active_mlx_gb':round(mx.get_active_memory()/1e9,3)})
    (root/'docs/benchmark-persistent.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report),flush=True)
