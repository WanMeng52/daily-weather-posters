/* ==========================================================================
   SITE NAV v8813 · 全站唯一导航（渲染 + 当前页高亮 + 今日海报入口）
   - 根页面仅保留 <nav class="site-nav" data-site-nav></nav> 占位，
     这里统一渲染与 index.html 封面顶栏一致的 HJ.FORM / 粒子实验室 /
     作品集 / 归档 / 工作室 / NEW 今日海报。
   - 所有链接按「脚本根 URL → 当前页面目录」计算相对路径：根页面为
     particle-lab.html，archive/ 为 ../particle-lab.html，products/ 为 ../../…；
     直接在 /daily-weather-posters/ 子路径或 localhost 下也可用。
   - 今日海报优先 products/2026-12-22/poster.html，其次归档旧海报，最后归档页。
   - 旧页面（如 about.html）若仍带静态 .site-nav，则不重建，只刷新高亮。
   ========================================================================== */
(function () {
  'use strict';

  var TODAY_HREF = 'products/2026-12-22/poster.html';
  var TODAY_LABEL_ZH = '今日海报';
  var TODAY_LABEL_EN = 'TODAY';

  var SPEC = [
    { key: 'lab', file: 'particle-lab.html', label: '粒子实验室', en: 'PARTICLE LAB' },
    { key: 'projects', file: 'projects.html', label: '作品集', en: 'PROJECTS' },
    { key: 'archive', file: 'archive.html', label: '归档', en: 'ARCHIVE' },
    { key: 'resources', file: 'resources.html', label: '工作室', en: 'STUDIO' }
  ];

  /* 脚本自身所在目录的上一级 = 站点根（兼容 /daily-weather-posters/ 子路径） */
  var ROOT_URL = (function () {
    try {
      var s = document.currentScript || document.querySelector('script[src*="site-nav.js"]');
      return new URL('../', s.src);
    } catch (e) {
      return new URL('../', window.location.href);
    }
  })();

  /* 根相对文件 → 当前页面目录下的相对链接 */
  function rel(href) {
    try {
      var target = new URL(href, ROOT_URL);
      if (target.origin !== window.location.origin) return href;
      var from = window.location.pathname.split('/');
      from.pop();
      var to = target.pathname.split('/');
      var file = to.pop() || '';
      var k = 0;
      while (k < from.length && k < to.length && from[k] === to[k]) k++;
      var up = '';
      for (var i = from.length; i > k; i--) up += '../';
      var out = up + to.slice(k).concat(file).join('/');
      if (!out) out = './';
      return out + target.search + target.hash;
    } catch (e) {
      return href;
    }
  }

  function currentPage() {
    var path = (window.location.pathname || '/').toLowerCase();
    var file = path.split('/').pop() || 'index.html';
    if (file === 'index.html' || file === 'index.htm' || file === '') return 'home';
    if (file === 'particle-lab.html' || file === 'christmas.html' || file === 'timber-pavilion.html') return 'lab';
    if (file === 'project.html' || file === 'projects.html') return 'projects';
    if (file === 'archive.html' || file === 'detail.html') return 'archive';
    if (file === 'resources.html') return 'resources';
    if (/^poster(-\d+)?\.html$/.test(file) && /\/products\//.test(path)) return 'today';
    if (/^poster_\d{8}/.test(file) || /\/archive\//.test(path)) return 'archive';
    return '';
  }

  function currentLang() {
    try {
      if (window.HJ_I18N && window.HJ_I18N.lang) return String(window.HJ_I18N.lang);
    } catch (e) {}
    return String(document.documentElement.lang || 'zh');
  }

  function isEN() {
    return currentLang().toLowerCase().indexOf('en') === 0;
  }

  function updateTodayLabel(root) {
    var nodes = (root || document).querySelectorAll('[data-nav-today]');
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = isEN() ? TODAY_LABEL_EN : TODAY_LABEL_ZH;
    }
  }

  var MARK = '<span class="site-nav__mark" aria-hidden="true"><svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M12 7H18V20H30V7H36V31L26 41H21V35H24L30 29V26H18V41H12Z" fill="currentColor"/></svg></span>';

  function brandHTML() {
    return '<a class="site-nav__brand" href="' + rel('index.html') + '" aria-label="HJ.FORM 首页 / Home" translate="no">'
      + MARK
      + '<span class="site-nav__brand-txt">HJ<span>.</span>FORM</span>'
      + '<span class="site-nav__brand-sub">COMPUTATIONAL ART</span>'
      + '</a>';
  }

  function linksHTML() {
    var h = '<div class="site-nav__links">';
    for (var i = 0; i < SPEC.length; i++) {
      var s = SPEC[i];
      h += '<a class="site-nav__link" data-nav="' + s.key + '" href="' + rel(s.file) + '">'
        + '<span class="site-nav__en" data-i18n="' + (s.key === 'lab' ? 'nav_lab' : s.key === 'projects' ? 'nav_projects' : s.key === 'archive' ? 'nav_archive' : 'nav_studio') + '">' + s.label + '</span>'
        + '</a>';
    }
    h += '<a class="site-nav__link site-nav__link--today" data-nav="today" href="' + rel(TODAY_HREF) + '">'
      + '<span class="site-nav__new" aria-hidden="true">NEW</span>'
      + '<span class="site-nav__en" data-nav-today>' + (isEN() ? TODAY_LABEL_EN : TODAY_LABEL_ZH) + '</span>'
      + '</a>';
    return h + '</div>';
  }

  function renderInto(nav) {
    if (!nav || nav.getAttribute('data-nav-ready') === '1') return;
    nav.innerHTML = brandHTML() + linksHTML();
    nav.setAttribute('data-nav-ready', '1');
    if (!nav.getAttribute('aria-label')) nav.setAttribute('aria-label', '全站导航 / Site navigation');
    /* 重新渲染后让 i18n 立即翻译；无 i18n 时仅英文页做最小兜底 */
    try {
      if (window.HJ_I18N && typeof window.HJ_I18N.apply === 'function') window.HJ_I18N.apply(nav);
      else if (isEN()) {
        var sp = SPEC;
        for (var i = 0; i < sp.length; i++) {
          var el = nav.querySelector('.site-nav__link[data-nav="' + sp[i].key + '"] [data-i18n]');
          if (el) el.textContent = sp[i].en;
        }
      }
    } catch (e) {}
    updateTodayLabel(nav);
  }

  function markActive(root) {
    var page = currentPage();
    var scope = root || document;
    var links = scope.querySelectorAll('.site-nav__link[data-nav]');
    for (var i = 0; i < links.length; i++) {
      var active = links[i].getAttribute('data-nav') === page;
      links[i].classList.toggle('is-active', active);
      if (active) links[i].setAttribute('aria-current', 'page');
      else links[i].removeAttribute('aria-current');
    }
    var brands = scope.querySelectorAll('.site-nav__brand');
    for (var b = 0; b < brands.length; b++) {
      /* 仅首页（含封面）高亮品牌主页；今日海报由「今日海报」链接负责 */
      var home = page === 'home';
      brands[b].classList.toggle('is-active', home);
      if (home) brands[b].setAttribute('aria-current', 'page');
      else brands[b].removeAttribute('aria-current');
    }
  }

  function ensureCanonical() {
    if (!document.body) return;
    document.body.classList.add('has-site-nav');

    var hosts = document.querySelectorAll('nav.site-nav[data-site-nav]');
    for (var i = 0; i < hosts.length; i++) {
      renderInto(hosts[i]);
      markActive(hosts[i]);
    }
    if (hosts.length) return;

    /* 兼容旧页面：保留已有静态导航，仅刷新高亮 */
    var legacy = document.querySelector('nav.site-nav');
    if (legacy) { markActive(legacy); return; }

    /* 兜底：页面没有任何导航占位时，自动在 body 顶部创建唯一导航 */
    var nav = document.createElement('nav');
    nav.className = 'site-nav';
    nav.setAttribute('data-site-nav', '');
    nav.setAttribute('aria-label', '全站导航 / Site navigation');
    document.body.insertBefore(nav, document.body.firstChild);
    renderInto(nav);
    markActive(nav);
  }

  /* 今日海报路径回退（仅一次顺序探测，失败绝不循环重试）：优先今日产品页，
     产物缺失才落到旧归档海报 / 归档页；当前已是可用链接时保持不变。 */
  function resolveToday() {
    try {
      if (!/^https?:$/.test(window.location.protocol) || typeof window.fetch !== 'function') return;
      var candidates = [TODAY_HREF, 'archive/poster_20261222.html', 'archive.html'];
      var idx = 0;
      function tryNext() {
        if (idx >= candidates.length) return;
        var cand = candidates[idx++];
        var href = rel(cand);
        window.fetch(href, { method: 'HEAD', cache: 'no-store' }).then(function (res) {
          if (res && res.ok) {
            var nodes = document.querySelectorAll('.site-nav__link[data-nav="today"]');
            for (var i = 0; i < nodes.length; i++) {
              nodes[i].setAttribute('href', href);
              nodes[i].setAttribute('data-today-fallback', cand);
            }
          } else {
            tryNext();
          }
        }).catch(function () { tryNext(); });
      }
      tryNext();
    } catch (e) {}
  }

  function boot() {
    ensureCanonical();
    updateTodayLabel(document);
    resolveToday();
    if (!boot._bound) {
      boot._bound = true;
      document.addEventListener('hj:page:mounted', function () { ensureCanonical(); updateTodayLabel(document); });
      window.addEventListener('hj:langchange', function () { updateTodayLabel(document); });
    }
  }

  /* 软导航只替换 #swup，站点导航常驻，需要手动刷新高亮 */
  window.HJ_SITE_NAV = {
    refresh: function () { ensureCanonical(); updateTodayLabel(document); },
    rel: rel,
    todayHref: TODAY_HREF
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
