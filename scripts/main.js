/* ==========================================================================
   HJ-POSTER · main.js —— 全站公共交互层
   1) 天气环境层 + 固定 HUD（所有页面）
   2) 海报页「返回画廊」按钮（body.poster，非 iframe）
   3) 首页滚动视差海报墙 + 卡片浮现（body[data-scroll="1"]）
   由所有 HTML 页面通过 <script defer> 引入，替代 hud.js / poster-nav.js / scrollfx.js。
   纯 Vanilla JS，无依赖。
   ========================================================================== */
(function () {
  'use strict';

  var script = document.currentScript || [].slice.call(document.scripts).pop();
  var root = script ? new URL('../', script.src) : new URL('./', location.href);
  var html = document.documentElement;
  var body = document.body;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isIframe = window.self !== window.top;

  function isEn() {
    var l = (window.HJ_I18N && window.HJ_I18N.lang) || '';
    if (!l) { try { l = localStorage.getItem('hj-lang') || ''; } catch (e) { /* 忽略 */ } }
    return l === 'en';
  }
  function T(zh, en) { return isEn() ? en : zh; }

  /* ============================================================
     1. 天气环境层 + HUD
     ============================================================ */
  function mountBackground() {
    if (document.getElementById('bg-environment')) return;
    var bg = document.createElement('div');
    bg.id = 'bg-environment';
    bg.setAttribute('aria-hidden', 'true');
    ['l1', 'l2', 'l3', 'l4'].forEach(function (cls) {
      var i = document.createElement('i');
      i.className = cls;
      bg.appendChild(i);
    });
    body.insertBefore(bg, body.firstChild);
  }

  function wxOf(code) {
    if (code == null) return 'clear';
    if (code >= 95) return 'storm';
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
    if (code === 0 || code === 1) return 'clear';
    return 'cloudy';
  }

  function condOf(code) {
    if (code == null) return 'N/A';
    if (code === 0) return '晴';
    if (code === 1) return '大部晴朗';
    if (code === 2) return '多云';
    if (code === 3) return '阴';
    if (code === 45 || code === 48) return '雾';
    if (code >= 51 && code <= 55) return '毛毛雨';
    if (code === 56 || code === 57) return '冻毛毛雨';
    if (code >= 61 && code <= 65) return '降雨';
    if (code === 66 || code === 67) return '冻雨';
    if (code >= 71 && code <= 75) return '降雪';
    if (code === 77) return '米雪';
    if (code >= 80 && code <= 82) return '阵雨';
    if (code === 85 || code === 86) return '阵雪';
    if (code === 95) return '雷暴';
    if (code === 96 || code === 99) return '雷暴冰雹';
    return '多云';
  }

  /* 天气环境（扫描线已移除，仅保留昼夜/天气状态） */
  function applyEnvironment(env) {
    var wx = (env && env.wx) || 'clear';
    html.dataset.wx = wx;
    var h = new Date().getHours();
    html.dataset.night = (h >= 18 || h < 6) ? '1' : '0';
    window.HJ_ENV = env || null;
    renderHud();
    /* V4 首屏：三维气象装置订阅同一份真实环境数据 */
    try {
      document.dispatchEvent(new CustomEvent('hj:environment', { detail: window.HJ_ENV }));
    } catch (e) {}
  }

  function fallbackEnvironment() {
    applyEnvironment({ wx: wxOf(null), temp: null, cond: 'N/A', hum: null, wind: null });
  }

  var t = null;

  function buildHud() {
    if (document.getElementById('hud')) return;
    var hud = document.createElement('aside');
    hud.id = 'hud';
    hud.setAttribute('aria-label', 'SYSTEM HUD');
    hud.innerHTML = [
      '<div class="hud-head"><span class="hud-id"><span class="hud-dot"></span>SYS_STATUS: <b class="hud-ok">ONLINE</b></span><span class="hud-time" data-hud="time">--:--:--</span></div>',
      '<div class="hud-row"><span class="hud-k">WEATHER</span><span class="hud-v" data-hud="wx">CLEAR</span></div>',
      '<div class="hud-row"><span class="hud-k">TEMP</span><span class="hud-v" data-hud="temp">--°C</span></div>',
      '<div class="hud-row"><span class="hud-k">HUM / WIND</span><span class="hud-v" data-hud="hw">--% / --</span></div>',
      '<div class="hud-row"><span class="hud-k">24H TEMP</span><span class="hud-v" data-hud="range">--/--</span></div>',
      '<div class="hud-chart" data-hud="chart" role="img" aria-label="未来 24 小时温度趋势">',
      '<svg viewBox="0 0 200 40" preserveAspectRatio="none">',
      '<path class="spark-grid" d="M0 12 H200 M0 20 H200 M0 28 H200"/>',
      '<path class="spark-line" d="M0 20 L200 20"/>',
      '<circle class="spark-dot" cx="200" cy="20" r="2.2"/>',
      '</svg>',
      '</div>'
    ].join('');
    body.appendChild(hud);
  }

  function tick() {
    var n = new Date();
    var p = function (v) { return String(v).padStart(2, '0'); };
    var el = document.querySelector('[data-hud="time"]');
    if (el) el.textContent = p(n.getHours()) + ':' + p(n.getMinutes()) + ':' + p(n.getSeconds());
    var night = n.getHours() >= 18 || n.getHours() < 6;
    if (html.dataset.night !== (night ? '1' : '0')) html.dataset.night = night ? '1' : '0';
  }

  function renderHud() {
    buildHud();
    var env = window.HJ_ENV || {};
    var set = function (k, v) { var el = document.querySelector('[data-hud="' + k + '"]'); if (el) el.textContent = v; };
    set('wx', (env.wx || html.dataset.wx || 'clear').toUpperCase());
    set('temp', env.temp != null ? env.temp + '°C' : '--°C');
    set('hw', (env.hum != null ? env.hum : '--') + '% / ' + (env.wind != null ? env.wind + 'KM/H' : '--'));
    // HUD 不再重复 CITY（顶部地点条已承载），仅同步顶部地点条
    if (env.city) {
      var cn = document.querySelector('.loc .cn');
      var en = document.querySelector('.loc .en');
      var cityZh = env.cityRaw || env.city;
      var cityEn = env.city || env.cityRaw;
      if (cn) cn.textContent = isEn() ? 'LOCATION /' : '地点 /';
      if (en) en.textContent = isEn() ? cityEn : cityZh;
    }
    renderTrend(env);
    tick();
    if (!t) t = setInterval(tick, 1000);
  }

  /* ---------- 24H 温度折线（1px 线 + 发光游标；无预测数据时按温湿度模拟） ---------- */
  function renderTrend(env) {
    var box = document.querySelector('[data-hud="chart"]');
    if (!box) return;
    var vals = [];
    if (env && env.hourly && env.hourly.length) {
      vals = env.hourly.slice(0, 24);
    }
    if (vals.length < 6 && env && env.temp != null && !isNaN(Number(env.temp))) {
      var base = Number(env.temp);
      var amp = Math.max(1.4, (env.hum != null ? Number(env.hum) : 60) / 22);
      vals = [];
      for (var i = 0; i < 24; i++) {
        var diurnal = Math.sin((i / 24) * Math.PI * 2 - Math.PI / 2);   // 夜间低、午后高
        var jitter = Math.sin(i * 1.7) * 0.22 + Math.sin(i * 0.53) * 0.12;
        vals.push(Math.round((base + diurnal * amp + jitter * amp) * 10) / 10);
      }
    }
    if (vals.length < 4) { box.hidden = true; return; }
    box.hidden = false;

    var W = 200, H = 40, pad = 5;
    var min = Math.min.apply(null, vals);
    var max = Math.max.apply(null, vals);
    var span = (max - min) || 1;
    var step = W / (vals.length - 1);
    var pts = [];
    var k;
    for (k = 0; k < vals.length; k++) {
      var x = k * step;
      var y = H - pad - ((vals[k] - min) / span) * (H - pad * 2);
      pts.push({ x: x, y: y });
    }
    /* Catmull-Rom → 三次贝塞尔：1px 平滑温度曲线 */
    var d = 'M' + pts[0].x.toFixed(1) + ',' + pts[0].y.toFixed(1);
    for (k = 0; k < pts.length - 1; k++) {
      var p0 = pts[k - 1] || pts[k];
      var p1 = pts[k];
      var p2 = pts[k + 1];
      var p3 = pts[k + 2] || p2;
      var c1x = p1.x + (p2.x - p0.x) / 6;
      var c1y = p1.y + (p2.y - p0.y) / 6;
      var c2x = p2.x - (p3.x - p1.x) / 6;
      var c2y = p2.y - (p3.y - p1.y) / 6;
      d += ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1)
        + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1)
        + ' ' + p2.x.toFixed(1) + ',' + p2.y.toFixed(1);
    }
    var lx = pts[pts.length - 1].x, ly = pts[pts.length - 1].y;
    var line = box.querySelector('.spark-line');
    var dot = box.querySelector('.spark-dot');
    var grid = box.querySelector('.spark-grid');
    if (line) line.setAttribute('d', d);
    if (dot) { dot.setAttribute('cx', lx.toFixed(1)); dot.setAttribute('cy', ly.toFixed(1)); }
    if (grid) {
      grid.setAttribute('d', [10, 20, 30].map(function (gy) { return 'M0 ' + gy + ' H' + W; }).join(' '));
    }
    var r = document.querySelector('[data-hud="range"]');
    if (r) r.textContent = Math.round(min) + '°/' + Math.round(max) + '°';
  }

  function bootHud() {
    mountBackground();
    buildHud();
    tick();
    if (!t) t = setInterval(tick, 1000);
    fetch(new URL('environment.json', root).href, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (env) { if (!window.HJ_VISITOR) applyEnvironment(env); })
      .catch(function () { if (!window.HJ_VISITOR) fallbackEnvironment(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && t) { clearInterval(t); t = null; }
      else if (!document.hidden && !t) { t = setInterval(tick, 1000); }
    });
  }

  /* ============================================================
     2. 海报页「返回画廊」按钮（body.poster，且不在 iframe）
     ============================================================ */
  function bootPosterNav() {
    if (isIframe) return;
    // 自动识别海报页：存在 .p / .frame / .city 容器（首页与详情页没有）
    if (!document.querySelector('.p, article.frame, .city')) return;

    var css = [
      '.pnav-back{position:fixed;top:16px;left:16px;z-index:9999;',
      'display:inline-flex;align-items:center;padding:8px 13px;',
      'font-family:"JetBrains Mono","SF Mono",Consolas,monospace;',
      'font-size:10px;letter-spacing:.08em;color:#F5F6F4;text-decoration:none;',
      'background:rgba(8,9,10,.66);border:1px solid rgba(245,246,244,.18);',
      'backdrop-filter:blur(7px);',
      'transition:border-color .25s,box-shadow .25s,transform .25s}',
      '.pnav-back:hover{border-color:#CCFF00;box-shadow:0 0 16px -6px #CCFF00;transform:translateY(-1px)}',
      '@media(max-width:768px){.pnav-back{top:10px;left:10px;padding:6px 10px;font-size:9px}}'
    ].join('');

    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);

    var inArchive = /\/archive\//.test(location.pathname);
    var a = document.createElement('a');
    a.className = 'pnav-back';
    a.href = inArchive ? '../index.html' : 'index.html';
    a.textContent = T('← 返回画廊', '← BACK TO GALLERY');
    body.appendChild(a);
  }

  /* ============================================================
     3. 首页滚动视差海报墙 + 卡片浮现（body[data-scroll="1"]）
     ============================================================ */
  function bootScrollFx() {
    if (body.getAttribute('data-scroll') !== '1') return;

    /* 静态暗色工业纹理：本地 assets 图片，零外链、离线可用 */
    var LOCAL_FALLBACKS = [
      'assets/photo-1600585154340-be6161a56a0c.jpg',
      'assets/photo-1513694203232-719a280e022f.jpg',
      'assets/photo-1486406146926-c627a92ad1ab.jpg',
      'assets/photo-1550745165-9bc0b252726f.jpg',
      'assets/photo-1618005182384-a83a8bd57fbe.jpg',
      'assets/photo-1497366216548-37526070297c.jpg'
    ];
    var WALL_IMAGES = LOCAL_FALLBACKS;

    var wall = document.getElementById('bg-wall');

    /* 固定斜切六宫格：每格仅一张静态图片，无任何换图逻辑 */
    function buildWall() {
      if (wall) wall.innerHTML = '';
      else {
        wall = document.createElement('div');
        wall.id = 'bg-wall';
        wall.setAttribute('aria-hidden', 'true');
      }

      WALL_IMAGES.forEach(function (url, index) {
        var cell = document.createElement('div');
        cell.className = 'bg-cell';

        var img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        img.loading = 'lazy';
        img.addEventListener('error', function onError() {
          img.removeEventListener('error', onError);
          img.src = LOCAL_FALLBACKS[index];
        });
        img.src = url;

        cell.appendChild(img);
        wall.appendChild(cell);
      });

      body.insertBefore(wall, body.firstChild);
    }
    buildWall();

    var title = document.querySelector('header h1, [data-parallax]');

    var hud = document.getElementById('scroll-hud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'scroll-hud';
      hud.setAttribute('aria-hidden', 'true');
      hud.innerHTML = '<span class="track"></span><span class="fill"></span>';
      body.appendChild(hud);
    }
    var fill = hud.querySelector('.fill');

    var pct = document.getElementById('scroll-pct');
    if (!pct) {
      pct = document.createElement('div');
      pct.id = 'scroll-pct';
      pct.setAttribute('aria-hidden', 'true');
      pct.innerHTML = 'SCROLL: <b>0%</b>';
      body.appendChild(pct);
    }
    var pctNum = pct.querySelector('b');

    var ticking = false;
    /* 缓存滚动高度：避免每帧读取 scrollHeight 触发强制重排（layout thrash） */
    var maxScroll = 1;
    var lastTitleY = null, lastFillPct = null, lastPctText = null;
    function measure() {
      maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    }
    function paint() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      var p = Math.min(1, Math.max(0, y / maxScroll));
      if (!reduced && title) {
        // 标题反向视差；背景墙的位移只由鼠标视差驱动
        var ty = (y * -0.2).toFixed(1);
        if (ty !== lastTitleY) {
          lastTitleY = ty;
          var h1Skew = title.tagName === 'H1' ? ' skewX(-6deg)' : '';
          title.style.transform = 'translateY(' + ty + 'px)' + h1Skew;
        }
      }
      var fh = (p * 100).toFixed(2) + '%';
      if (fh !== lastFillPct) { lastFillPct = fh; fill.style.height = fh; }
      var txt = String(Math.round(p * 100));
      if (pctNum && txt !== lastPctText) { lastPctText = txt; pctNum.textContent = txt + '%'; }
    }
    function request() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(paint);
    }
    addEventListener('scroll', request, { passive: true });
    addEventListener('resize', function () { measure(); request(); }, { passive: true });
    addEventListener('orientationchange', function () { measure(); request(); }, { passive: true });
    addEventListener('load', measure);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(measure).catch(function () {});
    }
    /* 懒加载卡片/iframe 撑高页面后刷新缓存的滚动高度（无逐帧 reflow） */
    if ('ResizeObserver' in window) {
      try {
        new ResizeObserver(function () { measure(); request(); }).observe(document.body);
      } catch (e) { /* 忽略：不支持时保持初始值 */ }
    }
    measure();
    paint();

    /* 鼠标极轻视差：仅 PC（hover + 精确指针），rAF 插值
       mousemove 回调只写全局变量；所有 style 写入集中在 rAF 中，静止即停帧 */
    var mouseRaf = 0;
    var mx = 0, my = 0, targetX = 0, targetY = 0;
    var wallX = null, wallY = null;
    var HOVER_EASE = 0.16, HOVER_EPS = 0.1;
    function paintWallParallax() {
      mouseRaf = 0;
      if (document.hidden) return;
      mx += (targetX - mx) * HOVER_EASE;
      my += (targetY - my) * HOVER_EASE;
      var nx = mx.toFixed(2), ny = my.toFixed(2);
      if (nx !== wallX) { wallX = nx; wall.style.setProperty('--mouse-x', nx + 'px'); }
      if (ny !== wallY) { wallY = ny; wall.style.setProperty('--mouse-y', ny + 'px'); }
      if (Math.abs(targetX - mx) > HOVER_EPS || Math.abs(targetY - my) > HOVER_EPS) {
        mouseRaf = requestAnimationFrame(paintWallParallax);
      } else {
        mx = targetX; my = targetY;
      }
    }
    function onMouseMove(e) {
      /* 回调内只写全局状态变量（window.mouseX/mouseY + 闭包目标值），不做任何 DOM 操作 */
      window.mouseX = e.clientX;
      window.mouseY = e.clientY;
      var nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      var ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetX = -nx * 12;
      targetY = -ny * 8;
      if (!mouseRaf && !document.hidden) mouseRaf = requestAnimationFrame(paintWallParallax);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (mouseRaf) { cancelAnimationFrame(mouseRaf); mouseRaf = 0; }
      }
    });
    var canHover = matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !matchMedia('(max-width: 768px)').matches;
    if (!reduced && canHover) addEventListener('mousemove', onMouseMove, { passive: true });

    var cards = [].slice.call(document.querySelectorAll('.grid .card'));
    cards.forEach(function (c) { c.classList.add('poster-card'); });

    if (!('IntersectionObserver' in window) || reduced) {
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
  }

  /* ============================================================
     1.5 访客实时天气：IP 定位（ipwho.is）→ Open-Meteo 实时数据
         纯静态站点可用：两个接口均免 API Key 且开放 CORS
     ============================================================ */
  function cityOf(loc) {
    var c = loc.city || loc.region || loc.country || '';
    return String(c).toUpperCase().slice(0, 14) || 'CHANGSHA';
  }

  /* IP → 经纬度 / 城市（主：ipwho.is，备：ipapi.co；两者均免密钥 + CORS） */
  function fetchLocation() {
    return fetch('https://ipwho.is/?lang=zh-CN', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.success !== false && d.latitude != null) {
          return { lat: d.latitude, lon: d.longitude, city: d.city || d.region || '', region: d.region || '' };
        }
        throw new Error('ipwho');
      })
      .catch(function () {
        return fetch('https://get.geojs.io/v1/ip/geo.json', { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (!d) return null;
            var lat = parseFloat(d.latitude), lon = parseFloat(d.longitude);
            if (isNaN(lat) || isNaN(lon)) return null;
            return { lat: lat, lon: lon, city: d.city || d.region || '', region: d.region || '' };
          })
          .catch(function () { return null; });
      });
  }

  function bootVisitorWeather() {
    if (isIframe) return;
    fetchLocation()
      .then(function (loc) {
        if (!loc) return null;
        var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + loc.lat +
          '&longitude=' + loc.lon +
          '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code' +
          '&hourly=temperature_2m&forecast_days=2&timezone=auto';
        return fetch(url, { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (w) {
            var c = (w && w.current) || {};
            if (c.temperature_2m == null) return null;
            /* 未来 24h 温度：hourly 从当日 00:00 开始，取当前小时起 24 个点 */
            var hourly = [];
            if (w.hourly && w.hourly.temperature_2m && w.hourly.temperature_2m.length) {
              var from = new Date().getHours();
              hourly = w.hourly.temperature_2m.slice(from, from + 24).map(function (v) {
                return Math.round(v * 10) / 10;
              });
            }
            return {
              wx: wxOf(c.weather_code),
              code: c.weather_code,
              temp: Math.round(c.temperature_2m * 10) / 10,
              hum: c.relative_humidity_2m != null ? Math.round(c.relative_humidity_2m) : null,
              wind: c.wind_speed_10m != null ? Math.round(c.wind_speed_10m) : null,
              dir: c.wind_direction_10m != null ? Math.round(c.wind_direction_10m) : null,
              cond: condOf(c.weather_code),
              city: cityOf({ city: loc.city, region: loc.region }),
              cityRaw: String(loc.city || loc.region || '').trim(),
              lat: loc.lat,
              lon: loc.lon,
              hourly: hourly,
              source: 'open-meteo'
            };
          });
      })
      .then(function (env) {
        if (!env) return;
        window.HJ_VISITOR = env;   // 标记：后续环境文件不再覆盖
        applyEnvironment(env);
      })
      .catch(function () { /* 静默回退到 environment.json（长沙） */ });
  }

  /* ============================================================
     1.6 卡片若览虚拟化：远离视口的卡片硬销毁 iframe（释放内存），
         进入 / 接近视口时才创建并挂载真实文档；占位为纯色底。
         注意：不再保留“空 iframe 节点”，离屏即 removeChild。
     ============================================================ */
  function bootCardVirtualize() {
    /* 首页 .grid 内的卡片由内联筛选脚本统一虚拟化（含筛选状态），
       这里只接管它未标记的卡片（如今日盲盒 / 独立展板），避免同一张卡被两套
       IntersectionObserver 重复 mount / unmount 造成 iframe 反复加载。 */
    var cards = [].slice.call(document.querySelectorAll('.card')).filter(function (c) {
      return !c.__dynManaged;
    });
    if (!cards.length) return;

    function shotOf(c) { return c.querySelector('.shot'); }

    function fitFrame(c, f) {
      var shot = shotOf(c);
      if (!shot) return;
      var w = shot.clientWidth;
      var h = shot.clientHeight;
      if (!w || !h) return;
      var scale = Math.max(w / 560, h / 995);
      f.style.left = '50%';
      f.style.top = '50%';
      f.style.transform = 'translate(-50%,-50%) scale(' + scale + ')';
    }

    function mount(c) {
      var shot = shotOf(c);
      if (!shot) return;
      var src = shot.getAttribute('data-src');
      if (!src) return;
      var f = shot.querySelector('iframe');
      if (!f) {
        f = document.createElement('iframe');
        f.loading = 'lazy';
        f.tabIndex = -1;
        f.scrolling = 'no';
        f.setAttribute('title', shot.getAttribute('data-title') || '');
        f.addEventListener('load', function () {
          c.classList.remove('shot-idle');
          fitFrame(c, f);
        });
        shot.appendChild(f);
      }
      if (f.getAttribute('src')) return;
      c.classList.remove('shot-idle');
      f.setAttribute('src', src);
      requestAnimationFrame(function () { fitFrame(c, f); });
    }

    function unmount(c) {
      var shot = shotOf(c);
      var f = c.querySelector('iframe');
      if (!f) { c.classList.add('shot-idle'); return; }
      if (shot && f.getAttribute('src') && !shot.getAttribute('data-src')) {
        shot.setAttribute('data-src', f.getAttribute('src'));
      }
      try { f.removeAttribute('src'); } catch (e) {}
      /* 硬销毁：移除节点，滚动出视口后不留下任何浏览上下文 */
      if (f.parentNode) f.parentNode.removeChild(f);
      c.classList.add('shot-idle');
    }

    cards.forEach(function (c) {
      var shot = shotOf(c);
      var f = c.querySelector('iframe');
      if (!shot) return;
      /* 把静态 iframe 的地址迁移到 .shot 上，随后移除 iframe 节点 */
      if (!shot.getAttribute('data-src') && f) {
        var src = f.getAttribute('data-src') || f.getAttribute('src') || '';
        if (src) shot.setAttribute('data-src', src);
        if (!shot.getAttribute('data-title') && f.getAttribute('title')) {
          shot.setAttribute('data-title', f.getAttribute('title'));
        }
        if (f.parentNode) f.parentNode.removeChild(f);
      }
      c.classList.add('shot-idle');
    });

    if (!('IntersectionObserver' in window)) {
      cards.forEach(mount);
      return;
    }

    var MAX_LIVE = 4;

    function liveManaged() {
      var n = 0;
      cards.forEach(function (c) {
        var f = c.querySelector('iframe[src]');
        if (f) n++;
      });
      return n;
    }

    function evictOne(exclude) {
      var mid = window.innerHeight / 2;
      var worst = null, worstD = -1;
      cards.forEach(function (c) {
        if (c === exclude) return;
        var f = c.querySelector('iframe[src]');
        if (!f) return;
        var r = c.getBoundingClientRect();
        var d = Math.abs((r.top + r.height / 2) - mid);
        if (d > worstD) { worstD = d; worst = c; }
      });
      if (worst) unmount(worst);
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var c = en.target;
        c.__near = en.isIntersecting;
        if (en.isIntersecting) {
          if (liveManaged() >= MAX_LIVE) {
            evictOne(c);
          }
          mount(c);
        } else {
          unmount(c);
        }
      });
    }, { rootMargin: '200px 0px' });

    cards.forEach(function (c) {
      var shot = shotOf(c);
      if (shot && shot.getAttribute('data-src')) io.observe(c);
    });
  }

  /* ============================================================
     1.6.5 iframe 降噪：旧归档海报不直接改文件，
          载入后注入样式隐藏扫描线、压暗经纬度小字。
     ============================================================ */
  function bootQuietFrames() {
    function dimNoise(d) {
      var root = d.body;
      if (!root) return;
      var walker = d.createTreeWalker(root, 4);
      var hits = [];
      while (walker.nextNode()) {
        var t = walker.currentNode.nodeValue || '';
        if (!t || t.length > 90) continue;
        if (/\b\d{2,3}\.\d{2,6}\s*°?\s*[NS]\b/i.test(t) ||
            /\b\d{2,3}\.\d{2,6}\s*°?\s*[EW]\b/i.test(t) ||
            /\bSYS(?:TEM)?[_ .]?(?:OK|STATUS|LOG)\b/i.test(t)) {
          hits.push(walker.currentNode.parentElement);
        }
      }
      hits.forEach(function (el) {
        if (el && el !== root && el !== d.documentElement) {
          el.style.setProperty('opacity', '.15', 'important');
        }
      });
    }
    function quiet(f) {
      try {
        var d = f.contentDocument;
        if (!d || d.__hjQuiet || !d.documentElement) return;
        var s = d.createElement('style');
        s.setAttribute('data-hj-quiet', '1');
        s.textContent =
          '.scan,.scanline,.boot-scan{display:none!important;animation:none!important;box-shadow:none!important}' +
          '.loc-coord,.coord{opacity:.15!important}';
        (d.head || d.documentElement).appendChild(s);
        dimNoise(d);
        d.__hjQuiet = 1;
      } catch (e) { /* 跨域或尚未就绪，静默跳过 */ }
    }
    document.addEventListener('load', function (e) {
      var t = e.target;
      if (t && t.tagName === 'IFRAME') quiet(t);
    }, true);
    Array.prototype.forEach.call(document.querySelectorAll('iframe'), quiet);
  }

  /* ============================================================
     1.6 时间轴模块：节点日期标注 + 最近 7 张折叠 / 展开
     ============================================================ */
  function bootTimelineModules() {
    var tl = document.getElementById('timeline');
    if (!tl) return;

    var cards = [].slice.call(tl.children).filter(function (el) {
      return el.nodeType === 1 && el.classList.contains('card') && el.hasAttribute('data-cat');
    });
    if (!cards.length) return;

    cards.forEach(function (c, i) {
      var dateEl = c.querySelector('.cap-date b');
      if (dateEl && !c.querySelector('.tl-date')) {
        var mark = document.createElement('span');
        mark.className = 'tl-date';
        mark.textContent = (dateEl.textContent || '').trim();
        c.appendChild(mark);
      }
      c.classList.toggle('tl-extra', i >= 15);
    });

    var btn = document.getElementById('timeline-toggle');
    var count = document.getElementById('timeline-count');
    var total = cards.length;
    var first = Math.min(15, total);
    var expanded = false;

    function pad(n) { return n < 10 ? '0' + n : String(n); }
    function syncCount() {
      if (count) count.textContent = pad(expanded ? total : first) + ' / ' + pad(total);
    }
    function refit() {
      window.dispatchEvent(new Event('resize'));
      setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 80);
    }

    if (btn) {
      if (total <= first) {
        btn.hidden = true;
      } else {
        btn.addEventListener('click', function () {
          expanded = !expanded;
          tl.classList.toggle('is-expanded', expanded);
          btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          btn.textContent = expanded
            ? '[ 收起历史记录 / COLLAPSE ]'
            : '[ 展开历史记录 / EXPAND ]';
          syncCount();
          refit();
        });
      }
    }
    syncCount();
  }

  /* ============================================================
     1.7 最新优先：每个画廊（含进化档案）按海报日期倒序排列，
         保证首页最新的一张永远排在最前，不依赖生成时的写入顺序。
     ============================================================ */
  function bootNewestFirst() {
    var grids = [].slice.call(document.querySelectorAll('.grid'));
    if (!grids.length) return;
    grids.forEach(function (g) {
      var cards = [].slice.call(g.children).filter(function (el) {
        return el.nodeType === 1 && el.classList.contains('card') && el.hasAttribute('data-cat');
      });
      if (cards.length < 2) return;
      var keyed = cards.map(function (el, i) {
        var m = /[?&]date=([\d-]+)/.exec(el.getAttribute('href') || '');
        return { el: el, d: m ? m[1] : '', i: i };
      });
      keyed.sort(function (a, b) {
        if (a.d !== b.d) return a.d < b.d ? 1 : -1;
        return a.i - b.i;
      });
      /* 核心防线：时间轴画廊硬上限 15 张，只渲染最新海报，避免历史累积拖垮首页 */
      var GALLERY_MAX = 15;
      var capped = g.id === 'timeline' ? keyed.slice(0, GALLERY_MAX) : keyed;
      if (capped.length < keyed.length) {
        keyed.slice(GALLERY_MAX).forEach(function (k) {
          if (k.el.parentNode) k.el.parentNode.removeChild(k.el);
        });
      }
      capped.forEach(function (k) { g.appendChild(k.el); });
    });
  }

  /* ============================================================
     初始化
     ============================================================ */
  function boot() {
    bootHud();
    bootVisitorWeather();
    window.addEventListener('hj:langchange', function () {
      if (document.querySelector('.loc')) renderHud();
    });
    bootPosterNav();
    bootNewestFirst();
    bootTimelineModules();
    bootScrollFx();
    bootQuietFrames();
    bootCardVirtualize();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  if (reduced) html.dataset.motion = 'reduced';
})();
