/* ==========================================================================
   HJ-POSTER · hud.js
   1) 注入 #bg-environment 并按 environment.json 切换天气隐喻层
   2) 固定 HUD 面板：时间 / 系统状态 / 天气参数
   纯 Vanilla JS，无依赖。
   ========================================================================== */
(function () {
  'use strict';

  const script = document.currentScript || [...document.scripts].pop();
  const root = script ? new URL('../', script.src) : new URL('./', location.href);
  const html = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── 环境层 ────────────────────────────────────────────────── */
  function mountBackground() {
    if (document.getElementById('bg-environment')) return;
    const bg = document.createElement('div');
    bg.id = 'bg-environment';
    bg.setAttribute('aria-hidden', 'true');
    for (const cls of ['l1', 'l2', 'l3', 'l4']) {
      const i = document.createElement('i');
      i.className = cls;
      bg.appendChild(i);
    }
    document.body.insertBefore(bg, document.body.firstChild);
  }

  const WX_OF = code => {
    if (code == null) return 'clear';
    if (code >= 95) return 'storm';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if (code === 0 || code === 1) return 'clear';
    return 'cloudy';
  };

  function applyEnvironment(env) {
    const wx = (env && env.wx) || 'clear';
    html.dataset.wx = wx;
    const h = new Date().getHours();
    html.dataset.night = h >= 18 || h < 6 ? '1' : '0';
    window.HJ_ENV = env || null;
    renderHud();
  }

  function fallbackEnvironment() {
    applyEnvironment({ wx: WX_OF(null), temp: null, cond: 'N/A', hum: null, wind: null });
  }

  /* ── HUD ───────────────────────────────────────────────────── */
  let t = null;

  function buildHud() {
    if (document.getElementById('hud')) return;
    const hud = document.createElement('aside');
    hud.id = 'hud';
    hud.setAttribute('aria-label', 'SYSTEM HUD');
    hud.innerHTML = [
      '<div class="hud-head"><span class="hud-id"><span class="hud-dot"></span>SYS_STATUS: <b class="hud-ok">ONLINE</b></span><span class="hud-time" data-hud="time">--:--:--</span></div>',
      '<div class="hud-row"><span class="hud-k">WEATHER</span><span class="hud-v" data-hud="wx">CLEAR</span></div>',
      '<div class="hud-row"><span class="hud-k">TEMP</span><span class="hud-v" data-hud="temp">--°C</span></div>',
      '<div class="hud-row"><span class="hud-k">HUM / WIND</span><span class="hud-v" data-hud="hw">--% / --</span></div>',
      '<div class="hud-row hud-cursor"><span class="hud-k">NODE</span><span class="hud-v" data-hud="node">CHANGSHA</span></div>',
    ].join('');
    document.body.appendChild(hud);
  }

  function tick() {
    const n = new Date();
    const p = v => String(v).padStart(2, '0');
    const el = document.querySelector('[data-hud="time"]');
    if (el) el.textContent = `${p(n.getHours())}:${p(n.getMinutes())}:${p(n.getSeconds())}`;
    const night = n.getHours() >= 18 || n.getHours() < 6;
    if (html.dataset.night !== (night ? '1' : '0')) html.dataset.night = night ? '1' : '0';
  }

  function renderHud() {
    buildHud();
    const env = window.HJ_ENV || {};
    const set = (k, v) => { const el = document.querySelector(`[data-hud="${k}"]`); if (el) el.textContent = v; };
    set('wx', (env.wx || html.dataset.wx || 'clear').toUpperCase());
    set('temp', env.temp != null ? `${env.temp}°C` : '--°C');
    set('hw', `${env.hum != null ? env.hum : '--'}% / ${env.wind != null ? env.wind + 'KM/H' : '--'}`);
    const cond = (env.cond || '').slice(0, 12);
    set('node', cond ? `CHANGSHA · ${cond}` : 'CHANGSHA');
    tick();
    if (!t) t = setInterval(tick, 1000);
  }

  /* ── 初始化 ────────────────────────────────────────────────── */
  function boot() {
    mountBackground();
    buildHud();
    tick();
    if (!t) t = setInterval(tick, 1000);
    fetch(new URL('environment.json', root).href, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(env => applyEnvironment(env))
      .catch(() => fallbackEnvironment());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && t) { clearInterval(t); t = null; }
      else if (!document.hidden && !t) { t = setInterval(tick, 1000); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  if (reduced) html.dataset.motion = 'reduced';
})();
