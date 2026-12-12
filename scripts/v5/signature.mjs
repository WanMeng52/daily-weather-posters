/**
 * V5.2 视觉特征签名（P0 跨日去重的基础设施）
 *
 * 目的：不再用「日期不同」当作「作品不同」。把每张海报拆成
 *   流派 / 构图 / 图形构造 / 版面骨架 / 配色族 / 素材 / 主要几何参数
 * 七维特征，用可解释的加权相似度判断两张海报是否是「换日期不换设计」。
 *
 * 设计约束：
 * - 纯函数、无 IO、无网络、无随机；输入相同结果必然相同。
 * - 不依赖 engine.mjs，避免循环引用；这里只做特征与比较。
 * - 历史条目缺参数时自然降级（几何维度取中性值），不会因数据缺失报错。
 */

export const SIGNATURE_VERSION = 1;

export const SIGNATURE_THRESHOLDS = Object.freeze({
  // 跨日：两张海报相似度达到该值即视为重复设计（不同日期）。
  crossDay: 0.72,
  // 同日：同一天三张之间更严格，避免三张只是同族换色。
  sameDay: 0.62,
  // 结构完全相同（同流派 + 同构图 + 同图形）且参数也接近的快速判定。
  sameStructure: 0.62,
});

const WEIGHTS = Object.freeze({
  school: 0.16,
  composition: 0.24,
  artKind: 0.2,
  palette: 0.08,
  material: 0.06,
  layout: 0.06,
  geometry: 0.2,
});

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round(n) {
  const a = Math.abs(n);
  if (a < 1) return Math.round(n * 100) / 100;
  if (a < 10) return Math.round(n * 10) / 10;
  return Math.round(n);
}

function hexToRgb(hex) {
  const s = String(hex || '').replace('#', '').trim();
  if (s.length === 3) {
    return [parseInt(s[0] + s[0], 16), parseInt(s[1] + s[1], 16), parseInt(s[2] + s[2], 16)];
  }
  if (s.length !== 6) return null;
  const n = parseInt(s, 16);
  if (!Number.isFinite(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl([r, g, b]) {
  const rr = r / 255;
  const gg = g / 255;
  const bb = b / 255;
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === rr) h = ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6;
  else if (max === gg) h = ((bb - rr) / d + 2) / 6;
  else h = ((rr - gg) / d + 4) / 6;
  return { h: h * 360, s, l };
}

function hueBucket(h) {
  if (h < 18 || h >= 342) return 'red';
  if (h < 45) return 'orange';
  if (h < 70) return 'yellow';
  if (h < 160) return 'green';
  if (h < 200) return 'cyan';
  if (h < 255) return 'blue';
  if (h < 290) return 'violet';
  if (h < 322) return 'magenta';
  return 'rose';
}

/** 配色族：色相 + 明暗模式；只描述「看起来像哪一族」，不参与质量评分。 */
export function paletteFamily(palette) {
  const p = palette || {};
  if (p.family) return String(p.family);
  const mode = p.mode === 'dark' ? 'dark' : 'paper';
  const accent = hexToRgb(p.accent) || hexToRgb(p.accent2);
  if (!accent) return `${mode}-unknown`;
  const hsl = rgbToHsl(accent);
  if (hsl.s < 0.12) {
    const bg = hexToRgb(p.bg);
    const bgL = bg ? rgbToHsl(bg).l : mode === 'dark' ? 0.1 : 0.95;
    return `${mode}-${bgL > 0.7 ? 'mono-light' : 'mono-dark'}`;
  }
  return `${mode}-${hueBucket(hsl.h)}`;
}

function geometryOf(params) {
  const out = {};
  if (!params || typeof params !== 'object') return out;
  for (const [key, raw] of Object.entries(params)) {
    if (key === 'seed' || key === 'rng' || out[key] !== undefined) continue;
    const n = num(raw);
    if (n === null) continue;
    out[key] = round(n);
  }
  return out;
}

/**
 * 由设计描述生成签名。
 * @param {object} input {school, composition, artKind, layout, palette, material, params}
 */
export function visualSignature(input = {}) {
  return {
    v: SIGNATURE_VERSION,
    school: input.school ? String(input.school) : null,
    composition: input.composition ? String(input.composition) : null,
    artKind: input.artKind ? String(input.artKind) : null,
    layout: input.layout ? String(input.layout) : null,
    palette: paletteFamily(input.palette),
    material: input.material ? String(input.material) : null,
    geometry: geometryOf(input.params),
  };
}

/** 历史 manifest 条目 → 签名；兼容 V5 设计与旧版条目（缺字段时降级）。 */
export function signatureFromEntry(entry) {
  const e = entry || {};
  const d = e.design || {};
  const palette = d.paletteFamily
    ? { family: d.paletteFamily }
    : (e.palette || { id: d.palette || null });
  return visualSignature({
    school: d.school || e.school || null,
    composition: d.composition || e.composition || e.layout || null,
    artKind: d.art !== undefined ? d.art : (d.artKind || e.artKind || e.motif || null),
    layout: d.layout || e.layout || null,
    palette,
    material: d.material ? (d.material.id || d.material.kind || 'material') : (e.material ? 'material' : null),
    params: d.params || d.geometry || null,
  });
}

/** 结构是否同一套（同流派 + 同构图 + 同图形构造）。 */
export function sameStructure(a, b) {
  if (!a || !b) return false;
  return Boolean(a.school && b.school && a.school === b.school
    && a.composition && a.composition === b.composition
    && a.artKind && a.artKind === b.artKind);
}

function geometrySimilarity(a, b) {
  const ka = Object.keys(a || {});
  const kb = Object.keys(b || {});
  const union = new Set([...ka, ...kb]);
  const shared = [...union].filter((k) => a[k] !== undefined && b[k] !== undefined);
  if (!union.size) return 0.5; // 双方都没有几何数据：中性，不奖不罚
  if (!shared.length) return 0.15; // 有数据但完全不可比：几乎不相似
  let sum = 0;
  for (const k of shared) {
    const x = a[k];
    const y = b[k];
    const scale = Math.max(1e-6, Math.abs(x), Math.abs(y), 1);
    const d = Math.min(1, Math.abs(x - y) / scale);
    sum += 1 - d;
  }
  const coverage = shared.length / union.size;
  return (sum / shared.length) * (0.55 + 0.45 * coverage);
}

/**
 * 加权相似度 0..1。
 * 1 = 同一套设计；0 = 完全不同的结构、配色与几何。
 */
export function similarity(a, b) {
  if (!a || !b) return 0;
  const eq = (x, y) => (x && y && x === y ? 1 : 0);
  const score = WEIGHTS.school * eq(a.school, b.school)
    + WEIGHTS.composition * eq(a.composition, b.composition)
    + WEIGHTS.artKind * eq(a.artKind, b.artKind)
    + WEIGHTS.palette * (a.palette === b.palette ? 1 : (String(a.palette).split('-')[0] === String(b.palette).split('-')[0] ? 0.45 : 0))
    + WEIGHTS.material * (a.material && b.material ? eq(a.material, b.material) : 0.5)
    + WEIGHTS.layout * eq(a.layout, b.layout)
    + WEIGHTS.geometry * geometrySimilarity(a.geometry, b.geometry);
  return Math.round(score * 1000) / 1000;
}

/** 与一组签名比较，返回最相似项。 */
export function maxSimilarity(sig, list) {
  let best = { score: 0, entry: null };
  for (const item of list || []) {
    const other = item && item.v ? item : signatureFromEntry(item);
    const s = similarity(sig, other);
    if (s > best.score) best = { score: s, entry: item };
  }
  return best;
}
