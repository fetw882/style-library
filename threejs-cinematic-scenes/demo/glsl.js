// Shared GLSL for every scene material: noise, sky, atmosphere (haze + valley mist + cloud shadows), shadow lookup.
// Approach after the threejs-cinematic-scenes skill (MIT (c) 2026 Michael Heina): one atmosphere for all materials,
// blue-grey haze away from the sun and warm toward it, luminance clamp 14 before the MSAA resolve.
// This code is our own; numbers follow the skill's references.
export const NOISE = /* glsl */`
float hash11(float p){ p = fract(p*0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x+q.y)*q.z); }
float hash31(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x+p.y)*p.z); }
float vnoise2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash31(i), hash31(i+vec3(1,0,0)), f.x), mix(hash31(i+vec3(0,1,0)), hash31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash31(i+vec3(0,0,1)), hash31(i+vec3(1,0,1)), f.x), mix(hash31(i+vec3(0,1,1)), hash31(i+vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm2(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*vnoise2(p); p = p*2.03 + 17.1; a *= 0.5; } return s/0.96875; }
float fbm3(vec3 p){ float a = 0.5, s = 0.0; for(int i=0;i<4;i++){ s += a*vnoise3(p); p = p*2.03 + 11.3; a *= 0.5; } return s/0.9375; }
`;

export const ATMO = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uTime;
uniform vec4 uFog;     // x mist density @ y=0 (1/m), y mist scale height (m), z uniform haze (1/m), w mist sun gain
uniform vec4 uCloud;   // x coverage bias, y cloud base altitude, z tile (m), w ground-shadow strength
uniform mat4 uShadowMat;
uniform sampler2D tShadow;
uniform vec2 uShadowTexel;

float hgPhase(float mu, float g){ float g2 = g*g; return (1.0-g2)/pow(max(1.0+g2-2.0*g*mu, 1e-4), 1.5); }

vec3 hazeCol(vec3 d){
  float sa = max(dot(normalize(d.xz + vec2(1e-5)), normalize(uSunDir.xz + vec2(1e-5))), 0.0);
  vec3 away = vec3(0.40, 0.51, 0.69);
  vec3 toward = vec3(1.0, 0.84, 0.66) * uSunCol;
  return mix(away, toward, pow(sa, 7.0)*0.72 + sa*0.05) * 0.86;
}
vec3 skyCol(vec3 d){
  float y = max(d.y, 0.0);
  vec3 zen = vec3(0.085, 0.19, 0.44);
  vec3 c = mix(hazeCol(d), zen, smoothstep(0.0, 0.55, pow(y, 0.75)));
  float sa = max(dot(d, uSunDir), 0.0);
  c += uSunCol*vec3(1.0, 0.84, 0.62)*(0.14*pow(sa, 8.0) + 0.6*pow(sa, 70.0) + 2.6*pow(sa, 700.0));
  return c;
}
float cloudDens(vec2 p){
  vec2 q = p / uCloud.z + vec2(uTime*0.0016, uTime*0.0004);
  float n = fbm2(q)*0.72 + vnoise2(q*4.3 + 3.1)*0.28;
  float mass = vnoise2(q*0.37 + 7.7);
  return smoothstep(0.50, 0.78, n + uCloud.x + 0.18*(mass-0.5));
}
float cloudShadow(vec3 wp){
  float t = (uCloud.y - wp.y) / max(uSunDir.y, 0.05);
  return 1.0 - uCloud.w * cloudDens(wp.xz + uSunDir.xz * t);
}
float shadowAt(vec3 wp, float bias){
  vec4 lp = uShadowMat * vec4(wp, 1.0);
  vec3 s = lp.xyz / lp.w * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  float sum = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 o = vec2(float(i), float(j)) * uShadowTexel * 1.4;
    sum += step(s.z - bias, texture2D(tShadow, s.xy + o).r);
  }
  return sum / 9.0;
}
vec3 atmo(vec3 col, vec3 wp){
  vec3 v = wp - cameraPosition; float dist = length(v); vec3 d = v / max(dist, 1e-3);
  float b = 1.0 / uFog.y, dy = v.y;
  float k = abs(b*dy) > 1e-4 ? (1.0 - exp(-b*dy)) / (b*dy) : 1.0;
  float mn = vnoise2(wp.xz/520.0 + vec2(uTime*0.006, 0.31))*0.65 + vnoise2(wp.xz/150.0 + 4.0)*0.35;
  float mist = 0.06 + 2.4*mn*mn;
  float odM = uFog.x * mist * exp(-b * cameraPosition.y) * k * dist;
  float Tm = exp(-odM);
  float mu = dot(d, uSunDir);
  vec3 mistCol = vec3(0.34, 0.43, 0.58)*0.80 + uSunCol*vec3(1.0, 0.80, 0.58)*hgPhase(mu, 0.55)*uFog.w;
  col = col*Tm + mistCol*(1.0 - Tm);
  float Th = exp(-uFog.z * max(dist - 120.0, 0.0));   // aerial perspective: layers recede by distance, the near field stays clean
  col = col*Th + hazeCol(d)*(1.0 - Th);
  float m = max(col.r, max(col.g, col.b));
  col *= min(1.0, 14.0 / max(m, 1e-3));
  return col;
}
`;
