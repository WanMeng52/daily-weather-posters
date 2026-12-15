/* ============================================================
   HJ.FORM V8.3.6 — official cover controller
   The cover is the real Particle Lab (one WebGL engine) embedded as
   particle-lab.html?cover=1. This file only owns the cover lifecycle:
   lock/unlock the page, show/hide the iframe, pause/resume it when the
   shell or the lightbox covers the page, and hand ENTER back to the site.
   ============================================================ */
(function () {
  'use strict';

  var boot = document.getElementById('boot-screen');
  if (!boot) return;

  var body = document.body;
  var main = document.querySelector('.wrap');
  var frame = document.getElementById('cover-frame');
  var SRC = 'particle-lab.html?cover=1';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SLIDE_MS = 900;

  var visible = true;
  var entering = false;
  var hideTimer = 0;
  var shellHidden = false;

  function lockMain(locked) {
    if (!main) return;
    if (locked) {
      main.setAttribute('inert', '');
      main.setAttribute('aria-hidden', 'true');
    } else {
      main.removeAttribute('inert');
      main.removeAttribute('aria-hidden');
    }
  }

  function sendToCover(message) {
    try {
      if (frame && frame.contentWindow) frame.contentWindow.postMessage(message, location.origin);
    } catch (err) { /* noop */ }
  }

  function pauseCover() {
    sendToCover({ type: 'hj-shell', hidden: true });
  }

  function resumeCover() {
    if (!visible || document.hidden || shellHidden || entering) return;
    sendToCover({ type: 'hj-shell', hidden: false });
  }

  function playAmbience() {
    try {
      if (window.HJ_AMBIENCE && typeof window.HJ_AMBIENCE.play === 'function') {
        var p = window.HJ_AMBIENCE.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (err) { /* audio is optional */ }
  }

  function finish() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    visible = false;
    entering = false;
    boot.classList.remove('is-leaving', 'is-entering');
    boot.classList.add('is-hidden');
    boot.setAttribute('aria-hidden', 'true');
    body.classList.remove('is-booting', 'boot-open');
    lockMain(false);
    pauseCover();
    try { window.scrollTo(0, 0); } catch (err) { /* noop */ }
  }

  function enterSite(options) {
    options = options || {};
    if (!visible) return;
    if (entering && !options.force) return;
    entering = true;
    if (options.instant || reduce) {
      finish();
      return;
    }
    boot.classList.add('is-leaving');
    hideTimer = window.setTimeout(finish, SLIDE_MS);
  }

  function openCover() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    entering = false;
    visible = true;
    shellHidden = !!window.HJ_SHELL_HIDDEN;
    boot.classList.remove('is-hidden', 'is-leaving', 'is-entering');
    boot.removeAttribute('aria-hidden');
    body.classList.add('is-booting', 'boot-open');
    lockMain(true);
    try { window.scrollTo(0, 0); } catch (err) { /* noop */ }

    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = 'cover-frame';
      frame.className = 'cover-frame';
      frame.title = 'HJ.FORM — EARTH FIELD / 粒子互动实验室封面';
      frame.setAttribute('allow', 'fullscreen');
      boot.appendChild(frame);
    }
    frame.src = SRC + '&_r=' + Date.now();
    resumeCover();
  }

  /* Called synchronously from the cover's own ENTER click so audio starts
     inside the user gesture (the iframe is same-origin). */
  function onCoverEnterStart() {
    playAmbience();
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'hj-cover-enter') {
      playAmbience();
      enterSite();
    } else if (data.type === 'hj-cover-enter-start') {
      onCoverEnterStart();
    }
  });

  /* page-shell opens its own iframe above the host cover: pause the cover
     while the shell is visible, resume when it closes. */
  document.addEventListener('hj:shell', function (event) {
    shellHidden = !!(event.detail && event.detail.hidden);
    if (shellHidden) pauseCover();
    else resumeCover();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseCover();
    else resumeCover();
  });

  window.addEventListener('pagehide', pauseCover);
  window.addEventListener('pageshow', resumeCover);

  /* Compatibility surface used by the gallery lightbox. */
  window.__hjCoverParticles = {
    start: function () { resumeCover(); },
    stop: pauseCover,
    pause: pauseCover,
    resume: resumeCover,
    setWeather: function () {},
    repaint: function () {}
  };

  window.__hjOpenCover = openCover;
  window.__hjEnterSite = function () {
    if (visible) enterSite({ instant: true, force: true });
  };
  window.__hjCoverEnterStart = onCoverEnterStart;

  lockMain(true);
  body.classList.add('boot-open', 'is-booting');
  shellHidden = !!window.HJ_SHELL_HIDDEN;

  /* The index page can itself be opened inside the page-shell iframe. In that
     case the cover was already passed — show content directly, as before. */
  if (window.HJ_EMBED) {
    finish();
  } else if (shellHidden) {
    pauseCover();
  }
})();
