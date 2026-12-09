# Changes — Three.js Cinematic Three.js 电影感 (from michaelheina/threejs-cinematic-skill-for-agents)

| Section | Base | Now | Why |
|---|---|---|---|
| 1 Essence | Skill：画面来自光与后期，太阳色由高度算，黄金时刻 | 同；太阳锁在 12–15°（样片 12.0°）且在主体背后 | 用户 2026-12-09 要求按刚入库的 Skill 做样片入库 |
| 2 Scene | Skill 示例：科幻塔、悬浮摩托、荒原尘卷 | 原创：山谷日出、河流、松林、5 个热气球、鸟群 | 要求原创、不复刻示例片 |
| 3 Colour | Skill 的大气透过率与分离色调 | 自写实现，参考高度 34°，暗部冷亮部暖 | 冷影暖光 |
| 4 Type | 示例片有片尾字卡 | 样片无字；规定加字时放黑边或暗区、逐帧查对比 | 不复刻片尾字卡构图；用户规则：字必须清楚 |
| 5 Motion | T 的纯函数、手持、拉焦 | 同；拉焦按屈光度，有对焦呼吸 | 逐帧捕获可复现 |
| 6 Camera | 多种运镜 | 横移/低位跟拍/升降/环绕/穿林/滑动变焦，2.39:1 加黑边 | 用户规则：不只推拉 |
| 7 Sound | 示例用 ElevenLabs 音乐、Pixabay 音效 | 样片无声 | 不用授权不明的声音 |
| 9 Pitfalls | — | 加入「拉丝取错源被 Karis 平均掉」「光柱被火焰喂入」等本次踩坑 | 下一部少走弯路 |
| 10 Engine | Skill 的模块 | 按 Skill 顺序自写后期链；three.js r187 构建时下载，不入库 | 库里只放代码 |
