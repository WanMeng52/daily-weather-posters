/* SCROLL FX v3 · 海报墙拼贴 + 视差，rAF 节流，无依赖 */
(function () {
  'use strict';
  var html = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  var IMAGES = [
    'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=60&fm=webp',
    'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=800&q=60&fm=webp',
    'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=60&fm=webp',
    'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=800&q=60&fm=webp',
    'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=60&fm=webp',
    'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=60&fm=webp'
  ];

  /* ---------- 1. #bg-wall ---------- */
  var wall = document.getElementById('bg-wall');
  if (!wall) {
    wall = document.createElement('div');
    wall.id = 'bg-wall';
    wall.setAttribute('aria-hidden', 'true');
    IMAGES.forEach(function (u) {
      var t = document.createElement('div');
      t.className = 'tile';
      t.style.backgroundImage = 'url("' + u + '")';
      wall.appendChild(t);
    });
    document.body.insertBefore(wall, document.body.firstChild);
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
      // 视差降幅：背景墙位移系数收敛至 0.18（0.15–0.2 区间）
      if (wall) wall.style.transform = 'translateY(' + (y * 0.18).toFixed(1) + 'px)';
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

  /* ---------- 3. 卡片浮现（0.5s 淡入上移，相邻延迟 80ms） ---------- */
  var cards = Array.prototype.slice.call(document.querySelectorAll('.grid .card'));
  cards.forEach(function (c) { c.classList.add('poster-card'); });

  /* ---------- 5. 画廊节奏：每 6 张卡片后插入系统日志分隔行 ---------- */
  document.querySelectorAll('.grid').forEach(function (grid) {
    var seq = Array.prototype.slice.call(grid.querySelectorAll(':scope > .card'));
    seq.forEach(function (c, i) {
      if ((i + 1) % 6 !== 0) return;
      var sep = document.createElement('div');
      sep.className = 'log-sep';
      sep.setAttribute('aria-hidden', 'true');
      sep.innerHTML = '<span>SYSTEM LOG // SEQ ' + String(i + 1).padStart(2, '0') +
        ' // RECORDS COMPILED</span><span>— ARCHIVE <b>OK</b> —</span>';
      c.parentNode.insertBefore(sep, c.nextSibling);
    });
  });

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
      c.style.transitionDelay = ((i % 8) * 80) + 'ms';
      io.observe(c);
    });
    setTimeout(function () {
      cards.forEach(function (c) {
        var r = c.getBoundingClientRect();
        if (r.top < window.innerHeight * 0.95) c.classList.add('visible');
      });
    }, 80);
  }
})();
