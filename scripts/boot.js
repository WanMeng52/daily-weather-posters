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
  var weekDaysEl = document.getElementById('v4-week-days');
  var weekCityEl = document.getElementById('v4-week-city');
  var stageContext = document.getElementById('v4-stage-context');
  var gesturePanel = document.getElementById('v4-gesture-panel');
  var gestureToggleBtn = document.getElementById('v4-gesture-toggle');
  var gestureCloseBtn = document.getElementById('v4-gesture-close');
  var gestureVideo = document.getElementById('v4-gesture-video');
  var gestureCanvas = document.getElementById('v4-gesture-canvas');
  var gestureActionEl = document.getElementById('v4-gesture-action');
  var gestureStatusEl = document.getElementById('v4-gesture-status');
  var voicePanel = document.getElementById('v4-voice-panel');
  var voiceToggleBtn = document.getElementById('v4-voice-toggle');
  var voiceCloseBtn = document.getElementById('v4-voice-close');
  var voiceStatusEl = document.getElementById('v4-voice-status');
  var voiceLocalBtn = document.getElementById('v4-voice-local');
  var voiceInstallBtn = document.getElementById('v4-voice-install');
  var voiceOnlineBtn = document.getElementById('v4-voice-online');
  var voiceStopBtn = document.getElementById('v4-voice-stop');
  var voiceConsentEl = document.getElementById('v4-voice-consent');
  var voiceConsentOk = document.getElementById('v4-voice-consent-ok');
  var voiceConsentCancel = document.getElementById('v4-voice-consent-cancel');
  var sceneButtons = boot ? Array.prototype.slice.call(boot.querySelectorAll('.v4-scene-btn[data-scene]')) : [];
  var artLineA = document.getElementById('v4-art-line-a');
  var artLineB = document.getElementById('v4-art-line-b');
  var introBtn = document.getElementById('v4-intro-btn');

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
  var coverWeatherSeq = 0;
  var coverWeatherTimer = 0;
  var forecastDays = [];
  var previewIndex = -1;
  var activeTier = null;
  var statsState = null;
  var coverScene = 'EARTH';
  var coverIntro = false;
  var gestureOn = false;
  var voiceOn = false;
  var statusState = 'loading';
  var statusReason = '';
  var visible = true;
  var entering = false;
  var hideTimer = 0;
  var booting = false;
  var bootTimer = 0;
  var bootGeneration = 0;

  var SLIDE_MS = 900;
  var DEFAULT_COORD = '28.19°N / 112.98°E';
  var DEFAULT_CITY = 'CHANGSHA';
  var COVER_CITY = {
    id: 'changsha', zh: '长沙', en: 'Changsha',
    lat: 28.1941, lon: 112.9823, tz: 'Asia/Shanghai'
  };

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
    if (env && env.scope === 'unavailable') return t('v4_scene_unavailable');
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
    if (scope === 'unavailable') return 'v4_live_unavailable';
    return 'v4_live_live';
  }

  function scopeOf(env) {
    if (!env) return 'default';
    if (env.scope === 'forecast' || env.scope === 'archive' || env.scope === 'live'
      || env.scope === 'unavailable') return env.scope;
    return hasWeather(env) ? 'live' : 'default';
  }

  /* ---------------- weather readout ---------------- */

  function coverWxOf(code) {
    if (code == null || code === '') return 'clouds';
    var c = Number(code);
    if (!isFinite(c)) return 'clouds';
    if (c === 0) return 'clear';
    if (c <= 3) return 'clouds';
    if (c === 45 || c === 48) return 'fog';
    if (c >= 51 && c <= 67) return 'rain';
    if (c >= 71 && c <= 77) return 'snow';
    if (c >= 80 && c <= 82) return 'rain';
    if (c >= 85 && c <= 86) return 'snow';
    if (c >= 95) return 'storm';
    return 'clouds';
  }

  function coverWeatherUrl(city) {
    var W = window.HJ_WEATHER;
    if (W && typeof W.weatherUrl === 'function') {
      try { return W.weatherUrl(city); } catch (e) { /* use fixed URL below */ }
    }
    return 'https://api.open-meteo.com/v1/forecast'
      + '?latitude=' + city.lat + '&longitude=' + city.lon
      + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,'
      + 'wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,precipitation,'
      + 'snowfall,visibility,weather_code'
      + '&hourly=temperature_2m'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,'
      + 'precipitation_probability_max,wind_speed_10m_max,snowfall_sum,wind_gusts_10m_max'
      + '&forecast_days=7&timezone=auto';
  }

  function coverDaily(json) {
    var W = window.HJ_WEATHER;
    if (W && typeof W.mapDailyForecast === 'function') {
      try { return W.mapDailyForecast(json); } catch (e) { /* local mapper */ }
    }
    var d = (json && json.daily) || {};
    var dates = d.time || [];
    var codes = d.weather_code || [];
    var highs = d.temperature_2m_max || [];
    var lows = d.temperature_2m_min || [];
    var pops = d.precipitation_probability_max || [];
    var winds = d.wind_speed_10m_max || [];
    var snows = d.snowfall_sum || [];
    var gusts = d.wind_gusts_10m_max || [];
    var out = [];
    function n(v) { var x = Number(v); return v == null || v === '' || !isFinite(x) ? null : x; }
    for (var i = 0; i < dates.length && i < 7; i++) {
      if (!dates[i]) continue;
      var code = n(codes[i]);
      var hi = n(highs[i]);
      var lo = n(lows[i]);
      out.push({
        date: String(dates[i]), code: code, wx: coverWxOf(code),
        hi: hi, lo: lo, temp: hi,
        precip: n(pops[i]), precipProb: n(pops[i]),
        snow: n(snows[i]), gust: n(gusts[i]), wind: n(winds[i])
      });
    }
    return out;
  }

  function coverWeatherEnv(json) {
    var cur = (json && json.current) || {};
    var wx = coverWxOf(cur.weather_code);
    return {
      wx: wx, code: cur.weather_code,
      temp: cur.temperature_2m != null ? Math.round(cur.temperature_2m * 10) / 10 : null,
      hum: cur.relative_humidity_2m != null ? Math.round(cur.relative_humidity_2m) : null,
      wind: cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null,
      dir: cur.wind_direction_10m != null ? Math.round(cur.wind_direction_10m) : null,
      cloud: cur.cloud_cover != null ? Math.round(cur.cloud_cover) : null,
      precip: cur.precipitation != null ? Math.round(cur.precipitation * 10) / 10 : null,
      rain: cur.precipitation != null ? Math.round(cur.precipitation * 10) / 10 : null,
      snow: cur.snowfall != null ? Math.round(cur.snowfall * 10) / 10 : null,
      gust: cur.wind_gusts_10m != null ? Math.round(cur.wind_gusts_10m) : null,
      vis: cur.visibility != null ? Math.round(cur.visibility) : null,
      cond: SCENES[wx] ? SCENES[wx].zh.split(' / ')[0] : 'N/A',
      city: 'CHANGSHA', cityRaw: COVER_CITY.zh, cityId: COVER_CITY.id,
      lat: COVER_CITY.lat, lon: COVER_CITY.lon,
      timezone: (json && json.timezone) || COVER_CITY.tz,
      forecast: coverDaily(json),
      scope: 'live', source: 'open-meteo'
    };
  }

  function coverUnavailableEnv() {
    return {
      wx: '', temp: null, hum: null, wind: null, dir: null,
      city: 'CHANGSHA', cityRaw: COVER_CITY.zh, cityId: COVER_CITY.id,
      lat: COVER_CITY.lat, lon: COVER_CITY.lon,
      forecast: [], scope: 'unavailable', source: 'unavailable'
    };
  }

  function loadCoverWeather() {
    coverWeatherSeq += 1;
    var seq = coverWeatherSeq;
    if (coverWeatherTimer) clearTimeout(coverWeatherTimer);
    function unavailable() {
      if (seq !== coverWeatherSeq) return;
      if (coverWeatherTimer) clearTimeout(coverWeatherTimer);
      coverWeatherTimer = 0;
      renderWeather(coverUnavailableEnv());
    }
    if (typeof window.fetch !== 'function') {
      unavailable();
      return;
    }
    var ctrl = typeof window.AbortController === 'function' ? new window.AbortController() : null;
    if (ctrl) {
      coverWeatherTimer = setTimeout(function () {
        try { ctrl.abort(); } catch (e) { /* ignore */ }
        unavailable();
      }, 8000);
    }
    window.fetch(coverWeatherUrl(COVER_CITY), {
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      return r && r.ok ? r.json() : null;
    }).then(function (json) {
      if (seq !== coverWeatherSeq) return;
      if (coverWeatherTimer) clearTimeout(coverWeatherTimer);
      coverWeatherTimer = 0;
      var cur = json && json.current;
      if (!cur || cur.temperature_2m == null) {
        renderWeather(coverUnavailableEnv());
        return;
      }
      renderWeather(coverWeatherEnv(json));
    }).catch(function () {
      unavailable();
    });
  }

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

    if (engine) {
      engine.setWeather(envState);
      if (typeof engine.setCity === 'function' && (data.cityId || data.city)) {
        engine.setCity(data.cityId || data.city);
      }
    }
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
    if (weekDaysEl) weekDaysEl.textContent = '';
    var liveCity = (liveEnv && (liveEnv.cityRaw || liveEnv.city)) ||
      (envState && (envState.cityRaw || envState.city)) || '长沙';
    if (weekCityEl) weekCityEl.textContent = String(liveCity);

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

      if (weekDaysEl) {
        var wbtn = document.createElement('button');
        wbtn.type = 'button';
        wbtn.className = 'v4-week__day' + (index === previewIndex ? ' is-on' : '');
        wbtn.setAttribute('aria-pressed', index === previewIndex ? 'true' : 'false');
        wbtn.setAttribute('aria-label', dayLabel(index, day.date) + ' · ' +
          shortScene(day.wx) + ' · ' + degree(day.hi) + ' / ' + degree(day.lo));
        var wname = document.createElement('span');
        wname.textContent = dayLabel(index, day.date);
        var wcond = document.createElement('b');
        wcond.textContent = shortScene(day.wx);
        var wtemp = document.createElement('small');
        wtemp.textContent = degree(day.hi) + ' / ' + degree(day.lo);
        wbtn.appendChild(wname);
        wbtn.appendChild(wcond);
        wbtn.appendChild(wtemp);
        wbtn.addEventListener('click', function () { selectForecast(index); });
        weekDaysEl.appendChild(wbtn);
      }
    });

    if (weekDaysEl && forecastDays.length === 0) {
      var empty = document.createElement('span');
      empty.className = 'v4-week__empty';
      empty.textContent = lang() === 'en' ? 'Waiting for the seven-day forecast' : '等待七日预报数据';
      weekDaysEl.appendChild(empty);
    }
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

  function disposeCoverResources() {
    /* Invalidate any in-flight dynamic import / init before releasing. */
    bootGeneration++;
    booting = false;
    if (bootTimer) {
      clearTimeout(bootTimer);
      bootTimer = 0;
    }
    if (engine && typeof engine.dispose === 'function') {
      try { engine.dispose(); } catch (err) { /* 释放失败不阻断导航 */ }
    }
    /* forceContextLoss() permanently retires the canvas' WebGL context. Swap
       in a fresh canvas so returning to the cover can initialise a new engine
       instead of trying to reuse a dead context. */
    if (canvas && canvas.parentNode) {
      var freshCanvas = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(freshCanvas, canvas);
      canvas = freshCanvas;
    }
    engine = null;
    engineReady = false;
    window.__hjWeatherEngine = null;
  }

  function finishEnter() {
    clearTimeout(hideTimer);
    hideTimer = 0;
    visible = false;
    entering = false;
    boot.classList.remove('is-entering');
    boot.classList.add('is-hidden');
    boot.classList.add('is-leaving');
    boot.style.removeProperty('--exit-opacity');
    boot.setAttribute('aria-hidden', 'true');
    body.classList.remove('is-booting');
    body.classList.remove('boot-open');
    lockMain(false);
    disposeCoverResources();
  }

  function enterSite() {
    if (entering) return;
    if (!visible) return;
    entering = true;
    closeCoverMediaPanels();
    updateCoverGesture({ state: 'idle' });
    if (enterBtn && typeof enterBtn.blur === 'function') enterBtn.blur();
    clearTimeout(hideTimer);

    /* V8.2.2: the normal path reuses the live engine for the push-in camera
       and particle dissolve. Reduced motion, static fallback and failed
       engines take the short fade below. */
    if (!reduce && statusState !== 'static' && engine && engineReady && typeof engine.exitCinematic === 'function') {
      var pushSettled = false;
      var finishFromPush = function (result) {
        if (pushSettled) return;
        pushSettled = true;
        clearTimeout(hideTimer);
        if (result && result.ok) {
          finishEnter();
          return;
        }
        boot.classList.remove('is-entering');
        boot.style.removeProperty('--exit-opacity');
        boot.classList.add('is-leaving');
        hideTimer = setTimeout(finishEnter, 320);
      };
      boot.classList.add('is-entering');
      hideTimer = setTimeout(function () {
        finishFromPush({ ok: false, reason: 'TRANSITION_TIMEOUT' });
      }, 2600);
      Promise.resolve(engine.exitCinematic(1500)).then(finishFromPush, function () {
        finishFromPush({ ok: false, reason: 'TRANSITION_ERROR' });
      });
      return;
    }

    if (engine && engineReady) {
      try { engine.exit(); } catch (err) { /* 释放失败不阻断导航 */ }
    }
    boot.classList.add('is-leaving');
    hideTimer = setTimeout(finishEnter, reduce ? 0 : 320);
  }

  function setVisible(next) {
    if (entering) return;
    if (next === visible && !(next && boot.classList.contains('is-leaving'))) return;
    clearTimeout(hideTimer);
    entering = false;
    if (!next) {
      enterSite();
      return;
    }

    visible = true;
    window.scrollTo(0, 0);
    boot.classList.remove('is-hidden');
    boot.classList.remove('is-entering');
    boot.removeAttribute('aria-hidden');
    body.classList.add('is-booting');
    body.classList.add('boot-open');
    lockMain(true);
    /* Returning to the cover always restores its fixed Changsha reading. */
    loadCoverWeather();
    if (engine) engine.setActive(true);
    else if (!engineReady) {
      /* Cover GPU resources were released on the last enter; boot a fresh
         engine for the return visit. */
      statusState = 'loading';
      statusReason = '';
      renderStatus();
      bootEngine();
    }
    /* V8.2.1: the public cover always re-opens on the clean particle Earth. */
    if (engine && engineReady && engine.setScene) engine.setScene('EARTH');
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
    if (booting || engine || engineReady) return;
    if (!canvas) {
      markStatic('NO_CANVAS');
      return;
    }

    booting = true;
    var generation = ++bootGeneration;
    var settled = false;
    function fail(err) {
      if (settled || generation !== bootGeneration) return;
      settled = true;
      booting = false;
      if (bootTimer) {
        clearTimeout(bootTimer);
        bootTimer = 0;
      }
      try { if (engine && engine.dispose) engine.dispose(); } catch (e) { /* ignore */ }
      engine = null;
      engineReady = false;
      window.__hjWeatherEngine = null;
      markStatic(err && err.message ? err.message : 'ENGINE_INIT_FAILED');
      /* Diagnostics only — the CSS installation is the user-facing fallback. */
      if (window.console && console.warn) {
        console.warn('[V4] 3D engine unavailable, using static visual:', err);
      }
    }
    /* A hung CDN import or a stalled WebGL init must not leave the opening
       seed frozen forever: fall back to the CSS installation instead. */
    bootTimer = setTimeout(function () { fail(new Error('ENGINE_INIT_TIMEOUT')); }, 12000);

    /* V4.6.8 remains a one-query fallback for comparison and rollback:
       ?engine=v468 loads the original liquid installation untouched. */
    var legacy = /(?:[?&])engine=v468(?:[&#]|$)/.test(window.location.search);
    var modulePath = legacy ? 'scripts/v4/engine.js?v=469' : 'scripts/particle-lab/cover.js?v=8300';
    import(new URL(modulePath, document.baseURI).href).then(function (mod) {
      if (settled || generation !== bootGeneration) return;
      if (mod.researchButton && sceneButtons.length === 2) {
        var localButton = mod.researchButton(boot, true);
        if (localButton) {
          sceneButtons.push(localButton);
          localButton.addEventListener('click', function () {
            if (engineReady && engine) engine.setScene('REGION');
          });
        }
      }
      var Engine = mod.WeatherEngine || mod.default;
      if (typeof Engine !== 'function') throw new Error('ENGINE_EXPORT_MISSING');

      engine = new Engine(canvas, {
        reduced: reduce,
        autoIntro: false,
        weather: envState,
        city: 'changsha',
        onWeatherRequest: loadCoverWeather,
        gestureVideo: gestureVideo,
        gestureCanvas: gestureCanvas,
        onExitProgress: function (progress) {
          if (!entering || generation !== bootGeneration) return;
          var t = Math.max(0, Math.min(1, (progress - 0.72) / 0.28));
          boot.style.setProperty('--exit-opacity', 1 - t * t * (3 - 2 * t));
        },
        onStatus: function (s) {
          if (generation !== bootGeneration) return;
          if (s && s.state === 'static') {
            closeCoverMediaPanels();
            if (engine && engine.releaseMedia) engine.releaseMedia();
          }
          statusState = s && s.state ? s.state : 'loading';
          statusReason = s && s.reason ? String(s.reason) : '';
          renderStatus();
        },
        onTier: function (tier) {
          renderTier(tier);
        },
        onStats: renderStats,
        onSceneChange: updateCoverScene,
        onIntroState: updateCoverIntro,
        onVoiceState: updateCoverVoice,
        onVoiceInterim: function (text) {
          if (voiceOn) setVoiceStatus('识别中：' + String(text || '').slice(0, 40));
        },
        onVoiceMessage: coverVoiceMessage,
        onGestureState: updateCoverGesture,
        onGestureHands: function (info) {
          if (gestureActionEl && info && info.action && info.action.label) {
            gestureActionEl.textContent = info.action.label;
          }
        }
      });

      window.__hjWeatherEngine = engine;
      if (!visible || document.hidden || window.HJ_SHELL_HIDDEN) engine.setActive(false);
      window.__hjCoverParticles = {
        start: function () { if (engine && visible && !document.hidden) engine.start(); },
        stop: function () { if (engine) engine.stop(); },
        pause: function () { if (engine) engine.setActive(false); },
        resume: function () { if (engine && visible && !document.hidden) engine.setActive(true); },
        setWeather: function (env) { if (engine) engine.setWeather(env); },
        repaint: function () { if (engine) engine.repaint(); }
      };

      return engine.init().then(function () {
        if (settled || generation !== bootGeneration) return;
        settled = true;
        booting = false;
        if (bootTimer) {
          clearTimeout(bootTimer);
          bootTimer = 0;
        }
        engineReady = true;
        if (envState) engine.setWeather(envState);
        if (desiredMode) engine.setMode(desiredMode);
        if (document.hidden || window.HJ_SHELL_HIDDEN) engine.setActive(false);
      });
    }).catch(function (err) {
      fail(err);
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

  /* ---------------- formal cover: three scales + optional media ---------------- */

  function updateCoverScene(state) {
    if (!state) return;
    coverScene = state.target || state.scene || coverScene;
    boot.setAttribute('data-scene', coverScene);
    if (artLineA) {
      artLineA.textContent = coverScene;
      artLineA.parentElement.setAttribute('aria-label', coverScene + ' FIELD');
    }
    if (artLineB) artLineB.textContent = 'FIELD';
    sceneButtons.forEach(function (btn) {
      if (btn.getAttribute('data-scene') === 'REGION') btn.hidden = !(engine && engine.engine && engine.engine.hasRegion);
      var on = btn.getAttribute('data-scene') === coverScene;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (stageContext) {
      var labels = {
        EARTH: 'EARTH · 粒子地球与海洋',
        TERRAIN: 'FROM EARTH TO HERE · 地形粒子场'
      };
      stageContext.textContent = labels[coverScene] || labels.EARTH;
    }
  }

  function updateCoverIntro(state) {
    coverIntro = !!(state && state.playing);
    if (!introBtn) return;
    var label = introBtn.querySelector('span');
    var small = introBtn.querySelector('small');
    if (label) {
      label.textContent = coverIntro ? '跳过开场' : (reduce ? '减少动效' : '重播开场');
    }
    if (small) small.textContent = coverIntro ? 'SKIP' : 'REPLAY';
    introBtn.disabled = !!reduce;
    introBtn.setAttribute('aria-label', coverIntro ? '跳过开场动画' : '重播开场动画');
  }

  function setVoiceStatus(text) {
    if (voiceStatusEl) voiceStatusEl.textContent = text;
  }

  function updateCoverVoice(state, detail) {
    var s = state || {};
    var d = detail || {};
    voiceOn = !!(s.active || s.starting);
    if (voiceToggleBtn) voiceToggleBtn.classList.toggle('is-live', voiceOn);
    if (voiceStopBtn) voiceStopBtn.hidden = !voiceOn;
    if (voiceLocalBtn) voiceLocalBtn.disabled = voiceOn;
    if (voiceOnlineBtn) voiceOnlineBtn.disabled = voiceOn;
    if (s.phase === 'installing') {
      setVoiceStatus('正在下载设备端中文语音包…');
    } else if (s.starting) {
      setVoiceStatus('正在启动语音识别…');
    } else if (s.active) {
      setVoiceStatus(s.mode === 'local'
        ? '正在聆听（设备端） · 请说指令，不录音存储'
        : '正在聆听（在线浏览器服务） · 音频会发送至浏览器服务');
    } else if (s.phase === 'error') {
      if (s.error === 'local-unsupported') {
        setVoiceStatus('当前浏览器不支持设备端中文识别，可使用在线识别（需单独同意）');
      }
    } else if (d.stopped || d.ended) {
      setVoiceStatus('已停止 · 麦克风已释放');
    }
    if (d.installed === true) setVoiceStatus('设备端中文语音包已安装，可点击“设备端识别”');
    if (d.installed === false || d.error) setVoiceStatus('设备端语音包暂不可用，可改用在线识别（需单独同意）');
  }

  function coverVoiceMessage(info) {
    if (!info) return;
    setVoiceStatus(String(info.text || ''));
  }

  function updateCoverGesture(info) {
    var s = info || {};
    gestureOn = !!s.active;
    if (gestureToggleBtn) gestureToggleBtn.classList.toggle('is-live', gestureOn);
    if (!gestureStatusEl) return;
    if (s.state === 'requesting') {
      gestureStatusEl.textContent = '等待摄像头授权…';
    } else if (s.active) {
      var backend = s.backend ? ' · ' + String(s.backend) : '';
      gestureStatusEl.textContent = '本地识别中 · ' + (s.hands || 0) + ' 只手' + backend;
    } else if (s.state === 'unsupported' || s.state === 'denied' || s.state === 'error') {
      gestureStatusEl.textContent = '摄像头不可用 · ' + (s.message || '请检查浏览器权限，仍可使用鼠标、键盘和语音');
    } else if (s.state === 'idle') {
      gestureStatusEl.textContent = '摄像头未启用 · 仅本地处理，不上传画面';
    } else if (s.message) {
      gestureStatusEl.textContent = String(s.message);
    }
  }

  var voiceRequest = 0;
  function invalidateVoice() {
    voiceRequest++;
    if (voiceInstallBtn) voiceInstallBtn.disabled = false;
    if (voiceConsentEl) voiceConsentEl.hidden = true;
    voiceConsentPending = false;
  }

  function voiceCurrent(owner, ticket) {
    return ticket === voiceRequest && owner === engine && engineReady && visible && !entering &&
      !document.hidden && !window.HJ_SHELL_HIDDEN && voicePanel && !voicePanel.hidden;
  }

  function closeCoverMediaPanels() {
    invalidateVoice();
    if (gesturePanel) gesturePanel.hidden = true;
    if (voicePanel) voicePanel.hidden = true;
    if (voiceConsentEl) voiceConsentEl.hidden = true;
    voiceConsentPending = false;
    if (gestureToggleBtn) gestureToggleBtn.setAttribute('aria-expanded', 'false');
    if (voiceToggleBtn) voiceToggleBtn.setAttribute('aria-expanded', 'false');
    if (gestureToggleBtn) gestureToggleBtn.classList.remove('is-live');
    if (voiceToggleBtn) voiceToggleBtn.classList.remove('is-live');
    gestureOn = false;
    voiceOn = false;
  }

  var voiceConsentPending = false;

  function bindCoverControls() {
    sceneButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!engineReady || !engine || typeof engine.setScene !== 'function') return;
        engine.setScene(btn.getAttribute('data-scene'));
      });
    });

    if (introBtn) {
      introBtn.addEventListener('click', function () {
        if (!engineReady || !engine) return;
        if (coverIntro) engine.skipIntro();
        else engine.startIntro(true);
      });
    }

    if (gestureToggleBtn) {
      gestureToggleBtn.addEventListener('click', function () {
        if (!gesturePanel) return;
        var open = gesturePanel.hidden;
        gesturePanel.hidden = !open;
        gestureToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
          if (engineReady && engine && typeof engine.enableGesture === 'function') {
            updateCoverGesture({ state: 'requesting' });
            engine.enableGesture();
          } else {
            updateCoverGesture({ state: 'unsupported', message: '引擎尚未就绪，请稍后再试' });
          }
        } else if (engine && typeof engine.disableGesture === 'function') {
          engine.disableGesture(true);
          updateCoverGesture({ state: 'idle' });
        }
      });
    }
    if (gestureCloseBtn) {
      gestureCloseBtn.addEventListener('click', function () {
        if (gesturePanel) gesturePanel.hidden = true;
        if (gestureToggleBtn) gestureToggleBtn.setAttribute('aria-expanded', 'false');
        if (engine && typeof engine.disableGesture === 'function') engine.disableGesture(true);
        if (gestureToggleBtn) gestureToggleBtn.classList.remove('is-live');
        updateCoverGesture({ state: 'idle' });
      });
    }

    if (voiceToggleBtn) {
      voiceToggleBtn.addEventListener('click', function () {
        if (!voicePanel) return;
        var open = voicePanel.hidden;
        voicePanel.hidden = !open;
        voiceToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (!open) invalidateVoice();
        if (!open && engine && typeof engine.voiceStop === 'function') engine.voiceStop();
      });
    }
    if (voiceCloseBtn) {
      voiceCloseBtn.addEventListener('click', function () {
        invalidateVoice();
        if (voicePanel) voicePanel.hidden = true;
        if (voiceToggleBtn) voiceToggleBtn.setAttribute('aria-expanded', 'false');
        if (engine && typeof engine.voiceStop === 'function') engine.voiceStop();
        if (voiceConsentEl) voiceConsentEl.hidden = true;
        voiceConsentPending = false;
      });
    }
    if (voiceLocalBtn) {
      voiceLocalBtn.addEventListener('click', function () {
        if (!engineReady || !engine || typeof engine.voiceProbeLocal !== 'function') return;
        setVoiceStatus('正在检查设备端中文语音包…');
        invalidateVoice();
        var owner = engine, ticket = voiceRequest;
        owner.voiceProbeLocal().then(function (status) {
          if (status === 'cancelled' || !voiceCurrent(owner, ticket)) return;
          if (status === 'available') {
            owner.voiceStart(true);
          } else if (status === 'downloadable' || status === 'downloading') {
            if (voiceInstallBtn) voiceInstallBtn.hidden = false;
            setVoiceStatus(status === 'downloading'
              ? '设备端中文语音包正在下载，请稍候…'
              : '设备端中文语音包尚未下载，可点击“下载中文语音包”');
          } else {
            setVoiceStatus('当前浏览器不支持设备端中文识别（不代表离线识别）；可使用在线识别，需单独同意');
          }
        });
      });
    }
    if (voiceInstallBtn) {
      voiceInstallBtn.addEventListener('click', function () {
        if (!engine || typeof engine.voiceInstallLocal !== 'function') return;
        invalidateVoice();
        var owner = engine, ticket = voiceRequest;
        voiceInstallBtn.disabled = true;
        owner.voiceInstallLocal().then(function (ok) {
          if (!voiceCurrent(owner, ticket)) return;
          voiceInstallBtn.disabled = false;
          if (ok) setVoiceStatus('设备端中文语音包已安装，可点击“设备端识别”');
          else setVoiceStatus('语音包安装未完成，可重试或使用在线识别（需单独同意）');
        });
      });
    }
    if (voiceOnlineBtn) {
      voiceOnlineBtn.addEventListener('click', function () {
        if (!voiceConsentEl) return;
        invalidateVoice();
        voiceConsentPending = true;
        voiceConsentEl.hidden = false;
      });
    }
    if (voiceConsentOk) {
      voiceConsentOk.addEventListener('click', function () {
        if (!voiceConsentPending || !voiceCurrent(engine, voiceRequest)) return;
        voiceConsentPending = false;
        if (voiceConsentEl) voiceConsentEl.hidden = true;
        if (!engineReady || !engine || typeof engine.voiceStart !== 'function') {
          setVoiceStatus('语音引擎尚未就绪，请稍后再试');
          return;
        }
        setVoiceStatus('已同意本次在线识别 · 正在启动…');
        engine.voiceStart(false);
      });
    }
    if (voiceConsentCancel) {
      voiceConsentCancel.addEventListener('click', function () {
        voiceConsentPending = false;
        if (voiceConsentEl) voiceConsentEl.hidden = true;
        setVoiceStatus('已取消在线识别 · 麦克风未启动');
      });
    }
    if (voiceStopBtn) {
      voiceStopBtn.addEventListener('click', function () {
        invalidateVoice();
        if (engine && typeof engine.voiceStop === 'function') engine.voiceStop();
      });
    }
  }

  function bind() {
    if (enterBtn) enterBtn.addEventListener('click', enterSite);

    document.addEventListener('keydown', function (ev) {
      if (visible && !entering && !document.hidden && !window.HJ_SHELL_HIDDEN && engineReady && engine &&
          engine.command && !ev.repeat && !ev.altKey && !ev.metaKey && !ev.ctrlKey &&
          !/input|textarea|select/i.test(ev.target.tagName)) {
        var targets = { KeyE: 'EARTH', KeyR: 'REGION', KeyT: 'TERRAIN' };
        if (targets[ev.code]) engine.setScene(targets[ev.code]);
        if (ev.code === 'ArrowUp' || ev.code === 'ArrowDown') {
          ev.preventDefault();
          engine.command(ev.code === 'ArrowUp' ? 'sceneNext' : 'scenePrev');
        }
      }
      if (ev.key !== 'Escape' || !visible || window.HJ_SHELL_HIDDEN) return;
      if ((gesturePanel && !gesturePanel.hidden) || (voicePanel && !voicePanel.hidden)) {
        if (engine && typeof engine.voiceStop === 'function') engine.voiceStop();
        if (engine && typeof engine.disableGesture === 'function') engine.disableGesture(true);
        closeCoverMediaPanels();
        updateCoverGesture({ state: 'idle' });
        return;
      }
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
      /* The formal cover is fixed to Changsha. The main site's visitor city
         must never replace the cover weather (and vice versa). */
      if (!ev || !visible) return;
    });

    window.addEventListener('hj:langchange', function () {
      renderWeather(envState);
      renderStatus();
      if (activeTier) renderTier(activeTier);
      if (statsState) renderStats(statsState);
      syncChrome();
    });

    if (el.langToggle) {
      el.langToggle.addEventListener('click', function () {
        if (window.HJ_I18N) window.HJ_I18N.toggle();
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
      if (document.hidden) closeCoverMediaPanels();
      engine.setActive(!document.hidden && visible && !window.HJ_SHELL_HIDDEN);
    });

    window.addEventListener('pagehide', function () {
      if (engine) {
        engine.stop();
        if (typeof engine.releaseMedia === 'function') engine.releaseMedia();
        closeCoverMediaPanels();
      }
    });
    window.addEventListener('pageshow', function (ev) {
      if (ev.persisted && engine && visible && !document.hidden && !window.HJ_SHELL_HIDDEN) engine.setActive(true);
    });

    if (reducedMQ.addEventListener) {
      reducedMQ.addEventListener('change', function (ev) {
        reduce = ev.matches;
        if (engine) engine.setReduced(reduce);
        boot.classList.toggle('is-reduced', reduce);
      });
    }

    bindCoverControls();
    initMagnetic();
  }

  function init() {
    lockMain(true);
    body.classList.add('boot-open');
    /* Fixed Changsha cover: don't inherit a visitor-selected city. */
    renderWeather(null);
    loadCoverWeather();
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
    boot.classList.add('is-leaving');
    boot.style.removeProperty('--exit-opacity');
    boot.setAttribute('aria-hidden', 'true');
    boot.classList.remove('is-leaving');
    body.classList.remove('is-booting');
    body.classList.remove('boot-open');
    lockMain(false);
    boot.classList.remove('is-entering');
    if (engine && engineReady) engine.exit();
    if (engine) engine.setActive(false);
    disposeCoverResources();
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
    if (hidden) closeCoverMediaPanels();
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
