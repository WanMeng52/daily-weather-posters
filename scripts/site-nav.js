/* ==========================================================================
   SITE NAV · 当前页高亮
   ABOUT 入口已并入 projects.html 底部，导航负责 POSTERS / LAB / PROJECTS /
   ARCHIVE / STUDIO 五个入口的当前页标记。
   ========================================================================== */
(function () {
  'use strict';

  function currentFile() {
    var path = window.location.pathname || '/';
    var file = path.split('/').pop().toLowerCase();
    return file || 'index.html';
  }

  function currentPage(file) {
    if (file === 'index.html') return 'posters';
    if (file === 'particle-lab.html') return 'lab';
    if (file === 'project.html') return 'projects';
    if (file === 'projects.html') return 'projects';
    if (file === 'archive.html' || file === 'detail.html') return 'archive';
    if (file === 'resources.html') return 'resources';
    return 'lab';
  }

  function markActive() {
    var page = currentPage(currentFile());
    var links = document.querySelectorAll('.site-nav__link[data-nav]');
    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var active = link.getAttribute('data-nav') === page;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function boot() {
    markActive();
    document.addEventListener('hj:page:mounted', markActive);
  }

  /* 软导航只替换 #swup，站点导航常驻，需要手动刷新高亮 */
  window.HJ_SITE_NAV = { refresh: markActive };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
