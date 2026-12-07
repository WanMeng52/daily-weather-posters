/* ============================================================
   AMBIENCE · 播放状态桥
   MetingJS v2 会把 APlayer 实例挂在 <meting-js>.aplayer 上，
   而 APlayer 的 <audio> 是内存对象、不插入 DOM。这里直接订阅
   实例的 play / playing / pause / waiting / ended / error 事件，
   驱动 [🎵 AMBIENCE] 状态条与三根跳动音轨。
   （同时保留 DOM 音轨监听，兼容直接挂 <audio> 的旧版接入。）
   ============================================================ */
(function () {
  'use strict';

  var root = document.getElementById('ambience');
  if (!root) return;

  var stateEl = document.getElementById('amb-state');
  var player = null;
  var media = null;
  var watchdog = null;

  function setStatus(label, playing) {
    if (stateEl && stateEl.textContent !== label) stateEl.textContent = label;
    root.classList.toggle('is-playing', !!playing);
    root.setAttribute('data-state', label.toLowerCase());
  }

  function onPlay() { setStatus('PLAYING', true); }
  function onPause() { setStatus('PAUSED', false); }
  function onEnded() { setStatus('STANDBY', false); }
  function onError() { setStatus('ERROR', false); }

  function reflect() {
    if (!media) return;
    if (media.error) return onError();
    if (!media.paused && !media.ended) return onPlay();
    var src = media.currentSrc || media.src;
    setStatus(src ? 'READY' : 'STANDBY', false);
  }

  function bindMedia(el) {
    if (!el || media === el) return;
    media = el;
    ['play', 'playing'].forEach(function (ev) { el.addEventListener(ev, onPlay); });
    el.addEventListener('pause', function () {
      // ended 会先触发 ended 事件，再触发 pause
      if (el.ended) return;
      onPause();
    });
    el.addEventListener('waiting', function () {
      if (!el.paused) setStatus('BUFFERING', true);
    });
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);
    el.addEventListener('loadedmetadata', reflect);
    reflect();
  }

  function bindPlayer(instance) {
    if (!instance || player === instance) return true;
    player = instance;

    // APlayer 实例事件（推荐路径：audio 不进入 DOM）
    try {
      instance.on('play', onPlay);
      instance.on('playing', onPlay);
      instance.on('pause', onPause);
      instance.on('waiting', function () {
        if (instance.audio && !instance.audio.paused) setStatus('BUFFERING', true);
      });
      instance.on('ended', onEnded);
      instance.on('error', onError);
    } catch (err) { /* 旧版本没有 on() 时退回 DOM 监听 */ }

    if (instance.audio) bindMedia(instance.audio);
    return true;
  }

  /* unpkg 上的 meting@1.2 是旧构建：只扫描 .aplayer，不注册 <meting-js>。
     保留任务要求的 1.2 引入，同时补载官方 v2 构建，让播放器真正初始化。 */
  if (!(window.customElements && window.customElements.get('meting-js'))) {
    var fallback = document.createElement('script');
    fallback.src = 'https://unpkg.com/meting@2/dist/Meting.min.js';
    fallback.async = false;
    fallback.onerror = function () { setStatus('OFFLINE', false); };
    (document.head || document.documentElement).appendChild(fallback);
  }

  function scan() {
    var host = root.querySelector('meting-js') || document.querySelector('meting-js');
    if (host && host.aplayer) return bindPlayer(host.aplayer);
    var el = root.querySelector('audio');
    if (el) { bindMedia(el); return true; }
    return false;
  }

  if (!scan()) {
    // MetingJS 需要先请求歌单接口，再构造 APlayer：持续轮询等待实例出现。
    // 某些网络下歌单接口可能要十几秒，因此不设短超时、拿到实例才停。
    var timer = setInterval(function () {
      if (scan()) clearInterval(timer);
    }, 300);

    // 轮询兜底上限 90s，避免页面常驻时无限空转
    setTimeout(function () { clearInterval(timer); }, 90000);

    // 20s 仍无实例 → 先给出 OFFLINE 降级态；若之后加载成功会自动恢复
    watchdog = setTimeout(function () {
      if (!player && !media) setStatus('OFFLINE', false);
    }, 20000);
  }
  }

  window.addEventListener('pagehide', function () {
    if (watchdog) clearTimeout(watchdog);
  });
})();
