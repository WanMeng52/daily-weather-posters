#!/usr/bin/env node
/**
 * HJ-POSTER · daily generator
 * 1. 取长沙天气（open-meteo，无 key）
 * 2. 日期尾数 % 4 选风格 a/b/c/d
 * 3. 渲染 poster_YYYYMMDD.html
 * 4. 把缩略卡插入 index.html 的 POSTER_CARDS 标记
 * 用法: node scripts/generate_daily.mjs [--date=YYYY-MM-DD] [--dry]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHEEL, SEASONS, wheelFor, cssVars } from './season.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const DRY = process.argv.includes('--dry');

// 季节是视觉模板的唯一入口；月份只决定色相与深浅底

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

function copy(season, y, m, d, w, term) {
  const cond = WMO[w.code]?.[0] ?? '未知';
  const head = `${m}月${d}日，${w.temp}℃，${cond}。`;
  const node = term ? termLabel(term) : '';
  const map = {
    winter: `${head}冷却完成，数据归档。`,
    spring: `${head}序列初始化，继续上行。`,
    summer: `${head}负载偏高，风冷生效。`,
    autumn: `${head}信号衰减，准备回收。`,
  };
  return { text: map[season] || map.winter, cond, node };
}

function render(wh, dateStr, w, txt, term) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const season = SEASONS[wh.season];
  const condEn = WMO[w.code]?.[1] ?? 'UNKNOWN';
  const nodeLabel = term ? `${termLabel(term).split(' ')[0]} <b>${termLabel(term).split(' ')[1]}</b>` : null;
  const code = `LOG ${pad2(m)}${pad2(d)} / ${condEn.replace(/\s/g, '-')} / ${term ? 'NODE' : 'NO-NODE'}`;
  return `<!doctype html>
<html lang="zh-CN" data-style="${wh.season}" style="${cssVars(wh.m)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${dateStr} · ${w.temp}℃ ${txt.cond} — HJ-POSTER ${wh.name}</title>
<link rel="stylesheet" href="styles/base.css">
<link rel="stylesheet" href="styles/theme-${wh.season}.css">
<link rel="stylesheet" href="styles/effects.css">
</head>
<body data-photo="weather">
<article class="frame">
  <div class="motif"></div>
  <div class="radar"></div>
  <div class="scan"></div>
  <div class="ring"></div>
  <div class="cross"></div>
  <div class="plate"></div>
  <div class="fx-ripple" aria-hidden="true" style="left:50%;top:50%;width:520px;height:520px;margin:-260px 0 0 -260px;color:var(--accent);opacity:.45"><span></span><span></span><span></span><span></span></div>

  <header class="hud">
    <span><b>METEOROLOGICAL LOG</b> / DAILY<br>NODE ${term ? 'ACTIVE' : 'IDLE'} · Q${Math.ceil(m / 3)}</span>
    <span class="r">${y}.${pad2(m)}.${pad2(d)}<br>${wh.name} ${wh.hex}<br><span class="chip live tw">SYNC</span></span>
  </header>

  <div class="loc">
    <span class="loc-cn">地点 / 长沙</span>
    <span class="loc-en">CHANGSHA</span>
    <span class="loc-coord">28.1941°N / 112.9823°E</span>
  </div>

  <h1 class="megatitle"><span>DAILY</span><span>WEATHER <em>LOG</em></span></h1>

  <div class="stage">
    <div class="hero"><span class="temp">${w.temp.toFixed(1)}</span><span class="unit">°C</span></div>
    <div class="meta">
      ${txt.cond} / ${condEn}<br>
      HUM ${w.hum}% · WIND ${w.wind} KM/H · FEELS ${w.feels}°C
    </div>
    <p class="line">${txt.text}</p>
  </div>

  <div class="seasonbar">
    <span><i class="swatch"></i>SEASON: ${season.en} // STATUS: ${season.status}</span>
    <span>${wh.zh} · ${wh.note}</span>
  </div>

  <div class="ticks long"></div>

  <footer class="band">
    <span>${nodeLabel ? 'NODE ' + nodeLabel : 'NODE —'}</span>
    <span>RANGE <b>${w.min}—${w.max}</b></span>
    <span class="alert">PRECIP ${w.precip}%</span>
  </footer>
  <div class="band" style="border-top:none;padding-top:2px">
    <span>${code}</span>
    <span class="barcode"></span>
  </div>
</article>

<section class="shopbar">
  <a class="buy${live(BUY_LINK) ? '' : ' pending'}" href="${live(BUY_LINK) ? BUY_LINK : '#'}" data-slot="BUY_LINK" target="_blank" rel="noopener">
    <span>❤️ 赞助支持本站</span>
    <span class="meta-l">${live(BUY_LINK) ? 'IFDIAN · 用爱发电' : 'PENDING LINK'}</span>
  </a>
  <a class="dl" href="products/all_posters_bundle.zip" download>
    <span>⬇️ 免费下载今日源文件包</span>
    <span class="meta-l">SVG · HTML · ZIP</span>
  </a>
  <p class="legal">AI 辅助生成 · 人工网格重排 / 字体选择 / 色彩校准 · 免费学习资源，欢迎打赏</p>
  <a class="sponsor" href="${live(SPONSOR_LINK) ? SPONSOR_LINK : '#'}" data-slot="SPONSOR_LINK" target="_blank" rel="noopener">☕ 请作者喝杯咖啡</a>
</section>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* commerce slots — 替换成真实链接后即生效；未替换时页面显示为待接入占位    */
/* ------------------------------------------------------------------ */
const SLOT_FILE = join(ROOT, 'scripts', 'slots.json');
let SLOTS = {};
try { if (existsSync(SLOT_FILE)) SLOTS = JSON.parse(readFileSync(SLOT_FILE, 'utf8')); } catch { SLOTS = {}; }
const BUY_LINK = process.env.BUY_LINK || SLOTS.buy || '{{BUY_LINK}}';
const SPONSOR_LINK = process.env.SPONSOR_LINK || SLOTS.sponsor || '{{SPONSOR_LINK}}';
const live = v => !v.includes('{{');

/* ------------------------------------------------------------------ */
/* vector source: products/YYYY-MM-DD/poster.svg                       */
/* ------------------------------------------------------------------ */
const paletteFor = wh => ({
  bg: wh.ink === 'light' ? '#F8F9FA' : '#0B0B0C',
  ink: wh.ink === 'light' ? '#0B0B0C' : '#F5F6F4',
  mute: wh.ink === 'light' ? '#5F6469' : '#7E8489',
  acc: wh.hex,
});

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const wrapCJK = (s, n) => {
  const out = [];
  let cur = '';
  for (const ch of s) {
    cur += ch;
    if (cur.length >= n) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out;
};

function renderSVG(wh, dateStr, w, txt, term) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const p = paletteFor(wh);
  const season = SEASONS[wh.season];
  const condEn = WMO[w.code]?.[1] ?? 'UNKNOWN';
  const node = term ? termLabel(term) : 'NODE —';
  const lines = wrapCJK(txt.text, 14);
  const F = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <title>${esc(dateStr)} · ${w.temp}°C ${esc(txt.cond)} — HJ-POSTER</title>
  <desc>AI-assisted draft, human-composed layout. © 2026 HJ-POSTER.</desc>
  <rect width="1080" height="1920" fill="${p.bg}"/>
  <g font-family="${F}" fill="${p.ink}">
    <text x="72" y="120" font-size="15" letter-spacing="3">METEOROLOGICAL LOG / DAILY</text>
    <text x="1008" y="120" font-size="15" letter-spacing="3" text-anchor="end">${y}.${pad2(m)}.${pad2(d)}</text>
    <line x1="72" y1="146" x2="1008" y2="146" stroke="${p.ink}" stroke-width="1" opacity=".35"/>
    <circle cx="700" cy="700" r="300" fill="none" stroke="${p.ink}" stroke-width="1.5" opacity=".5"/>
    <circle cx="700" cy="700" r="240" fill="none" stroke="${p.mute}" stroke-width="1" opacity=".4"/>
    <line x1="676" y1="700" x2="724" y2="700" stroke="${p.ink}" stroke-width="1" opacity=".6"/>
    <line x1="700" y1="676" x2="700" y2="724" stroke="${p.ink}" stroke-width="1" opacity=".6"/>
    <text x="88" y="800" font-size="300" font-weight="500" letter-spacing="-14">${w.temp.toFixed(1)}</text>
    <text x="88" y="880" font-size="66" fill="${p.mute}">°C</text>
    <text x="88" y="980" font-size="26">${esc(txt.cond)} / ${esc(condEn)}</text>
    <text x="88" y="1030" font-size="22" fill="${p.mute}" letter-spacing="2">HUM ${w.hum}% · WIND ${w.wind} KM/H</text>
    <line x1="88" y1="1090" x2="408" y2="1090" stroke="${p.acc}" stroke-width="6"/>
    ${lines.map((ln, i) => `<text x="88" y="${1200 + i * 58}" font-size="38">${esc(ln)}</text>`).join('\n    ')}
    <line x1="72" y1="1680" x2="1008" y2="1680" stroke="${p.ink}" stroke-width="1" opacity=".35"/>
    <text x="72" y="1730" font-size="17" letter-spacing="2">NODE ${esc(node)}</text>
    <text x="420" y="1730" font-size="17" letter-spacing="2">RANGE ${w.min}—${w.max}</text>
    <text x="700" y="1730" font-size="17" letter-spacing="2" fill="${p.acc}">PRECIP ${w.precip}%</text>
    <text x="72" y="1800" font-size="14" fill="${p.mute}" letter-spacing="2">SEASON ${esc(season.en)} // STATUS ${esc(season.status)} · ${esc(wh.name)}</text>
    <text x="72" y="1840" font-size="14" fill="${p.mute}" letter-spacing="2">LOG ${pad2(m)}${pad2(d)} / ${esc(condEn.replace(/\s/g, '-'))} / ${term ? 'NODE' : 'NO-NODE'}</text>
    <text x="1008" y="1800" font-size="14" fill="${p.mute}" text-anchor="end" letter-spacing="2">HJ-POSTER / ${wh.season.toUpperCase()}</text>
    <text x="72" y="1860" font-size="11" fill="${p.mute}" letter-spacing="1.5">DATA: OPEN-METEO · AI-ASSISTED DRAFT / HUMAN-COMPOSED LAYOUT · CC-BY 4.0 DATA</text>
  </g>
</svg>
`;
}

/* ------------------------------------------------------------------ */
/* minimal zip writer (stored, no deps) — products bundle              */
/* ------------------------------------------------------------------ */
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
    else if (/\.(svg|html)$/i.test(name)) acc.push({ name: rel, data: readFileSync(full) });
  }
  return acc;
}

function card(dateStr, wh, w, txt) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const file = `poster_${dateStr.replace(/-/g, '')}.html`;
  const season = SEASONS[wh.season];
  return `    <a class="card" href="${file}">
      <div class="shot"><iframe src="${file}" loading="lazy" tabindex="-1"></iframe></div>
      <div class="cap"><span><b>${y}.${pad2(m)}.${pad2(d)}</b></span><span>${season.en} · ${wh.name}</span></div>
    </a>
`;
}

/* ------------------------------------------------------------------ */
/* 12 色环区块：由生成器写入 index.html 的 <!-- COLOR_WHEEL --> 区域    */
/* ------------------------------------------------------------------ */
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

async function main() {
  const dateStr = todayCN();
  const [y, m, d] = dateStr.split('-').map(Number);
  const wh = wheelFor(m);
  const season = SEASONS[wh.season];
  const term = nearestTerm(y, m, d);
  const holiday = HOLIDAYS[`${pad2(m)}-${pad2(d)}`];

  let w;
  try { w = await weather(); }
  catch (e) { console.error(`[fail] weather: ${e.message}`); process.exit(1); }

  const txt = copy(wh.season, y, m, d, w, term);
  if (holiday) txt.text = `${m}月${d}日 · ${holiday}。${txt.text}`;

  const file = `poster_${dateStr.replace(/-/g, '')}.html`;
  const html = render(wh, dateStr, w, txt, term);

  if (!DRY) {
    writeFileSync(join(ROOT, file), html, 'utf8');

    const idxPath = join(ROOT, 'index.html');
    let idx = readFileSync(idxPath, 'utf8');
    if (live(SPONSOR_LINK)) idx = idx.replace(/\{\{SPONSOR_LINK\}\}/g, SPONSOR_LINK);
    if (!idx.includes(`href="${file}"`)) {
      idx = idx.replace('<!-- POSTER_CARDS -->', `<!-- POSTER_CARDS -->\n${card(dateStr, wh, w, txt)}`);
    }
    // 12 色环区块：始终与 season.mjs 同步
    if (idx.includes('<!-- COLOR_WHEEL -->')) {
      idx = idx.replace(
        /<!-- COLOR_WHEEL -->[\s\S]*?<!-- \/COLOR_WHEEL -->/,
        `<!-- COLOR_WHEEL -->\n${wheelHTML()}\n    <!-- /COLOR_WHEEL -->`,
      );
    }
    writeFileSync(idxPath, idx, 'utf8');

    // products/YYYY-MM-DD — 可售源文件交付
    const pdir = join(ROOT, 'products', dateStr);
    mkdirSync(pdir, { recursive: true });
    writeFileSync(join(pdir, 'poster.svg'), renderSVG(wh, dateStr, w, txt, term), 'utf8');
    writeFileSync(join(pdir, 'poster.html'), html, 'utf8');

    // products/all_posters_bundle.zip — 全集包（每周手动上传 Payhip/Gumroad）
    const bundle = collectProducts(join(ROOT, 'products'));
    writeFileSync(join(ROOT, 'products', 'all_posters_bundle.zip'), zipStore(bundle));
  }

  console.log(JSON.stringify({
    date: dateStr, season: wh.season, month: `${wh.en} ${wh.hex}`, file: DRY ? '(dry)' : file,
    temp: w.temp, cond: txt.cond, hum: w.hum, node: term ? `${term.name}${term.diff}` : null,
    holiday: holiday || null, dry: DRY,
  }, null, 2));
}

main().catch(e => { console.error(e); process.exit(1); });
