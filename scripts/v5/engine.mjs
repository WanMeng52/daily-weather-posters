#!/usr/bin/env node
/**
 * HJ-POSTER V5.6.0 · 生成式艺术引擎
 *
 * 这个文件只做五件事：
 *   1. 把真实天气翻译成可计算的视觉签名（温度/湿度/风速/天象/季节/节气）；
 *   2. 从 schools.json 取流派规则，用确定性数学生成原创参数化 SVG；
 *   3. 用十种真正不同的构图装配信息，并做标题测量、图文保护与安全区约束；
 *   4. 对每张海报的最多 4 个候选做静态结构评分，择优但绝不假装是视觉验收；
 *   5. 输出自包含 HTML，供每日生成器写入 archive/。
 *
 * 设计底线：evolution_rules.md 的硬约束 > design_rules.md 的默认指导 > 流派差异。
 * 不引入 WebGL、外部字体、付费 API；所有图形都是确定性 SVG。
 */

import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const V5_VERSION = '5.6.0';
export const ROOT = join(HERE, '..', '..');

// P0-3：种子只由发布键组成，generatedAt / 天气抓取时刻等运行态绝不入种子。
export function posterSeedFor(dateStr, posterId, styleId, generatorVersion = V5_VERSION) {
  return [dateStr || '', posterId || '', styleId || '', generatorVersion].join('|');
}

function shortDigest(...parts) {
  const h = createHash('sha256');
  for (const part of parts) {
    h.update(String(part == null ? '' : part));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

import {
  materialPlan, resolveMaterialSlots, renderMaterialLayer, materialDefs,
  materialTextSafe, scoreMaterial,
} from './materials.mjs';
import {
  SIGNATURE_THRESHOLDS, visualSignature, signatureFromEntry, similarity, sameStructure,
} from './signature.mjs';
import { isChristmasDate, planChristmasSlot } from './christmas.mjs';

const SCHOOL_DOC = JSON.parse(readFileSync(join(HERE, 'schools.json'), 'utf8'));
export const SCHOOLS = SCHOOL_DOC.schools;
export const SCHOOL_BY_ID = new Map(SCHOOLS.map((s) => [s.id, s]));

const STYLE_TO_SCHOOL = new Map();
for (const school of SCHOOLS) {
  for (const id of school.styleIds || []) STYLE_TO_SCHOOL.set(id, school.id);
}

/* ------------------------------------------------------------------ *
 * 0. 小工具
 * ------------------------------------------------------------------ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round1 = (v) => Math.round(v * 10) / 10;
const f1 = (v) => Math.round(v * 10) / 10;
const f2 = (v) => Math.round(v * 100) / 100;
const f3 = (v) => Math.round(v * 1000) / 1000;

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function numOrNull(v) {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}

function pad3(n) {
  return String(n).padStart(3, '0');
}

export function schoolForStyle(styleId) {
  const id = STYLE_TO_SCHOOL.get(String(styleId || ''));
  if (id) return SCHOOL_BY_ID.get(id);
  // 未知风格用确定性回退，避免每次生成漂移。
  return SCHOOLS[hashSeed(String(styleId || 'unknown')) % SCHOOLS.length];
}

function padOf(school) {
  return school.color.whitespace >= 0.5 ? 44 : 36;
}

/* ------------------------------------------------------------------ *
 * 1. 颜色
 * ------------------------------------------------------------------ */

function hexToRgb(hex) {
  let h = String(hex || '#000000').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex({ r, g, b }) {
  const c = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mixHex(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex({
    r: A.r + (B.r - A.r) * t,
    g: A.g + (B.g - A.g) * t,
    b: A.b + (B.b - A.b) * t,
  });
}

function relLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const ch = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrastRatio(a, b) {
  const la = relLuminance(a);
  const lb = relLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function ensureContrast(bg, color, min = 4.5) {
  if (contrastRatio(bg, color) >= min) return color;
  const target = relLuminance(bg) > 0.42 ? '#0B0B0B' : '#F7F7F2';
  for (let t = 0.15; t <= 1.001; t += 0.15) {
    const c = mixHex(color, target, t);
    if (contrastRatio(bg, c) >= min) return c;
  }
  return target;
}

/* ------------------------------------------------------------------ *
 * 2. 天气签名
 * ------------------------------------------------------------------ */

const SKY_LABEL = {
  clear: '晴', partly: '多云', overcast: '阴', fog: '雾',
  rain: '雨', snow: '雪', storm: '雷暴',
};

const TEMP_TINT = {
  freezing: '#7FB2FF', cold: '#8FB7E8', cool: '#A8C6C0',
  mild: '#D8C9A3', warm: '#F0A55A', hot: '#FF6A3D', neutral: '#B9B9B9',
};

const SKY_TINT = {
  clear: '#FFF2C4', partly: '#DCE6F5', overcast: '#AEB3B8',
  fog: '#D8D8D2', rain: '#7E93A8', snow: '#E8F1FF', storm: '#5A4B7A',
};

function bandOf(v, cuts, names, fallback = 'neutral') {
  if (v == null || !Number.isFinite(v)) return fallback;
  let i = 0;
  while (i < cuts.length && v >= cuts[i]) i++;
  return names[i] || fallback;
}

function skyFromCode(code) {
  if (code == null) return null;
  if (code === 0 || code === 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain';
  if (code >= 85 && code <= 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'overcast';
}

function skyFromCond(cond) {
  const s = String(cond || '');
  if (/雷|storm|thunder/i.test(s)) return 'storm';
  if (/雪|snow|sleet/i.test(s)) return 'snow';
  if (/雨|rain|drizzle|shower/i.test(s)) return 'rain';
  if (/雾|fog|mist|haze|霾/i.test(s)) return 'fog';
  if (/阴|overcast/i.test(s)) return 'overcast';
  if (/晴|clear|sun/i.test(s)) return 'clear';
  if (/云|cloud|partly/i.test(s)) return 'partly';
  return null;
}

function seasonOfDate(dateStr) {
  const m = Number(String(dateStr || '').slice(4, 6));
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

function dayOfYearOf(dateStr) {
  const s = String(dateStr || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return 1;
  const d = new Date(`${s}T00:00:00Z`);
  return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000);
}

export function weatherSignature(wx, meta = {}) {
  const temp = numOrNull(wx && wx.temp);
  const feels = numOrNull(wx && wx.feels);
  const hum = numOrNull(wx && wx.hum);
  const wind = numOrNull(wx && wx.wind);
  const max = numOrNull(wx && wx.max);
  const min = numOrNull(wx && wx.min);
  const code = numOrNull(wx && wx.code);
  const cond = (wx && wx.cond) || '';
  // V5.3：风向 / 降水 / 云量进入签名，形态随真实气象结构变化。
  const windDeg = numOrNull(wx && wx.windDeg);
  const precip = numOrNull(wx && wx.precip);
  const cloudCover = numOrNull(wx && wx.cloudCover);

  const hasData = [temp, hum, wind, code].some((v) => v != null);
  const sky = skyFromCode(code) || skyFromCond(cond) || 'partly';
  const tempBand = bandOf(temp, [-2, 6, 14, 22, 28],
    ['freezing', 'cold', 'cool', 'mild', 'warm', 'hot']);
  const humBand = bandOf(hum, [40, 65, 85], ['dry', 'normal', 'humid', 'saturated']);
  const windBand = bandOf(wind, [6, 16, 28], ['calm', 'breeze', 'strong', 'gale']);

  const warmth = temp == null ? 0.5 : clamp((temp + 5) / 40, 0, 1);
  const moisture = hum == null ? 0.55 : clamp(hum / 100, 0, 1);
  const gust = wind == null ? 0.2 : clamp(wind / 40, 0, 1);
  const cloud = {
    clear: 0.05, partly: 0.3, overcast: 0.7, fog: 0.6,
    rain: 0.75, snow: 0.55, storm: 0.9,
  }[sky] ?? 0.4;

  const windRad = windDeg == null ? null : (((windDeg + 180) % 360) * Math.PI) / 180;

  return {
    hasData,
    temp, feels, hum, wind, max, min, code,
    windDeg,
    windRad,
    precip,
    cloudCover,
    rain: precip == null ? null : round1(clamp(precip / 8, 0, 1) * 100) / 100,
    cond: cond || SKY_LABEL[sky],
    sky,
    tempBand,
    humBand,
    windBand,
    season: meta.season || seasonOfDate(meta.dateStr),
    term: meta.term || '',
    dayOfYear: dayOfYearOf(meta.dateStr),
    warmth: round1(warmth * 100) / 100,
    moisture: round1(moisture * 100) / 100,
    gust: round1(gust * 100) / 100,
    cloud: round1(cloud * 100) / 100,
    source: meta.source || (hasData ? 'open-meteo' : 'unavailable'),
    labels: {
      temp: temp == null ? '--' : `${Math.round(temp)}°C`,
      hum: hum == null ? '--' : `${Math.round(hum)}%`,
      wind: wind == null ? '--' : `${Math.round(wind)} km/h`,
      sky: SKY_LABEL[sky] || sky,
      tempBand,
      humBand,
      windBand,
    },
  };
}

export function weatherPalette(school, sig, variant = 'weather') {
  const base = school.color;
  const tint = TEMP_TINT[sig.tempBand] || TEMP_TINT.neutral;
  const sky = SKY_TINT[sig.sky] || SKY_TINT.partly;
  const shift = variant === 'school' ? 0 : variant === 'mono' ? 0.06 : 0.2;

  let bg = base.bg;
  let ink = base.ink;
  let mute = base.mute;
  let accent = base.accent;
  let accent2 = base.accent2;

  if (base.mode === 'paper') {
    bg = mixHex(base.bg, sky, 0.05 + (variant === 'weather' ? 0.04 : 0));
    accent = mixHex(base.accent, tint, shift);
    accent2 = variant === 'mono'
      ? mixHex(base.ink, base.mute, 0.35)
      : mixHex(base.accent2, sky, shift * 0.65);
    mute = mixHex(base.ink, bg, 0.55);
  } else {
    bg = mixHex(base.bg, sky, 0.04 + (variant === 'weather' ? 0.05 : 0));
    accent = mixHex(base.accent, tint, shift);
    accent2 = variant === 'mono'
      ? base.mute
      : mixHex(base.accent2, sky, shift * 0.55);
    mute = mixHex(base.ink, bg, 0.62);
  }

  if (variant === 'mono') {
    accent = base.accent;
    accent2 = base.mute;
    ink = base.ink;
  }

  ink = ensureContrast(bg, ink, 7);
  mute = ensureContrast(bg, mute, 3.2);
  accent = ensureContrast(bg, accent, 3);

  return {
    id: `${school.id}-${variant}`,
    bg,
    ink,
    mute,
    accent,
    accent2,
    ratio: round1(contrastRatio(bg, ink)),
    accentRatio: round1(contrastRatio(bg, accent)),
    variant,
    tempTint: tint,
    skyTint: sky,
    mode: base.mode,
    accentBudget: base.accentBudget,
    weatherShift: shift,
  };
}

/* ------------------------------------------------------------------ *
 * 3. 可复用算法：噪声 / 密度场 / 不规则路径
 * ------------------------------------------------------------------ */

// 整数哈希：确定性 2D 白噪声，不使用任何随机源。
function hash2(ix, iy, seed) {
  let h = seed >>> 0;
  h ^= Math.imul(ix | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= Math.imul(iy | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smoothstep = (t) => t * t * (3 - 2 * t);

function valueNoise2D(x, y, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = smoothstep(xf);
  const v = smoothstep(yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  const top = a + (b - a) * u;
  const bottom = c + (d - c) * u;
  return top + (bottom - top) * v;
}

function fbm2D(x, y, seed, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm ? sum / norm : 0;
}

// 天气向量：风速驱动方向与幅度，用于斜轴、笔触与位移。
function weatherVector(sig) {
  const wind = Number(sig.wind ?? 8);
  const angle = -28 - wind * 1.35 + (sig.dayOfYear % 17) * 0.6;
  const magnitude = clamp(0.25 + wind / 38, 0, 1);
  return { angle, magnitude };
}

// 连续密度场：湿度抬升密度、云量制造空洞、温度改变点的尺度。
function densityField(nx, ny, sig, seed) {
  const n = fbm2D(nx * 2.8 + (seed % 29) * 0.13, ny * 2.3 + (seed % 17) * 0.11, seed, 4);
  const vertical = 1 - ny * 0.52;
  const moisture = (sig.moisture ?? 0.55) * 0.34;
  const cloudVoid = (sig.cloud ?? 0.4) * 0.2;
  return clamp(n * 0.46 + vertical * 0.34 + moisture - cloudVoid, 0, 1);
}

function pointsAttr(pts) {
  return pts.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ');
}

// 不规则闭合墨块：极坐标半径受噪声扰动，用中点二次曲线平滑。
function blobPath(cx, cy, rx, ry, seed, rough = 0.24, steps = 18) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const wobble = 1 + (hash2(i, 7, seed) - 0.5) * rough
      + Math.sin(a * 3 + seed * 0.01) * rough * 0.35;
    pts.push([cx + Math.cos(a) * rx * wobble, cy + Math.sin(a) * ry * wobble]);
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const d = [];
  const start = mid(pts[steps - 1], pts[0]);
  d.push(`M${f1(start[0])} ${f1(start[1])}`);
  for (let i = 0; i < steps; i++) {
    const p = pts[i];
    const n = pts[(i + 1) % steps];
    const m = mid(p, n);
    d.push(`Q${f1(p[0])} ${f1(p[1])} ${f1(m[0])} ${f1(m[1])}`);
  }
  d.push('Z');
  return d.join(' ');
}

function arcPath(cx, cy, r, a0, a1) {
  const rad = (d) => (d * Math.PI) / 180;
  const x0 = cx + r * Math.cos(rad(a0));
  const y0 = cy + r * Math.sin(rad(a0));
  const x1 = cx + r * Math.cos(rad(a1));
  const y1 = cy + r * Math.sin(rad(a1));
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  return `M${f1(x0)} ${f1(y0)} A${f1(r)} ${f1(r)} 0 ${large} 1 ${f1(x1)} ${f1(y1)}`;
}

function rotRect(cx, cy, w, h, deg) {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const hw = w / 2;
  const hh = h / 2;
  return [
    [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh],
  ].map(([x, y]) => [cx + x * cos - y * sin, cy + x * sin + y * cos]);
}

/* ------------------------------------------------------------------ *
 * 4. 参数化 SVG 艺术
 * ------------------------------------------------------------------ */

function svgWrap(inner, extra = '') {
  return `<svg class="v5-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 996" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" ${extra}>${inner}</svg>`;
}

function artDotField(sig, pal, o = {}) {
  const W = 560;
  const H = 996;
  const hum = sig.hum ?? 60;
  const wind = sig.wind ?? 8;
  const cols = 13 + Math.round(hum / 25);
  const rows = 28 + Math.round(hum / 12);
  const cw = W / cols;
  const ch = H / rows;
  const windShift = (wind / 38) * cw * 2.4;
  const dots = [];
  let accent = 0;
  const accentEvery = pal.accentBudget > 0 ? 9 : 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = cw * (col + 0.5)
        + Math.sin((row / rows) * Math.PI * 2 + sig.dayOfYear * 0.11) * windShift;
      const y = ch * (row + 0.5)
        + Math.cos((col / cols) * Math.PI * 2 + sig.dayOfYear * 0.07) * windShift * 0.45;
      const edge = Math.min(x, W - x, y, H - y);
      const fade = clamp(edge / (W * 0.16), 0, 1);
      const density = 0.35 + 0.65 * Math.pow(fade, 0.6);
      const r = (0.9 + 2.1 * (hum / 100)) * density
        * (0.8 + 0.4 * Math.sin(row * 0.7 + col * 0.4 + sig.tempBand.length));
      const isAccent = accentEvery && (row * cols + col) % accentEvery === 0;
      if (isAccent) accent++;
      dots.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(Math.max(0.4, r))}" fill="${isAccent ? pal.accent : pal.ink}" opacity="${isAccent ? 0.9 : 0.72}"/>`);
    }
  }

  return {
    kind: 'dot-field',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${dots.join('')}`),
    coverage: 0.55,
    accentArea: accent / (cols * rows) * 0.55,
    mapping: { temp: false, hum: true, wind: true, sky: false },
    params: { cols, rows, windShift: f1(windShift) },
    linkage: 0.42,
    shapes: [],
  };
}

function artBlockField(sig, pal) {
  const rects = [];
  const shapes = [];
  const cols = 3;
  const colW = 150;
  const gap = 12;
  const hum = clamp((sig.hum ?? 60) / 100, 0, 1);
  const wind = sig.wind ?? 8;
  let accentArea = 0;
  let count = 0;

  // 模块化三列：块高由湿度噪声决定，列整体受风速横向偏移；
  // 不再随机撒矩形，所有边缘落在列/行基线上。
  for (let c = 0; c < cols; c++) {
    const drift = Math.round((wind - 8) * 0.6 * (c - 1));
    const x = 48 + c * 164 + drift;
    let y = 150 + c * 26 + Math.round((1 - hum) * 70);

    for (let k = 0; k < 5; k++) {
      const n = fbm2D(c * 1.7 + k * 0.37, k * 1.3 + c * 0.9, (sig.dayOfYear ?? 1) + 17);
      const w = Math.round(colW * (0.72 + n * 0.28));
      const h = Math.round(52 + n * 78 + hum * 18);
      const accent = (c === 1 && k === 2) || (c === 2 && k === 4);
      const fill = accent ? pal.accent : (k % 3 === 1 ? pal.mute : pal.ink);
      const op = accent ? 0.9 : (k % 3 === 1 ? 0.16 : 0.1);
      if (accent) accentArea += (w * h) / (560 * 996);
      rects.push(`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}" opacity="${op}"/>`);
      shapes.push({ type: 'rect', x, y, w, h, fill, opacity: op });
      y += h + gap;
      count++;
    }
  }

  const rules = [];
  for (let c = 0; c < cols; c++) {
    const x = 48 + c * 164 - 7;
    rules.push(`<line x1="${f1(x)}" y1="130" x2="${f1(x)}" y2="906" stroke="${pal.ink}" stroke-width=".7" opacity=".18"/>`);
    shapes.push({ type: 'line', x, y: 130, w: 0.7, h: 776, fill: pal.ink, opacity: 0.18 });
  }
  rules.push(`<line x1="38" y1="906" x2="522" y2="906" stroke="${pal.ink}" stroke-width="1" opacity=".22"/>`);
  shapes.push({ type: 'line', x: 38, y: 906, w: 484, h: 1, fill: pal.ink, opacity: 0.22 });

  const massH = 90 + (sig.cloud ?? 0.4) * 180;
  rects.push(`<rect x="0" y="${f1(996 - massH)}" width="560" height="${f1(massH)}" fill="${pal.ink}" opacity="0.06"/>`);
  shapes.push({ type: 'rect', x: 0, y: 996 - massH, w: 560, h: massH, fill: pal.ink, opacity: 0.06 });

  return {
    kind: 'block-field',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${rects.join('')}${rules.join('')}`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: { blocks: count, columns: cols, drift: f1((wind - 8) * 0.6), massH: f1(massH) },
    linkage: 0.74,
    shapes,
  };
}

function artIsometric(sig, pal) {
  const cell = 86;
  const NX = 6;
  const NY = 7;
  const bars = [];

  for (let y = 0; y < NY; y++) {
    for (let x = 0; x < NX; x++) {
      const h = 22
        + ((sig.temp ?? 12) + 10) * 1.5
        + Math.sin(x * 0.9 + y * 0.7) * 26
        + ((sig.hum ?? 60) - 50) * 0.7;
      const cx = 280 + (x - y) * cell * 0.92 + (sig.wind ?? 8) * 0.25;
      const cy = 450 + (x + y) * cell * 0.46;
      bars.push({ x, y, h: clamp(h, 18, 240), cx, cy });
    }
  }

  bars.sort((a, b) => (a.x + a.y) - (b.x + b.y));

  const shapes = [];
  let accentArea = 0;
  for (const bar of bars) {
    const { cx, cy, h } = bar;
    const ty = cy - h;
    const top = `${f1(cx)},${f1(ty - cell * 0.4)} ${f1(cx + cell * 0.8)},${f1(ty)} ${f1(cx)},${f1(ty + cell * 0.4)} ${f1(cx - cell * 0.8)},${f1(ty)}`;
    const left = `${f1(cx - cell * 0.8)},${f1(ty)} ${f1(cx)},${f1(ty + cell * 0.4)} ${f1(cx)},${f1(cy + cell * 0.4)} ${f1(cx - cell * 0.8)},${f1(cy)}`;
    const right = `${f1(cx + cell * 0.8)},${f1(ty)} ${f1(cx)},${f1(ty + cell * 0.4)} ${f1(cx)},${f1(cy + cell * 0.4)} ${f1(cx + cell * 0.8)},${f1(cy)}`;
    const hot = bar.x === 2 && bar.y === 3 && pal.accentBudget > 0;
    const topFill = hot ? pal.accent : mixHex(pal.ink, pal.accent2, clamp(h / 260, 0, 0.55));
    if (hot) accentArea += (cell * 0.8 * cell * 0.8) / (560 * 996);
    shapes.push(`<polygon points="${left}" fill="${mixHex(pal.ink, pal.bg, 0.42)}" opacity="0.9"/>`);
    shapes.push(`<polygon points="${right}" fill="${pal.mute}" opacity="0.55"/>`);
    shapes.push(`<polygon points="${top}" fill="${topFill}" opacity="0.92"/>`);
  }

  return {
    kind: 'isometric-surface',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${shapes.join('')}`),
    coverage: 0.56,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: { columns: NX, rows: NY, cell },
    linkage: 0.58,
    shapes: [],
  };
}

function artNoiseRidges(sig, pal) {
  const levels = 7;
  const paths = [];
  let accentArea = 0;

  for (let i = 0; i < levels; i++) {
    const baseY = 420 + i * 62 + (sig.temp ?? 10) * 1.8;
    const amp = 40 + (sig.hum ?? 60) * 0.9 + i * 4;
    const pts = [];
    for (let k = 0; k <= 32; k++) {
      const x = (k / 32) * 560;
      const n = Math.sin(k * 0.55 + i * 1.7 + sig.dayOfYear * 0.13) * amp * 0.45
        + Math.sin(k * 1.31 + i * 0.9) * amp * 0.22
        + Math.sin(k * 0.19 + i * 0.4) * amp * 0.33;
      pts.push(`${f1(x)},${f1(baseY + n)}`);
    }
    const d = `M0,996 L${pts.join(' L')} L560,996 Z`;
    const isAccent = i === 2 && pal.accentBudget > 0;
    if (isAccent) accentArea = 0.065;
    const fill = isAccent ? pal.accent : (i % 2 ? pal.ink : pal.mute);
    paths.push(`<path d="${d}" fill="${fill}" opacity="${isAccent ? 0.85 : f2(0.14 + i * 0.035)}"/>`);
  }

  return {
    kind: 'noise-ridges',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${paths.join('')}`),
    coverage: 0.58,
    accentArea,
    mapping: { temp: true, hum: true, wind: false, sky: false },
    params: { levels },
    linkage: 0.5,
    shapes: [],
  };
}

function artOrbital(sig, pal) {
  const hum = sig.hum ?? 60;
  const temp = sig.temp ?? 15;
  const cx = 300 + Math.sin(sig.dayOfYear * 0.2) * 30;
  const cy = 430 + temp * 2;
  const rings = 5 + Math.round(hum / 25);
  const circles = [];
  let accentArea = 0;

  for (let i = 0; i < rings; i++) {
    const r = 60 + i * 38 + (hum - 50) * 0.4;
    const isAccent = i === 1 && pal.accentBudget > 0;
    const fill = isAccent ? pal.accent : (i % 2 ? pal.ink : pal.mute);
    if (isAccent) accentArea = Math.PI * r * r / (560 * 996) * 0.55;
    circles.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${fill}" opacity="${isAccent ? 0.9 : f2(0.06 + i * 0.02)}"/>`);
  }

  circles.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(90 + hum * 0.5)}" fill="${pal.bg}" opacity="0.62"/>`);

  return {
    kind: 'orbital',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${circles.join('')}`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: true, hum: true, wind: false, sky: false },
    params: { rings, cx: f1(cx), cy: f1(cy) },
    linkage: 0.46,
    shapes: [],
  };
}

function artHalftone(sig, pal) {
  const cols = 20;
  const rows = 34;
  const cw = 560 / cols;
  const ch = 996 / rows;
  const focusX = 280 + Math.cos(sig.dayOfYear * 0.2) * 70;
  const focusY = 420 + (sig.temp ?? 10) * 4;
  const dots = [];
  let accent = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = cw * (c + 0.5);
      const y = ch * (r + 0.5);
      const d = Math.hypot(x - focusX, y - focusY);
      const radius = clamp(4.2 - d / 170 + (sig.hum ?? 60) * 0.02, 0.5, 4.4);
      const isAccent = pal.accentBudget > 0 && (c === 2 || c === 3) && r % 9 === 0;
      if (isAccent) accent++;
      dots.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(radius)}" fill="${isAccent ? pal.accent : pal.ink}" opacity="${isAccent ? 0.95 : 0.78}"/>`);
    }
  }

  return {
    kind: 'halftone-gradient',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${dots.join('')}`),
    coverage: 0.45,
    accentArea: accent / (cols * rows) * 0.45,
    mapping: { temp: true, hum: true, wind: false, sky: false },
    params: { cols, rows, focusX: f1(focusX), focusY: f1(focusY) },
    linkage: 0.44,
    shapes: [],
  };
}

/**
 * SWISS：12 栏模块网格 + 连续密度场。
 * 不再是孤立点阵：fbm 密度 + 湿度/云量/风速共同决定点的存在、半径与偏移；
 * 场与数据带共享同一条基线，栏线从标题贯穿到图形，留白集中在左下。
 */
function artSwissField(sig, pal, o = {}) {
  const seed = o.seed || 1;
  const x0 = 292;
  const y0 = 500;
  const W = 236;
  const H = 384;
  const cols = 9;
  const rows = 18;
  const cw = W / cols;
  const ch = H / rows;
  const moisture = sig.moisture ?? 0.55;
  const gust = sig.gust ?? 0.2;
  const cloud = sig.cloud ?? 0.4;
  const warmth = sig.warmth ?? 0.5;
  const dots = [];
  let accent = 0;
  let filled = 0;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const nx = col / (cols - 1);
      const ny = row / (rows - 1);
      const d = densityField(nx, ny, sig, seed);
      if (d < 0.3) continue;
      const shear = Math.sin(ny * 3.6 + seed * 0.01) * gust * 9;
      const x = x0 + cw * (col + 0.5) + shear;
      const y = y0 + ch * (row + 0.5);
      const r = 0.45 + d * (0.9 + warmth * 0.9);
      const isAccent = pal.accentBudget > 0 && row === 2 && col === cols - 2;
      if (isAccent) accent++;
      filled++;
      dots.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${isAccent ? pal.accent : pal.ink}" opacity="${f2(0.26 + d * 0.5)}"/>`);
    }
  }

  // 连续密度场：同一行的高密度单元用细线连成等值带，点阵不再孤立。
  const contours = [];
  for (let row = 0; row < rows; row++) {
    const pts = [];
    for (let col = 0; col < cols; col++) {
      const d = densityField(col / (cols - 1), row / (rows - 1), sig, seed);
      if (d < 0.34) continue;
      const shear = Math.sin((row / (rows - 1)) * 3.6 + seed * 0.01) * gust * 9;
      pts.push(`${f1(x0 + cw * (col + 0.5) + shear)},${f1(y0 + ch * (row + 0.5))}`);
    }
    if (pts.length >= 4) {
      contours.push(`<path d="M${pts.join(' L')}" fill="none" stroke="${pal.ink}" stroke-width=".8" opacity=".14"/>`);
    }
  }

  // 12 栏导轨：从标题上方贯穿到页脚，成为版式的一部分，而不是装饰。
  const guides = [];
  for (let i = 0; i <= 12; i++) {
    const x = 44 + (i * 472) / 12;
    guides.push(`<line x1="${f1(x)}" y1="104" x2="${f1(x)}" y2="900" stroke="${pal.ink}" stroke-width=".5" opacity=".09"/>`);
  }
  // 数据带基线：与 CSS 中的数据行同一条 y=480 基准，形成标题—数据—场的联系。
  const baseY = 480;
  const densityWave = [];
  for (let k = 0; k <= 24; k++) {
    const x = 44 + (k / 24) * 472;
    const n = fbm2D(k * 0.24 + seed * 0.001, 3.1, seed, 3);
    densityWave.push(`${f1(x)},${f1(baseY - 3 - n * (10 + moisture * 14))}`);
  }
  guides.push(`<line x1="44" y1="${baseY}" x2="516" y2="${baseY}" stroke="${pal.ink}" stroke-width=".8" opacity=".32"/>`);
  for (let i = 0; i <= 12; i++) {
    const x = 44 + (i * 472) / 12;
    guides.push(`<line x1="${f1(x)}" y1="${baseY - 4}" x2="${f1(x)}" y2="${baseY + 4}" stroke="${pal.ink}" stroke-width=".6" opacity=".34"/>`);
  }
  guides.push(`<path d="M${densityWave.join(' L')}" fill="none" stroke="${pal.ink}" stroke-width="1" opacity=".34"/>`);

  return {
    kind: 'swiss-field',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${guides.join('')}
      <rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="none" stroke="${pal.ink}" stroke-opacity=".06"/>
      ${contours.join('')}
      ${dots.join('')}`),
    coverage: 0.22 + filled / (cols * rows) * 0.2,
    accentArea: accent * 8 / (560 * 996),
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      cols, rows, x0, y0, fieldW: W, fieldH: H,
      cells: filled, angle: f1(weatherVector(sig).angle),
      density: f1(moisture * 70 + cloud * 30),
    },
    linkage: 0.92,
    shapes: [],
  };
}

/**
 * CONSTRUCTIVISM：统一斜向主轴。
 * 风速决定斜轴角度与红梁斜率，温度决定梁厚，湿度决定黑楔体量；
 * 黑色立柱固定在 x=492（标题右缘之外），从结构上消除 USSR 的 R 与黑柱重叠。
 */
function artConstructivist(sig, pal, o = {}) {
  const wind = clamp(sig.wind ?? 8, 0, 30);
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const angle = -30 - wind * 0.55;
  const redH = 16 + temp * 18;
  const mastX = 492;
  const mastW = 54;
  const mastTop = 268;
  const mastH = 250 + hum * 170;
  const mass = 150 + hum * 210;
  const cut = 120 + (1 - hum) * 90;
  const circleR = 58 + temp * 20;
  const beamPts = rotRect(280, 575, 920, redH, angle);
  const wedgeTop = 610;
  const accentArea = (920 * redH + mastW * (30 + temp * 40) + Math.PI * circleR * circleR * 0.10) / (560 * 996);

  // 黑色体量只占右下：左下列宽 340 以内留给标题/正文/页脚，结构避让而非事后盖遮罩。
  const shapes = [
    { type: 'poly', points: [[340, 996], [560, wedgeTop], [560, 996]], fill: pal.ink, opacity: 0.94 },
    { type: 'poly', points: beamPts, fill: pal.accent, opacity: 0.94 },
    { type: 'rect', x: mastX, y: mastTop, w: mastW, h: mastH, fill: pal.ink, opacity: 0.94 },
    { type: 'rect', x: mastX, y: mastTop + mastH, w: mastW, h: 30 + temp * 40, fill: pal.accent, opacity: 0.94 },
    { type: 'rect', x: 0, y: 928, w: 560, h: 68, fill: pal.bg, opacity: 1 },
  ];

  const ticks = [];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const x = 44 + t * 420;
    const y = 760 - t * 380;
    ticks.push(`<line x1="${f1(x)}" y1="${f1(y)}" x2="${f1(x + 8)}" y2="${f1(y + 9)}" stroke="${pal.ink}" stroke-width="1" opacity=".26"/>`);
  }

  return {
    kind: 'constructivist-axis',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <path d="M0 650 L560 260" stroke="${pal.ink}" stroke-width=".8" opacity=".18"/>
      <path d="M340 996 L560 ${wedgeTop} L560 996 Z" fill="${pal.ink}" opacity=".94"/>
      <g transform="rotate(${f1(angle)} 280 575)">
        <rect x="-180" y="575" width="920" height="${f1(redH)}" fill="${pal.accent}" opacity=".94"/>
        <rect x="-180" y="${f1(575 + redH + 12)}" width="920" height="5" fill="${pal.bg}" opacity=".78"/>
      </g>
      <rect x="${mastX}" y="${mastTop}" width="${mastW}" height="${f1(mastH)}" fill="${pal.ink}" opacity=".94"/>
      <rect x="${mastX}" y="${f1(mastTop + mastH)}" width="${mastW}" height="${f1(30 + temp * 40)}" fill="${pal.accent}" opacity=".94"/>
      <circle cx="448" cy="742" r="${f1(circleR)}" fill="${pal.accent}" opacity=".12"/>
      ${ticks.join('')}
      <path d="M0 890 L560 500" stroke="${pal.ink}" stroke-width=".8" opacity=".14"/>
      <rect x="0" y="928" width="560" height="68" fill="${pal.bg}"/>
      <line x1="0" y1="928" x2="560" y2="928" stroke="${pal.ink}" stroke-width="1" opacity=".35"/>`),
    coverage: 0.46,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: { angle: f1(angle), redH: f1(redH), mass: f1(mass), cut: f1(cut), mastX, mastW, mastH: f1(mastH), wedgeTop },
    linkage: 0.9,
    shapes,
  };
}

/**
 * ORIENTAL-MIN：多层不规则墨块 + turbulence/displacement + 纸张纤维 + 朱印。
 * 湿度驱动扩散与噪声尺度，风速驱动笔触方向，温度驱动墨色冷暖；
 * 左上为天气读数保留净空，墨迹偏心落在右侧。
 */
function artInkWash(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const vec = weatherVector(sig);
  const seed = o.seed || 1;
  const cx = 428;
  const cy = 292;
  const rx = 118 + hum * 52;
  const ry = 104 + hum * 38;
  const drift = wind * 22;
  const diffusion = 8 + hum * 26;
  const seal = 18;
  const wash = mixHex(pal.ink, pal.tempTint || pal.ink, 0.16 + temp * 0.1);
  const layers = 3 + Math.round((sig.cloud ?? 0.4) * 3);

  const blobs = [
    { cx: cx - 8 + drift, cy: cy - 8, rx, ry, rot: vec.angle * 0.4, op: 0.46 + hum * 0.12 },
    { cx: cx - 84 - drift * 0.4, cy: cy + 96, rx: 82 + hum * 26, ry: 62 + hum * 18, rot: 18, op: 0.24 },
    { cx: cx + 46, cy: cy - 84, rx: 56 + hum * 18, ry: 72 + hum * 16, rot: -38, op: 0.3 },
    { cx: cx - 128, cy: cy + 20, rx: 44, ry: 58, rot: 26, op: 0.14 },
  ].slice(0, layers);

  const defs = [];
  const shapes = [];
  const body = [];
  blobs.forEach((b, i) => {
    const gid = `v5-ink-g${i}`;
    defs.push(`<radialGradient id="${gid}" cx="38%" cy="34%" r="68%">
      <stop offset="0%" stop-color="${wash}" stop-opacity="${f2(b.op)}"/>
      <stop offset="62%" stop-color="${wash}" stop-opacity="${f2(b.op * 0.45)}"/>
      <stop offset="100%" stop-color="${wash}" stop-opacity="0"/>
    </radialGradient>`);
    body.push(`<path d="${blobPath(b.cx, b.cy, b.rx, b.ry, seed + i * 37, 0.3)}" fill="url(#${gid})" transform="rotate(${f1(b.rot)} ${f1(b.cx)} ${f1(b.cy)})"/>`);
    shapes.push({ type: 'circle', cx: b.cx, cy: b.cy, r: Math.max(b.rx, b.ry) * 0.72, fill: wash, opacity: b.op * 0.42 });
  });

  // 笔触：方向由风速决定，长度由湿度决定；叠在墨块上形成飞白。
  const strokes = [];
  for (let i = 0; i < 7; i++) {
    const y = 190 + i * 34 + hash2(i, 3, seed) * 18;
    const len = 60 + hum * 130 + hash2(i, 9, seed) * 60;
    const x = 348 - i * 12;
    strokes.push(`<path d="M${f1(x)} ${f1(y)} Q${f1(x + len * 0.55)} ${f1(y - 10 - hum * 8)} ${f1(x + len)} ${f1(y + 6)}" fill="none" stroke="${wash}" stroke-width="${f2(0.8 + hum * 2.2)}" opacity="${f2(0.1 + hum * 0.16)}"/>`);
  }

  // 纸张纤维：低频、低对比，只覆盖墨迹区域，控制渲染成本。
  const fibers = [];
  for (let i = 0; i < 10; i++) {
    const y = 120 + i * 38;
    fibers.push(`<path d="M250 ${y} Q330 ${y - 6 + hash2(i, 2, seed) * 12} 520 ${y + 4}" fill="none" stroke="${pal.ink}" stroke-width=".45" opacity=".06"/>`);
  }

  return {
    kind: 'ink-wash',
    svg: svgWrap(`<defs>
      ${defs.join('')}
      <filter id="v5-ink-disp" x="232" y="96" width="328" height="440" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="${f3(0.008 + hum * 0.012)} ${f3(0.014 + hum * 0.01)}" numOctaves="3" seed="${seed % 97}" result="t"/>
        <feDisplacementMap in="SourceGraphic" in2="t" scale="${f1(diffusion)}" xChannelSelector="R" yChannelSelector="G"/>
        <feGaussianBlur stdDeviation=".7"/>
      </filter>
    </defs>
    <rect width="560" height="996" fill="${pal.bg}"/>
    <g filter="url(#v5-ink-disp)" transform="rotate(${f1(vec.angle * 0.35)} ${cx} ${cy})">
      ${body.join('')}
      ${strokes.join('')}
    </g>
    <g opacity=".9">${fibers.join('')}</g>
    <g transform="rotate(-2 490 112)">
      <rect x="480" y="100" width="${seal}" height="${seal}" rx="1.5" fill="${pal.accent}" opacity=".92"/>
      <path d="M486 108 H492 M486 115 H492 M488 104 V120" stroke="${pal.bg}" stroke-width="1.3" opacity=".86"/>
    </g>`),
    coverage: 0.28,
    accentArea: (seal * seal) / (560 * 996),
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      cx: f1(cx), cy: f1(cy), rx: f1(rx), ry: f1(ry),
      drift: f1(drift), diffusion: f1(diffusion), seal,
      angle: f1(vec.angle), layers,
    },
    linkage: 0.84,
    shapes,
  };
}

/* ------------------------------------------------------------------ *
 * 4b. V5.3 气象形态学：空间曲面 / 流场 / 地貌 / 层叠 / 摄影拼贴
 * ------------------------------------------------------------------
 * 规则：每个函数只从 sig 读取真实天气量（温度/湿度/风速/风向/降水/云量），
 * 结构差异来自几何、投影与场，而不是换色；参数全部写进 params 供跨日签名比较。
 */

// 天气归一化：缺失字段按可声明的方式降级（不使用随机数伪造观测）。
function climate(sig) {
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 32, 0, 1);
  const sky = String(sig.sky || 'partly');
  const cloudBySky = { clear: 0.05, partly: 0.3, overcast: 0.7, fog: 0.6, rain: 0.75, snow: 0.55, storm: 0.9 }[sky] ?? 0.4;
  const cloud = clamp(sig.cloudCover != null ? sig.cloudCover : cloudBySky, 0, 1);
  const precipKnown = Number.isFinite(sig.precip);
  const rain = precipKnown
    ? clamp(sig.precip / 7.5, 0, 1)
    : (/rain|storm|雨|雷/.test(sky) ? 0.42 : /snow|雪/.test(sky) ? 0.2 : 0);
  const warm = clamp(temp * 0.72 + 0.28 - cloud * 0.12, 0, 1);
  const dir = Number.isFinite(sig.windRad) ? sig.windRad : null;
  return { temp, hum, wind, cloud, rain, precipKnown, warm, dir, sky, precip: precipKnown ? sig.precip : null };
}

const vec3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function norm3(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}

/**
 * 文字静区：从构图标题盒推导图形可用区域，让雕塑/地貌/拼贴主动避开标题，
 * 而不是把整张海报当成画布后靠遮罩补救。
 */
function artZone(o = {}) {
  const tb = o.titleBox || { x: 44, y: 160, w: 420, h: 300 };
  const topLimit = 96;
  const bottomLimit = 992 - 118;
  const gap = 32;
  const belowTop = tb.y + tb.h + gap;
  const belowH = bottomLimit - belowTop;
  const aboveH = tb.y - gap - topLimit;
  if (belowH >= 300 || belowH >= aboveH) {
    return { x: 28, y: belowTop, w: 504, h: Math.max(210, belowH), side: 'below' };
  }
  return { x: 28, y: topLimit, w: 504, h: Math.max(240, aboveH), side: 'above' };
}

/** 轻量透视相机：yaw 由真实风向决定，pitch 由云量决定；返回世界→海报坐标。 */
function makeCamera(zone, sig, o = {}) {
  const dir = Number.isFinite(sig.windRad) ? sig.windRad : null;
  const yaw = o.yaw ?? (-0.42 + (dir == null ? 0.12 : Math.cos(dir) * 0.34) + (sig.gust ?? 0.2) * 0.3);
  const pitch = o.pitch ?? (0.34 + clamp(sig.cloud ?? 0.35, 0, 1) * 0.16);
  const scale = o.scale ?? Math.min(zone.w * 0.44, zone.h * 0.42);
  const ox = zone.x + zone.w / 2;
  const oy = zone.y + zone.h * 0.55;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const fov = o.fov ?? 0.42;
  const project = (x, y, z) => {
    const X = x * cy - z * sy;
    const Z0 = x * sy + z * cy;
    const Y = y * cp - Z0 * sp;
    const Z = y * sp + Z0 * cp;
    const k = 1 / (1 + Z * fov);
    return { x: ox + X * scale * k, y: oy - Y * scale * k, z: Z, k };
  };
  return { project, yaw, pitch, scale, fov };
}

/** 参数化曲面：绕竖轴连续扭转的壳体，画家排序 + 法线明暗 + 深度雾化。 */
function artParamShell(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const zone = artZone(o);
  const cam = makeCamera(zone, sig, { pitch: 0.34 + cl.cloud * 0.16 });
  const stack = 13 + Math.round(cl.hum * 7); // 层叠截面数：湿度抬升 → 更多截面
  const segs = 16;
  const twist = (0.55 + cl.wind * 1.85) * (0.72 + cl.temp * 0.6);
  const baseR = 0.6 + cl.temp * 0.2 + cl.rain * 0.05;
  const lightAng = (cl.dir ?? 0.9) + 1.15;
  const L = norm3([Math.cos(lightAng) * 0.62, 0.74, Math.sin(lightAng) * 0.62]);
  const secs = [];

  for (let i = 0; i < stack; i++) {
    const v = i / (stack - 1);
    const yy = -0.92 + 1.84 * v;
    // 温度决定体量，湿度决定截面摆动：同一天气不同天仍是同一台“雕塑”。
    const rr = baseR
      * (0.58 + 0.42 * Math.cos((v - 0.5) * Math.PI * 1.08))
      * (1 + (fbm2D(v * 4.1 + seed * 0.001, seed * 0.01, seed, 2) - 0.5) * 0.16);
    const tw = twist * v;
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2 + tw;
      ring.push([rr * Math.cos(a), yy, rr * Math.sin(a)]);
    }
    secs.push(ring);
  }

  const quads = [];
  let accentArea = 0;
  for (let i = 0; i < stack - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = secs[i][j];
      const b = secs[i][j + 1];
      const c = secs[i + 1][j + 1];
      const d = secs[i + 1][j];
      const pa = cam.project(...a);
      const pb = cam.project(...b);
      const pc = cam.project(...c);
      const pd = cam.project(...d);
      const n = norm3(cross3(vec3(b, a), vec3(d, a)));
      const shade = clamp(0.14 + Math.abs(dot3(n, L)) * 0.86, 0, 1);
      const depth = (pa.z + pb.z + pc.z + pd.z) / 4;
      const fog = clamp(0.06 + (depth + 1) * 0.11, 0, 0.32);
      let fill = mixHex(pal.bg, pal.ink, clamp(0.08 + shade * 0.52 - fog * 0.3, 0.05, 0.82));
      fill = mixHex(fill, pal.bg, fog * 0.52);
      const accent = i === Math.round(stack * 0.44) && j >= 1 && j <= 4 && pal.accentBudget > 0;
      if (accent) {
        fill = mixHex(pal.accent, pal.bg, 0.16);
        accentArea = 0.03;
      }
      quads.push({
        z: depth,
        d: `M${f1(pa.x)} ${f1(pa.y)}L${f1(pb.x)} ${f1(pb.y)}L${f1(pc.x)} ${f1(pc.y)}L${f1(pd.x)} ${f1(pd.y)}Z`,
        fill,
        accent,
      });
    }
  }
  quads.sort((x, y) => y.z - x.z); // 远 → 近
  const body = quads.map((q) => `<path d="${q.d}" fill="${q.fill}" stroke="${q.fill}" stroke-width=".45"/>`);

  // 截面轮廓：每隔一节描一条闭合曲线，像实体模型的等高切片。
  const rings = [];
  for (let i = 1; i < stack - 1; i += 2) {
    const pts = secs[i].map((p) => cam.project(...p)).map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L');
    rings.push(`<path d="M${pts}Z" fill="none" stroke="${pal.ink}" stroke-width=".55" opacity=".18"/>`);
  }
  const accRing = Math.round(stack * 0.44);
  const accPts = secs[accRing].map((p) => cam.project(...p)).map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L');
  rings.push(`<path d="M${accPts}Z" fill="none" stroke="${pal.accent}" stroke-width="1.6" opacity=".82"/>`);

  const basePts = [];
  for (let j = 0; j <= 40; j++) {
    const a = (j / 40) * Math.PI * 2;
    const p = cam.project(baseR * 1.02 * Math.cos(a), -0.98, baseR * 1.02 * Math.sin(a));
    basePts.push(`${f1(p.x)} ${f1(p.y)}`);
  }
  const axisA = cam.project(0, 1.02, 0);
  const axisB = cam.project(0, -0.98, 0);
  const projected = `<path d="M${basePts.join('L')}Z" fill="none" stroke="${pal.ink}" stroke-width=".8" opacity=".28" stroke-dasharray="3 5"/>
    <line x1="${f1(axisA.x)}" y1="${f1(axisA.y)}" x2="${f1(axisB.x)}" y2="${f1(axisB.y)}" stroke="${pal.accent2}" stroke-width=".7" opacity=".4" stroke-dasharray="2 6"/>`;

  return {
    kind: 'param-shell',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${body.join('')}
      ${rings.join('')}
      ${projected}`),
    coverage: 0.46,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      stack, segs, twist: f1(twist), baseR: f2(baseR), yaw: f2(cam.yaw), pitch: f2(cam.pitch), fog: f2(cl.cloud),
    },
    linkage: 0.92,
    shapes: [],
  };
}

/** PARAMETRIC · 扭转丝带：一条连续带体在三维中翻滚，宽度由降水收紧，辊转角由湿度决定。 */

function artParamRibbon(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const zone = artZone(o);
  const cam = makeCamera(zone, sig, {
    pitch: 0.28 + cl.cloud * 0.12,
    yaw: -0.95 + cl.wind * 0.5 + (cl.dir == null ? 0 : Math.cos(cl.dir) * 0.2),
  });
  const cols = 26;
  const wsegs = 5;
  const turns = 1.15 + cl.wind * 0.85; // 风速 → 单位高度的扭转圈数
  const rollTurns = (0.5 + cl.hum * 0.9) * (0.75 + cl.rain * 0.4);
  const halfW = 0.19 + cl.rain * 0.05 + cl.temp * 0.03;
  const L = norm3([0.46, 0.76, 0.46]);
  const centerAt = (t) => {
    const th = t * Math.PI * 2 * turns + (cl.dir ?? 0.4) * 0.5;
    const R = 0.58 + 0.24 * Math.sin(t * Math.PI);
    return [R * Math.cos(th), -0.85 + 1.7 * t, R * Math.sin(th)];
  };
  const rows = [];
  const rails = [[], [], []];
  for (let c = 0; c < cols; c++) {
    const t = c / (cols - 1);
    const c0 = centerAt(t);
    const t1 = centerAt(Math.min(1, t + 0.01));
    const t0 = centerAt(Math.max(0, t - 0.01));
    const T = norm3(vec3(t1, t0));
    const S = norm3(cross3(T, [0, 1, 0]));
    const U = norm3(cross3(S, T));
    const roll = t * rollTurns * Math.PI * 2 + cl.wind * 0.8;
    const row = [];
    for (let k = 0; k <= wsegs; k++) {
      const u = (k / wsegs) * 2 - 1;
      const sx = S[0] * Math.cos(roll) + U[0] * Math.sin(roll);
      const sy = S[1] * Math.cos(roll) + U[1] * Math.sin(roll);
      const sz = S[2] * Math.cos(roll) + U[2] * Math.sin(roll);
      const p = [c0[0] + sx * u * halfW, c0[1] + sy * u * halfW, c0[2] + sz * u * halfW];
      row.push(p);
      if (k === 0 || k === Math.round(wsegs / 2) || k === wsegs) rails[k === 0 ? 0 : k === wsegs ? 2 : 1].push(p);
    }
    rows.push(row);
  }

  const quads = [];
  let accentArea = 0;
  for (let c = 0; c < cols - 1; c++) {
    for (let k = 0; k < wsegs; k++) {
      const a = rows[c][k];
      const b = rows[c][k + 1];
      const d = rows[c + 1][k + 1];
      const e = rows[c + 1][k];
      const pa = cam.project(...a);
      const pb = cam.project(...b);
      const pd = cam.project(...d);
      const pe = cam.project(...e);
      const n = norm3(cross3(vec3(b, a), vec3(e, a)));
      const shade = clamp(0.18 + Math.abs(dot3(n, L)) * 0.82, 0, 1);
      const depth = (pa.z + pb.z + pd.z + pe.z) / 4;
      let fill = mixHex(pal.bg, pal.ink, clamp(0.1 + shade * 0.54, 0.06, 0.8));
      fill = mixHex(fill, pal.bg, clamp(0.06 + (depth + 1) * 0.08, 0, 0.24));
      const accent = k === 2 && c % 9 === 4 && pal.accentBudget > 0;
      if (accent) {
        fill = mixHex(pal.accent, pal.bg, 0.18);
        accentArea = 0.03;
      }
      quads.push({
        z: depth,
        d: `M${f1(pa.x)} ${f1(pa.y)}L${f1(pb.x)} ${f1(pb.y)}L${f1(pd.x)} ${f1(pd.y)}L${f1(pe.x)} ${f1(pe.y)}Z`,
        fill,
      });
    }
  }
  quads.sort((x, y) => y.z - x.z);
  const body = quads.map((q) => `<path d="${q.d}" fill="${q.fill}" stroke="${q.fill}" stroke-width=".5"/>`);

  const railPaths = rails.map((rail, i) => {
    const pts = rail.map((p) => cam.project(...p)).map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L');
    return `<path d="M${pts}" fill="none" stroke="${i === 1 ? pal.accent2 : pal.ink}" stroke-width="${i === 1 ? 1.1 : 0.8}" opacity="${i === 1 ? 0.42 : 0.5}"/>`;
  });

  return {
    kind: 'param-ribbon',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${body.join('')}
      ${railPaths.join('')}`),
    coverage: 0.4,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      cols, wsegs, turns: f2(turns), roll: f2(rollTurns), width: f2(halfW), yaw: f2(cam.yaw), pitch: f2(cam.pitch),
    },
    linkage: 0.9,
    shapes: [],
  };
}

/** PARAMETRIC · 流场：真实方向场 + 涡旋/汇点积分流线，疏密与粗细反映局地流速。 */
function artParamFlow(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const zone = artZone(o);
  const cx = zone.x + zone.w / 2;
  const cy = zone.y + zone.h / 2;
  const base = cl.dir != null ? cl.dir : 0.55 + cl.wind * 0.9;
  const vortices = [
    {
      x: zone.x + zone.w * (0.24 + 0.3 * hash2(1, 2, seed)),
      y: cy - zone.h * (0.1 + 0.12 * hash2(3, 4, seed)),
      s: (0.5 + cl.hum * 1.2) * (hash2(5, 6, seed) > 0.5 ? 1 : -1),
    },
    {
      x: zone.x + zone.w * (0.66 + 0.16 * hash2(7, 8, seed)),
      y: cy + zone.h * (0.14 + 0.12 * hash2(9, 10, seed)),
      s: -(0.3 + cl.cloud * 1.0),
    },
  ];
  const sink = {
    x: cx + (hash2(11, 12, seed) - 0.5) * zone.w * 0.5,
    y: cy + (hash2(13, 14, seed) - 0.5) * zone.h * 0.4,
  };
  const conv = 0.22 + (1 - cl.temp) * 0.55 + cl.cloud * 0.3;
  const raw = (x, y) => {
    let ux = Math.cos(base);
    let uy = Math.sin(base);
    for (const v of vortices) {
      const dx = x - v.x;
      const dy = y - v.y;
      const r = Math.hypot(dx, dy) + 24;
      const f = (v.s * 900) / (r * r * 0.055 + 260);
      ux += (-dy / r) * f * 5.4;
      uy += (dx / r) * f * 5.4;
    }
    const sx = sink.x - x;
    const sy = sink.y - y;
    const sr = Math.hypot(sx, sy) + 20;
    ux += (sx / sr) * conv * 1.15;
    uy += (sy / sr) * conv * 1.15;
    return { ux, uy, m: Math.hypot(ux, uy) };
  };

  const lines = 26 + Math.round(cl.hum * 14);
  const steps = 52;
  const stepLen = 4.4 + cl.wind * 3.2;
  const rows = Math.ceil(lines / 7);
  const strokes = [];
  let accentArea = 0;
  let sinkBest = 0;

  for (let l = 0; l < lines; l++) {
    const gx = (l % 7) + 0.16 + hash2(l, 1, seed) * 0.68;
    const gy = Math.floor(l / 7) + 0.16 + hash2(l, 2, seed) * 0.68;
    let x = zone.x + (gx / 7) * zone.w;
    let y = zone.y + (gy / rows) * zone.h;
    const pts = [];
    let speed = 0;
    for (let s = 0; s < steps; s++) {
      const f0 = raw(x, y);
      const m0 = f0.m || 1;
      const xm = x + (f0.ux / m0) * stepLen * 0.5;
      const ym = y + (f0.uy / m0) * stepLen * 0.5;
      const f1v = raw(xm, ym);
      const m1 = f1v.m || 1;
      x += (f1v.ux / m1) * stepLen;
      y += (f1v.uy / m1) * stepLen;
      if (x < zone.x - 34 || x > zone.x + zone.w + 34 || y < zone.y - 34 || y > zone.y + zone.h + 34) break;
      pts.push(`${f1(x)} ${f1(y)}`);
      speed += m1;
      sinkBest = Math.max(sinkBest, m1);
    }
    if (pts.length < 5) continue;
    speed /= pts.length;
    const accent = l === Math.round(lines * 0.18) && pal.accentBudget > 0;
    if (accent) accentArea = 0.02;
    const w = clamp(0.55 + (speed - 0.9) * 0.7, 0.45, 1.9);
    strokes.push(`<path d="M${pts.join('L')}" fill="none" stroke="${accent ? pal.accent : (l % 5 === 0 ? pal.ink : pal.accent2)}" stroke-width="${f2(accent ? 2.1 : w)}" opacity="${accent ? 0.9 : f2(0.1 + clamp(speed / 2.6, 0, 1) * 0.28)}" stroke-linecap="round"/>`);
  }

  // 方向场取样短线：让“场”可见，而不是只看到被场推动的线。
  const ticks = [];
  for (let i = 0; i < 12; i++) {
    const tx = zone.x + ((i % 4) + 0.5) * (zone.w / 4);
    const ty = zone.y + (Math.floor(i / 4) + 0.5) * (zone.h / 3);
    const f = raw(tx, ty);
    const m = f.m || 1;
    ticks.push(`<line x1="${f1(tx)}" y1="${f1(ty)}" x2="${f1(tx + (f.ux / m) * 9)}" y2="${f1(ty + (f.uy / m) * 9)}" stroke="${pal.ink}" stroke-width=".8" opacity=".3"/>`);
  }
  const glyph = `<circle cx="${f1(sink.x)}" cy="${f1(sink.y)}" r="3.2" fill="none" stroke="${pal.accent}" stroke-width="1.2" opacity=".85"/>`;

  return {
    kind: 'param-flow',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${strokes.join('')}
      ${ticks.join('')}
      ${glyph}`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      lines, steps, base: f2(base), conv: f2(conv), speed: f2(sinkBest), step: f2(stepLen),
    },
    linkage: 0.88,
    shapes: [],
  };
}

/** PARAMETRIC · 地貌：斜投影高度场 + 真实等高线（marching squares）+ 剖面与基底投影。 */
function artParamTerrain(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const zone = artZone(o);
  const nx = 20;
  const nz = 13;
  const yaw = -0.55 + (cl.dir == null ? 0.12 : Math.sin(cl.dir) * 0.32) + cl.wind * 0.24;
  const cam = makeCamera(zone, sig, { yaw, pitch: 0.52 + cl.cloud * 0.1, fov: 0.4 });
  const duneDir = cl.dir != null ? cl.dir : 0.8;
  const relief = 0.3 + cl.hum * 0.34 + cl.rain * 0.12;
  const baseY = -0.52 + cl.temp * 0.14;
  const H = [];
  const levels = 7;

  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const u = (ix / (nx - 1)) * 2 - 1;
      const v = (iz / (nz - 1)) * 2 - 1;
      const n = fbm2D(u * 2.4 + 3.1, v * 2.1 - 1.7, seed, 3) - 0.5;
      const ridge = 1 - Math.abs(fbm2D(u * 1.7 + 1.3, v * 1.9 + 2.2, seed + 9, 2) - 0.5) * 2;
      // 风向决定沙脊走向：同一地点换风向，地貌纹理随之转向。
      const dune = Math.sin((u * Math.cos(duneDir) + v * Math.sin(duneDir)) * 4.2 + n * 2.4) * 0.5 + 0.5;
      H.push(clamp(0.5 + n * 1.5 * relief + ridge * relief * 0.5 + (dune - 0.5) * relief * 0.46, 0.08, 0.98));
    }
  }
  const at = (ix, iz) => H[iz * nx + ix];
  const world = (ix, iz) => {
    const u = (ix / (nx - 1)) * 2 - 1;
    const v = (iz / (nz - 1)) * 2 - 1;
    return [u * 1.05, baseY + at(ix, iz) * 0.62, v];
  };
  const L = norm3([Math.cos(duneDir + Math.PI) * 0.5, 0.78, Math.sin(duneDir + Math.PI) * 0.5]);

  const quads = [];
  let accentArea = 0;
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = world(ix, iz);
      const b = world(ix + 1, iz);
      const c = world(ix + 1, iz + 1);
      const d = world(ix, iz + 1);
      const pa = cam.project(...a);
      const pb = cam.project(...b);
      const pc = cam.project(...c);
      const pd = cam.project(...d);
      const n = norm3(cross3(vec3(b, a), vec3(d, a)));
      const shade = clamp(0.14 + Math.abs(dot3(n, L)) * 0.86, 0, 1);
      const depth = (pa.z + pb.z + pc.z + pd.z) / 4;
      let fill = mixHex(pal.bg, pal.ink, clamp(0.1 + shade * 0.48, 0.06, 0.72));
      fill = mixHex(fill, pal.bg, clamp(0.08 + (depth + 1) * 0.12, 0, 0.3));
      quads.push({
        z: depth,
        d: `M${f1(pa.x)} ${f1(pa.y)}L${f1(pb.x)} ${f1(pb.y)}L${f1(pc.x)} ${f1(pc.y)}L${f1(pd.x)} ${f1(pd.y)}Z`,
        fill,
      });
    }
  }
  quads.sort((x, y) => y.z - x.z);
  const body = quads.map((q) => `<path d="${q.d}" fill="${q.fill}" stroke="${q.fill}" stroke-width=".5"/>`);

  // Marching squares：在网格空间取等高线，再投影到斜视空间。
  const contourSegs = [];
  for (let li = 0; li < levels; li++) {
    const lv = 0.12 + (li / (levels - 1)) * 0.82;
    for (let iz = 0; iz < nz - 1; iz++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const h00 = at(ix, iz);
        const h10 = at(ix + 1, iz);
        const h11 = at(ix + 1, iz + 1);
        const h01 = at(ix, iz + 1);
        const pts = [];
        const edge = (x1, z1, x2, z2, hA, hB) => {
          if ((hA < lv) === (hB < lv) || hA === hB) return;
          const t = (lv - hA) / (hB - hA);
          pts.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
        };
        edge(ix, iz, ix + 1, iz, h00, h10);
        edge(ix + 1, iz, ix + 1, iz + 1, h10, h11);
        edge(ix + 1, iz + 1, ix, iz + 1, h11, h01);
        edge(ix, iz + 1, ix, iz, h01, h00);
        if (pts.length === 2) contourSegs.push([lv, pts[0], pts[1]]);
        else if (pts.length === 4) {
          contourSegs.push([lv, pts[0], pts[1]]);
          contourSegs.push([lv, pts[2], pts[3]]);
        }
      }
    }
  }
  const levelPaths = [];
  for (let li = 0; li < levels; li++) {
    const lv = 0.12 + (li / (levels - 1)) * 0.82;
    const segs = contourSegs.filter((s) => Math.abs(s[0] - lv) < 1e-9);
    if (!segs.length) continue;
    const d = segs.map((s) => {
      const p = (pt) => cam.project((pt[0] / (nx - 1)) * 2 - 1, baseY + lv * 0.62, (pt[1] / (nz - 1)) * 2 - 1);
      const p1 = p(s[1]);
      const p2 = p(s[2]);
      return `M${f1(p1.x)} ${f1(p1.y)}L${f1(p2.x)} ${f1(p2.y)}`;
    }).join('');
    const accent = li === levels - 2 && pal.accentBudget > 0;
    if (accent) accentArea = 0.03;
    levelPaths.push(`<path d="${d}" fill="none" stroke="${accent ? pal.accent : pal.ink}" stroke-width="${accent ? 2.1 : 0.65}" opacity="${accent ? 0.86 : 0.26}"/>`);
  }

  // 基底投影：同一组等高线压到基准面，形成空间感而不只是贴图。
  const shadowSegs = contourSegs.filter((s, i) => i % 2 === 0).map((s) => {
    const p = (pt) => cam.project((pt[0] / (nx - 1)) * 2 - 1, baseY - 0.03, (pt[1] / (nz - 1)) * 2 - 1);
    const p1 = p(s[1]);
    const p2 = p(s[2]);
    return `M${f1(p1.x)} ${f1(p1.y)}L${f1(p2.x)} ${f1(p2.y)}`;
  }).join('');
  const shadow = `<path d="${shadowSegs}" fill="none" stroke="${pal.ink}" stroke-width=".55" opacity=".12" stroke-dasharray="3 6"/>`;

  // 剖面：沿一条网格线向下切，露出地层。
  const cutZ = Math.round(nz * 0.62);
  const profile = [];
  for (let ix = 0; ix < nx; ix++) profile.push(cam.project((ix / (nx - 1)) * 2 - 1, baseY + at(ix, cutZ) * 0.62, (cutZ / (nz - 1)) * 2 - 1));
  const floor = profile.map((p, ix) => cam.project((ix / (nx - 1)) * 2 - 1, baseY - 0.32, (cutZ / (nz - 1)) * 2 - 1));
  const sectionD = `M${profile.map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}L${floor.slice().reverse().map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}Z`;
  const section = `<path d="${sectionD}" fill="${pal.ink}" opacity=".06"/>
    <path d="M${profile.map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}" fill="none" stroke="${pal.accent}" stroke-width="1.3" opacity=".7"/>`;

  return {
    kind: 'param-terrain',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${shadow}
      ${body.join('')}
      ${levelPaths.join('')}
      ${section}`),
    coverage: 0.52,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      nx, nz, relief: f2(relief), baseY: f2(baseY), levels, yaw: f2(cam.yaw), pitch: f2(cam.pitch), cutZ,
    },
    linkage: 0.9,
    shapes: [],
  };
}

/** PARAMETRIC · 层叠截面：水平地层沿风向错位堆叠，厚度与起伏由湿度/温度决定。 */
function artParamStrata(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const zone = artZone(o);
  const layers = 9 + Math.round(cl.hum * 5);
  const skew = (cl.wind - 0.35) * 0.9 + (cl.dir == null ? 0 : Math.sin(cl.dir) * 0.35);
  const amp = 0.16 + cl.temp * 0.22 + cl.rain * 0.12;
  const thick = Math.max(6, zone.h * (0.02 + cl.hum * 0.012));
  const freq = 2.2 + cl.wind * 1.8;
  const xs = 16;
  const cx = zone.x + zone.w / 2;
  const bands = [];
  let accentArea = 0;

  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const baseY = zone.y + zone.h * (0.14 + 0.68 * t);
    const shift = (1 - t) * 7 + skew * 12;
    const top = [];
    const bot = [];
    for (let k = 0; k <= xs; k++) {
      const x = zone.x + (k / xs) * zone.w;
      const n = fbm2D(k * 0.22 + i * 0.17, i * 0.31 + seed * 0.001, seed + 5, 2) - 0.5;
      const y = baseY
        + Math.sin(((x - zone.x) / zone.w) * Math.PI * 2 * freq + i * 0.62 + (cl.dir ?? 0)) * amp * zone.h * 0.22
        + n * amp * zone.h * 0.3
        + skew * ((x - cx) / zone.w) * 12;
      top.push([x, y]);
      bot.push([x + shift * (layerEdge(k, xs) ? 1 : 0.35), y + thick]);
    }
    // 侧壁：右端向里收进厚度，形成实体切片。
    const side = `M${f1(top[xs][0])} ${f1(top[xs][1])}L${f1(top[xs][0] + shift)} ${f1(top[xs][1] - thick * 0.35)}L${f1(top[xs][0] + shift)} ${f1(bot[xs][1] - thick * 0.35)}L${f1(bot[xs][0])} ${f1(bot[xs][1])}Z`;
    const shade = clamp(0.1 + t * 0.22 + (i % 2 ? 0.03 : 0), 0.05, 0.5);
    let fill = mixHex(pal.bg, pal.ink, shade);
    const accent = i === Math.round(layers * 0.58) && pal.accentBudget > 0;
    if (accent) {
      fill = mixHex(pal.accent, pal.bg, 0.55);
      accentArea = 0.03;
    }
    bands.push(`<path d="M${top.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}L${bot.slice().reverse().map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z" fill="${fill}" stroke="${accent ? pal.accent : pal.ink}" stroke-width="${accent ? 1.1 : 0.45}" opacity="${accent ? 0.95 : 0.92}"/>`);
    bands.push(`<path d="${side}" fill="${mixHex(pal.bg, pal.ink, Math.min(0.7, shade + 0.12))}" stroke="${pal.ink}" stroke-width=".4" opacity=".8"/>`);
  }

  // 左缘岩芯标尺，给“层叠截面”一个测量参照。
  const ruler = [];
  const rx = zone.x + 8;
  ruler.push(`<line x1="${f1(rx)}" y1="${f1(zone.y + zone.h * 0.1)}" x2="${f1(rx)}" y2="${f1(zone.y + zone.h * 0.9)}" stroke="${pal.ink}" stroke-width=".8" opacity=".3"/>`);
  for (let i = 0; i <= layers; i += 2) {
    const y = zone.y + zone.h * (0.1 + (i / layers) * 0.8);
    ruler.push(`<line x1="${f1(rx)}" y1="${f1(y)}" x2="${f1(rx + 8)}" y2="${f1(y)}" stroke="${pal.ink}" stroke-width=".7" opacity=".3"/>`);
  }

  return {
    kind: 'param-strata',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${bands.join('')}
      ${ruler.join('')}`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: {
      layers, amp: f2(amp), skew: f2(skew), thick: f1(thick), freq: f2(freq), xs,
    },
    linkage: 0.86,
    shapes: [],
  };
}

function layerEdge(k, xs) {
  return k === 0 || k === xs;
}

/** RISOGRAPH · 三块错版：孔版网点 + 双色错位，套印偏移由风速决定。 */
function artRisoPlates(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const seed = o.seed || 1;
  const cols = 16;
  const rows = 30;
  const cw = 560 / cols;
  const ch = 996 / rows;
  const offX = wind * 14 + 2;
  const offY = temp * 10 + 2;
  const angle = 12 + temp * 22;
  const dots = [];
  let accentArea = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = cw * (c + 0.5);
      const y = ch * (r + 0.5);
      const d = fbm2D(c * 0.2, r * 0.18, seed, 3);
      if (d < 0.36) continue;
      const rad = 0.8 + (d - 0.36) * 5.2 * (0.5 + hum);
      dots.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f2(rad)}" fill="${pal.ink}" opacity="${f2(0.2 + d * 0.5)}"/>`);
    }
  }

  const plateAccent = [];
  for (let i = 0; i < 5; i++) {
    const w = 120 + temp * 180;
    const h = 16 + i * 9;
    plateAccent.push(`<rect x="${f1(300 + offX + i * 12)}" y="${f1(250 + offY + i * 62)}" width="${f1(w)}" height="${f2(h)}" fill="${pal.accent}" opacity="${f2(0.28 + i * 0.06)}"/>`);
  }
  if (pal.accentBudget > 0) accentArea = 0.075;

  const plate2 = [];
  for (let i = 0; i < 7; i++) {
    const y = 120 + i * 118 + hash2(i, 5, seed) * 26;
    plate2.push(`<rect x="${f1(60 - offX)}" y="${f1(y)}" width="${f1(300 + (i % 3) * 70)}" height="6" fill="${pal.accent2}" opacity=".32"/>`);
  }

  return {
    kind: 'riso-plates',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <g transform="rotate(${f1(angle)} 280 498)" style="mix-blend-mode:multiply">
        <g transform="translate(${f1(-offX)} ${f1(-offY)})">${dots.join('')}</g>
        <g transform="translate(${f1(offX)} ${f1(offY)})">${plate2.join('')}${plateAccent.join('')}</g>
      </g>
      <rect x="0" y="0" width="560" height="996" fill="none" stroke="${pal.ink}" stroke-width=".6" opacity=".12"/>`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: {
      plates: 3, cols, rows, offX: f1(offX), offY: f1(offY), angle: f1(angle),
    },
    linkage: 0.8,
    shapes: [],
  };
}

/**
 * RISOGRAPH · 摄影拼贴：同一张真实素材做 2–4 个实验裁切面板，
 * 双色调 / 半调网点进入孔版油墨体系；单份 base64 用 <use> 复用，不重复内联。
 * 面板主动落在标题静区之外，避免把照片当成文字底图。
 */
function artPhotoCollage(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const mat = o.material || null;
  const uri = mat && photoDataUri(mat.file);
  // 没有可用素材时退回孔版图形，而不是伪造一张“照片”。
  if (!uri) return artRisoPlates(sig, pal, o);

  const zone = artZone(o);
  const n = 2 + (cl.wind > 0.42 ? 1 : 0) + (cl.hum > 0.62 ? 1 : 0);
  const pid = `pc${(seed % 99991).toString(36)}`;
  const defs = [`<image id="${pid}-img" href="${uri}" width="560" height="996" preserveAspectRatio="xMidYMid slice"/>`];
  const groups = [];
  const panels = [];
  const dark = String(pal.mode) !== 'paper';
  let accentArea = 0;

  for (let i = 0; i < n; i++) {
    const w = clamp(zone.w * (0.56 + 0.12 * hash2(i, 21, seed)), 150, zone.w);
    const h = clamp(zone.h * (0.42 + 0.12 * hash2(i, 22, seed)), 150, zone.h);
    const px = clamp(zone.x + zone.w * (0.02 + 0.5 * (i / Math.max(1, n - 1))) + (hash2(i, 23, seed) - 0.5) * 24, zone.x, zone.x + zone.w - w);
    const py = clamp(zone.y + zone.h * (0.06 + 0.34 * (i % 2)) + (hash2(i, 24, seed) - 0.5) * 30, zone.y, zone.y + zone.h - h);
    const cut = Math.min(w, h) * (0.18 + 0.1 * hash2(i, 25, seed));
    const pts = [
      [px + cut, py], [px + w, py], [px + w, py + h - cut],
      [px + w - cut, py + h], [px, py + h], [px, py + cut],
    ];
    const poly = pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join(' ');
    const rot = (hash2(i, 26, seed) - 0.5) * 2 * (2.5 + cl.wind * 7);
    const cx = px + w / 2;
    const cy = py + h / 2;
    const z = 1.12 + 0.42 * hash2(i, 27, seed);
    const tx = -(z - 1) * 560 * (0.2 + 0.6 * hash2(i, 28, seed));
    const ty = -(z - 1) * 996 * (0.2 + 0.6 * hash2(i, 29, seed));
    defs.push(`<pattern id="${pid}-p${i}" width="560" height="996" patternUnits="userSpaceOnUse"><g transform="translate(${f1(tx)} ${f1(ty)}) scale(${f2(z)})"><use href="#${pid}-img"/></g></pattern>`);
    defs.push(`<clipPath id="${pid}-c${i}"><polygon points="${poly}"/></clipPath>`);
    groups.push(`<g transform="rotate(${f1(rot)} ${f1(cx)} ${f1(cy)})"><g clip-path="url(#${pid}-c${i})">
      <rect x="${f1(px)}" y="${f1(py)}" width="${f1(w)}" height="${f1(h)}" fill="url(#${pid}-p${i})" style="filter:grayscale(1) contrast(1.14)"/>
      <rect x="${f1(px)}" y="${f1(py)}" width="${f1(w)}" height="${f1(h)}" fill="${pal.accent}" style="mix-blend-mode:${dark ? 'screen' : 'multiply'}" opacity="${f2(0.2 + cl.hum * 0.22)}"/>
      <rect x="${f1(px)}" y="${f1(py)}" width="${f1(w)}" height="${f1(h)}" fill="${pal.accent2}" style="mix-blend-mode:${dark ? 'screen' : 'multiply'}" opacity=".13"/>
      <rect x="${f1(px)}" y="${f1(py)}" width="${f1(w)}" height="${f1(h)}" fill="${pal.bg}" opacity=".3"/>
    </g></g>`);
    if (i === 0 && pal.accentBudget > 0) accentArea = 0.035;
    const rad = (rot * Math.PI) / 180;
    const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
    const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    panels.push({ x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh });
  }

  // 半调网点压在最靠前的一块面板上：印刷肌理只加在局部，不盖住整张照片。
  const dot = 4.2 + cl.cloud * 2.2;
  defs.push(`<pattern id="${pid}-dots" width="${f1(dot)}" height="${f1(dot)}" patternUnits="userSpaceOnUse"><circle cx="${f1(dot / 2)}" cy="${f1(dot / 2)}" r="${f2(0.65 + cl.hum * 0.85)}" fill="${pal.ink}" opacity=".55"/></pattern>`);
  const last = panels[panels.length - 1];
  const halftone = `<rect x="${f1(last.x)}" y="${f1(last.y)}" width="${f1(last.w)}" height="${f1(last.h)}" fill="url(#${pid}-dots)" opacity=".34" style="mix-blend-mode:multiply"/>`;

  const marks = [];
  for (let i = 0; i < 3; i++) {
    const mx = 44 + i * 236;
    const my = 986;
    marks.push(`<path d="M${mx - 5} ${my}H${mx + 5}M${mx} ${my - 5}V${my + 5}" stroke="${pal.ink}" stroke-width=".7" opacity=".35"/>`);
  }
  const scale = `<line x1="44" y1="${f1(zone.y + 4)}" x2="${f1(44 + 90 + cl.rain * 90)}" y2="${f1(zone.y + 4)}" stroke="${pal.accent}" stroke-width="1.1" opacity=".6"/>`;

  const coverage = clamp(panels.reduce((a, p) => a + p.w * p.h, 0) / (560 * 996), 0.2, 0.55);
  return {
    kind: 'photo-collage',
    svg: svgWrap(`<defs>${defs.join('')}</defs>
      <rect width="560" height="996" fill="${pal.bg}"/>
      ${groups.join('')}
      ${halftone}
      ${marks.join('')}
      ${scale}`),
    coverage,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      panels: n,
      crop: f2(1.12 + cl.rain * 0.3),
      dot: f1(dot),
      rotation: f1(2.5 + cl.wind * 7),
      yaw: f1(cl.dir == null ? 0 : (cl.dir * 180) / Math.PI),
    },
    linkage: 0.88,
    shapes: panels.map((p) => ({ type: 'rect', x: p.x, y: p.y, w: p.w, h: p.h, fill: pal.bg, opacity: 0.32 })),
    photoBoxes: panels,
    photoCoverage: coverage,
    embedsMaterial: true,
  };
}

/**
 * V5.4 · EDITORIAL：摄影主导的编辑排版。
 * 上 55% 为整幅受光主图，按素材主体类别与天气决定取景焦点和裁切倍率；
 * 下 45% 留给标题与天气读数，用一条印刷规则线分隔，不叠微型 UI。
 */
function artPhotoEditorial(sig, pal, o = {}) {
  const cl = climate(sig);
  const seed = o.seed || 1;
  const mat = o.material || null;
  const uri = mat && photoDataUri(mat.file);
  // 无素材时退回原创图形，绝不伪造照片。
  if (!uri) return artNoiseRidges(sig, pal, o);

  const band = 548;
  const focusByCategory = {
    architecture: 0.46, nature: 0.4, texture: 0.52, object: 0.44, abstract: 0.5, photography: 0.5,
  };
  const fx = clamp(
    0.5 + (cl.dir == null ? 0 : Math.cos(cl.dir) * 0.08) + (hash2(1, 31, seed) - 0.5) * 0.06 + cl.wind * 0.04,
    0.34,
    0.66,
  );
  const fy = clamp(
    (focusByCategory[mat.category] ?? 0.48) + (hash2(2, 31, seed) - 0.5) * 0.06
      + cl.rain * 0.06 + ((sig.temp ?? 12) - 12) / 160,
    0.26,
    0.72,
  );
  const zoom = clamp(1.06 + cl.rain * 0.18 + cl.wind * 0.1, 1.02, 1.4);
  const tx = -(zoom - 1) * 560 * fx;
  const ty = -(zoom - 1) * band * fy;
  const dark = String(pal.mode) !== 'paper';
  const tint = clamp(0.14 + cl.hum * 0.1 + cl.cloud * 0.08, 0.1, 0.3);
  const id = `pe${(seed % 99991).toString(36)}`;
  const svg = svgWrap(`<defs>
      <clipPath id="${id}-c"><rect width="560" height="${band}"/></clipPath>
    </defs>
    <rect width="560" height="996" fill="${pal.bg}"/>
    <g clip-path="url(#${id}-c)">
      <rect width="560" height="${band}" fill="${pal.bg}"/>
      <g transform="translate(${f1(tx)} ${f1(ty)}) scale(${f2(zoom)})">
        <image href="${uri}" x="0" y="0" width="560" height="${band}" preserveAspectRatio="xMidYMid slice" style="filter:grayscale(1) contrast(${f2(1.08 + cl.rain * 0.2)}) brightness(${f2(dark ? 1.06 : 1)})"/>
      </g>
      <rect width="560" height="${band}" fill="${pal.accent}" style="mix-blend-mode:${dark ? 'color' : 'multiply'}" opacity="${f2(tint)}"/>
      <rect width="560" height="${band}" fill="${pal.accent2}" style="mix-blend-mode:${dark ? 'color' : 'multiply'}" opacity="${f2(tint * 0.45)}"/>
      <rect width="560" height="${band}" fill="${pal.bg}" opacity="${f2(0.06 + cl.cloud * 0.1)}"/>
    </g>
    <rect x="0" y="${band - 1}" width="560" height="1" fill="${pal.ink}" opacity=".5"/>
    <rect x="44" y="${band - 16}" width="${f1(18 + cl.wind * 26)}" height="2" fill="${pal.accent}" opacity=".8"/>`);

  return {
    kind: 'photo-editorial',
    svg,
    coverage: 0.55,
    accentArea: 0.004,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      band,
      focusX: f2(fx),
      focusY: f2(fy),
      zoom: f2(zoom),
      crop: f2(zoom),
      tint: f2(tint),
    },
    linkage: 0.9,
    shapes: [],
    photoBoxes: [{ x: 0, y: 0, w: 560, h: band }],
    photoCoverage: band / 996,
    embedsMaterial: true,
  };
}

/** VAPORWAVE · 透视地平线：云量决定地平线，风速决定灭点，温度决定太阳尺度。 */
function artVaporHorizon(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const seed = o.seed || 1;
  const horizon = 350 + (sig.cloud ?? 0.4) * 120;
  const vx = 280 + wind * 90;
  const sunR = 62 + temp * 54;
  const grid = [];
  let accentArea = 0;

  // 地平线以下：透视网格（横向间距按距离压缩，纵向汇聚到灭点）。
  for (let i = 1; i <= 9; i++) {
    const t = i / 9;
    const y = horizon + Math.pow(t, 1.8) * (996 - horizon);
    grid.push(`<line x1="0" y1="${f1(y)}" x2="560" y2="${f1(y)}" stroke="${pal.ink}" stroke-width="${i === 9 ? 1.2 : 0.7}" opacity="${f2(0.12 + t * 0.22)}"/>`);
  }
  for (let i = -7; i <= 7; i++) {
    const xb = 280 + i * 88;
    grid.push(`<line x1="${f1(vx)}" y1="${f1(horizon)}" x2="${f1(xb)}" y2="996" stroke="${pal.ink}" stroke-width=".7" opacity=".18"/>`);
  }

  // 太阳：被扫描带切开，强度由湿度与云量决定。
  const sun = [
    `<circle cx="${f1(vx)}" cy="${f1(horizon - sunR * 0.5)}" r="${f1(sunR)}" fill="${pal.accent}" opacity="${f2(0.7 - (sig.cloud ?? 0.4) * 0.3)}"/>`,
  ];
  for (let i = 0; i < 6; i++) {
    const y = horizon - sunR * 1.2 + i * (sunR * 0.42);
    sun.push(`<rect x="${f1(vx - sunR - 4)}" y="${f1(y)}" width="${f1(sunR * 2 + 8)}" height="${f2(2 + i * 1.2)}" fill="${pal.bg}" opacity="${f2(0.55 + i * 0.06)}"/>`);
  }
  if (pal.accentBudget > 0) accentArea = Math.PI * sunR * sunR * 0.5 / (560 * 996);

  const bands = [];
  for (let i = 0; i < 4; i++) {
    bands.push(`<rect x="0" y="${f1(150 + i * 210 + hash2(i, 2, seed) * 40)}" width="560" height="${f1(2 + hum * 6)}" fill="${pal.accent2}" opacity=".2"/>`);
  }

  return {
    kind: 'vapor-horizon',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${sun.join('')}
      ${grid.join('')}
      ${bands.join('')}
      <line x1="0" y1="${f1(horizon)}" x2="560" y2="${f1(horizon)}" stroke="${pal.accent}" stroke-width="1.4" opacity=".8"/>`),
    coverage: 0.48,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      horizon: f1(horizon), vanishing: f1(vx), sunR: f1(sunR), lines: 9, bands: 4,
    },
    linkage: 0.88,
    shapes: [],
  };
}

/** ORIENTAL-MIN · 立轴：湿度决定墨柱宽度与扩散，风决定笔触倾角，温度决定墨色。 */
function artZenScroll(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const seed = o.seed || 1;
  const w = 120 + hum * 78;
  const x = 388 - w * 0.38;
  const top = 112 + temp * 34;
  const h = 690 - temp * 40;
  const wash = mixHex(pal.ink, pal.tempTint || pal.ink, 0.14 + temp * 0.16);
  const strokes = [];
  let accentArea = 0;

  for (let i = 0; i < 9; i++) {
    const y = top + 40 + (i / 9) * (h - 80);
    const len = w * (0.5 + hash2(i, 4, seed) * 0.7);
    const tilt = (wind - 0.5) * 12;
    strokes.push(`<path d="M${f1(x + w * 0.1)} ${f1(y)} Q${f1(x + len * 0.5)} ${f1(y - 8 - hum * 10)} ${f1(x + w * 0.9)} ${f1(y + tilt)}" fill="none" stroke="${wash}" stroke-width="${f2(1 + hum * 2.4)}" opacity="${f2(0.12 + hum * 0.2)}"/>`);
  }

  const seals = [];
  seals.push(`<rect x="${f1(x + w + 18)}" y="${f1(top + h - 92)}" width="18" height="18" rx="1.5" fill="${pal.accent}" opacity=".9"/>`);
  seals.push(`<path d="M${f1(x + w + 24)} ${f1(top + h - 84)} H${f1(x + w + 30)} M${f1(x + w + 24)} ${f1(top + h - 77)} H${f1(x + w + 30)} M${f1(x + w + 26)} ${f1(top + h - 88)} V${f1(top + h - 72)}" stroke="${pal.bg}" stroke-width="1.2" opacity=".85"/>`);
  accentArea = (18 * 18) / (560 * 996);

  // 纸纤维只在墨柱内，低对比，不抢文字区。
  const fibers = [];
  for (let i = 0; i < 8; i++) {
    const y = top + 30 + i * (h / 8);
    fibers.push(`<path d="M${f1(x)} ${f1(y)} Q${f1(x + w * 0.5)} ${f1(y - 5 + hash2(i, 9, seed) * 10)} ${f1(x + w)} ${f1(y + 3)}" fill="none" stroke="${pal.ink}" stroke-width=".45" opacity=".07"/>`);
  }

  return {
    kind: 'zen-scroll',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <defs><linearGradient id="v5-zen-g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${wash}" stop-opacity=".5"/>
        <stop offset="52%" stop-color="${wash}" stop-opacity=".28"/>
        <stop offset="100%" stop-color="${wash}" stop-opacity=".06"/>
      </linearGradient></defs>
      <rect x="${f1(x - 10)}" y="${f1(top - 18)}" width="${f1(w + 20)}" height="${f1(h + 36)}" fill="none" stroke="${pal.ink}" stroke-width=".6" opacity=".18"/>
      <rect x="${f1(x)}" y="${f1(top)}" width="${f1(w)}" height="${f1(h)}" fill="url(#v5-zen-g)"/>
      <rect x="${f1(x - 14)}" y="${f1(top - 30)}" width="${f1(w + 28)}" height="10" rx="3" fill="${pal.ink}" opacity=".8"/>
      <rect x="${f1(x - 14)}" y="${f1(top + h + 16)}" width="${f1(w + 28)}" height="10" rx="3" fill="${pal.ink}" opacity=".8"/>
      ${strokes.join('')}
      ${fibers.join('')}
      ${seals.join('')}
      <line x1="36" y1="${f1(top + h + 64)}" x2="524" y2="${f1(top + h + 64)}" stroke="${pal.ink}" stroke-width="1" opacity=".25"/>`),
    coverage: 0.3,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: {
      width: f1(w), height: f1(h), x: f1(x), top: f1(top), wash: f1(hum), seal: 18,
    },
    linkage: 0.82,
    shapes: [],
  };
}

/** GLASSMORPHISM · 玻璃叠层：湿度决定层数与厚度，风决定错位方向，温度决定折射色。 */
function artGlassStacks(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const seed = o.seed || 1;
  const panes = 3 + Math.round(hum * 2);
  const baseX = 120 + wind * 44;
  const baseY = 196 + temp * 40;
  const tint = mixHex(pal.accent2, pal.accent, 0.35 + temp * 0.3);

  const panesSvg = [];
  for (let i = 0; i < panes; i++) {
    const x = baseX + i * (34 + wind * 10) + Math.sin(i + seed * 0.01) * 6;
    const y = baseY + i * (52 + hum * 14);
    const w = 300 - i * 18;
    const h = 230 + i * 22;
    const sheen = 18 + wind * 26;
    panesSvg.push(`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="5" fill="${pal.ink}" fill-opacity="${f2(0.03 + i * 0.02)}" stroke="${pal.ink}" stroke-opacity="${f2(0.3 - i * 0.03)}" stroke-width=".9"/>`);
    panesSvg.push(`<path d="M${f1(x)} ${f1(y + h * 0.72)} L${f1(x + w * 0.55)} ${f1(y + h * 0.18)}" stroke="${tint}" stroke-width="${f2(1.4 + hum)}" opacity=".45"/>`);
    panesSvg.push(`<rect x="${f1(x + 10)}" y="${f1(y + 10)}" width="${f1(sheen)}" height="${f1(h - 20)}" fill="${tint}" opacity=".05"/>`);
  }

  const beads = [];
  for (let i = 0; i < 14; i++) {
    const x = 60 + hash2(i, 1, seed) * 460;
    const y = 120 + hash2(i, 2, seed) * 760;
    beads.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(1.4 + hum * 3.2)}" fill="${pal.ink}" opacity=".22"/>`);
  }

  return {
    kind: 'glass-stacks',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <circle cx="${f1(baseX + 210)}" cy="${f1(baseY + 150)}" r="${f1(120 + hum * 60)}" fill="${tint}" opacity=".14"/>
      ${beads.join('')}
      ${panesSvg.join('')}`),
    coverage: 0.44,
    accentArea: 0,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: {
      panes, baseX: f1(baseX), baseY: f1(baseY), haze: f1(hum * 100), sheen: f1(18 + wind * 26),
    },
    linkage: 0.8,
    shapes: [],
  };
}

/** GLASSMORPHISM · 玻璃碎片：斜向多边形叠压，风决定剪切角，湿度决定碎片数。 */
function artGlassShards(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const seed = o.seed || 1;
  const shards = 5 + Math.round(hum * 3);
  const shear = -0.35 - wind * 0.5;
  const spread = 120 + temp * 90;
  const tint = mixHex(pal.accent2, pal.accent, 0.3 + temp * 0.4);
  const shapes = [];
  const lines = [];

  for (let i = 0; i < shards; i++) {
    const baseY = 150 + i * (700 / shards) + hash2(i, 8, seed) * 24;
    const x0 = 40 + hash2(i, 2, seed) * 60;
    const w = 340 + hash2(i, 4, seed) * 180;
    const h = 90 + hash2(i, 6, seed) * spread;
    const dx = w;
    const dy = w * shear + (hash2(i, 9, seed) - 0.5) * 60;
    const pts = [
      `${f1(x0)},${f1(baseY)}`,
      `${f1(x0 + dx)},${f1(baseY + dy)}`,
      `${f1(x0 + dx - 20)},${f1(baseY + dy + h)}`,
      `${f1(x0 + 26)},${f1(baseY + h * 0.82)}`,
    ].join(' ');
    shapes.push(`<polygon points="${pts}" fill="${i % 2 ? tint : pal.ink}" fill-opacity="${f2(0.035 + (i % 3) * 0.02)}" stroke="${pal.ink}" stroke-opacity="${f2(0.22 + wind * 0.2)}" stroke-width=".8"/>`);
    lines.push(`<line x1="${f1(x0 + 20)}" y1="${f1(baseY + h * 0.78)}" x2="${f1(x0 + dx - 24)}" y2="${f1(baseY + dy + h * 0.9)}" stroke="${tint}" stroke-width="1.1" opacity=".4"/>`);
  }

  return {
    kind: 'glass-shards',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <circle cx="${f1(380 - wind * 60)}" cy="${f1(240 + temp * 60)}" r="${f1(90 + hum * 70)}" fill="${tint}" opacity=".12"/>
      ${shapes.join('')}
      ${lines.join('')}`),
    coverage: 0.47,
    accentArea: 0,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: { shards, shear: f1(shear), spread: f1(spread), angle: f1(12 + wind * 40) },
    linkage: 0.8,
    shapes: [],
  };
}

/** GLASSMORPHISM · 玻璃环层：同心偏置环，湿度决定层数，温度决定折射色。 */
function artGlassOrbit(sig, pal, o = {}) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const seed = o.seed || 1;
  const rings = 4 + Math.round(hum * 3);
  const cx = 280 + (wind - 0.5) * 120;
  const cy = 430 + (temp - 0.5) * 90;
  const tint = mixHex(pal.accent, pal.accent2, 0.35 + wind * 0.3);
  const arcs = [];
  const halo = [`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(210 + hum * 70)}" fill="${tint}" opacity=".1"/>`];

  for (let i = 0; i < rings; i++) {
    const r = 60 + i * (44 + hum * 22);
    const off = (hash2(i, 5, seed) - 0.5) * 70 * wind;
    const start = 20 + i * 42 + temp * 60;
    const sweep = 150 + hum * 120;
    const sx = cx + off;
    const sy = cy - off * 0.4;
    arcs.push(`<circle cx="${f1(sx)}" cy="${f1(sy)}" r="${f1(r)}" fill="none" stroke="${i % 2 ? pal.ink : tint}" stroke-width="${f2(1.2 + (rings - i) * 0.5)}" opacity="${f2(0.3 - i * 0.03)}"/>`);
    arcs.push(`<path d="${arcPath(sx, sy, r + 8, start, start + sweep)}" fill="none" stroke="${tint}" stroke-width="${f2(2.4 - i * 0.2)}" opacity="${f2(0.5 - i * 0.05)}"/>`);
  }

  const beads = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + wind;
    const r = 120 + hum * 160;
    beads.push(`<circle cx="${f1(cx + Math.cos(a) * r)}" cy="${f1(cy + Math.sin(a) * r * 0.6)}" r="${f1(2 + hum * 4)}" fill="${pal.ink}" opacity=".3"/>`);
  }

  return {
    kind: 'glass-orbit',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      ${halo.join('')}
      ${arcs.join('')}
      ${beads.join('')}`),
    coverage: 0.42,
    accentArea: 0,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: { rings, cx: f1(cx), cy: f1(cy), tilt: f1(wind * 30), sweep: 1 + hum },
    linkage: 0.82,
    shapes: [],
  };
}

export const ART_KINDS = {
  'dot-field': artDotField,
  'block-field': artBlockField,
  'isometric-surface': artIsometric,
  'noise-ridges': artNoiseRidges,
  orbital: artOrbital,
  'halftone-gradient': artHalftone,
  'swiss-field': artSwissField,
  // 兼容旧配置：同一实现，不产生第二套视觉模板。
  'swiss-dots': artSwissField,
  'constructivist-axis': artConstructivist,
  'ink-wash': artInkWash,
  // V5.2：结构差异型构图（曲面 / 线束 / 地貌 / 孔版 / 透视 / 立轴 / 玻璃）
  'param-shell': artParamShell,
  'param-ribbon': artParamRibbon,
  'param-flow': artParamFlow,
  'param-terrain': artParamTerrain,
  'param-strata': artParamStrata,
  'riso-plates': artRisoPlates,
  'photo-collage': artPhotoCollage,
  'photo-editorial': artPhotoEditorial,
  'vapor-horizon': artVaporHorizon,
  'zen-scroll': artZenScroll,
  'glass-stacks': artGlassStacks,
  'glass-shards': artGlassShards,
  'glass-orbit': artGlassOrbit,
};

/** V5.2 流派 → 首选艺术构造（按结构优先，避免所有流派共用 dot/block 场）。 */
export const STYLE_ART_PREFERENCE = {
  parametric: ['param-shell', 'param-ribbon', 'param-flow', 'param-terrain', 'param-strata'],
  glassmorphism: ['glass-stacks', 'glass-shards', 'glass-orbit'],
  vaporwave: ['vapor-horizon', 'riso-plates'],
  'vaporwave-vhs': ['vapor-horizon', 'riso-plates'],
  risograph: ['photo-collage', 'riso-plates', 'vapor-horizon', 'halftone-gradient'],
  'oriental-min': ['zen-scroll', 'ink-wash', 'noise-ridges'],
  'neo-chinese': ['zen-scroll', 'ink-wash'],
  constructivism: ['constructivist-axis', 'block-field', 'noise-ridges'],
  'ru-construct': ['constructivist-axis', 'block-field', 'noise-ridges'],
  swiss: ['swiss-field', 'dot-field', 'block-field'],
  'swiss-intl': ['swiss-field', 'dot-field', 'block-field'],
  'bauhaus-min': ['block-field', 'orbital'],
};

/**
 * V5.4 每日方向：三个 slot 分别承担摄影主导 / 摄影拼贴 / 原创参数化艺术。
 * 素材不可用时由 planV5Slot 显式降级并记录原因，不静默替换成假照片。
 */
export const SLOT_DIRECTIONS = {
  editorial: {
    id: 'editorial',
    label: 'EDITORIAL',
    material: true,
    arts: ['photo-editorial'],
    compositions: ['photo-editorial'],
    roles: ['editorial-hero'],
    treatments: ['grayscale-contrast', 'duotone-mute'],
  },
  collage: {
    id: 'collage',
    label: 'COLLAGE',
    material: true,
    arts: ['photo-collage'],
    compositions: ['modular-collage', 'constructivist-axis', 'asymmetric', 'editorial-grid'],
    roles: ['collage-cutout', 'background-image'],
    treatments: ['halftone-duotone', 'duotone-split', 'posterize'],
  },
  computational: {
    id: 'computational',
    label: 'COMPUTATIONAL',
    material: false,
    arts: ['param-shell', 'param-ribbon', 'param-flow', 'param-terrain', 'param-strata',
      'noise-ridges', 'halftone-gradient', 'isometric-surface', 'zen-scroll', 'orbital'],
    compositions: ['graphic-sculpture', 'spatial-perspective', 'swiss-grid', 'oriental-void', 'minimal-void', 'asymmetric'],
    roles: [],
    treatments: [],
  },
};

const ART_CSS = '.v5-art{position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden}.v5-art .v5-svg{display:block;width:100%;height:100%}';

export function buildArt(kind, sig, pal, seed, opts = {}) {
  const fn = ART_KINDS[kind] || artDotField;
  const s = hashSeed(`${seed}:${kind}`);
  const art = fn(sig, pal, {
    seed: s,
    rng: mulberry32(s),
    titleBox: opts.titleBox,
    safeArea: opts.safeArea,
    material: opts.material || null,
  });
  art.kind = art.kind || kind;
  art.css = ART_CSS;
  if (!art.mapping) art.mapping = { temp: false, hum: false, wind: false, sky: false };
  if (!Array.isArray(art.shapes)) art.shapes = [];
  art.linkage = clamp(Number(art.linkage ?? 0.5), 0, 1);
  const svg = String(art.svg || '');
  art.nodeCount = (svg.match(/<(?:circle|rect|path|polygon|ellipse|line|g|filter|feTurbulence|feDisplacementMap|feGaussianBlur)\b/g) || []).length;
  art.filters = (svg.match(/<filter\b/g) || []).length;
  return art;
}

/* ------------------------------------------------------------------ *
 * 5. 标题测量与换行
 * ------------------------------------------------------------------ */

function charEm(ch) {
  if (/\s/.test(ch)) return 0.28;
  if (/[iIl1.,:;'’!|]/.test(ch)) return 0.3;
  if (/[mwMW]/.test(ch)) return 0.92;
  if (/[A-Z]/.test(ch)) return 0.66;
  if (/[a-z]/.test(ch)) return 0.54;
  if (/[0-9]/.test(ch)) return 0.58;
  if (/[\u4e00-\u9fff\u3400-\u4dbf]/.test(ch)) return 1;
  return 0.62;
}

export function measureLine(text, size, family = '') {
  let em = 0;
  for (const ch of String(text)) em += charEm(ch);
  const serifFactor = /serif|Songti|Georgia/i.test(family) ? 1.04 : 1;
  return em * size * serifFactor;
}

/**
 * 真实字体宽度估计：字面宽度偏置 + letter-spacing。
 * charEm 对 Arial Black 900 明显低估，V5.0.2 用流派 widthBias 修正，
 * 避免 USSR 这类超重标题实际右缘越过测量框而与图形相撞。
 */
export function measureTitleLine(text, size, family = '', tracking = 0, bias = 1) {
  const chars = [...String(text)];
  const raw = measureLine(text, size, family) * bias;
  const spacing = (Number(tracking) || 0) * size * Math.max(0, chars.length - 1);
  return raw + spacing;
}

function wrapTitle(text, size, maxW, maxLines, family, opts = {}) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  const m = (s) => measureTitleLine(s, size, family, opts.tracking, opts.bias);

  const push = (s) => { if (s) lines.push(s); };

  for (const word of words) {
    // 单词内部绝不切开；超宽时由 fitTitle 降低字号，而不是裁词。
    if (m(word) > maxW + 0.5) return null;
    const cand = cur ? `${cur} ${word}` : word;
    if (m(cand) <= maxW + 0.5) {
      cur = cand;
    } else {
      push(cur);
      cur = word;
    }
    if (lines.length > maxLines) return null;
  }

  if (cur) push(cur);
  if (lines.length > maxLines) return null;
  return lines;
}

function balanceLines(lines, size, maxW, family, opts = {}) {
  if (lines.length !== 2) return lines;
  const m = (s) => measureTitleLine(s, size, family, opts.tracking, opts.bias);
  const a = lines[0].split(/\s+/).filter(Boolean);
  const b = lines[1].split(/\s+/).filter(Boolean);
  const candidates = [];
  const add = (left, right) => {
    if (!left.length || !right.length) return;
    const la = left.join(' ');
    const rb = right.join(' ');
    const wa = m(la);
    const wb = m(rb);
    if (wa <= maxW + 0.5 && wb <= maxW + 0.5) {
      candidates.push({ lines: [la, rb], diff: Math.abs(wa - wb) });
    }
  };

  // 只在词边界移动整词，禁止字符级平衡。
  if (a.length > 1) add(a.slice(0, -1), [a[a.length - 1], ...b]);
  if (b.length > 1) add([...a, b[0]], b.slice(1));

  const current = Math.abs(m(lines[0]) - m(lines[1]));
  candidates.push({ lines, diff: current });
  candidates.sort((x, y) => x.diff - y.diff);
  return candidates[0].lines;
}

function forceWrap(text, size, maxW, maxLines, family, opts = {}) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  const m = (s) => measureTitleLine(s, size, family, opts.tracking, opts.bias);
  for (const word of words) {
    if (m(word) > maxW + 0.5) return null;
    const cand = cur ? `${cur} ${word}` : word;
    if (m(cand) <= maxW + 0.5) {
      cur = cand;
    } else {
      if (cur) lines.push(cur);
      cur = word;
    }
    if (lines.length > maxLines) return null;
  }
  if (cur) lines.push(cur);
  return lines.length && lines.length <= maxLines ? lines : null;
}

export function fitTitle(text, boxW, boxH, maxLines, family, min = 80, max = 200, opts = {}) {
  const safeLines = Math.max(1, maxLines);
  const lh = Number(opts.lineHeight) || 0.84;
  const heightCap = Math.floor(boxH / (safeLines * lh));
  const start = Math.min(max, Math.max(min, heightCap));
  const mOpts = { tracking: opts.tracking || 0, bias: opts.bias || 1 };
  const measure = (l, size) => measureTitleLine(l, size, family, mOpts.tracking, mOpts.bias);

  for (let size = start; size >= min; size--) {
    const lines = wrapTitle(text, size, boxW, maxLines, family, mOpts);
    if (!lines || !lines.length) continue;
    const balanced = balanceLines(lines, size, boxW, family, mOpts);
    const height = balanced.length * size * lh;
    if (height <= boxH + 2 && balanced.every((l) => measure(l, size) <= boxW + 1)) {
      const width = Math.max(...balanced.map((l) => measure(l, size)));
      return { size, lines: balanced, height, width, fits: true };
    }
  }

  const fallback = forceWrap(text, min, boxW, maxLines, family, mOpts);
  if (!fallback) {
    return { size: min, lines: [], height: 0, width: 0, fits: false, reason: 'word-too-wide' };
  }
  const width = Math.max(...fallback.map((l) => measure(l, min)));
  return {
    size: min,
    lines: fallback,
    height: fallback.length * min * lh,
    width,
    fits: fallback.every((l) => measure(l, min) <= boxW + 2),
  };
}

/* ------------------------------------------------------------------ *
 * 6. 内容、文本组件与图文保护
 * ------------------------------------------------------------------ */

function titleHTML(typo) {
  return `<h1 class="title" data-title-px="${typo.size}">${typo.lines.map((l) => `<span class="line">${esc(l)}</span>`).join('')}</h1>`;
}

function metaHTML(c) {
  const w = c.weather;
  return `<p class="meta-date">${esc(c.date)}</p>
    <p class="meta-temp">${esc(c.temp)}</p>
    <p class="meta-cond">${esc(c.cond)}</p>
    <p class="meta-node">${esc(c.node)}</p>
    <p class="meta-wx">湿度 ${esc(w.hum)} · 风 ${esc(w.wind)}</p>
    <p class="meta-wx">体感 ${esc(w.feels)} · 高 ${esc(w.high)} / 低 ${esc(w.low)}</p>`;
}

/** 结构化天气读数：一处 32–44px 温度，其余统一 11px；ZEN / minimal 使用。 */
function wxBlock(c, cls = '') {
  const w = c.weather;
  return `<div class="wx ${cls}" data-wx="${w.ready ? 'full' : 'pending'}">
    <div class="wx-main"><span class="wx-temp">${esc(w.tempNum)}</span><span class="wx-unit">${esc(w.tempUnit)}</span><span class="wx-sky">${esc(w.cond)}</span></div>
    <p class="wx-row">湿度 ${esc(w.hum)} · 风 ${esc(w.wind)}</p>
    <p class="wx-row">体感 ${esc(w.feels)} · 高 ${esc(w.high)} / 低 ${esc(w.low)}</p>
    <p class="wx-term">${esc(w.term)}</p>
  </div>`;
}

function topBar(c) {
  const serial = (String(c.foot || '').match(/NO\.\s*(\d+)/) || [])[1] || String(c.day || '').replace(/\D/g, '');
  return `<header class="v5-top"><span class="kicker">${esc(c.kicker)}</span><span class="top-right"><span class="tag">${esc(c.date)}</span><span class="tag tag-no">N°${esc(serial || '—')}</span>${c.fest ? `<span class="fest">${esc(c.fest)}</span>` : ''}</span></header>`;
}

function footHTML(c) {
  return `<footer class="v5-foot"><span class="foot-left">${esc(c.foot)}</span><a class="sp" href="${esc(c.sponsor)}" target="_blank" rel="noopener">❤ 赞助</a></footer>`;
}

function box(x, y, w, h, type = 'text') {
  return { x, y, w, h, type };
}

function boxesOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function estimateNoteOverflow(text, w, h) {
  if (!text) return 0;
  let lines = 1;
  let x = 0;
  for (const ch of String(text)) {
    const cw = /[\u4e00-\u9fff]/.test(ch) ? 11 : (/\s/.test(ch) ? 3.5 : 6.2);
    if (x + cw > w) {
      lines++;
      x = 0;
    }
    x += cw;
  }
  return lines * 17 + 4 > h ? 1 : 0;
}

function pointInShape(shape, x, y) {
  if (!shape) return false;
  if (shape.type === 'rect') {
    return x >= shape.x && x <= shape.x + shape.w && y >= shape.y && y <= shape.y + shape.h;
  }
  if (shape.type === 'circle') {
    return Math.hypot(x - shape.cx, y - shape.cy) <= shape.r;
  }
  if (shape.type === 'poly' && Array.isArray(shape.points)) {
    let inside = false;
    const pts = shape.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-6) + xi) inside = !inside;
    }
    return inside;
  }
  return false;
}

function shadeAt(art, bg, x, y) {
  let color = bg;
  for (const shape of art.shapes || []) {
    if (pointInShape(shape, x, y)) color = mixHex(color, shape.fill, clamp(shape.opacity ?? 0, 0, 1));
  }
  return color;
}

/**
 * 图文保护：在文字盒内网格采样艺术层的合成色，计算最坏局部对比度；
 * 低于 4.6 时给该盒加一块 0.96 背景遮罩。遮罩不改变艺术层本身，只保护可读性。
 */
function computeProtection(boxes, art, pal) {
  const textBoxes = boxes.filter((b) => b.type !== 'decor');
  if (!textBoxes.length) {
    return { minContrast: 99, minTitleContrast: 99, minBodyContrast: 99, masks: [], effectiveContrast: 99 };
  }
  const areaOf = (b) => b.w * b.h;
  const titleBox = textBoxes.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a), textBoxes[0]);
  let minTitle = 99;
  let minBody = 99;
  const masks = [];

  for (const b of textBoxes) {
    let worst = 99;
    const cols = 8;
    const rows = 6;
    for (let iy = 0; iy < rows; iy++) {
      for (let ix = 0; ix < cols; ix++) {
        const x = b.x + ((ix + 0.5) / cols) * b.w;
        const y = b.y + ((iy + 0.5) / rows) * b.h;
        const c = contrastRatio(shadeAt(art, pal.bg, x, y), pal.ink);
        if (c < worst) worst = c;
      }
    }
    if (b === titleBox) minTitle = Math.min(minTitle, worst);
    else minBody = Math.min(minBody, worst);
    if (worst < 4.6) {
      const pad = 10;
      masks.push({
        x: clamp(b.x - pad, 0, 560),
        y: clamp(b.y - pad, 0, 996),
        w: clamp(b.w + pad * 2, 0, 560),
        h: clamp(b.h + pad * 2, 0, 996),
      });
    }
  }

  const minContrast = Math.min(minTitle, minBody);
  const effectiveContrast = masks.length ? contrastRatio(pal.bg, pal.ink) : minContrast;
  return {
    minContrast: round1(minContrast),
    minTitleContrast: round1(minTitle),
    minBodyContrast: round1(minBody),
    masks,
    effectiveContrast: round1(effectiveContrast),
  };
}

/** 最大连通留白块：把文字盒与主要艺术形体栅格化，洪水填充出占比。 */
function measureNegativeSpace(boxes, art) {
  const cell = 20;
  const cols = 28;
  const rows = 50;
  const occupied = new Uint8Array(cols * rows);
  const markBox = (x, y, w, h) => {
    const c0 = clamp(Math.floor(x / cell), 0, cols - 1);
    const c1 = clamp(Math.floor((x + w) / cell), 0, cols - 1);
    const r0 = clamp(Math.floor(y / cell), 0, rows - 1);
    const r1 = clamp(Math.floor((y + h) / cell), 0, rows - 1);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) occupied[r * cols + c] = 1;
    }
  };
  for (const b of boxes) markBox(b.x, b.y, b.w, b.h);
  for (const shape of art.shapes || []) {
    if ((shape.opacity ?? 0) < 0.08) continue;
    if (shape.type === 'rect') markBox(shape.x, shape.y, shape.w, shape.h);
    else if (shape.type === 'circle') markBox(shape.cx - shape.r, shape.cy - shape.r, shape.r * 2, shape.r * 2);
    else if (shape.type === 'poly') {
      const xs = shape.points.map((p) => p[0]);
      const ys = shape.points.map((p) => p[1]);
      markBox(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    }
  }

  const seen = new Uint8Array(cols * rows);
  let largest = 0;
  const stack = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (occupied[idx] || seen[idx]) continue;
      let count = 0;
      stack.length = 0;
      stack.push(idx);
      seen[idx] = 1;
      while (stack.length) {
        const cur = stack.pop();
        count++;
        const cr = Math.floor(cur / cols);
        const cc = cur % cols;
        const next = [[cr - 1, cc], [cr + 1, cc], [cr, cc - 1], [cr, cc + 1]];
        for (const [nr, nc] of next) {
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
          const ni = nr * cols + nc;
          if (occupied[ni] || seen[ni]) continue;
          seen[ni] = 1;
          stack.push(ni);
        }
      }
      if (count > largest) largest = count;
    }
  }
  return f3(largest / (cols * rows));
}

function finishBuilt(html, boxes, extras) {
  const textBoxes = boxes.filter((b) => b.type !== 'decor');
  const decor = boxes.filter((b) => b.type === 'decor');
  let textOverlap = false;
  for (let i = 0; i < textBoxes.length; i++) {
    for (let j = i + 1; j < textBoxes.length; j++) {
      if (boxesOverlap(textBoxes[i], textBoxes[j])) textOverlap = true;
    }
  }
  const overlapCount = decor.filter((d) => textBoxes.some((t) => boxesOverlap(d, t))).length;
  const textArea = textBoxes.reduce((a, b) => a + b.w * b.h, 0) / (560 * 996);
  const noteOverflow = estimateNoteOverflow(extras.noteText, extras.noteW, extras.noteH);
  const contentPad = extras.contentPad ?? 24;
  const safeArea = extras.safeArea || { x: 20, y: 26, w: 520, h: 950 };
  const textBoundary = textBoxes.every((b) => b.x >= safeArea.x - 0.01
    && b.y >= safeArea.y - 0.01
    && b.x + b.w <= safeArea.x + safeArea.w + 0.01
    && b.y + b.h <= safeArea.y + safeArea.h + 0.01);
  const whitespace = clamp(
    (extras.whitespaceBase ?? 0.4) + (0.5 - (extras.artCoverage ?? 0.5)) * 0.16 - textArea * 0.35,
    0.1,
    0.85,
  );
  const density = clamp((extras.densityBase ?? 0.3) + textArea * 0.5, 0, 1);

  return {
    html,
    boxes,
    textOverlap,
    overlapCount,
    whitespace: round1(whitespace * 100) / 100,
    density: round1(density * 100) / 100,
    balance: extras.balance ?? 0.5,
    gridSnap: extras.gridSnap ?? 0.5,
    accentArea: extras.accentArea ?? 0,
    overflowEstimate: (!extras.typoFits ? 1 : noteOverflow),
    contentPad,
    safeArea,
    textBoundary,
  };
}

/* 每校 6 个标题 × 6 条说明模板。标题按发布序号轮转，说明每 6 条发布推进一格，
   6×6 组合需 36 条发布才循环；同日三个 slot 标题互不重叠、相邻两天分属两半。 */
const COPY_POOLS = {
  'swiss-intl': {
    titles: ['SWISS', 'GRID', 'AXIS', 'ORDER', 'RHYTHM', 'FORM'],
    notes: [
      '网格即构图，红色只做一次断言；留白是版面里最响的部分。',
      '让栏线先说话，文字后落座；每一道留白都有刻度。',
      '横平竖直不是克制，而是把喧闹交给比例。',
      '一张海报只需一个重心，其余位置负责呼吸。',
      '把信息放回栅格，让秩序成为最清楚的语气。',
      '少一种颜色，多一层结构；边缘就是内容。',
    ],
  },
  bauhaus: {
    titles: ['BAUHAUS', 'FORMEN', 'WERK', 'KREIS', 'LINIE', 'RAUM'],
    notes: [
      '形式服从功能：圆、方、线各只保留一次，色块必须落在栏上。',
      '圆是运动，方是停驻，线把两者接成可用的节奏。',
      '先定结构再谈颜色，基本形各司其职就足够。',
      '让材料说出自己的边界，装饰只负责退后。',
      '功能不是冷的，它让每一次重复都有理由。',
      '把形缩到最少，把关系放到最大。',
    ],
  },
  constructivism: {
    titles: ['USSR', 'TENSION', 'VECTOR', 'FORCE', 'DIAGONAL', 'BUILD'],
    notes: [
      '对角线就是建筑：文字、色块与轴线必须共同承重。',
      '让红色像命令一样出现，其余面积只听结构的。',
      '把平面推出纵深，每一道斜线都在向前推进。',
      '字块不是标签，是承重墙；留白是通道。',
      '力量沿轴传递，节奏靠节制的断点建立。',
      '先搭骨架，再让颜色成为唯一的号令。',
    ],
  },
  'op-art': {
    titles: ['OP ART', 'PULSE', 'MOIRE', 'FLUX', 'SHIFT', 'WAVE'],
    notes: [
      '视觉振动来自精确的重复与相位，不来自随机噪声。',
      '每个单元只偏一格，整张海报便开始呼吸。',
      '黑白之间没有灰色地带，只有频率在改变。',
      '让线条挨紧，再退开半步，眼睛会补上运动。',
      '相位错位是节拍器：看得越久，振幅越清楚。',
      '重复到近乎苛刻，偶然才无处藏身。',
    ],
  },
  risograph: {
    titles: ['RISO', 'MISREG', 'LAYER', 'INK', 'GRAIN', 'PRESS'],
    notes: [
      '两色错版：让套印误差成为节奏，纸张本身也是颜色。',
      '荧光油墨不必铺满，透一口气，纸纹就醒了。',
      '先印大的形，再补一次偏移，重叠处自有第三种色。',
      '网目粗一点，边缘软一点，机器的手感就留下来。',
      '版与版之间留一线，错位比对齐更诚实。',
      '让孔版的砂粒进入画面，平整反而显得可疑。',
    ],
  },
  'avant-collage': {
    titles: ['COLLAGE', 'CUT', 'PASTE', 'FRAGMENT', 'SCORE', 'MONTAGE'],
    notes: [
      '碎片必须重新排队：混乱可以很响，但节拍必须清楚。',
      '把旧报纸、色块与手写线放在同一张桌上，先剪再听。',
      '撕口不是瑕疵，是这一页最明确的边缘。',
      '用一条粗线压住喧闹，其他碎片就会找到位置。',
      '不追求完整图像，只寻找彼此撞击的那一瞬。',
      '让尺度和年代互相打断，拼贴才有第二层意思。',
    ],
  },
  futurism: {
    titles: ['FUTUR', 'SPEED', 'VELOCITY', 'ENGINE', 'MOTION', 'VORTEX'],
    notes: [
      '速度就是构图：所有轴线指向下一帧，静止只是暂时状态。',
      '把字母向前推，让斜线拖出残影与风。',
      '机械的节拍不需要整齐，它需要不断加速。',
      '折断的轮廓也能前进，只要方向足够明确。',
      '让噪声变成动力，让页面听见引擎。',
      '今日的终点只是下一段速度的起点。',
    ],
  },
  'arch-space': {
    titles: ['SPACE', 'PLAN', 'MASS', 'FRAME', 'HORIZON', 'SECTION'],
    notes: [
      '空间先于文字：让透视、体块与地平线自己说话。',
      '先画一条地平线，再决定光从哪一面进来。',
      '柱、梁、墙各退一步，空出来的地方才是建筑。',
      '让比例承担叙述，材料只留下必要的阴影。',
      '从剖面看秩序，从平面上看日常如何被安排。',
      '不填满每一个角落，给行走留出方向。',
    ],
  },
  'oriental-min': {
    titles: ['ZEN', 'STILL', 'MIST', 'STONE', 'SILENCE', 'BREATH'],
    notes: [
      '留白不是空：是一枚朱印、一口气，和一条不肯铺满的地平线。',
      '山不必画完，雾到的地方刚好停笔。',
      '一石、一枝、一印，其余交给时间。',
      '让墨色淡到将尽，气息才会从纸上回来。',
      '少到不能再少时，每个位置都开始有重量。',
      '静不是无声，是万物各自回到自己的尺度。',
    ],
  },
  parametric: {
    titles: ['PARAM', 'FIELD', 'SEED', 'PHASE', 'CURVE', 'SYSTEM'],
    notes: [
      '参数不是装饰：每个点、每块面都由温度、湿度与风速解出。',
      '改一个数，整片场就重新排列；没有一笔是孤立的。',
      '从规则长出意外，在约束里看见涌现。',
      '把气象写进几何，今天的风就有自己的形状。',
      '所有偏差都可追溯，所有重复都带一点相位差。',
      '种子决定起点，演化留给每一次运算。',
    ],
  },
};

function copyFor(school, dateStr, slot) {
  const pool = COPY_POOLS[school.id] || {
    titles: [school.displayTitle],
    notes: [school.note],
  };
  const parsed = Date.parse(`${dateStr || ''}T00:00:00Z`);
  const daySerial = Number.isFinite(parsed) ? Math.floor(parsed / 86400000) : dayOfYearOf(dateStr);
  const slotIndex = Math.max(0, (Number(slot) || 1) - 1);
  const sequence = daySerial * 3 + slotIndex;
  const titleCount = pool.titles.length;
  const noteCount = pool.notes.length;
  const titleIndex = ((sequence % titleCount) + titleCount) % titleCount;
  const noteIndex = ((Math.floor(sequence / titleCount) % noteCount) + noteCount) % noteCount;
  const title = pool.titles[titleIndex];
  const noteCore = pool.notes[noteIndex];
  return {
    title,
    noteCore,
    key: `${school.id}|${titleIndex}:${title}|${noteIndex}:${noteCore}`,
    titleIndex,
    noteIndex,
  };
}

function buildContent(ctx, school, sig) {
  const date = String(ctx.dateStr || '').replace(/-/g, '.');
  const tempNum = sig.temp == null ? '--' : `${Math.round(sig.temp)}°`;
  const tempUnit = sig.temp == null ? '' : 'C';
  const temp = sig.temp == null ? '--' : `${Math.round(sig.temp)}°C`;
  const hum = sig.hum == null ? '--' : `${Math.round(sig.hum)}%`;
  const wind = sig.wind == null ? '--' : `${Math.round(sig.wind)} km/h`;
  const feels = sig.feels == null ? '--' : `${Math.round(sig.feels)}°`;
  const high = sig.max == null ? '--' : `${Math.round(sig.max)}°`;
  const low = sig.min == null ? '--' : `${Math.round(sig.min)}°`;
  const cond = sig.cond || (sig.hasData ? sig.labels.sky : '气象待同步');
  const term = sig.term || ctx.node || '—';
  const ready = Boolean(sig.hasData && sig.temp != null && sig.hum != null && sig.wind != null);
  const weatherLine = ready
    ? `${cond} ${temp} · 湿度 ${hum} · 风 ${wind} · 体感 ${feels} · 高 ${high} / 低 ${low}`
    : '气象数据待同步 · 保留空位';
  const copy = copyFor(school, ctx.dateStr || '', ctx.slot);
  const note = `${copy.noteCore} ${sig.hasData
    ? `${cond} ${temp}，湿度 ${hum}，风速 ${wind}。`
    : '本轮气象数据未就绪，保留空位。'}`;
  const fest = ctx.festival
    ? (typeof ctx.festival === 'string'
      ? ctx.festival
      : (ctx.festival.name || ctx.festival.zh || ''))
    : '';
  const foot = ctx.foot ? `${ctx.foot} · V5` : `NO.${pad3(ctx.idx || 0)} · ${ctx.day || date.slice(-2)} · V5`;

  return {
    date,
    day: ctx.day || date.slice(-2),
    temp,
    tempNum,
    tempUnit,
    hum,
    wind,
    feels,
    high,
    low,
    cond,
    weatherLine,
    weather: {
      ready,
      tempNum,
      tempUnit,
      temp,
      cond,
      hum,
      wind,
      feels,
      high,
      low,
      term,
    },
    note,
    copyKey: copy.key,
    copy: { title: copy.title, note: copy.noteCore, key: copy.key, titleIndex: copy.titleIndex, noteIndex: copy.noteIndex },
    fest,
    kicker: `HJ-POSTER / V5 / ${school.id.toUpperCase()}`,
    tag: date,
    title: copy.title,
    sub: `${school.zh} · ${school.movement} · ${school.era}`,
    node: ctx.node || '—',
    foot,
    sponsor: ctx.sponsor || 'https://afdian.com/a/HJ-9',
    pad: padOf(school),
  };
}

/* ------------------------------------------------------------------ *
 * 7. 十种构图（全部按 560×996 设计，渲染时用 --u 等比缩放）
 * ------------------------------------------------------------------ */

const COMP_DEFS = {
  'editorial-grid': {
    titleBox: { x: 40, y: 145, w: 310, h: 330 },
    maxLines: 2,
    dataPx: 34,
    whitespaceDelta: 0.04,
    densityDelta: 0,
    gridSnap: 0.98,
    balance: 0.38,
    css: `.ed-body{position:absolute;left:var(--pad);right:var(--pad);top:14%;bottom:12%;display:grid;grid-template-columns:repeat(12,1fr);grid-template-rows:auto 1fr;gap:0 14px;z-index:4}
    .ed-title{grid-column:1/9;grid-row:1;align-self:start;padding-top:4px}
    .ed-meta{grid-column:10/13;grid-row:1;align-self:start;border-top:1px solid var(--ink);padding-top:10px}
    .ed-note{grid-column:1/7;grid-row:2;align-self:end;padding-bottom:6px}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="ed-body">
        <div class="ed-title">${titleHTML(typo)}</div>
        <aside class="ed-meta meta">${metaHTML(content)}</aside>
        <div class="ed-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      </div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(pad, 145, 310, 330),
        box(406, 145, 122, 205),
        box(pad, 790, 244, 80),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.55,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 244,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  asymmetric: {
    titleBox: { x: 24, y: 190, w: 360, h: 390 },
    maxLines: 2,
    dataPx: 34,
    whitespaceDelta: -0.02,
    densityDelta: 0.04,
    gridSnap: 0.55,
    balance: 0.82,
    css: `.as-title{position:absolute;left:calc(24 * var(--u));top:calc(190 * var(--u));width:calc(360 * var(--u));z-index:5}
    .as-meta{position:absolute;right:var(--pad);top:6%;width:24%;text-align:right;border-right:2px solid var(--accent);padding-right:calc(10 * var(--u));z-index:5}
    .as-meta .meta-temp{font-size:clamp(28px,calc(34 * var(--u)),34px)}
    .as-bar{position:absolute;left:0;top:59%;width:74%;height:calc(12 * var(--u));background:var(--accent);z-index:2}
    .as-note{position:absolute;left:var(--pad);bottom:13%;width:50%;z-index:4}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <aside class="as-meta meta">${metaHTML(content)}</aside>
      <div class="as-title">${titleHTML(typo)}</div>
      <div class="as-bar" aria-hidden="true"></div>
      <div class="as-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(400, 60, 124, 180),
        box(24, 190, 360, 390),
        box(0, 588, 414, 12, 'decor'),
        box(pad, 790, 260, 80),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.55,
        balance: this.balance,
        gridSnap: this.gridSnap,
        accentArea: (414 * 12) / (560 * 996),
        noteText: content.note,
        noteW: 260,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'modular-collage': {
    titleBox: { x: 34, y: 256, w: 440, h: 300 },
    maxLines: 2,
    dataPx: 34,
    whitespaceDelta: -0.08,
    densityDelta: 0.1,
    gridSnap: 0.35,
    balance: 0.75,
    css: `.slab{position:absolute;background:var(--bg);border:1px solid var(--ink);padding:calc(10 * var(--u));z-index:4}
    .slab-title{left:calc(34 * var(--u));top:calc(256 * var(--u));width:calc(440 * var(--u));z-index:6;border:1px solid var(--ink);background:var(--bg)}
    .slab-meta{right:calc(24 * var(--u));top:calc(70 * var(--u));width:calc(147 * var(--u));border-top:2px solid var(--accent);z-index:5}
    .slab-node{right:calc(28 * var(--u));bottom:24%;width:calc(147 * var(--u));min-height:calc(112 * var(--u));padding:calc(12 * var(--u));z-index:5}
    .slab-note{left:calc(39 * var(--u));bottom:13%;width:calc(300 * var(--u));z-index:5}
    .node-day{display:block;font-family:var(--display);font-size:clamp(24px,calc(32 * var(--u)),32px);line-height:0.9;font-weight:var(--fw)}
    .node-node{display:block;font-family:var(--body);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.45;letter-spacing:.1em;margin-top:calc(6 * var(--u));text-transform:uppercase}`,
    build({ content, typo, school, pal }) {
      const pad = content.pad;
      const accentInk = contrastRatio(pal.bg, pal.accent) > 4.5 ? pal.bg : pal.ink;
      const html = `${topBar(content)}
      <div class="slab slab-meta meta">${metaHTML(content)}</div>
      <div class="slab slab-title">${titleHTML(typo)}</div>
      <div class="slab slab-node" style="background:${pal.accent};color:${accentInk};border-color:${pal.accent}">
        <span class="node-day">${esc(content.day)}</span>
        <span class="node-node">${esc(content.node)}</span>
      </div>
      <div class="slab slab-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(371, 70, 147, 180),
        box(34, 256, 440, 300),
        box(371, 640, 147, 120),
        box(39, 780, 300, 90),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.52,
        balance: this.balance,
        gridSnap: this.gridSnap,
        accentArea: (168 * 112) / (560 * 996),
        noteText: content.note,
        noteW: 300,
        noteH: 90,
        typoFits: typo.fits,
      });
    },
  },

  'spatial-perspective': {
    titleBox: { x: 36, y: 100, w: 400, h: 260 },
    maxLines: 2,
    dataPx: 34,
    whitespaceDelta: 0.02,
    densityDelta: -0.02,
    gridSnap: 0.78,
    balance: 0.5,
    css: `.sp-title{position:absolute;left:var(--pad);top:9%;width:calc(400 * var(--u));z-index:5}
    .sp-meta{position:absolute;right:var(--pad);top:9%;width:calc(104 * var(--u));text-align:right;border-top:1px solid var(--ink);padding-top:calc(8 * var(--u));z-index:5}
    .sp-meta .meta-temp{font-size:clamp(28px,calc(34 * var(--u)),34px)}
    .sp-horizon{position:absolute;left:0;right:0;top:44%;height:1px;background:var(--ink);opacity:.2;z-index:2}
    .sp-axis{position:absolute;left:72%;top:44%;width:1px;height:38%;background:var(--accent);opacity:.55;z-index:2}
    .sp-axis::before,.sp-axis::after{content:"";position:absolute;left:calc(-4 * var(--u));width:calc(9 * var(--u));height:1px;background:var(--accent)}
    .sp-axis::before{top:18%}.sp-axis::after{top:58%}
    .sp-note{position:absolute;left:var(--pad);bottom:13%;width:46%;z-index:4}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="sp-title">${titleHTML(typo)}</div>
      <aside class="sp-meta meta">${metaHTML(content)}</aside>
      <div class="sp-horizon" aria-hidden="true"></div>
      <div class="sp-axis" aria-hidden="true"></div>
      <div class="sp-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(pad, 100, 400, 260),
        box(420, 100, 104, 200),
        box(0, 440, 560, 1, 'decor'),
        box(403, 440, 1, 360, 'decor'),
        box(pad, 790, 250, 80),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.56,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 250,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'graphic-sculpture': {
    titleBox: { x: 36, y: 75, w: 400, h: 230 },
    maxLines: 2,
    dataPx: 34,
    whitespaceDelta: -0.04,
    densityDelta: 0.02,
    gridSnap: 0.42,
    balance: 0.62,
    css: `.sc-title{position:absolute;left:var(--pad);top:7%;width:calc(400 * var(--u));z-index:6}
    .sc-ring{position:absolute;right:-10%;top:24%;width:72%;aspect-ratio:1;border:2px solid var(--accent);border-radius:50%;opacity:.8;z-index:2}
    .sc-panel{position:absolute;left:var(--pad);bottom:10%;width:62%;background:var(--bg);border-top:1px solid var(--ink);padding-top:calc(10 * var(--u));z-index:5}
    .sc-panel .meta{margin-top:calc(8 * var(--u))}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="sc-title">${titleHTML(typo)}</div>
      <div class="sc-ring" aria-hidden="true"></div>
      <div class="sc-panel">
        <p class="note" data-note-px="11">${esc(content.note)}</p>
        <div class="sc-meta meta">${metaHTML(content)}</div>
      </div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(pad, 75, 400, 230),
        box(330, 230, 300, 300, 'decor'),
        box(pad, 735, 330, 40),
        box(pad, 790, 330, 140),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.56,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 330,
        noteH: 40,
        typoFits: typo.fits,
      });
    },
  },

  'swiss-grid': {
    titleBox: { x: 44, y: 148, w: 472, h: 210 },
    maxLines: 1,
    dataPx: 40,
    whitespaceDelta: 0.02,
    densityDelta: -0.02,
    gridSnap: 1,
    balance: 0.3,
    css: `.sw-title{position:absolute;left:calc(44 * var(--u));top:calc(148 * var(--u));width:calc(472 * var(--u));z-index:6}
    .sw-data{position:absolute;left:calc(44 * var(--u));top:calc(398 * var(--u));width:calc(472 * var(--u));display:grid;grid-template-columns:repeat(12,minmax(0,1fr));grid-auto-rows:auto;column-gap:calc(8 * var(--u));row-gap:calc(4 * var(--u));border-top:1px solid var(--ink);padding-top:calc(10 * var(--u));z-index:6}
    .sw-data .d-date{grid-column:1/7;grid-row:1;min-width:0;font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.4;letter-spacing:.1em;color:var(--ink)}
    .sw-data .d-temp{grid-column:7/13;grid-row:1;min-width:0;justify-self:end;font-family:var(--display);font-weight:var(--fw);font-size:clamp(26px,calc(38 * var(--u)),38px);line-height:1;letter-spacing:-.04em;color:var(--ink);white-space:nowrap;font-variant-numeric:tabular-nums}
    .sw-data .d-cond{grid-column:1/7;grid-row:2;min-width:0;font-family:var(--body);font-size:clamp(13px,calc(17 * var(--u)),17px);line-height:1.15;color:var(--ink)}
    .sw-data .d-wx{grid-column:7/13;grid-row:2;min-width:0;font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.04em;color:var(--mute);text-align:right}
    .sw-note{position:absolute;left:calc(44 * var(--u));bottom:13%;width:calc(250 * var(--u));z-index:5}
    .sw-data .sw-term{grid-column:1/13;grid-row:3;min-width:0;margin-top:calc(3 * var(--u));padding-top:calc(6 * var(--u));border-top:1px solid var(--ink);font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);letter-spacing:.16em;color:var(--accent);line-height:1.4}`,
    build({ content, typo, school }) {
      const html = `${topBar(content)}
      <div class="sw-title">${titleHTML(typo)}</div>
      <div class="sw-data" data-wx="${content.weather.ready ? 'full' : 'pending'}">
        <div class="d-date">${esc(content.date)}<br>NO.${esc(content.day)}</div>
        <div class="d-temp">${esc(content.temp)}</div>
        <div class="d-cond">${esc(content.cond)}</div>
        <div class="d-wx">湿度 ${esc(content.weather.hum)} · 风 ${esc(content.weather.wind)}<br>体感 ${esc(content.weather.feels)} · 高 ${esc(content.weather.high)} / 低 ${esc(content.weather.low)}</div>
        <div class="sw-term">${esc(content.weather.term)}</div>
      </div>
      <div class="sw-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(44, 34, 472, 24),
        box(44, 148, 472, 210),
        box(44, 398, 472, 116),
        box(44, 790, 250, 80),
        box(44, 952, 472, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.4,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 250,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'constructivist-axis': {
    titleBox: { x: 36, y: 206, w: 330, h: 280 },
    maxLines: 1,
    dataPx: 36,
    whitespaceDelta: -0.03,
    densityDelta: 0.06,
    gridSnap: 0.4,
    balance: 0.86,
    css: `.ca-title{position:absolute;left:calc(36 * var(--u));top:calc(206 * var(--u));width:calc(330 * var(--u));z-index:6}
    .ca-meta{position:absolute;right:calc(36 * var(--u));top:calc(62 * var(--u));width:calc(142 * var(--u));text-align:right;border-right:3px solid var(--accent);padding-right:calc(9 * var(--u));z-index:6}
    .ca-meta .meta-temp{font-size:clamp(30px,calc(36 * var(--u)),36px)}
    .ca-note{position:absolute;left:calc(36 * var(--u));bottom:12%;width:calc(270 * var(--u));z-index:5}
    .ca-rule{position:absolute;left:calc(36 * var(--u));bottom:8%;width:calc(488 * var(--u));height:1px;background:var(--ink);opacity:.2;z-index:2}`,
    build({ content, typo, school }) {
      const html = `${topBar(content)}
      <div class="ca-title">${titleHTML(typo)}</div>
      <aside class="ca-meta meta">${metaHTML(content)}</aside>
      <div class="ca-rule" aria-hidden="true"></div>
      <div class="ca-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(36, 34, 488, 24),
        box(382, 62, 142, 190),
        box(36, 206, 330, 280),
        box(36, 792, 270, 80),
        box(36, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.48,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 270,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'oriental-void': {
    titleBox: { x: 44, y: 552, w: 460, h: 200 },
    maxLines: 1,
    dataPx: 40,
    whitespaceDelta: 0.08,
    densityDelta: -0.08,
    gridSnap: 0.94,
    balance: 0.26,
    css: `.wx-zen{position:absolute;left:calc(44 * var(--u));top:calc(76 * var(--u));width:calc(214 * var(--u));z-index:6;border-left:1px solid var(--ink);padding-left:calc(12 * var(--u))}
    .wx-zen .wx-temp{font-size:clamp(30px,calc(40 * var(--u)),40px)}
    .ov-title{position:absolute;left:calc(44 * var(--u));top:calc(552 * var(--u));width:calc(460 * var(--u));z-index:6}
    .ov-sub{position:absolute;left:calc(44 * var(--u));top:calc(768 * var(--u));width:calc(460 * var(--u));font-family:var(--body);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.55;letter-spacing:.12em;color:var(--mute);margin:0}
    .ov-note{position:absolute;left:calc(44 * var(--u));top:calc(814 * var(--u));width:calc(420 * var(--u));z-index:5}`,
    build({ content, typo, school }) {
      const html = `${topBar(content)}
      ${wxBlock(content, 'wx-zen')}
      <div class="ov-title">${titleHTML(typo)}</div>
      <p class="ov-sub">${esc(content.sub)}</p>
      <div class="ov-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(44, 34, 472, 24),
        box(44, 76, 214, 200),
        box(44, 552, 460, 200),
        box(44, 768, 460, 18),
        box(44, 814, 420, 44),
        box(44, 952, 472, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.28,
        balance: this.balance,
        gridSnap: this.gridSnap,
        accentArea: (18 * 18) / (560 * 996),
        noteText: content.note,
        noteW: 420,
        noteH: 44,
        typoFits: typo.fits,
      });
    },
  },

  'fallback-grid': {
    titleBox: { x: 44, y: 150, w: 420, h: 300 },
    maxLines: 2,
    dataPx: 32,
    whitespaceDelta: 0.02,
    densityDelta: -0.02,
    gridSnap: 0.95,
    balance: 0.42,
    css: `.c-fallback-grid .v5-art{opacity:.28}
    .fg-title{position:absolute;left:calc(44 * var(--u));top:calc(150 * var(--u));width:calc(420 * var(--u));z-index:6}
    .fg-meta{position:absolute;left:calc(44 * var(--u));top:calc(500 * var(--u));width:calc(320 * var(--u));z-index:5}
    .fg-meta .meta-temp{font-size:clamp(28px,calc(32 * var(--u)),32px)}
    .fg-note{position:absolute;left:calc(44 * var(--u));bottom:12%;width:calc(380 * var(--u));z-index:5}`,
    build({ content, typo, school }) {
      const html = `${topBar(content)}
      <div class="fg-title">${titleHTML(typo)}</div>
      <aside class="fg-meta meta">${metaHTML(content)}</aside>
      <div class="fg-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(44, 34, 472, 24),
        box(44, 150, 420, 300),
        box(44, 500, 320, 180),
        box(44, 780, 380, 80),
        box(44, 952, 472, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.3,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 380,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'minimal-void': {
    titleBox: { x: 44, y: 560, w: 460, h: 200 },
    maxLines: 1,
    dataPx: 40,
    whitespaceDelta: 0.16,
    densityDelta: -0.1,
    gridSnap: 0.9,
    balance: 0.3,
    css: `.wx-mv{position:absolute;left:calc(44 * var(--u));top:calc(92 * var(--u));width:calc(200 * var(--u));z-index:5}
    .wx-mv .wx-temp{font-size:clamp(30px,calc(40 * var(--u)),40px)}
    .mv-mark{position:absolute;right:12%;top:18%;width:42%;aspect-ratio:1;border:1px solid var(--accent);border-radius:50%;opacity:.55;z-index:2}
    .mv-dot{position:absolute;right:14%;top:22%;width:calc(10 * var(--u));height:calc(10 * var(--u));border-radius:50%;background:var(--accent);z-index:3}
    .mv-title{position:absolute;left:calc(44 * var(--u));top:calc(560 * var(--u));width:calc(460 * var(--u));z-index:5}
    .mv-sub{position:absolute;left:calc(44 * var(--u));top:calc(768 * var(--u));width:calc(460 * var(--u));font-family:var(--body);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.55;letter-spacing:.12em;color:var(--mute);margin:0}
    .mv-note{position:absolute;left:calc(44 * var(--u));top:calc(814 * var(--u));width:calc(400 * var(--u));z-index:4}`,
    build({ content, typo, school }) {
      const html = `${topBar(content)}
      ${wxBlock(content, 'wx-mv')}
      <div class="mv-mark" aria-hidden="true"><span class="mv-dot"></span></div>
      <div class="mv-title">${titleHTML(typo)}</div>
      <p class="mv-sub">${esc(content.sub)}</p>
      <div class="mv-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(44, 34, 472, 24),
        box(44, 92, 200, 180),
        box(44, 560, 460, 200),
        box(44, 768, 460, 18),
        box(44, 814, 400, 44),
        box(44, 952, 472, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.5,
        balance: this.balance,
        gridSnap: this.gridSnap,
        accentArea: Math.PI * 5 * 5 / (560 * 996),
        noteText: content.note,
        noteW: 400,
        noteH: 44,
        typoFits: typo.fits,
      });
    },
  },
  'photo-editorial': {
    titleBox: { x: 44, y: 604, w: 472, h: 210 },
    maxLines: 2,
    dataPx: 40,
    whitespaceDelta: 0.1,
    densityDelta: -0.06,
    gridSnap: 0.9,
    balance: 0.32,
    css: `.pe-top{position:absolute;left:calc(44 * var(--u));right:calc(44 * var(--u));top:calc(560 * var(--u));display:flex;justify-content:space-between;gap:calc(12 * var(--u));z-index:6;font-family:var(--body);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.2;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
    .pe-top .kicker{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%}
    .pe-date{flex:none}
    .pe-rule{position:absolute;left:calc(44 * var(--u));top:calc(592 * var(--u));width:calc(472 * var(--u));height:1px;background:var(--ink);opacity:.5;z-index:2}
    .pe-title{position:absolute;left:calc(44 * var(--u));top:calc(604 * var(--u));width:calc(472 * var(--u));z-index:6}
    .pe-note{position:absolute;left:calc(44 * var(--u));top:calc(826 * var(--u));width:calc(286 * var(--u));z-index:5}
    .pe-meta{position:absolute;left:calc(356 * var(--u));top:calc(826 * var(--u));width:calc(160 * var(--u));z-index:5;border-left:1px solid var(--ink);padding-left:calc(10 * var(--u))}`,
    build({ content, typo, school }) {
      const html = `<div class="pe-top"><span class="kicker">${esc(content.kicker)}</span><span class="pe-date">${esc(content.date)}</span></div>
      <span class="pe-rule" aria-hidden="true"></span>
      <div class="pe-title">${titleHTML(typo)}</div>
      <div class="pe-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      <aside class="meta pe-meta">${metaHTML(content)}</aside>
      ${footHTML(content)}`;
      const boxes = [
        box(44, 560, 472, 24),
        box(44, 604, 472, 210),
        box(44, 826, 286, 86),
        box(356, 826, 160, 120),
        box(44, 952, 472, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.56,
        balance: this.balance,
        gridSnap: this.gridSnap,
        accentArea: 0.004,
        noteText: content.note,
        noteW: 286,
        noteH: 86,
        typoFits: typo.fits,
      });
    },
  },
};

export const COMPOSITIONS = Object.keys(COMP_DEFS);

function prepareTypography(school, compId, title, variant) {
  const def = COMP_DEFS[compId] || COMP_DEFS['editorial-grid'];
  const box = def.titleBox;
  const scale = [1, 0.94, 1.06, 0.98][variant] || 1;
  const cap = clamp(Math.round((school.typography.titleMax || 200) * scale), 80, 200);
  const maxLines = Math.min(def.maxLines || 2, school.hierarchy.maxTitleLines || 2);
  const bias = Number(school.typography.widthBias) || 1;
  const tracking = parseFloat(school.typography.tracking) || 0;
  const lineHeight = Number(school.typography.lineHeight) || 0.84;
  const fit = fitTitle(
    title,
    box.w,
    box.h,
    maxLines,
    school.typography.display,
    68,
    cap,
    { bias, tracking, lineHeight },
  );

  return {
    ...fit,
    family: school.typography.display,
    bodyFamily: school.typography.body,
    weight: school.typography.weight,
    tracking,
    trackingCss: school.typography.tracking,
    bias,
    transform: school.typography.transform,
    align: school.typography.titleAlign,
    lineHeight,
    boxW: box.w,
    boxH: box.h,
    dataPx: def.dataPx || 34,
    maxLines,
  };
}

/* ------------------------------------------------------------------ *
 * 8. 自包含 HTML
 * ------------------------------------------------------------------ */

function noiseDataUri() {
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='160' height='160' filter='url(#n)' opacity='.6'/></svg>";
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/* V5.5.0 · 每日通用质感收尾层。
   只增强既有十种流派的纸张光泽、边角记号、摄影对比与轻动效；不改 seed、文案选择、
   指纹、安全区、缓存 key 或底图清理。全部装饰 pointer-events:none，静态同样成立。 */
/* V5.6 — editorial atelier. Three deterministic treatments sit between the
   artwork and copy so flat pages gain depth without reducing title contrast.
   The reversed/outline title variants only affect one line and stay local. */
const ATELIER_CSS = `
  .v5-atelier{position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;opacity:.82}
  .at-num{position:absolute;right:calc(-13 * var(--u));top:45%;font-family:var(--display);font-weight:900;font-size:calc(160 * var(--u));line-height:.75;letter-spacing:-.09em;color:transparent;-webkit-text-stroke:calc(1 * var(--u)) var(--ink);opacity:.22;transform:rotate(-90deg);transform-origin:center}
  .at-rail{position:absolute;right:calc(14 * var(--u));top:calc(108 * var(--u));writing-mode:vertical-rl;font-family:var(--mono);font-size:clamp(8px,calc(9.5 * var(--u)),9.5px);line-height:1;letter-spacing:.28em;color:var(--ink);opacity:.58}
  .at-frag,.at-disc,.at-plus{position:absolute;display:block;pointer-events:none}
  .at-cut .at-frag{right:calc(-28 * var(--u));top:34%;width:calc(228 * var(--u));height:calc(190 * var(--u));background:linear-gradient(140deg,var(--accent2) 0 56%,var(--accent) 56% 70%,transparent 70%);opacity:.24;clip-path:polygon(15% 0,100% 8%,86% 100%,0 86%);transform:rotate(7deg)}
  .at-cut .at-frag::after{content:"";position:absolute;inset:calc(17 * var(--u));border:calc(1 * var(--u)) solid var(--ink);clip-path:polygon(0 0,100% 9%,84% 100%,7% 90%);opacity:.55}
  .at-cut .at-disc{left:calc(-58 * var(--u));bottom:28%;width:calc(196 * var(--u));height:calc(196 * var(--u));border-radius:50%;border:calc(15 * var(--u)) solid var(--accent);opacity:.18;transform:rotate(-16deg)}
  .at-cut .at-plus{right:calc(36 * var(--u));top:47%;width:calc(22 * var(--u));height:calc(22 * var(--u));background:linear-gradient(var(--ink),var(--ink)) center/100% 1px no-repeat,linear-gradient(var(--ink),var(--ink)) center/1px 100% no-repeat;opacity:.7}
  .at-print .at-frag{right:calc(-14 * var(--u));top:53%;width:calc(300 * var(--u));height:calc(186 * var(--u));background:radial-gradient(circle,var(--accent) 0 1.4px,transparent 1.8px) 0 0/calc(7 * var(--u)) calc(7 * var(--u));opacity:.34;transform:rotate(-9deg);-webkit-mask-image:linear-gradient(115deg,#000 15%,transparent 88%);mask-image:linear-gradient(115deg,#000 15%,transparent 88%)}
  .at-print .at-disc{right:calc(54 * var(--u));top:24%;width:calc(108 * var(--u));height:calc(108 * var(--u));border-radius:50%;background:var(--accent2);opacity:.23;mix-blend-mode:multiply}
  .mode-dark .at-print .at-disc{mix-blend-mode:screen}
  .at-print .at-plus{left:calc(34 * var(--u));top:48%;width:calc(38 * var(--u));height:calc(58 * var(--u));border:calc(1 * var(--u)) solid var(--accent);opacity:.6;transform:rotate(12deg)}
  .at-grid .at-frag{right:calc(-1 * var(--u));top:calc(36 * var(--u));width:calc(204 * var(--u));height:calc(420 * var(--u));background:linear-gradient(90deg,transparent calc(100% - 1px),var(--ink) 0) 0 0/calc(24 * var(--u)) 100%,linear-gradient(transparent calc(100% - 1px),var(--ink) 0) 0 0/100% calc(24 * var(--u));opacity:.13;border-left:calc(1 * var(--u)) solid var(--ink)}
  .at-grid .at-disc{right:calc(24 * var(--u));top:11%;width:calc(176 * var(--u));height:calc(176 * var(--u));border-radius:50%;border:calc(1 * var(--u)) solid var(--accent);box-shadow:0 0 0 calc(13 * var(--u)) transparent,0 0 0 calc(14 * var(--u)) var(--accent),0 0 0 calc(34 * var(--u)) transparent,0 0 0 calc(35 * var(--u)) var(--accent);opacity:.25}
  .at-grid .at-plus{left:calc(27 * var(--u));bottom:26%;width:calc(18 * var(--u));height:calc(18 * var(--u));background:linear-gradient(var(--accent2),var(--accent2)) center/100% 1px no-repeat,linear-gradient(var(--accent2),var(--accent2)) center/1px 100% no-repeat;opacity:.8}
  .at-cut .title .line:last-child{color:var(--bg);-webkit-text-stroke:calc(1.15 * var(--u)) var(--ink);paint-order:stroke fill;text-shadow:calc(4 * var(--u)) calc(4 * var(--u)) 0 var(--accent2)}
  .at-print .title .line:last-child{display:table;width:auto;max-width:100%;padding:0 .07em .025em;margin-left:-.07em;background:var(--ink);color:var(--bg);text-shadow:none;box-decoration-break:clone;-webkit-box-decoration-break:clone}
  .at-grid .title .line:first-child{text-decoration:underline;text-decoration-color:var(--accent);text-decoration-thickness:calc(2 * var(--u));text-underline-offset:calc(3 * var(--u))}
  .at-print .meta-temp,.at-print .wx-temp{color:var(--accent)}
  .at-cut .note{border-left:calc(2 * var(--u)) solid var(--accent2);padding-left:calc(9 * var(--u));color:var(--ink)}
  .at-grid .meta-date{display:table;padding:calc(2 * var(--u)) calc(6 * var(--u));background:var(--accent);color:var(--bg);letter-spacing:.22em}
  .tag{display:inline-block;padding:calc(2 * var(--u)) calc(6 * var(--u));border:calc(1 * var(--u)) solid color-mix(in srgb,var(--ink) 62%,transparent);font-family:var(--mono);font-size:clamp(8px,calc(9.5 * var(--u)),9.5px);line-height:1.15;letter-spacing:.08em;color:var(--ink);white-space:nowrap}
  .tag-no{border-color:var(--accent);background:var(--accent);color:var(--bg);font-weight:700}
  .top-right{flex-wrap:wrap;max-width:58%;row-gap:calc(4 * var(--u))}
`;

const DAILY_POLISH_CSS = `
  .v5-finish{position:absolute;inset:calc(13 * var(--u));z-index:3;pointer-events:none}
  .v5-finish::before{content:"";position:absolute;inset:calc(-13 * var(--u));pointer-events:none;opacity:.85;mix-blend-mode:soft-light;
    background:
      radial-gradient(72% 44% at 78% -6%, rgba(255,255,255,.16), rgba(255,255,255,0) 68%),
      radial-gradient(60% 42% at 8% 104%, rgba(255,255,255,.09), rgba(255,255,255,0) 70%),
      linear-gradient(180deg, rgba(255,255,255,.055), rgba(255,255,255,0) 17% 82%, rgba(0,0,0,.14));
    animation:v5-sheen 26s ease-in-out infinite alternate}
  .v5-finish::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.55;
    background:
      linear-gradient(var(--accent),var(--accent)) left top/calc(15 * var(--u)) 1px no-repeat,
      linear-gradient(var(--accent),var(--accent)) left top/1px calc(15 * var(--u)) no-repeat,
      linear-gradient(var(--accent),var(--accent)) right top/calc(15 * var(--u)) 1px no-repeat,
      linear-gradient(var(--accent),var(--accent)) right top/1px calc(15 * var(--u)) no-repeat,
      linear-gradient(var(--accent),var(--accent)) left bottom/calc(15 * var(--u)) 1px no-repeat,
      linear-gradient(var(--accent),var(--accent)) left bottom/1px calc(15 * var(--u)) no-repeat,
      linear-gradient(var(--accent),var(--accent)) right bottom/calc(15 * var(--u)) 1px no-repeat,
      linear-gradient(var(--accent),var(--accent)) right bottom/1px calc(15 * var(--u)) no-repeat}
  .v5-photo img{filter:grayscale(1) contrast(1.18) brightness(1.035);transform:scale(1.045);transform-origin:50% 45%;animation:v5-photo-drift 30s ease-in-out infinite alternate}
  .v5-photo::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,0) 34%,rgba(0,0,0,.16));mix-blend-mode:soft-light}
  .v5-art .v5-svg{transform-origin:50% 42%;animation:v5-art-breathe 28s ease-in-out infinite alternate}
  .title{font-synthesis:none;text-wrap:balance;text-rendering:geometricPrecision;-webkit-font-smoothing:antialiased;text-shadow:0 calc(2 * var(--u)) calc(20 * var(--u)) color-mix(in srgb,var(--bg) 42%,transparent)}
  .note{text-wrap:pretty;text-shadow:0 1px calc(10 * var(--u)) color-mix(in srgb,var(--bg) 68%,transparent)}
  .meta,.wx-row,.wx-term{text-shadow:0 1px calc(10 * var(--u)) color-mix(in srgb,var(--bg) 68%,transparent)}
  .wx-temp,.meta-temp,.wx-sky{text-shadow:0 calc(2 * var(--u)) calc(16 * var(--u)) color-mix(in srgb,var(--bg) 48%,transparent)}
  .meta-date,.wx-temp,.meta-temp{font-variant-numeric:tabular-nums lining-nums}
  .sp{transition:color .22s ease,border-color .22s ease}
  .sp:hover,.sp:focus-visible{color:var(--ink);border-color:var(--ink)}
  @keyframes v5-sheen{0%{transform:translate3d(-1.8%,-1%,0) scale(1)}100%{transform:translate3d(1.8%,1.2%,0) scale(1.04)}}
  @keyframes v5-photo-drift{0%{transform:scale(1.045) translate3d(-.6%,-.4%,0)}100%{transform:scale(1.068) translate3d(.7%,.55%,0)}}
  @keyframes v5-art-breathe{0%{transform:scale(1)}100%{transform:scale(1.012)}}
  @media (prefers-reduced-motion:reduce){.v5-finish::before,.v5-photo img,.v5-art .v5-svg{animation:none!important}.v5-photo img{transform:none}.v5-art .v5-svg{transform:none}}
  @media print{.v5-finish::before,.v5-photo img,.v5-art .v5-svg{animation:none!important}}
`;

function baseCss(c) {
  const { school, palette: pal, typography: t } = c;
  const grain = school.material.grain || 0.04;
  const blend = pal.mode === 'dark' ? 'screen' : 'multiply';
  return `
  *{box-sizing:border-box}
  html,body{margin:0;min-height:100%;background:#07080A}
  body{display:flex;justify-content:center;align-items:flex-start}
  .p{position:relative;width:100%;max-width:560px;aspect-ratio:9/16;overflow:hidden;isolation:isolate;container-type:inline-size;padding:var(--pad);background:var(--bg);color:var(--ink);
    --u:calc(100cqw / 560);--pad:calc(${contentPad(c)} * var(--u));--display:${t.family};--body:${school.typography.body};--mono:${school.typography.mono};
    --fw:${t.weight};--tr:${t.trackingCss};--tt:${t.transform};--lh:${t.lineHeight};--title-px:${t.size};
    --accent:${pal.accent};--accent2:${pal.accent2};--mute:${pal.mute};--ink:${pal.ink};--bg:${pal.bg};}
  .p::after{content:"";position:absolute;inset:0;z-index:9;pointer-events:none;opacity:${grain};background-image:${noiseDataUri()};background-size:160px 160px;mix-blend-mode:${blend}}
  .v5-grid{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.07;background-image:radial-gradient(circle at 1px 1px,var(--ink) 1px,transparent 1.7px);background-size:calc((100% - 2 * var(--pad)) / 12) calc(48 * var(--u));background-position:var(--pad) var(--pad)}
  .v5-photo{position:absolute;inset:0;z-index:0;overflow:hidden;opacity:.2}
  .v5-photo img{width:100%;height:100%;object-fit:cover;filter:grayscale(1) contrast(1.15);mix-blend-mode:${blend}}
  .mode-dark .v5-photo img{opacity:.34}
  .v5-top{position:absolute;left:var(--pad);right:var(--pad);top:calc(var(--pad) - 4px);display:flex;justify-content:space-between;align-items:flex-start;gap:calc(12 * var(--u));z-index:6;font-family:var(--body);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.2;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
  .kicker{max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .top-right{display:flex;gap:calc(10 * var(--u));align-items:center;justify-content:flex-end;text-align:right;flex:none}
  .fest{color:var(--accent);max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .title{font-family:var(--display);font-weight:var(--fw);letter-spacing:var(--tr);text-transform:var(--tt);line-height:var(--lh);margin:0;font-size:clamp(14.2857cqw,calc(var(--title-px) * var(--u)),35.7143cqw);overflow-wrap:normal;word-break:keep-all;hyphens:none;color:var(--ink);text-align:${t.align}}
  .title .line{display:block;white-space:nowrap;max-width:100%}
  .note{font-family:var(--body);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.55;letter-spacing:.12em;color:var(--mute);margin:0;max-width:100%;overflow-wrap:anywhere}
  .meta{font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.35;letter-spacing:.08em;color:var(--mute)}
  .meta p{margin:0}
  .meta-date{font-size:clamp(9px,calc(11 * var(--u)),11px);letter-spacing:.18em;color:var(--ink);text-transform:uppercase}
  .meta-temp{font-family:var(--display);font-weight:var(--fw);font-size:clamp(26px,calc(34 * var(--u)),34px);line-height:.95;letter-spacing:-.04em;color:var(--ink);text-transform:none;margin-top:calc(2 * var(--u))!important;white-space:nowrap}
  .meta-cond{font-size:clamp(14px,calc(18 * var(--u)),18px);line-height:1.05;color:var(--ink);letter-spacing:0;margin-top:calc(4 * var(--u))!important}
  .meta-node{font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.4;color:var(--ink);margin-top:calc(6 * var(--u))!important;text-transform:none}
  .meta-wx{font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.5;margin-top:calc(6 * var(--u))!important;text-transform:none;letter-spacing:.02em;color:var(--ink);overflow-wrap:normal}
  .v5-foot{position:absolute;left:var(--pad);right:var(--pad);bottom:calc(18 * var(--u));display:flex;justify-content:space-between;align-items:center;z-index:7;font-family:var(--mono);font-size:clamp(9px,calc(10.5 * var(--u)),10.5px);line-height:1.2;letter-spacing:.1em;text-transform:uppercase;color:var(--mute)}
  .foot-left{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
  .sp{color:var(--accent);text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:1px;flex:none}
  .v5-protect{position:absolute;z-index:2;pointer-events:none;background:var(--bg);opacity:.96}
  .wx{color:var(--ink);z-index:6}
  .wx-main{display:flex;align-items:baseline;gap:calc(4 * var(--u));flex-wrap:wrap}
  .wx-temp{font-family:var(--display);font-weight:var(--fw);font-size:clamp(30px,calc(40 * var(--u)),40px);line-height:.95;letter-spacing:-.04em}
  .wx-unit{font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);color:var(--mute)}
  .wx-sky{font-family:var(--body);font-size:clamp(14px,calc(18 * var(--u)),18px);line-height:1.1;margin-left:calc(8 * var(--u))}
  .wx-row{font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.04em;color:var(--ink);margin:calc(6 * var(--u)) 0 0}
  .wx-term{font-family:var(--mono);font-size:clamp(9px,calc(11 * var(--u)),11px);line-height:1.4;letter-spacing:.14em;color:var(--accent);margin:calc(6 * var(--u)) 0 0}
  .mode-dark .p{background:var(--bg)}
  @media (max-width:420px){.v5-top{letter-spacing:.1em}.sp{padding-bottom:0}}
  ` + DAILY_POLISH_CSS;
}

function contentPad(c) {
  return padOf(c.school);
}

function materialCss(c) {
  const { school } = c;
  const extra = [];
  if (school.material.print === 'riso') {
    extra.push('.v5-art{filter:contrast(1.08) saturate(1.12)}');
  }
  if (school.material.print === 'letterpress') {
    extra.push('.title{text-shadow:0.6px 0.6px 0 rgba(0,0,0,.1)}');
  }
  return extra.join('\n');
}

function photoDataUri(photo) {
  if (!photo) return '';
  if (/^data:/i.test(photo)) return photo;
  if (/^https?:/i.test(photo)) return photo;
  if (/^\/\//.test(photo)) return `https:${photo}`;
  const abs = isAbsolute(photo) ? photo : join(ROOT, photo);
  if (!existsSync(abs)) return '';
  const ext = (abs.split('.').pop() || '').toLowerCase();
  const mime = ext === 'png' ? 'image/png'
    : ext === 'webp' ? 'image/webp'
      : ext === 'gif' ? 'image/gif'
        : 'image/jpeg';
  try {
    return `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
  } catch {
    return '';
  }
}

function posterFingerprints(c, ctx, artSvg, mat) {
  const content = c.content || {};
  const textParts = [
    content.title || '', content.note || '', content.sub || '', content.kicker || '',
    content.date || '', content.fest || '', content.weatherLine || '', content.foot || '',
  ];
  const imageParts = [
    c.school && c.school.id, c.art && c.art.kind, c.art && c.art.svg || artSvg || '',
    mat && mat.id || '', mat && mat.file || '', mat && mat.role || '', mat && mat.treatment || '',
    ctx && ctx.photo || '', c.palette && c.palette.bg, c.palette && c.palette.ink, c.palette && c.palette.accent,
  ];
  return {
    algorithm: 'sha256-16',
    seed: c.posterSeed || '',
    text: shortDigest('text', ...textParts),
    copy: shortDigest('copy', content.copyKey || ''),
    image: shortDigest('image', ...imageParts),
    content: shortDigest('content', ...textParts, ...imageParts),
  };
}

export function renderV5(ctx, c) {
  const { school, sig, palette: pal, typography: t, composition, art, built, content } = c;
  const styleId = (ctx.style && ctx.style.id) || school.styleIds[0];
  const layout = ctx.layout || composition;
  const motif = ctx.motif || art.kind;
  const photo = photoDataUri(ctx.photo);
  const mat = c.material || null;
  const matLayer = c.materialLayer || (mat ? renderMaterialLayer(mat, pal) : null);
  /* 素材层就位时，图形层的满版底色矩形必须让位，否则它把照片整个盖住
     （V5.1.1 实测：预览中"看不到摄影图片"的根因）。底色由 .p 的 background 提供，
     删掉这块与背景同色的矩形不改变任何视觉。 */
  const artSvg = matLayer && matLayer.html
    ? String(art.svg || '').replace(/<rect width="560" height="996"[^>]*\/>\s*/, '')
    : art.svg;
  const photoHtml = matLayer && matLayer.html
    ? matLayer.html
    : (photo && school.material.photo
      ? `<div class="v5-photo" aria-hidden="true"><img src="${esc(photo)}" alt=""></div>`
      : '');
  const matAttrs = mat
    ? ` data-material="${esc(mat.id)}" data-material-role="${esc(mat.role)}" data-material-category="${esc(mat.category)}" data-material-treatment="${esc(mat.treatment)}" data-material-source="${esc(mat.attribution?.source || '')}"`
    : '';
  const fingerprints = posterFingerprints(c, ctx, artSvg, mat);
  c.fingerprints = fingerprints;
  const masks = (built.protection && built.protection.masks) || [];
  const protectHtml = masks.map((m, i) => `<div class="v5-protect" data-protect="${i + 1}" style="left:calc(${f1(m.x)} * var(--u));top:calc(${f1(m.y)} * var(--u));width:calc(${f1(m.w)} * var(--u));height:calc(${f1(m.h)} * var(--u))"></div>`).join('');
  const css = baseCss(c) + ATELIER_CSS + (COMP_DEFS[composition]?.css || '') + art.css + materialCss(c)
    + (matLayer ? matLayer.css : '');
  const desc = `${school.zh} / ${school.movement} / ${content.date} / ${content.weatherLine}`;
  const atVariant = ['cut', 'print', 'grid'][hashSeed(`${c.posterSeed || content.date}:${art.kind}:${pal.id}:atelier`) % 3];
  const serial = (String(content.foot || '').match(/NO\.\s*(\d+)/) || [])[1] || String(ctx.idx || '');
  const atNum = String(Math.max(0, parseInt(serial, 10) || 0)).padStart(2, '0');

  return `<!DOCTYPE html>
<html lang="zh-CN" data-engine="${V5_VERSION}" data-style="${esc(styleId)}" data-school="${esc(school.id)}" data-layout="${esc(layout)}" data-composition="${esc(composition)}" data-direction="${esc(c.direction || '')}" data-motif="${esc(motif)}" data-art="${esc(art.kind)}" data-palette="${esc(pal.id)}" data-treatment="${esc(art.kind)}" data-viz="${esc(art.kind)}" data-slot="${esc(ctx.slot || 1)}" data-poster-id="${esc(c.posterId || ctx.posterId || ctx.file || '')}" data-poster-seed="${esc(c.posterSeed || '')}" data-text-fingerprint="${fingerprints.text}" data-copy-fingerprint="${fingerprints.copy}" data-image-fingerprint="${fingerprints.image}" data-content-fingerprint="${fingerprints.content}" data-weather-source="${esc(sig.source)}" data-title-px="${t.size}" data-note-px="11" data-score-kind="static-structure" data-protect="${masks.length}" data-wx-ready="${content.weather.ready ? 1 : 0}" data-score="pending"${matAttrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(content.title)} · ${esc(content.date)} · ${esc(school.zh)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="generator" content="HJ-POSTER V${V5_VERSION}">
<style>${css}</style>
</head>
<body>
<main class="p mode-${pal.mode} c-${esc(composition)} at-${atVariant}">
${matLayer ? materialDefs() : ''}
${photoHtml}
<div class="v5-art" aria-hidden="true">${artSvg}</div>
<div class="v5-atelier at-${atVariant}" aria-hidden="true"><span class="at-num">${atNum}</span><span class="at-rail">${esc(content.date.slice(5))} / WEATHER FOLIO</span><span class="at-frag"></span><span class="at-disc"></span><span class="at-plus"></span></div>
<div class="v5-finish" aria-hidden="true"></div>
${c.direction === 'editorial' ? '' : '<div class="v5-grid" aria-hidden="true"></div>'}
${protectHtml}
${built.html}
</main>
</body>
</html>`;
}

/* ------------------------------------------------------------------ *
 * 9. 结构检查、图文对比与静态评分
 * ------------------------------------------------------------------ */

const FORBIDDEN_PATTERN_RE = /repeating-(?:linear|radial)-gradient/i;
const REQUIRED_MARKERS = [
  new RegExp(`data-engine="${V5_VERSION.replace(/\./g, '\\.')}"`),
  /class="title"/,
  /class="v5-foot"/,
  /class="kicker"/,
  /class="note"/,
  /data-art="/,
  /data-score-kind="static-structure"/,
];

/**
 * 摄影拼贴安全区：用拼贴面板的实际外接矩形核对文字盒，
 * 与满版素材层的角色矩形不是同一件事。
 */
function photoCollageSafety(art, boxes, pal, masks = []) {
  const texts = (boxes || []).filter((b) => b.type !== 'decor');
  const exposed = [];
  const masked = [];
  for (const b of texts) {
    let overlap = false;
    for (const p of art.photoBoxes || []) {
      const ox = Math.max(0, Math.min(b.x + b.w, p.x + p.w) - Math.max(b.x, p.x));
      const oy = Math.max(0, Math.min(b.y + b.h, p.y + p.h) - Math.max(b.y, p.y));
      if ((ox * oy) / Math.max(1, b.w * b.h) > 0.12) {
        overlap = true;
        break;
      }
    }
    if (!overlap) continue;
    // 拼贴面板在文字下时，只有既有保护遮罩确实盖住文字才算安全；
    // 遮罩是引擎对局部对比的兜底，不是给“把照片垫在标题下”开后门。
    const covered = (masks || []).some((m) => {
      const mx = Math.max(0, Math.min(b.x + b.w, m.x + m.w) - Math.max(b.x, m.x));
      const my = Math.max(0, Math.min(b.y + b.h, m.y + m.h) - Math.max(b.y, m.y));
      return (mx * my) / Math.max(1, b.w * b.h) > 0.85;
    });
    (covered ? masked : exposed).push(b);
  }
  return {
    safe: exposed.length === 0,
    exposed,
    coverage: Number(art.photoCoverage ?? art.coverage ?? 0),
    worstContrast: exposed.length ? 3.1 : contrastRatio(pal.bg, pal.ink),
    masked: masked.length,
  };
}

export function analyzeCandidate(c) {
  const html = c.html;
  const required = REQUIRED_MARKERS.map((re) => re.test(html));
  const forbidden = FORBIDDEN_PATTERN_RE.test(html) && !/BARCODE-ALLOW/.test(html);
  const titlePx = Number((html.match(/data-title-px="(\d+)"/) || [])[1] || 0);
  const notePx = Number((html.match(/data-note-px="([\d.]+)"/) || [])[1] || 11);
  const resources = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !/^(?:https?:|data:|#|mailto:)/.test(u));
  const missing = resources.filter((u) => {
    const p = isAbsolute(u) ? u : join(ROOT, u);
    return !existsSync(p);
  });

  const contrast = c.palette.ratio;
  const accentArea = round1(((c.art.accentArea || 0) + (c.built.accentArea || 0)) * 1000) / 1000;
  const overlap = c.built.textOverlap;
  const overflow = !c.typography.fits || c.built.overflowEstimate > 0;
  const titleOk = titlePx >= 80 && titlePx <= 200;
  const noteOk = notePx === 11;
  const sizeOk = html.length < 220000;
  const titleComplete = Boolean(c.typography.fits && c.typography.lines && c.typography.lines.length > 0);
  const textBoundary = Boolean(c.built.textBoundary);
  const localContrast = Number(c.built.protection?.effectiveContrast ?? 99);
  const artBudget = c.art.nodeCount <= 1200 && (c.art.filters || 0) <= 1;
  const weatherFields = ['湿度', '风', '体感', '高', '低'].every((k) => html.includes(k));
  const fieldsOk = Boolean(c.content
    && c.content.date && c.content.title && c.content.weatherLine
    && c.content.note && c.content.node && c.content.sub && c.content.foot
    && c.content.weather);
  const graphicOk = Boolean(c.art
    && c.art.kind
    && /<svg/i.test(String(c.art.svg || ''))
    && c.art.params && typeof c.art.params === 'object'
    && Object.values(c.art.params).every((v) => v !== null && v !== '' && Number.isFinite(Number(v)))
    && Number.isFinite(Number(c.art.coverage))
    && Number.isFinite(Number(c.art.linkage)));

  const matPlan = materialPlan(c.styleId);
  const matLayer = c.materialLayer || (c.material ? renderMaterialLayer(c.material, c.palette) : null);
  const matSafety = c.art && Array.isArray(c.art.photoBoxes)
    ? photoCollageSafety(c.art, c.built.boxes || [], c.palette, c.built.protection?.masks || [])
    : (c.material
      ? materialTextSafe(c.material, c.built.boxes || [], c.built.protection?.masks || [], c.palette)
      : null);
  const material = c.material ? {
    id: c.material.id,
    kind: c.material.kind,
    role: c.material.role,
    category: c.material.category,
    treatment: c.material.treatment,
    coverage: matSafety ? matSafety.coverage : (matLayer && matLayer.meta ? matLayer.meta.coverage : 0),
    safe: matSafety ? matSafety.safe : true,
    exposed: matSafety ? matSafety.exposed.length : 0,
    source: c.material.attribution?.source || '',
    fallback: Boolean(c.material.fallback),
    plan: matPlan ? matPlan.id : null,
  } : null;

  const hard = [];
  if (!required.every(Boolean)) hard.push('missing-required');
  if (forbidden) hard.push('forbidden-pattern');
  if (!titleOk) hard.push('title-size');
  if (!noteOk) hard.push('note-size');
  if (contrast < 4.5) hard.push('contrast');
  if (localContrast < 4.5) hard.push('local-contrast');
  if (accentArea > 0.12) hard.push('accent-area');
  if (overlap) hard.push('text-overlap');
  if (overflow) hard.push('overflow');
  if (missing.length) hard.push('missing-resource');
  if (!sizeOk) hard.push('html-size');
  if (!titleComplete) hard.push('title-incomplete');
  if (!textBoundary) hard.push('unsafe-boundary');
  if (!fieldsOk) hard.push('missing-fields');
  if (!weatherFields) hard.push('weather-fields');
  if (!artBudget) hard.push('art-budget');
  if (!graphicOk) hard.push('graphic-params');
  if (material && !material.safe) hard.push('material-text-unsafe');

  return {
    required,
    forbidden,
    titlePx,
    notePx,
    noteOk,
    resources,
    missing,
    contrast,
    localContrast,
    accentArea,
    overlap,
    overflow,
    sizeOk,
    titleComplete,
    textBoundary,
    weatherFields,
    fieldsOk,
    graphicOk,
    artBudget,
    material,
    materialPlan: matPlan ? matPlan.id : null,
    hard,
    htmlBytes: html.length,
    whitespace: c.built.whitespace,
    negativeSpace: c.built.negativeSpace,
    density: c.built.density,
    balance: c.built.balance,
    gridSnap: c.built.gridSnap,
    overlapCount: c.built.overlapCount,
    masks: (c.built.protection?.masks || []).length,
  };
}

function dateMinusDays(dateStr, days) {
  const t = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(t)) return null;
  return new Date(t - days * 86400000).toISOString().slice(0, 10);
}

function historyContext(entries, dateStr) {
  const cutoff = dateMinusDays(dateStr, 14);
  const past = (entries || [])
    .filter((e) => e && e.date && e.date < dateStr)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  // V5.2：按「最近 14 天」取窗口（每天 3 张，约 42 条），而不是只取 14 条；
  // 缺 14 天历史时自然退化为现有全部历史，不阻断日更。
  const window = cutoff ? past.filter((e) => String(e.date) >= cutoff) : past;
  const all = window.slice(0, 90).map((e) => ({
    date: e.date,
    school: (e.design && e.design.school) || e.school || e.style || null,
    composition: (e.design && e.design.composition) || e.composition || e.layout,
    artKind: (e.design && e.design.artKind) || e.motif,
    palette: (e.design && e.design.palette) || e.palette,
    sig: signatureFromEntry(e),
  }));

  return {
    all,
    last14: all.slice(0, 14),
    windowDays: 14,
  };
}

// 静态结构分上限：没有人工视觉复核，不允许把结构分说成 98 分的“好作品”。
const STATIC_CEILING = 92;

function scoreCandidate(c, used, history) {
  const r = c.report;
  const s = c.school;
  const targetWs = s.color.whitespace;
  const neg = r.negativeSpace ?? c.built.negativeSpace ?? 0.5;
  const wsScore = clamp(100 - Math.abs(neg - targetWs) * 150, 0, 100);
  const gridScore = (r.gridSnap ?? 0.5) * 100;
  const balScore = clamp(100 - Math.abs((r.balance ?? s.color.balance) - s.color.balance) * 140, 0, 100);
  const safeScore = r.textBoundary ? 100 : 0;
  const localScore = clamp((r.localContrast - 4.5) / 7.5 * 100, 0, 100);
  const linkScore = clamp((c.art.linkage ?? 0.5) * 100, 0, 100);
  const compScore = clamp(
    0.22 * wsScore + 0.14 * gridScore + 0.2 * balScore + 0.12 * safeScore
      + 0.16 * localScore + 0.16 * linkScore - r.overlapCount * 8,
    0,
    100,
  );

  const sizeScore = clamp((c.typography.size - 80) / 120 * 100, 0, 100);
  const widths = c.typography.lines.map((l) => Math.min(1, measureTitleLine(
    l, c.typography.size, c.typography.family, c.typography.tracking, c.typography.bias,
  ) / c.typography.boxW));
  const fillScore = (widths.reduce((a, b) => a + b, 0) / Math.max(1, widths.length)) * 100;
  const lineCountScore = c.typography.lines.length <= 1 ? 100 : c.typography.lines.length === 2 ? 88 : 62;
  const ratio = c.typography.size / Math.max(1, c.typography.dataPx || 34);
  const hierarchyScore = clamp((ratio - 1.6) / (2.8 - 1.6) * 100, 0, 100);
  const typeScore = clamp(
    0.24 * sizeScore + 0.24 * fillScore + 0.14 * lineCountScore
      + 0.26 * hierarchyScore + 0.12 * (r.titleComplete ? 100 : 0),
    0,
    100,
  );

  const contrastScore = clamp((r.contrast - 4.5) / (12 - 4.5) * 100, 0, 100);
  const accentScore = r.accentArea <= 0.12 ? clamp(100 - (r.accentArea / 0.12) * 25, 0, 100) : 0;
  const accentCount = (c.palette.accentBudget ? 1 : 0)
    + ((c.art.accentArea || 0) > 0 ? 1 : 0)
    + ((c.built.accentArea || 0) > 0 ? 1 : 0);
  const countScore = accentCount <= 3 ? 100 : 0;
  const shiftScore = c.palette.variant === 'weather' ? 100 : c.palette.variant === 'mono' ? 75 : 82;
  const colorScore = clamp(0.35 * contrastScore + 0.25 * accentScore + 0.2 * countScore + 0.2 * shiftScore, 0, 100);

  const compMatch = c.composition === s.primaryComposition
    ? 100
    : s.compositions.includes(c.composition) ? 82 : 50;
  const artMatch = c.art.kind === s.primaryArt
    ? 100
    : s.artKinds.includes(c.art.kind) ? 82 : 50;
  const typeMatch = (c.typography.family === s.typography.display && c.typography.weight === s.typography.weight) ? 100 : 80;
  const materialMatch = (s.material.grain || 0) >= 0.08 ? 90 : 100;
  const schoolScore = 0.3 * compMatch + 0.3 * artMatch + 0.2 * typeMatch + 0.2 * materialMatch;

  const last = history.last14 || [];
  const compRecent = last.slice(0, 3).filter((e) => e.composition === c.composition).length;
  const artRecent = last.slice(0, 2).filter((e) => e.artKind === c.art.kind).length;
  const palRecent = last.slice(0, 1).filter((e) => e.palette === c.palette.id).length;
  const styleRecent = last.slice(0, 2).filter((e) => e.school === s.id).length;
  const usedArtPenalty = used && used.arts && used.arts.has(c.art.kind) ? 12 : 0;
  // V5.2：跨日视觉相似度直接扣历史分；越像旧作，越不配被选中。
  const sigBest = (history.all || []).reduce((m, e) => (
    e.sig && c.signature ? Math.max(m, similarity(c.signature, e.sig)) : m
  ), 0);
  const sigPenalty = Math.min(30, Math.max(0, sigBest - 0.55) * 80);
  const historyScore = clamp(100 - compRecent * 18 - artRecent * 15 - palRecent * 8 - styleRecent * 6 - usedArtPenalty - sigPenalty, 0, 100);

  const w = c.content.weather;
  const fields = [w.tempNum, w.hum, w.wind, w.feels, w.high, w.low];
  const fieldRate = fields.filter((v) => v && v !== '--').length / fields.length;
  const dataScore = w.ready ? 100 : (c.sig.hasData ? 62 : 30);
  const presentationScore = r.weatherFields && /wx-temp|meta-temp/.test(c.html) ? 100 : 55;
  const mapScore = Object.values(c.art.mapping || {}).filter(Boolean).length / 4 * 100;
  const termScore = w.term && w.term !== '—' ? 100 : 70;
  const weatherScore = 0.4 * dataScore + 0.3 * presentationScore + 0.2 * mapScore + 0.1 * termScore;

  const checked = [
    r.required.every(Boolean),
    r.noteOk,
    r.titlePx >= 80,
    r.titlePx <= 200,
    r.missing.length === 0,
    r.sizeOk,
    r.titleComplete,
    r.textBoundary,
    r.fieldsOk,
    r.weatherFields,
    r.artBudget,
    r.graphicOk,
  ];
  const completeScore = checked.filter(Boolean).length / checked.length * 100;

  const risk = (r.masks || 0) * 3
    + (r.localContrast < 7 ? 2 : 0)
    + ((c.art.linkage ?? 0) < 0.7 ? 4 : 0)
    + (fieldRate < 1 ? 1 : 0);

  const matPlanForScore = materialPlan(c.styleId);
  const matScore = c.material ? scoreMaterial(c.material, matPlanForScore) : null;
  // 无图候选按“干净排版”给 70 分中位值：素材是可选层，不因缺席被判死，也不被系统偏爱。
  const matTotal = matScore ? matScore.total : 70;

  const raw = matPlanForScore
    ? 0.22 * compScore
      + 0.17 * typeScore
      + 0.13 * colorScore
      + 0.13 * schoolScore
      + 0.09 * historyScore
      + 0.09 * weatherScore
      + 0.05 * completeScore
      + 0.12 * matTotal
      - risk
    : 0.25 * compScore
      + 0.2 * typeScore
      + 0.15 * colorScore
      + 0.15 * schoolScore
      + 0.1 * historyScore
      + 0.1 * weatherScore
      + 0.05 * completeScore
      - risk;

  const total = Math.min(STATIC_CEILING, Math.max(0, raw));

  return {
    total: round1(total),
    raw: round1(raw),
    ceiling: STATIC_CEILING,
    capped: raw > STATIC_CEILING,
    kind: 'static-structure',
    note: '静态结构估计；不是人工视觉评分，视觉验收由外部完成。',
    composition: round1(compScore),
    typography: round1(typeScore),
    color: round1(colorScore),
    school: round1(schoolScore),
    history: round1(historyScore),
    weather: round1(weatherScore),
    completeness: round1(completeScore),
    material: matScore ? round1(matTotal) : null,
    materialParts: matScore,
  };
}

function hardRejects(c, used, history, relax = false) {
  const reasons = [...c.report.hard];
  if (used.compositions.has(c.composition)) reasons.push('same-day-composition');
  if (used.arts.has(c.art.kind)) reasons.push('same-day-art');
  if (used.palettes.has(c.palette.id)) reasons.push('same-day-palette');
  if (c.material && used.materials && used.materials.has(c.material.id)) reasons.push('same-day-material');
  // 摄影拼贴没有真实素材就不能叫拼贴：硬性拒绝，不做“无照片的拼贴”。
  if (c.art.kind === 'photo-collage' && !c.material) reasons.push('photo-collage-needs-material');

  const sig = c.signature;

  // 同日三张：不仅不能同构图/图形，连「看起来像同一族」也要拒绝。
  if (sig && used.signatures && used.signatures.length) {
    const sameDayBest = used.signatures.reduce((m, s) => Math.max(m, similarity(sig, s)), 0);
    if (sameDayBest >= SIGNATURE_THRESHOLDS.sameDay) reasons.push('same-day-similar');
  }

  if (!relax && sig) {
    const window = history.all || [];

    // 跨日重复：最近 14 天内任何一张只要整体相似度过线，就视为换日期不换设计。
    const crossDayBest = window.reduce((m, e) => (
      e.sig ? Math.max(m, similarity(sig, e.sig)) : m
    ), 0);
    if (crossDayBest >= SIGNATURE_THRESHOLDS.crossDay) reasons.push('cross-day-similar');

    // 同流派 + 同构图 + 同图形，即使配色略有不同，也属于重复结构（历史循环 12-11/12-12 的根因）。
    const structureRepeat = window.some((e) => e.sig
      && sameStructure(sig, e.sig)
      && similarity(sig, e.sig) >= SIGNATURE_THRESHOLDS.sameStructure);
    if (structureRepeat) reasons.push('repeated-structure');

    const yesterday = (history.last14 || [])[0];
    const yesterdaySchool = yesterday
      && (yesterday.school === c.school.id || (c.school.styleIds || []).includes(yesterday.school));
    if (yesterdaySchool
      && yesterday.composition === c.composition
      && yesterday.artKind === c.art.kind) {
      reasons.push('yesterday-combo');
    }
  }

  return [...new Set(reasons)];
}

/* ------------------------------------------------------------------ *
 * 10. 候选生成与择优
 * ------------------------------------------------------------------ */

function asSet(v) {
  if (v instanceof Set) return v;
  if (Array.isArray(v)) return new Set(v);
  return new Set();
}

function pickOptions(school, variant, used, posterSeed = '', styleId = '', history = null, direction = null) {
  const dir = SLOT_DIRECTIONS[direction] || null;
  const schoolComps = school.compositions.filter((id) => COMP_DEFS[id]);
  const schoolArts = school.artKinds.filter((id) => ART_KINDS[id]);
  const dirComps = dir && dir.compositions ? dir.compositions.filter((id) => COMP_DEFS[id]) : [];
  const dirArts = dir && dir.arts ? dir.arts.filter((id) => ART_KINDS[id]) : [];
  const comps = dirComps.length ? dirComps : schoolComps;
  const arts = dirArts.length ? dirArts : schoolArts;

  // 同一流派最近 14 天用过的 (构图, 图形) 组合进入回避池。
  // 关键：按「组合」而不是独立维度回避——每校只有 3 个构图，14 天内必然复用到某个构图，
  // 不允许的是「构图 + 图形」整套重演；构图相同但结构不同的图形是合法的原创。
  // 「构图 + 图形」组合回避是跨流派的：用户反馈的重复恰恰出现在不同流派
  // 用了同一套结构。14 天内全站不再重演同一组合；最近用得越少的图形越先取样。

  // 流派首选图形（按结构，不是按颜色）：parametric 在曲面/线束/地貌之间轮换，
  // glassmorphism 用叠层玻璃，risograph 用错版，oriental-min 用立轴，vaporwave 用地平线。
  // 首选图形排在前面保证流派辨识度；其余只允许「中性图形」作为次级选项——
  // 不能把 parametric 的曲面塞给 glassmorphism，否则多样性会变成流派标签漂移。
  const GENRE_ARTS = new Set([
    'param-shell', 'param-ribbon', 'param-flow', 'param-terrain', 'param-strata',
    'photo-collage', 'photo-editorial',
    'glass-stacks', 'glass-shards', 'glass-orbit',
    'riso-plates', 'vapor-horizon', 'zen-scroll', 'ink-wash',
    'constructivist-axis', 'swiss-field', 'swiss-dots',
  ]);
  const preferred = (STYLE_ART_PREFERENCE[styleId] || []).filter((id) => arts.includes(id));
  // 中性图形池：不含任何流派专属图形，作为次级选项扩宽候选（14 天 × 3 张需要
  // 足够的几何组合；只用流派 2–3 个图形时，同校组合会在 14 天内必然重演）。
  const neutral = [...new Set([
    ...arts.filter((id) => !GENRE_ARTS.has(id)),
    'dot-field', 'block-field', 'orbital', 'noise-ridges', 'halftone-gradient', 'isometric-surface',
  ])].filter((id) => ART_KINDS[id] && !preferred.includes(id));
  // 方向模式只允许该方向的艺术构造，不混入中性图形，保证三张主视觉分工明确。
  const artBase = dir ? arts : (preferred.length ? [...preferred, ...neutral] : arts);

  const recentAll = ((history && history.all) || []);
  const recentPairs = new Set(recentAll
    .filter((e) => e.composition && e.artKind)
    .map((e) => `${e.composition}|${e.artKind}`));
  const artUse = new Map();
  for (const e of recentAll) {
    if (!e.artKind) continue;
    artUse.set(e.artKind, (artUse.get(e.artKind) || 0) + 1);
  }
  const orderedArts = artBase.slice().sort((a, b) => {
    const d = (artUse.get(a) || 0) - (artUse.get(b) || 0);
    return d !== 0 ? d : artBase.indexOf(a) - artBase.indexOf(b);
  });

  // 候选取样：按「构图优先交错」排序（同一图形的三种构图相邻），这样 4 个变体
  // 天然覆盖不同构图，不会因为只换图形、构图固定，在某构图对长标题放不下时
  // 整批候选被同一条硬检查拒绝。
  const allPairs = [];
  for (const art of orderedArts) {
    for (const comp of comps) allPairs.push({ comp, art });
  }
  const freshPairs = allPairs.filter((p) => !recentPairs.has(`${p.comp}|${p.art}`));
  const basePairs = freshPairs.length >= 2 ? freshPairs : allPairs;
  const dayPairs = basePairs.filter((p) => !used.compositions.has(p.comp) && !used.arts.has(p.art));
  const pairPool = dayPairs.length ? dayPairs : basePairs;

  const dayOffset = hashSeed(`${posterSeed}|${school.id}|COMBO`) % Math.max(1, pairPool.length);
  const picked = pairPool[(dayOffset + variant) % pairPool.length] || pairPool[0];

  const palVariant = ['weather', 'school', 'weather', 'mono'][variant] || 'weather';
  return { comp: picked.comp, art: picked.art, palVariant };
}

function buildCandidate({
  ctx, school, sig, variant, used, dateKey, history, force = null, material = null,
  relax = false, prefer = null, direction = null,
}) {
  const styleId = (ctx.style && ctx.style.id) || school.styleIds[0];
  const posterId = String(ctx.posterId || ctx.file || `slot-${ctx.slot || 1}`);
  const posterSeed = ctx.posterSeed || posterSeedFor(dateKey, posterId, styleId);
  const picked = pickOptions(school, variant, used, posterSeed, styleId, history, direction);
  const compId = (force && force.comp) || (prefer && prefer.composition) || picked.comp;
  const artKind = (force && force.art) || (prefer && prefer.art) || picked.art;
  const palVariant = (force && force.palVariant) || picked.palVariant;
  const def = COMP_DEFS[compId] || COMP_DEFS['fallback-grid'];
  const pal = weatherPalette(school, sig, palVariant);
  const content = buildContent({ ...ctx, dateStr: ctx.dateStr || dateKey, slot: ctx.slot || 1, posterId, posterSeed }, school, sig);
  const typo = prepareTypography(school, compId, content.title, variant);
  const art = buildArt(artKind, sig, pal, `${posterSeed}:art:${school.id}:${variant}:${artKind}`, {
    titleBox: def.titleBox,
    safeArea: { x: 20, y: 26, w: 520, h: 950 },
    material,
  });
  const built = def.build({ content, typo, art, school, pal, ctx });

  // 结构后处理：图文局部对比、保护遮罩、最大连通留白。
  built.protection = computeProtection(built.boxes, art, pal);
  // 摄影拼贴的合成色无法用少量 shape 精确采样：文字若落在面板上，
  // 直接套用引擎既有的 0.96 背景保护板，而不是降低拼贴面积或让文字悬在照片上。
  if (Array.isArray(art.photoBoxes)) {
    const photoSafe = photoCollageSafety(art, built.boxes || [], pal, built.protection.masks);
    if (!photoSafe.safe) {
      for (const b of photoSafe.exposed) {
        const pad = 10;
        built.protection.masks.push({
          x: clamp(b.x - pad, 0, 560),
          y: clamp(b.y - pad, 0, 996),
          w: clamp(b.w + pad * 2, 0, 560),
          h: clamp(b.h + pad * 2, 0, 996),
        });
      }
      built.protection.effectiveContrast = round1(contrastRatio(pal.bg, pal.ink));
      built.protection.minContrast = round1(contrastRatio(pal.bg, pal.ink));
      built.protection.photoMasks = photoSafe.exposed.length;
    }
  }
  built.negativeSpace = measureNegativeSpace(built.boxes, art);
  built.whitespace = built.negativeSpace;

  const c = {
    variant,
    posterId,
    posterSeed,
    styleId,
    school,
    sig,
    palette: pal,
    typography: typo,
    composition: compId,
    art,
    built,
    content,
    material,
    direction: direction || null,
    // 摄影主导/拼贴已把素材嵌进艺术层：不再叠一张满版素材层，避免双重曝光。
    materialLayer: material && !art.embedsMaterial ? renderMaterialLayer(material, pal) : null,
    html: '',
    report: null,
    score: null,
    design: null,
  };

  c.html = renderV5({ ...ctx, dateStr: ctx.dateStr || dateKey, slot: ctx.slot || 1, posterId, posterSeed }, c);
  c.report = analyzeCandidate(c);
  c.signature = visualSignature({
    school: school.id,
    composition: compId,
    artKind: art.kind,
    layout: compId,
    palette: pal,
    material: material ? (material.id || material.kind) : null,
    params: art.params,
  });
  // 素材可选层：万一内联图让单页超出体积上限，同参数重建无图版本，
  // 而不是放宽体积门槛或让候选被淘汰。
  if (material && c.report.hard.includes('html-size')) {
    return buildCandidate({ ctx: { ...ctx, posterId, posterSeed }, school, sig, variant, used, dateKey, history, force, material: null, direction });
  }
  c.score = scoreCandidate(c, used, history);
  c.html = c.html.replace('data-score="pending"', `data-score="${c.score.total}"`);

  c.design = {
    generator: V5_VERSION,
    posterId,
    seed: posterSeed,
    fingerprints: c.fingerprints || null,
    copy: content.copy || null,
    school: school.id,
    schoolZh: school.zh,
    composition: compId,
    direction: direction || null,
    artKind: art.kind,
    layout: compId,
    palette: pal.id,
    paletteFamily: c.signature.palette,
    params: art.params,
    signatureVersion: c.signature.v,
    variant,
    score: c.score,
    scoreKind: 'static-structure',
    note: '静态结构评分，不是人工视觉评分。',
    material: material ? {
      id: material.id,
      kind: material.kind,
      category: material.category,
      role: material.role,
      treatment: material.treatment,
      tone: material.tone,
      fallback: Boolean(material.fallback),
      attribution: material.attribution || null,
      score: c.score.materialParts || null,
    } : null,
    weather: {
      temp: sig.temp,
      hum: sig.hum,
      wind: sig.wind,
      code: sig.code,
      sky: sig.sky,
      season: sig.season,
      term: sig.term || null,
    },
  };

  return c;
}

export function planV5Slot(opts) {
  const {
    ctx = {},
    style = {},
    dateStr = ctx.dateStr || '',
    entries = [],
    used = {},
    wx = null,
    weatherSource = '',
    count = 4,
    maxCandidates = 4,
    remoteMaterial = null,
    prefer = null,
    direction = null,
    materialMode = 'auto',
  } = opts;

  const posterId = String(opts.posterId || ctx.posterId || ctx.file || `slot-${ctx.slot || 1}`);
  const posterSeed = opts.posterSeed || ctx.posterSeed || posterSeedFor(dateStr, posterId, style.id);
  /* 每年 12-25 由生成器确定性调度到三套圣诞限定版式，自动生效于正式生成、dry 与周模拟。 */
  if (isChristmasDate(dateStr)) {
    return planChristmasSlot({
      ctx, style, dateStr, wx, weatherSource, posterId, posterSeed,
      direction, v5Version: V5_VERSION,
    });
  }
  const planCtx = { ...ctx, style, dateStr, posterId, posterSeed };
  const school = schoolForStyle(style.id);
  const sig = weatherSignature(wx, {
    dateStr,
    season: ctx.season,
    term: ctx.term || ctx.node,
    source: weatherSource,
  });
  const history = historyContext(entries, dateStr);
  const dir = SLOT_DIRECTIONS[direction] || null;
  const dirMaterial = Boolean(dir && dir.material);
  const dirRoles = dir && dir.roles && dir.roles.length ? dir.roles : null;
  const dirTreatments = dir && dir.treatments && dir.treatments.length ? dir.treatments : null;
  const syncChosenDirection = (pick) => {
    if (!pick || !dir || pick.direction === dir.id) return;
    pick.direction = dir.id;
    pick.html = renderV5(
      { ...planCtx, dateStr: planCtx.dateStr || dateStr, slot: planCtx.slot || 1, posterId, posterSeed },
      pick,
    );
    pick.html = pick.html.replace('data-score="pending"', `data-score="${pick.score ? pick.score.total : 0}"`);
    if (pick.design) pick.design.direction = dir.id;
  };
  const usedSets = {
    compositions: asSet(used.compositions),
    arts: asSet(used.arts),
    palettes: asSet(used.palettes),
    materials: asSet(used.materials),
    signatures: Array.isArray(used.signatures) ? used.signatures.slice() : [],
  };

  const materialSlots = resolveMaterialSlots({
    styleId: style.id,
    seed: `${posterSeed}:${sig.code ?? ''}:${sig.season || ''}:${ctx.weather && ctx.weather.cond ? 'w' : ''}`,
    sig,
    used: usedSets.materials,
    remote: remoteMaterial,
    count,
    direction: dir ? dir.id : null,
    materialMode,
    roles: dirRoles,
    treatments: dirTreatments,
  });
  const anyMaterial = materialSlots.some(Boolean);
  // 摄影方向但素材板不可用：显式降级为同日普通候选，并记录原因。
  if (dirMaterial && !anyMaterial) {
    const neutral = planV5Slot({ ...opts, direction: null, materialMode: 'off' });
    syncChosenDirection(neutral.chosen);
    neutral.direction = dir.id;
    neutral.directionFallback = 'material-unavailable';
    return neutral;
  }

  const candidates = [];
  const rejected = [];
  const limit = Math.max(1, Math.min(4, count, maxCandidates));
  const seenCombos = new Set();

  for (let variant = 0; variant < limit; variant++) {
    try {
      if (dirMaterial && !materialSlots[variant]) {
        rejected.push({ variant, direction: dir.id, error: 'direction-material-missing' });
        continue;
      }
      const c = buildCandidate({
        ctx: planCtx,
        school,
        sig,
        variant,
        used: usedSets,
        dateKey: dateStr,
        history,
        material: materialSlots[variant] || null,
        prefer,
        direction: dir ? dir.id : null,
      });
      const combo = `${c.composition}|${c.art.kind}`;
      const hard = seenCombos.has(combo)
        ? [...hardRejects(c, usedSets, history), 'duplicate-candidate-combo']
        : hardRejects(c, usedSets, history);
      if (hard.length) {
        c.hard = hard;
        rejected.push(c);
      } else {
        seenCombos.add(combo);
        candidates.push(c);
      }
    } catch (err) {
      rejected.push({ variant, error: String((err && err.message) || err) });
    }
  }

  candidates.sort((a, b) => b.score.total - a.score.total || a.variant - b.variant);
  let chosen = candidates[0] || null;
  let fallback = false;
  let reason = chosen ? null : `no-qualified-candidate (${rejected.length} rejected)`;

  // P0 优雅降级：严格规则把所有候选都判掉时（历史过长、风格池过窄），
  // 放宽「跨日/重复结构」两项重跑同一批候选，但保留同日唯一、安全区、可读性等全部硬检查。
  // 这不是绕过质量门槛，只是不让去重规则把日更卡死。
  if (!chosen) {
    for (let variant = 0; variant < limit; variant++) {
      try {
        if (dirMaterial && !materialSlots[variant]) {
          rejected.push({ variant, direction: dir.id, relax: true, error: 'direction-material-missing' });
          continue;
        }
        const c = buildCandidate({
          ctx: planCtx,
          school,
          sig,
          variant,
          used: usedSets,
          dateKey: dateStr,
          history,
          material: materialSlots[variant] || null,
          prefer,
          direction: dir ? dir.id : null,
        });
        const combo = `${c.composition}|${c.art.kind}`;
        const hard = seenCombos.has(combo)
          ? [...hardRejects(c, usedSets, history, true), 'duplicate-candidate-combo']
          : hardRejects(c, usedSets, history, true);
        if (hard.length) {
          c.hard = hard;
          rejected.push(c);
        } else {
          seenCombos.add(combo);
          candidates.push(c);
        }
      } catch (err) {
        rejected.push({ variant, relax: true, error: String((err && err.message) || err) });
      }
    }
    candidates.sort((a, b) => b.score.total - a.score.total || a.variant - b.variant);
    if (candidates.length) {
      chosen = candidates[0];
      reason = 'relaxed-cross-day';
    }
  }

  // 艺术指导优先（仅构成主义）：主构图/主图形在结构分不落后太多时优先，
  // 避免被通用构图挤掉；其他流派仍让评分决定，防止主组合质量不足时硬选。
  const primary = school.id === 'constructivism'
    ? candidates.find((c) => c.composition === school.primaryComposition
      && c.art.kind === school.primaryArt)
    : null;
  if (primary && chosen && primary !== chosen && chosen.score.total - primary.score.total <= 8) {
    chosen = primary;
  }

  // 策展偏好（V5.1）：接入素材的流派里，如果带图候选与最高分相差 ≤2.5，
  // 优先选带图候选——这是「素材作为可选层」的选片倾向，不修改候选分数本身。
  const matBest = candidates
    .filter((c) => c.material)
    .sort((a, b) => b.score.total - a.score.total)[0] || null;
  if (matBest && chosen && matBest !== chosen && chosen.score.total - matBest.score.total <= 2.5) {
    chosen = matBest;
  }

  // 实验入口偏好（仅 lab showcase 传入）：在已通过硬检查的候选里定向挑选
  // 指定构图/图形，用于逐流派展示新增结构；不影响每日生成路径。
  if (prefer && chosen) {
    const match = candidates
      .filter((c) => !(c.hard && c.hard.length))
      .filter((c) => (!prefer.composition || c.composition === prefer.composition) &&
        (!prefer.art || c.art.kind === prefer.art))
      .sort((a, b) => b.score.total - a.score.total)[0];
    if (match) chosen = match;
  }

  if (!chosen) {
    // P0 兜底：不绕过任何硬检查；按日期确定性轮换安全构图/图形，避免两次兜底撞成同一张。
    // 先按完整规则（含跨日去重）找；确实没有可行组合时才放宽跨日项，并选「最不相似」的那张。
    const safeComps = ['fallback-grid', 'minimal-void', ...school.compositions]
      .filter((id, i, arr) => COMP_DEFS[id] && arr.indexOf(id) === i);
    const GENERIC_FALLBACK_ARTS = ['dot-field', 'block-field', 'orbital', 'noise-ridges', 'halftone-gradient', 'isometric-surface'];
    const unusedArts = school.artKinds.filter((id) => ART_KINDS[id] && !usedSets.arts.has(id));
    const pool = [...new Set([
      ...(unusedArts.length ? unusedArts : school.artKinds.filter((id) => ART_KINDS[id])),
      ...GENERIC_FALLBACK_ARTS,
    ])];
    const arts = pool.filter((id) => ART_KINDS[id]);
    const start = hashSeed(`${posterSeed}|FALLBACK`);
    const attempt = (relax) => {
      let best = null;
      let bestSim = 2;
      for (let k = 0; k < 8; k += 1) {
        const comp = safeComps[(start + k) % safeComps.length];
        const art = arts.length ? arts[(start + k) % arts.length] : 'dot-field';
        try {
          const fb = buildCandidate({
            ctx: planCtx,
            school,
            sig,
            variant: k % 4,
            used: usedSets,
            dateKey: dateStr,
            history,
            material: null,
            force: {
              comp,
              art: ART_KINDS[art] ? art : 'dot-field',
              palVariant: ['mono', 'weather', 'school'][k % 3],
            },
            direction: dir ? dir.id : null,
          });
          fb.fallback = true;
          const hard = hardRejects(fb, usedSets, history, relax);
          if (hard.length) {
            fb.hard = hard;
            rejected.push(fb);
            continue;
          }
          const sim = (history.all || []).reduce((m, e) => (
            e.sig && fb.signature ? Math.max(m, similarity(fb.signature, e.sig)) : m
          ), 0);
          if (!best || sim < bestSim || (sim === bestSim && fb.score.total > best.score.total)) {
            best = fb;
            bestSim = sim;
          }
          if (!relax) break; // 严格规则下第一张合格即可，保持确定性
        } catch (err) {
          rejected.push({ variant: `fallback-${k}`, fallback: true, error: String((err && err.message) || err) });
        }
      }
      return best;
    };
    const fb = attempt(false) || attempt(true);
    if (fb) {
      candidates.push(fb);
      chosen = fb;
      fallback = true;
      reason = 'fallback-safe';
    }
  }

  candidates.sort((a, b) => b.score.total - a.score.total || a.variant - b.variant);
  if (chosen && !candidates.includes(chosen)) chosen = candidates[0] || null;
  syncChosenDirection(chosen);

  return {
    school,
    sig,
    posterId,
    posterSeed,
    candidates,
    chosen,
    fallback,
    rejected,
    reason,
    direction: dir ? dir.id : null,
    directionFallback: dir && fallback ? 'safe-fallback' : null,
  };
}

export { historyContext, scoreCandidate, buildCandidate };
