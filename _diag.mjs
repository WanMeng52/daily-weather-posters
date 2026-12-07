const PORT = 9222; const BASE = 'http://127.0.0.1:8125';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pending = new Map();
const logs = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`console.${m.params.type}: ` + m.params.args.map(a => a.value ?? a.description ?? a.type).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Log.entryAdded') logs.push(`log.${m.params.entry.level}: ${m.params.entry.text} (${m.params.entry.url || ''})`);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
});
const send = (method, params = {}) => { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((res, rej) => pending.set(id, { resolve: res, reject: rej })); };
const evalv = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? { __error: r.exceptionDetails.exception?.description || r.exceptionDetails.text } : r.result.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
await send('Page.navigate', { url: `${BASE}/detail.html?cat=spatial` });
await sleep(7000);
const out = await evalv(`(() => {
  const root = document.getElementById('ambience');
  const all = [...document.querySelectorAll('.aplayer')];
  const host = document.querySelector('meting-js');
  return {
    url: location.href,
    hasMetingEl: !!host,
    metingDefined: !!(window.customElements && customElements.get('meting-js')),
    metingVersion: window.Meting ? Object.keys(window.Meting) : null,
    aplayerScript: [...document.scripts].map(s => s.src).filter(s => /aplayer|meting/i.test(s)),
    scriptDone: [...document.scripts].map(s => ({ src: s.src.split('/').pop(), ready: s.readyState })),
    rootHTML: root ? root.outerHTML.slice(0, 1400) : null,
    aplayers: all.map(a => ({ cls: a.className, rect: (r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(a.getBoundingClientRect()), html: a.outerHTML.slice(0, 240) })),
    hostAplayer: host ? !!host.aplayer : null,
    hostKeys: host ? Object.keys(host) : null,
    customEls: [...document.querySelectorAll('meting-js')].length,
    audioEls: [...document.querySelectorAll('audio')].length,
    bodyClass: document.body.className,
    bodyRect: document.body.getBoundingClientRect().height,
    statusCS: (() => { const s = document.getElementById('amb-state'); if (!s) return null; const c = getComputedStyle(s.parentElement); return { parent: s.parentElement.className, parentPos: c.position, parentLeft: c.left, parentBottom: c.bottom, parentW: c.width, parentDisplay: c.display, font: getComputedStyle(s).fontSize, txt: s.textContent }; })(),
    errors: window.__ambErrors || null
  };
})()`);
console.log(JSON.stringify(out, null, 2));
console.log('--- logs ---');
console.log(logs.join('\n'));
ws.close();
