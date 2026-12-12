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
import zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
VERSION='0.3.0'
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
        installer=volume/'Установить FLUX Studio.app'
        installer_mac=installer/'Contents/MacOS';installer_resources=installer/'Contents/Resources'
        installer_mac.mkdir(parents=True);installer_resources.mkdir()
        command(['xcrun','swiftc','-parse-as-library',ROOT/'desktop/Installer.swift','-o',installer_mac/'FluxStudioInstaller','-framework','Cocoa','-swift-version','6','-default-isolation','MainActor','-enable-upcoming-feature','NonisolatedNonsendingByDefault','-O','-module-cache-path',ROOT/'build/ModuleCache'])
        installer_info={'CFBundleIdentifier':'local.fluxstudio.installer','CFBundleExecutable':'FluxStudioInstaller','CFBundleName':'Установить FLUX Studio','CFBundleDisplayName':'Установить FLUX Studio','CFBundlePackageType':'APPL','CFBundleShortVersionString':VERSION,'CFBundleVersion':'3','LSMinimumSystemVersion':'27.0','CFBundleIconFile':'FluxStudio'}
        (installer/'Contents/Info.plist').write_bytes(plistlib.dumps(installer_info))
        shutil.copyfile(ROOT/'install.sh',installer_resources/'install.sh')
        shutil.copyfile(ROOT/'design/icons'/f'{args.icon}.icns',installer_resources/'FluxStudio.icns')
        command(['/usr/bin/codesign','--force','--sign','-',installer])
        command(['/usr/bin/codesign','--verify','--deep','--strict',installer])
        instructions='''FLUX Studio 0.3.0 — Apple Silicon / macOS 27+

1. Откройте «Установить FLUX Studio.app» и нажмите «Установить».
   Приложение установится в ~/Applications без sudo.
   Старые копии FLUX Studio в /Applications, ~/Applications и
   ~/AI/flux-studio/build будут заменены/удалены после проверки новой версии.
   Если прав для удаления старой копии нет, установщик остановится с объяснением.
   История, настройки и модели сохраняются.
2. Откройте приложение. Внешние Python и Node.js не требуются.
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
macOS может потребовать ручное разрешение запуска в «Системные настройки →
Конфиденциальность и безопасность → Всё равно открыть».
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
    shutil.copyfile(ROOT/'install.sh',release/'install.sh')
    icon_zip=release/'FLUX-Studio-icons-5-variants.zip'
    with zipfile.ZipFile(icon_zip,'w',zipfile.ZIP_DEFLATED) as archive:
        for file in sorted((ROOT/'design/icons').iterdir()):
            if file.is_file():archive.write(file,'icons/'+file.name)
    manifest={'version':VERSION,'architecture':'arm64','minimum_macos':'27.0','icon':args.icon,'dmg':dmg.name,'bytes':dmg.stat().st_size,'sha256':digest,'bundled_python':True,'bundled_model_weights':False,'model_download':'Explicit user action in Models','signing':'ad-hoc; not notarized','install_target':'~/Applications/FLUX Studio.app','old_app_cleanup':True,'user_data_preserved':True,'repository':'https://github.com/Andrles/FluxStudio'}
    (release/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    checksums=[]
    for file in [dmg,release/'install.sh',icon_zip,release/'manifest.json']:
        with file.open('rb') as stream:checksum=hashlib.file_digest(stream,'sha256').hexdigest()
        checksums.append(f'{checksum}  {file.name}\n')
    (release/'SHA256SUMS.txt').write_text(''.join(checksums))
    print(json.dumps(manifest,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
