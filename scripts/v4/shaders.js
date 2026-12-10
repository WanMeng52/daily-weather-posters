/* ==========================================================================
   V4 · GLSL LIBRARY
   Everything is authored for WebGL2 / GLSL ES 1.00 via three ShaderMaterial.
   ========================================================================== */

export const NOISE = `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

export const bgVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const bgFrag = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uDensity;
uniform float uIntro;
uniform vec3 uColorA;
uniform vec3 uColorB;
${NOISE}
void main() {
  vec2 p = vUv * vec2(2.4, 1.35);
  float t = uTime * 0.028;
  float n = 0.0;
  float amp = 0.58;
  for (int i = 0; i < 4; i++) {
    n += amp * snoise(vec3(p * (1.0 + float(i) * 0.9), t + float(i) * 2.7));
    amp *= 0.52;
    p *= 1.03;
  }
  float mask = smoothstep(0.0, 0.32, vUv.y) * (1.0 - smoothstep(0.52, 1.0, vUv.y));
  mask *= smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
  float veil = smoothstep(-0.25, 0.9, n) * 0.55 + 0.10;
  vec3 col = mix(uColorA, uColorB, clamp(n * 0.5 + 0.5, 0.0, 1.0));
  gl_FragColor = vec4(col, veil * mask * uDensity * uIntro);
}
`;

export const floorVert = `
varying vec3 vWorldPosition;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPosition = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const floorFrag = `
precision highp float;
varying vec3 vWorldPosition;
uniform float uTime;
uniform float uIntro;
uniform vec3 uColor;
uniform vec3 uAccent;
void main() {
  vec2 p = vWorldPosition.xz;
  float r = length(p);
  vec2 f = abs(fract(p * 0.62) - 0.5);
  float grid = 1.0 - smoothstep(0.0, 0.018, min(f.x, f.y));
  float glow = exp(-r * 0.72);
  float ring = 1.0 - smoothstep(0.0, 0.035, abs(r - 1.32 - sin(uTime * 0.32) * 0.07));
  vec3 col = uColor * glow * 0.22;
  col += uAccent * ring * 0.12;
  col += uColor * grid * 0.06 * (1.0 - smoothstep(0.0, 9.0, r));
  float alpha = (glow * 0.42 + grid * 0.055 + ring * 0.28) * (1.0 - smoothstep(4.0, 17.0, r));
  gl_FragColor = vec4(col, alpha * uIntro);
}
`;

export const glassVert = `
varying vec3 vWorldPosition;
varying vec3 vNormalW;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPosition = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const glassFrag = `
precision highp float;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uIce;
uniform vec3 uLime;
uniform vec3 uLight;
void main() {
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPosition);
  // clamp before pow: a normal/dot rounding error must never feed a negative base
  float fres = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 0.0), 2.2);
  vec3 R = reflect(-V, N);
  float spec = pow(max(dot(R, normalize(uLight)), 0.0), 52.0);
  float band = smoothstep(0.55, 1.0, sin(vUv.y * 26.0 - uTime * 0.55) * 0.5 + 0.5);
  vec3 col = uIce * fres * 1.05
           + uLime * spec * 0.5
           + uIce * band * 0.05;
  float alpha = (0.035 + fres * 0.5 + spec * 0.42 + band * 0.03) * uOpacity;
  gl_FragColor = vec4(clamp(col, 0.0, 8.0), clamp(alpha, 0.0, 1.0));
}
`;

export const vortexVert = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
uniform float uTime;
uniform float uAmp;
uniform float uFlow;
void main() {
  vUv = uv;
  vec3 p = position;
  float a = atan(p.z, p.x);
  float swirl = a + uTime * 0.6 * uFlow + uv.y * 9.0;
  p.x += sin(swirl * 2.0 + uv.y * 12.0) * 0.042 * uAmp;
  p.z += cos(swirl * 1.7 + uv.y * 9.0) * 0.042 * uAmp;
  p.y += sin(swirl * 0.8) * 0.022 * uAmp;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPosition = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const vortexFrag = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uIce;
uniform vec3 uLime;
void main() {
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPosition);
  // dot can exceed 1 by a few ULPs; clamp the absorbed value and the base.
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fres = pow(max(1.0 - ndv, 0.0), 1.55);
  float swirl = sin(vUv.y * 34.0 - uTime * 2.1 + sin(vUv.x * 9.0) * 1.1);
  float band = smoothstep(0.45, 1.0, swirl);
  float edge = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.82, 1.0, vUv.y));
  float lines = band * edge;
  vec3 col = mix(uIce, uLime, 0.22 + 0.55 * (sin(vUv.y * 2.6 + uTime * 0.35) * 0.5 + 0.5));
  col *= 0.65 + fres * 1.4;
  float alpha = (lines * 0.6 + fres * 0.22) * uOpacity;
  gl_FragColor = vec4(clamp(col * (0.9 + lines * 1.4), 0.0, 8.0), clamp(alpha, 0.0, 1.0));
}
`;

export const coreVert = `
precision highp float;
uniform float uTime;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
${NOISE}
void main() {
  vec3 p = position;
  float n = snoise(p * 2.3 + vec3(0.0, uTime * 0.55, uTime * 0.2));
  p += normal * n * 0.055;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPosition = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const coreFrag = `
precision highp float;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uIce;
uniform vec3 uLime;
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float f = pow(max(1.0 - ndv, 0.0), 1.3);
  float pulse = 0.62 + 0.38 * sin(uTime * 1.9);
  vec3 col = mix(uIce, uLime, 0.55) * (0.45 + f * 1.9) * pulse;
  gl_FragColor = vec4(clamp(col, 0.0, 8.0), clamp((0.5 + f * 0.5) * uOpacity, 0.0, 1.0));
}
`;

export const particleVert = `
precision highp float;
attribute vec4 aSeed;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uTurb;
uniform float uFlow;
uniform float uWind;
uniform vec2 uWindDir;
uniform vec3 uPointer;
uniform vec4 uShock;
uniform float uIntro;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec3 vColor;
varying float vAlpha;
${NOISE}
void main() {
  vec3 p = position;
  float seed = aSeed.w;
  float r = length(p.xz);
  float angle = atan(p.z, p.x);
  angle += uTime * uFlow * (0.28 + 1.25 / (r + 0.55));
  float funnel = smoothstep(-1.75, 1.75, p.y);
  float radius = mix(0.44, 1.86, funnel) + 0.11 * sin(uTime * 0.55 + seed * 6.283);
  p.xz = vec2(cos(angle), sin(angle)) * mix(r, radius, 0.72);
  p.y += sin(uTime * 0.5 + seed * 8.0 + r * 1.6) * 0.10;

  p.xz += uWindDir * sin(uTime * 0.4 + seed * 6.283) * 0.18 * uWind;

  float n = snoise(vec3(p.xz * 0.55 + uWindDir * 0.35, p.y * 0.42 + uTime * 0.14));
  p += vec3(cos(seed * 12.5 + n * 2.0), sin(seed * 7.3 + n * 1.4), sin(n * 2.6 + seed * 3.1)) * n * 0.20 * uTurb;

  vec3 d = uPointer - p;
  float dl = length(d) + 0.0001;
  p += (d / dl) * (1.0 - smoothstep(0.1, 1.8, dl)) * 0.26;

  float age = uShock.w;
  if (age > 0.0 && age < 1.0) {
    vec3 sd = p - uShock.xyz;
    float sl = length(sd) + 0.0001;
    float w = 1.0 - smoothstep(0.0, 0.24, abs(sl - age * 2.7));
    p += (sd / sl) * w * (1.0 - age) * 0.62;
  }

  p.y += (1.0 - uIntro) * -1.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float depthFade = 1.0 - smoothstep(3.0, 11.0, -mv.z);
  gl_PointSize = uSize * uPixelRatio * (0.4 + seed * 0.95) * (3.0 / max(-mv.z, 0.25));
  gl_PointSize = clamp(gl_PointSize, 0.6, 17.0 * uPixelRatio);

  vColor = mix(uColorA, uColorB, smoothstep(0.1, 0.95, fract(seed * 3.77)));
  vAlpha = depthFade * (0.25 + 0.75 * fract(seed * 11.3));
}
`;

export const particleFrag = `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = 1.0 - smoothstep(0.0, 0.5, d);
  float alpha = clamp(core * core * vAlpha * 0.55, 0.0, 1.0);
  gl_FragColor = vec4(clamp(vColor * (1.2 + core * 1.5), 0.0, 8.0), alpha);
}
`;

export const fogVert = `
precision highp float;
attribute vec2 aSeed;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
varying float vAlpha;
varying float vRot;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.026 + aSeed.x * 6.283) * 1.3;
  p.y += cos(uTime * 0.021 + aSeed.x * 4.1) * 0.55;
  p.z += sin(uTime * 0.019 + aSeed.x * 8.7) * 0.8;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * aSeed.y * (9.0 / max(-mv.z, 0.5)) * uPixelRatio, 8.0, 300.0);
  vAlpha = (1.0 - smoothstep(4.0, 18.0, -mv.z)) * (0.35 + 0.65 * fract(aSeed.x * 7.3));
  vRot = aSeed.x * 6.283;
}
`;

export const fogFrag = `
precision highp float;
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uIntro;
varying float vAlpha;
varying float vRot;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float cs = cos(vRot);
  float sn = sin(vRot);
  c = mat2(cs, -sn, sn, cs) * c + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) discard;
  float a = texture2D(uMap, c).a;
  a *= smoothstep(0.0, 0.22, c.x) * (1.0 - smoothstep(0.78, 1.0, c.x));
  a *= smoothstep(0.0, 0.22, c.y) * (1.0 - smoothstep(0.78, 1.0, c.y));
  gl_FragColor = vec4(clamp(uColor, 0.0, 8.0), clamp(a * vAlpha * uOpacity * uIntro, 0.0, 1.0));
}
`;

export const shockVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const shockFrag = `
precision highp float;
varying vec2 vUv;
uniform float uOpacity;
uniform vec3 uColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(0.68, 0.9, d) * (1.0 - smoothstep(0.9, 1.0, d));
  float core = (1.0 - smoothstep(0.0, 0.32, d)) * 0.22;
  float alpha = clamp((ring * 0.85 + core) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(clamp(uColor * (1.2 + ring * 1.6), 0.0, 8.0), alpha);
}
`;

/* ---------- post-processing ---------- */

export const fsVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const brightFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uThreshold;
void main() {
  // Cap HDR before computing the threshold ratio: Inf/Inf becomes NaN and
  // blooms into black rectangles on some drivers.
  vec3 c = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 16.0);
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - uThreshold, 0.0) / max(l, 0.0001);
  gl_FragColor = vec4(clamp(c * k, 0.0, 16.0), 1.0);
}
`;

export const blurFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uDir;
void main() {
  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
  s += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
  s += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(s, 1.0);
}
`;

export const compositeFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom1;
uniform sampler2D tBloom2;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uBloom;
uniform float uBloomMips;
uniform float uDof;
uniform float uChroma;
uniform float uGrain;
uniform float uVignette;
uniform float uExposure;
uniform float uIntro;

float linearDepth(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// A NaN or negative sample turns into black/bloom rectangles on some drivers.
// Do not let a bad pixel poison the whole composite.
vec3 finite3(vec3 c) {
  if (!(c.r >= 0.0)) c.r = 0.0;
  if (!(c.g >= 0.0)) c.g = 0.0;
  if (!(c.b >= 0.0)) c.b = 0.0;
  return c;
}

void main() {
  vec2 uv = vUv;
  vec3 base = finite3(clamp(texture2D(tScene, uv).rgb, 0.0, 16.0));

  if (uDof > 0.5) {
    float dz = linearDepth(uv);
    float coc = clamp(abs(dz - uFocus) / max(uFocus * 0.55, 0.8), 0.0, 1.0);
    if (coc > 0.015) {
      vec3 blur = base;
      float total = 1.0;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398 + 0.35;
        vec2 off = vec2(cos(a), sin(a)) * coc * 6.5 / uRes;
        blur += clamp(texture2D(tScene, uv + off).rgb, 0.0, 16.0);
        total += 1.0;
      }
      base = mix(base, blur / total, smoothstep(0.015, 0.65, coc) * 0.9);
    }
  }

  vec2 dir = uv - 0.5;
  float ca = uChroma * dot(dir, dir);
  vec3 shifted;
  shifted.r = clamp(texture2D(tScene, uv + dir * ca * 0.004).r, 0.0, 16.0);
  shifted.g = base.g;
  shifted.b = clamp(texture2D(tScene, uv - dir * ca * 0.004).b, 0.0, 16.0);
  base = clamp(mix(base, shifted, 0.8), 0.0, 16.0);

  vec3 bloom = texture2D(tBloom1, uv).rgb * 0.72;
  if (uBloomMips > 0.5) bloom += texture2D(tBloom2, uv).rgb * 0.95;
  base += clamp(finite3(bloom), 0.0, 8.0) * uBloom;

  base = finite3(clamp(base * uExposure, 0.0, 12.0));
  // Stable ACES: denominator is bounded away from zero, inputs are finite.
  base = (base * (2.51 * base + 0.03)) / max(base * (2.43 * base + 0.59) + 0.14, 0.14);
  base = clamp(pow(max(base, 0.0), vec3(1.0 / 2.2)), 0.0, 1.0);

  float vig = 1.0 - smoothstep(0.28, 0.95, length(dir) * 1.18);
  base *= mix(1.0, vig, uVignette);

  float g = hash(uv * uRes + fract(uTime) * 431.0) - 0.5;
  base += g * uGrain;

  base *= uIntro;
  gl_FragColor = vec4(clamp(base, 0.0, 1.0), 1.0);
}
`;
