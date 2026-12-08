/* ==========================================================================
   HJ-POSTER · skin.js —— 风格自动换肤 + 手动覆盖 + 动态准星
   1) 读取“最新海报”的流派名（URL style / 卡片 data-title / href style 参数）
   2) 极简·编辑·杂志 → light；赛博·极繁·解构 → cyber；其余 → default
   3) 右上角 [ 🎨 SKIN ]：default → light → cyber → auto 循环，存 localStorage
   4) div#cursor 用 requestAnimationFrame 平滑跟随，移动端 / 无指针设备自动禁用
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- 主题表：六套预设配色（严格可控） ---------------- */
  var THEMES = [
    { id: 'default',   label: 'MECHA',     cn: '默认机能' },
    { id: 'light',     label: 'DAYLIGHT',  cn: '极简日光' },
    { id: 'cyber',     label: 'CYBER',     cn: '赛博紫'  },
    { id: 'wasteland', label: 'WASTELAND', cn: '废土黄'  },
    { id: 'ocean',     label: 'OCEAN',     cn: '深海蓝'  },
    { id: 'crimson',   label: 'CRIMSON',   cn: '赛博红'  }
  ];
  var body = document.body;
  if (!body) return;

  var LIGHT_RE = /极简|编辑|杂志|minimal|editorial|magazine|nature|swiss|瑞士|留白/i;
  var CYBER_RE = /赛博|极繁|解构|赛博朋克|cyber|maximal|decon|glitch|故障/i;

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }
  function indexOfTheme(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return i;
    return 0;
  }
  /* 随机抽取：刷新页面 / 首次进入时应用 */
  function randomTheme() {
    return THEMES[Math.floor(Math.random() * THEMES.length)].id;
  }

  function styleFromHref(href) {
    if (!href) return '';
    var m = /[?&]style=([^&]+)/.exec(href);
    if (!m) return '';
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }

  function latestCard() {
    return document.querySelector('.daily-gacha .card[data-cat]')
      || document.querySelector('#archive-grid .card[data-cat]')
      || document.querySelector('.grid .card[data-cat]')
      || null;
  }

  function detectStyle() {
    var m = /[?&]style=([^&]+)/.exec(location.search);
    if (m) {
      try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
    }
    var card = latestCard();
    if (!card) return '';
    return card.getAttribute('data-title')
      || styleFromHref(card.getAttribute('href'))
      || '';
  }

  /* 六套之间完全随机：不再按流派锁定，保证每次刷新的高级感 */
  var styleName = '';
  var state = 'default';

  function apply(id) {
    var t = themeById(id);
    state = t.id;
    document.documentElement.setAttribute('data-theme', t.id);
    body.setAttribute('data-theme', t.id);

    var btn = document.getElementById('skin-toggle');
    if (btn) {
      btn.setAttribute('data-skin', t.id);
      btn.setAttribute('aria-label', '切换皮肤 / Switch skin：' + t.cn);
      btn.setAttribute('title', 'SKIN · ' + t.cn + ' / ' + t.label);
      var nameEl = btn.querySelector('.skin-name');
      if (nameEl) nameEl.textContent = t.label;
    }
    document.dispatchEvent(new CustomEvent('hj:skinchange', { detail: { theme: t.id, label: t.label } }));
  }

  function bootTheme() {
    styleName = detectStyle();
    if (styleName) body.setAttribute('data-style', styleName);
    apply(window.__hjTheme || randomTheme());
  }

  /* ---------------- 3. 按钮：在六套里循环 ---------------- */
  function bindButton() {
    var btn = document.getElementById('skin-toggle');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var cur = body.getAttribute('data-theme') || 'default';
      var next = THEMES[(indexOfTheme(cur) + 1) % THEMES.length];
      apply(next.id);
    });
  }

  /* ---------------- 4. 动态准星 ---------------- */
  function bootCursor() {
    var el = document.getElementById('cursor');
    if (!el) return;
    var fine = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    if (!fine || window.innerWidth < 760 || 'ontouchstart' in window) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      /* 减少动效：仍显示准星，但直接跟随 */
    }

    var root = document.documentElement;
    root.classList.add('has-cursor');
    el.classList.add('on');

    var tx = window.innerWidth / 2, ty = window.innerHeight / 2;
    var x = tx, y = ty;
    var raf = 0;
    var shown = false;
    var EASE = 0.22, EPS = 0.1;
    var lastPx = null, lastPy = null;
    var hotTarget = null, hotRaf = 0;

    /* 只在「有位移」时逐帧渲染：指针静止后自动停帧，避免常驻 rAF 占用主线程 */
    function render() {
      raf = 0;
      if (document.hidden) return;
      x += (tx - x) * EASE;
      y += (ty - y) * EASE;
      var px = x.toFixed(2), py = y.toFixed(2);
      if (px !== lastPx || py !== lastPy) {
        lastPx = px; lastPy = py;
        el.style.transform = 'translate3d(' + px + 'px,' + py + 'px,0)';
      }
      if (Math.abs(tx - x) > EPS || Math.abs(ty - y) > EPS) {
        raf = requestAnimationFrame(render);
      } else {
        x = tx; y = ty;
      }
    }
    function kick() {
      if (!raf && !document.hidden) raf = requestAnimationFrame(render);
    }
    function stop() {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    /* mousemove 回调内只写变量，实际 DOM 写入全部收敛到 rAF */
    window.addEventListener('mousemove', function (ev) {
      window.mouseX = ev.clientX;
      window.mouseY = ev.clientY;
      tx = ev.clientX;
      ty = ev.clientY;
      if (!shown) {
        shown = true;
        x = tx; y = ty;
        el.classList.add('on');
      }
      kick();
    }, { passive: true });

    /* 悬停高亮检测：合并到每帧一次，避免每个 mouseover 都做 closest() */
    window.addEventListener('mouseover', function (ev) {
      hotTarget = ev.target;
      if (!hotRaf && !document.hidden) hotRaf = requestAnimationFrame(paintHot);
    }, { passive: true });
    function paintHot() {
      hotRaf = 0;
      var t = hotTarget;
      if (!t || !t.closest) return;
      el.classList.toggle('is-hot', !!t.closest('a,button,select,input,label,.card,.gacha-card'));
    }

    window.addEventListener('mousedown', function () { el.classList.add('is-down'); }, { passive: true });
    window.addEventListener('mouseup', function () { el.classList.remove('is-down'); }, { passive: true });
    document.addEventListener('mouseleave', function () { stop(); el.classList.remove('on'); });
    document.addEventListener('mouseenter', function () { el.classList.add('on'); kick(); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { stop(); if (hotRaf) { cancelAnimationFrame(hotRaf); hotRaf = 0; } }
    });
    window.addEventListener('resize', function () {
      tx = Math.min(tx, window.innerWidth);
      ty = Math.min(ty, window.innerHeight);
      kick();
    }, { passive: true });

    kick();
  }

  /* ---------------- 5. 启动 ---------------- */
  function init() {
    bootTheme();
    bindButton();
    bootCursor();
    /* 归档列表 / 画廊异步渲染后再应用一次自动映射（不覆盖手动设定） */
    window.addEventListener('load', function () {
      styleName = detectStyle();
      if (styleName) body.setAttribute('data-style', styleName);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.HJ_SKIN = {
    get theme() { return body.getAttribute('data-theme') || 'default'; },
    get state() { return state; },
    get style() { return styleName; },
    list: THEMES.map(function (t) { return t.id; }),
    set: function (v) {
      var ok = THEMES.some(function (t) { return t.id === v; });
      if (!ok) return;
      apply(v);
    }
  };
})();
