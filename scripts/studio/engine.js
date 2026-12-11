/**
 * HJ-POSTER STUDIO · generative engine
 *
 * Pure, deterministic, dependency-free. Runs in the browser and in Node tests.
 * No DOM, no network, no timers, no Math.random: the only source of variation
 * is the numeric seed + the parameter object, so identical inputs reproduce
 * identical geometry.
 *
 * Coordinate space: art units where height = 1 and width = aspect (w / h).
 * Renderers multiply by the pixel height, so one scene stays sharp at any
 * export resolution and any device pixel ratio.
 *
 * Stroke width (`path.width`) is NOT in art units: it is expressed in pixels
 * at a 1000 px reference height (all builders stay within 0.5–2). Renderers
 * convert it with render.js `strokeWidthFor()`, so preview, PNG and SVG share
 * one optical weight instead of scaling strokes by the full canvas height.
 */

export const DEFAULT_SEED = 20261211;

/** Hard complexity ceilings, enforced in buildScene(). */
// Complexity ceilings. These are safety valves, not design limits: every
// shipped preset and the extreme parameter corners (density 100, complexity 10,
// 16:9) fit below them, so no contour level is silently dropped. If a future
// algorithm needs more, raise the cap instead of breaking out mid-scene.
export const MAX_PATHS = 2400;
export const MAX_POINTS = 180000;

export const ALGO_ORDER = ['flow', 'topo', 'modular'];

export const PARAM_DEFS = [
  { key: 'density', zh: '密度', en: 'DENSITY', min: 10, max: 100, step: 1, unit: '' },
  { key: 'amplitude', zh: '振幅', en: 'AMPLITUDE', min: 0, max: 100, step: 1, unit: '' },
  { key: 'scale', zh: '尺度', en: 'SCALE', min: 10, max: 100, step: 1, unit: '' },
  { key: 'rotation', zh: '旋转', en: 'ROTATION', min: 0, max: 360, step: 1, unit: '°' },
  { key: 'complexity', zh: '复杂度', en: 'COMPLEXITY', min: 1, max: 10, step: 1, unit: '' }
];

export const COLOR_DEFS = [
  { key: 'bg', zh: '背景', en: 'BACKGROUND' },
  { key: 'ink', zh: '主体', en: 'INK' },
  { key: 'accent', zh: '强调', en: 'ACCENT' }
];

export const SIZE_OPTIONS = [
  { id: 'square', label: '1:1', zh: '方形', w: 1600, h: 1600 },
  { id: 'portrait', label: '4:5', zh: '竖版', w: 1440, h: 1800 },
  { id: 'wide', label: '16:9', zh: '横幅', w: 1920, h: 1080 }
];

/** Curated palettes used only by the "randomise" action (UI-side randomness). */
const RANDOM_PALETTES = [
  { bg: '#08090a', ink: '#f5f5f5', accent: '#ccff00' },
  { bg: '#0a0806', ink: '#f4efe6', accent: '#ff4d2e' },
  { bg: '#05070a', ink: '#e6eef5', accent: '#4adeff' },
  { bg: '#0b0710', ink: '#f0eaf5', accent: '#b98cff' },
  { bg: '#0a0a0a', ink: '#f2f2f2', accent: '#ff2b2b' }
];

const BRAND_COLORS = { bg: '#08090a', ink: '#f5f5f5', accent: '#ccff00' };

export const ALGORITHMS = {
  flow: {
    id: 'flow',
    index: 1,
    nameZh: '流场',
    nameEn: 'FLOW FIELD',
    description: '连续流场中的粒子轨迹',
    defaults: {
      params: { density: 58, amplitude: 42, scale: 52, rotation: 0, complexity: 5 },
      colors: { ...BRAND_COLORS }
    },
    presets: [
      {
        id: 'flow-silk',
        nameZh: '丝绸',
        nameEn: 'SILK',
        params: { density: 80, amplitude: 20, scale: 64, rotation: 0, complexity: 7 },
        colors: { bg: '#08090a', ink: '#ecece6', accent: '#ccff00' }
      },
      {
        id: 'flow-turbulence',
        nameZh: '湍流',
        nameEn: 'TURBULENCE',
        params: { density: 46, amplitude: 88, scale: 34, rotation: 24, complexity: 9 },
        colors: { bg: '#0a0908', ink: '#dcdfe0', accent: '#ff5c39' }
      },
      {
        id: 'flow-orbit',
        nameZh: '轨道',
        nameEn: 'ORBIT',
        params: { density: 34, amplitude: 62, scale: 88, rotation: 145, complexity: 4 },
        colors: { bg: '#0b0c0e', ink: '#f5f5f5', accent: '#7df9ff' }
      }
    ]
  },
  topo: {
    id: 'topo',
    index: 2,
    nameZh: '地形',
    nameEn: 'TOPOGRAPHY',
    description: '参数化地形的等值线',
    defaults: {
      params: { density: 52, amplitude: 48, scale: 45, rotation: 0, complexity: 5 },
      colors: { ...BRAND_COLORS }
    },
    presets: [
      {
        id: 'topo-ridge',
        nameZh: '山脊',
        nameEn: 'RIDGE',
        params: { density: 72, amplitude: 72, scale: 52, rotation: 0, complexity: 6 },
        colors: { bg: '#08090a', ink: '#ededE7', accent: '#ccff00' }
      },
      {
        id: 'topo-caldera',
        nameZh: '火山口',
        nameEn: 'CALDERA',
        params: { density: 38, amplitude: 30, scale: 28, rotation: 0, complexity: 4 },
        colors: { bg: '#0a0b0c', ink: '#c9ced2', accent: '#ff6b3d' }
      },
      {
        id: 'topo-meridian',
        nameZh: '子午线',
        nameEn: 'MERIDIAN',
        params: { density: 60, amplitude: 58, scale: 78, rotation: 90, complexity: 7 },
        colors: { bg: '#0d0e10', ink: '#f5f5f5', accent: '#5b8cff' }
      }
    ]
  },
  modular: {
    id: 'modular',
    index: 3,
    nameZh: '模块几何',
    nameEn: 'MODULAR GEOMETRY',
    description: '网格上的模块化构成',
    defaults: {
      params: { density: 42, amplitude: 18, scale: 62, rotation: 0, complexity: 5 },
      colors: { ...BRAND_COLORS }
    },
    presets: [
      {
        id: 'modular-grid',
        nameZh: '瑞士网格',
        nameEn: 'SWISS GRID',
        params: { density: 28, amplitude: 0, scale: 58, rotation: 0, complexity: 3 },
        colors: { bg: '#08090a', ink: '#f5f5f5', accent: '#ccff00' }
      },
      {
        id: 'modular-supergraph',
        nameZh: '超级图形',
        nameEn: 'SUPERGRAPH',
        params: { density: 64, amplitude: 34, scale: 72, rotation: 15, complexity: 8 },
        colors: { bg: '#0a0908', ink: '#f2ede4', accent: '#ff4d2e' }
      },
      {
        id: 'modular-monolith',
        nameZh: '单色碑',
        nameEn: 'MONOLITH',
        params: { density: 48, amplitude: 10, scale: 84, rotation: 0, complexity: 5 },
        colors: { bg: '#101112', ink: '#e8e8e3', accent: '#ccff00' }
      }
    ]
  }
};

/* -------------------------------------------------------------------------- */
/* Deterministic primitives                                                    */
/* -------------------------------------------------------------------------- */

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Hash a string to a 32-bit unsigned integer (FNV-1a). */
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** mulberry32: small, fast, fully deterministic PRNG. */
export function createRng(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSeed(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SEED;
  return Math.abs(Math.trunc(n)) % 1000000000;
}

export function normalizeHex(value, fallback = '#ffffff') {
  if (typeof value !== 'string') return fallback;
  let h = value.trim().toLowerCase();
  if (h.charAt(0) !== '#') h = '#' + h;
  if (/^#[0-9a-f]{3}$/.test(h)) {
    h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  }
  return /^#[0-9a-f]{6}$/.test(h) ? h : fallback;
}

function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const v00 = hash2(xi, yi, seed);
  const v10 = hash2(xi + 1, yi, seed);
  const v01 = hash2(xi, yi + 1, seed);
  const v11 = hash2(xi + 1, yi + 1, seed);
  const u = smoothstep(xf);
  const v = smoothstep(yf);
  const top = v00 * (1 - u) + v10 * u;
  const bottom = v01 * (1 - u) + v11 * u;
  return top * (1 - v) + bottom * v;
}

function fbm(x, y, seed, octaves) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * freq, y * freq, (seed + o * 1013) >>> 0);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / norm;
}

/* -------------------------------------------------------------------------- */
/* Scene assembly                                                              */
/* -------------------------------------------------------------------------- */

export function sizeById(id) {
  return SIZE_OPTIONS.find((s) => s.id === id) || SIZE_OPTIONS[0];
}

export function defaultsFor(algoId) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  return {
    params: { ...algo.defaults.params },
    colors: { ...algo.defaults.colors }
  };
}

export function normalizeParams(algoId, raw) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  const base = algo.defaults.params;
  const source = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const def of PARAM_DEFS) {
    const candidate = Number(source[def.key]);
    const value = Number.isFinite(candidate) ? candidate : base[def.key];
    const rounded = Math.round(value / def.step) * def.step;
    out[def.key] = clamp(rounded, def.min, def.max);
  }
  return out;
}

export function normalizeColors(raw, algoId) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  const base = algo.defaults.colors;
  const source = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const def of COLOR_DEFS) {
    out[def.key] = normalizeHex(source[def.key], base[def.key]);
  }
  return out;
}

/** Resolve an algorithm preset against its defaults (never mutates input). */
export function resolvePreset(algoId, presetId) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  const preset = (algo.presets || []).find((p) => p.id === presetId);
  if (!preset) return null;
  return {
    id: preset.id,
    nameZh: preset.nameZh,
    nameEn: preset.nameEn,
    params: normalizeParams(algoId, { ...algo.defaults.params, ...preset.params }),
    colors: normalizeColors({ ...algo.defaults.colors, ...preset.colors }, algoId)
  };
}

export function presetList(algoId) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  return (algo.presets || []).map((p) => resolvePreset(algo.id, p.id)).filter(Boolean);
}

export function buildScene(options = {}) {
  const algo = ALGORITHMS[options.algoId] || ALGORITHMS.flow;
  const params = normalizeParams(algo.id, options.params);
  const colors = normalizeColors(options.colors, algo.id);
  const seed = normalizeSeed(options.seed);
  const size = sizeById(options.sizeId);
  const aspect = size.w / size.h;

  const built = buildGeometry(algo.id, params, seed, aspect);

  const paths = [];
  let points = 0;
  let truncated = false;
  for (const path of built) {
    let n = 0;
    for (const line of path.lines) n += line.length;
    if (points + n > MAX_POINTS || paths.length >= MAX_PATHS) {
      truncated = true;
      break;
    }
    points += n;
    paths.push(path);
  }

  return {
    algo: algo.id,
    nameZh: algo.nameZh,
    nameEn: algo.nameEn,
    seed,
    size: { ...size },
    aspect,
    colors,
    params,
    paths,
    stats: { paths: paths.length, points, truncated }
  };
}

const BUILDERS = {
  flow: buildFlow,
  topo: buildTopo,
  modular: buildModular
};

function buildGeometry(algoId, params, seed, aspect) {
  return (BUILDERS[algoId] || buildFlow)(params, seed, aspect);
}

/* -------------------------------------------------------------------------- */
/* 01 · Flow Field                                                             */
/* -------------------------------------------------------------------------- */

function buildFlow(p, seed, aspect) {
  const rng = createRng((seed ^ 0x51ed270b) >>> 0);
  const count = Math.min(300, Math.round(26 + p.density * 2.7));
  const steps = Math.round(48 + p.complexity * 6);
  const stepLen = 0.0062 + p.complexity * 0.00072;
  const field = 1.4 + p.scale * 0.075;
  const amp = 0.3 + (p.amplitude / 100) * 1.5;
  const rot = (p.rotation * Math.PI) / 180;
  const paths = [];

  for (let i = 0; i < count; i++) {
    let x = rng() * aspect;
    let y = rng();
    const points = [[x, y]];
    const accent = rng() < 0.06;
    const width = 0.55 + rng() * 0.75;
    const alpha = accent ? 0.82 : 0.42 + rng() * 0.36;

    for (let k = 0; k < steps; k++) {
      let a = Math.sin(x * field * 1.9 + 1.7) * Math.cos(y * field * 1.55 - 0.8);
      if (p.complexity > 2) a += 0.55 * Math.sin((x - y) * field * 2.7 + 2.1);
      if (p.complexity > 4) a += 0.38 * Math.sin(x * field * 4.3 + y * field * 3.7 - 1.2);
      if (p.complexity > 7) a += 0.27 * Math.cos(x * field * 6.6 - y * field * 5.4 + 0.7);

      a = a * amp * Math.PI * 0.75 + rot;
      x += Math.cos(a) * stepLen;
      y += Math.sin(a) * stepLen;

      if (x < -0.03 || x > aspect + 0.03 || y < -0.03 || y > 1.03) break;
      points.push([x, y]);
    }

    if (points.length < 3) continue;
    paths.push({
      lines: [points],
      stroke: accent ? 'accent' : 'ink',
      fill: null,
      width,
      alpha
    });
  }

  return paths;
}

/* -------------------------------------------------------------------------- */
/* 02 · Topography                                                             */
/* -------------------------------------------------------------------------- */

const MARCHING_SQUARES = [
  [],
  [[0, 1]],
  [[1, 2]],
  [[0, 2]],
  [[2, 3]],
  [[0, 1], [2, 3]],
  [[1, 3]],
  [[0, 3]],
  [[0, 3]],
  [[1, 3]],
  [[0, 3], [1, 2]],
  [[2, 3]],
  [[0, 2]],
  [[1, 2]],
  [[0, 1]],
  []
];

function edgePoint(edge, v0, v1, v2, v3, level, x0, x1, y0, y1) {
  let t;
  switch (edge) {
    case 0: {
      const d = v3 - v0;
      t = Math.abs(d) < 1e-9 ? 0.5 : (level - v0) / d;
      return [x0, y0 + t * (y1 - y0)];
    }
    case 1: {
      const d = v1 - v0;
      t = Math.abs(d) < 1e-9 ? 0.5 : (level - v0) / d;
      return [x0 + t * (x1 - x0), y0];
    }
    case 2: {
      const d = v2 - v1;
      t = Math.abs(d) < 1e-9 ? 0.5 : (level - v1) / d;
      return [x1, y0 + t * (y1 - y0)];
    }
    default: {
      const d = v2 - v3;
      t = Math.abs(d) < 1e-9 ? 0.5 : (level - v3) / d;
      return [x0 + t * (x1 - x0), y1];
    }
  }
}

function buildTopo(p, seed, aspect) {
  const G = Math.round(84 + p.complexity * 6);
  const freq = 1.1 + p.scale * 0.085;
  const octaves = clamp(Math.round(1 + p.complexity * 0.75), 2, 7);
  const levels = Math.max(9, Math.round(6 + p.density * 0.28));
  const rot = (p.rotation * Math.PI) / 180;
  const ampK = 0.45 + (p.amplitude / 100) * 1.25;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const cx = aspect / 2;
  const cy = 0.5;
  const values = new Float64Array((G + 1) * (G + 1));

  for (let j = 0; j <= G; j++) {
    for (let i = 0; i <= G; i++) {
      let x = (i / G) * aspect;
      let y = j / G;
      if (rot) {
        const rx = x - cx;
        const ry = y - cy;
        x = rx * cosR - ry * sinR + cx;
        y = rx * sinR + ry * cosR + cy;
      }
      let v = fbm(x * freq + 3.17, y * freq + 8.41, seed, octaves);
      v = 0.5 + (v - 0.5) * ampK;
      values[j * (G + 1) + i] = v;
    }
  }

  const paths = [];
  for (let li = 0; li < levels; li++) {
    const level = 0.08 + (li / (levels - 1)) * 0.84;
    const lines = [];

    for (let j = 0; j < G; j++) {
      const y0 = j / G;
      const y1 = (j + 1) / G;
      for (let i = 0; i < G; i++) {
        const idx = j * (G + 1) + i;
        const v0 = values[idx];
        const v1 = values[idx + 1];
        const v2 = values[idx + G + 2];
        const v3 = values[idx + G + 1];

        let code = 0;
        if (v0 >= level) code |= 1;
        if (v1 >= level) code |= 2;
        if (v2 >= level) code |= 4;
        if (v3 >= level) code |= 8;
        if (code === 0 || code === 15) continue;

        const pairs = MARCHING_SQUARES[code];
        if (!pairs.length) continue;
        const x0 = (i / G) * aspect;
        const x1 = ((i + 1) / G) * aspect;

        for (let s = 0; s < pairs.length; s++) {
          const a = edgePoint(pairs[s][0], v0, v1, v2, v3, level, x0, x1, y0, y1);
          const b = edgePoint(pairs[s][1], v0, v1, v2, v3, level, x0, x1, y0, y1);
          lines.push([a, b]);
        }
      }
    }

    if (!lines.length) continue;
    const accent = li % 7 === 4;
    paths.push({
      lines,
      stroke: accent ? 'accent' : 'ink',
      fill: null,
      width: accent ? 0.9 : 0.62,
      alpha: accent ? 0.82 : 0.3 + 0.24 * (li / Math.max(1, levels - 1))
    });
  }

  return paths;
}

/* -------------------------------------------------------------------------- */
/* 03 · Modular Geometry                                                       */
/* -------------------------------------------------------------------------- */

function circlePoints(cx, cy, r, segments = 40) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function polygonPoints(cx, cy, r, sides, rot) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2 + rot;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function rectPoints(cx, cy, halfW, halfH, rot) {
  const corners = [
    [-halfW, -halfH],
    [halfW, -halfH],
    [halfW, halfH],
    [-halfW, halfH]
  ];
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return corners.map(([x, y]) => [cx + x * cos - y * sin, cy + x * sin + y * cos]);
}

function arcPoints(cx, cy, r, start, end, segments = 14) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = start + ((end - start) * i) / segments;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function buildModular(p, seed, aspect) {
  const rng = createRng((seed ^ 0x2c1b3d4e) >>> 0);
  const cols = clamp(Math.round(4 + p.density / 7), 5, 18);
  const cw = aspect / cols;
  const rows = Math.max(3, Math.ceil(1 / cw));
  const ch = 1 / rows;
  const sizeRatio = 0.3 + (p.scale / 100) * 0.62;
  const rotBase = (p.rotation * Math.PI) / 180;
  const jitter = (p.amplitude / 100) * 0.24;
  const kinds = clamp(Math.round(2 + p.complexity * 0.8), 3, 8);
  const emptyChance = 0.08 + (1 - p.complexity / 10) * 0.12;
  const paths = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rng() < emptyChance) continue;

      const kind = Math.floor(rng() * kinds);
      const accent = rng() < 0.14;
      const cx = (c + 0.5) * cw + (rng() - 0.5) * jitter * cw;
      const cy = (r + 0.5) * ch + (rng() - 0.5) * jitter * ch;
      const s = Math.min(cw, ch) * sizeRatio * (0.82 + rng() * 0.36);
      const rot = rotBase + (rng() - 0.5) * jitter * Math.PI;
      const color = accent ? 'accent' : 'ink';
      const width = 0.85 + rng() * 0.5;
      const alpha = accent ? 0.9 : 0.62 + rng() * 0.3;
      let lines = [];
      let fill = null;
      let stroke = color;
      let closed = true;

      switch (kind) {
        case 0:
          lines = [circlePoints(cx, cy, s * 0.62, 44)];
          break;
        case 1:
          lines = [circlePoints(cx, cy, s * 0.62, 44)];
          fill = color;
          stroke = null;
          break;
        case 2:
          lines = [rectPoints(cx, cy, s * 0.5, s * 0.5, rot)];
          break;
        case 3:
          lines = [rectPoints(cx, cy, s * 0.52, s * 0.52, rot)];
          fill = color;
          stroke = null;
          break;
        case 4:
          lines = [arcPoints(cx, cy, s * 0.62, rot, rot + Math.PI * 0.5)];
          closed = false;
          break;
        case 5: {
          const n = clamp(Math.round(2 + rng() * 2), 2, 4);
          for (let i = 0; i < n; i++) {
            const off = (i - (n - 1) / 2) * s * 0.22;
            const dx = Math.cos(rot + Math.PI / 2) * off;
            const dy = Math.sin(rot + Math.PI / 2) * off;
            const dx2 = Math.cos(rot) * s * 0.62;
            const dy2 = Math.sin(rot) * s * 0.62;
            lines.push([
              [cx + dx - dx2, cy + dy - dy2],
              [cx + dx + dx2, cy + dy + dy2]
            ]);
          }
          closed = false;
          break;
        }
        case 6:
          lines = [polygonPoints(cx, cy, s * 0.68, 3, rot)];
          break;
        default:
          lines = [polygonPoints(cx, cy, s * 0.7, 4, rot + Math.PI / 4)];
          fill = accent ? 'accent' : null;
          stroke = fill ? null : 'ink';
          break;
      }

      paths.push({ lines, stroke, fill, width, alpha, closed });
    }
  }

  return paths;
}

/* -------------------------------------------------------------------------- */
/* UI-side randomisation (uses Math.random deliberately: user action only)     */
/* -------------------------------------------------------------------------- */

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomPick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function randomizeArtwork(algoId) {
  const rotations = [0, 15, 30, 45, 60, 90, 120, 135, 180];
  const raw = {
    density: randomInt(28, 88),
    amplitude: randomInt(0, 88),
    scale: randomInt(20, 88),
    rotation: randomPick(rotations),
    complexity: randomInt(3, 9)
  };
  return {
    seed: randomInt(1, 999999999),
    params: normalizeParams(algoId, raw),
    colors: { ...randomPick(RANDOM_PALETTES) }
  };
}
