/* ==========================================================================
   BOOT · 独立首屏（100vh）+ 实时天气粒子场
   1) 首屏是 DOM 中的固定 Section，不再动态创建 / 移除遮罩节点
   2) [ ENTER LAB ] → translateY(-100%) 上滑，露出下方画廊
   3) Canvas 粒子与明暗主题、实时天气联动：
      暗色 = 荧光绿星尘；亮色 = 灰黑尘埃；
      雨 = 垂直细线；风 / 沙尘 = 横向斜线；晴 = 缓慢上升光斑；
      雪 = 柔光圆点；雾 = 大颗低透明悬浮尘团。
   ========================================================================== */
(function () {
  'use strict';

  var boot = document.getElementById('boot-screen');
  if (!boot) return;

  var canvas = document.getElementById('weather-canvas');
  var enterBtn = document.getElementById('force-enter-btn');
  var main = document.querySelector('.wrap');

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var SLIDE_MS = reduced ? 0 : 820;
  var TAU = Math.PI * 2;

  var visible = true;
  var field = null;
  var hideTimer = 0;

  function rand(n) { return Math.random() * n; }

  function currentMode() {
    var bodyMode = document.body ? document.body.getAttribute('data-mode') : '';
    var rootMode = document.documentElement.getAttribute('data-mode');
    return (bodyMode || rootMode) === 'light' ? 'light' : 'dark';
  }

  /* ======================================================================
     1. 粒子引擎
     ====================================================================== */
  function mountWeatherEngine() {
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var W = 0;
    var H = 0;
    var DPR = 1;
    var particles = [];
    var weather = 'clear';
    var windKmh = 0;
    var mode = currentMode();
    var tone = { core: '190,255,74', glow: '120,255,90', rain: '150,255,210' };
    var raf = 0;
    var stopped = false;
    var bound = false;
    var lastT = 0;
    var clock = 0;
    var resizeTimer = 0;
    var mouse = { x: null, y: null };

    function toneForMode() {
      mode = currentMode();
      if (mode === 'light') {
        /* 亮色：灰黑尘埃，低透明，不抢文字 */
        tone.core = '22,28,36';
        tone.glow = '22,28,36';
        tone.rain = '34,56,88';
      } else {
        /* 暗色：荧光绿星尘 */
        tone.core = '190,255,74';
        tone.glow = '120,255,90';
        tone.rain = '150,255,210';
      }
    }

    function buildParticles() {
      particles = [];
      var base = Math.min(1.4, Math.max(0.55, (W * H) / (1440 * 900)));
      var count;
      if (weather === 'rain') count = Math.round(150 * base);
      else if (weather === 'storm') count = Math.round(210 * base);
      else if (weather === 'snow') count = Math.round(100 * base);
      else if (weather === 'wind') count = Math.round(90 * base);
      else if (weather === 'haze') count = Math.round(34 * base);
      else count = Math.round(110 * base);
      if (reduced) count = Math.min(count, 36);

      for (var i = 0; i < count; i++) {
        var p;
        if (weather === 'rain' || weather === 'storm') {
          var storm = weather === 'storm';
          p = {
            x: rand(W),
            y: rand(H),
            w: 0.5 + rand(1.1),
            len: (storm ? 16 : 9) + rand(storm ? 22 : 15),
            vx: (storm ? 2.2 : 0.9) + rand(storm ? 3.4 : 1.2),
            vy: (storm ? 15 : 9) + rand(storm ? 9 : 7),
            a: 0.08 + rand(storm ? 0.26 : 0.2)
          };
        } else if (weather === 'wind') {
          /* 风 / 沙尘：横向漂浮的斜线，有长有短 */
          p = {
            x: rand(W),
            y: rand(H),
            w: 0.4 + rand(0.9),
            len: 20 + rand(56),
            vx: 2.8 + rand(5.2),
            vy: (rand(1) - 0.5) * 0.9,
            a: 0.05 + rand(0.16)
          };
        } else if (weather === 'haze') {
          p = {
            x: rand(W),
            y: rand(H),
            r: 22 + rand(64),
            vx: 0.08 + rand(0.36),
            vy: (rand(1) - 0.5) * 0.16,
            a: 0.018 + rand(0.04)
          };
        } else if (weather === 'snow') {
          p = {
            x: rand(W),
            y: rand(H),
            r: 0.7 + rand(1.9),
            vx: (rand(1) - 0.5) * 0.2,
            vy: 0.3 + rand(0.7),
            a: 0.16 + rand(0.34),
            ph: rand(TAU),
            sw: 0.1 + rand(0.34),
            ss: 0.0004 + rand(0.0008)
          };
        } else {
          /* 晴 / 多云：缓慢上升的光斑，大小差异明显 */
          p = {
            x: rand(W),
            y: rand(H),
            r: 0.5 + rand(1) * rand(3.4),
            vx: (rand(1) - 0.5) * 0.18,
            vy: -(0.05 + rand(0.24)),
            a: 0.1 + rand(0.4),
            ph: rand(TAU),
            tw: 0.0006 + rand(0.0018),
            sw: 0.1 + rand(0.5),
            ss: 0.0003 + rand(0.0009),
            hot: Math.random() < 0.12
          };
        }
        particles.push(p);
      }
    }

    function resize() {
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, boot.clientWidth || window.innerWidth);
      H = Math.max(1, boot.clientHeight || window.innerHeight);
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      buildParticles();
      if (stopped || reduced) draw(0);
    }

    function onResize() {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 140);
    }

    function onMove(e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
    }

    function onLeave() {
      mouse.x = null;
      mouse.y = null;
    }

    function draw(now) {
      var t = now || 0;
      if (!lastT) lastT = t;
      var dt = t ? (t - lastT) / 16.667 : 1;
      if (!isFinite(dt) || dt <= 0) dt = 1;
      dt = Math.min(dt, 2.4);
      lastT = t || lastT;
      clock += dt;

      ctx.clearRect(0, 0, W, H);
      var light = mode === 'light';
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
      ctx.lineCap = 'round';

      var touchR = weather === 'clear' ? 90 : 130;

      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];

        /* 鼠标只是拂开粒子，不追随 */
        if (mouse.x !== null && weather !== 'haze') {
          var dx = p.x - mouse.x;
          var dy = p.y - mouse.y;
          var d2 = dx * dx + dy * dy;
          if (d2 < touchR * touchR && d2 > 1) {
            var d = Math.sqrt(d2);
            var force = (1 - d / touchR) * (weather === 'clear' ? 0.55 : 1.8);
            p.x += (dx / d) * force;
            p.y += (dy / d) * force;
          }
        }

        if (weather === 'rain' || weather === 'storm') {
          /* 雨：垂直下落的细线，风大时带一点斜角 */
          var slant = windKmh > 18 ? 0.35 : 0.08;
          ctx.globalAlpha = p.a;
          ctx.strokeStyle = 'rgb(' + tone.rain + ')';
          ctx.lineWidth = p.w;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * slant, p.y - p.len);
          ctx.stroke();
          p.x += p.vx * (windKmh > 18 ? 1 : 0.35) * dt;
          p.y += p.vy * dt;
        } else if (weather === 'wind') {
          /* 风 / 沙尘：横向漂浮的斜线 */
          ctx.globalAlpha = p.a;
          ctx.strokeStyle = 'rgb(' + (light ? tone.core : tone.rain) + ')';
          ctx.lineWidth = p.w;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.len, p.y - p.len * 0.16);
          ctx.stroke();
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        } else if (weather === 'haze') {
          /* 雾：大颗低透明尘团，缓慢横移 */
          ctx.globalAlpha = p.a;
          ctx.fillStyle = 'rgb(' + tone.glow + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, TAU);
          ctx.fill();
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        } else if (weather === 'snow') {
          var sway = Math.sin(clock * p.ss + p.ph) * p.sw;
          var sa = p.a * (0.72 + 0.28 * Math.sin(clock * 0.0016 + p.ph));
          ctx.fillStyle = light ? 'rgb(' + tone.core + ')' : 'rgb(236,255,246)';
          ctx.globalAlpha = sa * 0.12;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 4, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = sa;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, TAU);
          ctx.fill();
          p.x += (p.vx + sway) * dt;
          p.y += p.vy * dt;
        } else {
          /* 晴：大小不一的上升光斑 + 微弱外发光 + 呼吸明灭 */
          var breathe = 0.5 + 0.5 * Math.sin(clock * p.tw + p.ph);
          var a = p.a * (0.45 + 0.55 * breathe);
          ctx.fillStyle = p.hot ? 'rgb(238,255,214)' : 'rgb(' + tone.core + ')';
          ctx.globalAlpha = a * 0.1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 4.2, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, TAU);
          ctx.fill();
          p.x += (p.vx + Math.sin(clock * p.ss + p.ph) * p.sw * 0.6) * dt;
          p.y += p.vy * dt;
        }

        /* 越界回收，避免闪断 */
        if (p.y < -80) {
          p.y = H + 80;
          p.x = rand(W);
        } else if (p.y > H + 80) {
          p.y = -80;
          p.x = rand(W);
        }
        if (p.x < -120) p.x = W + 120;
        else if (p.x > W + 120) p.x = -120;
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    function tick(now) {
      raf = 0;
      if (stopped) return;
      draw(now);
      if (!stopped && !reduced) raf = requestAnimationFrame(tick);
    }

    function onVisibility() {
      if (document.hidden) pause();
      else resume();
    }

    function bind() {
      if (bound) return;
      bound = true;
      window.addEventListener('resize', onResize, { passive: true });
      window.addEventListener('mousemove', onMove, { passive: true });
      window.addEventListener('mouseleave', onLeave, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);
    }

    function start() {
      stopped = false;
      bind();
      toneForMode();
      if (!raf) raf = requestAnimationFrame(tick);
    }

    function pause() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function resume() {
      if (!stopped && !raf && !document.hidden) raf = requestAnimationFrame(tick);
    }

    function stop() {
      stopped = true;
      pause();
    }

    function setWeather(next, kmh) {
      weather = next || 'clear';
      windKmh = kmh || 0;
      buildParticles();
      if (stopped || reduced) draw(0);
      try {
        console.log('[ PARTICLE FIELD ] ' + weather + ' · ' + Math.round(windKmh) + ' km/h');
      } catch (e) { /* 忽略控制台限制 */ }
    }

    function classify(code, kmh) {
      if (code >= 95) return 'storm';
      if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
        return kmh >= 28 ? 'storm' : 'rain';
      }
      if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
      if (code === 45 || code === 48) return 'haze';
      if ((code >= 30 && code <= 35) || kmh >= 26) return 'wind';
      return 'clear';
    }

    toneForMode();
    resize();

    /* 先铺一层晴夜星尘，天气接口回来后再切换形态 */
    fetch('https://api.open-meteo.com/v1/forecast?latitude=28.19&longitude=112.98&current_weather=true&windspeed_unit=kmh&timezone=auto', { cache: 'no-store' })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || !data.current_weather) return;
        var code = Number(data.current_weather.weathercode);
        var kmh = Number(data.current_weather.windspeed) || 0;
        setWeather(classify(code, kmh), kmh);
      })
      .catch(function () {
        setWeather('clear', 0);
      });

    return {
      start: start,
      stop: stop,
      pause: pause,
      resume: resume,
      setWeather: setWeather,
      repaint: function () {
        toneForMode();
        if (stopped || reduced) draw(0);
      }
    };
  }

  /* ======================================================================
     2. 首屏生命周期：上滑退出 / 返回封面
     ====================================================================== */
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

  function setVisible(next) {
    if (next === visible) return;
    clearTimeout(hideTimer);

    if (next) {
      visible = true;
      if (field) field.start();
      window.scrollTo(0, 0);
      boot.classList.remove('is-hidden');
      boot.removeAttribute('aria-hidden');
      document.body.classList.add('is-booting');
      document.body.classList.add('boot-open');
      lockMain(true);

      /* 先确认首屏仍在屏幕外，再移除 is-leaving，让下滑入场重新生效 */
      void boot.offsetHeight;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (!visible) return;
          boot.classList.remove('is-leaving');
          if (enterBtn) enterBtn.focus({ preventScroll: true });
        });
      });
      return;
    }

    visible = false;
    boot.classList.add('is-leaving');
    if (field) field.stop();

    hideTimer = window.setTimeout(function () {
      if (visible) return;
      boot.classList.add('is-hidden');
      boot.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('is-booting');
      document.body.classList.remove('boot-open');
      lockMain(false);
    }, SLIDE_MS);
  }

  function onKeydown(e) {
    if (e.key === 'Escape' && visible) {
      e.preventDefault();
      setVisible(false);
    }
  }

  function init() {
    field = mountWeatherEngine();
    if (field) {
      field.start();
      /* Lightbox 打开预览时可暂停粒子，关闭后恢复 */
      window.__hjCoverParticles = field;
    }

    lockMain(true);
    document.body.classList.add('boot-open');

    if (enterBtn) {
      enterBtn.addEventListener('click', function (e) {
        e.preventDefault();
        setVisible(false);
      });
    }

    document.addEventListener('hj:skinchange', function () {
      if (field) field.repaint();
    });
    document.addEventListener('keydown', onKeydown);

    try { window.sessionStorage.removeItem('hj-open-cover'); } catch (e) { /* 忽略 */ }

    if (reduced && enterBtn) enterBtn.focus({ preventScroll: true });
  }

  /* 供全站悬浮控制条 [ HOME ] 调用 */
  window.__hjOpenCover = function () { setVisible(true); };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
