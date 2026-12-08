/* ==========================================================================
   HJ-POSTER · static-mode.js —— “历史静态，盲盒动态” 展板策略
   --------------------------------------------------------------------------
   1) 只有「今日盲盒」（#gacha-stage）保留展板自身的动态效果；
   2) 其余历史展板一律静态化：向同源 iframe 文档注入一层兜底 CSS，关闭所有
      CSS 动画 / 关键帧 / 过渡，并用 pointer-events:none + inert 关闭 JS 交互；
   3) 被静态化的展板卡片同时加上 .history-card / .hj-static，父级
      content-visibility:auto 让浏览器跳过屏外渲染；
   4) 只改样式与交互，不隐藏、不移除任何图层，PNG 导出因此不受影响。
   ========================================================================== */
(function () {
  'use strict';

  var STYLE_ID = 'hj-static-mode';
  var HOST_CLASS = 'hj-static';
  var HISTORY_CLASS = 'history-card';

  /* iframe 内部：关动画 / 关过渡 / 关交互，但绝不隐藏元素 */
  var STATIC_CSS = [
    '*,*::before,*::after{',
      'animation:none!important;',
      'animation-name:none!important;',
      'animation-play-state:paused!important;',
      'transition:none!important;',
      'transition-duration:0s!important;',
      'pointer-events:none!important;',
    '}',
    'html{scroll-behavior:auto!important}',
    'html,body{overscroll-behavior:none!important}'
  ].join('');

  /* 父页面：静态展板跳过屏外渲染，并兜底关掉卡片容器自身的动画 */
  var BASE_CSS = [
    '.' + HISTORY_CLASS + ',' +
    '.' + HOST_CLASS + '{content-visibility:auto;contain-intrinsic-size:300px 400px}',
    '.' + HISTORY_CLASS + ',' +
    '.' + HISTORY_CLASS + ' *{animation:none!important;animation-play-state:paused!important}',
    '.' + HOST_CLASS + ' iframe{will-change:auto!important}'
  ].join('\n');

  function injectBaseCss(doc) {
    if (!doc || doc.getElementById(STYLE_ID + '-base')) return;
    var s = doc.createElement('style');
    s.id = STYLE_ID + '-base';
    s.textContent = BASE_CSS;
    (doc.head || doc.documentElement).appendChild(s);
  }

  /* 只保留今日盲盒的动态；判断物理位置而不是日期，搬移卡片后依然准确 */
  function isDynamic(frame) {
    try {
      return !!(frame && frame.closest && frame.closest('#gacha-stage'));
    } catch (e) {
      return false;
    }
  }

  function hostOf(frame) {
    return frame.closest('.card, .day-thumb, .day-box, .frame') ||
      frame.closest('.shot') ||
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
    if (host) {
      host.classList.add(HOST_CLASS, HISTORY_CLASS);
      host.setAttribute('data-hj-static', '1');
    }
    return true;
  }

  function evaluate(frame) {
    if (isDynamic(frame)) {
      frame.removeAttribute('data-hj-static');
      var host = hostOf(frame);
      if (host) {
        host.classList.remove(HOST_CLASS, HISTORY_CLASS);
        host.removeAttribute('data-hj-static');
      }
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
    scan(document);
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    injectBaseCss(document);
    refresh();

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

    window.addEventListener('load', function () { refresh(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) scan(document);
    });
  }

  window.HJStatic = {
    isDynamic: isDynamic,
    refresh: refresh,
    scan: scan,
    dynamicDates: function () { return []; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
