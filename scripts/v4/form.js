/* ==========================================================================
   V4.6 · WEATHER FORM
   The sculpture must be re-sculpted by the weather, not merely recoloured.
   This module turns the live weather numbers into one continuous set of
   structural parameters, then into the per-ribbon shape table used by the
   geometry builder. Pure math, no DOM, no THREE: testable in Node.
   ========================================================================== */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Deterministic 0..1 hash; the sculpture must look identical every load. */
export function hash1(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth 3D value noise: enough organic warp, far cheaper than simplex. */
export function vnoise(x, y, z) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const xf = x - xi; const yf = y - yi; const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const at = (i, j, k) => hash1(i * 157.31 + j * 311.7 + k * 73.13);
  const lerp = (a, b, t) => a + (b - a) * t;
  const x00 = lerp(at(xi, yi, zi), at(xi + 1, yi, zi), u);
  const x10 = lerp(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), u);
  const x01 = lerp(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), u);
  const x11 = lerp(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/* Open-Meteo gives cloud cover and precipitation. environment.json (the
   offline fallback) may not, so humidity and the condition word remain a
   soft prior rather than a switch: the numbers below stay continuous. */
const WX_WET = { clear: 0.00, clouds: 0.10, rain: 0.62, snow: 0.44, storm: 0.78, fog: 0.36, default: 0.16 };
const WX_CLOUD = { clear: 0.06, clouds: 0.46, rain: 0.74, snow: 0.66, storm: 0.90, fog: 0.80, default: 0.40 };

function num(v, fallback) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Weather → continuous structural vector.
 * Every field is a smooth function of temp / humidity / wind / direction /
 * cloud / precipitation; wx only contributes a small prior when the numeric
 * fields are missing, so two adjacent conditions do not snap the shape.
 */
export function weatherForm(w) {
  const e = w || {};
  const temp = clamp(num(e.temp, 18), -30, 46);
  const hum = clamp(num(e.hum, 55), 0, 100);
  const wind = clamp(num(e.wind, 6), 0, 90);
  const dir = num(e.dir, 240);
  const rawWx = String(e.wx || '').toLowerCase();
  const wx = rawWx === 'cloudy' ? 'clouds' : rawWx;
  const wxWet = WX_WET[wx] != null ? WX_WET[wx] : WX_WET.default;
  const wxCloud = WX_CLOUD[wx] != null ? WX_CLOUD[wx] : WX_CLOUD.default;
  const cloud = e.cloud == null || e.cloud === '' ? null : clamp(num(e.cloud, 50), 0, 100);
  const precip = e.precip == null || e.precip === '' ? null : clamp(num(e.precip, 0), 0, 40);

  const tempN = clamp((temp + 14) / 50, 0, 1);
  const humN = hum / 100;
  const windN = clamp(wind / 38, 0, 1);
  const dirRad = (dir * Math.PI) / 180;

  /* Precip is the honest wetness signal when present; otherwise humidity
     above the dew-point range plus a condition prior. */
  const wetFallback = clamp((humN - 0.52) / 0.43, 0, 1) * 0.55 + wxWet * 0.60;
  const wetN = precip != null ? clamp(precip / 8, 0, 1) : clamp(wetFallback, 0, 1);

  const cloudN = cloud != null
    ? clamp(cloud / 100, 0, 1)
    : clamp(humN * 0.58 + wxCloud * 0.46, 0, 1);

  /* V4.6.1: the sculpture is architecture, not weather chaos. Every field is
     damped into a narrow band so a storm deepens the piece without inflating
     it into intersecting sheets; the differences stay legible. */
  const volume = 0.90 + tempN * 0.08 + humN * 0.05;
  const twist = 0.52 + windN * 0.62 + wetN * 0.10;
  // rain pulls the sheets thin; humidity alone swells them, cloud adds body
  const width = 0.86 + humN * 0.10 + cloudN * 0.05 - wetN * 0.26;
  const scoop = 0.55 + cloudN * 0.20 + humN * 0.08;
  const gap = 0.52 + (1 - cloudN) * 0.18 + (1 - humN) * 0.10;
  const warp = 0.30 + windN * 0.50 + wetN * 0.12;
  const swell = 0.72 + humN * 0.18;
  const spread = 0.48 + humN * 0.20;

  /* Wind is the only thing allowed to lean the sculpture: a still day stays
     vertical. Direction becomes a real world-space shear, not a colour. */
  const leanX = -Math.sin(dirRad) * windN;
  const leanZ = -Math.cos(dirRad) * windN;

  return {
    humN, windN, wetN, cloudN,
    leanX, leanZ, volume, twist, width, scoop, gap, warp, swell, spread
  };
}

/* Three blades at roughly 120°: a dominant titanium sail, a colder silver
   counter-surface and a shorter dark sheet. All twist and roll in the same
   direction so the piece reads as one helical structure with a single axis;
   the space between the blades is as important as the blades themselves.
   `cut` is a small slit only, never a rip — the silhouette must stay whole. */
const RIBBONS = [
  { r: 1.04, h: 4.05, twist: 0.92, width: 0.60, roll: 1.02, roll0: 0.10, scoop: 0.42, ph: 0.00, lean: 0.72, y0: 0.08, tx: 0.03, tz: -0.05, warp: 0.90, cut: 0.16, cutU: 0.62, tone: 0.84 },
  { r: 0.96, h: 3.82, twist: 1.14, width: 0.46, roll: 1.24, roll0: -0.06, scoop: 0.36, ph: 2.10, lean: 0.58, y0: -0.06, tx: -0.05, tz: 0.04, warp: 0.84, cut: 0.08, cutU: 0.34, tone: 1.00 },
  { r: 1.10, h: 3.42, twist: 0.86, width: 0.38, roll: 1.38, roll0: 0.16, scoop: 0.48, ph: 4.18, lean: 0.64, y0: 0.16, tx: 0.06, tz: 0.05, warp: 0.80, cut: 0.00, cutU: 0.50, tone: 0.26 }
];

/** Continuous form → the three-blade shape table consumed by the builder. */
export function sculptureShape(form) {
  const f = form || weatherForm({});
  const phaseFan = 0.94 + f.spread * 0.14;
  return RIBBONS.map((L, i) => ({
    radius: L.r * f.volume,
    height: L.h * (0.97 + f.cloudN * 0.05 + f.wetN * 0.02),
    twist: L.twist * f.twist,
    width: L.width * f.width,
    roll: L.roll * (0.72 + f.twist * 0.28),
    roll0: L.roll0 + (f.gap - 0.5) * 0.12,
    scoop: L.scoop * f.scoop * 1.15,
    phase: L.ph + (i - 1) * (phaseFan - 1.0),
    lean: L.lean,
    y0: L.y0,
    tiltX: L.tx,
    tiltZ: L.tz,
    warp: L.warp * f.warp,
    cut: L.cut * (0.45 + f.gap * 0.40),
    cutU: L.cutU,
    seed: L.ph * 1.7 + i * 0.613,
    tone: L.tone
  }));
}
