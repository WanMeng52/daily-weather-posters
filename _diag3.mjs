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

let inst = null;
for (let i = 0; i < 80; i++) {
  await sleep(500);
  inst = await evalv(`(() => { const h = document.querySelector('meting-js'); const ap = h && h.aplayer; return ap ? { ok: true, state: document.getElementById('amb-state').textContent, paused: ap.audio.paused, ready: ap.audio.readyState, src: (ap.audio.currentSrc || ap.audio.src || '').slice(0, 100), err: ap.audio.error?.code || null, body: (() => { const b = document.querySelector('#ambience .aplayer-body'); return b ? (r => ({x:r.x,y:r.y,w:r.width,h:r.height}))(b.getBoundingClientRect()) : null; })() } : { ok: false, state: document.getElementById('amb-state').textContent }; })()`);
  if (inst.ok) break;
}
console.log('INSTANCE', JSON.stringify(inst));

const clickPlay = await evalv(`(() => {
  const ap = document.querySelector('meting-js').aplayer;
  const b = document.querySelector('#ambience .aplayer-button.aplayer-play');
  const r = b ? b.getBoundingClientRect() : null;
  try { ap.play(); } catch (e) { return { err: e.message, btn: !!b, r }; }
  return { called: true, btn: !!b, r };
})()`);
await sleep(6000);
const playing = await evalv(`(() => {
  const ap = document.querySelector('meting-js').aplayer;
  const root = document.getElementById('ambience');
  const eq = root.querySelector('.amb-eq');
  return {
    called: true,
    state: document.getElementById('amb-state').textContent,
    isPlaying: root.classList.contains('is-playing'),
    eqAnim: getComputedStyle(eq.querySelector('i')).animationName,
    heights: [...eq.children].map(i => i.getBoundingClientRect().height),
    audio: { paused: ap.audio.paused, t: ap.audio.currentTime, ready: ap.audio.readyState, network: ap.audio.networkState, err: ap.audio.error?.code || null, src: (ap.audio.currentSrc || ap.audio.src || '').slice(0, 100) },
    mode: ap.mode
  };
})()`);
console.log('PLAY', JSON.stringify(clickPlay), JSON.stringify(playing, null, 2));

await evalv(`(() => { document.querySelector('meting-js').aplayer.pause(); return 1; })()`);
await sleep(1500);
const paused = await evalv(`(() => {
  const root = document.getElementById('ambience');
  const eq = root.querySelector('.amb-eq');
  const ap = document.querySelector('meting-js').aplayer;
  return { state: document.getElementById('amb-state').textContent, isPlaying: root.classList.contains('is-playing'), eqAnim: getComputedStyle(eq.querySelector('i')).animationName, heights: [...eq.children].map(i => i.getBoundingClientRect().height), paused: ap.audio.paused, t: ap.audio.currentTime };
})()`);
console.log('PAUSE', JSON.stringify(paused));

await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `${BASE}/detail.html?cat=typo` });
let mobile = null;
for (let i = 0; i < 100; i++) {
  await sleep(500);
  mobile = await evalv(`(() => {
    const a = document.querySelector('#ambience .aplayer-body');
    if (!a) return { ok: false };
    const s = document.querySelector('.amb-status');
    const info = document.querySelector('#ambience .aplayer-info');
    return { ok: true, body: (r => ({x:r.x,y:r.y,w:r.width,h:r.height}))(a.getBoundingClientRect()), status: s ? (r => ({x:r.x,y:r.y,w:r.width,h:r.height}))(s.getBoundingClientRect()) : null, infoDisplay: info ? getComputedStyle(info).display : null, state: document.getElementById('amb-state').textContent };
  })()`);
  if (mobile.ok) break;
}
console.log('MOBILE', JSON.stringify(mobile));
ws.close();
