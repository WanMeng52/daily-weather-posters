/* ==========================================================================
   HJ-POSTER · skin.js —— 风格自动换肤 + 手动覆盖 + 动态准星
   1) 读取“最新海报”的流派名（URL style / 卡片 data-title / href style 参数）
   2) 极简·编辑·杂志 → light；赛博·极繁·解构 → cyber；其余 → default
   3) 右上角 [ 🎨 SKIN ]：default → light → cyber → auto 循环，存 localStorage
   4) div#cursor 用 requestAnimationFrame 平滑跟随，移动端 / 无指针设备自动禁用
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'hj-skin';
  var ORDER = ['default', 'light', 'cyber', 'auto'];
  var LABEL = { default: 'DEFAULT', light: 'LIGHT', cyber: 'CYBER', auto: 'AUTO' };
  var body = document.body;
  if (!body) return;

  /* ---------------- 1. 识别今日海报流派 ---------------- */
  var LIGHT_RE = /极简|编辑|杂志|minimal|editorial|magazine|nature|swiss|瑞士|留白/i;
  var CYBER_RE = /赛博|极繁|解构|赛博朋克|cyber|maximal|decon|glitch|故障/i;

  function styleFromHref(href) {
    if (!href) return '';
    var m = /[?&]style=([^&]+)/.exec(href);
    if (!m) return '';
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return m[1]; }
  }

  function latestCard() {
    /* 首页：置顶盲盒优先，其次进化档案第一张，最后主画廊第一张 */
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

  function autoTheme(styleName) {
    if (LIGHT_RE.test(styleName)) return 'light';
    if (CYBER_RE.test(styleName)) return 'cyber';
    return 'default';
  }

  /* ---------------- 2. 主题应用 ---------------- */
  function readStored() {
    try {
      var v = localStorage.getItem(KEY);
      return ORDER.indexOf(v) >= 0 ? v : '';
    } catch (e) { return ''; }
  }
  function store(v) {
    try { localStorage.setItem(KEY, v); } catch (e) {}
  }

  var styleName = '';
  var auto = 'default';
  var state = ''; /* 当前按钮状态：default / light / cyber / auto */

  function apply(theme, stateName) {
    document.documentElement.setAttribute('data-theme', theme);
    body.setAttribute('data-theme', theme);
    state = stateName;

    var btn = document.getElementById('skin-toggle');
    if (btn) {
      btn.setAttribute('data-skin', theme);
      btn.setAttribute('aria-label', '切换皮肤 / Switch skin：' + LABEL[stateName]);
      btn.setAttribute('title', 'SKIN · ' + LABEL[stateName] + ' / ' + theme);
      var nameEl = btn.querySelector('.skin-name');
      if (nameEl) nameEl.textContent = LABEL[stateName];
    }
    /* 主题色变化时让准星立即取到新的 accent（CSS 变量自动生效） */
    document.dispatchEvent(new CustomEvent('hj:skinchange', { detail: { theme: theme, state: stateName } }));
  }

  function current() {
    var saved = readStored();
    styleName = detectStyle();
    auto = autoTheme(styleName);
    if (styleName) body.setAttribute('data-style', styleName);

    if (saved && saved !== 'auto') return apply(saved === 'auto' ? auto : saved, saved);
    apply(auto, saved === 'auto' ? 'auto' : 'auto');
  }

  /* ---------------- 3. 按钮 ---------------- */
  function bindButton() {
    var btn = document.getElementById('skin-toggle');
    if (!btn) return;
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      var saved = readStored();
      var idx;

      if (!saved) {
        /* 首次点击：从自动结果切到 default，开始手动序列 */
        store('default');
        apply('default', 'default');
        return;
      }
      idx = ORDER.indexOf(saved) + 1;
      if (idx >= ORDER.length) idx = 0;
      var next = ORDER[idx];

      store(next);
      if (next === 'auto') apply(autoTheme(styleName), 'auto');
      else apply(next, next);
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

    function render() {
      x += (tx - x) * 0.22;
      y += (ty - y) * 0.22;
      el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      raf = requestAnimationFrame(render);
    }

    window.addEventListener('mousemove', function (ev) {
      tx = ev.clientX;
      ty = ev.clientY;
      if (!shown) {
        shown = true;
        x = tx; y = ty;
        el.classList.add('on');
      }
    }, { passive: true });

    window.addEventListener('mouseover', function (ev) {
      var t = ev.target;
      var hot = t && t.closest && t.closest('a,button,select,input,label,.card,.gacha-card');
      el.classList.toggle('is-hot', !!hot);
    }, { passive: true });

    window.addEventListener('mousedown', function () { el.classList.add('is-down'); }, { passive: true });
    window.addEventListener('mouseup', function () { el.classList.remove('is-down'); }, { passive: true });
    document.addEventListener('mouseleave', function () { el.classList.remove('on'); });
    document.addEventListener('mouseenter', function () { el.classList.add('on'); });

    function loop() {
      if (!raf) raf = requestAnimationFrame(render);
    }
    loop();

    window.addEventListener('blur', function () {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    });
    window.addEventListener('focus', loop);
  }

  /* ---------------- 5. 启动 ---------------- */
  function init() {
    current();
    bindButton();
    bootCursor();
    /* 归档列表 / 画廊异步渲染后再应用一次自动映射（不覆盖手动设定） */
    window.addEventListener('load', function () {
      if (!readStored()) {
        styleName = detectStyle();
        auto = autoTheme(styleName);
        if (styleName) body.setAttribute('data-style', styleName);
        apply(auto, 'auto');
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.HJ_SKIN = {
    get theme() { return body.getAttribute('data-theme') || 'default'; },
    get state() { return state; },
    get style() { return styleName; },
    set: function (v) {
      if (ORDER.indexOf(v) < 0) return;
      store(v);
      if (v === 'auto') apply(autoTheme(styleName), 'auto');
      else apply(v, v);
    }
  };
})();
