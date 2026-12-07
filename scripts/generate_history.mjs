#!/usr/bin/env node
/**
 * HJ-POSTER · HISTORY BACKFILL
 * ---------------------------------------------------------------
 * 批量补齐“过去 N 天（默认 30 天，30 天前 → 昨天）”的历史气象海报：
 *  1. 纯本地模拟长沙气候数据（温度 5–18℃ / 晴·多云·小雨 / 湿度 / 风速）；
 *  2. 每天从现有风格池随机抽取一种设计流派；
 *  3. 复用 generate_daily.mjs 的既有海报 HTML/CSS 模板渲染；
 *  4. 只新建 archive/poster_history_YYYYMMDD.html，已存在则跳过，绝不覆盖；
 *  5. 将新条目追加进 archive/manifest.json 与根目录 manifest.json。
 *
 * 不联网、不调用任何外部天气 API。
 * 用法: node scripts/generate_history.mjs [--days=30] [--end=YYYY-MM-DD] [--dry]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPoster, STYLES } from './generate_daily.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARCDIR = join(ROOT, 'archive');
const arg = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1] || d;
const DRY = process.argv.includes('--dry');

/* ---------------------------- 确定性随机 ---------------------------- */
const hashSeed = s => { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pad2 = n => String(n).padStart(2, '0');
const pad3 = n => String(n).padStart(3, '0');

/* ---------------------------- 日期工具 ---------------------------- */
function todayCN() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}
function shiftDate(s, delta) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

const MONTH_EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const WEEK_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEK_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const TERMS = [
  ['小寒', 1, 5], ['大寒', 1, 20], ['立春', 2, 4], ['雨水', 2, 18],
  ['惊蛰', 3, 5], ['春分', 3, 20], ['清明', 4, 5], ['谷雨', 4, 20],
  ['立夏', 5, 5], ['小满', 5, 21], ['芒种', 6, 5], ['夏至', 6, 21],
  ['小暑', 7, 7], ['大暑', 7, 23], ['立秋', 8, 7], ['处暑', 8, 23],
  ['白露', 9, 7], ['秋分', 9, 23], ['寒露', 10, 8], ['霜降', 10, 23],
  ['立冬', 11, 7], ['小雪', 11, 22], ['大雪', 12, 7], ['冬至', 12, 21],
];
function nearestTerm(y, m, d) {
  const base = Date.UTC(y, m - 1, d);
  let best = null;
  for (const [name, tm, td] of TERMS) {
    const diff = Math.round((Date.UTC(y, tm - 1, td) - base) / 86400000);
    if (Math.abs(diff) <= 3 && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { name, diff };
  }
  return best;
}
function termLabel(t) {
  const n = Math.abs(t.diff);
  return `${t.name} T${t.diff > 0 ? '−' + n : t.diff < 0 ? '+' + n : '±0'}`;
}

/* ---------------------------- 纯本地模拟天气 ---------------------------- */
/* 长沙冬季特征：湿冷、多阴雨、风不大。温度 5–18℃，湿度 55–95%，风速 3–18 km/h */
function simulateWeather(date) {
  const rng = mulberry32(hashSeed(`${date}|HJ-HISTORY-WX-1`));
  const temp = Math.round((5 + rng() * 13) * 10) / 10;
  const roll = rng();
  const cond = roll < 0.36 ? '晴' : roll < 0.76 ? '多云' : '小雨';
  const hum = Math.round(55 + rng() * 40);
  const wind = Math.round(3 + rng() * 15);
  return { temp, cond, hum, wind };
}

/* ---------------------------- 风格池随机分配 ---------------------------- */
/* 用固定种子洗牌风格池，按天顺序取用：30 天覆盖全部流派且短期内不重样 */
function shuffleStyles() {
  const rng = mulberry32(hashSeed('HJ-HISTORY-STYLE-DECK'));
  const deck = STYLES.slice();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
  }
  return deck;
}

/* ---------------------------- 清单工具 ---------------------------- */
function readManifest() {
  const f = join(ARCDIR, 'manifest.json');
  if (!existsSync(f)) return { version: 1, entries: [] };
  try { return JSON.parse(readFileSync(f, 'utf8')); }
  catch (e) { console.error(`[warn] archive/manifest.json 解析失败：${e.message}`); return { version: 1, entries: [] }; }
}
function seasonOfMonth(m) {
  if (m === 12 || m <= 2) return 'WINTER';
  if (m <= 5) return 'SPRING';
  if (m <= 8) return 'SUMMER';
  return 'AUTUMN';
}
function nextIndexFrom(entries) {
  let max = 0;
  for (const e of entries) {
    const n = parseInt(String(e.idx || '').replace(/\D/g, ''), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}
function sponsorLink() {
  try {
    const p = join(ROOT, 'scripts', 'slots.json');
    return JSON.parse(readFileSync(p, 'utf8')).sponsor || 'https://ifdian.net/a/weatherposter';
  } catch (e) { return 'https://ifdian.net/a/weatherposter'; }
}

/* 给模板产物打上“历史档案”标记，不改动任何旧文件 */
function markHistory(html) {
  return html
    .replace('<html lang="zh-CN"', '<html lang="zh-CN" data-history="1"')
    .replace('— HJ-POSTER / EVOLUTION</title>', '— HJ-POSTER / HISTORY</title>');
}

/* ---------------------------- 主流程 ---------------------------- */
function main() {
  const days = Math.max(1, Math.min(90, Number(arg('days', '30')) || 30));
  const end = arg('end') || shiftDate(todayCN(), -1);
  const start = shiftDate(end, -(days - 1));

  const manifest = readManifest();
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  const known = new Set(entries.map(e => e.file));
  const entryByFile = new Map(entries.map(e => [e.file, e]));
  const deck = shuffleStyles();
  const sponsor = sponsorLink();
  let nextIdx = nextIndexFrom(entries);
  let created = 0;
  let skipped = 0;
  const added = [];

  console.log(`[HISTORY] 区间 ${start} → ${end}（${days} 天）· 风格池 ${STYLES.length} 种 · 纯本地模拟数据`);

  for (let i = 0; i < days; i++) {
    const date = shiftDate(start, i);
    const [y, m, d] = date.split('-').map(Number);
    const dom = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const file = `poster_history_${date.replace(/-/g, '')}.html`;
    const target = join(ARCDIR, file);
    const prior = entryByFile.get(file);
    /* 局部补生成时沿用清单里已登记的流派 / 编号 / 模拟数据，避免与 manifest 脱节 */
    const st = (prior && STYLES.find(s => s.id === prior.style)) || deck[i % deck.length];
    const wx = (prior && prior.weather) || simulateWeather(date);
    const term = nearestTerm(y, m, d);
    const node = term ? termLabel(term) : 'NO NODE';

    let idx = (prior && prior.idx) || pad3(nextIdx);
    let html = '';
    let existed = false;

    if (existsSync(target)) {
      existed = true;
      skipped++;
      try {
        const old = readFileSync(target, 'utf8');
        const hit = old.match(/NO\.(\d{3})/);
        if (hit) idx = hit[1];
      } catch (e) { /* 读取失败时仍不覆盖 */ }
    } else {
      if (!prior) nextIdx++;
      const weatherLine = `长沙 ${wx.temp}°C ${wx.cond} · HUM ${wx.hum}% · WIND ${wx.wind} KM/H`;
      /* wall / center / diagonal 三个版式没有独立气象字段，把数据并入副标题，确保每张海报都带天气 */
      const noWeatherSlot = st.layout === 'wall' || st.layout === 'center' || st.layout === 'diagonal';
      const ctx = {
        style: st,
        layout: st.layout,
        motif: st.motif,
        photo: '',
        kicker: 'HJ-POSTER / WEATHER · HISTORY',
        date: `${y}.${pad2(m)}.${pad2(d)}`,
        day: pad2(d),
        title: st.name.toUpperCase(),
        sub: `${st.zh} · ${st.era} · ${WEEK_ZH[dom]}${noWeatherSlot ? ' · ' + weatherLine : ''}`,
        note: st.note || '',
        node,
        weather: weatherLine,
        idx,
        foot: `NO.${idx} · ${WEEK_EN[dom].slice(0, 3)} · ${MONTH_EN[m - 1]}`,
        sponsor,
        festival: null,
        file,
        y, m, d, dom,
      };
      html = markHistory(renderPoster(ctx));
    }

    if (!DRY && !existed) {
      mkdirSync(ARCDIR, { recursive: true });
      /* flag:'wx' 是最后一道保险：文件已存在会抛 EEXIST，绝不覆盖旧作 */
      writeFileSync(target, html, { encoding: 'utf8', flag: 'wx' });
      created++;
      console.log(`[NEW] ${file} · ${st.name} / ${st.zh} · ${wx.temp}°C ${wx.cond}`);
    } else if (!existed) {
      console.log(`[DRY] ${file} · ${st.name} / ${st.zh} · ${wx.temp}°C ${wx.cond}`);
    }

    if (!known.has(file)) {
      const entry = {
        date,
        file,
        module: 'WEATHER',
        style: st.id,
        styleName: st.name,
        styleZh: st.zh,
        layout: st.layout,
        motif: st.motif,
        idx,
        season: seasonOfMonth(m),
        history: true,
        simulated: true,
        weather: { temp: wx.temp, cond: wx.cond, hum: wx.hum, wind: wx.wind },
      };
      entries.push(entry);
      known.add(file);
      added.push(file);
    }
  }

  if (!DRY) {
    /* 日期倒序；同日保持原有顺序，新条目自然跟随在同日旧条目之后 */
    entries.sort((a, b) => (a.date === b.date ? 0 : (a.date < b.date ? 1 : -1)));
    const next = { ...manifest, version: 1, entries };
    writeFileSync(join(ARCDIR, 'manifest.json'), JSON.stringify(next, null, 2), 'utf8');
    /* 首页月度日历读取根目录 manifest.json，保持同步 */
    writeFileSync(join(ROOT, 'manifest.json'), JSON.stringify(next, null, 2), 'utf8');
  }

  const result = {
    range: `${start} → ${end}`,
    days,
    created,
    skipped,
    manifestAdded: added.length,
    manifestTotal: entries.length,
    files: added,
    dry: DRY,
  };
  console.log(JSON.stringify(result, null, 2));
  return result;
}

main();
