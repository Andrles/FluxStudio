import asyncio
import io
import json
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

os.environ['FLUX_STUDIO_DATA']=tempfile.mkdtemp(prefix='flux-studio-tests-')
from fastapi.testclient import TestClient
from PIL import Image
from app.main import app
from app.core.config import DATA
from app.schemas.requests import Generation
from app.services.files import managed
from app.services.models import safetensors_complete

class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.context=TestClient(app,base_url='http://127.0.0.1:7863')
        cls.client=cls.context.__enter__()
        cls.headers={'X-FLUX-Studio':'1','Origin':'http://127.0.0.1:7863'}
        cls.client.post('/api/session',headers=cls.headers).raise_for_status()
    @classmethod
    def tearDownClass(cls):
        cls.context.__exit__(None,None,None)
    def test_api_auth_and_origin(self):
        cookies = dict(self.client.cookies)
        self.client.cookies.clear()
        self.assertEqual(self.client.get('/api/settings').status_code,401)
        self.client.cookies.update(cookies)
        self.assertEqual(self.client.post('/api/session',headers={'X-FLUX-Studio':'1','Origin':'https://evil.example'}).status_code,403)
        self.assertEqual(self.client.patch('/api/settings',json={}).status_code,403)
        self.assertEqual(self.client.get('/api/health',headers={'Host':'evil.example'}).status_code,400)
    def test_generation_validation(self):
        for body in ({'prompt':' '},{'prompt':'test','width':777},{'prompt':'test','steps':0},{'prompt':'test','model':'/etc'},{'prompt':'test','seed':-1},{'prompt':'test','width':2048,'height':2048}):
            response=self.client.post('/api/generate',json=body,headers=self.headers)
            self.assertEqual(response.status_code,422,response.text)
    def test_upload_validation_and_normalization(self):
        r=self.client.post('/api/inputs',files={'file':('x.png',b'not an image','image/png')},headers=self.headers)
        self.assertEqual(r.status_code,400)
        stream=io.BytesIO();Image.new('RGB',(128,96),'red').save(stream,'PNG')
        r=self.client.post('/api/inputs',files={'file':('../../escape.png',stream.getvalue(),'image/png')},headers=self.headers)
        self.assertEqual(r.status_code,201,r.text)
        result=r.json();self.assertEqual(result['width'],128)
        content=self.client.get(result['url']);self.assertEqual(content.status_code,200)
        self.assertFalse((DATA/'escape.png').exists())
    def test_path_traversal_and_symlink(self):
        for value in ('../etc/passwd','x'*32,'0'*31,'0'*32+'/foo'):
            with self.assertRaises(ValueError):managed('images',value)
        identifier=uuid.uuid4().hex;target=DATA/'outside';target.write_text('safe')
        link=DATA/'images'/(identifier+'.png');link.symlink_to(target)
        with self.assertRaises(ValueError):managed('images',identifier)
        link.unlink()
    def test_history_favorite_search_export_delete(self):
        identifier=uuid.uuid4().hex
        store=app.state.store
        store.create(identifier,Generation(prompt='Blue автомобиль',seed=42).model_dump())
        for folder in ('images','thumbnails'):
            Image.new('RGB',(64,64),'blue').save(managed(folder,identifier))
        store.update(identifier,'COMPLETED',output='/untrusted/arbitrary/path',width=64,height=64,duration_s=1)
        r=self.client.patch('/api/gallery/'+identifier,json={'favorite':True},headers=self.headers)
        self.assertTrue(r.json()['favorite'])
        rows=self.client.get('/api/gallery?q=автомобиль&favorite=true').json();self.assertTrue(any(j['id']==identifier for j in rows))
        self.assertEqual(self.client.get('/api/gallery/'+identifier+'/export?format=jpeg').headers['content-type'],'image/jpeg')
        self.assertEqual(self.client.delete('/api/gallery/'+identifier,headers=self.headers).status_code,200)
        self.assertFalse(managed('images',identifier).exists())
        self.assertEqual(self.client.get('/api/gallery/'+identifier).status_code,404)
    def test_settings_and_templates(self):
        r=self.client.patch('/api/settings',json={'theme':'light'},headers=self.headers);self.assertEqual(r.status_code,200)
        self.assertEqual(self.client.get('/api/settings').json()['theme'],'light')
        self.assertEqual(self.client.patch('/api/settings',json={'output_folder':'../../tmp'},headers=self.headers).status_code,400)
        r=self.client.post('/api/templates',json={'name':'Тест','prompt':'Привет'},headers=self.headers);self.assertEqual(r.status_code,201)
        self.assertTrue(any(t['prompt']=='Привет' for t in self.client.get('/api/templates').json()))
    def test_missing_model_never_downloads(self):
        with patch('app.services.jobs.require_model',side_effect=ValueError('Модель отсутствует')):
            r=self.client.post('/api/generate',json={'prompt':'test'},headers=self.headers)
            self.assertEqual(r.status_code,400)
    def test_cancel_queued_and_unknown(self):
        identifier=uuid.uuid4().hex
        app.state.store.create(identifier,{'prompt':'unit queue'})
        r=self.client.post('/api/jobs/'+identifier+'/cancel',headers=self.headers)
        self.assertEqual(r.json()['status'],'CANCELLED')
        self.assertEqual(self.client.post('/api/jobs/unknown/cancel',headers=self.headers).status_code,404)
    def test_security_headers(self):
        response=self.client.get('/api/health')
        self.assertEqual(response.headers['x-frame-options'],'DENY')
        self.assertIn("default-src 'self'",response.headers['content-security-policy'])
    def test_z_history_clear_keeps_sources_and_active_jobs(self):
        identifier=uuid.uuid4().hex;active=uuid.uuid4().hex
        store=app.state.store
        store.create(identifier,Generation(prompt='clear').model_dump())
        store.create(active,Generation(prompt='keep active').model_dump())
        store.update(identifier,'COMPLETED',output='ignored')
        Image.new('RGB',(64,64)).save(managed('images',identifier))
        source=uuid.uuid4().hex;Image.new('RGB',(64,64)).save(managed('inputs',source))
        response=self.client.delete('/api/history',headers=self.headers)
        self.assertEqual(response.status_code,200)
        self.assertIsNone(store.get(identifier));self.assertIsNotNone(store.get(active))
        self.assertFalse(managed('images',identifier).exists());self.assertTrue(managed('inputs',source).exists())
    def test_safetensors_rejects_truncation(self):
        import struct
        p=DATA/'test.safetensors';header=json.dumps({'a':{'data_offsets':[0,8]}}).encode()
        p.write_bytes(struct.pack('<Q',len(header))+header+b'12345678')
        self.assertTrue(safetensors_complete(p));p.write_bytes(p.read_bytes()[:-1]);self.assertFalse(safetensors_complete(p))

class QueueTests(unittest.IsolatedAsyncioTestCase):
    async def test_serial_order_and_failure_recovery(self):
        from app.services.jobs import JobManager
        from app.services.store import Store
        store=Store();manager=JobManager(store);order=[];count=0
        async def execute(identifier):
            nonlocal count
            count+=1;self.assertEqual(count,1);order.append(identifier);await asyncio.sleep(.01)
            store.update(identifier,'FAILED' if len(order)==1 else 'COMPLETED');count-=1
        manager.execute=execute
        await manager.start()
        with patch('app.services.jobs.require_model',return_value='/unit-only'):
            a=await manager.submit(Generation(prompt='first').model_dump())
            b=await manager.submit(Generation(prompt='second').model_dump())
        await asyncio.wait_for(manager.queue.join(),2)
        self.assertEqual(order,[a['id'],b['id']]);self.assertEqual(store.get(b['id'])['status'],'COMPLETED')
        await manager.stop();store.close()

if __name__=='__main__':unittest.main()
