#!/usr/bin/env node
/**
 * HJ-POSTER V5 · 生成式艺术引擎
 *
 * 这个文件只做五件事：
 *   1. 把真实天气翻译成可计算的视觉签名（温度/湿度/风速/天象/季节/节气）；
 *   2. 从 schools.json 取流派规则，生成原创参数化 SVG；
 *   3. 用六种真正不同的构图装配信息，并做标题测量与安全区约束；
 *   4. 对每张海报的最多 4 个候选做结构化评分，择优但绝不假装是视觉验收；
 *   5. 输出自包含 HTML，供每日生成器写入 archive/。
 *
 * 设计底线：evolution_rules.md 的硬约束 > design_rules.md 的默认指导 > 流派差异。
 * 不引入 WebGL、外部字体、付费 API；所有图形都是确定性 SVG。
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const V5_VERSION = '5.0.1';
export const ROOT = join(HERE, '..', '..');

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
 * 3. 参数化 SVG 艺术
 * ------------------------------------------------------------------ */

function svgWrap(inner, extra = '') {
  return `<svg class="v5-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 996" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" ${extra}>${inner}</svg>`;
}

function artDotField(sig, pal) {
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
  };
}

function artBlockField(sig, pal, rng) {
  const rects = [];
  const cols = 8;
  const rows = 12;
  const cw = 560 / cols;
  const ch = 996 / rows;
  let accentArea = 0;
  const count = 8 + Math.round((sig.hum ?? 60) / 30);

  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng() * cols) * cw + 6;
    const y = Math.floor(rng() * rows) * ch + 6;
    const w = (1 + Math.floor(rng() * 3)) * cw - 12;
    const h = (1 + Math.floor(rng() * 3)) * ch - 12;
    const isAccent = i === 0 && pal.accentBudget > 0;
    const fill = isAccent ? pal.accent : (i % 3 === 0 ? pal.mute : pal.ink);
    const op = isAccent ? 0.9 : (i % 2 ? 0.18 : 0.1);
    if (isAccent) accentArea += (w * h) / (560 * 996);
    rects.push(`<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}" opacity="${op}"/>`);
  }

  const massH = 120 + (sig.cloud ?? 0.4) * 260;
  rects.push(`<rect x="0" y="${f1(996 - massH)}" width="560" height="${f1(massH)}" fill="${pal.ink}" opacity="0.07"/>`);

  return {
    kind: 'block-field',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${rects.join('')}`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: false, hum: true, wind: false, sky: true },
    params: { blocks: count, massH: f1(massH) },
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
    paths.push(`<path d="${d}" fill="${fill}" opacity="${isAccent ? 0.85 : 0.14 + i * 0.035}"/>`);
  }

  return {
    kind: 'noise-ridges',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${paths.join('')}`),
    coverage: 0.58,
    accentArea,
    mapping: { temp: true, hum: true, wind: false, sky: false },
    params: { levels },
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
    circles.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${fill}" opacity="${isAccent ? 0.9 : 0.06 + i * 0.02}"/>`);
  }

  circles.push(`<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(90 + hum * 0.5)}" fill="${pal.bg}" opacity="0.62"/>`);

  return {
    kind: 'orbital',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>${circles.join('')}`),
    coverage: 0.5,
    accentArea,
    mapping: { temp: true, hum: true, wind: false, sky: false },
    params: { rings, cx: f1(cx), cy: f1(cy) },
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
  };
}

function artSwissDots(sig, pal) {
  const cols = 14;
  const rows = 30;
  const x0 = 330;
  const y0 = 520;
  const fieldW = 208;
  const fieldH = 310;
  const cw = fieldW / cols;
  const ch = fieldH / rows;
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 8) / 40, 0, 1);
  const shift = (wind - 0.15) * cw * 1.6;
  const dots = [];
  let accent = 0;

  // 严格点阵：密度从右上向左下衰减，并在标题一侧留出明确空洞。
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const nx = col / (cols - 1);
      const ny = row / (rows - 1);
      const voidMask = Math.hypot(nx - 0.06, ny - 0.08);
      if (voidMask < 0.28) continue;
      const density = clamp(0.2 + 0.8 * (0.35 * (1 - nx) + 0.65 * (1 - ny)) + hum * 0.35, 0, 1);
      if (((row * 13 + col * 7) % 11) / 11 > density * 0.92 + 0.08) continue;
      const x = x0 + cw * (col + 0.5) + shift * Math.sin(ny * Math.PI * 2);
      const y = y0 + ch * (row + 0.5);
      const r = 0.55 + (0.65 + temp * 0.9) * density;
      const isAccent = pal.accentBudget > 0 && col === cols - 2 && row % 9 === 0;
      if (isAccent) accent++;
      dots.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${isAccent ? pal.accent : pal.ink}" opacity="${isAccent ? 0.92 : 0.42 + density * 0.32}"/>`);
    }
  }

  return {
    kind: 'swiss-dots',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <rect x="${x0 - 8}" y="${y0 - 8}" width="${fieldW + 16}" height="${fieldH + 16}" fill="none" stroke="${pal.ink}" stroke-opacity=".08"/>
      ${dots.join('')}`),
    coverage: 0.33,
    accentArea: accent / (cols * rows) * 0.33,
    mapping: { temp: true, hum: true, wind: true, sky: false },
    params: {
      cols, rows, x0, y0, fieldW, fieldH,
      shift: f1(shift), density: f1(hum * 0.7 + temp * 0.3),
    },
  };
}

function artConstructivist(sig, pal) {
  const wind = clamp(sig.wind ?? 8, 0, 30);
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const angle = -30 - wind * 0.55;
  const redH = 16 + temp * 18;
  const mass = 150 + hum * 210;
  const cut = 120 + (1 - hum) * 90;
  const circleR = 58 + temp * 26;
  const accentArea = (660 * redH + 86 * (34 + temp * 50) + Math.PI * circleR * circleR * 0.18) / (560 * 996);

  return {
    kind: 'constructivist-axis',
    svg: svgWrap(`<rect width="560" height="996" fill="${pal.bg}"/>
      <path d="M0 996 L560 330 L560 996 Z" fill="${pal.ink}" opacity=".9"/>
      <path d="M0 996 L${f1(mass)} 996 L560 ${f1(996 - mass * 0.82)} L560 996 Z" fill="${pal.bg}" opacity=".96"/>
      <g transform="rotate(${f1(angle)} 280 560)">
        <rect x="-120" y="552" width="800" height="${f1(redH)}" fill="${pal.accent}" opacity=".94"/>
        <rect x="-120" y="${f1(552 + redH + 12)}" width="800" height="6" fill="${pal.bg}" opacity=".8"/>
      </g>
      <rect x="474" y="210" width="86" height="${f1(220 + hum * 170)}" fill="${pal.ink}" opacity=".92"/>
      <rect x="474" y="${f1(210 + 220 + hum * 170)}" width="86" height="${f1(34 + temp * 50)}" fill="${pal.accent}" opacity=".92"/>
      <path d="M0 ${f1(880 - temp * 40)} L560 ${f1(120 + wind * 5)}" stroke="${pal.ink}" stroke-width="1.2" opacity=".28"/>
      <circle cx="530" cy="${f1(300 + hum * 80)}" r="${f1(58 + temp * 22)}" fill="${pal.accent}" opacity=".18"/>
    </svg>`),
    coverage: 0.48,
    accentArea,
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: { angle: f1(angle), redH: f1(redH), mass: f1(mass), cut: f1(cut) },
  };
}

function artInkWash(sig, pal) {
  const hum = clamp((sig.hum ?? 55) / 100, 0, 1);
  const wind = clamp((sig.wind ?? 8) / 30, 0, 1);
  const temp = clamp(((sig.temp ?? 12) + 10) / 40, 0, 1);
  const cx = 394 + temp * 34;
  const cy = 252 + wind * 30;
  const r = 132 + hum * 58;
  const drift = wind * 18;
  const seal = 12 + temp * 4;

  return {
    kind: 'ink-wash',
    svg: svgWrap(`<defs>
      <radialGradient id="v5-ink-wash" cx="42%" cy="38%" r="64%">
        <stop offset="0%" stop-color="${pal.ink}" stop-opacity=".5"/>
        <stop offset="58%" stop-color="${pal.ink}" stop-opacity=".2"/>
        <stop offset="100%" stop-color="${pal.ink}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="v5-ink-seal" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${pal.accent}" stop-opacity=".95"/>
        <stop offset="100%" stop-color="${pal.accent}" stop-opacity=".62"/>
      </radialGradient>
    </defs>
    <rect width="560" height="996" fill="${pal.bg}"/>
    <circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="url(#v5-ink-wash)"/>
    <circle cx="${f1(cx - 86 - drift)}" cy="${f1(cy + 78)}" r="${f1(r * 0.62)}" fill="${pal.ink}" opacity="${(0.1 + hum * 0.12).toFixed(2)}"/>
    <path d="M${f1(286 + drift)} 118 C${f1(360 + drift)} 174, ${f1(430 + drift)} 208, ${f1(474)} 292"
      fill="none" stroke="${pal.ink}" stroke-width="1" opacity=".24"/>
    <path d="M${f1(330)} 430 C${f1(372)} 402, ${f1(424)} 408, ${f1(468)} 444"
      fill="none" stroke="${pal.ink}" stroke-width=".8" opacity=".18"/>
    <rect x="474" y="132" width="${f1(seal)}" height="${f1(seal)}" rx="2" fill="url(#v5-ink-seal)" opacity=".92"/>
    <rect x="496" y="${f1(150 + seal)}" width="2" height="${f1(36 + hum * 24)}" fill="${pal.accent}" opacity=".5"/>
    </svg>`),
    coverage: 0.26,
    accentArea: (seal * seal) / (560 * 996),
    mapping: { temp: true, hum: true, wind: true, sky: true },
    params: { cx: f1(cx), cy: f1(cy), r: f1(r), drift: f1(drift), seal: f1(seal) },
  };
}

export const ART_KINDS = {
  'dot-field': artDotField,
  'block-field': artBlockField,
  'isometric-surface': artIsometric,
  'noise-ridges': artNoiseRidges,
  orbital: artOrbital,
  'halftone-gradient': artHalftone,
  'swiss-dots': artSwissDots,
  'constructivist-axis': artConstructivist,
  'ink-wash': artInkWash,
};

const ART_CSS = '.v5-art{position:absolute;inset:0;z-index:1;pointer-events:none;overflow:hidden}.v5-art .v5-svg{display:block;width:100%;height:100%}';

export function buildArt(kind, sig, pal, seed) {
  const fn = ART_KINDS[kind] || artDotField;
  const art = fn(sig, pal, mulberry32(hashSeed(`${seed}:${kind}`)));
  art.css = ART_CSS;
  if (!art.mapping) art.mapping = { temp: false, hum: false, wind: false, sky: false };
  return art;
}

/* ------------------------------------------------------------------ *
 * 4. 标题测量与换行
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

function wrapTitle(text, size, maxW, maxLines, family) {
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';

  const push = (s) => { if (s) lines.push(s); };

  for (const word of words) {
    // V5.0.1: 单词内部绝不切开；超宽时由 fitTitle 降低字号，而不是裁词。
    if (measureLine(word, size, family) > maxW + 0.5) return null;
    const cand = cur ? `${cur} ${word}` : word;
    if (measureLine(cand, size, family) <= maxW + 0.5) {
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

function balanceLines(lines, size, maxW, family) {
  if (lines.length !== 2) return lines;
  const a = lines[0].split(/\s+/).filter(Boolean);
  const b = lines[1].split(/\s+/).filter(Boolean);
  const candidates = [];
  const add = (left, right) => {
    if (!left.length || !right.length) return;
    const la = left.join(' ');
    const rb = right.join(' ');
    const wa = measureLine(la, size, family);
    const wb = measureLine(rb, size, family);
    if (wa <= maxW + 0.5 && wb <= maxW + 0.5) {
      candidates.push({ lines: [la, rb], diff: Math.abs(wa - wb) });
    }
  };

  // 只在词边界移动整词，禁止字符级平衡。
  if (a.length > 1) add(a.slice(0, -1), [a[a.length - 1], ...b]);
  if (b.length > 1) add([...a, b[0]], b.slice(1));

  const current = Math.abs(
    measureLine(lines[0], size, family) - measureLine(lines[1], size, family),
  );
  candidates.push({ lines, diff: current });
  candidates.sort((x, y) => x.diff - y.diff);
  return candidates[0].lines;
}

function forceWrap(text, size, maxW, maxLines, family) {
  // 兜底同样遵守“整词不切开”；无法整词放下时返回 null，由安全构图接手。
  const words = String(text).trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const word of words) {
    if (measureLine(word, size, family) > maxW + 0.5) return null;
    const cand = cur ? `${cur} ${word}` : word;
    if (measureLine(cand, size, family) <= maxW + 0.5) {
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

export function fitTitle(text, boxW, boxH, maxLines, family, min = 80, max = 200) {
  const safeLines = Math.max(1, maxLines);
  const heightCap = Math.floor(boxH / (safeLines * 0.84));
  const start = Math.min(max, Math.max(min, heightCap));

  for (let size = start; size >= min; size--) {
    const lines = wrapTitle(text, size, boxW, maxLines, family);
    if (!lines || !lines.length) continue;
    const balanced = balanceLines(lines, size, boxW, family);
    const height = balanced.length * size * 0.84;
    if (height <= boxH + 2 && balanced.every((l) => measureLine(l, size, family) <= boxW + 1)) {
      return { size, lines: balanced, height, fits: true };
    }
  }

  const fallback = forceWrap(text, min, boxW, maxLines, family);
  if (!fallback) {
    return { size: min, lines: [], height: 0, fits: false, reason: 'word-too-wide' };
  }
  return {
    size: min,
    lines: fallback,
    height: fallback.length * min * 0.84,
    fits: fallback.every((l) => measureLine(l, min, family) <= boxW + 2),
  };
}

/* ------------------------------------------------------------------ *
 * 5. 内容与构图
 * ------------------------------------------------------------------ */

function titleHTML(typo) {
  return `<h1 class="title" data-title-px="${typo.size}">${typo.lines.map((l) => `<span class="line">${esc(l)}</span>`).join('')}</h1>`;
}

function metaHTML(c) {
  return `<p class="meta-date">${esc(c.date)}</p>
    <p class="meta-temp">${esc(c.temp)}</p>
    <p class="meta-cond">${esc(c.cond)}</p>
    <p class="meta-node">${esc(c.node)}</p>
    <p class="meta-wx">${esc(c.weatherLine)}</p>`;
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
  const temp = sig.temp == null ? '--' : `${Math.round(sig.temp)}°C`;
  const hum = sig.hum == null ? '--' : `${Math.round(sig.hum)}%`;
  const wind = sig.wind == null ? '--' : `${Math.round(sig.wind)} km/h`;
  const cond = sig.cond || (sig.hasData ? sig.labels.sky : '气象待同步');
  const weatherLine = sig.hasData
    ? `${cond} ${temp} · 湿度 ${hum} · 风 ${wind}`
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
    hum,
    wind,
    cond,
    weatherLine,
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

const COMP_DEFS = {
  'editorial-grid': {
    titleBox: { x: 40, y: 145, w: 310, h: 330 },
    maxLines: 2,
    whitespaceDelta: 0.04,
    densityDelta: 0,
    gridSnap: 0.98,
    balance: 0.38,
    css: `.ed-body{position:absolute;left:var(--pad);right:var(--pad);top:14%;bottom:12%;display:grid;grid-template-columns:repeat(12,1fr);grid-template-rows:auto 1fr;gap:0 14px;z-index:4}
    .ed-title{grid-column:1/9;grid-row:1;align-self:start;padding-top:4px}
    .ed-meta{grid-column:10/13;grid-row:1;align-self:start;border-top:1px solid var(--ink);padding-top:10px}
    .ed-note{grid-column:1/7;grid-row:2;align-self:end;padding-bottom:6px}`,
    build({ content, typo, school, pal }) {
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
        box(406, 145, 122, 180),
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
    titleBox: { x: 24, y: 190, w: 440, h: 390 },
    maxLines: 2,
    whitespaceDelta: -0.02,
    densityDelta: 0.04,
    gridSnap: 0.55,
    balance: 0.82,
    css: `.as-title{position:absolute;left:-3%;top:19%;width:86%;z-index:5}
    .as-meta{position:absolute;right:var(--pad);top:6%;width:24%;text-align:right;border-right:2px solid var(--accent);padding-right:10px;z-index:5}
    .as-bar{position:absolute;left:0;top:59%;width:74%;height:12px;background:var(--accent);z-index:2}
    .as-note{position:absolute;left:var(--pad);bottom:13%;width:50%;z-index:4}`,
    build({ content, typo, school, pal }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <aside class="as-meta meta">${metaHTML(content)}</aside>
      <div class="as-title">${titleHTML(typo)}</div>
      <div class="as-bar" aria-hidden="true"></div>
      <div class="as-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(400, 60, 124, 110),
        box(24, 190, 440, 390),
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
    titleBox: { x: 34, y: 199, w: 400, h: 300 },
    maxLines: 2,
    whitespaceDelta: -0.08,
    densityDelta: 0.1,
    gridSnap: 0.35,
    balance: 0.75,
    css: `.slab{position:absolute;background:var(--bg);border:1px solid var(--ink);padding:10px;z-index:4}
    .slab-title{left:6%;top:20%;width:78%;z-index:6}
    .slab-meta{right:4%;top:7%;width:30%;border-top:2px solid var(--accent);z-index:5}
    .slab-node{right:5%;bottom:24%;width:30%;min-height:112px;padding:12px;z-index:5}
    .slab-note{left:7%;bottom:13%;width:58%;z-index:5}
    .node-day{display:block;font-family:var(--display);font-size:42px;line-height:0.9;font-weight:var(--fw)}
    .node-node{display:block;font-family:var(--body);font-size:11px;line-height:1.45;letter-spacing:.1em;margin-top:6px;text-transform:uppercase}`,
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
        box(371, 70, 147, 110),
        box(34, 199, 400, 300),
        box(371, 650, 147, 120),
        box(39, 780, 285, 90),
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
        noteW: 285,
        noteH: 90,
        typoFits: typo.fits,
      });
    },
  },

  'spatial-perspective': {
    titleBox: { x: 36, y: 100, w: 400, h: 260 },
    maxLines: 2,
    whitespaceDelta: 0.02,
    densityDelta: -0.02,
    gridSnap: 0.78,
    balance: 0.5,
    css: `.sp-title{position:absolute;left:var(--pad);top:9%;width:72%;z-index:5}
    .sp-meta{position:absolute;right:var(--pad);top:9%;width:22%;text-align:right;border-top:1px solid var(--ink);padding-top:8px;z-index:5}
    .sp-horizon{position:absolute;left:0;right:0;top:44%;height:1px;background:var(--ink);opacity:.2;z-index:2}
    .sp-axis{position:absolute;left:72%;top:44%;width:1px;height:38%;background:var(--accent);opacity:.55;z-index:2}
    .sp-axis::before,.sp-axis::after{content:"";position:absolute;left:-4px;width:9px;height:1px;background:var(--accent)}
    .sp-axis::before{top:18%}.sp-axis::after{top:58%}
    .sp-note{position:absolute;left:var(--pad);bottom:13%;width:46%;z-index:4}`,
    build({ content, typo, school, pal }) {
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
        box(420, 100, 104, 140),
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
    whitespaceDelta: -0.04,
    densityDelta: 0.02,
    gridSnap: 0.42,
    balance: 0.62,
    css: `.sc-title{position:absolute;left:var(--pad);top:7%;width:72%;z-index:6}
    .sc-ring{position:absolute;right:-10%;top:24%;width:72%;aspect-ratio:1;border:2px solid var(--accent);border-radius:50%;opacity:.8;z-index:2}
    .sc-panel{position:absolute;left:var(--pad);bottom:10%;width:62%;background:var(--bg);border-top:1px solid var(--ink);padding-top:10px;z-index:5}
    .sc-panel .meta{margin-top:8px}`,
    build({ content, typo, school, pal }) {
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
        box(pad, 760, 330, 80),
        box(pad, 850, 330, 50),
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
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'swiss-grid': {
    titleBox: { x: 50, y: 170, w: 344, h: 330 },
    maxLines: 2,
    whitespaceDelta: 0.02,
    densityDelta: -0.02,
    gridSnap: 0.99,
    balance: 0.3,
    css: `.sw-title{position:absolute;left:var(--pad);top:17%;width:344px;z-index:6}
    .sw-meta{position:absolute;right:var(--pad);top:17%;width:106px;text-align:left;border-top:2px solid var(--accent);padding-top:9px;z-index:6}
    .sw-meta .meta-temp{font-size:34px}
    .sw-note{position:absolute;left:var(--pad);bottom:13%;width:270px;z-index:5}
    .sw-rule{position:absolute;left:var(--pad);top:64%;width:calc(100% - 2 * var(--pad));height:1px;background:var(--ink);opacity:.22;z-index:2}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="sw-rule" aria-hidden="true"></div>
      <div class="sw-title">${titleHTML(typo)}</div>
      <aside class="sw-meta meta">${metaHTML(content)}</aside>
      <div class="sw-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(50, 170, 344, 330),
        box(404, 170, 106, 240),
        box(50, 790, 270, 80),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.33,
        balance: this.balance,
        gridSnap: this.gridSnap,
        noteText: content.note,
        noteW: 270,
        noteH: 80,
        typoFits: typo.fits,
      });
    },
  },

  'constructivist-axis': {
    titleBox: { x: 34, y: 195, w: 420, h: 300 },
    maxLines: 2,
    whitespaceDelta: -0.03,
    densityDelta: 0.06,
    gridSnap: 0.4,
    balance: 0.86,
    css: `.ca-title{position:absolute;left:var(--pad);top:19.5%;width:420px;z-index:6}
    .ca-meta{position:absolute;right:var(--pad);top:6.4%;width:126px;text-align:right;border-right:3px solid var(--accent);padding-right:9px;z-index:6}
    .ca-meta .meta-temp{font-size:32px}
    .ca-note{position:absolute;left:var(--pad);bottom:12%;width:270px;z-index:5}
    .ca-rule{position:absolute;left:var(--pad);bottom:8%;width:calc(100% - 2 * var(--pad));height:1px;background:var(--ink);opacity:.2;z-index:2}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="ca-title">${titleHTML(typo)}</div>
      <aside class="ca-meta meta">${metaHTML(content)}</aside>
      <div class="ca-rule" aria-hidden="true"></div>
      <div class="ca-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(400, 64, 126, 120),
        box(34, 195, 420, 300),
        box(pad, 780, 270, 80),
        box(pad, 952, 488, 24),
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
    titleBox: { x: 44, y: 560, w: 460, h: 250 },
    maxLines: 1,
    whitespaceDelta: 0.08,
    densityDelta: -0.08,
    gridSnap: 0.94,
    balance: 0.26,
    css: `.ov-main{position:absolute;left:var(--pad);right:var(--pad);bottom:10%;z-index:6}
    .ov-title{width:460px;max-width:100%}
    .ov-sub{font-family:var(--body);font-size:11px;line-height:1.55;letter-spacing:.12em;color:var(--mute);margin:10px 0 0}
    .ov-wx{font-family:var(--mono);font-size:11px;line-height:1.45;letter-spacing:.06em;color:var(--ink);margin:12px 0 0}
    .ov-main .note{margin-top:10px;max-width:420px}`,
    build({ content, typo, school }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="ov-main">
        ${titleHTML(typo)}
        <p class="ov-sub">${esc(content.sub)}</p>
        <p class="ov-wx">${esc(content.weatherLine)}</p>
        <p class="note" data-note-px="11">${esc(content.note)}</p>
      </div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(44, 560, 460, 250),
        box(44, 822, 460, 18),
        box(44, 846, 460, 18),
        box(44, 872, 420, 44),
        box(pad, 952, 488, 24),
      ];
      return finishBuilt(html, boxes, {
        whitespaceBase: school.color.whitespace + this.whitespaceDelta,
        densityBase: school.color.density + this.densityDelta,
        artCoverage: 0.26,
        balance: this.balance,
        gridSnap: this.gridSnap,
        accentArea: (16 * 16) / (560 * 996),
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
    whitespaceDelta: 0.02,
    densityDelta: -0.02,
    gridSnap: 0.95,
    balance: 0.42,
    css: `.c-fallback-grid .v5-art{opacity:.28}
    .fg-title{position:absolute;left:44px;top:150px;width:420px;z-index:6}
    .fg-meta{position:absolute;left:44px;top:500px;width:320px;z-index:5}
    .fg-meta .meta-temp{font-size:32px}
    .fg-note{position:absolute;left:44px;bottom:12%;width:380px;z-index:5}`,
    build({ content, typo, school }) {
      const html = `${topBar(content)}
      <div class="fg-title">${titleHTML(typo)}</div>
      <aside class="fg-meta meta">${metaHTML(content)}</aside>
      <div class="fg-note"><p class="note" data-note-px="11">${esc(content.note)}</p></div>
      ${footHTML(content)}`;
      const boxes = [
        box(44, 34, 472, 24),
        box(44, 150, 420, 300),
        box(44, 500, 320, 150),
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
    titleBox: { x: 44, y: 560, w: 460, h: 260 },
    maxLines: 1,
    whitespaceDelta: 0.16,
    densityDelta: -0.1,
    gridSnap: 0.9,
    balance: 0.3,
    css: `.mv-mark{position:absolute;right:12%;top:18%;width:42%;aspect-ratio:1;border:1px solid var(--accent);border-radius:50%;opacity:.55;z-index:2}
    .mv-dot{position:absolute;right:14%;top:22%;width:10px;height:10px;border-radius:50%;background:var(--accent);z-index:3}
    .mv-main{position:absolute;left:var(--pad);right:var(--pad);bottom:10%;z-index:5}
    .mv-sub{font-family:var(--body);font-size:11px;line-height:1.55;letter-spacing:.12em;color:var(--mute);margin:10px 0 0}
    .mv-wx{font-family:var(--mono);font-size:11px;line-height:1.45;letter-spacing:.06em;color:var(--ink);margin:12px 0 0}
    .mv-main .note{margin-top:10px}`,
    build({ content, typo, school, pal }) {
      const pad = content.pad;
      const html = `${topBar(content)}
      <div class="mv-mark" aria-hidden="true"><span class="mv-dot"></span></div>
      <div class="mv-main">
        ${titleHTML(typo)}
        <p class="mv-sub">${esc(content.sub)}</p>
        <p class="mv-wx">${esc(content.weatherLine)}</p>
        <p class="note" data-note-px="11">${esc(content.note)}</p>
      </div>
      ${footHTML(content)}`;
      const boxes = [
        box(pad, 34, 488, 24),
        box(330, 170, 200, 200, 'decor'),
        box(pad, 560, 460, 260),
        box(pad, 826, 460, 18),
        box(pad, 850, 460, 18),
        box(pad, 878, 400, 40),
        box(pad, 952, 488, 24),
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
        noteH: 40,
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
  const fit = fitTitle(
    title,
    box.w,
    box.h,
    maxLines,
    school.typography.display,
    80,
    cap,
  );

  return {
    ...fit,
    family: school.typography.display,
    bodyFamily: school.typography.body,
    weight: school.typography.weight,
    tracking: school.typography.tracking,
    transform: school.typography.transform,
    align: school.typography.titleAlign,
    lineHeight: school.typography.lineHeight,
    boxW: box.w,
    boxH: box.h,
    maxLines,
  };
}

/* ------------------------------------------------------------------ *
 * 6. 自包含 HTML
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
    --pad:${contentPad(c)}px;--display:${t.family};--body:${school.typography.body};--mono:${school.typography.mono};
    --fw:${t.weight};--tr:${t.tracking};--tt:${t.transform};--lh:${t.lineHeight};--title-px:${t.size}px;
    --accent:${pal.accent};--accent2:${pal.accent2};--mute:${pal.mute};--ink:${pal.ink};--bg:${pal.bg};}
  .p::after{content:"";position:absolute;inset:0;z-index:9;pointer-events:none;opacity:${grain};background-image:${noiseDataUri()};background-size:160px 160px;mix-blend-mode:${blend}}
  .v5-grid{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.07;background-image:radial-gradient(circle at 1px 1px,var(--ink) 1px,transparent 1.7px);background-size:calc((100% - 2 * var(--pad)) / 12) 48px;background-position:var(--pad) var(--pad)}
  .v5-photo{position:absolute;inset:0;z-index:0;overflow:hidden;opacity:.2}
  .v5-photo img{width:100%;height:100%;object-fit:cover;filter:grayscale(1) contrast(1.15);mix-blend-mode:${blend}}
  .mode-dark .v5-photo img{opacity:.34}
  .v5-top{position:absolute;left:var(--pad);right:var(--pad);top:calc(var(--pad) - 4px);display:flex;justify-content:space-between;align-items:flex-start;gap:12px;z-index:6;font-family:var(--body);font-size:11px;line-height:1.2;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
  .kicker{max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .top-right{display:flex;gap:10px;align-items:center;justify-content:flex-end;text-align:right;flex:none}
  .fest{color:var(--accent);max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .title{font-family:var(--display);font-weight:var(--fw);letter-spacing:var(--tr);text-transform:var(--tt);line-height:var(--lh);margin:0;font-size:clamp(14.2857cqw,var(--title-px),35.7143cqw);overflow-wrap:normal;word-break:keep-all;hyphens:none;color:var(--ink);text-align:${t.align}}
  .title .line{display:block;white-space:nowrap;max-width:100%}
  .note{font-family:var(--body);font-size:11px;line-height:1.55;letter-spacing:.12em;color:var(--mute);margin:0;max-width:100%;overflow-wrap:anywhere}
  .meta{font-family:var(--mono);font-size:11px;line-height:1.35;letter-spacing:.08em;color:var(--mute)}
  .meta p{margin:0}
  .meta-date{font-size:11px;letter-spacing:.18em;color:var(--ink);text-transform:uppercase}
  .meta-temp{font-family:var(--display);font-weight:var(--fw);font-size:clamp(32px,7cqw,40px);line-height:.95;letter-spacing:-.04em;color:var(--ink);text-transform:none;margin-top:2px!important;white-space:nowrap}
  .meta-cond{font-size:18px;line-height:1.05;color:var(--ink);letter-spacing:0;margin-top:4px!important}
  .meta-node{font-size:11px;line-height:1.4;color:var(--ink);margin-top:6px!important;text-transform:none}
  .meta-wx{font-size:11px;line-height:1.45;margin-top:6px!important;text-transform:none}
  .v5-foot{position:absolute;left:var(--pad);right:var(--pad);bottom:18px;display:flex;justify-content:space-between;align-items:center;z-index:7;font-family:var(--mono);font-size:11px;line-height:1.2;letter-spacing:.1em;text-transform:uppercase;color:var(--mute)}
  .sp{color:var(--accent);text-decoration:none;border-bottom:1px solid currentColor;padding-bottom:1px}
  .mode-dark .p{background:var(--bg)}
  @media (max-width:420px){.v5-foot{font-size:10px;letter-spacing:.06em}.v5-top{letter-spacing:.1em}}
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
  const photoHtml = photo && school.material.photo
    ? `<div class="v5-photo" aria-hidden="true"><img src="${esc(photo)}" alt=""></div>`
    : '';
  const css = baseCss(c) + (COMP_DEFS[composition]?.css || '') + art.css + materialCss(c);
  const desc = `${school.zh} / ${school.movement} / ${content.date} / ${content.weatherLine}`;

  return `<!DOCTYPE html>
<html lang="zh-CN" data-engine="${V5_VERSION}" data-style="${esc(styleId)}" data-school="${esc(school.id)}" data-layout="${esc(layout)}" data-composition="${esc(composition)}" data-motif="${esc(motif)}" data-art="${esc(art.kind)}" data-palette="${esc(pal.id)}" data-treatment="${esc(art.kind)}" data-viz="${esc(art.kind)}" data-slot="${esc(ctx.slot || 1)}" data-weather-source="${esc(sig.source)}" data-title-px="${t.size}" data-note-px="11" data-score="pending">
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
${photoHtml}
<div class="v5-art" aria-hidden="true">${art.svg}</div>
<div class="v5-grid" aria-hidden="true"></div>
${built.html}
</main>
</body>
</html>`;
}

/* ------------------------------------------------------------------ *
 * 7. 结构检查与评分
 * ------------------------------------------------------------------ */

const FORBIDDEN_PATTERN_RE = /repeating-(?:linear|radial)-gradient/i;
const REQUIRED_MARKERS = [
  /data-engine="5\.0\.1"/,
  /class="title"/,
  /class="v5-foot"/,
  /class="kicker"/,
  /class="note"/,
  /data-art="/,
];

export function analyzeCandidate(c) {
  const html = c.html;
  const required = REQUIRED_MARKERS.map((re) => re.test(html));
  const forbidden = FORBIDDEN_PATTERN_RE.test(html) && !/BARCODE-ALLOW/.test(html);
  const titlePx = Number((html.match(/data-title-px="(\d+)"/) || [])[1] || 0);
  const notePx = Number((html.match(/data-note-px="(\d+)"/) || [])[1] || 11);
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
  const fieldsOk = Boolean(c.content
    && c.content.date && c.content.title && c.content.weatherLine
    && c.content.note && c.content.node && c.content.sub && c.content.foot);
  const graphicOk = Boolean(c.art
    && c.art.kind
    && /<svg/i.test(String(c.art.svg || ''))
    && c.art.params && typeof c.art.params === 'object'
    && Object.values(c.art.params).every((v) => v !== null && v !== '' && Number.isFinite(Number(v)))
    && Number.isFinite(Number(c.art.coverage)));

  const hard = [];
  if (!required.every(Boolean)) hard.push('missing-required');
  if (forbidden) hard.push('forbidden-pattern');
  if (!titleOk) hard.push('title-size');
  if (!noteOk) hard.push('note-size');
  if (contrast < 4.5) hard.push('contrast');
  if (accentArea > 0.12) hard.push('accent-area');
  if (overlap) hard.push('text-overlap');
  if (overflow) hard.push('overflow');
  if (missing.length) hard.push('missing-resource');
  if (!sizeOk) hard.push('html-size');
  if (!titleComplete) hard.push('title-incomplete');
  if (!textBoundary) hard.push('unsafe-boundary');
  if (!fieldsOk) hard.push('missing-fields');
  if (!graphicOk) hard.push('graphic-params');

  return {
    required,
    forbidden,
    titlePx,
    notePx,
    noteOk,
    resources,
    missing,
    contrast,
    accentArea,
    overlap,
    overflow,
    sizeOk,
    titleComplete,
    textBoundary,
    fieldsOk,
    graphicOk,
    hard,
    htmlBytes: html.length,
    whitespace: c.built.whitespace,
    density: c.built.density,
    balance: c.built.balance,
    gridSnap: c.built.gridSnap,
    overlapCount: c.built.overlapCount,
  };
}

function historyContext(entries, dateStr) {
  const past = (entries || [])
    .filter((e) => e && e.date && e.date < dateStr)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return {
    last14: past.slice(0, 14).map((e) => ({
      date: e.date,
      school: (e.design && e.design.school) || null,
      composition: (e.design && e.design.composition) || e.layout,
      artKind: (e.design && e.design.artKind) || e.motif,
      palette: (e.design && e.design.palette) || e.palette,
    })),
  };
}

function scoreCandidate(c, used, history) {
  const r = c.report;
  const s = c.school;
  const targetWs = s.color.whitespace;
  const wsScore = clamp(100 - Math.abs((r.whitespace ?? targetWs) - targetWs) * 180, 0, 100);
  const gridScore = (r.gridSnap ?? 0.5) * 100;
  const balScore = clamp(100 - Math.abs((r.balance ?? s.color.balance) - s.color.balance) * 140, 0, 100);
  const safeScore = r.textBoundary ? 100 : 0;
  const compScore = clamp(0.32 * wsScore + 0.2 * gridScore + 0.3 * balScore + 0.18 * safeScore - r.overlapCount * 10, 0, 100);

  const sizeScore = clamp((c.typography.size - 80) / 120 * 100, 0, 100);
  const lineWidths = c.typography.lines.map((l) => Math.min(1, measureLine(l, c.typography.size, c.typography.family) / c.typography.boxW));
  const fillScore = (lineWidths.reduce((a, b) => a + b, 0) / Math.max(1, lineWidths.length)) * 100;
  const lineCountScore = c.typography.lines.length <= 1 ? 100 : c.typography.lines.length === 2 ? 92 : 70;
  const hierarchyScore = (r.notePx === 11 && r.titlePx >= 80 && r.titleComplete) ? 100 : 60;
  const typeScore = clamp(0.26 * sizeScore + 0.26 * fillScore + 0.18 * lineCountScore + 0.2 * hierarchyScore + 0.1 * (r.titleComplete ? 100 : 0), 0, 100);

  const contrastScore = clamp((r.contrast - 4.5) / (12 - 4.5) * 100, 0, 100);
  const accentScore = r.accentArea <= 0.12 ? clamp(100 - (r.accentArea / 0.12) * 25, 0, 100) : 0;
  const accentCount = (c.palette.accentBudget ? 1 : 0)
    + ((c.art.accentArea || 0) > 0 ? 1 : 0)
    + ((c.built.accentArea || 0) > 0 ? 1 : 0);
  const countScore = accentCount <= 3 ? 100 : 0;
  const shiftScore = c.palette.variant === 'weather' ? 100 : c.palette.variant === 'mono' ? 75 : 82;
  const colorScore = clamp(0.35 * contrastScore + 0.25 * accentScore + 0.2 * countScore + 0.2 * shiftScore, 0, 100);

  const compMatch = s.compositions.includes(c.composition) ? 100 : 50;
  const artMatch = s.artKinds.includes(c.art.kind) ? 100 : 50;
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

  const dataScore = c.sig.hasData ? 100 : 35;
  const mapScore = Object.values(c.art.mapping || {}).filter(Boolean).length / 4 * 100;
  const termScore = c.sig.term ? 100 : 70;
  const weatherScore = 0.4 * dataScore + 0.45 * mapScore + 0.15 * termScore;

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
    r.graphicOk,
  ];
  const completeScore = checked.filter(Boolean).length / checked.length * 100;

  const total = 0.25 * compScore
    + 0.2 * typeScore
    + 0.15 * colorScore
    + 0.15 * schoolScore
    + 0.1 * historyScore
    + 0.1 * weatherScore
    + 0.05 * completeScore;

  return {
    total: round1(total),
    composition: round1(compScore),
    typography: round1(typeScore),
    color: round1(colorScore),
    school: round1(schoolScore),
    history: round1(historyScore),
    weather: round1(weatherScore),
    completeness: round1(completeScore),
  };
}

function hardRejects(c, used, history) {
  const reasons = [...c.report.hard];
  if (used.compositions.has(c.composition)) reasons.push('same-day-composition');
  if (used.arts.has(c.art.kind)) reasons.push('same-day-art');
  if (used.palettes.has(c.palette.id)) reasons.push('same-day-palette');
  const yesterday = history.last14[0];
  if (yesterday && yesterday.school === c.school.id
    && yesterday.composition === c.composition
    && yesterday.artKind === c.art.kind) {
    reasons.push('yesterday-combo');
  }
  return [...new Set(reasons)];
}

/* ------------------------------------------------------------------ *
 * 8. 候选生成与择优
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

function buildCandidate({ ctx, school, sig, variant, used, dateKey, history, force = null }) {
  const picked = pickOptions(school, variant, used);
  const compId = (force && force.comp) || picked.comp;
  const artKind = (force && force.art) || picked.art;
  const palVariant = (force && force.palVariant) || picked.palVariant;
  const pal = weatherPalette(school, sig, palVariant);
  const content = buildContent(ctx, school, sig);
  const typo = prepareTypography(school, compId, content.title, variant);
  const art = buildArt(artKind, sig, pal, `${dateKey}:${school.id}:${variant}:${artKind}`);
  const built = COMP_DEFS[compId].build({ content, typo, art, school, pal, ctx });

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
    html: '',
    report: null,
    score: null,
    design: null,
  };

  c.html = renderV5(ctx, c);
  c.report = analyzeCandidate(c);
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
  };

  const candidates = [];
  const rejected = [];
  const limit = Math.max(1, Math.min(4, count, maxCandidates));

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
      });
      const hard = hardRejects(c, usedSets, history);
      if (hard.length) {
        c.hard = hard;
        rejected.push(c);
      } else {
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
