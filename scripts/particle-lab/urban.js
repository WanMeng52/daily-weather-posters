/* ==========================================================================
   HJ.FORM V8.4.0 · URBAN FIELD / CHANGSHA
   --------------------------------------------------------------------------
   A procedural, artistic city field inspired by Changsha's west/east contrast:
   Yuelu relief and fine contours, the Xiang River and Orange Isle as protected
   negative space, three invented crossings, then an east-bank city of twisted
   landmarks, set-back terraces, a parametric curved pavilion and courtyard
   neighbourhoods. It is not a survey or a geographic dataset, and uses no
   downloaded models or map tiles. Every particle is deterministic.

   All geometry is baked once into flat typed buffers. Height, range, density,
   wind, humidity and dissolve are vertex-shader parameters only.
   ========================================================================== */

export const URBAN_CAMERA = Object.freeze({
  yaw: 0.56,
  pitch: 0.47,
  targetY: 0.36,
  pitchMin: 0.17,
  pitchMax: 1.06,
  fitW: 6.30,
  fitH: 5.15
});

const TAU = Math.PI * 2;
const PI = Math.PI;
const BASE = 0.06;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;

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

/* -------------------------------------------------------------- weather ---
   Reuses the existing weather payload (wind km/h, relative humidity %).
   These are explicitly artistic driving signals, not meteorological physics. */
const WX_NAMES = ['clear', 'clouds', 'rain', 'snow', 'storm', 'fog'];
const WX_ACCENT = [
  [0.81, 1.00, 0.25], // clear      fluorescent yellow-green
  [0.72, 0.95, 0.44], // clouds     soft lime
  [0.42, 0.92, 0.78], // rain       wet cyan-green
  [0.78, 0.95, 0.97], // snow       icy white
  [0.98, 0.91, 0.36], // storm      electric lime-gold
  [0.66, 0.86, 0.68]  // fog        misty sage
];

export function urbanWeatherProfile(env) {
  const e = env || {};
  const wx = String(e.wx || e.weather || 'clouds').toLowerCase();
  let mode = WX_NAMES.indexOf(wx === 'cloudy' ? 'clouds' : wx);
  if (mode < 0) mode = 1;
  const wind = Number.isFinite(Number(e.wind)) && e.wind !== null && e.wind !== ''
    ? Math.max(0, Number(e.wind)) : 8;
  const humRaw = e.hum != null && e.hum !== '' ? e.hum : e.humidity;
  const hum = Number.isFinite(Number(humRaw)) && humRaw !== null && humRaw !== ''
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

/* ------------------------------------------------ invented Changsha field ---
   Coordinates: +x east, +z south, y up. The meander, relief and footprints are
   hand-authored procedural forms; no real-world coordinates are represented. */
export function riverX(z) {
  return -0.32 + 0.17 * Math.sin(z * 1.25 - 0.3) + 0.06 * Math.sin(z * 2.3 + 0.4);
}
export function riverHalf(z) {
  return 0.255 + 0.035 * Math.cos(z * 0.7 + 0.4);
}
export function eastEdge(z) {
  return riverX(z) + riverHalf(z);
}

export function mountainHeight(x, z) {
  const bank = riverX(z) - riverHalf(z);
  const inland = bank - x;
  if (inland <= 0.035) return 0;
  const mask = clamp((inland - 0.035) / 0.18, 0, 1);
  const ridgeX = -1.73 + 0.135 * Math.sin(z * 1.18 + 0.45);
  const dx = x - ridgeX;
  let h = 0.88 * Math.exp(-(dx * dx) / (2 * 0.335 * 0.335))
    * (0.73 + 0.27 * Math.cos((z + 0.2) * 1.9))
    * Math.exp(-Math.pow((z + 0.12) / 0.92, 2));
  /* two unequal shoulders make the skyline organic rather than a cone */
  h += 0.26 * Math.exp(-(((x + 1.86) / 0.27) ** 2 + ((z + 0.55) / 0.34) ** 2));
  h += 0.20 * Math.exp(-(((x + 1.55) / 0.23) ** 2 + ((z - 0.11) / 0.28) ** 2));
  h += 0.035 * Math.sin(x * 9.0 + z * 6.5) * Math.exp(-(((z + 0.1) / 0.8) ** 2))
    * Math.exp(-(dx * dx) / (2 * 0.33 * 0.33));
  /* Lowland apron on the south-west bank: the low-rise neighbourhood sits
     on flat ground beside the water while the main massif stays north-west. */
  const south = clamp((z - 0.02) / 0.42, 0, 1);
  const eastSide = clamp((x + 1.69) / 0.37, 0, 1);
  h *= 1 - 0.955 * south * eastSide;
  return Math.max(0, h * mask);
}

/** Orange Isle: an elongated, tapered green islet following the river. */
export function islandAt(z) {
  const t = (z + 0.12) / 0.82;
  if (Math.abs(t) >= 1) return null;
  const taper = Math.pow(Math.max(0, Math.cos(t * PI * 0.5)), 0.72);
  const half = 0.082 * taper;
  const center = riverX(z) + 0.013 * Math.sin(t * 2.5) + 0.007 * t;
  return { t, half, center };
}
export function islandHeight(x, z) {
  const isle = islandAt(z);
  if (!isle || isle.half < 0.002) return 0;
  const l = (x - isle.center) / isle.half;
  if (Math.abs(l) >= 1) return 0;
  const cross = Math.pow(Math.max(0, Math.cos(l * PI * 0.5)), 0.72);
  const along = Math.pow(Math.max(0, Math.cos(isle.t * PI * 0.5)), 0.56);
  return 0.02 * along + 0.068 * cross * along;
}

/* ------------------------------------------------------- counting helpers */
function allocateByWeight(weights, total) {
  const n = weights.length;
  if (!n) return [];
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  const raw = weights.map((w) => (Math.max(0, w) / sum) * total);
  const out = raw.map((v) => Math.floor(v));
  let diff = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  let k = 0;
  while (diff > 0) {
    out[order[k % n].i] += 1;
    diff -= 1;
    k += 1;
  }
  while (diff < 0) {
    let moved = false;
    for (let j = n - 1; j >= 0 && diff < 0; j--) {
      const i = order[j % n].i;
      if (out[i] > 0) {
        out[i] -= 1;
        diff += 1;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}

/* ================================================================ contour ===
   Marching squares on the analytic Yuelu relief. Segments are sampled with
   arc-length weighting so every contour has even, fine grain at all budgets. */
function marchingContours(levels) {
  const x0 = -2.29, x1 = -0.60, z0 = -1.30, z1 = 1.30;
  const nx = 78, nz = 72;
  const dx = (x1 - x0) / nx;
  const dz = (z1 - z0) / nz;
  const grid = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) {
    const z = z0 + dz * j;
    for (let i = 0; i <= nx; i++) {
      grid[j * (nx + 1) + i] = mountainHeight(x0 + dx * i, z);
    }
  }
  const segments = [];
  const edgePoint = (edge, xa, za, va, xb, zb, vb, level) => {
    const d = vb - va;
    const t = Math.abs(d) < 1e-9 ? 0.5 : clamp((level - va) / d, 0, 1);
    return { x: xa + (xb - xa) * t, z: za + (zb - za) * t };
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const xa = x0 + i * dx, xb = xa + dx;
      const za = z0 + j * dz, zb = za + dz;
      const v0 = grid[j * (nx + 1) + i];
      const v1 = grid[j * (nx + 1) + i + 1];
      const v2 = grid[(j + 1) * (nx + 1) + i + 1];
      const v3 = grid[(j + 1) * (nx + 1) + i];
      const vmin = Math.min(v0, v1, v2, v3);
      const vmax = Math.max(v0, v1, v2, v3);
      for (let li = 0; li < levels.length; li++) {
        const level = levels[li];
        if (level < vmin || level > vmax) continue;
        const code = (v0 > level ? 1 : 0) | (v1 > level ? 2 : 0)
          | (v2 > level ? 4 : 0) | (v3 > level ? 8 : 0);
        if (code === 0 || code === 15) continue;
        const e0 = () => edgePoint(0, xa, za, v0, xb, za, v1, level);
        const e1 = () => edgePoint(1, xb, za, v1, xb, zb, v2, level);
        const e2 = () => edgePoint(2, xb, zb, v2, xa, zb, v3, level);
        const e3 = () => edgePoint(3, xa, zb, v3, xa, za, v0, level);
        const pairs = [];
        if (code === 1) pairs.push([e0(), e3()]);
        else if (code === 2) pairs.push([e0(), e1()]);
        else if (code === 3) pairs.push([e3(), e1()]);
        else if (code === 4) pairs.push([e1(), e2()]);
        else if (code === 5) pairs.push([e0(), e3()], [e1(), e2()]);
        else if (code === 6) pairs.push([e0(), e2()]);
        else if (code === 7) pairs.push([e2(), e3()]);
        else if (code === 8) pairs.push([e2(), e3()]);
        else if (code === 9) pairs.push([e0(), e2()]);
        else if (code === 10) pairs.push([e0(), e1()], [e2(), e3()]);
        else if (code === 11) pairs.push([e1(), e2()]);
        else if (code === 12) pairs.push([e1(), e3()]);
        else if (code === 13) pairs.push([e0(), e1()]);
        else if (code === 14) pairs.push([e0(), e3()]);
        for (const pair of pairs) {
          const a = pair[0], b = pair[1];
          if (!Number.isFinite(a.x) || !Number.isFinite(b.x)) continue;
          if (a.x > riverX(a.z) - riverHalf(a.z) - 0.045
            || b.x > riverX(b.z) - riverHalf(b.z) - 0.045) continue;
          const len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 1e-5) continue;
          segments.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, len, level });
        }
      }
    }
  }
  return segments;
}

function emitContours(parts, n, rng, maxH) {
  const levels = [0.075, 0.155, 0.25, 0.355, 0.47, 0.59, 0.72, 0.86];
  const segs = marchingContours(levels);
  if (!segs.length) return;
  const cum = new Float64Array(segs.length);
  let total = 0;
  for (let i = 0; i < segs.length; i++) {
    total += segs[i].len;
    cum[i] = total;
  }
  const pick = (target) => {
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  for (let i = 0; i < n; i++) {
    const target = ((i + rng()) / n) * total;
    const s = segs[pick(target)];
    const prev = pick(target) > 0 ? cum[pick(target) - 1] : 0;
    const t = clamp((target - prev) / s.len, 0, 1);
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const inv = 1 / s.len;
    const nx = -dz * inv, nz = dx * inv;
    const jitter = (rng() - 0.5) * 0.006;
    const along = (rng() - 0.5) * s.len * 0.25;
    const x = mix(s.ax, s.bx, t) + nx * jitter + dx * inv * along;
    const z = mix(s.az, s.bz, t) + nz * jitter + dz * inv * along;
    parts.push({
      kind: 0, x, z, y: 0.065 + s.level * 0.62 + (rng() - 0.5) * 0.0016,
      pref: clamp(s.level / maxH, 0, 1), resp: 0, phase: 0, seed: rng(),
      size: 0.72 + rng() * 0.48, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
}

function emitTerrainBody(parts, n, rng, maxH) {
  for (let i = 0; i < n; i++) {
    let x = 0, z = 0, h = 0, tries = 0;
    do {
      x = -2.29 + rng() * 1.64;
      z = -1.30 + rng() * 2.60;
      h = mountainHeight(x, z);
      tries++;
    } while (h < 0.035 && tries < 40);
    parts.push({
      kind: 1, x, z, y: 0.065 + h * 0.62 + 0.004 + (rng() - 0.5) * 0.008,
      pref: clamp(h / maxH, 0, 1), resp: 0, phase: 0, seed: rng(),
      size: 0.66 + rng() * 0.42, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
}

/* =============================================================== water ==== */
function emitWater(parts, n, rng) {
  const nFlow = Math.round(n * 0.72);
  for (let i = 0; i < nFlow; i++) {
    const z = -1.32 + rng() * 2.64;
    const s = (rng() * 2 - 1) * 0.86;
    const rx = riverX(z), rh = riverHalf(z);
    let x = rx + s * rh;
    const isle = islandAt(z);
    if (isle && isle.half > 0.002) {
      const gap = isle.half + 0.022 + rng() * 0.085;
      if (Math.abs(x - isle.center) < gap) {
        const side = s >= 0 ? 1 : -1;
        x = isle.center + side * gap;
      }
    }
    const lat = clamp((x - rx) / rh, -0.94, 0.94);
    parts.push({
      kind: 2, x, z, y: 0.04 + (rng() - 0.5) * 0.004,
      pref: lat, resp: 0, phase: rng(), seed: rng(),
      size: 0.66 + rng() * 0.46, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
  for (let i = nFlow; i < n; i++) {
    const z = -1.32 + rng() * 2.64;
    const side = (i & 1) ? 1 : -1;
    const x = riverX(z) + side * (riverHalf(z) + 0.011 + (rng() - 0.5) * 0.012);
    parts.push({
      kind: 2, x, z, y: 0.048 + (rng() - 0.5) * 0.005,
      pref: side * (1.01 + rng() * 0.03), resp: 0, phase: rng(), seed: rng(),
      size: 0.72 + rng() * 0.42, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
}

/* ======================================================= Orange Isle ====== */
function emitIsland(parts, n, rng) {
  const nCanopy = Math.round(n * 0.55);
  const nLines = Math.round(n * 0.24);
  const nAccent = n - nCanopy - nLines;
  const zAt = (t) => -0.12 + 0.82 * t;
  for (let i = 0; i < nCanopy; i++) {
    const t = (rng() * 2 - 1) * 0.965;
    const z = zAt(t);
    const isle = islandAt(z);
    if (!isle) { i--; continue; }
    const l = (rng() * 2 - 1) * 0.94;
    const x = isle.center + l * isle.half;
    const h = islandHeight(x, z);
    parts.push({
      kind: 7, x, z, y: 0.068 + h + rng() * 0.004,
      pref: clamp(h / 0.09, 0, 1), resp: 0, phase: 0.08 + rng() * 0.38,
      seed: rng(), size: 0.70 + rng() * 0.48, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
  for (let i = 0; i < nLines; i++) {
    const mode = rng();
    const t = (rng() * 2 - 1) * 0.94;
    const z = zAt(t);
    const isle = islandAt(z);
    if (!isle || isle.half < 0.004) { i--; continue; }
    let l;
    if (mode < 0.42) l = (rng() < 0.5 ? -1 : 1) * (0.86 + rng() * 0.05);
    else if (mode < 0.70) l = (rng() - 0.5) * 0.10;
    else {
      const kt = Math.round((t * 4)) / 4;
      const kz = zAt(clamp(kt, -0.9, 0.9));
      const kisle = islandAt(kz);
      if (!kisle) { i--; continue; }
      const x = kisle.center + (rng() * 2 - 1) * 0.86 * kisle.half;
      parts.push({
        kind: 7, x, z: kz + (rng() - 0.5) * 0.006,
        y: 0.075 + islandHeight(x, kz) + 0.005,
        pref: 0.7, resp: 0, phase: 0.54 + rng() * 0.10, seed: rng(),
        size: 0.68 + rng() * 0.32, cx: 0, cz: 0, ax: 0, az: 0
      });
      continue;
    }
    const x = isle.center + l * isle.half;
    parts.push({
      kind: 7, x, z, y: 0.076 + islandHeight(x, z) + 0.004,
      pref: 0.75, resp: 0, phase: 0.56 + rng() * 0.12, seed: rng(),
      size: 0.70 + rng() * 0.38, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
  for (let i = 0; i < nAccent; i++) {
    const t = (rng() * 2 - 1) * 0.79;
    const z = zAt(t);
    const isle = islandAt(z);
    if (!isle) { i--; continue; }
    const l = (rng() * 2 - 1) * 0.68;
    const x = isle.center + l * isle.half;
    const h = islandHeight(x, z);
    parts.push({
      kind: 7, x, z, y: 0.082 + h + rng() * 0.011,
      pref: clamp(h / 0.09, 0, 1), resp: 0, phase: 0.83 + rng() * 0.15,
      seed: rng(), size: 0.66 + rng() * 0.50, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
}

/* ============================================================ architecture = */
const ANCHORS = {
  river: { x: 0.76, z: 0.04 },
  north: { x: 1.42, z: -0.70 },
  centre: { x: 1.42, z: 0.14 },
  south: { x: 1.45, z: 0.72 },
  west: { x: -1.18, z: 0.68 }
};

function addBox(out, cfg) {
  const b = Object.assign({
    type: 'box', rot: 0, twist: 0, taper: 0.94, resp: 1,
    growth: 0.12, tiers: null, spire: false
  }, cfg);
  const anchor = b.anchor;
  b.ax = anchor.x;
  b.az = anchor.z;
  out.push(b);
  return b;
}

function addParametric(out, cfg) {
  const b = Object.assign({
    type: 'parametric', rot: 0, resp: 0.84, growth: 0.11
  }, cfg);
  b.ax = b.anchor.x;
  b.az = b.anchor.z;
  out.push(b);
  return b;
}

function designCity(rng) {
  const out = [];
  /* Seven authored riverfront masses: a composed skyline, not repeating kits.
     T1 and T2 are twisting; T5 is a three-setback terraced tower. */
  addBox(out, { cx: 0.49, cz: 0.16, w: 0.18, d: 0.15, h: 1.36, rot: 0.10, twist: 1.22, taper: 0.65,
    anchor: ANCHORS.river, resp: 1.18, growth: 0.09, spire: true });
  addBox(out, { cx: 0.60, cz: -0.19, w: 0.145, d: 0.13, h: 0.97, rot: -0.12, twist: -1.02, taper: 0.73,
    anchor: ANCHORS.river, resp: 1.10, growth: 0.15 });
  addBox(out, { cx: 0.46, cz: -0.49, w: 0.17, d: 0.16, h: 0.82, rot: 0.18, twist: 0.34, taper: 0.72,
    anchor: ANCHORS.river, resp: 1.04, growth: 0.21 });
  addBox(out, { cx: 0.53, cz: -0.84, w: 0.14, d: 0.135, h: 0.62, rot: -0.22, taper: 0.63,
    anchor: ANCHORS.river, resp: 1.00, growth: 0.27 });
  addBox(out, { cx: 0.51, cz: 0.56, w: 0.19, d: 0.19, h: 0.94, rot: -0.14, taper: 0.96,
    anchor: ANCHORS.river, resp: 1.08, growth: 0.12, spire: true,
    tiers: [{ sw: 1, sd: 1, vh: 0.57 }, { sw: 0.79, sd: 0.80, vh: 0.27 }, { sw: 0.55, sd: 0.57, vh: 0.16 }] });
  addBox(out, { cx: 0.49, cz: 0.84, w: 0.18, d: 0.16, h: 0.65, rot: 0.28, twist: -0.45, taper: 0.78,
    anchor: ANCHORS.river, resp: 0.96, growth: 0.24 });
  addBox(out, { cx: 0.73, cz: 0.49, w: 0.15, d: 0.15, h: 0.56, rot: 0.35, taper: 0.80,
    anchor: ANCHORS.river, resp: 0.94, growth: 0.20 });

  const place = (block, cfg) => {
    const p = localToWorld(block, cfg.x, cfg.z);
    const reserved = cfg.reserve != null ? cfg.reserve : (rng() < block.frontierChance);
    addBox(out, {
      cx: p.x, cz: p.z, w: cfg.w, d: cfg.d, h: cfg.h, rot: block.rot,
      taper: cfg.taper != null ? cfg.taper : 0.93, resp: 0.92 + rng() * 0.16,
      growth: reserved ? 0.64 + rng() * 0.27 : 0.05 + rng() * 0.47,
      anchor: block.anchor, tiers: cfg.tiers || null, twist: cfg.twist || 0
    });
  };
  const block = (cfg) => {
    const b = Object.assign({ rot: 0, hBase: 0.34, frontierChance: 0.18, skip: 0.07 }, cfg);
    const w = b.w, d = b.d;
    localBlockBuildings.push({ b, place, rng });
  };
  const localBlockBuildings = [];
  /* Post-war courtyard/perimeter fabric in six uneven blocks. Each block has
     five intentionally different volumes around a shared open court. */
  block({ cx: 1.08, cz: -0.76, w: 0.58, d: 0.50, rot: -0.10, anchor: ANCHORS.north, hBase: 0.35, frontierChance: 0.18 });
  block({ cx: 1.71, cz: -0.83, w: 0.62, d: 0.52, rot: 0.08, anchor: ANCHORS.north, hBase: 0.39, frontierChance: 0.20, skip: 0.04 });
  block({ cx: 2.05, cz: -0.28, w: 0.27, d: 0.56, rot: -0.08, anchor: ANCHORS.north, hBase: 0.32, frontierChance: 0.24 });
  block({ cx: 1.10, cz: 0.68, w: 0.56, d: 0.50, rot: 0.10, anchor: ANCHORS.south, hBase: 0.32, frontierChance: 0.18 });
  block({ cx: 1.72, cz: 0.70, w: 0.62, d: 0.56, rot: -0.08, anchor: ANCHORS.south, hBase: 0.36, frontierChance: 0.20, skip: 0.04 });
  block({ cx: 2.04, cz: 0.28, w: 0.27, d: 0.56, rot: 0.06, anchor: ANCHORS.south, hBase: 0.30, frontierChance: 0.24 });

  for (const { b, place: pl } of localBlockBuildings) {
    const w = b.w, d = b.d, hb = b.hBase;
    const slots = [
      { x: -0.17 * w, z: -0.32 * d, w: 0.52 * w, d: 0.21 * d, h: hb * 0.96, tiers: null },
      { x: 0.24 * w, z: -0.29 * d, w: 0.30 * w, d: 0.18 * d, h: hb * 0.83, tiers: null },
      { x: -0.37 * w, z: 0.03 * d, w: 0.15 * w, d: 0.31 * d, h: hb * 1.12, tiers: [{ sw: 1, sd: 1, vh: 0.68 }, { sw: 0.76, sd: 0.82, vh: 0.32 }] },
      { x: 0.10 * w, z: 0.34 * d, w: 0.43 * w, d: 0.17 * d, h: hb * 0.88, tiers: null },
      { x: 0.36 * w, z: 0.07 * d, w: 0.15 * w, d: 0.30 * d, h: hb * 0.76, tiers: null }
    ];
    for (let si = 0; si < slots.length; si++) {
      if (si > 0 && rng() < b.skip) continue;
      const s = slots[si];
      const hv = (0.90 + rng() * 0.20) * (si === 1 && rng() < 0.24 ? 0.82 : 1);
      pl(b, {
        x: s.x + (rng() - 0.5) * 0.012, z: s.z + (rng() - 0.5) * 0.012,
        w: s.w, d: s.d, h: s.h * hv, tiers: s.tiers, taper: 0.94
      });
    }
  }

  /* Central court: an open research/culture block. Three low bars frame a
     twisting parametric shell whose ribs and strata are sampled in 3D. */
  const central = { cx: 1.20, cz: 0.12, w: 0.58, d: 0.54, rot: 0.03 };
  pl2(central, { x: -0.10 * central.w, z: -0.36 * central.d, w: 0.46 * central.w, d: 0.15 * central.d, h: 0.29, rot: central.rot, anchor: ANCHORS.centre, reserve: false });
  pl2(central, { x: 0.13 * central.w, z: 0.41 * central.d, w: 0.43 * central.w, d: 0.125 * central.d, h: 0.255, rot: central.rot, anchor: ANCHORS.centre, reserve: false });
  pl2(central, { x: -0.37 * central.w, z: 0.02, w: 0.12 * central.w, d: 0.31 * central.d, h: 0.36, rot: central.rot, anchor: ANCHORS.centre, reserve: true, tiers: [{ sw: 1, sd: 1, vh: 0.68 }, { sw: 0.78, sd: 0.8, vh: 0.32 }] });
  const pc = localToWorld(central, 0.015, 0.015);
  addParametric(out, { cx: pc.x, cz: pc.z, R: 0.143, D: 0.128, h: 0.43, rot: central.rot, anchor: ANCHORS.centre, resp: 0.86, growth: 0.10 });

  /* West bank: an intimate, low-rise, southern neighbourhood. Different scale,
     palette and grain from the east-bank towers, on the lowland apron. */
  const westRows = [
    [-1.245, 0.53, 0.15, 0.125, 0.22, -0.10], [-1.085, 0.57, 0.13, 0.15, 0.29, 0.06],
    [-1.255, 0.72, 0.125, 0.14, 0.20, 0.04], [-1.105, 0.76, 0.155, 0.125, 0.33, -0.06], [-1.24, 0.875, 0.13, 0.15, 0.25, 0.05],
    [-1.08, 0.94, 0.15, 0.13, 0.28, 0.10], [-1.22, 1.035, 0.155, 0.13, 0.20, -0.07], [-1.07, 1.10, 0.125, 0.11, 0.24, 0.03]
  ];
  for (let i = 0; i < westRows.length; i++) {
    const [cx, cz, w, d, h, rot] = westRows[i];
    addBox(out, {
      cx, cz, w, d, h, rot, taper: 0.90, anchor: ANCHORS.west,
      resp: 0.74 + rng() * 0.14, growth: 0.08 + (i / westRows.length) * 0.33,
      tiers: i === 3 ? [{ sw: 1, sd: 1, vh: 0.68 }, { sw: 0.76, sd: 0.80, vh: 0.32 }] : null
    });
  }
  return out;
}

function localToWorld(block, lx, lz) {
  const ct = Math.cos(block.rot || 0), st = Math.sin(block.rot || 0);
  return { x: block.cx + lx * ct - lz * st, z: block.cz + lx * st + lz * ct };
}

function pl2(block, cfg) {
  const p = localToWorld(block, cfg.x, cfg.z);
  /* resolved by designCity closure via this temporary stash */
  designCityStash.push(Object.assign({}, cfg, { cx: p.x, cz: p.z, rot: cfg.rot != null ? cfg.rot : block.rot }));
}
const designCityStash = [];

function emitBuilding(parts, b, pref, seed, size, overrides) {
  const o = overrides || {};
  parts.push({
    kind: o.kind || 3, x: o.x, y: o.y, z: o.z,
    pref, resp: b.resp, phase: o.phase != null ? o.phase : b.growth, seed,
    size, cx: b.cx, cz: b.cz, ax: b.ax, az: b.az
  });
}

function surfaceWeight(b) {
  if (b.type === 'parametric') {
    const rx = b.R * 0.958, rz = b.D * 0.958;
    const perim = PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz)));
    return perim * b.h;
  }
  let area = 0;
  for (const t of (b.tiers || [{ sw: 1, sd: 1, vh: 1 }])) {
    area += 2 * ((b.w * t.sw) + (b.d * t.sd)) * (b.h * t.vh);
  }
  return area;
}

function structureWeight(b) {
  if (b.type === 'parametric') return 1.5 * b.h + 0.34 * (b.R + b.D) * 4;
  let w = b.h * 4.1 + (b.w + b.d) * 1.2;
  if (b.tiers) w += b.tiers.length * 0.13 + 0.3 * b.h;
  if (b.spire) w += 0.22;
  return w;
}

function pickTier(b, rng, weights, cum) {
  const tiers = b.tiers || [{ sw: 1, sd: 1, vh: 1 }];
  if (tiers.length === 1) return { t: tiers[0], v0: 0 };
  let r = rng() * cum[cum.length - 1];
  let k = 0;
  while (k < cum.length - 1 && r > cum[k]) k++;
  let v0 = 0;
  for (let i = 0; i < k; i++) v0 += tiers[i].vh;
  return { t: tiers[k], v0 };
}

function emitBoxFacade(parts, b, n, rng) {
  const tiers = b.tiers || [{ sw: 1, sd: 1, vh: 1 }];
  const tierW = tiers.map((t) => 2 * ((b.w * t.sw) + (b.d * t.sd)) * (b.h * t.vh));
  const cum = [];
  let acc = 0;
  for (const w of tierW) { acc += w; cum.push(acc); }
  for (let i = 0; i < n; i++) {
    const { t, v0 } = pickTier(b, rng, tierW, cum);
    const tw = b.w * t.sw, td = b.d * t.sd, th = b.h * t.vh;
    const mode = rng();
    let s = rng(), a = rng() - 0.5;
    /* Faces: +z, -z, +x, -x with lengths tw, tw, td, td. */
    const fr = rng() * 2 * (tw + td);
    let face, faceLen;
    if (fr < tw) { face = 0; faceLen = tw; }
    else if (fr < 2 * tw) { face = 1; faceLen = tw; }
    else if (fr < 2 * tw + td) { face = 2; faceLen = td; }
    else { face = 3; faceLen = td; }
    if (mode < 0.55) {
      /* vertical fin / mullion threads */
      const cols = Math.max(3, Math.round(faceLen / 0.022));
      a = ((Math.floor((a + 0.5) * cols) + 0.5) / cols) - 0.5 + (rng() - 0.5) * 0.14 / cols;
    } else if (mode < 0.80) {
      /* horizontal floor strata */
      const floors = Math.max(3, Math.round(th / 0.027));
      s = (Math.floor(s * floors) + 0.5) / floors + (rng() - 0.5) * 0.14 / floors;
      s = clamp(s, 0, 1);
    }
    const tp = mix(1, b.taper, s);
    const hw = tw * 0.5 * tp, hd = td * 0.5 * tp;
    let lx, lz;
    if (face === 0) { lx = a * tw * tp; lz = hd; }
    else if (face === 1) { lx = a * tw * tp; lz = -hd; }
    else if (face === 2) { lx = hw; lz = a * td * tp; }
    else { lx = -hw; lz = a * td * tp; }
    const ang = b.rot + b.twist * s;
    const ct = Math.cos(ang), st = Math.sin(ang);
    const x = b.cx + lx * ct - lz * st;
    const z = b.cz + lx * st + lz * ct;
    const pref = clamp(v0 + s * t.vh, 0, 1);
    emitBuilding(parts, b, pref, rng(), 0.80 + rng() * 0.34, {
      kind: 3, x, z, y: BASE + pref * b.h
    });
  }
}

function emitParametricFacade(parts, b, n, rng) {
  for (let i = 0; i < n; i++) {
    const mode = rng();
    let u = rng() * TAU, v = rng();
    if (mode < 0.54) {
      const ribs = 22;
      u = ((Math.floor(u / TAU * ribs) + 0.5) / ribs) * TAU + (rng() - 0.5) * 0.035;
    } else if (mode < 0.79) {
      const floors = 12;
      v = (Math.floor(v * floors) + 0.5) / floors + (rng() - 0.5) * 0.012;
      v = clamp(v, 0, 1);
    }
    const pt = parametricSurface(b, u, v);
    emitBuilding(parts, b, v, rng(), 0.78 + rng() * 0.34, { kind: 3, x: pt.x, z: pt.z, y: pt.y });
  }
}

function parametricSurface(b, u, v) {
  const breath = Math.sin(PI * v);
  const rx = b.R * (0.78 + 0.28 * breath) * (1 - 0.08 * v * v * v);
  const rz = b.D * (0.82 + 0.24 * breath) * (1 - 0.04 * v * v * v);
  const phi = b.rot + 0.34 * Math.sin(PI * v) - 0.13 * v;
  const lx = Math.cos(u) * rx, lz = Math.sin(u) * rz;
  const ct = Math.cos(phi), st = Math.sin(phi);
  const ripple = 0.022 * Math.sin(3 * u + TAU * v + 0.6) * v * v;
  return {
    x: b.cx + lx * ct - lz * st,
    z: b.cz + lx * st + lz * ct,
    y: BASE + b.h * v + ripple
  };
}

function emitParametricStructure(parts, b, n, rng) {
  for (let i = 0; i < n; i++) {
    const mode = rng();
    if (mode < 0.56) {
      const ribs = 14;
      const k = Math.floor(rng() * ribs);
      const u = ((k + 0.5) / ribs) * TAU + (rng() - 0.5) * 0.018;
      const v = rng();
      const pt = parametricSurface(b, u, v);
      emitBuilding(parts, b, v, rng(), 0.84 + rng() * 0.30, { kind: 4, x: pt.x, y: pt.y, z: pt.z });
    } else if (mode < 0.91) {
      const rings = 10;
      const k = Math.floor(rng() * rings);
      const v = k === rings - 1 ? 1 : (k + 0.5) / rings;
      const u = rng() * TAU;
      const pt = parametricSurface(b, u, v);
      emitBuilding(parts, b, v, rng(), 0.82 + rng() * 0.32, { kind: 4, x: pt.x, y: pt.y + 0.002, z: pt.z });
    } else {
      /* flowing interior roof spiral, visually tied to the parametric shell */
      const rr = Math.sqrt(rng());
      const a = rng() * TAU * 2.4 + rr * 3.2;
      const base = parametricSurface(b, a, 1);
      const rx = b.R * 0.78, rz = b.D * 0.82;
      const phi = b.rot - 0.13;
      const ct = Math.cos(phi), st = Math.sin(phi);
      const lx = Math.cos(a) * rx * rr, lz = Math.sin(a) * rz * rr;
      const ripple = 0.022 * Math.sin(3 * a + TAU + 0.6) * (1 - rr * 0.55);
      emitBuilding(parts, b, 1, rng(), 0.82 + rng() * 0.28, {
        kind: 4, x: b.cx + lx * ct - lz * st, z: b.cz + lx * st + lz * ct,
        y: BASE + b.h + ripple + 0.009
      });
    }
  }
}

function emitTowerStructure(parts, b, n, rng) {
  const tiers = b.tiers || [{ sw: 1, sd: 1, vh: 1 }];
  const tierW = tiers.map((t) => 4 * (t.sw + t.sd) * (b.h * t.vh));
  const cum = [];
  let acc = 0;
  for (const w of tierW) { acc += w; cum.push(acc); }
  const topTier = tiers[tiers.length - 1];
  let vTop = 0;
  if (tiers.length > 1) for (let i = 0; i < tiers.length - 1; i++) vTop += tiers[i].vh;
  for (let i = 0; i < n; i++) {
    let kind = 4, v = 0, seed = rng(), u, x, z, y, size = 0.82 + rng() * 0.32;
    /* spire particles are part of the same structure budget (no extra draw) */
    if (b.spire && rng() < 0.060) {
      const t = rng();
      const pref = 1 + 0.090 * t;
      emitBuilding(parts, b, pref, seed, 0.80 + rng() * 0.34, {
        kind: 4, x: b.cx, z: b.cz, y: BASE + pref * b.h
      });
      continue;
    }
    const { t, v0 } = pickTier(b, rng, tierW, cum);
    const tw = b.w * t.sw, td = b.d * t.sd;
    const mode = rng();
    if (mode < 0.62) {
      /* exposed corner edges follow twist and taper */
      const s = rng();
      const corners = [ [-1, -1], [1, -1], [1, 1], [-1, 1] ];
      const c = corners[Math.floor(rng() * 4) % 4];
      const tp = mix(1, b.taper, s);
      const lx = c[0] * tw * 0.5 * tp, lz = c[1] * td * 0.5 * tp;
      const ang = b.rot + b.twist * s;
      const ct = Math.cos(ang), st = Math.sin(ang);
      x = b.cx + lx * ct - lz * st;
      z = b.cz + lx * st + lz * ct;
      v = clamp(v0 + s * t.vh, 0, 1);
      y = BASE + v * b.h;
    } else if (mode < 0.935) {
      /* luminous crown / terrace ring at the top of each tier */
      const s = 1;
      const fr = rng() * 2 * (tw + td);
      const a = rng() - 0.5;
      const tp = b.taper;
      let lx, lz;
      if (fr < tw) { lx = a * tw * tp; lz = td * 0.5 * tp; }
      else if (fr < 2 * tw) { lx = a * tw * tp; lz = -td * 0.5 * tp; }
      else if (fr < 2 * tw + td) { lx = tw * 0.5 * tp; lz = a * td * tp; }
      else { lx = -tw * 0.5 * tp; lz = a * td * tp; }
      const ang = b.rot + b.twist;
      const ct = Math.cos(ang), st = Math.sin(ang);
      x = b.cx + lx * ct - lz * st;
      z = b.cz + lx * st + lz * ct;
      v = clamp(v0 + t.vh, 0, 1);
      y = BASE + v * b.h + 0.0015;
    } else {
      /* roof ribs / thin crosslets inside the top plane of this tier */
      const s = 1;
      const tp = b.taper;
      const la = (rng() - 0.5) * tw * tp;
      const lb = (rng() - 0.5) * td * tp;
      const diag = rng() < 0.5;
      const lx = diag ? la : lb * Math.sign(la || 1);
      const lz = diag ? lb : la;
      const ang = b.rot + b.twist;
      const ct = Math.cos(ang), st = Math.sin(ang);
      x = b.cx + lx * ct - lz * st;
      z = b.cz + lx * st + lz * ct;
      v = clamp(v0 + t.vh, 0, 1);
      y = BASE + v * b.h + 0.002;
    }
    emitBuilding(parts, b, v, seed, size, { kind, x, y, z });
  }
}

function emitArchitecture(parts, nFacade, nStructure, rng) {
  const buildings = designCity(rng);
  /* Add the three authored court bars collected during designCity. */
  for (const s of designCityStash) {
    addBox(buildings, Object.assign({ taper: 0.93, resp: 0.92 + rng() * 0.12,
      growth: s.reserve ? 0.68 + rng() * 0.18 : 0.12 + rng() * 0.30, tiers: s.tiers || null }, s));
  }
  designCityStash.length = 0;
  const weightsF = buildings.map(surfaceWeight);
  const countsF = allocateByWeight(weightsF, nFacade);
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!countsF[i]) continue;
    if (b.type === 'parametric') emitParametricFacade(parts, b, countsF[i], rng);
    else emitBoxFacade(parts, b, countsF[i], rng);
  }
  const weightsS = buildings.map(structureWeight);
  const countsS = allocateByWeight(weightsS, nStructure);
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!countsS[i]) continue;
    if (b.type === 'parametric') emitParametricStructure(parts, b, countsS[i], rng);
    else emitTowerStructure(parts, b, countsS[i], rng);
  }
}

/* ============================================================== network ==== */
function emitCurve(parts, n, fn, opts, rng) {
  if (n <= 0) return;
  const M = 56;
  const pts = [];
  const cum = new Float64Array(M + 1);
  let prev = fn(0);
  pts.push(prev);
  let total = 0;
  for (let k = 1; k <= M; k++) {
    const p = fn(k / M);
    total += Math.hypot(p.x - prev.x, p.z - prev.z, (p.y || 0) - (prev.y || 0));
    cum[k] = total;
    pts.push(p);
    prev = p;
  }
  const width = opts.width != null ? opts.width : 0.010;
  const yJitter = opts.yJitter != null ? opts.yJitter : 0.003;
  const intensity = opts.intensity != null ? opts.intensity : 1;
  for (let i = 0; i < n; i++) {
    const target = ((i + rng()) / n) * total;
    let lo = 1, hi = M;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const k = lo;
    const a = pts[k - 1], b = pts[k];
    const seg = Math.max(1e-7, cum[k] - cum[k - 1]);
    const t = clamp((target - cum[k - 1]) / seg, 0, 1);
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.max(1e-7, Math.hypot(dx, dz));
    const nx = -dz / len, nz = dx / len;
    const j = (rng() - 0.5) * width;
    const tt = (k - 1 + t) / M;
    parts.push({
      kind: 5,
      x: mix(a.x, b.x, t) + nx * j,
      z: mix(a.z, b.z, t) + nz * j,
      y: mix(a.y || 0.06, b.y || 0.06, t) + (rng() - 0.5) * yJitter,
      pref: tt, resp: 0, phase: intensity * (0.84 + rng() * 0.16), seed: rng(),
      size: 0.72 + rng() * 0.34, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
}

function emitNetwork(parts, n, rng) {
  const shares = [0.16, 0.10, 0.18, 0.08, 0.16, 0.10, 0.09, 0.13];
  const counts = allocateByWeight(shares, n);
  const bankLine = (side, offset) => (t) => {
    const z = -1.28 + 2.56 * t;
    return { x: riverX(z) + side * (riverHalf(z) + offset), z, y: 0.059 + 0.004 * Math.sin(z * 6.0) };
  };
  emitCurve(parts, counts[0], bankLine(1, 0.082), { width: 0.008, intensity: 0.86 }, rng);
  emitCurve(parts, counts[1], bankLine(-1, 0.080), { width: 0.007, intensity: 0.70 }, rng);
  const spineFn = (dz, lift) => (t) => {
    const xa = eastEdge(-0.30) + 0.075;
    const x = xa + (2.27 - xa) * t;
    const z = -0.30 + 0.052 * Math.sin((x - 0.2) * 2.65) + 0.014 * Math.sin(x * 6.5 + 0.4) + dz;
    return { x, z, y: 0.064 + lift * Math.pow(Math.sin(PI * t), 1.25) };
  };
  emitCurve(parts, counts[2], spineFn(0, 0.105), { width: 0.013, intensity: 1.0 }, rng);
  emitCurve(parts, counts[3], spineFn(0.026, 0.096), { width: 0.009, intensity: 0.82 }, rng);
  emitCurve(parts, counts[4], (t) => {
    const z = -1.27 + 2.54 * t;
    const x = 1.58 + 0.085 * Math.sin((z + 0.15) * 1.9);
    return { x, z, y: 0.066 + 0.074 * Math.pow(Math.sin(PI * t), 1.20) };
  }, { width: 0.012, intensity: 0.96 }, rng);
  emitCurve(parts, counts[5], (t) => {
    const xa = eastEdge(0.72) + 0.072;
    const x = xa + (2.27 - xa) * t;
    const z = 0.985 + 0.042 * Math.sin((x - 0.1) * 2.2) + 0.009 * Math.sin(x * 6.1);
    return { x, z, y: 0.061 + 0.020 * Math.sin(PI * t) };
  }, { width: 0.010, intensity: 0.78 }, rng);
  emitCurve(parts, counts[6], (t) => {
    const xa = eastEdge(-1.06) + 0.075;
    const x = xa + (2.27 - xa) * t;
    const z = -1.075 + 0.036 * Math.sin((x - 0.1) * 2.5) + 0.008 * Math.sin(x * 5.8 + 0.2);
    return { x, z, y: 0.061 + 0.014 * Math.sin(PI * t) };
  }, { width: 0.010, intensity: 0.72 }, rng);
  const block = { cx: 1.20, cz: 0.12, rot: 0.03 };
  const pc = localToWorld(block, 0.015, 0.015);
  emitCurve(parts, counts[7], (t) => {
    const a = t * TAU;
    return { x: pc.x + Math.cos(a) * 0.222, z: pc.z + Math.sin(a) * 0.202, y: 0.061 + 0.004 * Math.sin(a * 3.0) };
  }, { width: 0.010, intensity: 0.94 }, rng);
}

/* =============================================================== bridges === */
function emitBridge(parts, n, spec, rng) {
  const { xW, xE, z0, hw, deckY, deckArch, kind, pylonH, pylonPos, archH, archPow } = spec;
  const L = xE - xW;
  const deckAt = (x) => {
    const t = clamp((x - xW) / L, 0, 1);
    return deckY + deckArch * Math.sin(PI * t);
  };
  const add = (x, y, z, pref, size, seed) => {
    parts.push({ kind: 6, x, y, z, pref, resp: 0, phase: 0, seed, size, cx: 0, cz: 0, ax: 0, az: 0 });
  };
  const nDeck = Math.round(n * 0.32);
  for (let i = 0; i < nDeck; i++) {
    const x = xW + rng() * L;
    const edge = rng();
    let z = z0, pref = 0.30 + rng() * 0.10;
    if (edge < 0.38) { z = z0 + hw; pref += 0.05; }
    else if (edge < 0.76) { z = z0 - hw; pref += 0.05; }
    else { z += (rng() - 0.5) * 0.006; }
    add(x, deckAt(x) + 0.004 + (rng() - 0.5) * 0.003, z + (rng() - 0.5) * 0.004, pref, 0.76 + rng() * 0.34, rng());
  }
  if (kind === 'cable') {
    const nMast = Math.round(n * 0.22);
    for (let i = 0; i < nMast; i++) {
      const tower = rng() < 0.5 ? 0 : 1;
      const xT = xW + L * pylonPos[tower];
      const leg = rng() < 0.5 ? 1 : -1;
      const r = rng() * 0.98 + 0.02;
      const zSpread = hw * 1.15 * (1 - r) + hw * 0.12 * r;
      const y = deckAt(xT) + r * pylonH;
      add(xT + (rng() - 0.5) * 0.006, y, z0 + leg * zSpread, 0.70 + r * 0.10, 0.82 + rng() * 0.36, rng());
    }
    /* top portal beams */
    const nBeam = Math.max(8, Math.round(n * 0.018));
    for (let i = 0; i < nBeam; i++) {
      const tower = rng() < 0.5 ? 0 : 1;
      const xT = xW + L * pylonPos[tower];
      const r = rng();
      add(xT, deckAt(xT) + pylonH * (0.985 + (rng() - 0.5) * 0.005),
        z0 + mix(-hw * 0.12, hw * 0.12, r), 0.92, 0.86 + rng() * 0.34, rng());
    }
    const nCable = n - nDeck - nMast - nBeam;
    for (let i = 0; i < nCable; i++) {
      const tower = rng() < 0.5 ? 0 : 1;
      const xT = xW + L * pylonPos[tower];
      const side = rng() < 0.5 ? -1 : 1;
      const reach = side < 0 ? xT - xW : xE - xT;
      const dist = reach * (0.06 + rng() * 0.88);
      const xa = xT + side * dist;
      const topY = deckAt(xT) + pylonH * (0.965 - 0.07 * (dist / Math.max(0.01, reach)));
      const s = rng();
      const x = mix(xT, xa, s);
      const y = mix(topY, deckAt(xa) + 0.007, s) - 0.010 * Math.sin(PI * s) * (dist / Math.max(0.01, reach));
      const z = z0 + (rng() - 0.5) * hw * 0.28;
      add(x, y, z, 0.93 + rng() * 0.06, 0.78 + rng() * 0.34, rng());
    }
  } else {
    const nArch = Math.round(n * 0.40);
    for (let i = 0; i < nArch; i++) {
      const t = rng();
      const x = xW + t * L;
      const rib = rng() < 0.5 ? 1 : -1;
      const rise = archH * Math.pow(Math.max(0, Math.sin(PI * t)), archPow || 1.25);
      add(x + (rng() - 0.5) * 0.005, deckAt(x) + rise + (rng() - 0.5) * 0.004,
        z0 + rib * hw * (0.97 + rng() * 0.06), 0.86 + rng() * 0.09, 0.80 + rng() * 0.34, rng());
    }
    const nHang = Math.round(n * 0.20);
    for (let i = 0; i < nHang; i++) {
      const k = 1 + Math.floor(rng() * 13);
      const t = k / 14;
      const x = xW + t * L;
      const rib = rng() < 0.5 ? 1 : -1;
      const rise = archH * Math.pow(Math.max(0, Math.sin(PI * t)), archPow || 1.25);
      const r = rng();
      add(x, deckAt(x) + 0.006 + rise * r, z0 + rib * hw, 0.69 + r * 0.11, 0.72 + rng() * 0.28, rng());
    }
    const nTie = n - nDeck - nArch - nHang;
    for (let i = 0; i < nTie; i++) {
      const k = 1 + Math.floor(rng() * 10);
      const t = k / 11;
      const x = xW + t * L;
      const rise = archH * Math.pow(Math.max(0, Math.sin(PI * t)), archPow || 1.25);
      const r = rng();
      add(x + (rng() - 0.5) * 0.005, deckAt(x) + rise * (0.65 + 0.35 * r),
        z0 + mix(-hw, hw, rng()), 0.86 + rng() * 0.10, 0.78 + rng() * 0.30, rng());
    }
  }
}

function emitBridges(parts, n, rng) {
  const specs = [];
  const spec = (z0, type, deckY, deckArch, extras) => {
    const cx = riverX(z0), rh = riverHalf(z0);
    specs.push(Object.assign({
      z0, kind: type, xW: cx - rh - 0.072, xE: cx + rh + 0.086,
      hw: 0.033, deckY, deckArch
    }, extras));
  };
  spec(-0.84, 'cable', 0.32, 0.018, { pylonH: 0.56, pylonPos: [0.16, 0.84] });
  spec(0.02, 'arch', 0.32, 0.055, { archH: 0.245, archPow: 1.27 });
  spec(0.92, 'cable', 0.31, 0.022, { pylonH: 0.34, pylonPos: [0.20, 0.80] });
  const lengths = specs.map((s) => Math.sqrt((s.xE - s.xW) ** 2 + 0.04) * (s.kind === 'arch' ? 1.05 : 1.0));
  const counts = allocateByWeight(lengths, n);
  for (let i = 0; i < specs.length; i++) emitBridge(parts, counts[i], specs[i], rng);
}

/* ============================================================ public API === */
export function sampleUrbanParticles(count) {
  const requested = Math.max(3000, Math.floor(Number(count) || 80000));
  const rng = prng(0x8400C5A + requested);
  /* Fixed layer shares, adjusted by largest remainder to hit the tier exactly. */
  const fractions = [0.185, 0.040, 0.115, 0.400, 0.100, 0.040, 0.045, 0.075];
  const layerCounts = fractions.map((f) => Math.floor(requested * f));
  let remainder = requested - layerCounts.reduce((a, b) => a + b, 0);
  for (let k = 0; remainder > 0; k = (k + 1) % fractions.length) {
    layerCounts[k] += 1;
    remainder -= 1;
  }
  const parts = [];
  const maxH = 1.0;
  emitContours(parts, layerCounts[0], rng, maxH);
  emitTerrainBody(parts, layerCounts[1], rng, maxH);
  emitWater(parts, layerCounts[2], rng);
  emitArchitecture(parts, layerCounts[3], layerCounts[4], rng);
  emitNetwork(parts, layerCounts[5], rng);
  emitBridges(parts, layerCounts[6], rng);
  emitIsland(parts, layerCounts[7], rng);
  while (parts.length < requested) {
    const p = parts[parts.length % layerCounts[0]];
    parts.push({
      kind: 0, x: p.x + (rng() - 0.5) * 0.006, z: p.z + (rng() - 0.5) * 0.006,
      y: p.y + (rng() - 0.5) * 0.004, pref: p.pref, resp: 0, phase: 0, seed: rng(),
      size: 0.70 + rng() * 0.32, cx: 0, cz: 0, ax: 0, az: 0
    });
  }
  const n = requested;
  const position = new Float32Array(n * 3);
  const aKind = new Float32Array(n);
  const aMorph = new Float32Array(n * 4);
  const aCenter = new Float32Array(n * 2);
  const aAnchor = new Float32Array(n * 2);
  const aSize = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = parts[i];
    position[i * 3] = p.x;
    position[i * 3 + 1] = p.y;
    position[i * 3 + 2] = p.z;
    aKind[i] = p.kind;
    aMorph[i * 4] = p.pref;
    aMorph[i * 4 + 1] = p.resp;
    aMorph[i * 4 + 2] = p.phase;
    aMorph[i * 4 + 3] = p.seed;
    aCenter[i * 2] = p.cx || 0;
    aCenter[i * 2 + 1] = p.cz || 0;
    aAnchor[i * 2] = p.ax || 0;
    aAnchor[i * 2 + 1] = p.az || 0;
    aSize[i] = p.size;
  }
  return { count: n, position, aKind, aMorph, aCenter, aAnchor, aSize };
}

/** Small deterministic diagnostic summary used by local sanity checks. */
export function urbanLayerSummary(count = 80000) {
  const d = sampleUrbanParticles(count);
  const layers = new Array(8).fill(0);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let minShoreMargin = Infinity;
  for (let i = 0; i < d.count; i++) {
    const k = Math.round(d.aKind[i]);
    layers[k] += 1;
    const x = d.position[i * 3], y = d.position[i * 3 + 1], z = d.position[i * 3 + 2];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (k === 3 || k === 4) {
      const ax = d.aAnchor[i * 2];
      const margin = ax > 0
        ? x - (riverX(z) + riverHalf(z))
        : (riverX(z) - riverHalf(z)) - x;
      minShoreMargin = Math.min(minShoreMargin, margin);
    }
  }
  return { count: d.count, layers, minX, maxX, minY, maxY, minShoreMargin };
}
