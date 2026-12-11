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

export const ALGO_ORDER = ['flow', 'topo', 'modular', 'silk', 'terrain', 'arch'];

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

/**
 * Rendering modes are only offered by the sculptural algorithms. The three
 * original algorithms stay wireframe-only, which keeps their output stable.
 */
export const RENDER_MODES = [
  { id: 'wireframe', zh: '线框', en: 'WIREFRAME' },
  { id: 'solid', zh: '实体', en: 'SOLID' },
  { id: 'hybrid', zh: '混合', en: 'HYBRID' }
];

export const MODE_ORDER = ['wireframe', 'solid', 'hybrid'];

/** Curated palettes offered as real swatches in the studio. */
export const CURATED_PALETTES = [
  { id: 'silver', nameZh: '银白', nameEn: 'SILVER', bg: '#08090a', ink: '#f5f5f5', accent: '#ccff00' },
  { id: 'glacier', nameZh: '冰蓝', nameEn: 'GLACIER', bg: '#05080b', ink: '#e6f1f7', accent: '#6fd8ff' },
  { id: 'cinnabar', nameZh: '朱砂', nameEn: 'CINNABAR', bg: '#0a0605', ink: '#f4e8dd', accent: '#ff4a2a' },
  { id: 'acid', nameZh: '酸性绿', nameEn: 'ACID', bg: '#0a0b06', ink: '#f2f5e6', accent: '#b8ff2e' },
  { id: 'bauhaus', nameZh: '包豪斯', nameEn: 'BAUHAUS', bg: '#101010', ink: '#f2f0e6', accent: '#e6392b' },
  { id: 'warmgray', nameZh: '暖灰', nameEn: 'WARM GREY', bg: '#121110', ink: '#e6e1d8', accent: '#c9a227' },
  { id: 'xuan', nameZh: '宣纸', nameEn: 'XUAN PAPER', bg: '#f4efe3', ink: '#23211c', accent: '#a63a2c' },
  { id: 'blackgold', nameZh: '黑金', nameEn: 'BLACK GOLD', bg: '#070707', ink: '#efe3c2', accent: '#d4af37' },
  { id: 'abyss', nameZh: '深海', nameEn: 'ABYSS', bg: '#041014', ink: '#d8f0f2', accent: '#27c9b8' },
  { id: 'mineral', nameZh: '矿物', nameEn: 'MINERAL', bg: '#0b0d0c', ink: '#dfe4dd', accent: '#8fb08a' },
  { id: 'mono', nameZh: '单色', nameEn: 'MONOCHROME', bg: '#0a0a0a', ink: '#e8e8e8', accent: '#9a9a9a' },
  { id: 'inverted', nameZh: '反色', nameEn: 'INVERTED', bg: '#f2f2f2', ink: '#0b0b0b', accent: '#7a8f00' }
];

export const STYLE_DEFS = [
  { key: 'strokeScale', zh: '线宽', en: 'STROKE', min: 0.6, max: 1.6, step: 0.05 },
  { key: 'opacity', zh: '透明度', en: 'OPACITY', min: 0.25, max: 1, step: 0.05 },
  { key: 'frameScale', zh: '构图尺度', en: 'FRAME SCALE', min: 0.7, max: 1.25, step: 0.01 }
];

export const DEFAULT_STYLE = { strokeScale: 1, opacity: 1, frameScale: 1 };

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
  },
  silk: {
    id: 'silk',
    index: 4,
    nameZh: '丝绸雕塑',
    nameEn: 'SILK SCULPTURE',
    description: '连续截面编织的扭转曲面',
    modes: MODE_ORDER,
    defaultMode: 'hybrid',
    defaults: {
      params: { density: 54, amplitude: 34, scale: 58, rotation: 0, complexity: 6 },
      colors: { ...BRAND_COLORS }
    },
    presets: [
      {
        id: 'silk-veil',
        nameZh: '银幕',
        nameEn: 'SILVER VEIL',
        params: { density: 48, amplitude: 24, scale: 62, rotation: 0, complexity: 6 },
        colors: { bg: '#08090a', ink: '#efece3', accent: '#ccff00' },
        renderMode: 'hybrid'
      },
      {
        id: 'silk-glacier',
        nameZh: '冰川丝',
        nameEn: 'GLACIER SILK',
        params: { density: 80, amplitude: 58, scale: 82, rotation: 24, complexity: 9 },
        colors: { bg: '#05080b', ink: '#dbe8f2', accent: '#6fd8ff' },
        renderMode: 'solid'
      },
      {
        id: 'silk-cinnabar',
        nameZh: '朱砂褶',
        nameEn: 'CINNABAR FOLD',
        params: { density: 62, amplitude: 42, scale: 44, rotation: 318, complexity: 7 },
        colors: { bg: '#0a0605', ink: '#f3e7dd', accent: '#ff4a2a' },
        renderMode: 'hybrid'
      }
    ]
  },
  terrain: {
    id: 'terrain',
    index: 5,
    nameZh: '地形雕塑',
    nameEn: 'TERRAIN SCULPTURE',
    description: '等轴测投影下的多层地貌',
    modes: MODE_ORDER,
    defaultMode: 'hybrid',
    defaults: {
      params: { density: 56, amplitude: 62, scale: 48, rotation: 0, complexity: 6 },
      colors: { ...BRAND_COLORS }
    },
    presets: [
      {
        id: 'terrain-alpine',
        nameZh: '高山',
        nameEn: 'ALPINE MASS',
        params: { density: 62, amplitude: 66, scale: 52, rotation: 0, complexity: 6 },
        colors: { bg: '#080a0a', ink: '#eceae2', accent: '#ccff00' },
        renderMode: 'solid'
      },
      {
        id: 'terrain-glacier',
        nameZh: '冰川地貌',
        nameEn: 'GLACIER FIELD',
        params: { density: 78, amplitude: 54, scale: 70, rotation: 28, complexity: 8 },
        colors: { bg: '#050a0d', ink: '#dce9f1', accent: '#7fd4ff' },
        renderMode: 'hybrid'
      },
      {
        id: 'terrain-cinnabar',
        nameZh: '丹霞',
        nameEn: 'CINNABAR RIDGE',
        params: { density: 50, amplitude: 84, scale: 36, rotation: 314, complexity: 7 },
        colors: { bg: '#0b0706', ink: '#f2e6da', accent: '#ff5030' },
        renderMode: 'hybrid'
      }
    ]
  },
  arch: {
    id: 'arch',
    index: 6,
    nameZh: '参数化建筑',
    nameEn: 'ARCHITECTONIC',
    description: '参数化高度与几何切割的建筑构成',
    modes: MODE_ORDER,
    defaultMode: 'hybrid',
    defaults: {
      params: { density: 46, amplitude: 55, scale: 52, rotation: 0, complexity: 6 },
      colors: { ...BRAND_COLORS }
    },
    presets: [
      {
        id: 'arch-monolith',
        nameZh: '纪念碑',
        nameEn: 'MONOLITH',
        params: { density: 40, amplitude: 48, scale: 58, rotation: 0, complexity: 5 },
        colors: { bg: '#08090a', ink: '#f0eee7', accent: '#ccff00' },
        renderMode: 'solid'
      },
      {
        id: 'arch-glacier',
        nameZh: '冰川聚落',
        nameEn: 'GLACIER CLUSTER',
        params: { density: 68, amplitude: 74, scale: 66, rotation: 18, complexity: 8 },
        colors: { bg: '#050a0c', ink: '#dfeaf2', accent: '#7fd4ff' },
        renderMode: 'hybrid'
      },
      {
        id: 'arch-acid',
        nameZh: '酸性台地',
        nameEn: 'ACID PLATEAU',
        params: { density: 54, amplitude: 62, scale: 46, rotation: 45, complexity: 7 },
        colors: { bg: '#0a0b08', ink: '#f4f4ee', accent: '#ccff00' },
        renderMode: 'solid'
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

/** Render modes an algorithm actually supports. */
export function modesFor(algoId) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  return Array.isArray(algo.modes) ? algo.modes.slice() : ['wireframe'];
}

export function normalizeRenderMode(algoId, raw) {
  const algo = ALGORITHMS[algoId] || ALGORITHMS.flow;
  const modes = modesFor(algo.id);
  if (modes.includes(raw)) return raw;
  if (modes.includes(algo.defaultMode)) return algo.defaultMode;
  return modes[0];
}

export function normalizeStyle(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const def of STYLE_DEFS) {
    const candidate = Number(source[def.key]);
    const value = Number.isFinite(candidate) ? candidate : DEFAULT_STYLE[def.key];
    const rounded = Math.round(value / def.step) * def.step;
    out[def.key] = clamp(Number(rounded.toFixed(4)), def.min, def.max);
  }
  return out;
}

const MAX_IMAGE_CHARS = 4000000;

/**
 * A locally imported image. The data URL stays in the browser only — it is
 * never uploaded, and it is embedded verbatim in SVG/PNG exports.
 */
export function normalizeImage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const dataUrl = typeof raw.dataUrl === 'string' ? raw.dataUrl : '';
  if (!/^data:image\//.test(dataUrl) || dataUrl.length > MAX_IMAGE_CHARS) return null;
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return {
    dataUrl,
    width: clamp(Math.round(width), 1, 12000),
    height: clamp(Math.round(height), 1, 12000),
    fit: raw.fit === 'cover' ? 'cover' : 'contain',
    opacity: clamp(Number.isFinite(Number(raw.opacity)) ? Number(raw.opacity) : 1, 0.1, 1),
    layer: raw.layer === 'front' ? 'front' : 'back'
  };
}

/** Validate a user-saved preset payload from localStorage or the UI. */
export function sanitizeUserPreset(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const algoId = Object.prototype.hasOwnProperty.call(ALGORITHMS, raw.algo) ? raw.algo : null;
  if (!algoId) return null;
  const name = String(raw.name || '').trim().slice(0, 40);
  if (!name) return null;
  return {
    id: String(raw.id || 'user').slice(0, 60),
    name,
    algo: algoId,
    seed: normalizeSeed(raw.seed),
    params: normalizeParams(algoId, raw.params),
    colors: normalizeColors(raw.colors, algoId),
    renderMode: normalizeRenderMode(algoId, raw.renderMode),
    style: normalizeStyle(raw.style),
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : 0
  };
}

/** The canonical payload a user preset stores (no image, no UI state). */
export function presetPayload(input) {
  const sanitized = sanitizeUserPreset({ ...input, id: input && input.id ? input.id : 'user' });
  return sanitized;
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
    colors: normalizeColors({ ...algo.defaults.colors, ...preset.colors }, algoId),
    renderMode: normalizeRenderMode(algo.id, preset.renderMode)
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
  const renderMode = normalizeRenderMode(algo.id, options.renderMode);
  const style = normalizeStyle(options.style);
  const image = normalizeImage(options.image);

  const built = buildGeometry(algo.id, params, seed, aspect, renderMode);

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
    renderMode,
    style,
    image,
    paths,
    stats: { paths: paths.length, points, truncated }
  };
}

const BUILDERS = {
  flow: buildFlow,
  topo: buildTopo,
  modular: buildModular,
  silk: buildSilk,
  terrain: buildTerrain,
  arch: buildArch
};

function buildGeometry(algoId, params, seed, aspect, renderMode) {
  return (BUILDERS[algoId] || buildFlow)(params, seed, aspect, renderMode);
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
/* 04 · Silk Sculpture                                                         */
/* -------------------------------------------------------------------------- */

function buildSilk(p, seed, aspect, mode = 'wireframe') {
  const rng = createRng((seed ^ 0x7a1c51d3) >>> 0);
  const sections = clamp(Math.round(34 + p.density * 2.3), 38, 250);
  const across = clamp(Math.round(24 + p.complexity * 5), 24, 74);
  // "scale" zooms the whole sculpture around its centre without changing the
  // composition; the upper bound keeps the ribbon inside the frame margins.
  const sizeK = 0.72 + (p.scale / 100) * 0.28;
  const halfH = 0.33 * sizeK;
  const cx = aspect / 2;
  const halfW = Math.min(aspect * 0.28, 0.42) * sizeK;
  const amp = 0.012 + (p.amplitude / 100) * 0.072;
  const rot = (p.rotation * Math.PI) / 180;
  const turns = 0.35 + (p.complexity / 10) * 1.55 + rng() * 0.2;
  const phase = rng() * Math.PI * 2;
  const swayFreq = 1.05 + (p.complexity / 10) * 1.6;
  const paths = [];

  function pointAt(v, u) {
    const env = Math.pow(Math.sin(Math.PI * (v * 0.5 + 0.5)), 0.55);
    const w = halfW * (0.12 + 0.88 * env);
    const angle = turns * Math.PI * v + rot + phase;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const sway = Math.sin(v * swayFreq * Math.PI + phase) * amp;
    const fold = Math.sin(u * 1.6 + v * 2.7 + phase * 0.6) * amp * 0.55;
    return [
      cx + sway + u * w * cos,
      0.5 + v * halfH + u * w * sin * 0.26 + fold * 0.35
    ];
  }

  const sectionsPts = [];
  for (let s = 0; s < sections; s++) {
    const v = -1 + (2 * s) / (sections - 1);
    const line = [];
    for (let i = 0; i < across; i++) {
      line.push(pointAt(v, -1 + (2 * i) / (across - 1)));
    }
    sectionsPts.push(line);
  }

  if (mode === 'solid' || mode === 'hybrid') {
    // The ribbon is filled band by band. Each band's shade comes from the
    // screen-space normal against a fixed upper-left key light, which creates
    // the sculptural highlight/shadow roll instead of a flat silhouette.
    const strips = [];
    for (let s = 0; s < sections - 1; s++) {
      const a = sectionsPts[s];
      const b = sectionsPts[s + 1];
      const poly = a.concat(b.slice().reverse());
      let sy = 0;
      for (let k = 0; k < poly.length; k++) sy += poly[k][1];
      sy /= poly.length;
      const wdx = a[across - 1][0] - a[0][0];
      const wdy = a[across - 1][1] - a[0][1];
      const wl = Math.hypot(wdx, wdy) || 1;
      const nx = -wdy / wl;
      const ny = wdx / wl;
      const light = nx * -0.42 + ny * -0.91;
      const bright = 0.5 + 0.5 * light;
      const shade = 0.26 + 0.74 * bright;
      strips.push({
        lines: [poly],
        stroke: 'ink',
        strokeShade: Math.max(0.18, shade - 0.26),
        fill: 'ink',
        fillShade: shade,
        width: 0.42,
        alpha: 0.97,
        closed: true,
        depth: sy,
        bright
      });
    }
    strips.sort((a, b) => a.depth - b.depth);
    let best = null;
    for (const strip of strips) {
      if (!best || strip.bright > best.bright) best = strip;
    }
    if (best) {
      best.fill = 'accent';
      best.fillShade = 0.94;
      best.stroke = 'accent';
      best.strokeShade = 0.66;
    }
    for (const strip of strips) {
      delete strip.bright;
      paths.push(strip);
    }
    if (mode === 'hybrid') {
      // Sparse construction lines ride on top of the surface: just enough to
      // read the twist, never the dense wireframe again.
      for (let s = 0; s < sections; s += 3) {
        paths.push({ lines: [sectionsPts[s]], stroke: 'ink', fill: null, width: 0.5, alpha: 0.26, closed: false });
      }
      for (const u of [-0.72, -0.36, 0, 0.36, 0.72]) {
        const line = [];
        for (let i = 0; i < 120; i++) line.push(pointAt(-1 + (2 * i) / 119, u));
        paths.push({ lines: [line], stroke: 'ink', fill: null, width: 0.5, alpha: 0.3, closed: false });
      }
      for (let s = 5; s < sections; s += 11) {
        paths.push({ lines: [sectionsPts[s]], stroke: 'accent', fill: null, width: 0.68, alpha: 0.5, closed: false });
      }
    }
    return paths;
  }

  // Wireframe: dense cross-sections read as one twisted surface, not noise.
  for (let s = 0; s < sections; s++) {
    const v = -1 + (2 * s) / (sections - 1);
    const accent = s % 11 === 5;
    const env = Math.pow(Math.sin(Math.PI * (v * 0.5 + 0.5)), 0.55);
    paths.push({
      lines: [sectionsPts[s]],
      stroke: accent ? 'accent' : 'ink',
      fill: null,
      width: accent ? 0.72 : 0.5 + rng() * 0.22,
      alpha: accent ? 0.68 : 0.2 + env * 0.42,
      closed: false
    });
  }

  // Longitudinal strands reveal the curvature of the surface.
  for (const u of [-0.72, -0.36, 0, 0.36, 0.72]) {
    const line = [];
    for (let i = 0; i < 120; i++) line.push(pointAt(-1 + (2 * i) / 119, u));
    paths.push({ lines: [line], stroke: 'ink', fill: null, width: 0.55, alpha: 0.28, closed: false });
  }

  return paths;
}

/* -------------------------------------------------------------------------- */
/* 05 · Terrain Sculpture                                                      */
/* -------------------------------------------------------------------------- */

const ISO_COS = Math.sqrt(3) / 2;
const ISO_SIN = 0.5;

function buildTerrain(p, seed, aspect, mode = 'wireframe') {
  const rng = createRng((seed ^ 0x3f5a91c7) >>> 0);
  const G = Math.round(70 + p.complexity * 5);
  const freq = 1.15 + p.scale * 0.028;
  const octaves = clamp(Math.round(2 + p.complexity * 0.7), 3, 8);
  const levels = clamp(Math.round(10 + p.density * 0.15), 12, 25);
  const ampK = 0.5 + (p.amplitude / 100) * 0.85;
  const K = 0.28 + (p.amplitude / 100) * 0.62;
  const rot = (p.rotation * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const peakU = 0.06 + (rng() - 0.5) * 0.14;
  const peakV = 0.02 + (rng() - 0.5) * 0.14;
  const peakR = 0.26 + rng() * 0.1;
  const seed2 = (seed ^ 0x9e3779b9) >>> 0;
  const H = new Float64Array((G + 1) * (G + 1));
  let maxH = 0;

  for (let j = 0; j <= G; j++) {
    const v = j / G - 0.5;
    for (let i = 0; i <= G; i++) {
      const u = i / G - 0.5;
      const ru = u * cosR - v * sinR;
      const rv = u * sinR + v * cosR;
      const hills = fbm(ru * freq + 13.1, rv * freq + 7.7, seed, octaves);
      let ridge = fbm(ru * freq * 1.42 + 41.3, rv * freq * 1.42 + 23.9, seed2, octaves);
      ridge = 1 - Math.abs(ridge * 2 - 1);
      ridge = Math.pow(ridge, 1.7);
      const du = ru - peakU;
      const dv = rv - peakV;
      const peak = Math.exp(-((du * du + dv * dv) / (peakR * peakR)) * 2.1);
      const h = 0.1 + 0.34 * hills + 0.3 * ridge + 0.46 * peak * ampK;
      H[j * (G + 1) + i] = h;
      if (h > maxH) maxH = h;
    }
  }

  // Normalise so the primary peak anchors the composition.
  const scaleH = maxH > 1e-6 ? 0.97 / maxH : 1;
  for (let k = 0; k < H.length; k++) H[k] *= scaleH;

  const S = Math.min((aspect * 0.86) / (2 * ISO_COS), 0.84 / (1 + K));
  const cx = aspect / 2;
  const cyOffset = (K / 2) * S;

  function project(u, v, h) {
    return [
      cx + (u - v) * ISO_COS * S,
      0.5 + (u + v) * ISO_SIN * S - h * K * S + cyOffset
    ];
  }

  const paths = [];

  if (mode === 'solid' || mode === 'hybrid') {
    // Solid terrain is a stratified relief: the heightfield is sampled into
    // facets and grouped into elevation bands, each with its own ink shade.
    // Peaks therefore sit above the shoulders as stacked plates, and the
    // lowest band reads as a dark mass instead of loose contour lines.
    const Gs = Math.min(G, 56);
    const stride = G / Gs;
    const BANDS = 10;
    const buckets = [];
    for (let b = 0; b < BANDS; b++) buckets.push({ faces: [] });
    let accent = null;
    let accentH = -1;

    for (let j = 0; j < Gs; j++) {
      const j0 = Math.round(j * stride);
      const j1 = Math.round((j + 1) * stride);
      const v0 = j0 / G - 0.5;
      const v1 = j1 / G - 0.5;
      for (let i = 0; i < Gs; i++) {
        const i0 = Math.round(i * stride);
        const i1 = Math.round((i + 1) * stride);
        const u0 = i0 / G - 0.5;
        const u1 = i1 / G - 0.5;
        const h00 = H[j0 * (G + 1) + i0];
        const h10 = H[j0 * (G + 1) + i1];
        const h11 = H[j1 * (G + 1) + i1];
        const h01 = H[j1 * (G + 1) + i0];
        const avg = (h00 + h10 + h11 + h01) / 4;
        const quad = [
          project(u0, v0, h00),
          project(u1, v0, h10),
          project(u1, v1, h11),
          project(u0, v1, h01)
        ];
        const depth = (u0 + u1 + v0 + v1) / 2;
        const band = clamp(Math.floor(((avg - 0.1) / 0.87) * BANDS), 0, BANDS - 1);
        buckets[band].faces.push({ quad, depth });
        if (avg > accentH) {
          accentH = avg;
          accent = quad;
        }
      }
    }

    for (let b = 0; b < BANDS; b++) {
      const faces = buckets[b].faces;
      if (!faces.length) continue;
      faces.sort((a, c) => a.depth - c.depth);
      const t = b / (BANDS - 1);
      const shade = 0.24 + 0.76 * Math.pow(t, 0.82);
      paths.push({
        lines: faces.map((f) => f.quad),
        stroke: 'ink',
        strokeShade: Math.max(0.16, shade - 0.28),
        fill: 'ink',
        fillShade: shade,
        width: 0.35,
        alpha: 0.98,
        closed: true
      });
    }
    if (accent) {
      paths.push({
        lines: [accent],
        stroke: 'accent',
        strokeShade: 0.62,
        fill: 'accent',
        fillShade: 0.88,
        width: 0.5,
        alpha: 0.9,
        closed: true
      });
    }
    if (mode === 'solid') return paths;
  }

  const lineScale = mode === 'hybrid' ? 0.55 : 1;

  // Site grid: architectural order under the mass.
  const gridLines = [];
  for (let k = 0; k <= 4; k++) {
    const t = -0.5 + k / 4;
    gridLines.push([project(t, -0.5, 0), project(t, 0.5, 0)]);
    gridLines.push([project(-0.5, t, 0), project(0.5, t, 0)]);
  }
  paths.push({ lines: gridLines, stroke: 'ink', fill: null, width: 0.5, alpha: 0.12 * lineScale, closed: false });

  const baseRing = [
    project(-0.5, -0.5, 0),
    project(-0.5, 0.5, 0),
    project(0.5, 0.5, 0),
    project(0.5, -0.5, 0)
  ];
  paths.push({ lines: [baseRing], stroke: 'ink', fill: null, width: 0.62, alpha: 0.34 * lineScale, closed: true });

  for (let li = 0; li < levels; li++) {
    const t = li / (levels - 1);
    const level = 0.1 + t * 0.85;
    const lines = [];

    for (let j = 0; j < G; j++) {
      const y0 = j / G;
      const y1 = (j + 1) / G;
      for (let i = 0; i < G; i++) {
        const idx = j * (G + 1) + i;
        const v0 = H[idx];
        const v1 = H[idx + 1];
        const v2 = H[idx + G + 2];
        const v3 = H[idx + G + 1];
        let code = 0;
        if (v0 >= level) code |= 1;
        if (v1 >= level) code |= 2;
        if (v2 >= level) code |= 4;
        if (v3 >= level) code |= 8;
        if (code === 0 || code === 15) continue;
        const pairs = MARCHING_SQUARES[code];
        if (!pairs.length) continue;
        const x0 = i / G;
        const x1 = (i + 1) / G;
        for (let s = 0; s < pairs.length; s++) {
          const a = edgePoint(pairs[s][0], v0, v1, v2, v3, level, x0, x1, y0, y1);
          const b = edgePoint(pairs[s][1], v0, v1, v2, v3, level, x0, x1, y0, y1);
          lines.push([project(a[0] - 0.5, a[1] - 0.5, level), project(b[0] - 0.5, b[1] - 0.5, level)]);
        }
      }
    }

    if (!lines.length) continue;
    const accent = li === levels - 1;
    paths.push({
      lines,
      stroke: accent ? 'accent' : 'ink',
      fill: null,
      width: (accent ? 0.72 : 0.55 + t * 0.12) * (mode === 'hybrid' ? 0.85 : 1),
      alpha: (accent ? 0.66 : 0.22 + t * 0.36) * lineScale,
      closed: false
    });
  }

  return paths;
}

/* -------------------------------------------------------------------------- */
/* 06 · Architectonic                                                          */
/* -------------------------------------------------------------------------- */

function buildArch(p, seed, aspect, mode = 'wireframe') {
  const rng = createRng((seed ^ 0x1d2e3f40) >>> 0);
  const cols = clamp(Math.round(5 + p.density / 9), 6, 13);
  const rows = clamp(Math.round(cols * 0.92), 6, 12);
  const foot = 0.28 + (p.scale / 100) * 0.3;
  const cw = (2 * foot) / cols;
  const ch = (2 * foot) / rows;
  const halfW = Math.min(cw, ch) * 0.42;
  const rot = (p.rotation * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const ext = foot * (Math.abs(cosR) + Math.abs(sinR));
  const Hmax = 0.5 + (p.amplitude / 100) * 0.95;
  const freq = 1.6 + (p.complexity / 10) * 1.8;
  const octaves = clamp(Math.round(2 + p.complexity * 0.55), 3, 7);
  const seed2 = (seed ^ 0x55aa33cc) >>> 0;
  const S = Math.min((aspect * 0.86) / (4 * ext * ISO_COS), 0.84 / (2 * ext + Hmax));
  const cx = aspect / 2;

  function project(u, v, z) {
    const ru = u * cosR - v * sinR;
    const rv = u * sinR + v * cosR;
    return [
      cx + (ru - rv) * ISO_COS * S,
      0.5 + (ru + rv) * ISO_SIN * S - z * S + (Hmax / 2) * S
    ];
  }

  function depthAt(u, v, z) {
    const ru = u * cosR - v * sinR;
    const rv = u * sinR + v * cosR;
    return (ru + rv) * 1000 + z;
  }

  function ring(u, v, half, z) {
    return [
      project(u - half, v - half, z),
      project(u - half, v + half, z),
      project(u + half, v + half, z),
      project(u + half, v - half, z)
    ];
  }

  const cells = [];
  let maxH = 0;

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = -foot + (i + 0.5) * cw;
      const v = -foot + (j + 0.5) * ch;
      const ru = u * cosR - v * sinR;
      const rv = u * sinR + v * cosR;
      const env = Math.exp(-(u * u + v * v) / (2 * Math.pow(foot * 0.58, 2)));
      const n = fbm(ru * freq + 5.2, rv * freq + 9.4, seed2, octaves);
      let hN = clamp(0.1 + 0.5 * env + 0.34 * n + (rng() - 0.5) * 0.05, 0, 1);
      // A structured wedge cut avoids an even carpet of identical boxes.
      if (p.complexity > 2 && env < 0.6 && ru + rv > 0.62) continue;
      const height = (0.14 + 0.86 * hN) * Hmax;
      if (height > maxH) maxH = height;
      cells.push({ u, v, ru, rv, height });
    }
  }

  cells.sort((a, b) => a.ru + a.rv - (b.ru + b.rv));

  let tallest = null;
  for (const cell of cells) {
    if (!tallest || cell.height > tallest.height) tallest = cell;
  }

  if (mode === 'solid' || mode === 'hybrid') {
    // Each mass becomes a closed solid: a shaded right facade, a darker front
    // facade and a lit roof plate per setback. Faces are globally painter-sorted
    // by plan depth plus height so a tower's upper tiers always sit on top of
    // its own lower tiers and nearer blocks occlude farther ones.
    const faces = [];

    faces.push({
      lines: [ring(0, 0, foot, 0)],
      fill: 'ink',
      fillShade: 0.1,
      stroke: 'ink',
      strokeShade: 0.08,
      width: 0.5,
      alpha: 0.9,
      closed: true,
      depth: -1e9
    });

    for (const cell of cells) {
      const z1 = cell.height * 0.46;
      const z2 = cell.height * 0.76;
      const z3 = cell.height;
      const tiers = [
        { h: halfW, z0: 0, z1 },
        { h: halfW * 0.78, z0: z1, z1: z2 },
        { h: halfW * 0.55, z0: z2, z1: z3 }
      ];
      const accent = cell === tallest;

      for (const tier of tiers) {
        const h = tier.h;
        const za = tier.z0;
        const zb = tier.z1;

        faces.push({
          lines: [[
            project(cell.u + h, cell.v - h, za),
            project(cell.u + h, cell.v + h, za),
            project(cell.u + h, cell.v + h, zb),
            project(cell.u + h, cell.v - h, zb)
          ]],
          fill: 'ink',
          fillShade: 0.58,
          stroke: 'ink',
          strokeShade: 0.3,
          width: 0.45,
          alpha: 1,
          closed: true,
          depth: depthAt(cell.u + h, cell.v, (za + zb) / 2)
        });

        faces.push({
          lines: [[
            project(cell.u - h, cell.v + h, za),
            project(cell.u + h, cell.v + h, za),
            project(cell.u + h, cell.v + h, zb),
            project(cell.u - h, cell.v + h, zb)
          ]],
          fill: 'ink',
          fillShade: 0.34,
          stroke: 'ink',
          strokeShade: 0.16,
          width: 0.45,
          alpha: 1,
          closed: true,
          depth: depthAt(cell.u, cell.v + h, (za + zb) / 2)
        });

        faces.push({
          lines: [ring(cell.u, cell.v, h, zb)],
          fill: accent ? 'accent' : 'ink',
          fillShade: accent ? 0.95 : 0.88,
          stroke: 'ink',
          strokeShade: 0.55,
          width: 0.55,
          alpha: accent ? 0.98 : 1,
          closed: true,
          depth: depthAt(cell.u, cell.v, zb)
        });
      }

      if (mode === 'hybrid') {
        const mullions = clamp(Math.floor(p.complexity / 3), 0, 3);
        if (mullions > 0) {
          const lines = [];
          for (let m = 1; m <= mullions; m++) {
            const t = -1 + (2 * m) / (mullions + 1);
            const vv = cell.v + t * halfW;
            lines.push([project(cell.u + halfW, vv, 0), project(cell.u + halfW, vv, z1)]);
          }
          faces.push({
            lines,
            fill: null,
            stroke: 'ink',
            strokeShade: 0.22,
            width: 0.45,
            alpha: 0.3,
            closed: false,
            depth: depthAt(cell.u + halfW, cell.v, z1 / 2) + 0.5
          });
        }
        faces.push({
          lines: [[
            project(cell.u - halfW, cell.v + halfW, z1 * 0.5),
            project(cell.u + halfW, cell.v + halfW, z1 * 0.5)
          ]],
          fill: null,
          stroke: 'ink',
          strokeShade: 0.22,
          width: 0.45,
          alpha: 0.26,
          closed: false,
          depth: depthAt(cell.u, cell.v + halfW, z1 * 0.5) + 0.5
        });
      }
    }

    faces.sort((a, b) => a.depth - b.depth);
    return faces;
  }

  const paths = [];

  // Ground plane and its plan grid.
  const ground = [];
  for (let k = 0; k <= 4; k++) {
    const t = -foot + (2 * foot * k) / 4;
    ground.push([project(t, -foot, 0), project(t, foot, 0)]);
    ground.push([project(-foot, t, 0), project(foot, t, 0)]);
  }
  paths.push({ lines: ground, stroke: 'ink', fill: null, width: 0.5, alpha: 0.1, closed: false });

  const podium = ring(0, 0, foot, 0);
  paths.push({ lines: [podium], stroke: 'ink', fill: null, width: 0.6, alpha: 0.28, closed: true });

  for (const cell of cells) {
    const z1 = cell.height * 0.46;
    const z2 = cell.height * 0.76;
    const z3 = cell.height;
    const h2 = halfW * 0.78;
    const h3 = halfW * 0.55;
    const accent = cell === tallest;

    // Silhouette: nearest corner stair-steps upward with the setbacks.
    paths.push({
      lines: [[
        project(cell.u + halfW, cell.v + halfW, 0),
        project(cell.u + halfW, cell.v + halfW, z1),
        project(cell.u + h2, cell.v + h2, z1),
        project(cell.u + h2, cell.v + h2, z2),
        project(cell.u + h3, cell.v + h3, z2),
        project(cell.u + h3, cell.v + h3, z3)
      ]],
      stroke: 'ink',
      fill: null,
      width: 0.68,
      alpha: 0.78,
      closed: false
    });

    // Left silhouette.
    paths.push({
      lines: [[
        project(cell.u - halfW, cell.v + halfW, 0),
        project(cell.u - halfW, cell.v + halfW, z1),
        project(cell.u - h2, cell.v + h2, z1),
        project(cell.u - h2, cell.v + h2, z2),
        project(cell.u - h3, cell.v + h3, z2),
        project(cell.u - h3, cell.v + h3, z3),
        project(cell.u + h3, cell.v + h3, z3)
      ]],
      stroke: 'ink',
      fill: null,
      width: 0.6,
      alpha: 0.52,
      closed: false
    });

    // Roof plate. Wireframe stays pure lines; solid/hybrid carry the mass.
    paths.push({
      lines: [ring(cell.u, cell.v, h3, z3)],
      stroke: accent ? 'accent' : 'ink',
      fill: null,
      width: accent ? 0.9 : 0.7,
      alpha: accent ? 0.85 : 0.62,
      closed: true
    });

    // Setback ledges read as architectural levels.
    paths.push({
      lines: [ring(cell.u, cell.v, h2, z2)],
      stroke: 'ink',
      fill: null,
      width: 0.55,
      alpha: 0.34,
      closed: true
    });

    // Vertical mullions on the right facade, bounded by complexity.
    const mullions = clamp(Math.floor(p.complexity / 3), 0, 3);
    if (mullions > 0) {
      const lines = [];
      for (let m = 1; m <= mullions; m++) {
        const t = -1 + (2 * m) / (mullions + 1);
        lines.push([
          project(cell.u + halfW, cell.v + t * halfW, z1),
          project(cell.u + halfW, cell.v + t * halfW, z2)
        ]);
      }
      paths.push({ lines, stroke: 'ink', fill: null, width: 0.5, alpha: 0.26, closed: false });
    }
  }

  return paths;
}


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
