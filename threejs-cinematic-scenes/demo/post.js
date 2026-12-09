// Film/lens post chain, own implementation of the order and numbers in the threejs-cinematic-scenes skill
// (references/post-chain.md, MIT (c) 2026 Michael Heina):
// MSAA x4 scene (sky inside) -> SAO (fixed noise) -> DOF with oval anamorphic bokeh + edge softness
// -> depth-aware reprojection motion blur -> bloom (mip chain) -> anamorphic streaks + ghosts -> god rays (sky only)
// -> film pass (distortion, CA, halation, Hable, warm-highlight / cool-shadow grade, vignette, grain).
import * as THREE from 'three';

const FS_GEO = new THREE.BufferGeometry();
FS_GEO.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const FS_CAM = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
class Pass {
  constructor(frag, uniforms = {}) {
    this.mat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: 'in vec3 position; out vec2 vUv; void main(){ vUv = position.xy*0.5+0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'precision highp float;\nprecision highp sampler2D;\nin vec2 vUv;\nlayout(location=0) out vec4 o;\n' + COMMON + frag,
      uniforms, depthTest: false, depthWrite: false,
    });
    this.u = this.mat.uniforms;
    this.mesh = new THREE.Mesh(FS_GEO, this.mat); this.mesh.frustumCulled = false;
  }
  run(r, target) { r.setRenderTarget(target); r.render(this.mesh, FS_CAM); }
}
const COMMON = /* glsl */`
uniform vec2 uNF;
float linZ(float d){ float n = uNF.x, f = uNF.y; return 2.0*n*f / (f + n - (2.0*d - 1.0)*(f - n)); }
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float h12(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x+q.y)*q.z); }
`;
const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...o });

export class Post {
  constructor(renderer, W, H) {
    this.r = renderer; this.W = W; this.H = H;
    const dt = new THREE.DepthTexture(W, H, THREE.FloatType);
    this.scene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true, depthTexture: dt, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.ao = rt(W / 2, H / 2); this.comb = rt(W, H); this.dof = rt(W, H); this.mb = rt(W, H);
    this.levels = []; this.ups = [];
    for (let i = 1; i <= 6; i++) { this.levels.push(rt(W >> i, H >> i)); this.ups.push(rt(W >> i, H >> i)); }
    this.sth = rt(W / 2, H / 2); this.sL = [0, 1, 2, 3].map(() => rt(W / 2, H / 2)); this.sA = this.sL[0];
    this.shaft = rt(W / 4, H / 4);
    const nf = { value: new THREE.Vector2(0.25, 30000) };
    this.nf = nf;
    const res = new THREE.Vector2(W, H);

    this.pAO = new Pass(/* glsl */`
    uniform sampler2D tDepth; uniform vec2 uRes; uniform float uTanH; uniform float uAsp;
    vec3 vpos(vec2 uv){ float z = linZ(texture(tDepth, uv).r); return vec3((uv*2.0-1.0)*vec2(uTanH*uAsp, uTanH)*z, -z); }
    void main(){
      float d = texture(tDepth, vUv).r;
      if (d >= 0.999999) { o = vec4(1.0); return; }
      vec3 p = vpos(vUv);
      vec2 px = 1.0/uRes;
      vec3 a = vpos(vUv + vec2(px.x, 0.0)) - p, b = vpos(vUv - vec2(px.x, 0.0)) - p;
      vec3 c = vpos(vUv + vec2(0.0, px.y)) - p, e = vpos(vUv - vec2(0.0, px.y)) - p;
      vec3 dx = abs(a.z) < abs(b.z) ? a : -b, dy = abs(c.z) < abs(e.z) ? c : -e;
      vec3 n = cross(dx, dy); float ln = length(n);
      if (!(ln > 1e-12)) { o = vec4(1.0); return; }
      n /= ln;
      float z = -p.z;
      float R = 1.6;
      float rad = R / (z * uTanH * 2.0);
      rad = min(rad, 0.12);
      float ang = h12(gl_FragCoord.xy) * 6.2831;     // fixed per pixel: no shimmer
      float occ = 0.0;
      for (int i = 0; i < 14; i++) {
        float t = (float(i) + 0.5) / 14.0;
        float a2 = ang + float(i)*2.39996;
        vec2 uv = vUv + vec2(cos(a2), sin(a2)) * vec2(1.0/uAsp, 1.0) * rad * sqrt(t);
        vec3 v = vpos(uv) - p;
        float vv = dot(v, v);
        occ += max(0.0, dot(v, n) - 0.01*z) / (vv + 0.02) * smoothstep(R*R*4.0, R*R, vv);
      }
      float ao = clamp(1.0 - 1.4*occ/14.0, 0.0, 1.0); if (!(ao == ao)) ao = 1.0;
      o = vec4(vec3(ao*ao), 1.0);
    }`, { tDepth: { value: dt }, uNF: nf, uRes: { value: new THREE.Vector2(W / 2, H / 2) }, uTanH: { value: 0.25 }, uAsp: { value: W / H } });

    this.pComb = new Pass(/* glsl */`
    uniform sampler2D tColor; uniform sampler2D tAO; uniform sampler2D tDepth; uniform float uAO;
    void main(){ vec3 c = texture(tColor, vUv).rgb; float d = texture(tDepth, vUv).r;
      float ao = texture(tAO, vUv).r; if (!(ao == ao)) ao = 1.0; if (d < 0.999999) c *= mix(1.0, ao, uAO);
      if (!(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b)) c = texture(tColor, vUv + vec2(1.0/1440.0, 0.0)).rgb;
      if (!(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b)) c = vec3(0.0);
      o = vec4(min(c, vec3(60.0)), 1.0); }`,
      { tColor: { value: this.scene.texture }, tAO: { value: this.ao.texture }, tDepth: { value: dt }, uAO: { value: 0.85 } });

    this.pDOF = new Pass(/* glsl */`
    uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec3 uDof; uniform float uEdge; uniform vec2 uRes; uniform float uK;
    float edgeCoc(vec2 uv){ vec2 p = uv*2.0-1.0; return uEdge*smoothstep(0.28, 1.22, p.x*p.x + p.y*p.y*0.26); }
    float coc(float z, vec2 uv){ return min(uDof.x*uK*abs(1.0/z - 1.0/uDof.y) + edgeCoc(uv), uDof.z*uK); }
    void main(){
      float z0 = linZ(texture(tDepth, vUv).r);
      float c0 = coc(z0, vUv);
      vec3 acc = texture(tColor, vUv).rgb; float ws = 1.0;
      float maxR = uDof.z*uK + uEdge;
      if (maxR < 0.6) { o = vec4(acc, 1.0); return; }
      for (int i = 0; i < 96; i++) {
        float t = (float(i) + 0.5) / 96.0;
        float r = sqrt(t) * maxR;
        float a = float(i) * 2.39996323;
        vec2 off = vec2(cos(a)*0.60, sin(a)) * r;
        vec2 uv = vUv + off / uRes;
        float zs = linZ(texture(tDepth, uv).r);
        float cs = coc(zs, uv);
        if (zs > z0) cs = min(cs, c0*2.0);          // background cannot blur over a sharper foreground
        float w = clamp(cs - r + 1.0, 0.0, 1.0) / max(1.0, cs*cs*0.04);
        acc += texture(tColor, uv).rgb * w; ws += w;
      }
      o = vec4(acc/ws, 1.0);
    }`, { tColor: { value: this.comb.texture }, tDepth: { value: dt }, uNF: nf, uDof: { value: new THREE.Vector3(30, 100, 11) }, uEdge: { value: 6 }, uRes: { value: res }, uK: { value: 1 } });

    this.pMB = new Pass(/* glsl */`
    uniform sampler2D tColor; uniform sampler2D tDepth; uniform mat4 uInvVP; uniform mat4 uPrevVP; uniform vec2 uRes; uniform float uMax;
    void main(){
      float d = texture(tDepth, vUv).r;
      vec4 wp = uInvVP * vec4(vUv*2.0-1.0, d*2.0-1.0, 1.0); wp /= wp.w;
      vec4 pp = uPrevVP * wp;
      vec2 prev = pp.xy/pp.w*0.5 + 0.5;
      vec2 vel = vUv - prev;
      float L = length(vel*uRes);
      if (L < 0.5) { o = vec4(texture(tColor, vUv).rgb, 1.0); return; }
      vel *= min(1.0, uMax / L);
      float zc = linZ(d), j = h12(gl_FragCoord.xy) - 0.5;
      vec3 acc = vec3(0.0); float ws = 0.0;
      for (int i = 0; i < 16; i++) {
        vec2 uv = vUv + vel * ((float(i) + 0.5 + j)/16.0 - 0.5);
        float w = step(zc*0.93, linZ(texture(tDepth, uv).r));   // depth-aware: nearer samples are skipped
        acc += texture(tColor, uv).rgb * w; ws += w;
      }
      o = vec4(ws > 0.5 ? acc/ws : texture(tColor, vUv).rgb, 1.0);
    }`, { tColor: { value: this.dof.texture }, tDepth: { value: dt }, uNF: nf, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uRes: { value: res }, uMax: { value: 70 } });

    this.pDown = new Pass(/* glsl */`
    uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uKaris;
    vec3 s(vec2 o2){ return texture(tSrc, vUv + o2*uTexel).rgb; }
    vec3 kw(vec3 c){ return uKaris > 0.5 ? c / (1.0 + luma(c)*0.25) : c; }
    void main(){
      vec3 a = s(vec2(-2,2)), b = s(vec2(0,2)), c = s(vec2(2,2)), d = s(vec2(-2,0)), e = s(vec2(0,0)), f = s(vec2(2,0)),
           g = s(vec2(-2,-2)), h = s(vec2(0,-2)), i = s(vec2(2,-2)), j = s(vec2(-1,1)), k = s(vec2(1,1)), l = s(vec2(-1,-1)), m = s(vec2(1,-1));
      vec3 r = kw(e)*0.125 + kw(a+c+g+i)*0.03125 + kw(b+d+f+h)*0.0625 + kw(j+k+l+m)*0.125;
      if (uKaris > 0.5) r /= max(1e-4, 1.0 - luma(r)*0.25);
      o = vec4(min(r, vec3(60.0)), 1.0);
    }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } });
    this.pUp = new Pass(/* glsl */`
    uniform sampler2D tLow; uniform sampler2D tCur; uniform vec2 uTexel;
    void main(){
      vec3 t = vec3(0.0);
      t += texture(tLow, vUv + vec2(-1,-1)*uTexel).rgb + texture(tLow, vUv + vec2(1,-1)*uTexel).rgb
         + texture(tLow, vUv + vec2(-1,1)*uTexel).rgb + texture(tLow, vUv + vec2(1,1)*uTexel).rgb;
      t += (texture(tLow, vUv + vec2(0,-1)*uTexel).rgb + texture(tLow, vUv + vec2(0,1)*uTexel).rgb
         + texture(tLow, vUv + vec2(-1,0)*uTexel).rgb + texture(tLow, vUv + vec2(1,0)*uTexel).rgb)*2.0;
      t += texture(tLow, vUv).rgb*4.0;
      o = vec4(texture(tCur, vUv).rgb + t/16.0, 1.0);
    }`, { tLow: { value: null }, tCur: { value: null }, uTexel: { value: new THREE.Vector2() } });

    this.pSth = new Pass(/* glsl */`
    uniform sampler2D tSrc; uniform vec2 uTh;
    uniform vec2 uTx;
    void main(){ vec3 c = max(max(texture(tSrc, vUv + uTx*vec2(-0.5,-0.5)).rgb, texture(tSrc, vUv + uTx*vec2(0.5,-0.5)).rgb),
                              max(texture(tSrc, vUv + uTx*vec2(-0.5,0.5)).rgb, texture(tSrc, vUv + uTx*vec2(0.5,0.5)).rgb)); float l = luma(c);
      c *= min(1.0, uTh.y / max(l, 1e-3)); l = luma(c);
      o = vec4(c * max(l - uTh.x, 0.0) / max(l, 1e-3), 1.0); }`, { tSrc: { value: this.mb.texture }, uTx: { value: new THREE.Vector2(1 / W, 1 / H) }, uTh: { value: new THREE.Vector2(9.0, 18) } });
    this.pStreak = new Pass(/* glsl */`
    uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uStep;
    void main(){ vec3 acc = vec3(0.0); float ws = 0.0;
      for (int i = -6; i <= 6; i++) { float w = exp(-abs(float(i))*0.32); acc += texture(tSrc, vUv + vec2(float(i)*uStep*uTexel.x, 0.0)).rgb*w; ws += w; }
      o = vec4(acc/ws, 1.0); }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2(2 / W, 2 / H) }, uStep: { value: 1 } });

    this.pShaft = new Pass(/* glsl */`
    uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 uSun; uniform float uTh; uniform float uAsp;
    void main(){
      vec2 dlt = (vUv - uSun) / 40.0 * 0.92;
      vec2 uv = vUv; float dec = 1.0; vec3 acc = vec3(0.0);
      float j = h12(gl_FragCoord.xy);
      uv -= dlt * j;
      for (int i = 0; i < 40; i++) {
        uv -= dlt;
        vec2 cu = clamp(uv, 0.0, 1.0);
        float sky = step(0.999999, texture(tDepth, cu).r);
        vec3 c = texture(tColor, cu).rgb; float l = luma(c);
        vec2 ds = (cu - uSun) * vec2(uAsp, 1.0);
        acc += c * max(l - uTh, 0.0)/max(l, 1e-3) * sky * dec * exp(-dot(ds, ds)*7.0);   // only sky near the sun feeds the rays
        dec *= 0.955;
      }
      vec2 dd = (vUv - uSun) * vec2(uAsp, 1.0);
      o = vec4(acc / 40.0 * exp(-dot(dd, dd)*0.9), 1.0);
    }`, { tColor: { value: this.comb.texture }, tDepth: { value: dt }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uTh: { value: 0.8 }, uAsp: { value: W / H } });

    this.pFilm = new Pass(/* glsl */`
    uniform sampler2D tColor; uniform sampler2D tBloom; uniform sampler2D tStreak; uniform sampler2D tS2; uniform sampler2D tS3; uniform sampler2D tS4; uniform sampler2D tGhost; uniform sampler2D tShaft;
    uniform vec2 uRes; uniform float uExp; uniform vec3 uTint; uniform float uShaft; uniform float uFrame; uniform float uFade;
    uniform float uStreak; uniform float uGrain; uniform vec2 uSun; uniform float uSunIn; uniform float uPunch;
    vec3 hable(vec3 x){ float A=0.15,B=0.50,C=0.10,D=0.20,E=0.02,F=0.30; return ((x*(A*x+C*B)+D*E)/(x*(A*x+B)+D*F))-E/F; }
    float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(h12(i), h12(i+vec2(1,0)), f.x), mix(h12(i+vec2(0,1)), h12(i+vec2(1,1)), f.x), f.y); }
    void main(){
      vec2 p = vUv*2.0 - 1.0;
      float r2 = (p.x*p.x + p.y*p.y*0.26) / 1.26;
      vec2 q = p * (1.0 + 0.085*r2) / 1.085;                         // barrel distortion, anamorphic squeeze
      vec2 uv = q*0.5 + 0.5;
      float ca = 0.0034 * r2;
      vec3 col;
      col.r = texture(tColor, (q*(1.0 + ca))*0.5 + 0.5).r;
      col.g = texture(tColor, uv).g;
      col.b = texture(tColor, (q*(1.0 - ca))*0.5 + 0.5).b;
      vec3 bloom = texture(tBloom, uv).rgb;
      col = mix(col, bloom, 0.045);
      col += vec3(1.0, 0.33, 0.12) * max(bloom - 1.0, 0.0) * 0.085;   // halation
      vec3 stkCore = texture(tStreak, uv).rgb*0.25 + texture(tS2, uv).rgb*0.7;              // horizontal pyramid: thin warm core ...
      vec3 stkTail = texture(tS3, uv).rgb*1.4 + texture(tS4, uv).rgb*2.4;                   // ... and a long cool tail
      col += (stkCore*vec3(1.0, 0.92, 0.82) + stkTail*vec3(0.55, 0.72, 1.0)) * uStreak * 2.0 * max(uSunIn, 0.15);
      // lens ghosts only when the sun is actually in / near frame — otherwise a burner or rim makes a rogue crescent
      vec2 gd = 0.5 - uv;
      vec3 gh = texture(tGhost, uv + gd*1.35).rgb * vec3(0.9, 0.6, 0.3) + texture(tGhost, uv + gd*2.25).rgb * vec3(0.3, 0.6, 0.9)
              + texture(tGhost, uv + gd*1.7).rgb * vec3(0.6, 0.9, 0.5) * 0.6;
      col += gh * 0.008 * uSunIn;
      col += texture(tShaft, uv).rgb * vec3(1.0, 0.88, 0.70) * uShaft;
      col *= uExp;
      float l = luma(col);
      col = mix(col, vec3(l), smoothstep(3.0, 14.0, l)*0.5);         // highlight desaturation
      col = hable(col*1.9) / hable(vec3(11.2));
      l = luma(col);
      // split tone: cool shadows, neutral mids, warm only in the highlights (never an overall yellow cast)
      col *= mix(vec3(0.97, 1.0, 1.04), vec3(1.05, 1.0, 0.90), smoothstep(0.35, 0.85, l));
      col = mix(col, col*vec3(0.86, 0.97, 1.14), (1.0 - smoothstep(0.0, 0.38, l))*0.70);
      float yl = max(min(col.r, col.g) - col.b, 0.0);                                   // pull yellow out of the mids
      col -= vec3(0.28, 0.20, -0.08) * yl * smoothstep(0.08, 0.30, l) * (1.0 - smoothstep(0.55, 0.9, l));
      // soft black point — keep shadow detail (orbit/ending were crushing to mud)
      col = max(col - 0.004, 0.0) / (1.0 - 0.004);
      col = mix(col, col + vec3(0.012, 0.016, 0.028), (1.0 - smoothstep(0.0, 0.22, luma(col)))*0.55);
      col = pow(max(col, 0.0), vec3(1.02));
      col = clamp(col, 0.0, 1.0);                                                        // the S-curve below folds back above 1 (made the sun core blue)
      col = mix(col, col*col*(3.0 - 2.0*col), 0.62 + uPunch*0.3);
      col = max(mix(vec3(luma(col)), col, 1.10 + uPunch*0.1), 0.0);
      col *= uTint;
      float vig = 1.0 - 0.18*smoothstep(0.35, 1.45, length(p*vec2(1.0, 0.75)));
      col *= vig;
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0/2.2));
      // film grain: grains are a share of the frame, fresh each 1/24 s, densest in the mids
      vec2 gp = gl_FragCoord.xy / 1.6 + vec2(h12(vec2(uFrame, 2.3)), h12(vec2(uFrame, 7.9)))*977.0;
      float a = gn(gp) + gn(gp*1.93 + 17.0)*0.62 + gn(gp*3.71 + 51.0)*0.38;
      float g = (a - 1.0)*1.35, lc = clamp(luma(col), 0.0, 1.0);
      float resp = mix(0.35, 1.0, 4.0*lc*(1.0 - lc));
      vec3 chroma = vec3(gn(gp + 3.0), gn(gp + 9.0), gn(gp + 21.0)) - 0.5;
      col += (vec3(g) + chroma*0.2) * uGrain * resp;
      col *= uFade;
      o = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`, { tColor: { value: this.mb.texture }, tBloom: { value: this.ups[0].texture }, tStreak: { value: this.sL[0].texture }, tS2: { value: this.sL[1].texture }, tS3: { value: this.sL[2].texture }, tS4: { value: this.sL[3].texture }, tGhost: { value: this.sth.texture }, tShaft: { value: this.shaft.texture },
      uRes: { value: res }, uExp: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uShaft: { value: 2.5 }, uFrame: { value: 0 }, uFade: { value: 1 }, uStreak: { value: 0.085 }, uGrain: { value: 0.05 },
      uSun: { value: new THREE.Vector2() }, uSunIn: { value: 0 }, uPunch: { value: 0 } });
    this.pCopy = new Pass(`uniform sampler2D tSrc; uniform float uMode; void main(){ vec3 c = texture(tSrc, vUv).rgb; o = vec4(uMode > 0.5 ? c : pow(clamp(c/(1.0+c),0.0,1.0), vec3(1.0/2.2)), 1.0); }`, { tSrc: { value: null }, uMode: { value: 0 } });
  }

  render(scene, cam, prevVP, s) {
    const r = this.r, W = this.W, H = this.H;
    this.nf.value.set(cam.near, cam.far);
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam);
    this.pAO.u.uTanH.value = Math.tan(cam.fov * Math.PI / 360); this.pAO.run(r, this.ao);
    this.pComb.run(r, this.comb);
    const K = H / 822;
    this.pDOF.u.uDof.value.set(s.dof[0], s.dof[1], s.dof[2]); this.pDOF.u.uK.value = K; this.pDOF.u.uEdge.value = (s.edge ?? 6) * K;
    this.pDOF.run(r, this.dof);
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.pMB.u.uInvVP.value.copy(vp).invert(); this.pMB.u.uPrevVP.value.copy(prevVP); this.pMB.u.uMax.value = 70 * K * (s.mbMax ?? 1);
    this.pMB.run(r, this.mb);
    // bloom chain
    let src = this.mb.texture, sw = W, sh = H;
    for (let i = 0; i < 6; i++) {
      this.pDown.u.tSrc.value = src; this.pDown.u.uTexel.value.set(1 / sw, 1 / sh); this.pDown.u.uKaris.value = i === 0 ? 1 : 0;
      this.pDown.run(r, this.levels[i]); src = this.levels[i].texture; sw = W >> (i + 1); sh = H >> (i + 1);
    }
    let low = this.levels[5].texture;
    for (let i = 4; i >= 0; i--) {
      this.pUp.u.tLow.value = low; this.pUp.u.tCur.value = this.levels[i].texture; this.pUp.u.uTexel.value.set(1 / (W >> (i + 2)), 1 / (H >> (i + 2)));
      this.pUp.run(r, this.ups[i]); low = this.ups[i].texture;
    }
    // streaks
    this.pSth.run(r, this.sth);
    let a = this.sth;
    const steps = [1, 3.5, 12, 40];
    for (let i = 0; i < steps.length; i++) {
      this.pStreak.u.tSrc.value = a.texture; this.pStreak.u.uStep.value = steps[i];
      this.pStreak.run(r, this.sL[i]); a = this.sL[i];
    }
    // god rays
    const sp = s.sunWorld.clone().project(cam);
    const camDir = new THREE.Vector3(); cam.getWorldDirection(camDir);
    const facing = camDir.dot(s.sunDir);
    this.pShaft.u.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); this.pShaft.u.uTh.value = s.shth ?? 0.8;
    const near = facing > 0 && Math.abs(sp.x) < 2.2 && Math.abs(sp.y) < 2.2;
    if (near) this.pShaft.run(r, this.shaft); else { r.setRenderTarget(this.shaft); r.clear(); }
    const f = this.pFilm.u;
    f.uExp.value = s.exp; f.uTint.value.set(...(s.tint || [1, 1, 1])); f.uShaft.value = near ? s.shaft : 0; f.uFrame.value = s.frame;
    f.uFade.value = s.fade; f.uStreak.value = s.streak ?? 0.085; f.uGrain.value = s.grain ?? 0.05; f.uPunch.value = s.punch ?? 0;
    f.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    // 1 when sun is in frame, falls off outside — kills rogue ghosts from the burner alone
    const sx = Math.abs(sp.x), sy = Math.abs(sp.y);
    // require the sun well inside the frame before any ghost/streak seed is allowed
    f.uSunIn.value = (facing > 0 && sx < 0.92 && sy < 0.92) ? (1 - Math.max(sx, sy) * 0.35) : 0;
    this.pFilm.run(r, null);
  }
  debug(which) { // draw an intermediate buffer to the screen
    const m = { ao: this.ao, comb: this.comb, dof: this.dof, mb: this.mb, bloom: this.ups[0], streak: this.sL[3], s0: this.sL[0], sth: this.sth, lev0: this.levels[0], shaft: this.shaft }[which];
    this.pCopy.u.tSrc.value = m.texture; this.pCopy.u.uMode.value = which === 'ao' ? 1 : 0; this.pCopy.run(this.r, null);
  }
}
