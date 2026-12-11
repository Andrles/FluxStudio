"""Real integration scenarios through the same HTTP API as the UI. No AI mocks."""
import hashlib
import json
import time
from pathlib import Path
import httpx
ROOT=Path(__file__).resolve().parents[1]
client=httpx.Client(base_url='http://127.0.0.1:7863',headers={'X-FLUX-Studio':'1','Origin':'http://127.0.0.1:7863'},timeout=30)
client.post('/api/session').raise_for_status()
report=[]
def run(name,params,edit=False):
    start=time.monotonic()
    r=client.post('/api/edit' if edit else '/api/generate',json=params);r.raise_for_status();identifier=r.json()['id']
    previous=None
    while True:
        job=client.get('/api/jobs/'+identifier).json()
        marker=(job['status'],job['detail'].get('step'))
        if marker!=previous:
            print(name,marker,flush=True);previous=marker
        if job['status'] in ('COMPLETED','FAILED','CANCELLED'):break
        time.sleep(2)
    elapsed=time.monotonic()-start
    entry={'scenario':name,'id':identifier,'status':job['status'],'wall_s':round(elapsed,2),'detail':job['detail']}
    if job['status']=='COMPLETED':
        result=client.get('/api/gallery/'+identifier+'/image');result.raise_for_status()
        entry['sha256']=hashlib.sha256(result.content).hexdigest()
    report.append(entry);save()
    return job

def save():
    (ROOT/'docs/real-test-results.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
base={'prompt':'Photorealistic black BMW M5 on a coastal road at sunset, natural light','model':'6bit','width':768,'height':768,'steps':16,'seed':42,'low_memory':True,'upsampler':None,'inputs':[]}
j=run('768-square',base)
if j['status']=='COMPLETED':
    run('1024-landscape',base|{'width':1024})
    run('fixed-seed-repeat',base)
    im=client.post('/api/gallery/'+j['id']+'/edit').json()
    run('edit-one-image',base|{'prompt':'Make the car red. Keep the road and lighting unchanged.','inputs':[im['id']]},True)
    run('russian-prompt',base|{'prompt':'Красный автомобиль на прибрежной дороге на закате, реалистичная фотография'})
    r=client.post('/api/generate',json=base);r.raise_for_status();identifier=r.json()['id']
    time.sleep(3);client.post('/api/jobs/'+identifier+'/cancel').raise_for_status()
    for i in range(20):
        job=client.get('/api/jobs/'+identifier).json()
        if job['status']=='CANCELLED':break
        time.sleep(1)
    report.append({'scenario':'cancel','id':identifier,'status':job['status']});save()
print('DONE',flush=True)
