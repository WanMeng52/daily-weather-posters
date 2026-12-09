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
  var TRACKS = [
    'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3',
    'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3',
    'https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3'
  ];

  var bar = null;
  var langBtn = null;
  var themeBtn = null;
  var skinBtn = null;
  var homeBtn = null;
  var musicBtn = null;
  var audio = null;
  var currentIndex = -1;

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

  /* ---------- MUSIC：合并原 ambience 播放按钮 ---------- */
  function findAudio() {
    if (audio) return audio;
    audio = document.getElementById('amb-audio');
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = 'sq-audio';
      audio.loop = true;
      audio.preload = 'none';
      audio.style.display = 'none';
      document.body.appendChild(audio);
    }
    audio.addEventListener('play', function () { paintMusic(true); });
    audio.addEventListener('playing', function () { paintMusic(true); });
    audio.addEventListener('pause', function () { paintMusic(false); });
    audio.addEventListener('ended', function () { paintMusic(false); });
    audio.addEventListener('error', function () { paintMusic(false); });
    return audio;
  }

  function paintMusic(playing) {
    if (!musicBtn) return;
    musicBtn.classList.toggle('is-on', !!playing);
    musicBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', playing
      ? '暂停环境音 / Pause ambience'
      : '播放环境音 / Play ambience');
    musicBtn.setAttribute('title', playing ? '暂停环境音 / Pause' : '播放环境音 / Play');
  }

  function pickTrack() {
    var i = Math.floor(Math.random() * TRACKS.length);
    if (TRACKS.length > 1 && i === currentIndex) i = (i + 1) % TRACKS.length;
    currentIndex = i;
    return TRACKS[i];
  }

  function toggleMusic() {
    var el = findAudio();
    if (!el) return;
    if (!el.paused && !el.ended) {
      el.pause();
      paintMusic(false);
      return;
    }
    if (!el.getAttribute('src') || el.error) {
      el.src = pickTrack();
      el.load();
    }
    var result = el.play();
    if (result && typeof result.then === 'function') {
      result.then(function () { paintMusic(true); }).catch(function () {
        paintMusic(false);
      });
    } else {
      paintMusic(true);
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
      // 预接线：确保 index/archive 上已有的 #amb-audio 状态联动
      var existing = document.getElementById('amb-audio');
      if (existing) findAudio();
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
      paintMusic(!!(e.detail && e.detail.playing));
    });

    paintLang();
    paintTheme();
    paintSkin();
    if (audio) paintMusic(!audio.paused && !audio.ended);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
