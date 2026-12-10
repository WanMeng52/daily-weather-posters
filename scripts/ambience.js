/* ==========================================================================
   HJ-POSTER · ambience.js —— 环境音 / 暗黑机能氛围音乐
   无人声、长循环，用来托住整站的冷调空间感。
   浏览器的自动播放策略不允许静默 autoplay，所以采用「首次手势引导」：
   页面加载完成后在控制台标记 [ AUDIO READY ]，第一次 pointerdown / keydown
   （包括点击 [ ENTER LAB ]）时才真正开始播放。
   曲目：Scott Buckley（CC-BY 4.0）
   署名：'Track' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJ_AMBIENCE) return;

  /* 3 首长音频：暗黑 ambient / 低照度 lo-fi，均有正式授权页 */
  var TRACKS = [
    {
      title: 'The Long Dark',
      url: 'https://www.scottbuckley.com.au/library/wp-content/uploads/2023/01/TheLongDark.mp3',
      credit: "'The Long Dark' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au"
    },
    {
      title: 'Eyes In The Void',
      url: 'https://www.scottbuckley.com.au/library/wp-content/uploads/2025/06/EyesInTheVoid.mp3',
      credit: "'Eyes In The Void' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au"
    },
    {
      title: 'Penumbra',
      url: 'https://www.scottbuckley.com.au/library/wp-content/uploads/2025/07/Penumbra.mp3',
      credit: "'Penumbra' by Scott Buckley - released under CC-BY 4.0. www.scottbuckley.com.au"
    }
  ];

  var root = document.getElementById('ambience');
  var button = document.getElementById('amb-toggle');
  var stateEl = document.getElementById('amb-state');
  var audio = document.getElementById('amb-audio');
  if (!audio) return;

  var index = 0;
  var status = 'STANDBY';        // STANDBY | PLAYING | MUTED
  var userWants = false;         // 用户是否表达过「想听」
  var started = false;           // 首次播放是否已经成功过
  var gestureBound = false;

  audio.loop = false;
  audio.preload = 'none';
  audio.volume = 0.45;
  audio.setAttribute('playsinline', '');

  function track() { return TRACKS[index % TRACKS.length]; }

  function setStatus(next) {
    status = next;
    if (stateEl) stateEl.textContent = next;
    if (root) {
      root.classList.toggle('is-playing', next === 'PLAYING');
      root.classList.toggle('is-muted', next === 'MUTED');
      root.setAttribute('data-status', next.toLowerCase());
    }
    if (button) {
      button.setAttribute('aria-pressed', next === 'PLAYING' ? 'true' : 'false');
      button.setAttribute('aria-label', next === 'PLAYING'
        ? '暂停环境音 / Pause ambience'
        : '播放环境音 / Play ambience');
      button.setAttribute('title', next === 'PLAYING'
        ? ('正在播放 / Now playing: ' + track().title + ' — ' + track().credit)
        : ('播放环境音 / Play ambience — ' + track().title + ' · ' + track().credit));
    }
    try {
      document.dispatchEvent(new CustomEvent('hj:ambience', {
        detail: {
          playing: next === 'PLAYING',
          status: next,
          title: track().title,
          index: index,
          total: TRACKS.length,
          credit: track().credit
        }
      }));
    } catch (e) { /* 老浏览器没有 CustomEvent 时静默 */ }
  }

  function loadTrack(i, autoplay) {
    index = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
    audio.src = track().url;
    if (autoplay) {
      audio.load();
      audio.play().catch(function () {
        /* 仍被策略拦截：保持待机，下一次手势继续尝试 */
        userWants = false;
        setStatus('STANDBY');
        bindGesture();
      });
    }
  }

  function play() {
    userWants = true;
    if (!audio.src) loadTrack(index, false);
    if (audio.readyState === 0) audio.load();
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function (err) {
        if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
          userWants = false;
          setStatus('STANDBY');
          bindGesture();
        } else {
          setStatus('MUTED');
        }
      });
    }
  }

  function pause() {
    userWants = false;
    audio.pause();
    setStatus('MUTED');
  }

  function toggle() {
    if (status === 'PLAYING') pause();
    else play();
  }

  function next() {
    var wasPlaying = status === 'PLAYING' || userWants;
    loadTrack(index + 1, false);
    if (wasPlaying) play();
  }

  /* 首次手势：只启动一次；按钮自己处理点击时跳过，避免双触发 */
  function onFirstGesture(e) {
    if (!userWants && !started) {
      var t = e && e.target;
      if (t && t.closest && (t.closest('#amb-toggle') || t.closest('#sq-music'))) return;
      /* started 只在 play 事件里置真：首次被策略或网络拦截时还能继续重试 */
      play();
    }
  }

  function bindGesture() {
    if (gestureBound) return;
    gestureBound = true;
    document.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    document.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
    document.addEventListener('click', onFirstGesture, { capture: true });
    document.addEventListener('keydown', onFirstGesture, { capture: true });
  }

  function unbindGesture() {
    if (!gestureBound) return;
    gestureBound = false;
    document.removeEventListener('pointerdown', onFirstGesture, { capture: true });
    document.removeEventListener('touchstart', onFirstGesture, { capture: true });
    document.removeEventListener('click', onFirstGesture, { capture: true });
    document.removeEventListener('keydown', onFirstGesture, { capture: true });
  }

  audio.addEventListener('play', function () {
    started = true;
    unbindGesture();
    setStatus('PLAYING');
  });

  audio.addEventListener('pause', function () {
    /* 曲目切换时会触发 pause，此时不要让 UI 闪到 MUTED */
    if (audio.ended) return;
    if (status === 'PLAYING') setStatus('MUTED');
  });

  audio.addEventListener('playing', function () { setStatus('PLAYING'); });

  audio.addEventListener('ended', function () {
    /* 一首结束自动接下一首，形成不中断的环境音 */
    loadTrack(index + 1, true);
  });

  audio.addEventListener('error', function () {
    if (!audio.src) return;
    console.warn('[ AMBIENCE ] 音频加载失败，稍后重试：', track().url);
    userWants = false;
    started = false;
    setStatus('STANDBY');
    bindGesture();
  });

  if (button) {
    button.addEventListener('click', function (e) {
      e.preventDefault();
      toggle();
    });
    button.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        toggle();
      }
    });
  }

  /* [ ENTER LAB ] 是首次手势的最佳入口：点击即开始，同时保留全屏任意点击兜底 */
  var enter = document.getElementById('force-enter-btn');
  if (enter) {
    enter.addEventListener('click', function () {
      if (status !== 'PLAYING') play();
    });
  }

  loadTrack(0, false);
  setStatus('STANDBY');
  bindGesture();

  console.log('[ AUDIO READY ]');
  console.log('[ AMBIENCE ] ' + TRACKS.map(function (t) { return t.title; }).join(' · '));
  console.log('[ AMBIENCE ] Tracks by Scott Buckley — CC-BY 4.0 — www.scottbuckley.com.au');

  window.HJ_AMBIENCE = {
    get playing() { return status === 'PLAYING'; },
    get status() { return status; },
    get track() { return track(); },
    tracks: TRACKS,
    play: play,
    pause: pause,
    toggle: toggle,
    next: next
  };
})();
