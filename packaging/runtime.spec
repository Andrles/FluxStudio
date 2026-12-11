# Self-contained runtime. Copy the existing, working package versions; no weights.
import os
import sysconfig
from pathlib import Path
project = Path(SPECPATH).parent
site = Path(sysconfig.get_paths()['purelib'])
datas=[]
binaries=[]
# Preserve optional upsampler dependencies and metadata for lazy imports. Native
# modules/libraries go through PyInstaller's dependency rewriting and signing.
for file in site.rglob('*'):
    if not file.is_file() or file.is_symlink():
        continue
    rel=file.relative_to(site)
    if any(p in {'__pycache__','tests','test','testing','pip','setuptools','_distutils_hack'} for p in rel.parts) or file.suffix in {'.pyc','.pyo','.a','.h','.hpp'}:
        continue
    if file.name.endswith(('.safetensors','.bin','.pt','.pth')) and file.suffix != '.pth':
        continue
    item=(str(file),str(rel.parent))
    if file.name.endswith(('.so','.dylib')):
        binaries.append(item)
    else:
        datas.append(item)
a=Analysis([str(project/'packaging/entry.py')],pathex=[str(project/'backend')],binaries=binaries,datas=datas,
 hiddenimports=['app.engine.worker','uvicorn.logging','uvicorn.loops.auto','uvicorn.protocols.http.h11_impl','uvicorn.lifespan.on'],
 excludes=['mlx_vlm','transformers','datasets','scipy','sklearn','pyarrow','cv2','av','mlx_audio','pytest','IPython','matplotlib','tkinter'],
 noarchive=False)
pyz=PYZ(a.pure)
exe=EXE(pyz,a.scripts,[],exclude_binaries=True,name='FluxBackend',debug=False,bootloader_ignore_signals=False,strip=False,upx=False,console=True,target_arch='arm64',codesign_identity=None)
collect=COLLECT(exe,a.binaries,a.datas,strip=False,upx=False,name='FluxBackend')
