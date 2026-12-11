#!/bin/zsh
set -eu
ROOT="${0:A:h:h}"
if [[ -d "$ROOT/build/FLUX Studio.app" ]]; then
  open "$ROOT/build/FLUX Studio.app"
else
  print 'Сначала выполните scripts/build.sh'
  exit 1
fi
