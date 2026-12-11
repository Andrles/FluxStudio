import importlib.metadata
import os
import platform
import shutil
import subprocess
from app.core.config import DATA, PYTHON, VERSION, METAL_COMMAND
from app.services.models import inspect_model

def system_report(store):
    versions = {}
    for key in ('flux3-mlx','mlx','mlx-metal','fastapi','uvicorn','pillow'):
        try:
            versions[key] = importlib.metadata.version(key)
        except importlib.metadata.PackageNotFoundError:
            versions[key] = None
    cpu = platform.machine()
    try:
        cpu = subprocess.run(['/usr/sbin/sysctl','-n','machdep.cpu.brand_string'],capture_output=True,text=True,timeout=2).stdout.strip() or cpu
    except (OSError,subprocess.TimeoutExpired):
        pass
    total = os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES')
    memory = None
    try:
        result = subprocess.run(['/usr/bin/vm_stat'], capture_output=True, text=True, timeout=2)
        lines = result.stdout.splitlines()
        page = int(lines[0].split('page size of ')[1].split(' ')[0])
        fields = {line.split(':')[0]:int(line.split(':')[1].strip().rstrip('.')) for line in lines[1:] if ':' in line and line.split(':')[1].strip().rstrip('.').isdigit()}
        memory = total - (fields.get('Pages free',0)+fields.get('Pages inactive',0)+fields.get('Pages speculative',0))*page
    except (OSError, ValueError, IndexError, subprocess.TimeoutExpired):
        pass
    # Probe in a short process: the server itself never initializes Metal.
    metal = None
    try:
        probe = subprocess.run(METAL_COMMAND, capture_output=True, text=True, timeout=10)
        metal = probe.returncode == 0 and probe.stdout.strip() == 'True'
    except (OSError, subprocess.TimeoutExpired):
        pass
    latest = next((j for j in store.jobs() if j['status']=='COMPLETED' and j['detail'].get('output')),None)
    return {'version':VERSION, 'macos':platform.mac_ver()[0], 'architecture':platform.machine(), 'cpu':cpu, 'model_state':inspect_model('6bit')['status'], 'ram_bytes':total, 'memory_used_bytes':memory, 'disk_free_bytes':shutil.disk_usage(DATA).free, 'python':platform.python_version(), 'python_path':str(PYTHON), 'packages':versions, 'metal':metal, 'data_path':str(DATA), 'server':'127.0.0.1', 'last_generation':latest['detail'] if latest else None, 'errors':[{'id':j['id'],'error':j['detail'].get('error')} for j in store.jobs(100) if j['status']=='FAILED'][:8]}
