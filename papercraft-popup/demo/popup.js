// papercraft-popup demo: 「雨，是从哪来的？」水循环小科普。
// 纯 Canvas 2D 自写：伪 3D 投影 + 铰链纸片 + 分层印刷 + 投影 + 移轴景深。全部状态是时间 t 的纯函数。
// 风格来自 xikhar/papercraft（MIT）的方法；这里没有复制它的任何代码或素材。
'use strict';
const W = 1920, H = 1080, FPS = 30, DUR = 15.0;
const TAU = Math.PI * 2, K = 0.01;                       // 印刷坐标 1 单位 = 0.01 世界单位
// ---- 常量（开工卡 kickoff.md）----
const EASE_OUT = x => 1 - Math.pow(1 - x, 3);            // 入场减速
const EASE_IN = x => x * x * x;                          // 出场加速
const EASE_SIG = x => x * x * (3 - 2 * x);               // 画内移动
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const FS_MAIN = 120, FS_SUB = 72;
const PAL = {
  page: '#EADFC5', ink: '#4A2E22', shadow: '#7B5646',
  seaA: '#9CCBC9', seaB: '#76B2BA', seaC: '#5498AA', foam: '#F7F1DF',
  landA: '#C2CE98', landB: '#AFC184', landC: '#9DB373', sand: '#E9DAAA', bed: '#D3BF92', bedEdge: '#B49C70',
  field1: '#D8CD8C', field2: '#C0CB8E', water: '#6BB3CF', water2: '#A7D6E1',
  slate: '#7F8FA8', slate2: '#95A3BA', slate3: '#AEB9CB', snow: '#F7F1E1', snow2: '#DAD7E3',
  rust: '#CF6A3F', rust2: '#E58D5F', mustard: '#E8AE45', cream: '#FBF4E2', brown: '#7E4E37', brown2: '#9C6848',
  g0: '#4F8160', g1: '#6C9A66', g2: '#8DB474', g3: '#B5CE8A', red: '#C6503F',
  lil: '#BFBCD2', lil2: '#D8D6E4', sun0: '#E58F3A', sun1: '#F2BE4A', sun2: '#F8DD87'
};
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
function rgb(a) { return 'rgb(' + a.map(v => Math.round(clamp(v, 0, 255))).join(',') + ')'; }
function mix(c1, c2, t) { const a = hex(c1), b = hex(c2); return rgb(a.map((v, i) => lerp(v, b[i], t))); }
function mixh(c1, c2, t) { const a = hex(c1), b = hex(c2); return '#' + a.map((v, i) => Math.round(lerp(v, b[i], t)).toString(16).padStart(2, '0')).join(''); }
function rgba(c, al) { const a = hex(c); return `rgba(${a[0]},${a[1]},${a[2]},${al})`; }

const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { willReadFrequently: true });
function mkCanvas() { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d', { willReadFrequently: true })]; }
const [shC, shX] = mkCanvas(), [aoC, aoX] = mkCanvas(), [tsC, tsX] = mkCanvas(), [tmC, tmX] = mkCanvas(), [fibC, fibX] = mkCanvas(), [mC, mX] = mkCanvas();

// ================= 相机 =================
const FOV = 30 * Math.PI / 180, FL = (H / 2) / Math.tan(FOV / 2);
const CAMKEYS = [ // t, 目标x, 目标z, 距离, 俯角°, 偏航°
  [0.0, 3.0, 5.5, 36, 61, 0],
  [2.4, 4.0, 6.0, 34, 52, -3],
  [4.0, -7, 2.5, 31, 50, 8],
  [5.9, -4.2, 3.6, 27, 46, 2],
  [7.4, -1, 5, 31, 46, 0],
  [9.6, 5.5, 5.5, 29, 44, -6],
  [12.0, 3, 5, 33, 47, -2],
  [15.0, 1, 4.5, 41, 51, 0]
];
function camAt(t) {
  let i = 0; while (i < CAMKEYS.length - 2 && t > CAMKEYS[i + 1][0]) i++;
  const a = CAMKEYS[i], b = CAMKEYS[i + 1], u = EASE_SIG(clamp((t - a[0]) / (b[0] - a[0])));
  const v = a.map((x, j) => lerp(x, b[j], u));
  const drift = Math.sin(t * 0.6) * 0.25;
  const T = [v[1] + drift, 0, v[2]], d = v[3], p = v[4] * Math.PI / 180, y = v[5] * Math.PI / 180;
  const pos = [T[0] + d * Math.sin(y) * Math.cos(p), T[1] + d * Math.sin(p), T[2] - d * Math.cos(y) * Math.cos(p)];
  let f = [T[0] - pos[0], T[1] - pos[1], T[2] - pos[2]]; const fl = Math.hypot(...f); f = f.map(x => x / fl);
  let r = [f[2], 0, -f[0]]; const rl = Math.hypot(...r); r = r.map(x => x / rl);
  const up = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  return { pos, f, r, up };
}
let CAM = camAt(0);
function proj(x, y, z) {
  const dx = x - CAM.pos[0], dy = y - CAM.pos[1], dz = z - CAM.pos[2];
  const zc = dx * CAM.f[0] + dy * CAM.f[1] + dz * CAM.f[2];
  const xc = dx * CAM.r[0] + dy * CAM.r[1] + dz * CAM.r[2];
  const yc = dx * CAM.up[0] + dy * CAM.up[1] + dz * CAM.up[2];
  return [W / 2 + FL * xc / zc, H / 2 - FL * yc / zc, zc];
}
const LV = (() => { const v = [-0.75, 1.0, -0.35], l = Math.hypot(...v); return v.map(x => x / l); })();
const shadowGround = (x, y, z) => [x - LV[0] / LV[1] * y, 0, z - LV[2] / LV[1] * y];

// ================= 纸片工具 =================
function layer(c, p, fill, o = {}) {
  const sh = o.sh === undefined ? 1 : o.sh;
  if (sh > 0) { c.save(); c.translate(3.2 * sh, 4.2 * sh); c.fillStyle = 'rgba(70,40,28,0.30)'; c.fill(p); c.restore(); }
  c.fillStyle = fill; c.fill(p);
  c.save(); c.clip(p); c.fillStyle = mix(fill.startsWith('#') ? fill : '#FFFFFF', '#FFFFFF', 0.55); c.fill(p); c.translate(1.7, 2.2); c.fillStyle = fill; c.fill(p); c.restore();
}
function P2(fn) { const p = new Path2D(); fn(p); return p; }
function xf(p, sx, sy, tx, ty) { const q = new Path2D(); q.addPath(p, new DOMMatrix([sx, 0, 0, sy, tx, ty])); return q; }
function ell(p, x, y, rx, ry, rot = 0) { p.moveTo(x + Math.cos(rot) * rx, y + Math.sin(rot) * rx); p.ellipse(x, y, rx, ry, rot, 0, TAU); }
function poly(pts) { return P2(p => { p.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++)p.lineTo(pts[i][0], pts[i][1]); p.closePath(); }); }
function scallopRow(p, x0, x1, y, n, depth) { // 底边向下的扇形
  const seg = (x1 - x0) / n; for (let i = 0; i < n; i++) { const a = x1 - i * seg; p.quadraticCurveTo(a - seg / 2, y + depth, a - seg, y); }
}

// ----- 各类纸片（印刷坐标，原点左上，铰链在底边 py=Hp）-----
function mkTree(rng, v) {
  const Wp = 240, Hp = 400, cx = 120;
  const pal = [[PAL.g0, PAL.g1, PAL.g2, PAL.g3], ['#5C7F57', '#7A9C60', '#9BB86C', '#C3D285'], ['#3F7468', '#5C9078', '#82AF88', '#B1CF9A']][v % 3];
  const acc = v % 3 === 1 ? PAL.mustard : (v % 3 === 0 ? PAL.red : PAL.rust2);
  const tiers = [[20, 175, 160], [95, 255, 205], [170, 335, 238]];
  const tp = (y0, y1, w, s, dy) => P2(p => { const h = (y1 - y0) * s, ww = w * s, top = y0 + dy; p.moveTo(cx, top); p.lineTo(cx + ww / 2, top + h * 0.93); const n = 5, seg = ww / n; for (let i = 0; i < n; i++) { const a = cx + ww / 2 - i * seg; p.quadraticCurveTo(a - seg / 2, top + h * 0.93 + seg * 0.6, a - seg, top + h * 0.93); } p.closePath(); });
  const trunk = poly([[cx - 17, 318], [cx + 17, 318], [cx + 19, 400], [cx - 19, 400]]);
  const leaves = []; for (let i = 0; i < 22; i++) { const t = tiers[i % 3], ty = lerp(t[0] + 40, t[1] - 18, rng()), half = (ty - t[0]) / (t[1] - t[0]) * t[2] / 2 * 0.72; leaves.push([cx + (rng() * 2 - 1) * half, ty, rng() < 0.22 ? acc : pal[3], rng() * 3]); }
  const sil = new Path2D(); sil.addPath(trunk); tiers.forEach(t => sil.addPath(tp(t[0], t[1], t[2], 1, 0)));
  return {
    Wp, Hp, sil, edge: true, draw(c) {
      layer(c, trunk, PAL.brown); c.save(); c.strokeStyle = rgba(PAL.ink, .35); c.lineWidth = 2.5; for (let y = 340; y < 400; y += 18) { c.beginPath(); c.moveTo(cx - 10, y); c.lineTo(cx + 8, y + 4); c.stroke(); } c.restore();
      tiers.forEach((t, i) => { layer(c, tp(t[0], t[1], t[2], 1, 0), pal[0]); layer(c, tp(t[0], t[1], t[2], 0.82, 10), pal[1]); layer(c, tp(t[0], t[1], t[2], 0.58, 30), pal[2]); });
      leaves.forEach(l => { const p = P2(q => ell(q, l[0], l[1], 13, 6.5, l[3])); layer(c, p, l[2], { sh: 0.5 }); });
    }
  };
}
function mkBush(rng, v) {
  const Wp = 210, Hp = 130; const lobes = [[55, 78, 52], [105, 62, 62], [158, 80, 50]];
  const base = P2(p => { lobes.forEach(l => { p.moveTo(l[0] + l[2], l[1]); p.arc(l[0], l[1], l[2], 0, TAU); }); p.rect(8, 80, 194, 50); });
  const sil = base; const c0 = v % 2 ? '#5C7F57' : PAL.g0, c1 = v % 2 ? '#7A9C60' : PAL.g1, c2 = v % 2 ? '#9BB86C' : PAL.g2;
  const ber = []; for (let i = 0; i < 9; i++)ber.push([30 + rng() * 150, 52 + rng() * 55]);
  return {
    Wp, Hp, sil, draw(c) {
      layer(c, base, c0); layer(c, P2(p => lobes.forEach(l => { p.moveTo(l[0] + l[2] * .7, l[1] - 6); p.arc(l[0], l[1] - 6, l[2] * .7, 0, TAU); })), c1); layer(c, P2(p => lobes.forEach(l => { p.moveTo(l[0] + l[2] * .4, l[1] - 14); p.arc(l[0], l[1] - 14, l[2] * .4, 0, TAU); })), c2);
      ber.forEach(b => layer(c, P2(p => { p.moveTo(b[0] + 8, b[1]); p.arc(b[0], b[1], 8, 0, TAU); }), v % 2 ? PAL.mustard : PAL.red, { sh: 0.4 }));
    }
  };
}
function mkRock(rng) {
  const Wp = 180, Hp = 120; const a = poly([[8, 118], [22, 58], [70, 14], [128, 20], [168, 66], [176, 118]]);
  return {
    Wp, Hp, sil: a, draw(c) { layer(c, a, '#9A8E86'); layer(c, poly([[22, 58], [70, 14], [128, 20], [112, 60], [60, 72]]), '#BDB2A6', { sh: .5 }); layer(c, poly([[112, 60], [128, 20], [168, 66], [176, 118], [128, 118]]), '#847870', { sh: .5 }); layer(c, P2(p => ell(p, 52, 40, 9, 5, .5)), '#D6CDBF', { sh: .3 }); }
  };
}
function mkMountain(Wp, Hp, rng, snow = true) {
  const pk = Wp * (0.42 + rng() * 0.14);
  const sail = (s, tx, ty) => P2(p => { p.moveTo(tx, ty + Hp); p.bezierCurveTo(tx + (pk - 0) * 0.15 * s, ty + Hp * 0.55, tx + pk * 0.55 * s, ty + Hp * 0.18 * (2 - s), tx + pk * s, ty + Hp * (1 - s)); p.bezierCurveTo(tx + (pk + (Wp - pk) * 0.4) * s, ty + Hp * 0.25 + Hp * (1 - s) * .5, tx + Wp * 0.9 * s, ty + Hp * 0.7, tx + Wp * s, ty + Hp); p.closePath(); });
  const base = sail(1, 0, 0);
  const cap = P2(p => { p.moveTo(pk - Wp * 0.17, Hp * 0.27); p.lineTo(pk, 0); p.lineTo(pk + Wp * 0.17, Hp * 0.27); const n = 5, seg = Wp * 0.34 / n; for (let i = 0; i < n; i++) { const x = pk + Wp * 0.17 - i * seg; p.quadraticCurveTo(x - seg / 2, Hp * 0.27 + seg * .55 * (i % 2 ? 1 : 1.6), x - seg, Hp * 0.27); } p.closePath(); });
  const ridges = []; for (let i = 0; i < 7; i++) { const t = rng(); ridges.push([pk + (rng() * 2 - 1) * Wp * .12, Hp * .3 + rng() * Hp * .25, 70 + rng() * 120, (rng() * 2 - 1) * 0.35]); }
  const pines = []; for (let i = 0; i < 9; i++)pines.push([Wp * (0.12 + rng() * 0.76), Hp * (0.8 + rng() * 0.12)]);
  return {
    Wp, Hp, sil: base, draw(c) {
      layer(c, base, PAL.slate); layer(c, sail(0.78, Wp * 0.18, Hp * 0.22), PAL.slate2, { sh: 1.4 }); layer(c, sail(0.5, Wp * 0.3, Hp * 0.5), PAL.slate3, { sh: 1.4 });
      c.save(); c.strokeStyle = rgba('#56647F', .55); c.lineWidth = 7; c.lineCap = 'round'; ridges.forEach(r => { c.beginPath(); c.moveTo(r[0], r[1]); c.lineTo(r[0] + r[3] * r[2], r[1] + r[2]); c.stroke(); }); c.restore();
      if (snow) { layer(c, cap, PAL.snow, { sh: 1.2 }); layer(c, xf(cap, 0.55, 0.6, pk * 0.45 + 4, 6), PAL.snow2, { sh: .4 }); }
      pines.forEach(q => { layer(c, poly([[q[0], q[1] - 55], [q[0] + 24, q[1]], [q[0] - 24, q[1]]]), PAL.g0, { sh: .6 }); });
    }
  };
}
function mkWave(rng, tone) {
  const Wp = 300, Hp = 130; const n = 6, seg = Wp / n;
  const top = (dy, amp) => P2(p => { p.moveTo(0, Hp); p.lineTo(0, 40 + dy); for (let i = 0; i < n; i++) p.quadraticCurveTo(seg * i + seg / 2, 40 + dy - amp, seg * (i + 1), 40 + dy); p.lineTo(Wp, Hp); p.closePath(); });
  const c0 = tone ? PAL.seaC : '#3F86A0', c1 = tone ? PAL.seaB : PAL.seaC, c2 = PAL.seaA;
  const foam = P2(p => { for (let i = 0; i < n; i++) { p.moveTo(seg * i + 12, 62); p.quadraticCurveTo(seg * i + seg / 2, 14, seg * (i + 1) - 12, 62); p.quadraticCurveTo(seg * i + seg / 2, 36, seg * i + 12, 62); } });
  return { Wp, Hp, sil: top(0, 38), draw(c) { layer(c, top(0, 38), c0); layer(c, top(34, 30), c1); layer(c, top(66, 22), c2); layer(c, foam, PAL.foam, { sh: .6 }); } };
}
function mkBoat() {
  const Wp = 230, Hp = 290; const hull = poly([[10, 200], [220, 200], [188, 262], [42, 262]]);
  const sailA = poly([[112, 24], [112, 188], [196, 188]]), sailB = poly([[102, 54], [102, 188], [40, 188]]);
  const sil = new Path2D(); sil.addPath(hull); sil.addPath(sailA); sil.addPath(sailB); sil.addPath(poly([[106, 10], [120, 10], [120, 200], [106, 200]]));
  return { Wp, Hp, sil, draw(c) { layer(c, poly([[106, 10], [118, 10], [118, 200], [106, 200]]), PAL.brown); layer(c, sailB, PAL.cream); layer(c, sailA, PAL.mustard); layer(c, poly([[118, 10], [158, 24], [118, 40]]), PAL.red, { sh: .5 }); layer(c, hull, PAL.rust); layer(c, poly([[16, 214], [214, 214], [208, 228], [22, 228]]), PAL.cream, { sh: .4 }); layer(c, P2(p => { p.moveTo(130, 245); p.arc(116, 245, 14, 0, TAU); }), PAL.mustard, { sh: .4 }); } };
}
function mkSun() {
  const Wp = 360, Hp = 400, cx = 180, cy = 180;
  const rays = (r0, r1, n, rot) => P2(p => { for (let i = 0; i < n; i++) { const a = rot + i / n * TAU, da = TAU / n * 0.3; p.moveTo(cx + Math.cos(a - da) * r0, cy + Math.sin(a - da) * r0); p.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); p.lineTo(cx + Math.cos(a + da) * r0, cy + Math.sin(a + da) * r0); p.closePath(); } });
  const disc = r => P2(p => { p.moveTo(cx + r, cy); p.arc(cx, cy, r, 0, TAU); });
  const stem = poly([[cx - 22, cy + 60], [cx + 22, cy + 60], [cx + 22, Hp], [cx - 22, Hp]]);
  const sil = new Path2D(); sil.addPath(stem); sil.addPath(rays(80, 172, 14, 0)); sil.addPath(disc(100));
  return { Wp, Hp, sil, draw(c) { layer(c, stem, '#C58A4A'); layer(c, rays(80, 172, 14, 0), PAL.sun0); layer(c, rays(80, 140, 14, TAU / 28), PAL.mustard, { sh: .6 }); layer(c, disc(104), PAL.sun0); layer(c, disc(86), PAL.sun1); layer(c, disc(56), PAL.sun2, { sh: .6 }); } };
}
function mkCloud(tone) {
  const Wp = 540, Hp = 600; const L = [[120, 190, 92], [225, 130, 112], [335, 126, 106], [425, 188, 86]];
  const body = (s, dx, dy) => P2(p => { L.forEach(l => { p.moveTo(270 + (l[0] - 270) * s + dx + l[2] * s, l[1] * s + dy + (1 - s) * 90); p.arc(270 + (l[0] - 270) * s + dx, l[1] * s + dy + (1 - s) * 90, l[2] * s, 0, TAU); }); p.roundRect(270 + (60 - 270) * s + dx, (180) * s + dy + (1 - s) * 90, 420 * s, 100 * s, 50 * s); });
  const stem = poly([[252, 250], [288, 250], [288, Hp], [252, Hp]]);
  const c0 = tone ? '#8D97B4' : PAL.lil, c1 = tone ? '#B1B9CF' : PAL.snow2, c2 = tone ? '#CDD3E2' : PAL.cream;
  const sil = new Path2D(); sil.addPath(stem); sil.addPath(body(1, 0, 0));
  return { Wp, Hp, sil, draw(c) { layer(c, stem, tone ? '#7F89A6' : '#A9A5C2'); layer(c, body(1, 0, 0), c0); layer(c, body(0.93, 0, -8), c1, { sh: .8 }); layer(c, body(0.7, 0, -26), c2, { sh: .8 }); c.save(); c.strokeStyle = rgba(tone ? '#6E7896' : '#9A97B8', .6); c.lineWidth = 6; c.lineCap = 'round'; [[150, 215, 60], [300, 232, 70], [395, 214, 44]].forEach(a => { c.beginPath(); c.arc(a[0], a[1], a[2] * .5, Math.PI * .1, Math.PI * .9); c.stroke(); }); c.restore(); } };
}
function mkVapour(rng) {
  const Wp = 200, Hp = 520; const ph = rng() * 3;
  const ribbon = (w, off) => P2(p => { const pts = []; for (let i = 0; i <= 26; i++) { const y = Hp - i * (Hp - 20) / 26, t = i / 26; pts.push([100 + 52 * Math.sin(t * 7 + ph) * (0.5 + t * 0.6) + off, y, w * (1 - t * 0.55)]); } p.moveTo(pts[0][0] - pts[0][2] / 2, pts[0][1]); pts.forEach(q => p.lineTo(q[0] - q[2] / 2, q[1])); for (let i = pts.length - 1; i >= 0; i--)p.lineTo(pts[i][0] + pts[i][2] / 2, pts[i][1]); p.closePath(); });
  const bub = []; for (let i = 0; i < 6; i++) { const t = (i + .5) / 6, y = Hp - t * (Hp - 20); bub.push([100 + 52 * Math.sin(t * 7 + ph) * (.5 + t * .6), y, 11 + rng() * 6]); }
  return { Wp, Hp, sil: ribbon(80, 0), draw(c) { layer(c, ribbon(80, 0), '#BFDDE3'); layer(c, ribbon(54, 0), '#DDEEF0', { sh: .6 }); bub.forEach(b => layer(c, P2(p => { p.moveTo(b[0] + b[2], b[1]); p.arc(b[0], b[1], b[2], 0, TAU); }), PAL.cream, { sh: .4 })); } };
}
function mkDrop() {
  const Wp = 70, Hp = 100; const d = P2(p => { p.moveTo(35, 2); p.bezierCurveTo(48, 30, 66, 52, 66, 68); p.arc(35, 68, 31, 0, Math.PI, false); p.bezierCurveTo(4, 52, 22, 30, 35, 2); p.closePath(); });
  return { Wp, Hp, sil: d, draw(c) { layer(c, d, '#4E8FB8'); layer(c, xf(d, .66, .66, 12, 28), '#79B5D8', { sh: .4 }); layer(c, P2(p => ell(p, 24, 66, 5, 10, .4)), PAL.cream, { sh: 0 }); } };
}
function mkHouse(v) {
  const Wp = 310, Hp = 300; const roofC = v ? '#6E8FB0' : PAL.rust, roofD = v ? '#58779A' : '#B35330';
  const wall = poly([[44, 130], [266, 130], [266, 300], [44, 300]]), roof = poly([[12, 144], [155, 28], [298, 144]]);
  const sil = new Path2D(); sil.addPath(wall); sil.addPath(roof); sil.addPath(poly([[214, 40], [250, 40], [250, 110], [214, 110]]));
  return {
    Wp, Hp, sil, draw(c) {
      layer(c, poly([[214, 40], [250, 40], [250, 110], [214, 110]]), PAL.red); layer(c, wall, PAL.cream); layer(c, roof, roofC);
      c.save(); c.strokeStyle = roofD; c.lineWidth = 6; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(12 + i * 22, 144 - i * 28); c.lineTo(298 - i * 22, 144 - i * 28); c.stroke(); } c.restore();
      layer(c, poly([[122, 204], [178, 204], [178, 300], [122, 300]]), PAL.brown); layer(c, poly([[62, 166], [108, 166], [108, 210], [62, 210]]), PAL.mustard, { sh: .6 }); layer(c, poly([[202, 166], [248, 166], [248, 210], [202, 210]]), PAL.mustard, { sh: .6 });
      c.save(); c.strokeStyle = PAL.brown; c.lineWidth = 4; [[85, 166, 85, 210], [62, 188, 108, 188], [225, 166, 225, 210], [202, 188, 248, 188]].forEach(l => { c.beginPath(); c.moveTo(l[0], l[1]); c.lineTo(l[2], l[3]); c.stroke(); }); c.restore();
    }
  };
}
function mkTuft(rng) {
  const Wp = 320, Hp = 280; const blades = []; for (let i = 0; i < 11; i++) { const x = 20 + i * 28 + rng() * 12, h = 120 + rng() * 150, lean = (rng() * 2 - 1) * 40; blades.push([x, h, lean, i % 3]); }
  const bl = b => P2(p => { p.moveTo(b[0] - 17, Hp); p.quadraticCurveTo(b[0] - 8 + b[2] * .3, Hp - b[1] * .55, b[0] + b[2], Hp - b[1]); p.quadraticCurveTo(b[0] + 8 + b[2] * .3, Hp - b[1] * .55, b[0] + 17, Hp); p.closePath(); });
  const sil = new Path2D(); blades.forEach(b => sil.addPath(bl(b)));
  const fl = [[88, 80, PAL.mustard], [220, 60, PAL.rust2]];
  return { Wp, Hp, sil, draw(c) { blades.forEach(b => layer(c, bl(b), [PAL.g0, PAL.g1, PAL.g2][b[3]], { sh: .7 })); fl.forEach(f => { layer(c, P2(p => { p.moveTo(f[0] + 28, f[1]); p.arc(f[0], f[1], 28, 0, TAU); }), f[2], { sh: .8 }); layer(c, P2(p => { p.moveTo(f[0] + 11, f[1]); p.arc(f[0], f[1], 11, 0, TAU); }), PAL.cream, { sh: .3 }); }); } };
}

// ================= 世界：地面 =================
const RIVER = [[7.5, 6.8], [5.2, 5.4], [3.0, 4.2], [1.6, 2.6], [-0.4, 1.9], [-2.2, 1.0], [-3.8, 1.2], [-5.2, 1.1]];
function distSeg(px, pz, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz)); return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t)); }
function riverDist(x, z) { let m = 1e9; for (let i = 0; i < RIVER.length - 1; i++)m = Math.min(m, distSeg(x, z, RIVER[i], RIVER[i + 1])); return m; }
function shore(z) { return -3.6 + 1.1 * Math.sin(z * 0.45) + 0.5 * Math.sin(z * 1.3 + 1); }
function tornPoly(pts, rng, amp = 0.09, step = 0.5) { // 闭合折线 -> 带纸边抖动的点
  const out = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)); for (let j = 0; j < n; j++) { const t = j / n; out.push([lerp(a[0], b[0], t) + (rng() - .5) * amp * 2, lerp(a[1], b[1], t) + (rng() - .5) * amp * 2]); } } return out;
}
const GR = rngOf(7);
function seaPoly(off, zmin = -30, zmax = 90) { const pts = []; for (let z = zmin; z <= zmax; z += 1.0)pts.push([shore(z) - off + 0.5 * Math.sin(z * .8 + off), z]); pts.push([-90, zmax], [-90, zmin]); return tornPoly(pts, GR, .07, .8); }
const GROUND = [ // 画家顺序：下到上
  { id: 'seaA', pts: seaPoly(0.0), fill: PAL.seaA, side: 'L', t0: 0.0 },
  { id: 'seaB', pts: seaPoly(1.5), fill: PAL.seaB, side: 'L', t0: 0.15 },
  { id: 'seaC', pts: seaPoly(4.2), fill: PAL.seaC, side: 'L', t0: 0.3 },
  { id: 'sand', pts: (() => { const p = []; for (let z = -30; z <= 90; z += 1.0)p.push([shore(z) + 0.6, z]); p.push([90, 90], [90, -30]); return tornPoly(p, GR, .07, .8); })(), fill: PAL.sand, side: 'R', t0: 0.1 },
  { id: 'landA', pts: (() => { const p = []; for (let z = -30; z <= 90; z += 1.0)p.push([shore(z) + 1.7 + .5 * Math.sin(z * .9 + 2), z]); p.push([90, 90], [90, -30]); return tornPoly(p, GR, .07, .8); })(), fill: PAL.landA, side: 'R', t0: 0.25 },
  { id: 'landB', pts: tornPoly([[2, 7.5], [8, 6], [16, 7.5], [30, 9], [60, 12], [60, 90], [-10, 90], [-6, 40], [-2, 14]], GR, .12, .8), fill: PAL.landB, side: 'R', t0: 0.4 },
  { id: 'landC', pts: tornPoly([[-4, 12], [6, 10.2], [18, 11], [40, 12.5], [40, 90], [-8, 90]], GR, .12, .8), fill: PAL.landC, side: 'R', t0: 0.5 },
  { id: 'f1', pts: tornPoly([[10, 0.5], [16, 0.2], [17, 3.4], [11, 3.9]], GR, .05, .6), fill: PAL.field1, side: 'R', t0: 0.55, small: true },
  { id: 'f2', pts: tornPoly([[11.4, 4.3], [17.4, 3.8], [18, 6.6], [12.2, 7.1]], GR, .05, .6), fill: PAL.field2, side: 'R', t0: 0.6, small: true },
  { id: 'f3', pts: tornPoly([[-1, -3], [5, -3.4], [6, -0.6], [0, 0]], GR, .05, .6), fill: PAL.field2, side: 'R', t0: 0.6, small: true },
];
function riverPoly(p, hw, tail) { // 河带多边形，p=0..1 为推进比例
  const pts = RIVER.map(a => [a[0], a[1]]); let total = 0; const seg = []; for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(l); total += l; }
  let need = total * p; const L = [], R = [];
  const norm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  let acc = 0; const samp = [];
  for (let i = 0; i < pts.length - 1 && acc < need; i++) {
    const n = Math.max(2, Math.round(seg[i] / 0.35)); for (let j = 0; j <= n; j++) { const d = j / n * seg[i]; if (acc + d > need + 1e-6) break; samp.push([lerp(pts[i][0], pts[i + 1][0], j / n), lerp(pts[i][1], pts[i + 1][1], j / n), norm(pts[i], pts[i + 1])]); }
    acc += seg[i];
  }
  if (samp.length < 2) return null;
  const w = k => hw * (0.78 + 0.22 * Math.sin(k * 0.7 + 1.2)) * (tail === false ? 1 : 1);
  samp.forEach((s, k) => { L.push([s[0] + s[2][0] * w(k), s[1] + s[2][1] * w(k)]); R.push([s[0] - s[2][0] * w(k), s[1] - s[2][1] * w(k)]); });
  return L.concat(R.reverse());
}
function projPath(pts, dx = 0, dz = 0) { const p = new Path2D(); pts.forEach((q, i) => { const s = proj(q[0] + dx, 0, q[1] + dz); i ? p.lineTo(s[0], s[1]) : p.moveTo(s[0], s[1]); }); p.closePath(); return p; }
// 地面小印花（草簇/海浪弧线）
const MOTIFS = (() => { const r = rngOf(31), out = []; for (let i = 0; i < 520; i++) { const z = -14 + r() * 60, x = -30 + r() * 62; const sea = x < shore(z) - 0.3; if (!sea && riverDist(x, z) < 1.3) continue; out.push({ x, z, sea, s: 0.25 + r() * 0.3, rot: r() * TAU }); } return out; })();
function groundOffset(g, t) { // 地面纸层滑入
  const u = EASE_OUT(clamp((t - g.t0) / 1.1)), d = (1 - u); return g.side === 'L' ? [-24 * d, 0] : [24 * d, 0];
}
function drawGround(t) {
  mX.fillStyle = PAL.page; mX.fillRect(0, 0, W, H);
  const c = mX;
  GROUND.forEach(g => {
    const o = groundOffset(g, t); if (o[0] === 0 && !(t < g.t0 + 1.2)) { } const p = projPath(g.pts, o[0], o[1]);
    // 脚下短投影（光自左上：往右、往里）
    c.save(); c.translate(3.5, -3.5); c.fillStyle = 'rgba(80,50,35,0.22)'; c.fill(projPath(g.pts, o[0] + 0.18, o[1] + 0.12)); c.restore();
    c.fillStyle = g.fill; c.fill(p);
    c.save(); c.clip(p); c.translate(2, 2); c.strokeStyle = 'rgba(255,255,255,0.38)'; c.lineWidth = 2.2; c.stroke(p); c.restore();
    c.strokeStyle = rgba(PAL.ink, .5); c.lineWidth = 1.5; c.stroke(p);
    if (g.id === 'landA') { c.save(); c.clip(p); drawLandMotifs(c, o); c.restore(); }
    if (g.id === 'seaC') { c.save(); c.clip(p); drawSeaMotifs(c, o); c.restore(); }
    if (g.id === 'landC') drawBed(c, o);
  });
  drawWater(c, t);
}
function drawLandMotifs(c, o) {
  MOTIFS.forEach(m => { if (m.sea || m.z < -6) return; const a = proj(m.x + o[0], 0, m.z + o[1]); if (a[0] < -50 || a[0] > W + 50 || a[1] < -50 || a[1] > H + 50) return; const b = proj(m.x + o[0] + m.s, 0, m.z + o[1]), r = Math.hypot(b[0] - a[0], b[1] - a[1]); c.save(); c.translate(a[0], a[1]); c.scale(1, 0.62); c.rotate(m.rot); c.fillStyle = 'rgba(90,125,80,0.55)'; c.beginPath(); c.ellipse(0, 0, r, r * 0.45, 0, 0, TAU); c.fill(); c.restore(); });
}
function drawSeaMotifs(c, o) {
  MOTIFS.forEach(m => { if (!m.sea) return; const a = proj(m.x + o[0], 0, m.z + o[1]); if (a[0] < -50 || a[0] > W + 50 || a[1] < -50 || a[1] > H + 50) return; const b = proj(m.x + m.s * 2.2, 0, m.z), r = Math.hypot(b[0] - a[0], b[1] - a[1]); c.save(); c.translate(a[0], a[1]); c.scale(1, .6); c.strokeStyle = 'rgba(247,241,223,0.7)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, r, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); c.restore(); });
}
function drawBed(c, o) { // 干河床（沙色凹槽），跟着陆地纸层一起滑入
  const p = projPath(riverPoly(1, 0.85), o[0], o[1]);
  c.fillStyle = PAL.bedEdge; c.fill(p); const q = projPath(riverPoly(1, 0.72), o[0], o[1]); c.fillStyle = PAL.bed; c.fill(q);
  c.save(); c.clip(p); c.translate(2.5, 3); c.strokeStyle = 'rgba(80,55,35,0.35)'; c.lineWidth = 4; c.stroke(p); c.restore();
  c.strokeStyle = rgba(PAL.ink, .45); c.lineWidth = 1.5; c.stroke(p);
}
const WATER_T0 = 10.5, WATER_T1 = 13.4;
function drawWater(c, t) {
  const pr = EASE_SIG(clamp((t - WATER_T0) / (WATER_T1 - WATER_T0))); if (pr <= 0.001) return;
  // 水纸条从山脚（河头）被拉出，一路铺到海边；尖端是剪口
  const pts = riverPoly(pr, 0.74); if (!pts) return; const p = projPath(pts);
  c.save(); c.translate(2, -2); c.fillStyle = 'rgba(40,70,90,0.25)'; c.fill(p); c.restore();
  c.fillStyle = PAL.water; c.fill(p);
  const pts2 = riverPoly(pr, 0.5); if (pts2) { c.fillStyle = PAL.water2; c.fill(projPath(pts2)); }
  c.save(); c.clip(p); c.translate(2, 2); c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 2.2; c.stroke(p); c.restore();
  c.strokeStyle = rgba(PAL.ink, .5); c.lineWidth = 1.5; c.stroke(p);
  // 水面的纸浪纹，随水推进缓慢前移
  let total = 0; const segl = []; for (let i = 0; i < RIVER.length - 1; i++) { const l = Math.hypot(RIVER[i + 1][0] - RIVER[i][0], RIVER[i + 1][1] - RIVER[i][1]); segl.push(l); total += l; }
  c.save(); c.clip(p); c.strokeStyle = 'rgba(247,241,223,.85)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let d = (t * 0.9) % 1.6; d < total * pr; d += 1.6) { let acc = 0, i = 0; while (i < segl.length - 1 && acc + segl[i] < d) { acc += segl[i]; i++; } const u = (d - acc) / segl[i], x = lerp(RIVER[i][0], RIVER[i + 1][0], u), z = lerp(RIVER[i][1], RIVER[i + 1][1], u); const a = proj(x - 0.25, 0, z), b = proj(x + 0.25, 0, z); c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo((a[0] + b[0]) / 2, a[1] - 5, b[0], b[1]); c.stroke(); }
  c.restore();
}

// ================= 世界：纸片 =================
const cards = [];
let cardId = 0;
function addCard(piece, o) { const c = Object.assign({ id: cardId++, x: 0, z: 0, yaw: 0, y: 0, t0: 99, t1: 999, piece, sway: 1.2, swayF: 0.5, swayP: 0, ao: true }, o); cards.push(c); return c; }
const CUE = []; // 声音线索 {t, kind, size, x}
function riseGroup(list, t0, step, cue) { list.forEach((c, i) => c.t0 = t0 + i * step); if (cue !== false) CUE.push({ t: t0 + 0.12, kind: 'flap', size: Math.min(1, 0.5 + list.length * 0.06), x: list[0].x }); }
const RN = rngOf(2026);
// 山
const mts = [
  addCard(mkMountain(900, 650, RN), { x: 3.0, z: 11.5, yaw: 0.0, sway: 0 }),
  addCard(mkMountain(1100, 860, RN), { x: 8.8, z: 12.5, yaw: 0.0, sway: 0 }),
  addCard(mkMountain(820, 520, RN), { x: -0.5, z: 14.0, yaw: 0, sway: 0 }),
  addCard(mkMountain(780, 540, RN), { x: 15.0, z: 12.0, yaw: 0, sway: 0 }),
];
riseGroup([mts[2], mts[0], mts[3], mts[1]].sort((a, b) => a.z - b.z), 1.4, 0.16);
// 房子
const houses = [addCard(mkHouse(0), { x: 5.2, z: 8.6, yaw: 0.06, sway: 0 }), addCard(mkHouse(1), { x: 11.6, z: 5.8, yaw: -0.1, sway: 0 })];
riseGroup(houses, 1.9, 0.15);
// 树（交叉双片）、灌木、石头
const placed = [[5.2, 8.6, 2.2], [11.6, 5.8, 2.2]];
function spot(rng, xr, zr, minD, rr) { for (let k = 0; k < 400; k++) { const x = lerp(xr[0], xr[1], rng()), z = lerp(zr[0], zr[1], rng()); if (riverDist(x, z) < rr + 0.9) continue; if (x < shore(z) + 2.4) continue; if (placed.some(p => Math.hypot(p[0] - x, p[1] - z) < minD + p[2])) continue; placed.push([x, z, minD]); return [x, z]; } return null; }
const treeCards = [], treeGroups = [];
const TR = rngOf(99);
for (let i = 0; i < 15; i++) {
  const s = spot(TR, [0, 17], [-0.5, 10.5], 1.5, 1.0); if (!s) continue; const piece = mkTree(TR, i), sc = 0.8 + TR() * 0.4, yaw = TR() * 0.5 - 0.25 + Math.PI / 4;
  const a = addCard(piece, { x: s[0], z: s[1], yaw: yaw, sc, sway: 1.3, swayF: 0.45 + TR() * .3, swayP: TR() * 6 }), b = addCard(piece, { x: s[0], z: s[1], yaw: yaw + Math.PI / 2, sc, sway: 1.3, swayF: a.swayF, swayP: a.swayP, ao: false });
  treeGroups.push([a, b]); treeCards.push(a, b);
}
treeGroups.sort((p, q) => p[0].z - q[0].z);
treeGroups.forEach((g, i) => { g[0].t0 = g[1].t0 = 2.1 + i * 0.07; }); CUE.push({ t: 2.25, kind: 'flap', size: 0.9, x: 6 }, { t: 2.8, kind: 'flap', size: 0.7, x: 9 });
const bushes = [], BR = rngOf(5);
for (let i = 0; i < 9; i++) { const s = spot(BR, [0, 18], [-1.5, 9.5], 1.0, 0.7); if (!s) continue; bushes.push(addCard(mkBush(BR, i), { x: s[0], z: s[1], yaw: (BR() - .5) * .3, sc: 0.7 + BR() * 0.35, sway: .6, swayP: BR() * 6 })); }
bushes.sort((a, b) => a.z - b.z).forEach((c, i) => c.t0 = 2.6 + i * 0.07);
const rocks = []; for (let i = 0; i < 6; i++) { const s = spot(BR, [-1, 16], [-2, 9], 0.9, 0.6); if (!s) continue; rocks.push(addCard(mkRock(BR), { x: s[0], z: s[1], yaw: (BR() - .5) * .5, sc: .7 + BR() * .5, sway: 0 })); }
rocks.sort((a, b) => a.z - b.z).forEach((c, i) => c.t0 = 2.9 + i * 0.07);
// 海：浪牌 + 船
const waves = [], WR = rngOf(11);
[[-6.4, 6.5], [-9, 5], [-7.6, 2.5], [-11, 2.0], [-6.2, -0.2], [-9.5, -1.2], [-12.5, 6.5], [-13.5, 0.5]].forEach((p, i) => waves.push(addCard(mkWave(WR, i % 2), { x: p[0], z: p[1], yaw: (WR() - .5) * .2, sc: 0.9 + WR() * .4, sway: 1.6, swayF: .5 + WR() * .3, swayP: WR() * 6 })));
waves.sort((a, b) => a.z - b.z); riseGroup(waves, 3.7, 0.09, false); CUE.push({ t: 3.85, kind: 'flap', size: .8, x: -8 });
const boats = [addCard(mkBoat(), { x: -8.2, z: 3.6, yaw: 0.1, sc: .85, sway: 2.2, swayF: .55 }), addCard(mkBoat(), { x: -12.2, z: 4.6, yaw: -0.15, sc: .65, sway: 2.2, swayF: .45, swayP: 2 })];
boats.forEach((b, i) => b.t0 = 4.3 + i * 0.2); CUE.push({ t: 4.4, kind: 'flap', size: .6, x: -9 });
// 太阳
const sun = addCard(mkSun(), { x: -10.8, z: 7.0, yaw: 0, sc: 1.25, sway: 0.8, swayF: 0.25 }); sun.t0 = 4.5; CUE.push({ t: 4.65, kind: 'flap', size: 1, x: -12 });
// 水汽
const vap = [], VR = rngOf(21);
[[-8.4, 4.8], [-6.9, 6.4], [-10.4, 3.2], [-9.4, 7.4]].forEach((p, i) => { const v = addCard(mkVapour(VR), { x: p[0], z: p[1], yaw: 0, sc: 1.15 + VR() * .4, sway: 2.4, swayF: .5 + VR() * .3, swayP: VR() * 6, ao: false }); v.t0 = 5.3 + i * 0.28; v.t1 = 7.5 + i * 0.1; vap.push(v); }); CUE.push({ t: 5.45, kind: 'flap', size: .5, x: -8 }, { t: 6.2, kind: 'flap', size: .5, x: -8 });
// 云（先在海上成形，再随风飘向山）
function cloudX(c, t) { const u = EASE_SIG(clamp((t - c.dr0) / c.drD)); return lerp(c.x0, c.x1, u); }
const clouds = [];
[[-7.5, 8.6, 6.2, 7.2, 9.7, 2.5, 1], [-10.5, 4.5, 4.2, 7.4, 9.9, 2.6, 0], [-4.5, 11.5, 5.6, 7.6, 10.0, 2.4, 0]].forEach((o, i) => { const c = addCard(mkCloud(o[6]), { x: o[0], z: o[2], yaw: 0, sc: [1.0, .72, .8][i], sway: 0.6, swayF: .3, swayP: i * 2, ao: false }); c.x0 = o[0]; c.x1 = o[1]; c.dr0 = o[3]; c.drD = o[5]; c.t0 = 6.8 + i * 0.25; clouds.push(c); }); CUE.push({ t: 6.95, kind: 'flap', size: .9, x: -6 });
clouds[0].x1 = 8.8; clouds[0].z = 6.2; clouds[1].x1 = 5.0; clouds[1].z = 5.0; clouds[2].x1 = 12.6; clouds[2].z = 6.0;
// 雨滴
const drops = [], DR = rngOf(77), dropPiece = mkDrop();
for (let i = 0; i < 18; i++) { const src = i % 3 === 2 ? clouds[2] : clouds[0]; const cx = src.x1 + (DR() * 2 - 1) * 1.7; const d = addCard(dropPiece, { x: cx, z: src.z + 0.5 + DR() * 1.2, yaw: 0, sc: 1.3 + DR() * 0.4, sway: 0, ao: false }); d.fall0 = 9.9 + i * 0.2 + DR() * 0.08; d.y0 = (src === clouds[0] ? 6.9 : 6.1); d.land = 0; drops.push(d); }
drops.forEach(d => { const fallT = Math.sqrt(2 * d.y0 / 20); d.land = d.fall0 + fallT; CUE.push({ t: d.land, kind: 'plink', size: .5, x: d.x }); });
// 前景草簇（会被景深糊掉，压住画面底边）
const tufts = [], FR = rngOf(55);
[[-14, -3.3], [-8, -3.8], [-2, -4.3], [4, -3.6], [10, -4], [16, -3.4], [22, -3.9]].forEach((p, i) => { const f = addCard(mkTuft(FR), { x: p[0], z: p[1], yaw: 0, sc: 0.95 + FR() * .35, sway: 1.8, swayF: .35, swayP: FR() * 6 }); tufts.push(f); });
tufts.forEach((f, i) => f.t0 = 1.4 + i * 0.12);

// ---- 卡片状态 ----
function riseAngle(s) { if (s <= 0) return 0; const T1 = 0.30; if (s < T1) { return 90 * EASE_OUT(s / T1) * 1.09; } const q = s - T1; return 90 + 8.1 * Math.exp(-5.2 * q) * Math.cos(TAU * 4.5 * q); }
function stateOf(c, t) {
  const hw = c.piece.Hp * K * (c.sc || 1);
  if (c.fall0 !== undefined) { // 雨滴：从云后面落出，落地向前拍平成水渍
    if (t < c.fall0) return null;
    const s = t - c.fall0, land = c.land - c.fall0;
    if (s < land) return { a: 90, d: 0, y: Math.max(0, c.y0 - 10 * s * s), x: c.x, z: c.z };
    const q = (t - c.land) / 0.28; const a = 90 * (1 - EASE_IN(clamp(q))); return { a: a + (q > 1 ? 0 : 0), d: 0, y: 0, x: c.x, z: c.z };
  }
  if (t < c.t0) return null;
  let a, d = 0;
  const sl = (t - c.t0) / 0.24; d = (1 - EASE_SIG(clamp(sl))) * hw;
  a = riseAngle(t - c.t0 - 0.14);
  if (t > c.t0 + 1.2 && c.sway) a += c.sway * Math.sin(TAU * c.swayF * t + c.swayP) * clamp((t - c.t0 - 1.2) / 0.8);
  if (t > c.t1) { const q = (t - c.t1) / 0.45; if (q >= 1.35) return null; a = lerp(a, 0, EASE_IN(clamp(q))); if (q > 1) d = EASE_IN(clamp((q - 1) / 0.35)) * hw; }
  const x = c.x0 !== undefined ? cloudX(c, t) : c.x;
  const bob = c.x0 !== undefined && t > c.t0 + 1 ? Math.sin(t * 1.4 + c.swayP) * 0.08 : 0;
  return { a, d, y: bob * 0, x, z: c.z };
}
function cardGeom(c, s) {
  const k = K * (c.sc || 1), a = s.a * Math.PI / 180, Wp = c.piece.Wp, Hp = c.piece.Hp;
  const R = [Math.cos(c.yaw), 0, Math.sin(c.yaw)], Fd = [-Math.sin(c.yaw), 0, Math.cos(c.yaw)];
  const V = [Fd[0] * Math.cos(a), Math.sin(a), Fd[2] * Math.cos(a)];
  const w = (px, py) => { const u = (px - Wp / 2) * k, v = (Hp - py) * k - s.d; return [s.x + R[0] * u + V[0] * v, s.y + R[1] * u + V[1] * v, s.z + R[2] * u + V[2] * v]; };
  return { w, R, V, k, Wp, Hp, a };
}
function matFor(g, mapFn) { // 以铰链中心为锚的仿射：竖向用首尾割线，横向用中段差分
  const A = mapFn(g.w(g.Wp / 2, g.Hp)), T = mapFn(g.w(g.Wp / 2, 0)), L = mapFn(g.w(g.Wp / 2 - 50, g.Hp / 2)), Rr = mapFn(g.w(g.Wp / 2 + 50, g.Hp / 2));
  const bx = (Rr[0] - L[0]) / 100, by = (Rr[1] - L[1]) / 100, cx = (A[0] - T[0]) / g.Hp, cy = (A[1] - T[1]) / g.Hp;
  return [bx, by, cx, cy, A[0] - bx * (g.Wp / 2) - cx * g.Hp, A[1] - by * (g.Wp / 2) - cy * g.Hp];
}
const camMap = p => proj(p[0], p[1], p[2]);
const shMap = p => { const q = shadowGround(p[0], p[1], p[2]); return proj(q[0], 0, q[2]); };
function litOf(g, c) {
  const N = [g.R[1] * g.V[2] - g.R[2] * g.V[1], g.R[2] * g.V[0] - g.R[0] * g.V[2], g.R[0] * g.V[1] - g.R[1] * g.V[0]];
  const nl = Math.hypot(...N) || 1; let n = N.map(x => x / nl); if (n[2] > 0 && Math.abs(g.a) < 200) { /* 朝向相机一侧 */ } const toCam = [CAM.pos[0] - 0, CAM.pos[1], CAM.pos[2] - c.z]; if (n[0] * toCam[0] + n[1] * toCam[1] + n[2] * toCam[2] < 0) n = n.map(x => -x);
  const d = n[0] * LV[0] + n[1] * LV[1] + n[2] * LV[2]; const lit = clamp((d + 0.3) / 1.3 + 0.26, 0, 1); return 0.70 + 0.30 * lit;
}
function drawCard(c, s, c2) {
  const g = cardGeom(c, s), m = matFor(g, camMap), p = c.piece, sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  const edge = 2.1 / Math.max(sc, 0.05);
  c2.save(); c2.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  const clipY = p.Hp - s.d / g.k; c2.beginPath(); c2.rect(-60, -60, p.Wp + 120, clipY + 60); c2.clip();
  c2.lineJoin = 'round'; c2.strokeStyle = rgba(PAL.ink, .88); c2.lineWidth = edge * 2; c2.stroke(p.sil);
  c2.save(); c2.clip(p.sil); p.draw(c2); c2.restore();
  // 明暗：整张按此刻朝向变深或变亮（正片叠底）
  const f = litOf(g, c); c2.globalCompositeOperation = 'multiply'; c2.fillStyle = `rgb(${255 * f},${250 * f},${242 * f})`; c2.fill(p.sil); c2.globalCompositeOperation = 'source-over';
  c2.restore();
}
function drawShadowOf(c, s) {
  const g = cardGeom(c, s), m = matFor(g, shMap); const p = c.piece;
  shX.save(); shX.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
  const clipY = p.Hp - s.d / g.k; shX.beginPath(); shX.rect(-60, -60, p.Wp + 120, clipY + 60); shX.clip(); shX.fillStyle = PAL.shadow; shX.fill(p.sil); shX.restore();
  if (c.ao && s.y < 0.05) { // 贴地处暗一圈
    const a = proj(...g.w(0.1 * p.Wp, p.Hp)), b = proj(...g.w(0.9 * p.Wp, p.Hp)); aoX.strokeStyle = 'rgba(70,40,25,0.85)'; aoX.lineCap = 'round'; aoX.lineWidth = 9 * (c.sc || 1); aoX.beginPath(); aoX.moveTo(a[0], a[1] + 2); aoX.lineTo(b[0], b[1] + 2); aoX.stroke();
  }
}

// ================= 景深（移轴）、纸纤维、字幕 =================
function smooth(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }
function makeMask(y0, y1, y2, y3, y4, y5) { } // (占位)
const MASKS = {};
function buildMasks() {
  [['A', [[0, 1], [.14, 1], [.30, 0], [.72, 0], [.88, 1], [1, 1]]], ['B', [[0, 1], [.03, 1], [.17, 0], [.85, 0], [.97, 1], [1, 1]]]].forEach(([k, st]) => {
    const [c, x] = mkCanvas(); const g = x.createLinearGradient(0, 0, 0, H); st.forEach(s => g.addColorStop(s[0], `rgba(0,0,0,${s[1]})`)); x.fillStyle = g; x.fillRect(0, 0, W, H); MASKS[k] = c;
  });
}
function buildFibre() {
  const r = rngOf(123); fibX.fillStyle = 'rgb(128,128,128)'; fibX.fillRect(0, 0, W, H);
  for (let i = 0; i < 34000; i++) { const x = r() * W, y = r() * H, l = 4 + r() * 14, a = r() * TAU, v = r() < .5 ? 255 : 0; fibX.strokeStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.08})`; fibX.lineWidth = 0.8 + r() * .8; fibX.beginPath(); fibX.moveTo(x, y); fibX.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); fibX.stroke(); }
  const img = fibX.getImageData(0, 0, W, H), d = img.data; for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; } fibX.putImageData(img, 0, 0);
}
function tiltShift() {
  tmX.clearRect(0, 0, W, H); tmX.drawImage(mC, 0, 0);
  [['A', 4, 1.0], ['B', 12, 1.0]].forEach(([mk, blur]) => {
    tsX.save(); tsX.clearRect(0, 0, W, H); tsX.filter = `blur(${blur}px)`; tsX.drawImage(mC, -40, -40, W + 80, H + 80); tsX.filter = 'none';
    tsX.globalCompositeOperation = 'destination-in'; tsX.drawImage(MASKS[mk], 0, 0); tsX.restore();
    tmX.drawImage(tsC, 0, 0);
  });
}
// 字幕条：一张纸卡，绕底边翻起；收回时反向折倒
const BANNERS = [
  { t0: 0.5, t1: 3.7, size: FS_MAIN, icon: 'drop', parts: [['雨', PAL.rust], ['，是从哪来的？', PAL.ink]] },
  { t0: 4.2, t1: 6.6, size: FS_SUB, icon: 'sun', parts: [['太阳一晒，海水变成', PAL.ink], ['水汽', PAL.rust]] },
  { t0: 7.0, t1: 9.5, size: FS_SUB, icon: 'cloud', parts: [['水汽升高变冷，聚成', PAL.ink], ['云', PAL.rust]] },
  { t0: 9.8, t1: 12.0, size: FS_SUB, icon: 'rain', parts: [['云装不下了，就落成', PAL.ink], ['雨', PAL.rust]] },
  { t0: 12.3, t1: 14.0, size: FS_SUB, icon: 'river', parts: [['雨水顺着', PAL.ink], ['河', PAL.rust], ['，又流回海里', PAL.ink]] },
  { t0: 14.15, t1: 999, size: FS_SUB, icon: 'loop', parts: [['水就这样，一圈一圈地转', PAL.ink]] },
];
function bannerAngle(b, t) { // 0 平躺(不可见) .. 1 立起
  if (t < b.t0 || t > b.t1 + 0.4) return 0;
  if (t <= b.t1) return clamp(riseAngle(t - b.t0) / 90, 0, 1.05);
  return 1 - EASE_IN(clamp((t - b.t1) / 0.4));
}
function drawIcon(c, kind, x, y, r) {
  c.save(); c.translate(x, y);
  const circle = (cx, cy, rr, f) => { c.fillStyle = f; c.beginPath(); c.arc(cx, cy, rr, 0, TAU); c.fill(); };
  if (kind === 'sun') { c.fillStyle = PAL.sun1; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; c.beginPath(); c.moveTo(Math.cos(a - .15) * r * .7, Math.sin(a - .15) * r * .7); c.lineTo(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05); c.lineTo(Math.cos(a + .15) * r * .7, Math.sin(a + .15) * r * .7); c.fill(); } circle(0, 0, r * .62, PAL.sun0); circle(0, 0, r * .42, PAL.sun2); }
  else if (kind === 'cloud' || kind === 'rain') { circle(-r * .35, r * .1, r * .42, PAL.cream); circle(r * .05, -r * .15, r * .55, PAL.cream); circle(r * .5, r * .12, r * .38, PAL.cream); c.fillStyle = PAL.cream; c.fillRect(-r * .6, r * .1, r * 1.3, r * .4); if (kind === 'rain') { c.fillStyle = '#9CD0EA'; [-.4, 0, .4].forEach(dx => { c.beginPath(); c.ellipse(dx * r, r * .78, r * .09, r * .15, 0, 0, TAU); c.fill(); }); } }
  else if (kind === 'drop') { c.fillStyle = '#9CD0EA'; c.beginPath(); c.moveTo(0, -r); c.bezierCurveTo(r * .7, -r * .1, r * .9, r * .3, 0, r * .9); c.bezierCurveTo(-r * .9, r * .3, -r * .7, -r * .1, 0, -r); c.fill(); circle(-r * .25, r * .3, r * .16, PAL.cream); }
  else if (kind === 'river') { c.strokeStyle = '#9CD0EA'; c.lineWidth = r * .3; c.lineCap = 'round'; for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(-r * .85, i * r * .5); c.quadraticCurveTo(-r * .4, i * r * .5 - r * .35, 0, i * r * .5); c.quadraticCurveTo(r * .4, i * r * .5 + r * .35, r * .85, i * r * .5); c.stroke(); } }
  else if (kind === 'loop') { c.strokeStyle = PAL.cream; c.lineWidth = r * .22; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, r * .62, 0.6, TAU - 0.5); c.stroke(); c.fillStyle = PAL.cream; const a = TAU - 0.5; c.beginPath(); c.moveTo(Math.cos(a) * r * .62 + r * .35, Math.sin(a) * r * .62 - r * .15); c.lineTo(Math.cos(a) * r * .62 - r * .22, Math.sin(a) * r * .62 - r * .38); c.lineTo(Math.cos(a) * r * .62 - r * .05, Math.sin(a) * r * .62 + r * .3); c.fill(); }
  c.restore();
}
function drawBanner(c, b, t) {
  const f = bannerAngle(b, t); if (f <= 0.002) return;
  c.font = `700 ${b.size}px "Noto Sans CJK SC","Noto Sans SC",sans-serif`; let tw = 0; b.parts.forEach(p => tw += c.measureText(p[0]).width);
  const h = Math.round(b.size * 1.62), tabW = Math.round(b.size * 1.25), pad = Math.round(b.size * 0.45), w = tabW + tw + pad * 2;
  const x0 = 96, yb = 1004, sy = Math.sin(Math.min(f, 1) * Math.PI / 2) + Math.max(0, f - 1) * 0.6;
  c.save(); c.translate(x0, yb); c.scale(1, sy);
  // 卡片下面压着的一层（暖色）
  const rr = 16;
  c.shadowColor = 'rgba(70,40,25,0.35)'; c.shadowBlur = 22; c.shadowOffsetX = 10; c.shadowOffsetY = -6 * sy;
  c.fillStyle = PAL.mustard; c.beginPath(); c.roundRect(10, -h - 4, w + 8, h + 4, rr); c.fill(); c.shadowColor = 'transparent';
  c.fillStyle = PAL.cream; c.beginPath(); c.roundRect(0, -h, w, h, rr); c.fill(); c.strokeStyle = rgba(PAL.ink, .9); c.lineWidth = 3; c.stroke();
  c.save(); c.beginPath(); c.roundRect(0, -h, w, h, rr); c.clip(); c.fillStyle = PAL.rust; c.fillRect(0, -h, tabW, h); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(0, -h, tabW, 5); c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(tabW - 6, -h, 6, h); c.restore();
  drawIcon(c, b.icon, tabW / 2, -h / 2, b.size * 0.42);
  let x = tabW + pad; c.textBaseline = 'middle'; b.parts.forEach(p => { c.fillStyle = p[1]; c.fillText(p[0], x, -h / 2 + b.size * 0.04); x += c.measureText(p[0]).width; });
  c.restore();
}
function composeFrame(t) {
  CAM = camAt(t);
  mX.setTransform(1, 0, 0, 1, 0, 0); drawGround(t);
  const live = []; cards.forEach(c => { const s = stateOf(c, t); if (s) live.push([c, s]); });
  shX.clearRect(0, 0, W, H); aoX.clearRect(0, 0, W, H);
  live.forEach(([c, s]) => drawShadowOf(c, s));
  // 影子：先硬后软（贴地处硬、离地渐虚），再叠贴地暗角；都是世界的暖棕色，不是灰黑
  mX.save(); mX.globalCompositeOperation = 'multiply'; mX.globalAlpha = 0.34; mX.drawImage(shC, 0, 0); mX.filter = 'blur(10px)'; mX.globalAlpha = 0.30; mX.drawImage(shC, 0, 0); mX.filter = 'blur(7px)'; mX.globalAlpha = 0.5; mX.drawImage(aoC, 0, 0); mX.restore();
  live.map(([c, s]) => { const g = cardGeom(c, s); const A = proj(...g.w(g.Wp / 2, g.Hp)); return [A[2], c, s]; }).sort((a, b) => b[0] - a[0]).forEach(([z, c, s]) => drawCard(c, s, mX));
  tiltShift();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(tmC, 0, 0);
  ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.55; ctx.drawImage(fibC, 0, 0); ctx.restore();
  const vg = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.55, W / 2, H * 0.52, H * 1.05); vg.addColorStop(0, 'rgba(90,50,30,0)'); vg.addColorStop(1, 'rgba(90,50,30,0.16)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  BANNERS.forEach(b => drawBanner(ctx, b, t));
  return live.length;
}
window.__ready = false;
async function init() { try { await document.fonts.load('700 72px "Noto Sans CJK SC"'); } catch (e) { } buildMasks(); buildFibre(); window.__ready = true; }
window.__render = t => composeFrame(t);
window.__cues = () => CUE.concat(BANNERS.map(b => ({ t: b.t0 + 0.05, kind: 'flip', size: 0.5, x: 0 })));
window.__info = () => ({ W, H, FPS, DUR, cards: cards.length });
init();
window.__camPoint = (t, x, y, z) => { CAM = camAt(t); const p = proj(x, y, z); return [p[0], p[1]]; };
window.__cardStates = t => cards.map(c => { const s = stateOf(c, t); return s ? { id: c.id, a: s.a, d: s.d, y: s.y, x: s.x, ws: c.piece.Wp * K * (c.sc || 1), hs: c.piece.Hp * K * (c.sc || 1), fall: c.fall0 !== undefined } : null; });
