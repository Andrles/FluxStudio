#!/bin/zsh
set -eu
ROOT="${0:A:h:h}"
cd "$ROOT"
npm run build --prefix frontend
FLUX_BUILD_STAGE="$(mktemp -d /private/tmp/flux-studio-build.XXXXXX)"
trap 'rm -rf "$FLUX_BUILD_STAGE"' EXIT
APP="$FLUX_BUILD_STAGE/FLUX Studio.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
xcrun swiftc -parse-as-library desktop/FluxStudio.swift -o "$APP/Contents/MacOS/FLUXStudio" -framework Cocoa -framework WebKit -swift-version 6 -default-isolation MainActor -enable-upcoming-feature NonisolatedNonsendingByDefault -O -module-cache-path "$ROOT/build/ModuleCache"
cp desktop/Info.plist "$APP/Contents/Info.plist"
"${FLUX_STUDIO_PYTHON:-$HOME/AI/flux3-mlx/.venv313/bin/python}" scripts/icon.py
cp desktop/FluxStudio.icns "$APP/Contents/Resources/FluxStudio.icns"
/usr/bin/xattr -cr "$APP"
codesign --force --sign - "$APP"
codesign --verify --deep --strict "$APP"
/usr/bin/ditto --noextattr --norsrc "$APP" "$ROOT/build/FLUX Studio.app"
print "Готово: $ROOT/build/FLUX Studio.app"
