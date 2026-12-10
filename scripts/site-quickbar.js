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
  /* 与 scripts/ambience.js 共用同一组曲目（Scott Buckley · CC-BY 4.0）。
     首页由 ambience.js 接管；其它页面没有 ambience.js 时用这里的轻量兜底。 */
  var TRACKS = [
    {
      title: 'The Long Dark',
      url: 'https://www.scottbuckley.com.au/library/wp-content/uploads/2023/01/TheLongDark.mp3'
    },
    {
      title: 'Eyes In The Void',
      url: 'https://www.scottbuckley.com.au/library/wp-content/uploads/2025/06/EyesInTheVoid.mp3'
    },
    {
      title: 'Penumbra',
      url: 'https://www.scottbuckley.com.au/library/wp-content/uploads/2025/07/Penumbra.mp3'
    }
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

  /* ---------- MUSIC：优先交给 ambience.js，其它页面使用同一组曲目兜底 ---------- */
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

  function paintMusic(playing, info) {
    if (!musicBtn) return;
    var t = info ||
      (window.HJ_AMBIENCE && window.HJ_AMBIENCE.track) ||
      TRACKS[currentIndex >= 0 ? currentIndex : 0] || TRACKS[0];
    musicBtn.classList.toggle('is-on', !!playing);
    musicBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    musicBtn.setAttribute('aria-label', playing
      ? '暂停环境音 / Pause ambience'
      : '播放环境音 / Play ambience');
    musicBtn.setAttribute('title', (playing ? '暂停 / Pause · ' : '播放 / Play · ') +
      t.title + ' · Scott Buckley / CC-BY 4.0');
    musicBtn.setAttribute('data-track', t.title);
  }

  function pickTrack() {
    var i = Math.floor(Math.random() * TRACKS.length);
    if (TRACKS.length > 1 && i === currentIndex) i = (i + 1) % TRACKS.length;
    currentIndex = i;
    return TRACKS[i];
  }

  function toggleMusic() {
    /* 首页已经由 ambience.js 接管：直接转交，避免双 audio 状态打架 */
    if (window.HJ_AMBIENCE && typeof window.HJ_AMBIENCE.toggle === 'function') {
      window.HJ_AMBIENCE.toggle();
      return;
    }
    var el = findAudio();
    if (!el) return;
    if (!el.paused && !el.ended) {
      el.pause();
      paintMusic(false);
      return;
    }
    if (!el.getAttribute('src') || el.error) {
      el.src = pickTrack().url;
      el.load();
    }
    var result = el.play();
    if (result && typeof result.then === 'function') {
      result.then(function () {
        paintMusic(true, TRACKS[currentIndex]);
      }).catch(function () {
        paintMusic(false);
      });
    } else {
      paintMusic(true, TRACKS[currentIndex]);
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
      // 首页/归档页若已有 #amb-audio，提前接线，保证图标初始状态正确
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
      var d = e.detail || {};
      paintMusic(!!d.playing, d.title ? { title: d.title } : null);
    });

    paintLang();
    paintTheme();
    paintSkin();
    if (window.HJ_AMBIENCE) {
      paintMusic(window.HJ_AMBIENCE.playing, window.HJ_AMBIENCE.track);
    } else if (audio) {
      paintMusic(!audio.paused && !audio.ended);
      console.log('[ AUDIO READY ]');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
