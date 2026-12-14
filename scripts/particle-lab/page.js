/* ==========================================================================
   HJ.FORM V4.9b · page controller
   Owns the DOM, the live weather request and the human-readable telemetry.
   The sculpture itself lives in engine.js; the field law in field.js.
   ========================================================================== */

import { ParticleEngine, THREE_VERSION } from './engine.js';
import {
  presetWeather,
  normalizeWeather,
  wxOf,
  qualityLabel
} from './field.js';

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;

const WEATHER_TEXT = {
  clear: '晴 / CLEAR',
  clouds: '阴 / OVERCAST',
  rain: '雨 / RAIN',
  snow: '雪 / SNOW',
  storm: '雷暴 / STORM',
  fog: '雾 / FOG'
};

const MODE_TEXT = {
  FLOW: 'FLOW · 自然流动',
  DISTURB: 'DISTURB · 局部扰动',
  ORBIT: 'ORBIT · 拖动观察',
  DISSOLVE: 'DISSOLVE · 解构扩散',
  GATHER: 'GATHER · 重新聚合'
};

const LIVE_URL = 'https://api.open-meteo.com/v1/forecast'
  + '?latitude=28.2282&longitude=112.9388'
  + '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,'
  + 'cloud_cover,wind_speed_10m,wind_direction_10m'
  + '&timezone=Asia%2FShanghai';

const app = {
  engine: null,
  active: 'clouds',
  live: false,
  ready: false,
  liveSeq: 0
};

function setText(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

function fmt(n, digits) {
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(digits == null ? 0 : digits);
}

function countText(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—';
}

function setActiveWeather(key) {
  app.active = key;
  const buttons = document.querySelectorAll('[data-weather]');
  for (let i = 0; i < buttons.length; i += 1) {
    const b = buttons[i];
    const on = b.getAttribute('data-weather') === key;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function paintWeather(env, sourceLabel) {
  const w = normalizeWeather(env);
  setText('wx-name', WEATHER_TEXT[w.wx] || '阴 / OVERCAST');
  setText('wx-temp', w.temp == null ? '—' : fmt(w.temp, 1) + '°');
  setText('wx-hum', w.hum == null ? '—' : fmt(w.hum, 0) + '%');
  setText('wx-wind', w.wind == null ? '—' : fmt(w.wind, 1) + ' km/h');
  setText('wx-city', w.city || '长沙');
  setText('wx-source', sourceLabel);
}

function enableControls(on) {
  const nodes = document.querySelectorAll('[data-needs-engine]');
  for (let i = 0; i < nodes.length; i += 1) nodes[i].disabled = !on;
}

function showFallback(message) {
  document.documentElement.setAttribute('data-ready', 'error');
  const loader = $('pl-loader');
  if (loader) loader.classList.add('is-done');
  const fallback = $('pl-fallback');
  if (fallback) fallback.hidden = false;
  setText('fallback-msg', message || '当前设备无法建立 WebGL2 粒子场。');
  const canvas = $('field-canvas');
  if (canvas) canvas.style.opacity = '0';
}

function onReady(info) {
  app.ready = true;
  document.documentElement.setAttribute('data-ready', 'true');
  const loader = $('pl-loader');
  if (loader) {
    loader.classList.add('is-done');
    setTimeout(() => { loader.hidden = true; }, 900);
  }
  setText('three-version', 'THREE ' + (info.three || THREE_VERSION) + ' · MIT');
  setText('particles', countText(info.count));
  enableControls(true);
}

function onStats(s) {
  setText('fps', fmt(s.fps, 0));
  setText('frame', fmt(s.frameMs, 1));
  setText('particles', countText(s.active) + ' / ' + countText(s.count));
  setText('dpr', fmt(s.dpr, 2));
  setText('gov', qualityLabel(s.quality));
  setText('state', MODE_TEXT[s.mode] || s.mode);
  setText('morph', s.morph > 0.015 ? 'TRANSITION ' + Math.round(s.morph * 100) + '%' : 'STABLE');
  setText('fps-mini', fmt(s.fps, 0));
  const canvas = $('field-canvas');
  if (canvas) setText('res', canvas.width + '×' + canvas.height);
}

function onMode(mode) {
  setText('state', MODE_TEXT[mode] || mode);
  document.documentElement.setAttribute('data-mode', mode.toLowerCase());
}

function onWeather(target) {
  const w = target.weather;
  paintWeather(w, w.source === 'Open-Meteo'
    ? 'LIVE · OPEN-METEO'
    : 'PREVIEW · 连续过渡');
  if (w.hasData) {
    setText('wx-time', 'UPDATED ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
  }
}

function setPreset(key, userInitiated) {
  if (!app.engine) return;
  app.liveSeq += 1;
  const env = app.engine.setPreset(key);
  app.live = false;
  paintWeather(env, 'PREVIEW · 连续过渡');
  setActiveWeather(key);
  if (userInitiated) setText('wx-time', 'LOCAL PREVIEW');
}

async function loadLive(userInitiated) {
  if (!app.engine) return;
  const seq = ++app.liveSeq;
  const previous = app.active;
  if (userInitiated) {
    setActiveWeather('live');
    setText('wx-source', 'SYNC · OPEN-METEO');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(LIVE_URL, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    const c = json && json.current;
    if (!c || !Number.isFinite(Number(c.temperature_2m))) throw new Error('NO_CURRENT_WEATHER');
    if (seq !== app.liveSeq) return;

    const env = {
      temp: Number(c.temperature_2m),
      hum: Number(c.relative_humidity_2m),
      wind: Number(c.wind_speed_10m),
      dir: Number(c.wind_direction_10m),
      cloud: Number(c.cloud_cover),
      precip: Number(c.precipitation),
      wx: wxOf(c.weather_code),
      code: c.weather_code,
      city: '长沙',
      source: 'Open-Meteo'
    };
    app.engine.setWeather(env);
    app.live = true;
    paintWeather(env, 'LIVE · OPEN-METEO');
    setActiveWeather('live');
    setText('wx-time', 'UPDATED ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
  } catch (err) {
    if (seq !== app.liveSeq) return;
    app.live = false;
    setText('wx-source', 'OFFLINE · 保持预览天气');
    if (userInitiated) {
      if (previous === 'live') setPreset('clouds', false);
      else setActiveWeather(previous || 'clouds');
    }
    if (window.console && console.warn) {
      console.warn('[particle-lab] live weather unavailable:', err && err.message);
    }
  } finally {
    clearTimeout(timer);
  }
}

function bindControls() {
  const weatherButtons = document.querySelectorAll('[data-weather]');
  for (let i = 0; i < weatherButtons.length; i += 1) {
    weatherButtons[i].addEventListener('click', () => {
      const key = weatherButtons[i].getAttribute('data-weather');
      if (key === 'live') loadLive(true);
      else setPreset(key, true);
    });
  }

  const tierButtons = document.querySelectorAll('[data-count]');
  for (let i = 0; i < tierButtons.length; i += 1) {
    tierButtons[i].addEventListener('click', () => {
      if (!app.engine) return;
      const n = Number(tierButtons[i].getAttribute('data-count'));
      app.engine.setCount(n);
      for (let j = 0; j < tierButtons.length; j += 1) {
        tierButtons[j].classList.toggle('is-active', tierButtons[j] === tierButtons[i]);
        tierButtons[j].setAttribute('aria-pressed', tierButtons[j] === tierButtons[i] ? 'true' : 'false');
      }
      setText('particles', countText(n) + ' / ' + countText(n));
      setText('tier-note', 'TIER · ' + countText(n));
    });
  }

  const hold = $('hold-btn');
  if (hold) {
    const stop = (e) => {
      if (e) e.preventDefault();
      hold.classList.remove('is-holding');
      if (app.engine) app.engine.holdEnd();
    };
    hold.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!app.engine) return;
      try { hold.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      hold.classList.add('is-holding');
      app.engine.holdStart();
    });
    hold.addEventListener('pointerup', stop);
    hold.addEventListener('pointercancel', stop);
    hold.addEventListener('lostpointercapture', stop);
    hold.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      if (e.repeat) return;
      hold.classList.add('is-holding');
      if (app.engine) app.engine.holdStart();
    });
    hold.addEventListener('keyup', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      stop(e);
    });
  }

  const hudToggle = $('hud-toggle');
  if (hudToggle) {
    hudToggle.addEventListener('click', () => {
      const root = document.documentElement;
      const off = root.getAttribute('data-hud') === 'off';
      root.setAttribute('data-hud', off ? 'on' : 'off');
      hudToggle.setAttribute('aria-pressed', off ? 'true' : 'false');
      setText('hud-label', off ? 'HUD ON' : 'HUD OFF');
    });
  }

  const onKey = (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    if (e.code === 'Digit1') setPreset('clear', true);
    else if (e.code === 'Digit2') setPreset('clouds', true);
    else if (e.code === 'Digit3') setPreset('rain', true);
    else if (e.code === 'Digit4') setPreset('snow', true);
    else if (e.code === 'Digit5') setPreset('storm', true);
    else if (e.code === 'Digit6') setPreset('fog', true);
    else if (e.code === 'KeyL') loadLive(true);
    else if (e.code === 'KeyD') {
      const root = document.documentElement;
      const off = root.getAttribute('data-hud') === 'off';
      root.setAttribute('data-hud', off ? 'on' : 'off');
      if (hudToggle) {
        hudToggle.setAttribute('aria-pressed', off ? 'true' : 'false');
        setText('hud-label', off ? 'HUD ON' : 'HUD OFF');
      }
    }
    else if (e.code === 'Escape' && app.engine) app.engine.holdEnd();
    else if (e.code === 'Space' && e.target !== hold && !e.repeat && app.engine) {
      if (tag !== 'button' && tag !== 'a') {
        e.preventDefault();
        app.engine.holdStart();
      }
    }
  };
  const onKeyUp = (e) => {
    if (e.code === 'Space' && app.engine && e.target !== hold) {
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag !== 'button' && tag !== 'a') {
        e.preventDefault();
        app.engine.holdEnd();
      }
    }
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
}

async function boot() {
  const canvas = $('field-canvas');
  const initial = presetWeather('clouds');
  paintWeather(initial, 'PREVIEW · 连续过渡');
  setActiveWeather('clouds');

  if (!window.WebGL2RenderingContext) {
    showFallback('此浏览器没有 WebGL2。粒子雕塑需要硬件 WebGL2 画布。');
    return;
  }

  try {
    app.engine = new ParticleEngine(canvas, {
      reduced: reduceMotion,
      weather: initial,
      onStatus: (s) => {
        if (s.state === 'ready') onReady(s);
        if (s.state === 'lost') showFallback('WebGL 上下文已丢失。刷新页面重建粒子场。');
      },
      onStats,
      onMode,
      onWeather,
      onTier: (t) => setText('tier-note', 'TIER · ' + countText(t.count))
    });
    await app.engine.init();
    window.__particleLab = {
      version: '4.9b',
      engine: app.engine,
      setWeather: (env) => app.engine.setWeather(env),
      setPreset: (key) => setPreset(key, true),
      dispose: () => app.engine.dispose()
    };
    bindControls();

    /* Live weather is a quiet enrichment: the preview shape is already
       complete, so a blocked network never leaves the piece blank. */
    setTimeout(() => loadLive(false), 450);
  } catch (err) {
    if (app.engine) {
      try { app.engine.dispose(); } catch (disposeError) { /* best effort */ }
      app.engine = null;
    }
    const message = err && err.message === 'WEBGL2_UNAVAILABLE'
      ? '无法创建 WebGL2 画布。请检查浏览器硬件加速设置。'
      : '粒子引擎未能启动（' + (err && err.message ? err.message : 'unknown') + '）。';
    showFallback(message);
    if (window.console && console.error) console.error('[particle-lab]', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
