#!/bin/bash
# Chaîne complète : sources → bruitage du logo → voix traitées → images → vidéo finale.
# Usage : assemble.sh [rendu]   (sans « rendu », les images déjà calculées sont réutilisées)
set -e
D="$(cd "$(dirname "$0")" && pwd)"; W=/tmp/claude-0/video
"$D/sync.sh"; python3 "$D/sfx.py"; "$D/voix.sh"
if [ "$1" = "rendu" ]; then (cd $W && node render.js); fi
TOTAL=$(python3 -c "import json;print(sum(s['dur'] for s in json.load(open('$D/timeline.json'))['scenes']))")
ffmpeg -y -loglevel error -i $W/audio/sfx.wav -i $W/audio/voix.wav -filter_complex "[0:a]aformat=sample_rates=48000:channel_layouts=mono[a];[1:a]aformat=channel_layouts=mono[b];[a][b]amix=inputs=2:normalize=0,afade=t=out:st=$(python3 -c "print($TOTAL-1.5)"):d=1.5[o]" -map "[o]" -ar 48000 $W/audio/final.wav
ffmpeg -y -loglevel error -framerate 30 -i $W/frames/f%05d.jpg -i $W/audio/final.wav -c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest "$D/../bibip-presentation-darija.mp4"
echo "vidéo prête : $TOTAL s"
