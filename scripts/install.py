#!/usr/bin/env python3
"""Install a NEW separate source project; refuse to overwrite existing files."""
import os
import shutil
import subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
target=Path.home()/'AI/flux-studio'
if target.exists():
    raise SystemExit(f'Папка уже существует: {target}. Автоматическая перезапись запрещена.')
def ignore(folder,names):
    return [n for n in names if n in {'node_modules','__pycache__','.test-data','.git','.DS_Store','test-results','ModuleCache','FluxStudio.iconset'} or n.endswith('.tsbuildinfo')]
shutil.copytree(root,target,ignore=ignore,copy_function=shutil.copyfile)
for path in [target/'scripts/build.sh',target/'scripts/start.command',target/'build/FLUX Studio.app/Contents/MacOS/FLUXStudio']:
    path.chmod(0o755)
# copytree can preserve directory attributes even with copyfile. Restrict cleanup
# to the bundle we have just created; never modify a pre-existing application.
bundle=target/'build/FLUX Studio.app'
subprocess.run(['/usr/bin/xattr','-cr',str(bundle)],check=True)
subprocess.run(['/usr/bin/codesign','--verify','--deep','--strict',str(bundle)],check=True)
print(target/'build/FLUX Studio.app')
