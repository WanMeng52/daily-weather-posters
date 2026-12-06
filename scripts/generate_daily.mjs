#!/usr/bin/env node
/**
 * HJ-POSTER · EVOLUTION ENGINE
 * ---------------------------------------------------------------
 * 设计演化系统：每天从 styles.json 随机抽取 1 种流派，强制更换版式结构，
 * 生成一张全新的自包含海报写入 archive/poster_YYYYMMDD.html。
 *
 * 铁律：
 *  1. 绝不覆盖旧作（同名文件存在则跳过）。
 *  2. 最近 14 天用过的流派不再抽；最近 3 天的版式结构不再用。
 *  3. 自我约束：今天的设计必须与以往的排版结构不同，
 *     尝试使用你从未用过的 CSS 布局和动效。
 *
 * 用法: node scripts/generate_daily.mjs [--date=YYYY-MM-DD] [--dry]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHEEL, SEASONS } from './season.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARCDIR = join(ROOT, 'archive');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const DRY = process.argv.includes('--dry');

const MAP = JSON.parse(readFileSync(join(ROOT, 'styles.json'), 'utf8'));
const SELF_CONSTRAINT = MAP.selfConstraint;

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
};
const rulesDoc = readFirst([join(WS, 'design_rules.md'), join(ROOT, 'design_rules.md')]);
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
const masterDoc = readFirst([join(WS, 'master_styles.json'), join(ROOT, 'master_styles.json')]);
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

const TERMS = [
  ['小寒', 1, 5], ['大寒', 1, 20], ['立春', 2, 4], ['雨水', 2, 18],
  ['惊蛰', 3, 5], ['春分', 3, 20], ['清明', 4, 5], ['谷雨', 4, 20],
  ['立夏', 5, 5], ['小满', 5, 21], ['芒种', 6, 5], ['夏至', 6, 21],
  ['小暑', 7, 7], ['大暑', 7, 23], ['立秋', 8, 7], ['处暑', 8, 23],
  ['白露', 9, 7], ['秋分', 9, 23], ['寒露', 10, 8], ['霜降', 10, 23],
  ['立冬', 11, 7], ['小雪', 11, 22], ['大雪', 12, 7], ['冬至', 12, 21],
];

const HOLIDAYS = {
  '01-01': '元旦', '01-24': '除夕', '01-25': '春节', '04-04': '清明',
  '05-01': '劳动节', '06-10': '端午', '09-25': '中秋', '10-01': '国庆',
  '12-13': '国家公祭日', '12-25': '圣诞', '12-31': '跨年夜',
};

const MONTH_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY',
  'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const WEEK_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEK_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const pad2 = n => String(n).padStart(2, '0');
const pad3 = n => String(n).padStart(3, '0');

function todayCN() {
  const f = arg('date');
  if (f) return f;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function nearestTerm(y, m, d) {
  const base = Date.UTC(y, m - 1, d);
  let best = null;
  for (const [name, tm, td] of TERMS) {
    const diff = Math.round((Date.UTC(y, tm - 1, td) - base) / 86400000);
    if (Math.abs(diff) <= 3 && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { name, diff };
  }
  return best;
}

// T−n = 距节点还有 n 天；T+n = 节点已过 n 天
function termLabel(t) {
  const n = Math.abs(t.diff);
  return `${t.name} T${t.diff > 0 ? '−' + n : t.diff < 0 ? '+' + n : '±0'}`;
}

async function weather() {
  const url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=28.1941&longitude=112.9823'
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m'
    + '&daily=temperature_2m_max,temperature_2m_min'
    + '&timezone=Asia%2FShanghai&forecast_days=1';
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
  const j = await res.json();
  const c = j.current, d = j.daily;
  return {
    temp: Math.round(c.temperature_2m * 10) / 10,
    feels: Math.round(c.apparent_temperature * 10) / 10,
    hum: c.relative_humidity_2m,
    wind: Math.round(c.wind_speed_10m),
    code: c.weather_code,
    max: Math.round(d.temperature_2m_max[0] * 10) / 10,
    min: Math.round(d.temperature_2m_min[0] * 10) / 10,
  };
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

/* ---------------------------- 装饰母题 ---------------------------- */
/* 纯 CSS / 内联 SVG data-URI，不加载任何外部图片，离线可用。            */

const MOTIFS = {
  grain: `.m-grain::before{content:"";position:absolute;inset:-30px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.5'/%3E%3C/svg%3E");opacity:.18;mix-blend-mode:multiply;animation:evo-grain 1.2s steps(2) infinite}@keyframes evo-grain{0%{transform:translate(0,0)}50%{transform:translate(-3px,2px)}100%{transform:translate(2px,-2px)}}`,
  scan: `.m-scan::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(to bottom,rgba(0,0,0,.34) 0 1px,transparent 1px 3px);animation:evo-scan 7s linear infinite}@keyframes evo-scan{to{background-position:0 3px}}`,
  halftone: `.m-halftone::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle at 50% 50%,var(--ink) 0 26%,transparent 27%);background-size:7px 7px;opacity:.16}`,
  matrix: `.m-matrix::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 8px,rgba(51,255,102,.16) 8px 9px,transparent 9px 17px),repeating-linear-gradient(0deg,transparent 0 4px,rgba(51,255,102,.10) 4px 5px);animation:evo-mat 9s linear infinite}@keyframes evo-mat{to{background-position:0 260px,0 -120px}}`,
  perspective: `.m-perspective::before{content:"";position:absolute;left:-40%;right:-40%;bottom:-14%;height:74%;background:repeating-linear-gradient(90deg,rgba(255,113,206,.55) 0 1px,transparent 1px 34px),repeating-linear-gradient(0deg,rgba(1,205,254,.4) 0 1px,transparent 1px 26px);transform:perspective(260px) rotateX(64deg);transform-origin:50% 100%;opacity:.7}`,
  blobs: `.m-blobs::before{content:"";position:absolute;inset:-10%;background:radial-gradient(closest-side at 22% 18%,var(--accent),transparent 72%),radial-gradient(closest-side at 82% 74%,var(--accent2),transparent 66%),radial-gradient(closest-side at 62% 34%,rgba(255,255,255,.22),transparent 60%);filter:blur(26px);opacity:.55}`,
  chrome: `.m-chrome::before{content:"";position:absolute;inset:0;background:linear-gradient(112deg,transparent 0 34%,rgba(255,255,255,.55) 40%,rgba(120,170,255,.35) 46%,transparent 52%),repeating-linear-gradient(112deg,rgba(255,255,255,.10) 0 2px,transparent 2px 9px);animation:evo-chrome 7s ease-in-out infinite}@keyframes evo-chrome{0%,100%{transform:translateX(-14px)}50%{transform:translateX(14px)}}`,
  stars: `.m-stars::before{content:"";position:absolute;inset:0;background-image:radial-gradient(1.4px 1.4px at 18% 14%,#fff,transparent),radial-gradient(1.1px 1.1px at 62% 26%,#fff,transparent),radial-gradient(1.6px 1.6px at 82% 8%,#fff,transparent),radial-gradient(1px 1px at 34% 48%,#fff,transparent),radial-gradient(1.3px 1.3px at 74% 62%,#fff,transparent),radial-gradient(1px 1px at 12% 72%,#fff,transparent);opacity:.5;animation:evo-tw 5.5s ease-in-out infinite}@keyframes evo-tw{50%{opacity:.24}}`,
  ascii: `.m-ascii::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(51,255,102,.13) 0 1px,transparent 1px 11px),repeating-linear-gradient(90deg,rgba(51,255,102,.08) 0 1px,transparent 1px 13px)}`,
  iso: `.m-iso::before{content:"";position:absolute;inset:-20%;background:repeating-linear-gradient(60deg,rgba(78,168,255,.16) 0 1px,transparent 1px 26px),repeating-linear-gradient(-60deg,rgba(78,168,255,.12) 0 1px,transparent 1px 26px)}`,
  opart: `.m-opart::before{content:"";position:absolute;inset:-30%;background:repeating-linear-gradient(48deg,#F5F5F5 0 7px,#0A0A0A 7px 14px);animation:evo-op 9s linear infinite;opacity:.9}@keyframes evo-op{to{transform:rotate(360deg)}}`,
  deco: `.m-deco::before{content:"";position:absolute;left:50%;top:12%;width:420px;height:420px;margin-left:-210px;background:conic-gradient(from 0deg,var(--accent) 0 2deg,transparent 2deg 14deg);-webkit-mask-image:radial-gradient(circle,#000 0 42%,transparent 62%);mask-image:radial-gradient(circle,#000 0 42%,transparent 62%);opacity:.42;animation:evo-deco 40s linear infinite}@keyframes evo-deco{to{transform:rotate(360deg)}}`,
  riso: `.m-riso::before{content:"";position:absolute;inset:0;background:radial-gradient(closest-side at 34% 30%,rgba(255,78,54,.5),transparent 70%),radial-gradient(closest-side at 66% 68%,rgba(46,107,255,.45),transparent 70%);mix-blend-mode:multiply;opacity:.7}`,
  caret: `.m-caret::after{content:"";position:absolute;right:24px;bottom:22px;width:9px;height:15px;background:var(--accent);animation:evo-caret 1.05s steps(1) infinite}@keyframes evo-caret{50%{opacity:0}}`,
  rings: `.m-rings::before{content:"";position:absolute;inset:-20%;background:repeating-radial-gradient(circle at 50% 46%,transparent 0 26px,rgba(255,255,255,.16) 26px 27px);opacity:.8}`,
  ticker: `.m-ticker::before{content:"";position:absolute;left:0;right:0;top:0;height:10px;background:repeating-linear-gradient(90deg,var(--ink) 0 1px,transparent 1px 9px);opacity:.45;animation:evo-tick 4.5s linear infinite}@keyframes evo-tick{to{background-position:90px 0}}`,
  blueprint: `.m-blueprint::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(120,180,255,.14) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(120,180,255,.14) 0 1px,transparent 1px 22px)}.m-blueprint::after{content:"";position:absolute;left:50%;top:50%;width:120px;height:120px;margin:-60px 0 0 -60px;border:1px solid rgba(120,180,255,.35);border-radius:50%}`,
  dots: `.m-dots::before{content:"";position:absolute;inset:0;background-image:radial-gradient(circle,var(--ink) 0 1.2px,transparent 1.4px);background-size:16px 16px;opacity:.18}`,
  hairlines: `.m-hairlines::before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent 0 74px,rgba(0,0,0,.10) 74px 75px);opacity:.9}`,
};

/* ---------------------------- 选择：随机 + 强制创新 ---------------------------- */

const hashSeed = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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
    const m = name.match(/^poster_(\d{4})(\d{2})(\d{2})\.html$/);
    if (!m) continue;
    const html = readFileSync(join(ARCDIR, name), 'utf8');
    const st = (html.match(/data-style="([\w-]+)"/) || [])[1] || 'unknown';
    const lay = (html.match(/data-layout="([\w-]+)"/) || [])[1] || 'unknown';
    const mot = (html.match(/data-motif="([\w-]+)"/) || [])[1] || 'unknown';
    const meta = STYLES.find(x => x.id === st);
    out.push({
      date: `${m[1]}-${m[2]}-${m[3]}`, file: name,
      style: st, styleName: meta ? meta.name : st, styleZh: meta ? meta.zh : '',
      layout: lay, motif: mot,
    });
  }
  out.sort((a, b) => (a.date < b.date ? 1 : -1));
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

  const recentLayouts = past.slice(0, 3).map(e => e.layout);
  let layout = arg('layout') || st.layout;
  if (!arg('layout') && recentLayouts.includes(layout)) {
    const alt = Object.keys(LAYOUTS).filter(l => !recentLayouts.includes(l));
    layout = alt[Math.floor(rng() * alt.length)];
  }
  const recentMotifs = past.slice(0, 2).map(e => e.motif);
  let motif = arg('motif') || st.motif;
  if (!arg('motif') && recentMotifs.includes(motif)) {
    const alt = Object.keys(MOTIFS).filter(m => !recentMotifs.includes(m));
    motif = alt[Math.floor(rng() * alt.length)];
  }
  return { style: st, layout, motif };
}

/* ---------------------------- 渲染 ---------------------------- */

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function renderPoster(c) {
  const st = c.style, p = st.palette, t = st.type;
  const css = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%}
body{background:#08090A;display:flex;justify-content:center;align-items:flex-start;overflow:hidden;min-height:100vh}
.p{position:relative;width:100%;max-width:560px;aspect-ratio:9/16;overflow:hidden;isolation:isolate;container-type:inline-size;
padding:var(--pad);background:var(--bg);color:var(--ink);font-family:var(--body);
--pad:32px;--bg:${p.bg};--ink:${p.ink};--mute:${p.mute};--accent:${p.accent};--accent2:${p.accent2};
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
${MOTIFS[c.motif]}
${st.css || ''}
/* ===== DESIGN RULES（编译自 design_rules.md）===== */
.rules-grid{position:absolute;inset:0;z-index:1;pointer-events:none;opacity:${RULES.gridOpacity};
background-image:linear-gradient(to right,var(--ink) ${RULES.gridLinePx}px,transparent ${RULES.gridLinePx}px),
linear-gradient(to bottom,var(--ink) ${RULES.gridLinePx}px,transparent ${RULES.gridLinePx}px);
background-size:calc(100% / ${RULES.gridColumns}) 100%,100% ${RULES.gridBaselinePx}px}
.p .title{font-size:max(${RULES.titleMinPx}px,var(--ts))!important;line-height:.82!important;
letter-spacing:-.035em!important;white-space:normal!important;overflow-wrap:anywhere}
.p .kicker,.p .tag,.p .foot,.p .meta,.p .k,.p .sub,.p .note,.p .sp,.p dt,.p dd,.p .v,.p .chip{
font-size:${RULES.notePx}px!important;line-height:1.55!important}
@media (prefers-reduced-motion:reduce){.motif::before,.motif::after,.p *{animation:none!important}}
`;
  return `<!doctype html>
<html lang="zh-CN" data-style="${st.id}" data-layout="${c.layout}" data-motif="${c.motif}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${c.date} · ${st.name} — HJ-POSTER / EVOLUTION</title>
<link rel="stylesheet" href="../styles/hud.css">
<style>${css}</style>
</head>
<body>
<!-- SELF-CONSTRAINT: ${SELF_CONSTRAINT} -->
<!-- DESIGN-RULES: title>=${RULES.titleMinPx}px · note=${RULES.notePx}px · whitespace>=${Math.round(RULES.whitespaceMin * 100)}% · accent<=${RULES.accentMax} · grid=${RULES.gridColumns}col/${RULES.gridBaselinePx}px -->
<div class="p l-${LAYOUTS[c.layout].cls || c.layout}">
<div class="motif m-${c.motif}" aria-hidden="true"></div>
<div class="rules-grid" aria-hidden="true"></div>
${LAYOUTS[c.layout].html(c)}
</div>
<!-- HJ-POSTER / NO.${c.idx} · ${st.id} · layout=${c.layout} · motif=${c.motif} -->
<script src="../scripts/hud.js" defer></script>
</body>
</html>
`;
}

/* ---------------------------- 图库与产物 ---------------------------- */

function archiveCards(entries) {
  return entries
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map(e => `    <a class="card" href="archive/${e.file}">
      <div class="shot"><iframe src="archive/${e.file}" loading="lazy" tabindex="-1"></iframe></div>
      <div class="cap"><span><b>${e.date.replace(/-/g, '.')}</b></span><span>${esc(e.styleName)} · ${esc(e.styleZh)}</span></div>
    </a>`)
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
  const D = ((2026 - 1980) << 9) | (1 << 5) | 1, T = 0;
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
    const full = join(dir, name);
    const rel = `${base}/${name}`;
    if (statSync(full).isDirectory()) collectProducts(full, rel, acc);
    else if (/\.(html|svg)$/i.test(name) && name !== 'all_posters_bundle.zip') acc.push({ name: rel, data: readFileSync(full) });
  }
  return acc;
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

async function main() {
  const dateStr = todayCN();
  console.log(`[RULES] ${rulesDoc ? 'design_rules.md' : 'builtin'} · hero>=${RULES.titleMinPx}px · note=${RULES.notePx}px · whitespace>=${Math.round(RULES.whitespaceMin * 100)}% · accent<=${RULES.accentMax} · grid=${RULES.gridColumns}col/${RULES.gridBaselinePx}px`);
  console.log(`[STYLES] ${STYLES.length} 流派（styles.json ${MAP.styles.length} + master ${MASTER_STYLES.length}）`);
  const [y, m, d] = dateStr.split('-').map(Number);
  const dom = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const term = nearestTerm(y, m, d);
  const holiday = HOLIDAYS[`${pad2(m)}-${pad2(d)}`];

  const manifest = readManifest();
  let entries = scanArchive();
  const file = `poster_${dateStr.replace(/-/g, '')}.html`;
  const target = join(ARCDIR, file);

  // 已存在的日期一律复用档案记录（绝不覆盖、绝不改写已定稿的元信息）
  const existing = entries.find(e => e.date === dateStr) || null;

  const node = holiday ? `${holiday} · HOLIDAY` : term ? termLabel(term) : 'NO NODE';
  const sponsor = process.env.SPONSOR_LINK
    || (JSON.parse(existsSync(join(ROOT, 'scripts', 'slots.json'))
      ? readFileSync(join(ROOT, 'scripts', 'slots.json'), 'utf8') : '{}').sponsor)
    || 'https://ifdian.net/a/weatherposter';

  // 天气照常抓取（失败不阻塞），并写入 environment.json 供全站背景/HUD 读取
  let w = null;
  try { w = await weather(); }
  catch (e) { console.error(`[warn] weather unavailable: ${e.message} — 继续无气象数据渲染`); }
  const wx = WX_CLASS(w ? w.code : null);
  if (!DRY && !arg('preview')) {
    writeFileSync(join(ROOT, 'environment.json'), JSON.stringify({
      date: dateStr,
      wx,
      temp: w ? w.temp : null,
      cond: w ? (WMO[w.code]?.[0] ?? '') : '',
      hum: w ? w.hum : null,
      wind: w ? w.wind : null,
      updated: new Date().toISOString(),
    }, null, 2), 'utf8');
  }

  if (existing && !DRY && !arg('preview')) {
    const skipped = {
      date: dateStr, file: `archive/${file}`, created: false,
      reason: '档案已存在 — 跳过生成，不覆盖旧作',
      style: `${existing.styleName} / ${existing.styleZh}`,
      styleId: existing.style,
      layout: existing.layout, motif: existing.motif,
    };
    console.log(JSON.stringify(skipped, null, 2));
    rebuildIndex(entries);
    return skipped;
  }

  const chosen = pick(entries, dateStr);

  const weatherLine = w
    ? `长沙 ${w.temp}°C ${WMO[w.code]?.[0] ?? ''} · HUM ${w.hum}% · WIND ${w.wind} KM/H`
    : '长沙 · 气象数据待同步';
  const idx = pad3(entries.length + 1);

  const ctx = {
    style: chosen.style,
    layout: chosen.layout,
    motif: chosen.motif,
    kicker: 'HJ-POSTER / EVOLUTION',
    date: `${y}.${pad2(m)}.${pad2(d)}`,
    day: pad2(d),
    title: chosen.style.name.toUpperCase(),
    sub: `${chosen.style.zh} · ${chosen.style.era} · ${WEEK_ZH[dom]}`,
    note: chosen.style.note,
    node,
    weather: weatherLine,
    idx,
    foot: `NO.${idx} · ${WEEK_EN[dom].slice(0, 3)} · ${MONTH_EN[m - 1]}`,
    sponsor,
  };

  if (DRY) {
    const dryRes = { dry: true, ...ctx, style: chosen.style.id };
    console.log(JSON.stringify(dryRes, null, 2));
    return dryRes;
  }

  // 预览模式（仅供版式校验，不写档案、不改首页）
  const previewPath = arg('preview');
  if (previewPath) {
    const full = join(ROOT, previewPath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, renderPoster(ctx), 'utf8');
    const pv = { preview: previewPath, style: chosen.style.id, layout: chosen.layout, motif: chosen.motif };
    console.log(JSON.stringify(pv));
    return pv;
  }

  mkdirSync(ARCDIR, { recursive: true });
  writeFileSync(target, renderPoster(ctx), 'utf8');

  const rec = {
    date: dateStr,
    file,
    style: chosen.style.id,
    styleName: chosen.style.name,
    styleZh: chosen.style.zh,
    layout: chosen.layout,
    motif: chosen.motif,
    idx,
    season: SEASONS[seasonOfMonth(m)].en,
  };
  entries = entries.filter(e => e.date !== dateStr);
  entries.push(rec);
  entries.sort((a, b) => (a.date < b.date ? 1 : -1));
  writeFileSync(join(ARCDIR, 'manifest.json'),
    JSON.stringify({ version: 1, constraint: SELF_CONSTRAINT, entries }, null, 2), 'utf8');

  rebuildIndex(entries);

  // products/YYYY-MM-DD —— 只写新建日，不覆盖既有
  const pdir = join(ROOT, 'products', dateStr);
  if (!existsSync(join(pdir, 'poster.html'))) {
    mkdirSync(pdir, { recursive: true });
    writeFileSync(join(pdir, 'poster.html'), renderPoster(ctx), 'utf8');
  }
  const bundle = collectProducts(join(ROOT, 'products'));
  writeFileSync(join(ROOT, 'products', 'all_posters_bundle.zip'), zipStore(bundle));

  const out = {
    date: dateStr,
    style: `${chosen.style.name} / ${chosen.style.zh}`,
    styleId: chosen.style.id,
    layout: chosen.layout,
    motif: chosen.motif,
    file: `archive/${file}`,
    created: true,
    archives: entries.length,
    weather: w ? `${w.temp}°C` : null,
    node,
  };
  console.log(JSON.stringify(out, null, 2));
  return out;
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
    `<div class="stat"><span class="k">UPTIME</span><div class="v" data-stat="days">${pad(days)}</div><span class="u">DAYS SINCE 001</span></div>`,
    `<div class="stat"><span class="k">POSTERS</span><div class="v" data-stat="total">${pad(total)}</div><span class="u">ARCHIVED WORKS</span></div>`,
    `<div class="stat"><span class="k">CURRENT_STYLE</span><div class="v" data-stat="style" style="font-size:20px;letter-spacing:0">${style}</div><span class="u">LATEST EXPERIMENT · ${last.replace(/-/g, '.')}</span></div>`,
  ].join('\n    ');
}

function rebuildIndex(entries) {
  const idxPath = join(ROOT, 'index.html');
  let idxHtml = readFileSync(idxPath, 'utf8');
  if (idxHtml.includes('<!-- ARCHIVE_CARDS -->')) {
    idxHtml = idxHtml.replace(
      /<!-- ARCHIVE_CARDS -->[\s\S]*?<!-- \/ARCHIVE_CARDS -->/,
      `<!-- ARCHIVE_CARDS -->\n${archiveCards(entries)}\n    <!-- /ARCHIVE_CARDS -->`,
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

export { main };
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(e => { console.error(e); process.exit(1); });
}


