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

  const volume = 0.86 + tempN * 0.18 + humN * 0.10;
  const twist = 0.62 + windN * 1.18 + wetN * 0.16;
  // rain pulls the sheets thin; humidity alone swells them, cloud adds body
  const width = 0.78 + humN * 0.16 + cloudN * 0.10 - wetN * 0.42;
  const scoop = 0.64 + cloudN * 0.40 + humN * 0.12;
  const gap = 0.22 + (1 - cloudN) * 0.55 + (1 - humN) * 0.14;
  const warp = 0.36 + windN * 0.90 + wetN * 0.26;
  const swell = 0.55 + humN * 0.55;
  const spread = 0.72 + humN * 0.58;
  const flow = 0.55 + windN * 1.35 + wetN * 0.45;

  /* Wind is the only thing allowed to lean the sculpture: a still day stays
     vertical. Direction becomes a real world-space shear, not a colour. */
  const leanX = -Math.sin(dirRad) * windN;
  const leanZ = -Math.cos(dirRad) * windN;

  return {
    tempN, humN, windN, wetN, cloudN, dirRad,
    leanX, leanZ, volume, twist, width, scoop, gap, warp, swell, spread, flow
  };
}

/* Nine ribbons: broad blades, narrow splinters, one long spine. The numbers
   are base sculpture, then weatherForm scales them continuously. `cut` opens
   a slit in the sheet — the main source of negative space. */
const RIBBONS = [
  { r: 1.00, h: 3.80, twist: 1.30, width: 0.62, roll: 2.10, roll0: 0.00, scoop: 0.52, ph: 0.00, lean: 0.72, y0: 0.06, tx: 0.05, tz: -0.09, warp: 1.00, cut: 0.55, cutU: 0.58, tone: 0.86 },
  { r: 0.86, h: 3.40, twist: -1.66, width: 0.54, roll: -2.55, roll0: 0.40, scoop: 0.44, ph: 0.72, lean: 0.58, y0: -0.12, tx: -0.09, tz: 0.07, warp: 0.86, cut: 0.35, cutU: 0.30, tone: 0.52 },
  { r: 1.16, h: 3.98, twist: 1.05, width: 0.48, roll: 1.60, roll0: -0.55, scoop: 0.62, ph: 1.44, lean: 0.82, y0: 0.20, tx: 0.12, tz: 0.10, warp: 1.12, cut: 0.62, cutU: 0.72, tone: 1.00 },
  { r: 0.70, h: 3.12, twist: -1.15, width: 0.42, roll: -1.95, roll0: 0.30, scoop: 0.50, ph: 2.16, lean: 0.48, y0: -0.26, tx: -0.06, tz: -0.12, warp: 0.78, cut: 0.28, cutU: 0.44, tone: 0.34 },
  { r: 1.05, h: 3.58, twist: 1.82, width: 0.72, roll: 2.75, roll0: -0.20, scoop: 0.38, ph: 2.88, lean: 0.66, y0: 0.04, tx: 0.08, tz: 0.05, warp: 1.20, cut: 0.48, cutU: 0.50, tone: 0.78 },
  { r: 0.60, h: 2.90, twist: -2.00, width: 0.44, roll: -2.35, roll0: 0.15, scoop: 0.58, ph: 3.60, lean: 0.40, y0: -0.34, tx: -0.12, tz: 0.09, warp: 0.70, cut: 0.40, cutU: 0.62, tone: 0.20 },
  { r: 1.24, h: 3.28, twist: 0.76, width: 0.56, roll: 1.35, roll0: 0.55, scoop: 0.46, ph: 4.32, lean: 0.88, y0: 0.28, tx: 0.03, tz: -0.05, warp: 1.05, cut: 0.52, cutU: 0.36, tone: 0.62 },
  { r: 0.94, h: 3.66, twist: -1.42, width: 0.34, roll: -1.55, roll0: -0.40, scoop: 0.66, ph: 5.04, lean: 0.52, y0: -0.06, tx: -0.04, tz: 0.12, warp: 0.92, cut: 0.32, cutU: 0.78, tone: 0.44 },
  { r: 0.74, h: 3.24, twist: 1.58, width: 0.46, roll: 2.40, roll0: -0.65, scoop: 0.54, ph: 5.76, lean: 0.60, y0: 0.12, tx: 0.06, tz: 0.03, warp: 0.84, cut: 0.44, cutU: 0.22, tone: 0.30 }
];

/** Continuous form → the nine-ribbon shape table consumed by the builder. */
export function sculptureShape(form) {
  const f = form || weatherForm({});
  const phaseFan = 0.92 + f.spread * 0.22;
  return RIBBONS.map((L, i) => ({
    radius: L.r * f.volume,
    height: L.h * (0.94 + f.cloudN * 0.10 + f.wetN * 0.03),
    twist: L.twist * f.twist,
    width: L.width * f.width,
    roll: L.roll * (0.55 + f.twist * 0.45),
    roll0: L.roll0 + (f.gap - 0.5) * 0.35,
    scoop: L.scoop * f.scoop * 1.6,
    phase: L.ph * phaseFan,
    lean: L.lean,
    y0: L.y0,
    tiltX: L.tx,
    tiltZ: L.tz,
    warp: L.warp * f.warp,
    cut: L.cut * (0.30 + f.gap * 0.85),
    cutU: L.cutU,
    seed: L.ph * 1.7 + i * 0.613,
    tone: L.tone
  }));
}
