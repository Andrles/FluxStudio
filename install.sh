#!/bin/bash
# FLUX Studio installer. Compatible with the macOS /bin/bash 3.2.
set -eo pipefail

FLUX_VERSION=0.3.0
FLUX_REPOSITORY=Andrles/FluxStudio
FLUX_BUNDLE_ID=local.fluxstudio.app

fail() { printf 'Ошибка: %s\n' "$*" >&2; exit 1; }
bundle_id() { /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Contents/Info.plist" 2>/dev/null || true; }
bundle_version() { /usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$1/Contents/Info.plist"; }

check_bundle() {
    [ -d "$1" ] && [ ! -L "$1" ] || fail "Ожидалось приложение без символьной ссылки: $1"
    [ "$(bundle_id "$1")" = "$FLUX_BUNDLE_ID" ] || fail "Чужое приложение: $1"
    [ -x "$1/Contents/MacOS/FLUXStudio" ] || fail "В приложении нет исполняемого файла: $1"
    /usr/bin/codesign --verify --deep --strict "$1" || fail "Повреждена подпись: $1"
}

quit_applications() {
    # Match both identity AND exact bundle location; never signal arbitrary Python processes.
    /usr/bin/osascript -l JavaScript - "$@" <<'JXA'
ObjC.import('AppKit');
function run(paths) {
    const matches = () => ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications)
        .filter(a => ObjC.unwrap(a.bundleIdentifier) === 'local.fluxstudio.app'
            && paths.indexOf(ObjC.unwrap(a.bundleURL.path)) !== -1);
    matches().forEach(a => a.terminate);
    for (let i = 0; i < 120; i++) {
        if (matches().length === 0) return;
        // NSWorkspace refreshes its running-app list through the run loop.
        $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25));
    }
    throw new Error('FLUX Studio не завершилась за 30 секунд. Закройте её и повторите установку.');
}
JXA
}

install_bundle() (
    set -eo pipefail
    source="$1" target="$2"; shift 2
    candidates=("$@") old=() backups=() backup_dirs=()
    stage='' committed=0 locked=0 installed_new=0 candidate='' index=0 backup=''
    directory=$(dirname "$target")
    lock="$directory/.flux-studio-install.lock"
    rollback_install() {
        status=$?
        trap - EXIT INT TERM
        if [ "$committed" -eq 0 ]; then
            if [ "$installed_new" -eq 1 ]; then
                /bin/rm -rf "$target"
            fi
            for ((index=${#backups[@]}-1; index>=0; index--)); do
                if [ -d "${backups[$index]}" ]; then /bin/mv "${backups[$index]}" "${old[$index]}"; fi
            done
        fi
        for backup in "${backup_dirs[@]}"; do /bin/rm -rf "$backup"; done
        if [ -n "$stage" ]; then /bin/rm -rf "$stage"; fi
        if [ "$locked" -eq 1 ]; then /bin/rmdir "$lock"; fi
        exit "$status"
    }
    trap rollback_install EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    check_bundle "$source"
    /bin/mkdir -p "$directory"
    [ ! -L "$directory" ] || fail "Папка установки не должна быть ссылкой: $directory"
    [ -w "$directory" ] || fail "Нет прав записи: $directory. Используйте ~/Applications."
    /bin/mkdir "$lock" || fail "Установка уже выполняется. Если она была прервана, удалите пустую папку $lock."
    locked=1
    if [ -e "$target" ] || [ -L "$target" ]; then
        [ "$(bundle_id "$target")" = "$FLUX_BUNDLE_ID" ] || fail "Не буду заменять чужое приложение: $target"
    fi
    for candidate in "${candidates[@]}"; do
        [ -e "$candidate" ] || continue
        [ ! -L "$candidate" ] || fail "Старая копия является ссылкой; проверьте её вручную: $candidate"
        [ "$(bundle_id "$candidate")" = "$FLUX_BUNDLE_ID" ] || continue
        [ "$candidate" != "$source" ] || fail "Источник совпадает со старой копией: $source"
        [ -w "$(dirname "$candidate")" ] && [ -w "$candidate" ] || fail "Не могу удалить старую копию без прав администратора: $candidate. Удалите её через Finder и повторите."
        if /usr/bin/awk -v installed="$(bundle_version "$candidate")" -v incoming="$(bundle_version "$source")" 'BEGIN {split(installed,a,"."); split(incoming,b,"."); for(i=1;i<=3;i++){if(a[i]+0>b[i]+0)exit 0;if(a[i]+0<b[i]+0)exit 1}exit 1}'; then
            fail "Уже установлена более новая версия: $candidate"
        fi
        old+=("$candidate")
    done
    stage=$(/usr/bin/mktemp -d "$directory/.flux-studio-stage.XXXXXX")
    # Preserve quarantine and other security attributes. Never disable Gatekeeper.
    /usr/bin/ditto "$source" "$stage/new.app"
    check_bundle "$stage/new.app"
    if [ "${#old[@]}" -gt 0 ]; then quit_applications "${old[@]}"; fi
    for candidate in "${old[@]}"; do
        backup=$(/usr/bin/mktemp -d "$(dirname "$candidate")/.flux-studio-old.XXXXXX")
        backup_dirs+=("$backup")
        /bin/mv "$candidate" "$backup/previous.app"
        backups+=("$backup/previous.app")
    done
    /bin/mv "$stage/new.app" "$target"
    installed_new=1
    check_bundle "$target"
    committed=1
    printf 'Установлена FLUX Studio %s: %s\n' "$(bundle_version "$target")" "$target"
    printf 'Заменено старых копий: %s. История, настройки и модели сохранены.\n' "${#old[@]}"
)

collect_candidates() {
    candidates=("$1")
    local candidate duplicate existing
    local discovered=(/Applications/*.app "$HOME"/Applications/*.app "$HOME/AI/flux-studio/build/FLUX Studio.app")
    local running
    # Include a launched development/renamed copy, even outside Applications.
    running=$(/usr/bin/osascript -l JavaScript <<'JXA'
ObjC.import('AppKit');
ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications)
    .filter(a => ObjC.unwrap(a.bundleIdentifier) === 'local.fluxstudio.app')
    .map(a => ObjC.unwrap(a.bundleURL.path)).join('\n');
JXA
    ) || fail 'Не удалось определить запущенные копии FLUX Studio'
    while IFS= read -r candidate; do
        [ -z "$candidate" ] || discovered+=("$candidate")
    done <<< "$running"
    for candidate in "${discovered[@]}"; do
        [ -e "$candidate" ] || continue
        [ "$(bundle_id "$candidate")" = "$FLUX_BUNDLE_ID" ] || continue
        duplicate=0
        for existing in "${candidates[@]}"; do [ "$existing" != "$candidate" ] || duplicate=1; done
        [ "$duplicate" -eq 1 ] || candidates+=("$candidate")
    done
}

main() (
    source='' dmg='' target_dir="$HOME/Applications" temporary='' mounted=0
    while [ "$#" -gt 0 ]; do
        case "$1" in
            --app) [ "$#" -ge 2 ] || fail 'После --app нужен путь'; source="$2"; shift 2 ;;
            --dmg) [ "$#" -ge 2 ] || fail 'После --dmg нужен путь'; dmg="$2"; shift 2 ;;
            --target-dir) [ "$#" -ge 2 ] || fail 'После --target-dir нужен путь'; target_dir="$2"; shift 2 ;;
            --help) printf 'FLUX Studio %s\nУстановка: bash install.sh\nЛокальный DMG: bash install.sh --dmg /path/release.dmg\nПапка: --target-dir /absolute/path\n' "$FLUX_VERSION"; exit 0 ;;
            *) fail "Неизвестный параметр: $1" ;;
        esac
    done
    [ "$(/usr/bin/uname -s)" = Darwin ] || fail 'Нужна macOS'
    [ "$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] || fail 'Нужен Mac с Apple Silicon'
    [ "$(/usr/bin/sw_vers -productVersion | /usr/bin/cut -d. -f1)" -ge 27 ] || fail 'Нужна macOS 27 или новее'
    case "$target_dir" in /*) ;; *) fail 'Папка установки должна быть абсолютным путём' ;; esac
    [ ! -L "$target_dir" ] || fail 'Папка установки не должна быть символьной ссылкой'
    /bin/mkdir -p "$target_dir"
    target_dir=$(cd "$target_dir" && /bin/pwd -P)
    [ -z "$source" ] || [ -z "$dmg" ] || fail 'Выберите --app или --dmg'
    cleanup_download() {
        status=$?
        trap - EXIT
        if [ "$mounted" -eq 1 ]; then /usr/bin/hdiutil detach "$temporary/volume" -quiet || true; fi
        if [ -n "$temporary" ]; then /bin/rm -rf "$temporary"; fi
        exit "$status"
    }
    trap cleanup_download EXIT
    if [ -z "$source" ]; then
        temporary=$(/usr/bin/mktemp -d /private/tmp/flux-studio-download.XXXXXX)
        if [ -z "$dmg" ]; then
            base="https://github.com/$FLUX_REPOSITORY/releases/download/v$FLUX_VERSION"
            name="FLUX-Studio-$FLUX_VERSION-arm64.dmg"
            printf 'Загружаю FLUX Studio %s…\n' "$FLUX_VERSION"
            /usr/bin/curl --fail --location --proto '=https' --tlsv1.2 --retry 3 "$base/$name" -o "$temporary/$name"
            /usr/bin/curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 "$base/SHA256SUMS.txt" -o "$temporary/SHA256SUMS.txt"
            expected=$(/usr/bin/awk -v name="$name" '$2==name {print $1}' "$temporary/SHA256SUMS.txt")
            [[ "$expected" =~ ^[0-9a-f]{64}$ ]] || fail 'Нет корректной контрольной суммы DMG'
            actual=$(/usr/bin/shasum -a 256 "$temporary/$name" | /usr/bin/awk '{print $1}')
            [ "$actual" = "$expected" ] || fail 'Контрольная сумма DMG не совпала'
            dmg="$temporary/$name"
        fi
        /usr/bin/hdiutil verify "$dmg" -quiet
        /bin/mkdir "$temporary/volume"
        /usr/bin/hdiutil attach "$dmg" -readonly -nobrowse -mountpoint "$temporary/volume" -quiet
        mounted=1
        source="$temporary/volume/FLUX Studio.app"
    fi
    target="$target_dir/FLUX Studio.app"
    collect_candidates "$target"
    install_bundle "$source" "$target" "${candidates[@]}"
    printf 'Запуск: open "%s"\n' "$target"
)

if [[ -z "${BASH_SOURCE[0]:-}" || "${BASH_SOURCE[0]}" = "$0" ]]; then main "$@"; fi
