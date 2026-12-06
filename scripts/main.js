/* ==========================================================================
   HJ-POSTER · main.js —— 全站公共交互层
   1) 天气环境层 + 固定 HUD（所有页面）
   2) 海报页「返回画廊」按钮（body.poster，非 iframe）
   3) 首页滚动视差海报墙 + 卡片浮现（body[data-scroll="1"]）
   由所有 HTML 页面通过 <script defer> 引入，替代 hud.js / poster-nav.js / scrollfx.js。
   纯 Vanilla JS，无依赖。
   ========================================================================== */
(function () {
  'use strict';

  var script = document.currentScript || [].slice.call(document.scripts).pop();
  var root = script ? new URL('../', script.src) : new URL('./', location.href);
  var html = document.documentElement;
  var body = document.body;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isIframe = window.self !== window.top;

  /* ============================================================
     1. 天气环境层 + HUD
     ============================================================ */
  function mountBackground() {
    if (document.getElementById('bg-environment')) return;
    var bg = document.createElement('div');
    bg.id = 'bg-environment';
    bg.setAttribute('aria-hidden', 'true');
    ['l1', 'l2', 'l3', 'l4'].forEach(function (cls) {
      var i = document.createElement('i');
      i.className = cls;
      bg.appendChild(i);
    });
    body.insertBefore(bg, body.firstChild);
  }

  function wxOf(code) {
    if (code == null) return 'clear';
    if (code >= 95) return 'storm';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if (code === 0 || code === 1) return 'clear';
    return 'cloudy';
  }

  function applyEnvironment(env) {
    var wx = (env && env.wx) || 'clear';
    html.dataset.wx = wx;
    var h = new Date().getHours();
    html.dataset.night = (h >= 18 || h < 6) ? '1' : '0';
    window.HJ_ENV = env || null;
    renderHud();
  }

  function fallbackEnvironment() {
    applyEnvironment({ wx: wxOf(null), temp: null, cond: 'N/A', hum: null, wind: null });
  }

  var t = null;

  function buildHud() {
    if (document.getElementById('hud')) return;
    var hud = document.createElement('aside');
    hud.id = 'hud';
    hud.setAttribute('aria-label', 'SYSTEM HUD');
    hud.innerHTML = [
      '<div class="hud-head"><span class="hud-id"><span class="hud-dot"></span>SYS_STATUS: <b class="hud-ok">ONLINE</b></span><span class="hud-time" data-hud="time">--:--:--</span></div>',
      '<div class="hud-row"><span class="hud-k">WEATHER</span><span class="hud-v" data-hud="wx">CLEAR</span></div>',
      '<div class="hud-row"><span class="hud-k">TEMP</span><span class="hud-v" data-hud="temp">--°C</span></div>',
      '<div class="hud-row"><span class="hud-k">HUM / WIND</span><span class="hud-v" data-hud="hw">--% / --</span></div>',
      '<div class="hud-row hud-cursor"><span class="hud-k">NODE</span><span class="hud-v" data-hud="node">CHANGSHA</span></div>'
    ].join('');
    body.appendChild(hud);
  }

  function tick() {
    var n = new Date();
    var p = function (v) { return String(v).padStart(2, '0'); };
    var el = document.querySelector('[data-hud="time"]');
    if (el) el.textContent = p(n.getHours()) + ':' + p(n.getMinutes()) + ':' + p(n.getSeconds());
    var night = n.getHours() >= 18 || n.getHours() < 6;
    if (html.dataset.night !== (night ? '1' : '0')) html.dataset.night = night ? '1' : '0';
  }

  function renderHud() {
    buildHud();
    var env = window.HJ_ENV || {};
    var set = function (k, v) { var el = document.querySelector('[data-hud="' + k + '"]'); if (el) el.textContent = v; };
    set('wx', (env.wx || html.dataset.wx || 'clear').toUpperCase());
    set('temp', env.temp != null ? env.temp + '°C' : '--°C');
    set('hw', (env.hum != null ? env.hum : '--') + '% / ' + (env.wind != null ? env.wind + 'KM/H' : '--'));
    var cond = (env.cond || '').slice(0, 12);
    set('node', cond ? 'CHANGSHA · ' + cond : 'CHANGSHA');
    tick();
    if (!t) t = setInterval(tick, 1000);
  }

  function bootHud() {
    mountBackground();
    buildHud();
    tick();
    if (!t) t = setInterval(tick, 1000);
    fetch(new URL('environment.json', root).href, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (env) { applyEnvironment(env); })
      .catch(function () { fallbackEnvironment(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && t) { clearInterval(t); t = null; }
      else if (!document.hidden && !t) { t = setInterval(tick, 1000); }
    });
  }

  /* ============================================================
     2. 海报页「返回画廊」按钮（body.poster，且不在 iframe）
     ============================================================ */
  function bootPosterNav() {
    if (isIframe) return;
    // 自动识别海报页：存在 .p / .frame / .city 容器（首页与详情页没有）
    if (!document.querySelector('.p, article.frame, .city')) return;

    var css = [
      '.pnav-back{position:fixed;top:16px;left:16px;z-index:9999;',
      'display:inline-flex;align-items:center;padding:8px 13px;',
      'font-family:"JetBrains Mono","SF Mono",Consolas,monospace;',
      'font-size:10px;letter-spacing:.08em;color:#F5F6F4;text-decoration:none;',
      'background:rgba(8,9,10,.66);border:1px solid rgba(245,246,244,.18);',
      'backdrop-filter:blur(7px);',
      'transition:border-color .25s,box-shadow .25s,transform .25s}',
      '.pnav-back:hover{border-color:#CCFF00;box-shadow:0 0 16px -6px #CCFF00;transform:translateY(-1px)}',
      '@media(max-width:768px){.pnav-back{top:10px;left:10px;padding:6px 10px;font-size:9px}}'
    ].join('');

    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    var inArchive = /\/archive\//.test(location.pathname);
    var a = document.createElement('a');
    a.className = 'pnav-back';
    a.href = inArchive ? '../index.html' : 'index.html';
    a.textContent = '← 返回画廊';
    body.appendChild(a);
  }

  /* ============================================================
     3. 首页滚动视差海报墙 + 卡片浮现（body[data-scroll="1"]）
     ============================================================ */
  function bootScrollFx() {
    if (body.getAttribute('data-scroll') !== '1') return;

    var IMAGES = [
      'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?q=80&w=1000',
      'https://images.unsplash.com/photo-1513694203232-719a280e022f?q=80&w=1000',
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=1000',
      'https://images.unsplash.com/photo-1550745165-9bc0b252726f?q=80&w=1000',
      'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000',
      'https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=1000'
    ];

    var wall = document.getElementById('bg-wall');
    if (!wall) {
      wall = document.createElement('div');
      wall.id = 'bg-wall';
      wall.setAttribute('aria-hidden', 'true');
      IMAGES.forEach(function (u) {
        var tile = document.createElement('div');
        tile.className = 'tile';
        tile.style.backgroundImage = 'url("' + u + '")';
        wall.appendChild(tile);
      });
      body.insertBefore(wall, body.firstChild);
    }

    var title = document.querySelector('header h1, [data-parallax]');

    var hud = document.getElementById('scroll-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'scroll-hud';
      hud.setAttribute('aria-hidden', 'true');
      hud.innerHTML = '<span class="track"></span><span class="fill"></span>';
      body.appendChild(hud);
    }
    var fill = hud.querySelector('.fill');

    var pct = document.getElementById('scroll-pct');
    if (!pct) {
      pct = document.createElement('div');
      pct.id = 'scroll-pct';
      pct.setAttribute('aria-hidden', 'true');
      pct.innerHTML = 'SCROLL: <b>0%</b>';
      body.appendChild(pct);
    }
    var pctNum = pct.querySelector('b');

    var ticking = false;
    function paint() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      if (!reduced) {
        // 视差降幅：背景墙系数 0.18（0.15–0.2 区间）
        if (wall) wall.style.transform = 'translateY(' + (y * 0.18).toFixed(1) + 'px)';
        if (title) title.style.transform = 'translateY(' + (y * -0.2).toFixed(1) + 'px)';
      }
      var max = Math.max(1, html.scrollHeight - window.innerHeight);
      var p = Math.min(1, Math.max(0, y / max));
      fill.style.height = (p * 100).toFixed(2) + '%';
      if (pctNum) pctNum.textContent = Math.round(p * 100) + '%';
    }
    function request() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(paint);
    }
    addEventListener('scroll', request, { passive: true });
    addEventListener('resize', request, { passive: true });
    paint();

    var cards = [].slice.call(document.querySelectorAll('.grid .card'));
    cards.forEach(function (c) { c.classList.add('poster-card'); });

    /* 画廊节奏：每 6 张卡片后插入系统日志分隔行 */
    document.querySelectorAll('.grid').forEach(function (grid) {
      var seq = [].slice.call(grid.querySelectorAll(':scope > .card'));
      seq.forEach(function (c, i) {
        if ((i + 1) % 6 !== 0) return;
        var sep = document.createElement('div');
        sep.className = 'log-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.innerHTML = '<span>SYSTEM LOG // SEQ ' + String(i + 1).padStart(2, '0') +
          ' // RECORDS COMPILED</span><span>— ARCHIVE <b>OK</b> —</span>';
        c.parentNode.insertBefore(sep, c.nextSibling);
      });
    });

    if (!('IntersectionObserver' in window) || reduced) {
      cards.forEach(function (c) { c.classList.add('visible'); });
    } else {
      html.classList.add('reveal-ready');
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('visible');
            io.unobserve(en.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -10% 0px' });
      cards.forEach(function (c, i) {
        c.style.transitionDelay = ((i % 8) * 80) + 'ms';
        io.observe(c);
      });
      setTimeout(function () {
        cards.forEach(function (c) {
          var r = c.getBoundingClientRect();
          if (r.top < window.innerHeight * 0.95) c.classList.add('visible');
        });
      }, 80);
    }
  }

  /* ============================================================
     初始化
     ============================================================ */
  function boot() {
    bootHud();
    bootPosterNav();
    bootScrollFx();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  if (reduced) html.dataset.motion = 'reduced';
})();
