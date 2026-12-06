/* SCROLL FX v2 · Vanilla JS，rAF 节流，无依赖 */
(function () {
  'use strict';
  var html = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. #bg-layer ---------- */
  var bg = document.getElementById('bg-layer');
  if (!bg) {
    bg = document.createElement('div');
    bg.id = 'bg-layer';
    bg.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(bg, document.body.firstChild);
  }

  /* ---------- 2. 视差标题 ---------- */
  var title = document.querySelector('header h1, [data-parallax]');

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

  var ticking = false;
  function paint() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset || 0;
    if (!reduce) {
      if (bg) bg.style.transform = 'translateY(' + (y * 0.4).toFixed(1) + 'px) scale(1.1)';
      if (title) title.style.transform = 'translateY(' + (y * -0.2).toFixed(1) + 'px)';
    }
    var max = Math.max(1, html.scrollHeight - window.innerHeight);
    var p = Math.min(1, Math.max(0, y / max));
    fill.style.height = (p * 100).toFixed(2) + '%';
    if (pctNum) pctNum.textContent = Math.round(p * 100) + '%';
  }

  function request() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(paint);
  }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request, { passive: true });
  paint();

  /* ---------- 3. 模块组浮现（交错 100ms） ---------- */
  var cards = Array.prototype.slice.call(document.querySelectorAll('.grid .card'));
  cards.forEach(function (c) { c.classList.add('poster-card'); });

  if (!('IntersectionObserver' in window) || reduce) {
    cards.forEach(function (c) { c.classList.add('visible'); });
  } else {
    html.classList.add('reveal-ready');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('visible');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -10% 0px' });

    cards.forEach(function (c, i) {
      c.style.transitionDelay = ((i % 8) * 100) + 'ms';
      io.observe(c);
    });

    /* 首屏兜底：脚本在 load 前执行时刷新一次可见性 */
    setTimeout(function () {
      cards.forEach(function (c) {
        var r = c.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.95) c.classList.add('visible');
      });
    }, 80);
  }
})();
