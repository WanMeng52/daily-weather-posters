/* ==========================================================================
   SITE NAV · 当前页高亮 / ABOUT 跳转
   只做 URL 判断与导航交互，不改变页面渲染逻辑
   ========================================================================== */
(function () {
  'use strict';

  function currentFile() {
    var path = window.location.pathname || '/';
    var file = path.split('/').pop().toLowerCase();
    return file || 'index.html';
  }

  function currentPage(file) {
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

  function openAbout() {
    var modal = document.getElementById('about-modal');
    if (!modal) return false;
    modal.hidden = false;
    var close = document.getElementById('about-close');
    if (close) {
      try { close.focus({ preventScroll: true }); } catch (e) { close.focus(); }
    }
    return true;
  }

  function wireAbout() {
    var about = document.querySelector('.site-nav__link[data-nav="about"]');
    if (!about) return;

    about.addEventListener('click', function (event) {
      if (!openAbout()) return;
      event.preventDefault();
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    });

    /* 从子页面点击 ABOUT 会跳到 index.html#about，首页直接展开弹窗 */
    if (window.location.hash === '#about' && openAbout()) {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    }
  }

  function boot() {
    markActive();
    wireAbout();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
