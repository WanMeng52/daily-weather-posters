import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.CDP_PORT || 9222;
const BASE = process.env.BASE || 'http://127.0.0.1:8125';
const OUT = 'E:/Deepseek_wrok/site/_shots';
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let list;
for (let i = 0; i < 40; i++) {
  try { list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); break; } catch { await sleep(300); }
}
const page = list.find(t => t.type === 'page');
if (!page) throw new Error('no page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
});
const send = (method, params = {}) => {
  const id = ++seq; ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
};
const evalv = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) return { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
};
const shot = async (name, full = false) => {
  const params = { format: 'png', captureBeyondViewport: full };
  if (full) {
    const m = await send('Page.getLayoutMetrics');
    const s = m.cssContentSize || m.contentSize;
    params.clip = { x: 0, y: 0, width: s.width, height: s.height, scale: 1 };
  }
  const r = await send('Page.captureScreenshot', params);
  fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64'));
};

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

const results = {};
const nav = async (url) => {
  await send('Page.navigate', { url });
  await sleep(4500);
};

await nav(`${BASE}/detail.html?cat=spatial`);
results.reading = await evalv(`(() => {
  const er = document.getElementById('ext-read');
  const dn = document.getElementById('design-notes');
  const meta = document.querySelector('.meta-list');
  const notes = document.querySelector('.notes');
  const list = document.getElementById('er-list');
  return {
    exists: !!er,
    rows: list ? [...list.children].map(li => li.textContent.trim()) : [],
    cat: document.getElementById('er-cat')?.textContent,
    rect: er ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(er.getBoundingClientRect()) : null,
    notesRect: notes ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(notes.getBoundingClientRect()) : null,
    afterNotes: !!(dn && meta && dn.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    amb: (() => { const a = document.getElementById('ambience'); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, state: document.getElementById('amb-state')?.textContent }; })()
  };
})()`);
await shot('detail-desktop.png');

// 分类切换
for (const cat of ['typo', 'ipui']) {
  await send('Page.navigate', { url: `${BASE}/detail.html?cat=${cat}` });
  await sleep(1800);
  results['reading_' + cat] = await evalv(`(() => ({
    rows: [...document.querySelectorAll('#er-list li')].map(li => li.textContent.trim()),
    cat: document.getElementById('er-cat')?.textContent
  }))()`);
}

// 移动端详情页
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await nav(`${BASE}/detail.html?cat=typo`);
results.mobileDetail = await evalv(`(() => {
  const a = document.querySelector('#ambience .aplayer-body');
  const s = document.getElementById('amb-state');
  const er = document.getElementById('ext-read');
  const notes = document.querySelector('.notes');
  return {
    body: a ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(a.getBoundingClientRect()) : null,
    bodyPos: a ? getComputedStyle(a).position : null,
    status: s ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height, txt: s.textContent }))(s.getBoundingClientRect()) : null,
    er: er ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(er.getBoundingClientRect()) : null,
    notes: notes ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(notes.getBoundingClientRect()) : null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
})()`);
await shot('detail-mobile.png');

// 首页：播放器与系统日志不重叠
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await nav(`${BASE}/index.html`);
results.home = await evalv(`(() => {
  const a = document.querySelector('#ambience .aplayer-body');
  const log = document.getElementById('syslog');
  const hud = document.getElementById('hud');
  const cards = document.querySelectorAll('.grid .card');
  return {
    player: a ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(a.getBoundingClientRect()) : null,
    syslog: log ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(log.getBoundingClientRect()) : null,
    hud: hud ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(hud.getBoundingClientRect()) : null,
    cards: cards.length,
    grid: (() => { const g = document.querySelector('.grid'); return g ? getComputedStyle(g).gridTemplateColumns : null; })(),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
})()`);
await shot('index-desktop.png');

// 播放状态：点击真实 APlayer 播放按钮
results.playerBefore = await evalv(`(() => {
  const btn = document.querySelector('#ambience .aplayer-button.aplayer-play');
  return { hasBtn: !!btn, state: document.getElementById('amb-state')?.textContent, playingClass: document.getElementById('ambience').classList.contains('is-playing'), audio: !!document.querySelector('#ambience audio') };
})()`);
await evalv(`(() => { const b = document.querySelector('#ambience .aplayer-button.aplayer-play'); if (b) b.click(); return !!b; })()`);
await sleep(3500);
results.playerPlaying = await evalv(`(() => {
  const root = document.getElementById('ambience');
  const eq = root.querySelector('.amb-eq');
  return {
    state: document.getElementById('amb-state')?.textContent,
    isPlaying: root.classList.contains('is-playing'),
    eqAnim: eq ? getComputedStyle(eq.querySelector('i')).animationName : null,
    eqPlayingAnim: eq ? getComputedStyle(eq.querySelector('i')).animationName : null,
    heights: eq ? [...eq.children].map(i => i.getBoundingClientRect().height) : [],
    anyAudio: [...document.querySelectorAll('audio')].map(a => ({ paused: a.paused, src: (a.currentSrc || a.src).slice(0, 60), t: a.currentTime }))
  };
})()`);
await shot('index-playing.png');
await evalv(`(() => { const b = document.querySelector('#ambience .aplayer-button.aplayer-pause'); if (b) b.click(); return !!b; })()`);
await sleep(1200);
results.playerPaused = await evalv(`(() => {
  const root = document.getElementById('ambience');
  const eq = root.querySelector('.amb-eq');
  return {
    state: document.getElementById('amb-state')?.textContent,
    isPlaying: root.classList.contains('is-playing'),
    eqAnim: eq ? getComputedStyle(eq.querySelector('i')).animationName : null,
    heights: eq ? [...eq.children].map(i => i.getBoundingClientRect().height) : [],
    anyAudio: [...document.querySelectorAll('audio')].map(a => ({ paused: a.paused, t: a.currentTime }))
  };
})()`);
await shot('index-paused.png');

await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await nav(`${BASE}/index.html`);
results.homeMobile = await evalv(`(() => {
  const a = document.querySelector('#ambience .aplayer-body');
  const s = document.getElementById('amb-state');
  return {
    player: a ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(a.getBoundingClientRect()) : null,
    status: s ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(s.getBoundingClientRect()) : null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    gridCols: getComputedStyle(document.querySelector('.grid')).gridTemplateColumns
  };
})()`);
await shot('index-mobile.png');

fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
ws.close();
