const PORT = 9222; const BASE = 'http://127.0.0.1:8125';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
});
const send = (method, params = {}) => { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { resolve: res, reject: rej })); };
const evalv = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); return r.exceptionDetails ? { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}/index.html` });
await sleep(8000);

const before = await evalv(`(() => {
  const host = document.querySelector('meting-js');
  const ap = host && host.aplayer;
  const body = document.querySelector('#ambience .aplayer-body');
  const info = document.querySelector('#ambience .aplayer-info');
  return {
    hasInstance: !!ap,
    state: document.getElementById('amb-state').textContent,
    body: body ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(body.getBoundingClientRect()) : null,
    infoDisplay: info ? getComputedStyle(info).display : null,
    narrow: document.querySelector('#ambience .aplayer')?.classList.contains('aplayer-narrow'),
    audio: ap && ap.audio ? { paused: ap.audio.paused, src: (ap.audio.currentSrc || ap.audio.src || '').slice(0, 120), ready: ap.audio.readyState, err: ap.audio.error?.code || null } : null,
    hasOn: !!(ap && typeof ap.on === 'function'),
    playBtn: !!document.querySelector('#ambience .aplayer-button.aplayer-play')
  };
})()`);

const played = await evalv(`(async () => {
  const ap = document.querySelector('meting-js').aplayer;
  try { await ap.play(); } catch (e) { return 'throw:' + e.message; }
  return 'ok';
})()`);
await sleep(5000);

const afterPlay = await evalv(`(() => {
  const ap = document.querySelector('meting-js').aplayer;
  const root = document.getElementById('ambience');
  const eq = root.querySelector('.amb-eq');
  return {
    state: document.getElementById('amb-state').textContent,
    isPlaying: root.classList.contains('is-playing'),
    eqAnim: getComputedStyle(eq.querySelector('i')).animationName,
    heights: [...eq.children].map(i => i.getBoundingClientRect().height),
    audio: { paused: ap.audio.paused, t: ap.audio.currentTime, ready: ap.audio.readyState, err: ap.audio.error?.code || null, src: (ap.audio.currentSrc || ap.audio.src || '').slice(0, 120) }
  };
})()`);

const paused = await evalv(`(async () => { const ap = document.querySelector('meting-js').aplayer; ap.pause(); return 'ok'; })()`);
await sleep(1200);
const afterPause = await evalv(`(() => {
  const root = document.getElementById('ambience');
  const eq = root.querySelector('.amb-eq');
  return {
    state: document.getElementById('amb-state').textContent,
    isPlaying: root.classList.contains('is-playing'),
    eqAnim: getComputedStyle(eq.querySelector('i')).animationName,
    heights: [...eq.children].map(i => i.getBoundingClientRect().height),
    audio: { paused: document.querySelector('meting-js').aplayer.audio.paused, t: document.querySelector('meting-js').aplayer.audio.currentTime }
  };
})()`);

// 移动端详情页，等更久
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `${BASE}/detail.html?cat=typo` });
await sleep(8000);
const mobile = await evalv(`(() => {
  const a = document.querySelector('#ambience .aplayer-body');
  const s = document.getElementById('amb-state');
  const host = document.querySelector('meting-js');
  return {
    hasInstance: !!(host && host.aplayer),
    body: a ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(a.getBoundingClientRect()) : null,
    pic: (() => { const p = document.querySelector('#ambience .aplayer-pic'); return p ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(p.getBoundingClientRect()) : null; })(),
    status: (() => { const p = document.querySelector('.amb-status'); return p ? (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(p.getBoundingClientRect()) : null; })(),
    state: s.textContent,
    infoDisplay: getComputedStyle(document.querySelector('#ambience .aplayer-info')).display
  };
})()`);

console.log(JSON.stringify({ before, played, afterPlay, paused, afterPause, mobile }, null, 2));
ws.close();
