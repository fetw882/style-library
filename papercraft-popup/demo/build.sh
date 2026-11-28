#!/bin/bash
# 一键重渲 papercraft-popup 样片 test.mp4（1080p/30fps/15 s，H.264 yuv420p bt709 tv，自写合成音效）。
# 依赖：Python 3 + numpy + Pillow + playwright（Chrome，默认 /usr/bin/google-chrome，可用 CHROME=... 改）、ffmpeg、系统字体 Noto Sans CJK SC。
# 用法：bash build.sh [输出目录]       约 4 分钟（每帧约 0.5 s）
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="${1:-$PWD/papercraft_out}"; mkdir -p "$OUT"
cd "$HERE"
python3 render.py "$OUT"
python3 verify_motion.py "$OUT/test.mp4" | tee "$OUT/verify.txt"
echo "done -> $OUT/test.mp4"
