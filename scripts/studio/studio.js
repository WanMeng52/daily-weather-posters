/**
 * HJ-POSTER STUDIO · UI controller
 *
 * Browser entry for the studio panel inside resources.html.
 * Owns: parameter state, preset selection, debounced regeneration,
 * canvas fit/zoom, PNG + SVG export, persistence, teardown-safe listeners.
 *
 * All generation lives in engine.js (pure) and render.js (pure projections).
 */

import {
  ALGORITHMS,
  ALGO_ORDER,
  COLOR_DEFS,
  DEFAULT_SEED,
  PARAM_DEFS,
  SIZE_OPTIONS,
  buildScene,
  defaultsFor,
  normalizeParams,
  normalizeSeed,
  presetList,
  randomizeArtwork,
  resolvePreset,
  sizeById
} from './engine.js?v=4.4.2';
import { paintScene, sceneToSVG } from './render.js?v=4.4.2';

const STORAGE_KEY = 'hjstudio.v1';
const presetThumbCache = new Map();

/* -------------------------------------------------------------------------- */
/* State                                                                       */
/* -------------------------------------------------------------------------- */

function initialState() {
  const base = defaultsFor('flow');
  return {
    algo: 'flow',
    title: 'Untitled Composition',
    seed: DEFAULT_SEED,
    size: 'square',
    paramsByAlgo: { flow: { ...base.params } },
    colorsByAlgo: { flow: { ...base.colors } },
    presetByAlgo: { flow: 'flow-silk' }
  };
}

function loadState() {
  const state = initialState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return state;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return state;

    if (ALGORITHMS[saved.algo]) state.algo = saved.algo;
    if (typeof saved.title === 'string' && saved.title.trim()) state.title = saved.title.slice(0, 64);
    state.seed = normalizeSeed(saved.seed);
    if (SIZE_OPTIONS.some((s) => s.id === saved.size)) state.size = saved.size;

    for (const id of ALGO_ORDER) {
      if (saved.paramsByAlgo && saved.paramsByAlgo[id]) {
        state.paramsByAlgo[id] = normalizeParams(id, saved.paramsByAlgo[id]);
      }
      if (saved.colorsByAlgo && saved.colorsByAlgo[id]) {
        const defs = defaultsFor(id);
        const rawColors = saved.colorsByAlgo[id];
        const merged = { ...defs.colors };
        for (const def of COLOR_DEFS) {
          if (typeof rawColors[def.key] === 'string') merged[def.key] = rawColors[def.key];
        }
        state.colorsByAlgo[id] = normalizeColorsSafe(merged, id);
      }
    }
  } catch (err) {
    /* corrupt storage must never break the studio */
  }
  return state;
}

function normalizeColorsSafe(raw, algoId) {
  const out = {};
  const defs = defaultsFor(algoId).colors;
  for (const def of COLOR_DEFS) {
    const value = typeof raw[def.key] === 'string' ? raw[def.key].trim().toLowerCase() : '';
    out[def.key] = /^#[0-9a-f]{6}$/.test(value) ? value : defs[def.key];
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* DOM helpers                                                                 */
/* -------------------------------------------------------------------------- */

const STATUS_DURATION = 2200;
const REGEN_DEBOUNCE = 80;
const REDUCED_MOTION = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false };

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

/* -------------------------------------------------------------------------- */
/* Studio controller                                                           */
/* -------------------------------------------------------------------------- */

/** Small cached PNG preview of one preset, painted with the real engine. */
function presetThumbURL(algoId, preset) {
  const key = algoId + ':' + preset.id;
  if (presetThumbCache.has(key)) return presetThumbCache.get(key);

  const w = 176;
  const h = 99;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const size = SIZE_OPTIONS.find((s) => s.id === 'wide') || SIZE_OPTIONS[0];
  const scene = buildScene({
    algoId,
    params: preset.params,
    colors: preset.colors,
    seed: DEFAULT_SEED,
    sizeId: size.id
  });
  paintScene(ctx, scene, w, h);

  let url = '';
  try {
    url = canvas.toDataURL('image/png');
  } catch (err) {
    url = '';
  }
  presetThumbCache.set(key, url);
  return url;
}

function initStudio(root) {
  const state = loadState();
  const dom = {
    title: root.querySelector('#studio-title'),
    seed: root.querySelector('#studio-seed'),
    seedRandom: root.querySelector('#studio-seed-random'),
    size: root.querySelector('#studio-size'),
    sliders: root.querySelector('#studio-sliders'),
    colors: root.querySelector('#studio-colors'),
    presets: root.querySelector('#studio-presets'),
    algos: Array.from(root.querySelectorAll('[data-studio-algo]')),
    stage: root.querySelector('#studio-stage'),
    wrap: root.querySelector('#studio-canvas-wrap'),
    canvas: root.querySelector('#studio-canvas'),
    zoomValue: root.querySelector('#studio-zoom-value'),
    status: root.querySelector('#studio-status'),
    stats: root.querySelector('#studio-stats'),
    exportMenu: root.querySelector('#studio-export-menu'),
    exportToggle: root.querySelector('[data-studio-action="export-menu"]')
  };

  if (!dom.canvas || !dom.stage || !dom.wrap) return null;

  const ctx = dom.canvas.getContext('2d');
  if (!ctx) return null;

  const listeners = [];
  const on = (target, type, handler, options) => {
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  };

  const sliderRefs = new Map();
  let colorRefs = new Map();
  let scene = null;
  let zoom = 1;
  let fitScale = 1;
  let rebuildTimer = 0;
  let rafId = 0;
  let statusTimer = 0;
  let lastSceneKey = '';
  let lastNarrow = null;

  /* ---------------- scene inputs ---------------- */

  function currentParams() {
    if (!state.paramsByAlgo[state.algo]) {
      state.paramsByAlgo[state.algo] = defaultsFor(state.algo).params;
    }
    return state.paramsByAlgo[state.algo];
  }

  function currentColors() {
    if (!state.colorsByAlgo[state.algo]) {
      state.colorsByAlgo[state.algo] = defaultsFor(state.algo).colors;
    }
    return state.colorsByAlgo[state.algo];
  }

  function sceneOptions() {
    return {
      algoId: state.algo,
      params: currentParams(),
      colors: currentColors(),
      seed: state.seed,
      sizeId: state.size
    };
  }

  function sceneKey() {
    return JSON.stringify(sceneOptions());
  }

  /* ---------------- persistence ---------------- */

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      /* storage may be full or blocked; the studio must keep working */
    }
  }

  /* ---------------- status ---------------- */

  function setStatus(message, tone) {
    if (!dom.status) return;
    dom.status.textContent = message || '';
    dom.status.dataset.tone = tone || '';
    window.clearTimeout(statusTimer);
    if (message) {
      statusTimer = window.setTimeout(() => {
        dom.status.textContent = '';
        dom.status.dataset.tone = '';
      }, STATUS_DURATION);
    }
  }

  function updateStats() {
    if (!scene || !dom.stats) return;
    const paths = scene.stats.paths.toLocaleString('en-US');
    dom.stats.textContent = paths + ' 条路径 · ' + scene.nameEn + ' · ' + scene.size.w + '×' + scene.size.h;
  }

  /* ---------------- parameter controls ---------------- */

  function buildSliders() {
    dom.sliders.textContent = '';
    sliderRefs.clear();

    for (const def of PARAM_DEFS) {
      const row = createEl('div', 'studio-slider');
      const head = createEl('div', 'studio-slider__head');
      const label = createEl('label', 'studio-slider__label');
      label.htmlFor = 'studio-param-' + def.key;
      label.append(createEl('span', 'studio-slider__zh', def.zh));
      const en = createEl('span', 'studio-slider__en', def.en);
      label.append(en);

      const value = createEl('output', 'studio-slider__value');
      value.htmlFor = 'studio-param-' + def.key;
      head.append(label, value);

      const input = createEl('input', 'studio-range');
      input.type = 'range';
      input.id = 'studio-param-' + def.key;
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.setAttribute('data-studio-param', def.key);

      row.append(head, input);
      dom.sliders.append(row);
      sliderRefs.set(def.key, { input, value, def });
    }
  }

  function syncSliders() {
    const params = currentParams();
    for (const [key, ref] of sliderRefs) {
      const value = params[key];
      ref.input.value = String(value);
      ref.value.textContent = String(value) + (ref.def.unit || '');
      ref.input.setAttribute('aria-valuetext', ref.def.zh + ' ' + value + (ref.def.unit || ''));
    }
  }

  function buildColors() {
    dom.colors.textContent = '';
    colorRefs = new Map();

    for (const def of COLOR_DEFS) {
      const row = createEl('div', 'studio-color');
      const label = createEl('label', 'studio-color__label');
      label.htmlFor = 'studio-color-' + def.key;
      label.append(createEl('span', 'studio-color__zh', def.zh));
      label.append(createEl('span', 'studio-color__en', def.en));

      const swatch = createEl('input', 'studio-color__input');
      swatch.type = 'color';
      swatch.id = 'studio-color-' + def.key;
      swatch.setAttribute('data-studio-color', def.key);

      const code = createEl('code', 'studio-color__code');
      code.textContent = currentColors()[def.key];

      const field = createEl('span', 'studio-color__field');
      field.append(swatch, code);
      row.append(label, field);
      dom.colors.append(row);
      colorRefs.set(def.key, { input: swatch, code });
    }
  }

  function syncColors() {
    const colors = currentColors();
    for (const [key, ref] of colorRefs) {
      ref.input.value = colors[key];
      ref.code.textContent = colors[key];
    }
  }

  /* ---------------- algorithm / preset ---------------- */

  function syncAlgoButtons() {
    for (const btn of dom.algos) {
      const algoId = btn.getAttribute('data-studio-algo');
      const active = algoId === state.algo;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('is-active', active);
    }
    const meta = ALGORITHMS[state.algo];
    if (meta && dom.canvas) {
      dom.canvas.setAttribute(
        'aria-label',
        '实时艺术画布：' + meta.nameZh + '，seed ' + state.seed + '，' + sizeById(state.size).label
      );
    }
  }

  function currentPresetId() {
    const params = currentParams();
    const colors = currentColors();
    const match = presetList(state.algo).find(
      (preset) =>
        JSON.stringify(preset.params) === JSON.stringify(params) &&
        JSON.stringify(preset.colors) === JSON.stringify(colors)
    );
    return match ? match.id : '';
  }

  function renderPresets() {
    if (!dom.presets) return;
    const active = currentPresetId();
    dom.presets.textContent = '';

    for (const preset of presetList(state.algo)) {
      const btn = createEl('button', 'studio-preset');
      btn.type = 'button';
      btn.setAttribute('data-studio-preset', preset.id);
      btn.setAttribute('aria-pressed', active === preset.id ? 'true' : 'false');
      btn.classList.toggle('is-active', active === preset.id);

      const thumb = createEl('span', 'studio-preset__thumb');
      thumb.setAttribute('aria-hidden', 'true');
      const url = presetThumbURL(state.algo, preset);
      if (url) thumb.style.backgroundImage = 'url("' + url + '")';

      const name = createEl('span', 'studio-preset__name', preset.nameZh);
      const en = createEl('span', 'studio-preset__en', preset.nameEn);
      btn.append(thumb, name, en);
      dom.presets.append(btn);
    }

    const custom = createEl('p', 'studio-preset__custom');
    custom.textContent = active ? '' : '自定义参数 · CUSTOM';
    dom.presets.append(custom);
  }

  /* ---------------- canvas geometry ---------------- */

  function computeFit() {
    const rect = dom.stage.getBoundingClientRect();
    const style = window.getComputedStyle(dom.stage);
    const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
    const availW = Math.max(120, rect.width - padX);
    const availH = Math.max(120, rect.height - padY);
    const aspect = sizeById(state.size).w / sizeById(state.size).h;
    const width = Math.min(availW, availH * aspect);
    return { width, height: width / aspect };
  }

  function layoutCanvas() {
    if (!scene) return;
    const fit = computeFit();
    const cssW = Math.max(80, fit.width * zoom);
    const cssH = Math.max(80, fit.height * zoom);
    fitScale = fit.width;
    if (dom.wrap) dom.wrap.style.width = cssW + 'px';

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxEdge = 4096;
    const maxArea = 8000000;
    let ratio = dpr;
    ratio = Math.min(ratio, maxEdge / cssW, maxEdge / cssH);
    ratio = Math.min(ratio, Math.sqrt(maxArea / (cssW * cssH)));
    ratio = Math.max(0.5, ratio);

    const pxW = Math.max(1, Math.round(cssW * ratio));
    const pxH = Math.max(1, Math.round(cssH * ratio));
    if (dom.canvas.width !== pxW || dom.canvas.height !== pxH) {
      dom.canvas.width = pxW;
      dom.canvas.height = pxH;
    }
    dom.canvas.style.width = cssW + 'px';
    dom.canvas.style.height = cssH + 'px';

    if (dom.zoomValue) {
      dom.zoomValue.textContent = zoom === 1 ? 'FIT' : Math.round(zoom * 100) + '%';
    }
  }

  function paint() {
    if (!scene) return;
    paintScene(ctx, scene, dom.canvas.width, dom.canvas.height);
  }

  function renderNow() {
    layoutCanvas();
    paint();
  }

  function scheduleRender() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      renderNow();
    });
  }

  /* ---------------- regeneration ---------------- */

  function rebuild(options) {
    const opts = options || {};
    const key = sceneKey();
    const changed = key !== lastSceneKey;
    lastSceneKey = key;

    if (!changed && scene && !opts.force) {
      scheduleRender();
      return;
    }

    scene = buildScene(sceneOptions());
    if (scene.stats.truncated) {
      setStatus('复杂度已达上限，部分线条被省略', 'warn');
    }
    updateStats();
    syncAlgoButtons();
    renderPresets();
    scheduleRender();
  }

  function queueRebuild() {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => rebuild(), REGEN_DEBOUNCE);
  }

  function commit(title) {
    persist();
    if (title && dom.title) dom.title.value = state.title;
    queueRebuild();
  }

  /* ---------------- actions ---------------- */

  function applyPreset(presetId) {
    const preset = resolvePreset(state.algo, presetId);
    if (!preset) return;
    state.paramsByAlgo[state.algo] = { ...preset.params };
    state.colorsByAlgo[state.algo] = { ...preset.colors };
    syncSliders();
    syncColors();
    setStatus('已应用预设 · ' + preset.nameZh);
    commit();
  }

  function switchAlgo(algoId) {
    if (!ALGORITHMS[algoId] || algoId === state.algo) return;
    state.algo = algoId;
    if (!state.paramsByAlgo[algoId]) {
      const defs = defaultsFor(algoId);
      state.paramsByAlgo[algoId] = { ...defs.params };
      state.colorsByAlgo[algoId] = { ...defs.colors };
      const first = presetList(algoId)[0];
      if (first) {
        state.paramsByAlgo[algoId] = { ...first.params };
        state.colorsByAlgo[algoId] = { ...first.colors };
      }
    }
    zoom = 1;
    syncSliders();
    syncColors();
    syncAlgoButtons();
    renderPresets();
    commit();
  }

  function randomize() {
    const result = randomizeArtwork(state.algo);
    state.seed = result.seed;
    state.paramsByAlgo[state.algo] = { ...result.params };
    state.colorsByAlgo[state.algo] = { ...result.colors };
    if (dom.seed) dom.seed.value = String(state.seed);
    syncSliders();
    syncColors();
    setStatus('已随机生成');
    commit();
  }

  function reset() {
    const defaults = defaultsFor(state.algo);
    state.seed = DEFAULT_SEED;
    state.paramsByAlgo[state.algo] = { ...defaults.params };
    state.colorsByAlgo[state.algo] = { ...defaults.colors };
    state.size = 'square';
    state.title = 'Untitled Composition';
    zoom = 1;
    if (dom.title) dom.title.value = state.title;
    if (dom.seed) dom.seed.value = String(state.seed);
    if (dom.size) dom.size.value = state.size;
    syncSliders();
    syncColors();
    setStatus('已重置');
    commit();
  }

  function updateTitle(value) {
    state.title = String(value || '').slice(0, 64).replace(/\s+$/, '');
    persist();
  }

  /* ---------------- export ---------------- */

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function fileBase() {
    const slug = (state.title || 'untitled')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'untitled';
    return 'hj-poster-' + slug + '-' + state.algo + '-' + state.seed;
  }

  function closeExportMenu() {
    if (dom.exportMenu) dom.exportMenu.hidden = true;
    if (dom.exportToggle) dom.exportToggle.setAttribute('aria-expanded', 'false');
  }

  function toggleExportMenu() {
    if (!dom.exportMenu) return;
    const willOpen = dom.exportMenu.hidden;
    dom.exportMenu.hidden = !willOpen;
    if (dom.exportToggle) dom.exportToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  function exportSVG() {
    if (!scene) return;
    closeExportMenu();
    try {
      const svg = sceneToSVG(scene);
      download(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), fileBase() + '.svg');
      setStatus('SVG 已导出 · ' + scene.size.w + '×' + scene.size.h);
    } catch (err) {
      setStatus('SVG 导出失败', 'error');
    }
  }

  function exportPNG() {
    if (!scene) return;
    closeExportMenu();
    const { w, h } = scene.size;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const outCtx = out.getContext('2d');
    if (!outCtx) {
      setStatus('PNG 导出失败：无法创建画布', 'error');
      return;
    }
    paintScene(outCtx, scene, w, h);
    setStatus('正在生成 PNG …');
    out.toBlob((blob) => {
      if (!blob) {
        setStatus('PNG 导出失败', 'error');
        return;
      }
      download(blob, fileBase() + '.png');
      setStatus('PNG 已导出 · ' + w + '×' + h);
    }, 'image/png');
  }

  /* ---------------- responsive folding ---------------- */

  function syncFolds() {
    const narrow = window.matchMedia('(max-width: 960px)').matches;
    if (narrow === lastNarrow) return;
    lastNarrow = narrow;
    for (const fold of root.querySelectorAll('details.studio-fold')) {
      fold.open = !narrow;
    }
  }

  /* ---------------- events ---------------- */

  function bindEvents() {
    on(root, 'click', (event) => {
      const target = event.target.closest(
        '[data-studio-algo],[data-studio-preset],[data-studio-action],[data-studio-zoom]'
      );
      if (!target || !root.contains(target)) return;

      const algo = target.getAttribute('data-studio-algo');
      if (algo) return switchAlgo(algo);

      const preset = target.getAttribute('data-studio-preset');
      if (preset) return applyPreset(preset);

      const zoomAction = target.getAttribute('data-studio-zoom');
      if (zoomAction) {
        if (zoomAction === 'fit') zoom = 1;
        if (zoomAction === 'in') zoom = Math.min(4, zoom + 0.25);
        if (zoomAction === 'out') zoom = Math.max(0.5, zoom - 0.25);
        layoutCanvas();
        scheduleRender();
        return;
      }

      const action = target.getAttribute('data-studio-action');
      if (!action) return;
      if (action === 'randomize') randomize();
      else if (action === 'reset') reset();
      else if (action === 'export-menu') toggleExportMenu();
      else if (action === 'export-svg') exportSVG();
      else if (action === 'export-png') exportPNG();
    });

    on(document, 'click', (event) => {
      if (!dom.exportMenu || dom.exportMenu.hidden) return;
      if (!event.target.closest('[data-studio-export]')) closeExportMenu();
    });

    on(document, 'keydown', (event) => {
      if (event.key === 'Escape') closeExportMenu();
    });

    on(dom.sliders, 'input', (event) => {
      const input = event.target.closest('[data-studio-param]');
      if (!input) return;
      const key = input.getAttribute('data-studio-param');
      const ref = sliderRefs.get(key);
      if (!ref) return;
      const def = ref.def;
      const raw = Number(input.value);
      const value = Math.min(def.max, Math.max(def.min, Math.round(raw / def.step) * def.step));
      currentParams()[key] = value;
      ref.value.textContent = String(value) + (def.unit || '');
      input.setAttribute('aria-valuetext', def.zh + ' ' + value + (def.unit || ''));
      persist();
      queueRebuild();
    });

    on(dom.sliders, 'change', (event) => {
      if (event.target.closest('[data-studio-param]')) renderPresets();
    });

    on(dom.colors, 'input', (event) => {
      const input = event.target.closest('[data-studio-color]');
      if (!input) return;
      const key = input.getAttribute('data-studio-color');
      const ref = colorRefs.get(key);
      if (!ref) return;
      currentColors()[key] = input.value;
      ref.code.textContent = input.value;
      persist();
      queueRebuild();
    });

    on(dom.colors, 'change', (event) => {
      if (event.target.closest('[data-studio-color]')) renderPresets();
    });

    if (dom.title) {
      on(dom.title, 'input', () => updateTitle(dom.title.value));
      on(dom.title, 'change', () => {
        if (!state.title) {
          state.title = 'Untitled Composition';
          dom.title.value = state.title;
          persist();
        }
      });
    }

    if (dom.seed) {
      on(dom.seed, 'change', () => {
        state.seed = normalizeSeed(dom.seed.value);
        dom.seed.value = String(state.seed);
        setStatus('seed · ' + state.seed);
        commit();
      });
    }

    if (dom.seedRandom) {
      on(dom.seedRandom, 'click', () => {
        state.seed = Math.floor(1 + Math.random() * 999999998);
        if (dom.seed) dom.seed.value = String(state.seed);
        setStatus('seed · ' + state.seed);
        commit();
      });
    }

    if (dom.size) {
      on(dom.size, 'change', () => {
        if (!SIZE_OPTIONS.some((s) => s.id === dom.size.value)) return;
        state.size = dom.size.value;
        zoom = 1;
        syncAlgoButtons();
        setStatus('画布 · ' + sizeById(state.size).label + ' ' + sizeById(state.size).w + '×' + sizeById(state.size).h);
        commit();
      });
    }

    const onResize = () => {
      syncFolds();
      layoutCanvas();
      scheduleRender();
    };
    on(window, 'resize', onResize, { passive: true });
    if (typeof window.ResizeObserver === 'function') {
      const observer = new window.ResizeObserver(onResize);
      observer.observe(dom.stage);
      listeners.push(() => observer.disconnect());
    }

    const onPageHide = () => {
      window.clearTimeout(rebuildTimer);
      window.clearTimeout(statusTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
    };
    on(window, 'pagehide', onPageHide, { passive: true });
  }

  /* ---------------- boot ---------------- */

  function boot() {
    if (dom.size) {
      dom.size.textContent = '';
      for (const option of SIZE_OPTIONS) {
        const el = document.createElement('option');
        el.value = option.id;
        el.textContent = option.label + ' · ' + option.w + '×' + option.h;
        dom.size.append(el);
      }
      dom.size.value = state.size;
    }
    if (dom.title) dom.title.value = state.title;
    if (dom.seed) dom.seed.value = String(state.seed);
    if (dom.exportMenu) dom.exportMenu.hidden = true;

    buildSliders();
    buildColors();
    syncSliders();
    syncColors();
    syncAlgoButtons();
    renderPresets();
    syncFolds();
    bindEvents();

    scene = buildScene(sceneOptions());
    lastSceneKey = sceneKey();
    updateStats();
    layoutCanvas();
    paint();

    if (REDUCED_MOTION.matches) {
      root.classList.add('is-reduced-motion');
    }
  }

  boot();

  return {
    destroy() {
      window.clearTimeout(rebuildTimer);
      window.clearTimeout(statusTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      for (const off of listeners.splice(0)) off();
      scene = null;
    },
    redraw() {
      layoutCanvas();
      scheduleRender();
    }
  };
}

let activeStudio = null;

function mount() {
  const root = document.querySelector('[data-studio-root]');
  if (!root || activeStudio) return;
  activeStudio = initStudio(root);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount, { once: true });
} else {
  mount();
}

export { initStudio };
