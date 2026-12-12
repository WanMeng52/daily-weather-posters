/* ==========================================================================
   softnav.js — 站内软导航（V4.5.3）
   --------------------------------------------------------------------------
   仅接管 archive.html <-> resources.html 两个根页面：替换 #swup 内容、
   复用同一份全局音频实例（scripts/ambience.js 已把 <audio> 挂在 body），
   并在替换前后正确释放/初始化每页的 Three.js、塔罗、Gallery、Studio。
   其他页面（index / projects / detail / lab / 历史海报 / 外链）保持原生整页
   导航，由 ambience.js 的状态恢复兜底。
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJ_SOFTNAV) return;
  /* 已由 page-shell 接管导航，或当前文档运行在 iframe 内：不再初始化 Swup */
  if (window.HJ_SHELL || window.HJ_EMBED) return;
  var Swup = window.Swup;
  if (!Swup) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;

  var PAGES = {
    '/archive.html': {
      bodyClass: 'gal-page archive-page has-site-nav has-quickbar',
      page: 'archive'
    },
    '/resources.html': {
      bodyClass: 'resources-page has-site-nav has-quickbar',
      page: 'resources'
    }
  };

  function baseDir() {
    var path = location.pathname || '/';
    var cut = path.lastIndexOf('/');
    return cut >= 0 ? path.slice(0, cut + 1) : '/';
  }

  function pageKey(url) {
    var abs;
    try { abs = new URL(url, location.href); } catch (err) { return null; }
    if (abs.origin !== location.origin) return null;
    var base = baseDir();
    if (abs.pathname.indexOf(base) !== 0) return null;
    var rel = abs.pathname.slice(base.length);
    if (rel.indexOf('/') !== -1 || rel === '') return null;
    var key = '/' + rel;
    return Object.prototype.hasOwnProperty.call(PAGES, key) ? key : null;
  }

  function handles(url) {
    return !!pageKey(url);
  }

  function pageModule(key) {
    if (key === '/archive.html') return window.HJGalleryPage || null;
    if (key === '/resources.html') return window.HJResourcesPage || null;
    return null;
  }

  function ownDestroy(key) {
    var mod = pageModule(key);
    if (mod && mod.destroy) {
      try { mod.destroy(); } catch (err) { console.error('[ SOFTNAV ] destroy failed', err); }
    }
  }

  function setBodyClass(key) {
    var cfg = PAGES[key];
    if (!cfg) return;
    document.body.className = cfg.bodyClass;
    document.documentElement.setAttribute('data-page', cfg.page);
  }

  /* ------------------------------------------------------------------------
     页面私有 <style>：软导航不会合并 <head>，这里按需注入/移除。
     resources.html 的内联样式含 .wrap / html,body 等通用选择器，常驻会破坏
     archive 布局，所以只在进入该页时存在。
     ---------------------------------------------------------------------- */
  var injectedStyles = [];

  function clearInjectedStyles() {
    for (var i = 0; i < injectedStyles.length; i++) {
      var node = injectedStyles[i];
      if (node && node.parentNode) node.parentNode.removeChild(node);
    }
    injectedStyles = [];
    /* 首屏自带的内联样式（resources.html <style data-hj-page-style>）同样
       不能在别的页面继续生效，否则它的 .wrap / html,body 规则会污染布局。 */
    var own = document.head.querySelectorAll('style[data-hj-page-style]');
    for (var j = 0; j < own.length; j++) own[j].disabled = true;
  }


  function injectStyles(doc) {
    clearInjectedStyles();
    if (!doc || !doc.head) return;
    var styles = doc.head.querySelectorAll('style');
    for (var i = 0; i < styles.length; i++) {
      var node = document.createElement('style');
      node.setAttribute('data-hj-softnav-style', '');
      node.textContent = styles[i].textContent;
      document.head.appendChild(node);
      injectedStyles.push(node);
    }
  }

  var swup = new Swup({
    containers: ['#swup'],
    animationSelector: '#swup',
    cache: true,
    ignoreVisit: function (url, opts) {
      var el = opts && opts.el;
      if (el && el.closest && el.closest('[data-no-swup]')) return true;
      if (!pageKey(url)) return true;
      /* 同页（含纯锚点）跳转交给浏览器 / 页面自身，不重新拉取内容 */
      var abs;
      try { abs = new URL(url, location.href); } catch (err) { return true; }
      if (abs.pathname === location.pathname && abs.search === location.search) return true;
      return false;
    }
  });

  var currentKey = null;

  function mountPage(key, url) {
    var cfg = PAGES[key];
    var mod = pageModule(key);
    var ready;
    try {
      ready = mod && mod.mount ? mod.mount() : null;
    } catch (err) {
      console.error('[ SOFTNAV ] mount failed', err);
      return Promise.reject(err);
    }
    return Promise.resolve(ready).then(function () {
      document.dispatchEvent(new CustomEvent('hj:page:mounted', {
        detail: { page: cfg.page, url: url }
      }));
      if (window.HJ_I18N && window.HJ_I18N.apply) {
        try { window.HJ_I18N.apply(document); } catch (err) { /* i18n 失败不阻断页面 */ }
      }
      if (window.HJ_SITE_NAV && window.HJ_SITE_NAV.refresh) window.HJ_SITE_NAV.refresh();
      if (window.HJ_AMBIENCE && window.HJ_AMBIENCE.sync) window.HJ_AMBIENCE.sync();
    });
  }

  swup.hooks.before('content:replace', function (visit) {
    var toKey = pageKey(visit.to.url);
    if (!toKey) return;

    ownDestroy(currentKey);
    currentKey = null;

    setBodyClass(toKey);
    injectStyles(visit.to.document);
  });

  swup.hooks.on('page:view', function (visit) {
    var key = pageKey(visit.to.url);
    if (!key) return;
    currentKey = key;
    return mountPage(key, visit.to.url).catch(function (err) {
      console.error('[ SOFTNAV ] page init failed, falling back to full load', err);
      // 软导航初始化失败时整页加载目标页，避免空白/半初始化
      window.location.assign(visit.to.url);
    });
  });

  /* 首屏页面由各页脚本自挂载；这里记录 key 以便第一次软导航时正确释放。 */
  var initialKey = pageKey(location.href);
  if (initialKey) {
    currentKey = initialKey;
    setBodyClass(initialKey);
  }

  window.HJ_SOFTNAV = {
    swup: swup,
    handles: handles,
    pageKey: pageKey,
    current: function () { return currentKey; }
  };
})();
