// The world of the demo: a valley at golden hour with hot-air balloons. Original scene, own code.
// Every animated thing is a pure function of time T (seconds).
import * as THREE from 'three';
import { NOISE, ATMO } from './glsl.js';

// ---------------------------------------------------------------- deterministic helpers
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash2(i, j) { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y); let fx = x - i, fy = y - j;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x, y, o = 5) { let s = 0, a = 0.5, n = 0; for (let k = 0; k < o; k++) { s += a * vnoise(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s / n; }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- terrain height
export const riverZ = (x) => 90 * Math.sin(x / 640 + 0.3) + 45 * Math.sin(x / 230 + 1.7);
export function H(x, z) {
  const d = z - riverZ(x), ad = Math.abs(d);
  let h = 46 * (1 - Math.exp(-(d * d) / (430 * 430)));
  h += (fbm(x / 760, z / 760, 5) - 0.5) * 120 * smooth(90, 800, ad);
  h += (fbm(x / 170 + 3, z / 170 + 7, 3) - 0.5) * 9 * smooth(30, 160, ad);
  h += Math.exp(-(((z + 760) / 170) ** 2)) * (48 + 70 * fbm(x / 520 + 2.0, 1.3, 4));            // first ridge (dark, near)
  h += Math.exp(-(((z + 1550) / 260) ** 2)) * (110 + 120 * fbm(x / 760 + 4.0, 3.1, 4));          // second ridge
  h += smooth(-1900, -4300, z) * (230 + 300 * fbm(x / 1400 + 5, 2.3 + z / 3000, 4));
  h += smooth(1400, 3600, z) * (140 + 160 * fbm(x / 1200, 9.1 + z / 2500, 4));
  h += smooth(2600, 6000, Math.abs(x)) * 160 * fbm(z / 900, x / 900, 3);
  h -= 5.0 * Math.exp(-(d * d) / (26 * 26));
  return h;
}
export const HERO_X = 0, HERO_Z = riverZ(0) + 110;
export const WATER_Y = -1.6;
export const GROVE_A = new THREE.Vector2(40, HERO_Z + 330);
// the opening wide shot: camera trucks along this line on the valley side
export const WIDE = { x0: -64, vx: 6, z: HERO_Z + 205, h: 3.6 };
export const GROVE_B = GROVE_A.clone().add(new THREE.Vector2(HERO_X - 40, -600).normalize().multiplyScalar(74));

// ---------------------------------------------------------------- shared uniforms
export const U = {
  uSunDir: { value: new THREE.Vector3(0, 0.22, -0.97).normalize() },
  uSunCol: { value: new THREE.Vector3(1, 0.76, 0.47) },
  uTime: { value: 0 },
  uFog: { value: new THREE.Vector4(0.0005, 16.0, 1.0e-4, 0.16) },
  uCloud: { value: new THREE.Vector4(-0.02, 1700.0, 2600.0, 0.55) },
  uShadowMat: { value: new THREE.Matrix4() },
  tShadow: { value: null },
  uShadowTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
};

// Sun colour from its height: transmittance through a spherical atmosphere (Rayleigh, Mie x1.8 for dusty air, ozone),
// relative to the 34 deg reference sun (1, 0.93, 0.80). Same model as described in the skill's SKILL.md section 1.
const ATM = { Rg: 6360, Rt: 6460, bR: [5.802e-3, 13.558e-3, 33.1e-3], bM: 3.996e-3 + 4.4e-3, bO: [0.65e-3, 1.881e-3, 0.085e-3] };
function transmittance(mu, h = 0.1, dust = 1.8) {
  const oy = ATM.Rg + h, sx = Math.sqrt(Math.max(0, 1 - mu * mu)), b = oy * mu, c = oy * oy - ATM.Rt * ATM.Rt;
  const len = -b + Math.sqrt(Math.max(0, b * b - c)), N = 64; let r = 0, m = 0, o = 0;
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) / N) ** 2 * len, dt = (2 * (i + 0.5) / N) * (len / N);
    const alt = Math.max(0, Math.hypot(sx * t, oy + mu * t) - ATM.Rg);
    r += Math.exp(-alt / 8) * dt; m += Math.exp(-alt / 1.2) * dt; o += Math.max(0, 1 - Math.abs(alt - 25) / 15) * dt;
  }
  return [0, 1, 2].map((k) => Math.exp(-(ATM.bR[k] * r + ATM.bM * dust * m + ATM.bO[k] * o)));
}
export const SUN = { el: 13, az: 2 };
export function setSun(elDeg, azDeg) {
  const el = elDeg * Math.PI / 180, az = azDeg * Math.PI / 180;
  U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  const T0 = transmittance(Math.sin(34 * Math.PI / 180)), T1 = transmittance(Math.sin(el));
  const c = [1.0, 0.93, 0.80].map((v, k) => v * T1[k] / T0[k]), mx = Math.max(...c);
  U.uSunCol.value.set(c[0] / mx, c[1] / mx, c[2] / mx);
  SUN.el = elDeg; SUN.az = azDeg;
}

const HEAD = NOISE + ATMO;
function mat(vs, fs, extra = {}, opts = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, ...extra }, vertexShader: NOISE + 'uniform float uTime;\n' + vs, fragmentShader: HEAD + fs, ...opts });
}

// ---------------------------------------------------------------- sky dome (drawn inside the scene pass)
function makeSky() {
  const m = mat(/* glsl */`varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; gl_Position.z = gl_Position.w; }`,
  /* glsl */`
  varying vec3 vW;
  void main(){
    vec3 d = normalize(vW - cameraPosition);
    vec3 c = skyCol(d);
    float sunDisk = smoothstep(0.99994, 0.99997, dot(d, uSunDir));
    float mu = dot(d, uSunDir);
    float a = 0.0;
    if (d.y > 0.006) {
      float t = (uCloud.y - cameraPosition.y) / d.y;
      vec2 p = cameraPosition.xz + d.xz * t;
      float den = cloudDens(p);
      float dl = cloudDens(p + uSunDir.xz / max(uSunDir.y, 0.1) * 260.0);   // density toward the sun: self-shadow
      float fade = exp(-t / 16000.0) * smoothstep(0.006, 0.05, d.y);
      float tau = den*2.2 + dl*1.6;
      float ms = 0.0, aa = 1.0, bb = 1.0, cc = 1.0;
      for (int k = 0; k < 4; k++) {
        float ph = mix(hgPhase(mu, 0.62*cc), hgPhase(mu, -0.22*cc), 0.42) + 0.025*hgPhase(mu, 0.86*cc);
        ms += aa*exp(-tau*bb)*(0.55 + 0.45*ph); aa *= 0.52; bb *= 0.38; cc *= 0.55;
      }
      ms /= 2.05;
      vec3 amb = mix(vec3(0.30, 0.33, 0.40), vec3(0.70, 0.74, 0.84), 1.0 - den);
      vec3 cl = uSunCol*1.15*ms*(1.0 - exp(-den*3.0)) + amb*0.55;
      cl = mix(cl, hazeCol(d)*1.02, 1.0 - exp(-t / 22000.0));
      a = den * fade;
      c = mix(c, cl, a);
      // cirrus streaks, far above
      float t2 = (7500.0 - cameraPosition.y) / d.y;
      vec2 q = (cameraPosition.xz + d.xz*t2);
      float ci = smoothstep(0.55, 0.85, fbm2(vec2(q.x/9000.0, q.y/1800.0) + vec2(uTime*0.001, 0.0))) * 0.35 * smoothstep(0.02, 0.15, d.y);
      c = mix(c, uSunCol*1.1 + vec3(0.1), ci*(1.0 - a));
    }
    c += uSunCol * vec3(1.0, 0.9, 0.75) * 40.0 * sunDisk * (1.0 - a*0.97);
    float m = max(c.r, max(c.g, c.b)); c *= min(1.0, 14.0 / max(m, 1e-3));
    gl_FragColor = vec4(c, 1.0);
  }`, {}, { side: THREE.BackSide, depthWrite: false, depthTest: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(18000, 64, 32), m);
  sky.renderOrder = -10; sky.frustumCulled = false;
  return sky;
}

// ---------------------------------------------------------------- terrain
function makeTerrain() {
  const N = 820, EXT = 9500, CX = HERO_X, CZ = HERO_Z + 220;
  const warp = (u) => Math.sign(u) * Math.pow(Math.abs(u), 1.8) * EXT;
  // coarse grid for the baked sun shadow
  const G = 1024, GE = 9600, gs = (2 * GE) / (G - 1);
  const grid = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) grid[j * G + i] = H(CX - GE + i * gs, CZ - GE + j * gs);
  const gh = (x, z) => {
    const fx = (x - CX + GE) / gs, fz = (z - CZ + GE) / gs;
    if (fx < 0 || fz < 0 || fx >= G - 1 || fz >= G - 1) return -1e9;
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, k = j * G + i;
    return lerp(lerp(grid[k], grid[k + 1], tx), lerp(grid[k + G], grid[k + G + 1], tx), tz);
  };
  const S = U.uSunDir.value;
  const pos = new Float32Array((N + 1) * (N + 1) * 3), sh = new Float32Array((N + 1) * (N + 1));
  let p = 0;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = CX + warp(i / N * 2 - 1), z = CZ + warp(j / N * 2 - 1), y = H(x, z);
    pos[p * 3] = x; pos[p * 3 + 1] = y; pos[p * 3 + 2] = z;
    // soft shadow march toward the sun over the height grid
    let vis = 1, t = 3;
    for (let s = 0; s < 70 && t < 6000; s++) {
      const px = x + S.x * t, pz = z + S.z * t, py = y + 0.6 + S.y * t, hh = gh(px, pz);
      if (hh > -1e8) vis = Math.min(vis, Math.max(0, (py - hh) / (t * 0.035) ));
      if (vis <= 0) break;
      t += 2 + t * 0.07;
    }
    sh[p] = vis; p++;
  }
  const idx = new Uint32Array(N * N * 6); let q = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSh', new THREE.BufferAttribute(sh, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const m = mat(/* glsl */`
  attribute float aSh; varying vec3 vW; varying vec3 vN; varying float vSh;
  void main(){ vW = position; vN = normal; vSh = aSh; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.0); }`,
  /* glsl */`
  varying vec3 vW; varying vec3 vN; varying float vSh;
  float riverZ(float x){ return 90.0*sin(x/640.0+0.3) + 45.0*sin(x/230.0+1.7); }
  void main(){
    float dist = length(vW - cameraPosition);
    float fd = 1.0 - smoothstep(60.0, 900.0, dist);
    vec3 n = normalize(vN);
    // fine normal breakup (fades with distance)
    vec2 e = vec2(0.6, 0.0);
    float h0 = vnoise2(vW.xz*0.35), hx = vnoise2((vW.xz+e.xy)*0.35), hz = vnoise2((vW.xz+e.yx)*0.35);
    n = normalize(n + vec3(h0-hx, 0.0, h0-hz)*1.6*fd);
    float slope = 1.0 - n.y;
    float dR = abs(vW.z - riverZ(vW.x));
    float big = fbm2(vW.xz/110.0), mid = fbm2(vW.xz/28.0), fine = vnoise2(vW.xz*0.55);
    vec3 meadow = mix(vec3(0.115, 0.135, 0.045), vec3(0.30, 0.235, 0.085), smoothstep(0.38, 0.70, big));
    meadow *= 0.86 + 0.28*mid*(0.75+0.25*fine);
    // organic breakup only — large soft blotches, never a field grid
    meadow *= mix(0.90, 1.08, smoothstep(0.2, 0.8, fbm2(vW.xz/70.0)));
    meadow = mix(meadow, vec3(0.05, 0.07, 0.035), smoothstep(0.62, 0.75, vnoise2(vW.xz/45.0 + 2.0))*0.45);
    meadow *= 0.94 + 0.12*vnoise2(vW.xz*1.6);
    vec3 forestFloor = vec3(0.06, 0.065, 0.035);
    float ff = smoothstep(0.52, 0.60, fbm2(vW.xz/520.0 + 11.0));
    vec3 alb = mix(meadow, forestFloor, ff*0.8);
    vec3 rock = vec3(0.20, 0.185, 0.17) * (0.8 + 0.4*mid);
    alb = mix(alb, rock, smoothstep(0.22, 0.45, slope));
    alb = mix(alb, vec3(0.07, 0.065, 0.05), exp(-pow(dR/28.0, 2.0))*0.7);
    float sh = vSh * shadowAt(vW, 0.0012) * cloudShadow(vW);
    float ndl = max(dot(n, uSunDir), 0.0);
    vec3 L = uSunCol * 4.0 * pow(ndl, 0.85) * sh;
    vec3 amb = vec3(0.24, 0.36, 0.60) * 0.90 * (0.45 + 0.55*n.y) + uSunCol*vec3(0.22,0.15,0.08)*0.22;
    // sky-bounce fill so backlit valleys keep readable cool colour instead of crushing to mud
    amb += vec3(0.10, 0.16, 0.28) * 0.55 * max(0.15, n.y);
    vec3 col = alb * (L + amb);
    vec3 V = normalize(cameraPosition - vW);
    // soft grazing sheen — lower power so it does not paint parallel bright bands across the hills
    col += alb * uSunCol * pow(max(dot(-V, uSunDir), 0.0), 3.5) * 0.45 * sh * (1.0 - slope);
    gl_FragColor = vec4(atmo(col, vW), 1.0);
  }`);
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- water (the river)
function makeWater() {
  const g = new THREE.PlaneGeometry(20000, 20000, 1, 1); g.rotateX(-Math.PI / 2);
  const m = mat(/* glsl */`varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
  /* glsl */`
  varying vec3 vW;
  void main(){
    vec3 V = normalize(vW - cameraPosition);
    vec2 p = vW.xz;
    float t = uTime;
    vec2 g = vec2(vnoise2(p*0.11 + vec2(t*0.25, 0.0)) - vnoise2(p*0.11 + vec2(t*0.25+0.37, 0.0)),
                  vnoise2(p*0.11 + vec2(0.0, t*0.18)) - vnoise2(p*0.11 + vec2(0.37, t*0.18)));
    g += 0.5*vec2(vnoise2(p*0.5 + t*0.4) - 0.5, vnoise2(p*0.5 - t*0.3 + 9.0) - 0.5);
    vec3 n = normalize(vec3(g.x*0.22, 1.0, g.y*0.22));
    vec3 R = reflect(V, n); R.y = abs(R.y);
    float fr = 0.02 + 0.98*pow(1.0 - max(dot(-V, n), 0.0), 5.0);
    vec3 refl = skyCol(R);
    float sp = pow(max(dot(R, uSunDir), 0.0), 380.0) * 22.0;
    vec3 col = vec3(0.012, 0.02, 0.022) + refl*fr*0.9 + uSunCol*sp*shadowAt(vW, 0.001);
    gl_FragColor = vec4(atmo(col, vW), 1.0);
  }`);
  const w = new THREE.Mesh(g, m); w.position.y = WATER_Y; w.frustumCulled = false;
  return w;
}

// ---------------------------------------------------------------- trees
function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), part = new Float32Array(n), hh = new Float32Array(n);
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    part.fill(g.userData.part, o, o + c);
    for (let i = 0; i < c; i++) hh[o + i] = g.userData.h0 + (g.attributes.position.array[i * 3 + 1] - g.userData.y0) / g.userData.hs;
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
  out.setAttribute('aH', new THREE.BufferAttribute(hh, 1));
  return out;
}
function jitter(g, amt, seed) {
  if (g.index) g = g.toNonIndexed(); const r = mulberry(seed), p = g.attributes.position.array;
  const cache = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const k = p[i].toFixed(2) + ',' + p[i + 1].toFixed(2) + ',' + p[i + 2].toFixed(2);
    let j = cache.get(k); if (!j) { j = [(r() - 0.5) * amt, (r() - 0.5) * amt * 0.6, (r() - 0.5) * amt]; cache.set(k, j); }
    p[i] += j[0]; p[i + 1] += j[1]; p[i + 2] += j[2];
  }
  g.computeVertexNormals(); return g;
}
function pineGeo(seed) {
  const parts = [];
  const tr = new THREE.CylinderGeometry(0.16, 0.30, 7, 8, 1, true); tr.translate(0, 3.0, 0);
  const t2 = tr.toNonIndexed(); t2.userData = { part: 0, h0: 0, y0: 0, hs: 14 }; parts.push(t2);
  const layers = 9;
  for (let i = 0; i < layers; i++) {
    const f = i / (layers - 1), r = lerp(3.1, 0.55, f), h = lerp(3.8, 2.0, f), y = lerp(2.2, 11.6, f);
    // 18 radial segs + heavy jitter so the silhouette is a soft brush, not a sharp cone
    let c = new THREE.ConeGeometry(r, h, 18, 3, true); c.translate(0, y + h / 2, 0);
    c = jitter(c, r * 0.58, seed * 31 + i);
    c.userData = { part: 1, h0: 0, y0: 0, hs: 14 }; parts.push(c);
  }
  return mergeGeos(parts);
}
function tallPineGeo(seed) {
  const parts = [];
  const tr = new THREE.CylinderGeometry(0.22, 0.42, 16, 10, 1, true); tr.translate(0, 7.5, 0);
  const t2 = tr.toNonIndexed(); t2.userData = { part: 0, h0: 0, y0: 0, hs: 21 }; parts.push(t2);
  const layers = 9;
  for (let i = 0; i < layers; i++) {
    const f = i / (layers - 1), r = lerp(3.0, 0.6, f), h = lerp(3.2, 1.9, f), y = lerp(8.6, 18.4, f);
    let c = new THREE.ConeGeometry(r, h, 18, 3, true); c.translate(0, y + h / 2, 0);
    c = jitter(c, r * 0.62, seed * 37 + i);
    c.userData = { part: 1, h0: 0, y0: 0, hs: 21 }; parts.push(c);
  }
  return mergeGeos(parts);
}
function broadGeo(seed) {
  const r = mulberry(seed), parts = [];
  const tr = new THREE.CylinderGeometry(0.18, 0.32, 5, 7, 1, true); tr.translate(0, 2.2, 0);
  const t2 = tr.toNonIndexed(); t2.userData = { part: 0, h0: 0, y0: 0, hs: 10 }; parts.push(t2);
  for (let i = 0; i < 6; i++) {
    const rad = 1.7 + r() * 1.3;
    let s = new THREE.IcosahedronGeometry(rad, 1);
    s.translate((r() - 0.5) * 3.2, 5.2 + r() * 3.0, (r() - 0.5) * 3.2);
    s = jitter(s, rad * 0.5, seed * 17 + i);
    s.userData = { part: 1, h0: 0, y0: 0, hs: 10 }; parts.push(s);
  }
  return mergeGeos(parts);
}
const TREE_VS = /* glsl */`
attribute float aPart; attribute float aH;
varying vec3 vW; varying vec3 vN; varying float vPart; varying float vH; varying float vSeed; varying float vScale;
uniform float uWind;
void main(){
  vec4 p = vec4(position, 1.0);
  mat4 im = mat4(1.0);
  #ifdef USE_INSTANCING
  im = instanceMatrix;
  #endif
  vec3 base = im[3].xyz;
  vSeed = fract(sin(dot(base.xz, vec2(12.9898, 78.233)))*43758.5453);
  vec4 w = modelMatrix * im * p;
  float sway = aH*aH*(sin(uTime*1.3 + vSeed*6.28)*0.12 + sin(uTime*2.9 + base.x*0.1)*0.05) * aPart;
  w.x += sway; w.z += sway*0.6;
  vW = w.xyz; vN = normalize(mat3(modelMatrix*im) * normal); vPart = aPart; vH = aH; vScale = length(im[0].xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
function treeMat(kind) {
  return mat(TREE_VS, /* glsl */`
  varying vec3 vW; varying vec3 vN; varying float vPart; varying float vH; varying float vSeed; varying float vScale;
  void main(){
    vec3 n = normalize(vN);
    float bush = 1.0 - smoothstep(0.42, 0.55, vScale);
    vec3 V = normalize(cameraPosition - vW);
    if (dot(n, V) < 0.0) n = -n;
    float clump = fbm3(vW*0.9 + vSeed*13.0);
    vec3 alb;
    if (vPart < 0.5) alb = vec3(0.09, 0.065, 0.045);
    else {
      ${kind === 0 ? 'alb = mix(vec3(0.030, 0.058, 0.030), vec3(0.055, 0.075, 0.035), vSeed);' :
      'alb = vSeed < 0.05 ? vec3(0.15, 0.10, 0.04) : mix(vec3(0.050, 0.080, 0.032), vec3(0.090, 0.105, 0.040), vSeed);'}
      alb *= 0.55 + 0.9*clump;
      n = normalize(n + (vec3(vnoise3(vW*1.7), vnoise3(vW*1.7+5.0), vnoise3(vW*1.7+9.0)) - 0.5)*1.2);
    }
    float sh = shadowAt(vW, 0.0016) * cloudShadow(vW);
    float ndl = dot(n, uSunDir);
    float crown = vPart > 0.5 ? mix(0.30, 1.0, smoothstep(0.1, 1.0, vH)) : 0.5;
    vec3 L = uSunCol * 3.0 * max((ndl + 0.25)/1.25, 0.0) * sh * crown;
    float back = pow(max(dot(-V, uSunDir), 0.0), 4.0);
    vec3 tr = uSunCol * vec3(1.0, 0.95, 0.55) * back * 2.2 * sh * vPart * (0.4 + 0.6*clump) * smoothstep(0.2, 0.9, vH) * (1.0 - 0.8*bush) * 0.55;
    vec3 amb = vec3(0.20, 0.30, 0.50) * 0.42 * (0.35 + 0.65*vH);
    alb = mix(alb, vec3(0.05, 0.065, 0.028)*(0.6 + 0.8*clump), bush*vPart);           // scrub: dark olive, no autumn tint
    vec3 col = alb * (L*(1.0 - 0.4*bush) + amb) + alb * tr * 2.0;
    float rimT = pow(1.0 - abs(dot(n, V)), 3.0) * pow(max(dot(-V, uSunDir), 0.0), 2.0) * sh * vPart;
    col += uSunCol * vec3(1.0, 0.85, 0.6) * rimT * 0.35 * (0.5 + clump);
    // break the polygonal cone silhouette: thin the crown edge with noise so it reads as needles, not a hard triangle
    if (vPart > 0.5) {
      float edge = 1.0 - abs(dot(n, V));
      float needle = vnoise3(vW * 4.2 + vSeed * 9.0);
      float needle2 = vnoise3(vW * 9.0 + 3.0);
      if (edge > 0.62 && needle * needle2 < mix(0.18, 0.62, smoothstep(0.62, 0.96, edge))) discard;
    }
    gl_FragColor = vec4(atmo(col, vW), 1.0);
  }`, { uWind: { value: 1 } });
}
function placeTrees() {
  const r = mulberry(7), pines = [], broads = [], grove = [];
  const groveA = GROVE_A, groveB = GROVE_B;
  const seg = groveB.clone().sub(groveA), segL = seg.length(), segD = seg.clone().normalize();
  const nearPath = (x, z) => { const v = new THREE.Vector2(x, z).sub(groveA); const t = Math.max(0, Math.min(segL + 60, v.dot(segD))); return v.sub(segD.clone().multiplyScalar(t)).length(); };
  const ok = (x, z) => {
    const d = z - riverZ(x); if (Math.abs(d) < 32) return false;
    if (Math.hypot(x - HERO_X, z - HERO_Z - 20) < 130) return false;        // open meadow round the launch site
    if (Math.abs(x) < 70 && z > HERO_Z + 120 && z < HERO_Z + 230) return false; // the grass track
    const h = H(x, z), hx = H(x + 4, z), hz = H(x, z + 4);
    if (Math.hypot(hx - h, hz - h) / 4 > 0.7) return false;
    return true;
  };
  for (let k = 0; k < 420000 && pines.length + broads.length < 26000; k++) {
    const R = 5200 * Math.pow(r(), 0.75), a = r() * Math.PI * 2;
    const x = HERO_X + Math.cos(a) * R, z = HERO_Z + 400 + Math.sin(a) * R;
    const f = fbm(x / 520 + 11, z / 520 + 11, 4);  // forest patches (same field darkens the ground)
    const hedge = Math.abs(Math.sin(x / 140 + fbm(x / 300, z / 300, 2) * 4)) < 0.03 ? 0.5 : 0;
    const p = smooth(0.50, 0.60, f) * 0.9 + hedge + 0.012;
    if (r() > p) continue;
    if (nearPath(x, z) < 120) continue;
    if (!ok(x, z)) continue;
    const s = 0.75 + r() * 0.7, rot = r() * 6.28;
    (r() < 0.62 ? pines : broads).push([x, H(x, z) - 0.3, z, s, rot]);
  }
  // the grove for the push through the trees: dense, with a clear lane down the middle
  for (let k = 0; k < 1400; k++) {
    const t = -30 + r() * 88, side = (r() < 0.5 ? -1 : 1), off = 5.2 + Math.max(0, t - 20) * 0.10 + Math.pow(r(), 1.5) * 36;
    const x = groveA.x + segD.x * t - segD.y * off * side, z = groveA.y + segD.y * t + segD.x * off * side;
    let clash = false;
    for (const q of grove) if (Math.abs(q[0] - x) < 3.2 && Math.abs(q[2] - z) < 3.2) { clash = true; break; }
    if (clash) continue;
    grove.push([x, H(x, z) - 0.3, z, 0.85 + r() * 0.35, r() * 6.28]);
    if (grove.length > 260) break;
  }
  // scrub: small bushes scattered over the meadows (ground detail and scale cues)
  for (let k = 0; k < 60000 && broads.length < 16500; k++) {
    const R = 45 + 1400 * Math.pow(r(), 1.4), a = r() * Math.PI * 2;
    const x = HERO_X + Math.cos(a) * R, z = HERO_Z + Math.sin(a) * R;
    if (Math.abs(z - riverZ(x)) < 14) continue;
    if (Math.abs(x) < 70 && z > HERO_Z + 120 && z < HERO_Z + 230) continue;
    if (nearPath(x, z) < 12) continue;
    if (Math.abs(z - WIDE.z) < 14 && x > WIDE.x0 - 10 && x < WIDE.x0 + 40) continue;
    if (fbm(x / 60 + 3, z / 60 + 1, 3) < 0.48) continue;        // clumps, not salt-and-pepper
    broads.push([x, H(x, z) - 0.2, z, 0.18 + r() * 0.22, r() * 6.28]);
  }
  // the foreground of the opening shot: a few pines on the knoll at frame left, one bush at frame right
  const fg = [[-24, -42, 1.25], [-31, -36, 1.05], [-19, -55, 0.95], [-36, -50, 1.15], [-28, -64, 0.9]];
  for (const [dx, dz, sc] of fg) { const x = WIDE.x0 + 14 + dx, z = WIDE.z + dz; pines.push([x, H(x, z) - 0.3, z, sc, dx * 0.7]); }
  // no near-lens bank: the low shot's foreground is only the out-of-focus ground at the very bottom edge
  return { pines, broads, grove };
}
function instanced(geo, material, list) {
  const m = new THREE.InstancedMesh(geo, material, list.length), o = new THREE.Object3D();
  list.forEach((t, i) => { o.position.set(t[0], t[1], t[2]); o.rotation.set(0, t[4], 0); o.scale.setScalar(t[3]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.frustumCulled = false; m.layers.enable(1);
  return m;
}

// ---------------------------------------------------------------- grass for the low track
function makeGrass() {
  const seg = 14, pos = [], hgt = [];
  for (let i = 0; i < seg; i++) {
    const y0 = i / seg, y1 = (i + 1) / seg;
    pos.push(-1, y0, 0, 1, y0, 0, -1, y1, 0, 1, y0, 0, 1, y1, 0, -1, y1, 0);
    hgt.push(y0, y0, y1, y0, y1, y1);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aY', new THREE.Float32BufferAttribute(hgt, 1));
  const r = mulberry(99), N = 280000, off = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    // sparse near the lens (dark silhouettes with gaps); denser further back
    const nearL = i < 45000;
    const midL = !nearL && i < 140000;
    let x, z;
    if (nearL) { x = -14 + r() * 26; z = HERO_Z + 170 + r() * 7.5; }
    else if (midL) { x = -28 + r() * 48; z = HERO_Z + 155 + r() * 18; }
    else { x = -40 + r() * 70; z = HERO_Z + 138 + r() * 34; }
    off[i * 4] = x; off[i * 4 + 1] = H(x, z) - 0.03; off[i * 4 + 2] = z; off[i * 4 + 3] = r();
  }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = N;
  const m = mat(/* glsl */`
  attribute float aY; attribute vec4 aOff;
  varying vec3 vW; varying float vY; varying float vSeed; varying vec3 vN; varying float vX;
  void main(){
    float s = aOff.w;
    float hgt = mix(0.55, 1.35, fract(s*7.13)) * (0.88 + 0.25*vnoise2(aOff.xz*0.2));
    float a = s * 6.2831;
    float y = position.y;
    // hair-thin blade — DOF must not turn this into a paper triangle
    float dist0 = length(aOff.xyz - cameraPosition);
    float farish = smoothstep(3.0, 12.0, dist0);
    float wd = mix(0.0040, 0.0085, farish) * (1.0 - y*0.90) * (0.75 + 0.5*fract(s*11.3));
    float curl = (0.025 + 0.05*fract(s*5.1)) * sin(y * 3.2) * (0.6 + 0.8*farish);
    vX = position.x;
    vec3 p = vec3(position.x*wd*cos(a) + curl*cos(a+1.57), 0.0, position.x*wd*sin(a) + curl*sin(a+1.57));
    float bend = (0.22 + 0.40*fract(s*3.7)) * aY*aY;
    float gust = sin(uTime*1.7 + aOff.x*0.35 + aOff.z*0.12)*0.5 + 0.45*sin(uTime*3.1 + s*20.0)*0.3;
    vec2 dir = normalize(vec2(cos(s*40.0), sin(s*40.0)) + vec2(0.8, 0.2));
    p.xz += dir * (bend + gust*0.16*aY*aY) * hgt;
    p.y = position.y * hgt;
    vec3 w = aOff.xyz + p;
    vW = w; vY = aY; vSeed = s; vN = normalize(vec3(-sin(a), 0.5, cos(a)));
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`, /* glsl */`
  varying vec3 vW; varying float vY; varying float vSeed; varying vec3 vN; varying float vX;
  void main(){
    vec3 V = normalize(cameraPosition - vW);
    float dist = length(vW - cameraPosition);
    float nearFac = smoothstep(2.2, 10.0, dist);          // near = silhouette, far = a little colour
    // cool dark leaf — never cream / parchment
    vec3 alb = mix(vec3(0.018, 0.038, 0.022), vec3(0.04, 0.07, 0.030), fract(vSeed*13.7)*0.4 + vY*0.2);
    alb *= mix(0.45, 1.0, nearFac);
    float sh = shadowAt(vW, 0.0015) * cloudShadow(vW);
    float ndl = abs(dot(vN, uSunDir));
    float bd = max(dot(-V, uSunDir), 0.0);
    float rib = 1.0 - 0.45*exp(-vX*vX*80.0);
    vec3 col = alb * rib * (uSunCol*0.9*ndl*sh*(0.2+0.8*vY) + vec3(0.16, 0.26, 0.48)*0.65*(0.35+0.65*vY));
    // cool hairline rim only when the blade is mid/far — near blades stay dark silhouettes
    float edge = smoothstep(0.82, 0.999, abs(vX));
    float tr = pow(bd, 11.0)*1.4 * smoothstep(0.35, 0.92, vY) * pow(nearFac, 1.5);
    col += uSunCol * vec3(0.70, 0.78, 0.85) * tr * edge * 0.55;
    gl_FragColor = vec4(atmo(col, vW), 1.0);
  }`, {}, { side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- balloons
export const BALLOONS = [
  { id: 'hero', c: [[0.52, 0.055, 0.035], [0.80, 0.71, 0.54], [0.05, 0.08, 0.19]], base: [HERO_X, 0, HERO_Z], rise: 2.6, alt: 20, drift: 0.0, scale: 1 },
  { id: 'b2', c: [[0.90, 0.62, 0.08], [0.12, 0.30, 0.42], [0.85, 0.80, 0.68]], base: [-330, 0, HERO_Z - 640], rise: 1.6, alt: 52, drift: 1.1, scale: 1 },
  { id: 'b3', c: [[0.20, 0.42, 0.25], [0.86, 0.78, 0.62], [0.55, 0.10, 0.08]], base: [560, 0, HERO_Z - 1350], rise: 1.2, alt: 120, drift: 1.2, scale: 1 },
  { id: 'b4', c: [[0.55, 0.12, 0.35], [0.92, 0.70, 0.18], [0.10, 0.10, 0.20]], base: [-1150, 0, HERO_Z - 2200], rise: 1.0, alt: 95, drift: 1.2, scale: 1 },
  { id: 'b5', c: [[0.15, 0.25, 0.60], [0.92, 0.88, 0.80], [0.70, 0.12, 0.08]], base: [1400, 0, HERO_Z - 3100], rise: 0.8, alt: 210, drift: 1.2, scale: 1 },
];
const GROUND = new Map();
export function balloonPos(b, T, out = new THREE.Vector3()) {
  if (!GROUND.has(b.id)) GROUND.set(b.id, H(b.base[0], b.base[2]));
  const g = GROUND.get(b.id);
  return out.set(b.base[0] + b.drift * T + Math.sin(T * 0.21 + b.alt) * 0.6, g + b.alt + b.rise * T, b.base[2] + Math.sin(T * 0.17 + b.alt * 0.3) * 0.5);
}
// burner: bursts of flame, deterministic
const BURNS = { hero: [[8.55, 10.15], [13.0, 13.9], [18.7, 19.6]], b2: [[2.0, 3.0], [9.6, 10.4], [15.5, 16.4]], b3: [[5.0, 6.2], [12.0, 12.8]], b4: [[1.0, 2.2], [11.0, 12.1], [17.0, 18.0]], b5: [[7.0, 8.0], [14.0, 15.0]] };
export function burn(id, T) {
  let k = 0;
  for (const [a, b] of BURNS[id] || []) k = Math.max(k, smooth(a, a + 0.18, T) * (1 - smooth(b - 0.25, b, T)));
  return k * (0.86 + 0.14 * Math.sin(T * 47.0) * Math.sin(T * 31.0 + 1.0));
}
function envelopeProfile() {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const s = i / 40; let r, y;
    if (s < 0.62) { const u = s / 0.62; y = u * 13.5; r = 2.4 + (9.2 - 2.4) * Math.pow(Math.sin(u * Math.PI / 2), 1.25); }
    else { const u = (s - 0.62) / 0.38, a = u * Math.PI / 2; y = 13.5 + Math.sin(a) * 8.0; r = Math.max(0.001, 9.2 * Math.cos(a)); }
    pts.push(new THREE.Vector2(r, y));
  }
  return pts;
}
const ENV_GEO = new THREE.LatheGeometry(envelopeProfile(), 96);
function makeBalloon(b) {
  const grp = new THREE.Group();
  const em = mat(/* glsl */`
  varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vT;
  void main(){
    vUv = uv;
    float f = fract(uv.x*16.0);
    float bulge = 1.0 + 0.055*(pow(sin(f*3.14159), 0.55) - 0.7) * smoothstep(0.02, 0.2, uv.y) * smoothstep(1.0, 0.85, uv.y);
    vec3 p = vec3(position.x*bulge, position.y, position.z*bulge);
    vec4 w = modelMatrix*vec4(p,1.0); vW = w.xyz;
    vN = normalize(mat3(modelMatrix)*normal);
    vT = normalize(mat3(modelMatrix)*vec3(-position.z, 0.0, position.x) + 1e-5);
    gl_Position = projectionMatrix*viewMatrix*w;
  }`, /* glsl */`
  varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vT;
  uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uBurn;
  void main(){
    float g = floor(vUv.x*16.0), f = fract(vUv.x*16.0);
    vec3 alb = mod(g, 2.0) < 0.5 ? uC1 : uC2;
    float band = smoothstep(0.495, 0.50, vUv.y) * smoothstep(0.605, 0.60, vUv.y);
    // soft equatorial band with irregular paint wear — not a printed diamond sticker
    float wear = vnoise2(vec2(f*6.0 + g*1.7, (vUv.y - 0.55)*40.0));
    alb = mix(alb, uC3 * (0.85 + 0.25*wear), band * (0.75 + 0.25*wear));
    alb = mix(alb, mix(uC1, uC2, step(0.5, mod(g, 2.0))) * 0.92, band * smoothstep(0.55, 0.85, wear) * 0.35);
    alb = mix(alb, uC3, smoothstep(0.92, 0.925, vUv.y));
    alb = mix(alb, uC3*0.8, smoothstep(0.07, 0.065, vUv.y));
    float tape = 1.0 - 0.78*(1.0 - smoothstep(0.0, 0.05, f)*smoothstep(1.0, 0.95, f));
    float hseam = 1.0 - 0.45*(1.0 - smoothstep(0.0, 0.012, abs(fract(vUv.y*12.0) - 0.5) - 0.48));
    float fy = fract(vUv.y*12.0), pid = g + floor(vUv.y*12.0)*16.0;
    alb *= (0.88 + 0.20*hash11(pid*1.73)) * mix(0.78, 1.0, smoothstep(0.0, 0.45, vUv.y));
    alb *= 0.90 + 0.18*smoothstep(0.15, 0.85, f) * smoothstep(0.85, 0.15, f);  // each gore darker at the tapes
    alb *= 0.97 + 0.06*vnoise2(vec2(vUv.x*1600.0, vUv.y*900.0));               // weave
    vec3 B = normalize(cross(vN, vT));
    vec3 V = normalize(cameraPosition - vW);
    vec3 N0 = normalize(vN);
    bool inside = !gl_FrontFacing;
    // fabric relief: each gore bulges between its load tapes, slack wrinkles run along the gore in the lower half,
    // short tension creases radiate from the tapes
    float slack = smoothstep(0.62, 0.15, vUv.y);
    float wl = vnoise2(vec2(f*7.0 + g*3.1, vUv.y*26.0));
    float wl2 = vnoise2(vec2(f*23.0 + g*1.7, vUv.y*70.0));
    float crease = vnoise2(vec2(vUv.y*140.0, g*5.0)) * smoothstep(0.30, 0.0, min(f, 1.0 - f));
    float wrk = (wl - 0.5)*(0.45 + 1.1*slack) + (wl2 - 0.5)*0.45*slack;
    vec3 n = normalize(N0 + vT*((f - 0.5)*1.05 + wrk*0.9) + B*((fy - 0.5)*0.14 + (crease - 0.5)*0.25));
    if (inside) n = -n;
    float ndl = dot(n, uSunDir), ndv = dot(n, V);
    float sh = shadowAt(vW, 0.0008);
    float occ = mix(0.40, 1.0, smoothstep(0.0, 0.3, vUv.y));
    float thick = (0.80 + 0.40*hash11(pid*1.73)) * tape * tape * hseam;        // panels differ, tapes and seams are opaque
    float pass = pow(max(max(alb.r, max(alb.g, alb.b)), 0.0), 1.5);
    vec3 sat = alb / max(max(alb.r, max(alb.g, alb.b)), 1e-3);
    float bd = max(dot(-V, uSunDir), 0.0);
    vec3 col;
    if (!inside) {
      vec3 L = uSunCol * 3.2 * max((ndl + 0.12)/1.12, 0.0) * sh;
      vec3 amb = (vec3(0.18, 0.28, 0.52) * 0.34 * (0.45 + 0.55*n.y) + vec3(0.16, 0.11, 0.06)*0.40*max(-n.y, 0.0)) * occ;
      // light through the fabric: the far side is sunlit, so the near side glows where it faces away from the sun;
      // strongest along the line of sight to the sun, weaker toward the limb (longer, oblique path), never uniform
      float lobe = pow(bd, 7.5)*2.9 + pow(bd, 2.2)*0.55;
      float away = smoothstep(-0.15, 0.75, -ndl);
      float limb = pow(max(abs(ndv), 0.0), 0.7);
      vec3 trans = uSunCol * lobe * away * limb * 1.35 * pass * thick * (0.50 + 0.95*wl) * (0.8 + 0.4*wl2*slack);
      vec3 inner = vec3(1.0, 0.52, 0.18) * uBurn * 2.6 * pow(1.0 - vUv.y, 1.8) * thick * pass;
      col = alb * (L + amb) * tape * hseam * (0.55 + 0.55*wl + 0.25*wl2) + sat * sat * (trans + inner);
      // rim on the silhouette edge that faces the low sun
      float rim = pow(1.0 - abs(ndv), 3.0) * smoothstep(-0.30, 0.45, ndl) * sh;
      col += uSunCol * vec3(1.0, 0.84, 0.62) * rim * 3.2 * (0.40 + 0.60*pass);
      vec3 Hh = normalize(uSunDir + V);
      col += uSunCol * 0.09 * pow(max(dot(n, Hh), 0.0), 22.0) * sh;               // nylon sheen
    } else {
      // seen through the mouth: sunlit panels glow like stained glass, the burner warms the throat
      float lit = smoothstep(-0.4, 0.8, dot(-n, uSunDir));
      vec3 glow = uSunCol * sat * sat * pass * thick * (0.25 + 2.2*lit) * 0.9;
      vec3 inner = vec3(1.0, 0.50, 0.16) * uBurn * 3.5 * pow(1.0 - vUv.y, 1.2) * pass;
      col = glow + inner * sat + alb * vec3(0.05, 0.06, 0.08);
    }
    gl_FragColor = vec4(atmo(col, vW), 1.0);
  }`, { uC1: { value: new THREE.Vector3(...b.c[0]) }, uC2: { value: new THREE.Vector3(...b.c[1]) }, uC3: { value: new THREE.Vector3(...b.c[2]) }, uBurn: { value: 0 } }, { side: THREE.DoubleSide });
  const env = new THREE.Mesh(ENV_GEO, em); env.layers.enable(1); env.frustumCulled = false; grp.add(env);
  // basket
  const bm = mat(/* glsl */`varying vec3 vW; varying vec3 vN; varying vec3 vP; void main(){ vP = position; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
  /* glsl */`varying vec3 vW; varying vec3 vN; varying vec3 vP; uniform float uBurn;
  void main(){
    vec3 n = normalize(vN);
    // wicker: over-under strands, a padded leather rim, darker corners
    float u = abs(n.x) > 0.5 ? vP.z : vP.x;
    float strand = sin(vP.y*70.0 + sign(sin(u*36.0))*1.57);
    float weave = 0.62 + 0.38*smoothstep(-0.6, 0.9, strand) * (0.8 + 0.2*sin(u*36.0));
    vec3 alb = vec3(0.32, 0.20, 0.09) * weave;
    float rimB = smoothstep(0.40, 0.44, vP.y);
    alb = mix(alb, vec3(0.075, 0.045, 0.03), rimB);
    alb *= 1.0 - 0.45*smoothstep(0.62, 0.74, max(abs(vP.x), abs(vP.z)));
    float sh = shadowAt(vW, 0.0008);
    vec3 V = normalize(cameraPosition - vW);
    float rim = pow(1.0 - abs(dot(n, V)), 3.0) * smoothstep(-0.3, 0.5, dot(n, uSunDir)) * sh;
    vec3 col = alb * (uSunCol*3.0*max(dot(n, uSunDir), 0.0)*sh + vec3(0.20,0.30,0.52)*0.36 + vec3(1.0,0.55,0.2)*uBurn*0.9*max(n.y,0.0))
             + uSunCol*vec3(1.0,0.8,0.55)*rim*0.8*(1.0 - rimB*0.6);
    gl_FragColor = vec4(atmo(col, vW), 1.0);
  }`, { uBurn: em.uniforms.uBurn });
  const basket = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.35, 2.0, 1, 5, 1), bm); basket.position.y = -5.15; basket.layers.enable(1); grp.add(basket);
  // steel: uprights from the basket corners to the burner frame, the frame, twin burner coils
  const sm = mat(/* glsl */`varying vec3 vW; varying vec3 vN; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
  /* glsl */`varying vec3 vW; varying vec3 vN; uniform float uBurn;
  void main(){ vec3 n = normalize(vN); vec3 V = normalize(cameraPosition - vW); if (dot(n, V) < 0.0) n = -n;
    float sh = shadowAt(vW, 0.0008); vec3 Hh = normalize(uSunDir + V);
    vec3 alb = vec3(0.11, 0.11, 0.12);
    vec3 col = alb*(uSunCol*2.6*max(dot(n,uSunDir),0.0)*sh + vec3(0.20,0.30,0.52)*0.5) + uSunCol*1.6*pow(max(dot(n,Hh),0.0),60.0)*sh
             + uSunCol*vec3(1.0,0.8,0.55)*pow(1.0 - abs(dot(n,V)), 4.0)*1.4*sh + vec3(1.0,0.5,0.15)*uBurn*0.8*max(n.y,0.0);
    gl_FragColor = vec4(atmo(col, vW), 1.0); }`, { uBurn: em.uniforms.uBurn });
  for (let i = 0; i < 4; i++) {
    const cx = (i & 1 ? 1 : -1) * 0.90, cz = (i & 2 ? 1 : -1) * 0.90;
    const a = new THREE.Vector3(cx, -4.55, cz), b2 = new THREE.Vector3(cx * 0.5, -2.85, cz * 0.5);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, a.distanceTo(b2), 6), sm);
    up.position.copy(a).add(b2).multiplyScalar(0.5); up.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b2.clone().sub(a).normalize()); up.layers.enable(1); grp.add(up);
  }
  for (const dx of [-0.2, 0.2]) { const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.45, 12), sm); coil.position.set(dx, -2.65, 0); coil.layers.enable(1); grp.add(coil); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 6, 24), sm); ring.rotation.x = Math.PI / 2; ring.position.y = -2.85; grp.add(ring);
  // ropes
  const lp = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.2, bx = Math.sign(Math.cos(a)) * 0.95, bz = Math.sign(Math.sin(a)) * 0.95;
    lp.push(bx, -4.55, bz, Math.cos(a) * 2.35, 0.05, Math.sin(a) * 2.35);
  }
  lp.push(-0.5, -4.55, 0, -0.25, -3.0, 0, 0.5, -4.55, 0, 0.25, -3.0, 0);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  const lm = mat(`varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    `varying vec3 vW; void main(){ gl_FragColor = vec4(atmo(vec3(0.03,0.025,0.02), vW), 1.0); }`);
  const ropes = new THREE.LineSegments(lg, lm); grp.add(ropes);
  // burner frame
  
  // flame
  const fg = new THREE.ConeGeometry(0.38, 3.4, 16, 6, true); fg.translate(0, 1.7, 0);
  const fm = mat(/* glsl */`varying vec2 vUv; varying vec3 vW; uniform float uBurn;
    void main(){ vUv = uv; vec3 p = position;
      float k = uv.y; float wob = (vnoise2(vec2(uTime*9.0, k*3.0)) - 0.5)*0.35*k;
      p.x += wob; p.z += wob*0.6; p.xz *= (0.6 + 0.6*uBurn) * (1.0 + 0.2*sin(uTime*37.0 + k*6.0)); p.y *= 0.4 + 0.75*uBurn;
      vec4 w = modelMatrix*vec4(p,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    /* glsl */`varying vec2 vUv; varying vec3 vW; uniform float uBurn;
    void main(){ float k = vUv.y;
      float n = vnoise2(vec2(vUv.x*12.0, k*4.0 - uTime*14.0));
      vec3 c = mix(vec3(0.6, 0.75, 1.6), vec3(3.2, 1.35, 0.35), smoothstep(0.0, 0.35, k));
      c = mix(c, vec3(1.6, 0.35, 0.05), smoothstep(0.55, 1.0, k));
      float a = (1.0 - smoothstep(0.55, 1.0, k + (n - 0.5)*0.4)) * uBurn;
      gl_FragColor = vec4(min(c * a * 2.4, vec3(5.5)), 1.0); }`, { uBurn: em.uniforms.uBurn }, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: true, side: THREE.DoubleSide });  // writes depth so it does not feed the sky-only god rays
  const flame = new THREE.Mesh(fg, fm); flame.position.y = -2.65; flame.renderOrder = 5; grp.add(flame);
  grp.userData = { b, uBurn: em.uniforms.uBurn };
  return grp;
}

// ---------------------------------------------------------------- birds
const FLOCK = 16;
function makeBirds() {
  const p = [], side = [];
  const tri = (a, b, c, sa, sb, sc) => { p.push(...a, ...b, ...c); side.push(sa, sb, sc); };
  for (const k of [-1, 1]) {
    tri([0, 0, 0.30], [k * 0.07, 0.01, 0.02], [0, 0, -0.24], 0, 0, 0);                       // body
    tri([0, 0.02, 0.32], [0, k * 0.07, 0.0], [0, 0, -0.26], 0, 0, 0);                        // body depth (reads edge-on)
    tri([0, 0, -0.18], [k * 0.13, 0, -0.42], [0, 0, -0.36], 0, 0, 0);                         // tail fan
    tri([k * 0.05, 0, 0.12], [k * 0.05, 0, -0.10], [k * 0.38, 0, 0.02], k * 0.1, k * 0.1, k * 1);   // inner wing
    tri([k * 0.05, 0, -0.10], [k * 0.38, 0, -0.08], [k * 0.38, 0, 0.02], k * 0.1, k * 1, k * 1);
    tri([k * 0.38, 0, 0.02], [k * 0.38, 0, -0.08], [k * 0.80, 0, -0.16], k * 1, k * 1, k * 2);     // outer wing, swept back
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  const m = mat(/* glsl */`attribute float aSide; varying vec3 vW;
    void main(){
      mat4 im = mat4(1.0);
      #ifdef USE_INSTANCING
      im = instanceMatrix;
      #endif
      float ph = fract(sin(dot(im[3].xz, vec2(3.1, 7.7)))*91.7)*6.28;
      vec3 p = position;
      float fl = sin(uTime*9.0 + ph), fl2 = sin(uTime*9.0 + ph - 0.7);
      float s = abs(aSide);
      p.y += abs(p.x)*0.22 + min(s, 1.0)*fl*0.42*abs(p.x)/0.38 + max(s - 1.0, 0.0)*fl2*0.38;
      vec4 w = modelMatrix*im*vec4(p*1.0, 1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    `varying vec3 vW; void main(){ gl_FragColor = vec4(atmo(vec3(0.02,0.018,0.016) + uSunCol*0.03, vW), 1.0); }`, {}, { side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(g, m, FLOCK); mesh.frustumCulled = false;
  return mesh;
}
const _o = new THREE.Object3D();
export function flockAt(T, center, vel, out) {
  const r = mulberry(5);
  for (let i = 0; i < FLOCK; i++) {
    const ox = (r() - 0.5) * 9, oy = (r() - 0.5) * 3.5, oz = (r() - 0.5) * 6, ph = r() * 6.28;
    out.push(center.clone().add(new THREE.Vector3(ox + Math.sin(T * 0.9 + ph) * 0.8, oy + Math.sin(T * 1.3 + ph) * 0.5, oz)).addScaledVector(vel, 0));
  }
  return out;
}

// ---------------------------------------------------------------- dust / pollen motes (pre-blurred by their own CoC)
function makeMotes() {
  const N = 420, r = mulberry(3), a = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { a[i * 4] = r(); a[i * 4 + 1] = r(); a[i * 4 + 2] = r(); a[i * 4 + 3] = r(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aR', new THREE.BufferAttribute(a, 4));
  const m = mat(/* glsl */`attribute vec4 aR; uniform vec3 uBox; uniform vec3 uBoxC; uniform vec3 uDof; uniform float uPx; uniform float uK;
    varying float vA; varying vec3 vW;
    void main(){
      vec3 p = (aR.xyz - 0.5) * uBox;
      p += vec3(sin(uTime*0.3 + aR.w*30.0)*0.8 + uTime*0.35, sin(uTime*0.45 + aR.w*17.0)*0.6, cos(uTime*0.27 + aR.w*11.0)*0.8);
      p = mod(p + uBox*0.5, uBox) - uBox*0.5;
      vec3 w = uBoxC + p; vW = w;
      vec4 mv = viewMatrix*vec4(w,1.0);
      float z = -mv.z;
      float coc = min(uDof.x*abs(1.0/max(z,0.05) - 1.0/uDof.y), uDof.z) * uK;
      float sz = max(2.0, coc*2.0) + uPx/z*0.010;
      gl_PointSize = sz;
      vA = (1.6 / (sz*sz*0.25 + 1.0)) * smoothstep(0.3, 1.5, z);
      gl_Position = projectionMatrix*mv;
    }`, /* glsl */`varying float vA; varying vec3 vW;
    void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
      vec3 V = normalize(cameraPosition - vW);
      float fwd = pow(max(dot(-V, uSunDir), 0.0), 3.0);
      float disc = smoothstep(0.5, 0.40, d) * (0.75 + 0.25*smoothstep(0.30, 0.48, d));
      vec3 c3 = uSunCol*vec3(1.0, 0.85, 0.6) * (0.05 + 5.0*fwd) * vA * disc * shadowAt(vW, 0.002);
      gl_FragColor = vec4(c3, 1.0); }`,
  { uBox: { value: new THREE.Vector3(30, 14, 30) }, uBoxC: { value: new THREE.Vector3() }, uDof: { value: new THREE.Vector3(30, 100, 11) }, uPx: { value: 600 }, uK: { value: 1 } },
  { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6;
  return pts;
}

// ---------------------------------------------------------------- assemble
export function buildWorld() {
  setSun(SUN.el, SUN.az);
  const scene = new THREE.Scene();
  const t0 = performance.now();
  scene.add(makeSky());
  const terrain = makeTerrain(); terrain.layers.enable(1); scene.add(terrain);
  scene.add(makeWater());
  const { pines, broads, grove } = placeTrees();
  const pm = treeMat(0), bmat = treeMat(1);
  const pg = [pineGeo(1), pineGeo(2), pineGeo(3)], bg = [broadGeo(4), broadGeo(5), broadGeo(6)];
  for (let k = 0; k < 3; k++) {
    scene.add(instanced(pg[k], pm, pines.filter((_, i) => i % 3 === k)));
    scene.add(instanced(bg[k], bmat, broads.filter((_, i) => i % 3 === k)));
  }
  scene.add(instanced(tallPineGeo(9), pm, grove));
  const grass = makeGrass(); scene.add(grass);
  const balloons = BALLOONS.map((b) => { const g = makeBalloon(b); scene.add(g); return g; });
  const birds = makeBirds(); scene.add(birds);
  const motes = makeMotes(); scene.add(motes);
  console.log('world built', Math.round(performance.now() - t0), 'ms', pines.length, 'pines', broads.length, 'broadleaf');
  return { scene, terrain, grass, balloons, birds, motes, counts: { pines: pines.length, broads: broads.length } };
}

export function updateWorld(W, T, shot) {
  U.uTime.value = T;
  for (const g of W.balloons) {
    const b = g.userData.b; balloonPos(b, T, g.position);
    g.rotation.set(Math.sin(T * 0.4 + b.alt) * 0.012, T * 0.03 + b.alt, Math.sin(T * 0.33 + b.alt) * 0.012);
    g.userData.uBurn.value = burn(b.id, T);
    // far balloons read as crescent blobs in the orbit/ending — keep only the hero when asked
    g.visible = !(shot.hideFar && b.id !== 'hero');
  }
  W.grass.visible = !!shot.grass;
  // birds: pure function of T, placed by the shot
  if (shot.flock) {
    const f = shot.flock(T); const pts = flockAt(T, f.c, f.v, []);
    pts.forEach((p, i) => { _o.position.copy(p); _o.rotation.set(-0.25 + 0.15 * Math.sin(T * 1.7 + i), Math.atan2(f.v.x, f.v.z), 0.35 * Math.sin(T * 0.9 + i * 1.3)); _o.scale.setScalar(f.s || 1); _o.updateMatrix(); W.birds.setMatrixAt(i, _o.matrix); });
    W.birds.instanceMatrix.needsUpdate = true; W.birds.visible = true;
  } else W.birds.visible = false;
}
