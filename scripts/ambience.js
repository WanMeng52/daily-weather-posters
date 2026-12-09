/* ============================================================
   AMBIENCE · 原生 HTML5 Audio 播放桥（随机曲库）
   曲库为 3 首免版权纯音乐直链；每次开始播放随机挑选一首，
   点击状态条 → 播放 / 暂停 <audio loop>。
   播放时状态文字为 PLAYING（呼吸闪烁），暂停 / 未开始为 STANDBY。
   ============================================================ */
(function () {
  'use strict';

  var TRACKS = [
    'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3',
    'https://cdn.pixabay.com/download/audio/2021/08/04/audio_0625c1539c.mp3',
    'https://cdn.pixabay.com/download/audio/2022/03/15/audio_c8c8a73467.mp3'
  ];

  var root = document.getElementById('ambience');
  if (!root) return;

  var toggle = document.getElementById('amb-toggle');
  var audio = document.getElementById('amb-audio');
  var stateEl = document.getElementById('amb-state');
  if (!toggle || !audio || !stateEl) return;

  var currentIndex = -1;

  function setStatus(label, playing) {
    if (stateEl.textContent !== label) stateEl.textContent = label;
    root.classList.toggle('is-playing', !!playing);
    root.setAttribute('data-state', label.toLowerCase());
    toggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
    var action = playing ? '暂停环境音 / Pause ambience' : '播放环境音 / Play ambience';
    toggle.setAttribute('aria-label', action);
    toggle.setAttribute('title', action);
    /* 通知悬浮控制条合并后的音乐按钮同步状态 */
    try {
      document.dispatchEvent(new CustomEvent('hj:ambience', {
        detail: { playing: !!playing }
      }));
    } catch (e) { /* 旧浏览器不支持 CustomEvent 时静默降级 */ }
  }

  function pickTrack() {
    var i = Math.floor(Math.random() * TRACKS.length);
    // 避免连续两次抽到同一首，让切换可感知
    if (TRACKS.length > 1 && i === currentIndex) i = (i + 1) % TRACKS.length;
    currentIndex = i;
    return TRACKS[i];
  }

  function startPlayback() {
    audio.src = pickTrack();
    audio.load();
    setStatus('PLAYING', true);
    // 网络 / 自动播放策略失败时只记录，不让 JS 崩溃或卡死
    audio.play().catch(function (e) { console.log('播放失败', e); setStatus('STANDBY', false); });
  }

  function togglePlay() {
    if (audio.paused || audio.ended) {
      startPlayback();
    } else {
      audio.pause();
    }
  }

  toggle.addEventListener('click', togglePlay);

  toggle.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      togglePlay();
    }
  });

  audio.addEventListener('play', function () { setStatus('PLAYING', true); });
  audio.addEventListener('playing', function () { setStatus('PLAYING', true); });
  audio.addEventListener('pause', function () {
    if (!audio.ended) setStatus('STANDBY', false);
  });
  audio.addEventListener('ended', function () { setStatus('STANDBY', false); });
  audio.addEventListener('error', function () {
    console.log('播放失败', audio.error);
    setStatus('STANDBY', false);
  });

  /* 供全局悬浮控制条复用：播放 / 暂停 / 读取状态 */
  window.HJ_AMBIENCE = {
    get playing() { return !audio.paused && !audio.ended; },
    toggle: togglePlay,
    play: function () {
      if (audio.paused || audio.ended) startPlayback();
    },
    pause: function () { audio.pause(); }
  };

  setStatus('STANDBY', false);
})();
