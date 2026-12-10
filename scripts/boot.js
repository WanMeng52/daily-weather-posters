/* ==========================================================================
   BOOT · 独立首屏（100vh）+ 高级星链粒子场
   1) 首屏是 DOM 中的固定 Section，不再动态创建 / 移除遮罩节点
   2) [ ENTER LAB ] → translateY(-100%) 上滑，露出下方画廊
   3) 粒子系统：约 50 颗大小不一的漂浮粒子，按 z 深度分层（近大远小、
      近亮远暗、近快远慢）；粒子靠近时以极细、半透明的线连成数据网。
   4) 实时天气只调制漂浮方向与速度：雨 / 风暴加速下落，雪缓慢下沉，
      风横向掠过，雾几乎静止，晴夜缓慢上升。
   5) requestAnimationFrame 驱动，DPR 上限 2，离屏 / 切后台自动暂停；
      指针移动产生视差与近距离排斥。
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
    var tone = { core: '190,255,74', spark: '238,255,214', line: '120,255,90' };
    var raf = 0;
    var stopped = false;
    var bound = false;
    var lastT = 0;
    var clock = 0;
    var resizeTimer = 0;
    var pointer = { x: 0, y: 0, active: false };
    var parallax = { x: 0, y: 0 };
    var sprites = { dust: null, spark: null };

    /* 目标粒子数：桌面约 50 颗，窄屏与低动态偏好适当减少 */
    var BASE_COUNT = 52;

    function toneForMode() {
      mode = currentMode();
      if (mode === 'light') {
        /* 亮色：灰黑尘埃，低透明，不抢文字 */
        tone.core = '22,28,36';
        tone.spark = '30,34,40';
        tone.line = '22,28,36';
      } else {
        /* 暗色：荧光绿星尘 */
        tone.core = '190,255,74';
        tone.spark = '238,255,214';
        tone.line = '120,255,90';
      }
      buildSprites();
    }

    /* 预渲染径向渐变贴图：每帧只做 drawImage，避免反复 createRadialGradient */
    function makeSprite(rgb, hard) {
      var s = document.createElement('canvas');
      s.width = 64;
      s.height = 64;
      var c = s.getContext('2d');
      var g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(' + rgb + ',1)');
      g.addColorStop(hard ? 0.16 : 0.08, 'rgba(' + rgb + ',0.92)');
      g.addColorStop(hard ? 0.36 : 0.28, 'rgba(' + rgb + ',0.24)');
      g.addColorStop(0.72, 'rgba(' + rgb + ',0.05)');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
      return s;
    }

    function buildSprites() {
      sprites.dust = makeSprite(tone.core, true);
      sprites.spark = makeSprite(tone.spark, true);
    }

    function particleCount() {
      var n = BASE_COUNT;
      if (W && W < 760) n = 36;
      if (reduced) n = 20;
      return n;
    }

    /* 天气只改变纵向漂移基调，横向由单颗粒子的 vx 控制 */
    function baseDrift(z) {
      if (weather === 'rain') return 0.28 + z * 1.05;
      if (weather === 'storm') return 0.55 + z * 1.6;
      if (weather === 'snow') return 0.07 + z * 0.22;
      if (weather === 'wind') return (rand(1) - 0.5) * 0.12;
      if (weather === 'haze') return (rand(1) - 0.5) * 0.06;
      return -(0.04 + z * 0.16);
    }

    function buildParticles() {
      particles = [];
      var n = particleCount();
      for (var i = 0; i < n; i++) {
        /* 深度：0 远 → 1 近；幂次让远处更密，形成景深 */
        var z = Math.pow(Math.random(), 1.6);
        var hot = Math.random() < 0.16;
        particles.push({
          z: z,
          x: rand(W),
          y: rand(H),
          r: (0.75 + z * 2.55) * (hot ? 1.2 : 1),
          vx: (rand(1) - 0.5) * (0.08 + z * 0.28),
          vy: baseDrift(z),
          a: 0.2 + z * 0.58,
          ph: rand(TAU),
          tw: 0.0006 + rand(0.0022),
          sw: 0.1 + z * 0.5,
          ss: 0.0004 + rand(0.0011),
          hot: hot,
          ox: 0,
          oy: 0,
          sx: 0,
          sy: 0
        });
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
      var rect = boot.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    }

    function onLeave() {
      pointer.active = false;
    }

    /* 指针排斥 + 指针视差（近处位移大、远处位移小） */
    function place(p, dt) {
      if (pointer.active && weather !== 'haze') {
        var dx = p.x + p.ox - pointer.x;
        var dy = p.y + p.oy - pointer.y;
        var d2 = dx * dx + dy * dy;
        var reach = 88 + p.z * 54;
        if (d2 < reach * reach && d2 > 1) {
          var d = Math.sqrt(d2);
          var force = 1 - d / reach;
          force = force * force * (1.4 + p.z * 2.4);
          p.ox += (dx / d) * force * dt;
          p.oy += (dy / d) * force * dt;
        }
      }
      /* 弹簧式回位，避免粒子被推走不回来 */
      var damp = Math.pow(0.9, dt);
      p.ox *= damp;
      p.oy *= damp;

      p.sx = p.x + p.ox + parallax.x * (0.3 + p.z * 1.35);
      p.sy = p.y + p.oy + parallax.y * (0.3 + p.z * 1.35);
    }

    function wrap(p) {
      if (p.y < -90) {
        p.y = H + 90;
        p.x = rand(W);
      } else if (p.y > H + 90) {
        p.y = -90;
        p.x = rand(W);
      }
      if (p.x < -120) p.x = W + 120;
      else if (p.x > W + 120) p.x = -120;
    }

    /* 数据网：邻近粒子用极细、半透明的线相连，按远近与深度分三档透明度 */
    function drawLinks() {
      var base = Math.min(W, H);
      var linkR = Math.max(96, Math.min(184, base * 0.22));
      var max2 = linkR * linkR;
      var n = particles.length;
      var buckets = [[], [], []];

      for (var i = 0; i < n; i++) {
        var a = particles[i];
        for (var j = i + 1; j < n; j++) {
          var b = particles[j];
          var dx = a.sx - b.sx;
          if (dx > linkR || dx < -linkR) continue;
          var dy = a.sy - b.sy;
          if (dy > linkR || dy < -linkR) continue;
          var d2 = dx * dx + dy * dy;
          if (d2 > max2 || d2 < 1) continue;

          var d = Math.sqrt(d2);
          var near = 1 - d / linkR;
          var depth = 0.45 + 0.55 * Math.min(a.z, b.z);
          var strength = near * near * depth;
          if (strength < 0.06) continue;
          var bkt = strength > 0.55 ? 2 : (strength > 0.26 ? 1 : 0);
          buckets[bkt].push(a.sx, a.sy, b.sx, b.sy);
        }
      }

      var alphas = mode === 'light' ? [0.05, 0.08, 0.11] : [0.06, 0.1, 0.15];
      ctx.strokeStyle = 'rgb(' + tone.line + ')';
      ctx.lineWidth = 0.55;
      for (var k = 0; k < 3; k++) {
        var list = buckets[k];
        if (!list.length) continue;
        ctx.globalAlpha = alphas[k];
        ctx.beginPath();
        for (var m = 0; m < list.length; m += 4) {
          ctx.moveTo(list[m], list[m + 1]);
          ctx.lineTo(list[m + 2], list[m + 3]);
        }
        ctx.stroke();
      }
    }

    function draw(now) {
      var t = now || 0;
      if (!lastT) lastT = t;
      var dt = t ? (t - lastT) / 16.667 : 1;
      if (!isFinite(dt) || dt <= 0) dt = 1;
      dt = Math.min(dt, 2.2);
      lastT = t || lastT;
      clock += dt;

      /* 指针视差平滑：鼠标离开后缓回中位 */
      var targetX = pointer.active ? (pointer.x - W / 2) * -0.024 : 0;
      var targetY = pointer.active ? (pointer.y - H / 2) * -0.024 : 0;
      parallax.x += (targetX - parallax.x) * Math.min(1, 0.07 * dt);
      parallax.y += (targetY - parallax.y) * Math.min(1, 0.07 * dt);

      ctx.clearRect(0, 0, W, H);
      var light = mode === 'light';
      ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
      ctx.lineCap = 'round';

      var windPush = weather === 'wind' ? 1 : 0;
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        var wobble = Math.sin(clock * p.ss + p.ph) * p.sw * 0.6;
        p.x += (p.vx + wobble + windPush * (0.22 + p.z * 0.78)) * dt;
        p.y += p.vy * dt;
        wrap(p);
        place(p, dt);
      }

      /* 先画线，再画粒子，让光点压在网格之上 */
      drawLinks();

      for (var j = 0; j < particles.length; j++) {
        var q = particles[j];
        var breathe = 0.5 + 0.5 * Math.sin(clock * q.tw + q.ph);
        var alpha = q.a * (0.55 + 0.45 * breathe);
        var size = q.r * 9.5;
        ctx.globalAlpha = Math.min(0.96, alpha);
        ctx.drawImage(q.hot ? sprites.spark : sprites.dust, q.sx - size / 2, q.sy - size / 2, size, size);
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
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerdown', onMove, { passive: true });
      window.addEventListener('pointerleave', onLeave, { passive: true });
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
      if (!stopped && !raf && !document.hidden) {
        lastT = 0;
        raf = requestAnimationFrame(tick);
      }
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

    /* 先铺一层晴夜星尘，天气接口回来后再调制漂浮方向 */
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
