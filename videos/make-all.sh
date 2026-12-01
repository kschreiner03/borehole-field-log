#!/bin/zsh
# Records, renders and publishes every user-guide video: record/all.sh, then Remotion, then publish.mjs.
cd "$(dirname $0)"
all=(v01-tour v02-first-borehole v03-soil v04-samples v05-water v07-printing v13-section v14-model v15-outputs)
# record only the ids given (default: all); render every video that has a recording
rec=("$@"); [ ${#rec} -eq 0 ] && rec=($all)
node record/meta.mjs
record/all.sh $rec || exit 1
ids=($all)
for id in $ids; do npx remotion render $id out/$id.mp4 --codec=h264 --crf=26 --audio-bitrate=96k --log=error || exit 1; echo "rendered $id"; done
node publish.mjs
