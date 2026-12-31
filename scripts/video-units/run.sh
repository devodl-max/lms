#!/usr/bin/env bash
# Fetch the opening of every lecture of the given subjects and transcribe it (resumable).
#   bash scripts/video-units/run.sh <key.json> <workdir> BBC102 BBC103 ...
set -u
KEY=$1; W=$2; shift 2
mkdir -p "$W/heads"
node scripts/video-units/fetch-heads.mjs "$KEY" "$W/heads" "$W/intros.json" "$@" --mb 30 --ahead 4 > "$W/fetch.log" 2>&1 &
FETCH=$!
while true; do
  if ls "$W/heads"/*.mp4 >/dev/null 2>&1; then
    python scripts/video-units/intros.py "$W/heads" "$W/intros.json" --seconds 90 --model base >> "$W/intros.log" 2>&1
  elif ! kill -0 $FETCH 2>/dev/null; then break
  else sleep 10; fi
done
echo "done: $(python -c "import json,sys;print(len(json.load(open(sys.argv[1],encoding='utf-8'))))" "$W/intros.json") transcribed"
