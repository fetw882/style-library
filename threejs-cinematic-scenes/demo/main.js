// "First Light Over the Valley" — an original 21 s demo for the Three.js 电影感 style.
// Shot table, cameras and the frame function. Every camera and every animated thing is a pure function of T.
import * as THREE from 'three';
import { buildWorld, updateWorld, U, H, HERO_X, HERO_Z, BALLOONS, balloonPos, smooth, lerp, SUN, GROVE_A, GROVE_B, WIDE } from './world.js';
import { Post } from './post.js';

const Q = new URLSearchParams(location.search);
const W = +(Q.get('w') || 1440), Hh = +(Q.get('h') || 603);
const FPS = 24;
const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = Hh;
canvas.style.width = '100%'; document.getElementById('frame').appendChild(canvas);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, Hh, false); renderer.autoClear = true;
const cam = new THREE.PerspectiveCamera(30, W / Hh, 0.25, 30000);
// Place the sun like a gaffer: at 12-15 deg, behind the hero and a little to its right as seen from the grass track,
// so the envelope is back-lit and rimmed but not swallowed by the glare.
{
  const T = 6.2, h = balloonPos(BALLOONS[0], T, new THREE.Vector3()); const x = -8 + 14 * ((T - 4) / 4), z = HERO_Z + 176;
  const c = new THREE.Vector3(x, H(x, z) + 0.42, z), tgt = h.clone().add(new THREE.Vector3(28, 10, 0));
  const d = tgt.sub(c).normalize();
  SUN.el = Math.min(15, Math.max(12, Math.asin(d.y) * 180 / Math.PI)); SUN.az = Math.atan2(d.x, -d.z) * 180 / Math.PI;
  console.log('sun el', SUN.el.toFixed(2), 'az', SUN.az.toFixed(2));
}
const W0 = buildWorld();
const FOG0 = U.uFog.value.toArray();
const post = new Post(renderer, W, Hh);

// shadow map that follows the shot's subject
const SHADOW = 2048;
const shadowRT = new THREE.WebGLRenderTarget(SHADOW, SHADOW, { depthBuffer: true, depthTexture: new THREE.DepthTexture(SHADOW, SHADOW, THREE.FloatType) });
U.tShadow.value = shadowRT.depthTexture;
const lightCam = new THREE.OrthographicCamera(-150, 150, 150, -150, 1, 3000); lightCam.layers.set(1);
const depthMat = new THREE.ShaderMaterial({ vertexShader: `void main(){ vec4 p = vec4(position,1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix*p;
  #endif
  gl_Position = projectionMatrix*viewMatrix*modelMatrix*p; }`, fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }', side: THREE.DoubleSide });
function renderShadow(center, size) {
  const S = U.uSunDir.value;
  lightCam.left = -size; lightCam.right = size; lightCam.top = size; lightCam.bottom = -size; lightCam.updateProjectionMatrix();
  lightCam.position.copy(center).addScaledVector(S, 1500); lightCam.lookAt(center); lightCam.updateMatrixWorld();
  const s = W0.scene; const om = s.overrideMaterial; s.overrideMaterial = depthMat;
  renderer.setRenderTarget(shadowRT); renderer.clear(); renderer.render(s, lightCam); s.overrideMaterial = om;
  U.uShadowMat.value.multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);
}

// ---------------------------------------------------------------- helpers
const hero = BALLOONS[0];
const heroAt = (T) => balloonPos(hero, T, new THREE.Vector3());
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// operator's hand: slow unrelated sines + tremor, about +-5 cm, look 0.42 %, roll 0.2 deg, x per-shot factor
function hand(T, k) {
  const s = (a, b) => Math.sin(T * a + b);
  return {
    p: V(s(0.71, 0.3) * 0.03 + s(1.93, 1.1) * 0.015 + s(5.1, 2.0) * 0.004, s(0.83, 2.2) * 0.025 + s(2.31, 0.4) * 0.012, s(0.57, 4.1) * 0.03).multiplyScalar(k),
    l: V(s(0.49, 1.7) * 0.0042 + s(1.37, 0.2) * 0.0014, s(0.61, 3.3) * 0.0035 + s(1.71, 2.6) * 0.0012, 0).multiplyScalar(k),
    roll: (s(0.43, 0.9) * 0.2 + s(1.1, 2.0) * 0.06) * Math.PI / 180 * k,
  };
}
// rack focus linearly in dioptres
const rack = (a, b, u) => 1 / lerp(1 / a, 1 / b, u);
const gy = (x, z) => H(x, z);

// ---------------------------------------------------------------- shot table
// { name, t0, t1, fov, dof:[K, focus, maxPx], mb, exp, tint, shaft, shth, hand, cam(T,u) -> {pos, look, fov?, focus?} }
const ENV_C = (T) => heroAt(T).add(V(0, 10, 0));
const SUNV = () => U.uSunDir.value;
const SHOTS = [
  // 1. establishing: truck right along the valley side past a knoll of pines; river, ridges in layers, the hero mid-ground
  { name: 'wide', t0: 0, t1: 4, noBShadow: true, streak: 0.55, fov: 30, dof: [14, 200, 5], exp: 1.2, shaft: 3.0, shth: 0.75, hand: 0.25, punch: 0.5,
    shadow: (T) => V(WIDE.x0 + WIDE.vx * T, gy(WIDE.x0, WIDE.z), WIDE.z - 120), shadowSize: 260,
    cam: (T, u) => { const x = WIDE.x0 + WIDE.vx * T, z = WIDE.z; const p = V(x, gy(x, z) + WIDE.h + 0.35 * T, z);
      const h = heroAt(T); return { pos: p, look: V(h.x - 46 + 2.5 * T, h.y + 3, h.z - 40), focus: p.distanceTo(h) }; } },
  // 2. low lateral track through grass: the blades are sharp first, then focus racks to the back-lit balloon
  { name: 'grass-track', t0: 4, t1: 8, streak: 0.35, fov: 26, dof: [70, 175, 16], mb: 0.5, mbMax: 0.5, exp: 0.95, shaft: 2.4, shth: 0.8, hand: 0.6, grass: true,
    fog: [0.00025, 12.0, 0.8e-4, 0.10],
    shadow: (T) => V(0, gy(0, HERO_Z + 150), HERO_Z + 150), shadowSize: 120,
    cam: (T, u) => { const x = -8 + 14 * u; const z = HERO_Z + 176; const p = V(x, gy(x, z) + 0.42, z);
      const f = rack(2.6, p.distanceTo(ENV_C(T)), smooth(0.22, 0.55, u));
      const lk = ENV_C(T); lk.y = p.y + (lk.y - p.y) * 0.80; return { pos: p, look: lk, focus: f }; } },
  // 3. crane: from under the basket looking up into the lit mouth, rising and swinging until the sun sits on the shoulder
  { name: 'crane-up', t0: 8, t1: 11.5, fov: 40, dof: [36, 28, 9], exp: 0.92, shaft: 2.6, shth: 0.85, hand: 0.35, streak: 0.45,
    shadow: (T) => heroAt(T), shadowSize: 40,
    cam: (T, u) => { const h = heroAt(T), C = ENV_C(T); const e = smooth(0, 1, u);
      const sd = SUNV().clone().applyAxisAngle(V(0, 1, 0), -0.24);
      const p0 = h.clone().add(V(-5, -15, 13)), p1 = C.clone().addScaledVector(sd, -34).add(V(0, -1.5, 0));
      const mid = p0.clone().lerp(p1, 0.5).add(V(-10, 0, 6));
      const p = p0.clone().multiplyScalar((1 - e) * (1 - e)).addScaledVector(mid, 2 * e * (1 - e)).addScaledVector(p1, e * e);
      const lk = h.clone().add(V(0, -1.5, 0)).lerp(C.clone().add(V(0, 1, 0)), smooth(0.05, 0.85, u));
      return { pos: p, look: lk, focus: p.distanceTo(lk) }; } },
  // 4. long-lens orbit: half a turn round the balloon, ridges behind in layers, a flock crossing the foreground
  { name: 'orbit', t0: 11.5, t1: 15, streak: 0.2, fov: 24, dof: [90, 92, 12], exp: 1.22, shaft: 2.4, shth: 0.85, hand: 0.3, mbMax: 1.5,
    shadow: (T) => heroAt(T).setY(gy(HERO_X, HERO_Z)), shadowSize: 220,
    flock: (T) => { const c = ENV_C(14.2); const a = -0.30 + 1.15 * 0.75; const cp = c.clone().add(V(Math.sin(a) * 92, 6, Math.cos(a) * 92));
      const mid = c.clone().lerp(cp, 0.66).add(V(0, 2.5, 0)); const v = V(-8.5, 0.6, 5.3); return { c: mid.addScaledVector(v, T - 14.25), v, s: 2.4 }; },   // the flock crosses in front of the glowing envelope
    cam: (T, u) => { const c = ENV_C(T); const a = -0.30 + 1.15 * u; const p = c.clone().add(V(Math.sin(a) * 92, 9 - 4 * u, Math.cos(a) * 92));
      return { pos: p, look: c.clone().add(V(0, -5.0, 0)), focus: 90 }; } },
  // 5. push through the pine grove on a long lens: shafts between the trunks, the balloon framed in the lane
  { name: 'through-trees', t0: 15, t1: 17.75, streak: 0.35, fov: 16.5, dof: [90, 330, 18], exp: (u) => 0.95 - 0.30 * smooth(0.55, 0.95, u),   // iris down as the sun clears the trunks
    shaft: 9.0, shth: 0.45, hand: 0.5, motes: true, punch: 0.3,
    shadow: (T, c) => c.pos.clone().add(V(-6, 0, -18)), shadowSize: 70,
    cam: (T, u) => { const q = GROVE_A.clone().lerp(GROVE_B, u * 0.62); const p = V(q.x, gy(q.x, q.y) + 2.0 + 0.5 * u, q.y);
      const bd = ENV_C(T).sub(p).normalize(); const ld = bd.multiplyScalar(0.58).addScaledVector(SUNV(), 0.42).normalize();   // frame the balloon and the sun together
      return { pos: p, look: p.clone().addScaledVector(ld, 100), focus: p.distanceTo(ENV_C(T)) }; } },
  // 6. reverse dolly zoom: the camera closes in while the lens widens; the valley and the sun open up behind, ground stays in frame
  { name: 'dolly-zoom', t0: 17.75, t1: 21, fov: 40, dof: [26, 60, 8], exp: 1.0, shaft: 3.0, shth: 0.75, hand: 0.15, streak: 0.45, motes: false,
    shadow: (T) => heroAt(T), shadowSize: 80,
    cam: (T, u) => { const c = ENV_C(T); const e = u * u * (3 - 2 * u) * 0.4 + u * 0.6; const D = lerp(210, 62, e);
      const dir = V(-0.20, -0.035, 1).normalize(); const p = c.clone().addScaledVector(dir, D);
      const fov = 2 * Math.atan(23.5 / D) * 180 / Math.PI;
      return { pos: p, look: c.clone().add(V(0, -4.5, 0)), fov, focus: D }; } },
];
const DUR = SHOTS[SHOTS.length - 1].t1;
function shotAt(T) { for (const s of SHOTS) if (T < s.t1) return s; return SHOTS[SHOTS.length - 1]; }

function placeCamera(c, s, T, u, target) {
  const k = hand(T, s.hand ?? 0.3);
  target.position.copy(c.pos).add(k.p);
  target.fov = c.fov ?? s.fov;
  // focus breathing
  const f = c.focus ?? s.dof[1]; target.fov *= 1 - 0.12 / Math.max(f, 1);
  target.updateProjectionMatrix();
  const dir = c.look.clone().sub(c.pos).normalize();
  const right = new THREE.Vector3().crossVectors(dir, V(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
  const look = c.pos.clone().add(dir).addScaledVector(right, k.l.x).addScaledVector(up, k.l.y).add(k.p);
  target.up.set(0, 1, 0).applyAxisAngle(dir, k.roll);
  target.lookAt(look); target.updateMatrixWorld();
}

const prevCam = cam.clone();
const sunWorld = new THREE.Vector3();
function frame(T) {
  const s = shotAt(T), u = (T - s.t0) / (s.t1 - s.t0);
  updateWorld(W0, T, s);
  U.uFog.value.set(...(s.fog || FOG0));
  const c = s.cam(T, u);
  placeCamera(c, s, T, u, cam);
  // previous camera for the shutter: 180 deg at 24 fps -> T - 1/48 (never across a cut)
  const Tp = Math.max(s.t0, T - (1 / 48) * (s.mb ?? 1));
  const cp = s.cam(Tp, (Tp - s.t0) / (s.t1 - s.t0)); placeCamera(cp, s, Tp, 0, prevCam);
  prevCam.aspect = cam.aspect; prevCam.updateProjectionMatrix();
  const prevVP = new THREE.Matrix4().multiplyMatrices(prevCam.projectionMatrix, prevCam.matrixWorldInverse);
  // motes ride with the camera
  const mo = W0.motes; mo.visible = !!s.motes;
  if (s.motes) { mo.material.uniforms.uBoxC.value.copy(cam.position).add(cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(10)); mo.material.uniforms.uDof.value.set(s.dof[0], c.focus ?? s.dof[1], s.dof[2]); mo.material.uniforms.uK.value = Hh / 822; mo.material.uniforms.uPx.value = Hh; }
  W0.balloons.forEach((g) => g.children[0].layers[s.noBShadow ? 'disable' : 'enable'](1));
  renderShadow(s.shadow(T, c), s.shadowSize || 100);
  sunWorld.copy(cam.position).addScaledVector(U.uSunDir.value, 10000);
  const fade = Math.min(smooth(0, 0.6, T), 1 - smooth(DUR - 0.55, DUR - 0.02, T));   // short fade: the ground is still there until the last frames
  post.render(W0.scene, cam, prevVP, { ...s, exp: typeof s.exp === 'function' ? s.exp(u) : s.exp, dof: [s.dof[0], c.focus ?? s.dof[1], s.dof[2]], sunWorld, sunDir: U.uSunDir.value, frame: Math.floor(T * 24), fade });
  if (Q.get('dbg')) post.debug(Q.get('dbg'));
}

if (Q.get('hide')) { const h = Q.get('hide'); W0.balloons.forEach((g, i) => { g.children.forEach((c, j) => { if (h.includes('e' + j)) c.visible = false; }); }); }
window.__dur = DUR; window.__fps = FPS; window.__shots = SHOTS.map((s) => ({ name: s.name, t0: s.t0, t1: s.t1 }));
window.__counts = W0.counts;
window.__frame = (T) => { frame(T); return true; };
window.__png = (T, type = 'image/png', q = 0.95) => { frame(T); return canvas.toDataURL(type, q); };
window.__ready = true;
// real-time playback in a normal browser: ?play=1
if (Q.get('play')) { const t0 = performance.now(); const loop = () => { frame(((performance.now() - t0) / 1000) % DUR); requestAnimationFrame(loop); }; loop(); }
else frame(+(Q.get('t') || 6));
