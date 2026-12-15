/* HJ.FORM V8.1.1 · LOCALIZED WEATHER FIELD
   One lightweight, reusable GPU layer for the six atmospheric conditions.
   It shares the terrain engine's renderer, scene, parent transform and
   footprint; it never allocates another canvas or WebGL context.

     · cloud — crisp micro-particles grouped into volumetric clusters
     · rain  — thin camera-facing streaks beneath the cloud shelf
     · snow  — slow crystal particles with bounded sway
     · fog   — low-contrast valley-hugging micro particles
     · wind  — bounded directional streams inside the terrain outline
     · clear — a few restrained ambient motes

   Every horizontal sample is constrained by the real artistic outline
   (outlineDistance/OUTLINE), not by a rectangular bounding box. */

import {
  terrainElevation,
  terrainVariantFor,
  outlineDistance,
  OUTLINE
} from './terrain.js?v=8300';

export const WEATHER_RATIO = Object.freeze({
  cloud: 0.62,
  rain: 0.56,
  snow: 0.66,
  fog: 0.60,
  wind: 0.60,
  motes: 0.60
});

/** Radius of the stylised terrain footprint (100% horizontal extent). */
export const OUTLINE_RADIUS = Object.freeze(
  OUTLINE.reduce((max, p) => Math.max(max, Math.hypot(p.x, p.z)), 0)
);

const COUNT = Object.freeze({
  cloud: 2800,
  snow: 1800,
  rain: 640,
  fog: 1400,
  wind: 520,
  motes: 110
});

const TAU = Math.PI * 2;

/** Deterministic PRNG so the weather field is stable between frames/reloads. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function num(v, fallback) {
  return v == null || !Number.isFinite(Number(v)) ? fallback : Number(v);
}

/** Positive inside the real relief outline, negative outside. */
export function insideWeatherField(x, z) {
  return outlineDistance(x, z) > 0;
}

/**
 * Sample a point inside `ratio` of the style outline (1 = full footprint).
 * `lowValley` biases the sample toward lower artistic relief for fog.
 */
export function sampleWeatherFootprint(rand, ratio, variant, opts) {
  const o = opts || {};
  const r = Math.max(0.05, Math.min(1, Number(ratio) || WEATHER_RATIO.motes));
  const margin = o.margin == null ? 0.05 : Math.max(0, o.margin);
  const limit = Math.max(0.04, OUTLINE_RADIUS * r - margin);
  const sdMin = o.sdMin == null ? 0.025 : o.sdMin;
  const v = variant || terrainVariantFor(null);
  let fallback = null;
  for (let tries = 0; tries < 96; tries++) {
    const a = rand() * TAU;
    const rr = Math.sqrt(rand()) * limit;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    if (outlineDistance(x, z) <= sdMin) continue;
    const e = terrainElevation(x, z, v);
    const sample = { x, z, e, sd: outlineDistance(x, z) };
    fallback = sample;
    if (o.lowValley) {
      /* Rejection weighted toward the lower half of the relief. */
      if (rand() > 0.28 + (1 - Math.min(1, e)) * 0.72) continue;
      return sample;
    }
    return sample;
  }
  return fallback || {
    x: 0,
    z: 0,
    e: terrainElevation(0, 0, v),
    sd: outlineDistance(0, 0)
  };
}

/**
 * Map a normalized weather snapshot to bounded layer intensities. This is
 * intentionally pure and exported so the behaviour is unit-testable without
 * WebGL. Real fields win; the condition only supplies a labelled visual floor.
 */
export function weatherLayerProfile(env) {
  const e = env || {};
  const wx = String(e.wx || '').toLowerCase();
  const known = wx === 'clear' || wx === 'clouds' || wx === 'cloudy'
    || wx === 'rain' || wx === 'snow' || wx === 'storm' || wx === 'fog';
  const unavailable = e.scope === 'unavailable' || e.hasData === false;
  if (!known || unavailable) {
    /* No measured condition yet / request failed: keep the terrain clear and
       do not invent cloud, rain or snow. */
    return {
      wx: '', cloud: 0, cloudCover: 0, overcast: 0, rain: 0, snow: 0,
      fog: 0, wind: 0, gust: 0, windX: 0, windZ: 1, dir: 0, clear: 0
    };
  }
  const hasCloud = e.cloud != null && Number.isFinite(Number(e.cloud));
  const cloudRaw = wx === 'clear'
    ? 0
    : (wx === 'fog'
      ? (hasCloud ? Math.min(num(e.cloud, 0), 30) : 0)
      : (hasCloud ? num(e.cloud, 0) : 78));
  const cloud = clamp01(cloudRaw / 100);
  const hasRain = e.rain != null || e.precip != null;
  const rainRaw = num(e.rain, num(e.precip, 0));
  let rain = hasRain ? clamp01(rainRaw / 8) : (wx === 'rain' || wx === 'storm' ? 0.55 : 0);
  if (wx === 'storm') rain = Math.max(rain, 0.75);
  const hasSnow = e.snow != null && Number.isFinite(Number(e.snow));
  let snow = hasSnow ? clamp01(num(e.snow, 0) / 3) : (wx === 'snow' ? 0.5 : 0);
  if (wx === 'snow') snow = Math.max(snow, 0.4);
  let rainAmt = rain;
  let snowAmt = snow;
  if (wx === 'rain' || wx === 'storm') { rainAmt = Math.max(rainAmt, 0.35); snowAmt = 0; }
  else if (wx === 'snow') { snowAmt = Math.max(snowAmt, 0.35); rainAmt = 0; }
  else if (wx === 'clear') { rainAmt = 0; snowAmt = 0; }

  const windSpeed = num(e.wind, 0);
  const gust = num(e.gust, windSpeed);
  const wind = clamp01((windSpeed + Math.max(0, gust - windSpeed) * 0.45) / 14);
  const gustStrength = clamp01((Math.max(0, gust - windSpeed)) / 10);
  const dir = num(e.dir, 120);
  const rad = dir * Math.PI / 180;
  /* meteorological "from" → movement vector (matches deriveTerrainWeather) */
  const windX = -Math.sin(rad);
  const windZ = Math.cos(rad);
  const hasVis = e.vis != null && Number.isFinite(Number(e.vis));
  let fog = 0;
  if (hasVis) fog = clamp01((2500 - num(e.vis, 2500)) / 2300);
  if (wx === 'fog') fog = Math.max(fog, 0.62);
  if (wx === 'clear') fog = Math.min(fog, 0.08);
  return {
    wx,
    cloud,
    cloudCover: cloud,
    overcast: (wx === 'clouds' || wx === 'cloudy') && hasCloud ? clamp01((cloudRaw - 55) / 45) : 0,
    rain: rainAmt,
    snow: snowAmt,
    fog,
    wind,
    gust: gustStrength,
    windX,
    windZ,
    dir,
    clear: wx === 'clear' ? 1 : 0
  };
}

/* --------------------------------------------------------------- shaders */

/* Crisp, small cloud points. No large soft sprite and no white curtain. */
const CLOUD_VERT = `
  attribute vec4 aShape; /* size, alpha, threshold, phase */
  attribute float aFade;
  uniform float uTime;
  uniform float uCloud;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform float uPixelScale;
  varying float vAlpha;
  void main() {
    float visibility = smoothstep(aShape.z, aShape.z + 0.08, uCloud);
    if (visibility <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    float phase = aShape.w;
    vec3 p = position;
    /* Slow, bounded breathing only; the point never drifts out of the field. */
    p.xz += uWindDir * sin(uTime * 0.10 + phase * 6.2831) * (0.006 + 0.012 * uWind);
    p.y += sin(uTime * 0.16 + phase * 11.0) * 0.012;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aShape.x * uPixelScale / max(0.1, -mv.z), 1.0, 22.0);
    vAlpha = visibility * aShape.y * aFade * (0.72 + 0.28 * uCloud);
  }
`;

const CLOUD_FRAG = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float core = smoothstep(1.0, 0.12, r);
    core *= core;
    float alpha = core * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/* Slow snow / sparse ambient motes. */
const POINT_VERT = `
  attribute vec4 aShape; /* size, speed, phase, threshold */
  attribute float aFloor;
  attribute float aFade;
  uniform float uTime;
  uniform float uAmount;
  uniform float uPixelScale;
  uniform float uWind;
  uniform vec2 uWindDir;
  uniform float uFall;
  uniform float uSway;
  uniform float uTop;
  varying float vAlpha;
  void main() {
    float threshold = aShape.w;
    float visibility = smoothstep(threshold, threshold + 0.10, uAmount);
    if (visibility <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    vec3 p = position;
    float cycle = fract(aShape.z - uTime * aShape.y * uFall);
    p.y = mix(uTop, aFloor, cycle);
    float depth = 1.0 - cycle;
    /* bounded sway: no accumulating wind displacement */
    p.x += sin(uTime * 0.55 + aShape.z * 31.0) * 0.024 * uSway
         + uWindDir.x * sin(cycle * 3.14159) * (0.010 + 0.025 * uWind) * depth;
    p.z += cos(uTime * 0.43 + aShape.z * 17.0) * 0.018 * uSway
         + uWindDir.y * sin(cycle * 3.14159) * (0.010 + 0.025 * uWind) * depth;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aShape.x * (0.80 + 0.40 * uAmount) * uPixelScale / max(0.1, -mv.z), 1.4, 24.0);
    vAlpha = visibility * aFade
      * smoothstep(0.0, 0.10, cycle) * smoothstep(1.0, 0.88, cycle);
  }
`;

const POINT_FRAG = `
  uniform vec3 uColor;
  uniform float uCrystal;
  varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float soft = smoothstep(1.0, 0.10, r);
    float alpha = soft * soft * vAlpha;
    float cross = max(0.0, 1.0 - abs(q.x) * 10.0) * max(0.0, 1.0 - abs(q.y) * 2.6)
                + max(0.0, 1.0 - abs(q.y) * 10.0) * max(0.0, 1.0 - abs(q.x) * 2.6);
    alpha = max(alpha, cross * 0.32 * vAlpha * uCrystal);
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/* Low valley fog: small, low-contrast, never a white slab. */
const FOG_VERT = `
  attribute vec4 aShape; /* size, alpha, threshold, phase */
  attribute float aFade;
  uniform float uTime;
  uniform float uAmount;
  uniform float uPixelScale;
  varying float vAlpha;
  void main() {
    float visibility = smoothstep(aShape.z, aShape.z + 0.10, uAmount);
    if (visibility <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    vec3 p = position;
    p.x += sin(uTime * 0.09 + aShape.w * 12.0) * 0.014;
    p.z += cos(uTime * 0.07 + aShape.w * 9.0) * 0.011;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aShape.x * uPixelScale / max(0.1, -mv.z), 1.0, 16.0);
    vAlpha = visibility * aShape.y * aFade * (0.62 + 0.38 * uAmount);
  }
`;

const FOG_FRAG = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float alpha = smoothstep(1.0, 0.15, r) * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/* Rain: thin instanced lines, slanted by wind, never a full-screen curtain. */
const RAIN_VERT = `
  attribute vec3 aBase;     /* x, top y, z */
  attribute vec4 aParams;   /* speed, phase, length, threshold */
  attribute float aFloor;
  attribute float aFade;
  uniform float uTime;
  uniform float uRain;
  uniform float uWind;
  uniform vec2 uWindDir;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float visibility = smoothstep(aParams.w, aParams.w + 0.08, uRain);
    if (visibility <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAlpha = 0.0;
      return;
    }
    float cycle = fract(aParams.y + uTime * aParams.x * (0.72 + 0.62 * uRain));
    float headY = mix(aBase.y, aFloor, cycle);
    vec3 velocity = normalize(vec3(
      uWindDir.x * (0.12 + 0.52 * uWind),
      -1.0,
      uWindDir.y * (0.12 + 0.52 * uWind)
    ));
    vec3 head = vec3(aBase.x, headY, aBase.z);
    vec3 tail = head - velocity * aParams.z * (0.70 + 0.55 * uRain);
    vec3 mid = mix(head, tail, position.y + 0.5);
    /* Offset in view space so the streak width stays camera-facing even when
       the terrain parent is rotated. */
    vec4 mv = modelViewMatrix * vec4(mid, 1.0);
    mv.x += position.x * (0.0018 + 0.0016 * uWind + 0.0018 * uRain);
    vUv = position.xy + 0.5;
    vAlpha = visibility * aFade
      * smoothstep(0.0, 0.12, cycle) * (1.0 - smoothstep(0.84, 1.0, cycle));
    gl_Position = projectionMatrix * mv;
  }
`;

const RAIN_FRAG = `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float along = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
    float alpha = across * along * vAlpha * 0.46;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/* Wind: bounded short streams; every segment is seeded inside the outline. */
const WIND_VERT = `
  attribute vec4 aShape; /* length, speed, size, threshold */
  attribute float aPhase;
  attribute float aFade;
  uniform float uTime;
  uniform float uAmount;
  uniform float uPixelScale;
  uniform vec2 uWindDir;
  varying float vAlpha;
  void main() {
    float visibility = smoothstep(aShape.w, aShape.w + 0.08, uAmount);
    if (visibility <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    float s = fract(aPhase + uTime * aShape.y);
    vec3 p = position + vec3(uWindDir.x, 0.0, uWindDir.y) * aShape.x * s;
    p.y += sin(uTime * 0.5 + aPhase * 17.0) * 0.018;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aShape.z * uPixelScale / max(0.1, -mv.z), 1.0, 18.0);
    vAlpha = visibility * aFade
      * smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.86, 1.0, s));
  }
`;

const WIND_FRAG = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float alpha = smoothstep(1.0, 0.12, r) * vAlpha;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function pointsMaterial(THREE, vertex, fragment, uniforms, blending) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: blending || THREE.NormalBlending,
    toneMapped: false
  });
}

/**
 * Build the shared weather layer. `THREE` is injected by the engine; keeping it
 * out of module scope lets unit tests import the pure profile function.
 * `parent` is the terrain Points object so the layer shares its transform.
 */
export function createWeatherLayer({ THREE, scene, parent, camera, variant, mobile }) {
  const rand = mulberry32(0x81a0);
  const group = new THREE.Group();
  group.name = 'weather-layer';
  group.renderOrder = 2;
  const scale = mobile ? 0.62 : 1;
  const cloudCount = Math.max(500, Math.round(COUNT.cloud * scale));
  const snowCount = Math.max(400, Math.round(COUNT.snow * scale));
  const rainCount = Math.max(140, Math.round(COUNT.rain * scale));
  const fogCount = Math.max(360, Math.round(COUNT.fog * scale));
  const windCount = Math.max(120, Math.round(COUNT.wind * scale));
  const moteCount = Math.max(32, Math.round(COUNT.motes * scale));
  let v = variant || terrainVariantFor(null);
  const uPixelScale = { value: 900 };
  const resources = [];
  const refs = {};
  const samples = [];
  let profile = weatherLayerProfile({});
  let disposed = false;
  const parentRef = (parent && typeof parent.add === 'function') ? parent : scene;

  const edgeFade = (x, z) => {
    const sd = outlineDistance(x, z);
    return clamp01(sd / 0.16);
  };
  const remember = (kind, x, z) => {
    samples.push({ kind, x, z });
  };

  /* ---- cloud shelf: clustered micro-particles, thresholded per cluster --- */
  {
    const nClusters = 16;
    const clusters = [];
    for (let i = 0; i < nClusters; i++) {
      const p = sampleWeatherFootprint(rand, WEATHER_RATIO.cloud, v, {
        margin: 0.16,
        sdMin: 0.18
      });
      clusters.push({
        x: p.x,
        z: p.z,
        y: 0.86 + rand() * 0.34,
        r: 0.10 + rand() * 0.14,
        h: 0.08 + rand() * 0.12,
        threshold: 0.04 + rand() * 0.68,
        seed: rand()
      });
    }
    const pos = new Float32Array(cloudCount * 3);
    const shape = new Float32Array(cloudCount * 4);
    const fade = new Float32Array(cloudCount);
    const limit = OUTLINE_RADIUS * WEATHER_RATIO.cloud - 0.07;
    for (let i = 0; i < cloudCount; i++) {
      const c = clusters[i % nClusters];
      let x = c.x;
      let z = c.z;
      /* Keep every point inside both the real outline and the ratio limit. */
      for (let tries = 0; tries < 10; tries++) {
        const a = rand() * TAU;
        const rr = Math.cbrt(rand()) * c.r;
        const tx = c.x + Math.cos(a) * rr;
        const tz = c.z + Math.sin(a) * rr;
        if (outlineDistance(tx, tz) > 0.04 && Math.hypot(tx, tz) <= limit) {
          x = tx;
          z = tz;
          break;
        }
      }
      const y = c.y + (rand() * 2 - 1) * c.h;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      shape[i * 4] = 0.014 + rand() * 0.024;       /* world size: finer grain */
      shape[i * 4 + 1] = 0.22 + rand() * 0.18;     /* alpha: density carries volume */
      shape[i * 4 + 2] = Math.max(0, c.threshold - 0.03);
      shape[i * 4 + 3] = c.seed + rand() * 0.05;
      fade[i] = edgeFade(x, z);
      remember('cloud', x, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aShape', new THREE.BufferAttribute(shape, 4));
    g.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.0);
    const uniforms = {
      uTime: { value: 0 },
      uCloud: { value: 0 },
      uWind: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0, 1) },
      uPixelScale,
      uColor: { value: new THREE.Color(0xdfe8f0) }
    };
    const m = pointsMaterial(THREE, CLOUD_VERT, CLOUD_FRAG, uniforms, THREE.NormalBlending);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 3;
    group.add(p);
    resources.push(g, m, { kind: 'cloud', material: m });
  }

  /* ---- snow + clear motes (one shader, two meshes) */
  const seedPoints = (count, ratio, yTop) => {
    const pos = new Float32Array(count * 3);
    const shape = new Float32Array(count * 4);
    const floor = new Float32Array(count);
    const fade = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      /* Leave enough clearance for the bounded shader sway (≤0.06) so
         falling/suspended particles never drift past the artistic outline. */
      const s = sampleWeatherFootprint(rand, ratio, v, { margin: 0.14, sdMin: 0.10 });
      const x = s.x;
      const z = s.z;
      pos[i * 3] = x;
      pos[i * 3 + 1] = yTop;
      pos[i * 3 + 2] = z;
      shape[i * 4] = 0.008 + Math.pow(rand(), 3.2) * 0.030;
      shape[i * 4 + 1] = 0.07 + rand() * 0.11;
      shape[i * 4 + 2] = rand();
      shape[i * 4 + 3] = rand() * 0.90;
      floor[i] = Math.max(0.02, s.e + 0.025);
      fade[i] = edgeFade(x, z);
      remember('snow', x, z);
    }
    return { pos, shape, floor, fade };
  };
  {
    const snow = seedPoints(snowCount, WEATHER_RATIO.snow, 1.48);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(snow.pos, 3));
    g.setAttribute('aShape', new THREE.BufferAttribute(snow.shape, 4));
    g.setAttribute('aFloor', new THREE.BufferAttribute(snow.floor, 1));
    g.setAttribute('aFade', new THREE.BufferAttribute(snow.fade, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.0);
    refs.snow = { geometry: g, source: snow.pos };
    const u = {
      uTime: { value: 0 }, uAmount: { value: 0 }, uPixelScale,
      uWind: { value: 0 }, uWindDir: { value: new THREE.Vector2(0, 1) },
      uFall: { value: 0.5 }, uSway: { value: 1 }, uTop: { value: 1.48 },
      uColor: { value: new THREE.Color(0xf1f6fb) }, uCrystal: { value: 1 }
    };
    const m = pointsMaterial(THREE, POINT_VERT, POINT_FRAG, u, THREE.NormalBlending);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 6;
    group.add(p);
    resources.push(g, m, { kind: 'snow', material: m });
  }
  {
    const mot = seedPoints(moteCount, WEATHER_RATIO.motes, 1.12);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(mot.pos, 3));
    g.setAttribute('aShape', new THREE.BufferAttribute(mot.shape, 4));
    g.setAttribute('aFloor', new THREE.BufferAttribute(mot.floor, 1));
    g.setAttribute('aFade', new THREE.BufferAttribute(mot.fade, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.8);
    refs.motes = { geometry: g, source: mot.pos };
    const u = {
      uTime: { value: 0 }, uAmount: { value: 0 }, uPixelScale,
      uWind: { value: 0.05 }, uWindDir: { value: new THREE.Vector2(0, 1) },
      uFall: { value: 0.05 }, uSway: { value: 1.6 }, uTop: { value: 1.12 },
      uColor: { value: new THREE.Color(0xe7eef5) }, uCrystal: { value: 0.12 }
    };
    const m = pointsMaterial(THREE, POINT_VERT, POINT_FRAG, u, THREE.NormalBlending);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 7;
    group.add(p);
    resources.push(g, m, { kind: 'clear', material: m });
  }

  /* ---- low fog: small low-contrast particles in the lower relief ------- */
  {
    const pos = new Float32Array(fogCount * 3);
    const shape = new Float32Array(fogCount * 4);
    const fade = new Float32Array(fogCount);
    const lift = new Float32Array(fogCount);
    for (let i = 0; i < fogCount; i++) {
      const s = sampleWeatherFootprint(rand, WEATHER_RATIO.fog, v, {
        margin: 0.08,
        sdMin: 0.04,
        lowValley: true
      });
      const x = s.x;
      const z = s.z;
      const l = 0.018 + rand() * 0.092;
      pos[i * 3] = x;
      pos[i * 3 + 1] = Math.max(0.03, s.e + l);
      pos[i * 3 + 2] = z;
      lift[i] = l;
      shape[i * 4] = 0.024 + rand() * 0.038;
      shape[i * 4 + 1] = 0.11 + rand() * 0.08;
      shape[i * 4 + 2] = rand() * 0.90;
      shape[i * 4 + 3] = rand();
      fade[i] = edgeFade(x, z);
      remember('fog', x, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aShape', new THREE.BufferAttribute(shape, 4));
    g.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 1.9);
    refs.fog = { geometry: g, source: pos, lift };
    const u = {
      uTime: { value: 0 }, uAmount: { value: 0 }, uPixelScale,
      uColor: { value: new THREE.Color(0xcbd5dd) }
    };
    const m = pointsMaterial(THREE, FOG_VERT, FOG_FRAG, u, THREE.NormalBlending);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 4;
    group.add(p);
    resources.push(g, m, { kind: 'fog', material: m });
  }

  /* ---- rain: one instanced quad draw call, thin cold-white streaks ----- */
  {
    const base = new Float32Array(rainCount * 3);
    const params = new Float32Array(rainCount * 4);
    const floor = new Float32Array(rainCount);
    const fade = new Float32Array(rainCount);
    for (let i = 0; i < rainCount; i++) {
      const s = sampleWeatherFootprint(rand, WEATHER_RATIO.rain, v, {
        margin: 0.22,
        sdMin: 0.12
      });
      const x = s.x;
      const z = s.z;
      base[i * 3] = x;
      base[i * 3 + 1] = 1.44;
      base[i * 3 + 2] = z;
      params[i * 4] = 0.55 + rand() * 0.65;       /* speed */
      params[i * 4 + 1] = rand();                 /* phase */
      params[i * 4 + 2] = 0.048 + rand() * 0.067; /* short, quiet streak length */
      params[i * 4 + 3] = rand() * 0.90;          /* intensity threshold */
      floor[i] = Math.max(0.025, s.e + 0.020);
      fade[i] = edgeFade(x, z);
      remember('rain', x, z);
    }
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
    g.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
    g.setAttribute('aFloor', new THREE.InstancedBufferAttribute(floor, 1));
    g.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
    g.instanceCount = rainCount;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.0);
    refs.rain = { geometry: g, base, count: rainCount };
    const u = {
      uTime: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0, 1) },
      uColor: { value: new THREE.Color(0xe4edf5) }
    };
    const m = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      toneMapped: false
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    resources.push(quad, g, m, { kind: 'rain', material: m });
  }

  /* ---- wind: short directional streams, bounded within the outline ----- */
  {
    const pos = new Float32Array(windCount * 3);
    const shape = new Float32Array(windCount * 4);
    const phase = new Float32Array(windCount);
    const fade = new Float32Array(windCount);
    for (let i = 0; i < windCount; i++) {
      const s = sampleWeatherFootprint(rand, WEATHER_RATIO.wind, v, {
        margin: 0.20,
        sdMin: 0.14
      });
      const x = s.x;
      const z = s.z;
      const safe = Math.max(0.02, Math.min(0.18, s.sd - 0.10));
      pos[i * 3] = x;
      pos[i * 3 + 1] = 0.16 + s.e * 0.35 + rand() * 0.42;
      pos[i * 3 + 2] = z;
      shape[i * 4] = safe;
      shape[i * 4 + 1] = 0.10 + rand() * 0.16;
      shape[i * 4 + 2] = 0.010 + rand() * 0.012;
      shape[i * 4 + 3] = rand() * 0.68;
      phase[i] = rand();
      fade[i] = edgeFade(x, z);
      remember('wind', x, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aShape', new THREE.BufferAttribute(shape, 4));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 1.9);
    const u = {
      uTime: { value: 0 }, uAmount: { value: 0 }, uPixelScale,
      uWindDir: { value: new THREE.Vector2(0, 1) },
      uColor: { value: new THREE.Color(0xdce7f0) }
    };
    const m = pointsMaterial(THREE, WIND_VERT, WIND_FRAG, u, THREE.NormalBlending);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 6;
    group.add(p);
    resources.push(g, m, { kind: 'wind', material: m });
  }

  parentRef.add(group);

  const update = (state, time, cameraIn, height, fov, visibility, budget) => {
    if (disposed) return;
    const w = state && state.weather ? state.weather : state;
    profile = weatherLayerProfile(w);
    const uTime = time || 0;
    const vis = visibility == null ? 1 : clamp01(visibility);
    const q = budget == null ? 1 : 0.65 + 0.35 * clamp01(budget);
    const gustPulse = Math.pow(Math.max(0, Math.sin(uTime * 0.92 + 0.7)), 4);
    const windNow = clamp01(profile.wind + profile.gust * 0.42 * gustPulse);
    const cam = cameraIn || camera;
    if (cam && height) {
      uPixelScale.value = height * 0.5 / Math.tan((fov || 32) * Math.PI / 360);
    }
    for (const r of resources) {
      const u = r.material && r.material.uniforms;
      if (!u) continue;
      if (r.kind === 'cloud') {
        u.uTime.value = uTime;
        u.uCloud.value = profile.cloud * q;
        u.uWind.value = windNow;
        u.uWindDir.value.set(profile.windX, profile.windZ);
      } else if (r.kind === 'snow') {
        u.uTime.value = uTime;
        u.uAmount.value = profile.snow * q;
        u.uWind.value = windNow;
        u.uWindDir.value.set(profile.windX, profile.windZ);
        u.uFall.value = 0.38 + profile.snow * 0.28;
      } else if (r.kind === 'clear') {
        u.uTime.value = uTime;
        u.uAmount.value = profile.clear;
        u.uWindDir.value.set(profile.windX, profile.windZ);
        u.uWind.value = 0.05 + windNow * 0.06;
      } else if (r.kind === 'fog') {
        u.uTime.value = uTime;
        u.uAmount.value = profile.fog * q;
      } else if (r.kind === 'rain') {
        u.uTime.value = uTime;
        u.uRain.value = profile.rain * q;
        u.uWind.value = windNow;
        u.uWindDir.value.set(profile.windX, profile.windZ);
      } else if (r.kind === 'wind') {
        u.uTime.value = uTime;
        u.uAmount.value = windNow;
        u.uWindDir.value.set(profile.windX, profile.windZ);
      }
    }
    group.visible = vis > 0.01 && (profile.cloud > 0.02 || profile.rain > 0.005
      || profile.snow > 0.005 || profile.fog > 0.01 || profile.wind > 0.06
      || profile.clear > 0.5);
  };

  const rebuild = (nextVariant) => {
    if (disposed || !nextVariant) return;
    v = nextVariant;
    const refresh = (ref, kind) => {
      if (!ref || !ref.geometry) return;
      if (kind === 'rain') {
        const floor = ref.geometry.getAttribute('aFloor');
        if (!floor || !ref.base) return;
        for (let i = 0; i < ref.count; i++) {
          const x = ref.base[i * 3];
          const z = ref.base[i * 3 + 2];
          const e = terrainElevation(x, z, v);
          floor.array[i] = Math.max(0.025, e + 0.020);
        }
        floor.needsUpdate = true;
        return;
      }
      const pos = ref.geometry.getAttribute('position');
      const floor = ref.geometry.getAttribute('aFloor');
      if (!pos) return;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.array[i * 3];
        const z = pos.array[i * 3 + 2];
        const e = terrainElevation(x, z, v);
        if (floor) floor.array[i] = Math.max(0.02, e + (kind === 'fog' ? 0.025 : 0.025));
        if (kind === 'fog' && ref.lift) pos.array[i * 3 + 1] = Math.max(0.03, e + ref.lift[i]);
      }
      if (floor) floor.needsUpdate = true;
      if (kind === 'fog') pos.needsUpdate = true;
    };
    refresh(refs.rain, 'rain');
    refresh(refs.snow, 'snow');
    refresh(refs.motes, 'motes');
    refresh(refs.fog, 'fog');
  };

  /** Pure audit used by tests and diagnostics: all seeded xz stay inside. */
  const audit = () => {
    let maxRatio = 0;
    let outside = 0;
    for (const s of samples) {
      if (outlineDistance(s.x, s.z) <= 0) outside += 1;
      maxRatio = Math.max(maxRatio, Math.hypot(s.x, s.z) / OUTLINE_RADIUS);
    }
    return { samples: samples.length, maxRatio, outside, ok: outside === 0 };
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (group.parent) group.parent.remove(group);
    for (const r of resources) if (r && typeof r.dispose === 'function') r.dispose();
    resources.length = 0;
    samples.length = 0;
    group.clear();
  };

  return {
    group,
    update,
    dispose,
    rebuild,
    audit,
    get profile() { return profile; },
    get counts() { return { ...COUNT }; },
    get ratios() { return { ...WEATHER_RATIO }; }
  };
}
