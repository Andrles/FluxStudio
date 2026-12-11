#!/usr/bin/env python3
import fcntl
import json
import os
import sys
import signal
# GUI-launched children may inherit a blocked signal mask. This changes only
# this server process; Uvicorn can now receive its normal shutdown signals.
if hasattr(signal, 'pthread_sigmask'):
    signal.pthread_sigmask(signal.SIG_UNBLOCK, {signal.SIGTERM, signal.SIGINT})
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'backend'))
from app.core.config import DATA, PORT, initialize
initialize()
lock = (DATA/'server.lock').open('w')
try:
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
except BlockingIOError:
    print('FLUX Studio уже запущена',file=sys.stderr)
    sys.exit(2)
lock.write(str(os.getpid()));lock.flush()
import uvicorn
from app.main import app
server=uvicorn.Server(uvicorn.Config(app,host='127.0.0.1',port=PORT,access_log=False,log_level='warning',timeout_graceful_shutdown=2))
app.state.shutdown=lambda:setattr(server,'should_exit',True)
server.run()
