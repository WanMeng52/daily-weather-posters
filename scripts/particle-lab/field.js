/* ==========================================================================
   HJ.FORM V4.9b · ATMOSPHERIC FIELD — particle field law
   --------------------------------------------------------------------------
   The V4.6.8 fluid sculpture is not replaced. Its weather mapping
   (weatherForm), three current bodies (fluidBody), breathing centreline and
   variable elliptical section stay the single source of truth; this module
   turns those surfaces into particle sampling domains, then adds a
   weather-driven morphology target that the vertex shader applies to the
   same domain:

   · 54% on the skin of the three currents,
   · 22% distributed through their volume,
   · 14% woven between adjacent currents so the three sheets braid into one,
   · 10% in a thin atmospheric fringe that lets the field breathe.

   Everything here is pure math and deterministic: no DOM, no THREE, no
   unseeded randomness. The node test suite samples this module directly.
   ========================================================================== */

import {
  weatherForm,
  fluidBody,
  MOTION_CYCLE,
  hash1
} from '../v4/form.js';

export { MOTION_CYCLE };

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function clamp01(v) {
  return clamp(Number.isFinite(v) ? v : 0, 0, 1);
}

/* ------------------------------------------------------------------ weather */

/* Preview fronts are ordinary weather payloads, so the preview and the live
   Open-Meteo feed go through exactly the same V4.6.8 mapping. */
export const WEATHER_PRESETS = Object.freeze({
  clear: Object.freeze({
    key: 'clear', wx: 'clear', temp: 26, hum: 32, wind: 2, dir: 210,
    cloud: 4, precip: 0, city: '长沙', source: 'preview'
  }),
  clouds: Object.freeze({
    key: 'clouds', wx: 'clouds', temp: 15, hum: 86, wind: 9, dir: 250,
    cloud: 92, precip: 0.1, city: '长沙', source: 'preview'
  }),
  rain: Object.freeze({
    key: 'rain', wx: 'rain', temp: 11, hum: 96, wind: 22, dir: 165,
    cloud: 100, precip: 4.8, city: '长沙', source: 'preview'
  }),
  snow: Object.freeze({
    key: 'snow', wx: 'snow', temp: -4, hum: 78, wind: 7, dir: 300,
    cloud: 80, precip: 0.8, city: '长沙', source: 'preview'
  }),
  storm: Object.freeze({
    key: 'storm', wx: 'storm', temp: 9, hum: 92, wind: 42, dir: 120,
    cloud: 100, precip: 7.5, city: '长沙', source: 'preview'
  }),
  fog: Object.freeze({
    key: 'fog', wx: 'fog', temp: 8, hum: 99, wind: 2, dir: 180,
    cloud: 95, precip: 0, city: '长沙', source: 'preview'
  })
});

export function presetWeather(name) {
  const p = WEATHER_PRESETS[name] || WEATHER_PRESETS.clouds;
  return { ...p };
}

export function normalizeWeather(env) {
  const e = env || {};
  const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const raw = String(e.wx || '').toLowerCase();
  const wx = raw === 'cloudy' ? 'clouds' : raw;
  const known = ['clear', 'clouds', 'rain', 'snow', 'storm', 'fog'];
  return {
    temp: num(e.temp),
    hum: num(e.hum),
    wind: num(e.wind),
    dir: num(e.dir),
    cloud: num(e.cloud),
    rain: num(e.rain),
    precip: num(e.precip),
    snow: num(e.snow),
    gust: num(e.gust),
    vis: num(e.vis),
    wx: known.indexOf(wx) >= 0 ? wx : 'clouds',
    code: e.code != null ? e.code : null,
    city: e.city || '',
    source: e.source || '',
    scope: e.scope || '',
    simulated: e.source === 'preview',
    hasData: num(e.temp) !== null
  };
}

/** WMO weather code → the six conditions understood by V4.6.8. */
export function wxOf(code) {
  const c = Number(code);
  if (!Number.isFinite(c)) return 'clouds';
  if (c === 0) return 'clear';
  if (c <= 3) return 'clouds';
  if (c === 45 || c === 48) return 'fog';
  if (c >= 51 && c <= 67) return 'rain';
  if (c >= 71 && c <= 77) return 'snow';
  if (c >= 80 && c <= 82) return 'rain';
  if (c >= 85 && c <= 86) return 'snow';
  if (c >= 95) return 'storm';
  return 'clouds';
}

/* ------------------------------------------------------------- field state */

/**
 * Weather → the exact V4.6.8 sculpting vector, plus the particle-only
 * modulation that the old liquid material never needed. The body itself is
 * untouched: it is still three currents on one shared breathing centreline.
 */
export function deriveVisual(form, weather) {
  const f = form || weatherForm({});
  const w = weather || {};
  const temp = w.temp == null ? 18 : Number(w.temp);
  const snowing = String(w.wx || '').toLowerCase() === 'snow' ? 1 : 0;
  return {
    /* only the particle layer breathes with cloud / humidity / rain */
    density: clamp(0.72 + f.cloudN * 0.20 + f.humN * 0.10 + f.wetN * 0.04, 0.60, 1),
    turbulence: clamp(0.10 + f.windN * 0.24 + f.cloudN * 0.10 + f.wetN * 0.18, 0.08, 0.58),
    drift: clamp(0.016 + f.windN * 0.020 + f.wetN * 0.010, 0.012, 0.052),
    pointSize: clamp(1.02 + f.cloudN * 0.18 - f.wetN * 0.12 + snowing * 0.06, 0.84, 1.28),
    accent: clamp(0.30 + f.wetN * 0.45 + (1 - f.cloudN) * 0.15, 0.2, 0.95),
    opacity: clamp(0.60 + f.cloudN * 0.08 + snowing * 0.02, 0.56, 0.72),
    fall: clamp(f.wetN * 0.06 + snowing * 0.018, 0, 0.08),
    warm: clamp((temp - 4) / 30, 0, 1)
  };
}

/* V4.9b · morphology priors.
   These are not colours: they are the coefficients of the vertex-shader
   deformation. `wx` only supplies the starting silhouette; the numeric
   weather fields below modulate it, and `easeState` converges every value. */
const MORPH_BASE = Object.freeze({
  clear: Object.freeze({
    open: 1.00, gather: 0.04, descend: 0.03, vortex: 0.05, diffuse: 0.14,
    suspend: 0.28, branch: 0.82, fold: 0.24, cavity: 0.56, converge: 0.26,
    asym: 0.26, sparkle: 0.36, brightness: 1.30, coreGain: 0.42, contrast: 0.34
  }),
  clouds: Object.freeze({
    open: 0.20, gather: 0.94, descend: 0.12, vortex: 0.14, diffuse: 0.30,
    suspend: 0.14, branch: 0.24, fold: 0.76, cavity: 0.66, converge: 0.64,
    asym: 0.18, sparkle: 0.12, brightness: 1.08, coreGain: 0.26, contrast: 0.30
  }),
  rain: Object.freeze({
    open: 0.34, gather: 0.44, descend: 1.00, vortex: 0.28, diffuse: 0.24,
    suspend: 0.01, branch: 0.34, fold: 0.44, cavity: 0.30, converge: 0.42,
    asym: 0.56, sparkle: 0.08, brightness: 1.10, coreGain: 0.22, contrast: 0.38
  }),
  snow: Object.freeze({
    open: 0.64, gather: 0.42, descend: 0.08, vortex: 0.08, diffuse: 0.44,
    suspend: 1.00, branch: 0.62, fold: 0.32, cavity: 0.58, converge: 0.34,
    asym: 0.26, sparkle: 1.00, brightness: 1.22, coreGain: 0.40, contrast: 0.44
  }),
  storm: Object.freeze({
    open: 0.48, gather: 0.24, descend: 0.52, vortex: 1.00, diffuse: 0.18,
    suspend: 0.03, branch: 0.92, fold: 0.92, cavity: 0.48, converge: 0.68,
    asym: 1.00, sparkle: 0.16, brightness: 1.18, coreGain: 0.46, contrast: 0.56
  }),
  fog: Object.freeze({
    open: 0.52, gather: 0.22, descend: 0.04, vortex: 0.04, diffuse: 1.00,
    suspend: 0.36, branch: 0.14, fold: 0.16, cavity: 0.24, converge: 0.10,
    asym: 0.06, sparkle: 0.04, brightness: 0.96, coreGain: 0.10, contrast: 0.10
  })
});

/**
 * Continuous morphology target. The shader consumes these as uniforms; no
 * particle is re-created and no second Points object exists. `swirlX/Z` give
 * the vortex a wind direction, so "windy" changes the spatial structure.
 */
export function deriveMorph(form, weather) {
  const f = form || weatherForm({});
  const w = weather || {};
  const wx = String(w.wx || 'clouds').toLowerCase();
  const base = MORPH_BASE[wx] || MORPH_BASE.clouds;
  const dirRad = ((Number.isFinite(Number(w.dir)) ? Number(w.dir) : 240) * Math.PI) / 180;
  const swirl = 0.40 + f.windN * 0.60;
  return {
    open: clamp(base.open + (1 - f.cloudN) * 0.05 - f.wetN * 0.02, 0, 1),
    gather: clamp(base.gather + f.cloudN * 0.05 - f.windN * 0.03, 0, 1),
    descend: clamp(base.descend + f.wetN * 0.08, 0, 1),
    vortex: clamp(base.vortex + f.windN * 0.12, 0, 1),
    diffuse: clamp(base.diffuse + f.humN * 0.05 - f.windN * 0.02, 0, 1),
    suspend: clamp(base.suspend - f.wetN * 0.05, 0, 1),
    branch: clamp(base.branch + f.windN * 0.06, 0, 1),
    fold: clamp(base.fold + f.windN * 0.04, 0, 1),
    cavity: clamp(base.cavity, 0, 1),
    converge: clamp(base.converge + f.cloudN * 0.04, 0, 1),
    asym: clamp(base.asym + f.windN * 0.05, 0, 1),
    sparkle: clamp(base.sparkle, 0, 1),
    brightness: clamp(base.brightness, 0.75, 1.32),
    coreGain: clamp(base.coreGain, 0, 1),
    contrast: clamp(base.contrast, 0, 1),
    swirlX: Math.sin(dirRad) * swirl,
    swirlZ: -Math.cos(dirRad) * swirl
  };
}

/** One complete target state. `body` is the unmodified fluidBody table. */
export function buildFieldState(env) {
  const weather = normalizeWeather(env);
  const form = weatherForm(weather);
  const body = fluidBody(form);
  return {
    weather,
    form,
    body,
    visual: deriveVisual(form, weather),
    morph: deriveMorph(form, weather)
  };
}

function lerpNumber(a, b, k) {
  return a + (b - a) * k;
}

function easeRecord(a, b, k) {
  const out = {};
  const keys = Object.keys(b);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const target = b[key];
    out[key] = typeof target === 'number' ? lerpNumber(a && Number.isFinite(a[key]) ? a[key] : target, target, k) : target;
  }
  return out;
}

/**
 * Continuous weather transition. Exponential ease with a clamped dt, so a
 * stalled tab can never teleport the sculpture; no overshoot is possible.
 */
export function easeState(current, target, dt, lambda) {
  if (!current) return target;
  if (!target) return current;
  const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.12);
  const k = 1 - Math.exp(-clamp(lambda || 1.6, 0.2, 12) * step);
  return {
    weather: target.weather,
    form: easeRecord(current.form, target.form, k),
    body: target.body.map((b, i) => easeRecord(current.body[i] || b, b, k)),
    visual: easeRecord(current.visual, target.visual, k),
    morph: easeRecord(current.morph, target.morph, k)
  };
}

/** Largest structural delta, used only to label "morphing" in the HUD. */
export function stateDelta(a, b) {
  if (!a || !b) return 1;
  let max = 0;
  for (let i = 0; i < b.body.length; i += 1) {
    const x = a.body[i] || {};
    const y = b.body[i];
    const keys = Object.keys(y);
    for (let j = 0; j < keys.length; j += 1) {
      const key = keys[j];
      if (typeof y[key] !== 'number') continue;
      max = Math.max(max, Math.abs(y[key] - (Number.isFinite(x[key]) ? x[key] : y[key])));
    }
  }
  const vKeys = Object.keys(b.visual);
  for (let i = 0; i < vKeys.length; i += 1) {
    const key = vKeys[i];
    const av = a.visual && Number.isFinite(a.visual[key]) ? a.visual[key] : b.visual[key];
    max = Math.max(max, Math.abs(b.visual[key] - av));
  }
  const mKeys = Object.keys(b.morph || {});
  for (let i = 0; i < mKeys.length; i += 1) {
    const key = mKeys[i];
    const am = a.morph && Number.isFinite(a.morph[key]) ? a.morph[key] : b.morph[key];
    max = Math.max(max, Math.abs(b.morph[key] - am));
  }
  return max;
}

/* --------------------------------------------------------------- sampling */

/** Van der Corput radical inverse, deterministic and dependency free. */
export function halton(index, base) {
  let i = Math.max(0, Math.floor(index));
  let f = 1;
  let r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/**
 * Particle attributes shared by the vertex shader.
 * aU      0..1   height parameter along a current
 * aTheta  0..TAU angle around the elliptical section
 * aRad    0..~1.8 radial fraction: skin, interior, atmospheric fringe
 * aCurrent 0..2 which V4.6.8 current supplies the primary surface
 * aCurrentB 0..2 secondary current for weave particles
 * aBlend  0..1   how far a weave particle sits between the two currents
 * aSeed   0..1   stable per-particle identity (size, colour, speed)
 * aSize   0.55..1.6
 *
 * 54 / 22 / 14 / 10 strata: skin, interior volume, woven bridges between
 * adjacent currents, atmospheric fringe. The weave is what turns the three
 * V4.6.8 currents into one continuous braided sculpture instead of three
 * separate ribbons; every bridge still rides the original body maths.
 */
export function buildParticleData(count, seed) {
  const n = Math.max(1, Math.floor(count));
  const salt = Number.isFinite(seed) ? seed : 0;
  const aU = new Float32Array(n);
  const aTheta = new Float32Array(n);
  const aRad = new Float32Array(n);
  const aCurrent = new Float32Array(n);
  const aCurrentB = new Float32Array(n);
  const aBlend = new Float32Array(n);
  const aSeed = new Float32Array(n);
  const aSize = new Float32Array(n);

  for (let i = 0; i < n; i += 1) {
    const idx = i + 1;
    const current = i % 3;
    const stratum = halton(idx, 5);
    const radialRoll = halton(idx, 7);
    const sizeRoll = halton(idx, 11);
    const uJitter = (hash1(i * 1.37 + salt) - 0.5) * 0.0022;
    const u = (halton(idx, 2) + uJitter + 1) % 1;
    const theta = halton(idx, 3) * TAU;

    let rad;
    let currentB = current;
    let blend = 0;
    if (stratum < 0.54) {
      /* skin: a hair of thickness so the surface catches light */
      rad = 1 + (radialRoll - 0.5) * 0.018;
    } else if (stratum < 0.76) {
      /* interior: biased outward so the body still reads as a volume */
      rad = 0.16 + 0.80 * Math.pow(radialRoll, 0.62);
    } else if (stratum < 0.90) {
      /* weave: bridge the gap between two neighbouring currents, using
         their own twist/phase/width as the parametric surface */
      currentB = (current + 1) % 3;
      blend = 0.22 + 0.56 * radialRoll;
      rad = 0.94 + (halton(idx, 13) - 0.5) * 0.16;
    } else {
      /* fringe: beyond the skin, thins out with distance */
      rad = 1.03 + radialRoll * 0.78;
    }

    aU[i] = u;
    aTheta[i] = theta;
    aRad[i] = rad;
    aCurrent[i] = current;
    aCurrentB[i] = currentB;
    aBlend[i] = blend;
    aSeed[i] = hash1(i * 1.6180339 + 13.37 + salt);
    aSize[i] = 0.55 + 1.05 * sizeRoll * sizeRoll;
  }

  return { count: n, aU, aTheta, aRad, aCurrent, aCurrentB, aBlend, aSeed, aSize };
}

/* ---------------------------------------------------------------- quality */

export const PARTICLE_TIERS = Object.freeze([
  Object.freeze({ count: 30000, label: '30K', role: 'mobile' }),
  Object.freeze({ count: 48000, label: '48K', role: 'balanced' }),
  Object.freeze({ count: 80000, label: '80K', role: 'standard' }),
]);

export function pickInitialCount(opts) {
  const o = opts || {};
  return o.mobile ? 30000 : 80000;
}

export function createQualityState(count, opts) {
  const o = opts || {};
  return {
    count: Math.max(1, Math.floor(count)),
    maxDpr: o.mobile ? 1.25 : 1.5,
    dprScale: 1,
    activeFraction: 1,
    ema: 16.7,
    elapsed: 0,
    acc: 0,
    slow: 0,
    fast: 0,
    changed: false,
    /* When a gesture layer drives the sculpture, the governor is allowed to
       trim the drawn particle count further (40% floor, larger steps) so
       hand tracking keeps a usable frame rate. Off by default. */
    gesture: false,
    reason: 'init'
  };
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * AUTO governor. One evaluation per second after a 3 s warm-up:
 * two slow windows step DPR down first (sharpness is cheaper than geometry
 * here), then the active particle fraction; four fast windows restore.
 * Pure: the engine only applies `changed` states.
 */
export function stepQuality(state, frameMs, dt) {
  const q = state;
  const ema = q.ema + (clamp(Number.isFinite(frameMs) ? frameMs : 16.7, 0, 120) - q.ema) * 0.08;
  const acc = q.acc + clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
  if (acc < 1) {
    return { ...q, ema, acc, changed: false, reason: 'sample' };
  }

  const elapsed = q.elapsed + acc;
  let dprScale = q.dprScale;
  let activeFraction = q.activeFraction;
  let slow = q.slow;
  let fast = q.fast;
  let changed = false;
  let reason = 'hold';

  if (elapsed >= 3) {
    if (ema > 20) {
      slow += 1;
      fast = 0;
      reason = 'slow';
      if (slow >= 2) {
        slow = 0;
        if (dprScale > 0.72) {
          dprScale = Math.max(0.7, round2(dprScale - 0.1));
          changed = true;
          reason = 'dpr-down';
        } else if (q.gesture ? activeFraction > 0.41 : activeFraction > 0.56) {
          activeFraction = q.gesture
            ? Math.max(0.40, round2(activeFraction - 0.20))
            : Math.max(0.55, round2(activeFraction - 0.15));
          changed = true;
          reason = 'budget-down';
        }
      }
    } else if (ema < 13.5) {
      fast += 1;
      slow = 0;
      reason = 'fast';
      if (fast >= 4) {
        fast = 0;
        if (activeFraction < 0.995) {
          activeFraction = Math.min(1, round2(activeFraction + 0.15));
          changed = true;
          reason = 'budget-up';
        } else if (dprScale < 0.995) {
          dprScale = Math.min(1, round2(dprScale + 0.1));
          changed = true;
          reason = 'dpr-up';
        }
      }
    } else {
      slow = 0;
      fast = 0;
    }
  }

  return {
    ...q,
    ema,
    acc: 0,
    elapsed,
    dprScale,
    activeFraction,
    slow,
    fast,
    changed,
    reason
  };
}

/* Christmas stage governor. The stage is fill-rate bound (a transparent HDR
 * composite plus the polar sky), so waiting for several one-second windows at
 * 20 fps lets the opening stutter before anything changes. This ladder reacts
 * on half-second wall-clock windows: first landscape and particle budget,
 * then the multi-pass bloom, then a lower particle floor. The glow is never
 * thrown away permanently; a calm window range climbs back up. Pure. */
export const CHRISTMAS_QUALITY_TIERS = Object.freeze([
  Object.freeze({ dprScale: 1, activeFraction: 1, bloom: true }),
  Object.freeze({ dprScale: 0.9, activeFraction: 0.94, bloom: true }),
  Object.freeze({ dprScale: 0.8, activeFraction: 0.86, bloom: true }),
  Object.freeze({ dprScale: 0.7, activeFraction: 0.74, bloom: true }),
  Object.freeze({ dprScale: 0.62, activeFraction: 0.64, bloom: false }),
  Object.freeze({ dprScale: 0.54, activeFraction: 0.54, bloom: false }),
  Object.freeze({ dprScale: 0.48, activeFraction: 0.46, bloom: false })
]);

export function stepChristmasQuality(state, frameMs, dt) {
  const q = state;
  const sample = clamp(Number.isFinite(frameMs) ? frameMs : 16.7, 0, 250);
  const ema = q.ema + (sample - q.ema) * 0.15;
  const acc = (q.acc || 0) + clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
  if (acc < 0.5) {
    return { ...q, ema, acc, bloom: CHRISTMAS_QUALITY_TIERS[q.christmasLevel || 0].bloom, changed: false, reason: 'sample' };
  }
  const elapsed = (q.elapsed || 0) + acc;
  let level = q.christmasLevel || 0;
  let pressure = q.pressure || 0;
  let calm = q.calm || 0;
  let changed = false;
  let reason = 'hold';
  if (elapsed >= 1.2) {
    if (ema > 22) {
      calm = 0;
      pressure += 1;
      reason = 'slow';
      if (pressure >= 1 && level < CHRISTMAS_QUALITY_TIERS.length - 1) {
        level += 1;
        pressure = 0;
        changed = true;
        reason = 'quality-down';
      }
    } else if (ema < 18) {
      pressure = 0;
      calm += 1;
      reason = 'calm';
      if (calm >= 4 && level > 0) {
        level -= 1;
        calm = 0;
        changed = true;
        reason = 'quality-up';
      }
    } else {
      pressure = 0;
      calm = 0;
    }
  }
  const tier = CHRISTMAS_QUALITY_TIERS[level];
  const baseDpr = Number.isFinite(q.christmasBaseDpr) ? q.christmasBaseDpr : q.dprScale;
  const baseActive = Number.isFinite(q.christmasBaseActive) ? q.christmasBaseActive : q.activeFraction;
  return {
    ...q,
    ema,
    acc: 0,
    elapsed,
    christmasLevel: level,
    christmasBaseDpr: baseDpr,
    christmasBaseActive: baseActive,
    dprScale: changed ? Math.min(baseDpr, tier.dprScale) : q.dprScale,
    activeFraction: changed ? Math.min(baseActive, tier.activeFraction) : q.activeFraction,
    pressure,
    calm,
    bloom: CHRISTMAS_QUALITY_TIERS[level].bloom,
    changed,
    reason
  };
}

export function qualityLabel(state) {
  if (!state) return 'AUTO';
  const dpr = Math.round(state.dprScale * 100);
  const budget = Math.round(state.activeFraction * 100);
  return 'AUTO · DPR ' + dpr + '% · ' + budget + '%';
}

/* Deterministic draw-order permutation over particle indices (van der
   Corput / base 2). Terrain particles are laid out contour-loop by contour-
   loop, so drawing a contiguous prefix when the quality governor lowers the
   budget would erase entire later contours. Indexing the geometry with a
   low-discrepancy order turns every draw-range prefix into a stratified
   sample of the whole buffer: every contour loop keeps roughly the same
   fraction of its points at any activeFraction (down to the gesture floor
   of 40%). The particle data, geometry and allocation are untouched — only
   the draw order changes. Pure. */
export function buildStratifiedOrder(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const order = new Uint32Array(n);
  const keys = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    order[i] = i;
    let x = i + 1;
    let r = 0;
    let f = 0.5;
    while (x > 0) {
      if (x & 1) r += f;
      x >>= 1;
      f *= 0.5;
    }
    keys[i] = r;
  }
  order.sort((a, b) => keys[a] - keys[b] || a - b);
  return order;
}
