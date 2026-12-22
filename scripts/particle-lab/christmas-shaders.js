/* HJ.FORM — Christmas field shaders.
   Soft procedural sprite atlas + analytic vertex motion; no image requests.
   The bloom passes are deliberately tiny: threshold → two separable blurs. */

export const CHRISTMAS_VERT = /* glsl */ `
attribute float aKind;
attribute float aSeed;
attribute float aSize;

uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uOpacity;
uniform float uDayMode;
uniform float uPointerStrength;
uniform float uPointerPolarity;
uniform float uBurst;
uniform float uBurstPulse;
uniform float uIntro;
uniform float uMode;
uniform vec3 uPointer;
uniform vec3 uBurstOrigin;
uniform vec3 uColorLime;
uniform vec3 uColorIce;
uniform vec3 uColorWarm;
uniform vec3 uColorRose;
uniform vec3 uColorMint;
uniform vec3 uColorViolet;

varying vec3 vColor;
varying float vAlpha;
varying float vKind;
varying float vBurst;
varying float vSeed;
varying float vMode;
varying float vHeight;

void main() {
  vec3 p = position;
  float kind = aKind;
  float seed = aSeed;
  float height = clamp((position.y - 0.55) / 4.10, 0.0, 1.0);

  /* Canopy flow: whole boughs breathe around the trunk, thin needles shiver
     in place so the dense silhouette stays readable from every angle. */
  if (kind < 1.5 || (kind > 8.5 && kind < 9.5)) {
    float helix = sin(uTime * 0.34 + seed * 6.28318 + position.y * 0.86) * 0.020
                + sin(uTime * 0.21 + position.y * 1.65) * 0.010;
    float cs = cos(helix);
    float sn = sin(helix);
    p.xz = mat2(cs, -sn, sn, cs) * p.xz;
    p.y += sin(uTime * 0.72 + seed * 17.0 + position.x * 1.4) * 0.014;
    if (kind > 0.5 && kind < 1.5) {
      p.xz *= 1.0 + 0.022 * sin(uTime * 0.8 + seed * 6.28318 + position.y * 1.3);
    }
  }
  if (kind > 3.5 && kind < 4.5) {
    p.y += sin(uTime * 0.92 + seed * 6.28318) * 0.030;
    p.xz *= 1.0 + 0.024 * sin(uTime * 0.9 + seed * 5.0);
  }
  if ((kind > 1.5 && kind < 2.5) || kind > 10.5) {
    float pulse = sin(uTime * 2.35 + seed * 6.28318 + position.y * 1.2);
    p.xz *= 1.0 + 0.018 * pulse;
    p.y += 0.016 * sin(uTime * 1.6 + seed * 12.0);
  }
  if (kind > 9.5 && kind < 10.5) {
    p.x += sin(uTime * 1.15 + seed * 19.0) * 0.018;
    p.z += cos(uTime * 0.92 + seed * 13.0) * 0.012;
  }
  if (kind > 5.5 && kind < 6.5) {
    p.xz *= 1.0 + 0.014 * sin(uTime * 0.72 + seed * 6.28318);
  }
  if (kind > 6.5 && kind < 7.5) {
    p.x += sin(uTime * 0.24 + p.y * 0.65 + seed * 0.7) * 0.28;
    p.xz *= 1.0 + 0.012 * sin(uTime * 0.16 + p.y * 0.45 + seed * 3.14159);
    p.z += sin(uTime * 0.20 + p.x * 0.9) * 0.10;
  }
  if (kind > 11.5) {
    p.x += sin(uTime * 0.18 + seed * 5.0 + position.y * 0.5) * 0.16;
    p.y += sin(uTime * 0.31 + seed * 9.0) * 0.035;
  }

  /* Snow keeps falling through a closed column with no buffer growth. */
  if (kind > 2.5 && kind < 3.5) {
    float speed = 0.22 + 0.25 * seed;
    p.y = mod(position.y - 0.10 - uTime * speed, 5.85) + 0.10;
    p.x += sin(uTime * 0.43 + seed * 18.0 + position.y * 0.8) * 0.21;
    p.z += cos(uTime * 0.31 + seed * 13.0) * 0.13;
  }

  /* Light-up opening: spiral climb, crown pop, ornaments switch on late. */
  float introRaw = clamp(uIntro, 0.0, 1.0);
  float revealDelay = clamp(position.y / 5.30, 0.0, 1.0);
  float localIntro = smoothstep(revealDelay * 0.42, revealDelay * 0.42 + 0.44, introRaw);
  float spin = (1.0 - localIntro) * (3.0 + seed * 2.7);
  float ic = cos(spin);
  float is = sin(spin);
  p.xz = mat2(ic, -is, is, ic) * p.xz * mix(0.05, 1.0, localIntro);
  p.y = mix(0.55 + (position.y - 0.55) * 0.04, p.y, localIntro);
  float crownPop = sin(clamp((introRaw - 0.60) / 0.34, 0.0, 1.0) * 3.14159);
  crownPop *= smoothstep(0.38, 1.0, position.y / 5.1);
  vec3 crownDir = vec3(position.x, max(0.2, position.y - 2.0), position.z);
  p += normalize(crownDir + vec3(0.0001)) * crownPop * 0.26;
  float ornamentReveal = smoothstep(revealDelay * 0.52 + 0.28, revealDelay * 0.52 + 0.65, introRaw);
  float glintMask = clamp(step(1.5, kind) * step(kind, 2.5)
    + step(3.5, kind) * step(kind, 4.5) + step(9.5, kind), 0.0, 1.0);

  /* Pointer attraction / hold-to-repel against the camera plane. */
  vec3 pd = uPointer - p;
  float pl = length(pd);
  float pin = exp(-pl * pl * 0.85) * uPointerStrength;
  float pointerMask = (kind > 2.5 && kind < 3.5) ? 0.52 : 1.0;
  p += (pd / max(pl, 0.05)) * uPointerPolarity * pin * 0.24 * pointerMask;

  /* Tap / fist burst: outward shock plus seeded upward glitter. */
  vec3 bd = p - uBurstOrigin;
  float bl = length(bd);
  float reach = exp(-bl * bl * 0.46) * uBurstPulse;
  vec3 bdir = bd / max(bl, 0.04);
  p += bdir * reach * (0.36 + 0.46 * seed);
  p += vec3(sin(seed * 97.0), (seed - 0.42) * 1.25, cos(seed * 63.0)) * reach * 0.42;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float starKind = step(3.5, kind) * step(kind, 4.5);
  float crownStar = step(4.72, position.y);
  float starBoost = mix(1.0, mix(1.18, 1.62, crownStar), starKind);
  float px = aSize * uSize * (2.65 + 0.20 * uMode) * starBoost * uPixelRatio
           * projectionMatrix[1][1] * (6.1 / max(1.0, -mvPosition.z));
  if (kind > 2.5 && kind < 3.5) px *= 1.08;
  if (kind > 1.5 && kind < 2.5) px *= 1.0 + 0.14 * sin(uTime * 2.15 + seed * 6.28318);
  if (kind > 5.5 && kind < 6.5) px *= 1.0 + 0.09 * sin(uTime * 0.8 + seed * 6.28318);
  if (kind > 9.5 && kind < 10.5) px *= 1.20;
  if (kind > 10.5 && kind < 11.5) px *= 1.02 + 0.18 * sin(uTime * 6.4 + seed * 21.0);
  gl_PointSize = clamp(px, 1.0, 44.0 * uPixelRatio);

  vec3 col = uColorIce;
  if (kind < 0.5) {
    vec3 base = mix(uColorMint * 0.58, uColorLime, smoothstep(0.06, 0.90, height) * (0.58 + 0.34 * seed));
    col = mix(base, uColorIce, smoothstep(0.68, 1.0, height) * 0.30);
    if (uMode > 3.5) col = mix(col, uColorIce, 0.25);
  } else if (kind < 1.5) {
    col = mix(uColorMint, uColorLime, 0.34 + 0.42 * seed);
    if (uMode > 3.5) col = mix(col, uColorIce, 0.34);
  } else if (kind < 2.5) {
    if (seed > 0.82) col = mix(uColorWarm, uColorRose, 0.20 + seed * 0.38);
    else if (seed > 0.42) col = mix(uColorLime, uColorIce, 0.18);
    else col = uColorIce;
    if (uMode > 3.5) col = mix(col, uColorViolet, 0.22);
  } else if (kind < 3.5) {
    col = uColorIce * (1.02 + 0.12 * sin(uTime * 0.8 + seed * 23.0));
  } else if (kind < 4.5) {
    col = mix(uColorWarm, uColorIce, 0.20 + 0.34 * seed);
    col = mix(col, uColorLime, 0.12 * step(0.5, seed));
    if (uMode > 2.5 && uMode < 3.5) col = mix(col, uColorWarm, 0.22);
  } else if (kind < 5.5) {
    if (seed < 0.25) col = mix(uColorMint, uColorIce, 0.32);
    else if (seed < 0.50) col = mix(uColorRose, uColorWarm, 0.26);
    else if (seed < 0.76) col = uColorWarm;
    else col = mix(uColorViolet, uColorIce, 0.18);
  } else if (kind < 6.5) {
    col = mix(uColorLime, uColorMint, 0.36 + 0.40 * seed);
  } else if (kind < 7.5) {
    col = mix(mix(uColorMint, uColorViolet, smoothstep(0.20, 0.90, seed)), uColorLime, smoothstep(0.76, 1.0, seed) * 0.30);
  } else if (kind < 8.5) {
    col = mix(uColorWarm * 0.55, uColorIce * 0.60, 0.72);
  } else if (kind < 9.5) {
    col = mix(uColorIce, uColorLime, 0.12 + 0.12 * seed);
  } else if (kind < 10.5) {
    col = mix(uColorWarm, uColorLime, 0.18 + 0.34 * seed);
  } else if (kind < 11.5) {
    col = mix(uColorWarm, uColorRose, 0.18 + 0.42 * seed);
  } else {
    col = mix(uColorMint, uColorIce, 0.55);
  }

  if (kind > 1.5 && kind < 2.5) {
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 - position.y * 2.8 + seed * 6.28318);
    float depth = (uMode > 1.5 && uMode < 2.5) ? mix(0.54, 1.76, pulse) : mix(0.70, 1.42, pulse);
    col *= depth;
  }
  if (kind > 3.5 && kind < 4.5) col *= 0.86 + 0.24 * sin(uTime * 2.6 + seed * 15.0);
  if (kind > 5.5 && kind < 6.5) col *= 0.88 + 0.20 * sin(uTime * 0.8 + seed * 6.28318);
  if (kind > 6.5 && kind < 7.5) col *= 0.62 + 0.38 * sin(uTime * 0.55 + p.x * 1.7 + p.y * 0.8 + seed * 2.0);
  if (kind > 9.5 && kind < 10.5) col *= 0.88 + 0.28 * sin(uTime * 2.7 + seed * 6.28318);
  if (kind > 10.5 && kind < 11.5) col *= 0.76 + 0.34 * sin(uTime * 5.2 + seed * 12.0);

  col = mix(col, uColorLime, pin * 0.56);
  col = mix(col, mix(uColorLime, uColorIce, 0.35), clamp(uBurst * 0.62, 0.0, 0.62) + reach * 0.24);

  float alpha = 0.53;
  if (kind > 0.5 && kind < 1.5) alpha = 0.48;
  else if (kind > 1.5 && kind < 2.5) alpha = 0.98;
  else if (kind > 2.5 && kind < 3.5) alpha = 0.72;
  else if (kind > 3.5 && kind < 4.5) alpha = 1.0;
  else if (kind > 4.5 && kind < 5.5) alpha = 0.88;
  else if (kind > 5.5 && kind < 6.5) alpha = 0.42;
  else if (kind > 6.5 && kind < 7.5) alpha = 0.18;
  else if (kind > 7.5 && kind < 8.5) alpha = 0.30;
  else if (kind > 8.5 && kind < 9.5) alpha = 0.72;
  else if (kind > 9.5 && kind < 10.5) alpha = 0.96;
  else if (kind > 10.5 && kind < 11.5) alpha = 1.0;
  else if (kind > 11.5) alpha = 0.16;

  vColor = col;
  vAlpha = alpha * uOpacity * mix(0.02, 1.0, localIntro) * mix(1.0, ornamentReveal, glintMask);
  vKind = kind;
  vBurst = clamp(uBurst * (0.45 + 0.55 * uBurstPulse) + uBurstPulse * 0.30, 0.0, 1.0);
  vSeed = seed;
  vMode = uMode;
  vHeight = height;
}
`;

export const CHRISTMAS_FRAG = /* glsl */ `
uniform sampler2D uSprites;
uniform float uTime;
uniform float uDayMode;

varying vec3 vColor;
varying float vAlpha;
varying float vKind;
varying float vBurst;
varying float vSeed;
varying float vMode;
varying float vHeight;

/* Atlas layout: [soft dot | 4-arm star / snowflake] on top, [6-arm snow | bokeh] below. */
float spriteCell(float cell, vec2 pc) {
  float col = mod(cell, 2.0);
  float row = floor(cell / 2.0);
  vec2 local = vec2(pc.x, 1.0 - pc.y);
  vec2 uv = (vec2(col, 1.0 - row) + local) * 0.5;
  return texture2D(uSprites, uv).a;
}

void main() {
  float at = floor(vKind + 0.5);
  float cell = 0.0;
  if (at == 3.0) cell = 2.0;
  else if (at == 4.0 || at == 5.0 || at == 10.0) cell = 1.0;
  else if (at == 2.0 || at == 6.0 || at == 7.0 || at == 12.0) cell = 3.0;

  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = length(q);
  float shape = spriteCell(cell, gl_PointCoord);

  /* Bright analytic cores keep even small sprites legible at 1× DPR. */
  float core = (1.0 - smoothstep(0.03, 0.24, r));
  if (at == 4.0 || at == 10.0) shape = max(shape, core * 0.82);
  else if (at == 3.0) shape = max(shape, core * 0.34);
  else if (at == 0.0 || at == 1.0 || at == 8.0 || at == 9.0) shape *= 0.92;

  if (vBurst > 0.02) {
    float burstCell = vSeed > 0.48 ? 1.0 : 2.0;
    float glitter = spriteCell(burstCell, gl_PointCoord);
    shape = mix(shape, max(shape * 0.4, glitter), smoothstep(0.02, 0.56, vBurst));
  }

  float edgeFade = 1.0 - smoothstep(0.92, 1.0, r);
  float alpha = vAlpha * shape * edgeFade;
  if (alpha < 0.006) discard;

  float twinkle = 1.0;
  if (at == 2.0) twinkle = 0.86 + 0.24 * sin(vSeed * 31.4 + vHeight * 17.0 + uTime * 1.8);
  if (at == 10.0) twinkle = 0.80 + 0.24 * sin(vSeed * 47.0 + uTime * 2.2);
  vec3 col = vColor * twinkle * (1.0 + vBurst * 1.05 + vBurst * vBurst * 0.35);
  col = mix(col, col * 0.68, clamp(uDayMode, 0.0, 1.0));
  if (uDayMode > 0.5) {
    /* Normal blending in daylight: keep the colour instead of washing out. */
    gl_FragColor = vec4(col, clamp(alpha * 1.18, 0.0, 0.96));
  } else {
    gl_FragColor = vec4(col, alpha);
  }
}
`;

/* Procedural aurora curtain — all motion is driven by uAuroraTime so
   prefers-reduced-motion can freeze it without restarting the renderer. */
export const AURORA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const AURORA_FRAG = /* glsl */ `
uniform float uAuroraTime;
uniform float uAuroraIntensity;
uniform float uDayMode;
varying vec2 vUv;

float auroraHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float auroraNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(auroraHash(i), auroraHash(i + vec2(1.0, 0.0)), f.x),
             mix(auroraHash(i + vec2(0.0, 1.0)), auroraHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float auroraFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += auroraNoise(p) * a;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  float t = uAuroraTime;
  float day = step(0.5, uDayMode);
  vec3 nightTop = vec3(0.005, 0.012, 0.024);
  vec3 nightLow = vec3(0.014, 0.042, 0.052);
  vec3 dayTop = vec3(0.91, 0.95, 0.93);
  vec3 dayLow = vec3(0.77, 0.89, 0.86);
  vec3 col = mix(mix(nightLow, nightTop, smoothstep(0.0, 1.0, uv.y)),
                 mix(dayLow, dayTop, smoothstep(0.0, 1.0, uv.y)), day);

  float wx = uv.x * 2.0 - 1.0;
  float side = 1.0 - smoothstep(0.62, 1.16, abs(wx));
  float drift = t * 0.035;

  /* Two curtains at different depths: a soft body plus brighter thin rays. */
  float curveA = 0.53 + 0.115 * sin(uv.x * 4.5 + t * 0.24)
               + 0.050 * sin(uv.x * 9.1 - t * 0.17 + 1.6)
               + (auroraFbm(vec2(uv.x * 2.35 + drift, t * 0.08)) - 0.5) * 0.24;
  float dropA = curveA - uv.y;
  float bodyA = smoothstep(-0.02, 0.16, dropA) * (1.0 - smoothstep(0.12, 0.64, dropA));
  float foldA = 0.5 + 0.5 * sin(uv.x * 12.0 + dropA * 5.0 + t * 0.22 + sin(uv.x * 3.0 - t * 0.12) * 2.4);
  float rayA = auroraNoise(vec2(uv.x * 33.0 + sin(uv.y * 5.4 + t * 0.21) * 1.25 + drift * 2.4, t * 0.38 + uv.y * 1.4));
  float fineA = auroraNoise(vec2(uv.x * 108.0 - drift * 5.2, uv.y * 2.2 + t * 0.31));
  float threadA = smoothstep(0.32, 0.86, rayA) * 0.78 + 0.22 * smoothstep(0.42, 0.96, fineA);
  float curtainA = bodyA * (0.40 + 0.46 * foldA + 0.42 * threadA) * side;

  float curveB = 0.73 + 0.075 * sin(uv.x * 3.4 - t * 0.18 + 2.3)
               + 0.040 * sin(uv.x * 8.2 + t * 0.14 + 0.7);
  float dropB = curveB - uv.y;
  float bodyB = smoothstep(-0.01, 0.12, dropB) * (1.0 - smoothstep(0.08, 0.46, dropB));
  float threadB = smoothstep(0.42, 0.94, auroraNoise(vec2(uv.x * 45.0 - drift * 3.0, uv.y * 1.8 + t * 0.42)));
  float curtainB = bodyB * (0.34 + 0.48 * threadB) * side;

  vec3 mint = vec3(0.16, 0.70, 0.52);
  vec3 cyan = vec3(0.12, 0.48, 0.76);
  vec3 violet = vec3(0.42, 0.28, 0.82);
  vec3 veilA = mix(mint, cyan, smoothstep(0.16, 0.72, uv.x + 0.22 * sin(t * 0.11 + uv.y * 4.6)));
  veilA = mix(veilA, violet, smoothstep(0.18, 0.94, uv.x * 0.78 + uv.y * 0.60 + 0.18 * sin(t * 0.09)));
  vec3 veilB = mix(cyan, violet, smoothstep(0.18, 0.84, uv.x + 0.16 * sin(uv.y * 6.0 + t * 0.10)));

  float strength = (0.42 + 0.12 * uAuroraIntensity) * uAuroraIntensity;
  col += veilA * curtainA * strength * (1.02 - 0.52 * day);
  col += veilB * curtainB * strength * 0.62 * (1.0 - 0.5 * day);

  /* Fine pinned stars; they sit behind the curtains and only breathe slowly. */
  vec2 starCell = floor(uv * vec2(150.0, 84.0));
  vec2 starLocal = fract(uv * vec2(150.0, 84.0)) - 0.5;
  float starSeed = auroraHash(starCell + 2.7);
  float star = step(0.9925, starSeed) * (1.0 - smoothstep(0.06, 0.38, length(starLocal)));
  star *= 0.46 + 0.36 * sin(t * 0.65 + starCell.x * 2.1 + starCell.y * 1.3);
  col += vec3(0.68, 0.88, 0.86) * star * 0.36 * (1.0 - 0.86 * day);

  /* Gentle vignette keeps the stage edges calm and the crown readable. */
  float vig = 1.0 - smoothstep(0.48, 1.08, length(vec2(wx * 0.76, uv.y * 0.84 - 0.42)));
  col *= mix(0.66, 1.0, vig);
  gl_FragColor = vec4(col, 1.0);
}
`;

/* Three cheap post shaders used by engine.js only while CHRISTMAS runs. */
export const CHRISTMAS_BLOOM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const CHRISTMAS_BLOOM_EXTRACT = /* glsl */ `
uniform sampler2D tBase;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = max(texture2D(tBase, vUv).rgb, vec3(0.0));
  c = clamp(c, vec3(0.0), vec3(8.0));
  float l = max(c.r, max(c.g, c.b));
  float w = clamp((l - clamp(uThreshold, 0.45, 0.92)) / 0.50, 0.0, 1.0);
  w = w * w;
  gl_FragColor = vec4(c * w, 1.0);
}
`;

export const CHRISTMAS_BLOOM_BLUR = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexel;
uniform vec2 uDirection;
varying vec2 vUv;
void main() {
  vec2 stepv = uTexel * uDirection;
  vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
  sum += (texture2D(tInput, vUv + stepv).rgb + texture2D(tInput, vUv - stepv).rgb) * 0.1945946;
  sum += (texture2D(tInput, vUv + stepv * 2.0).rgb + texture2D(tInput, vUv - stepv * 2.0).rgb) * 0.1216216;
  sum += (texture2D(tInput, vUv + stepv * 3.0).rgb + texture2D(tInput, vUv - stepv * 3.0).rgb) * 0.054054;
  sum += (texture2D(tInput, vUv + stepv * 4.0).rgb + texture2D(tInput, vUv - stepv * 4.0).rgb) * 0.016216;
  gl_FragColor = vec4(sum, 1.0);
}
`;

export const CHRISTMAS_BLOOM_COMPOSITE = /* glsl */ `
uniform sampler2D tBase;
uniform sampler2D tBloom;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec3 base = texture2D(tBase, vUv).rgb;
  vec3 glow = texture2D(tBloom, vUv).rgb;
  /* Never let a residual/hostile post-process value turn the frame white. */
  bool badBase = !(base.r >= 0.0 && base.r < 16.0 && base.g >= 0.0 && base.g < 16.0 && base.b >= 0.0 && base.b < 16.0);
  bool badGlow = !(glow.r >= 0.0 && glow.r < 16.0 && glow.g >= 0.0 && glow.g < 16.0 && glow.b >= 0.0 && glow.b < 16.0);
  if (badBase) base = vec3(0.0);
  if (badGlow) glow = vec3(0.0);
  vec3 c = clamp(base, vec3(0.0), vec3(1.0)) + clamp(glow, vec3(0.0), vec3(1.0)) * clamp(uStrength, 0.0, 0.55);
  c = c / (1.0 + max(c - 0.72, 0.0) * 0.38);
  gl_FragColor = vec4(clamp(c, vec3(0.0), vec3(0.92)), 1.0);
}
`;
