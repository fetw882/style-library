# DEMO — 手工立体纸艺 Papercraft Pop-up（draft）
只是例子；换片子时换世界、配色、纸片种类和镜头路径，**不变的是材质与运动法则**（见 STYLE.md）。不要复用它的水循环题材。

- **test.mp4**（1920×1080，30 fps，15.0 s，H.264 yuv420p bt709 tv，自写合成音效 + 和弦垫底，−14 LUFS；公开站再剥掉音轨）= 「雨，是从哪来的？」水循环小科普，无旁白：
  1. 0–1.4 s 一页平的印刷：海、沙滩、陆地三层纸从屏幕两侧滑到位，字幕纸卡翻起。
  2. 1.4–3.4 s 镜头从高处缓缓压低，山、房子、树、灌木、石头按「最近的先起」立起（每张 0.24 s 槽里滑出 + 绕折痕立起，过冲 9%，余颤）。
  3. 3.7–6.6 s 镜头平移到海：浪牌、帆船、太阳依次立起，「太阳一晒」，水汽条升起。
  4. 6.8–9.5 s 水汽折倒，云在海上立起，随镜头一起飘向山。
  5. 9.8–12 s 雨滴从云后落出，落地拍平；水纸条从山脚沿河一路铺到海。
  6. 12.3–15 s 镜头拉远，「水就这样，一圈一圈地转」。
- **test.jpg**：四宫格（2.6 s 山房树正在立起 / 5.0 s 海上立起 / 10.9 s 雨落 / 14.9 s 拉远）。
- **styleframe.jpg**：10.9 s 整帧（云、雨、房子、树、移轴虚化、字幕纸卡）。

## 一键重渲
```bash
cd demo && bash build.sh /tmp/papercraft_out      # 约 4 分钟；输出 test.mp4 + verify.txt
```
文件：`scene.html`（画布页）、`popup.js`（相机投影、纸片、地面、阴影、移轴、字幕；状态全是时间 t 的纯函数，随机种子固定）、`render.py`（Playwright 逐帧 + ffmpeg）、`sfx.py`（numpy 合成音效）、`verify_motion.py`（ffprobe 与运动检查）、`kickoff.md / shots.md / checklist.md`（按动画导演规则写的开工卡、分镜卡、自检清单）、`FONTS.md`、`LICENSE-upstream-papercraft.txt`。
注意：公开站只同步 .js/.html/.sh/.md/.json，`.py` 不在同步白名单里，完整可运行版本以本地库 `demo/` 为准。

## 与上游的关系
这是对 https://github.com/xikhar/papercraft（MIT）所教方法的**重新实现**，不是它的代码：上游用 three.js 做真 3D；本样片用 Canvas 2D 伪 3D，所以没有真阴影贴图、没有插接遮挡、没有会走路的纸偶。想要完整效果，直接装上游 skill（`npx skills add xikhar/papercraft`）。
