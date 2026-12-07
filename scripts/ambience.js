/* ============================================================
   AMBIENCE · 原生 HTML5 Audio 播放桥
   点击 [🎵 AMBIENCE] 状态条 → 播放 / 暂停 <audio loop>。
   播放时状态文字为 PLAYING，暂停 / 未开始为 STANDBY，
   并驱动 CSS 呼吸闪烁与三根跳动音轨。
   ============================================================ */
(function () {
  'use strict';

  var root = document.getElementById('ambience');
  if (!root) return;

  var toggle = document.getElementById('amb-toggle');
  var audio = document.getElementById('amb-audio');
  var stateEl = document.getElementById('amb-state');
  if (!toggle || !audio || !stateEl) return;

  function setStatus(label, playing) {
    if (stateEl.textContent !== label) stateEl.textContent = label;
    root.classList.toggle('is-playing', !!playing);
    root.setAttribute('data-state', label.toLowerCase());
    toggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
  }

  function play() {
    var p = audio.play();
    // 浏览器自动播放策略可能拒绝：回落到 STANDBY，避免假播放态
    if (p && typeof p.catch === 'function') {
      p.catch(function () { setStatus('STANDBY', false); });
    }
  }

  function togglePlay() {
    if (audio.paused || audio.ended) {
      setStatus('PLAYING', true);
      play();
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
  audio.addEventListener('error', function () { setStatus('STANDBY', false); });

  setStatus('STANDBY', false);
})();
