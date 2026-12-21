/* ==========================================================================
   HJ.FORM V8.4.0 · URBAN FIELD vertex/fragment stage
   One GPU point cloud. Height / range / density / dissolve are continuous
   vertex uniforms over baked target-point attributes; no gesture frame ever
   resamples or rebuilds city geometry.
   ========================================================================== */

export const URBAN_VERT = /* glsl */`
precision highp float;

attribute float aKind;
attribute vec4 aMorph;
attribute vec2 aCenter;
attribute vec2 aAnchor;
attribute float aSize;

uniform float uTime;
uniform float uSize;
uniform float uOpacity;
uniform float uPixelRatio;
uniform float uHeight;
uniform float uRange;
uniform float uDeconstruct;
uniform float uDayMode;
uniform float uWeatherMode;
uniform float uWindDrive;
uniform float uHumidity;
uniform float uExit;
uniform float uExplode;
uniform float uPartFocus;
uniform float uPartIsolate;
uniform float uPartMode;
uniform vec3 uAccent;

varying vec3 vColor;
varying float vAlpha;
varying float vKind;

const float PI = 3.141592653589793;
const float TAU = 6.283185307179586;

float riverX(float z) {
  return -0.32 + 0.17 * sin(z * 1.25 - 0.3) + 0.06 * sin(z * 2.3 + 0.4);
}
float riverHalf(float z) {
  return 0.255 + 0.035 * cos(z * 0.7 + 0.4);
}

void main() {
  float kind = aKind;
  float pref = aMorph.x;
  float v = aMorph.y;
  float phase = aMorph.z;
  float seed = aMorph.w;
  vec3 p = position;

  float isFacade = 1.0 - step(0.5, abs(kind - 3.0));
  float isStructure = 1.0 - step(0.5, abs(kind - 4.0));
  float isBuilding = max(isFacade, isStructure);
  float isWater = 1.0 - step(0.5, abs(kind - 2.0));
  float isBridge = 1.0 - step(0.5, abs(kind - 6.0));
  float isNetwork = 1.0 - step(0.5, abs(kind - 5.0));
  float isIsle = 1.0 - step(0.5, abs(kind - 7.0));
  float isContour = 1.0 - step(0.5, abs(kind - 0.0));
  float isTerrain = 1.0 - step(0.5, abs(kind - 1.0));
  float present = 1.0;

  /* ------------------------------------------------- continuous city edit */
  if (isBuilding > 0.5) {
    float rangeFactor = 0.82 + 0.36 * uRange;
    float footScale = 0.88 + 0.24 * uRange;
    vec2 center = aCenter;
    vec2 anchor = aAnchor;
    vec2 editedCenter = anchor + (center - anchor) * rangeFactor;
    p.xz = editedCenter + (p.xz - center) * footScale;
    float heightFactor = 1.0 + (uHeight - 1.0) * v;
    p.y = 0.06 + (p.y - 0.06) * heightFactor;
    /* Density is not a separate random cull: frontier thresholds reveal
       progressively as the city spreads, so skyline/plan stay coherent. */
    float threshold = 0.28 + 0.64 * uRange;
    present = 1.0 - smoothstep(threshold - 0.030, threshold + 0.030, phase);
  }

  /* ------------------------------------------------------- weather flow ---
     Wind and humidity drive bounded internal motion only. Structure points
     and all massing anchors stay fixed; the massing silhouette never shakes. */
  if (isWater > 0.5) {
    float bank = smoothstep(0.94, 0.985, abs(pref));
    float rx = riverX(p.z);
    float rh = riverHalf(p.z);
    float slope = (riverX(p.z + 0.01) - riverX(p.z - 0.01)) / 0.02;
    float tangent = inversesqrt(1.0 + slope * slope);
    float speed = (0.14 + 0.95 * uWindDrive) * (0.72 + seed * 0.55);
    float drift = sin(uTime * speed + phase * TAU + seed * 2.7);
    float along = (0.028 + 0.068 * uWindDrive) * drift * (1.0 - bank);
    /* humidity draws stream particles into more coherent, narrower lanes */
    float gatherLane = mix(1.0, 0.78, uHumidity);
    float lateral = pref * mix(gatherLane, 1.0, bank);
    p.x = riverX(p.z) + lateral * rh + slope * tangent * along;
    p.z += tangent * along;
    p.y += 0.0032 * sin(uTime * (0.55 + uWindDrive) + phase * TAU + seed * 11.0)
      * (0.3 + uWindDrive) * (1.0 - bank * 0.6);
  }

  if (isFacade > 0.5) {
    /* A fine vertical glimmer travels along facade threads when wind rises.
       Amplitude is deliberately tiny (< 0.7% of model height). */
    float glint = sin(uTime * (0.55 + 1.25 * uWindDrive) + seed * 37.0 + pref * 13.0);
    p.y += glint * (0.0025 + 0.0045 * uWindDrive) * (0.45 + 0.55 * phase);
  }

  /* ------------------------------------------- artistic weather palette --- */
  vec3 accent = uAccent;
  vec3 outCol = vec3(0.8);
  float alphaBase = 0.5;
  float sizeWeather = 1.0;

  if (isContour > 0.5) {
    float e = clamp(pref / 0.95, 0.0, 1.0);
    outCol = mix(vec3(0.39, 0.55, 0.70), vec3(0.86, 0.94, 1.0), clamp(e * 0.68 + seed * 0.20, 0.0, 1.0));
    alphaBase = 0.40 + 0.28 * seed;
  } else if (isTerrain > 0.5) {
    outCol = mix(vec3(0.21, 0.33, 0.46), vec3(0.52, 0.69, 0.84), clamp(pref * 0.8 + seed * 0.2, 0.0, 1.0));
    alphaBase = 0.20 + 0.22 * seed;
  } else if (isWater > 0.5) {
    float bank = smoothstep(0.94, 0.985, abs(pref));
    float shimmer = 0.5 + 0.5 * sin(uTime * (0.6 + uWindDrive * 1.8) + phase * TAU + seed * 9.0);
    vec3 flowCol = mix(vec3(0.18, 0.40, 0.66), vec3(0.56, 0.80, 1.0),
      clamp(0.20 + 0.44 * seed + 0.26 * shimmer, 0.0, 1.0));
    float raining = step(1.5, uWeatherMode) * (1.0 - step(2.5, uWeatherMode));
    flowCol = mix(flowCol, vec3(0.46, 0.84, 0.97), raining * 0.22);
    outCol = mix(flowCol, vec3(0.86, 0.96, 1.0), bank * 0.86);
    alphaBase = mix(0.30 + 0.25 * shimmer, 0.64 + 0.22 * shimmer, bank);
    alphaBase += uHumidity * 0.05 * (1.0 - bank);
  } else if (isIsle > 0.5) {
    float highlight = smoothstep(0.80, 0.95, phase);
    float contour = smoothstep(0.50, 0.72, phase);
    vec3 leaf = mix(vec3(0.10, 0.27, 0.21), vec3(0.30, 0.52, 0.42),
      clamp(0.24 + 0.42 * seed + 0.28 * pref, 0.0, 1.0));
    outCol = mix(leaf, accent, clamp(highlight * 0.90 + contour * (0.10 + 0.10 * seed), 0.0, 1.0));
    alphaBase = 0.32 + 0.32 * seed + highlight * 0.32 + contour * 0.08;
  } else if (isFacade > 0.5) {
    float grad = pow(clamp(pref, 0.0, 1.0), 0.72);
    vec3 veil = mix(vec3(0.22, 0.34, 0.52), vec3(0.76, 0.89, 1.0),
      clamp(grad * (0.48 + 0.42 * seed) + 0.06 * sin(seed * 41.0), 0.0, 1.0));
    float crown = smoothstep(0.74, 1.0, pref);
    veil = mix(veil, vec3(0.90, 0.96, 1.0), crown * 0.16);
    outCol = mix(veil, accent, step(0.978, seed) * 0.32);
    alphaBase = 0.45 + 0.27 * seed + crown * 0.06;
  } else if (isStructure > 0.5) {
    outCol = mix(vec3(0.55, 0.74, 0.93), vec3(0.95, 0.985, 1.0), clamp(0.52 + 0.38 * seed, 0.0, 1.0));
    float tip = smoothstep(0.70, 1.02, pref);
    outCol = mix(outCol, accent, step(0.94, seed) * tip * 0.58);
    alphaBase = 0.63 + 0.27 * seed;
  } else if (isNetwork > 0.5) {
    float pulse = pow(0.5 + 0.5 * sin(uTime * (0.55 + 0.55 * uWindDrive) + pref * 14.0 + seed * 2.0), 3.0);
    outCol = mix(vec3(0.28, 0.48, 0.70), vec3(0.76, 0.90, 1.0),
      clamp(0.34 + 0.36 * seed + 0.28 * pulse, 0.0, 1.0));
    outCol = mix(outCol, accent, step(0.966, seed) * 0.52);
    alphaBase = (0.38 + 0.36 * pulse) * clamp(phase, 0.45, 1.0);
  } else if (isBridge > 0.5) {
    outCol = mix(vec3(0.40, 0.56, 0.75), vec3(0.93, 0.975, 1.0),
      clamp(pref * 0.78 + seed * 0.20, 0.0, 1.0));
    alphaBase = 0.58 + 0.30 * clamp(pref + 0.15, 0.0, 1.0);
    outCol = mix(outCol, accent, step(0.986, seed) * 0.32);
  }

  /* Weather state tints the auxiliary accent and flow emphasis. */
  float wxRain = step(1.5, uWeatherMode) * (1.0 - step(2.5, uWeatherMode));
  float wxSnow = step(2.5, uWeatherMode) * (1.0 - step(3.5, uWeatherMode));
  float wxStorm = step(3.5, uWeatherMode) * (1.0 - step(4.5, uWeatherMode));
  float wxFog = step(4.5, uWeatherMode);
  sizeWeather += wxRain * 0.02 + wxSnow * 0.12 + wxFog * 0.10 - wxStorm * 0.02;
  if (wxSnow > 0.5) outCol = mix(outCol, vec3(0.84, 0.94, 0.97), 0.10);
  if (wxStorm > 0.5) {
    float flick = 0.5 + 0.5 * sin(uTime * 2.1 + seed * 30.0);
    alphaBase *= 0.96 + 0.10 * flick;
  }
  if (wxFog > 0.5) alphaBase *= 0.90;
  alphaBase *= 1.0 + 0.05 * uHumidity * (isFacade + isWater + isIsle);

  /* ---------------------------------------------------- day paper theme ---
     Graphite and deep-blue ink, NormalBlending on the light paper stage. */
  vec3 dayCol = outCol;
  float dayAlpha = alphaBase;
  vec3 accentDay = mix(accent, accent * vec3(0.52, 0.67, 0.38), 0.68);
  if (isContour > 0.5) {
    dayCol = mix(vec3(0.075, 0.15, 0.32), vec3(0.13, 0.30, 0.54), clamp(pref * 0.8 + seed * 0.2, 0.0, 1.0));
    dayAlpha = 0.68 + 0.25 * seed;
  } else if (isTerrain > 0.5) {
    dayCol = mix(vec3(0.10, 0.17, 0.29), vec3(0.17, 0.29, 0.46), clamp(pref + seed * 0.2, 0.0, 1.0));
    dayAlpha = 0.30 + 0.24 * seed;
  } else if (isWater > 0.5) {
    float bank = smoothstep(0.94, 0.985, abs(pref));
    dayCol = mix(vec3(0.055, 0.20, 0.40), vec3(0.11, 0.36, 0.64), clamp(0.25 + seed * 0.55, 0.0, 1.0));
    dayCol = mix(dayCol, vec3(0.055, 0.16, 0.31), bank * 0.80);
    dayAlpha = mix(0.46 + 0.22 * seed, 0.76, bank);
  } else if (isIsle > 0.5) {
    float highlight = smoothstep(0.80, 0.95, phase);
    float contour = smoothstep(0.50, 0.72, phase);
    dayCol = mix(vec3(0.055, 0.22, 0.26), vec3(0.12, 0.31, 0.33),
      clamp(0.25 + 0.45 * seed + 0.25 * pref, 0.0, 1.0));
    dayCol = mix(dayCol, accentDay * vec3(0.74, 0.88, 0.55), clamp(highlight * 0.72 + contour * 0.15, 0.0, 1.0));
    dayAlpha = 0.48 + 0.28 * seed + highlight * 0.14;
  } else if (isFacade > 0.5) {
    float grad = pow(clamp(pref, 0.0, 1.0), 0.72);
    dayCol = mix(vec3(0.045, 0.060, 0.10), vec3(0.080, 0.20, 0.43),
      clamp(grad * (0.44 + 0.38 * seed), 0.0, 1.0));
    float crown = smoothstep(0.74, 1.0, pref);
    dayCol = mix(dayCol, vec3(0.10, 0.26, 0.52), crown * 0.20);
    dayAlpha = 0.56 + 0.27 * seed + crown * 0.05;
  } else if (isStructure > 0.5) {
    dayCol = mix(vec3(0.035, 0.055, 0.11), vec3(0.075, 0.25, 0.56),
      clamp(0.40 + 0.45 * seed, 0.0, 1.0));
    dayAlpha = 0.68 + 0.24 * seed;
  } else if (isNetwork > 0.5) {
    dayCol = mix(vec3(0.055, 0.18, 0.37), vec3(0.10, 0.32, 0.60), clamp(0.35 + 0.40 * seed + 0.20 * phase, 0.0, 1.0));
    dayAlpha = (0.50 + 0.30 * phase);
  } else if (isBridge > 0.5) {
    dayCol = mix(vec3(0.065, 0.14, 0.27), vec3(0.10, 0.31, 0.56), clamp(pref * 0.8 + seed * 0.2, 0.0, 1.0));
    dayAlpha = 0.64 + 0.25 * clamp(pref + 0.2, 0.0, 1.0);
  }
  outCol = mix(outCol, dayCol, uDayMode);
  alphaBase = mix(alphaBase, dayAlpha, uDayMode);

  /* ---------------------------------------------------- dissolve / flow ---
     Protected layers move very little so the river, island and crossings
     remain legible. Architecture is carried into a rising wind field.
     Higher humidity contracts the spreading field: aggregation, not damage. */
  float suscept = 1.0;
  if (isContour > 0.5) suscept = 0.30;
  else if (isTerrain > 0.5) suscept = 0.20;
  else if (isWater > 0.5) suscept = 0.10;
  else if (isStructure > 0.5) suscept = 1.0;
  else if (isNetwork > 0.5) suscept = 0.64;
  else if (isBridge > 0.5) suscept = 0.30;
  else if (isIsle > 0.5) suscept = 0.28;
  float g = clamp(uDeconstruct * suscept, 0.0, 1.0);
  float gg = smoothstep(0.0, 1.0, g);
  if (g > 0.0005) {
    vec3 origin = vec3(0.10, 0.48, 0.0);
    vec3 rel = p - origin;
    float theta = (0.34 + 0.55 * seed) * gg * (0.72 + 0.30 * uWindDrive);
    float ct = cos(theta), st = sin(theta);
    vec2 orbit = vec2(rel.x * ct - rel.z * st, rel.x * st + rel.z * ct);
    float cohesion = mix(1.0, 0.56, uHumidity);
    float orbitScale = mix(0.58 + 0.42 * seed, 0.66 + 0.22 * seed, uHumidity);
    float lift = (0.23 + 0.56 * seed) * gg + 0.15 * clamp(phase, 0.0, 1.0) * gg;
    vec3 flow = vec3(
      sin(uTime * (0.24 + 0.66 * uWindDrive) + seed * 19.0 + p.y * 1.8),
      cos(uTime * (0.31 + 0.50 * uWindDrive) + seed * 13.0 + p.x * 2.4) * 0.55,
      cos(uTime * (0.22 + 0.60 * uWindDrive) + seed * 17.0 + p.x * 1.5)
    );
    vec3 target = origin + vec3(orbit.x * orbitScale, rel.y * 0.30 + lift, orbit.y * orbitScale);
    target.xz += rel.xz * gg * 0.16 * cohesion;
    target += flow * (0.22 + 0.30 * seed) * gg * cohesion;
    target.x += sin(uTime * 0.17 + seed * 6.0) * (0.07 + 0.17 * uWindDrive) * gg;
    target.z += cos(uTime * 0.14 + seed * 5.0) * (0.06 + 0.15 * uWindDrive) * gg;
    p = mix(p, target, gg);
  }

  /* --------------------------------------------------------- exit beat --- */
  float pSizeFade = 1.0;
  if (uExit > 0.0001) {
    float ex = clamp(uExit, 0.0, 1.0);
    vec3 exitDir = normalize(p + vec3(0.0, 0.35, 0.0001));
    p += exitDir * ex * ex * (0.95 + 1.55 * seed);
    p.y += ex * ex * 0.28;
    pSizeFade *= 1.0 - 0.35 * ex;
    alphaBase *= 1.0 - smoothstep(0.30, 0.96, ex);
  }

  /* V1.2 — structural decomposition: base drawing, relief, water, building
     mass, road network, bridges and the native island separate as layers. */
  float part = 6.0;
  if (isContour > 0.5) part = 0.0;
  else if (isTerrain > 0.5) part = 1.0;
  else if (isWater > 0.5) part = 2.0;
  else if (isBuilding > 0.5) part = 3.0;
  else if (isNetwork > 0.5) part = 4.0;
  else if (isBridge > 0.5) part = 5.0;
  vec3 partExp = vec3(0.0, 0.14, 0.0);
  if (part < 0.5) partExp = vec3(0.0, -0.42, 0.0);
  else if (part < 1.5) partExp = vec3(0.0, -0.16, 0.0);
  else if (part < 2.5) partExp = vec3(0.0, -0.18, 0.0);
  else if (part < 3.5) partExp = vec3(0.0, 0.26 + 0.26 * clamp(p.y, 0.0, 2.4), 0.0);
  else if (part < 4.5) partExp = vec3(0.0, 0.18, 0.0);
  else if (part < 5.5) partExp = vec3(0.0, 0.56, 0.0);
  p += partExp * clamp(uExplode, 0.0, 1.0);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(0.0, -mv.z);
  gl_Position = projectionMatrix * mv;

  /* ------------------------------------------------- size / alpha / out -- */
  float sizeVar = 0.78 + 0.34 * seed;
  if (isStructure > 0.5 || isBridge > 0.5) sizeVar += 0.06;
  if (isWater > 0.5) sizeVar -= 0.04;
  float sizeWorld = uSize * aSize * sizeVar * sizeWeather * pSizeFade;
  sizeWorld *= 1.0 - 0.10 * uDeconstruct * isBuilding;
  sizeWorld *= 1.0 + 0.08 * uHumidity * isWater;
  sizeWorld *= mix(0.24, 1.0, present);
  gl_PointSize = clamp(sizeWorld * uPixelRatio * (18.0 / max(2.0, depth)), 0.0, 11.0);
  if (present < 0.004) gl_PointSize = 0.0;

  float depthFade = mix(0.56, 1.0, 1.0 - smoothstep(6.2, 15.0, depth));
  float mood = mix(1.0, 0.94, wxStorm);
  float alpha = uOpacity * alphaBase * present * depthFade * mood;
  alpha *= 1.0 + 0.06 * (0.5 - 0.5 * cos(uTime * 0.33 + depth * 0.5));

  float decomFocus = (uPartFocus > -0.5) ? 1.0 - step(0.5, abs(part - uPartFocus)) : 0.0;
  float decomOther = (uPartFocus > -0.5) ? 1.0 - decomFocus : 0.0;
  vec3 decomCol = mix(outCol, uAccent * 1.12, decomFocus * 0.94);
  decomCol *= mix(1.0, 0.24, uPartIsolate * decomOther);
  alpha *= mix(1.0, 0.065, uPartIsolate * decomOther);

  vColor = decomCol;
  vAlpha = alpha;
  vKind = kind;
}
`;

export const URBAN_FRAG = /* glsl */`
precision highp float;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 4.4);
  float halo = pow(max(0.0, 1.0 - r2), 2.0);
  float grain = 0.68 + 0.32 * core;
  float body = mix(core, halo, 0.36);
  float alpha = vAlpha * body;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor * (0.90 + 0.22 * core), alpha);
}
`;
