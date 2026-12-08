/* ==========================================================================
   HJ-POSTER · static-mode.js —— “静态为主，动态为辅” 展板策略
   --------------------------------------------------------------------------
   1) 只有「今日盲盒」与最近 3 天的展板保留动态效果（扫描线 / 光晕 / 悬停等）；
   2) 其余历史展板一律静态化：向同源 iframe 文档注入一层兜底 CSS，关闭所有
      CSS 动画与过渡，并用 pointer-events:none + inert 关闭 JS 交互；
   3) 被静态化的展板容器加上 .hj-static（content-visibility:auto），让浏览器
      跳过屏外渲染，降低长档案页的内存与合成开销；
   4) 只改样式与交互，不隐藏、不移除任何图层，PNG 导出（html2canvas 克隆
      文档 + 读取 computedStyle）因此不受影响。
   ========================================================================== */
(function () {
  'use strict';

  var DYNAMIC_DAYS = 3; /* 最近 3 天 + 今日盲盒保持动态 */
  var STYLE_ID = 'hj-static-mode';
  var HOST_CLASS = 'hj-static';

  /* iframe 内部：关动画 / 关过渡 / 关交互，但绝不隐藏元素 */
  var STATIC_CSS = [
    '*,*::before,*::after{',
      'animation:none!important;',
      'animation-play-state:paused!important;',
      'transition:none!important;',
      'transition-duration:0s!important;',
      'pointer-events:none!important;',
    '}',
    'html{scroll-behavior:auto!important}',
    'html,body{overscroll-behavior:none!important}'
  ].join('');

  /* 父页面：静态展板跳过屏外渲染 */
  var BASE_CSS = [
    '.' + HOST_CLASS + '{content-visibility:auto;contain-intrinsic-size:auto 240px auto 430px}',
    '.' + HOST_CLASS + ' iframe{will-change:auto!important}'
  ].join('\n');

  function injectBaseCss(doc) {
    if (!doc || doc.getElementById(STYLE_ID + '-base')) return;
    var s = doc.createElement('style');
    s.id = STYLE_ID + '-base';
    s.textContent = BASE_CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }

  function pad(n) { return ('0' + n).slice(-2); }

  /* 把 archive/poster_20261208*.html、products/2026-12-08/poster.html 等
     路径还原成 YYYY-MM-DD；识别失败返回 ''（视为“未知”，保持动态）。 */
  function dateFromUrl(u) {
    if (!u) return '';
    var s = String(u);
    var m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (!m) m = /(?:poster|archive)[^0-9]*(\d{4})(\d{2})(\d{2})/i.exec(s);
    if (!m) return '';
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    return y + '-' + pad(mo) + '-' + pad(d);
  }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /* ---------- 最近 3 天：日历口径 + 归档最新 3 天 ----------
     只用“页面里出现过的日期”推导会有自指问题（详情页只有一张老海报，
     它自己就成了“最新”），所以口径取并集：
       a) 今天往前 3 个自然日（今日盲盒必定动态）；
       b) archive/manifest.json 里最新的 3 个归档日期（站点停更时兜底）。 */
  var dynamicDates = Object.create(null);
  var recentDates = Object.create(null);  /* a) 日历口径 */
  var archiveDates = Object.create(null); /* b) 归档口径 */
  var ARCHIVE_DAYS = DYNAMIC_DAYS;

  function dayKey(offset) {
    var d = new Date();
    d.setDate(d.getDate() + offset);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function buildRecent() {
    recentDates = Object.create(null);
    for (var i = 0; i < DYNAMIC_DAYS; i++) recentDates[dayKey(-i)] = 1;
  }

  function rebuildDynamic() {
    dynamicDates = Object.create(null);
    var k;
    for (k in recentDates) dynamicDates[k] = 1;
    for (k in archiveDates) dynamicDates[k] = 1;
  }

  /* 抓一次归档清单：成功后只保留最新 3 个日期 */
  function loadArchiveDates() {
    if (typeof fetch !== 'function') return;
    fetch('archive/manifest.json', { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (doc) {
        var entries = (doc && doc.entries) || [];
        if (!entries.length) return;
        var set = Object.create(null);
        entries.forEach(function (e) {
          var d = String((e && e.date) || '').slice(0, 10) ||
            dateFromUrl(e && (e.path || e.file));
          if (d) set[d] = 1;
        });
        archiveDates = Object.create(null);
        Object.keys(set).sort().reverse().slice(0, ARCHIVE_DAYS)
          .forEach(function (d) { archiveDates[d] = 1; });
        rebuildDynamic();
        scan(document);
      })
      .catch(function () { /* 离线 / 404：保持日历口径 */ });
  }

  function isDynamic(date) {
    if (!date) return true;            /* 日期不明 → 不冒险静态化 */
    return !!dynamicDates[date];
  }

  function hostOf(frame) {
    return frame.closest('.shot, .day-shot, .month-thumb-shot, .frame') ||
      frame.parentElement;
  }

  function applyStatic(frame) {
    var doc = null;
    try { doc = frame.contentDocument; } catch (e) { doc = null; }
    if (!doc) return false;

    try {
      if (!doc.getElementById(STYLE_ID)) {
        var s = doc.createElement('style');
        s.id = STYLE_ID;
        s.textContent = STATIC_CSS;
        (doc.head || doc.documentElement).appendChild(s);
      }
      if (doc.body) doc.body.setAttribute('inert', '');
      var media = doc.querySelectorAll('audio,video');
      for (var i = 0; i < media.length; i++) {
        try { media[i].pause(); media[i].autoplay = false; media[i].removeAttribute('autoplay'); } catch (e) {}
      }
    } catch (e) { return false; }

    frame.setAttribute('data-hj-static', '1');
    frame.setAttribute('tabindex', '-1');
    var host = hostOf(frame);
    if (host) host.classList.add(HOST_CLASS);
    return true;
  }

  function evaluate(frame) {
    var date = dateFromUrl(frame.getAttribute('src') || '');
    if (isDynamic(date)) {
      frame.removeAttribute('data-hj-static');
      var host = hostOf(frame);
      if (host) host.classList.remove(HOST_CLASS);
      return;
    }
    applyStatic(frame);
  }

  function bind(frame) {
    if (frame.__hjBound) {
      evaluate(frame);
      return;
    }
    frame.__hjBound = true;
    frame.addEventListener('load', function () { evaluate(frame); });
    /* 已经在文档里的 iframe：load 可能已触发 */
    try {
      var d = frame.contentDocument;
      if (d && d.readyState === 'complete') evaluate(frame);
    } catch (e) { /* 跨域忽略 */ }
  }

  function scan(root) {
    var scope = root || document;
    var frames = scope.querySelectorAll ? scope.querySelectorAll('iframe') : [];
    for (var i = 0; i < frames.length; i++) bind(frames[i]);
    if (scope.tagName === 'IFRAME') bind(scope);
  }

  function refresh() {
    buildRecent();
    rebuildDynamic();
    scan(document);
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    injectBaseCss(document);
    refresh();
    loadArchiveDates();

    /* 画廊的缩略图 iframe 是懒挂载的（data-src → src），
       用属性观察兜住所有挂载路径，避免逐个调用点改写。 */
    if (window.MutationObserver) {
      var mo = new MutationObserver(function (list) {
        var need = false;
        for (var i = 0; i < list.length; i++) {
          var t = list[i].target;
          if (t && t.tagName === 'IFRAME' && (list[i].attributeName === 'src' || list[i].attributeName === 'data-src')) {
            bind(t);
          } else if (list[i].addedNodes && list[i].addedNodes.length) {
            for (var k = 0; k < list[i].addedNodes.length; k++) {
              if (list[i].addedNodes[k].nodeType === 1) need = true;
            }
          }
        }
        if (need) scan(document);
      });
      mo.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['src', 'data-src']
      });
    }

    /* 卡片排序 / 盲盒迁移之后，最近 3 天可能变化 */
    window.addEventListener('load', function () { refresh(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) scan(document);
    });
  }

  window.HJStatic = {
    isDynamic: isDynamic,
    dateFromUrl: dateFromUrl,
    refresh: refresh,
    scan: scan,
    dynamicDates: function () { return Object.keys(dynamicDates); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
