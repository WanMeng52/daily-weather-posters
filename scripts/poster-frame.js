/* ==========================================================================
   HJ-POSTER · POSTER FRAME (V4.2.1)
   --------------------------------------------------------------------------
   Every archived poster is designed on a fixed 560 × 995.56 logical canvas
   and reflows internally with container-query units. Shrinking its <iframe>
   therefore breaks the artwork. This module keeps the iframe at the real
   canvas size and scales it with a transform instead.

   It also isolates the embedded work: live weather HUD, sponsor links and
   scrollbars are hidden inside the frame only — archive files stay untouched.

   Depends on: scripts/gallery-core.js (CANVAS + fitScale)
   Exposes:    window.HJPosterFrame
   ========================================================================== */

(function () {
  'use strict';

  var CORE = window.HJGallery;
  if (!CORE) return;

  var CANVAS = CORE.CANVAS;

  /* Never shown inside an embedded poster: live HUD clock, ambient gradient,
     poster-page navigation and the sponsor button. */
  var EMBED_CSS = [
    'html,body{margin:0;background:#07080A!important;overflow:hidden!important;}',
    'html::-webkit-scrollbar,body::-webkit-scrollbar{width:0!important;height:0!important;display:none!important;}',
    '#hud,#bg-environment,.pnav,.pnav-back,a.sp{display:none!important;}',
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;}}'
  ].join('');

  var containers = new Set();
  var observer = typeof ResizeObserver === 'function'
    ? new ResizeObserver(function (records) {
      records.forEach(function (record) { fit(record.target); });
    })
    : null;

  function inject(iframe) {
    var doc = null;
    try { doc = iframe.contentDocument; } catch (e) { doc = null; }
    if (!doc || !doc.documentElement || doc.getElementById('hj-embed')) return;
    var style = doc.createElement('style');
    style.id = 'hj-embed';
    style.textContent = EMBED_CSS;
    (doc.head || doc.documentElement).appendChild(style);
    if (doc.body) doc.body.style.overflow = 'hidden';
  }

  /** Keep the iframe at the design canvas size; inject the isolation layer. */
  function attach(iframe) {
    if (!iframe || iframe.getAttribute('data-hj-frame') === '1') return iframe;
    iframe.setAttribute('data-hj-frame', '1');
    iframe.style.width = CANVAS.width + 'px';
    iframe.style.height = CANVAS.height + 'px';
    iframe.style.transformOrigin = '0 0';
    iframe.addEventListener('load', function () { inject(iframe); });
    try {
      if (iframe.contentDocument && iframe.contentDocument.readyState !== 'loading') inject(iframe);
    } catch (e) { /* cross-origin frame: nothing to isolate */ }
    return iframe;
  }

  /** Contain-fit the poster inside its container box, centred. */
  function fit(container) {
    if (!container) return;
    var iframe = container.querySelector('iframe');
    if (!iframe || iframe.getAttribute('data-hj-frame') !== '1') return;
    var availW = container.clientWidth;
    var availH = container.clientHeight;
    var scale = CORE.fitScale(availW, availH);
    if (!scale) return;
    var w = CANVAS.width * scale;
    var h = CANVAS.height * scale;
    iframe.style.transform = 'translate(' + ((availW - w) / 2).toFixed(2) + 'px,' +
      ((availH - h) / 2).toFixed(2) + 'px) scale(' + scale + ')';
  }

  function watch(container) {
    if (!container) return;
    attach(container.querySelector('iframe'));
    containers.add(container);
    if (observer) observer.observe(container);
    fit(container);
  }

  function unwatch(container) {
    if (!container) return;
    containers.delete(container);
    if (observer) observer.unobserve(container);
  }

  /** Drop every subscription this page registered. Called when a page shell
      tears down, so detached galleries are not kept alive by the container
      set (lab previews are mounted outside the wall and never unwatch). */
  function reset() {
    if (observer) containers.forEach(function (container) { observer.unobserve(container); });
    containers.clear();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', function () {
      containers.forEach(fit);
    }, { passive: true });
    window.addEventListener('orientationchange', function () {
      containers.forEach(fit);
    }, { passive: true });
  }

  window.HJPosterFrame = {
    CANVAS: CANVAS,
    attach: attach,
    fit: fit,
    watch: watch,
    unwatch: unwatch,
    reset: reset
  };
})();
