#!/bin/bash
# Renders the 960x540 test cut with Manim Community (MIT) and cuts the stills.
# Install (no root needed): micromamba create -n m -c conda-forge python=3.12 manim ffmpeg
# Needs the Noto Serif/Sans CJK SC fonts. No LaTeX required (the demo uses Text only).
# Usage: bash build.sh   (writes ../test.mp4, ../test.jpg, ../styleframe.jpg)
set -euo pipefail
cd "$(dirname "$0")"
RUN=${MANIM_RUN:-"micromamba run -n m"}
$RUN manim -r 960,540 --fps 30 --disable_caching -o raw circles_to_wave.py CirclesToWave
ffmpeg -y -loglevel error -i media/videos/circles_to_wave/540p30/raw.mp4 -c:v libx264 -crf 22 -preset slow -pix_fmt yuv420p -an -movflags +faststart ../test.mp4
ffmpeg -y -loglevel error -ss 10.9 -i ../test.mp4 -frames:v 1 -q:v 3 ../styleframe.jpg
ffmpeg -y -loglevel error -ss 7.0 -i ../test.mp4 -frames:v 1 -q:v 3 ../test.jpg
rm -rf media
