#!/usr/bin/env node
/**
 * HJ-POSTER · daily generator
 * 1. 取长沙天气（open-meteo，无 key）
 * 2. 日期尾数 % 4 选风格 a/b/c/d
 * 3. 渲染 poster_YYYYMMDD.html
 * 4. 把缩略卡插入 index.html 的 POSTER_CARDS 标记
 * 用法: node scripts/generate_daily.mjs [--date=YYYY-MM-DD] [--dry]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const DRY = process.argv.includes('--dry');

const STYLES = [
  { id: 'a', name: '瑞士国际主义', en: 'SWISS INTERNATIONAL' },
  { id: 'b', name: '赛博机能', en: 'CYBER TECHNICAL' },
  { id: 'c', name: '极简日式', en: 'JAPANESE MINIMAL' },
  { id: 'd', name: '包豪斯/孟菲斯', en: 'BAUHAUS / MEMPHIS' },
];

const WMO = {
  0: ['晴', 'CLEAR'], 1: ['大部晴朗', 'MAINLY CLEAR'], 2: ['局部多云', 'PARTLY CLOUDY'],
  3: ['阴', 'OVERCAST'], 45: ['雾', 'FOG'], 48: ['雾凇', 'RIME FOG'],
  51: ['小毛毛雨', 'LIGHT DRIZZLE'], 53: ['毛毛雨', 'DRIZZLE'], 55: ['浓毛毛雨', 'DENSE DRIZZLE'],
  61: ['小雨', 'LIGHT RAIN'], 63: ['中雨', 'RAIN'], 65: ['大雨', 'HEAVY RAIN'],
  71: ['小雪', 'LIGHT SNOW'], 73: ['中雪', 'SNOW'], 75: ['大雪', 'HEAVY SNOW'],
  80: ['阵雨', 'RAIN SHOWERS'], 81: ['强阵雨', 'HEAVY SHOWERS'], 82: ['暴雨', 'VIOLENT SHOWERS'],
  95: ['雷暴', 'THUNDERSTORM'], 96: ['雷暴伴冰雹', 'THUNDERSTORM HAIL'],
};

// 2026 节气（按月日），只用于 T±n 标注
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

const pad2 = n => String(n).padStart(2, '0');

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
    + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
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
    precip: d.precipitation_probability_max?.[0] ?? '—',
  };
}

function copy(styleId, y, m, d, w, term) {
  const cond = WMO[w.code]?.[0] ?? '未知';
  const head = `${m}月${d}日，${w.temp}℃，${cond}。`;
  const node = term ? termLabel(term) : '';
  const map = {
    a: `${head}数据照常。排版不问天气。`,
    b: `${head}冬季数据偏离基线。继续记录。`,
    c: `${head}宜静默，宜留白。`,
    d: `${head}颜色比天气更响。`,
  };
  return { text: map[styleId], cond, node };
}

function render(tplStyle, dateStr, w, txt, term) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const style = STYLES[tplStyle];
  const condEn = WMO[w.code]?.[1] ?? 'UNKNOWN';
  const nodeLabel = term ? `${termLabel(term).split(' ')[0]} <b>${termLabel(term).split(' ')[1]}</b>` : null;
  const code = `LOG ${pad2(m)}${pad2(d)} / ${condEn.replace(/\s/g, '-')} / ${term ? 'NODE' : 'NO-NODE'}`;
  return `<!doctype html>
<html lang="zh-CN" data-style="${style.id}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${dateStr} · ${w.temp}℃ ${txt.cond} — HJ-POSTER</title>
<link rel="stylesheet" href="styles/base.css">
<link rel="stylesheet" href="styles/theme-${style.id}.css">
</head>
<body class="t-${style.id}">
<div class="frame">
  <header class="hud">
    <span><b>METEOROLOGICAL LOG</b> / DAILY</span>
    <span>${y}.${pad2(m)}.${pad2(d)}</span>
  </header>

  <main>
    <div class="ring"></div>
    <div class="cross"></div>
    <div class="hero">
      <span class="temp">${w.temp.toFixed(1)}</span><span class="unit">°C</span>
    </div>
    <div class="meta">
      ${txt.cond} / ${condEn}<br>
      HUM ${w.hum}% · WIND ${w.wind} KM/H
    </div>
    <div class="rule-acc"></div>
    <p class="line">${txt.text}</p>
  </main>

  <footer class="band">
    <span>${nodeLabel ? 'NODE ' + nodeLabel : 'NODE —'}</span>
    <span>RANGE <b>${w.min}—${w.max}</b></span>
    <span>PRECIP <b class="alert">${w.precip}%</b></span>
  </footer>
  <div class="band" style="border-top:none;padding-top:10px">
    <span style="opacity:.7">${code}</span>
    <span class="bars"></span>
  </div>
</div>
</body>
</html>
`;
}

function card(dateStr, style, w, txt) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const file = `poster_${dateStr.replace(/-/g, '')}.html`;
  return `    <a class="card" href="${file}">
      <div class="shot"><iframe src="${file}" loading="lazy" tabindex="-1"></iframe></div>
      <div class="cap"><span><b>${y}.${pad2(m)}.${pad2(d)}</b></span><span>STYLE ${style.id.toUpperCase()} · ${style.name}</span></div>
    </a>
`;
}

async function main() {
  const dateStr = todayCN();
  const [y, m, d] = dateStr.split('-').map(Number);
  const style = STYLES[d % 4];
  const term = nearestTerm(y, m, d);
  const holiday = HOLIDAYS[`${pad2(m)}-${pad2(d)}`];

  let w;
  try { w = await weather(); }
  catch (e) { console.error(`[fail] weather: ${e.message}`); process.exit(1); }

  const txt = copy(style.id, y, m, d, w, term);
  if (holiday) txt.text = `${d}月${d}日 · ${holiday}。${txt.text}`;

  const file = `poster_${dateStr.replace(/-/g, '')}.html`;
  const html = render(STYLES.indexOf(style), dateStr, w, txt, term);

  if (!DRY) {
    writeFileSync(join(ROOT, file), html, 'utf8');

    const idxPath = join(ROOT, 'index.html');
    let idx = readFileSync(idxPath, 'utf8');
    if (!idx.includes(`href="${file}"`)) {
      const c = card(dateStr, style, w, txt);
      idx = idx.replace('<!-- POSTER_CARDS -->', `<!-- POSTER_CARDS -->\n${c}`);
      writeFileSync(idxPath, idx, 'utf8');
    }
  }

  console.log(JSON.stringify({
    date: dateStr, style: style.id, file: DRY ? '(dry)' : file,
    temp: w.temp, cond: txt.cond, hum: w.hum, node: term ? `${term.name}${term.diff}` : null,
    holiday: holiday || null, dry: DRY,
  }, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });
