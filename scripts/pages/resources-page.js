/* ==========================================================================
   resources-page.js — STUDIO / 资源库 页面生命周期
   --------------------------------------------------------------------------
   原 resources.html 内联脚本的抽取版本。供两种加载方式复用：
   1) 直接访问 resources.html：脚本自挂载；
   2) 站内软导航（#swup）进入：由 softnav.js 调用 mount()。
   只负责页面自身：复制提示、Tab 切换、Studio 模块的挂载/释放。
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJResourcesPage) return;

  var mounted = false;
  var token = 0;
  var root = null;
  var toast = null;
  var toastMsg = null;
  var toastTimer = 0;
  var doneTimers = [];
  var listeners = [];
  var studioModule = null;
  var spatialModule = null;

  function on(target, type, fn) {
    target.addEventListener(type, fn);
    listeners.push([target, type, fn]);
  }

  /* ------------------------------- toast --------------------------------- */

  function showToast(text) {
    if (!toast) return;
    if (text && toastMsg) toastMsg.textContent = text;
    toast.classList.add('is-on');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      if (toast) toast.classList.remove('is-on');
    }, 1800);
  }

  /* 去掉仅供页面定位的 id，再把标签换行，粘出来就是可读源码 */
  function serialize(svg) {
    var clone = svg.cloneNode(true);
    clone.removeAttribute('id');
    return clone.outerHTML.replace(/></g, '>\n<');
  }

  /* file:// 或旧浏览器下 clipboard 不可用时的手动兜底 */
  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-2000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  /* ------------------------------- tabs ---------------------------------- */

  function panels() {
    return {
      assets: root.querySelector('#panel-assets'),
      studio: root.querySelector('#panel-studio')
    };
  }

  function activate(name, focusTab) {
    var tabs = root.querySelectorAll('.rs-tab[data-panel]');
    var map = panels();
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i];
      var active = tab.getAttribute('data-panel') === name;
      tab.classList.toggle('is-on', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
      if (active && focusTab) tab.focus();
    }
    for (var key in map) {
      if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
      var panel = map[key];
      if (!panel) continue;
      var show = key === name;
      panel.hidden = !show;
      if (show) {
        panel.classList.remove('is-enter');
        void panel.offsetWidth;
        panel.classList.add('is-enter');
      }
    }
  }

  function revealStudio() {
    var section = root.querySelector('#studio');
    if (!section || !section.scrollIntoView) return;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }

  function setHash(name) {
    if (!window.history || !window.history.replaceState) return;
    var target = name === 'studio' ? '#studio' : window.location.pathname + window.location.search;
    var state = null;
    try {
      var current = window.history.state;
      /* 保留 Swup / 浏览器写入的 state，只同步 url，前进后退才不会错乱 */
      state = current && typeof current === 'object'
        ? Object.assign({}, current, { url: window.location.origin + target })
        : current;
    } catch (err) { state = null; }
    window.history.replaceState(state || null, '', target);
  }

  function onRootClick(event) {
    var tab = event.target && event.target.closest ? event.target.closest('.rs-tab[data-panel]') : null;
    if (tab && root.contains(tab)) {
      var name = tab.getAttribute('data-panel');
      activate(name, false);
      if (name === 'studio') revealStudio();
      setHash(name);
      return;
    }

    var btn = event.target && event.target.closest ? event.target.closest('.rs-copy[data-copy-svg]') : null;
    if (!btn || !root.contains(btn)) return;
    var svg = root.querySelector('#' + btn.getAttribute('data-copy-svg'));
    if (!svg) return;
    copyText(serialize(svg)).then(function (ok) {
      if (!ok) { showToast('复制失败 · 请手动选择源码'); return; }
      showToast('代码已复制');
      btn.classList.add('is-done');
      doneTimers.push(window.setTimeout(function () { btn.classList.remove('is-done'); }, 1600));
    });
  }

  /* ------------------------------- studio -------------------------------- */

  function mountStudio(t) {
    return import('scripts/studio/studio.js?v=610').then(function (mod) {
      studioModule = mod;
      if (t !== token || !mounted) return;
      if (mod && mod.mountStudio) mod.mountStudio();
    }).catch(function (err) {
      console.error('[ STUDIO ] module load failed', err);
    });
  }

  /* 空间图解是同页独立工作区：与海报引擎并行加载，不改变现有生成逻辑 */
  function mountSpatial(t) {
    return import('scripts/studio/spatial-ui.js?v=6.1a').then(function (mod) {
      spatialModule = mod;
      if (t !== token || !mounted) return;
      if (mod && mod.mountSpatialStudio) mod.mountSpatialStudio();
    }).catch(function (err) {
      console.error('[ SPATIAL ] module load failed', err);
    });
  }

  /* 模块已加载时同步释放，避免异步 import 在新页面挂载后才销毁新实例 */
  function unmountStudio() {
    if (studioModule && studioModule.unmountStudio) {
      try { studioModule.unmountStudio(); } catch (err) { /* 单个控件清理失败不阻断切换 */ }
    }
    if (spatialModule && spatialModule.unmountSpatialStudio) {
      try { spatialModule.unmountSpatialStudio(); } catch (err) { /* 单个控件清理失败不阻断切换 */ }
    }
  }

  /* ------------------------------- lifecycle ----------------------------- */

  function mount() {
    if (mounted) return Promise.resolve();
    var next = document.querySelector('#panel-studio');
    if (!next) return Promise.resolve();
    mounted = true;
    token += 1;
    var t = token;

    root = document.querySelector('.wrap') || document.body;
    toast = document.getElementById('rs-toast');
    toastMsg = document.getElementById('rs-toast-msg');
    toastTimer = 0;
    doneTimers = [];
    listeners = [];

    window.rsToast = showToast;
    on(root, 'click', onRootClick);

    if (window.location.hash === '#studio') {
      activate('studio', false);
      revealStudio();
    }

    return mountStudio(t).then(function () {
      if (t !== token || !mounted) return;
      return mountSpatial(t);
    });
  }

  function destroy() {
    if (!mounted) return;
    mounted = false;
    token += 1;

    window.clearTimeout(toastTimer);
    for (var i = 0; i < doneTimers.length; i++) window.clearTimeout(doneTimers[i]);
    doneTimers = [];
    for (var j = 0; j < listeners.length; j++) {
      listeners[j][0].removeEventListener(listeners[j][1], listeners[j][2]);
    }
    listeners = [];

    if (window.rsToast === showToast) window.rsToast = null;
    if (toast) toast.classList.remove('is-on');
    toast = null;
    toastMsg = null;
    root = null;

    unmountStudio();
  }

  window.HJResourcesPage = { mount: mount, destroy: destroy };

  function autoMount() {
    if (document.querySelector('#panel-studio')) mount();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoMount, { once: true });
  } else {
    autoMount();
  }
})();
