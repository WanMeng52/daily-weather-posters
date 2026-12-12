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

/**
 * Per-algorithm parameter meaning. The five sliders are shared across all six
 * algorithms, but each one drives a different structural quantity; the studio
 * surfaces these notes so a change can be made with intent instead of by trial.
 */
export const PARAM_HINTS = {
  flow: {
    summary: '势流场：漂移角决定整体方向，涡核形成局部聚散与流线束。',
    density: '流线数量与种子密度',
    amplitude: '涡旋强度与流线弯曲',
    scale: '漂移速度与涡核间距',
    rotation: '主方向角',
    complexity: '涡核数量与积分步数'
  },
  topo: {
    summary: '等值线地图：域扭曲塑造山脊与谷地，每五级索引曲线加粗。',
    density: '等高线级数',
    amplitude: '高差与域扭曲强度',
    scale: '地形频率与尺度',
    rotation: '地形旋转',
    complexity: '采样网格与八度'
  },
  modular: {
    summary: '构成场：旋涡角度统一模块朝向，场区决定模块家族与尺度层级。',
    density: '网格密度',
    amplitude: '场扰动与摆位偏移',
    scale: '模块尺度',
    rotation: '整体旋转',
    complexity: '模块家族数与结构复杂度'
  },
  silk: {
    summary: '三股共享螺距的连续带束，截面卷曲形成张力与空间雕塑。',
    density: '截面数量',
    amplitude: '带束摆幅与褶皱',
    scale: '整体尺度',
    rotation: '初始扭转角',
    complexity: '扭转圈数与截面细分'
  },
  terrain: {
    summary: '等轴测地貌：域扭曲高度场、分层剖切与索引等高线。',
    density: '等高线层数',
    amplitude: '高差与山脊强度',
    scale: '地貌频率',
    rotation: '地貌朝向',
    complexity: '网格精度、八度与剖切位置'
  },
  arch: {
    summary: '连续体量：环院基座、受扭塔楼、退台层次与参数化表皮。',
    density: '塔楼数量与层数',
    amplitude: '塔楼高度与倾斜',
    scale: '场地与体量尺度',
    rotation: '场地朝向与扭转方向',
    complexity: '平面边数、层数与表皮密度'
  }
};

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
        renderMode: 'wireframe'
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
        renderMode: 'wireframe'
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
        renderMode: 'wireframe'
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

/**
 * Shrink (never enlarge) a finished composition so it keeps a deliberate margin
 * inside the frame. Builders work in their own natural units; this is the last
 * guard that no projection change can push a composition into the bleed.
 */
function fitComposition(paths, aspect, bounds) {
  const box = bounds || {};
  const left = box.left == null ? 0.05 : box.left;
  const right = aspect - (box.right == null ? 0.05 : box.right);
  const top = box.top == null ? 0.13 : box.top;
  const bottom = box.bottom == null ? 0.91 : box.bottom;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const path of paths) {
    for (const line of path.lines) {
      for (const point of line) {
        if (point[0] < minX) minX = point[0];
        if (point[0] > maxX) maxX = point[0];
        if (point[1] < minY) minY = point[1];
        if (point[1] > maxY) maxY = point[1];
      }
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return paths;

  const width = maxX - minX;
  const height = maxY - minY;
  const roomW = Math.max(1e-6, right - left);
  const roomH = Math.max(1e-6, bottom - top);
  let scale = 1;
  if (width > roomW) scale = Math.min(scale, roomW / width);
  if (height > roomH) scale = Math.min(scale, roomH / height);

  const outside = minX < left || maxX > right || minY < top || maxY > bottom;
  if (!outside && scale >= 1) return paths;

  const sourceX = (minX + maxX) / 2;
  const sourceY = (minY + maxY) / 2;
  const targetX = (left + right) / 2;
  const targetY = (top + bottom) / 2;
  for (const path of paths) {
    for (const line of path.lines) {
      for (const point of line) {
        point[0] = targetX + (point[0] - sourceX) * scale;
        point[1] = targetY + (point[1] - sourceY) * scale;
      }
    }
  }
  return paths;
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

function buildFlow(p, seed, aspect, mode = 'wireframe') {
  const paths = [];
  const rng = createRng(seed ^ 0x9e3779b9);
  const rot = (p.rotation * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const freq = 1.15 + p.scale * 0.026;
  const warp = 0.55 + p.amplitude * 0.0085;
  const count = Math.min(300, Math.round(30 + p.density * 2.6));
  const steps = Math.round(52 + p.complexity * 10);
  const stepLen = 0.0046 + p.scale * 0.000026;
  const margin = 0.025;
  const top = 0.135;
  const bottom = 0.945;
  const fieldSeed = (seed ^ 0x85ebca6b) >>> 0;
  const eddyRng = createRng((seed ^ 0x27d4eb2f) >>> 0);
  const eddyCount = 2 + Math.round(p.complexity * 0.45);
  const eddies = [];
  for (let i = 0; i < eddyCount; i++) {
    eddies.push({
      x: margin + eddyRng() * (aspect - margin * 2),
      y: top + eddyRng() * (bottom - top),
      r: 0.05 + eddyRng() * 0.15,
      strength: (0.6 + eddyRng() * 1.6) * (0.5 + p.amplitude * 0.012),
      sign: eddyRng() < 0.5 ? -1 : 1
    });
  }

  const potential = (x, y) => fbm(x * freq + 4.7, y * freq - 2.3, fieldSeed, 3);
  const eps = 0.008;

  // Velocity = curl of a scalar potential (so streamlines never pile up) plus a
  // rotation-driven drift and a handful of eddies for local convergence.
  function velocity(x, y) {
    let vx = (potential(x, y + eps) - potential(x, y - eps)) / (2 * eps);
    let vy = -(potential(x + eps, y) - potential(x - eps, y)) / (2 * eps);
    const drift = 0.5 + warp * 0.6;
    vx = vx * 0.55 + cosR * drift;
    vy = vy * 0.55 + sinR * drift * 0.72;
    for (const eddy of eddies) {
      const dx = x - eddy.x;
      const dy = y - eddy.y;
      const d2 = dx * dx + dy * dy;
      const fall = Math.exp(-d2 / (2 * eddy.r * eddy.r));
      const inv = 1 / (Math.sqrt(d2) + 0.012);
      vx += -dy * inv * eddy.strength * fall * eddy.sign;
      vy += dx * inv * eddy.strength * fall * eddy.sign;
    }
    return [vx, vy];
  }

  // Seeds come in small bundles: neighbouring streamlines read as one ribbon
  // instead of a dusting of unrelated marks.
  const starts = [];
  let baseX = margin + rng() * (aspect - margin * 2);
  let baseY = top + rng() * (bottom - top);
  for (let i = 0; i < count; i++) {
    if (i % 3 === 0 || !starts.length) {
      if (i % 7 === 0 && eddies.length) {
        const eddy = eddies[i % eddies.length];
        const a = rng() * Math.PI * 2;
        const rr = eddy.r * (0.25 + rng() * 1.05);
        baseX = eddy.x + Math.cos(a) * rr;
        baseY = eddy.y + Math.sin(a) * rr;
      } else {
        baseX = margin + rng() * (aspect - margin * 2);
        baseY = top + rng() * (bottom - top);
      }
    }
    const jitter = 0.012 + rng() * 0.02;
    starts.push([
      clamp(baseX + (rng() - 0.5) * jitter, margin, aspect - margin),
      clamp(baseY + (rng() - 0.5) * jitter, top, bottom)
    ]);
  }

  for (let i = 0; i < starts.length; i++) {
    let x = starts[i][0];
    let y = starts[i][1];
    const line = [[x, y]];
    let speed = 0;
    for (let s = 0; s < steps; s++) {
      const v = velocity(x, y);
      const m = Math.hypot(v[0], v[1]) || 1e-6;
      const len = stepLen * (0.85 + Math.min(1.6, m) * 0.35);
      x += (v[0] / m) * len;
      y += (v[1] / m) * len;
      if (x < margin || x > aspect - margin || y < top || y > bottom) break;
      line.push([x, y]);
      speed += m;
    }
    if (line.length < 8) continue;
    const avg = speed / (line.length - 1);
    const accent = rng() < 0.08;
    paths.push({
      lines: [line],
      closed: false,
      fill: null,
      stroke: accent ? 'accent' : 'ink',
      width: clamp(0.55 + (1 - Math.min(1, avg / 2.2)) * 0.6 + rng() * 0.25, 0.35, 1.9),
      alpha: clamp(0.26 + rng() * 0.32 + (accent ? 0.28 : 0), 0.22, 0.92)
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
  const freq = 1.05 + p.scale * 0.082;
  const octaves = clamp(2 + Math.round(p.complexity * 0.65), 2, 7);
  const levels = clamp(Math.round(10 + p.density * 0.15), 12, 25);
  const rot = (p.rotation * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const seedA = (seed ^ 0x51ed270b) >>> 0;
  const seedB = (seed ^ 0x2545f491) >>> 0;
  const peakRng = createRng((seed ^ 0x7f4a7c15) >>> 0);
  const peakU = -0.22 + peakRng() * 0.36;
  const peakV = -0.22 + peakRng() * 0.36;
  const peakR = 0.16 + peakRng() * 0.2;
  const warp = 0.03 + p.amplitude * 0.0016;
  const amp = 0.42 + p.amplitude * 0.009;
  const left = 0.03;
  const right = aspect - 0.03;
  const top = 0.13;
  const bottom = 0.94;

  // Height field: warped domain + anisotropic sampling so ridges have a real
  // direction, plus one massif and one basin for a legible landform.
  const grid = [];
  let maxH = -Infinity;
  let minH = Infinity;
  for (let j = 0; j < G; j++) {
    const row = [];
    const v0 = j / (G - 1);
    for (let i = 0; i < G; i++) {
      const u0 = i / (G - 1);
      let u = u0 - 0.5;
      let v = v0 - 0.5;
      const wx = fbm(u * 1.9 + 13.7, v * 1.8 - 5.1, seedA, 3) - 0.5;
      const wy = fbm(u * 1.7 - 9.3, v * 2.1 + 7.9, seedB, 3) - 0.5;
      u += wx * warp * 2.4;
      v += wy * warp * 2.4;
      const cs = u * cosR - v * sinR;
      const sn = u * sinR + v * cosR;
      const stretch = 0.72 + 0.4 * Math.sin(rot + 1.1);
      const n1 = fbm(cs * freq, sn * freq * stretch, seedA, octaves);
      const raw = fbm(cs * freq * 2.3 + 11.2, sn * freq * 1.6 - 3.4, seedB, Math.max(2, octaves - 1));
      const ridge = Math.pow(1 - Math.abs(raw * 2 - 1), 1.65);
      const du = u - peakU;
      const dv = v - peakV;
      const peak = Math.exp(-(du * du + dv * dv) / (2 * peakR * peakR));
      const bowl = -Math.exp(-((u + peakU) * (u + peakU) + (v + peakV) * (v + peakV)) /
        (2 * (peakR * 1.5) * (peakR * 1.5))) * 0.3;
      const h = 0.12 + amp * (0.52 * n1 + 0.4 * ridge + 0.42 * peak + bowl);
      row.push(h);
      if (h > maxH) maxH = h;
      if (h < minH) minH = h;
    }
    grid.push(row);
  }

  const span = Math.max(1e-6, maxH - minH);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      grid[j][i] = 0.05 + ((grid[j][i] - minH) / span) * 0.92;
    }
  }

  const paths = [];
  for (let li = 0; li < levels; li++) {
    const level = 0.08 + (li / (levels - 1)) * 0.84;
    const lines = [];
    for (let j = 0; j < G - 1; j++) {
      const y0 = top + (j / G) * (bottom - top);
      const y1 = top + ((j + 1) / G) * (bottom - top);
      for (let i = 0; i < G - 1; i++) {
        const v0 = grid[j][i];
        const v1 = grid[j][i + 1];
        const v2 = grid[j + 1][i + 1];
        const v3 = grid[j + 1][i];
        let code = 0;
        if (v0 >= level) code |= 1;
        if (v1 >= level) code |= 2;
        if (v2 >= level) code |= 4;
        if (v3 >= level) code |= 8;
        if (code === 0 || code === 15) continue;
        const pairs = MARCHING_SQUARES[code];
        if (!pairs.length) continue;
        const x0 = left + (i / G) * (right - left);
        const x1 = left + ((i + 1) / G) * (right - left);
        for (let s = 0; s < pairs.length; s++) {
          const a = edgePoint(pairs[s][0], v0, v1, v2, v3, level, x0, x1, y0, y1);
          const b = edgePoint(pairs[s][1], v0, v1, v2, v3, level, x0, x1, y0, y1);
          lines.push([a, b]);
        }
      }
    }
    if (!lines.length) continue;
    const index = li % 5 === 0;
    const accent = li % 6 === 3;
    paths.push({
      lines,
      closed: false,
      stroke: accent ? 'accent' : 'ink',
      fill: null,
      width: accent ? 0.95 : index ? 0.82 : 0.58,
      alpha: accent ? 0.86 : 0.24 + 0.34 * (li / Math.max(1, levels - 1))
    });
  }

  // A surveyor's cross on the summit: one structural accent, not decoration.
  let peakI = 0;
  let peakJ = 0;
  let best = -Infinity;
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      if (grid[j][i] > best) {
        best = grid[j][i];
        peakI = i;
        peakJ = j;
      }
    }
  }
  const px = left + (peakI / (G - 1)) * (right - left);
  const py = top + (peakJ / (G - 1)) * (bottom - top);
  paths.push({
    lines: [[[px - 0.014, py], [px + 0.014, py]], [[px, py - 0.014], [px, py + 0.014]]],
    closed: false,
    stroke: 'accent',
    fill: null,
    width: 0.75,
    alpha: 0.9
  });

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
  const paths = [];
  const rot = (p.rotation * Math.PI) / 180;
  const cols = clamp(Math.round(5 + p.density / 7), 5, 18);
  const areaX0 = 0.06;
  const areaX1 = aspect - 0.06;
  const areaY0 = 0.14;
  const areaY1 = 0.92;
  const areaW = areaX1 - areaX0;
  const areaH = areaY1 - areaY0;
  const rows = clamp(Math.round(cols * (areaH / areaW)), 4, 18);
  const cw = areaW / cols;
  const ch = areaH / rows;
  const local = Math.min(cw, ch);
  const rng = createRng((seed ^ Math.round(p.density * 7919 + p.complexity * 104729 +
    p.scale * 1299709)) >>> 0);
  const seedA = (seed ^ 0xdeadbeef) >>> 0;
  const regionSeed = (seed ^ 0x1b873593) >>> 0;

  const field = (u, v) => {
    const n = fbm(u * 2.3 + 0.7, v * 2.1 - 1.3, seedA, 3);
    const swirl = Math.sin((u * 0.9 + v * 1.2) * Math.PI * 2 + rot) * 0.5 + 0.5;
    const radial = Math.hypot(u - 0.5, v - 0.52) * 1.55;
    return clamp(0.5 * swirl + 0.35 * (1 - radial) + 0.35 * (n - 0.5) + 0.25, 0, 1);
  };

  const sets = [
    ['circle', 'ring', 'triangle'],
    ['rect', 'bar', 'frame'],
    ['polygon', 'arc', 'ring'],
    ['circle', 'bar', 'polygon'],
    ['rect', 'triangle', 'circle']
  ];
  const familyA = sets[Math.floor(rng() * sets.length)];
  const familyB = sets[Math.floor(rng() * sets.length)];
  const threshold = 0.2 + ((regionSeed % 10) / 10) * 0.12 + (1 - p.density / 100) * 0.12;
  const centers = [];

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols;
      const v = (j + 0.5) / rows;
      const f = field(u, v) + (rng() - 0.5) * 0.08;
      if (f < threshold) continue;
      if (rng() < 0.04) continue;
      const jitter = 0.26 + p.amplitude * 0.004;
      const cx = areaX0 + (i + 0.5 + (rng() - 0.5) * jitter) * cw;
      const cy = areaY0 + (j + 0.5 + (rng() - 0.5) * jitter) * ch;
      let size = local * (0.24 + p.scale * 0.0035) * (0.72 + f * 0.55);
      size *= 0.9 + 0.2 * hash2(i * 7 + 3, j * 11 + 5, regionSeed);
      size = Math.min(size, local * 0.52);
      const angle = rot * 0.4 + Math.atan2(v - 0.52, u - 0.5) * 0.85 + (rng() - 0.5) * 0.5;
      const famSet = f > 0.58 ? familyA : familyB;
      const fam = famSet[(i + j * 3 + Math.floor(f * 3)) % 3];
      const accent = rng() < 0.12;
      const stroke = accent ? 'accent' : 'ink';
      const alpha = clamp(0.5 + f * 0.38, 0.3, 0.92);
      const complexity = p.complexity;
      centers.push([cx, cy]);

      const line = (pts, closed = false, extra = {}) => {
        paths.push({
          lines: [[...pts]],
          closed,
          fill: null,
          stroke,
          width: extra.width == null ? 0.9 : extra.width,
          alpha: extra.alpha == null ? alpha : extra.alpha
        });
      };

      if (fam === 'circle') {
        line(circlePoints(cx, cy, size, 40), true);
        if (complexity >= 5) line(circlePoints(cx, cy, size * 0.52, 32), true, { width: 0.6, alpha: alpha * 0.6 });
      } else if (fam === 'ring') {
        line(circlePoints(cx, cy, size, 40), true);
        line(circlePoints(cx, cy, size * 0.6, 36), true, { width: 0.7, alpha: alpha * 0.8 });
      } else if (fam === 'triangle') {
        line(polygonPoints(cx, cy, size, 3, angle), true);
        if (complexity >= 6) line(polygonPoints(cx, cy, size * 0.45, 3, angle + Math.PI), true, { width: 0.6, alpha: alpha * 0.6 });
      } else if (fam === 'polygon') {
        const sides = 4 + ((i + j) % 4);
        line(polygonPoints(cx, cy, size, sides, angle), true);
        if (complexity >= 7) line(polygonPoints(cx, cy, size * 0.5, sides, angle + 0.3), true, { width: 0.55, alpha: alpha * 0.5 });
      } else if (fam === 'rect') {
        line(rectPoints(cx, cy, size * 1.15, size * 0.8, angle), true);
      } else if (fam === 'bar') {
        line(rectPoints(cx, cy, size * 1.9, size * 0.32, angle), true);
        if (complexity >= 6) line(rectPoints(cx, cy, size * 1.9, size * 0.09, angle), true, { width: 0.55, alpha: alpha * 0.55 });
      } else if (fam === 'arc') {
        line(arcPoints(cx, cy, size * 1.1, angle, angle + 2.35, 22));
        line(arcPoints(cx, cy, size * 0.74, angle + Math.PI, angle + Math.PI + 2.05, 18), false, { width: 0.6, alpha: alpha * 0.7 });
      } else {
        line(rectPoints(cx, cy, size * 1.2, size, angle), true);
        line(rectPoints(cx, cy, size * 0.62, size * 0.5, angle), true, { width: 0.62, alpha: alpha * 0.65 });
      }
    }
  }

  // A few measured connections turn the field of modules into one composition.
  if (p.complexity >= 6 && centers.length >= 4) {
    const links = Math.min(6, 2 + Math.floor(p.complexity / 2));
    for (let k = 0; k < links; k++) {
      const a = centers[Math.floor(rng() * centers.length)];
      const b = centers[Math.floor(rng() * centers.length)];
      if (!a || !b || a === b) continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const d = Math.hypot(dx, dy);
      if (d < local || d > local * 3.2) continue;
      const nx = -dy / d;
      const ny = dx / d;
      paths.push({
        lines: [[
          [a[0] + nx * 0.02, a[1] + ny * 0.02],
          [b[0] + nx * 0.02, b[1] + ny * 0.02]
        ]],
        closed: false,
        fill: null,
        stroke: 'ink',
        width: 0.5,
        alpha: 0.22
      });
    }
  }

  return paths;
}


/* -------------------------------------------------------------------------- */
/* 04 · Silk Sculpture                                                         */
/* -------------------------------------------------------------------------- */

function buildSilk(p, seed, aspect, mode = 'wireframe') {
  const rng = createRng(seed ^ 0x243f6a88);
  const paths = [];
  const sizeK = 0.66 + p.scale * 0.0032;
  const sections = clamp(Math.round(34 + p.density * 1.9), 36, 200);
  const turns = 0.45 + p.complexity * 0.17 + (seed % 7) * 0.03;
  const twistTurns = 0.9 + p.complexity * 0.24;
  const phase0 = (p.rotation * Math.PI) / 180;
  const amp = 0.016 + p.amplitude * 0.0011;
  const rx = Math.min(aspect, 1.15) * 0.28 * sizeK;
  const ry = 0.27 * sizeK;
  const cx = aspect / 2;
  const cy = 0.52;
  const band = 0.05 * sizeK;
  const lightX = -0.42;
  const lightY = -0.91;
  const strands = [];

  for (let k = 0; k < 3; k++) {
    const phase = phase0 + (k * Math.PI * 2) / 3;
    const rMul = 1 + (k - 1) * 0.07;
    const pts = [];
    for (let i = 0; i <= sections; i++) {
      const s = i / sections;
      const th = phase + s * turns * Math.PI * 2;
      const env = Math.pow(Math.max(0.001, Math.sin(Math.PI * s)), 0.5);
      const px = cx + Math.cos(th) * rx * rMul + Math.sin(s * 5.7 + k * 1.3) * amp * env;
      const py = cy + Math.sin(th) * ry + Math.cos(s * 4.3 + k) * amp * 1.6 * env;
      pts.push({ x: px, y: py, th, s, env });
    }
    const sectionsData = [];
    for (let i = 0; i <= sections; i++) {
      const cur = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(sections, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const nx = -ty;
      const ny = tx;
      const fold = phase * 0.6 + cur.s * twistTurns * Math.PI * 2 + k * 1.7;
      const half = band * (0.5 + 0.5 * Math.sin(Math.PI * cur.s + 0.4)) * cur.env +
        band * 0.12;
      const off = half * Math.cos(fold);
      const edge1 = [cur.x + nx * off, cur.y + ny * off];
      const edge2 = [cur.x - nx * off, cur.y - ny * off];
      sectionsData.push({
        edge1,
        edge2,
        mid: [cur.x, cur.y],
        depth: Math.sin(cur.th) + Math.sin(fold) * 0.6,
        alpha: 0.35 + 0.6 * Math.abs(Math.cos(fold))
      });
    }
    strands.push({ sectionsData, k, phase });
  }

  if (mode === 'wireframe') {
    for (const strand of strands) {
      const accent = strand.k === 1;
      const pts = strand.sectionsData.map((d) => d.mid);
      paths.push({
        lines: [pts],
        closed: false,
        fill: null,
        stroke: accent ? 'accent' : 'ink',
        width: accent ? 1.15 : 0.95,
        alpha: accent ? 0.9 : 0.78
      });
      for (const key of ['edge1', 'edge2']) {
        const edge = strand.sectionsData.map((d) => d[key]);
        for (let part = 0; part < 3; part++) {
          const a = Math.floor((part / 3) * (edge.length - 1));
          const b = Math.floor(((part + 1) / 3) * (edge.length - 1)) + 1;
          paths.push({
            lines: [edge.slice(a, b + 1)],
            closed: false,
            fill: null,
            stroke: accent && part === 2 ? 'accent' : 'ink',
            width: 0.45 + part * 0.16,
            alpha: 0.34 + part * 0.12
          });
        }
      }
      const step = Math.max(1, Math.round(sections / 14));
      for (let i = 0; i <= sections; i += step) {
        const d = strand.sectionsData[i];
        paths.push({
          lines: [[d.edge1, d.edge2]],
          closed: false,
          fill: null,
          stroke: accent && i % (step * 4) === 0 ? 'accent' : 'ink',
          width: 0.55,
          alpha: 0.32
        });
      }
    }
    fitComposition(paths, aspect, { left: 0.05, right: 0.05, top: 0.13, bottom: 0.91 });
    return paths;
  }

  // Solid: one continuous quad strip per strand, ordered front-to-back by the
  // pseudo-depth of the helical axis so the three strands interleave.
  const faces = [];
  for (const strand of strands) {
    const data = strand.sectionsData;
    for (let i = 0; i < data.length - 1; i++) {
      const a = data[i];
      const b = data[i + 1];
      const quad = [a.edge1, a.edge2, b.edge2, b.edge1];
      const ex = a.edge2[0] - a.edge1[0];
      const ey = a.edge2[1] - a.edge1[1];
      const el = Math.hypot(ex, ey) || 1;
      const bright = Math.abs((ex * lightX + ey * lightY) / el);
      const alpha = clamp(0.18 + 0.62 * bright + 0.16 * (a.alpha - 0.35), 0.12, 0.96);
      const accent = strand.k === 1 && i % 53 === 17;
      faces.push({
        lines: [quad],
        closed: true,
        fill: accent ? 'accent' : 'ink',
        stroke: null,
        width: 0.35,
        alpha: accent ? 0.9 : alpha,
        depth: (a.depth + b.depth) / 2
      });
    }
  }
  faces.sort((l, r) => l.depth - r.depth);
  for (const face of faces) paths.push(face);

  if (mode === 'hybrid') {
    for (const strand of strands) {
      const data = strand.sectionsData;
      for (const key of ['edge1', 'edge2']) {
        paths.push({
          lines: [data.map((d) => d[key])],
          closed: false,
          fill: null,
          stroke: 'ink',
          width: 0.5,
          alpha: 0.4
        });
      }
      const step = Math.max(1, Math.round(sections / 10));
      for (let i = 0; i <= sections; i += step) {
        const d = data[i];
        paths.push({
          lines: [[d.edge1, d.edge2]],
          closed: false,
          fill: null,
          stroke: 'ink',
          width: 0.4,
          alpha: 0.24
        });
      }
    }
  }

  fitComposition(paths, aspect, { left: 0.05, right: 0.05, top: 0.13, bottom: 0.91 });
  return paths;
}


/* -------------------------------------------------------------------------- */
/* 05 · Terrain Sculpture                                                      */
/* -------------------------------------------------------------------------- */

const ISO_COS = Math.sqrt(3) / 2;
const ISO_SIN = 0.5;

// Section walls along the excavation cut: a solid ink face in filled modes, a
// bare profile line in wireframe. Both sides of the corner are drawn so the
// cut reads as an actual removed volume.
function drawTerrainWalls(paths, sampleHeight, project, cutU, cutV, wireOnly) {
  for (const side of [0, 1]) {
    const samples = 28;
    const top = [];
    const bottom = [];
    for (let s = 0; s <= samples; s++) {
      const t = cutU + (0.5 - cutU) * (s / samples);
      const u = side === 0 ? t : cutU;
      const v = side === 0 ? cutV : t;
      const h = sampleHeight(u, v);
      top.push(project(u, v, h));
      bottom.push(project(u, v, 0));
    }
    if (!wireOnly) {
      const profile = [];
      for (let s = 0; s < top.length; s++) profile.push(top[s]);
      for (let s = bottom.length - 1; s >= 0; s--) profile.push(bottom[s]);
      paths.push({
        lines: [profile],
        closed: true,
        fill: 'ink',
        stroke: null,
        width: 0.35,
        alpha: 0.24
      });
      for (let s = 2; s < bottom.length; s += 4) {
        paths.push({
          lines: [[top[s], bottom[s]]],
          closed: false,
          fill: null,
          stroke: 'ink',
          width: 0.4,
          alpha: 0.16
        });
      }
    }
    paths.push({
      lines: [top],
      closed: false,
      fill: null,
      stroke: 'accent',
      width: 0.85,
      alpha: 0.72
    });
    if (wireOnly) {
      for (let s = 2; s < bottom.length; s += 4) {
        paths.push({
          lines: [[top[s], bottom[s]]],
          closed: false,
          fill: null,
          stroke: 'ink',
          width: 0.4,
          alpha: 0.3
        });
      }
    }
  }
}

function buildTerrain(p, seed, aspect, mode = 'wireframe') {
  const rng = createRng(seed ^ 0x6a09e667);
  const paths = [];
  const ISO_COS = Math.sqrt(3) / 2;
  const ISO_SIN = 0.5;
  const G = Math.round(74 + p.complexity * 5);
  const freq = 1.02 + p.scale * 0.031;
  const octaves = clamp(2 + Math.round(p.complexity * 0.68), 3, 8);
  const levels = clamp(Math.round(10 + p.density * 0.15), 12, 25);
  const ampK = 0.45 + (p.amplitude / 100) * 1.15;
  const rot = (p.rotation * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const seedA = (seed ^ 0xbb67ae85) >>> 0;
  const seedB = (seed ^ 0x3c6ef372) >>> 0;
  const seedC = (seed ^ 0xa54ff53a) >>> 0;
  const rngPeak = createRng(seedC);
  const peakU = -0.28 + rngPeak() * 0.5;
  const peakV = -0.28 + rngPeak() * 0.5;
  const peakR = 0.16 + rngPeak() * 0.2;
  const warp = 0.02 + p.amplitude * 0.0013;
  const K = 0.3 + p.amplitude * 0.0062;
  const S = Math.min((aspect * 0.8) / (2 * ISO_COS), 0.76 / (1 + K));
  const cx = aspect / 2;
  const cy = 0.56;
  const grid = [];
  let maxH = -Infinity;
  let minH = Infinity;

  for (let j = 0; j < G; j++) {
    const row = [];
    const v0 = j / (G - 1) - 0.5;
    for (let i = 0; i < G; i++) {
      const u0 = i / (G - 1) - 0.5;
      const wx = fbm(u0 * 2.1 + 5.3, v0 * 2.3 - 8.1, seedA, 3) - 0.5;
      const wy = fbm(u0 * 2.4 - 3.7, v0 * 1.9 + 6.2, seedB, 3) - 0.5;
      const u = u0 + wx * warp * 3;
      const v = v0 + wy * warp * 3;
      const cs = u * cosR - v * sinR;
      const sn = u * sinR + v * cosR;
      const base = fbm(cs * freq + 1.7, sn * freq * (0.75 + 0.35 * Math.sin(rot + 0.7)) + 4.1, seedA, octaves);
      const detail = fbm(cs * freq * 3.1 - 9.3, sn * freq * 2.7 + 2.2, seedB, 3);
      const ridge = Math.pow(1 - Math.abs(base * 2 - 1), 2.1);
      const du = u - peakU;
      const dv = v - peakV;
      const peak = Math.exp(-(du * du + dv * dv) / (2 * peakR * peakR));
      const grain = Math.abs(Math.sin((cs * 1.4 + sn * 0.9) * 5.4 + (seed % 997) * 0.01)) * 0.05;
      const h = 0.1 + ampK * (0.34 * base + 0.3 * ridge + 0.34 * peak + 0.08 * detail + grain);
      row.push(h);
      if (h > maxH) maxH = h;
      if (h < minH) minH = h;
    }
    grid.push(row);
  }

  const span = Math.max(1e-6, maxH - minH);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) grid[j][i] = 0.06 + ((grid[j][i] - minH) / span) * 0.92;
  }

  function sampleHeight(u, v) {
    const fx = clamp((u + 0.5) * (G - 1), 0, G - 1.0001);
    const fy = clamp((v + 0.5) * (G - 1), 0, G - 1.0001);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const h00 = grid[y0][x0];
    const h10 = grid[y0][x0 + 1];
    const h01 = grid[y0 + 1][x0];
    const h11 = grid[y0 + 1][x0 + 1];
    return (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
  }

  function project(u, v, h) {
    return [cx + (u - v) * ISO_COS * S, cy + (u + v) * ISO_SIN * S - h * K * S];
  }

  const cutU = 0.06 + rng() * 0.1;
  const cutV = 0.06 + rng() * 0.1;
  const insideCut = (u, v) => u > cutU && v > cutV;

  // Site grid: in solid mode it survives only in the exposed section as an
  // excavation grid; in wireframe it reads as the drawing's ground plane.
  const gridPaths = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    gridPaths.push([[project(-0.5 + t, -0.5, 0), project(-0.5 + t, 0.5, 0)]]);
    gridPaths.push([[project(-0.5, -0.5 + t, 0), project(0.5, -0.5 + t, 0)]]);
  }
  for (const line of gridPaths) {
    paths.push({
      lines: line,
      closed: false,
      fill: null,
      stroke: 'ink',
      width: 0.4,
      alpha: mode === 'wireframe' ? 0.22 : 0.14
    });
  }

  if (mode === 'wireframe') {
    // Contours, clipped by the section plane.
    for (let li = 0; li < levels; li++) {
      const level = 0.08 + (li / (levels - 1)) * 0.84;
      const lines = [];
      for (let j = 0; j < G - 1; j++) {
        const u0 = j / (G - 1) - 0.5;
        const u1 = (j + 1) / (G - 1) - 0.5;
        for (let i = 0; i < G - 1; i++) {
          const v0 = i / (G - 1) - 0.5;
          const v1 = (i + 1) / (G - 1) - 0.5;
          if (insideCut((u0 + u1) / 2, (v0 + v1) / 2)) continue;
          const h0 = grid[i][j];
          const h1 = grid[i][j + 1];
          const h2 = grid[i + 1][j + 1];
          const h3 = grid[i + 1][j];
          let code = 0;
          if (h0 >= level) code |= 1;
          if (h1 >= level) code |= 2;
          if (h2 >= level) code |= 4;
          if (h3 >= level) code |= 8;
          if (code === 0 || code === 15) continue;
          const pairs = MARCHING_SQUARES[code];
          if (!pairs.length) continue;
          const ax = u0;
          const bx = u1;
          const ay = v0;
          const by = v1;
          for (let s = 0; s < pairs.length; s++) {
            const a2 = edgePoint(pairs[s][0], h0, h1, h2, h3, level, ax, bx, ay, by);
            const b2 = edgePoint(pairs[s][1], h0, h1, h2, h3, level, ax, bx, ay, by);
            lines.push([project(a2[0], a2[1], level), project(b2[0], b2[1], level)]);
          }
        }
      }
      if (!lines.length) continue;
      const index = li % 5 === 0;
      const accent = li === levels - 1 || li % 7 === 3;
      paths.push({
        lines,
        closed: false,
        fill: null,
        stroke: accent ? 'accent' : 'ink',
        width: accent ? 0.85 : index ? 0.72 : 0.55,
        alpha: accent ? 0.8 : 0.3 + 0.3 * (li / Math.max(1, levels - 1))
      });
    }
    // Section profile and the vertical corner reveal the cut.
    drawTerrainWalls(paths, sampleHeight, project, cutU, cutV, true);
    fitComposition(paths, aspect, { left: 0.05, right: 0.05, top: 0.13, bottom: 0.91 });
    return paths;
  }

  // Solid/hybrid: ten tonal elevation bands, each band one multi-quad path.
  const BANDS = 10;
  const step = Math.max(1, Math.round((G - 1) / 48));
  const bands = [];
  for (let b = 0; b < BANDS; b++) bands.push([]);
  const accents = [];
  for (let j = 0; j + step < G; j += step) {
    const v0 = j / (G - 1) - 0.5;
    const v1 = (j + step) / (G - 1) - 0.5;
    for (let i = 0; i + step < G; i += step) {
      const u0 = i / (G - 1) - 0.5;
      const u1 = (i + step) / (G - 1) - 0.5;
      if (insideCut((u0 + u1) / 2, (v0 + v1) / 2)) continue;
      const h0 = grid[j][i];
      const h1 = grid[j][i + step];
      const h2 = grid[j + step][i + step];
      const h3 = grid[j + step][i];
      const avg = (h0 + h1 + h2 + h3) / 4;
      const band = Math.min(BANDS - 1, Math.floor(avg * BANDS));
      const quad = [
        project(u0, v0, h0),
        project(u1, v0, h1),
        project(u1, v1, h2),
        project(u0, v1, h3)
      ];
      bands[band].push(quad);
      if (band === BANDS - 1) accents.push(quad);
    }
  }
  for (let b = 0; b < BANDS; b++) {
    if (!bands[b].length) continue;
    paths.push({
      lines: bands[b],
      closed: true,
      fill: 'ink',
      stroke: null,
      width: 0.35,
      alpha: 0.2 + 0.66 * Math.pow(b / (BANDS - 1), 0.9)
    });
  }
  if (accents.length) {
    paths.push({
      lines: accents,
      closed: true,
      fill: 'accent',
      stroke: null,
      width: 0.35,
      alpha: 0.9
    });
  }

  drawTerrainWalls(paths, sampleHeight, project, cutU, cutV, false);

  // Contour lines sit over the plates in both filled modes; hybrid keeps them
  // brighter so the drawing layer stays legible.
  for (let li = 0; li < levels; li++) {
    const level = 0.08 + (li / (levels - 1)) * 0.84;
    const lines = [];
    for (let j = 0; j < G - 1; j++) {
      const u0 = j / (G - 1) - 0.5;
      const u1 = (j + 1) / (G - 1) - 0.5;
      for (let i = 0; i < G - 1; i++) {
        const v0 = i / (G - 1) - 0.5;
        const v1 = (i + 1) / (G - 1) - 0.5;
        if (insideCut((u0 + u1) / 2, (v0 + v1) / 2)) continue;
        const h0 = grid[i][j];
        const h1 = grid[i][j + 1];
        const h2 = grid[i + 1][j + 1];
        const h3 = grid[i + 1][j];
        let code = 0;
        if (h0 >= level) code |= 1;
        if (h1 >= level) code |= 2;
        if (h2 >= level) code |= 4;
        if (h3 >= level) code |= 8;
        if (code === 0 || code === 15) continue;
        const pairs = MARCHING_SQUARES[code];
        if (!pairs.length) continue;
        for (let s = 0; s < pairs.length; s++) {
          const a2 = edgePoint(pairs[s][0], h0, h1, h2, h3, level, u0, u1, v0, v1);
          const b2 = edgePoint(pairs[s][1], h0, h1, h2, h3, level, u0, u1, v0, v1);
          lines.push([project(a2[0], a2[1], level), project(b2[0], b2[1], level)]);
        }
      }
    }
    if (!lines.length) continue;
    const index = li % 5 === 0;
    const accent = li % 7 === 3;
    paths.push({
      lines,
      closed: false,
      fill: null,
      stroke: accent ? 'accent' : 'ink',
      width: accent ? 0.8 : index ? 0.66 : 0.48,
      alpha: mode === 'hybrid' ? (accent ? 0.8 : 0.42) : (accent ? 0.6 : 0.22)
    });
  }

  fitComposition(paths, aspect, { left: 0.05, right: 0.05, top: 0.13, bottom: 0.91 });
  return paths;
}


/* -------------------------------------------------------------------------- */
/* 06 · Architectonic                                                          */
/* -------------------------------------------------------------------------- */

function buildArch(p, seed, aspect, mode = 'wireframe') {
  const seedMix = (seed ^ Math.round(p.scale * 7919 + p.complexity * 104729 +
    p.density * 1299709 + p.amplitude * 15485863)) >>> 0;
  const rng = createRng(seedMix);
  const paths = [];
  const rot = (p.rotation * Math.PI) / 180;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const ISO_COS = Math.sqrt(3) / 2;
  const ISO_SIN = 0.5;
  const density = p.density / 100;
  const amp = p.amplitude / 100;
  const siteR = 0.24 + (p.scale / 100) * 0.22;
  const Hmax = 0.46 + amp * 0.82;
  const levels = clamp(Math.round(9 + p.complexity * 0.9), 10, 18);
  const towerCount = clamp(Math.round(3 + p.complexity / 4.2), 3, 5);
  const segs = clamp(Math.round(8 + p.complexity * 0.45), 8, 13);
  const reach = siteR + 0.14;
  const S0 = Math.min((aspect * 0.78) / (3.4641 * reach), 0.76 / (2 * reach + Hmax));
  const cx = aspect / 2;
  const offsetY = 0.35 * Hmax * S0;
  const towers = [];
  const dominant = Math.floor(rng() * towerCount);
  const arche = Math.floor(rng() * 4);
  const dirBase = rot + (rng() - 0.5) * 0.5;

  function project(u, v, z) {
    const ru = u * cosR - v * sinR;
    const rv = u * sinR + v * cosR;
    return [cx + (ru - rv) * ISO_COS * S0, 0.52 + (ru + rv) * ISO_SIN * S0 - z * S0 + offsetY];
  }
  function depthOf(u, v, z) {
    const ru = u * cosR - v * sinR;
    const rv = u * sinR + v * cosR;
    return (ru + rv) * 1000 + z * 90;
  }

  const spots = [];
  if (arche === 0) {
    for (let i = 0; i < towerCount; i++) {
      const a = i * 2.39996 + rng() * 0.5 + rot * 0.5;
      const rr = siteR * (0.16 + 0.62 * Math.sqrt((i + 0.55) / towerCount));
      spots.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
  } else if (arche === 1) {
    for (let i = 0; i < towerCount; i++) {
      const t = towerCount === 1 ? 0 : (i / (towerCount - 1) - 0.5);
      const along = t * siteR * 1.55;
      const side = (rng() - 0.5) * siteR * 0.34;
      spots.push([
        Math.cos(dirBase) * along - Math.sin(dirBase) * side,
        Math.sin(dirBase) * along + Math.cos(dirBase) * side
      ]);
    }
  } else if (arche === 2) {
    for (let i = 0; i < towerCount; i++) {
      const a = (i / towerCount) * Math.PI * 2 + rot + (rng() - 0.5) * 0.3;
      const rr = siteR * (0.58 + rng() * 0.14);
      spots.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
  } else {
    for (let i = 0; i < towerCount; i++) {
      const g = i % 2 === 0 ? -1 : 1;
      const a = rot + g * (0.55 + rng() * 0.4) + Math.floor(i / 2) * 0.5;
      const rr = siteR * (0.48 + Math.floor(i / 2) * 0.2 + rng() * 0.12);
      spots.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
  }
  for (let i = 0; i < spots.length; i++) {
    for (let j = 0; j < i; j++) {
      const dx = spots[i][0] - spots[j][0];
      const dy = spots[i][1] - spots[j][1];
      const d = Math.hypot(dx, dy) || 1e-4;
      const minD = siteR * 0.33;
      if (d < minD) {
        const push = ((minD - d) / d) * 1.02;
        spots[i][0] += dx * push;
        spots[i][1] += dy * push;
      }
    }
    const mag = Math.hypot(spots[i][0], spots[i][1]);
    const cap = siteR * 0.8;
    if (mag > cap) {
      spots[i][0] = (spots[i][0] / mag) * cap;
      spots[i][1] = (spots[i][1] / mag) * cap;
    }
  }

  for (let i = 0; i < towerCount; i++) {
    const tall = i === dominant;
    const hRaw = tall ? 0.74 + rng() * 0.26 : 0.22 + rng() * 0.52;
    towers.push({
      x: spots[i][0],
      y: spots[i][1],
      r: (0.05 + rng() * 0.03) * (0.8 + density * 0.5),
      h: hRaw * Hmax,
      taper: 0.58 + rng() * 0.24,
      twist: (rot * 0.5 + (rng() - 0.5) * 0.9) * (0.5 + density * 1.1) +
        (rng() < 0.5 ? -1 : 1) * (0.3 + p.complexity * 0.12) * (0.7 + rng() * 0.6),
      n: 2 + rng() * 2.8,
      leanX: Math.cos(rng() * Math.PI * 2) * (0.015 + rng() * 0.04) * (0.45 + amp),
      leanY: Math.sin(rng() * Math.PI * 2) * (0.015 + rng() * 0.04) * (0.45 + amp),
      crown: rng() < 0.35 ? 1.12 + rng() * 0.08 : 1,
      terraces: [0.32 + rng() * 0.1, 0.6 + rng() * 0.1],
      tall
    });
  }

  function towerPoint(tw, t, seg, mul = 1) {
    const z = tw.h * t;
    let rad = tw.r * (tw.taper + (1 - tw.taper) * Math.pow(1 - t, 1.25));
    if (tw.crown > 1) {
      const f = Math.max(0, (t - 0.84) / 0.16);
      rad *= 1 + (tw.crown - 1) * f * f;
    }
    rad *= mul;
    const ang = (seg / segs) * Math.PI * 2 + tw.twist * Math.pow(t, 1.15);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const rr = rad / Math.pow(Math.pow(Math.abs(ca), tw.n) + Math.pow(Math.abs(sa), tw.n), 1 / tw.n);
    const sway = Math.pow(t, 1.6);
    return [tw.x + sa * rr + tw.leanX * sway, tw.y + ca * rr + tw.leanY * sway, z];
  }

  const vertex = (tw, t, seg, mul = 1) => {
    const q = towerPoint(tw, t, seg, mul);
    return { u: q[0], v: q[1], z: q[2], p: project(q[0], q[1], q[2]) };
  };

  const podiumR = siteR * (0.98 + rng() * 0.08);
  const podiumIn = podiumR * (0.5 + rng() * 0.14);
  const podiumH = 0.028 + density * 0.04;
  const podiumSegs = 24;

  if (mode === 'wireframe') {
    for (let r = 1; r <= 3; r++) {
      const rad = podiumR * (0.36 + r * 0.22);
      const ring = [];
      for (let s = 0; s < podiumSegs; s++) {
        const a = (s / podiumSegs) * Math.PI * 2;
        ring.push(project(Math.cos(a) * rad, Math.sin(a) * rad, 0));
      }
      ring.push(ring[0]);
      paths.push({
        lines: [ring],
        closed: false,
        fill: null,
        stroke: 'ink',
        width: 0.45,
        alpha: 0.16 + r * 0.05
      });
    }
    for (let s = 0; s < 12; s++) {
      const a = (s / 12) * Math.PI * 2 + rot * 0.3;
      paths.push({
        lines: [[
          project(Math.cos(a) * podiumR * 0.2, Math.sin(a) * podiumR * 0.2, 0),
          project(Math.cos(a) * podiumR * 1.04, Math.sin(a) * podiumR * 1.04, 0)
        ]],
        closed: false,
        fill: null,
        stroke: 'ink',
        width: 0.4,
        alpha: 0.14
      });
    }
    for (const rad of [podiumR, podiumIn]) {
      const ring = [];
      for (let s = 0; s <= podiumSegs; s++) {
        const a = (s / podiumSegs) * Math.PI * 2;
        ring.push(project(Math.cos(a) * rad, Math.sin(a) * rad, podiumH));
      }
      paths.push({
        lines: [ring],
        closed: false,
        fill: null,
        stroke: 'ink',
        width: 0.7,
        alpha: 0.55
      });
    }
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2 + rot * 0.3;
      paths.push({
        lines: [[
          project(Math.cos(a) * podiumIn, Math.sin(a) * podiumIn, podiumH),
          project(Math.cos(a) * podiumR, Math.sin(a) * podiumR, podiumH)
        ]],
        closed: false,
        fill: null,
        stroke: 'ink',
        width: 0.4,
        alpha: 0.3
      });
    }
    for (const tw of towers) {
      for (let l = 0; l <= levels; l += 2) {
        const t = l / levels;
        const ring = [];
        for (let s = 0; s <= segs; s++) ring.push(vertex(tw, t, s).p);
        paths.push({
          lines: [ring],
          closed: false,
          fill: null,
          stroke: l === levels && tw.tall ? 'accent' : 'ink',
          width: 0.55 + t * 0.35,
          alpha: 0.28 + t * 0.4
        });
      }
      for (let s = 0; s < segs; s += 2) {
        const fin = [];
        for (let k = 0; k <= 5; k++) fin.push(vertex(tw, k / 5, s).p);
        paths.push({
          lines: [fin],
          closed: false,
          fill: null,
          stroke: 'ink',
          width: s % 4 === 0 ? 0.7 : 0.45,
          alpha: s % 4 === 0 ? 0.42 : 0.24
        });
      }
      for (const t of tw.terraces) {
        const ring = [];
        for (let s = 0; s <= segs; s++) ring.push(vertex(tw, t, s, 1.18).p);
        paths.push({
          lines: [ring],
          closed: false,
          fill: null,
          stroke: tw.tall ? 'accent' : 'ink',
          width: 0.75,
          alpha: 0.55
        });
      }
    }
  } else {
    const faces = [];
    const addFace = (pts, alpha, depth, fill = 'ink', accent = false) => {
      faces.push({
        lines: [pts],
        closed: true,
        fill: accent ? 'accent' : fill,
        stroke: null,
        width: 0.35,
        alpha,
        depth
      });
    };
    // Plinth: the site is a carved base, not a floating cluster.
    const plinth = [];
    for (let s = 0; s < podiumSegs; s++) {
      const a = (s / podiumSegs) * Math.PI * 2;
      plinth.push(project(Math.cos(a) * podiumR * 1.06, Math.sin(a) * podiumR * 1.06, 0));
    }
    addFace(plinth, 0.1, -1e6);

    for (let s = 0; s < podiumSegs; s++) {
      const a0 = (s / podiumSegs) * Math.PI * 2;
      const a1 = ((s + 1) / podiumSegs) * Math.PI * 2;
      const cxA = Math.cos((a0 + a1) / 2);
      const cyA = Math.sin((a0 + a1) / 2);
      const light = Math.abs(cxA * -0.42 + cyA * -0.91) * 0.28;
      const o0 = project(Math.cos(a0) * podiumR, Math.sin(a0) * podiumR, podiumH);
      const o1 = project(Math.cos(a1) * podiumR, Math.sin(a1) * podiumR, podiumH);
      const i0 = project(Math.cos(a0) * podiumIn, Math.sin(a0) * podiumIn, podiumH);
      const i1 = project(Math.cos(a1) * podiumIn, Math.sin(a1) * podiumIn, podiumH);
      const ob0 = project(Math.cos(a0) * podiumR, Math.sin(a0) * podiumR, 0);
      const ob1 = project(Math.cos(a1) * podiumR, Math.sin(a1) * podiumR, 0);
      const ib0 = project(Math.cos(a0) * podiumIn, Math.sin(a0) * podiumIn, 0);
      const ib1 = project(Math.cos(a1) * podiumIn, Math.sin(a1) * podiumIn, 0);
      const depth = depthOf(cxA * podiumR, cyA * podiumR, podiumH * 0.5);
      addFace([o0, o1, i1, i0], 0.5 + light, depth + 2);
      addFace([o0, o1, ob1, ob0], 0.34 + light, depth + 1);
      addFace([i0, i1, ib1, ib0], 0.26 + light * 0.6, depth);
    }

    for (const tw of towers) {
      for (let l = 0; l < levels; l++) {
        const t0 = l / levels;
        const t1 = (l + 1) / levels;
        for (let s = 0; s < segs; s++) {
          const a = vertex(tw, t0, s);
          const b = vertex(tw, t0, s + 1);
          const c = vertex(tw, t1, s + 1);
          const d = vertex(tw, t1, s);
          const ex = b.p[0] - a.p[0];
          const ey = b.p[1] - a.p[1];
          const el = Math.hypot(ex, ey) || 1;
          const bright = Math.abs((ex * -0.42 + ey * -0.91) / el);
          const alpha = clamp(0.24 + 0.5 * bright + 0.14 * t1, 0.16, 0.92);
          const depth = (depthOf(a.u, a.v, a.z) + depthOf(b.u, b.v, b.z) +
            depthOf(c.u, c.v, c.z) + depthOf(d.u, d.v, d.z)) / 4;
          addFace([a.p, b.p, c.p, d.p], alpha, depth);
        }
      }
      const roof = [];
      for (let s = 0; s < segs; s++) roof.push(vertex(tw, 1, s).p);
      const roofDepth = depthOf(tw.x, tw.y, tw.h) + 50;
      addFace(roof, tw.tall ? 0.96 : 0.62, roofDepth, 'ink', tw.tall);
      for (const t of tw.terraces) {
        if (t >= 1) continue;
        const ring = [];
        for (let s = 0; s < segs; s++) ring.push(vertex(tw, t, s, 1.18).p);
        const depth = depthOf(tw.x, tw.y, tw.h * t) + 5;
        addFace(ring, 0.5, depth);
      }
    }

    faces.sort((l, r) => l.depth - r.depth);
    for (const face of faces) paths.push(face);

    if (mode === 'hybrid') {
      const linePath = (pts, width, alpha, stroke = 'ink') => {
        paths.push({
          lines: [pts],
          closed: false,
          fill: null,
          stroke,
          width,
          alpha
        });
      };
      for (const tw of towers) {
        for (let l = 0; l <= levels; l += 3) {
          const t = l / levels;
          const ring = [];
          for (let s = 0; s <= segs; s++) ring.push(vertex(tw, t, s).p);
          linePath(ring, 0.5 + t * 0.3, 0.24 + t * 0.26);
        }
        for (let s = 0; s < segs; s += 2) {
          const fin = [];
          for (let k = 0; k <= 4; k++) fin.push(vertex(tw, k / 4, s).p);
          linePath(fin, 0.45, 0.2);
        }
        for (const t of tw.terraces) {
          const ring = [];
          for (let s = 0; s <= segs; s++) ring.push(vertex(tw, t, s, 1.18).p);
          linePath(ring, 0.7, 0.55, tw.tall ? 'accent' : 'ink');
        }
      }
    }
  }

  fitComposition(paths, aspect, { left: 0.05, right: 0.05, top: 0.13, bottom: 0.91 });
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
