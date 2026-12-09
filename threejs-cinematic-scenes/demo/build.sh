#!/bin/bash
# Rebuild test.mp4 / test.jpg / styleframe.jpg for threejs-cinematic-scenes.
# Needs: a machine with a real GPU (tested: Apple M4, headless Chrome via ANGLE Metal), python3 + playwright, ffmpeg, curl.
# No frames are kept in the library; they are written to demo/frames and deleted at the end.
set -e
cd "$(dirname "$0")"
REV=0.187.0   # three.js r187 (MIT, Copyright 2010-2026 Three.js Authors), fetched, not bundled
mkdir -p vendor
[ -f vendor/three.module.js ] || curl -fsSL -o vendor/three.module.js https://unpkg.com/three@$REV/build/three.module.js
[ -f vendor/three.core.js ]   || curl -fsSL -o vendor/three.core.js   https://unpkg.com/three@$REV/build/three.core.js
python3 -m playwright --version >/dev/null 2>&1 || { echo "pip install playwright && python3 -m playwright install chromium"; exit 1; }
rm -rf frames
python3 capture.py film 1440 603 frames          # 504 frames, 2.39:1, every frame is a pure function of T
# letterbox 2.39:1 into 16:9, then the small library copy
ffmpeg -loglevel error -y -framerate 24 -i frames/f%04d.png \
  -vf "pad=1440:810:0:103:black,scale=960:540:flags=lanczos" \
  -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart -an ../test.mp4
ffmpeg -loglevel error -y -ss 6.6  -i ../test.mp4 -frames:v 1 -q:v 3 ../test.jpg
ffmpeg -loglevel error -y -ss 16.8 -i ../test.mp4 -frames:v 1 -q:v 3 ../styleframe.jpg
rm -rf frames
ls -la ../test.mp4 ../test.jpg ../styleframe.jpg
# Real-time preview instead: python3 -m http.server -d . 8000  ->  http://127.0.0.1:8000/index.html?play=1
