/* ==========================================================================
   V4.6.6 · WEATHER FORM / LIQUID HELIX
   The sculpture must be re-sculpted by the weather, not merely recoloured.
   This module turns the live weather numbers into one continuous set of
   structural parameters, then into the three-ribbon helical shape table used
   by the geometry builder. V4.6.6 treats the ribbons as three currents of one
   body of water: each carries its own sway rate, phase and breathing weight,
   so the sheets move with and against each other instead of turning as one
   display model. Pure math, no DOM, no THREE: testable in Node.
   ========================================================================== */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;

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
  /* V4.6.6: the body reads fuller from the cover distance; still bounded so a
     storm cannot inflate it past the framing envelope. */
  const volume = 0.93 + tempN * 0.08 + humN * 0.05;
  const twist = 0.52 + windN * 0.62 + wetN * 0.10;
  /* V4.6.4: one shared helix, not three independent leaves. Wind opens the
     pitch; wet air tightens it slightly. 1.0–1.5 turns keeps the structure
     inside a 360°–540° architectural envelope. */
  const turns = clamp(1.02 + windN * 0.30 + wetN * 0.05, 1.0, 1.5);
  // rain pulls the sheets thin; humidity alone swells them, cloud adds body
  const width = 0.86 + humN * 0.10 + cloudN * 0.05 - wetN * 0.26;
  const scoop = 0.55 + cloudN * 0.20 + humN * 0.08;
  const gap = 0.52 + (1 - cloudN) * 0.18 + (1 - humN) * 0.10;
  const warp = 0.30 + windN * 0.50 + wetN * 0.12;
  const swell = 0.72 + humN * 0.18;

  /* Wind is the only thing allowed to lean the sculpture: a still day stays
     vertical. Direction becomes a real world-space shear, not a colour. */
  const leanX = -Math.sin(dirRad) * windN;
  const leanZ = -Math.cos(dirRad) * windN;

  return {
    humN, windN, wetN, cloudN,
    leanX, leanZ, volume, twist, turns, width, scoop, gap, warp, swell
  };
}

/* Three ribbons on one axis, exactly 120° apart, sharing turn count and
   height. Radii are staggered so the layers read in depth; `waist` is the
   mid-height radius and `flare` opens the two ends. Widths taper at the ends
   but never close to a point, keeping the film continuous.
   V4.6.6: wider sheets and a fuller waist close the empty centre; `tone`
   selects the depth role the fragment shader paints — 0.30 the dark
   underlying current, 1.00 the lit front current, 0.58 the thin outer veil. */
const HELIX_HEIGHT = 4.10;
const RIBBONS = [
  { r: 1.02, width: 0.68, roll: 1.02, roll0: 0.08, scoop: 0.40, ph: 0, tone: 0.30, waist: 0.93, flare: 0.24, warp: 0.90 },
  { r: 0.95, width: 0.52, roll: 1.22, roll0: -0.05, scoop: 0.34, ph: TAU / 3, tone: 1.00, waist: 0.94, flare: 0.27, warp: 0.84 },
  { r: 1.06, width: 0.44, roll: 1.34, roll0: 0.13, scoop: 0.46, ph: (TAU * 2) / 3, tone: 0.58, waist: 0.91, flare: 0.21, warp: 0.80 }
];

/* V4.6.7 · LIVING WATER
   Every current runs on one 16 s cycle, at its own integer harmonic (1 / 2 / 3)
   and its own phase. Integer harmonics mean the whole piece closes the loop
   exactly every 16 s: no drift, no snap at the seam. Amplitude is in radians of
   azimuth — large enough to read at cover distance, still far below the 120°
   that separates the sheets. */
export const MOTION_CYCLE = 16;
const MOTION = [
  { harm: 1, amp: 0.26, phase: 0.00, breath: 1.00, heave: 1.00, flow: 1 },
  { harm: 2, amp: 0.20, phase: TAU / 3, breath: 1.15, heave: 0.75, flow: -1 },
  { harm: 3, amp: 0.30, phase: (TAU * 2) / 3, breath: 0.90, heave: 1.25, flow: 1 }
];

/**
 * The autonomous motion law of one current at time t (seconds).
 * Deliberately pure so the test suite can prove the cycle closes, that the
 * three currents differ, and that nothing leaves its bounds. The vertex
 * shader implements exactly these expressions against the same uniforms.
 */
export function currentMotion(t, i, motion) {
  const M = motion || MOTION[((i % 3) + 3) % 3];
  const w = (TAU * t) / MOTION_CYCLE * M.harm + M.phase;
  return {
    /* the sheet sweeps around the shared axis, faster on one flank */
    angle: M.amp * (Math.sin(w) + 0.35 * Math.sin(2 * w + 1.10)),
    /* the whole sheet swells and settles */
    scale: 1 + 0.060 * M.breath * Math.sin(2 * w + 0.40),
    /* a shallow vertical ride, never enough to drift off the axis */
    heave: 0.055 * M.heave * Math.sin(w + 1.70),
    /* a per-height twist: the sheet wrings while it flows */
    shear: 0.085 * Math.sin(w),
    flow: M.flow,
    harm: M.harm
  };
}

/** A motion identity resolved for the live weather (used by the shaders). */
export function motionProfile(i, form) {
  const M = MOTION[i];
  const f = form || weatherForm({});
  return {
    harm: M.harm,
    amp: M.amp * (0.90 + f.windN * 0.30),
    phase: M.phase,
    breath: M.breath * (0.90 + f.humN * 0.35),
    heave: M.heave * (0.85 + f.wetN * 0.30),
    flow: M.flow
  };
}

/** Continuous form → the three-ribbon helix table consumed by the builder. */
export function sculptureShape(form) {
  const f = form || weatherForm({});
  return RIBBONS.map((L, i) => {
    const M = motionProfile(i, f);
    return {
      radius: L.r * f.volume,
      height: HELIX_HEIGHT * (0.99 + f.cloudN * 0.02 + f.wetN * 0.01),
      /* one shared pitch: every ribbon turns by the same angle over the axis */
      twist: TAU * f.turns,
      width: L.width * f.width,
      roll: L.roll * (0.72 + f.twist * 0.28),
      roll0: L.roll0 + (f.gap - 0.5) * 0.12,
      scoop: L.scoop * f.scoop * 1.15,
      phase: L.ph,
      lean: 0.70,
      warp: L.warp * f.warp,
      waist: L.waist + (f.gap - 0.5) * 0.04,
      flare: L.flare * (0.92 + f.gap * 0.16),
      seed: L.ph * 1.7 + i * 0.613,
      tone: L.tone,
      /* independent current identity, gently modulated by the live weather */
      harm: M.harm,
      amp: M.amp,
      cycPhase: M.phase,
      breath: M.breath,
      heave: M.heave,
      flow: M.flow
    };
  });
}

/* ==========================================================================
   V4.6.8 · DYNAMIC FLUID BODY
   The three currents are no longer baked sheets: each is a closed tube swept
   along a centreline that itself breathes. Below is the body law in JS — the
   vertex shader (shaders.js: centerPath) evaluates exactly these expressions,
   and the fluid tests here sample them so "it moved" means the silhouette
   changed, not that a rotation angle ticked over.
   ========================================================================== */

/* Section thickness per current, as a fraction of its half-width:
   the main stream carries volume, the vortex branch stays round, the veil is
   a film with a rounded edge rather than a cut sheet. */
const THICK_R = [0.55, 0.80, 0.10];

/* A shared pitch would read as one braid; each current carries a slight
   divergence so they weave apart and re-converge down the axis. */
const PITCH_K = [1.00, 1.13, 0.91];

export function fluidBody(form) {
  const f = form || weatherForm({});
  return sculptureShape(f).map((L, k) => ({
    radius: L.radius,
    width: L.width * 0.55,
    thick: L.width * 0.55 * THICK_R[k],
    twist: L.twist * PITCH_K[k],   // radians over the full height
    phase: L.phase,
    height: L.height,
    warp: L.warp,
    harm: L.harm,
    amp: L.amp,
    cycPhase: L.cycPhase,
    breath: L.breath,
    heave: L.heave,
    flow: L.flow,
    leanX: f.leanX * 0.55,
    leanZ: f.leanZ * 0.55,
    layer: k / 2
  }));
}

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function fluidPhase(P, t) {
  return (TAU * t) / MOTION_CYCLE * P.harm + P.cycPhase;
}

/** Centreline point at height parameter u ∈ [0,1] — mirrors shaders.js centerPath. */
export function fluidCentreline(u, P, t) {
  const cw = fluidPhase(P, t);
  const flare = Math.pow(Math.max(Math.sin(Math.PI * u), 0), 0.62);
  const env = 0.84 + 0.30 * flare;
  let rad = P.radius * env *
    (1 + 0.15 * Math.sin(TAU * 1.5 * u - cw * P.flow) +
      0.050 * Math.sin(TAU * 3 * u + cw * 2 * P.flow));
  rad *= 1 + 0.05 * P.breath * Math.sin(2 * cw + 0.40);
  const phi = P.phase + P.twist * u + P.amp * Math.sin(cw) +
    0.14 * Math.sin(TAU * u + cw * P.flow);
  return {
    x: Math.cos(phi) * rad + P.leanX * (u - 0.5) * 1.2,
    y: (u - 0.5) * P.height + P.heave * 0.055 * Math.sin(cw + 1.70) +
      0.055 * Math.sin(TAU * u + cw * P.flow),
    z: Math.sin(phi) * rad + P.leanZ * (u - 0.5) * 1.2
  };
}

/** Section half-width / half-thickness at u — mirrors the vertex section. */
export function fluidSection(u, P, t) {
  const cw = fluidPhase(P, t);
  const flare = Math.pow(Math.max(Math.sin(Math.PI * u), 0), 0.62);
  const taper = smooth(0, 0.06, u) * (1 - smooth(0.94, 1, u));
  const wob = 1 + 0.08 * P.warp * Math.sin(TAU * 2.5 * u + cw * P.flow + P.layer * 2);
  return {
    rx: P.width * (0.34 + 0.66 * flare) *
      (1 + 0.20 * Math.sin(TAU * 2 * u - cw * P.flow)) * taper * wob,
    ry: P.thick * (0.40 + 0.60 * flare) * taper * wob,
    taper
  };
}
