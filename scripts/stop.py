#!/usr/bin/env python3
"""Ask only the FLUX Studio HTTP server to shut down; never signal a PID."""
import http.cookiejar
import os
import time
import urllib.request
port=os.environ.get('FLUX_STUDIO_PORT','7863')
opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
base=f'http://127.0.0.1:{port}'
try:
    for path in ('/api/session','/api/server/stop'):
        request=urllib.request.Request(base+path,data=b'',headers={'X-FLUX-Studio':'1','Origin':base},method='POST')
        with opener.open(request,timeout=5) as response:
            print(response.read().decode())
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        try:
            with opener.open(base+'/api/health',timeout=1):
                pass
        except OSError:
            print('Сервер остановлен')
            break
        time.sleep(0.1)
    else:
        raise SystemExit('Остановка ещё выполняется. Проверьте логи FLUX Studio.')
except OSError:
    print('Сервер уже остановлен или недоступен')
