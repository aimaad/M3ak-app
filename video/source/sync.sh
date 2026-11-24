#!/bin/bash
# Copie les sources vers le dossier de rendu et fabrique scenes.js et timeline.js.
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"; DST=/tmp/claude-0/video/src
mkdir -p "$DST"
cp "$SRC"/engine.html "$SRC"/core.js "$SRC"/car.js "$SRC"/scenes_a.js "$SRC"/scenes_b.js "$SRC"/scenes_c.js "$SRC"/scenes_d.js "$DST"/
cat "$SRC"/scenes_a.js "$SRC"/scenes_b.js "$SRC"/scenes_c.js "$SRC"/scenes_d.js > "$DST"/scenes.js
python3 -c "import json,sys; print('window.TIMELINE='+json.dumps(json.load(open('$SRC/timeline.json')),ensure_ascii=False))" > "$DST"/timeline.js
cp "$SRC"/render.js "$SRC"/preview.js /tmp/claude-0/video/
echo synchronisé
