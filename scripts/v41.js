/* ==========================================================================
   HJ-POSTER V4.1 · SITE MOTION
   Progressive enhancement only. Everything below is additive: without JS the
   pages render fully; with it, content reveals once and the lime hairline
   tracks reading progress.
   ========================================================================== */

(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduce) return;

  root.classList.add('v41-motion');

  /* ---------- reading progress ---------- */

  var bar = document.createElement('div');
  bar.className = 'v41-progress';
  bar.setAttribute('aria-hidden', 'true');
  var fill = document.createElement('i');
  bar.appendChild(fill);
  document.body.appendChild(bar);

  var ticking = false;

  function updateProgress() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    fill.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    ticking = false;
  }

  function requestProgress() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateProgress);
  }

  window.addEventListener('scroll', requestProgress, { passive: true });
  window.addEventListener('resize', requestProgress, { passive: true });
  updateProgress();

  /* ---------- reveal groups ---------- */

  var groups = [
    'header > .top, header > .loc, header > h1, header > .sub, header > .topnav',
    '.masthead > *, .rs-head > *',
    '.grid > .card',
    '.works > .work',
    '.about-card',
    'main > .tarot-sec, main > .module-head, main > .day-archive, main > .wheel-sec, main > .stats, main > .enter-archive, main > .rail',
    '.rs-sec',
    '.rs-panel > .rs-sec:first-child',
    'main.card > *'
  ];

  var targets = [];
  var seen = new Set();

  groups.forEach(function (selector) {
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      if (seen.has(el)) continue;
      seen.add(el);
      el.classList.add('v41-reveal');
      targets.push(el);
    }
  });

  // Stagger the hero block only; sections keep a calm single beat.
  var hero = document.querySelectorAll('header > .top, header > .loc, header > h1, header > .sub, header > .topnav, .rs-head > *');
  for (var h = 0; h < hero.length; h += 1) {
    hero[h].style.setProperty('--v41-delay', Math.min(h * 55, 330) + 'ms');
  }

  function revealNow(el) {
    el.classList.add('is-in');
  }

  if (!('IntersectionObserver' in window)) {
    targets.forEach(revealNow);
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        revealNow(entry.target);
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    targets.forEach(function (el) {
      // Anything already on screen at load appears immediately.
      var rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        revealNow(el);
      } else {
        io.observe(el);
      }
    });
  }

  // Safety net: never leave content hidden if an observer stalls.
  window.setTimeout(function () {
    targets.forEach(revealNow);
  }, 4000);

  /* ---------- pointer spotlight ---------- */

  var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!fine) return;

  var surfaces = document.querySelectorAll('.card, .work, .rs-card, .about-card');

  surfaces.forEach(function (el) {
    el.addEventListener('pointermove', function (event) {
      var rect = el.getBoundingClientRect();
      var x = ((event.clientX - rect.left) / rect.width) * 100;
      var y = ((event.clientY - rect.top) / rect.height) * 100;
      el.style.setProperty('--v41-mx', x.toFixed(2) + '%');
      el.style.setProperty('--v41-my', y.toFixed(2) + '%');
    }, { passive: true });

    el.addEventListener('pointerleave', function () {
      el.style.removeProperty('--v41-mx');
      el.style.removeProperty('--v41-my');
    }, { passive: true });
  });
}());
