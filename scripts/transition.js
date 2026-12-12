/* ==================================================================
   transition.js —— 全站 <a> 点击淡出转场（原生 JS，无依赖）
   逻辑：拦截同源链接 → body 淡出 → 200ms 后真实跳转
   ================================================================== */
(function () {
  'use strict';

  if (window.__hjTransition) return;
  window.__hjTransition = true;

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function leave() { document.body.classList.add('page-leaving'); }

  document.addEventListener('click', function (e) {
    /* iframe 文档内的站内链接由宿主 page-shell 统一接管 */
    if (window.HJ_EMBED) return;
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;

    var href = a.getAttribute('href') || '';
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) return;
    if (a.target === '_blank' || a.hasAttribute('download')) return;

    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    // 纯锚点跳转不做淡出
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
    // 软导航页面交给 Swup（保持音频连续），这里不再淡出抢跳转
    if (window.HJ_SOFTNAV && window.HJ_SOFTNAV.handles(url.href)) return;
    if (a.hasAttribute('data-no-swup')) return;

    e.preventDefault();
    if (reduced) { location.href = url.href; return; }

    leave();
    setTimeout(function () { location.href = url.href; }, 200);
  }, true);

  // 从缓存返回（bfcache）时恢复可见
  window.addEventListener('pageshow', function (ev) {
    if (ev.persisted) document.body.classList.remove('page-leaving');
  });
})();
