/* ==========================================================================
   HJ-POSTER · skin.js —— 明暗双模式换肤系统 + 面板 + 动态准星
   1) 七套预设：LIGHT（极简白 / 日光灰）+ DARK（机能绿 / 赛博紫 / 深海蓝 / 废土黄 / 赛博红）
   2) 顶部太阳 / 月亮为内联 SVG 线框图标：太阳强制亮色，月亮强制暗色；
      末尾滑杆按钮 / 长按 / 右键打开分组面板，点选七套之一即时切换并持久化
   3) 背景 / 文字 / 卡片边框 / HUD 全部由 skin.css 变量驱动
   4) div#cursor 用 requestAnimationFrame 平滑跟随，移动端自动禁用
   ========================================================================== */
(function () {
  'use strict';

  /* ---------------- 主题表：两套模式，七套预设配色（严格可控） ---------------- */
  var THEMES = [
    { id: 'light',     label: 'DAYLIGHT', cn: '极简白', mode: 'light' },
    { id: 'silver',    label: 'SUNLIGHT', cn: '日光灰', mode: 'light' },
    { id: 'default',   label: 'MECHA',    cn: '机能绿', mode: 'dark'  },
    { id: 'cyber',     label: 'CYBER',    cn: '赛博紫', mode: 'dark'  },
    { id: 'ocean',     label: 'OCEAN',    cn: '深海蓝', mode: 'dark'  },
    { id: 'wasteland', label: 'WASTELAND', cn: '废土黄', mode: 'dark' },
    { id: 'crimson',   label: 'CRIMSON',  cn: '赛博红', mode: 'dark'  }
  ];
  var MODES = {
    light: { label: 'LIGHT MODE', zh: '白天', hint: '亮色底 · 深色文字 · 深色卡片边框' },
    dark:  { label: 'DARK MODE',  zh: '黑夜', hint: '深色底 · 亮色文字 · 高对比边框' }
  };
  var STORE_KEY = 'hj-theme-v2';
  var body = document.body;
  if (!body) return;
  var root = document.documentElement;

  function themeById(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }
  function indexOfTheme(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return i;
    return 0;
  }
  function storedTheme() {
    try {
      var v = window.localStorage && window.localStorage.getItem(STORE_KEY);
      if (v && THEMES.some(function (t) { return t.id === v; })) return v;
    } catch (e) { /* 隐私模式忽略 */ }
    return '';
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

  var styleName = '';
  var state = 'default';

  /* 顶部双图标：纯图标无文字，直接绑定明 / 暗；当前模式高亮 */
  function updateButton(t) {
    var sw = document.getElementById('skin-switch');
    if (sw) {
      sw.setAttribute('data-mode', t.mode);
      sw.setAttribute('data-theme', t.id);
    }
    var sun = document.getElementById('skin-sun');
    var moon = document.getElementById('skin-moon');
    var more = document.getElementById('skin-more');
    if (sun) {
      var lightOn = t.mode === 'light';
      sun.classList.toggle('is-on', lightOn);
      sun.setAttribute('aria-pressed', lightOn ? 'true' : 'false');
    }
    if (moon) {
      var darkOn = t.mode === 'dark';
      moon.classList.toggle('is-on', darkOn);
      moon.setAttribute('aria-pressed', darkOn ? 'true' : 'false');
    }
    if (more) {
      more.setAttribute('title', '配色面板 · ' + t.cn);
      more.setAttribute('aria-label', '配色面板 / Palette · ' + t.cn);
    }
  }

  function apply(id, persist) {
    var t = themeById(id);
    state = t.id;
    /* html 与 body 同时持有 data-theme / data-mode：html 决定首屏底色，body 决定组件覆盖 */
    root.setAttribute('data-theme', t.id);
    root.setAttribute('data-mode', t.mode);
    body.setAttribute('data-theme', t.id);
    body.setAttribute('data-mode', t.mode);
    /* 仅在用户主动交互时持久化；启动阶段不写，避免把系统偏好固化成用户选择 */
    if (persist) {
      try {
        if (window.localStorage) window.localStorage.setItem(STORE_KEY, t.id);
      } catch (e) { /* 忽略写入失败 */ }
    }
    updateButton(t);
    paintPanelState(t.id);
    document.dispatchEvent(new CustomEvent('hj:skinchange', {
      detail: { theme: t.id, label: t.label, mode: t.mode, modeLabel: MODES[t.mode].label }
    }));
  }

  function prefersDark() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } catch (e) { return false; }
  }

  function bootTheme() {
    styleName = detectStyle();
    if (styleName) body.setAttribute('data-style', styleName);
    /* 优先级：用户上次选择 > 系统深色偏好 > default；启动不写入 localStorage */
    var id = storedTheme() || (prefersDark() ? 'default' : 'light');
    apply(id, false);
  }

  /* ---------------- 3. 分组面板 ---------------- */
  var panel = null;
  var panelBtn = null;

  function themeChip(t) {
    var mode = MODES[t.mode];
    return '<button type="button" class="skin-theme" role="menuitemradio" data-hj-theme="' + t.id + '"' +
      ' aria-checked="false" title="' + t.cn + ' / ' + t.label + ' · ' + mode.zh + '">' +
      '<span class="skin-theme-dot" aria-hidden="true"></span>' +
      '<span class="skin-theme-cn">' + t.cn + '</span>' +
      '<span class="skin-theme-en">' + t.label + '</span>' +
      '</button>';
  }

  function buildPanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'skin-panel';
    panel.className = 'skin-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '配色 / Palette');
    var lightThemes = THEMES.filter(function (t) { return t.mode === 'light'; });
    var darkThemes = THEMES.filter(function (t) { return t.mode === 'dark'; });
    /* 不再使用 [ LIGHT MODE / 白天 ] 之类的文字分组标题：色块 + 一条微弱点线分隔 */
    var html = '<div class="skin-group" data-mode="light">' +
      '<div class="skin-group-list" role="group" aria-label="Light">' + lightThemes.map(themeChip).join('') + '</div>' +
      '</div>' +
      '<div class="skin-divider" role="separator" aria-hidden="true"></div>' +
      '<div class="skin-group" data-mode="dark">' +
      '<div class="skin-group-list" role="group" aria-label="Dark">' + darkThemes.map(themeChip).join('') + '</div>' +
      '</div>';
    panel.innerHTML = html;
    document.body.appendChild(panel);

    panel.addEventListener('click', function (e) {
      var chip = e.target.closest ? e.target.closest('[data-hj-theme]') : null;
      if (!chip) return;
      apply(chip.getAttribute('data-hj-theme'), true);
      closePanel(true);
    });
    return panel;
  }

  function paintPanelState(activeId) {
    if (!panel) return;
    var chips = panel.querySelectorAll('[data-hj-theme]');
    for (var i = 0; i < chips.length; i++) {
      var on = chips[i].getAttribute('data-hj-theme') === activeId;
      chips[i].classList.toggle('is-on', on);
      chips[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
  }

  function placePanel() {
    if (!panel || !panelBtn) return;
    var r = panelBtn.getBoundingClientRect();
    var gap = 8;
    var width = Math.min(300, window.innerWidth - 24);
    panel.style.width = width + 'px';
    panel.style.top = Math.round(Math.min(r.bottom + gap, window.innerHeight - 30)) + 'px';
    var left = Math.round(Math.min(Math.max(12, r.right - width), window.innerWidth - width - 12));
    panel.style.left = left + 'px';
    panel.style.right = 'auto';
  }

  function openPanel() {
    buildPanel();
    panel.hidden = false;
    paintPanelState(state);
    placePanel();
    if (panelBtn) {
      panelBtn.setAttribute('data-expanded', 'true');
      panelBtn.setAttribute('aria-expanded', 'true');
      var first = panel.querySelector('.skin-theme');
      if (first && first.focus) first.focus({ preventScroll: true });
    }
    document.addEventListener('click', outsideClick, true);
    document.addEventListener('keydown', onKeydown, true);
  }

  function closePanel(focusBack) {
    if (!panel) return;
    panel.hidden = true;
    if (panelBtn) {
      panelBtn.setAttribute('data-expanded', 'false');
      panelBtn.setAttribute('aria-expanded', 'false');
    }
    document.removeEventListener('click', outsideClick, true);
    document.removeEventListener('keydown', onKeydown, true);
    if (focusBack && panelBtn && panelBtn.focus) panelBtn.focus({ preventScroll: true });
  }

  function outsideClick(e) {
    if (!panel) return;
    var sw = document.getElementById('skin-switch');
    if (panel.contains(e.target) ||
        (panelBtn && panelBtn.contains(e.target)) ||
        (sw && sw.contains(e.target))) return;
    closePanel(false);
  }

  function onKeydown(e) {
    if (e.key === 'Escape') closePanel(true);
  }

  function bindSwitch() {
    var sw = document.getElementById('skin-switch');
    if (!sw) return;
    var more = document.getElementById('skin-more');
    panelBtn = more || sw;
    sw.setAttribute('aria-controls', 'skin-panel');
    if (more) more.setAttribute('aria-controls', 'skin-panel');

    var sun = document.getElementById('skin-sun');
    var moon = document.getElementById('skin-moon');
    var suppressClick = false;
    var pressTimer = 0;

    function clearPress() {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = 0; }
    }
    function pick(id, e) {
      if (e) e.preventDefault();
      if (suppressClick) { suppressClick = false; return; }
      apply(id, true);
      if (panel && !panel.hidden) closePanel(false);
    }
    if (sun) sun.addEventListener('click', function (e) { pick('light', e); });
    if (moon) moon.addEventListener('click', function (e) { pick('default', e); });

    /* 长按 / 右键 / Shift+F10 / 末尾滑杆按钮打开完整配色面板 */
    function togglePanel() {
      if (panel && !panel.hidden) closePanel(false);
      else openPanel();
    }
    if (more) {
      more.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (suppressClick) { suppressClick = false; return; }
        togglePanel();
      });
    }
    sw.addEventListener('pointerdown', function (e) {
      clearPress();
      suppressClick = false;
      if (more && more.contains(e.target)) return;
      pressTimer = setTimeout(function () {
        pressTimer = 0;
        suppressClick = true;
        togglePanel();
      }, 550);
    });
    sw.addEventListener('pointerup', clearPress);
    ['pointerleave', 'pointercancel'].forEach(function (ev) {
      sw.addEventListener(ev, function () { clearPress(); suppressClick = false; });
    });
    sw.addEventListener('pointermove', clearPress);
    sw.addEventListener('contextmenu', function (e) { e.preventDefault(); togglePanel(); });
    sw.addEventListener('keydown', function (e) {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        togglePanel();
      }
    });

    window.addEventListener('resize', function () {
      if (panel && !panel.hidden) placePanel();
    }, { passive: true });
  }

  /* ---------------- 4. 动态准星 ---------------- */
  function bootCursor() {
    var el = document.getElementById('cursor');
    if (!el) return;
    var fine = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    if (!fine || window.innerWidth < 760 || 'ontouchstart' in window) return;

    /* 部分页面只保留了空的 #cursor 容器（如 projects.html），这里补全准星结构 */
    if (!el.firstElementChild) {
      el.innerHTML = '<i class="cursor-ring"></i><i class="cursor-line h"></i>' +
        '<i class="cursor-line v"></i><i class="cursor-dot"></i>';
    }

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

    window.addEventListener('mouseover', function (ev) {
      hotTarget = ev.target;
      if (!hotRaf && !document.hidden) hotRaf = requestAnimationFrame(paintHot);
    }, { passive: true });
    function paintHot() {
      hotRaf = 0;
      var t = hotTarget;
      if (!t || !t.closest) return;
      el.classList.toggle('is-hot', !!t.closest('a,button,select,input,label,.card,.gacha-card,[role="button"],summary,.cover-btn,.sq-btn'));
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
    bindSwitch();
    bootCursor();
    window.addEventListener('load', function () {
      styleName = detectStyle();
      if (styleName) body.setAttribute('data-style', styleName);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.HJ_SKIN = {
    get theme() { return body.getAttribute('data-theme') || 'default'; },
    get mode() { return body.getAttribute('data-mode') || 'dark'; },
    get state() { return state; },
    get style() { return styleName; },
    list: THEMES.map(function (t) { return t.id; }),
    modes: MODES,
    set: function (v) {
      var ok = THEMES.some(function (t) { return t.id === v; });
      if (!ok) return;
      apply(v, true);
    },
    open: openPanel,
    close: function () { closePanel(true); }
  };
})();
