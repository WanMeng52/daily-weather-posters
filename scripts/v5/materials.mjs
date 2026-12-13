/**
 * V5.1 素材图片系统 — 本地素材板 + 外部素材（复用旧引擎 fetchPhoto 的抓取/缓存）
 *
 * 设计原则
 * - 素材是「可选层」：只有 4 个接入流派 + 部分候选启用，其余流派保持字体/图形。
 * - 全部素材在渲染时被风格化（灰度/双色调/半调/海报化/正片叠底/网点/扫描线/颗粒），
 *   永不原图直贴；文字可读性仍由引擎的 computeProtection 遮罩兜底。
 * - 外部图片来源复用 scripts/generate_daily.mjs 里既有的 fetchPhoto（Unsplash CDN +
 *   本地 assets/ 缓存 + 本地图池兜底），本模块不自己发请求、不引入新 API。
 * - 外部获取失败不阻断日更：调用方拿不到 remote 素材时，这里回落本地素材板，
 *   本地板也没有时该候选就是无图排版（程序化图形即兜底）。
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CATALOG_PATH = join(ROOT, 'assets', 'materials', 'catalog.json');

export const MATERIAL_VERSION = '5.1.0';

function readCatalog() {
  try {
    const doc = JSON.parse(readFileSync(CATALOG_PATH, 'utf8'));
    return doc && Array.isArray(doc.materials) ? doc : { materials: [] };
  } catch {
    return { materials: [] };
  }
}

const CATALOG = readCatalog();
export const CATEGORIES = ['architecture', 'nature', 'texture', 'object', 'abstract'];
export const MATERIALS = CATALOG.materials.slice();

/** 画布逻辑尺寸（与 .p 的 560×aspect-ratio:9/16 对应） */
export const CANVAS_W = 560;
export const CANVAS_H = Math.round((560 * 16) / 9);

/** 图像角色 → 版面矩形（560×996 坐标系）。z-index 1：在艺术层之上、保护遮罩之下。 */
export const ROLES = {
  'editorial-hero': {
    role: 'editorial-hero',
    rect: { x: 0, y: 0, w: 560, h: 548 },
    clip: '',
    label: '编辑主图带',
  },
  'hero-image': {
    role: 'hero-image',
    rect: { x: 0, y: 0, w: 560, h: 470 },
    clip: '',
    label: '主图带',
  },
  'background-image': {
    role: 'background-image',
    rect: { x: 0, y: 0, w: 560, h: CANVAS_H },
    clip: '',
    label: '满版底图',
  },
  'collage-cutout': {
    role: 'collage-cutout',
    rect: { x: 206, y: 96, w: 344, h: 442 },
    clip: 'polygon(0 0, 100% 0, 100% 92%, 46% 100%, 0 84%)',
    label: '拼贴剪影',
  },
  'texture-overlay': {
    role: 'texture-overlay',
    rect: { x: 0, y: 0, w: 560, h: CANVAS_H },
    clip: '',
    label: '纹理叠层',
  },
};

/** 风格化处理：每项 = 图层组合 + plate 滤镜 + 混合模式。 */
export const TREATMENTS = {
  halftone: {
    plate: 'grayscale(1) contrast(1.22) brightness(1.02)',
    blend: 'multiply',
    opacity: 0.42,
    dots: true,
    duo: false,
    scan: false,
    ghost: false,
    vintage: false,
  },
  'halftone-duotone': {
    plate: 'grayscale(1) contrast(1.3)',
    blend: 'multiply',
    opacity: 0.44,
    dots: true,
    duo: true,
    scan: false,
    ghost: false,
    vintage: true,
  },
  duotone: {
    plate: 'grayscale(1) contrast(1.1)',
    blend: 'multiply',
    opacity: 0.36,
    dots: false,
    duo: true,
    scan: false,
    ghost: false,
    vintage: false,
  },
  'duotone-split': {
    plate: 'grayscale(1) contrast(1.34)',
    blend: 'normal',
    opacity: 0.55,
    dots: false,
    duo: true,
    scan: false,
    ghost: false,
    vintage: true,
    split: true,
  },
  posterize: {
    plate: 'grayscale(1) contrast(1.36) url(#v5-post)',
    blend: 'multiply',
    opacity: 0.34,
    dots: false,
    duo: true,
    scan: false,
    ghost: false,
    vintage: false,
    post: true,
  },
  'posterize-scan': {
    plate: 'grayscale(1) contrast(1.4) url(#v5-post)',
    blend: 'screen',
    opacity: 0.3,
    dots: false,
    duo: true,
    scan: true,
    ghost: true,
    post: true,
  },
  'grayscale-contrast': {
    plate: 'grayscale(1) contrast(1.1) brightness(1.03)',
    blend: 'normal',
    opacity: 0.38,
  },
  'duotone-mute': {
    plate: 'grayscale(1) contrast(1.04)',
    blend: 'multiply',
    opacity: 0.3,
    duo: true,
  },
  'rgb-shift': {
    plate: 'grayscale(1) contrast(1.3) url(#v5-post)',
    blend: 'screen',
    opacity: 0.34,
    ghost: true,
    scan: true,
    post: true,
  },
};

/**
 * 深色海报上 multiply 会把照片压成黑块（V5.1.1 实测：预览几乎看不到素材）。
 * 深色底改用 screen / normal 提亮，并略提不透明度；同一份计算同时供渲染
 * 与 materialTextSafe 使用，避免"门禁算的"和"实际看到的"不一致。
 */
export function materialVisual(mat, pal = {}) {
  const treat = TREATMENTS[mat.treatment] || TREATMENTS.duotone || {};
  const dark = String(pal.mode || 'dark') !== 'paper';
  let blend = treat.blend || 'multiply';
  let opacity = treat.opacity ?? 0.36;
  if (dark) {
    if (blend === 'multiply') blend = 'screen';
    opacity = Math.min(0.72, opacity + (blend === 'screen' ? 0.18 : 0.14));
  }
  return { treat, blend, opacity, dark };
}

/**
 * V5.4：摄影从“可选装饰层”升级为“构图驱动层”，全部流派都接入素材策略。
 * 注意：每日 slot 的方向（editorial/collage/computational）由引擎强制，
 * 此表只决定同一流派在普通候选里的摄影权重与处理方式。
 * remote: 沿用既有 fetchPhoto 结果（失败自动回本地板），本版不新增抓取逻辑。
 */
const PLAN_TEMPLATE = {
  swiss: { categories: { architecture: 1.25, object: 1, texture: 0.9 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.52 },
  'swiss-intl': { categories: { architecture: 1.3, object: 1, texture: 0.9 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'halftone'], remote: true, maxCoverage: 0.52 },
  editorial: { categories: { architecture: 1.2, nature: 1, object: 1, texture: 0.7 }, roles: ['editorial-hero'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.55 },
  bauhaus: { categories: { architecture: 1.3, object: 1.2, abstract: 1 }, roles: ['collage-cutout', 'background-image'], treatments: ['posterize', 'halftone-duotone'], remote: true, maxCoverage: 0.58 },
  'bauhaus-min': { categories: { architecture: 1.2, object: 1.2, texture: 1 }, roles: ['collage-cutout', 'background-image'], treatments: ['posterize', 'duotone'], remote: true, maxCoverage: 0.55 },
  constructivism: { categories: { architecture: 1.5, object: 1 }, roles: ['collage-cutout'], treatments: ['duotone-split', 'posterize'], remote: true, maxCoverage: 0.42 },
  'ru-construct': { categories: { architecture: 1.5, object: 1.1 }, roles: ['collage-cutout', 'background-image'], treatments: ['duotone-split', 'posterize'], remote: true, maxCoverage: 0.55 },
  brutalism: { categories: { architecture: 1.6, texture: 1.2 }, roles: ['background-image', 'collage-cutout'], treatments: ['posterize', 'halftone'], remote: true, maxCoverage: 0.7 },
  'op-art': { categories: { abstract: 1.6, texture: 1.2 }, roles: ['background-image', 'texture-overlay'], treatments: ['posterize', 'halftone'], remote: true, maxCoverage: 0.8 },
  'acid-pop': { categories: { abstract: 1.5, object: 1.1 }, roles: ['collage-cutout', 'background-image'], treatments: ['posterize', 'rgb-shift'], remote: true, maxCoverage: 0.75 },
  'glitch-art': { categories: { abstract: 1.6, texture: 1.2, architecture: 0.7 }, roles: ['texture-overlay', 'background-image'], treatments: ['posterize-scan', 'rgb-shift'], remote: true, maxCoverage: 0.85 },
  risograph: { categories: { architecture: 1.2, object: 1, nature: 0.8, texture: 0.8 }, roles: ['background-image', 'collage-cutout'], treatments: ['halftone-duotone', 'halftone', 'duotone'], remote: true, maxCoverage: 0.62 },
  'avant-collage': { categories: { texture: 1.3, object: 1.1, architecture: 1 }, roles: ['collage-cutout', 'background-image'], treatments: ['duotone-split', 'halftone-duotone'], remote: true, maxCoverage: 0.62 },
  memphis: { categories: { object: 1.2, abstract: 1.3, texture: 1 }, roles: ['collage-cutout', 'background-image'], treatments: ['duotone', 'posterize'], remote: true, maxCoverage: 0.6 },
  'memphis-max': { categories: { object: 1.2, abstract: 1.4 }, roles: ['collage-cutout', 'background-image'], treatments: ['duotone', 'posterize'], remote: true, maxCoverage: 0.65 },
  maximalism: { categories: { texture: 1.4, architecture: 1.1 }, roles: ['collage-cutout', 'background-image'], treatments: ['duotone-split', 'posterize'], remote: true, maxCoverage: 0.68 },
  deconstructivism: { categories: { architecture: 1.4, texture: 1.2 }, roles: ['collage-cutout', 'background-image'], treatments: ['duotone-split', 'posterize-scan'], remote: true, maxCoverage: 0.62 },
  futurism: { categories: { architecture: 1.5, object: 1 }, roles: ['editorial-hero', 'background-image'], treatments: ['duotone-split', 'posterize-scan'], remote: true, maxCoverage: 0.56 },
  wasteland: { categories: { nature: 1.4, architecture: 1.1, texture: 1.2 }, roles: ['background-image', 'editorial-hero'], treatments: ['grayscale-contrast', 'duotone-split'], remote: true, maxCoverage: 0.6 },
  terminal: { categories: { architecture: 1.3, abstract: 1.2 }, roles: ['background-image', 'texture-overlay'], treatments: ['posterize-scan', 'rgb-shift'], remote: true, maxCoverage: 0.7 },
  cyberpunk: { categories: { architecture: 1.3, abstract: 1.4 }, roles: ['collage-cutout', 'background-image'], treatments: ['rgb-shift', 'duotone-split'], remote: true, maxCoverage: 0.68 },
  'arch-space': { categories: { architecture: 1.6, texture: 0.8 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.56 },
  isometric: { categories: { architecture: 1.6, object: 1 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.5 },
  'art-deco': { categories: { architecture: 1.5, object: 1.1 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.52 },
  'oriental-min': { categories: { nature: 1.5, texture: 1.1 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.46 },
  'neo-chinese': { categories: { nature: 1.4, architecture: 1.1 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.5 },
  'wabi-sabi': { categories: { texture: 1.5, nature: 1.2 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone'], remote: true, maxCoverage: 0.46 },
  minimalism: { categories: { architecture: 1.2, texture: 1.1 }, roles: ['editorial-hero', 'background-image'], treatments: ['grayscale-contrast', 'duotone-mute'], remote: true, maxCoverage: 0.42 },
  parametric: { categories: { abstract: 1.5, architecture: 1.1 }, roles: ['background-image', 'texture-overlay'], treatments: ['posterize', 'rgb-shift'], remote: true, maxCoverage: 0.7 },
  glassmorphism: { categories: { abstract: 1.5, texture: 1.3 }, roles: ['background-image', 'texture-overlay'], treatments: ['duotone', 'posterize'], remote: true, maxCoverage: 0.66 },
  neumorphism: { categories: { abstract: 1.4, texture: 1.3 }, roles: ['background-image', 'texture-overlay'], treatments: ['duotone-mute', 'grayscale-contrast'], remote: true, maxCoverage: 0.58 },
};

export const PLAN_BY_STYLE = Object.fromEntries(
  Object.entries(PLAN_TEMPLATE).map(([id, plan]) => [id, { id, ...plan }]),
);

/** V5.4：不再有“明令不加主摄影”的流派；computational 方向在引擎层主动留空。 */
export const NO_MATERIAL_STYLES = new Set([]);

export function materialPlan(styleId) {
  const id = String(styleId || '').toLowerCase();
  if (!id || NO_MATERIAL_STYLES.has(id)) return null;
  return PLAN_BY_STYLE[id] || null;
}

/* ---------------------------- 确定性哈希 ---------------------------- */

function hash32(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickWeighted(entries, seed) {
  const total = entries.reduce((a, e) => a + e.weight, 0);
  if (!total) return entries[0] && entries[0].key;
  let roll = (hash32(seed) % 10000) / 10000 * total;
  for (const e of entries) {
    roll -= e.weight;
    if (roll <= 0) return e.key;
  }
  return entries[entries.length - 1].key;
}

/* ------------------------- 天气 / 季节 倾向 ------------------------- */

function seasonOf(sig) {
  const s = String((sig && sig.season) || '').toLowerCase();
  if (/spring|春/.test(s)) return 'spring';
  if (/summer|夏/.test(s)) return 'summer';
  if (/autumn|fall|秋/.test(s)) return 'autumn';
  if (/winter|冬/.test(s)) return 'winter';
  return 'mid';
}

/**
 * 天气 → 明度倾向：晴热选浅调，雨雪阴选深/中调。
 * 只作为候选板的排序偏好，不改变素材分类与最终可选池。
 */
function tonePreference(sig) {
  const code = Number(sig && sig.code);
  const sky = String((sig && sig.sky) || '');
  const season = seasonOf(sig);
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code) || /雨|雪/.test(sky)) {
    return ['dark', 'mid'];
  }
  if ([0, 1].includes(code) || /晴/.test(sky)) {
    return season === 'summer' ? ['light', 'mid'] : ['mid', 'light'];
  }
  return season === 'autumn' || season === 'winter' ? ['mid', 'dark'] : ['mid', 'light'];
}

/* ------------------------------ 选择 ------------------------------ */

function attributionForLocal(plate) {
  return {
    source: 'local-pool',
    license: 'Unsplash License（已提交于仓库的本地素材板，离线可用）',
    pageUrl: plate.source ? `https://unsplash.com/photos/${(String(plate.source).match(/(photo-[0-9]{10,}-[0-9a-z]+)/i) || [])[1] || ''}` : '',
    photoId: (String(plate.source || '').match(/(photo-[0-9]{10,}-[0-9a-z]+)/i) || [])[1] || null,
    author: plate.author || null,
    authorNote: plate.author ? null : '旧版 CDN 流程只保存 photo id；作者名可在 Unsplash 页面按 id 查得',
  };
}

function localCandidates(plan, sig) {
  const pref = tonePreference(sig);
  return MATERIALS
    .filter((m) => plan.categories[m.category] != null)
    .map((m) => ({
      plate: m,
      weight: plan.categories[m.category] * (pref.includes(m.tone) ? 1.35 : 0.85),
    }))
    .filter((e) => e.weight > 0);
}

function buildLocalMaterial(plan, seed, sig, used, overrides = null) {
  const pool = localCandidates(plan, sig);
  if (!pool.length) return null;
  const candidates = pool.filter((e) => !used.has(e.plate.id));
  const usable = candidates.length ? candidates : pool;
  const roles = overrides && overrides.roles && overrides.roles.length ? overrides.roles : plan.roles;
  const treatments = overrides && overrides.treatments && overrides.treatments.length
    ? overrides.treatments
    : plan.treatments;
  const role = roles[hash32(`${seed}:role`) % roles.length];
  const treatment = treatments[hash32(`${seed}:treat`) % treatments.length];
  const pickedId = pickWeighted(usable.map((e) => ({ key: e.plate.id, weight: e.weight })), `${seed}:plate`);
  const plate = usable.find((e) => e.plate.id === pickedId)?.plate || usable[0].plate;
  return {
    id: plate.id,
    kind: 'plate',
    category: plate.category,
    tone: plate.tone,
    luma: plate.luma,
    file: plate.file,
    role,
    treatment,
    plan: plan.id,
    fallback: false,
    attribution: attributionForLocal(plate),
  };
}

/**
 * 解析一个槽位的素材计划（同步）。
 * @param {object} o
 * @param {string} o.styleId
 * @param {string} o.seed        日期+流派+天气签名，保证同种子同结果
 * @param {object} o.sig         weatherSignature 结果（code/season/sky/temp）
 * @param {Set}    o.used        当日已用素材 id
 * @param {object} o.remote      可选：{ path, photoId, author } —— 外部抓取成功的结果
 * @param {number} o.count      候选数，默认 4
 * @returns {Array<object|null>} 每个候选对应一个素材描述（null = 纯排版候选）
 */
export function resolveMaterialSlots({
  styleId, seed = '', sig = {}, used = new Set(), remote = null, count = 4,
  direction = null, materialMode = 'auto', roles = null, treatments = null,
} = {}) {
  const plan = materialPlan(styleId);
  const out = new Array(count).fill(null);
  if (!plan) return out;
  // V5.4：computational 方向必须保持“原创参数化艺术”，显式关闭摄影。
  if (materialMode === 'off' || direction === 'computational') return out;
  const overrides = (roles && roles.length) || (treatments && treatments.length)
    ? { roles, treatments }
    : null;

  const baseSeed = `${seed}:${plan.id}:${sig.code ?? ''}:${sig.season || ''}:${sig.sky || ''}`;
  const seen = new Set(used);

  // 首个候选：外部素材优先（失败/未提供时回本地板）
  const remoteUsable = remote && remote.path
    && existsSync(isAbsolute(remote.path) ? remote.path : join(ROOT, remote.path));
  const first = remoteUsable
    ? remoteMaterial(plan, remote, baseSeed, overrides)
    : buildLocalMaterial(plan, baseSeed, sig, seen, overrides);
  out[0] = first;
  if (first) seen.add(first.id);

  // 第二个候选：本地板（与首个不同 id），保留纯排版候选的空位
  if (count > 1) {
    const second = buildLocalMaterial(plan, `${baseSeed}:b`, sig, seen, overrides);
    if (second && (!first || second.id !== first.id)) {
      out[1] = second;
      seen.add(second.id);
    }
  }

  // V5.3：摄影拼贴流派需要每张候选都带真实素材，继续补足不同 id 的本地板。
  // 池子耗尽时留空，不重复同一张照片。
  for (let i = 2; i < count; i++) {
    const next = buildLocalMaterial(plan, `${baseSeed}:c${i}`, sig, seen, overrides);
    if (!next || seen.has(next.id)) break;
    out[i] = next;
    seen.add(next.id);
  }
  return out;
}

function remoteMaterial(plan, remote, seed, overrides = null) {
  const photoId = remote.photoId || null;
  const roles = overrides && overrides.roles && overrides.roles.length ? overrides.roles : plan.roles;
  const treatments = overrides && overrides.treatments && overrides.treatments.length
    ? overrides.treatments
    : plan.treatments;
  return {
    id: photoId || remote.path,
    kind: 'remote',
    category: 'photography',
    tone: remote.tone || 'mid',
    luma: remote.luma ?? 0.5,
    file: remote.path,
    role: roles[hash32(`${seed}:role`) % roles.length],
    treatment: treatments[hash32(`${seed}:treat`) % treatments.length],
    plan: plan.id,
    fallback: false,
    attribution: {
      source: 'unsplash',
      license: 'Unsplash License',
      photoId,
      pageUrl: photoId ? `https://unsplash.com/photos/${photoId}` : '',
      author: remote.author || null,
      authorNote: remote.author ? null : '旧版抓取流程只保存 Unsplash photo id；作者名可在页面按 id 查得',
    },
  };
}

/** 素材板 → data URI（含缓存），复用与旧引擎一致的内联策略。 */
const URI_CACHE = new Map();
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

export function materialDataUri(file) {
  if (!file) return '';
  const key = String(file).replace(/\\/g, '/').replace(/^\.\//, '');
  if (URI_CACHE.has(key)) return URI_CACHE.get(key);
  const abs = isAbsolute(key) ? key : join(ROOT, key);
  let uri = '';
  if (existsSync(abs)) {
    try {
      const buf = readFileSync(abs);
      if (buf.length > 256) {
        const ext = (key.split('.').pop() || 'jpg').toLowerCase();
        uri = `data:${MIME[ext] || 'image/jpeg'};base64,${buf.toString('base64')}`;
      }
    } catch {
      uri = '';
    }
  }
  URI_CACHE.set(key, uri);
  return uri;
}

/* --------------------------- 风格化图层 --------------------------- */

const DOT_SVG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='6' height='6'><circle cx='3' cy='3' r='1.5' fill='%23000'/></svg>";
const SCAN_SVG = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='4' height='4'><rect width='4' height='1' fill='%23000'/><rect y='2' width='4' height='.5' fill='%23fff'/></svg>";

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function f1(n) {
  return String(Math.round(Number(n) * 10) / 10);
}

/**
 * 渲染素材层 HTML + CSS。CSS 只针对当前图层的实例 id，可安全拼进海报 <style>。
 * 只允许单张素材；不使用 repeating-gradient（引擎禁用模式）。
 */
export function renderMaterialLayer(mat, pal = {}) {
  if (!mat) return { html: '', css: '', meta: null };
  const roleDef = ROLES[mat.role] || ROLES['background-image'];
  const { treat, blend, opacity, dark } = materialVisual(mat, pal);
  const uri = materialDataUri(mat.file);
  if (!uri) return { html: '', css: '', meta: null };

  const r = roleDef.rect;
  const style = [
    `--mat-img:url(${uri})`,
    `--mat-op:${opacity}`,
    `--mat-blend:${blend}`,
  ].join(';');
  const box = `left:calc(${f1(r.x)} * var(--u));top:calc(${f1(r.y)} * var(--u));width:calc(${f1(r.w)} * var(--u));height:calc(${f1(r.h)} * var(--u));`;
  const clip = roleDef.clip ? `clip-path:${roleDef.clip};` : '';

  const layers = [];
  if (treat.ghost) layers.push('<span class="v5-mat__ghost" aria-hidden="true"></span>');
  layers.push('<span class="v5-mat__plate" aria-hidden="true"></span>');
  if (treat.duo) layers.push('<span class="v5-mat__duo" aria-hidden="true"></span>');
  if (treat.split) layers.push('<span class="v5-mat__split" aria-hidden="true"></span>');
  if (treat.dots) layers.push('<span class="v5-mat__dots" aria-hidden="true"></span>');
  if (treat.scan) layers.push('<span class="v5-mat__scan" aria-hidden="true"></span>');
  if (treat.vintage) layers.push('<span class="v5-mat__vintage" aria-hidden="true"></span>');

  const html = `<div class="v5-mat" data-material="${esc(mat.id)}" data-material-role="${esc(roleDef.role)}" data-material-category="${esc(mat.category)}" data-material-treatment="${esc(mat.treatment)}" data-material-source="${esc(mat.attribution?.source || '')}" data-mat-dark="${dark ? 1 : 0}" aria-hidden="true" style="${style};${box}${clip}">${layers.join('')}</div>`;

  const css = [
    /* isolation:isolate 会把 plate 的混合模式锁在空背景里（=混合失效），
       去掉后素材才会与海报底色真正合成。 */
    '.v5-mat{position:absolute;z-index:1;overflow:hidden;pointer-events:none;opacity:1}',
    '.v5-mat>*{position:absolute;inset:0;display:block}',
    `.v5-mat__plate{background-image:var(--mat-img);background-size:cover;background-position:center 42%;filter:${treat.plate};mix-blend-mode:var(--mat-blend);opacity:var(--mat-op);transform:scale(1.015)}`,
    /* 双色调用 color 混合（保亮度、只上色相），纸底 / 深底都不会把照片压黑。 */
    '.v5-mat__duo{background:var(--accent);mix-blend-mode:color;opacity:.55}',
    '.v5-mat__split{background:var(--accent);mix-blend-mode:screen;opacity:.3}',
    '.v5-mat__ghost{background-image:var(--mat-img);background-size:cover;background-position:center 42%;filter:grayscale(1) contrast(1.4);mix-blend-mode:screen;opacity:.16;transform:translate(2px,-1px) scale(1.02);mask:linear-gradient(transparent 0 22%,#000 22% 27%,transparent 27% 55%,#000 55% 60%,transparent 60% 100%)}',
    '.v5-mat__dots{background-image:url("' + DOT_SVG + '");background-size:5px 5px;mix-blend-mode:multiply;opacity:.32}',
    '.v5-mat__scan{background-image:url("' + SCAN_SVG + '");background-size:4px 4px;mix-blend-mode:overlay;opacity:.28}',
    '.v5-mat__vintage{background:var(--bg);mix-blend-mode:soft-light;opacity:.18}',
    '.v5-mat::after{content:"";position:absolute;inset:0;background:var(--bg);opacity:.16;mix-blend-mode:multiply}',
    /* 深色底修正：网点 / 覆盖层不再 multiply 压黑 */
    '.v5-mat[data-mat-dark="1"] .v5-mat__dots{mix-blend-mode:screen;opacity:.16}',
    '.v5-mat[data-mat-dark="1"] .v5-mat__vintage{background:var(--ink);mix-blend-mode:soft-light;opacity:.12}',
    '.v5-mat[data-mat-dark="1"]::after{background:var(--ink);opacity:.05;mix-blend-mode:soft-light}',
  ].join('\n');

  return {
    html,
    css,
    meta: { id: mat.id, role: roleDef.role, category: mat.category, treatment: mat.treatment, coverage: (r.w * r.h) / (CANVAS_W * CANVAS_H) },
  };
}

/** Posterize 的 SVG filter 定义（只在有素材时注入一次）。 */
export function materialDefs() {
  return '<svg class="v5-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute"><defs><filter id="v5-post" x="-5%" y="-5%" width="110%" height="110%"><feComponentTransfer><feFuncR type="discrete" tableValues="0 .28 .55 .8 1"/><feFuncG type="discrete" tableValues="0 .28 .55 .8 1"/><feFuncB type="discrete" tableValues="0 .28 .55 .8 1"/></feComponentTransfer></filter></defs></svg>';
}

/* --------------------------- 图文安全 / 评分 --------------------------- */

function overlapArea(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return x * y;
}

const TONE_RGB = {
  dark: [0.1, 0.1, 0.11],
  mid: [0.42, 0.42, 0.44],
  light: [0.78, 0.78, 0.79],
};

function hexRgb(hex) {
  const h = String(hex || '#000').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relLum(rgb) {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}

function ratioRgb(a, b) {
  const la = relLum(a);
  const lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 估计素材层压在底色上的合成色：复用 materialVisual，与真实渲染参数一致。 */
function compositeOverPlate(mat, pal) {
  const { blend, opacity: op } = materialVisual(mat, pal || { bg: '#0b0b0c' });
  const bg = hexRgb(pal && pal.bg);
  const plate = TONE_RGB[mat.tone] || TONE_RGB.mid;
  return bg.map((c, i) => {
    const pc = plate[i] * 255;
    if (blend === 'multiply') return c * (1 - op) + (c * pc) / 255 * op;
    if (blend === 'screen') return 255 - ((255 - c) * (1 - op) + (255 - c) * (1 - pc / 255) * op);
    if (blend === 'overlay') {
      const o = c < 128 ? (2 * c * pc) / 255 : 255 - (2 * (255 - c) * (255 - pc)) / 255;
      return c * (1 - op) + o * op;
    }
    return c * (1 - op) + pc * op;
  });
}

/**
 * 素材压到文字盒上时，按合成对比度判断可读性；保护遮罩可救回。
 * @returns {{safe:boolean, exposed:Array<object>, coverage:number, masked:number, worstContrast:number}}
 */
export function materialTextSafe(mat, boxes = [], masks = [], pal = null) {
  const roleDef = ROLES[mat.role] || ROLES['background-image'];
  const rect = roleDef.rect;
  const textBoxes = boxes.filter((b) => b.type !== 'decor');
  const ink = hexRgb(pal && pal.ink);
  const composed = compositeOverPlate(mat, pal || { bg: '#0b0b0c' });
  const worst = ratioRgb(composed, ink);
  const exposed = [];
  for (const b of textBoxes) {
    const hit = overlapArea(rect, b);
    if (hit / Math.max(1, b.w * b.h) < 0.12) continue;
    const mask = masks.find((m) => overlapArea(m, b) / Math.max(1, b.w * b.h) > 0.72);
    if (mask) continue;
    if (worst < 4.6) exposed.push({
      x: b.x, y: b.y, w: b.w, h: b.h,
      hitRatio: Math.round((hit / Math.max(1, b.w * b.h)) * 100) / 100,
      contrast: Math.round(worst * 10) / 10,
    });
  }
  return {
    safe: exposed.length === 0,
    exposed,
    coverage: (rect.w * rect.h) / (CANVAS_W * CANVAS_H),
    masked: masks.length,
    worstContrast: Math.round(worst * 10) / 10,
  };
}

/**
 * 素材子分：图文平衡 / 与流派一致性 / 视觉记忆点。
 */
export function scoreMaterial(mat, plan) {
  if (!mat || !plan) return null;
  const roleDef = ROLES[mat.role] || ROLES['background-image'];
  const coverage = (roleDef.rect.w * roleDef.rect.h) / (CANVAS_W * CANVAS_H);
  const balance = coverage >= 0.28 && coverage <= Math.min(0.85, plan.maxCoverage + 0.12)
    ? 100
    : Math.max(30, 100 - Math.abs(coverage - 0.45) * 160);
  const match = mat.fallback
    ? 62
    : plan.roles.includes(mat.role) && (plan.categories[mat.category] != null || mat.kind === 'remote')
      ? 100
      : 70;
  const treat = TREATMENTS[mat.treatment] || {};
  const distinct = ['dots', 'scan', 'ghost', 'duo', 'split', 'post', 'vintage'].filter((k) => treat[k]).length;
  const memory = Math.min(100, 34 + distinct * 14 + (mat.kind === 'remote' ? 6 : 0));
  const total = 0.34 * match + 0.36 * memory + 0.3 * balance;
  return {
    total: Math.round(total * 10) / 10,
    match,
    memory,
    balance: Math.round(balance * 10) / 10,
    coverage: Math.round(coverage * 1000) / 1000,
  };
}
