/* ============================================================
   SITE QUICK BAR · 全局悬浮控制栏逻辑（右下角）
   复用 window.HJ_I18N（语言）/ window.HJ_SKIN（明暗 + 皮肤）
   / window.HJ_AMBIENCE（环境音）。
   没有 #site-quickbar 的页面会直接退出，因此可安全全站引入。
   ============================================================ */
(function () {
  'use strict';

  var LAST_DARK_KEY = 'hj-last-dark';
  var DEFAULT_DARK = 'default';
  var bar = null;
  var langBtn = null;
  var themeBtn = null;
  var skinBtn = null;
  var homeBtn = null;
  var musicBtn = null;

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

  /* ---------- 皮肤：循环切换七套主题 ---------- */
  function currentTheme() {
    var sk = skin();
    if (sk && sk.theme) return sk.theme;
    return document.body.getAttribute('data-theme') ||
      document.documentElement.getAttribute('data-theme') || 'default';
  }

  function paintSkin() {
    if (!skinBtn) return;
    var name = currentTheme().toUpperCase();
    skinBtn.setAttribute('data-theme-name', name);
    skinBtn.setAttribute('title', '皮肤 / SKIN · ' + name);
    skinBtn.setAttribute('aria-label', '切换皮肤 / Cycle skin · ' + name);
  }

  function cycleSkin() {
    var sk = skin();
    if (!sk || !sk.list || !sk.list.length) {
      toggleTheme();
      return;
    }
    var list = sk.list;
    var idx = list.indexOf(sk.theme);
    var next = list[(idx + 1) % list.length];
    if (typeof sk.set === 'function') sk.set(next);
    paintSkin();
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
    paintSkin();
  }

  /* ---------- HOME：返回首页封面 ---------- */
  function goHome() {
    var path = location.pathname;
    var isHome = /(^|\/)index\.html$/i.test(path) || /\/$/.test(path);
    if (isHome && typeof window.__hjOpenCover === 'function') {
      window.__hjOpenCover();
      return;
    }
    try { sessionStorage.setItem('hj-open-cover', '1'); } catch (e) { /* 忽略 */ }
    location.href = 'index.html';
  }

  /* ---------- MUSIC：整站唯一播放器由 ambience.js 持有 ---------- */
  function paintMusic(playing, info) {
    if (!musicBtn) return;
    var t = info ||
      (window.HJ_AMBIENCE && window.HJ_AMBIENCE.track) || { title: 'AMBIENCE' };
    musicBtn.classList.toggle('is-on', !!playing);
    musicBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', playing
      ? '暂停环境音 / Pause ambience'
      : '播放环境音 / Play ambience');
    musicBtn.setAttribute('title', (playing ? '暂停 / Pause · ' : '播放 / Play · ') +
      t.title + ' · Scott Buckley / CC-BY 4.0');
    musicBtn.setAttribute('data-track', t.title);
  }

  function toggleMusic() {
    if (window.HJ_AMBIENCE && typeof window.HJ_AMBIENCE.toggle === 'function') {
      window.HJ_AMBIENCE.toggle();
    }
  }

  function init() {
    bar = document.getElementById('site-quickbar');
    if (!bar) return;
    langBtn = document.getElementById('sq-lang');
    themeBtn = document.getElementById('sq-theme');
    skinBtn = document.getElementById('sq-skin');
    homeBtn = document.getElementById('sq-home');
    musicBtn = document.getElementById('sq-music');

    if (langBtn) langBtn.addEventListener('click', toggleLang);
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);
    if (skinBtn) skinBtn.addEventListener('click', cycleSkin);
    if (homeBtn) homeBtn.addEventListener('click', goHome);
    if (musicBtn) {
      musicBtn.addEventListener('click', toggleMusic);
    }

    window.addEventListener('hj:langchange', paintLang);
    document.addEventListener('hj:skinchange', function () {
      rememberDark();
      paintTheme();
      paintSkin();
    });
    // 兼容将来可能改为 window 派发的 skin 事件
    window.addEventListener('hj:skinchange', function () {
      rememberDark();
      paintTheme();
      paintSkin();
    });
    document.addEventListener('hj:ambience', function (e) {
      var d = e.detail || {};
      paintMusic(!!d.playing, d.title ? { title: d.title } : null);
    });

    paintLang();
    paintTheme();
    paintSkin();
    if (window.HJ_AMBIENCE) {
      paintMusic(window.HJ_AMBIENCE.playing, window.HJ_AMBIENCE.track);
    }

    /* V2.1 · 首页阅读时收起悬浮栏，向上滚动或键盘聚焦时恢复，避免盖住海报说明 */
    if (document.body.classList.contains('home-index')) {
      var lastY = window.pageYOffset || 0;
      var ticking = false;
      window.addEventListener('scroll', function () {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(function () {
          ticking = false;
          var y = window.pageYOffset || 0;
          if (y < 140 || y < lastY - 8) {
            document.body.classList.remove('quick-tucked');
          } else if (y > lastY + 8) {
            document.body.classList.add('quick-tucked');
          }
          lastY = y;
        });
      }, { passive: true });
      bar.addEventListener('focusin', function () {
        document.body.classList.remove('quick-tucked');
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
