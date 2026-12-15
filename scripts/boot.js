/* ============================================================
   HJ-POSTER V4 — cover controller
   One owner for: cover lifecycle, weather readout, quality UI,
   performance panel, magnetic buttons, legacy compatibility.
   The 3D engine is loaded on demand and is the only renderer.
   ============================================================ */
(function () {
  'use strict';

  var boot = document.getElementById('boot-screen');
  if (!boot) return;

  var body = document.body;
  var main = document.querySelector('.wrap');
  var enterBtn = document.getElementById('force-enter-btn');
  var canvas = document.getElementById('wx3d-canvas');
  var perf = document.getElementById('v4-perf');
  var perfToggle = document.getElementById('v4-perf-toggle');
  var perfClose = document.getElementById('v4-perf-close');
  var perfNote = document.getElementById('v4-perf-note');
  var forecast = document.getElementById('v4-forecast');
  var forecastToggle = document.getElementById('v4-forecast-toggle');
  var forecastClose = document.getElementById('v4-forecast-close');
  var forecastDaysEl = document.getElementById('v4-forecast-days');
  var forecastRestore = document.getElementById('v4-restore-live');
  var forecastScope = document.getElementById('v4-forecast-scope');

  var el = {
    clock: document.getElementById('v4-clock'),
    liveLabel: document.getElementById('v4-live-label'),
    ticker: document.getElementById('v4-ticker-run'),
    archive: document.getElementById('v4-archive-count'),
    stageScene: document.getElementById('v4-stage-scene'),
    stageNote: document.getElementById('v4-stage-note'),
    engine: document.getElementById('v4-engine'),
    coord: document.getElementById('v4-coord'),
    city: document.getElementById('v4-city'),
    coords: document.getElementById('v4-coords'),
    temp: document.getElementById('v4-temp'),
    tempNote: document.getElementById('v4-temp-note'),
    wind: document.getElementById('v4-wind'),
    windDir: document.getElementById('v4-wind-dir'),
    hum: document.getElementById('v4-hum'),
    humNote: document.getElementById('v4-hum-note'),
    scene: document.getElementById('v4-scene'),
    langToggle: document.getElementById('v4-lang-toggle'),
    langLabel: document.getElementById('v4-lang-label'),
    themeToggle: document.getElementById('v4-theme-toggle'),
    themeGlyph: document.getElementById('v4-theme-glyph'),
    fps: document.getElementById('v4-fps'),
    res: document.getElementById('v4-res'),
    tierTag: document.getElementById('v4-tier-tag'),
    pFps: document.getElementById('v4-p-fps'),
    pFrame: document.getElementById('v4-p-frame'),
    pCalls: document.getElementById('v4-p-calls'),
    pParticles: document.getElementById('v4-p-particles'),
    pRes: document.getElementById('v4-p-res'),
    pDpr: document.getElementById('v4-p-dpr'),
    pMode: document.getElementById('v4-p-mode'),
    pGov: document.getElementById('v4-p-gov'),
    pTier: document.getElementById('v4-perf-tier'),
    indexLive: document.getElementById('v4-index-live')
  };

  var reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduce = reducedMQ.matches;
  var engine = null;
  var engineReady = false;
  var clockTimer = 0;
  var desiredMode = null;
  var envState = null;
  var liveEnv = null;
  var forecastDays = [];
  var previewIndex = -1;
  var activeTier = null;
  var statsState = null;
  var statusState = 'loading';
  var statusReason = '';
  var visible = true;
  var entering = false;
  var hideTimer = 0;

  var SLIDE_MS = 900;
  var DEFAULT_COORD = '28.19°N / 112.98°E';
  var DEFAULT_CITY = 'CHANGSHA';

  var SCENES = {
    clear: { zh: '晴 / CLEAR', en: 'CLEAR' },
    clouds: { zh: '云 / CLOUD', en: 'CLOUD' },
    cloudy: { zh: '阴 / OVERCAST', en: 'OVERCAST' },
    rain: { zh: '雨 / RAIN', en: 'RAIN' },
    snow: { zh: '雪 / SNOW', en: 'SNOW' },
    storm: { zh: '风暴 / STORM', en: 'STORM' },
    fog: { zh: '雾 / FOG', en: 'FOG' },
    default: { zh: '默认 / 校准中', en: 'DEFAULT / CALIBRATING' }
  };

  function lang() {
    return window.HJ_I18N && window.HJ_I18N.lang === 'en' ? 'en' : 'zh';
  }

  function t(key) {
    var out = window.HJ_I18N && window.HJ_I18N.t ? window.HJ_I18N.t(key) : key;
    return out == null ? key : out;
  }

  function num(v) {
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function setText(node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  }

  function formatK(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    return n >= 1000 ? Math.round(n / 1000) + 'K' : String(n);
  }

  function formatInt(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function sceneKey(env) {
    if (!env || num(env.temp) == null) return 'default';
    var key = String(env.wx || '').toLowerCase();
    return SCENES[key] ? key : 'default';
  }

  function sceneLabel(env) {
    var item = SCENES[sceneKey(env)] || SCENES.default;
    return lang() === 'en' ? item.en : item.zh;
  }

  function coordText(env) {
    var lat = env && num(env.lat);
    var lon = env && num(env.lon);
    if (lat == null || lon == null) return DEFAULT_COORD;
    return Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') +
      ' / ' + Math.abs(lon).toFixed(2) + '°' + (lon >= 0 ? 'E' : 'W');
  }

  function compass(dir) {
    var names = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
      'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    return names[Math.round(dir / 22.5) % 16];
  }

  function thermalKey(temp) {
    if (temp < 0) return 'v4_cool';
    if (temp < 13) return 'v4_cool';
    if (temp < 22) return 'v4_neutral';
    if (temp < 29) return 'v4_warm';
    return 'v4_hot';
  }

  function hasWeather(env) {
    return !!env && (num(env.temp) != null || num(env.hum) != null || num(env.wind) != null);
  }

  function weatherLabelKey(scope) {
    if (scope === 'forecast') return 'v4_label_forecast';
    if (scope === 'archive') return 'v4_label_archive';
    return 'v4_live_live';
  }

  function scopeOf(env) {
    if (!env) return 'default';
    if (env.scope === 'forecast' || env.scope === 'archive' || env.scope === 'live') return env.scope;
    return hasWeather(env) ? 'live' : 'default';
  }

  /* ---------------- weather readout ---------------- */

  function renderWeather(env) {
    var next = env || null;
    var nextScope = scopeOf(next);

    /* A live update arriving while a forecast is pinned must refresh the
       forecast strip, not silently replace the chosen day. */
    if (next && nextScope !== 'forecast') {
      liveEnv = next;
      forecastDays = nextScope === 'live' && Array.isArray(next.forecast)
        ? next.forecast.slice(0, 7)
        : [];
      if (previewIndex >= 0 && nextScope === 'live') {
        renderForecast();
        return;
      }
    }

    envState = next;
    var data = envState || {};
    var scope = nextScope;
    var temp = num(data.temp);
    var hum = num(data.hum);
    var wind = num(data.wind);
    var dir = num(data.dir);
    var live = scope === 'live';
    var city = data.city ? String(data.city).toUpperCase() : DEFAULT_CITY;
    var coords = coordText(envState);
    var label = sceneLabel(envState);

    setText(el.city, city);
    setText(el.coords, coords);
    setText(el.coord, coords);
    setText(el.temp, temp == null ? '—' : String(Math.round(temp)));
    setText(el.wind, wind == null ? '—' : String(Math.round(wind)));
    setText(el.hum, hum == null ? '—' : String(Math.round(hum)));
    setText(el.scene, label);
    setText(el.stageScene, label);

    if (temp != null) {
      setText(el.tempNote, t('v4_thermal') + ' · ' + t(thermalKey(temp)));
      if (el.tempNote) el.tempNote.removeAttribute('data-i18n');
    } else {
      setText(el.tempNote, t('v4_await'));
      if (el.tempNote) el.tempNote.setAttribute('data-i18n', 'v4_await');
    }

    if (dir != null) {
      setText(el.windDir, compass(dir) + ' ' + String(Math.round(dir)) + '°');
      if (el.windDir) el.windDir.removeAttribute('data-i18n');
    } else {
      setText(el.windDir, t('v4_dir_na'));
      if (el.windDir) el.windDir.setAttribute('data-i18n', 'v4_dir_na');
    }

    if (hum != null) {
      setText(el.humNote, t('v4_fog') + ' ' + String(Math.round(hum)) + '%');
      if (el.humNote) el.humNote.removeAttribute('data-i18n');
    } else {
      setText(el.humNote, t('v4_fog'));
      if (el.humNote) el.humNote.setAttribute('data-i18n', 'v4_fog');
    }

    var liveKey = scope === 'default' ? 'v4_live_default' : weatherLabelKey(scope);
    boot.setAttribute('data-live', live ? '1' : '0');
    boot.setAttribute('data-scope', scope);
    boot.classList.toggle('is-forecast', scope === 'forecast');
    if (el.liveLabel) {
      el.liveLabel.setAttribute('data-i18n', liveKey);
      setText(el.liveLabel, t(liveKey));
    }
    if (el.indexLive) {
      el.indexLive.setAttribute('data-i18n', liveKey);
      setText(el.indexLive, t(liveKey));
    }

    var bits = [city];
    if (temp != null) bits.push(String(Math.round(temp)) + '°C');
    if (data.cond && data.cond !== 'N/A') bits.push(String(data.cond));
    if (wind != null) bits.push('WIND ' + Math.round(wind) + ' KM/H');
    if (hum != null) bits.push('RH ' + Math.round(hum) + '%');
    bits.push(sceneLabel(envState));

    var chunk = bits.join(' · ') + ' · ';
    var half = '';
    while (half.length < 120) half += chunk;
    setText(el.ticker, half + half);

    if (engine) engine.setWeather(envState);
    renderForecast();
  }

  /* ---------------- seven-day preview ---------------- */

  function shortScene(wx) {
    var key = SCENES[String(wx || '').toLowerCase()] ? String(wx).toLowerCase() : 'clouds';
    return t('v4_wx_' + key);
  }

  function dayLabel(index, date) {
    if (index === 0) return t('v4_today');
    var d = new Date(String(date || '') + 'T12:00:00');
    if (!isFinite(d.getTime())) return String(date || '').slice(5);
    try {
      return new Intl.DateTimeFormat(lang() === 'en' ? 'en-GB' : 'zh-CN',
        { weekday: 'short' }).format(d);
    } catch (e) {
      return String(date || '').slice(5);
    }
  }

  function degree(value) {
    return value == null || !isFinite(Number(value)) ? '—' : Math.round(Number(value)) + '°';
  }

  function renderForecast() {
    if (!forecastDaysEl) return;
    forecastDaysEl.textContent = '';

    forecastDays.forEach(function (day, index) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'v4-forecast__day' + (index === previewIndex ? ' is-on' : '');
      btn.setAttribute('aria-pressed', index === previewIndex ? 'true' : 'false');
      btn.setAttribute('aria-label', dayLabel(index, day.date) + ' · ' +
        shortScene(day.wx) + ' · ' + degree(day.hi) + ' / ' + degree(day.lo));

      var name = document.createElement('span');
      name.textContent = dayLabel(index, day.date);
      var temp = document.createElement('b');
      temp.textContent = degree(day.hi);
      var meta = document.createElement('small');
      meta.textContent = shortScene(day.wx) + ' · ' + degree(day.lo);
      btn.appendChild(name);
      btn.appendChild(temp);
      btn.appendChild(meta);
      btn.addEventListener('click', function () { selectForecast(index); });
      forecastDaysEl.appendChild(btn);
    });

    if (forecastToggle) {
      forecastToggle.disabled = forecastDays.length === 0;
      forecastToggle.setAttribute('aria-expanded', forecast && !forecast.hidden ? 'true' : 'false');
    }
    if (forecastRestore) forecastRestore.hidden = previewIndex < 0;
    if (forecastScope) {
      setText(forecastScope, previewIndex >= 0 && forecastDays[previewIndex]
        ? t('v4_label_forecast') + ' · ' + forecastDays[previewIndex].date
        : t('v4_forecast_scope'));
      forecastScope.removeAttribute('data-i18n');
    }
  }

  function setForecastOpen(open) {
    if (!forecast) return;
    if (open && !forecastDays.length) return;
    forecast.hidden = !open;
    if (forecastToggle) forecastToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function selectForecast(index) {
    var day = forecastDays[index];
    if (!day) return;
    previewIndex = index;
    var base = liveEnv || envState || {};
    var env = Object.assign({}, base, {
      temp: day.hi != null ? day.hi : base.temp,
      hi: day.hi,
      lo: day.lo,
      code: day.code,
      wx: day.wx,
      cond: shortScene(day.wx),
      precip: day.precip,
      wind: day.wind != null ? day.wind : base.wind,
      forecastDate: day.date,
      scope: 'forecast'
    });
    renderWeather(env);
    setForecastOpen(true);
  }

  function restoreLive() {
    if (!liveEnv) return;
    previewIndex = -1;
    renderWeather(liveEnv);
    setForecastOpen(false);
  }

  /* ---------------- engine / quality status ---------------- */

  function engineLabel() {
    if (statusState === 'live') {
      var n = activeTier && (activeTier.count || activeTier.particles);
      if (!n && statsState) n = statsState.particles;
      return 'WEBGL2' + (n ? ' · ' + formatK(n) : ' · LIVE');
    }
    if (statusState === 'reduced') return 'WEBGL2 · STILL';
    if (statusState === 'static') return 'WEBGL2 · OFF';
    return 'WEBGL2 · BOOT';
  }

  function renderStatus() {
    var note;
    if (statusState === 'live') note = t('v4_stage_live');
    else if (statusState === 'reduced') note = t('v4_stage_reduced');
    else if (statusState === 'static') {
      note = t('v4_stage_static');
      if (/context/i.test(String(statusReason))) {
        note = lang() === 'en' ? 'STATIC VISUAL · CONTEXT LOST' : '静态视觉 · 上下文丢失';
      }
    } else note = t('v4_stage_loading');

    boot.setAttribute('data-engine',
      statusState === 'live' || statusState === 'reduced' ? 'live' :
        statusState === 'static' ? 'static' : 'pending');
    setText(el.stageNote, note);
    setText(el.engine, engineLabel());
    if (statusState === 'reduced') boot.classList.add('is-reduced');
    else boot.classList.remove('is-reduced');
  }

  function renderTier(tier) {
    if (!tier) return;
    activeTier = tier;
    setText(el.tierTag, tier.auto ? 'AUTO' : tier.mode);
    setText(el.pTier, (tier.auto ? 'AUTO · ' : '') + tier.tier +
      ' · x' + Number(tier.scale || 1).toFixed(2));
    setText(el.engine, engineLabel());

    if (perf) {
      Array.prototype.forEach.call(perf.querySelectorAll('[data-quality]'), function (btn) {
        var on = btn.getAttribute('data-quality') === tier.mode;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
  }

  function renderStats(stats) {
    if (!stats) return;
    statsState = stats;
    var fps = stats.reduced ? 0 : (Number(stats.fps) || 0);
    setText(el.fps, fps > 0 ? String(Math.round(fps)) : '—');
    setText(el.res, (stats.bufferW || 0) + '×' + (stats.bufferH || 0));

    if (perf && !perf.hidden) {
      setText(el.pFps, fps > 0 ? String(Math.round(fps)) : '—');
      setText(el.pFrame, (Number(stats.frameMs) || 0) > 0 ?
        Number(stats.frameMs).toFixed(1) + ' ms' : '—');
      setText(el.pCalls, formatInt(stats.calls));
      setText(el.pParticles, formatInt(stats.particles));
      setText(el.pRes, (stats.bufferW || 0) + '×' + (stats.bufferH || 0));
      setText(el.pDpr, '×' + Number(stats.dpr || 0).toFixed(2));
      setText(el.pMode, stats.auto ? 'AUTO' : stats.mode);
      setText(el.pGov, stats.auto ? 'ON' : 'OFF');
      setText(perfNote, stats.auto ? t('v4_gov_note') :
        (lang() === 'en' ? 'MANUAL LOCK · ADAPTIVE PAUSED' : '手动锁定 · 自适应暂停'));
      if (perfNote) perfNote.removeAttribute('data-i18n');
    }
    setText(el.engine, engineLabel());
  }

  function setPerf(open) {
    if (!perf || !perfToggle) return;
    perf.hidden = !open;
    perfToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && statsState) renderStats(statsState);
    if (open && activeTier) renderTier(activeTier);
  }

  function setQuality(mode) {
    desiredMode = mode;
    if (perf) {
      Array.prototype.forEach.call(perf.querySelectorAll('[data-quality]'), function (btn) {
        var on = btn.getAttribute('data-quality') === mode;
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    if (engine && engineReady) engine.setMode(mode);
  }

  /* ---------------- lifecycle ---------------- */

  function lockMain(lock) {
    if (!main) return;
    if (lock) {
      main.setAttribute('inert', '');
      main.setAttribute('aria-hidden', 'true');
    } else {
      main.removeAttribute('inert');
      main.removeAttribute('aria-hidden');
    }
  }

  function enterSite() {
    if (entering) return;
    entering = true;
    if (engine && engineReady) engine.exit();
    if (enterBtn && typeof enterBtn.blur === 'function') enterBtn.blur();
    boot.classList.add('is-leaving');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      visible = false;
      entering = false;
      boot.classList.add('is-hidden');
      boot.setAttribute('aria-hidden', 'true');
      body.classList.remove('is-booting');
      body.classList.remove('boot-open');
      lockMain(false);
      if (engine) engine.setActive(false);
    }, reduce ? 0 : SLIDE_MS);
  }

  function setVisible(next) {
    if (next === visible && !(next && boot.classList.contains('is-leaving'))) return;
    clearTimeout(hideTimer);
    entering = false;
    visible = next;

    if (!next) {
      enterSite();
      return;
    }

    window.scrollTo(0, 0);
    boot.classList.remove('is-hidden');
    boot.removeAttribute('aria-hidden');
    body.classList.add('is-booting');
    body.classList.add('boot-open');
    lockMain(true);
    if (engine) engine.setActive(true);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        boot.classList.remove('is-leaving');
        if (enterBtn) enterBtn.focus({ preventScroll: true });
      });
    });
  }

  window.__hjOpenCover = function () { setVisible(true); };
  window.__hjEnterSite = function () {
    if (visible || entering) { enterSite(); return; }
    try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (err) { window.scrollTo(0, 0); }
  };

  function markStatic(reason) {
    statusState = 'static';
    statusReason = reason || '';
    renderStatus();
    window.__hjCoverParticles = {
      start: function () {}, stop: function () {}, pause: function () {},
      resume: function () {}, setWeather: function () {}, repaint: function () {}
    };
  }

  function bootEngine() {
    if (!canvas) {
      markStatic('NO_CANVAS');
      return;
    }

    /* V4.6.8 remains a one-query fallback for comparison and rollback:
       ?engine=v468 loads the original liquid installation untouched. */
    var legacy = /(?:[?&])engine=v468(?:[&#]|$)/.test(window.location.search);
    var modulePath = legacy ? 'scripts/v4/engine.js?v=469' : 'scripts/particle-lab/cover.js?v=605';
    import(new URL(modulePath, document.baseURI).href).then(function (mod) {
      var Engine = mod.WeatherEngine || mod.default;
      if (typeof Engine !== 'function') throw new Error('ENGINE_EXPORT_MISSING');

      engine = new Engine(canvas, {
        reduced: reduce,
        weather: envState,
        onStatus: function (s) {
          statusState = s && s.state ? s.state : 'loading';
          statusReason = s && s.reason ? String(s.reason) : '';
          renderStatus();
        },
        onTier: function (tier) {
          renderTier(tier);
        },
        onStats: renderStats
      });

      window.__hjWeatherEngine = engine;
      if (!visible || document.hidden) engine.setActive(false);
      window.__hjCoverParticles = {
        start: function () { if (engine && visible && !document.hidden) engine.start(); },
        stop: function () { if (engine) engine.stop(); },
        pause: function () { if (engine) engine.setActive(false); },
        resume: function () { if (engine && visible && !document.hidden) engine.setActive(true); },
        setWeather: function (env) { if (engine) engine.setWeather(env); },
        repaint: function () { if (engine) engine.resize(); }
      };

      return engine.init().then(function () {
        engineReady = true;
        if (envState) engine.setWeather(envState);
        if (desiredMode) engine.setMode(desiredMode);
        if (document.hidden) engine.setActive(false);
      });
    }).catch(function (err) {
      try { if (engine && engine.dispose) engine.dispose(); } catch (e) { /* ignore */ }
      engine = null;
      engineReady = false;
      window.__hjWeatherEngine = null;
      markStatic(err && err.message ? err.message : 'ENGINE_INIT_FAILED');
      /* Diagnostics only — the CSS installation is the user-facing fallback. */
      if (window.console && console.warn) {
        console.warn('[V4] 3D engine unavailable, using static visual:', err);
      }
    });
  }

  /* ---------------- magnetic buttons ---------------- */

  function initMagnetic() {
    if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;
    var nodes = boot.querySelectorAll('.v4-magnetic');
    Array.prototype.forEach.call(nodes, function (node) {
      var frame = 0;
      var tx = 0;
      var ty = 0;
      function apply() {
        frame = 0;
        if (reduce) { node.style.transform = ''; return; }
        node.style.transform = 'translate3d(' + tx.toFixed(2) + 'px,' + ty.toFixed(2) + 'px,0)';
      }
      node.addEventListener('pointermove', function (ev) {
        if (reduce) return;
        var r = node.getBoundingClientRect();
        if (!r.width || !r.height) return;
        tx = ((ev.clientX - r.left) / r.width - 0.5) * 9;
        ty = ((ev.clientY - r.top) / r.height - 0.5) * 7;
        if (!frame) frame = requestAnimationFrame(apply);
      });
      node.addEventListener('pointerleave', function () {
        tx = 0;
        ty = 0;
        if (!frame) frame = requestAnimationFrame(apply);
      });
    });
  }

  /* ---------------- clock ---------------- */

  function startClock() {
    if (!el.clock || clockTimer) return;
    var fmt = null;
    try {
      fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit',
        second: '2-digit', hour12: false
      });
    } catch (e) { fmt = null; }

    function tick() {
      var d = new Date();
      var text;
      try {
        text = fmt ? fmt.format(d) : d.toTimeString().slice(0, 8);
      } catch (e) {
        text = d.toTimeString().slice(0, 8);
      }
      setText(el.clock, text);
    }
    tick();
    clockTimer = setInterval(tick, 1000);
  }

  /* ---------------- archive counter ---------------- */

  function loadArchiveCount() {
    if (!el.archive) return;
    fetch(new URL('archive/manifest.json', document.baseURI).href, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !Array.isArray(data.entries)) return;
        var n = data.entries.length;
        setText(el.archive, '/ ' + String(n).padStart(3, '0'));
      })
      .catch(function () { /* counter stays as an em dash */ });
  }

  /* ---------------- wiring ---------------- */

  function syncChrome() {
    setText(el.langLabel, lang() === 'en' ? '中' : 'EN');
    if (el.langToggle) {
      el.langToggle.setAttribute('aria-label',
        lang() === 'en' ? '切换至中文 / Switch to Chinese' : '切换至英文 / Switch to English');
    }
    var mode = document.body.getAttribute('data-mode') ||
      document.documentElement.getAttribute('data-mode') || 'dark';
    setText(el.themeGlyph, mode === 'light' ? '☀' : '☾');
    if (el.themeToggle) {
      el.themeToggle.setAttribute('aria-label',
        mode === 'light' ? '切换至暗色 / Switch to dark' : '切换至亮色 / Switch to light');
    }
  }

  function bind() {
    if (enterBtn) enterBtn.addEventListener('click', enterSite);

    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (forecast && !forecast.hidden) {
        setForecastOpen(false);
        return;
      }
      if (perf && !perf.hidden) {
        setPerf(false);
        return;
      }
      if (visible) enterSite();
    });

    if (forecastToggle) {
      forecastToggle.addEventListener('click', function () {
        setForecastOpen(!!(forecast && forecast.hidden));
      });
    }
    if (forecastClose) {
      forecastClose.addEventListener('click', function () { setForecastOpen(false); });
    }
    if (forecastRestore) {
      forecastRestore.addEventListener('click', restoreLive);
    }

    if (perfToggle) {
      perfToggle.addEventListener('click', function () {
        setPerf(!!(perf && perf.hidden));
      });
    }
    if (perfClose) perfClose.addEventListener('click', function () { setPerf(false); });

    if (perf) {
      perf.addEventListener('click', function (ev) {
        var btn = ev.target.closest('[data-quality]');
        if (!btn) return;
        setQuality(btn.getAttribute('data-quality'));
      });
    }

    document.addEventListener('click', function (ev) {
      if (!perf || perf.hidden || !perfToggle) return;
      var tgt = ev.target;
      if (perf.contains(tgt) || perfToggle.contains(tgt)) return;
      setPerf(false);
    });

    document.addEventListener('hj:environment', function (ev) {
      renderWeather(ev.detail || null);
    });

    document.addEventListener('hj:langchange', function () {
      renderWeather(envState);
      renderStatus();
      if (activeTier) renderTier(activeTier);
      if (statsState) renderStats(statsState);
      syncChrome();
    });

    if (el.langToggle) {
      el.langToggle.addEventListener('click', function () {
        var sq = document.getElementById('sq-lang');
        if (sq) sq.click();
      });
    }
    if (el.themeToggle) {
      el.themeToggle.addEventListener('click', function () {
        var sq = document.getElementById('sq-theme');
        if (sq) sq.click();
        setTimeout(syncChrome, 60);
      });
    }
    document.addEventListener('hj:skinchange', syncChrome);

    document.addEventListener('visibilitychange', function () {
      if (!engine) return;
      engine.setActive(!document.hidden && visible);
    });

    window.addEventListener('pagehide', function () {
      if (engine) engine.stop();
    });
    window.addEventListener('pageshow', function (ev) {
      if (ev.persisted && engine && visible && !document.hidden) engine.setActive(true);
    });

    if (reducedMQ.addEventListener) {
      reducedMQ.addEventListener('change', function (ev) {
        reduce = ev.matches;
        if (engine) engine.setReduced(reduce);
        boot.classList.toggle('is-reduced', reduce);
      });
    }

    initMagnetic();
  }

  function init() {
    lockMain(true);
    body.classList.add('boot-open');
    renderWeather(window.HJ_ENV || null);
    renderStatus();
    syncChrome();
    startClock();
    loadArchiveCount();
    bind();
    bootEngine();
    if (reduce) boot.classList.add('is-reduced');
  }

  /* 由 page-shell 以 iframe 打开时（站内软导航）：首页封面已经看过一次，
     直接把封面收起，避免每次切换回首页都要求再次点击进入。 */
  function skipCover() {
    visible = false;
    entering = false;
    clearTimeout(hideTimer);
    boot.classList.add('is-hidden');
    boot.setAttribute('aria-hidden', 'true');
    boot.classList.remove('is-leaving');
    body.classList.remove('is-booting');
    body.classList.remove('boot-open');
    lockMain(false);
    if (engine && engineReady) engine.exit();
    if (engine) engine.setActive(false);
  }

  /* page-shell 覆盖宿主时（文档仍 visible）显式停掉 Three.js 渲染循环，
     返回宿主时若封面已收起则恢复。 */
  document.addEventListener('hj:shell', function (event) {
    var hidden = !!(event.detail && event.detail.hidden);
    if (hidden) {
      if (clockTimer) { clearInterval(clockTimer); clockTimer = 0; }
    } else if (!clockTimer) {
      startClock();
    }
    if (!engine || !engineReady) return;
    if (hidden) {
      engine.setActive(false);
    } else if (!document.hidden) {
      engine.setActive(visible);
    }
  });

  function start() {
    init();
    if (window.HJ_EMBED) skipCover();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
