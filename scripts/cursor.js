/* ==========================================================================
   HJ-POSTER · cursor.js —— CYBER CROSSHAIR / 全局赛博准星光标
   1) 仅在桌面精确指针环境（hover:hover + pointer:fine）启用，触屏保持系统行为
   2) 用 rAF 合并 mousemove，只写 transform，避免布局抖动
   3) 鼠标悬停可点击元素时给宿主加 is-hot，由 CSS 放大 1.5 倍并换主题荧光色
   4) 空 div 由 JS 注入，纯装饰：pointer-events:none，不进入无障碍树
   ========================================================================== */
(function () {
  'use strict';

  var HOVERABLE = [
    'a[href]',
    'button',
    '[role="button"]',
    'input',
    'select',
    'textarea',
    'label',
    'summary',
    'details',
    '[data-cursor-hot]'
  ].join(',');

  if (!window.matchMedia) return;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  if (!finePointer.matches) return;

  var root = document.documentElement;
  var host = null;
  var dot = null;
  var x = 0;
  var y = 0;
  var seen = false;
  var queued = false;
  var hot = false;

  function mount() {
    if (host) return;
    if (!document.body) return;

    host = document.createElement('div');
    host.className = 'hj-cursor';
    host.setAttribute('aria-hidden', 'true');

    var ring = document.createElement('span');
    ring.className = 'hj-cursor__ring';

    dot = document.createElement('span');
    dot.className = 'hj-cursor__dot';

    host.appendChild(ring);
    host.appendChild(dot);
    document.body.appendChild(host);

    /* 光标挂载成功后才废弃原生指针，避免脚本失败时“没有鼠标” */
    root.classList.add('hj-cursor-on');
  }

  function paint() {
    queued = false;
    if (!host) return;
    host.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  }

  function schedule() {
    if (queued) return;
    queued = true;
    if (window.requestAnimationFrame) window.requestAnimationFrame(paint);
    else window.setTimeout(paint, 16);
  }

  function setHot(next) {
    if (next === hot) return;
    hot = next;
    if (host) host.classList.toggle('is-hot', next);
  }

  function isHoverable(target) {
    if (!target || typeof target.closest !== 'function') return false;
    try {
      return !!target.closest(HOVERABLE);
    } catch (e) {
      return false;
    }
  }

  function onMove(event) {
    if (event.pointerType === 'touch') return;
    mount();
    if (!host) return;

    x = event.clientX;
    y = event.clientY;

    if (!seen) {
      seen = true;
      host.classList.add('is-on');
    }

    schedule();
    setHot(isHoverable(event.target));
  }

  function hide() {
    seen = false;
    if (host) {
      host.classList.remove('is-on', 'is-hot', 'is-down');
    }
    hot = false;
  }

  function onDown() {
    if (host) host.classList.add('is-down');
  }

  function onUp() {
    if (host) host.classList.remove('is-down');
  }

  document.addEventListener('mousemove', onMove, { passive: true });
  document.addEventListener('mousedown', onDown, true);
  document.addEventListener('mouseup', onUp, true);
  document.addEventListener('mouseleave', hide);
  root.addEventListener('mouseleave', hide);
  window.addEventListener('blur', hide);

  /* 鼠标移出窗口再回来时，位置可能有偏差，下一帧直接重绘 */
  window.addEventListener('focus', function () {
    if (seen) schedule();
  });
})();
