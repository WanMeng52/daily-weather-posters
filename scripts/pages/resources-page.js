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
  var modelModule = null;
  var STUDIO_VERSION = '617';
  var loadErrors = { studio: null, spatial: null, model: null };
  var pendingSpatial = false;
  var pendingModel = false;
  var modelActive = false;
  var modelReturnMode = 'poster';

  /* 动态 import 的说明符必须是可解析的 URL：裸路径（如 'scripts/a.js'）
     在浏览器里会抛 Failed to resolve module specifier，导致挂载静默失败。 */
  function moduleUrl(path) {
    try {
      return new URL(path, document.baseURI).href;
    } catch (err) {
      return path;
    }
  }

  function versioned(path) {
    return moduleUrl(path) + '?v=' + STUDIO_VERSION;
  }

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

    var retry = event.target && event.target.closest ? event.target.closest('[data-studio-retry]') : null;
    if (retry && root.contains(retry)) {
      var pending = [];
      if (!studioModule) pending.push(mountStudio(token));
      if (!spatialModule) pending.push(mountSpatial(token));
      if (loadErrors.model && !modelModule) {
        pendingModel = true;
        pending.push(mountModel(token));
      }
      if (!pending.length) showToast('工作区已就绪 · 如仍无响应请刷新页面');
      return;
    }

    var modelEntry = event.target && event.target.closest ? event.target.closest('[data-model-entry]') : null;
    if (modelEntry && root.contains(modelEntry)) {
      enterModel();
      return;
    }

    var modeBtn = event.target && event.target.closest ? event.target.closest('[data-workspace-mode]') : null;
    if (modeBtn && root.contains(modeBtn)) {
      pendingModel = false;
      var wanted = modeBtn.getAttribute('data-workspace-mode');
      if (wanted === 'spatial' && loadErrors.spatial) {
        showLoadError('spatial', loadErrors.spatial);
        return;
      }
      if (wanted === 'spatial' && !spatialModule) {
        pendingSpatial = true;
        showToast('空间图解加载中…');
        return;
      }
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

  function loadErrorBox() {
    var panel = document.querySelector('#panel-studio');
    if (!panel) return null;
    var box = panel.querySelector('#studio-load-error');
    if (box) return box;
    var chrome = panel.querySelector('.studio-chrome');
    if (!chrome || !chrome.parentNode) return null;
    box = document.createElement('div');
    box.id = 'studio-load-error';
    box.className = 'studio-load-error';
    box.setAttribute('role', 'alert');
    box.hidden = true;
    box.innerHTML =
      '<strong>Studio 工作区加载失败</strong>' +
      '<p data-load-error-text></p>' +
      '<div class="studio-load-error__actions">' +
      '<button type="button" data-studio-retry>重新加载工作区</button>' +
      '</div>';
    chrome.parentNode.insertBefore(box, chrome);
    return box;
  }

  function showLoadError(kind, err) {
    loadErrors[kind] = err || new Error('模块加载失败');
    var box = loadErrorBox();
    var label = kind === 'model' ? '空间建模' : kind === 'spatial' ? '空间图解' : '视觉海报';
    var detail = '';
    try {
      detail = err && (err.message || String(err));
    } catch (ignore) {
      detail = '';
    }
    if (!box) {
      showToast(label + '加载失败');
      return;
    }
    box.querySelector('[data-load-error-text]').textContent =
      label + '模块未能加载' + (detail ? '（' + detail + '）' : '') +
      '。其他工作区不受影响；可点击下方按钮重试，或刷新页面。';
    box.hidden = false;
    showToast(label + '加载失败 · 请重试');
  }

  function clearLoadError(kind) {
    loadErrors[kind] = null;
    var box = document.querySelector('#panel-studio #studio-load-error');
    if (box) box.hidden = true;
  }

  function mountStudio(t) {
    /* 与页面上的 module 标签共用同一绝对地址，命中同一份模块实例，避免重复初始化 */
    return import(versioned('scripts/studio/studio.js')).then(function (mod) {
      studioModule = mod;
      if (t !== token || !mounted) return;
      clearLoadError('studio');
      if (!modelActive && mod && mod.mountStudio) mod.mountStudio();
    }).catch(function (err) {
      console.error('[ STUDIO ] module load failed', err);
      if (t !== token || !mounted) return;
      showLoadError('studio', err);
    });
  }

  /* 空间图解是同页独立工作区：与海报引擎并行加载，不改变现有生成逻辑 */
  function mountSpatial(t) {
    return import(versioned('scripts/studio/spatial-ui.js')).then(function (mod) {
      spatialModule = mod;
      if (t !== token || !mounted) return;
      clearLoadError('spatial');
      if (!modelActive && mod && mod.mountSpatialStudio) mod.mountSpatialStudio();
      if (pendingSpatial) {
        pendingSpatial = false;
        if (!modelActive) {
          var btn = document.querySelector('#panel-studio [data-workspace-mode="spatial"]');
          if (btn) btn.click();
        }
      }
    }).catch(function (err) {
      console.error('[ SPATIAL ] module load failed', err);
      pendingSpatial = false;
      if (t !== token || !mounted) return;
      showLoadError('spatial', err);
    });
  }

  /* ------------------------------ 空间建模 ------------------------------ */

  function mountModel(t) {
    return import(versioned('scripts/studio/spatial-studio.js')).then(function (mod) {
      modelModule = mod;
      if (t !== token || !mounted) return;
      clearLoadError('model');
      if (pendingModel && !modelActive) {
        pendingModel = false;
        activateModel();
      }
    }).catch(function (err) {
      console.error('[ SPATIAL STUDIO ] module load failed', err);
      pendingModel = false;
      if (t !== token || !mounted) return;
      showLoadError('model', err);
    });
  }

  function enterModel() {
    if (modelActive) return;
    if (loadErrors.model) {
      showLoadError('model', loadErrors.model);
      return;
    }
    if (!modelModule) {
      pendingModel = true;
      showToast('空间建模引擎加载中…');
      mountModel(token);
      return;
    }
    activateModel();
  }

  function resumeBaseWorkspaces(target) {
    var t = token;
    var first = studioModule ? Promise.resolve() : mountStudio(t);
    var second = spatialModule ? Promise.resolve() : mountSpatial(t);
    Promise.all([first, second]).then(function () {
      if (!mounted || modelActive || t !== token) return;
      var section = document.querySelector('#studio');
      var btn = section ? section.querySelector('[data-workspace-mode="' + target + '"]') : null;
      if (btn) btn.click();
    });
  }

  function activateModel() {
    if (!modelModule || modelActive || !mounted) return;
    var section = document.querySelector('#studio');
    if (!section) return;
    var previous = section.getAttribute('data-studio-mode');
    modelReturnMode = previous === 'spatial' ? 'spatial' : 'poster';
    modelActive = true;
    pendingModel = false;
    unmountStudio();
    section.setAttribute('data-studio-mode', 'model');
    var modes = section.querySelectorAll('[data-workspace-mode]');
    for (var i = 0; i < modes.length; i++) {
      modes[i].classList.remove('is-active');
      modes[i].setAttribute('aria-pressed', 'false');
    }
    var entry = section.querySelector('[data-model-entry]');
    if (entry) {
      entry.classList.add('is-active');
      entry.setAttribute('aria-pressed', 'true');
    }
    var posters = section.querySelectorAll('[data-studio-art="poster"]');
    for (var j = 0; j < posters.length; j++) posters[j].hidden = true;
    var spatialRoot = section.querySelector('[data-spatial-root]');
    if (spatialRoot) spatialRoot.hidden = true;
    try {
      modelModule.mountSpatialModel({ onExit: exitModel });
    } catch (err) {
      console.error('[ SPATIAL STUDIO ] mount failed', err);
      modelActive = false;
      modelModule = null;
      var failedSection = document.querySelector('#studio');
      if (failedSection) {
        failedSection.setAttribute('data-studio-mode', modelReturnMode);
        if (entry) {
          entry.classList.remove('is-active');
          entry.setAttribute('aria-pressed', 'false');
        }
      }
      resumeBaseWorkspaces(modelReturnMode);
      showLoadError('model', err);
    }
  }

  function exitModel() {
    if (!modelActive) return;
    var target = modelReturnMode === 'spatial' ? 'spatial' : 'poster';
    try {
      if (modelModule && modelModule.unmountSpatialModel) modelModule.unmountSpatialModel();
    } catch (err) { /* 模型资源清理失败不阻断返回 */ }
    modelActive = false;
    pendingModel = false;
    var section = document.querySelector('#studio');
    if (section) {
      section.setAttribute('data-studio-mode', target);
      var entry = section.querySelector('[data-model-entry]');
      if (entry) {
        entry.classList.remove('is-active');
        entry.setAttribute('aria-pressed', 'false');
      }
      var posters = section.querySelectorAll('[data-studio-art="poster"]');
      for (var i = 0; i < posters.length; i++) posters[i].hidden = target === 'spatial';
      var spatialRoot = section.querySelector('[data-spatial-root]');
      if (spatialRoot) spatialRoot.hidden = target !== 'spatial';
    }
    resumeBaseWorkspaces(target);
    showToast('已退出空间建模 · GPU 与事件资源已释放');
  }

  function unmountModel() {
    if (modelModule && modelModule.unmountSpatialModel) {
      try { modelModule.unmountSpatialModel(); } catch (err) { /* 单个控件清理失败不阻断切换 */ }
    }
    modelActive = false;
    pendingModel = false;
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
    loadErrors.studio = null;
    loadErrors.spatial = null;
    loadErrors.model = null;
    pendingSpatial = false;
    pendingModel = false;
    modelActive = false;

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

    unmountModel();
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
