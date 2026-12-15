/* ==========================================================================
   HJ.FORM V4.9d.3 · TERRAIN FIELD — contour-driven regional terrain law
   --------------------------------------------------------------------------
   Pure math, deterministic, no DOM, no THREE, no external data files.

   Local and public control points live in separate input modules.
   · 85% contour particles sampled in arc-length order along Marching
     Squares iso-contours (24–40 layers) of the artistic height field,
   · 10% terrain body particles (ridges dense, valleys sparse, terraces and
     sub-surface strata for depth),
   · 5% weather flow particles around the periphery / upper air.
   Low tiers tilt the split further toward contours (30K 88/7/5, 80K 86/9/5)
   so the skeleton stays legible when the budget is small, without adding
   particles.
   ========================================================================== */

import { weatherForm, hash1 } from '../v4/form.js';
import { OUTLINE_ANCHOR_XZ, RIDGES, RIVER, boundary } from './terrain-input.js?v=8300';
import { normalizeWeather } from './field.js?v=8300';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);

/* ------------------------------------------------------------------- meta */

export const TERRAIN_META = Object.freeze({
  id: 'terrain-field',
  version: '4.9d.3',
  label: '原创抽象地形',
  boundary,
  relief: '程序化艺术高程，非真实 DEM / 高程数据',
  data: '无外部行政区划、高程或地图瓦片数据；全部为确定性程序化生成',
  contourAlgorithm: 'Marching Squares + 弧长重采样（原创实现，无第三方依赖）',
  contourLevels: Object.freeze([24, 40]),
  cityParams: '城市切换仅改变艺术化地形参数（旋转/平移/起伏/等高线层数），非真实地图，不对应真实地形或真实高程',
  shares: Object.freeze({ contour: 0.85, body: 0.10, flow: 0.05 }),
  tierShares: '30K 88/7/5 · 80K 86/9/5 · 150K 85/10/5（等高线/体积/流场）'
});

export const TERRAIN_SHARES = TERRAIN_META.shares;

/**
 * Contour-first share split for a particle budget. The base split is
 * 85 / 10 / 5; the 30K and 80K tiers move 3 / 1 points from the body share
 * to the contour share so low-end structure stays readable. Deterministic
 * and pure — the same count always yields the same split.
 */
export function terrainShares(count) {
  const n = Number(count);
  const boost = Number.isFinite(n) && n <= 30000 ? 0.03
    : Number.isFinite(n) && n < 150000 ? 0.01 : 0;
  return {
    contour: TERRAIN_SHARES.contour + boost,
    body: TERRAIN_SHARES.body - boost,
    flow: TERRAIN_SHARES.flow
  };
}

/* ---------------------------------------------------- stylised boundary */

function catmullRomClosed(points, subdiv) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < subdiv; s += 1) {
      const t = s / subdiv;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t
          + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
          + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t
          + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2
          + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
      });
    }
  }
  return out;
}

/** Explicit smoothed boundary, model space, closed. */
export const OUTLINE = Object.freeze(
  catmullRomClosed(OUTLINE_ANCHOR_XZ, 5).map((p) => Object.freeze({ x: p.x, z: p.z }))
);

const OUTLINE_LUT = (() => {
  const n = OUTLINE.length;
  const cum = new Float32Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const a = OUTLINE[i];
    const b = OUTLINE[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.z - a.z);
  }
  return { cum, total: cum[n], n };
})();

export const OUTLINE_LENGTH = OUTLINE_LUT.total;

/** Boundary point + tangent + normal at normalised arc parameter t in [0,1). */
export function outlinePointAt(t) {
  const n = OUTLINE_LUT.n;
  const target = (((Number.isFinite(t) ? t : 0) % 1) + 1) % 1 * OUTLINE_LUT.total;
  let lo = 0;
  let hi = n;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (OUTLINE_LUT.cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  const a = OUTLINE[lo];
  const b = OUTLINE[(lo + 1) % n];
  const segLen = Math.max(1e-6, OUTLINE_LUT.cum[lo + 1] - OUTLINE_LUT.cum[lo]);
  const k = clamp((target - OUTLINE_LUT.cum[lo]) / segLen, 0, 1);
  const tx = (b.x - a.x) / segLen;
  const tz = (b.z - a.z) / segLen;
  return {
    x: a.x + (b.x - a.x) * k,
    z: a.z + (b.z - a.z) * k,
    tx,
    tz,
    nx: -tz,
    nz: tx
  };
}

/* ------------------------------------------------------- boundary query */

function pointInPolygon(x, z, poly) {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (((a.z > z) !== (b.z > z))
      && (x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x)) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSegment(x, z, a, b) {
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const wx = x - a.x;
  const wz = z - a.z;
  const len2 = vx * vx + vz * vz;
  let t = len2 > 1e-12 ? (wx * vx + wz * vz) / len2 : 0;
  t = clamp(t, 0, 1);
  const dx = wx - vx * t;
  const dz = wz - vz * t;
  return Math.hypot(dx, dz);
}

function distToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const d = distToSegment(x, z, pts[i], pts[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

/* Signed distance field over the model box: positive inside, negative
   outside. Built once, deterministically, and bilinearly sampled so the
   elevation function stays cheap during particle sampling. */
const GRID_HALF = 1.45;
const GRID_N = 180;
let _sdf = null;

function buildSdf() {
  const n = GRID_N;
  const half = GRID_HALF;
  const cell = (2 * half) / (n - 1);
  const data = new Float32Array(n * n);
  for (let j = 0; j < n; j += 1) {
    const z = -half + j * cell;
    for (let i = 0; i < n; i += 1) {
      const x = -half + i * cell;
      let best = Infinity;
      for (let s = 0, e = OUTLINE.length; s < e; s += 1) {
        const d = distToSegment(x, z, OUTLINE[s], OUTLINE[(s + 1) % e]);
        if (d < best) best = d;
      }
      data[j * n + i] = pointInPolygon(x, z, OUTLINE) ? best : -best;
    }
  }
  return { n, half, cell, data };
}

/** Positive inside the stylised boundary, negative outside (approx.). */
export function outlineDistance(x, z) {
  if (!_sdf) _sdf = buildSdf();
  const g = _sdf;
  const fx = (x + g.half) / g.cell;
  const fz = (z + g.half) / g.cell;
  if (!(fx >= 0 && fz >= 0 && fx <= g.n - 1 && fz <= g.n - 1)) return -0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const x1 = Math.min(g.n - 1, x0 + 1);
  const z1 = Math.min(g.n - 1, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;
  const a = g.data[z0 * g.n + x0];
  const b = g.data[z0 * g.n + x1];
  const c = g.data[z1 * g.n + x0];
  const d = g.data[z1 * g.n + x1];
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
}

export function insideOutline(x, z) {
  return outlineDistance(x, z) > 0;
}

/* ------------------------------------------------------- artistic relief */

function hash2(ix, iy) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 663608941);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise2(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function smoothMax(a, b, k) {
  const m = Math.max(a, b);
  return m + k * Math.log(Math.exp((a - m) / k) + Math.exp((b - m) / k));
}

/* ------------------------------------------------------- city variants */

const NEUTRAL_VARIANT = Object.freeze({
  key: 'neutral',
  rotation: 0,
  shiftX: 0,
  shiftZ: 0,
  relief: 1,
  levelCount: 30,
  levelLow: 0.06,
  levelHighFactor: 0.94
});

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministic artistic terrain variant for a city. Unknown / empty city
 * falls back to the neutral variant. Only changes artistic parameters; it
 * does not encode real topography or real coordinates.
 */
export function terrainVariantFor(city) {
  if (!city) return NEUTRAL_VARIANT;
  let raw = '';
  if (typeof city === 'string') raw = city;
  else if (typeof city === 'object') raw = city.id || city.zh || city.name || city.en || '';
  const key = String(raw || '').trim().toLowerCase();
  if (!key) return NEUTRAL_VARIANT;
  const k = key;
  const r = (salt) => hashString(k + '|' + salt);
  return Object.freeze({
    key: 'city:' + key,
    rotation: (r('rot') * 2 - 1) * 0.55,
    shiftX: (r('sx') * 2 - 1) * 0.18,
    shiftZ: (r('sz') * 2 - 1) * 0.18,
    relief: 0.90 + r('relief') * 0.22,
    levelCount: 24 + Math.floor(r('levels') * 17),
    levelLow: 0.055 + r('low') * 0.02,
    levelHighFactor: 0.92 + r('high') * 0.05
  });
}

/**
 * Artistic elevation in [0, 1] at model-space (x, z). Returns 0 outside the
 * stylised boundary. This is NOT a real elevation model.
 */
export function terrainElevation(x, z, variant) {
  const sd = outlineDistance(x, z);
  if (sd <= 0) return 0;
  const v = variant || NEUTRAL_VARIANT;
  const cr = Math.cos(v.rotation);
  const sr = Math.sin(v.rotation);
  /* relief field sampled in a rotated / shifted frame so each city variant
     rearranges the same artistic mountain system */
  const fx = cr * x - sr * z + v.shiftX;
  const fz = sr * x + cr * z + v.shiftZ;
  const relief = v.relief;

  let h = 0.12 + 0.07 * vnoise2(fx * 1.4 + 3.1, fz * 1.4 - 1.7);

  for (let i = 0; i < RIDGES.length; i += 1) {
    const r = RIDGES[i];
    const d = distToPolyline(fx, fz, r.pts);
    const env = Math.exp(-(d * d) / (r.width * r.width));
    if (env > 0.0015) {
      const crest = 0.82 + 0.18 * vnoise2(fx * 2.1 + r.seed, fz * 2.1 - r.seed);
      h = smoothMax(h, r.height * relief * env * crest, 0.16);
    }
  }

  const rd = distToPolyline(fx, fz, RIVER.pts);
  h -= RIVER.carve * relief * Math.exp(-(rd * rd) / (RIVER.width * RIVER.width));

  /* fine relief only where there is already some mass */
  h += 0.028 * relief * (vnoise2(fx * 4.6 + 7.3, fz * 4.6 + 2.1) - 0.5) * smoothstep(0.05, 0.5, h);

  /* boundary reads as a clean, low rim so the outline stays legible */
  const edge = smoothstep(0.0, 0.17, sd);
  h *= 0.18 + 0.82 * edge;

  /* Round the summits and shoulder the high flanks: compress the upper range
     smoothly instead of clipping, so peaks read as soft crests rather than
     needles while the valleys keep their low basins. */
  const summit = smoothstep(0.45, 1.0, h);
  h -= 0.20 * summit * (h - 0.45);

  return clamp(h, 0.03, 1.0);
}

/** Height gradient and downhill unit vector at (x, z). */
export function terrainSlope(x, z, variant) {
  const eps = 0.012;
  const gx = (terrainElevation(x + eps, z, variant) - terrainElevation(x - eps, z, variant)) / (2 * eps);
  const gz = (terrainElevation(x, z + eps, variant) - terrainElevation(x, z - eps, variant)) / (2 * eps);
  const gl = Math.hypot(gx, gz);
  return {
    gx,
    gz,
    downX: gl > 1e-5 ? -gx / gl : 0,
    downZ: gl > 1e-5 ? -gz / gl : 0,
    slope: gl
  };
}

/* ----------------------------------------------------- height grid + SDF */

const HGRID_HALF = 1.35;
const HGRID_N = 200;
const _heightGrids = new Map();

function getHeightGrid(variant) {
  const v = variant || NEUTRAL_VARIANT;
  let grid = _heightGrids.get(v.key);
  if (grid) return grid;
  const n = HGRID_N;
  const half = HGRID_HALF;
  const cell = (2 * half) / (n - 1);
  const data = new Float32Array(n * n);
  let max = 0;
  for (let j = 0; j < n; j += 1) {
    const z = -half + j * cell;
    for (let i = 0; i < n; i += 1) {
      const x = -half + i * cell;
      const h = terrainElevation(x, z, v);
      data[j * n + i] = h;
      if (h > max) max = h;
    }
  }
  grid = { n, half, cell, data, max };
  if (_heightGrids.size > 12) {
    const oldest = _heightGrids.keys().next().value;
    _heightGrids.delete(oldest);
  }
  _heightGrids.set(v.key, grid);
  return grid;
}

function bilerpGrid(grid, x, z) {
  const fx = (x + grid.half) / grid.cell;
  const fz = (z + grid.half) / grid.cell;
  if (!(fx >= 0 && fz >= 0 && fx <= grid.n - 1 && fz <= grid.n - 1)) return 0;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const x1 = Math.min(grid.n - 1, x0 + 1);
  const z1 = Math.min(grid.n - 1, z0 + 1);
  const tx = fx - x0;
  const tz = fz - z0;
  const a = grid.data[z0 * grid.n + x0];
  const b = grid.data[z0 * grid.n + x1];
  const c = grid.data[z1 * grid.n + x0];
  const d = grid.data[z1 * grid.n + x1];
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
}

function gridSlopeAt(grid, x, z) {
  const e = grid.cell;
  const gx = (bilerpGrid(grid, x + e, z) - bilerpGrid(grid, x - e, z)) / (2 * e);
  const gz = (bilerpGrid(grid, x, z + e) - bilerpGrid(grid, x, z - e)) / (2 * e);
  const gl = Math.hypot(gx, gz);
  return {
    gx,
    gz,
    downX: gl > 1e-5 ? -gx / gl : 0,
    downZ: gl > 1e-5 ? -gz / gl : 0,
    slope: gl
  };
}

/* ------------------------------------------------------ contour field */

const CONTOUR_SPACING = 0.017;
const _contours = new Map();

function contourLevelsFor(grid, variant) {
  const low = Math.max(0.04, variant.levelLow || 0.06);
  const high = Math.max(low + 0.25, Math.min(0.985, grid.max * (variant.levelHighFactor || 0.94)));
  const count = clamp(Math.round(variant.levelCount || 30), 24, 40);
  const levels = [];
  for (let i = 0; i < count; i += 1) {
    levels.push(low + ((high - low) * i) / (count - 1));
  }
  return levels;
}

/* Marching Squares on the height grid. Returns closed / open chains as flat
   [x, z, x, z, ...] arrays. Ambiguous 5 / 10 cases are resolved with the
   cell-centre average. Edge ids: horizontal (even) and vertical (odd). */
function marchingSquares(grid, level) {
  const { n, half, cell, data } = grid;
  const segments = [];
  const ends = new Map();
  const edgePoint = new Map();

  const pointOf = (id) => {
    const cached = edgePoint.get(id);
    if (cached) return cached;
    const q = id >> 1;
    let p;
    if ((id & 1) === 0) {
      /* horizontal edge (i, j) — (i+1, j) */
      const i = q % (n - 1);
      const j = (q - i) / (n - 1);
      const ha = data[j * n + i];
      const hb = data[j * n + i + 1];
      const t = clamp((level - ha) / (hb - ha || 1e-9), 0, 1);
      p = [-half + (i + t) * cell, -half + j * cell];
    } else {
      /* vertical edge (i, j) — (i, j+1) */
      const i = q % n;
      const j = (q - i) / n;
      const ha = data[j * n + i];
      const hb = data[(j + 1) * n + i];
      const t = clamp((level - ha) / (hb - ha || 1e-9), 0, 1);
      p = [-half + i * cell, -half + (j + t) * cell];
    }
    edgePoint.set(id, p);
    return p;
  };

  const H = (i, j) => (j * (n - 1) + i) * 2;
  const V = (i, j) => (j * n + i) * 2 + 1;

  const addSeg = (a, b) => {
    const s = segments.length / 2;
    segments.push(a, b);
    let la = ends.get(a);
    if (!la) { la = []; ends.set(a, la); }
    la.push(s);
    let lb = ends.get(b);
    if (!lb) { lb = []; ends.set(b, lb); }
    lb.push(s);
  };

  for (let j = 0; j < n - 1; j += 1) {
    for (let i = 0; i < n - 1; i += 1) {
      const v0 = data[j * n + i];
      const v1 = data[j * n + i + 1];
      const v2 = data[(j + 1) * n + i + 1];
      const v3 = data[(j + 1) * n + i];
      let mask = 0;
      if (v0 >= level) mask |= 1;
      if (v1 >= level) mask |= 2;
      if (v2 >= level) mask |= 4;
      if (v3 >= level) mask |= 8;
      if (mask === 0 || mask === 15) continue;
      const e0 = H(i, j);
      const e1 = V(i + 1, j);
      const e2 = H(i, j + 1);
      const e3 = V(i, j);
      const center = (v0 + v1 + v2 + v3) * 0.25;
      switch (mask) {
        case 1: case 14: addSeg(e3, e0); break;
        case 2: case 13: addSeg(e0, e1); break;
        case 3: case 12: addSeg(e3, e1); break;
        case 4: case 11: addSeg(e1, e2); break;
        case 6: case 9: addSeg(e0, e2); break;
        case 7: case 8: addSeg(e3, e2); break;
        case 5:
          if (center >= level) { addSeg(e0, e1); addSeg(e2, e3); }
          else { addSeg(e3, e0); addSeg(e1, e2); }
          break;
        case 10:
          if (center >= level) { addSeg(e3, e0); addSeg(e1, e2); }
          else { addSeg(e0, e1); addSeg(e2, e3); }
          break;
        default: break;
      }
    }
  }

  const segCount = segments.length / 2;
  const used = new Uint8Array(segCount);
  const loops = [];

  const walk = (startSeg, startEnd) => {
    const pts = [];
    let seg = startSeg;
    let fromEnd = startEnd;
    while (seg !== -1 && !used[seg]) {
      used[seg] = 1;
      const eFrom = segments[seg * 2 + fromEnd];
      const eTo = segments[seg * 2 + (1 - fromEnd)];
      const pf = pointOf(eFrom);
      const pt = pointOf(eTo);
      const m = pts.length;
      if (m < 2 || Math.abs(pts[m - 2] - pf[0]) > 1e-9 || Math.abs(pts[m - 1] - pf[1]) > 1e-9) {
        pts.push(pf[0], pf[1]);
      }
      pts.push(pt[0], pt[1]);
      const list = ends.get(eTo) || [];
      let next = -1;
      let nextEnd = 0;
      for (let k = 0; k < list.length; k += 1) {
        const s2 = list[k];
        if (s2 === seg || used[s2]) continue;
        next = s2;
        nextEnd = segments[s2 * 2] === eTo ? 0 : 1;
        break;
      }
      seg = next;
      fromEnd = nextEnd;
    }
    /* drop duplicated closing point */
    const m = pts.length;
    if (m >= 4 && Math.abs(pts[0] - pts[m - 2]) < 1e-9 && Math.abs(pts[1] - pts[m - 1]) < 1e-9) {
      pts.length = m - 2;
    }
    return pts;
  };

  /* open chains first (cells cut by the grid boundary) */
  for (let s = 0; s < segCount; s += 1) {
    if (used[s]) continue;
    const a = segments[s * 2];
    const b = segments[s * 2 + 1];
    const la = (ends.get(a) || []).length;
    const lb = (ends.get(b) || []).length;
    if (la === 1) {
      const pts = walk(s, 0);
      if (pts.length >= 6) loops.push(pts);
    } else if (lb === 1) {
      const pts = walk(s, 1);
      if (pts.length >= 6) loops.push(pts);
    }
  }
  /* remaining closed loops */
  for (let s = 0; s < segCount; s += 1) {
    if (used[s]) continue;
    const pts = walk(s, 0);
    if (pts.length >= 6) loops.push(pts);
  }
  return loops;
}

/* Uniform arc-length resampling of a closed loop (flat x,z; no repeated
   closing point). Returns samples + unit tangents in particle order. */
function resampleLoop(flat, spacing) {
  const n = flat.length / 2;
  if (n < 3) return null;
  const cum = new Float32Array(n + 1);
  for (let i = 0; i < n; i += 1) {
    const a = i * 2;
    const b = ((i + 1) % n) * 2;
    cum[i + 1] = cum[i] + Math.hypot(flat[b] - flat[a], flat[b + 1] - flat[a + 1]);
  }
  const total = cum[n];
  if (!(total > 0.02)) return null;
  const count = Math.max(6, Math.round(total / spacing));
  const step = total / count;
  const samples = new Float32Array(count * 2);
  const tangents = new Float32Array(count * 2);
  let seg = 0;
  for (let k = 0; k < count; k += 1) {
    const s = k * step;
    while (seg < n - 1 && cum[seg + 1] <= s) seg += 1;
    const a = seg * 2;
    const b = ((seg + 1) % n) * 2;
    const len = Math.max(1e-9, cum[seg + 1] - cum[seg]);
    const t = clamp((s - cum[seg]) / len, 0, 1);
    samples[k * 2] = flat[a] + (flat[b] - flat[a]) * t;
    samples[k * 2 + 1] = flat[a + 1] + (flat[b + 1] - flat[a + 1]) * t;
    const tx = (flat[b] - flat[a]) / len;
    const tz = (flat[b + 1] - flat[a + 1]) / len;
    const tl = Math.hypot(tx, tz) || 1;
    tangents[k * 2] = tx / tl;
    tangents[k * 2 + 1] = tz / tl;
  }
  return { samples, tangents, count, length: total };
}

/**
 * Deterministic iso-contour field for a terrain variant:
 * { variant, levels, contours: [{level, levelIndex, length, count,
 * samples, tangents}], stats: {levels, loops} }.
 */
export function buildTerrainContours(variant) {
  const v = variant || NEUTRAL_VARIANT;
  const cached = _contours.get(v.key);
  if (cached) return cached;
  const grid = getHeightGrid(v);
  const levels = contourLevelsFor(grid, v);
  const contours = [];
  for (let li = 0; li < levels.length; li += 1) {
    const level = levels[li];
    const loops = marchingSquares(grid, level);
    for (let k = 0; k < loops.length; k += 1) {
      const rs = resampleLoop(loops[k], CONTOUR_SPACING);
      /* Tiny islands created by fine relief noise read as speckles, not
         contours. Keep only loops long enough to hold a visible line. */
      if (!rs || rs.length < 0.1) continue;
      contours.push({
        level,
        levelIndex: li,
        length: rs.length,
        count: rs.count,
        samples: rs.samples,
        tangents: rs.tangents
      });
    }
  }
  contours.sort((a, b) => (b.length - a.length) || (a.level - b.level)
    || (a.samples[0] - b.samples[0]) || (a.samples[1] - b.samples[1]));
  const out = {
    variant: v,
    levels,
    contours,
    stats: { levels: levels.length, loops: contours.length }
  };
  if (_contours.size > 12) {
    const oldest = _contours.keys().next().value;
    _contours.delete(oldest);
  }
  _contours.set(v.key, out);
  return out;
}

/* Allocate an exact integer budget across loops proportional to length
   (largest remainder, deterministic ties by loop index). */
function allocateBuckets(lengths, total) {
  const out = new Array(lengths.length).fill(0);
  let sum = 0;
  for (let i = 0; i < lengths.length; i += 1) sum += lengths[i];
  if (!(sum > 0) || total <= 0) return out;
  const fracs = [];
  let assigned = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    const raw = (total * lengths[i]) / sum;
    const base = Math.floor(raw);
    out[i] = base;
    assigned += base;
    fracs.push({ i, frac: raw - base });
  }
  fracs.sort((a, b) => (b.frac - a.frac) || (a.i - b.i));
  let rem = total - assigned;
  for (let k = 0; k < fracs.length && rem > 0; k += 1) {
    out[fracs[k].i] += 1;
    rem -= 1;
  }
  return out;
}

/* -------------------------------------------------------------- sampling */

/** Van der Corput radical inverse (same law as field.js). */
function halton(index, base) {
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

const BODY_BOUND = 1.32;
const LIGHT = (() => {
  const lx = -0.45;
  const ly = 0.72;
  const lz = 0.52;
  const len = Math.hypot(lx, ly, lz);
  return { x: lx / len, y: ly / len, z: lz / len };
})();

function shadeFromSlope(s) {
  const nx = -s.gx;
  const nz = -s.gz;
  const inv = 1 / Math.hypot(nx, 1, nz);
  const lit = (nx * LIGHT.x + LIGHT.y + nz * LIGHT.z) * inv;
  return clamp(0.30 + 0.74 * Math.max(0, lit), 0, 1);
}

/* Fallback loop (the explicit outline) used only if a variant produces no
   iso-contour at all. */
function outlineFallbackContour() {
  const flat = new Float32Array(OUTLINE.length * 2);
  for (let i = 0; i < OUTLINE.length; i += 1) {
    flat[i * 2] = OUTLINE[i].x;
    flat[i * 2 + 1] = OUTLINE[i].z;
  }
  const rs = resampleLoop(flat, CONTOUR_SPACING);
  return {
    level: 0.03,
    levelIndex: 0,
    length: rs ? rs.length : 0,
    count: rs ? rs.count : 0,
    samples: rs ? rs.samples : flat,
    tangents: rs ? rs.tangents : new Float32Array(flat.length)
  };
}

/**
 * Deterministic terrain particle attributes.
 *
 * aKind   0 contour · 1 terrain body · 2 weather flow
 * aElev   0..1 normalised elevation (flow: height band)
 * aParam  contour [level, arcT in 0..1]; body [terraceMix, elevation];
 *         flow [phase, lateral]
 * aDown   contour tangent; body downhill unit vector; flow zero
 * aShade  0..1 baked lighting factor from the artistic surface normal
 * aSeed   0..1 stable identity; aSize silhouette / weight
 */
export function sampleTerrainParticles(count, seed, variant) {
  const n = Math.max(1, Math.floor(count));
  const salt = Number.isFinite(seed) ? seed : 0;
  const v = variant || NEUTRAL_VARIANT;
  const grid = getHeightGrid(v);
  const position = new Float32Array(n * 3);
  const aKind = new Float32Array(n);
  const aElev = new Float32Array(n);
  const aParam = new Float32Array(n * 2);
  const aDown = new Float32Array(n * 2);
  const aShade = new Float32Array(n);
  const aSeed = new Float32Array(n);
  const aSize = new Float32Array(n);

  const shares = terrainShares(n);
  const contourTarget = Math.round(n * shares.contour);
  const bodyTarget = Math.round(n * shares.body);
  const flowTarget = n - contourTarget - bodyTarget;

  const stats = {
    contour: 0,
    body: 0,
    flow: 0,
    minElev: 1,
    maxElev: 0,
    rejections: 0,
    levels: 0,
    loops: 0,
    variant: v.key,
    shares
  };

  /* ---- 1. contour particles: arc-length ordered along every iso-contour */
  const contourField = buildTerrainContours(v);
  stats.levels = contourField.levels.length;
  stats.loops = contourField.contours.length;
  const loops = contourField.contours.length
    ? contourField.contours
    : [outlineFallbackContour()];
  const buckets = allocateBuckets(loops.map((l) => l.length), contourTarget);
  let index = 0;
  for (let li = 0; li < loops.length; li += 1) {
    const loop = loops[li];
    const nb = buckets[li];
    if (!nb || !loop.count) continue;
    const level = loop.level;
    for (let j = 0; j < nb; j += 1) {
      const i = index;
      index += 1;
      /* Fractional arc position with a sub-step jitter: interpolate between
         neighbouring resampled points instead of snapping to one, so every
         particle budget yields an even, continuous chain — no duplicate
         slots on short loops and no gaps on long ones. */
      const jitter = (halton(i + 1, 3) - 0.5) * 0.36;
      let pos = ((j + 0.5 + jitter) / nb) * loop.count;
      pos = ((pos % loop.count) + loop.count) % loop.count;
      const i0 = Math.floor(pos) % loop.count;
      const i1 = (i0 + 1) % loop.count;
      const mixT = pos - Math.floor(pos);
      const x0 = loop.samples[i0 * 2];
      const z0 = loop.samples[i0 * 2 + 1];
      const x1 = loop.samples[i1 * 2];
      const z1 = loop.samples[i1 * 2 + 1];
      const x = x0 + (x1 - x0) * mixT;
      const z = z0 + (z1 - z0) * mixT;
      let tx = loop.tangents[i0 * 2] * (1 - mixT) + loop.tangents[i1 * 2] * mixT;
      let tz = loop.tangents[i0 * 2 + 1] * (1 - mixT) + loop.tangents[i1 * 2 + 1] * mixT;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const shade = shadeFromSlope(gridSlopeAt(grid, x, z));
      position[i * 3] = x;
      position[i * 3 + 1] = level;
      position[i * 3 + 2] = z;
      aKind[i] = 0;
      aElev[i] = level;
      aParam[i * 2] = level;
      aParam[i * 2 + 1] = (j + 0.5) / nb;
      aDown[i * 2] = tx;
      aDown[i * 2 + 1] = tz;
      aShade[i] = shade;
      aSeed[i] = hash1(i * 1.6180339 + 13.37 + salt);
      aSize[i] = 0.88 + 0.10 * level + 0.08 * halton(i + 1, 11);
      stats.contour += 1;
      if (level < stats.minElev) stats.minElev = level;
      if (level > stats.maxElev) stats.maxElev = level;
    }
  }
  const contourEnd = index;

  /* ---- 2. terrain body: sparse volume support inside the contour field */
  let cursor = 0;
  for (let k = 0; k < bodyTarget; k += 1) {
    const i = contourEnd + k;
    const idx = i + 1;
    let x = 0;
    let z = 0;
    let h = 0;
    let placed = false;
    for (let attempt = 0; attempt < 72; attempt += 1) {
      cursor += 1;
      x = (halton(cursor + 1, 2) * 2 - 1) * BODY_BOUND;
      z = (halton(cursor + 1, 3) * 2 - 1) * BODY_BOUND;
      h = bilerpGrid(grid, x, z);
      if (h <= 0.031 || outlineDistance(x, z) <= 0.004) {
        stats.rejections += 1;
        continue;
      }
      const weight = 0.26 + 0.74 * smoothstep(0.06, 0.62, h);
      if (halton(cursor + 1, 7) > weight) {
        stats.rejections += 1;
        continue;
      }
      placed = true;
      break;
    }
    if (!placed) {
      cursor += 1;
      x = (halton(cursor + 1, 2) * 2 - 1) * 0.3;
      z = (halton(cursor + 1, 3) * 2 - 1) * 0.3;
      h = Math.max(0.03, bilerpGrid(grid, x, z));
    }
    const sl = gridSlopeAt(grid, x, z);
    const shade = shadeFromSlope(sl);
    const terrace = halton(idx, 13);
    let y = h;
    let terraceMix = 0;
    if (terrace < 0.42) {
      terraceMix = 0.36;
      const steps = 9;
      const quantized = Math.max(0.03, Math.round(h * steps) / steps);
      y = h * (1 - terraceMix) + quantized * terraceMix;
    } else if (terrace > 0.93) {
      y = h * (0.34 + 0.28 * halton(idx, 23));
    }
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    position[i * 3 + 2] = z;
    aKind[i] = 1;
    aElev[i] = h;
    aParam[i * 2] = terraceMix;
    aParam[i * 2 + 1] = h;
    aDown[i * 2] = sl.downX;
    aDown[i * 2 + 1] = sl.downZ;
    aShade[i] = shade;
    aSeed[i] = hash1(i * 1.6180339 + 13.37 + salt);
    aSize[i] = (0.52 + 0.62 * halton(idx, 11)) * (0.88 + 0.24 * h);
    stats.body += 1;
    if (h < stats.minElev) stats.minElev = h;
    if (h > stats.maxElev) stats.maxElev = h;
  }
  const bodyEnd = contourEnd + bodyTarget;

  /* ---- 3. weather flow: peripheral ribbons + upper-air streamlines */
  for (let k = 0; k < flowTarget && bodyEnd + k < n; k += 1) {
    const i = bodyEnd + k;
    const idx = i + 1;
    const phase = halton(idx, 2);
    const side = halton(idx, 4) < 0.5 ? -1 : 1;
    const peripheral = halton(idx, 6) < 0.55;
    const across = peripheral
      ? side * (1.02 + 0.88 * halton(idx, 4))
      : (halton(idx, 4) * 2 - 1) * 1.6;
    const band = peripheral
      ? 0.10 + 0.42 * halton(idx, 8)
      : 0.45 + 0.75 * halton(idx, 8);
    const sx = (halton(idx, 10) - 0.5) * 3.8;
    const sz = (halton(idx, 12) - 0.5) * 3.8;
    position[i * 3] = sx;
    position[i * 3 + 1] = band;
    position[i * 3 + 2] = sz;
    aKind[i] = 2;
    aElev[i] = band;
    aParam[i * 2] = phase;
    aParam[i * 2 + 1] = across;
    aDown[i * 2] = 0;
    aDown[i * 2 + 1] = 0;
    aShade[i] = 0.8;
    aSeed[i] = hash1(i * 1.6180339 + 13.37 + salt);
    aSize[i] = 0.42 + 0.42 * halton(idx, 21);
    stats.flow += 1;
  }

  return {
    count: n,
    position,
    aKind,
    aElev,
    aParam,
    aDown,
    aShade,
    aSeed,
    aSize,
    stats
  };
}

/* -------------------------------------------------------------- weather */

/* Base target values per weather type. These are artistic motion / tone
   presets, not meteorological claims. */
const TERRAIN_WEATHER_BASE = {
  clear: { brightness: 1.22, contrast: 0.90, gather: 0.05, descend: 0, runoff: 0,
    suspend: 0, crystal: 0.18, diffuse: 0.05, wake: 0.12, outline: 0.86,
    turbulence: 0.10, flowSpeed: 0.030, density: 0.94, pointSize: 1.00, opacity: 0.86 },
  clouds: { brightness: 0.99, contrast: 0.66, gather: 0.55, descend: 0.05, runoff: 0.08,
    suspend: 0, crystal: 0, diffuse: 0.22, wake: 0.22, outline: 0.92,
    turbulence: 0.18, flowSpeed: 0.045, density: 0.84, pointSize: 1.00, opacity: 0.84 },
  rain: { brightness: 0.92, contrast: 0.68, gather: 0.25, descend: 0.95, runoff: 1.0,
    suspend: 0, crystal: 0, diffuse: 0.16, wake: 0.32, outline: 0.96,
    turbulence: 0.26, flowSpeed: 0.100, density: 0.86, pointSize: 0.96, opacity: 0.84 },
  snow: { brightness: 1.10, contrast: 0.80, gather: 0.28, descend: 0.04, runoff: 0,
    suspend: 0.92, crystal: 1.0, diffuse: 0.12, wake: 0.20, outline: 0.92,
    turbulence: 0.22, flowSpeed: 0.040, density: 0.86, pointSize: 1.04, opacity: 0.88 },
  storm: { brightness: 1.10, contrast: 0.92, gather: 0.15, descend: 0.22, runoff: 0.40,
    suspend: 0.02, crystal: 0.05, diffuse: 0.15, wake: 1.0, outline: 1.0,
    turbulence: 0.40, flowSpeed: 0.150, density: 0.90, pointSize: 1.00, opacity: 0.86 },
  fog: { brightness: 0.90, contrast: 0.32, gather: 0.10, descend: 0, runoff: 0,
    suspend: 0.08, crystal: 0, diffuse: 0.92, wake: 0.08, outline: 1.0,
    turbulence: 0.14, flowSpeed: 0.026, density: 0.78, pointSize: 1.06, opacity: 0.80 }
};

/** Derive terrain motion / tone targets from a weather environment. */
export function deriveTerrainWeather(weather, formArg) {
  const norm = normalizeWeather(weather);
  const wx = norm.wx;
  const form = formArg || weatherForm(weather);
  /* V8.1.1: the relief sculpture is frozen. Weather is rendered by the
     dedicated weather layer; it may only add a bounded, gust-shaped contour
     ripple. Tone, density, opacity and body offsets stay at the accepted
     clear-sky V4.9d.3 baseline so rain/fog can never dim or deform the land. */
  const base = TERRAIN_WEATHER_BASE.clear;
  const windDir = Number.isFinite(weather && weather.dir) ? weather.dir : 120;
  const rad = (windDir * Math.PI) / 180;
  /* meteorological wind direction is "from"; particles travel downwind */
  const windX = -Math.sin(rad);
  const windZ = Math.cos(rad);
  const gustN = clamp((Number(norm.gust) || 0) - (Number(norm.wind) || 0), 0, 10) / 10;
  const windPower = clamp((Number(form.windN) || 0) + gustN * 0.35, 0, 1);

  return {
    clear: wx === 'clear',
    wet: wx === 'rain',
    snow: wx === 'snow',
    fog: wx === 'fog',
    storm: wx === 'storm',
    brightness: base.brightness,
    contrast: base.contrast,
    gather: base.gather,
    descend: 0,
    runoff: 0,
    suspend: 0,
    crystal: base.crystal,
    diffuse: base.diffuse,
    wake: clamp(base.wake + windPower * 0.88, 0, 1),
    outline: base.outline,
    turbulence: base.turbulence,
    flowSpeed: base.flowSpeed,
    density: base.density,
    pointSize: base.pointSize,
    opacity: base.opacity,
    accent: 0.50,
    windDirDeg: ((windDir % 360) + 360) % 360,
    windX,
    windZ
  };
}

/** Full terrain state snapshot for a weather environment. */
export function buildTerrainState(env) {
  return {
    weather: normalizeWeather(env),
    form: weatherForm(env),
    terrain: deriveTerrainWeather(env)
  };
}

/** Frame-rate independent exponential ease between terrain states. */
export function easeTerrainState(current, target, dt, lambda) {
  const step = dt == null ? 0.016 : clamp(Number(dt) || 0, 0, 0.12);
  const rate = lambda == null ? 1.8 : Math.max(0.01, Number(lambda) || 1.8);
  const t = 1 - Math.exp(-rate * step);
  const easeNum = (a, b) => a + (b - a) * t;
  const form = {};
  for (const key of Object.keys(target.form)) {
    form[key] = easeNum(current.form[key], target.form[key]);
  }
  const terrain = {};
  for (const key of Object.keys(target.terrain)) {
    const a = current.terrain[key];
    const b = target.terrain[key];
    terrain[key] = typeof b === 'number' && typeof a === 'number' ? easeNum(a, b) : b;
  }
  return { weather: target.weather, form, terrain };
}

/** Largest change between two terrain states (drives morph / stat readouts). */
export function terrainStateDelta(a, b) {
  if (!a || !b) return 1;
  let delta = 0;
  for (const key of Object.keys(b.terrain)) {
    /* windDirDeg is a readout label; the eased windX / windZ vector already
       carries the direction, so an angle wrap must not stall the morph. */
    if (key === 'windDirDeg') continue;
    const x = a.terrain[key];
    const y = b.terrain[key];
    if (typeof x === 'number' && typeof y === 'number') {
      delta = Math.max(delta, Math.abs(x - y));
    }
  }
  for (const key of Object.keys(b.form)) {
    const x = a.form[key];
    const y = b.form[key];
    if (typeof x === 'number' && typeof y === 'number') {
      delta = Math.max(delta, Math.abs(x - y) * 2);
    }
  }
  return delta;
}

export { halton, clamp01, TAU };
