/* ==========================================================================
   HJ.FORM · MÖBIUS FIELD — particle morphology library
   --------------------------------------------------------------------------
   A true one-sided ruled band with a 180° half twist:
       C(u) = (R cos u, 0, R sin u)
       W(u) = (cos(u/2) cos u, sin(u/2), cos(u/2) sin u)
       S(u,v) = C(u) + v W(u),   u ∈ [0, 2π), v ∈ [-W/2, W/2]
   S(0, v) === S(2π, -v), so the weave has one face and one boundary.

   Every particle's rest position and travelling lane is sampled once into
   flat typed buffers. Orbiting, streaming, aggregation and dissolve are
   vertex-shader work only — no per-frame geometry generation.
   ========================================================================== */

export const MOBIUS_CAMERA = Object.freeze({
  yaw: 0.52,
  pitch: 0.60,
  targetY: -0.015,
  pitchMin: 0.10,
  pitchMax: 1.18,
  fitW: 5.70,
  fitH: 4.80
});

const TAU = Math.PI * 2;
const RADIUS = 1.82;
const HALF_WIDTH = 0.72;
const WX_NAMES = ['clear', 'clouds', 'rain', 'snow', 'storm', 'fog'];
const WX_ACCENT = [
  [0.81, 1.00, 0.25],
  [0.72, 0.95, 0.44],
  [0.42, 0.92, 0.78],
  [0.78, 0.95, 0.97],
  [0.98, 0.91, 0.36],
  [0.66, 0.86, 0.68]
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function prng(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closed-form rest point of the half-twisted band at simulation time zero. */
export function mobiusPoint(u, v) {
  const half = u * 0.5;
  const radial = RADIUS + v * HALF_WIDTH * Math.cos(half);
  return [radial * Math.cos(u), v * HALF_WIDTH * Math.sin(half), radial * Math.sin(u)];
}

/** Weather is an artistic driver, never presented as a meteorological model. */
export function mobiusWeatherProfile(env) {
  const e = env || {};
  const raw = String(e.wx || e.weather || 'clouds').toLowerCase();
  const wx = raw === 'cloudy' ? 'clouds' : raw;
  let mode = WX_NAMES.indexOf(wx);
  if (mode < 0) mode = 1;
  const windRaw = e.wind;
  const wind = windRaw !== null && windRaw !== undefined && windRaw !== '' && Number.isFinite(Number(windRaw))
    ? Math.max(0, Number(windRaw)) : 8;
  const humRaw = e.hum !== null && e.hum !== undefined && e.hum !== '' ? e.hum : e.humidity;
  const hum = humRaw !== null && humRaw !== undefined && humRaw !== '' && Number.isFinite(Number(humRaw))
    ? clamp(Number(humRaw), 0, 100) : 62;
  return {
    name: WX_NAMES[mode],
    mode,
    wind,
    windDrive: clamp(wind / 42, 0.06, 1),
    humidity: clamp(hum / 100, 0, 1),
    hum,
    accent: WX_ACCENT[mode].slice()
  };
}

/**
 * Sample the Möbius band into the three particle populations used by the
 * vertex shader. Deterministic for each tier so quality changes are seamless.
 */
export function sampleMobiusParticles(count) {
  const requested = Math.max(3000, Math.floor(Number(count) || 80000));
  const rng = prng(0x4D4F4249 ^ requested);
  const fractions = [0.56, 0.32, 0.12];
  const layerCounts = fractions.map((f) => Math.floor(requested * f));
  let remainder = requested - layerCounts.reduce((a, b) => a + b, 0);
  for (let k = 0; remainder > 0; k = (k + 1) % fractions.length) {
    layerCounts[k] += 1;
    remainder -= 1;
  }
  const surfaceCount = layerCounts[0];
  const flowCount = layerCounts[1];
  const edgeCount = layerCounts[2];

  const position = new Float32Array(requested * 3);
  const aMob = new Float32Array(requested * 4);
  const aMobMeta = new Float32Array(requested * 4);
  const cursor = { i: 0 };
  const push = (u0, v, speed, lane, kind, phase, seed, size) => {
    const i = cursor.i++;
    const p = mobiusPoint(u0, v);
    position[i * 3] = p[0];
    position[i * 3 + 1] = p[1];
    position[i * 3 + 2] = p[2];
    aMob[i * 4] = u0;
    aMob[i * 4 + 1] = v;
    aMob[i * 4 + 2] = speed;
    aMob[i * 4 + 3] = lane;
    aMobMeta[i * 4] = kind;
    aMobMeta[i * 4 + 1] = phase;
    aMobMeta[i * 4 + 2] = seed;
    aMobMeta[i * 4 + 3] = size;
  };

  /* 0 — woven surface dust. 32 stratified longitudinal lanes; each lane's
     u values use a golden-ratio sequence with a small jitter, producing fine
     filaments without stripes, rows or box-like repetition. */
  const SURFACE_LANES = 32;
  for (let i = 0; i < surfaceCount; i++) {
    const laneIndex = i % SURFACE_LANES;
    const lane = (((laneIndex + 0.16 + 0.68 * rng()) / SURFACE_LANES) * 2 - 1);
    const u0 = TAU * ((i * 0.6180339887498949 + rng() * 0.035) % 1);
    push(u0, lane, 0, lane, 0, rng(), rng(), 0.72 + 0.28 * rng());
  }

  /* 1 — flowing streams. Twelve lanes, three of them counterflow. Each lane
     has a stable angular velocity so a thread stays a thread as it runs the
     full one-sided circuit (v flips on every odd lap inside the shader). */
  const FLOW_LANES = 12;
  const laneSpeeds = [0.190, -0.176, 0.262, 0.151, 0.286, 0.201,
    -0.236, 0.168, -0.148, 0.273, 0.183, 0.300];
  for (let i = 0; i < flowCount; i++) {
    const laneIndex = i % FLOW_LANES;
    const lane = ((laneIndex + 0.5) / FLOW_LANES) * 2 - 1;
    const u0 = TAU * rng();
    const speed = laneSpeeds[laneIndex] * (0.975 + 0.05 * rng());
    push(u0, lane, speed, lane, 1, rng(), rng(), 1.02 + 0.32 * rng());
  }

  /* 2 — boundary halos. Together the +v and −v halves form the single edge;
     each particle follows the same half-twist circuit as the streamers. */
  for (let i = 0; i < edgeCount; i++) {
    const side = (i % 2 === 0) ? 1 : -1;
    const v = side * (0.982 + 0.015 * rng());
    const u0 = TAU * rng();
    const speed = 0.132 * (0.88 + 0.24 * rng());
    push(u0, v, speed, side, 2, rng(), rng(), 0.84 + 0.26 * rng());
  }

  return { count: requested, position, aMob, aMobMeta };
}

/** Deterministic local sanity summary (not used by the render path). */
export function mobiusSummary(count = 80000) {
  const d = sampleMobiusParticles(count);
  const layers = [0, 0, 0];
  let maxRadius = 0, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < d.count; i++) {
    layers[Math.round(d.aMobMeta[i * 4])] += 1;
    const x = d.position[i * 3], y = d.position[i * 3 + 1], z = d.position[i * 3 + 2];
    maxRadius = Math.max(maxRadius, Math.hypot(x, z));
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  /* The defining identity of the Möbius band: at the seam the local +v
     lands on the global −v image, to ordinary floating-point precision. */
  const seamA = mobiusPoint(0, 0.37);
  const seamB = mobiusPoint(TAU, -0.37);
  const seamError = Math.hypot(seamA[0] - seamB[0], seamA[1] - seamB[1], seamA[2] - seamB[2]);
  return { count: d.count, layers, maxRadius, minY, maxY, seamError };
}
