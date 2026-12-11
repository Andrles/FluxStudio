#!/usr/bin/env python3
"""Build a standalone, locally signed DMG. Never install into /Applications."""
import argparse
import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
VERSION='0.2.0'
def command(args,**kwargs):
    subprocess.run(list(map(str,args)),check=True,**kwargs)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--runtime',type=Path,default=Path('/private/tmp/flux-studio-frozen/dist/FluxBackend'))
    parser.add_argument('--icon',choices=['01-focus','02-flow','03-layers','04-prism','05-pixels'],default='01-focus')
    parser.add_argument('--app-output',type=Path,default=Path('/private/tmp/flux-studio-portable-app/FLUX Studio.app'))
    args=parser.parse_args()
    if args.app_output.name != 'FLUX Studio.app':
        parser.error('--app-output must name FLUX Studio.app')
    if not (args.runtime/'FluxBackend').is_file():
        raise SystemExit('Сначала соберите packaging/runtime.spec с PyInstaller; подробности в docs/distribution.md.')
    command(['npm','run','build','--prefix',ROOT/'frontend'])
    release=ROOT/'release';release.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='flux-studio-dmg-',dir='/private/tmp') as temporary:
        stage=Path(temporary);volume=stage/'volume';volume.mkdir()
        app=volume/'FLUX Studio.app';mac=app/'Contents/MacOS';resources=app/'Contents/Resources'
        mac.mkdir(parents=True);resources.mkdir()
        command(['xcrun','swiftc','-parse-as-library',ROOT/'desktop/FluxStudio.swift','-o',mac/'FLUXStudio','-framework','Cocoa','-framework','WebKit','-swift-version','6','-default-isolation','MainActor','-enable-upcoming-feature','NonisolatedNonsendingByDefault','-O','-module-cache-path',ROOT/'build/ModuleCache'])
        info=plistlib.loads((ROOT/'desktop/Info.plist').read_bytes())
        info['LSMinimumSystemVersion']='27.0'
        (app/'Contents/Info.plist').write_bytes(plistlib.dumps(info))
        shutil.copyfile(ROOT/'design/icons'/f'{args.icon}.icns',resources/'FluxStudio.icns')
        command(['/usr/bin/ditto','--noextattr','--norsrc',args.runtime,resources/'runtime/FluxBackend'])
        project=resources/'project'
        for name in ['backend','scripts','frontend/dist','docs/licenses']:
            source=ROOT/name;destination=project/name
            if name=='scripts':
                destination.mkdir(parents=True)
                shutil.copyfile(source/'server.py',destination/'server.py')
            else:
                shutil.copytree(source,destination,ignore=shutil.ignore_patterns('__pycache__','tests','*.pyc'),copy_function=shutil.copyfile)
        forbidden=[str(p) for p in app.rglob('*') if p.is_file() and p.suffix in {'.safetensors','.pt'}]
        if forbidden:raise RuntimeError('Model weights must not be in the installer: '+str(forbidden))
        command(['/usr/bin/xattr','-cr',app])
        command(['/usr/bin/codesign','--force','--deep','--sign','-',app])
        command(['/usr/bin/codesign','--verify','--deep','--strict',app])
        instructions='''FLUX Studio 0.2.0 — Apple Silicon / macOS 27+

1. Перетащите FLUX Studio.app в папку «Программы» (Applications).
   Можно использовать ~/Applications, если установка только для текущего пользователя.
2. Откройте приложение. Python, Node.js и терминал не требуются.
3. Если FLUX отсутствует, откроется раздел «Модели».
   Нажмите «Загрузить» у Klein 6-bit и подтвердите загрузку (~8,4 ГБ).
4. Если эта модель уже есть в Hugging Face cache, скачивать её повторно не нужно.
5. После готовности модели генерация и редактирование работают локально и офлайн.

Веса моделей не входят в установщик. Дополнительные модели и Prompt Upsampler
скачиваются только по вашему действию. Сетевые настройки и Little Snitch
приложение не изменяет. При сетевой ошибке загрузка может быть продолжена позже.

Пользовательские данные: ~/Library/Application Support/FLUX Studio
Кеш моделей по умолчанию: ~/.cache/huggingface/hub

Сборка локально подписана ad-hoc. Developer ID и нотариального заверения Apple нет.
Для публичного распространения потребуется подписанный и notarized выпуск.
Не отключайте Gatekeeper или другие системные механизмы безопасности.

Движок flux3-mlx: Apache-2.0. Веса: FLUX [kommunity] License.
Полные условия — в карточке модели и внутри приложения.
'''
        (volume/'Прочитайте перед установкой.txt').write_text(instructions)
        (volume/'Applications').symlink_to('/Applications',target_is_directory=True)
        dmg=release/f'FLUX-Studio-{VERSION}-arm64.dmg'
        command(['/usr/bin/hdiutil','create','-volname',f'FLUX Studio {VERSION}','-srcfolder',volume,'-format','UDZO','-ov',dmg])
        command(['/usr/bin/hdiutil','verify',dmg])
        # Also retain the tested standalone bundle, without the model or source project.
        destination=args.app_output
        destination.parent.mkdir(parents=True,exist_ok=True)
        if destination.exists():
            previous=destination/'Contents/Info.plist'
            if not previous.is_file() or plistlib.loads(previous.read_bytes()).get('CFBundleIdentifier') != 'local.fluxstudio.app':
                raise RuntimeError('Refusing to overwrite an unrelated directory: '+str(destination))
            shutil.rmtree(destination)
        command(['/usr/bin/ditto','--noextattr','--norsrc',app,destination])
        command(['/usr/bin/codesign','--verify','--deep','--strict',destination])
    with dmg.open('rb') as stream:
        digest=hashlib.file_digest(stream,'sha256').hexdigest()
    (release/'SHA256SUMS.txt').write_text(f'{digest}  {dmg.name}\n')
    manifest={'version':VERSION,'architecture':'arm64','minimum_macos':'27.0','icon':args.icon,'dmg':dmg.name,'bytes':dmg.stat().st_size,'sha256':digest,'bundled_python':True,'bundled_model_weights':False,'model_download':'Explicit user action in Models','signing':'ad-hoc; not notarized'}
    (release/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(manifest,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
