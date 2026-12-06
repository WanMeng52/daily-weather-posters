/* SCROLL FX · Vanilla JS，无依赖，rAF 节流 */
(function () {
  'use strict';
  var html = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. 视差网格 ---------- */
  var grid = document.getElementById('scroll-grid');
  if (!grid) {
    grid = document.createElement('div');
    grid.id = 'scroll-grid';
    grid.setAttribute('aria-hidden', 'true');
    document.body.appendChild(grid);
  }

  /* ---------- 4. 进度 HUD ---------- */
  var hud = document.getElementById('scroll-hud');
  if (!hud) {
    hud = document.createElement('div');
    hud.id = 'scroll-hud';
    hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML = '<span class="track"></span><span class="fill"></span>';
    document.body.appendChild(hud);
  }
  var fill = hud.querySelector('.fill');

  var pct = document.getElementById('scroll-pct');
  if (!pct) {
    pct = document.createElement('div');
    pct.id = 'scroll-pct';
    pct.setAttribute('aria-hidden', 'true');
    pct.innerHTML = 'SCROLL: <b>0%</b>';
    document.body.appendChild(pct);
  }
  var pctNum = pct.querySelector('b');

  /* ---------- 2. 色彩呼吸 ---------- */
  var TOP = [10, 10, 10];     // #0A0A0A
  var MID = [10, 15, 20];     // #0A0F14 极暗冷蓝
  function mix(a, b, t) {
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' +
      Math.round(a[1] + (b[1] - a[1]) * t) + ',' +
      Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }

  var ticking = false;
  function paint() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset || 0;
    var max = Math.max(1, html.scrollHeight - window.innerHeight);
    var p = Math.min(1, Math.max(0, y / max));

    /* 视差：滚动速度的 0.3 倍，向下延伸 */
    var shift = (y * 0.3).toFixed(1);
    grid.style.backgroundPosition = '0 ' + shift + 'px, 0 ' + shift + 'px';

    /* 呼吸：顶部极黑 → 中段极暗冷蓝 → 底部回黑 */
    var breathe = 1 - Math.abs(p - 0.5) * 2;
    html.style.setProperty('--bg-color', mix(TOP, MID, breathe));

    fill.style.height = (p * 100).toFixed(2) + '%';
    if (pctNum) pctNum.textContent = Math.round(p * 100) + '%';
  }

  function onScroll() {
    if (reduce) return;
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(paint);
    }
  }

  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', function () { onScroll(); }, { passive: true });
  paint();

  /* ---------- 3. 模块浮现 ---------- */
  var cards = Array.prototype.slice.call(document.querySelectorAll('.grid .card'));
  if (!('IntersectionObserver' in window) || reduce) {
    cards.forEach(function (c) { c.classList.add('visible'); });
  } else {
    html.classList.add('reveal-ready');
    cards.forEach(function (c, i) {
      c.style.transitionDelay = (i % 6) * 70 + 'ms';
    });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('visible');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    cards.forEach(function (c) { io.observe(c); });

    /* 首屏兜底：脚本在 load 前执行时，强制刷新一次可见性 */
    setTimeout(function () {
      cards.forEach(function (c) {
        var r = c.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.92) c.classList.add('visible');
      });
    }, 60);
  }
})();
