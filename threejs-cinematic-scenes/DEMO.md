# DEMO — Three.js 电影感 Three.js Cinematic（draft）
只是例子；换片子时换主体和地点，**不变的是方法**（逆光黄金时刻、太阳色由高度算、整条镜头链每级可见、冷影暖光、每镜一种运镜、近景虚化、一切是 T 的函数）。样片「First Light Over the Valley（山谷第一缕光）」是原创内容，与 Michael Heina 的示例片无关，没有使用其任何画面或声音。

- **test.mp4**（960×540，16:9 画布里放 **2.39:1 宽银幕**，上下黑边；24 fps，21.0 s，H.264 yuv420p，CRF 24，约 2.35 MB；**无音轨**，无 TTS、无音乐）：
  1. 0–4 s 大全景：河谷日出，镜头横移、升高、微推；太阳拉丝、远处气球、河面反光。
  2. 4–8 s 低位横移：离地 0.42 m 穿过虚化草丛，焦点从 3.2 m 的草拉到 175 m 的逆光气球。
  3. 8–11.5 s 仰拍升降：从吊篮下方升过球皮，燃烧器点火，火焰拉出横向蓝白线，太阳在旁。
  4. 11.5–15 s 环绕：长焦绕气球转半圈，鸟群掠过前景。
  5. 15–17.75 s 穿林推进：松林通道里推向远处气球，光柱从树干间射出，光尘浮动。
  6. 17.75–21 s 滑动变焦：距离 48 → 175 m、视场同步补偿，太阳在气球旁，渐出。
- **test.jpg**：6.6 s，草丛虚化前景 + 逆光气球。**styleframe.jpg**：16.8 s，松林光柱 + 远处气球。
- 镜头链每一级都能在样片里看到：MSAA 边缘、SAO（树根/吊篮接地）、光柱（第 5 镜）、横向拉丝与鬼影（第 1、3、6 镜）、动态模糊（第 2、4 镜的横移/环绕）、bloom 与 halation（太阳、火焰）、椭圆散景（第 2 镜）、桶形畸变与色差（画面边缘）、颗粒、分离色调。

## 一键重渲
```bash
# 需要真实 GPU（测试机：Apple M4，无头 Chrome 走 ANGLE Metal）、python3 + playwright、ffmpeg
bash demo/build.sh      # 下载 three.js r187 到 demo/vendor，逐帧捕获 504 帧，生成 ../test.mp4 ../test.jpg ../styleframe.jpg，然后删除帧
# 实时预览：python3 -m http.server -d demo 8000，打开 http://127.0.0.1:8000/index.html?play=1
```
- 代码：`demo/main.js`（镜头表 SHOTS、手持、拉焦、太阳位置）、`demo/world.js`（地形、河、树、草、气球、鸟、太阳色）、`demo/post.js`（整条后期链，`?dbg=ao|dof|mb|bloom|streak|shaft` 看中间缓冲）、`demo/glsl.js`（噪声、大气与阴影着色片段）、`demo/capture.py`（逐帧捕获）。
- 库里**不放渲染帧、不放 three.js 本体**，只放代码、build.sh 和上游 LICENSE。

## 自审（已知差距）
- 开场大全景偏平，缺前景层；球皮特写仍有一点 CG 感。
- 无声，所以没有演示「剪点落拍」；镜头表的切点在整秒/半秒上，接入音乐时只需改 SHOTS 的 t0/t1。

## 来源与许可
- 上游 Skill：https://github.com/michaelheina/threejs-cinematic-skill-for-agents ，MIT，Copyright (c) 2026 Michael Heina（全文见 demo/LICENSE-upstream-threejs-cinematic.txt）。仅风格/方法学习；未拷贝其代码模块；其示例音乐（ElevenLabs）与音效（Pixabay）未使用。
- three.js：MIT，Copyright 2010-2026 Three.js Authors，构建时下载。
- 样片代码、场景、镜头编排为自有原创；本条目未经 Michael Heina 认可。
