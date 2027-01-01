#!/usr/bin/env node
/**
 * HJ-POSTER · EVOLUTION ENGINE
 * ---------------------------------------------------------------
 * 设计演化系统：每天从 styles.json 抽取 3 种不同流派，强制更换版式结构，
 * 生成 3 张全新的自包含海报写入 archive/poster_YYYYMMDD[-2|-3].html。
 *
 * 铁律：
 *  1. 绝不覆盖旧作（同名文件存在则跳过）。
 *  2. 最近 14 天用过的流派不再抽；最近 3 天的版式结构不再用。
 *  3. 双轨制质量系统：
 *     · 底线轨 evolution_rules.md —— 三条底线：
 *         严禁元素严重重叠 / 溢出；高饱和主色 ≤ 3 种；字号锁 80–200px（防超大文字破版）；
 *         留白仍不设下限。
 *     · 创新轨 PIONEER_PROMPT —— 每日强制注入先锋微排版提示词，
 *         在流派基础上故意倾斜 / 错位 / 极窄边框，展现前瞻性。
 *
 * 用法: node scripts/generate_daily.mjs [--date=YYYY-MM-DD] [--dry] [--preview=path]
 *       node scripts/generate_daily.mjs --simulate-week [--date=YYYY-MM-DD]  # 内存7天去重模拟，不写文件
 *       node scripts/generate_daily.mjs --suffix=自定义后缀   # 保留单张补档能力
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, renameSync, unlinkSync, writeSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHEEL, SEASONS } from './season.mjs';
import { planV5Slot, posterSeedFor, V5_VERSION } from './v5/engine.mjs';
import { isChristmasDate, christmasPlans } from './v5/christmas.mjs';
import { materialPlan } from './v5/materials.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARCDIR = join(ROOT, 'archive');
/* V5.2.1 固定城市：每日海报只取长沙真实天气，不做 IP 定位 */
const CITY = { id: 'changsha', zh: '长沙', en: 'CHANGSHA', lat: 28.1941, lon: 112.9823, tz: 'Asia/Shanghai' };
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const DRY = process.argv.includes('--dry');

/* 仿真 JSON 同步写完整 UTF-8 缓冲；非 ASCII 转义，PowerShell 重定向也不会空输出。 */
function writeSimulationJson(report) {
  const asciiJson = JSON.stringify(report, null, 2).replace(/[^\x00-\x7F]/g, (ch) => (
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`
  ));
  const data = Buffer.from(`${asciiJson}\n`, 'utf8');
  let offset = 0;
  while (offset < data.length) {
    let written = 0;
    try {
      written = writeSync(1, data, offset, data.length - offset);
    } catch (err) {
      if (err && (err.code === 'EAGAIN' || err.code === 'EINTR')) continue;
      throw err;
    }
    if (!(written > 0)) throw new Error('stdout write returned 0 bytes');
    offset += written;
  }
}

function reportSimulationError(err) {
  const text = `[simulate-week] ${err && err.stack ? err.stack : String(err)}\n`;
  try {
    writeSync(2, Buffer.from(text, 'utf8'));
  } catch (writeErr) { /* 没有 stderr 时仍用非零退出码报告失败 */ }
}

const MAP = JSON.parse(readFileSync(join(ROOT, 'styles.json'), 'utf8'));
const SELF_CONSTRAINT = MAP.selfConstraint;

/* 固定公历节日白名单：只按 MM-DD 匹配，不做任何农历推算 */
const festivals = {
  "01-01": { name: "元旦", class: "festival-newyear" },
  "05-01": { name: "劳动节", class: "festival-labor" },
  "10-01": { name: "国庆节", class: "festival-national" },
  "12-24": { name: "平安夜", class: "festival-eve" },
  "12-25": { name: "圣诞节", class: "festival-christmas" }
};
/* 「大雪」不再写死 12-07，按当年真实交节日期判定 */
function festivalFor(dateStr) {
  const hit = festivals[dateStr.slice(5)];
  if (hit) return hit;
  const y = Number(dateStr.slice(0, 4));
  const t = termsOfYear(y).find(x => x.name === '大雪');
  return t && t.date === dateStr ? { name: '大雪', class: 'festival-snow' } : null;
}

/* ------------------------------------------------------------------
 * 设计知识库（工作区根目录）
 *  - design_rules.md   强制排版法则 + 机器可读参数块
 *  - master_styles.json 高阶流派图谱（同 id 覆盖 styles.json）
 * 生成前必须读取；缺失时退回内置默认值并在终端警告。
 * ------------------------------------------------------------------ */
const WS = join(ROOT, '..');
function readFirst(cands) {
  for (const f of cands) if (existsSync(f)) return { path: f, text: readFileSync(f, 'utf8') };
  return null;
}
const RULES_DEFAULT = {
  titleMinPx: 80, noteMinPx: 10, noteMaxPx: 12, notePx: 11,
  whitespaceMin: 0.30, accentMax: 1, gridColumns: 12, gridBaselinePx: 48,
  gridLinePx: 1, gridOpacity: 0.07, edgeClearancePx: 48, accentAreaMax: 0.12,
  /* 字号上限：仅 constrainTypeScale 开启时生效，防止生成式超大标题撑破版面 */
  titleMaxPx: 200,
};
const rulesDoc = readFirst([join(ROOT, 'design_rules.md'), join(WS, 'design_rules.md')]);
let RULES = { ...RULES_DEFAULT };
if (rulesDoc) {
  const m = rulesDoc.text.match(/```json\s*([\s\S]*?)```/);
  if (m) {
    try { RULES = { ...RULES, ...JSON.parse(m[1]) }; }
    catch (e) { console.error(`[warn] design_rules.md 参数块解析失败：${e.message}`); }
  }
} else {
  console.error('[warn] design_rules.md 未找到 — 使用内置设计法则默认值');
}

/* ==================================================================
 * 双轨制质量系统（底线 + 创新）
 *  底线轨 evolution_rules.md：只保两条底线——
 *    ① 严禁元素严重重叠 / 溢出画布；② 高饱和主色 ≤ 3 种。
 *    并显式声明不限制留白与字号比例（放开给流派与微排版）。
 *  创新轨 PIONEER_PROMPT：每日强制注入先锋微排版提示词。
 * ================================================================== */
const evoDoc = readFirst([join(ROOT, 'evolution_rules.md'), join(WS, 'evolution_rules.md')]);
const BOTTOMLINE = {
  forbidOverlapOverflow: true,
  maxSaturatedColors: 3,
  constrainWhitespace: false,
  constrainTypeScale: true,
};
if (evoDoc) {
  const em = evoDoc.text.match(/```json\s*([\s\S]*?)```/);
  if (em) {
    try { Object.assign(BOTTOMLINE, JSON.parse(em[1])); }
    catch (e) { console.error(`[warn] evolution_rules.md 参数块解析失败：${e.message}`); }
  }
} else {
  console.error('[warn] evolution_rules.md 未找到 — 使用内置底线规则');
}
const PIONEER_PROMPT = '请在流派基础上，加入极具破坏感或先锋性的微排版（如故意倾斜、错位、极窄边框），展现前瞻性';
/* 最高禁令（2026-12-08）：任何“纯线条 / 大面积斜纹”构图一律作废。
   生成器在写入前做二次校验，命中 repeating-linear/radial-gradient 直接抛错，
   从源头保证新产物只使用点阵、实心块面与 2–3 枚微型组件。 */
const LINE_BAN = '最高禁令：严禁纯线条图案与大面积斜纹；禁用任何由细线重复构成的底纹，只允许点阵、实心块面、微型 UI 组件（每张随机 2–3 枚）。唯一豁免：DATA 模块的条形码组件（不等宽条纹渐变，需用 BARCODE-ALLOW 标记包裹，见 V3 视觉引擎）。';
const FORBIDDEN_PATTERN_RE = /repeating-(?:linear|radial)-gradient/i;
const BARCODE_ALLOW_RE = /\/\* BARCODE-ALLOW:START \*\/[\s\S]*?\/\* BARCODE-ALLOW:END \*\//g;
function assertNoLinePatterns(html, where) {
  /* 条形码是 V3 数据组件中被批准的唯一条纹用法：先剥离标记段再校验，
     其余任何 repeating-linear/radial-gradient（线条、斜纹底纹）依旧拦截。 */
  const body = String(html || '').replace(BARCODE_ALLOW_RE, '/* BARCODE-APPROVED */');
  if (FORBIDDEN_PATTERN_RE.test(body)) {
    throw new Error(`[NO-LINE-RULE] ${where || 'poster'} 命中禁用线条/斜纹底纹，已阻止写入`);
  }
  return html;
}
/* 日更“提示词”：最高禁令 + 原有自约束 + 先锋微排版强制项（嵌入产物注释与 manifest） */
const PROMPT = `${LINE_BAN}｜${SELF_CONSTRAINT}｜${PIONEER_PROMPT}`;
const masterDoc = readFirst([join(ROOT, 'master_styles.json'), join(WS, 'master_styles.json')]);
let MASTER_STYLES = [];
if (masterDoc) {
  try {
    const parsed = JSON.parse(masterDoc.text);
    MASTER_STYLES = Array.isArray(parsed) ? parsed : (parsed.styles || []);
  } catch (e) { console.error(`[warn] master_styles.json 解析失败：${e.message}`); }
} else {
  console.error('[warn] master_styles.json 未找到 — 仅使用 styles.json');
}
const STYLES = [
  ...MAP.styles.filter(s => !MASTER_STYLES.some(m => m.id === s.id)),
  ...MASTER_STYLES,
];

/* ---------------------------- 模块调度 ----------------------------
 * V3：八个视觉模块按档案顺序轮换（WEATHER → SPATIAL → IP → UI →
 * TYPOGRAPHY → COLLAGE → GLITCH → DATA），种子算法与避开最近 2 天的
 * 规则保持不变，只是轮换池从 4 个扩到 8 个。
 * 当天已存在的同名模块不重复生成（绝不覆盖旧作）。
 * ---------------------------------------------------------------- */
const MODULES = {
  WEATHER: { id: 'WEATHER', zh: '天气海报', en: 'WEATHER', accent: '#B9FF3C' },
  SPATIAL: { id: 'SPATIAL', zh: '空间展板', en: 'SPATIAL', accent: '#FFD60A' },
  IP: { id: 'IP', zh: '角色概念', en: 'IP', accent: '#FF3B30' },
  UI: { id: 'UI', zh: '界面概念', en: 'UI', accent: '#00E5FF' },
  TYPOGRAPHY: { id: 'TYPOGRAPHY', zh: '纯文字排版', en: 'TYPOGRAPHY', accent: '#CCFF00' },
  COLLAGE: { id: 'COLLAGE', zh: '波普拼贴', en: 'COLLAGE', accent: '#FF3B30' },
  GLITCH: { id: 'GLITCH', zh: '故障艺术', en: 'GLITCH', accent: '#00E5FF' },
  DATA: { id: 'DATA', zh: '数据可视化', en: 'DATA', accent: '#38BDF8' },
};
const MODULE_ORDER = ['WEATHER', 'SPATIAL', 'IP', 'UI', 'TYPOGRAPHY', 'COLLAGE', 'GLITCH', 'DATA'];
/* 这两个模块按设计不铺满幅底图：TYPOGRAPHY 纯文字、DATA 纯数据，抓图只会留下无人引用的孤儿资源 */
const NO_PHOTO_MODULES = new Set(['TYPOGRAPHY', 'DATA']);
function moduleFor(entries, dateStr) {
  const forced = (arg('module') || '').toUpperCase();
  if (forced && MODULES[forced]) return forced;
  // 随机分配模块：按日期播种（同日重跑结果一致），并避开最近 2 天用过的模块，
  // 保证八个模块（覆盖 typo/spatial/ipui 三个分类）持续被填充。
  const past = entries.filter(e => e.date < dateStr).sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = new Set(past.slice(0, 2).map(e => e.module));
  const pool = MODULE_ORDER.filter(m => !recent.has(m));
  const rng = mulberry32(hashSeed(`${dateStr}|HJ-MOD-1`));
  return (pool.length ? pool : MODULE_ORDER)[Math.floor(rng() * (pool.length || MODULE_ORDER.length))];
}

/* ---------------------------- 日期 / 节日 ---------------------------- */

const WMO = {
  0: ['晴', 'CLEAR'], 1: ['大部晴朗', 'MAINLY CLEAR'], 2: ['局部多云', 'PARTLY CLOUDY'],
  3: ['阴', 'OVERCAST'], 45: ['雾', 'FOG'], 48: ['雾凇', 'RIME FOG'],
  51: ['小毛毛雨', 'LIGHT DRIZZLE'], 53: ['毛毛雨', 'DRIZZLE'], 55: ['浓毛毛雨', 'DENSE DRIZZLE'],
  61: ['小雨', 'LIGHT RAIN'], 63: ['中雨', 'RAIN'], 65: ['大雨', 'HEAVY RAIN'],
  71: ['小雪', 'LIGHT SNOW'], 73: ['中雪', 'SNOW'], 75: ['大雪', 'HEAVY SNOW'],
  80: ['阵雨', 'RAIN SHOWERS'], 81: ['强阵雨', 'HEAVY SHOWERS'], 82: ['暴雨', 'VIOLENT SHOWERS'],
  95: ['雷暴', 'THUNDERSTORM'], 96: ['雷暴伴冰雹', 'THUNDERSTORM HAIL'],
};

/* WMO → 环境层类名（clear / cloudy / rain / storm） */
const WX_CLASS = code => (
  code == null ? 'clear'
    : code >= 95 ? 'storm'
      : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? 'rain'
        : code === 0 || code === 1 ? 'clear'
          : 'cloudy'
);

/* ---------------------------- 节气 / 农历 ----------------------------
 * 旧的固定日期表在跨年、闰月和农历节日上必然出错：
 *  - 节气用太阳视黄经实时求解（精度 ~0.01°，足够定到日）；
 *  - 农历节日用运行时内置的中国农历（Intl chinese calendar）推算；
 *  - 除夕按「次日为正月初一」判定，不写死腊月廿九/三十。
 * ------------------------------------------------------------------ */
const RAD = Math.PI / 180;
const TERM_DEGS = [
  ['小寒', 285], ['大寒', 300], ['立春', 315], ['雨水', 330],
  ['惊蛰', 345], ['春分', 0], ['清明', 15], ['谷雨', 30],
  ['立夏', 45], ['小满', 60], ['芒种', 75], ['夏至', 90],
  ['小暑', 105], ['大暑', 120], ['立秋', 135], ['处暑', 150],
  ['白露', 165], ['秋分', 180], ['寒露', 195], ['霜降', 210],
  ['立冬', 225], ['小雪', 240], ['大雪', 255], ['冬至', 270],
];

const termCache = new Map();
function solarLongitude(jd) {
  const T = (jd - 2451545) / 36525;
  const L0 = 280.46646 + T * (36000.76983 + T * 0.0003032);
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * RAD;
  const C = Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(2 * M) * (0.019993 - 0.000101 * T)
    + Math.sin(3 * M) * 0.000289;
  const omega = (125.04 - 1934.136 * T) * RAD;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega);
  return ((lambda % 360) + 360) % 360;
}
function termJD(year, targetDeg) {
  const norm = x => ((x % 360) + 360) % 360;
  const diffAt = jd => norm(solarLongitude(jd) - targetDeg);
  const start = Date.UTC(year, 0, 1) / 86400000 + 2440587.5;
  let prev = diffAt(start), prevJD = start;
  for (let jd = start + 1; jd <= start + 370; jd += 1) {
    const cur = diffAt(jd);
    if (prev > 300 && cur < 60) {
      let lo = prevJD, hi = jd;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (diffAt(mid) > 300) lo = mid; else hi = mid;
      }
      return hi;
    }
    prev = cur; prevJD = jd;
  }
  return null;
}
function termsOfYear(year) {
  if (!termCache.has(year)) {
    termCache.set(year, TERM_DEGS.map(([name, deg]) => {
      const jd = termJD(year, deg);
      if (jd == null) return null;
      const d = new Date((jd - 2440587.5) * 86400000 + 8 * 3600000);
      return {
        name,
        date: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
      };
    }).filter(Boolean));
  }
  return termCache.get(year);
}

const lunarFmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
  timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric',
});
function lunarOf(dateStr) {
  const dt = new Date(`${dateStr}T12:00:00+08:00`);
  if (Number.isNaN(dt.getTime())) return null;
  const parts = lunarFmt.formatToParts(dt);
  const monthRaw = (parts.find(p => p.type === 'month') || {}).value || '';
  const day = parseInt((parts.find(p => p.type === 'day') || {}).value, 10);
  if (!monthRaw || !day) return null;
  return { month: monthRaw.replace(/^闰/, ''), leap: /^闰/.test(monthRaw), day };
}
function shiftDate(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

const SOLAR_HOLIDAYS = {
  '01-01': '元旦', '05-01': '劳动节', '10-01': '国庆',
  '12-13': '国家公祭日', '12-25': '圣诞', '12-31': '跨年夜',
};
/* 公历 + 农历节日统一入口；返回中文节日名或 null */
function holidayFor(dateStr) {
  const md = dateStr.slice(5);
  if (SOLAR_HOLIDAYS[md]) return SOLAR_HOLIDAYS[md];
  const y = Number(dateStr.slice(0, 4));
  const qingming = termsOfYear(y).find(t => t.name === '清明');
  if (qingming && qingming.date === dateStr) return '清明';
  const L = lunarOf(dateStr);
  if (!L || L.leap) return null;
  const next = lunarOf(shiftDate(dateStr, 1));
  if (L.month === '腊月' && next && next.month === '正月' && next.day === 1) return '除夕';
  if (L.month === '正月' && L.day === 1) return '春节';
  if (L.month === '正月' && L.day === 15) return '元宵';
  if (L.month === '五月' && L.day === 5) return '端午';
  if (L.month === '八月' && L.day === 15) return '中秋';
  if (L.month === '九月' && L.day === 9) return '重阳';
  return null;
}

const MONTH_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY',
  'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const WEEK_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEK_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const pad2 = n => String(n).padStart(2, '0');
const pad3 = n => String(n).padStart(3, '0');

// Never use the --date override as evidence of the real local date.
function todayCN() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function nearestTerm(y, m, d) {
  const dateStr = `${y}-${pad2(m)}-${pad2(d)}`;
  const base = Date.UTC(y, m - 1, d);
  let best = null;
  /* 跨年边界：12 月下旬会命中次年的「小寒」，1 月初会命中上一年的「冬至」 */
  for (const yy of [y - 1, y, y + 1]) {
    for (const t of termsOfYear(yy)) {
      const diff = Math.round((Date.parse(`${t.date}T00:00:00Z`) - base) / 86400000);
      if (Math.abs(diff) <= 3 && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { name: t.name, diff };
    }
  }
  return best;
}

// T−n = 距节点还有 n 天；T+n = 节点已过 n 天
function termLabel(t) {
  const n = Math.abs(t.diff);
  return `${t.name} T${t.diff > 0 ? '−' + n : t.diff < 0 ? '+' + n : '±0'}`;
}

async function weatherOnce() {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${CITY.lat}&longitude=${CITY.lon}`
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,precipitation,cloud_cover'
    + '&daily=temperature_2m_max,temperature_2m_min'
    + '&timezone=Asia%2FShanghai&forecast_days=1';
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
  const j = await res.json();
  const c = j.current, d = j.daily;
  if (![c.temperature_2m, c.relative_humidity_2m, c.wind_speed_10m,
    c.apparent_temperature, d.temperature_2m_max[0], d.temperature_2m_min[0]].every(Number.isFinite)) {
    throw new Error('incomplete Open-Meteo observation');
  }
  return {
    observation: c.time, forecastDate: d.time?.[0],
    temp: Math.round(c.temperature_2m * 10) / 10,
    feels: Math.round(c.apparent_temperature * 10) / 10,
    hum: c.relative_humidity_2m,
    wind: Math.round(c.wind_speed_10m),
    windDeg: c.wind_direction_10m ?? null,
    precip: c.precipitation ?? null,
    cloudCover: c.cloud_cover ?? null,
    code: c.weather_code,
    max: Math.round(d.temperature_2m_max[0] * 10) / 10,
    min: Math.round(d.temperature_2m_min[0] * 10) / 10,
  };
}

/* Open-Meteo 偶发超时 / 5xx：正式生成前做 3 次短退避重试，避免一次抖动就把当天任务打空。 */
async function weather() {
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const w = await weatherOnce();
      const obsDay = String(w.observation || '').slice(0, 10);
      if (!obsDay || w.forecastDate !== obsDay) {
        throw new Error(`Open-Meteo date mismatch: observation ${w.observation} / forecast ${w.forecastDate}`);
      }
      return w;
    } catch (err) {
      lastErr = err;
      console.error(`[warn] weather attempt ${attempt}/3 failed: ${err && err.message ? err.message : err}`);
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 2000));
    }
  }
  throw lastErr || new Error('weather unavailable');
}

/* ---------------------------- 版式结构 ---------------------------- */
/* 每个版式都是独立的 CSS 布局骨架：class 前缀唯一，互不复用。         */

const LAYOUTS = {
  wall: {
    cls: 'wall',
    css: `
.p.l-wall{display:flex;flex-direction:column;justify-content:space-between;gap:12px}
.l-wall .ghost{position:absolute;right:8px;top:3%;font-family:var(--display);font-weight:var(--fw);font-size:250px;line-height:.76;letter-spacing:-.07em;color:var(--ink);opacity:.07;pointer-events:none;z-index:1}
.l-wall .mid{position:relative;z-index:3;margin-top:auto}
.l-wall .title{font-size:min(var(--ts),9.2cqw);line-height:.86}
.l-wall .foot{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:var(--bw) solid var(--ink);padding-top:9px}
`,
    html: c => `<div class="top"><span class="kicker">${c.kicker}</span><span class="tag">${c.date}</span></div>
<span class="ghost">${c.day}</span>
<div class="mid"><h1 class="title">${c.title}</h1><p class="sub">${c.sub}</p></div>
<div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div>`,
  },

  split: {
    cls: 'split',
    css: `
.p.l-split{display:flex;flex-direction:column;gap:14px}
.l-split .cols{display:grid;grid-template-columns:1.34fr .66fr;gap:13px;flex:1;min-height:0;align-items:start;border-top:var(--bw) solid var(--ink);padding-top:13px}
.l-split .a{display:flex;flex-direction:column;min-height:0}
.l-split .a .title{font-size:min(calc(var(--ts)*.88),8.2cqw);line-height:.9;margin-bottom:10px}
.l-split .b{border-left:1px solid var(--mute);padding-left:12px;display:flex;flex-direction:column;gap:10px}
.l-split dl{display:flex;flex-direction:column;gap:9px}
.l-split dt{font-family:var(--mono);font-size:8px;letter-spacing:.18em;color:var(--mute);text-transform:uppercase}
.l-split dd{font-family:var(--mono);font-size:10.5px;letter-spacing:.05em;line-height:1.35}
.l-split .foot{display:flex;justify-content:space-between;border-top:1px solid var(--ink);padding-top:8px}
`,
    html: c => `<div class="top"><span class="kicker">${c.kicker}</span><span class="tag">${c.motif.toUpperCase()}</span></div>
<div class="cols">
  <div class="a"><h1 class="title">${c.title}</h1><p class="sub">${c.sub}</p><p class="note" style="margin-top:12px">${c.note}</p></div>
  <div class="b">
    <dl>
      <div><dt>DATE</dt><dd>${c.date}</dd></div>
      <div><dt>NODE</dt><dd>${c.node}</dd></div>
      <div><dt>LOCALE</dt><dd>长沙 / CHANGSHA</dd></div>
      <div><dt>STRUCTURE</dt><dd>${c.layout.toUpperCase()}</dd></div>
      <div><dt>NO.</dt><dd>${c.idx}</dd></div>
    </dl>
    <span class="rule" style="height:1px;background:var(--mute);display:block"></span>
    <p class="sub">${c.weather}</p>
  </div>
</div>
<div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div>`,
  },

  center: {
    cls: 'center',
    css: `
.p.l-center{display:flex;flex-direction:column;align-items:center;text-align:center;justify-content:space-between}
.l-center .mid{display:flex;flex-direction:column;align-items:center;gap:14px;margin:auto 0;width:100%}
.l-center .title{font-size:min(var(--ts),8.8cqw);line-height:.92}
.l-center .rule{width:62%;height:var(--bw);background:var(--accent);display:block}
.l-center .foot{width:100%;display:flex;justify-content:space-between;border-top:1px solid var(--ink);padding-top:8px}
`,
    html: c => `<div class="top" style="width:100%;display:flex;justify-content:space-between"><span class="kicker">${c.kicker}</span><span class="tag">${c.date}</span></div>
<div class="mid"><h1 class="title">${c.title}</h1><span class="rule"></span><p class="sub">${c.sub}</p><p class="note" style="max-width:34ch">${c.note}</p></div>
<div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div>`,
  },

  diagonal: {
    cls: 'diag',
    css: `
.p.l-diag{display:flex;flex-direction:column;justify-content:space-between;gap:12px}
.l-diag .title{position:relative;font-size:min(calc(var(--ts)*1.16),10.4cqw);line-height:.78;transform:rotate(-14deg);white-space:nowrap;margin:0 0 0 -14%;z-index:3}
.l-diag .bottom{display:flex;flex-direction:column;gap:10px}
.l-diag .foot{display:flex;justify-content:space-between;border-top:var(--bw) solid var(--ink);padding-top:8px}
`,
    html: c => `<div class="top"><span class="kicker">${c.kicker}</span><span class="tag">${c.date}</span></div>
<h1 class="title">${c.title}</h1>
<div class="bottom"><p class="sub">${c.sub}</p><p class="note">${c.note}</p>
<div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div></div>`,
  },

  tiles: {
    cls: 'tiles',
    css: `
.p.l-tiles{display:flex;flex-direction:column;gap:11px}
.l-tiles .cells{display:grid;grid-template-columns:1fr 1fr;border:var(--bw) solid var(--ink);flex:1;min-height:0}
.l-tiles .cell{border-right:1px solid var(--ink);border-bottom:1px solid var(--ink);padding:10px 11px;display:flex;flex-direction:column;gap:6px;min-height:0;justify-content:flex-start}
.l-tiles .cell:nth-child(2n){border-right:none}
.l-tiles .cell.wide{grid-column:1 / -1}
.l-tiles .cell.hero{padding:14px 13px;justify-content:center}
.l-tiles .k{font-family:var(--mono);font-size:8px;letter-spacing:.2em;color:var(--mute);text-transform:uppercase}
.l-tiles .v{font-family:var(--mono);font-size:11.5px;letter-spacing:.04em;line-height:1.35}
.l-tiles .title{font-size:min(calc(var(--ts)*.8),7.6cqw);line-height:.92;margin:6px 0 0}
.l-tiles .foot{display:flex;justify-content:space-between;font-family:var(--mono);font-size:9px;letter-spacing:.16em;color:var(--mute)}
`,
    html: c => `<div class="top" style="display:flex;justify-content:space-between"><span class="kicker">${c.kicker}</span><span class="tag">${c.date}</span></div>
<div class="cells">
  <div class="cell wide hero"><span class="k">STYLE / ${c.style.zh}</span><h1 class="title">${c.title}</h1></div>
  <div class="cell"><span class="k">DATE</span><span class="v">${c.date}</span></div>
  <div class="cell"><span class="k">NO.</span><span class="v">${c.idx}</span></div>
  <div class="cell"><span class="k">NODE</span><span class="v">${c.node}</span></div>
  <div class="cell"><span class="k">LOCALE</span><span class="v">长沙 CHANGSHA</span></div>
  <div class="cell wide"><span class="k">WEATHER</span><span class="v">${c.weather}</span></div>
</div>
<div class="foot"><span>${c.foot}</span><span>${c.layout.toUpperCase()} / ${c.motif.toUpperCase()}</span></div>`,
  },

  frame: {
    cls: 'frame',
    css: `
.p.l-frame{padding:0}
.l-frame .frame{position:absolute;inset:15px;border:var(--bw) solid var(--ink);z-index:2}
.l-frame .inner{position:absolute;inset:9px;border:1px solid var(--ink);padding:20px;display:flex;flex-direction:column;gap:12px}
.l-frame .spacer{flex:1}
.l-frame .title{font-size:min(calc(var(--ts)*.9),8.4cqw);line-height:.9}
.l-frame .foot{display:flex;justify-content:space-between;border-top:1px solid var(--ink);padding-top:8px}
`,
    html: c => `<div class="frame"><div class="inner">
  <div class="top" style="display:flex;justify-content:space-between"><span class="kicker">${c.kicker}</span><span class="tag">${c.date}</span></div>
  <h1 class="title">${c.title}</h1>
  <p class="sub">${c.sub}</p>
  <div class="spacer"></div>
  <p class="note">${c.note}</p>
  <p class="sub">${c.weather}</p>
  <div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div>
</div></div>`,
  },

  baseline: {
    cls: 'base',
    css: `
.p.l-base{display:flex;flex-direction:column;justify-content:space-between}
.l-base .void{flex:1;display:flex;align-items:flex-start}
.l-base .title{font-size:min(calc(var(--ts)*.96),9cqw);line-height:.9}
.l-base .rule{display:block;height:var(--bw);background:var(--accent);width:72px;margin:14px 0}
.l-base .row{display:flex;justify-content:space-between;gap:14px;align-items:flex-start}
.l-base .foot{display:flex;justify-content:space-between;border-top:var(--bw) solid var(--ink);padding-top:8px;margin-top:14px}
`,
    html: c => `<div class="top"><span class="kicker">${c.kicker}</span></div>
<div class="void"><span class="kicker" style="color:var(--mute)">${c.style.zh} · ${c.style.era}</span></div>
<div>
  <h1 class="title">${c.title}</h1>
  <span class="rule"></span>
  <div class="row"><p class="sub" style="max-width:26ch">${c.note}</p><p class="sub" style="text-align:right">${c.date}<br>${c.node}<br>${c.weather}</p></div>
  <div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div>
</div>`,
  },

  collage: {
    cls: 'collage',
    css: `
.p.l-collage{display:block}
.l-collage .slab{position:absolute;padding:12px 14px;border:1px solid var(--ink);display:flex;flex-direction:column;gap:6px;z-index:2;border-radius:var(--r)}
.l-collage .s1{left:18px;top:20px;width:57%;transform:rotate(-4deg)}
.l-collage .s2{right:14px;top:30%;width:45%;transform:rotate(5deg)}
.l-collage .s3{left:24px;top:42%;width:84%;transform:rotate(-2.2deg);padding:16px}
.l-collage .s3 .title{font-size:min(calc(var(--ts)*.86),7.8cqw);line-height:.9}
.l-collage .s4{right:26px;bottom:24%;width:38%;transform:rotate(3.4deg);padding:9px 11px}
.l-collage .foot{position:absolute;left:24px;right:24px;bottom:18px;display:flex;justify-content:space-between;border-top:1px solid var(--ink);padding-top:8px;z-index:3}
`,
    html: c => `<div class="slab s1"><span class="kicker">${c.kicker}</span><b style="font-family:var(--display);font-weight:var(--fw);letter-spacing:var(--tr);font-size:18px;text-transform:var(--tt)">${c.date}</b><span class="sub" style="font-size:11px">${c.style.zh} · ${c.style.era}</span></div>
<div class="slab s2" style="background:var(--accent);color:var(--bg);border-color:var(--accent)"><span class="kicker" style="color:inherit">NODE</span><b style="font-family:var(--mono);font-size:12px;letter-spacing:.06em">${c.node}</b><span style="font-family:var(--mono);font-size:10px">${c.weather}</span></div>
<div class="slab s3"><h1 class="title">${c.title}</h1><p class="sub" style="font-size:11px">${c.note}</p></div>
<div class="slab s4"><span class="kicker">STRUCT / MOTIF</span><b style="font-family:var(--mono);font-size:10px">${c.layout.toUpperCase()} / ${c.motif.toUpperCase()}</b></div>
<div class="foot"><span>${c.foot}</span><a class="sp" href="${c.sponsor}" target="_blank" rel="noopener">❤ 赞助</a></div>`,
  },
};

/* 每日随机排版池：至少 4 种基础结构（居中 / 左图右字 / 全屏巨幅 / 极简网格），
   再混入墙报与画框，按日期种子抽取 —— 打破连续多天线条与图案重复。 */
const DAILY_LAYOUTS = ['center', 'split', 'collage', 'tiles', 'wall', 'frame'];
/* 每日固定产出 3 张：同一天内 style / layout / motif 三者都必须互异。 */
const DAILY_POSTER_COUNT = 3;
/* V5.4 · 每日三个 slot 固定三种构图方向：摄影主导 / 摄影拼贴 / 参数化计算艺术 */
const SLOT_DIRECTIONS = ['editorial', 'collage', 'computational'];
function directionForSlot(slot) {
  const i = Math.max(1, Number(slot) || 1) - 1;
  return SLOT_DIRECTIONS[i % SLOT_DIRECTIONS.length];
}
/* 每日母题池：只用静态几何纹理，排除旋转类装饰 */
const DAILY_MOTIFS = ['grain', 'scan', 'halftone', 'iso', 'ascii', 'blueprint', 'rings', 'dots', 'hairlines', 'perspective', 'blobs', 'riso'];

/* ---------------------------- 装饰母题 ----------------------------
 * 最高禁令：以下母题一律由“点阵 / 实心块面 / 柔和光斑”构成，
 * 不再使用 repeating-linear-gradient（旧版斜纹与线框已全部移除）。
 * 全部为纯 CSS / 内联 data-URI，不加载外部图片，离线可用。
 * ---------------------------------------------------------------- */

const MOTIFS = {
  grain: `.m-grain::before{content:"";position:absolute;inset:-30px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E");opacity:.18;mix-blend-mode:multiply}`,
  scan: `.m-scan::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,var(--ink) 0 .7px,transparent 1px);background-size:6px 4px;opacity:.13}`,
  halftone: `.m-halftone::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle at 50% 50%,var(--ink) 0 26%,transparent 27%);background-size:7px 7px;opacity:.16}`,
  matrix: `.m-matrix::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,rgba(51,255,102,.55) 0 1.1px,transparent 1.5px),radial-gradient(circle,rgba(51,255,102,.22) 0 .8px,transparent 1.2px);background-size:18px 18px,9px 9px;opacity:.5}`,
  perspective: `.m-perspective::before{content:"";position:absolute;left:-40%;right:-40%;bottom:-14%;height:74%;background-image:radial-gradient(circle,rgba(255,113,206,.55) 0 1px,transparent 1.4px),radial-gradient(circle,rgba(1,205,254,.4) 0 .9px,transparent 1.3px);background-size:34px 26px,22px 18px;transform:perspective(260px) rotateX(64deg);transform-origin:50% 100%;opacity:.55}`,
  blobs: `.m-blobs::before{content:"";position:absolute;inset:-10%;background:radial-gradient(closest-side at 22% 18%,var(--accent),transparent 72%),radial-gradient(closest-side at 82% 74%,var(--accent2),transparent 66%),radial-gradient(closest-side at 62% 34%,rgba(255,255,255,.22),transparent 60%);filter:blur(26px);opacity:.55}`,
  chrome: `.m-chrome::before{content:"";position:absolute;inset:0;background:linear-gradient(112deg,transparent 0 26%,rgba(255,255,255,.20) 40%,rgba(120,170,255,.16) 52%,transparent 68%),radial-gradient(closest-side at 70% 20%,rgba(255,255,255,.18),transparent 64%);opacity:.9}`,
  stars: `.m-stars::before{content:"";position:absolute;inset:0;background-image:radial-gradient(1.4px 1.4px at 18% 14%,#fff,transparent),radial-gradient(1.1px 1.1px at 62% 26%,#fff,transparent),radial-gradient(1.6px 1.6px at 82% 8%,#fff,transparent),radial-gradient(1px 1px at 34% 48%,#fff,transparent),radial-gradient(1.3px 1.3px at 74% 62%,#fff,transparent),radial-gradient(1px 1px at 12% 72%,#fff,transparent);opacity:.5}`,
  ascii: `.m-ascii::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,rgba(51,255,102,.5) 0 1px,transparent 1.3px);background-size:13px 11px;opacity:.42}`,
  iso: `.m-iso::before{content:"";position:absolute;inset:-20%;background-image:radial-gradient(circle,rgba(78,168,255,.45) 0 1.2px,transparent 1.6px);background-size:26px 26px;transform:skewY(-12deg);opacity:.55}`,
  opart: `.m-opart::before{content:"";position:absolute;inset:0;background-image:conic-gradient(var(--ink) 25%,transparent 0 50%,var(--ink) 0 75%,transparent 0);background-size:22px 22px;opacity:.12}`,
  deco: `.m-deco::before{content:"";position:absolute;left:50%;top:4%;width:420px;height:420px;margin-left:-210px;background:radial-gradient(circle at 50% 40%,var(--accent),transparent 62%);filter:blur(30px);opacity:.34}`,
  riso: `.m-riso::before{content:"";position:absolute;inset:0;background:radial-gradient(closest-side at 34% 30%,rgba(255,78,54,.5),transparent 70%),radial-gradient(closest-side at 66% 68%,rgba(46,107,255,.45),transparent 70%);mix-blend-mode:multiply;opacity:.7}`,
  caret: `.m-caret::after{content:"";position:absolute;right:24px;bottom:22px;width:9px;height:15px;background:var(--accent);opacity:.85}`,
  rings: `.m-rings::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,var(--accent) 0 1.4px,transparent 1.8px);background-size:22px 22px;opacity:.22}`,
  ticker: `.m-ticker::before{content:"";position:absolute;left:0;right:0;top:0;height:8px;background-image:linear-gradient(90deg,var(--ink) 0 7px,transparent 7px 14px);background-size:14px 8px;opacity:.35}`,
  blueprint: `.m-blueprint::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,rgba(120,180,255,.4) 0 1px,transparent 1.35px);background-size:22px 22px;opacity:.5}`,
  dots: `.m-dots::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,var(--ink) 0 1.2px,transparent 1.4px);background-size:16px 16px;opacity:.18}`,
  hairlines: `.m-hairlines::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,rgba(0,0,0,.22) 0 .9px,transparent 1.2px);background-size:5px 9px;opacity:.55}`,
  checker: `.m-checker::before{content:"";position:absolute;inset:0;background-image:conic-gradient(var(--ink) 25%,transparent 0 50%,var(--ink) 0 75%,transparent 0);background-size:28px 28px;opacity:.08}`,
};

/* ---------------------------- 选择：随机 + 强制创新 ---------------------------- */

const hashSeed = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ==================================================================
   摄影底图（强制 Unsplash）：每天按日期种子从 Unsplash 图池选一张，
   CDN 直链固定 w=800&q=60&fm=webp，自动下载到本地 assets/ 内联渲染。
   下载失败时回落到本地 Unsplash 图池或同源直链，绝不再生成纯色白板。
   ================================================================== */
const PHOTO_DIR = join(ROOT, 'assets');
let photoReferenceCache = null;

function photoSeedKey(seed) {
  return String(seed).replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

/* 历史仍引用的底图：manifest.photo + archive 的 HTML/JSON 内联引用。 */
function referencedPhotoAssets() {
  if (photoReferenceCache) return photoReferenceCache;
  const referenced = new Set();
  for (const e of (readManifest().entries || [])) {
    const rel = String(e.photo || '').replace(/^\.?\//, '');
    if (rel) referenced.add(rel);
  }
  const harvest = (text) => {
    for (const m of String(text || '').matchAll(/assets\/poster-photo-[A-Za-z0-9._-]+\.webp/g)) {
      referenced.add(m[0]);
    }
  };
  try {
    for (const f of readdirSync(ARCDIR)) {
      if (/\.(?:html?|json)$/i.test(f)) harvest(readFileSync(join(ARCDIR, f), 'utf8'));
    }
  } catch (e) { /* 没有归档时只依赖 manifest */ }
  photoReferenceCache = referenced;
  return referenced;
}

/* 只清理同一日期+海报ID+风格的旧生成器版本；无版本旧命名无法证明同 key，
   不删除。manifest/archive 仍引用或当前正在使用的文件不动。 */
function pruneStalePhotoCache(scope, keepName) {
  if (!scope || !scope.dateStr) return 0;
  const dateSlug = photoSeedKey(scope.dateStr);
  const posterSlug = photoSeedKey(scope.posterId || '');
  const styleSlug = photoSeedKey(scope.styleId || '');
  const basePrefix = posterSlug ? `${dateSlug}-${posterSlug}-` : '';
  const styleFamily = posterSlug && styleSlug ? `${basePrefix}${styleSlug}-` : '';
  const currentFamily = styleFamily ? `${styleFamily}${photoSeedKey(V5_VERSION)}-` : '';
  if (!currentFamily) return 0;
  const referenced = referencedPhotoAssets();
  let removed = 0;
  for (const f of readdirSync(PHOTO_DIR)) {
    if (f === keepName || !f.startsWith('poster-') || !f.endsWith('.webp')) continue;
    const keyMatch = f.match(/^poster-photo-\d+-[a-z0-9]+(?:-w\d+q\d+)?-(.+)\.webp$/i);
    if (!keyMatch) continue;
    const fullKey = keyMatch[1];
    const oldFamily = fullKey.startsWith(styleFamily) && !fullKey.startsWith(currentFamily);
    if (!oldFamily) continue;
    if (referenced.has(`assets/${f}`)) continue;
    try {
      unlinkSync(join(PHOTO_DIR, f));
      removed++;
    } catch (e) { /* 清理失败不影响当前底图 */ }
  }
  if (removed) console.log(`[CACHE] 清理旧底图缓存 ${removed} 个（${scope.dateStr} · ${scope.posterId || 'all'}）`);
  return removed;
}

/* 返回相对站点根的路径（如 assets/poster-xxx.jpg），失败时回落本地 Unsplash 图池 */
async function fetchPhoto(seed, opts = {}) {
  mkdirSync(PHOTO_DIR, { recursive: true });
  const key = photoSeedKey(seed);
  const w = Number(opts.w) || 800;
  const q = Number(opts.q) || 60;
  /* 强制底图：按日期种子从 Unsplash 授权图池选一张，走官方 CDN 直链拉取
     （默认 w=800&q=60&fm=webp；V5.1 素材层可传更小尺寸控制内联体积），
     下载到 assets/ 保证离线渲染稳定。 */
  const pool = photoPool();
  const base = pool.length
    ? pool[hashSeed(key) % pool.length]
    : PHOTO_POOL[hashSeed(key) % PHOTO_POOL.length];
  const idMatch = /(photo-[0-9]{10,}-[0-9a-z]+)/i.exec(base || '');
  const id = idMatch
    ? idMatch[1]
    : PHOTO_POOL[hashSeed(key) % PHOTO_POOL.length].replace(/\.(?:jpe?g|png|webp)$/i, '');
  /* 文件名保留 Unsplash photo id，photoLayer 才能回填同源直链；尺寸变体带后缀避免缓存串味 */
  const sizeTag = (w === 800 && q === 60) ? '' : `-w${w}q${q}`;
  const name = `poster-${id}${sizeTag}-${key}.webp`;
  const abs = join(PHOTO_DIR, name);
  pruneStalePhotoCache(opts.cacheScope, name);
  if (existsSync(abs)) {
    try { if (statSync(abs).size > 5000) return `assets/${name}`; } catch (e) {}
  }
  const url = `https://images.unsplash.com/${id}?w=${w}&q=${q}&fm=webp`;
  try {
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 5000) throw new Error(`文件过小 ${buf.length}B`);
    writeFileSync(abs, buf);
    console.log(`[PHOTO] 已保存 Unsplash 底图 assets/${name} (${Math.round(buf.length / 1024)}KB)`);
    return `assets/${name}`;
  } catch (e) {
    console.error(`[warn] Unsplash 底图下载失败（${key}）：${e.message} — 回落本地 Unsplash 图池`);
    return base ? `assets/${base}` : '';
  }
}

/* 本地底图 → Base64 data URI（带缓存）。
   生成阶段就把照片内联进 HTML：导出 PNG 时不依赖相对路径、网络或 CORS，
   html2canvas 克隆文档后也是一张同步可用的位图，不会再出现“底图缺失”。 */
const PHOTO_URI_CACHE = new Map();
const PHOTO_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  webp: 'image/webp', gif: 'image/gif',
};

function photoDataURI(rel) {
  if (!rel) return '';
  const key = String(rel).replace(/\\/g, '/').replace(/^\.\//, '');
  if (PHOTO_URI_CACHE.has(key)) return PHOTO_URI_CACHE.get(key);
  let uri = '';
  try {
    const buf = readFileSync(join(ROOT, key));
    if (buf.length > 512) {
      const ext = (key.match(/\.([a-z0-9]+)$/i) || [])[1] || 'jpg';
      const mime = PHOTO_MIME[ext.toLowerCase()] || 'image/jpeg';
      uri = `data:${mime};base64,${buf.toString('base64')}`;
    }
  } catch (e) { uri = ''; }
  PHOTO_URI_CACHE.set(key, uri);
  return uri;
}

/* 底图图层：照片直接注入 .ph 的 CSS background（Base64 优先，其次 Unsplash 直链）
   .photo 固定在最底层（z-index:0，正文 z-index:2），自上而下叠 veil/tint/grain/scrim 遮罩保证可读性；
   任何情况下都会输出一张真实摄影图，不再生成纯色白板。 */
function photoLayer(photo, opts = {}) {
  const uri = photoDataURI(photo);
  const direct = unsplashDirect(photo);
  const src = uri || direct;
  const treat = opts.treatment || 'none';
  const duotone = treat === 'duotone' ? '<i class="duo duo-m"></i><i class="duo duo-s"></i>' : '';
  const halftone = treat === 'halftone' ? '<i class="halftone-dots"></i>' : '';
  const mask = treat === 'mask' ? '<i class="mask-block"></i><i class="mask-edge"></i>' : '';
  return `<div class="photo t-${treat}" aria-hidden="true" data-unsplash="${direct}" data-treatment="${treat}" style="background-color:var(--bg,#0B0B0C)">`
    + `<i class="ph" style="background-image:url('${src}')"></i>`
    + duotone + halftone + mask
    + `<i class="veil"></i><i class="tint"></i><i class="grain"></i><i class="scrim"></i></div>`;
}

/* 预设底图池：assets/photo-*.jpg（Unsplash 授权图，离线内联）。
   目录里新增的图片会自动并入池；池为空时才真正回落到纯 CSS 底纹。 */
const PHOTO_POOL = [
  'photo-1441974231531-c6227db76b6e.jpg', 'photo-1444080748397-f442aa95c3e5.jpg',
  'photo-1451187580459-43490279c0fa.jpg', 'photo-1462331940025-496dfbfc7564.jpg',
  'photo-1470071459604-3b5ec3a7fe05.jpg', 'photo-1477959858617-67f85cf4f1df.jpg',
  'photo-1483728642387-6c3bdd6c93e5.jpg', 'photo-1486406146926-c627a92ad1ab.jpg',
  'photo-1487958449943-2429e8be8625.jpg', 'photo-1492684223066-81342ee5ff30.jpg',
  'photo-1497366216548-37526070297c.jpg', 'photo-1501785888041-af3ef285b470.jpg',
  'photo-1511818966892-d7d671e672a2.jpg', 'photo-1513694203232-719a280e022f.jpg',
  'photo-1518005020951-eccb494ad742.jpg', 'photo-1518770660439-4636190af475.jpg',
  'photo-1519501025264-65ba15a82390.jpg', 'photo-1526374965328-7f61d4dc18c5.jpg',
  'photo-1541701494587-cb58502866ab.jpg', 'photo-1550745165-9bc0b252726f.jpg',
  'photo-1600585154340-be6161a56a0c.jpg', 'photo-1618005182384-a83a8bd57fbe.jpg',
];

function photoPool() {
  const seen = new Set();
  const pool = [];
  for (const f of PHOTO_POOL) {
    if (seen.has(f)) continue;
    try { if (statSync(join(PHOTO_DIR, f)).size > 1024) { seen.add(f); pool.push(f); } } catch (e) {}
  }
  for (const f of localPhotos()) {
    if (!/^photo-.*\.(jpe?g|png|webp)$/i.test(f) || seen.has(f)) continue;
    seen.add(f);
    pool.push(f);
  }
  return pool;
}

/* 从预设图片池按确定性种子取一张，保证离线回退也有稳定底图。 */
function pickPhoto(seed = '') {
  const pool = photoPool();
  if (!pool.length) return '';
  return `assets/${pool[hashSeed(String(seed)) % pool.length]}`;
}

/* V5.1：为接入素材的流派尝试取一张外部素材。
   复用既有 fetchPhoto（Unsplash CDN → assets/ 缓存 → 本地图池兜底）；
   失败或超时一律返回 null，由引擎回落本地素材板 / 纯排版，日更绝不因图失败。 */
async function materialRemoteFor(style, dateStr, slot, posterId = '') {
  const plan = materialPlan(style && style.id);
  if (!plan || !plan.remote) return null;
  const id = posterId || `slot-${slot}`;
  const seed = `${posterSeedFor(dateStr, id, style && style.id)}|material`;
  try {
    const rel = await Promise.race([
      // 素材层用更小的 CDN 尺寸：base64 内联后仍要守住单页体积上限
      fetchPhoto(seed, {
        w: 480, q: 52,
        cacheScope: { dateStr, styleId: style && style.id, posterId: id },
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('外部素材超时 9s')), 9000)),
    ]);
    if (!rel) return null;
    const idMatch = /(photo-[0-9]{10,}-[0-9a-z]+)/i.exec(String(rel));
    return {
      path: rel,
      photoId: idMatch ? idMatch[1] : null,
      seed,
    };
  } catch (e) {
    console.warn(`[V5.1] 外部素材不可用（${style.id}）：${e.message} — 回落本地素材板`);
    return null;
  }
}

/* Unsplash 官方 CDN 直链：强制输出 w=800&q=60&fm=webp（减小体积、降低内存）。
   传入本地文件名时提取真实 photo id；否则按种子从图池取一张兜底。 */
function unsplashDirect(rel) {
  const m = /(photo-[0-9]{10,}-[0-9a-z]+)/i.exec(String(rel || ''));
  const id = m
    ? m[1]
    : PHOTO_POOL[hashSeed(String(rel || 'daily')) % PHOTO_POOL.length].replace(/\.(?:jpe?g|png|webp)$/i, '');
  return `https://images.unsplash.com/${id}?w=800&q=60&fm=webp`;
}

/* 底图内联 CSS：强制位于最底层（正文 z-index:2 永远在上）、可读性遮罩、深色兜底 */
const PHOTO_LAYER_CSS = `
/* ===== 摄影底图（强制注入 · 本页内联，不依赖外部样式表） ===== */
.p .photo{position:absolute!important;inset:0;z-index:0!important;background-color:#0B0B0C;overflow:hidden;pointer-events:none}
/* 照片层：CSS background 承载图片，滤镜压暗压灰，保证与流派配色统一 */
.p .photo .ph{position:absolute;inset:0;display:block;background-size:cover;background-position:center 42%;
background-repeat:no-repeat;filter:grayscale(.35) contrast(1.06) brightness(.88);opacity:.9}
/* ===== V3 底图处理：双色调 / 半调网点 / 局部遮罩（按日期种子三选一） ===== */
.p .photo .duo{position:absolute;inset:0;display:block;pointer-events:none}
.p .photo.t-duotone .ph{filter:grayscale(1) contrast(1.18) brightness(.94);opacity:1}
.p .photo.t-duotone .duo-m{background:var(--bg);mix-blend-mode:multiply;opacity:.55}
.p .photo.t-duotone .duo-s{background:var(--accent);mix-blend-mode:screen;opacity:.5}
.p .photo.t-halftone .ph{filter:grayscale(.92) contrast(1.1) brightness(.9);opacity:.92}
.p .photo .halftone-dots{position:absolute;inset:0;display:block;pointer-events:none;opacity:.5;mix-blend-mode:overlay;
background-image:radial-gradient(circle at 50% 50%,var(--ink) 0 1.1px,transparent 1.6px);background-size:5px 5px}
.p .photo.t-mask .ph{filter:grayscale(.5) contrast(1.08) brightness(.94);opacity:.95}
.p .photo .mask-block{position:absolute;top:-2%;left:-2%;width:62%;height:104%;display:block;background:var(--bg);opacity:.975}
.p .photo .mask-edge{position:absolute;top:0;left:60%;width:3px;height:100%;display:block;background:var(--accent);opacity:.9}
/* 环境层：暗角 / 主色调染色 / 细颗粒，全部静态，不参与旋转动画 */
.p .photo .veil{position:absolute;inset:0;display:block;background:radial-gradient(ellipse at 50% 40%,transparent 34%,rgba(0,0,0,.42) 100%)}
.p .photo .tint{position:absolute;inset:0;display:block;background:var(--accent);mix-blend-mode:soft-light;opacity:.14}
.p .photo .grain{position:absolute;inset:-20%;display:block;opacity:.13;mix-blend-mode:overlay;
background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E")}
/* 暗化遮罩：自下而上加深，压住照片亮度，保证正文对比度 */
.p .photo .scrim{position:absolute;inset:0;display:block;pointer-events:none;
background:linear-gradient(180deg,rgba(0,0,0,.20) 0%,rgba(0,0,0,.36) 50%,rgba(0,0,0,.64) 100%)}
`;
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------- 微型组件库（每张随机 2–3 枚） ----------------------------
 * 只用点阵 / 实心块面 / 微型 UI 图形，全部内联，无外部资源。
 * 组件本身是小面积点缀，不构成“纯线条 / 大面积斜纹”底纹。
 * ---------------------------------------------------------------------------------- */
const DECOR = {
  dotgrid: {
    label: '点阵网格',
    css: `.dc-dotgrid{width:66px;height:48px;background-image:radial-gradient(circle,currentColor 0 1px,transparent 1.35px);background-size:8px 8px;opacity:.5}`,
    svg: '',
  },
  crosshair: {
    label: 'UI 十字准星',
    css: `.dc-crosshair{width:42px;height:42px;opacity:.8}`,
    svg: `<svg viewBox="0 0 42 42" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1"><circle cx="21" cy="21" r="11" stroke-opacity=".65"/><circle cx="21" cy="21" r="2.2" fill="currentColor" stroke="none"/><path d="M21 1v9M21 32v9M1 21h9M32 21h9" stroke-opacity=".85"/><path d="M6 6l5 5M36 6l-5 5M6 36l5-5M36 36l-5-5" stroke-opacity=".45"/></svg>`,
  },
  chart: {
    label: '微型数据图表',
    css: `.dc-chart{width:52px;height:34px;opacity:.85}`,
    svg: `<svg viewBox="0 0 52 34" width="52" height="34"><rect x="0" y="22" width="6" height="12" fill="currentColor" opacity=".55"/><rect x="9" y="12" width="6" height="22" fill="currentColor" opacity=".8"/><rect x="18" y="17" width="6" height="17" fill="currentColor" opacity=".65"/><rect x="27" y="4" width="6" height="30" fill="currentColor"/><rect x="36" y="14" width="6" height="20" fill="currentColor" opacity=".7"/><rect x="45" y="8" width="6" height="26" fill="currentColor" opacity=".9"/></svg>`,
  },
  notch: {
    label: '几何切角方块',
    css: `.dc-notch{width:38px;height:38px;background:currentColor;clip-path:polygon(0 0,68% 0,100% 32%,100% 100%,32% 100%,0 68%);opacity:.7}`,
    svg: '',
  },
  barcode: {
    label: '微型条形码',
    css: `.dc-barcode{width:58px;height:24px;opacity:.8}`,
    svg: `<svg viewBox="0 0 58 24" width="58" height="24"><rect x="0" y="0" width="3" height="24" fill="currentColor"/><rect x="5" y="0" width="1.5" height="24" fill="currentColor"/><rect x="9" y="0" width="4" height="24" fill="currentColor"/><rect x="15" y="0" width="1.5" height="24" fill="currentColor"/><rect x="19" y="0" width="2.5" height="24" fill="currentColor"/><rect x="24" y="0" width="1.5" height="24" fill="currentColor"/><rect x="28" y="0" width="4" height="24" fill="currentColor"/><rect x="34" y="0" width="1.5" height="24" fill="currentColor"/><rect x="38" y="0" width="2.5" height="24" fill="currentColor"/><rect x="43" y="0" width="1.5" height="24" fill="currentColor"/><rect x="47" y="0" width="4" height="24" fill="currentColor"/><rect x="53" y="0" width="1.5" height="24" fill="currentColor"/><rect x="56" y="0" width="2" height="24" fill="currentColor"/></svg>`,
  },
};
const DECOR_KEYS = Object.keys(DECOR);
const DECOR_SLOTS = ['dc-tr', 'dc-bl', 'dc-tl', 'dc-br', 'dc-mr'];
const DECOR_CSS = `
.deco-layer{position:absolute;inset:0;z-index:1!important;pointer-events:none;overflow:hidden}
.deco-layer .dc{position:absolute;display:block;color:var(--accent);}
.deco-layer .dc-tr{right:16px;top:18%}
.deco-layer .dc-bl{left:16px;bottom:15%}
.deco-layer .dc-tl{left:16px;top:31%}
.deco-layer .dc-br{right:18px;bottom:26%}
.deco-layer .dc-mr{right:7%;top:53%}
${DECOR_KEYS.map(k => DECOR[k].css).join('\n')}
@media (prefers-reduced-motion:reduce){.deco-layer .dc{animation:none!important}}
`;
/* 确定性随机抽取 2–3 枚组件；同一天/同一风格重跑结果一致，便于复现 */
function decorFor(seed) {
  const rng = mulberry32(hashSeed(`${seed}|HJ-DECOR-V2`));
  const keys = DECOR_KEYS.slice();
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = keys[i]; keys[i] = keys[j]; keys[j] = tmp;
  }
  const slots = DECOR_SLOTS.slice();
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = slots[i]; slots[i] = slots[j]; slots[j] = tmp;
  }
  const count = 2 + (rng() < 0.55 ? 1 : 0);
  return keys.slice(0, count).map((k, i) => ({ key: k, slot: slots[i] }));
}
function decorHTML(seed) {
  const parts = decorFor(seed).map(({ key, slot }) => {
    const d = DECOR[key];
    return `<span class="dc dc-${key} ${slot}" data-decor="${key}" title="${d.label}">${d.svg || ''}</span>`;
  });
  return `<div class="deco-layer" aria-hidden="true">${parts.join('')}</div>`;
}

/* ==================================================================
 * 视觉引擎 V3 —— 四维跨界混搭
 *  · 色彩池：固定 4 套 CSS 变量色板，按日期种子抽取（不再随机 hex）
 *  · 底图处理：双色调 / 半调网点 / 局部遮罩（按日期种子）
 *  · 数据组件：条形码 / 折线图 / 仪表盘（每张强制 1–2 枚）
 *  · 全局肌理：feTurbulence 噪点遮罩，注入最外层
 * 所有种子都来自日期，同日重跑结果完全一致。
 * ================================================================== */
const PALETTES = [
  { id: 'cyber-night', zh: '赛博夜色', bg: '#0a0a0f', ink: '#ffffff', accent: '#ccff00', accent2: '#ff2a6d' },
  { id: 'morning-mist', zh: '晨雾灰白', bg: '#f0f2f5', ink: '#333333', accent: '#1a202c', accent2: '#4a5568' },
  { id: 'aurora-deep', zh: '极光深海', bg: '#0f172a', ink: '#94a3b8', accent: '#38bdf8', accent2: '#a78bfa' },
  { id: 'sunset-waste', zh: '落日废土', bg: '#1c1917', ink: '#fef3c7', accent: '#f59e0b', accent2: '#ef4444' },
];
function withAlpha(hex, a) {
  const rgb = parseHex(hex) || [255, 255, 255];
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}
function mixHex(a, b, t) {
  const x = parseHex(a) || [0, 0, 0];
  const y = parseHex(b) || [0, 0, 0];
  const k = Math.max(0, Math.min(1, t));
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * k));
  return `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`;
}
/* 兼容旧调用（generate_history 的 ctx 没有 dateStr）：从 "YYYY.MM.DD" 兜底 */
function dateKeyOf(c) {
  return (c && (c.dateStr || String(c.date || '').replace(/\./g, '-'))) || todayCN();
}
function paletteFor(dateKey, salt = '') {
  const rng = mulberry32(hashSeed(`${dateKey}${salt}|HJ-PALETTE-V3`));
  const p = PALETTES[Math.floor(rng() * PALETTES.length)];
  /* mute 由 ink→bg 混合得出，保证副文本在任何色板上都有层级与对比（≤4.5:1 不达标时偏暗） */
  return { ...p, mute: mixHex(p.ink, p.bg, 0.25) };
}
/* ---- 底图处理：三种随机方式 ---- */
const IMAGE_TREATMENTS = [
  { id: 'duotone', zh: '双色调' },
  { id: 'halftone', zh: '半调网点' },
  { id: 'mask', zh: '局部遮罩' },
];
function treatmentFor(dateKey, salt = '') {
  const rng = mulberry32(hashSeed(`${dateKey}${salt}|HJ-TREAT-V3`));
  return IMAGE_TREATMENTS[Math.floor(rng() * IMAGE_TREATMENTS.length)].id;
}
/* ---- 数据可视化组件 ---- */
const VIZ_KINDS = ['barcode', 'line', 'gauge'];
const VIZ_LABEL = { barcode: 'SIGNAL / BARCODE', line: 'TEMP / 24H', gauge: 'HUM / %' };
function vizFor(dateKey, salt = '') {
  const rng = mulberry32(hashSeed(`${dateKey}${salt}|HJ-VIZ-V3`));
  const pool = VIZ_KINDS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  return pool.slice(0, rng() < 0.45 ? 1 : 2); /* 每张强制 1–2 枚 */
}
/* 温湿度指标：真实 Open-Meteo 数据优先，缺失字段按日期种子确定性补齐（历史重绘） */
function metricsOf(w, dateKey) {
  // 历史回填只传 weather 字符串（“长沙 12°C 晴 · HUM 66% · WIND 8 KM/H”），先解析出真实数字，
  // 避免历史海报的温度曲线与写明的天气互相打架。
  if (typeof w === 'string') {
    const t = /(-?\d+(?:\.\d+)?)\s*°/.exec(w);
    const h = /HUM\s*(\d+)/i.exec(w);
    const wd = /WIND\s*(\d+)/i.exec(w);
    w = t ? { temp: +t[1], hum: h ? +h[1] : null, wind: wd ? +wd[1] : null } : {};
  }
  const rng = mulberry32(hashSeed(`${dateKey}|HJ-METRICS-V3`));
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const rnd = (lo, hi, d = 1) => Math.round((lo + rng() * (hi - lo)) * 10 ** d) / 10 ** d;
  const temp = num(w && w.temp) ?? rnd(7, 25);
  const max = num(w && w.max) ?? Math.round((temp + rnd(2, 5)) * 10) / 10;
  const min = Math.min(num(w && w.min) ?? Math.round((temp - rnd(2, 6)) * 10) / 10, temp);
  const hum = Math.max(12, Math.min(98, Math.round(num(w && w.hum) ?? rnd(46, 88, 0))));
  const wind = Math.max(0, Math.round(num(w && w.wind) ?? rnd(4, 24, 0)));
  const feels = num(w && w.feels) ?? Math.round((temp - rnd(-1, 2)) * 10) / 10;
  return { temp, max, min, hum, wind, feels, code: w ? (w.code ?? null) : null, seed: hashSeed(`${dateKey}|HJ-SERIES-V3`) };
}
/* 24 小时温度序列：05:00 最低 → 14:00 最高，余弦插值 + 微扰动 */
function tempSeries(m) {
  const rng = mulberry32(m.seed || 1);
  const out = [];
  for (let h = 0; h < 24; h++) {
    let u;
    if (h >= 5 && h <= 14) u = 0.5 - 0.5 * Math.cos(Math.PI * ((h - 5) / 9));
    else {
      const hh = h < 5 ? h + 24 : h;
      u = 0.5 + 0.5 * Math.cos(Math.PI * ((hh - 14) / 15));
    }
    out.push(m.min + (m.max - m.min) * u + (rng() - 0.5) * 0.6);
  }
  return out;
}
/* 极简折线图（内联 SVG）：小尺寸进 dock，大尺寸进 DATA 展板 */
function lineSVG(m, opts = {}) {
  const s = tempSeries(m);
  const big = !!opts.big;
  const W = big ? 420 : 168, H = big ? 150 : 30, pad = big ? 18 : 2;
  const lo = Math.min(...s), hi = Math.max(...s), span = hi - lo || 1;
  const X = i => (i / (s.length - 1)) * W;
  const Y = t => H - pad - ((t - lo) / span) * (H - pad * 2);
  const pts = s.map((t, i) => `${X(i).toFixed(1)},${Y(t).toFixed(1)}`).join(' ');
  const grid = big
    ? [0.25, 0.5, 0.75].map(k => {
        const y = (pad + (H - pad * 2) * k).toFixed(1);
        return `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="currentColor" stroke-opacity=".14" stroke-width="1"/>`;
      }).join('')
    : '';
  const labels = big
    ? `<text x="2" y="${pad - 6}" fill="currentColor" fill-opacity=".55" font-size="9" font-family="monospace">${Math.round(hi)}°</text>`
      + `<text x="2" y="${H - 4}" fill="currentColor" fill-opacity=".55" font-size="9" font-family="monospace">${Math.round(lo)}°</text>`
    : '';
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="日温度曲线 ${Math.round(lo)}–${Math.round(hi)} 摄氏度">${grid}<polyline points="${pts}" fill="none" style="stroke:var(--accent)" stroke-width="${big ? 2 : 1.6}" stroke-linejoin="round" stroke-linecap="round"/>${labels}<circle cx="${W}" cy="${Y(s[s.length - 1]).toFixed(1)}" r="${big ? 3 : 2.2}" style="fill:var(--accent)"/></svg>`;
}
/* 仪表盘刻度：CSS 半圆弧（conic-gradient + 环形遮罩） */
function gaugeHTML(m, opts = {}) {
  const v = Math.max(0, Math.min(100, Math.round(m.hum)));
  const deg = Math.round((v / 100) * 180);
  return `<div class="viz viz-gauge${opts.big ? ' viz-gauge-big' : ''}" style="--deg:${deg}deg" role="img" aria-label="湿度 ${v}%"><i></i><b>${v}%</b></div>`;
}
/* 条形码生成器：不等宽竖线（唯一被批准的条带纹理，assertNoLinePatterns 放行） */
function barcodeStops(seed) {
  const rng = mulberry32(hashSeed(`${seed}|HJ-BARCODE-V3`));
  const stops = [];
  let x = 0;
  for (let i = 0; i < 24; i++) {
    const w = 1 + Math.floor(rng() * 4);
    const gap = 1 + Math.floor(rng() * 3);
    stops.push(`var(--ink) ${x}px ${x + w}px`);
    stops.push(`transparent ${x + w}px ${x + w + gap}px`);
    x += w + gap;
  }
  return stops.join(',');
}
function vizStyle(seed) {
  return `/* BARCODE-ALLOW:START */
.p .viz-barcode{background-image:repeating-linear-gradient(90deg,${barcodeStops(seed)})}
/* BARCODE-ALLOW:END */`;
}
function vizDock(seed, m, kinds) {
  const list = (kinds && kinds.length ? kinds : ['barcode']).slice(0, 2);
  const nodes = list.map(k => (k === 'line'
    ? `<div class="viz viz-line">${lineSVG(m)}</div>`
    : k === 'gauge'
      ? gaugeHTML(m)
      : '<div class="viz viz-barcode" aria-hidden="true"></div>'));
  return `<div class="viz-dock" aria-hidden="true"><span class="viz-tag">DATA · ${list.map(k => VIZ_LABEL[k]).join(' / ')}</span>${nodes.join('')}</div>`;
}
const VIZ_CSS = `
.p .viz-dock{position:absolute;left:0;right:0;bottom:0;z-index:6;height:40px;display:flex;align-items:center;justify-content:flex-end;gap:14px;border-top:1px solid var(--mute);padding:7px var(--pad,32px) 0;background:var(--bg);color:var(--ink);pointer-events:none}
.p .viz-dock .viz-tag{margin-right:auto;font:7.5px/1 var(--mono,"Courier New",monospace);letter-spacing:.14em;text-transform:uppercase;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p .viz{position:relative;flex:0 0 auto;display:block}
.p .viz-line{width:150px;height:26px;color:var(--ink)}
.p .viz-line svg{display:block;width:100%;height:100%;overflow:visible}
.p .viz-barcode{width:148px;height:13px;background-repeat:repeat-x;opacity:.95}
.p .viz-gauge{--gw:58px;--gh:29px;--ring:7px;width:var(--gw);height:var(--gh);border-radius:50%}
.p .viz-gauge i{position:absolute;inset:0;border-radius:50%;background:conic-gradient(from 270deg,var(--accent) 0 var(--deg),transparent var(--deg) 180deg,transparent 0);-webkit-mask:radial-gradient(circle at 50% 50%,transparent 0 calc(var(--gw)/2 - var(--ring)),#000 calc(var(--gw)/2 - var(--ring) + .5px));mask:radial-gradient(circle at 50% 50%,transparent 0 calc(var(--gw)/2 - var(--ring)),#000 calc(var(--gw)/2 - var(--ring) + .5px))}
.p .viz-gauge b{position:absolute;left:50%;bottom:0;transform:translateX(-50%);font:9px/1 var(--mono,"Courier New",monospace);color:var(--accent);letter-spacing:.04em;font-weight:400}
.p .viz-gauge-big{--gw:104px;--gh:52px;--ring:9px}
.p .viz-gauge-big b{font-size:15px;bottom:4px;color:var(--ink)}
`;
const NOISE_CSS = `
.p .noise-overlay{position:absolute;inset:0;z-index:70;pointer-events:none;opacity:.4;mix-blend-mode:soft-light;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='4' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)' opacity='.6'/%3E%3C/svg%3E");background-size:180px 180px}
`;

function readManifest() {
  const f = join(ARCDIR, 'manifest.json');
  if (!existsSync(f)) return { version: 1, entries: [] };
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return { version: 1, entries: [] }; }
}

/* 真正的自动扫描：直接读 /archive 目录里的海报文件与其 data-* 元信息 */
function scanArchive() {
  if (!existsSync(ARCDIR)) return [];
  const out = [];
  for (const name of readdirSync(ARCDIR)) {
    const m = name.match(/^poster_(\d{4})(\d{2})(\d{2})(?:-([a-z0-9]+))?\.html$/);
    if (!m) continue;
    const html = readFileSync(join(ARCDIR, name), 'utf8');
    const st = (html.match(/data-style="([\w-]+)"/) || [])[1] || 'unknown';
    const lay = (html.match(/data-layout="([\w-]+)"/) || [])[1] || 'unknown';
    const mot = (html.match(/data-motif="([\w-]+)"/) || [])[1] || 'unknown';
    const mod = (html.match(/data-module="([\w-]+)"/) || [])[1] || 'WEATHER';
    const meta = STYLES.find(x => x.id === st);
    out.push({
      date: `${m[1]}-${m[2]}-${m[3]}`, file: name, module: mod,
      style: st, styleName: meta ? meta.name : (MODULES[mod] ? MODULES[mod].en : st),
      styleZh: meta ? meta.zh : (MODULES[mod] ? MODULES[mod].zh : ''),
      layout: lay, motif: mot,
    });
  }
  out.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module);
  });
  out.forEach((e, i) => { e.idx = pad3(out.length - i); });
  return out;
}

function pick(pastEntries, dateStr) {
  const past = pastEntries.filter(e => e.date < dateStr)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const recentStyles = new Set(past.slice(0, 14).map(e => e.style));
  const pool = STYLES.filter(s => !recentStyles.has(s.id));
  const rng = mulberry32(hashSeed(`${dateStr}|HJ-EVO-1`));
  const forced = arg('style');
  const forcedStyle = forced ? STYLES.find(s => s.id === forced) : null;
  const st = forcedStyle || (pool.length ? pool : STYLES)[Math.floor(rng() * (pool.length || STYLES.length))];

  /* 每日随机抽 4+ 基础版式之一，近 3 天用过的先排除 */
  const recentLayouts = new Set(past.slice(0, 3).map(e => e.layout));
  const layoutRng = mulberry32(hashSeed(`${dateStr}|HJ-LAYOUT-2`));
  let layout = arg('layout');
  if (!layout) {
    const fresh = DAILY_LAYOUTS.filter(l => !recentLayouts.has(l));
    const pool = fresh.length ? fresh : DAILY_LAYOUTS;
    layout = pool[Math.floor(layoutRng() * pool.length)];
  }
  /* 每日随机母题，近 2 天用过的先排除，避免线条/图案连续重复 */
  const recentMotifs = new Set(past.slice(0, 2).map(e => e.motif));
  const motifRng = mulberry32(hashSeed(`${dateStr}|HJ-MOTIF-2`));
  let motif = arg('motif');
  if (!motif) {
    const fresh = DAILY_MOTIFS.filter(m => !recentMotifs.has(m));
    const pool = fresh.length ? fresh : DAILY_MOTIFS;
    motif = pool[Math.floor(motifRng() * pool.length)];
  }
  return { style: st, layout, motif };
}

/* 每天 3 张的确定性排期：同一天内 style / layout / motif 三重互异。
 * 近 14 天 style、近 3 天 layout、近 2 天 motif 只作“弱偏好”，
 * 只有当天内唯一才是硬约束，避免近期池耗尽时生成重复版式。 */
function dailySlots(entries, dateStr, count = DAILY_POSTER_COUNT) {
  /* V5.5.0 · 每年 12-25 节日调度：三个 slot 自动使用圣诞限定体系。
     返回结构与常规计划一致；其余日期仍走原有确定性 seed/轮转，不受影响。 */
  if (isChristmasDate(dateStr)) return christmasPlans(count, dateStr);
  const past = entries.filter(e => e.date < dateStr)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const today = entries.filter(e => e.date === dateStr);
  const recentStyles = new Set(past.slice(0, 14).map(e => e.style));
  const recentLayouts = new Set(past.slice(0, 3).map(e => e.layout));
  const recentMotifs = new Set(past.slice(0, 2).map(e => e.motif));
  const usedStyles = new Set(today.map(e => e.style));
  const usedLayouts = new Set(today.map(e => e.layout));
  const usedMotifs = new Set(today.map(e => e.motif));
  const usedPals = new Set(today.map(e => e.palette).filter(Boolean));
  const usedTreats = new Set(today.map(e => e.treatment).filter(Boolean));
  const slots = [];
  const allMotifs = Object.keys(MOTIFS);

  for (let i = 0; i < count; i++) {
    const slot = i + 1;
    const rng = mulberry32(hashSeed(`${dateStr}|HJ-DAILY3|SLOT-${slot}`));

    let stylePool = STYLES.filter(s => !usedStyles.has(s.id));
    const freshStyles = stylePool.filter(s => !recentStyles.has(s.id));
    if (freshStyles.length) stylePool = freshStyles;
    if (!stylePool.length) stylePool = STYLES.slice();
    const style = stylePool[Math.floor(rng() * stylePool.length)];
    usedStyles.add(style.id);

    let layoutPool = DAILY_LAYOUTS.filter(l => !usedLayouts.has(l));
    const freshLayouts = layoutPool.filter(l => !recentLayouts.has(l));
    if (freshLayouts.length) layoutPool = freshLayouts;
    if (!layoutPool.length) layoutPool = DAILY_LAYOUTS.slice();
    const layout = layoutPool[Math.floor(rng() * layoutPool.length)];
    usedLayouts.add(layout);

    let motifPool = allMotifs.filter(m => !usedMotifs.has(m));
    const freshMotifs = motifPool.filter(m => !recentMotifs.has(m));
    if (freshMotifs.length) motifPool = freshMotifs;
    if (!motifPool.length) motifPool = allMotifs.slice();
    const motif = style.motif && motifPool.includes(style.motif)
      ? style.motif
      : motifPool[Math.floor(rng() * motifPool.length)];
    usedMotifs.add(motif);

    let pal = paletteFor(dateStr, `|DAILY3-S${slot}`);
    if (usedPals.has(pal.id)) {
      const alt = PALETTES.find(p => !usedPals.has(p.id));
      if (alt) pal = { ...alt, mute: mixHex(alt.ink, alt.bg, 0.25) };
    }
    usedPals.add(pal.id);

    let treat = treatmentFor(dateStr, `|DAILY3-S${slot}`);
    if (usedTreats.has(treat)) {
      const alt = IMAGE_TREATMENTS.find(t => !usedTreats.has(t.id));
      if (alt) treat = alt.id;
    }
    usedTreats.add(treat);

    const viz = vizFor(dateStr, `|DAILY3-S${slot}`);
    const direction = directionForSlot(slot);
    slots.push({ slot, style, layout, motif, pal, treat, viz, direction });
  }
  return slots;
}

function dailyPosterFile(dateStr, slot) {
  const ymd = dateStr.replace(/-/g, '');
  return slot <= 1 ? `poster_${ymd}.html` : `poster_${ymd}-${slot}.html`;
}

/* 引擎版本标记校验：新海报必须等于当前 V5_VERSION；
 * 历史归档里的合法 5.x.y 版本仍然可读（isLegalV5Version），不会被误判。 */
function isLegalV5Version(version) {
  return typeof version === 'string' && /^5\.\d+\.\d+$/.test(version);
}

function posterVersionErrors(html, entry, expectedVersion) {
  const errors = [];
  const expected = expectedVersion || V5_VERSION;
  const m = /data-engine="([^"]*)"/.exec(String(html || ''));
  if (!m) {
    errors.push('缺少 V5 引擎标记');
    return errors;
  }
  const version = m[1];
  if (!isLegalV5Version(version)) errors.push(`引擎版本不是合法 V5：${version}`);
  else if (version !== expected) errors.push(`引擎版本 ${version} 与当前 ${expected} 不一致`);
  if (entry && entry.engine && entry.engine !== version) {
    errors.push(`manifest engine ${entry.engine} 与 HTML ${version} 不一致`);
  }
  return errors;
}

/* 海报内容健康校验（纯函数，便于回归测试）：闭合、真实天气、评分落盘、字段完整。 */
function posterContentErrors(html) {
  const text = String(html || '');
  const errors = [];
  if (!/<\/html>\s*$/i.test(text)) errors.push('HTML 未完整闭合');
  if (!/data-wx-ready="1"/.test(text)) errors.push('天气未就绪，不能作为正式海报');
  if (/data-score="pending"/.test(text)) errors.push('静态评分未落盘');
  if (!/data-weather-source="(?:open-meteo|archive-fallback)"/.test(text)) {
    errors.push('天气来源不是真实接口');
  }
  if (!/湿度/.test(text) || !/体感/.test(text) || !/高/.test(text) || !/低/.test(text)) {
    errors.push('天气字段不完整');
  }
  if (/湿度\s*--|体感\s*--|高\s*--|低\s*--/.test(text)) {
    errors.push('天气数值仍为占位符');
  }
  return errors;
}

/* 当日完整性校验：3 个 slot 必须各有真实存在、可读、带真实天气的 V5 海报，
 * 且文件与 manifest 元数据一致。任何缺失/占位/测试天气都视为未完成。 */
function validateDayArchive(dateStr, entries) {
  const expected = [1, 2, 3].map(slot => dailyPosterFile(dateStr, slot));
  const byFile = new Map(
    (entries || [])
      .filter(e => e && e.date === dateStr && (e.module || 'WEATHER') === 'WEATHER')
      .map(e => [e.file, e]),
  );
  const errors = [];
  const files = [];
  const styles = new Set();

  for (const [i, file] of expected.entries()) {
    const slot = i + 1;
    const rel = join(ARCDIR, file);
    const entry = byFile.get(file);
    if (!entry) errors.push(`${file}: manifest 缺少当日记录`);
    if (!existsSync(rel)) { errors.push(`${file}: 文件不存在`); continue; }
    let size = 0;
    try { size = statSync(rel).size; } catch (e) { errors.push(`${file}: 无法读取 (${e.message})`); continue; }
    if (size < 5000) { errors.push(`${file}: 文件过小 ${size}B`); continue; }
    let html = '';
    try { html = readFileSync(rel, 'utf8'); } catch (e) { errors.push(`${file}: 读取失败 (${e.message})`); continue; }
    for (const err of posterVersionErrors(html, entry, V5_VERSION)) errors.push(`${file}: ${err}`);
    for (const err of posterContentErrors(html)) errors.push(`${file}: ${err}`);
    if (entry && entry.slot != null && Number(entry.slot) !== slot) {
      errors.push(`${file}: slot 应为 ${slot}，manifest 为 ${entry.slot}`);
    }
    if (entry && entry.direction) {
      const expectedDirection = directionForSlot(slot);
      if (entry.direction !== expectedDirection) {
        errors.push(`${file}: direction 应为 ${expectedDirection}，manifest 为 ${entry.direction}`);
      }
      const dm = /data-direction="([^"]*)"/.exec(html);
      if (!dm || dm[1] !== entry.direction) {
        errors.push(`${file}: HTML direction 与 manifest 不一致`);
      }
    }
    if (entry && (!entry.weather || entry.weather.temp == null
      || entry.weather.hum == null || entry.weather.wind == null
      || entry.weather.feels == null || entry.weather.max == null || entry.weather.min == null)) {
      errors.push(`${file}: manifest 天气字段不完整`);
    }
    if (entry && entry.style) styles.add(entry.style);
    files.push(file);
  }

  if (styles.size < 3) errors.push(`当日风格只有 ${styles.size} 种，需要 3 种不同风格`);
  return { ok: errors.length === 0, expected, files, errors, styles: [...styles] };
}

function slotOf(entry) {
  const m = /-(\d+)\.html$/i.exec(String(entry && entry.file || ''));
  return m ? Number(m[1]) : 1;
}

function photoIdOf(rel) {
  const m = /(photo-[0-9]{10,}-[0-9a-z]+)/i.exec(String(rel || ''));
  return m ? m[1] : '';
}

function usablePhoto(rel) {
  if (!rel) return '';
  const abs = join(ROOT, rel);
  try {
    if (existsSync(abs) && statSync(abs).size > 5000) return rel;
  } catch (e) { /* 忽略不可读文件 */ }
  return '';
}

/* 每日底图：强制真实 Unsplash 图片，尽量三张互不重复；失败时回落到本地 Unsplash
 * 图池，仍拿不到就抛错，绝不生成无照片的纯色海报。 */
async function dailyPhoto(dateStr, slot, styleId, usedPhotos, posterId = '') {
  if (process.env.HJ_OFFLINE === '1') return null;
  const id = posterId || `slot-${slot}`;
  for (let attempt = 0; attempt < 12; attempt++) {
    const rel = usablePhoto(await fetchPhoto(
      `${posterSeedFor(dateStr, id, styleId)}|photo|${attempt}`,
      { cacheScope: { dateStr, styleId, posterId: id } },
    ));
    if (rel && !usedPhotos.has(rel)) {
      usedPhotos.add(rel);
      return rel;
    }
  }
  const local = localPhotos().map(f => `assets/${f}`).find(rel => !usedPhotos.has(rel));
  if (local && usablePhoto(local)) {
    usedPhotos.add(local);
    return local;
  }
  for (const f of localPhotos()) {
    const rel = `assets/${f}`;
    if (usablePhoto(rel)) return rel;
  }
  throw new Error(`[PHOTO] ${dateStr} 第 ${slot} 张无法取得 Unsplash 底图`);
}

/* ---------------------------- 渲染 ---------------------------- */

const esc = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/* 站点绝对基址（SEO / Open Graph 用） */
const SITE_BASE = 'https://wanmeng52.github.io/daily-weather-posters';

/* 标准 SEO + Open Graph 元信息（所有生成页共用） */
function seoMeta(title, relPath) {
  const url = relPath ? `${SITE_BASE}/${relPath}` : `${SITE_BASE}/`;
  return `<meta name="description" content="每日自动生成的气象数据视觉海报：长沙天气 × 节气 × 随机设计流派（30 种风格 / 8 模块）· 底图双色调与半调处理 · 条形码/折线/仪表盘数据组件 · 鹰角风机能排版 · 免费下载源文件。">
<meta name="keywords" content="每日海报,气象海报,视觉排版,鹰角风,机能风,长沙天气,设计实验,瑞士风格,数据可视化,故障艺术,拼贴,字体海报,免费海报,Hypergryph">
<meta property="og:type" content="website">
<meta property="og:site_name" content="HJ-POSTER · DAILY WEATHER POSTERS">
<meta property="og:title" content="${title}">
<meta property="og:description" content="每日自动生成的气象数据视觉海报 · 鹰角风机能排版 · 免费下载源文件">
<meta property="og:image" content="${SITE_BASE}/og.png">
<meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image">`;
}

function festivalBodyClass(f) {
  return f ? ` class="${f.class}"` : '';
}

function festivalHud(f) {
  return f ? `<div class="festival-hud" role="status">FESTIVAL: ${esc(f.name)}</div>` : '';
}

/* ==================================================================
 * 色彩兜底：背景 / 文字对比度过低时，强制切成纯黑或纯白
 *   ——只处理 ink（正文色 token），不干预流派自己的点缀色。
 *   对比度按 WCAG 相对亮度计算（阈值 4.5，即 AA 正文档）。
 * ================================================================== */
function parseHex(v) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v || '').trim());
  if (!m) return null;
  let hex = m[1];
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
}
function relLuminance(rgb) {
  const ch = rgb.map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
function contrastRatio(a, b) {
  const la = relLuminance(a), lb = relLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/* 返回可读的文字色：对比度达标保留原色，否则按背景明暗取黑 / 白中对比更高者 */
function readableInk(bg, ink, minRatio = 4.5) {
  const bgRgb = parseHex(bg), inkRgb = parseHex(ink);
  if (!bgRgb || !inkRgb) return ink;
  if (contrastRatio(bgRgb, inkRgb) >= minRatio) return ink;
  const white = contrastRatio(bgRgb, [255, 255, 255]);
  const black = contrastRatio(bgRgb, [0, 0, 0]);
  return white >= black ? '#FFFFFF' : '#000000';
}

function renderPoster(c) {
  const st = c.style, t = st.type;
  const dateKey = dateKeyOf(c);
  /* V3 色彩系统：不再读取随机 hex，改用按日期种子抽取的固定色板 */
  const pal = c.pal || paletteFor(dateKey);
  const treat = c.treat || treatmentFor(dateKey);
  const viz = c.viz || vizFor(dateKey);
  const m = c.metrics || metricsOf(c.weather, dateKey);
  /* 防御：底色与字色对比度不足时强制改写 ink，避免 AI 生成的“灰字灰底”不可读 */
  const ink = readableInk(pal.bg, pal.ink);
  /* 双轨制：constrainTypeScale 开启时锁字号（下限 80px + 上限 titleMaxPx），防超大文字破坏版面 */
  const typeRules = BOTTOMLINE.constrainTypeScale
    ? `.p .title{font-size:clamp(${RULES.titleMinPx}px,var(--ts),${RULES.titleMaxPx || 200}px)!important;line-height:.82!important;letter-spacing:-.035em!important;white-space:normal!important;overflow-wrap:anywhere}
.p .kicker,.p .tag,.p .foot,.p .meta,.p .k,.p .sub,.p .note,.p .sp,.p dt,.p dd,.p .v,.p .chip{font-size:${RULES.notePx}px!important;line-height:1.55!important}`
    : `.p .title{line-height:.82!important;letter-spacing:-.035em!important;white-space:normal!important;overflow-wrap:anywhere}`;
  const css = `
html,body{height:100%}
body{background:#08090A;display:flex;justify-content:center;align-items:flex-start;overflow:hidden;min-height:100vh}
.p{position:relative;width:100%;max-width:560px;aspect-ratio:9/16;overflow:hidden;isolation:isolate;container-type:inline-size;
padding:var(--pad) var(--pad) 54px;background:var(--bg);color:var(--ink);font-family:var(--body);
--pad:32px;--bg:${pal.bg};--ink:${ink};--mute:${pal.mute};--accent:${pal.accent};--accent2:${pal.accent2};
--display:${t.display};--body:${t.body};--mono:${t.mono};--fw:${t.weight};--tr:${t.tracking};--tt:${t.transform};
--ts:${st.titleSize}px;--bw:${st.borderW}px;--r:${st.radius}px}
.p > *{position:relative;z-index:2}
.motif{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden}
.kicker,.tag,.foot,.meta,.k{font-family:var(--mono);font-size:9px;letter-spacing:.2em;text-transform:uppercase;line-height:1.5}
.kicker{color:var(--mute)}
.tag{border:1px solid var(--mute);padding:3px 7px;color:var(--ink)}
.title{font-family:var(--display);font-weight:var(--fw);letter-spacing:var(--tr);text-transform:var(--tt);word-break:break-word}
.sub{font-family:var(--body);font-size:12.5px;line-height:1.6;color:var(--mute)}
.note{font-size:11.5px;line-height:1.75;color:var(--ink);opacity:.82}
.sp{font-family:var(--mono);font-size:9px;letter-spacing:.14em;color:var(--accent);text-decoration:none;white-space:nowrap}
a{color:inherit}
${LAYOUTS[c.layout].css}
/* V3：为底部数据条让位（个别版式的固定页脚 / 内框需要上移） */
.p.l-frame .inner{padding-bottom:60px}
.p.l-collage .foot{bottom:54px}
${MOTIFS[c.motif]}
${st.css || ''}
${DECOR_CSS}
/* ===== 底线轨（evolution_rules.md）：只保底，不锁留白 / 字号 ===== */
.rules-grid{position:absolute;inset:0;z-index:1;pointer-events:none;opacity:${RULES.gridOpacity};
background-image:radial-gradient(circle,var(--ink) 0 .7px,transparent 1.05px);
background-size:calc(100% / ${RULES.gridColumns}) ${Math.max(8, Math.round(RULES.gridBaselinePx / 2))}px}
${typeRules}
${PHOTO_LAYER_CSS}
${VIZ_CSS}
${vizStyle(`${dateKey}|${c.layout}|${c.motif}`)}
${NOISE_CSS}
@media (prefers-reduced-motion:reduce){.motif::before,.motif::after,.p *{animation:none!important}}
`;
  const photoId = photoIdOf(c.photo);
  return `<!doctype html>
<html lang="zh-CN" data-style="${st.id}" data-layout="${c.layout}" data-motif="${c.motif}" data-palette="${pal.id}" data-treatment="${treat}" data-viz="${viz.join('+')}" data-slot="${c.slot || 1}" data-photo-source="Unsplash" data-photo-id="${photoId}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${c.date} · ${st.name} — HJ-POSTER / EVOLUTION</title>
${seoMeta(`${c.date} · ${st.name} — HJ-POSTER`, `archive/${c.file}`)}
<meta name="photo-source" content="Unsplash${photoId ? ` · ${photoId}` : ''}">
<meta name="design-style" content="${esc(`${st.id} / ${c.layout} / ${c.motif} / ${pal.id} / ${treat}`)}">
<link rel="stylesheet" href="../styles/style.css">
<link rel="stylesheet" href="../styles/hud.css">
<link rel="stylesheet" href="../styles/photo.css">
<link rel="stylesheet" href="../festival.css">
<style>${css}</style>
</head>
<body${festivalBodyClass(c.festival)}>
<!-- SELF-CONSTRAINT: ${PROMPT} -->
<!-- PIONEER-PROMPT: ${PIONEER_PROMPT} -->
<!-- BOTTOMLINE: overlap/overflow=${BOTTOMLINE.forbidOverlapOverflow ? 'forbid' : 'free'} · saturated-colors<=${BOTTOMLINE.maxSaturatedColors} · whitespace=${BOTTOMLINE.constrainWhitespace ? 'constrained' : 'free'} · type-scale=${BOTTOMLINE.constrainTypeScale ? `clamp ${RULES.titleMinPx}-${RULES.titleMaxPx || 200}px` : 'free'} · palette=${pal.id} · treatment=${treat} · viz=${viz.join('+')} · ink=${ink} (bg=${pal.bg}) -->
<!-- DESIGN: slot=${c.slot || 1}/3 · style=${st.id} · layout=${c.layout} · motif=${c.motif} · photo=Unsplash${photoId ? `/${photoId}` : ''} -->
<div class="p l-${LAYOUTS[c.layout].cls || c.layout}">
${photoLayer(c.photo || '', { treatment: treat })}
<div class="motif m-${c.motif}" aria-hidden="true"></div>
<div class="rules-grid" aria-hidden="true"></div>
${decorHTML(`${c.date}|${c.layout}|${c.idx}|${c.style.id}`)}
${LAYOUTS[c.layout].html(c)}
${vizDock(`${dateKey}|${c.layout}`, m, viz)}
<i class="noise-overlay" aria-hidden="true"></i>
</div>
<!-- HJ-POSTER / NO.${c.idx} · ${st.id} · layout=${c.layout} · motif=${c.motif} · palette=${pal.id} · treatment=${treat} · viz=${viz.join('+')} -->
${festivalHud(c.festival)}
<script src="../scripts/main.js" defer></script>
</body>
</html>
`;
}

/* 所有写盘前统一过“线条禁令”闸门：命中即抛错并拒绝落盘 */
function checked(html, where) {
  assertNoLinePatterns(html, where);
  return html;
}

/* ---------------------------- 统一站点导航注入（v8824） ----------------------------
 * 每日海报是自包含 HTML（内联 CSS/图片）。统一导航为：
 * 粒子实验室 / 今日海报 / 工作室 / 归档 / 作品集；今日海报直达 index.html?home=1#timeline。
 * 只有 products/YYYY-MM-DD/poster*.html 这类独立成片页注入导航并把「今日海报」标为当前页。
 * archive/poster_*.html 是首页 / 归档页缩略图 iframe 的源文档，保持纯海报、不注入导航，
 * 否则缩略图内部会出现第二条导航（外层页面已有唯一导航）。历史成片页保持原样。
 * ------------------------------------------------------------------------------- */
const POSTER_NAV_CSS = `<style data-hj-poster-nav="8824">
:root{--pnav-h:60px}
body.has-site-nav{padding-top:var(--pnav-h)!important}
.site-nav{position:fixed;inset:0 0 auto 0;z-index:2147483000;height:var(--pnav-h);display:flex;align-items:center;justify-content:space-between;gap:18px;padding:0 clamp(14px,3vw,44px);background:rgba(4,7,10,.94);-webkit-backdrop-filter:blur(18px) saturate(150%);backdrop-filter:blur(18px) saturate(150%);border-bottom:1px solid rgba(232,255,220,.14);box-shadow:0 8px 26px rgba(0,0,0,.22);color:#f4f8f9;font-family:"JetBrains Mono","SF Mono",Consolas,"Liberation Mono",monospace;letter-spacing:.16em;text-transform:uppercase;line-height:normal;text-align:left;-webkit-font-smoothing:antialiased}
.site-nav *{box-sizing:border-box}
.site-nav::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:1px;background:linear-gradient(90deg,transparent,#c9ff4f,transparent);opacity:.28;pointer-events:none}
.site-nav a{text-decoration:none}
.site-nav__brand{display:inline-flex;align-items:center;gap:10px;flex:0 0 auto;min-width:0;color:#f4f8f9;font-family:inherit;font-size:15px;font-weight:700;letter-spacing:.06em;line-height:1.5;white-space:nowrap}
.site-nav__mark{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;flex:0 0 auto;border:1px solid rgba(201,255,79,.6);border-radius:2px;color:#c9ff4f;background:rgba(201,255,79,.07);box-shadow:0 0 18px rgba(201,255,79,.10)}
.site-nav__mark svg{display:block;width:17px;height:17px}
.site-nav__brand-txt{color:#f4f8f9;font-size:15px;font-weight:700;letter-spacing:.06em;line-height:1.5}
.site-nav__brand-txt span{color:#c9ff4f}
.site-nav__brand-sub{margin-left:4px;color:#8fa1a8;font-size:7px;font-weight:400;letter-spacing:.18em;line-height:1.5}
.site-nav__links{display:flex;align-items:stretch;gap:0;min-width:0;margin-left:clamp(8px,2.4vw,32px)}
.site-nav__link{position:relative;display:inline-flex;align-items:center;height:var(--pnav-h);padding:0 13px;color:#b8c5ca;font-family:inherit;font-size:10px;font-weight:500;line-height:1.5;letter-spacing:.11em;text-decoration:none;text-transform:none;white-space:nowrap;border-bottom:2px solid transparent}
.site-nav__link:visited{color:#b8c5ca}
.site-nav__link:hover,.site-nav__link:focus-visible{color:#c9ff4f;background:rgba(201,255,79,.06);outline:none}
.site-nav__link.is-active,.site-nav__link.is-active:visited{color:#c9ff4f;background:rgba(201,255,79,.06);border-bottom-color:#c9ff4f}
.site-nav__new{display:inline-flex;align-items:center;justify-content:center;margin-right:5px;padding:1px 4px;border:1px solid #c9ff4f;border-radius:2px;color:#c9ff4f;background:rgba(201,255,79,.07);font-size:7px;font-weight:700;line-height:1.5;letter-spacing:.08em;text-transform:uppercase}
@media(max-width:960px){
.site-nav{gap:10px}
.site-nav__brand-sub{display:none}
.site-nav__links{margin-left:10px}
.site-nav__link{padding:0 9px;font-size:9.5px;letter-spacing:.08em}
}
@media(max-width:720px){
:root{--pnav-h:56px}
.site-nav{gap:8px;padding:0 clamp(12px,3vw,22px)}
.site-nav__brand{gap:8px}
.site-nav__mark{width:26px;height:26px}
.site-nav__mark svg{width:15px;height:15px}
.site-nav__brand-txt{font-size:13px}
.site-nav__links{margin-left:4px}
.site-nav__link{padding:0 7px;font-size:9px;letter-spacing:.05em}
.site-nav__new{margin-right:3px;padding:1px 2px;font-size:6px;letter-spacing:.03em}
}
@media(max-width:560px){
.site-nav{gap:6px;padding:0 12px}
.site-nav__brand{gap:0}
.site-nav__brand-txt,.site-nav__brand-sub{display:none}
.site-nav__mark{width:24px;height:24px}
.site-nav__mark svg{width:14px;height:14px}
.site-nav__links{flex:1 1 auto;justify-content:space-between;margin-left:2px;overflow-x:auto;scrollbar-width:none}
.site-nav__link{padding:0 4px;font-size:9px;letter-spacing:.02em}
.site-nav__new{margin-right:3px;padding:1px 2px;font-size:6px;letter-spacing:.03em}
}
@media(max-width:380px){
.site-nav__mark{width:22px;height:22px}
.site-nav__link{padding:0 3px;font-size:8.5px}
.site-nav__new{font-size:6px;padding:1px 2px;margin-right:2px}
}
@media print{.site-nav{display:none!important}body.has-site-nav{padding-top:0!important}}
</style>`;

function posterNavHTML(kind, dateStr) {
  const isProduct = kind === 'product';
  const up = isProduct ? '../../' : '../';
  const activeKey = isProduct ? 'today' : 'archive';
  const todayHref = `${up}index.html?home=1#timeline`;
  const brandMark = '<span class="site-nav__mark" aria-hidden="true"><svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M12 7H18V20H30V7H36V31L26 41H21V35H24L30 29V26H18V41H12Z" fill="currentColor"/></svg></span>';
  const items = [
    ['lab', 'particle-lab.html', '粒子实验室'],
    ['today', '', '今日海报'],
    ['resources', 'resources.html', '工作室'],
    ['archive', 'archive.html', '归档'],
    ['projects', 'projects.html', '作品集'],
  ];
  let h = '<nav class="site-nav" data-site-nav aria-label="全站导航 / Site navigation">'
    + `<a class="site-nav__brand" href="${up}index.html" aria-label="HJ.FORM 首页 / Home" translate="no">${brandMark}<span class="site-nav__brand-txt">HJ<span>.</span>FORM</span><span class="site-nav__brand-sub">COMPUTATIONAL ART</span></a>`
    + '<div class="site-nav__links">';
  for (const [key, file, label] of items) {
    const on = key === activeKey;
    if (key === 'today') {
      h += `<a class="site-nav__link site-nav__link--today${on ? ' is-active' : ''}" data-nav="today" href="${todayHref}"${on ? ' aria-current="page"' : ''}><span class="site-nav__new" aria-hidden="true">NEW</span><span class="site-nav__en">${label}</span></a>`;
    } else {
      h += `<a class="site-nav__link${on ? ' is-active' : ''}" data-nav="${key}" href="${up}${file}"${on ? ' aria-current="page"' : ''}><span class="site-nav__en">${label}</span></a>`;
    }
  }
  return h + '</div></nav>';
}

function injectPosterNav(html, kind, dateStr) {
  const src = String(html || '');
  if (kind === 'archive') {
    throw new Error(`[NAV-INJECT] ${kind}/${dateStr} 归档源文档用于缩略图，禁止注入导航`);
  }
  if (src.includes('data-site-nav')) return src;
  if (!/<\/head\s*>/i.test(src) || !/<body(?:\s[^>]*)?>/i.test(src)) {
    throw new Error(`[NAV-INJECT] ${kind}/${dateStr} 海报缺少 </head> 或 <body>，无法注入统一导航`);
  }
  const nav = posterNavHTML(kind, dateStr);
  let out = src.replace(/<\/head\s*>/i, (m) => `${POSTER_NAV_CSS}\n${m}`);
  out = out.replace(/<body([^>]*)>/i, (m, attrs) => {
    const cls = /\bclass\s*=\s*(["'])([^"']*)\1/i.exec(attrs);
    let nextAttrs = attrs;
    if (cls) nextAttrs = attrs.replace(cls[0], `class="${cls[2]} has-site-nav"`);
    else nextAttrs = `${attrs} class="has-site-nav"`;
    return `<body${nextAttrs}>\n${nav}`;
  });
  /* 圣诞限定版式复用本地 Great Vibes：归档页 ../assets/…，产物页再深一层 ../../assets/… */
  if (kind === 'product') {
    out = out.replaceAll('url("../assets/fonts/christmas-display.woff2")', 'url("../../assets/fonts/christmas-display.woff2")');
  }
  return out;
}

/* ---------------------------- 图库与产物 ---------------------------- */

function catOf(mod) {
  if (mod === 'SPATIAL' || mod === 'DATA') return { id: 'spatial', en: 'SPATIAL', color: '#ACE600' };
  if (mod === 'IP' || mod === 'UI' || mod === 'COLLAGE' || mod === 'GLITCH') return { id: 'ipui', en: 'IP &amp; UI', color: '#779E00' };
  return { id: 'typo', en: 'TYPOGRAPHY', color: '#CCFF00' };
}

function archiveCards(entries) {
  return entries
    .slice()
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module);
    })
    .map(e => {
      const mod = e.module || 'WEATHER';
      const meta = MODULES[mod] || MODULES.WEATHER;
      const cat = catOf(mod);
      /* 没有流派名时不再回落到模块名，避免首页出现一堆 WEATHER / SPATIAL 标题 */
      const title = e.styleName && e.styleName !== mod ? e.styleName : (meta.zh || mod);
      const titleZh = e.styleZh && e.styleZh !== mod ? e.styleZh : meta.en;
      const href = `detail.html?p=archive/${e.file}&amp;cat=${cat.id}&amp;style=${encodeURIComponent(title)}&amp;date=${e.date}&amp;module=${mod}`;
      return `    <a class="card" data-module="${mod}" data-title="${esc(title)}" data-cat="${cat.id}" style="--cat:${cat.color}" href="${href}">
      <span class="tag">${cat.en}</span>
      <div class="shot"><iframe data-src="archive/${e.file}" loading="lazy" tabindex="-1"></iframe></div>
      <div class="cap"><span class="cap-date"><b>${e.date.replace(/-/g, '.')}</b></span><span class="mch">${meta.en}</span><span class="cap-title">${esc(title)} · ${esc(titleZh)}</span></div>
    </a>`;
    })
    .join('\n');
}

/* minimal zip writer (stored, no deps) — products bundle */
function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zipStore(entries) {
  /* 时间戳跟随实际生成时间，不再写死 2026 年 */
  const now = new Date(Date.now() + 8 * 3600000);
  const D = (((now.getUTCFullYear() - 1980) & 0x7f) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate();
  const T = (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1);
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(0, 8); lh.writeUInt16LE(T, 10); lh.writeUInt16LE(D, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8); ch.writeUInt16LE(0, 10); ch.writeUInt16LE(T, 12); ch.writeUInt16LE(D, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, data);
    centrals.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

function collectProducts(dir, base = 'products', acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    /* 已下线作品单独留档，不再进入首页下载包。 */
    if (name === '_legacy') continue;
    const full = join(dir, name);
    const rel = `${base}/${name}`;
    if (statSync(full).isDirectory()) collectProducts(full, rel, acc);
    else if (/\.(html|svg)$/i.test(name) && name !== 'all_posters_bundle.zip') acc.push({ name: rel, data: readFileSync(full) });
  }
  return acc;
}

/* 把 ../styles/*.css 与 ../festival.css 内联进 HTML：
 * 历史海报与下载副本都不再依赖外部共享样式，改版式不会追溯改坏旧作。 */
/* 将共享样式中残留的“细线重复底纹”整体中和为 none：
 * 这些是站点级 HUD/扫描线/斜纹背景，不重写全局 css，只在海报内联副本里移除，
 * 避免旧规则以共享样式的形式漏进每一张海报。 */
function stripLinePatterns(css) {
  let out = css;
  for (;;) {
    const m = /repeating-(?:linear|radial)-gradient\s*\(/i.exec(out);
    if (!m) break;
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < out.length && depth > 0) {
      const ch = out[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      i++;
    }
    out = out.slice(0, m.index) + 'none' + out.slice(i);
  }
  return out;
}

function inlineSharedCss(html) {
  return html.replace(/<link\s+rel="stylesheet"\s+href="\.\.\/([^"]+)"\s*\/?>/g, (m, rel) => {
    const f = join(ROOT, rel);
    if (!existsSync(f)) return m;
    return `<style data-inlined="${rel}">\n${stripLinePatterns(readFileSync(f, 'utf8'))}\n</style>`;
  });
}

function dataUriFor(rel) {
  const f = join(ROOT, rel);
  if (!existsSync(f)) return '';
  const ext = extname(rel).slice(1).toLowerCase();
  const mime = ext === 'png' ? 'image/png'
    : ext === 'svg' ? 'image/svg+xml'
      : ext === 'webp' ? 'image/webp'
        : ext === 'gif' ? 'image/gif' : 'image/jpeg';
  return `data:${mime};base64,${readFileSync(f).toString('base64')}`;
}

/* 下载副本（products/）完全自包含：内联 CSS、图片转 data URI、去掉站点脚本 */
function toStandalone(html) {
  let out = inlineSharedCss(html)
    .replace(/<script\s+src="\.\.\/scripts\/[^"]+"[^>]*>\s*<\/script>\s*/g, '');
  out = out.replace(/src="\.\.\/(assets\/[^"]+)"/g, (m, rel) => {
    const uri = dataUriFor(rel);
    return uri ? `src="${uri}"` : m;
  });
  return out;
}

/* 把既有 products/*.html 就地升级为自包含副本，并重建 zip */
function rebuildProducts() {
  const base = join(ROOT, 'products');
  let n = 0;
  if (!existsSync(base)) return n;
  for (const day of readdirSync(base)) {
    if (day === '_legacy') continue;
    const d = join(base, day);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d)) {
      if (!/\.html$/i.test(f)) continue;
      const p = join(d, f);
      writeFileSync(p, toStandalone(readFileSync(p, 'utf8')), 'utf8');
      n++;
    }
  }
  writeFileSync(join(base, 'all_posters_bundle.zip'), zipStore(collectProducts(base)));
  return n;
}

function wheelHTML() {
  return WHEEL.map(x => {
    const s = SEASONS[x.season];
    const fg = x.ink === 'light' ? '#0B0B0C' : '#F5F6F4';
    return `    <div class="wheel-cell" style="--c:${x.hex};--fg:${fg}"
         data-month="${pad2(x.m)}" data-season="${x.season}">
      <span class="wc-top"><b>${pad2(x.m)}</b><i>${s.zh}</i></span>
      <span class="wc-name">${x.en}</span>
      <span class="wc-cn">${x.zh} · ${x.note}</span>
      <span class="wc-hex">${x.hex}</span>
    </div>`;
  }).join('\n');
}

/* ---------------------------- 主流程 ---------------------------- */

/* 定向重生成：仅用于按新规则替换指定旧作（显式文件清单，绝不批量覆盖） */
async function regenerate(listArg) {
  const wanted = [...new Set(String(listArg).split(',')
    .map(s => s.trim().replace(/^archive\//i, ''))
    .filter(Boolean))];
  let entries = scanArchive();
  /* 扫描只带 HTML 里能读到的字段；用旧 manifest 补齐天气/节气/节日等元数据，避免重生成时丢失历史上下文 */
  const prev = readManifest();
  const prevByFile = new Map((prev.entries || []).map(e => [e.file, e]));
  entries = entries.map(e => prevByFile.get(e.file) || e);
  const done = [], missing = [];
  for (const file of wanted) {
    const entry = entries.find(e => e.file === file);
    if (!entry) { missing.push(file); continue; }
    const dateStr = entry.date;
    const [y, m, d] = dateStr.split('-').map(Number);
    const module = entry.module || 'WEATHER';
    const mod = MODULES[module] || MODULES.WEATHER;
    const isModulePoster = module !== 'WEATHER';
    /* 模块海报（SPATIAL/IP/UI）不占用流派位，保留其 module 风格标识，避免污染 manifest */
    const style = isModulePoster
      ? {
        id: module.toLowerCase(), name: mod.en, zh: mod.zh, era: '', note: '',
        palette: { bg: '#0B0B0C', ink: '#EDEDE8', mute: '#7A817B', accent: mod.accent, accent2: '#EDEDE8' },
      }
      : (STYLES.find(s => s.id === entry.style) || STYLES[0]);
    const dom = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const term = nearestTerm(y, m, d);
    const holiday = holidayFor(dateStr);
    const node = holiday ? `${holiday} · HOLIDAY` : term ? termLabel(term) : 'NO NODE';
    const sponsor = process.env.SPONSOR_LINK
      || (JSON.parse(existsSync(join(ROOT, 'scripts', 'slots.json'))
        ? readFileSync(join(ROOT, 'scripts', 'slots.json'), 'utf8') : '{}').sponsor)
      || 'https://ifdian.net/a/weatherposter';
    const wx = entry.weather;
    const weatherLine = wx && wx.temp != null
      ? `长沙 ${Math.round(wx.temp)}°C ${wx.cond || ''} · HUM ${wx.hum ?? '--'}% · WIND ${wx.wind ?? '--'} KM/H`
      : '长沙 · 气象数据待同步';
    const ctx = {
      module, moduleZh: mod.zh, accent: mod.accent,
      dateStr, file, style,
      layout: entry.layout,
      motif: entry.motif,
      kicker: `HJ-POSTER / ${module}`,
      date: `${y}.${pad2(m)}.${pad2(d)}`,
      day: pad2(d),
      title: style.name.toUpperCase(),
      sub: `${style.zh} · ${style.era} · ${WEEK_ZH[dom]}`,
      note: style.note || '',
      node, weather: weatherLine,
      idx: entry.idx,
      foot: `NO.${entry.idx} · ${WEEK_EN[dom].slice(0, 3)} · ${MONTH_EN[m - 1]}`,
      sponsor,
      festival: festivalFor(dateStr),
      y, m, d, dom,
    };
    ctx.pal = paletteFor(dateStr);
    ctx.treat = treatmentFor(dateStr);
    ctx.viz = vizFor(dateStr);
    ctx.metrics = metricsOf(entry.weather, dateStr);
    ctx.photo = NO_PHOTO_MODULES.has(module)
      ? ''
      : (await fetchPhoto(`${posterSeedFor(dateStr, file, style.id)}|module-photo`, {
        cacheScope: { dateStr, styleId: style.id, posterId: file },
      })) || pickPhoto(`${posterSeedFor(dateStr, file, style.id)}|module-pool`);
    const html = renderModule(ctx);
    const out = inlineSharedCss(html);
    assertNoLinePatterns(out, file);
    writeFileSync(join(ARCDIR, file), out, 'utf8');
    Object.assign(entry, {
      ...(isModulePoster
        ? { style: module.toLowerCase(), styleName: mod.en, styleZh: mod.zh }
        : { style: style.id, styleName: style.name, styleZh: style.zh }),
      layout: ctx.layout, motif: ctx.motif, photo: ctx.photo,
      palette: ctx.pal.id, treatment: ctx.treat, viz: ctx.viz.join('+'),
    });
    /* 仅模块海报存在唯一的 products 副本；WEATHER 同日多张共用 poster-weather.html，绝不覆盖 */
    const pdir = join(ROOT, 'products', dateStr);
    const pfile = `poster-${module.toLowerCase()}.html`;
    if (isModulePoster && existsSync(join(pdir, pfile))) writeFileSync(join(pdir, pfile), toStandalone(html), 'utf8');
    done.push({ file, style: style.id, layout: ctx.layout, motif: ctx.motif });
  }
  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module);
  });
  const manifest = { version: 1, constraint: PROMPT, bottomline: BOTTOMLINE, entries };
  writeFileSync(join(ARCDIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  writeFileSync(join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  rebuildIndex(entries);
  console.log(JSON.stringify({ regenerated: done, missing }, null, 2));
  if (missing.length) process.exitCode = 2;
  return { done, missing };
}

/* 只刷新指定日期的既有 V5 作品：复用已存档的天气与本地图片，
 * 不联网、不增删条目；三张先在内存全部通过检查，再一起落盘。 */
async function refreshV5Date(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw new Error(`[REFRESH-V5] 无效日期 ${dateStr}`);
  const prev = readManifest();
  const entries = Array.isArray(prev.entries) ? prev.entries.slice() : [];
  const targets = entries
    .filter(e => e.date === dateStr && existsSync(join(ARCDIR, e.file)))
    .sort((a, b) => slotOf(a) - slotOf(b));
  if (!targets.length) throw new Error(`[REFRESH-V5] ${dateStr} 没有可刷新作品`);
  const sponsor = process.env.SPONSOR_LINK
    || (JSON.parse(existsSync(join(ROOT, 'scripts', 'slots.json'))
      ? readFileSync(join(ROOT, 'scripts', 'slots.json'), 'utf8') : '{}').sponsor)
    || 'https://ifdian.net/a/weatherposter';
  const usedV5 = {
    compositions: new Set(), arts: new Set(), palettes: new Set(), materials: new Set(), signatures: [],
  };
  const updates = [];
  for (const old of targets) {
    const style = STYLES.find(s => s.id === old.style);
    if (!style) throw new Error(`[REFRESH-V5] 未找到流派 ${old.style}`);
    const wx = old.weather || { temp: old.temp, cond: old.cond };
    const photo = old.photo && existsSync(join(ROOT, old.photo)) ? old.photo : null;
    const posterSeed = posterSeedFor(dateStr, old.file, style.id);
    const ctx = fillCtx({
      dateStr, file: old.file, module: 'WEATHER', style,
      layout: old.layout, motif: old.motif, idx: old.idx, wx, photo, sponsor,
      slot: slotOf(old),
    });
    ctx.posterSeed = posterSeed;
    ctx.posterId = old.file;
    const v5 = planV5Slot({
      ctx, style, dateStr, entries, used: usedV5, wx,
      /* 复用该日已归档的真实观测；V5 将其规范化写成 archive-fallback。 */
      weatherSource: 'archive-fallback', maxCandidates: 4, remoteMaterial: null,
      posterId: old.file, posterSeed, direction: old.direction || null,
      materialMode: 'auto',
    });
    if (!v5.chosen) throw new Error(`[REFRESH-V5] ${old.file}: ${v5.reason}`);
    const chosen = v5.chosen;
    const html = checked(chosen.html, old.file);
    updates.push({ old, ctx, chosen, html });
    usedV5.compositions.add(chosen.composition);
    usedV5.arts.add(chosen.art.kind);
    usedV5.palettes.add(chosen.palette.id);
    if (chosen.material) usedV5.materials.add(chosen.material.id);
    if (chosen.signature) usedV5.signatures.push(chosen.signature);
  }
  for (const { old, ctx, chosen, html } of updates) {
    writeFileSync(join(ARCDIR, old.file), html, 'utf8');
    const pdir = join(ROOT, 'products', dateStr);
    const pfile = slotOf(old) === 1 ? 'poster.html' : `poster-${slotOf(old)}.html`;
    mkdirSync(pdir, { recursive: true });
    writeFileSync(join(pdir, pfile),
      checked(injectPosterNav(chosen.html, 'product', dateStr), pfile), 'utf8');
    Object.assign(old, {
      engine: V5_VERSION, posterId: chosen.posterId, seed: chosen.posterSeed,
      fingerprints: chosen.fingerprints || null,
      /* 无底图时规划器会降级为中性版式；此时 HTML 的 direction 为空，
       * manifest 不能沿用旧方向，否则归档校验与实际版式冲突。 */
      direction: chosen.direction && chosen.html.includes(`data-direction="${chosen.direction}"`)
        ? chosen.direction : null,
      school: chosen.school.id, composition: chosen.composition,
      artKind: chosen.art.kind, design: chosen.design,
      palette: ctx.pal.id, treatment: ctx.treat, viz: ctx.viz.join('+'),
      layout: ctx.layout, motif: ctx.motif,
    });
  }
  const manifest = {
    ...prev, engine: V5_VERSION, entries,
  };
  writeFileSync(join(ARCDIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  writeFileSync(join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  rebuildIndex(entries);
  rebuildProducts();
  const check = validateDayArchive(dateStr, entries);
  if (!check.ok) throw new Error(`[REFRESH-V5] ${check.errors.join('; ')}`);
  const done = updates.map(({ old, chosen }) => ({
    file: old.file, engine: V5_VERSION, score: chosen.score.total,
    composition: chosen.composition, artKind: chosen.art.kind,
    school: chosen.school.id, direction: chosen.direction,
  }));
  console.log(JSON.stringify({ refreshed: dateStr, count: done.length, posters: done }, null, 2));
  return done;
}

/* 保守退场白名单（由 2026-12-24 的 V5 结构聚类审计得出）：
 * 同一 photo-editorial 家族保留高分代表作；photo-collage 只退最低分旧稿。
 * 仅移出在展索引和下载包，文件改名留档，不物理删除，也不触碰其他日期。 */
const RETIRE_LOW_VALUE = Object.freeze([
  ['2026-12-15', 'poster_20261215.html', 'photo-editorial 同版式 11 作中较低分旧稿'],
  ['2026-12-14', 'poster_20261214.html', 'photo-editorial 同版式 11 作中较低分旧稿'],
  ['2026-12-21', 'poster_20261221.html', 'photo-editorial 同版式 11 作中较低分旧稿'],
  ['2026-12-17', 'poster_20261217.html', 'photo-editorial 同版式 11 作中较低分旧稿'],
  ['2026-12-18', 'poster_20261218.html', 'photo-editorial 同版式 11 作中较低分旧稿'],
  ['2026-12-19', 'poster_20261219.html', 'photo-editorial 同版式 11 作中较低分旧稿'],
  ['2026-12-16', 'poster_20261216.html', 'photo-editorial 同版式 11 作中最低分旧稿'],
  ['2026-12-19', 'poster_20261219-2.html', 'asymmetric/photo-collage 四作中较低分旧稿'],
  ['2026-12-20', 'poster_20261220-2.html', 'asymmetric/photo-collage 四作中最低分旧稿'],
  ['2026-12-17', 'poster_20261217-2.html', 'photo-collage 低分旧稿，主线由新版重构'],
]);

function moveToLegacy(from, to) {
  if (!existsSync(from)) return null;
  mkdirSync(dirname(to), { recursive: true });
  let dest = to;
  for (let n = 2; existsSync(dest); n += 1) dest = to.replace(/(\.[^.]+)$/, `-${n}$1`);
  renameSync(from, dest);
  return dest;
}

function retireLowValue() {
  const prev = readManifest();
  const kept = [];
  const newlyRetired = [];
  const wanted = new Map(RETIRE_LOW_VALUE.map(([date, file, reason]) => [`${date}/${file}`, reason]));
  for (const entry of prev.entries || []) {
    const reason = wanted.get(`${entry.date}/${entry.file}`);
    if (!reason) { kept.push(entry); continue; }
    const arcFrom = join(ARCDIR, entry.file);
    const arcTo = join(ARCDIR, '_legacy', entry.date, entry.file);
    const movedArchive = moveToLegacy(arcFrom, arcTo);
    const pfile = slotOf(entry) === 1 ? 'poster.html' : `poster-${slotOf(entry)}.html`;
    const prodFrom = join(ROOT, 'products', entry.date, pfile);
    const prodTo = join(ROOT, 'products', '_legacy', entry.date, pfile);
    const movedProduct = moveToLegacy(prodFrom, prodTo);
    newlyRetired.push({
      file: entry.file, date: entry.date, slot: entry.slot || 1,
      style: entry.styleName || entry.style, styleZh: entry.styleZh || '',
      composition: entry.composition || '', artKind: entry.artKind || entry.motif || '',
      score: entry.design && entry.design.score ? entry.design.score.total : null,
      fingerprints: entry.fingerprints || null, deprecated: true, reason,
      legacyPath: movedArchive ? `archive/_legacy/${entry.date}/${movedArchive.split(/[\\/]/).pop()}` : arcTo,
      productLegacyPath: movedProduct ? `products/_legacy/${entry.date}/${movedProduct.split(/[\\/]/).pop()}` : prodTo,
    });
    wanted.delete(`${entry.date}/${entry.file}`);
  }
  /* 二次执行时已退场条目不在 entries，白名单剩余项视为已处理。 */
  const ledgerPath = join(ARCDIR, '_legacy', 'retired.json');
  let oldLedger = { version: 1, policy: 'archive-only', entries: [] };
  try { oldLedger = JSON.parse(readFileSync(ledgerPath, 'utf8')); } catch {}
  const merged = new Map((oldLedger.entries || []).map(e => [`${e.date}/${e.file}`, e]));
  for (const e of newlyRetired) merged.set(`${e.date}/${e.file}`, e);
  const ledger = {
    version: 1, updatedAt: new Date().toISOString(), policy: 'archive-only',
    note: '历史源文件与自包含副本仅改名留档；从在展清单、首页/归档入口及下载包移出。',
    entries: [...merged.values()],
  };
  mkdirSync(dirname(ledgerPath), { recursive: true });
  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), 'utf8');
  const manifest = { ...prev, entries: kept, retired: ledger.entries };
  writeFileSync(join(ARCDIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  writeFileSync(join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  rebuildIndex(kept);
  const rebuilt = rebuildProducts();
  const bundleEntries = collectProducts(join(ROOT, 'products'));
  const out = {
    removedThisRun: newlyRetired.length, retained: kept.length,
    retiredTotal: ledger.entries.length, legacyDir: 'archive/_legacy',
    bundleFiles: bundleEntries.length, rebuiltProducts: rebuilt,
    removed: newlyRetired.map(e => ({ date: e.date, file: e.file, score: e.score, reason: e.reason })),
  };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

async function main() {
  const dateStr = arg('date') || todayCN();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      || Number.isNaN(Date.parse(`${dateStr}T00:00:00Z`))
      || new Date(`${dateStr}T00:00:00Z`).toISOString().slice(0, 10) !== dateStr) {
    throw new Error(`[DATE] 无效日期 ${dateStr}，需为真实存在的 YYYY-MM-DD（北京时间）`);
  }
  console.log(`[RULES] ${rulesDoc ? 'design_rules.md' : 'builtin'} · hero>=${RULES.titleMinPx}px · note=${RULES.notePx}px · whitespace>=${Math.round(RULES.whitespaceMin * 100)}% · accent<=${RULES.accentMax} · grid=${RULES.gridColumns}col/${RULES.gridBaselinePx}px`);
  console.log(`[STYLES] ${STYLES.length} 流派（styles.json ${MAP.styles.length} + master ${MASTER_STYLES.length}）`);
  console.log(`[DAILY] 每天 ${DAILY_POSTER_COUNT} 张 · 同日 style / layout / motif 强制互异`);

  const [y, m, d] = dateStr.split('-').map(Number);
  const dom = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const term = nearestTerm(y, m, d);
  const holiday = holidayFor(dateStr);
  const node = holiday ? `${holiday} · HOLIDAY` : term ? termLabel(term) : 'NO NODE';
  const ymd = dateStr.replace(/-/g, '');
  const suffix = arg('suffix') || '';
  const previewPath = arg('preview');
  if (!DRY && !previewPath && dateStr > todayCN()) {
    throw new Error(`[DATE] 拒绝生成未来日期 ${dateStr}（北京时间今天 ${todayCN()}）`);
  }

  /* 扫描档案，并用旧 manifest 补齐天气 / 照片等 scanArchive 读不到的元数据 */
  const prevManifest = readManifest();
  const prevByFile = new Map((prevManifest.entries || []).map(e => [e.file, e]));
  let entries = scanArchive().map(e => prevByFile.get(e.file) || e);
  let maxIdx = entries.reduce((n, e) => Math.max(n, parseInt(e.idx, 10) || 0), 0);
  const existingFiles = new Set([
    ...archiveFilesForDate(dateStr),
    /* manifest 里残留、但磁盘文件已缺失的记录不能算“已存在”，否则补档会被跳过。 */
    ...entries
      .filter(e => e.date === dateStr && e.file && existsSync(join(ARCDIR, e.file)))
      .map(e => e.file),
  ]);

  /* 完整归档直接成功退出：不重抓天气、不重写文件、不产生重复提交。 */
  const initialDay = validateDayArchive(dateStr, entries);
  if (initialDay.ok) {
    const complete = {
      date: dateStr,
      complete: true,
      created: 0,
      skipped: initialDay.files.length,
      files: initialDay.files,
      archives: entries.length,
    };
    console.log(`[COMPLETE] ${dateStr} 已有 3 张有效海报，跳过生成`);
    console.log(JSON.stringify(complete, null, 2));
    return complete;
  }

  const sponsor = process.env.SPONSOR_LINK
    || (JSON.parse(existsSync(join(ROOT, 'scripts', 'slots.json'))
      ? readFileSync(join(ROOT, 'scripts', 'slots.json'), 'utf8') : '{}').sponsor)
    || 'https://ifdian.net/a/weatherposter';

  /* 正式生成必须取得与目标日期一致的真实观测；失败重试后仍不可用则走存档兜底或明确失败。 */
  const festive = isChristmasDate(dateStr);
  const official = !DRY && !previewPath;
  if (festive && official && dateStr !== todayCN()) {
    throw new Error('圣诞正式版仅在北京时间 12 月 25 日生成。预览请使用 --dry 或 --preview。');
  }
  if (festive && suffix && !['1', '2', '3'].includes(suffix)) {
    throw new Error('圣诞限定只支持 1、2、3 三个版位');
  }
  let w = null;
  let weatherSource = 'missing';
  if (festive && !official && dateStr !== todayCN()) {
    w = simulatedWeather(dateStr);
    weatherSource = 'simulation';
  } else if (process.env.HJ_OFFLINE === '1') {
    console.error('[offline] HJ_OFFLINE=1，跳过天气请求');
  } else {
    try { w = await weather(); weatherSource = 'open-meteo'; }
    catch (e) { console.error(`[warn] weather unavailable: ${e.message} — 继续无气象数据渲染`); }
  }
  if (w && official && (w.observation?.slice(0, 10) !== dateStr || w.forecastDate !== dateStr)) {
    console.error(`[DATE-FAIL] ${dateStr} 天气观测日期不匹配：observation=${w.observation || 'missing'} forecast=${w.forecastDate || 'missing'} — 丢弃该响应`);
    w = null;
    weatherSource = 'missing';
  }
  if (festive && official && (w?.observation?.slice(0, 10) !== dateStr || w?.forecastDate !== dateStr
      || ![w.temp, w.wind, w.hum, w.feels, w.min, w.max, w.code].every(Number.isFinite))) {
    throw new Error('缺少圣诞当天长沙天气，跳过写入，等待备用调度重试。');
  }
  if (!w) {
    const prev = (prevManifest.entries || []).find(e =>
      e.date === dateStr && e.weather && e.weather.temp != null);
    if (prev) {
      w = {
        temp: prev.weather.temp,
        cond: prev.weather.cond || '',
        hum: prev.weather.hum,
        wind: prev.weather.wind,
        feels: prev.weather.feels == null ? null : prev.weather.feels,
        max: prev.weather.max == null ? null : prev.weather.max,
        min: prev.weather.min == null ? null : prev.weather.min,
        code: null,
      };
      weatherSource = 'archive-fallback';
    }
  }
  if (!w && dateStr < todayCN()) {
    try {
      const aw = await archiveWeather(dateStr);
      if (aw && aw.temp != null) {
        w = { ...aw };
        weatherSource = 'archive-fallback';
      }
    } catch (e) {
      console.error(`[warn] archive weather unavailable for ${dateStr}: ${e.message}`);
    }
  }
  const wx = w ? {
    temp: w.temp,
    cond: w.cond || (w.code != null && WMO[w.code] ? WMO[w.code][0] : ''),
    hum: w.hum,
    wind: w.wind,
    feels: w.feels == null ? null : w.feels,
    max: w.max == null ? null : w.max,
    min: w.min == null ? null : w.min,
    code: w.code == null ? null : w.code,
  } : null;

  /* 正式生成必须使用真实天气；缺失时明确失败，不用占位/测试数据冒充成功。 */
  if (!DRY && !previewPath) {
    const weatherOk = wx
      && wx.temp != null && wx.hum != null && wx.wind != null
      && (weatherSource === 'open-meteo' || weatherSource === 'archive-fallback');
    if (!weatherOk) {
      const reason = `real weather unavailable (source=${weatherSource})`;
      console.error(`[WEATHER-FAIL] ${dateStr} ${reason} — 拒绝生成无真实气象数据的正式海报`);
      process.exitCode = 1;
      return { date: dateStr, error: reason, created: 0, skipped: 0, archives: entries.length };
    }
  }

  if (!DRY && !previewPath) {
    writeFileSync(join(ROOT, 'environment.json'), JSON.stringify({
      date: dateStr,
      city: CITY.zh,
      cityId: CITY.id,
      lat: CITY.lat,
      lon: CITY.lon,
      timezone: CITY.tz,
      wx: WX_CLASS(w ? w.code : null),
      temp: w ? w.temp : null,
      cond: w ? (w.cond || (w.code != null && WMO[w.code] ? WMO[w.code][0] : '')) : '',
      hum: w ? w.hum : null,
      wind: w ? w.wind : null,
      updated: new Date().toISOString(),
    }, null, 2), 'utf8');
  }

  /* 每日 3 张；--suffix 保留单张定向生成能力，便于手工补档 */
  const plans = suffix
    ? (festive
      ? [christmasPlans(3, dateStr)[Number(suffix) - 1]]
      : (() => {
      const chosen = pick(entries, dateStr);
      return [{
        slot: 1,
        style: chosen.style,
        layout: chosen.layout,
        motif: chosen.motif,
        pal: paletteFor(dateStr),
        treat: treatmentFor(dateStr),
        viz: vizFor(dateStr),
        direction: directionForSlot(1),
        file: `poster_${ymd}-${suffix}.html`,
      }];
    })())
    : dailySlots(entries, dateStr);

  if (DRY) {
    const dry = {
      dry: true,
      date: dateStr,
      count: plans.length,
      node,
      weather: wx,
      plans: plans.map(p => ({
        slot: p.slot,
        file: p.file || dailyPosterFile(dateStr, p.slot),
        style: p.style.id,
        styleName: p.style.name,
        layout: p.layout,
        motif: p.motif,
        palette: p.pal.id,
        treatment: p.treat,
        viz: p.viz,
        direction: p.direction,
        exists: existingFiles.has(p.file || dailyPosterFile(dateStr, p.slot)),
      })),
    };
    console.log(JSON.stringify(dry, null, 2));
    return dry;
  }

  const usedPhotos = new Set(
    (prevManifest.entries || [])
      .filter(e => e.date === dateStr && e.photo)
      .map(e => e.photo),
  );

  /* --preview：只输出指定文件，不写档案、不改 manifest / 首页 */
  if (previewPath) {
    const plan = plans.find(item => item.slot === Number(arg('slot'))) || plans[0];
    const idx = pad3(maxIdx + 1);
    const posterId = plan.file || dailyPosterFile(dateStr, plan.slot);
    const xmasDay = isChristmasDate(dateStr);
    const photo = xmasDay ? null : await dailyPhoto(dateStr, plan.slot, plan.style.id, usedPhotos, posterId);
    const ctx = fillCtx({
      dateStr, file: plan.file || dailyPosterFile(dateStr, plan.slot),
      module: 'WEATHER', style: plan.style, layout: plan.layout, motif: plan.motif,
      idx, wx, photo, sponsor,
      pal: plan.pal, treat: plan.treat, viz: plan.viz, slot: plan.slot,
    });
    const remoteMaterial = xmasDay ? null : await materialRemoteFor(plan.style, dateStr, plan.slot, posterId);
    const v5 = planV5Slot({
      ctx, style: plan.style, dateStr, entries, used: {},
      wx, weatherSource, maxCandidates: 4, remoteMaterial, posterId,
      direction: plan.direction,
    });
    if (!v5.chosen) {
      const reason = `no-qualified-candidate: ${v5.reason}`;
      console.error(`[V5] ${dateStr} slot ${plan.slot} ${reason}`);
      return { preview: previewPath, date: dateStr, slot: plan.slot, error: reason };
    }
    const full = join(ROOT, previewPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, checked(v5.chosen.html, previewPath), 'utf8');
    const pv = {
      preview: previewPath, date: dateStr, slot: plan.slot,
      style: plan.style.id, layout: v5.chosen.composition, motif: v5.chosen.art.kind,
      school: v5.chosen.school.id, score: v5.chosen.score.total,
      engine: V5_VERSION, direction: v5.direction || plan.direction,
    };
    console.log(JSON.stringify(pv));
    return pv;
  }

  const created = [];
  const skipped = [];
  const usedV5 = { compositions: new Set(), arts: new Set(), palettes: new Set(), materials: new Set(), signatures: [] };

  for (const plan of plans) {
    const file = plan.file || dailyPosterFile(dateStr, plan.slot);
    if (existingFiles.has(file)) {
      skipped.push({ file, slot: plan.slot, reason: '档案已存在 — 跳过生成，不覆盖旧作' });
      console.log(`[SKIP] archive/${file} 已存在，跳过`);
      continue;
    }

    const idxNum = maxIdx + 1;
    const idx = pad3(idxNum);
    const posterId = plan.file || dailyPosterFile(dateStr, plan.slot);
    const xmasDay = isChristmasDate(dateStr);
    const photo = xmasDay ? null : await dailyPhoto(dateStr, plan.slot, plan.style.id, usedPhotos, posterId);
    const ctx = fillCtx({
      dateStr,
      file,
      module: 'WEATHER',
      style: plan.style,
      layout: plan.layout,
      motif: plan.motif,
      idx,
      wx,
      photo,
      sponsor,
      pal: plan.pal,
      treat: plan.treat,
      viz: plan.viz,
      slot: plan.slot,
    });

    const remoteMaterial = xmasDay ? null : await materialRemoteFor(plan.style, dateStr, plan.slot, posterId);
    const v5 = planV5Slot({
      ctx, style: plan.style, dateStr, entries, used: usedV5,
      wx, weatherSource, maxCandidates: 4, remoteMaterial, posterId,
      direction: plan.direction,
    });
    if (!v5.chosen) {
      const reason = `no-qualified-candidate: ${v5.reason}`;
      skipped.push({ file, slot: plan.slot, reason });
      console.error(`[V5-SKIP] ${dateStr} slot ${plan.slot} ${reason}`);
      continue;
    }
    const chosen = v5.chosen;

    mkdirSync(ARCDIR, { recursive: true });
    try {
      /* 归档源文档同时被首页 / 归档缩略图 iframe 引用：保持纯海报，不注入站内导航。 */
      writeFileSync(join(ARCDIR, file), checked(chosen.html, file), { encoding: 'utf8', flag: 'wx' });
    } catch (err) {
      if (err && err.code === 'EEXIST') {
        skipped.push({ file, slot: plan.slot, reason: '排他创建发现同名档案 — 跳过，不覆盖旧作' });
        console.error(`[SKIP] archive/${file} 已存在，排他创建拒绝覆盖`);
        continue;
      }
      throw err;
    }
    maxIdx = idxNum;
    usedV5.compositions.add(chosen.composition);
    usedV5.arts.add(chosen.art.kind);
    usedV5.palettes.add(chosen.palette.id);
    if (chosen.material) usedV5.materials.add(chosen.material.id);
    if (chosen.signature) usedV5.signatures.push(chosen.signature);

    const photoId = photoIdOf(photo);
    const rec = {
      date: dateStr,
      file,
      module: 'WEATHER',
      style: ctx.style.id,
      styleName: ctx.style.name,
      styleZh: ctx.style.zh,
      layout: ctx.layout,
      motif: ctx.motif,
      idx,
      slot: plan.slot,
      dailyCount: DAILY_POSTER_COUNT,
      engine: V5_VERSION,
      posterId: chosen.posterId,
      seed: chosen.posterSeed,
      fingerprints: chosen.fingerprints || null,
      direction: chosen.direction || plan.direction,
      school: chosen.school.id,
      composition: chosen.composition,
      artKind: chosen.art.kind,
      design: chosen.design,
      season: SEASONS[seasonOfMonth(m)].en,
      /* 存档天气：详情页读取这里的值，不再显示「今天」的实时天气 */
      weather: wx ? {
        temp: wx.temp, cond: wx.cond, hum: wx.hum, wind: wx.wind,
        feels: wx.feels == null ? null : wx.feels,
        max: wx.max == null ? null : wx.max,
        min: wx.min == null ? null : wx.min,
      } : null,
      temp: wx ? Math.round(wx.temp) : null,
      cond: wx ? wx.cond : '',
      term: term ? term.name : '',
      festival: holiday || '',
      photo,
      photoSource: xmasDay ? 'Inline SVG · Christmas Limited 2026' : `Unsplash${photoId ? ` / ${photoId}` : ''}`,
      palette: ctx.pal.id,
      treatment: ctx.treat,
      viz: ctx.viz.join('+'),
    };
    entries.push(rec);
    existingFiles.add(file);
    created.push({
      slot: plan.slot,
      file: `archive/${file}`,
      style: `${ctx.style.name} / ${ctx.style.zh}`,
      styleId: ctx.style.id,
      school: chosen.school.id,
      composition: chosen.composition,
      layout: chosen.composition,
      motif: chosen.art.kind,
      artKind: chosen.art.kind,
      palette: chosen.palette.id,
      treatment: chosen.art.kind,
      viz: chosen.art.kind,
      score: chosen.score,
      engine: V5_VERSION,
      direction: chosen.direction || plan.direction,
      photo,
      idx,
    });

    /* products/YYYY-MM-DD —— 每个 slot 一份自包含副本；排他创建，不覆盖既有 */
    const pdir = join(ROOT, 'products', dateStr);
    const pfile = plan.slot === 1 ? 'poster.html' : `poster-${plan.slot}.html`;
    if (!existsSync(join(pdir, pfile))) {
      mkdirSync(pdir, { recursive: true });
      try {
        writeFileSync(join(pdir, pfile), checked(injectPosterNav(chosen.html, 'product', dateStr), pfile), { encoding: 'utf8', flag: 'wx' });
      } catch (err) {
        if (!(err && err.code === 'EEXIST')) throw err;
      }
    }
    console.log(`[POSTER] ${dateStr} ${plan.slot}/${DAILY_POSTER_COUNT} · ${plan.direction} · archive/${file} · ${ctx.style.name} / ${ctx.style.zh} · ${chosen.composition}/${chosen.art.kind} · score ${chosen.score.total} · ${chosen.palette.id}`);
  }

  if (created.length) {
    entries.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return slotOf(a) - slotOf(b)
        || MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module);
    });
    const manifest = {
      version: prevManifest.version || 1,
      engine: V5_VERSION,
      dailyCount: DAILY_POSTER_COUNT,
      constraint: PROMPT,
      bottomline: BOTTOMLINE,
      entries,
    };
    writeFileSync(join(ARCDIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
    /* 首页月度日历通过根目录 manifest.json 读取，保持与归档清单同步 */
    writeFileSync(join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    rebuildIndex(entries);

    const bundle = collectProducts(join(ROOT, 'products'));
    writeFileSync(join(ROOT, 'products', 'all_posters_bundle.zip'), zipStore(bundle));
  }

  const dayCheck = validateDayArchive(dateStr, entries);
  if (!dayCheck.ok) {
    for (const err of dayCheck.errors) console.error(`[INTEGRITY] ${err}`);
    console.error(`[INTEGRITY-FAIL] ${dateStr} 当日归档不完整（created=${created.length}, skipped=${skipped.length}）`);
    process.exitCode = 1;
  }

  const out = {
    date: dateStr,
    cadence: `每天 ${DAILY_POSTER_COUNT} 张`,
    complete: dayCheck.ok,
    created: created.length,
    skipped: skipped.length,
    files: created,
    skippedFiles: skipped,
    integrityErrors: dayCheck.errors,
    archives: entries.length,
    weather: wx ? `${wx.temp}°C` : null,
    node,
  };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

/* ---------------------- 多模块渲染（SPATIAL / IP / UI） ---------------------- */

function shellPage(o) {
  const dateKey = o.date || '';
  const pal = o.pal || paletteFor(dateKey);
  const treat = o.treat || treatmentFor(dateKey);
  const viz = o.viz || vizFor(dateKey);
  const m = o.metrics || metricsOf(o.weather, dateKey);
  const ink = readableInk(pal.bg, pal.ink);
  return `<!doctype html>
<html lang="zh-CN" data-module="${o.module}" data-style="${o.module.toLowerCase()}" data-layout="module" data-motif="module" data-palette="${pal.id}" data-treatment="${treat}" data-viz="${viz.join('+')}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>HJ-POSTER · ${o.module} · ${o.date}</title>
${seoMeta(`HJ-POSTER · ${o.module} · ${o.date}`, `archive/${o.file}`)}
<link rel="stylesheet" href="../styles/style.css">
<link rel="stylesheet" href="../styles/hud.css">
<link rel="stylesheet" href="../styles/photo.css">
<link rel="stylesheet" href="../festival.css">
<style>
html,body{height:100%}
body{background:#08090A;display:flex;justify-content:center;align-items:flex-start;overflow:hidden;min-height:100vh}
.p{position:relative;width:100%;max-width:560px;aspect-ratio:9/16;overflow:hidden;isolation:isolate;container-type:inline-size;
padding:32px 32px 54px;background:var(--bg);color:var(--ink);
--pad:32px;--bg:${pal.bg};--ink:${ink};--mute:${pal.mute};--acc:${pal.accent};--accent:${pal.accent};--accent2:${pal.accent2};
font-family:"Helvetica Neue",Helvetica,Arial,"PingFang SC","Microsoft YaHei",sans-serif}
.p>*{position:relative;z-index:2}
.grid-bg{position:absolute;inset:0;z-index:0;pointer-events:none;opacity:.16;
background-image:radial-gradient(circle,var(--ink) 0 .8px,transparent 1.1px);
background-size:calc(100% / 12) 16px}
.k,.kicker{font-family:"Courier New",monospace;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--mute);line-height:1.55}
.title{font-size:80px;line-height:.82;letter-spacing:-.045em;font-weight:800;text-transform:uppercase;margin:14px 0 0}
.zh{font-size:11px;letter-spacing:.22em;color:var(--acc);text-transform:uppercase;margin-top:10px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.rule{height:1px;background:currentColor;opacity:.22;margin:18px 0}
.foot{position:absolute;left:32px;right:32px;bottom:56px;display:flex;justify-content:space-between;align-items:flex-end;gap:10px}
.bar{display:flex;gap:2px;height:10px;align-items:flex-end}
.bar i{display:block;width:2px;background:var(--ink);opacity:.55}
${o.extraCss || ''}
${DECOR_CSS}
${PHOTO_LAYER_CSS}
${VIZ_CSS}
${vizStyle(`${o.module}|${o.date}|${o.file}`)}
${NOISE_CSS}
@media (prefers-reduced-motion:reduce){.p *{animation:none!important}}
</style>
</head>
<body${festivalBodyClass(o.festival)}>
<!-- SELF-CONSTRAINT: ${PROMPT} -->
<!-- PIONEER-PROMPT: ${PIONEER_PROMPT} -->
<!-- BOTTOMLINE: overlap/overflow=${BOTTOMLINE.forbidOverlapOverflow ? 'forbid' : 'free'} · saturated-colors<=${BOTTOMLINE.maxSaturatedColors} · whitespace/type-scale=free · palette=${pal.id} · treatment=${treat} · viz=${viz.join('+')} -->
<!-- MODULE: ${o.module} -->
<div class="p${o.containerClass ? ' ' + o.containerClass : ''}">
${o.noPhoto ? '' : photoLayer(o.photo || '', { treatment: treat })}
<div class="grid-bg" aria-hidden="true"></div>
${decorHTML(`${o.module}|${o.date}|${o.file}`)}
${o.body}
${vizDock(`${o.module}|${o.date}`, m, viz)}
<i class="noise-overlay" aria-hidden="true"></i>
</div>
${festivalHud(o.festival)}
<script src="../scripts/main.js" defer></script>
</body>
</html>`;
}

function footerHTML(c, note) {
  const bars = Array.from({ length: 26 }, (_, i) => `<i style="height:${3 + ((i * 7) % 8)}px"></i>`).join('');
  return `<div class="foot">
    <div class="k">${note}</div>
    <div class="bar" aria-hidden="true">${bars}</div>
  </div>`;
}

function renderSpatial(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const dk = t => mixHex(ink, bg, t);
  // 2:1 轴测投影（体块渲染：实心面 + 点阵场，无任何线框/斜纹）
  const P = (x, y, z) => [252 + (x - y) * 1.02, 250 + (x + y) * 0.56 - z * 1.12];
  const pts = arr => arr.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const face = (arr, fill, opacity = 1) =>
    `<polygon points="${pts(arr.map(([x, y, z]) => P(x, y, z)))}" fill="${fill}" fill-opacity="${opacity}"/>`;
  const box = (x0, y0, z0, w, d, h, top, front, side) => {
    const zt = z0 + h;
    return [
      face([[x0, y0 + d, z0], [x0 + w, y0 + d, z0], [x0 + w, y0 + d, zt], [x0, y0 + d, zt]], front, 1),
      face([[x0 + w, y0, z0], [x0 + w, y0 + d, z0], [x0 + w, y0 + d, zt], [x0 + w, y0, zt]], side, 1),
      face([[x0, y0, zt], [x0 + w, y0, zt], [x0 + w, y0 + d, zt], [x0, y0 + d, zt]], top, 1),
    ].join('');
  };
  /* 点阵场：用圆点铺底，替代旧版轴线网格 */
  const svg = `<svg viewBox="0 0 520 470" width="100%" role="img" aria-label="isometric massing study">
    <defs><pattern id="sp-dots" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="1.4" cy="1.4" r="1.1" fill="${ink}" fill-opacity=".20"/>
    </pattern></defs>
    <rect x="0" y="0" width="520" height="470" fill="url(#sp-dots)"/>
    ${box(10, 10, 0, 150, 150, 16, dk(.8), dk(.9), dk(.94))}
    ${box(28, 28, 16, 62, 52, 88, acc, mixHex(acc, bg, .78), mixHex(acc, bg, .88))}
    ${box(102, 60, 16, 52, 70, 38, ink, dk(.8), dk(.9))}
    ${box(124, 40, 54, 26, 26, 52, acc, mixHex(acc, bg, .74), mixHex(acc, bg, .86))}
    ${box(40, 112, 16, 44, 34, 22, mixHex(ink, bg, .45), dk(.85), dk(.92))}
    <rect x="30" y="30" width="10" height="10" fill="${acc}"/>
    <text x="48" y="40" fill="${acc}" font-family="Courier New" font-size="10" letter-spacing="2">CORE</text>
    <rect x="106" y="64" width="8" height="8" fill="${ink}" fill-opacity=".75"/>
    <text x="120" y="72" fill="${ink}" fill-opacity=".72" font-family="Courier New" font-size="10" letter-spacing="2">WING · 1240 m²</text>
    <text x="28" y="330" fill="${mute}" font-family="Courier New" font-size="10" letter-spacing="2">MASSING / STUDY 01</text>
    <text x="28" y="350" fill="${ink}" font-family="Courier New" font-size="26" letter-spacing="1">OBSERVATION STATION</text>
    <text x="28" y="372" fill="${mute}" font-family="Courier New" font-size="10" letter-spacing="2">28.1941°N 112.9823°E · 1:200</text>
  </svg>`;

  const body = `
<div class="top"><span class="k">MODULE / SPATIAL</span><span class="k">${c.date} · NO.${c.idx}</span></div>
<h1 class="title">SPATIAL</h1>
<div class="zh">空间展板 / ARCHITECTURAL BOARD · SCALE 1:200</div>
<div class="plate" style="margin-top:6px">${svg}</div>
<div class="rule"></div>
<table class="spec">
  <tr><td>PROJECT</td><td>滨海观测站 · 一期</td></tr>
  <tr><td>MATERIAL</td><td>清水混凝土 C40 / 阳极氧化铝 / 磨砂亚克力</td></tr>
  <tr><td>AREA</td><td>1 240 m² · 三层 · 层高 4 200</td></tr>
  <tr><td>SITE</td><td>28.1941°N 112.9823°E · 长沙</td></tr>
</table>
${footerHTML(c, `${c.node} · DRAWN BY HJ / STRUCTURE · ${c.weather}`)}
`;
  return shellPage({
    module: 'SPATIAL', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: c.metrics, weather: c.weather,
    photo: c.photo || '',
    extraCss: `.plate{margin:8px -8px 0} .spec{width:100%;border-collapse:collapse;font-family:"Courier New",monospace;font-size:11px;letter-spacing:.06em}
.spec td{padding:7px 0;border-top:1px solid ${withAlpha(ink, .16)};vertical-align:top}
.spec td:first-child{color:var(--mute);width:92px;letter-spacing:.16em}`,
    body,
    festival: c.festival,
  });
}

function renderIp(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const body = `
<div class="top"><span class="k">MODULE / IP · OPERATOR FILE</span><span class="k">${c.date} · NO.${c.idx}</span></div>
<h1 class="title">OPERATOR</h1>
<div class="zh">干员档案 / CLASSIFIED DOSSIER</div>
<div class="fig">
  <svg viewBox="0 0 380 300" width="100%" role="img" aria-label="geometric operator figure">
    <defs><pattern id="ip-dots" width="14" height="14" patternUnits="userSpaceOnUse">
      <circle cx="1.2" cy="1.2" r="1" fill="${ink}" fill-opacity=".14"/>
    </pattern></defs>
    <rect x="0" y="0" width="380" height="300" fill="url(#ip-dots)"/>
    <circle cx="190" cy="92" r="96" fill="${acc}" fill-opacity=".08"/>
    <ellipse cx="190" cy="272" rx="86" ry="10" fill="${acc}" fill-opacity=".18"/>
    <circle cx="190" cy="66" r="31" fill="${ink}"/>
    <rect x="167" y="58" width="46" height="12" fill="${acc}"/>
    <circle cx="190" cy="66" r="4.2" fill="${bg}"/>
    <polygon points="158,104 222,104 238,196 204,212 176,212 142,196" fill="${ink}"/>
    <rect x="172" y="122" width="36" height="40" fill="${acc}"/>
    <rect x="180" y="132" width="20" height="6" fill="${bg}" fill-opacity=".55"/>
    <polygon points="158,108 128,164 138,174 168,128" fill="${ink}" fill-opacity=".88"/>
    <polygon points="222,108 252,164 242,174 212,128" fill="${ink}" fill-opacity=".88"/>
    <rect x="124" y="160" width="18" height="26" rx="3" fill="${acc}"/>
    <rect x="238" y="160" width="18" height="26" rx="3" fill="${acc}"/>
    <polygon points="176,212 168,264 186,268 192,214" fill="${ink}" fill-opacity=".92"/>
    <polygon points="204,212 212,264 194,268 188,214" fill="${ink}" fill-opacity=".92"/>
    <rect x="164" y="264" width="26" height="8" rx="2" fill="${acc}"/>
    <rect x="190" y="264" width="26" height="8" rx="2" fill="${acc}"/>
    <g stroke="${acc}" stroke-width="1.5" fill="none" opacity=".9">
      <circle cx="302" cy="60" r="12"/><circle cx="302" cy="60" r="2.4" fill="${acc}" stroke="none"/>
      <path d="M302 42v9M302 69v9M284 60h9M311 60h9"/>
    </g>
    <text x="288" y="96" fill="${mute}" font-family="Courier New" font-size="9" letter-spacing="2">TARGET</text>
    <text x="24" y="286" fill="${mute}" font-family="Courier New" font-size="10" letter-spacing="2">FIG.01 / OPERATOR 07</text>
  </svg>
</div>
<div class="rule"></div>
<table class="dossier">
  <tr><td>CODENAME</td><td>ECHO-07</td><td>代号</td></tr>
  <tr><td>FACTION</td><td>海岸线联合体</td><td>阵营</td></tr>
  <tr><td>CLASS</td><td>侦察 / 狙击</td><td>职业</td></tr>
  <tr><td>RATIO</td><td>7.5 头身 · 172 cm</td><td>体态</td></tr>
  <tr><td>STATUS</td><td style="color:${acc}">ACTIVE</td><td>状态</td></tr>
</table>
${footerHTML(c, `CLEARANCE · LEVEL 3 · ${c.node}`)}
`;
  return shellPage({
    module: 'IP', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: c.metrics, weather: c.weather,
    photo: c.photo || '',
    extraCss: `.fig{margin:14px -6px 0} .dossier{width:100%;border-collapse:collapse;font-family:"Courier New",monospace;font-size:11px;letter-spacing:.05em}
.dossier td{padding:7px 0;border-top:1px solid ${withAlpha(ink, .16)};vertical-align:top}
.dossier td:first-child{color:var(--mute);width:96px;letter-spacing:.14em}
.dossier td:last-child{text-align:right;color:var(--mute);width:44px}`,
    body,
    festival: c.festival,
  });
}

function renderUi(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const seed = Number(dateKeyOf(c).replace(/-/g, '')) % 97;
  const kpis = [
    ['CPU LOAD', 42 + (seed % 38)],
    ['MEMORY', 58 + (seed % 27)],
    ['SIGNAL', 71 + (seed % 24)],
  ];
  const bars = [38, 62, 44, 86, 51, 74, 33].map((h, i) => `<i style="height:${h + ((seed + i * 5) % 12)}px"></i>`).join('');
  const line = Array.from({ length: 9 }, (_, i) => `${20 + i * 40},${96 - (((seed * (i + 3)) % 61) + 12)}`).join(' ');
  const body = `
<div class="win">
  <span class="dot"></span><span class="dot"></span><span class="dot"></span>
  <span class="k" style="margin-left:8px">HJ_OS · DASHBOARD v4.2</span>
</div>
<div class="top" style="margin-top:14px"><span class="k">MODULE / UI</span><span class="k">${c.date} · NO.${c.idx}</span></div>
<h1 class="title">INTERFACE</h1>
<div class="zh">界面概念 / DARK SYSTEM CONSOLE</div>
<div class="rule"></div>
<div class="kpi">
  ${kpis.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}%</b><i class="track"><u style="width:${v}%"></u></i></div>`).join('')}
</div>
<div class="charts">
  <div class="chart box"><span class="k">THROUGHPUT / 7D</span><div class="bars">${bars}</div></div>
  <div class="chart box"><span class="k">LATENCY</span>
    <svg viewBox="0 0 360 100" width="100%" height="100" preserveAspectRatio="none">
      <polyline points="${line}" fill="none" stroke="${acc}" stroke-width="1.6"/>
      <line x1="0" y1="96" x2="360" y2="96" stroke="${ink}" stroke-opacity=".2"/>
    </svg>
  </div>
</div>
<div class="btns"><span class="btn on">ACCEPT</span><span class="btn">ABORT</span><span class="btn">LOG</span></div>
${footerHTML(c, `SYS_STATUS: ONLINE · ${c.weather}`)}
`;
  return shellPage({
    module: 'UI', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: c.metrics, weather: c.weather,
    photo: c.photo || '',
    extraCss: `.win{display:flex;align-items:center;gap:4px;padding:7px 9px;border:1px solid ${withAlpha(ink, .18)};margin:-8px 0 0}
.dot{width:5px;height:5px;border-radius:50%;background:var(--mute);display:block}
.kpi{margin-top:6px} .row{display:grid;grid-template-columns:74px 34px 1fr;align-items:center;gap:8px;
font-family:"Courier New",monospace;font-size:11px;letter-spacing:.1em;padding:6px 0;border-bottom:1px solid ${withAlpha(ink, .1)}}
.row b{color:var(--acc);font-weight:400}
.track{display:block;height:3px;background:${withAlpha(ink, .14)}} .track u{display:block;height:3px;background:var(--acc)}
.charts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
.box{border:1px solid ${withAlpha(ink, .16)};padding:8px}
.bars{display:flex;align-items:flex-end;gap:5px;height:104px;margin-top:8px}
.bars i{flex:1;background:var(--acc);opacity:.75;display:block}
.btns{display:flex;gap:8px;margin-top:14px}
.btn{font-family:"Courier New",monospace;font-size:11px;letter-spacing:.16em;padding:6px 12px;border:1px solid ${withAlpha(ink, .3)};color:var(--mute)}
.btn.on{color:var(--bg);background:var(--acc);border-color:var(--acc)}`,
    body,
    festival: c.festival,
  });
}

function renderTypography(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const seed = hashSeed(`${dateKeyOf(c)}|HJ-TYPO-V3`);
  const mark = String((seed % 90) + 10).padStart(2, '0');
  const body = `
<div class="top"><span class="k">MODULE / TYPOGRAPHY</span><span class="k">${c.date} · NO.${c.idx}</span></div>
<div class="t-stage">
  <div class="t-vert" aria-hidden="true">字号 · 错位 · 横竖 · 张力</div>
  <h1 class="t-hero"><span>TYPO</span><span class="o">GRAPHY</span></h1>
  <div class="t-mark" aria-hidden="true">${mark}</div>
  <div class="t-rule"></div>
  <div class="t-note">
    <b>PURE TYPE / 无底图</b>
    <span>字号对比 · 基线错位 · 横竖混排<br>${esc(c.title || '纯文字排版')}</span>
  </div>
</div>
<div class="t-foot-line"><span class="k">${c.node}</span><span class="k">${c.weather}</span></div>
${footerHTML(c, `TYPOGRAPHY · NO IMAGE · ${mark}`)}
`;
  return shellPage({
    module: 'TYPOGRAPHY', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: c.metrics, weather: c.weather,
    noPhoto: true,
    extraCss: `.t-stage{position:relative;margin-top:20px;height:720px}
.t-vert{position:absolute;right:-2px;top:2px;writing-mode:vertical-rl;font-family:"Courier New",monospace;font-size:11px;letter-spacing:.4em;color:var(--mute)}
.t-hero{position:absolute;left:-4px;top:64px;margin:0;font-size:112px;line-height:.78;letter-spacing:-.065em;font-weight:800;text-transform:uppercase}
.t-hero span{display:block}
.t-hero .o{color:transparent;-webkit-text-stroke:1.6px var(--ink);margin-left:16%;letter-spacing:-.02em}
.t-mark{position:absolute;left:-6px;bottom:190px;font-family:var(--mono,"Courier New",monospace);font-size:170px;line-height:.68;font-weight:700;color:var(--acc);opacity:.92;letter-spacing:-.06em}
.t-rule{position:absolute;left:0;right:28px;bottom:128px;height:1px;background:${withAlpha(ink, .3)}}
.t-note{position:absolute;left:0;right:20px;bottom:40px;display:flex;gap:16px;align-items:flex-start}
.t-note b{flex:0 0 96px;font-family:"Courier New",monospace;font-size:10px;letter-spacing:.16em;color:var(--acc);font-weight:400;line-height:1.7}
.t-note span{flex:1;font-size:11px;line-height:1.8;color:var(--mute)}
.t-foot-line{position:absolute;left:32px;right:32px;bottom:112px;display:flex;justify-content:space-between;gap:12px;color:var(--mute)}
@media (max-width:420px){.t-hero{font-size:88px}.t-mark{font-size:140px}}`,
    body,
    festival: c.festival,
  });
}

function renderCollage(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const src = photoDataURI(c.photo) || unsplashDirect(c.photo);
  const body = `
<div class="cl-wrap" style="--ph:url('${src}')">
  <i class="cl cl-a"></i>
  <i class="cl cl-b"></i>
  <i class="cl cl-c"></i>
  <i class="cb cb-a"></i><i class="cb cb-b"></i><i class="cb cb-c"></i>
  <i class="cl-halftone"></i>
  <div class="cl-top"><span class="k">MODULE / COLLAGE</span><span class="k">${c.date} · NO.${c.idx}</span></div>
  <h1 class="cl-title">PULP<br><em>拼贴</em></h1>
  <div class="cl-cap">CUT &amp; PASTE / 波普拼贴</div>
</div>
<div class="cl-body">
  <div class="cl-sub">${esc(c.title || '多图叠加 · 几何色块裁切')}</div>
  <div class="cl-meta"><span class="k">MATERIAL / ${c.node}</span><span class="k">${c.weather}</span></div>
</div>
${footerHTML(c, `COLLAGE · ${c.node}`)}
`;
  return shellPage({
    module: 'COLLAGE', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: c.metrics, weather: c.weather,
    noPhoto: true,
    extraCss: `.cl-wrap{position:relative;height:86%;margin:-32px -32px 0;overflow:hidden;isolation:isolate;background:var(--bg)}
.cl{position:absolute;display:block;background-image:var(--ph);background-size:cover;background-position:center;filter:grayscale(.35) contrast(1.08) brightness(.9);box-shadow:0 0 0 4px var(--bg)}
.cl-a{left:-9%;top:-5%;width:80%;height:53%;background-position:32% 30%;clip-path:polygon(5% 0,100% 5%,93% 96%,0 87%)}
.cl-b{right:-10%;top:21%;width:66%;height:45%;background-position:70% 60%;clip-path:polygon(0 7%,96% 0,100% 91%,9% 100%)}
.cl-c{left:12%;bottom:-9%;width:60%;height:33%;background-position:40% 80%;clip-path:polygon(7% 0,100% 12%,92% 100%,0 92%)}
.cb{position:absolute;display:block}
.cb-a{left:5%;top:38%;width:36%;height:9%;background:var(--accent);clip-path:polygon(0 4%,100% 14%,95% 100%,0 86%)}
.cb-b{right:6%;bottom:24%;width:30%;height:7%;background:var(--ink);clip-path:polygon(0 0,100% 10%,100% 100%,6% 88%)}
.cb-c{left:39%;bottom:13%;width:15%;height:15%;background:var(--accent2);clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.cl-halftone{position:absolute;inset:0;display:block;mix-blend-mode:overlay;opacity:.5;
background-image:radial-gradient(circle at 50% 50%,var(--ink) 0 1.2px,transparent 1.7px);background-size:6px 6px}
.cl-top{position:absolute;left:32px;right:32px;top:20px;display:flex;justify-content:space-between;gap:12px;color:var(--ink);text-shadow:0 1px 2px rgba(0,0,0,.45)}
.cl-title{position:absolute;left:26px;bottom:46px;margin:0;color:var(--ink);font-size:86px;line-height:.8;letter-spacing:-.05em;font-weight:800;text-transform:uppercase;text-shadow:0 2px 10px rgba(0,0,0,.4)}
.cl-title em{font-style:normal;font-size:54px;letter-spacing:.06em;color:var(--accent);display:block;margin-top:6px}
.cl-cap{position:absolute;left:30px;bottom:18px;font-family:"Courier New",monospace;font-size:9px;letter-spacing:.24em;color:var(--ink);opacity:.85}
.cl-body{margin-top:18px}
.cl-sub{font-size:12px;line-height:1.7;color:var(--ink)}
.cl-meta{display:flex;justify-content:space-between;gap:12px;margin-top:10px;color:var(--mute)}`,
    body,
    festival: c.festival,
  });
}

function renderGlitch(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const seed = hashSeed(`${dateKeyOf(c)}|HJ-GLITCH-V3`);
  const hex = (seed % 0xffff).toString(16).toUpperCase().padStart(4, '0');
  const drop = 2 + (seed % 17);
  const ch = 1 + (seed % 9);
  const src = photoDataURI(c.photo) || unsplashDirect(c.photo);
  const body = `
<div class="top"><span class="kicker">MODULE / GLITCH</span><span class="kicker">${c.date} · NO.${c.idx}</span></div>
<h1 class="title" aria-label="GLITCH">
  <span class="gl-r" aria-hidden="true">GLITCH</span>
  <span class="gl-c" aria-hidden="true">GLITCH</span>
  <span class="gl-k">GLITCH</span>
</h1>
<div class="gl-zh">故障艺术 / SIGNAL CORRUPTION</div>
<div class="gl-bar" style="--ph:url('${src}')"><i class="gl-slice s1"></i><i class="gl-slice s2"></i><i class="gl-slice s3"></i></div>
<div class="gl-frag" aria-hidden="true"><span>FRAME_01 / LOST</span><span>FRAME_02 / SHIFT</span><span>FRAME_03 / REPEAT</span></div>
<div class="gl-grid">
  <div><span class="kicker">ERR</span><b>0x${hex}</b></div>
  <div><span class="kicker">CH</span><b>${String(ch).padStart(2, '0')}</b></div>
  <div><span class="kicker">DROP</span><b>${drop}%</b></div>
  <div><span class="kicker">SYNC</span><b>LOST</b></div>
</div>
<div class="gl-quote">“信号在传输中被撕开，错位就是新的秩序。”</div>
<div class="gl-ghost" aria-hidden="true">GL1TCH</div>
${footerHTML(c, `GLITCH · RGB SPLIT · ${c.weather}`)}
`;
  return shellPage({
    module: 'GLITCH', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: c.metrics, weather: c.weather,
    photo: c.photo || '', containerClass: 'l-glitch',
    extraCss: `.title{position:relative;margin:34px 0 0;font-size:108px;line-height:.82;letter-spacing:-.055em;font-weight:800;text-transform:uppercase;color:var(--ink)}
.title span{display:block}
.title .gl-r,.title .gl-c{position:absolute;left:0;top:0;width:100%}
.title .gl-r{color:#ff2a6d;transform:translate(-4px,-1px);mix-blend-mode:screen;opacity:.85;clip-path:inset(0 0 58% 0)}
.title .gl-c{color:#00e5ff;transform:translate(4px,1px);mix-blend-mode:screen;opacity:.85;clip-path:inset(46% 0 0 0)}
.gl-zh{font-family:"Courier New",monospace;font-size:11px;letter-spacing:.3em;color:var(--accent);margin-top:14px}
.gl-bar{position:relative;height:268px;margin:22px -32px 0;overflow:hidden}
.gl-slice{position:absolute;display:block;background-image:var(--ph);background-size:cover;background-position:center;filter:grayscale(1) contrast(1.2) brightness(.95)}
.gl-slice.s1{left:-4%;top:0;width:70%;height:120px;clip-path:polygon(0 0,100% 0,96% 100%,3% 88%);transform:translateX(-6px)}
.gl-slice.s2{right:-6%;top:78px;width:52%;height:104px;background-position:70% 40%;clip-path:polygon(4% 8%,100% 0,100% 100%,0 92%);transform:translateX(8px)}
.gl-slice.s3{left:14%;top:176px;width:44%;height:72px;background:var(--accent);opacity:.9;clip-path:polygon(0 0,100% 14%,94% 100%,0 84%)}
.gl-frag{display:flex;flex-direction:column;gap:6px;margin-top:18px;font-family:"Courier New",monospace;font-size:10px;letter-spacing:.3em;color:var(--mute)}
.gl-frag span:nth-child(1){transform:translateX(26px)}
.gl-frag span:nth-child(2){transform:translateX(-10px);opacity:.8}
.gl-frag span:nth-child(3){transform:translateX(48px);opacity:.6;color:var(--accent)}
.gl-grid{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:${withAlpha(ink, .2)};margin-top:22px}
.gl-grid div{background:var(--bg);padding:10px 12px;display:flex;justify-content:space-between;align-items:baseline}
.gl-grid b{font-family:"Courier New",monospace;font-size:15px;color:var(--accent);font-weight:400;letter-spacing:.08em}
.gl-quote{margin-top:20px;padding-left:12px;border-left:2px solid var(--accent);font-size:12px;line-height:1.85;color:var(--mute)}
.p .gl-ghost{position:absolute;left:-10px;right:-10px;bottom:58px;z-index:0;pointer-events:none;
font-size:186px;line-height:.7;font-weight:800;letter-spacing:-.06em;text-transform:uppercase;color:transparent;
-webkit-text-stroke:1px var(--ink);opacity:.07;white-space:nowrap}`,
    body,
    festival: c.festival,
  });
}

function renderData(c) {
  const pal = c.pal || paletteFor(dateKeyOf(c));
  const bg = pal.bg, ink = pal.ink, mute = pal.mute, acc = pal.accent;
  const dateKey = dateKeyOf(c);
  const m = c.metrics || metricsOf(c.weather, dateKey);
  const rng = mulberry32(hashSeed(`${dateKey}|HJ-SCATTER-V3`));
  const dots = Array.from({ length: 22 }, (_, i) => {
    const x = 6 + (i / 21) * 88 + (rng() - 0.5) * 4;
    const y = 18 + rng() * 68;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.2 + rng() * 1.8).toFixed(1)}" style="fill:var(--accent)" fill-opacity=".72"/>`;
  }).join('');
  const body = `
<div class="top"><span class="k">MODULE / DATA</span><span class="k">${c.date} · NO.${c.idx}</span></div>
<h1 class="title" style="font-size:64px;margin-top:8px">DATA</h1>
<div class="zh">数据可视化 / WEATHER TELEMETRY</div>
<div class="d-chart">
  <div class="d-head"><span class="k">TEMPERATURE / 24H</span><span class="k">${m.min}° → ${m.max}°</span></div>
  ${lineSVG(m, { big: true })}
  <div class="d-axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
</div>
<div class="d-row">
  <div class="d-gauge-box"><div class="k">HUMIDITY</div>${gaugeHTML(m, { big: true })}</div>
  <div class="d-nums">
    <div><span class="k">TEMP</span><b>${m.temp}°</b></div>
    <div><span class="k">FEELS</span><b>${m.feels}°</b></div>
    <div><span class="k">WIND</span><b>${m.wind}<small>km/h</small></b></div>
  </div>
</div>
<div class="d-scatter">
  <div class="d-head"><span class="k">SCATTER / HUM × TEMP</span><span class="k">N=${22}</span></div>
  <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="温湿度散点图">
    <line x1="0" y1="12" x2="100" y2="12" style="stroke:var(--ink)" stroke-opacity=".14"/>
    <line x1="0" y1="50" x2="100" y2="50" style="stroke:var(--ink)" stroke-opacity=".1"/>
    <line x1="0" y1="88" x2="100" y2="88" style="stroke:var(--ink)" stroke-opacity=".14"/>
    ${dots}
  </svg>
</div>
<div class="d-barcode"><span class="k">BARCODE / ${m.hum}% RH</span><i class="viz viz-barcode d-bar" aria-hidden="true"></i></div>
${footerHTML(c, `DATA · ${c.node} · ${c.weather}`)}
`;
  return shellPage({
    module: 'DATA', bg, ink, mute, accent: acc, date: c.date, file: c.file,
    pal, treat: c.treat, viz: c.viz, metrics: m, weather: c.weather,
    noPhoto: true,
    extraCss: `.d-chart{border:1px solid ${withAlpha(ink, .2)};padding:10px 12px 6px;margin-top:14px;height:300px;display:flex;flex-direction:column}
.d-head{display:flex;justify-content:space-between;gap:12px;color:var(--mute)}
.d-chart svg{display:block;width:100%;flex:1;margin-top:6px;color:var(--ink)}
.d-axis{display:flex;justify-content:space-between;margin-top:4px;font-family:"Courier New",monospace;font-size:8px;letter-spacing:.1em;color:var(--mute);opacity:.8}
.d-row{display:grid;grid-template-columns:132px 1fr;gap:14px;margin-top:12px;align-items:center}
.d-gauge-box{border:1px solid ${withAlpha(ink, .2)};padding:10px 12px;text-align:center}
.d-gauge-box .k{display:block;margin-bottom:4px}
.d-gauge-box .viz-gauge{margin:0 auto}
.d-nums{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.d-nums div{border-top:1px solid ${withAlpha(ink, .22)};padding-top:6px;display:flex;flex-direction:column;gap:4px}
.d-nums b{font-family:"Courier New",monospace;font-size:19px;font-weight:400;color:var(--ink);letter-spacing:-.02em}
.d-nums small{font-size:9px;color:var(--mute);margin-left:2px}
.d-scatter{border:1px solid ${withAlpha(ink, .2)};padding:10px 12px;margin-top:12px}
.d-scatter svg{display:block;width:100%;height:150px;margin-top:6px}
.d-barcode{margin-top:12px;display:flex;align-items:center;gap:12px}
.d-barcode .k{flex:0 0 auto;color:var(--mute)}
.p .viz-barcode.d-bar{flex:1;width:auto;height:22px}`,
    body,
    festival: c.festival,
  });
}

function renderModule(c) {
  if (c.module === 'SPATIAL') return renderSpatial(c);
  if (c.module === 'IP') return renderIp(c);
  if (c.module === 'UI') return renderUi(c);
  if (c.module === 'TYPOGRAPHY') return renderTypography(c);
  if (c.module === 'COLLAGE') return renderCollage(c);
  if (c.module === 'GLITCH') return renderGlitch(c);
  if (c.module === 'DATA') return renderData(c);
  return renderPoster(c);
}

/* 首页：ARCHIVE 区按日期倒序重建 + 12 色环同步 + 数据看板 */
function statsHTML(entries) {
  const total = entries.length;
  const first = total ? entries[total - 1].date : todayCN();
  const last = total ? entries[0].date : todayCN();
  const days = Math.max(1, Math.round((Date.parse(last) - Date.parse(first)) / 86400000) + 1);
  const latest = entries[0] || {};
  const style = latest.styleName || '—';
  const pad = n => String(n).padStart(2, '0');
  return [
    `<div class="stat"><span class="k">持续创作</span><div class="v" data-stat="days">${pad(days)}</div><span class="u">天</span></div>`,
    `<div class="stat"><span class="k">海报</span><div class="v" data-stat="total">${pad(total)}</div><span class="u">件归档作品</span></div>`,
    `<div class="stat"><span class="k">最近风格</span><div class="v" data-stat="style">${style}</div><span class="u">最后更新 · ${last.replace(/-/g, '.')}</span></div>`,
  ].join('\n    ');
}

function rebuildIndex(entries, opts = {}) {
  const cardLimit = opts.cardLimit == null ? 15 : opts.cardLimit;
  const idxPath = join(ROOT, 'index.html');
  let idxHtml = readFileSync(idxPath, 'utf8');
  if (idxHtml.includes('<!-- ARCHIVE_CARDS -->')) {
    idxHtml = idxHtml.replace(
      /<!-- ARCHIVE_CARDS -->[\s\S]*?<!-- \/ARCHIVE_CARDS -->/,
      `<!-- ARCHIVE_CARDS -->\n${archiveCards(entries.slice(0, cardLimit))}\n    <!-- /ARCHIVE_CARDS -->`,
    );
  }
  if (idxHtml.includes('<!-- COLOR_WHEEL -->')) {
    idxHtml = idxHtml.replace(
      /<!-- COLOR_WHEEL -->[\s\S]*?<!-- \/COLOR_WHEEL -->/,
      `<!-- COLOR_WHEEL -->\n${wheelHTML()}\n    <!-- /COLOR_WHEEL -->`,
    );
  }
  if (idxHtml.includes('<!-- STATS -->')) {
    idxHtml = idxHtml.replace(
      /<!-- STATS -->[\s\S]*?<!-- \/STATS -->/,
      `<!-- STATS -->\n    ${statsHTML(entries)}\n<!-- /STATS -->`,
    );
  }
  writeFileSync(idxPath, idxHtml, 'utf8');
}

function seasonOfMonth(m) {
  if (m === 12 || m <= 2) return 'winter';
  if (m <= 5) return 'spring';
  if (m <= 8) return 'summer';
  return 'autumn';
}

/* 只按现有 manifest 重算首页（不生成新海报、不联网） */
function rebuildIndexFromManifest() {
  const manifest = readManifest();
  const entries = (Array.isArray(manifest.entries) ? manifest.entries : []).slice()
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module);
    });
  rebuildIndex(entries);
  return entries.length;
}

/* ---------------------- 最近 N 天批量补齐（--fill） ----------------------
 * 只补不足，绝不覆盖：同日已有文件一律保留，新文件追加 -2、-3 …
 * 每张优先使用不同的 style / layout / module；天气优先沿用当日已有记录，
 * 其次 Open-Meteo 历史归档，最后回落当前天气；底图只取本地 assets。
 * ---------------------------------------------------------------------- */
const ASSETS = join(ROOT, 'assets');

function localPhotos() {
  try {
    return readdirSync(ASSETS)
      .filter(f => /^photo-.*\.(jpe?g|png|webp)$/i.test(f))
      .sort();
  } catch { return []; }
}

function localPhotoFor(seedStr) {
  const list = localPhotos();
  if (!list.length) return '';
  return `assets/${list[hashSeed(seedStr) % list.length]}`;
}

function archiveFilesForDate(dateStr) {
  const ymd = dateStr.replace(/-/g, '');
  const re = new RegExp(`^poster_(?:history_)?${ymd}(?:-[a-z0-9-]+)?\\.html$`);
  if (!existsSync(ARCDIR)) return [];
  return readdirSync(ARCDIR).filter(f => re.test(f)).sort();
}

function readPosterMeta(file) {
  try {
    const html = readFileSync(join(ARCDIR, file), 'utf8');
    const st = (html.match(/data-style="([\w-]+)"/) || [])[1] || 'unknown';
    const lay = (html.match(/data-layout="([\w-]+)"/) || [])[1] || 'unknown';
    const mot = (html.match(/data-motif="([\w-]+)"/) || [])[1] || 'unknown';
    const mod = (html.match(/data-module="([\w-]+)"/) || [])[1] || 'WEATHER';
    return { file, style: st, layout: lay, motif: mot, module: mod };
  } catch {
    return { file, style: 'unknown', layout: 'unknown', motif: 'unknown', module: 'WEATHER' };
  }
}

async function archiveWeather(dateStr) {
  const url = 'https://archive-api.open-meteo.com/v1/archive'
    + `?latitude=${CITY.lat}&longitude=${CITY.lon}`
    + `&start_date=${dateStr}&end_date=${dateStr}`
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_mean,relative_humidity_2m_mean,wind_speed_10m_max,wind_direction_10m_dominant,precipitation_sum,cloud_cover_mean'
    + '&timezone=Asia%2FShanghai';
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`archive HTTP ${res.status}`);
  const j = await res.json();
  const d = j.daily;
  if (!d || !Array.isArray(d.time) || !d.time.length) return null;
  const code = d.weather_code ? d.weather_code[0] : null;
  const tmax = d.temperature_2m_max ? d.temperature_2m_max[0] : null;
  const tmin = d.temperature_2m_min ? d.temperature_2m_min[0] : null;
  const temp = (tmax != null && tmin != null)
    ? Math.round(((tmax + tmin) / 2) * 10) / 10
    : (tmax != null ? tmax : null);
  if (temp == null) return null;
  return {
    temp,
    cond: code != null ? (WMO[code] ? WMO[code][0] : '') : '',
    feels: d.apparent_temperature_mean && d.apparent_temperature_mean[0] != null
      ? d.apparent_temperature_mean[0] : null,
    max: tmax == null ? null : tmax,
    min: tmin == null ? null : tmin,
    hum: d.relative_humidity_2m_mean ? d.relative_humidity_2m_mean[0] : null,
    wind: d.wind_speed_10m_max && d.wind_speed_10m_max[0] != null
      ? Math.round(d.wind_speed_10m_max[0]) : null,
    windDeg: d.wind_direction_10m_dominant ? d.wind_direction_10m_dominant[0] : null,
    precip: d.precipitation_sum ? d.precipitation_sum[0] : null,
    cloudCover: d.cloud_cover_mean ? d.cloud_cover_mean[0] : null,
    code: code == null ? null : code,
  };
}

function weatherLineOf(wx) {
  if (!wx || wx.temp == null) return '长沙 · 气象数据待同步';
  const bits = [`长沙 ${wx.temp}°C`];
  if (wx.cond) bits.push(wx.cond);
  if (wx.hum != null) bits.push(`HUM ${wx.hum}%`);
  if (wx.wind != null) bits.push(`WIND ${wx.wind} KM/H`);
  return bits.join(' · ');
}

/* 当日天气：已有记录 → 历史归档 → 当前实时（仅今天）→ 更早最近记录 */
async function weatherForDate(dateStr, entries, todayW, todayStr, cache) {
  if (cache.has(dateStr)) return cache.get(dateStr);

  let wx = null;
  for (const e of entries) {
    if (e.date === dateStr && e.weather && e.weather.temp != null) {
      wx = {
        temp: e.weather.temp,
        cond: e.weather.cond || '',
        hum: e.weather.hum == null ? null : e.weather.hum,
        wind: e.weather.wind == null ? null : e.weather.wind,
        feels: e.weather.feels == null ? null : e.weather.feels,
        max: e.weather.max == null ? null : e.weather.max,
        min: e.weather.min == null ? null : e.weather.min,
        code: null,
      };
      break;
    }
  }

  if (!wx) {
    try { wx = await archiveWeather(dateStr); }
    catch (e) { console.error(`[warn] ${dateStr} 历史天气不可用：${e.message}`); }
  }
  if (!wx && todayW && dateStr === todayStr) {
    wx = {
      temp: todayW.temp,
      cond: WMO[todayW.code] ? WMO[todayW.code][0] : '',
      hum: todayW.hum,
      wind: todayW.wind,
      code: todayW.code,
    };
  }
  if (!wx) {
    const cand = entries
      .filter(e => e.date <= dateStr && e.weather && e.weather.temp != null)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (cand) {
      wx = {
        temp: cand.weather.temp,
        cond: cand.weather.cond || '',
        hum: cand.weather.hum == null ? null : cand.weather.hum,
        wind: cand.weather.wind == null ? null : cand.weather.wind,
        feels: cand.weather.feels == null ? null : cand.weather.feels,
        max: cand.weather.max == null ? null : cand.weather.max,
        min: cand.weather.min == null ? null : cand.weather.min,
        code: null,
      };
    }
  }

  cache.set(dateStr, wx);
  return wx;
}

/* 同一天内挑选未用过的 WEATHER 风格、版式与纹样 */
function pickFillStyle(dateStr, usedStyles, usedLayouts, usedMotifs) {
  const rng = mulberry32(hashSeed(`fill|${dateStr}`));
  const pool = STYLES.filter(s => !usedStyles.has(s.id));
  const styles = pool.length ? pool : STYLES;
  const st = styles[Math.floor(rng() * styles.length)];
  usedStyles.add(st.id);

  /* 同一天内优先使用基础版式池，保证多张海报结构不重复 */
  let layout = DAILY_LAYOUTS.find(l => !usedLayouts.has(l)) || 'wall';
  if (st.layout && LAYOUTS[st.layout] && !usedLayouts.has(st.layout)) layout = st.layout;
  usedLayouts.add(layout);

  let motif = st.motif && MOTIFS[st.motif] != null ? st.motif : Object.keys(MOTIFS)[0];
  if (usedMotifs.has(motif)) {
    const alt = Object.keys(MOTIFS).find(m => !usedMotifs.has(m));
    if (alt) motif = alt;
  }
  usedMotifs.add(motif);
  return { style: st, layout, motif };
}

function fillCtx(o) {
  const mod = MODULES[o.module];
  const [y, m, d] = o.dateStr.split('-').map(Number);
  const dom = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const term = nearestTerm(y, m, d);
  const holiday = holidayFor(o.dateStr);
  const node = holiday ? `${holiday} · HOLIDAY` : term ? termLabel(term) : 'NO NODE';
  const st = o.style;
  return {
    module: o.module,
    moduleZh: mod.zh,
    accent: mod.accent,
    dateStr: o.dateStr,
    file: o.file,
    style: st,
    layout: o.layout,
    motif: o.motif,
    kicker: `HJ-POSTER / ${o.module}`,
    date: `${y}.${pad2(m)}.${pad2(d)}`,
    day: pad2(d),
    title: st.name.toUpperCase(),
    sub: st.era ? `${st.zh} · ${st.era} · ${WEEK_ZH[dom]}` : `${st.zh} · ${WEEK_ZH[dom]}`,
    note: st.note || '',
    node,
    term: term ? termLabel(term) : null,
    weather: weatherLineOf(o.wx),
    idx: o.idx,
    foot: `NO.${o.idx} · ${WEEK_EN[dom].slice(0, 3)} · ${MONTH_EN[m - 1]}`,
    sponsor: o.sponsor,
    festival: festivalFor(o.dateStr),
    y, m, d, dom,
    photo: o.photo,
    slot: o.slot || 1,
    pal: o.pal || paletteFor(o.dateStr),
    treat: o.treat || treatmentFor(o.dateStr),
    viz: o.viz || vizFor(o.dateStr),
    metrics: metricsOf(o.wx, o.dateStr),
  };
}

async function fillRecent() {
  const days = Math.max(1, parseInt(arg('days', '7'), 10) || 7);
  const perDay = Math.max(1, parseInt(arg('per-day', '6'), 10) || 6);
  const end = arg('date') || todayCN();

  const manifest = readManifest();
  let entries = Array.isArray(manifest.entries) ? manifest.entries.slice() : [];
  const before = entries.length;
  let maxIdx = entries.reduce((n, e) => Math.max(n, parseInt(e.idx, 10) || 0), 0);

  let todayW = null;
  try { todayW = await weather(); }
  catch (e) { console.error(`[warn] 当前天气不可用：${e.message}`); }

  const sponsor = process.env.SPONSOR_LINK
    || (JSON.parse(existsSync(join(ROOT, 'scripts', 'slots.json'))
      ? readFileSync(join(ROOT, 'scripts', 'slots.json'), 'utf8') : '{}').sponsor)
    || 'https://ifdian.net/a/weatherposter';

  const wxCache = new Map();
  const dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(shiftDate(end, -i));

  const created = [];
  for (const dateStr of dates) {
    // Generic backlog filling must never occupy a reserved Christmas slot.
    if (isChristmasDate(dateStr)) continue;
    const files = archiveFilesForDate(dateStr);
    const have = files.length;
    if (have >= perDay) {
      console.log(`[FILL] ${dateStr} 已有 ${have} 张（>= ${perDay}），跳过`);
      continue;
    }

    const need = perDay - have;
    const dayEntries = entries.filter(e => e.date === dateStr);
    const known = new Set(dayEntries.map(e => e.file));
    for (const f of files) {
      if (!known.has(f)) dayEntries.push(readPosterMeta(f));
    }
    const usedStyles = new Set(dayEntries.map(e => e.style));
    const usedLayouts = new Set(dayEntries.map(e => e.layout));
    const usedMotifs = new Set(dayEntries.map(e => e.motif));

    const wx = await weatherForDate(dateStr, entries, todayW, todayCN(), wxCache);

    /* 八个模块按日期种子轮转起点：W / S / I / U / TYPO / COLLAGE / GLITCH / DATA。
       每天从不同模块开始，per-day 不足 8 张时也能在连续几天内覆盖全部模块。 */
    const planAll = ['WEATHER', 'SPATIAL', 'IP', 'UI', 'TYPOGRAPHY', 'COLLAGE', 'GLITCH', 'DATA'];
    const planOff = hashSeed(`${dateStr}|FILL-MOD-V3`) % planAll.length;
    const plan = planAll.slice(planOff).concat(planAll.slice(0, planOff));

    for (let k = 0; k < need; k++) {
      const module = plan[k % plan.length];
      let n = 2;
      let file = `poster_${dateStr.replace(/-/g, '')}-${n}.html`;
      while (existsSync(join(ARCDIR, file)) || entries.some(e => e.file === file)) {
        n++;
        file = `poster_${dateStr.replace(/-/g, '')}-${n}.html`;
      }
      const idx = pad3(++maxIdx);

      let style, layout, motif;
      if (module === 'WEATHER') {
        const picked = pickFillStyle(dateStr, usedStyles, usedLayouts, usedMotifs);
        style = picked.style;
        layout = picked.layout;
        motif = picked.motif;
      } else {
        const mod = MODULES[module];
        style = {
          id: module.toLowerCase(), name: mod.en, zh: mod.zh, era: '', note: '',
          palette: { bg: '#0B0B0C', ink: '#EDEDE8', mute: '#7A817B', accent: mod.accent, accent2: '#EDEDE8' },
        };
        layout = 'module';
        motif = 'module';
        usedStyles.add(style.id);
        usedLayouts.add(layout);
        usedMotifs.add(motif);
      }

      const photo = NO_PHOTO_MODULES.has(module) ? ''
        : localPhotoFor(`${dateStr}|${module}|${style.id}`)
          || pickPhoto(`${posterSeedFor(dateStr, file, style.id)}|module-pool`);
      const ctx = fillCtx({ dateStr, file, module, style, layout, motif, idx, wx, photo, sponsor });
      const fterm = nearestTerm(...dateStr.split('-').map(Number));
      const fholiday = holidayFor(dateStr);

      if (!DRY) {
        mkdirSync(ARCDIR, { recursive: true });
        writeFileSync(join(ARCDIR, file), inlineSharedCss(checked(renderModule(ctx), file)), 'utf8');
      }

      const rec = {
        date: dateStr,
        file,
        module,
        style: style.id,
        styleName: style.name,
        styleZh: style.zh,
        layout,
        motif,
        idx,
        season: SEASONS[seasonOfMonth(parseInt(dateStr.slice(5, 7), 10))].en,
        weather: wx ? {
          temp: wx.temp, cond: wx.cond || '', hum: wx.hum, wind: wx.wind,
          feels: wx.feels == null ? null : wx.feels,
          max: wx.max == null ? null : wx.max,
          min: wx.min == null ? null : wx.min,
        } : null,
        temp: wx && wx.temp != null ? Math.round(wx.temp) : null,
        cond: wx ? (wx.cond || '') : '',
        term: fterm ? fterm.name : '',
        festival: fholiday ? fholiday.name : '',
        photo: photo || '',
        palette: ctx.pal.id,
        treatment: ctx.treat,
        viz: ctx.viz.join('+'),
      };
      entries.push(rec);
      created.push({ date: dateStr, file, module, style: style.id, layout, motif, palette: ctx.pal.id, treatment: ctx.treat, viz: ctx.viz.join('+') });
      console.log(`[FILL] ${dateStr} + archive/${file} · ${module} · ${style.name} · ${layout}/${motif}`);
    }
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module);
  });

  if (!DRY) {
    const next = {
      version: manifest.version || 1,
      constraint: manifest.constraint || PROMPT,
      bottomline: manifest.bottomline || BOTTOMLINE,
      entries,
    };
    writeFileSync(join(ARCDIR, 'manifest.json'), JSON.stringify(next, null, 2), 'utf8');
    writeFileSync(join(ROOT, 'manifest.json'), JSON.stringify(next, null, 2), 'utf8');
    const n = rebuildIndexFromManifest();
    console.log(`[INDEX] 首页已按 manifest 重建：${n} 件作品`);
  }

  const out = { fill: true, days, perDay, before, created: created.length, after: entries.length, files: created };
  console.log(JSON.stringify(out, null, 2));
  return out;
}

/* P0-3 手动调试入口：--simulate-week [--date=YYYY-MM-DD]
   纯内存规划连续 7 天，不抓天气、不下载图片、不写任何文件、不改 manifest。
   使用固定合成天气与空照片，仅检查文案/构图/绘图种子的去重结果。 */
function simulatedWeather(dateStr) {
  const rng = mulberry32(hashSeed(`${dateStr}|P0-3-SIM-WX`));
  const codes = [0, 1, 2, 3, 45, 51, 61, 63, 71, 80, 95];
  const code = codes[Math.floor(rng() * codes.length)];
  const temp = Math.round((6 + rng() * 20) * 10) / 10;
  return {
    temp,
    min: Math.round((temp - 4) * 10) / 10,
    max: Math.round((temp + 3) * 10) / 10,
    hum: Math.round(45 + rng() * 45),
    wind: Math.round(3 + rng() * 18),
    feels: Math.round((temp - 1 + rng() * 3) * 10) / 10,
    code,
    cond: WMO[code][0],
  };
}

function simulateWeek() {
  const start = arg('date') || todayCN();
  const entries = [];
  const rows = [];
  const errors = [];
  let idx = 100;

  for (let day = 0; day < 7; day++) {
    const dateStr = shiftDate(start, day);
    const wx = simulatedWeather(dateStr);
    const plans = dailySlots(entries, dateStr);
    const usedV5 = { compositions: new Set(), arts: new Set(), palettes: new Set(), materials: new Set(), signatures: [] };
    for (const plan of plans) {
      const file = dailyPosterFile(dateStr, plan.slot);
      const ctx = fillCtx({
        dateStr, file, module: 'WEATHER', style: plan.style, layout: plan.layout, motif: plan.motif,
        idx: pad3(idx++), wx, photo: '',
        sponsor: 'https://ifdian.net/a/weatherposter',
        pal: plan.pal, treat: plan.treat, viz: plan.viz, slot: plan.slot, posterId: file,
      });
      const v5 = planV5Slot({
        ctx, style: plan.style, dateStr, entries, used: usedV5,
        wx, weatherSource: 'simulated', maxCandidates: 4, remoteMaterial: null,
        posterId: file, direction: plan.direction, materialMode: 'off',
      });
      if (!v5.chosen) {
        const rejected = (v5.rejected || []).slice(0, 8).map(r => ({
          variant: r.variant ?? null,
          hard: Array.isArray(r.hard) ? r.hard : (r.reasons || (r.error ? [String(r.error)] : [])),
        }));
        errors.push({ date: dateStr, slot: plan.slot, file, reason: v5.reason, rejected });
        continue;
      }
      const c = v5.chosen;
      const copy = (c.design && c.design.copy) || c.content.copy || {};
      const row = {
        date: dateStr,
        slot: plan.slot,
        posterId: file,
        style: plan.style.id,
        school: c.school.id,
        composition: c.composition,
        artKind: c.art.kind,
        title: c.content.title,
        noteCore: copy.note || c.content.note,
        copyKey: copy.key || c.content.copyKey,
        seed: c.posterSeed,
        fallback: Boolean(v5.fallback),
        fallbackReason: v5.fallback ? v5.reason : null,
        fingerprints: c.fingerprints,
      };
      rows.push(row);
      entries.push({
        date: dateStr, file, slot: plan.slot, module: 'WEATHER', idx: pad3(idx - 1),
        engine: V5_VERSION, posterId: file, posterSeed: c.posterSeed, fingerprints: c.fingerprints,
        style: plan.style.id, layout: c.composition, motif: c.art.kind, school: c.school.id,
        composition: c.composition, artKind: c.art.kind, palette: c.palette.id, paletteFamily: c.signature.palette,
        design: c.design, sig: c.signature, photo: '', weather: { ...wx },
        material: c.material ? { id: c.material.id, kind: c.material.kind } : null,
      });
      usedV5.compositions.add(c.composition);
      usedV5.arts.add(c.art.kind);
      usedV5.palettes.add(c.palette.id);
      if (c.material) usedV5.materials.add(c.material.id);
      if (c.signature) usedV5.signatures.push(c.signature);
    }
  }

  const fingerprintGroups = (field) => {
    const map = new Map();
    for (const r of rows) {
      const fp = r.fingerprints && r.fingerprints[field];
      if (!fp) continue;
      if (!map.has(fp)) map.set(fp, []);
      map.get(fp).push({ date: r.date, slot: r.slot, posterId: r.posterId, school: r.school });
    }
    return [...map.entries()].filter(([, hits]) => hits.length > 1)
      .map(([fingerprint, hits]) => ({ fingerprint, hits }));
  };
  const sameDayGroups = (type, valueOf) => {
    const map = new Map();
    for (const r of rows) {
      const value = valueOf(r);
      if (!value) continue;
      const key = `${r.date}|${value}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ date: r.date, slot: r.slot, posterId: r.posterId, school: r.school });
    }
    return [...map.entries()].filter(([, hits]) => hits.length > 1)
      .map(([key, hits]) => ({ type, key, hits }));
  };
  const duplicateGroups = [
    ...fingerprintGroups('text').map(g => ({ type: 'text', ...g })),
    ...fingerprintGroups('copy').map(g => ({ type: 'copy', ...g })),
    ...fingerprintGroups('image').map(g => ({ type: 'image', ...g })),
    ...fingerprintGroups('content').map(g => ({ type: 'content', ...g })),
  ];
  const dayGroups = [
    ...sameDayGroups('title', r => r.title),
    ...sameDayGroups('copy', r => r.copyKey),
    ...sameDayGroups('image', r => r.fingerprints && r.fingerprints.image),
    ...sameDayGroups('content', r => r.fingerprints && r.fingerprints.content),
  ];
  const adjacentConflicts = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const days = Math.abs((Date.parse(a.date) - Date.parse(b.date)) / 86400000);
      if (days !== 1) continue;
      const pair = { dates: [a.date, b.date], posters: [a.posterId, b.posterId], title: [a.title, b.title] };
      if (a.school === b.school && a.copyKey === b.copyKey) {
        adjacentConflicts.push({ type: 'sameSchoolCopy', ...pair });
      }
      if (a.title === b.title) adjacentConflicts.push({ type: 'sameTitle', ...pair });
    }
  }
  const copyReuseAcrossNonAdjacentDays = duplicateGroups
    .filter(g => g.type === 'copy')
    .reduce((n, g) => n + g.hits.length - 1, 0);
  const ok = errors.length === 0
    && rows.length === 21
    && duplicateGroups.length === 0
    && dayGroups.length === 0
    && adjacentConflicts.length === 0
    && copyReuseAcrossNonAdjacentDays === 0;
  return {
    simulation: true,
    writes: false,
    startDate: start,
    endDate: shiftDate(start, 6),
    days: 7,
    expectedPosters: 21,
    posters: rows.length,
    errors,
    duplicateGroups,
    sameDayGroups: dayGroups,
    adjacentConflicts,
    copyReuseAcrossNonAdjacentDays,
    checks: {
      allPostersGenerated: rows.length === 21 && errors.length === 0,
      noTextDuplicates: !duplicateGroups.some(g => g.type === 'text'),
      noCopyDuplicates: !duplicateGroups.some(g => g.type === 'copy'),
      noImageDuplicates: !duplicateGroups.some(g => g.type === 'image'),
      noContentDuplicates: !duplicateGroups.some(g => g.type === 'content'),
      noSameDayCollisions: dayGroups.length === 0,
      noAdjacentTitleOrCopyCollisions: adjacentConflicts.length === 0,
    },
    ok,
    rows,
  };
}

export {
  main, regenerate, renderPoster, STYLES,
  refreshV5Date, retireLowValue,
  rebuildIndex, rebuildIndexFromManifest, holidayFor, termsOfYear, nearestTerm,
  inlineSharedCss, toStandalone, fillRecent, assertNoLinePatterns,
  validateDayArchive, posterVersionErrors, posterContentErrors, isLegalV5Version,
  simulateWeek, simulatedWeather,
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--rebuild-index')) {
    const n = rebuildIndexFromManifest();
    console.log(`[INDEX] 已按 manifest 重建首页：${n} 件作品`);
  } else if (process.argv.includes('--rebuild-products')) {
    const n = rebuildProducts();
    console.log(`[PRODUCTS] 已升级 ${n} 个自包含副本，并重建 all_posters_bundle.zip`);
  } else if (process.argv.includes('--simulate-week')) {
    try {
      writeSimulationJson(simulateWeek());
    } catch (err) {
      reportSimulationError(err);
      process.exitCode = 1;
    }
  } else if (arg('regen')) {
    regenerate(arg('regen')).catch(e => { console.error(e); process.exit(1); });
  } else if (arg('refresh-v5')) {
    refreshV5Date(arg('refresh-v5')).catch(e => { console.error(e); process.exit(1); });
  } else if (process.argv.includes('--retire-low-value')) {
    retireLowValue();
  } else if (process.argv.includes('--fill')) {
    fillRecent().catch(e => { console.error(e); process.exit(1); });
  } else {
    main().catch(e => { console.error(e); process.exit(1); });
  }
}
