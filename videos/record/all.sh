#!/bin/zsh
# Records every user-guide video whose script is in record/scripts (or the ids given), one after another.
cd "$(dirname $0)/.."
ids=("$@"); [ ${#ids} -eq 0 ] && ids=($(ls record/scripts | grep -v '^_' | sed 's/\.mjs$//'))
for id in $ids; do env -u ELECTRON_RUN_AS_NODE ../node_modules/.bin/electron record/record.mjs $id 2>&1 | grep -E 'pictures|FAILED|not found|off screen|TIMEOUT'; done
