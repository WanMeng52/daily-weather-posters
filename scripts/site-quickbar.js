/* ============================================================
   SITE QUICK BAR · 全局悬浮控制栏逻辑
   复用 window.HJ_I18N（语言）与 window.HJ_SKIN（明暗/皮肤）。
   没有 #site-quickbar 的页面会直接退出，因此可安全全站引入。
   ============================================================ */
(function () {
  'use strict';

  var LAST_DARK_KEY = 'hj-last-dark';
  var DEFAULT_DARK = 'default';

  var bar = null;
  var langBtn = null;
  var themeBtn = null;

  function skin() {
    return window.HJ_SKIN || null;
  }

  function currentMode() {
    var sk = skin();
    if (sk && sk.mode) return sk.mode;
    var mode = document.body.getAttribute('data-mode') ||
      document.documentElement.getAttribute('data-mode');
    return mode === 'light' ? 'light' : 'dark';
  }

  function currentLang() {
    if (window.HJ_I18N && window.HJ_I18N.lang) return window.HJ_I18N.lang;
    return document.documentElement.getAttribute('data-lang') === 'en' ? 'en' : 'zh';
  }

  function readLastDark() {
    var sk = skin();
    var list = sk && sk.list ? sk.list : [];
    try {
      var saved = localStorage.getItem(LAST_DARK_KEY);
      if (saved && (list.indexOf(saved) >= 0 || !list.length)) return saved;
    } catch (e) { /* localStorage 不可用时退回默认暗色 */ }
    return DEFAULT_DARK;
  }

  function rememberDark() {
    var sk = skin();
    if (!sk || sk.mode !== 'dark' || !sk.theme) return;
    try {
      localStorage.setItem(LAST_DARK_KEY, sk.theme);
    } catch (e) { /* 忽略存储失败 */ }
  }

  function paintLang() {
    if (!langBtn) return;
    var lang = currentLang();
    var opts = langBtn.querySelectorAll('[data-lang-opt]');
    for (var i = 0; i < opts.length; i++) {
      opts[i].classList.toggle('is-on', opts[i].getAttribute('data-lang-opt') === lang);
    }
    var zh = lang !== 'en';
    langBtn.setAttribute('data-active-lang', lang);
    langBtn.setAttribute('aria-pressed', zh ? 'false' : 'true');
    langBtn.setAttribute('aria-label', zh
      ? '切换为英文 / Switch to English'
      : '切换为中文 / Switch to Chinese');
    langBtn.setAttribute('title', zh ? 'Switch to English' : '切换为中文');
  }

  function paintTheme() {
    if (!themeBtn) return;
    var mode = currentMode();
    var dark = mode !== 'light';
    var opts = themeBtn.querySelectorAll('[data-mode-opt]');
    for (var i = 0; i < opts.length; i++) {
      var value = opts[i].getAttribute('data-mode-opt');
      opts[i].classList.toggle('is-on', value === (dark ? 'dark' : 'light'));
    }
    themeBtn.setAttribute('data-mode', mode);
    themeBtn.setAttribute('aria-pressed', dark ? 'false' : 'true');
    themeBtn.setAttribute('aria-label', dark
      ? '切换为白天 / Switch to light mode'
      : '切换为黑夜 / Switch to dark mode');
    themeBtn.setAttribute('title', dark ? '白天 / Light' : '黑夜 / Dark');
  }

  function toggleLang() {
    if (window.HJ_I18N && typeof window.HJ_I18N.toggle === 'function') {
      window.HJ_I18N.toggle();
      return;
    }
    var next = currentLang() === 'en' ? 'zh' : 'en';
    document.documentElement.setAttribute('data-lang', next);
    document.documentElement.setAttribute('lang', next === 'en' ? 'en' : 'zh-CN');
    paintLang();
  }

  function toggleTheme() {
    var sk = skin();
    if (!sk) {
      var next = currentMode() === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-mode', next);
      if (document.body) document.body.setAttribute('data-mode', next);
      paintTheme();
      return;
    }
    if (sk.mode === 'light') {
      sk.set(readLastDark());
    } else {
      rememberDark();
      sk.set('light');
    }
    paintTheme();
  }

  function init() {
    bar = document.getElementById('site-quickbar');
    if (!bar) return;
    langBtn = document.getElementById('sq-lang');
    themeBtn = document.getElementById('sq-theme');

    if (langBtn) langBtn.addEventListener('click', toggleLang);
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

    window.addEventListener('hj:langchange', paintLang);
    document.addEventListener('hj:skinchange', function () {
      rememberDark();
      paintTheme();
    });
    // 兼容将来可能改为 window 派发的 skin 事件
    window.addEventListener('hj:skinchange', function () {
      rememberDark();
      paintTheme();
    });

    paintLang();
    paintTheme();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
