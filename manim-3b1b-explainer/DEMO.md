# DEMO — 3B1B 数学讲解 3B1B Math Explainer（draft）
只是例子；换片子时换概念，**不变的是讲法**（先个体后叠加、颜色即图例、每步停顿、字幕面板、滑动的镜头框）。样片内容是原创的「箭头首尾相接叠出波形」，与 3Blue1Brown 的任何视频无关。

- **test.mp4**（960×540，30 fps，14.5 s，H.264 yuv420p，CRF 22，约 0.95 MB；无音轨，无 TTS）：
  1. 0–4 s「一根箭头，转圈」：圆、基准线、刻度依次画出，蓝色箭头从圆心长出，它的高度通过虚线横连画出一条黄色正弦波。
  2. 4–9 s「再接一根」：时间放慢到 0.12×，镜头推近并跟住箭头尖；红色小圆与红色短箭头从尖上长出（更短、转得快三倍）；停顿一拍后恢复流速并拉出全景。
  3. 9–11.5 s「首尾相接，叠出新曲线」：黄点是两根箭头之和，轨迹变成新曲线；镜头缓缓拉远并平移。
  4. 11.5–14.5 s「再叠几根，画出任何形状」：绿色关键词，把特例推到一般，镜头慢拉远收尾。
- **test.jpg**：7.0 s 特写帧（红箭头从尖上长出）。**styleframe.jpg**：10.9 s 全景帧（字幕面板 + 两个量的叠加）。

## 一键重渲
```bash
# 盒子上（无 root）：
micromamba create -n m -c conda-forge python=3.12 manim ffmpeg
bash demo/build.sh          # 生成 ../test.mp4 ../test.jpg ../styleframe.jpg
```
- 代码：`demo/circles_to_wave.py`（Manim Community，只用 Text 不用 LaTeX；字体 Noto Serif/Sans CJK SC 为系统字体，不随库分发）。
- 库里**不放渲染帧**，只放代码和 build.sh；引擎本体从 conda-forge 装。

## 来源与许可
- 3b1b/manim：MIT，Copyright (c) 2020-2026 3Blue1Brown LLC；ManimCE：MIT。链接 https://github.com/3b1b/manim 。仅风格学习。
- 样片代码、字幕、配色编排为自有原创；无任何 3Blue1Brown 视频、帧、台词。
