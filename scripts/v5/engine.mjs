#!/usr/bin/env node
/**
 * HJ-POSTER V5.0.2 · 生成式艺术引擎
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
import { join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const V5_VERSION = '5.0.2';
export const ROOT = join(HERE, '..', '..');

import {
  materialPlan, resolveMaterialSlots, renderMaterialLayer, materialDefs,
  materialTextSafe, scoreMaterial,
} from './materials.mjs';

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

  return {
    hasData,
    temp, feels, hum, wind, max, min, code,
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
  return `<header class="v5-top"><span class="kicker">${esc(c.kicker)}</span><span class="top-right"><span class="tag">${esc(c.date)}</span>${c.fest ? `<span class="fest">${esc(c.fest)}</span>` : ''}</span></header>`;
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
  const note = `${school.note} ${sig.hasData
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
    fest,
    kicker: `HJ-POSTER / V5 / ${school.id.toUpperCase()}`,
    tag: date,
    title: school.displayTitle,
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
  `;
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
  const masks = (built.protection && built.protection.masks) || [];
  const protectHtml = masks.map((m, i) => `<div class="v5-protect" data-protect="${i + 1}" style="left:calc(${f1(m.x)} * var(--u));top:calc(${f1(m.y)} * var(--u));width:calc(${f1(m.w)} * var(--u));height:calc(${f1(m.h)} * var(--u))"></div>`).join('');
  const css = baseCss(c) + (COMP_DEFS[composition]?.css || '') + art.css + materialCss(c)
    + (matLayer ? matLayer.css : '');
  const desc = `${school.zh} / ${school.movement} / ${content.date} / ${content.weatherLine}`;

  return `<!DOCTYPE html>
<html lang="zh-CN" data-engine="${V5_VERSION}" data-style="${esc(styleId)}" data-school="${esc(school.id)}" data-layout="${esc(layout)}" data-composition="${esc(composition)}" data-motif="${esc(motif)}" data-art="${esc(art.kind)}" data-palette="${esc(pal.id)}" data-treatment="${esc(art.kind)}" data-viz="${esc(art.kind)}" data-slot="${esc(ctx.slot || 1)}" data-weather-source="${esc(sig.source)}" data-title-px="${t.size}" data-note-px="11" data-score-kind="static-structure" data-protect="${masks.length}" data-wx-ready="${content.weather.ready ? 1 : 0}" data-score="pending"${matAttrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(content.title)} · ${esc(content.date)} · ${esc(school.zh)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="generator" content="HJ-POSTER V${V5_VERSION}">
<style>${css}</style>
</head>
<body>
<main class="p mode-${pal.mode} c-${esc(composition)}">
${matLayer ? materialDefs() : ''}
${photoHtml}
<div class="v5-art" aria-hidden="true">${artSvg}</div>
<div class="v5-grid" aria-hidden="true"></div>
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
  /data-engine="5\.0\.2"/,
  /class="title"/,
  /class="v5-foot"/,
  /class="kicker"/,
  /class="note"/,
  /data-art="/,
  /data-score-kind="static-structure"/,
];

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
  const matSafety = c.material
    ? materialTextSafe(c.material, c.built.boxes || [], c.built.protection?.masks || [], c.palette)
    : null;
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

function historyContext(entries, dateStr) {
  const past = (entries || [])
    .filter((e) => e && e.date && e.date < dateStr)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    last14: past.slice(0, 14).map((e) => ({
      date: e.date,
      school: (e.design && e.design.school) || e.style || null,
      composition: (e.design && e.design.composition) || e.layout,
      artKind: (e.design && e.design.artKind) || e.motif,
      palette: (e.design && e.design.palette) || e.palette,
    })),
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
  const historyScore = clamp(100 - compRecent * 18 - artRecent * 15 - palRecent * 8 - styleRecent * 6 - usedArtPenalty, 0, 100);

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

function hardRejects(c, used, history) {
  const reasons = [...c.report.hard];
  if (used.compositions.has(c.composition)) reasons.push('same-day-composition');
  if (used.arts.has(c.art.kind)) reasons.push('same-day-art');
  if (used.palettes.has(c.palette.id)) reasons.push('same-day-palette');
  if (c.material && used.materials && used.materials.has(c.material.id)) reasons.push('same-day-material');
  const yesterday = history.last14[0];
  const yesterdaySchool = yesterday
    && (yesterday.school === c.school.id || (c.school.styleIds || []).includes(yesterday.school));
  if (yesterdaySchool
    && yesterday.composition === c.composition
    && yesterday.artKind === c.art.kind) {
    reasons.push('yesterday-combo');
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

function pickOptions(school, variant, used) {
  const comps = school.compositions.filter((id) => COMP_DEFS[id]);
  const arts = school.artKinds.filter((id) => ART_KINDS[id]);
  const freshComps = comps.filter((id) => !used.compositions.has(id));
  const compPool = freshComps.length ? freshComps : comps;
  const comp = compPool[variant % compPool.length] || comps[0];

  const freshArts = arts.filter((id) => !used.arts.has(id));
  const artPool = freshArts.length ? freshArts : arts;
  const art = artPool[variant % artPool.length] || arts[0];

  const palVariant = ['weather', 'school', 'weather', 'mono'][variant] || 'weather';
  return { comp, art, palVariant };
}

function buildCandidate({ ctx, school, sig, variant, used, dateKey, history, force = null, material = null }) {
  const picked = pickOptions(school, variant, used);
  const compId = (force && force.comp) || picked.comp;
  const artKind = (force && force.art) || picked.art;
  const palVariant = (force && force.palVariant) || picked.palVariant;
  const def = COMP_DEFS[compId] || COMP_DEFS['fallback-grid'];
  const pal = weatherPalette(school, sig, palVariant);
  const content = buildContent(ctx, school, sig);
  const typo = prepareTypography(school, compId, content.title, variant);
  const art = buildArt(artKind, sig, pal, `${dateKey}:${school.id}:${variant}:${artKind}`, {
    titleBox: def.titleBox,
    safeArea: { x: 20, y: 26, w: 520, h: 950 },
  });
  const built = def.build({ content, typo, art, school, pal, ctx });

  // 结构后处理：图文局部对比、保护遮罩、最大连通留白。
  built.protection = computeProtection(built.boxes, art, pal);
  built.negativeSpace = measureNegativeSpace(built.boxes, art);
  built.whitespace = built.negativeSpace;

  const styleId = (ctx.style && ctx.style.id) || school.styleIds[0];
  const c = {
    variant,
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
    materialLayer: material ? renderMaterialLayer(material, pal) : null,
    html: '',
    report: null,
    score: null,
    design: null,
  };

  c.html = renderV5(ctx, c);
  c.report = analyzeCandidate(c);
  // 素材可选层：万一内联图让单页超出体积上限，同参数重建无图版本，
  // 而不是放宽体积门槛或让候选被淘汰。
  if (material && c.report.hard.includes('html-size')) {
    return buildCandidate({ ctx, school, sig, variant, used, dateKey, history, force, material: null });
  }
  c.score = scoreCandidate(c, used, history);
  c.html = c.html.replace('data-score="pending"', `data-score="${c.score.total}"`);

  c.design = {
    generator: V5_VERSION,
    school: school.id,
    schoolZh: school.zh,
    composition: compId,
    artKind: art.kind,
    palette: pal.id,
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
  } = opts;

  const school = schoolForStyle(style.id);
  const sig = weatherSignature(wx, {
    dateStr,
    season: ctx.season,
    term: ctx.term || ctx.node,
    source: weatherSource,
  });
  const history = historyContext(entries, dateStr);
  const usedSets = {
    compositions: asSet(used.compositions),
    arts: asSet(used.arts),
    palettes: asSet(used.palettes),
    materials: asSet(used.materials),
  };

  const materialSlots = resolveMaterialSlots({
    styleId: style.id,
    seed: `${dateStr}:${style.id}:${sig.code ?? ''}:${sig.season || ''}:${ctx.weather && ctx.weather.cond ? 'w' : ''}`,
    sig,
    used: usedSets.materials,
    remote: remoteMaterial,
    count,
  });

  const candidates = [];
  const rejected = [];
  const limit = Math.max(1, Math.min(4, count, maxCandidates));
  const seenCombos = new Set();

  for (let variant = 0; variant < limit; variant++) {
    try {
      const c = buildCandidate({
        ctx: { ...ctx, style },
        school,
        sig,
        variant,
        used: usedSets,
        dateKey: dateStr,
        history,
        material: materialSlots[variant] || null,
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

  if (!chosen) {
    // P0 兜底：不绕过任何硬检查，用固定安全构图和确定性参数再生成一次。
    try {
      const safeArt = school.artKinds.find((id) => ART_KINDS[id] && !usedSets.arts.has(id))
        || 'dot-field';
      const fb = buildCandidate({
        ctx: { ...ctx, style },
        school,
        sig,
        variant: 0,
        used: usedSets,
        dateKey: dateStr,
        history,
        material: null,
        force: { comp: 'fallback-grid', art: safeArt, palVariant: 'mono' },
      });
      const hard = hardRejects(fb, usedSets, history);
      if (hard.length) {
        fb.hard = hard;
        fb.fallback = true;
        rejected.push(fb);
      } else {
        fb.fallback = true;
        candidates.push(fb);
        chosen = fb;
        fallback = true;
        reason = 'fallback-safe';
      }
    } catch (err) {
      rejected.push({ variant: 'fallback', fallback: true, error: String((err && err.message) || err) });
    }
  }

  candidates.sort((a, b) => b.score.total - a.score.total || a.variant - b.variant);
  if (chosen && !candidates.includes(chosen)) chosen = candidates[0] || null;

  return {
    school,
    sig,
    candidates,
    chosen,
    fallback,
    rejected,
    reason,
  };
}

export { historyContext, scoreCandidate, buildCandidate };
