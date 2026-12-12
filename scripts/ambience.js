/* ==========================================================================
   HJ-POSTER · ambience.js —— 全站环境音（V4.5.3 单例控制器）
   --------------------------------------------------------------------------
   整站只允许一个 <audio> 实例，且它挂在 document.body，不在 #swup 内容容器
   内：软导航只替换页面内容时，音乐不会被销毁，播放位置自然连续。

   - 曲目 / 播放位置 / 音量 / 播放意图存 sessionStorage，跨整页跳转可恢复
   - 浏览器不允许无声 autoplay：首次手势引导；恢复播放也只等一次手势
   - #amb-toggle 可能在软导航后被替换，所以按钮用 document 级委托
   - 曲目：Scott Buckley（CC-BY 4.0）
     'Track' by Scott Buckley - released under CC-BY 4.0.
     www.scottbuckley.com.au
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJ_AMBIENCE) return;

  /* 嵌入模式（HJ_PAGE_SHELL 的 iframe 内）：不创建第二个播放器，直接复用
     宿主文档里的唯一实例；状态变化通过本地事件转发给当前文档的快捷栏。 */
  var EMBED = window.HJ_EMBED || /(^|[?&])hj_embed=1(&|$)/.test(window.location.search) ||
    (window.parent && window.parent !== window && !!window.parent.HJ_AMBIENCE);
  if (EMBED && window.parent && window.parent !== window) {
    window.HJ_EMBED = true;
    window.HJ_AMBIENCE = window.parent.HJ_AMBIENCE;
    if (typeof window.HJ_AMBIENCE.attachWindow === 'function') {
      window.HJ_EMBED_DETACH = window.HJ_AMBIENCE.attachWindow(window, document);
    }
    return;
  }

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

  var STORAGE_KEY = 'hj.ambience.v2';
  var DEFAULT_VOLUME = 0.45;
  var listeners = [];

  /* ---------------------------- persisted state ---------------------------- */

  function readStore() {
    try {
      var raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return null;
      return data;
    } catch (e) {
      return null;
    }
  }

  var saved = readStore() || {};
  var index = clampIndex(saved.index);
  var volume = typeof saved.volume === 'number' ? clampVolume(saved.volume) : DEFAULT_VOLUME;
  var intent = !!saved.intent;              /* 用户是否表达过「想听」 */
  var wasPlaying = !!saved.playing;         /* 上次离开页面时是否在播 */
  var pendingSeek = typeof saved.time === 'number' && saved.time > 0 ? saved.time : 0;

  function clampIndex(value) {
    var n = parseInt(value, 10);
    if (!isFinite(n)) n = 0;
    return ((n % TRACKS.length) + TRACKS.length) % TRACKS.length;
  }

  function clampVolume(value) {
    var n = Number(value);
    if (!isFinite(n)) return DEFAULT_VOLUME;
    return Math.min(1, Math.max(0, n));
  }

  var saveTimer = 0;
  function save() {
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        index: index,
        time: audio && isFinite(audio.currentTime) ? audio.currentTime : pendingSeek,
        volume: volume,
        intent: intent,
        playing: status === 'PLAYING',
        userPaused: status === 'MUTED'
      }));
    } catch (e) { /* 隐私模式下静默 */ }
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = window.setTimeout(save, 1000);
  }

  /* ------------------------------- audio node ------------------------------ */

  var audio = document.getElementById('amb-audio');
  if (!audio) {
    audio = document.createElement('audio');
    audio.id = 'amb-audio';
  }
  audio.preload = 'none';
  audio.loop = false;
  audio.volume = volume;
  audio.setAttribute('playsinline', '');
  audio.setAttribute('aria-hidden', 'true');
  audio.hidden = true;
  audio.style.display = 'none';
  /* 移出页面内容容器：软导航替换内容时音频节点必须存活 */
  document.body.appendChild(audio);

  var status = 'STANDBY';                    /* STANDBY | PLAYING | MUTED */
  var gestureBound = false;
  var resumeOnGesture = intent && wasPlaying;
  var seekApplied = false;

  var root = null;
  var button = null;
  var stateEl = null;

  function track() { return TRACKS[index % TRACKS.length]; }

  /* ------------------------------- rendering ------------------------------ */

  function paint() {
    root = document.getElementById('ambience');
    button = document.getElementById('amb-toggle');
    stateEl = document.getElementById('amb-state');

    if (stateEl) stateEl.textContent = status;
    if (root) {
      root.classList.toggle('is-playing', status === 'PLAYING');
      root.classList.toggle('is-muted', status === 'MUTED');
      root.setAttribute('data-status', status.toLowerCase());
    }
    if (button) {
      button.setAttribute('aria-pressed', status === 'PLAYING' ? 'true' : 'false');
      button.setAttribute('aria-label', status === 'PLAYING'
        ? '暂停环境音 / Pause ambience'
        : '播放环境音 / Play ambience');
      button.setAttribute('title', status === 'PLAYING'
        ? ('正在播放 / Now playing: ' + track().title + ' — ' + track().credit)
        : ('播放环境音 / Play ambience — ' + track().title + ' · ' + track().credit));
    }
  }

  function stateDetail() {
    return {
      playing: status === 'PLAYING',
      status: status,
      title: track().title,
      index: index,
      total: TRACKS.length,
      volume: volume,
      time: audio.currentTime || 0,
      credit: track().credit
    };
  }

  function notify() {
    var detail = stateDetail();
    for (var i = 0; i < listeners.length; i += 1) {
      try { listeners[i](detail); } catch (e) { /* 订阅者异常不影响播放 */ }
    }
    try {
      document.dispatchEvent(new CustomEvent('hj:ambience', { detail: detail }));
    } catch (e) { /* 老浏览器无 CustomEvent 时静默 */ }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    try { fn(stateDetail()); } catch (e) { /* noop */ }
    return function () {
      var i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  /* iframe 内的文档无法收到宿主 document 上的事件：把状态转发过去，并把
     内嵌文档里的 #amb-toggle 委托回唯一的控制器。 */
  function attachWindow(win, doc) {
    if (!win || !doc || !doc.addEventListener) return function () {};
    var unsub = subscribe(function (detail) {
      try {
        doc.dispatchEvent(new win.CustomEvent('hj:ambience', { detail: detail }));
      } catch (e) { /* noop */ }
    });
    function onToggle(event) {
      var target = event.target;
      if (!target || !target.closest) return;
      if (!target.closest('#amb-toggle, [data-hj-audio-toggle]')) return;
      event.preventDefault();
      toggle();
    }
    doc.addEventListener('click', onToggle);
    var released = false;
    function detach() {
      if (released) return;
      released = true;
      try { unsub(); } catch (e) { /* noop */ }
      try { doc.removeEventListener('click', onToggle); } catch (e) { /* noop */ }
      try { win.removeEventListener('pagehide', detach); } catch (e) { /* noop */ }
    }
    /* iframe 文档销毁前解除订阅，避免宿主控制器长期持有已卸载文档 */
    try { win.addEventListener('pagehide', detach); } catch (e) { /* noop */ }
    return detach;
  }

  function setStatus(next) {
    status = next;
    paint();
    notify();
    save();
  }

  /* ------------------------------ playback -------------------------------- */

  function ensureSource() {
    var src = TRACKS[index].url;
    if (audio.getAttribute('src') !== src) {
      audio.setAttribute('src', src);
      seekApplied = false;
    }
  }

  function applyPendingSeek() {
    if (seekApplied) return;
    seekApplied = true;
    if (pendingSeek > 0 && isFinite(audio.duration) && audio.duration > 0) {
      try { audio.currentTime = Math.min(pendingSeek, Math.max(0, audio.duration - 1)); } catch (e) { /* noop */ }
    }
  }

  function play() {
    intent = true;
    ensureSource();
    if (audio.readyState === 0) audio.load();

    var result = audio.play();
    if (result && typeof result.then === 'function') {
      result.then(function () {
        resumeOnGesture = false;
        unbindGesture();
        pendingSeek = 0;
        setStatus('PLAYING');
      }).catch(function (err) {
        if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
          /* 策略拦截：保持待机，等下一次手势；不强制 autoplay */
          resumeOnGesture = true;
          setStatus('STANDBY');
          bindGesture();
        } else {
          setStatus('MUTED');
        }
      });
    }
  }

  function pause() {
    intent = true;
    audio.pause();
    resumeOnGesture = false;
    setStatus('MUTED');
  }

  function toggle() {
    if (status === 'PLAYING') pause();
    else play();
  }

  function next() {
    var playing = status === 'PLAYING';
    index = (index + 1) % TRACKS.length;
    pendingSeek = 0;
    audio.pause();
    ensureSource();
    audio.load();
    if (playing) play();
    else {
      paint();
      save();
      dispatchState();
    }
  }

  function dispatchState() {
    notify();
  }

  /* -------------------------- first-gesture resume ------------------------ */

  function onFirstGesture(event) {
    if (!resumeOnGesture) return;
    var target = event && event.target;
    if (target && target.closest && (target.closest('#amb-toggle') ||
        target.closest('#sq-music') || target.closest('[data-hj-audio-toggle]'))) {
      return;
    }
    if (!audio.paused) return;
    pendingSeek = audio.currentTime || pendingSeek;
    play();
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

  /* ------------------------------ DOM events ------------------------------ */

  audio.addEventListener('play', function () {
    resumeOnGesture = false;
    unbindGesture();
    setStatus('PLAYING');
  });

  audio.addEventListener('playing', function () {
    setStatus('PLAYING');
  });

  audio.addEventListener('pause', function () {
    if (audio.ended) return;
    /* 切换曲目时会短暂 pause，避免 UI 闪成 MUTED */
    if (status === 'PLAYING' && !audio.seeking) setStatus('MUTED');
  });

  audio.addEventListener('loadedmetadata', applyPendingSeek);

  audio.addEventListener('ended', function () {
    /* 一首结束自动接下一首，形成不中断的环境音 */
    next();
  });

  audio.addEventListener('error', function () {
    if (!audio.getAttribute('src')) return;
    console.warn('[ AMBIENCE ] 音频加载失败，稍后重试：', track().url);
    resumeOnGesture = true;
    setStatus('STANDBY');
    bindGesture();
  });

  audio.addEventListener('timeupdate', scheduleSave);
  audio.addEventListener('volumechange', save);
  window.addEventListener('pagehide', save);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') save();
  });

  /* 按钮委托：软导航后 #amb-toggle 是新的节点，监听器不必重绑 */
  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var toggleBtn = target.closest('#amb-toggle, [data-hj-audio-toggle]');
    if (toggleBtn) {
      event.preventDefault();
      toggle();
      return;
    }
    var enter = target.closest('#force-enter-btn');
    if (enter && status !== 'PLAYING') play();
  });

  document.addEventListener('keydown', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    if (!target.closest('#amb-toggle, [data-hj-audio-toggle]')) return;
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      toggle();
    }
  });

  /* 软导航完成后重新挂接新 DOM 上的状态，并清掉内容容器里的惰性 audio */
  function syncDom() {
    var stray = document.querySelectorAll('#amb-audio');
    for (var i = 0; i < stray.length; i += 1) {
      if (stray[i] !== audio) {
        if (stray[i].parentNode) stray[i].parentNode.removeChild(stray[i]);
      }
    }
    var legacy = document.querySelectorAll('#sq-audio');
    for (var j = 0; j < legacy.length; j += 1) {
      if (legacy[j].parentNode) legacy[j].parentNode.removeChild(legacy[j]);
    }
    paint();
    dispatchState();
  }

  document.addEventListener('hj:page:mounted', syncDom);
  document.addEventListener('swup:page:view', syncDom);

  /* 用户首次可见手势后，若上次是播放状态则续播（只等一次手势） */
  if (resumeOnGesture) bindGesture();

  /* -------------------------------- init ---------------------------------- */

  ensureSource();
  audio.volume = volume;
  if (pendingSeek > 0) {
    /* preload=none 时 metadata 不下载，等真正播放时再 seek */
    seekApplied = false;
  }
  paint();
  setStatus(resumeOnGesture ? 'STANDBY' : (saved.userPaused ? 'MUTED' : 'STANDBY'));

  console.log('[ AUDIO READY ]');
  console.log('[ AMBIENCE ] ' + TRACKS.map(function (t) { return t.title; }).join(' · '));
  console.log('[ AMBIENCE ] Tracks by Scott Buckley — CC-BY 4.0 — www.scottbuckley.com.au');

  window.HJ_AMBIENCE = {
    get playing() { return status === 'PLAYING'; },
    get status() { return status; },
    get track() { return track(); },
    get time() { return audio.currentTime || 0; },
    get volume() { return volume; },
    tracks: TRACKS,
    play: play,
    pause: pause,
    toggle: toggle,
    next: next,
    setVolume: function (value) {
      volume = clampVolume(value);
      audio.volume = volume;
      save();
      dispatchState();
    },
    subscribe: subscribe,
    attachWindow: attachWindow,
    sync: syncDom
  };
})();
