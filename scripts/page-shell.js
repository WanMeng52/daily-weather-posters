/* ==========================================================================
   HJ-POSTER V4.5.3 · PAGE SHELL
   --------------------------------------------------------------------------
   音乐连续性容器：当前文档 = 音频宿主，站内页面在隔离文档中切换。
   这样 lab / detail 的启动脚本只需在各自文档里初始化一次，离开即整个文档
   卸载；宿主文档（以及唯一的音频实例）从不刷新，音乐因此连续。

   - 仅接管 index / archive / projects / resources / detail 五个根页面。
   - 其它站内链接（lab、历史海报、下载）维持原有整页行为。
   - 任何加载失败或超时都回退普通导航，不出现白屏。
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJ_SHELL) return;
  /* 只在最外层文档运行；页面被嵌入时（本壳的 iframe / 站内其它 iframe）跳过 */
  if (window.parent && window.parent !== window) {
    window.HJ_EMBED = true;
    try { window.HJ_SHELL_PARENT = window.parent.HJ_SHELL || null; } catch (err) {}
    return;
  }

  var SOFT_PAGES = ['index.html', 'archive.html', 'projects.html', 'project.html', 'resources.html', 'detail.html'];
  var EMBED_KEY = 'hj_embed=1';
  var LOAD_TIMEOUT = 8000;

  var rootPath = (function () {
    var path = location.pathname;
    var idx = path.lastIndexOf('/');
    return idx >= 0 ? path.slice(0, idx + 1) : '/';
  })();

  var hostPath = softPath(location.pathname);
  var hostTitle = document.title;
  var frame = null;
  var frameUrl = '';
  var timer = 0;
  var loadSeq = 0;
  var pendingUrl = '';
  var hostPaused = false;

  /* 宿主被 iframe 覆盖时通知各渲染模块暂停（文档仍是 visible，浏览器不会自动停） */
  function setHostPaused(paused) {
    if (paused === hostPaused) return;
    hostPaused = paused;
    window.HJ_SHELL_HIDDEN = paused;
    try {
      document.dispatchEvent(new CustomEvent('hj:shell', { detail: { hidden: paused } }));
    } catch (err) { /* 老浏览器无 CustomEvent */ }
  }

  function softPath(pathname) {
    var name = String(pathname || '').split('/').pop() || 'index.html';
    return SOFT_PAGES.indexOf(name) >= 0 ? name : null;
  }

  function toSoftUrl(href) {
    var url;
    try { url = new URL(href, location.href); } catch (err) { return null; }
    if (url.origin !== location.origin) return null;
    var name = softPath(url.pathname);
    if (!name) return null;
    if (url.pathname.indexOf(rootPath) !== 0) return null;
    return { name: name, url: url };
  }

  function absolute(url) { return url.pathname + url.search + url.hash; }

  function embedUrl(url) {
    var query = url.search ? url.search.slice(1) : '';
    query = query.replace(/(^|&)hj_embed=1(&|$)/g, '$1').replace(/^&+|&+$/g, '');
    query = query ? query + '&' + EMBED_KEY : EMBED_KEY;
    return url.pathname + '?' + query + url.hash;
  }

  function cleanFrameUrl(value) {
    if (!value) return '';
    return value
      .replace(/([?&])hj_embed=1&?/g, '$1')
      .replace(/[?&]$/, '')
      .replace('?&', '?')
      .replace('&&', '&');
  }

  function ensureFrame() {
    if (frame) return frame;
    frame = document.createElement('iframe');
    frame.id = 'hj-page-frame';
    frame.name = 'hj-page-frame';
    frame.title = '页面内容 / Page content';
    frame.setAttribute('allow', 'autoplay');
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;' +
      'z-index:2147483000;background:transparent;opacity:0;pointer-events:none;';
    document.body.appendChild(frame);
    frame.addEventListener('load', onFrameLoad);
    return frame;
  }

  function showFrame() {
    if (!frame) return;
    frame.style.opacity = '1';
    frame.style.pointerEvents = 'auto';
    document.documentElement.classList.add('hj-frame-open');
    document.documentElement.style.overflow = 'hidden';
    setHostPaused(true);
  }

  function hideFrame() {
    if (!frame) return;
    frame.style.opacity = '0';
    frame.style.pointerEvents = 'none';
    document.documentElement.classList.remove('hj-frame-open');
    document.documentElement.style.overflow = '';
    if (hostTitle) document.title = hostTitle;
    /* 释放隐藏 iframe 的文档与渲染资源，返回宿主时不留后台页面 */
    try {
      if (frame.contentWindow && typeof frame.contentWindow.HJ_EMBED_DETACH === 'function') {
        frame.contentWindow.HJ_EMBED_DETACH();
      }
    } catch (err) { /* noop */ }
    try { frame.contentWindow.location.replace('about:blank'); } catch (err) {}
    frameUrl = '';
    clearLoadTimer();
    /* Resume the host only after the departing iframe has released its
       camera, audio, workers and render loop. */
    setHostPaused(false);
  }

  function clearLoadTimer() {
    loadSeq += 1;
    if (timer) window.clearTimeout(timer);
    timer = 0;
  }

  function startLoadTimer(url) {
    clearLoadTimer();
    pendingUrl = url;
    var seq = loadSeq;
    timer = window.setTimeout(function () {
      timer = 0;
      /* 超时：回到普通整页导航，避免空白 */
      if (seq === loadSeq) window.location.assign(url);
    }, LOAD_TIMEOUT);
  }

  function openInFrame(url, options) {
    options = options || {};
    ensureFrame();
    showFrame();
    var target = embedUrl(url);
    var absoluteUrl = absolute(url);
    frameUrl = absoluteUrl;
    startLoadTimer(absoluteUrl);
    try {
      frame.contentWindow.location.replace(target);
    } catch (err) {
      try { frame.src = target; } catch (err2) { window.location.assign(absoluteUrl); return; }
    }
    if (!options.fromHistory) {
      history.pushState({ hjShell: true, url: absoluteUrl }, '', absoluteUrl);
    }
  }

  function onFrameLoad() {
    var win;
    try { win = frame.contentWindow; } catch (err) { return; }
    if (!win) return;
    try { if (win.location.protocol === 'about:') return; } catch (err) { return; }
    var doc;
    try { doc = win.document; } catch (err) { return; }
    if (!doc || !doc.documentElement) return;
    /* 确认 iframe 里是可以访问的同源页面后才取消超时兜底（防止被安全策略拦截后永久空白） */
    clearLoadTimer();
    syncShellLang();
    bindFrameClicks(doc);
    var actual = '';
    try { actual = win.location.pathname + win.location.search + win.location.hash; } catch (err) {}
    actual = cleanFrameUrl(actual);
    if (actual && actual !== frameUrl) {
      /* iframe 内部的原生跳转（详情页上一张/下一张、ESC 等）同步到地址栏 */
      frameUrl = actual;
      try { history.pushState({ hjShell: true, url: actual }, '', actual); } catch (err) {}
    }
  }

  /* 语言同步：宿主与 iframe 各有一份 i18n 实例。storage 事件保证切换即时双向生效；
     这里再把 iframe 的本地化标题同步到宿主标签页，刷新 / 前进后退后保持一致。 */
  function syncShellLang() {
    if (!frame) return;
    var doc;
    try { doc = frame.contentDocument; } catch (err) { return; }
    if (!doc) return;
    try {
      if (doc.title) document.title = doc.title;
      var frameLang = doc.documentElement.getAttribute('lang');
      if (frameLang) document.documentElement.setAttribute('lang', frameLang);
    } catch (err) {}
  }

  window.addEventListener('storage', function (e) {
    if (e && (e.key === 'hj-lang' || e.key === null)) syncShellLang();
  });

  function bindFrameClicks(doc) {
    if (!doc || doc.__hjShellBound) return;
    doc.__hjShellBound = true;
    doc.addEventListener('click', function (event) {
      handleClick(event, true);
    }, true);
  }

  function handleClick(event, inFrame) {
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    if (anchor.target === '_blank' || anchor.hasAttribute('download')) return;
    var href = anchor.getAttribute('href') || '';
    if (!href || href.charAt(0) === '#') {
      /* 页内锚点留给文档自身处理 */
      return;
    }
    if (/^(mailto:|tel:|javascript:)/i.test(href)) return;

    var url;
    try { url = new URL(href, inFrame ? frameUrl || location.href : location.href); } catch (err) { return; }

    if (url.origin !== location.origin) {
      event.preventDefault();
      window.top.location.href = url.href;
      return;
    }

    var soft = toSoftUrl(url.href);
    if (!soft) {
      /* 非软导航页面：iframe 内直接整页跳转，避免历史海报/下载在壳内丢失返回入口 */
      if (inFrame) {
        event.preventDefault();
        window.top.location.href = url.href;
      }
      return;
    }

    if (soft.name === hostPath) {
      /* 首页封面的「实验室」是当前页入口：交给封面控制器收起封面、进入实验内容。
         未加载封面控制器时放行原生导航，不能把点击静默吞成无响应。 */
      if (!inFrame && hostPath === 'index.html') {
        if (typeof window.__hjEnterSite === 'function') {
          event.preventDefault();
          event.stopImmediatePropagation();
          clearLoadTimer();
          window.__hjEnterSite();
        }
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      hideFrame();
      clearLoadTimer();
      history.pushState({ hjShell: true, url: absolute(url) }, '', absolute(url));
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    openInFrame(url, {});
  }

  document.addEventListener('click', function (event) { handleClick(event, false); }, true);

  window.addEventListener('popstate', function (event) {
    var state = event.state;
    if (!state || !state.hjShell) return;
    var url;
    try { url = new URL(state.url, location.href); } catch (err) { return; }
    var soft = softPath(url.pathname);
    if (!soft || soft === hostPath) {
      hideFrame();
      clearLoadTimer();
      return;
    }
    openInFrame(url, { fromHistory: true });
  });

  /* 首次进入时记录宿主条目，保证后退可回到当前文档 */
  try {
    history.replaceState({ hjShell: true, url: location.pathname + location.search + location.hash }, '', location.href);
  } catch (err) {}

  window.HJ_SHELL = {
    pages: SOFT_PAGES,
    softPath: softPath,
    handles: function (href) { return !!toSoftUrl(href); },
    open: function (href) {
      var soft = toSoftUrl(href);
      if (!soft) { window.location.assign(href); return; }
      if (soft.name === hostPath) {
        hideFrame();
        clearLoadTimer();
        history.pushState({ hjShell: true, url: absolute(soft.url) }, '', absolute(soft.url));
        return;
      }
      openInFrame(soft.url, {});
    }
  };
})();
