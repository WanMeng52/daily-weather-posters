// HJ-POSTER V5.5.0 · 每年 12-25 圣诞限定调度
// 确定性、自包含、零运行时外链：三套独立插画与编辑排版，本地 Great Vibes 仅走相对路径。
// 该模块不导入 engine.mjs（避免循环依赖），只依赖纯函数 visualSignature。
import { createHash } from 'node:crypto';
import { visualSignature } from './signature.mjs';

const CHRISTMAS_DATE = /^\d{4}-12-25$/;
export function isChristmasDate(dateStr) {
  return CHRISTMAS_DATE.test(String(dateStr || ''));
}

const esc = (value) => String(value == null ? '' : value)
  .replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function digest(...parts) {
  const h = createHash('sha256');
  for (const part of parts) {
    h.update(String(part == null ? '' : part));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 16);
}

function rngFrom(seed) {
  let a = 2166136261;
  for (const ch of String(seed)) {
    a ^= ch.charCodeAt(0);
    a = Math.imul(a, 16777619);
  }
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dot = (number, digits = 1) => Number(number).toFixed(digits);

/* ------------------------------ 节日主题元数据 ------------------------------ */
// 只映射每年 12-25 的三个 slot；风格 / 构图 / 图形 / 配色四者都唯一。
const THEMES = [
  {
    slot: 1,
    styleId: 'christmas-aurora',
    schoolId: 'christmas-aurora',
    name: 'Midnight Aurora Carol',
    short: '午夜极光·颂歌',
    zh: '午夜极光 · 颂歌',
    schoolZh: '圣诞限定 · 午夜极光·颂歌',
    layout: 'aurora-ode',
    composition: 'aurora-ode',
    motif: 'aurora-pines',
    artKind: 'aurora-pines',
    treatment: 'christmas-aurora',
    viz: ['aurora', 'pine-forest', 'great-vibes'],
    direction: 'editorial',
    palette: { id: 'xmas-midnight', mode: 'dark', bg: '#071826', ink: '#f5f1e6', accent: '#efce92', accent2: '#62c9b7', mute: '#c5d8da' },
    params: { horizon: 0.62, auroraBands: 4, pines: 34, moon: 0, cabin: 0, papercutLayers: 2 },
    script: 'Merry Christmas',
    scriptSub: 'A MIDNIGHT CAROL',
    kicker: 'CHRISTMAS LIMITED EDITION',
    h1: '极光之下，<br><span class="gold">颂歌</span>醒来',
    title: '极光之下，颂歌醒来',
    note: '风从湘江吹来，松枝上的星光轻轻一颤。',
    closing: '愿长夜有光 · 愿归途有暖',
    copyKey: 'xmas-aurora-s1',
  },
  {
    slot: 2,
    styleId: 'christmas-invitation',
    schoolId: 'christmas-invitation',
    name: 'Pine & Gilt Invitation',
    short: '松绿烫金·礼盒邀请函',
    zh: '松绿烫金 · 礼盒邀请函',
    schoolZh: '圣诞限定 · 松绿烫金·礼盒邀请函',
    layout: 'gilded-invitation',
    composition: 'gilded-invitation',
    motif: 'gilded-gift',
    artKind: 'gilded-gift',
    treatment: 'christmas-invitation',
    viz: ['snow-etching', 'gift-line', 'great-vibes'],
    direction: 'collage',
    palette: { id: 'xmas-pine', mode: 'dark', bg: '#0b2a22', ink: '#f4efdf', accent: '#e8ca8d', accent2: '#b9685e', mute: '#c6d6c8' },
    params: { border: 2, snowflakes: 14, giftBoxes: 1, bells: 2, ribbonLines: 5 },
    script: 'Merry Christmas',
    scriptSub: 'AN INVITATION TO A GILDED WINTER',
    kicker: 'CHRISTMAS INVITATION',
    h1: '松枝为笺，<br>邀你<span class="gold">入席</span>',
    title: '松枝为笺，邀你入席',
    note: '拆开这封松香味的信。今晚，炉火旁给你留了座。',
    closing: '',
    copyKey: 'xmas-invitation-s2',
  },
  {
    slot: 3,
    styleId: 'christmas-papercut',
    schoolId: 'christmas-papercut',
    name: 'Snow Night, Warm Window',
    short: '雪夜暖灯·剪纸版画',
    zh: '雪夜暖灯 · 剪纸版画',
    schoolZh: '圣诞限定 · 雪夜暖灯·剪纸版画',
    layout: 'papercut-vigil',
    composition: 'papercut-vigil',
    motif: 'papercut-lantern',
    artKind: 'papercut-lantern',
    treatment: 'christmas-papercut',
    viz: ['papercut', 'reindeer', 'window-glow'],
    direction: 'computational',
    palette: { id: 'xmas-snownight', mode: 'dark', bg: '#0a1c30', ink: '#f6efe2', accent: '#f4bd74', accent2: '#b86a5e', mute: '#d0d9dd' },
    params: { archPeak: 0.36, papercutLayers: 5, deer: 1, windows: 2, ornaments: 4, stars: 46 },
    script: 'Merry Christmas',
    scriptSub: 'A PAPER-CUT WINTER NIGHT',
    kicker: 'WINTER FOLK TALE',
    h1: '雪落窗前，<br><span class="warm">灯</span>为你留',
    title: '雪落窗前，灯为你留',
    note: '路尽头的那盏灯，认得你回家的脚步。',
    closing: '',
    copyKey: 'xmas-papercut-s3',
  },
];

export function christmasPlans(count = 3, dateStr = '') {
  return THEMES.slice(0, Math.min(3, Math.max(1, count))).map((theme) => ({
    slot: theme.slot,
    style: { id: theme.styleId, name: theme.name, zh: theme.zh, era: 'CHRISTMAS LIMITED · ' + dateStr.slice(0, 4) },
    layout: theme.layout,
    motif: theme.motif,
    pal: theme.palette,
    treat: theme.treatment,
    viz: theme.viz.slice(),
    direction: theme.direction,
  }));
}

/* ------------------------------ 可复用程序化图形 ------------------------------ */

function sparkD(x, y, r) {
  const k = r * 0.2;
  return `M${dot(x)} ${dot(y - r)} Q${dot(x + k)} ${dot(y - k)} ${dot(x + r)} ${dot(y)} Q${dot(x + k)} ${dot(y + k)} ${dot(x)} ${dot(y + r)} Q${dot(x - k)} ${dot(y + k)} ${dot(x - r)} ${dot(y)} Q${dot(x - k)} ${dot(y - k)} ${dot(x)} ${dot(y - r)} Z`;
}

function pine(x, base, h, w, fill, snow = '') {
  const tier = (top, hh, ww) => `<path d="M${dot(x)} ${dot(top)} L${dot(x + ww / 2)} ${dot(top + hh)} L${dot(x - ww / 2)} ${dot(top + hh)} Z"/>`;
  const cap = snow ? `<path d="M${dot(x)} ${dot(base - h)} L${dot(x + w * 0.1)} ${dot(base - h + h * 0.2)} L${dot(x + w * 0.018)} ${dot(base - h + h * 0.14)} L${dot(x - w * 0.05)} ${dot(base - h + h * 0.22)} L${dot(x - w * 0.1)} ${dot(base - h + h * 0.15)} Z" fill="${snow}" opacity=".72"/>` : '';
  return `<g fill="${fill}">${tier(base - h, h * 0.4, w * 0.56)}${tier(base - h * 0.72, h * 0.5, w * 0.78)}${tier(base - h * 0.42, h * 0.42, w)}<rect x="${dot(x - w * 0.045)}" y="${dot(base - h * 0.15)}" width="${dot(w * 0.09)}" height="${dot(h * 0.21)}"/>${cap}</g>`;
}

function pineRow(rng, n, yMin, yMax, hMin, hMax, wMin, wMax, fill, snow = '') {
  let out = '';
  for (let i = 0; i < n; i++) {
    const x = (i + 0.2 + rng() * 0.6) * (560 / n);
    out += pine(x, yMin + rng() * (yMax - yMin), hMin + rng() * (hMax - hMin), wMin + rng() * (wMax - wMin), fill, snow);
  }
  return out;
}

function starsSvg() {
  const rng = rngFrom('xmas-aurora-stars');
  let out = '';
  for (let i = 0; i < 64; i++) {
    const x = rng() * 560;
    const y = rng() * 515;
    const r = 0.45 + rng() * 1.15;
    out += `<circle cx="${dot(x)}" cy="${dot(y)}" r="${dot(r, 2)}" fill="#f7e7c8" opacity="${dot(0.18 + rng() * 0.62, 2)}"/>`;
  }
  [[62, 118, 7], [492, 94, 9], [144, 302, 5], [486, 298, 6], [416, 178, 4], [38, 398, 4]].forEach(([x, y, r]) => {
    out += `<path d="${sparkD(x, y, r)}" fill="#f6e2b3" opacity=".78"/>`;
  });
  return `<svg viewBox="0 0 560 520" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${out}</svg>`;
}

function auroraCanvas() {
  return `<svg viewBox="0 0 720 520" preserveAspectRatio="none" aria-hidden="true">
  <defs>
    <linearGradient id="x1aurA" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4dc1b7" stop-opacity="0"/><stop offset=".22" stop-color="#5dd7c2" stop-opacity=".7"/><stop offset=".56" stop-color="#8fe6bd" stop-opacity=".52"/><stop offset=".82" stop-color="#f0d690" stop-opacity=".28"/><stop offset="1" stop-color="#f0d690" stop-opacity="0"/></linearGradient>
    <linearGradient id="x1aurB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#59b6e0" stop-opacity="0"/><stop offset=".3" stop-color="#65b6db" stop-opacity=".5"/><stop offset=".7" stop-color="#76d7c2" stop-opacity=".46"/><stop offset="1" stop-color="#e9cd8e" stop-opacity="0"/></linearGradient>
    <linearGradient id="x1aurC" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ce8c8" stop-opacity="0"/><stop offset=".4" stop-color="#a4f0d0" stop-opacity=".55"/><stop offset="1" stop-color="#7ab7d5" stop-opacity="0"/></linearGradient>
    <filter id="x1blur" x="-15%" y="-30%" width="130%" height="170%"><feGaussianBlur stdDeviation="16"/></filter>
  </defs>
  <g filter="url(#x1blur)">
    <path d="M-60 150 C90 40 230 190 390 90 C520 10 650 120 790 34 L790 148 C650 228 520 118 390 208 C230 300 90 150 -60 268 Z" fill="url(#x1aurA)" opacity=".84"/>
    <path d="M-50 246 C120 168 270 296 440 176 C580 80 690 224 790 150 L790 238 C676 302 562 186 438 290 C268 408 118 280 -50 360 Z" fill="url(#x1aurB)" opacity=".72"/>
    <path d="M20 94 C170 8 302 164 456 68 C590 -10 672 76 764 8 L764 82 C676 150 572 82 442 170 C300 254 160 118 14 180 Z" fill="url(#x1aurC)" opacity=".5"/>
  </g>
</svg>`;
}

function auroraLand() {
  const rng = rngFrom('xmas-aurora-forest');
  const far = pineRow(rng, 26, 282, 304, 26, 54, 16, 26, '#0d2c3a');
  const mid = pineRow(rng, 22, 350, 378, 48, 98, 26, 42, '#081f2b');
  const near = pineRow(rng, 15, 462, 520, 96, 176, 36, 62, '#041520', '#bad5d1');
  return `<svg class="land" viewBox="0 0 560 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs>
    <linearGradient id="x1far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#173f52"/><stop offset="1" stop-color="#0b2637"/></linearGradient>
    <linearGradient id="x1hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0e303e"/><stop offset="1" stop-color="#071b27"/></linearGradient>
    <linearGradient id="x1snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b4350"/><stop offset=".5" stop-color="#0e2b37"/><stop offset="1" stop-color="#071925"/></linearGradient>
  </defs>
  <path d="M0 226 L42 192 L84 205 L128 154 L168 188 L212 144 L256 184 L302 162 L356 194 L398 162 L446 198 L494 170 L560 204 L560 560 L0 560 Z" fill="url(#x1far)"/>
  <path d="M118 170 L128 154 L143 172 M200 164 L212 144 L230 170 M388 182 L398 162 L414 184 M484 190 L494 170 L512 194" fill="none" stroke="#d3e6df" stroke-opacity=".22" stroke-width="1.6" stroke-linecap="round"/>
  ${far}
  <path d="M0 316 C72 286 144 302 214 292 C292 280 350 298 426 286 C484 278 522 294 560 284 L560 560 L0 560 Z" fill="url(#x1hill)"/>
  ${mid}
  <path d="M0 398 C66 370 140 388 218 378 C300 366 362 390 432 376 C486 366 526 382 560 372 L560 560 L0 560 Z" fill="url(#x1snow)"/>
  <path d="M24 424 C120 398 198 418 288 404 C394 388 466 410 540 398" fill="none" stroke="#bfe0dc" stroke-opacity=".11" stroke-width="1.4"/>
  ${near}
  <path d="M0 500 C88 472 164 494 254 482 C356 468 438 490 560 474 L560 560 L0 560 Z" fill="#04141f"/>
  <path d="M0 514 C88 490 164 508 254 498 C356 484 438 504 560 490 L560 560 L0 560 Z" fill="#061a25" opacity=".9"/>
</svg>`;
}

function snowEtching() {
  const spots = [[46, 132, 0.82, 14, 0.22], [130, 72, 0.5, 46, 0.16], [468, 112, 0.72, 38, 0.2], [520, 184, 0.42, 12, 0.16], [86, 356, 0.46, 20, 0.13], [478, 396, 0.58, 32, 0.15], [64, 616, 0.62, 54, 0.16], [490, 640, 0.48, 18, 0.13], [128, 880, 0.52, 30, 0.12], [452, 906, 0.7, 48, 0.14], [282, 822, 0.36, 24, 0.1]];
  const uses = spots.map(([x, y, s, r, o]) => `<use href="#x2flake" transform="translate(${x} ${y}) rotate(${r}) scale(${s})" opacity="${o}"/>`).join('');
  return `<svg class="snowpat" viewBox="0 0 560 996" aria-hidden="true">
  <defs>
    <g id="x2arm"><path d="M0 0V-24"/><path d="M0 -13 L-4.6 -18 M0 -13 L4.6 -18 M0 -19 L-3.4 -23 M0 -19 L3.4 -23"/></g>
    <g id="x2flake"><use href="#x2arm"/><use href="#x2arm" transform="rotate(60)"/><use href="#x2arm" transform="rotate(120)"/><use href="#x2arm" transform="rotate(180)"/><use href="#x2arm" transform="rotate(240)"/><use href="#x2arm" transform="rotate(300)"/><circle cx="0" cy="0" r="2.4" fill="none"/></g>
  </defs>
  <g fill="none" stroke="#ecd5a3" stroke-width="1.15" stroke-linecap="round">${uses}</g>
</svg>`;
}

function sprigSvg(cls = '') {
  const rng = rngFrom('xmas-spruce-sprig');
  const yAt = (x) => 26 + x * 0.26 + 9 * Math.sin(x / 44);
  let needles = '';
  for (let x = 24; x <= 178; x += 6) {
    const y = yAt(x);
    const len = 7 + rng() * 10;
    for (const side of [-1, 1]) {
      const ang = (side < 0 ? -0.72 : 0.62) + (rng() - 0.5) * 0.25;
      const nx = x + Math.cos(ang) * len - 3;
      const ny = y + Math.sin(ang) * len;
      needles += `<path d="M${dot(x)} ${dot(y)} L${dot(nx)} ${dot(ny)}"/>`;
    }
  }
  let berries = '';
  [[52, 0], [98, 0], [144, 0]].forEach(([x]) => {
    berries += `<circle cx="${dot(x)}" cy="${dot(yAt(x) + 8)}" r="2.1" fill="#c58670" stroke="none"/>`;
  });
  return `<svg class="branch ${cls}" viewBox="0 0 200 116" aria-hidden="true">
    <g fill="none" stroke="#e2c68f" stroke-width="1" stroke-linecap="round" opacity=".62">
      <path d="M8 34 C56 40 110 58 192 92" stroke-width="1.5"/>${needles}${berries}
    </g>
  </svg>`;
}

function gildedGift() {
  const star = (x, y, r, o = 0.9) => `<path d="${sparkD(x, y, r)}" fill="#f0d699" opacity="${o}"/>`;
  return `<svg class="gift" viewBox="0 0 350 232" aria-hidden="true">
  <defs>
    <linearGradient id="x2gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8e7b9"/><stop offset=".52" stop-color="#dfbd7f"/><stop offset="1" stop-color="#b38a50"/></linearGradient>
    <linearGradient id="x2box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#174536" stop-opacity=".7"/><stop offset="1" stop-color="#071f18" stop-opacity=".8"/></linearGradient>
    <radialGradient id="x2halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#f4d695" stop-opacity=".28"/><stop offset="1" stop-color="#f4d695" stop-opacity="0"/></radialGradient>
  </defs>
  <ellipse cx="175" cy="142" rx="142" ry="92" fill="url(#x2halo)"/>
  ${star(70, 116, 6)}${star(280, 144, 5.2)}${star(58, 190, 3.6, 0.62)}${star(292, 96, 3.4, 0.7)}${star(222, 38, 4.4, 0.7)}${star(120, 32, 3, 0.6)}
  <g fill="none" stroke="url(#x2gold)" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
    <!-- hanging bells -->
    <path d="M46 4 V21"/><path d="M46 21 C33 21 25 32 25 48 C25 55 21 59 16 63 L76 63 C71 59 67 55 67 48 C67 32 59 21 46 21 Z" fill="#e8ca90" fill-opacity=".07"/>
    <path d="M40 52 C41 58 51 58 52 52" opacity=".7"/><circle cx="46" cy="68" r="3.4" fill="#e8ca90" stroke="none"/>
    <path d="M304 4 V18"/><path d="M304 18 C291 18 283 29 283 45 C283 52 279 56 274 60 L334 60 C329 56 325 52 325 45 C325 29 317 18 304 18 Z" fill="#e8ca90" fill-opacity=".07"/>
    <path d="M298 49 C299 55 309 55 310 49" opacity=".7"/><circle cx="304" cy="65" r="3.4" fill="#e8ca90" stroke="none"/>
    <!-- gift box + lid -->
    <rect x="108" y="99" width="134" height="108" rx="4" fill="url(#x2box)"/>
    <rect x="94" y="76" width="162" height="31" rx="4" fill="#0c3025"/>
    <path d="M166 77 V207 M184 77 V207 M94 91.5 H256" stroke-width="2"/>
    <path d="M176 76 C151 33 112 40 124 64 C132 82 158 82 176 76 Z M179 76 C204 33 243 40 231 64 C223 82 197 82 179 76 Z" fill="#e8ca90" fill-opacity=".06"/>
    <path d="M176 78 C167 85 158 93 151 106 M179 78 C188 85 197 93 204 106"/>
    <circle cx="177.5" cy="77" r="5.4" fill="#edcf93"/>
    <!-- small tied bow on box corner -->
    <path d="M214 117 C200 105 195 114 204 121 C208 124 212 121 214 117 Z M217 117 C231 105 236 114 227 121 C223 124 219 121 217 117 Z" stroke-width="1.2"/>
    <circle cx="215.5" cy="118" r="2.2" fill="#edcf93" stroke="none"/>
  </g>
  <g fill="none" stroke="#ecd193" stroke-width="1" opacity=".55" stroke-linecap="round">
    <path d="M92 44 l7 -7 m0 7 l-7 -7 M264 32 l7 -7 m0 7 l-7 -7 M72 146 l6 -6 m0 6 l-6 -6 M300 172 l6 -6 m0 6 l-6 -6"/>
  </g>
  </svg>`;
}

function archPath() {
  return 'M1 439 L1 216 C1 104 108 1 240 1 C372 1 479 104 479 216 L479 439 Z';
}

function hangingOrnament(x, drop, r, fill, cap = '#e8ca8e') {
  return `<line x1="${x}" y1="0" x2="${x}" y2="${drop - r - 4}" stroke="#d9dfd2" stroke-opacity=".5" stroke-width="1"/>`
    + `<rect x="${x - 3}" y="${drop - r - 5}" width="6" height="5" rx="1" fill="${cap}"/>`
    + `<circle cx="${x}" cy="${drop}" r="${r}" fill="${fill}"/>`
    + `<path d="M${x - r * 0.55} ${drop - r * 0.12} A${r} ${r} 0 0 1 ${x + r * 0.56} ${drop - r * 0.56}" fill="none" stroke="#fff" stroke-opacity=".24" stroke-width="1.1" stroke-linecap="round"/>`;
}

function papercutArch() {
  const rng = rngFrom('xmas-papercut-arch');
  const arch = archPath();
  let stars = '';
  for (let i = 0; i < 46; i++) {
    const x = 14 + rng() * 452;
    const y = 18 + rng() * 230;
    stars += `<circle cx="${dot(x)}" cy="${dot(y)}" r="${dot(0.6 + rng() * 1.15, 2)}" fill="#f5e7c8" opacity="${dot(0.2 + rng() * 0.6, 2)}"/>`;
  }
  [[84, 90, 7, .72], [190, 54, 5, .62], [300, 118, 6, .58], [426, 80, 8, .76], [58, 180, 4, .5], [402, 188, 4.4, .55]].forEach(([x, y, r, o]) => {
    stars += `<path d="${sparkD(x, y, r)}" fill="#f6e5bd" opacity="${o}"/>`;
  });
  let snowDots = '';
  for (let i = 0; i < 28; i++) {
    snowDots += `<circle cx="${dot(rng() * 480)}" cy="${dot(210 + rng() * 195)}" r="${dot(0.7 + rng() * 1.5, 2)}" fill="#fbf3e1" opacity="${dot(0.28 + rng() * 0.48, 2)}"/>`;
  }
  const back = pineRow(rng, 9, 314, 330, 46, 78, 26, 40, '#0f3348')
    + pineRow(rng, 6, 332, 342, 36, 60, 22, 34, '#123b4a');
  const front = pine(37, 449, 128, 82, '#12393f', '#e9e5d3') + pine(77, 444, 84, 56, '#1d4749', '#e9e5d3')
    + pine(466, 449, 132, 82, '#12393f', '#e9e5d3') + pine(426, 444, 86, 56, '#1d4749', '#e9e5d3');
  return `<svg class="arch" viewBox="0 0 480 440" aria-hidden="true">
  <defs>
    <clipPath id="x3clip"><path d="${arch}"/></clipPath>
    <linearGradient id="x3sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c4763"/><stop offset=".5" stop-color="#11304c"/><stop offset="1" stop-color="#0c2038"/></linearGradient>
    <linearGradient id="x3snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cddde1"/><stop offset=".45" stop-color="#e9efec"/><stop offset="1" stop-color="#f3f0e5"/></linearGradient>
    <radialGradient id="x3glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffc56e" stop-opacity=".62"/><stop offset=".46" stop-color="#ffb25d" stop-opacity=".22"/><stop offset="1" stop-color="#ffb25d" stop-opacity="0"/></radialGradient>
    <linearGradient id="x3win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffeab4"/><stop offset=".55" stop-color="#ffc76f"/><stop offset="1" stop-color="#ee9a45"/></linearGradient>
    <radialGradient id="x3moon" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#fff4d7"/><stop offset="1" stop-color="#e6d2a2"/></radialGradient>
    <mask id="x3crescent"><rect x="0" y="0" width="480" height="440" fill="#fff"/><circle cx="375" cy="77" r="28" fill="#000"/></mask>
    <filter id="x3soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
  </defs>
  <g transform="translate(0 12)"><path d="${arch}" fill="#051420" opacity=".9"/></g>
  <g transform="translate(0 6)"><path d="${arch}" fill="#14344e"/></g>
  <g clip-path="url(#x3clip)">
    <rect x="0" y="0" width="480" height="440" fill="url(#x3sky)"/>
    <ellipse cx="240" cy="392" rx="280" ry="140" fill="#28617a" opacity=".22" filter="url(#x3soft)"/>
    ${stars}
    <!-- hanging paper ornaments: muted red, warm gold and frost white -->
    ${hangingOrnament(52, 108, 11, '#b86a5e')}
    ${hangingOrnament(98, 170, 8, '#e2c182')}
    ${hangingOrnament(430, 148, 12, '#b86a5e')}
    ${hangingOrnament(392, 206, 9, '#d7e6df')}
    <circle cx="360" cy="84" r="54" fill="#f5e2b8" opacity=".08"/>
    <circle cx="360" cy="84" r="31" fill="url(#x3moon)" mask="url(#x3crescent)" opacity=".94"/>
    <path d="M0 286 C54 266 102 270 156 252 C196 240 232 254 276 248 C326 240 364 252 408 244 C438 238 460 240 480 232 L480 440 L0 440 Z" fill="#0f2e45"/>
    <path d="M0 318 C64 298 118 304 170 294 C218 286 252 298 310 292 C370 284 426 300 480 286 L480 440 L0 440 Z" fill="#0b263c"/>
    ${back}
    <!-- warm light behind the cabin windows -->
    <ellipse cx="240" cy="342" rx="156" ry="110" fill="url(#x3glow)"/>
    <ellipse cx="240" cy="330" rx="110" ry="76" fill="#ffc06b" opacity=".13" filter="url(#x3soft)"/>
    <!-- cabin: cut paper silhouette, frosted roof, warm windows -->
    <rect x="288" y="258" width="17" height="36" fill="#0b1d2f"/>
    <rect x="285" y="256" width="23" height="6" rx="2" fill="#f2ead9"/>
    <path d="M298 252 C283 238 312 230 301 214 C294 202 314 196 310 182" fill="none" stroke="#d9e2dd" stroke-width="3.2" stroke-linecap="round" opacity=".3"/>
    <rect x="178" y="298" width="124" height="91" fill="#0a1a2c"/>
    <path d="M160 303 L240 247 L320 303 Z" fill="#3e303d"/>
    <path d="M160 303 L240 247 L320 303" fill="none" stroke="#f2e9d8" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="M164 303 C188 308 206 307 222 306 M258 306 C279 307 297 307 316 302" fill="none" stroke="#eef0e5" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    <g class="hearth" fill="#ffc671" opacity=".19">
      <ellipse cx="216" cy="338" rx="26" ry="29"/><ellipse cx="263" cy="338" rx="26" ry="29"/>
    </g>
    <rect x="204" y="323" width="25" height="30" rx="1" fill="url(#x3win)"/>
    <rect x="251" y="323" width="25" height="30" rx="1" fill="url(#x3win)"/>
    <g fill="none" stroke="#4b2f27" stroke-width="1.5" opacity=".65">
      <path d="M216.5 323 V353 M204 338 H229 M263.5 323 V353 M251 338 H276"/>
      <rect x="202" y="321" width="29" height="34" rx="1" stroke="#f6d699" stroke-width="1.2" opacity=".6"/>
      <rect x="249" y="321" width="29" height="34" rx="1" stroke="#f6d699" stroke-width="1.2" opacity=".6"/>
    </g>
    <rect x="229" y="350" width="23" height="39" rx="1" fill="#261b24"/>
    <circle cx="247" cy="371" r="1.6" fill="#eac37e"/>
    <path d="M168 390 H320" stroke="#0a1828" stroke-width="5" stroke-linecap="round"/>
    <path d="M0 392 C64 376 124 382 186 386 C234 389 290 384 344 380 C398 376 444 372 480 366 L480 440 L0 440 Z" fill="url(#x3snow)"/>
    <path d="M0 398 C66 384 130 388 186 391 C246 395 300 389 354 386 C406 382 444 378 480 372" fill="none" stroke="#ffffff" stroke-opacity=".32" stroke-width="1.3"/>
    <ellipse cx="216" cy="415" rx="42" ry="6" fill="#7e9bab" opacity=".28"/>
    <!-- reindeer silhouette with a muted red scarf -->
    <g transform="translate(316 322) scale(.88)">
      <ellipse cx="52" cy="96" rx="45" ry="5" fill="#7b99aa" opacity=".35"/>
      <g fill="#071827">
        <ellipse cx="52" cy="55" rx="31" ry="15.5"/>
        <path d="M72 48 C82 38 88 28 92 18 L105 23 C100 37 94 50 84 63 Z"/>
        <ellipse cx="100" cy="19" rx="15" ry="8" transform="rotate(-18 100 19)"/>
        <path d="M90 14 C85 4 81 1 76 -2 C78 7 83 14 90 18 Z"/>
        <path d="M28 49 C19 42 15 46 14 50 C18 54 24 55 29 54 Z"/>
      </g>
      <g fill="none" stroke="#071827" stroke-width="4" stroke-linecap="round">
        <path d="M37 64 L32 79 L34 96"/><path d="M49 65 L47 79 L51 97"/><path d="M68 62 L76 78 L73 96"/><path d="M80 60 L90 76 L87 95"/>
      </g>
      <g fill="none" stroke="#071827" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M98 12 C95 4 89 -3 82 -8 M93 4 C100 -3 101 -11 98 -18 M90 0 L79 -4 M96 -1 L110 -8 M85 -5 L74 -11 M99 -7 L108 -15"/>
      </g>
      <path d="M86 32 L97 33 L95 39 L85 38 Z M85 35 L74 43 L76 48 L88 41 Z" fill="#b86a5e"/>
      <circle cx="96" cy="24" r="1.2" fill="#dfeedd"/>
    </g>
    ${front}
    ${snowDots}
    <path d="M0 432 C70 420 150 430 240 424 C330 418 410 428 480 418 L480 440 L0 440 Z" fill="#f7f2e7" opacity=".9"/>
  </g>
  <path d="${arch}" fill="none" stroke="#f1e8d6" stroke-opacity=".5" stroke-width="1.3"/>
  <path d="${arch}" fill="none" stroke="#081626" stroke-opacity=".7" stroke-width="1.2" transform="translate(240 220) scale(.978) translate(-240 -220)"/>
</svg>`;
}

/* ------------------------------ 共享版式与字体 ------------------------------ */

const SHARED_CSS = `
@font-face{font-family:"Great Vibes";src:url("../assets/fonts/christmas-display.woff2") format("woff2");font-weight:400;font-style:normal;font-display:swap}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{background:#03070c;display:flex;justify-content:center;align-items:flex-start}
.xstage{width:100%;min-height:100vh;display:flex;justify-content:center;align-items:flex-start;padding:30px 12px 40px;background:radial-gradient(1100px 700px at 50% 0%,#132538 0%,#070d16 62%,#03060b 100%)}
.xp{position:relative;width:min(560px,100%);aspect-ratio:560/996;container-type:inline-size;border-radius:calc(20 * var(--u));overflow:hidden;isolation:isolate;color:#f5f1e6;box-shadow:0 calc(30 * var(--u)) calc(80 * var(--u)) rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.06);--u:calc(100cqw / 560);--serif:"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun",Georgia,serif;--sans:"Avenir Next","Helvetica Neue","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;--mono:"SF Mono","JetBrains Mono",Consolas,"Liberation Mono",monospace;--script:"Great Vibes","Segoe Script","Brush Script MT","Times New Roman",serif}
.xp *{min-width:0}
.xsheet{position:absolute;inset:0;overflow:hidden;isolation:isolate;background:var(--xb)}
.xsheet::after{content:"";position:absolute;inset:0;z-index:30;pointer-events:none;opacity:.17;mix-blend-mode:overlay;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='2'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E");background-size:calc(140 * var(--u)) calc(140 * var(--u))}
.xp h1,.xp p{margin:0}
.xp .title,.xp .note{font-synthesis:none;-webkit-font-smoothing:antialiased}
.xp .script{font-weight:400;font-style:normal;text-transform:none}
.xp .gold{color:var(--xgold)}
.xp .warm{color:#f4bd74}
.xp .num{font-variant-numeric:tabular-nums lining-nums}
.xp .kicker{font-family:var(--sans)}
.xp .foot{text-transform:uppercase}
.xp .foot span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@keyframes xdrift{0%{transform:translate3d(-1.6%,-.8%,0) scale(1.02)}100%{transform:translate3d(1.8%,1.2%,0) scale(1.055)}}
@keyframes xtwinkle{0%,100%{opacity:.42;transform:scale(.9)}50%{opacity:1;transform:scale(1.08)}}
@keyframes xglow{0%,100%{opacity:.82}50%{opacity:1}}
@media (max-width:420px){.xstage{padding:16px 8px 24px}.xp{border-radius:calc(14 * var(--u))}}
@media (prefers-reduced-motion:reduce){.xsheet *{animation:none!important}}
@media print{.xstage{padding:0;background:#fff;min-height:0}.xp{box-shadow:none;border-radius:0}}
`;

/* ------------------------------ 版式 01 · 午夜极光 ------------------------------ */

const AURORA_CSS = `
.x1{--xb:#071826;--xgold:#efce92}
.x1 .xbg{position:absolute;inset:0;z-index:0;background:radial-gradient(120% 62% at 50% 0%,#123f4a 0%,#0b2638 34%,#071826 68%),linear-gradient(180deg,#071826 0%,#05131d 100%)}
.x1 .stars{position:absolute;left:0;top:0;width:100%;height:calc(560 * var(--u));z-index:2;pointer-events:none}
.x1 .stars svg{display:block;width:100%;height:100%}
.x1 .aurora{position:absolute;left:-14%;top:-5%;width:128%;height:52%;z-index:1;mix-blend-mode:screen;opacity:.95;filter:blur(calc(5 * var(--u)));animation:xdrift 22s ease-in-out infinite alternate}
.x1 .aurora svg{display:block;width:100%;height:100%}
.x1 .land{position:absolute;left:0;bottom:0;width:100%;height:auto;z-index:3;display:block}
.x1 .topline{position:absolute;left:calc(38 * var(--u));right:calc(38 * var(--u));top:calc(38 * var(--u));z-index:6;display:flex;justify-content:space-between;gap:calc(12 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(10 * var(--u)),10px);line-height:1.4;letter-spacing:.18em;color:#c3d8d8;text-transform:uppercase}
.x1 .topline .gold{color:#ead09b;letter-spacing:.2em}
.x1 .script{position:absolute;left:0;right:0;top:calc(60 * var(--u));z-index:6;text-align:center;font-family:var(--script);font-size:calc(76 * var(--u));line-height:1.1;color:#f4e3bd;text-shadow:0 calc(2 * var(--u)) calc(24 * var(--u)) rgba(238,205,144,.28);letter-spacing:.01em}
.x1 .script-sub{position:absolute;left:0;right:0;top:calc(148 * var(--u));z-index:6;text-align:center;font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.8 * var(--u)),9.8px);line-height:1.4;letter-spacing:.34em;color:#e0c797;text-transform:uppercase}
.x1 .spark{position:absolute;z-index:6;color:#f5dca8;line-height:1;text-shadow:0 0 calc(12 * var(--u)) rgba(245,220,168,.5);animation:xtwinkle 5.5s ease-in-out infinite}
.x1 .spark.s1{left:calc(50 * var(--u));top:calc(122 * var(--u));font-size:calc(17 * var(--u))}
.x1 .spark.s2{right:calc(56 * var(--u));top:calc(106 * var(--u));font-size:clamp(min(8.5px,2.35cqw),calc(12 * var(--u)),12px);animation-delay:-2.2s}
.x1 .spark.s3{right:calc(118 * var(--u));top:calc(58 * var(--u));font-size:clamp(min(8.5px,2.35cqw),calc(9 * var(--u)),9px);animation-delay:-3.4s}
.x1 .x-title{position:absolute;left:calc(38 * var(--u));right:calc(38 * var(--u));top:calc(212 * var(--u));z-index:6;margin:0;font-family:var(--serif);font-weight:700;font-size:calc(52 * var(--u));line-height:1.19;letter-spacing:.055em;color:#f8f4e9;text-shadow:0 calc(2 * var(--u)) calc(24 * var(--u)) rgba(2,13,20,.5);text-align:left}
.x1 .x-title .gold{color:#f0cf93;font-weight:600}
.x1 .edition{position:absolute;left:calc(40 * var(--u));top:calc(366 * var(--u));z-index:6;display:flex;align-items:center;gap:calc(9 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.8 * var(--u)),9.8px);line-height:1.4;letter-spacing:.21em;color:#dcc495;text-transform:uppercase}
.x1 .edition::before{content:"";display:block;width:calc(24 * var(--u));height:1px;background:#dcbf86;opacity:.8}
.x1 .temp{position:absolute;left:calc(32 * var(--u));top:calc(396 * var(--u));z-index:6;display:flex;align-items:flex-start;font-family:var(--serif);font-weight:600;color:#f1cf92;line-height:.86;letter-spacing:-.045em;text-shadow:0 calc(6 * var(--u)) calc(30 * var(--u)) rgba(2,12,20,.55)}
.x1 .temp .num{font-size:calc(162 * var(--u))}
.x1 .temp .unit{font-family:var(--sans);font-size:calc(26 * var(--u));font-weight:600;letter-spacing:0;line-height:1;margin:calc(25 * var(--u)) 0 0 calc(4 * var(--u));color:#f4d9a3}
.x1 .now{position:absolute;right:calc(40 * var(--u));top:calc(436 * var(--u));z-index:6;text-align:right;color:#f6f1e4}
.x1 .now .cond{display:block;font-family:var(--serif);font-size:calc(27 * var(--u));line-height:1.25;letter-spacing:.12em;font-weight:600;color:#fbf6eb}
.x1 .now .feels{display:block;margin-top:calc(8 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.08em;color:#d5e0dd}
.x1 .range{position:absolute;right:calc(40 * var(--u));top:calc(505 * var(--u));z-index:6;display:flex;align-items:center;gap:calc(9 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1.4;letter-spacing:.1em;color:#efe5d0}
.x1 .range i{display:block;width:calc(15 * var(--u));height:1px;background:rgba(239,229,208,.5)}
.x1 .card{position:absolute;left:calc(34 * var(--u));right:calc(34 * var(--u));top:calc(662 * var(--u));z-index:7;padding:calc(16 * var(--u)) calc(20 * var(--u)) calc(15 * var(--u));border:1px solid rgba(237,204,141,.3);border-radius:calc(14 * var(--u));background:linear-gradient(180deg,rgba(8,29,39,.82),rgba(5,18,27,.8));box-shadow:0 calc(18 * var(--u)) calc(40 * var(--u)) rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.06);-webkit-backdrop-filter:blur(calc(8 * var(--u)));backdrop-filter:blur(calc(8 * var(--u)))}
.x1 .metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:calc(8 * var(--u));padding-bottom:calc(11 * var(--u));border-bottom:1px solid rgba(237,204,141,.18)}
.x1 .metric{display:flex;align-items:baseline;gap:calc(8 * var(--u));white-space:nowrap}
.x1 .metric .lab{font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(10 * var(--u)),10px);line-height:1.4;letter-spacing:.16em;color:#d9c18f}
.x1 .metric .val{font-family:var(--sans);font-size:calc(23 * var(--u));line-height:1.25;font-weight:600;color:#f9f4e7;letter-spacing:.01em;font-variant-numeric:tabular-nums lining-nums}
.x1 .metric .val small{font-size:clamp(min(8.5px,2.35cqw),calc(10 * var(--u)),10px);font-weight:400;color:#c9d9d7;margin-left:2px;letter-spacing:.02em}
.x1 .note{display:block;margin-top:calc(12 * var(--u));font-family:var(--serif);font-size:clamp(min(8.5px,2.35cqw),calc(13 * var(--u)),13px);line-height:1.85;letter-spacing:.07em;color:#e8ede7;text-align:left}
.x1 .closing{position:absolute;left:calc(24 * var(--u));right:calc(24 * var(--u));bottom:calc(55 * var(--u));z-index:6;text-align:center;font-family:var(--serif);font-size:clamp(min(8.5px,2.35cqw),calc(11.5 * var(--u)),11.5px);line-height:1.5;letter-spacing:.28em;color:#d4e0dc;text-shadow:0 1px calc(10 * var(--u)) rgba(2,10,15,.6)}
.x1 .foot{position:absolute;left:calc(38 * var(--u));right:calc(38 * var(--u));bottom:calc(21 * var(--u));z-index:6;display:flex;justify-content:space-between;gap:calc(10 * var(--u));font-family:var(--mono);font-size:clamp(min(8.5px,2.35cqw),calc(8.8 * var(--u)),8.8px);line-height:1.4;letter-spacing:.13em;color:rgba(211,224,220,.72)}
.x1 .seal-star{position:absolute;right:calc(44 * var(--u));top:calc(372 * var(--u));z-index:6;color:#ebd29e;font-size:clamp(min(8.5px,2.35cqw),calc(15 * var(--u)),15px);line-height:1;opacity:.85}
`;

function renderAurora({ w, dateDot, weekday, idx }) {
  const hum = w.humText === '—' ? '—' : `${w.humText}<small>%</small>`;
  const wind = w.windText === '—' ? '—' : `${w.windText}<small>km/h</small>`;
  return `<main class="xstage x1">
<article class="xp" data-piece="${esc(idx)}" aria-label="${dateDot.slice(0, 4)}年12月25日 圣诞节限定海报 · 午夜极光·颂歌">
<div class="xsheet">
  <div class="xbg"></div>
  <div class="stars" aria-hidden="true">${starsSvg()}</div>
  <div class="aurora" aria-hidden="true">${auroraCanvas()}</div>
  ${auroraLand()}
  <svg class="carol-star" aria-hidden="true" viewBox="0 0 126 126">
    <circle cx="63" cy="63" r="46" fill="none" stroke="#f4d799" stroke-opacity=".45" stroke-dasharray=".5 5" stroke-linecap="round"/>
    <path d="M63 1Q65 59 104 63Q65 67 63 125Q61 67 22 63Q61 59 63 1Z" fill="#f2d69d"/>
    <path d="M39 39L63 58L87 39L68 63L87 87L63 68L39 87L58 63Z" fill="#f4f4e6"/>
    <circle cx="63" cy="63" r="5" fill="#fff"/>
  </svg>
  <div class="topline"><span>每日天气 · 长沙</span><span class="gold">${esc(dateDot)} · ${weekday}</span></div>
  <div class="script" aria-hidden="true">Merry Christmas</div>
  <div class="script-sub">A MIDNIGHT CAROL · ${dateDot.slice(0, 4)}</div>
  <span class="spark s1" aria-hidden="true">✦</span><span class="spark s2" aria-hidden="true">✦</span><span class="spark s3" aria-hidden="true">✦</span>
  <h1 class="title x-title">极光之下，<br><span class="gold">颂歌</span>醒来</h1>
  <div class="edition kicker">${esc(THEMES[0].kicker)} · NO. ${esc(idx)}</div>
  <span class="seal-star" aria-hidden="true">✦</span>
  <div class="temp" aria-label="温度 ${esc(w.tempText)} 摄氏度"><span class="num" data-length="${String(w.tempText).length}">${esc(w.tempText)}</span><span class="unit">°C</span></div>
  <div class="now"><span class="cond">${esc(w.cond)}</span></div>
  <div class="range" aria-label="最高最低气温"><span>高 ${esc(w.maxText)}°</span><i></i><span>低 ${esc(w.minText)}°</span></div>
  <div class="card">
    <div class="metrics">
      <div class="metric"><span class="lab">湿度</span><span class="val">${hum}</span></div>
      <div class="metric"><span class="lab">风速</span><span class="val">${wind}</span></div>
      <div class="metric"><span class="lab">体感</span><span class="val">${esc(w.feelsText)}<small>°C</small></span></div>
    </div>
    <p class="note">${esc(THEMES[0].note)}</p>
  </div>
  <div class="closing">${esc(THEMES[0].closing)}</div>
  ${frostPrint(w)}
  <div class="foot"><span>HJ.FORM · CHANGSHA</span><span>01 / 03 · AURORA</span></div>
</div>
</article>
</main>`;
}

/* ------------------------------ 版式 02 · 松绿烫金 ------------------------------ */

const INVITATION_CSS = `
.x2{--xb:#0b2a22;--xgold:#e8ca8d}
.x2 .xbg{position:absolute;inset:0;z-index:0;background:radial-gradient(92% 58% at 50% 0%,#1b493b 0%,#12392e 34%,#0b2a22 66%,#061a15 100%)}
.x2 .warmth{position:absolute;left:50%;top:-12%;width:96%;height:46%;transform:translateX(-50%);z-index:1;background:radial-gradient(closest-side,rgba(240,210,150,.22),rgba(240,210,150,0) 72%);filter:blur(calc(14 * var(--u)));pointer-events:none}
.x2 .snowpat{position:absolute;inset:0;width:100%;height:100%;z-index:1;display:block;pointer-events:none}
.x2 .branch{position:absolute;z-index:2;display:block;width:calc(196 * var(--u));height:auto;pointer-events:none}
.x2 .branch.tl{left:calc(20 * var(--u));top:calc(30 * var(--u));transform:rotate(4deg)}
.x2 .branch.tr{right:calc(20 * var(--u));top:calc(30 * var(--u));transform:scaleX(-1) rotate(4deg)}
.x2 .branch.bl{left:calc(20 * var(--u));bottom:calc(24 * var(--u));transform:scaleY(-1) rotate(-4deg);opacity:.55}
.x2 .branch.br{right:calc(20 * var(--u));bottom:calc(24 * var(--u));transform:scale(-1,-1) rotate(-4deg);opacity:.55}
.x2 .frame{position:absolute;inset:calc(22 * var(--u));z-index:4;pointer-events:none;border:1px solid rgba(232,204,146,.56);border-radius:calc(2 * var(--u))}
.x2 .frame::before{content:"";position:absolute;inset:calc(6 * var(--u));border:1px solid rgba(232,204,146,.22);border-radius:calc(1 * var(--u))}
.x2 .corner{position:absolute;z-index:5;color:#e8cc96;font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1;opacity:.9}
.x2 .corner.tl{left:calc(32 * var(--u));top:calc(32 * var(--u))}
.x2 .corner.tr{right:calc(32 * var(--u));top:calc(32 * var(--u))}
.x2 .corner.bl{left:calc(32 * var(--u));bottom:calc(32 * var(--u))}
.x2 .corner.br{right:calc(32 * var(--u));bottom:calc(32 * var(--u))}
.x2 .topline{position:absolute;left:calc(46 * var(--u));right:calc(46 * var(--u));top:calc(51 * var(--u));z-index:6;text-align:center;font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.6 * var(--u)),9.6px);line-height:1.5;letter-spacing:.31em;color:#d9bd88;text-transform:uppercase}
.x2 .script{position:absolute;left:0;right:0;top:calc(73 * var(--u));z-index:6;text-align:center;font-family:var(--script);font-size:calc(74 * var(--u));line-height:1.06;color:#f1d494;text-shadow:0 calc(2 * var(--u)) calc(18 * var(--u)) rgba(0,0,0,.4);letter-spacing:.005em}
.x2 .rule-orn{position:absolute;left:50%;top:calc(156 * var(--u));width:calc(252 * var(--u));transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:calc(11 * var(--u));color:#e6c98f}
.x2 .rule-orn i{flex:1;display:block;height:1px;background:linear-gradient(90deg,rgba(232,204,146,0),rgba(232,204,146,.82))}
.x2 .rule-orn i:last-child{background:linear-gradient(90deg,rgba(232,204,146,.82),rgba(232,204,146,0))}
.x2 .rule-orn span{font-size:clamp(min(8.5px,2.35cqw),calc(12 * var(--u)),12px);line-height:1;text-shadow:0 0 calc(10 * var(--u)) rgba(232,204,146,.45)}
.x2 .x-title{position:absolute;left:calc(38 * var(--u));right:calc(38 * var(--u));top:calc(186 * var(--u));z-index:6;text-align:center;font-family:var(--serif);font-weight:600;font-size:calc(48 * var(--u));line-height:1.22;letter-spacing:.08em;color:#f7f1e0;text-shadow:0 calc(2 * var(--u)) calc(16 * var(--u)) rgba(0,0,0,.32)}
.x2 .x-title .gold{color:#edd092;font-weight:600}
.x2 .subline{position:absolute;left:calc(30 * var(--u));right:calc(30 * var(--u));top:calc(316 * var(--u));z-index:6;text-align:center;font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.2 * var(--u)),9.2px);line-height:1.5;letter-spacing:.24em;color:#d8c08e;text-transform:uppercase;white-space:nowrap}
.x2 .gift{position:absolute;left:50%;top:calc(340 * var(--u));width:calc(352 * var(--u));height:auto;transform:translateX(-50%);z-index:5;display:block;filter:drop-shadow(0 calc(12 * var(--u)) calc(16 * var(--u)) rgba(0,0,0,.34))}
.x2 .temp-row{position:absolute;left:calc(52 * var(--u));right:calc(52 * var(--u));top:calc(580 * var(--u));z-index:6;display:flex;justify-content:space-between;align-items:flex-end;gap:calc(14 * var(--u))}
.x2 .temp{display:flex;align-items:flex-start;font-family:var(--serif);font-weight:600;color:#efcf92;line-height:.83;letter-spacing:-.035em;text-shadow:0 calc(4 * var(--u)) calc(22 * var(--u)) rgba(0,0,0,.32);white-space:nowrap}
.x2 .temp .num{font-size:calc(112 * var(--u))}
.x2 .temp .unit{font-family:var(--sans);font-size:calc(24 * var(--u));font-weight:600;line-height:1;letter-spacing:0;margin:calc(17 * var(--u)) 0 0 calc(4 * var(--u));color:#f0d8a4}
.x2 .condbox{text-align:right;color:#f7f1e1;padding-bottom:calc(6 * var(--u))}
.x2 .condbox .cond{display:block;font-family:var(--serif);font-weight:600;font-size:calc(26 * var(--u));line-height:1.25;letter-spacing:.14em;color:#fbf5e8}
.x2 .condbox .feels{display:block;margin-top:calc(8 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.08em;color:#e5ddc8}
.x2 .condbox .range{display:block;margin-top:calc(3 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.08em;color:#e8d5ab}
.x2 .hair{position:absolute;left:calc(52 * var(--u));right:calc(52 * var(--u));top:calc(694 * var(--u));height:1px;z-index:6;background:linear-gradient(90deg,rgba(232,204,146,0),rgba(232,204,146,.7) 18%,rgba(232,204,146,.7) 82%,rgba(232,204,146,0))}
.x2 .stats{position:absolute;left:calc(54 * var(--u));right:calc(54 * var(--u));top:calc(704 * var(--u));z-index:6;display:grid;grid-template-columns:repeat(3,1fr);gap:calc(10 * var(--u));text-align:center}
.x2 .stat .lab{display:block;font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.8 * var(--u)),9.8px);line-height:1.5;letter-spacing:.22em;color:#d9c18f}
.x2 .stat .val{display:block;margin-top:calc(3 * var(--u));font-family:var(--sans);font-size:calc(19 * var(--u));line-height:1.35;font-weight:600;letter-spacing:.02em;color:#f5efdf;font-variant-numeric:tabular-nums lining-nums}
.x2 .stat .val small{font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.5 * var(--u)),9.5px);font-weight:400;color:#d5d9c8;margin-left:2px;letter-spacing:.02em}
.x2 .note{position:absolute;left:calc(64 * var(--u));right:calc(64 * var(--u));top:calc(770 * var(--u));z-index:6;text-align:center;font-family:var(--serif);font-size:clamp(min(8.5px,2.35cqw),calc(12.5 * var(--u)),12.5px);line-height:1.95;letter-spacing:.08em;color:#ecebd9;text-shadow:0 1px calc(8 * var(--u)) rgba(0,0,0,.28)}
.x2 .date-row{position:absolute;left:calc(30 * var(--u));right:calc(30 * var(--u));top:calc(838 * var(--u));z-index:6;text-align:center;font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(10.2 * var(--u)),10.2px);line-height:1.5;letter-spacing:.24em;color:#ddc596;text-transform:uppercase;white-space:nowrap}
.x2 .foot{position:absolute;left:calc(50 * var(--u));right:calc(50 * var(--u));bottom:calc(26 * var(--u));z-index:6;display:flex;justify-content:space-between;gap:calc(10 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(8.4 * var(--u)),8.4px);line-height:1.4;letter-spacing:.17em;color:rgba(221,227,210,.7)}
`;

function renderInvitation({ w, dateDot, weekday, idx }) {
  return `<main class="xstage x2">
<article class="xp" data-piece="${esc(idx)}" aria-label="${dateDot.slice(0, 4)}年12月25日 圣诞节限定海报 · 松绿烫金·礼盒邀请函">
<div class="xsheet">
  <div class="xbg"></div>
  <div class="warmth" aria-hidden="true"></div>
  ${snowEtching()}
  ${sprigSvg('tl')}${sprigSvg('tr')}${sprigSvg('bl')}${sprigSvg('br')}
  <div class="frame" aria-hidden="true"></div>
  <span class="corner tl" aria-hidden="true">✦</span><span class="corner tr" aria-hidden="true">✦</span><span class="corner bl" aria-hidden="true">✦</span><span class="corner br" aria-hidden="true">✦</span>
  <div class="topline">CHRISTMAS INVITATION · ${esc(dateDot)}</div>
  <div class="script" aria-hidden="true">Merry Christmas</div>
  <div class="rule-orn" aria-hidden="true"><i></i><span>✦</span><i></i></div>
  <h1 class="title x-title">松枝为笺，<br>邀你<span class="gold">入席</span></h1>
  <div class="subline">AN INVITATION TO A GILDED WINTER</div>
  ${gildedGift()}
  <svg class="foil-seal" viewBox="0 0 84 84" aria-hidden="true">
    <defs><linearGradient id="wax" x1="0" y1="0" x2="1" y2="1">
    <stop stop-color="#d46c52"/><stop offset=".55" stop-color="#8b2d29"/><stop offset="1" stop-color="#531c21"/>
    </linearGradient></defs>
    <path fill="url(#wax)" d="M40 2Q55 5 65 10T81 42Q80 56 70 68T41 81Q19 79 10 66T3 38Q2 20 17 12T40 2Z"/>
    <circle cx="42" cy="42" r="31" fill="none" stroke="#f0cc88" stroke-width="1.3"/>
    <path fill="#f5db9e" d="M42 13L44 21L52 22L46 27L48 34L42 30L36 34L38 27L32 22L40 21Z"/>
    <text x="42" y="56" text-anchor="middle" font-family="Georgia,serif" font-size="27" fill="#f8dba2">25</text>
  </svg>
  <div class="temp-row">
    <div class="temp" aria-label="温度 ${esc(w.tempText)} 摄氏度"><span class="num" data-length="${String(w.tempText).length}">${esc(w.tempText)}</span><span class="unit">°C</span></div>
    <div class="condbox"><span class="cond">${esc(w.cond)}</span><span class="range">高 ${esc(w.maxText)}° · 低 ${esc(w.minText)}°</span></div>
  </div>
  <div class="hair" aria-hidden="true"></div>
  <div class="stats">
    <div class="stat"><span class="lab">湿度</span><span class="val">${esc(w.humText)}<small>%</small></span></div>
    <div class="stat"><span class="lab">风速</span><span class="val">${esc(w.windText)}<small>km/h</small></span></div>
    <div class="stat"><span class="lab">体感</span><span class="val">${esc(w.feelsText)}<small>°C</small></span></div>
  </div>
  <p class="note">${esc(THEMES[1].note)}</p>
  <div class="date-row">${esc(dateDot)} · ${weekday} · 长沙 · NO. ${esc(idx)}</div>
  ${frostPrint(w)}
  <div class="foot"><span>HJ.FORM · 02 / 03</span><span>PINE &amp; GILT</span></div>
</div>
</article>
</main>`;
}

/* ------------------------------ 版式 03 · 雪夜剪纸 ------------------------------ */

const PAPERCUT_CSS = `
.x3{--xb:#0a1c30;--xgold:#f4bd74}
.x3 .xbg{position:absolute;inset:0;z-index:0;background:radial-gradient(112% 68% at 50% 0%,#193e5a 0%,#0f2a44 36%,#0a1c30 70%,#071422 100%)}
.x3 .xsheet::after{opacity:.24}
.x3 .edge-glow{position:absolute;left:50%;top:calc(120 * var(--u));width:90%;height:54%;transform:translateX(-50%);z-index:1;background:radial-gradient(closest-side,rgba(101,166,190,.22),rgba(101,166,190,0) 72%);filter:blur(calc(18 * var(--u)));pointer-events:none}
.x3 .mast{position:absolute;left:calc(38 * var(--u));right:calc(38 * var(--u));top:calc(40 * var(--u));z-index:6;display:flex;justify-content:space-between;gap:calc(10 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.6 * var(--u)),9.6px);line-height:1.5;letter-spacing:.2em;color:#d9d4c2;text-transform:uppercase}
.x3 .mast .r{color:#e8d3ad}
.x3 .script{position:absolute;left:0;right:0;top:calc(64 * var(--u));z-index:6;text-align:center;font-family:var(--script);font-size:calc(67 * var(--u));line-height:1.04;color:#f6efdf;text-shadow:0 calc(2 * var(--u)) calc(20 * var(--u)) rgba(0,0,0,.38);letter-spacing:.004em}
.x3 .arch{position:absolute;left:calc(40 * var(--u));top:calc(150 * var(--u));width:calc(480 * var(--u));height:auto;z-index:4;display:block;filter:drop-shadow(0 calc(14 * var(--u)) calc(16 * var(--u)) rgba(0,0,0,.38))}
.x3 .x-title{position:absolute;left:calc(40 * var(--u));right:calc(40 * var(--u));top:calc(600 * var(--u));z-index:6;font-family:var(--serif);font-weight:700;font-size:calc(45 * var(--u));line-height:1.18;letter-spacing:.065em;color:#f8f2e4;text-shadow:0 calc(2 * var(--u)) calc(16 * var(--u)) rgba(0,0,0,.38)}
.x3 .x-title .warm{color:#f6c27c;font-weight:600}
.x3 .seal{position:absolute;right:calc(58 * var(--u));top:calc(606 * var(--u));z-index:7;width:calc(50 * var(--u));height:calc(50 * var(--u));display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid rgba(206,119,105,.92);outline:1px solid rgba(206,119,105,.38);outline-offset:calc(2 * var(--u));border-radius:calc(4 * var(--u));background:rgba(12,31,48,.46);color:#d99b8b;font-family:var(--serif);font-size:clamp(min(8.5px,2.35cqw),calc(10.5 * var(--u)),10.5px);line-height:1.18;letter-spacing:.06em;transform:rotate(7deg);text-align:center}
.x3 .temp{position:absolute;left:calc(36 * var(--u));top:calc(708 * var(--u));z-index:6;display:flex;align-items:flex-start;font-family:var(--serif);font-weight:600;color:#f4bf78;line-height:.86;letter-spacing:-.04em;text-shadow:0 calc(5 * var(--u)) calc(24 * var(--u)) rgba(0,0,0,.42)}
.x3 .temp .num{font-size:calc(106 * var(--u))}
.x3 .temp .unit{font-family:var(--sans);font-size:calc(23 * var(--u));font-weight:600;line-height:1;letter-spacing:0;margin:calc(16 * var(--u)) 0 0 calc(4 * var(--u));color:#f5d2a3}
.x3 .now{position:absolute;right:calc(40 * var(--u));top:calc(720 * var(--u));z-index:6;text-align:right;padding-bottom:calc(4 * var(--u))}
.x3 .now .cond{display:block;font-family:var(--serif);font-weight:600;font-size:calc(26 * var(--u));line-height:1.25;letter-spacing:.12em;color:#faf3e4}
.x3 .now .feels{display:block;margin-top:calc(8 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.08em;color:#dde3e1}
.x3 .now .range{display:block;margin-top:calc(2 * var(--u));font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(11 * var(--u)),11px);line-height:1.5;letter-spacing:.08em;color:#efd9b1}
.x3 .stats{position:absolute;left:calc(40 * var(--u));right:calc(40 * var(--u));top:calc(812 * var(--u));z-index:6;display:grid;grid-template-columns:repeat(3,1fr);gap:calc(8 * var(--u));padding:calc(8 * var(--u)) 0 calc(7 * var(--u));border-top:1px solid rgba(244,237,221,.26);border-bottom:1px solid rgba(244,237,221,.16);text-align:center}
.x3 .stat .lab{display:inline;font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.8 * var(--u)),9.8px);line-height:1.5;letter-spacing:.18em;color:#e6c696;margin-right:calc(7 * var(--u))}
.x3 .stat .val{display:inline;font-family:var(--sans);font-size:calc(18 * var(--u));line-height:1.35;font-weight:600;letter-spacing:.01em;color:#f7f1e3;white-space:nowrap;font-variant-numeric:tabular-nums lining-nums}
.x3 .stat .val small{font-family:var(--sans);font-size:clamp(min(8.5px,2.35cqw),calc(9.5 * var(--u)),9.5px);font-weight:400;color:#d7ddd8;margin-left:2px}
.x3 .note{position:absolute;left:calc(44 * var(--u));right:calc(44 * var(--u));top:calc(861 * var(--u));z-index:6;text-align:center;font-family:var(--serif);font-size:clamp(min(8.5px,2.35cqw),calc(12.5 * var(--u)),12.5px);line-height:1.8;letter-spacing:.055em;color:#eae8de}
.x3 .foot{position:absolute;left:calc(40 * var(--u));right:calc(40 * var(--u));bottom:calc(19 * var(--u));z-index:6;display:flex;justify-content:space-between;gap:calc(10 * var(--u));font-family:var(--mono);font-size:clamp(min(8.5px,2.35cqw),calc(8.4 * var(--u)),8.4px);line-height:1.4;letter-spacing:.15em;color:rgba(220,226,219,.7)}
`;

function renderPapercut({ w, dateDot, weekday, idx }) {
  return `<main class="xstage x3">
<article class="xp" data-piece="${esc(idx)}" aria-label="${dateDot.slice(0, 4)}年12月25日 圣诞节限定海报 · 雪夜暖灯·剪纸版画">
<div class="xsheet">
  <div class="xbg"></div>
  <div class="edge-glow" aria-hidden="true"></div>
  <div class="mast"><span>${esc(THEMES[2].kicker)} · 圣诞限定 03 / 03</span><span class="r">${esc(dateDot)} · ${weekday}</span></div>
  <div class="script" aria-hidden="true">Merry Christmas</div>
  ${papercutArch()}
  <h1 class="title x-title">雪落窗前，<br><span class="warm">灯</span>为你留</h1>
  <div class="seal" aria-hidden="true"><span>圣诞</span><span>限定</span></div>
  <div class="temp" aria-label="温度 ${esc(w.tempText)} 摄氏度"><span class="num" data-length="${String(w.tempText).length}">${esc(w.tempText)}</span><span class="unit">°C</span></div>
  <div class="now"><span class="cond">${esc(w.cond)}</span><span class="range">高 ${esc(w.maxText)}° · 低 ${esc(w.minText)}°</span></div>
  <div class="stats">
    <div class="stat"><span class="lab">湿度</span><span class="val">${esc(w.humText)}<small>%</small></span></div>
    <div class="stat"><span class="lab">风速</span><span class="val">${esc(w.windText)}<small>km/h</small></span></div>
    <div class="stat"><span class="lab">体感</span><span class="val">${esc(w.feelsText)}<small>°C</small></span></div>
  </div>
  <p class="note">${esc(THEMES[2].note)}</p>
  ${frostPrint(w)}
  <div class="foot"><span>HJ.FORM · 长沙 · NO. ${esc(idx)}</span><span>PAPER-CUT · ${dateDot.slice(0, 4)}</span></div>
</div>
</article>
</main>`;
}

/* ------------------------------ 天气视图 / 指纹 / 装配 ------------------------------ */

function wxView(wx) {
  const isNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  const num = (v) => (isNum(v) ? Math.round(Number(v)) : '—');
  const tempText = num(wx && wx.temp);
  const humText = num(wx && wx.hum);
  const windText = num(wx && wx.wind);
  const feelsText = num(wx && (wx.feels ?? wx.temp));
  const maxText = num(wx && wx.max);
  const minText = num(wx && wx.min);
  const cond = String((wx && wx.cond) || '冬日').trim() || '冬日';
  const ready = isNum(wx && wx.temp) && isNum(wx && wx.hum) && isNum(wx && wx.wind);
  const line = `温度 ${tempText}°C ｜ ${cond} ｜ 湿度 ${humText}% ｜ 风速 ${windText} km/h ｜ 体感 ${feelsText}°C ｜ 高 ${maxText}° 低 ${minText}°`;
  return { tempText, humText, windText, feelsText, maxText, minText, cond, ready, line };
}

function dateMeta(dateStr) {
  const weeks = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const d = new Date(`${dateStr}T00:00:00Z`);
  return { dateDot: dateStr.replace(/-/g, '.'), weekday: weeks[d.getUTCDay()] || 'FRI' };
}

// A single small, deterministic inset records the same weather for the three prints.
// Branches encode humidity and their lean follows wind speed, without external imagery.
function frostPrint(w) {
  const branches = Math.round(Math.max(0, Math.min(100, Number(w.humText) || 0)) / 20) + 2;
  const sway = Math.min(18, Math.max(0, Number(w.windText) || 0) * 0.6);
  const arm = Array.from({length: branches}, (_, i) => {
    const y = 8 + i * 22 / (branches - 1), width = 2 + i % 3;
    return `M0 ${y}l${width} ${width + 1}M0 ${y}l-${width} ${width + 1}`;
  }).join('');
  const crystal = Array.from({length: 6}, (_, i) =>
    `<path transform="rotate(${i * 60})" d="M0 0V34${arm}"/>`).join('');
  return `<div class="frost-print" aria-hidden="true"><span>28°11′ N</span>
    <svg viewBox="-38 -38 76 76" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round">
    <g transform="rotate(${sway})">${crystal}</g></svg><span>112°59′ E</span></div>`;
}

const EDITION_CSS = `
.xp .xsheet{--u:calc(100cqw / 560)}
.xp .x-title,.xp .note{text-wrap:balance}
.xp .script,.xp .num,.xp .cond{white-space:nowrap}
.xp .foot,.xp .stat,.xp .metrics{font-variant-numeric:tabular-nums}
.xp .now,.xp .condbox{max-width:42%}
.xp .now .cond,.xp .condbox .cond{white-space:normal;text-wrap:balance;line-height:1.15}
.xp .num[data-length="3"]{font-size:calc(92 * var(--u))}
.xp .x-title{line-height:1.14;letter-spacing:.04em}
.xp .note{font-size:calc(14.5 * var(--u));letter-spacing:.075em;line-height:1.65}
.xp .script{font-size:calc(65 * var(--u))}
.xp .foot{font-size:calc(10.5 * var(--u));letter-spacing:.09em}
.xp .carol-star{position:absolute;z-index:5;top:21%;right:9%;width:20%;filter:drop-shadow(0 0 10px #f0c16d77)}
.xp .foil-seal{position:absolute;z-index:6;top:48%;right:14%;width:13.4%;transform:rotate(12deg);filter:drop-shadow(1px 3px 5px #051813aa)}
.x2 .xp .foot{bottom:calc(40 * var(--u))}
.x3 .xp .stats{top:calc(821 * var(--u))}
.x3 .xp .note{top:calc(875 * var(--u))}
.xp .frost-print{position:absolute;display:flex;gap:calc(12 * var(--u));align-items:center;justify-content:center;
  left:0;right:0;bottom:calc(72 * var(--u));z-index:8;pointer-events:none;
  font:calc(10.5 * var(--u))/1 var(--mono);letter-spacing:.14em;color:var(--xgold)}
.frost-print svg{width:calc(41 * var(--u));height:auto}
.x1 .frost-print{bottom:calc(102 * var(--u))}
.x3 .frost-print{bottom:calc(47 * var(--u))}
.x3 .frost-print svg{width:calc(33 * var(--u))}
.x2 .xp .gold{color:#f4dca8}
@keyframes ember-breathe{from{opacity:.11}to{opacity:.42}}
@media(prefers-reduced-motion:no-preference) and (min-width:440px){
  .xp .hearth{animation:ember-breathe 3.8s ease-in-out infinite alternate}
  .xp .carol-star{animation:xglow 4.8s ease-in-out infinite alternate}
}
@media print{.xp *,.xp *::before,.xp *::after{animation:none!important}.xp{print-color-adjust:exact}}
`;

function themeCss(theme) {
  return SHARED_CSS + [AURORA_CSS, INVITATION_CSS, PAPERCUT_CSS][theme.slot - 1] + EDITION_CSS;
}

function buildHtml(theme, data) {
  const idx = data.idx;
  const source = data.weatherSource || (data.w.ready ? 'open-meteo' : 'offline-preview');
  const engine = data.v5Version || '5.5.0';
  const attrs = [
    `lang="zh-CN"`, `data-engine="${esc(engine)}"`, `data-style="${esc(theme.styleId)}"`,
    `data-school="${esc(theme.schoolId)}"`, `data-layout="${esc(theme.layout)}"`,
    `data-composition="${esc(theme.composition)}"`, `data-direction="${esc(theme.direction)}"`,
    `data-motif="${esc(theme.motif)}"`, `data-art="${esc(theme.artKind)}"`,
    `data-palette="${esc(theme.palette.id)}"`, `data-treatment="${esc(theme.treatment)}"`,
    `data-viz="${esc(theme.viz.join('+'))}"`, `data-slot="${theme.slot}"`,
    `data-poster-id="${esc(data.posterId)}"`, `data-poster-seed="${esc(data.posterSeed)}"`,
    `data-text-fingerprint="${data.fp.text}"`, `data-copy-fingerprint="${data.fp.copy}"`,
    `data-image-fingerprint="${data.fp.image}"`, `data-content-fingerprint="${data.fp.content}"`,
    `data-weather-source="${esc(source)}"`, `data-title-px="48"`, `data-note-px="12"`,
    `data-score-kind="static-structure"`, `data-protect="2"`, `data-wx-ready="${data.w.ready ? 1 : 0}"`,
    `data-score="pending"`, `data-edition="christmas-${data.dateDot.slice(0, 4)}"`,
  ].join(' ');
  const view = {
    w: data.w, dateDot: data.dateDot, weekday: data.weekday, idx,
  };
  const body = theme.slot === 1 ? renderAurora(view) : theme.slot === 2 ? renderInvitation(view) : renderPapercut(view);
  const desc = `${theme.schoolZh} / ${data.dateDot} / ${data.w.line} / 每日天气海报`;
  return `<!DOCTYPE html>
<html ${attrs}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(theme.title)} · ${esc(data.dateDot)} · ${esc(theme.zh)} · 圣诞限定</title>
<meta name="description" content="${esc(desc)}">
<meta name="generator" content="HJ-POSTER V${esc(engine)} · Christmas Limited ${data.dateDot.slice(0, 4)}">
<style>${themeCss(theme)}</style>
</head>
<body>
${source === 'simulation' ? '<div style="position:fixed;top:0;z-index:90;padding:6px 14px;background:#f2d69d;color:#152021">设计预览 · 模拟天气</div>' : ''}
${body}
</body>
</html>
`;
}

export function christmasContentFor(themeOrSlot) {
  const theme = typeof themeOrSlot === 'number' ? THEMES[themeOrSlot - 1] : themeOrSlot;
  return theme ? { title: theme.title, note: theme.note, copyKey: theme.copyKey } : null;
}

/**
 * engine.planV5Slot 的圣诞限定分支。返回与常规 V5 计划相同的 chosen 契约。
 * 不使用 Math.random / 网络 / 运行时字体 CDN；不读取也不改写 ctx.photo。
 */
export function planChristmasSlot(opts = {}) {
  const dateStr = opts.dateStr || (opts.ctx && opts.ctx.dateStr) || '';
  if (!isChristmasDate(dateStr)) return null;
  const ctx = opts.ctx || {};
  const slot = Math.max(1, Math.min(3, Number(ctx.slot || opts.slot || 1)));
  const theme = THEMES[slot - 1];
  const posterId = String(opts.posterId || ctx.posterId || ctx.file || `slot-${slot}`);
  const posterSeed = String(opts.posterSeed || ctx.posterSeed || `${dateStr}|${posterId}|${theme.styleId}|${opts.v5Version || '5.5.0'}`);
  const w = wxView(opts.wx);
  const { dateDot, weekday } = dateMeta(dateStr);
  const idx = String(ctx.idx || '---');
  const weatherSource = opts.weatherSource || (w.ready ? 'open-meteo' : 'offline-preview');
  const title = theme.title;
  const note = theme.note;
  const fp = {
    algorithm: 'sha256-16',
    seed: posterSeed,
    text: digest('text', 'christmas-' + dateStr.slice(0, 4), theme.styleId, theme.schoolId, posterSeed, dateDot, title, note, w.line),
    copy: digest('copy', theme.copyKey, posterSeed),
    image: digest('image', 'christmas-' + dateStr.slice(0, 4), theme.styleId, theme.artKind, theme.palette.id, w.humText, w.windText, JSON.stringify(theme.params)),
    content: '',
  };
  fp.content = digest('content', fp.text, fp.copy, fp.image);
  const sig = visualSignature({
    school: theme.schoolId,
    composition: theme.composition,
    artKind: theme.artKind,
    layout: theme.layout,
    palette: theme.palette,
    material: null,
    params: theme.params,
  });
  const markup = buildHtml(theme, {
    w, dateDot, weekday, idx, posterId, posterSeed, fp, weatherSource, v5Version: opts.v5Version,
  });
  const checks = [w.ready, /<h1\b/.test(markup), /<svg\b/.test(markup),
    /data-slot="[123]"/.test(markup), /<\/html>\s*$/.test(markup), !/https?:\/\/(?!www\.w3\.org)/.test(markup),
    [w.tempText, w.minText, w.maxText, w.feelsText, w.windText, w.humText].every(Number.isFinite)];
  const score = Math.round(100 * checks.filter(Boolean).length / checks.length);
  const html = markup.replace('data-score="pending"', `data-score="${score}"`);
  const direction = opts.direction || theme.direction;
  const copy = { key: theme.copyKey, note, title };
  const design = {
    school: theme.schoolId,
    schoolZh: theme.schoolZh,
    composition: theme.composition,
    art: theme.artKind,
    artKind: theme.artKind,
    layout: theme.layout,
    palette: theme.palette.id,
    paletteFamily: sig.palette,
    material: null,
    params: theme.params,
    direction,
    copy,
    limited: 'christmas-' + dateStr.slice(0, 4),
    festival: '圣诞节',
  };
  const school = { id: theme.schoolId, zh: theme.schoolZh };
  const chosen = {
    variant: 0,
    posterId,
    posterSeed,
    styleId: theme.styleId,
    school,
    palette: theme.palette,
    composition: theme.composition,
    art: { kind: theme.artKind },
    built: { html },
    content: {
      title, note, copyKey: theme.copyKey, copy, sub: theme.scriptSub, kicker: theme.kicker,
      date: dateDot, weatherLine: w.line, footer: `NO. ${idx}`,
      weather: { temp: opts.wx ? opts.wx.temp : null, ready: w.ready },
    },
    material: null,
    direction,
    score: { total: score, kind: 'static-structure' },
    signature: sig,
    sig,
    design,
    fingerprints: fp,
    html,
  };
  return {
    school,
    sig,
    posterId,
    posterSeed,
    candidates: [chosen],
    chosen,
    fallback: false,
    rejected: [],
    reason: null,
    direction,
    directionFallback: null,
    christmas: { limited: true, theme: theme.short, slot },
  };
}

export { THEMES as CHRISTMAS_THEMES };
