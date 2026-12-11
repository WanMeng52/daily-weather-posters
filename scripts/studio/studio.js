/**
 * HJ-POSTER STUDIO · UI controller
 *
 * Browser entry for the studio panel inside resources.html.
 * Owns: parameter state, presets (curated + user), render mode, style controls,
 * local image asset, canvas fit/zoom, PNG + SVG export, persistence and
 * teardown-safe listeners.
 *
 * All generation lives in engine.js (pure) and render.js (pure projections).
 * Colour, style and image edits only repaint; only geometry inputs rebuild.
 */

import {
  ALGORITHMS,
  ALGO_ORDER,
  COLOR_DEFS,
  CURATED_PALETTES,
  DEFAULT_SEED,
  DEFAULT_STYLE,
  PARAM_DEFS,
  RENDER_MODES,
  SIZE_OPTIONS,
  STYLE_DEFS,
  buildScene,
  defaultsFor,
  modesFor,
  normalizeColors,
  normalizeImage,
  normalizeParams,
  normalizeRenderMode,
  normalizeSeed,
  normalizeStyle,
  presetList,
  presetPayload,
  randomizeArtwork,
  resolvePreset,
  sanitizeUserPreset,
  sizeById
} from './engine.js?v=4.4.3';
import { paintScene, sceneToSVG } from './render.js?v=4.4.3';

const STORAGE_KEY = 'hjstudio.v1';
const PRESET_KEY = 'hjstudio.presets.v1';
const MAX_USER_PRESETS = 24;
const MAX_IMAGE_BYTES = 3500000;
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
    renderModeByAlgo: { flow: 'wireframe' },
    presetByAlgo: { flow: 'flow-silk' },
    style: { ...DEFAULT_STYLE },
    image: null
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
        state.colorsByAlgo[id] = normalizeColors(merged, id);
      }
      if (saved.renderModeByAlgo && saved.renderModeByAlgo[id]) {
        state.renderModeByAlgo[id] = normalizeRenderMode(id, saved.renderModeByAlgo[id]);
      }
    }
    if (saved.style) state.style = normalizeStyle(saved.style);
    const image = normalizeImage(saved.image);
    if (image) state.image = image;
  } catch (err) {
    /* corrupt storage must never break the studio */
  }
  return state;
}

function loadUserPresets() {
  try {
    const raw = window.localStorage.getItem(PRESET_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry) => sanitizeUserPreset(entry))
      .filter(Boolean)
      .slice(0, MAX_USER_PRESETS);
  } catch (err) {
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/* DOM helpers                                                                 */
/* -------------------------------------------------------------------------- */

const STATUS_DURATION = 2400;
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

function readAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

function decodeImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode failed'));
    img.src = dataUrl;
  });
}

/* -------------------------------------------------------------------------- */
/* Studio controller                                                           */
/* -------------------------------------------------------------------------- */

/** Small cached PNG preview of one preset, painted with the real engine. */
function presetThumbURL(algoId, preset) {
  const key = algoId + ':' + preset.id + ':' + preset.renderMode;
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
    sizeId: size.id,
    renderMode: preset.renderMode,
    style: { ...DEFAULT_STYLE }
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
    palettes: root.querySelector('#studio-palettes'),
    modes: root.querySelector('#studio-modes'),
    modeNote: root.querySelector('#studio-mode-note'),
    advanced: root.querySelector('#studio-advanced'),
    presets: root.querySelector('#studio-presets'),
    userPresets: root.querySelector('#studio-user-presets'),
    userPresetName: root.querySelector('#studio-preset-name'),
    userPresetSave: root.querySelector('[data-studio-action="save-preset"]'),
    imageInput: root.querySelector('#studio-image-input'),
    imageName: root.querySelector('#studio-image-name'),
    imageControls: root.querySelector('#studio-image-controls'),
    imageOpacity: root.querySelector('#studio-image-opacity'),
    imageOpacityValue: root.querySelector('#studio-image-opacity-value'),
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
    if (!target) return;
    target.addEventListener(type, handler, options);
    listeners.push(() => target.removeEventListener(type, handler, options));
  };

  const sliderRefs = new Map();
  const styleRefs = new Map();
  let colorRefs = new Map();
  let modeRefs = [];
  let paletteRefs = [];
  let scene = null;
  let zoom = 1;
  let rebuildTimer = 0;
  let rafId = 0;
  let statusTimer = 0;
  let lastSceneKey = '';
  let lastNarrow = null;
  let userPresets = loadUserPresets();
  let imageEl = null;

  /* ---------------- scene inputs ---------------- */

  function currentParams() {
    if (!state.paramsByAlgo[state.algo]) {
      state.paramsByAlgo[state.algo] = { ...defaultsFor(state.algo).params };
    }
    return state.paramsByAlgo[state.algo];
  }

  function currentColors() {
    if (!state.colorsByAlgo[state.algo]) {
      state.colorsByAlgo[state.algo] = { ...defaultsFor(state.algo).colors };
    }
    return state.colorsByAlgo[state.algo];
  }

  function currentMode() {
    if (!state.renderModeByAlgo[state.algo]) {
      state.renderModeByAlgo[state.algo] = normalizeRenderMode(state.algo, undefined);
    }
    return state.renderModeByAlgo[state.algo];
  }

  function sceneOptions() {
    return {
      algoId: state.algo,
      params: currentParams(),
      colors: currentColors(),
      seed: state.seed,
      sizeId: state.size,
      renderMode: currentMode(),
      style: state.style,
      image: state.image
    };
  }

  function sceneKey() {
    // Geometry only: style and image are repainted in place, so a multi-MB
    // image data URL must never enter this comparison.
    const { style, image, ...geometry } = sceneOptions();
    return JSON.stringify(geometry);
  }

  /* ---------------- persistence ---------------- */

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      // A large embedded image may exceed the storage quota; keep the work.
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, image: null }));
      } catch (err2) {
        /* blocked storage: the studio still works for this session */
      }
    }
  }

  function persistUserPresets() {
    try {
      window.localStorage.setItem(PRESET_KEY, JSON.stringify(userPresets));
    } catch (err) {
      setStatus('无法保存预设：本地存储已满', 'error');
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
    const mode = (RENDER_MODES.find((m) => m.id === scene.renderMode) || RENDER_MODES[0]).zh;
    dom.stats.textContent = paths + ' 条路径 · ' + mode + ' · ' + scene.size.w + '×' + scene.size.h;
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
      label.append(createEl('span', 'studio-slider__en', def.en));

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

  function buildStyleControls() {
    if (!dom.advanced) return;
    dom.advanced.textContent = '';
    styleRefs.clear();

    for (const def of STYLE_DEFS) {
      const row = createEl('div', 'studio-slider');
      const head = createEl('div', 'studio-slider__head');
      const label = createEl('label', 'studio-slider__label');
      label.htmlFor = 'studio-style-' + def.key;
      label.append(createEl('span', 'studio-slider__zh', def.zh));
      label.append(createEl('span', 'studio-slider__en', def.en));
      const value = createEl('output', 'studio-slider__value');
      value.htmlFor = 'studio-style-' + def.key;
      head.append(label, value);

      const input = createEl('input', 'studio-range');
      input.type = 'range';
      input.id = 'studio-style-' + def.key;
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.setAttribute('data-studio-style', def.key);

      row.append(head, input);
      dom.advanced.append(row);
      styleRefs.set(def.key, { input, value, def });
    }
  }

  function styleLabel(def, value) {
    if (def.key === 'strokeScale') return value.toFixed(2) + '×';
    return Math.round(value * 100) + '%';
  }

  function syncStyle() {
    for (const [key, ref] of styleRefs) {
      const value = state.style[key];
      ref.input.value = String(value);
      ref.value.textContent = styleLabel(ref.def, value);
      ref.input.setAttribute('aria-valuetext', ref.def.zh + ' ' + styleLabel(ref.def, value));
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
    for (const ref of paletteRefs) {
      const active =
        ref.palette.bg === colors.bg && ref.palette.ink === colors.ink && ref.palette.accent === colors.accent;
      ref.btn.classList.toggle('is-active', active);
      ref.btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function buildPalettes() {
    if (!dom.palettes) return;
    dom.palettes.textContent = '';
    paletteRefs = [];

    for (const palette of CURATED_PALETTES) {
      const btn = createEl('button', 'studio-palette');
      btn.type = 'button';
      btn.setAttribute('data-studio-palette', palette.id);
      btn.setAttribute('aria-pressed', 'false');
      btn.title = palette.nameZh + ' · ' + palette.nameEn;

      const chips = createEl('span', 'studio-palette__chips');
      for (const key of ['bg', 'ink', 'accent']) {
        const chip = createEl('span', 'studio-palette__chip');
        chip.style.background = palette[key];
        chips.append(chip);
      }
      const name = createEl('span', 'studio-palette__name', palette.nameZh);
      btn.append(chips, name);
      dom.palettes.append(btn);
      paletteRefs.push({ btn, palette });
    }
  }

  /* ---------------- render mode ---------------- */

  function buildModes() {
    if (!dom.modes) return;
    dom.modes.textContent = '';
    modeRefs = [];

    for (const mode of RENDER_MODES) {
      const btn = createEl('button', 'studio-mode');
      btn.type = 'button';
      btn.setAttribute('data-studio-mode', mode.id);
      btn.setAttribute('aria-pressed', 'false');
      btn.append(createEl('span', 'studio-mode__zh', mode.zh));
      btn.append(createEl('span', 'studio-mode__en', mode.en));
      dom.modes.append(btn);
      modeRefs.push({ btn, mode });
    }
  }

  function syncModes() {
    const modes = modesFor(state.algo);
    const active = currentMode();
    for (const ref of modeRefs) {
      const supported = modes.includes(ref.mode.id);
      ref.btn.disabled = !supported;
      ref.btn.classList.toggle('is-active', supported && ref.mode.id === active);
      ref.btn.setAttribute('aria-pressed', supported && ref.mode.id === active ? 'true' : 'false');
      ref.btn.title = supported ? '' : '该算法仅提供线框渲染';
    }
    if (dom.modeNote) {
      dom.modeNote.textContent =
        modes.length === 1 ? '该算法保持线框渲染 · WIREFRAME ONLY' : '实体模式会生成封闭面与深度排序';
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

  function renderUserPresets() {
    if (!dom.userPresets) return;
    dom.userPresets.textContent = '';
    if (!userPresets.length) {
      const empty = createEl('p', 'studio-user-empty', '尚无用户预设 · SAVE YOUR FIRST');
      dom.userPresets.append(empty);
      return;
    }
    for (const preset of userPresets) {
      const row = createEl('div', 'studio-user-preset');
      const load = createEl('button', 'studio-user-preset__load');
      load.type = 'button';
      load.setAttribute('data-studio-user-preset', preset.id);
      load.title = '加载 ' + preset.name;
      const name = createEl('span', 'studio-user-preset__name', preset.name);
      const meta = createEl(
        'span',
        'studio-user-preset__meta',
        (ALGORITHMS[preset.algo] || {}).nameZh + ' · ' + preset.renderMode.toUpperCase()
      );
      load.append(name, meta);

      const del = createEl('button', 'studio-user-preset__del', '删除');
      del.type = 'button';
      del.setAttribute('data-studio-user-delete', preset.id);
      del.setAttribute('aria-label', '删除预设 ' + preset.name);

      row.append(load, del);
      dom.userPresets.append(row);
    }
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

  function attachImage(s) {
    if (s && s.image && imageEl && imageEl.dataUrl === s.image.dataUrl) {
      s.image.el = imageEl.el;
    }
    return s;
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

    scene = attachImage(buildScene(sceneOptions()));
    if (scene.stats.truncated) {
      setStatus('复杂度已达上限，部分线条被省略', 'warn');
    }
    updateStats();
    syncAlgoButtons();
    syncModes();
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

  /** Repaint-only changes: colours, style and image never regenerate geometry. */
  function repaintOnly() {
    if (!scene) {
      queueRebuild();
      return;
    }
    scene.colors = normalizeColors(currentColors(), state.algo);
    scene.style = normalizeStyle(state.style);
    scene.image = normalizeImage(state.image);
    attachImage(scene);
    updateStats();
    scheduleRender();
  }

  /* ---------------- actions ---------------- */

  function applyPreset(presetId) {
    const preset = resolvePreset(state.algo, presetId);
    if (!preset) return;
    state.paramsByAlgo[state.algo] = { ...preset.params };
    state.colorsByAlgo[state.algo] = { ...preset.colors };
    state.renderModeByAlgo[state.algo] = preset.renderMode;
    syncSliders();
    syncColors();
    syncModes();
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
    if (!state.renderModeByAlgo[algoId]) {
      const first = presetList(algoId)[0];
      state.renderModeByAlgo[algoId] = normalizeRenderMode(algoId, first ? first.renderMode : undefined);
    }
    zoom = 1;
    syncSliders();
    syncColors();
    syncModes();
    syncAlgoButtons();
    renderPresets();
    setStatus('算法 · ' + ALGORITHMS[algoId].nameZh);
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
    state.renderModeByAlgo[state.algo] = normalizeRenderMode(state.algo, undefined);
    state.style = { ...DEFAULT_STYLE };
    state.size = 'square';
    state.title = 'Untitled Composition';
    zoom = 1;
    if (dom.title) dom.title.value = state.title;
    if (dom.seed) dom.seed.value = String(state.seed);
    if (dom.size) dom.size.value = state.size;
    syncSliders();
    syncColors();
    syncStyle();
    syncModes();
    setStatus('已重置');
    commit();
  }

  function updateTitle(value) {
    state.title = String(value || '').slice(0, 64).replace(/\s+$/, '');
    persist();
  }

  /* ---------------- curated palettes ---------------- */

  function applyPalette(paletteId) {
    const palette = CURATED_PALETTES.find((p) => p.id === paletteId);
    if (!palette) return;
    state.colorsByAlgo[state.algo] = { bg: palette.bg, ink: palette.ink, accent: palette.accent };
    syncColors();
    renderPresets();
    persist();
    repaintOnly();
    setStatus('配色 · ' + palette.nameZh);
  }

  /* ---------------- style controls ---------------- */

  function setStyle(key, raw) {
    const def = STYLE_DEFS.find((d) => d.key === key);
    if (!def) return;
    const value = normalizeStyle({ ...state.style, [key]: raw })[key];
    state.style[key] = value;
    persist();
    repaintOnly();
  }

  /* ---------------- render mode ---------------- */

  function setMode(modeId) {
    if (!modesFor(state.algo).includes(modeId)) return;
    state.renderModeByAlgo[state.algo] = modeId;
    syncModes();
    const meta = RENDER_MODES.find((m) => m.id === modeId);
    setStatus('渲染模式 · ' + (meta ? meta.zh : modeId));
    commit();
  }

  /* ---------------- image asset ---------------- */

  function syncImageUI() {
    const image = state.image;
    if (dom.imageControls) dom.imageControls.classList.toggle('is-empty', !image);
    if (dom.imageName) {
      dom.imageName.textContent = image
        ? image.width + '×' + image.height + ' · ' + (image.fit === 'cover' ? 'COVER' : 'CONTAIN') +
          ' · ' + (image.layer === 'front' ? '前景' : '背景')
        : '未导入素材 · NO IMAGE';
    }
    if (dom.imageOpacity) {
      dom.imageOpacity.value = String(image ? image.opacity : 0.8);
      dom.imageOpacity.disabled = !image;
    }
    if (dom.imageOpacityValue) {
      dom.imageOpacityValue.textContent = Math.round((image ? image.opacity : 0.8) * 100) + '%';
    }
    for (const btn of root.querySelectorAll('[data-studio-image-fit]')) {
      const active = image && image.fit === btn.getAttribute('data-studio-image-fit');
      btn.classList.toggle('is-active', !!active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.disabled = !image;
    }
    for (const btn of root.querySelectorAll('[data-studio-image-layer]')) {
      const active = image && image.layer === btn.getAttribute('data-studio-image-layer');
      btn.classList.toggle('is-active', !!active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.disabled = !image;
    }
    const remove = root.querySelector('[data-studio-action="image-remove"]');
    if (remove) remove.disabled = !image;
  }

  function applyImageChange() {
    persist();
    repaintOnly();
    syncImageUI();
  }

  async function importImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      setStatus('仅支持本地图片文件', 'error');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setStatus('图片过大（上限约 3.5 MB）', 'error');
      return;
    }
    setStatus('正在读取本地图片 …');
    try {
      const dataUrl = await readAsDataURL(file);
      const img = await decodeImage(dataUrl);
      const image = normalizeImage({
        dataUrl,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        fit: state.image ? state.image.fit : 'contain',
        opacity: state.image ? state.image.opacity : 0.85,
        layer: state.image ? state.image.layer : 'back'
      });
      if (!image) {
        setStatus('无法解析该图片', 'error');
        return;
      }
      state.image = image;
      imageEl = { dataUrl: image.dataUrl, el: img };
      applyImageChange();
      setStatus('已导入本地素材（不上传）');
    } catch (err) {
      setStatus('图片读取失败', 'error');
    }
  }

  function setImageFit(fit) {
    if (!state.image || !['contain', 'cover'].includes(fit)) return;
    state.image = { ...state.image, fit };
    applyImageChange();
    setStatus('素材适配 · ' + (fit === 'cover' ? 'COVER 裁切' : 'CONTAIN 完整'));
  }

  function setImageLayer(layer) {
    if (!state.image || !['back', 'front'].includes(layer)) return;
    state.image = { ...state.image, layer };
    applyImageChange();
    setStatus('素材图层 · ' + (layer === 'front' ? '前景' : '背景'));
  }

  function setImageOpacity(raw) {
    if (!state.image) return;
    const value = Math.max(0.1, Math.min(1, Math.round(Number(raw) * 100) / 100));
    state.image = { ...state.image, opacity: value };
    if (dom.imageOpacityValue) dom.imageOpacityValue.textContent = Math.round(value * 100) + '%';
    applyImageChange();
  }

  function removeImage() {
    if (!state.image) return;
    state.image = null;
    imageEl = null;
    applyImageChange();
    setStatus('已移除素材');
  }

  /* ---------------- user presets ---------------- */

  function saveUserPreset() {
    const fallback = 'Preset ' + (userPresets.length + 1);
    const name = (dom.userPresetName && dom.userPresetName.value.trim()) || state.title || fallback;
    const payload = presetPayload({
      id: 'u-' + Date.now().toString(36),
      name,
      algo: state.algo,
      seed: state.seed,
      params: currentParams(),
      colors: currentColors(),
      renderMode: currentMode(),
      style: state.style,
      createdAt: Date.now()
    });
    if (!payload) {
      setStatus('预设保存失败：参数无效', 'error');
      return;
    }
    userPresets.unshift(payload);
    userPresets = userPresets.slice(0, MAX_USER_PRESETS);
    persistUserPresets();
    renderUserPresets();
    if (dom.userPresetName) dom.userPresetName.value = '';
    setStatus('已保存用户预设 · ' + payload.name);
  }

  function loadUserPreset(id) {
    const preset = userPresets.find((p) => p.id === id);
    if (!preset) return;
    state.algo = preset.algo;
    state.paramsByAlgo[preset.algo] = { ...preset.params };
    state.colorsByAlgo[preset.algo] = { ...preset.colors };
    state.renderModeByAlgo[preset.algo] = preset.renderMode;
    state.style = { ...preset.style };
    state.seed = preset.seed;
    state.title = preset.name;
    zoom = 1;
    if (dom.title) dom.title.value = state.title;
    if (dom.seed) dom.seed.value = String(state.seed);
    syncSliders();
    syncColors();
    syncStyle();
    syncModes();
    syncAlgoButtons();
    renderPresets();
    renderUserPresets();
    setStatus('已加载用户预设 · ' + preset.name);
    commit();
  }

  function deleteUserPreset(id) {
    const preset = userPresets.find((p) => p.id === id);
    if (!preset) return;
    if (!window.confirm('删除预设「' + preset.name + '」？')) return;
    userPresets = userPresets.filter((p) => p.id !== id);
    persistUserPresets();
    renderUserPresets();
    setStatus('已删除预设 · ' + preset.name);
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
        '[data-studio-algo],[data-studio-preset],[data-studio-action],[data-studio-zoom],' +
          '[data-studio-mode],[data-studio-palette],[data-studio-user-preset],[data-studio-user-delete],' +
          '[data-studio-image-fit],[data-studio-image-layer]'
      );
      if (!target || !root.contains(target)) return;

      const algo = target.getAttribute('data-studio-algo');
      if (algo) return switchAlgo(algo);

      const preset = target.getAttribute('data-studio-preset');
      if (preset) return applyPreset(preset);

      const mode = target.getAttribute('data-studio-mode');
      if (mode) return setMode(mode);

      const palette = target.getAttribute('data-studio-palette');
      if (palette) return applyPalette(palette);

      const userPreset = target.getAttribute('data-studio-user-preset');
      if (userPreset) return loadUserPreset(userPreset);

      const userDelete = target.getAttribute('data-studio-user-delete');
      if (userDelete) return deleteUserPreset(userDelete);

      const fit = target.getAttribute('data-studio-image-fit');
      if (fit) return setImageFit(fit);

      const layer = target.getAttribute('data-studio-image-layer');
      if (layer) return setImageLayer(layer);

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
      else if (action === 'save-preset') saveUserPreset();
      else if (action === 'image-remove') removeImage();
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

    on(dom.advanced, 'input', (event) => {
      const input = event.target.closest('[data-studio-style]');
      if (!input) return;
      setStyle(input.getAttribute('data-studio-style'), Number(input.value));
      syncStyle();
    });

    on(dom.colors, 'input', (event) => {
      const input = event.target.closest('[data-studio-color]');
      if (!input) return;
      const key = input.getAttribute('data-studio-color');
      const ref = colorRefs.get(key);
      if (!ref) return;
      currentColors()[key] = input.value;
      ref.code.textContent = input.value;
      syncColors();
      persist();
      repaintOnly();
    });

    on(dom.colors, 'change', (event) => {
      if (event.target.closest('[data-studio-color]')) renderPresets();
    });

    if (dom.imageInput) {
      on(dom.imageInput, 'change', () => {
        const file = dom.imageInput.files && dom.imageInput.files[0];
        importImage(file);
        dom.imageInput.value = '';
      });
    }

    if (dom.imageOpacity) {
      on(dom.imageOpacity, 'input', () => setImageOpacity(dom.imageOpacity.value));
    }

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

  async function restoreImage() {
    if (!state.image) return;
    try {
      const img = await decodeImage(state.image.dataUrl);
      imageEl = { dataUrl: state.image.dataUrl, el: img };
      if (scene) {
        attachImage(scene);
        scheduleRender();
      }
    } catch (err) {
      state.image = null;
      syncImageUI();
    }
  }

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
    buildStyleControls();
    buildColors();
    buildPalettes();
    buildModes();
    syncSliders();
    syncStyle();
    syncColors();
    syncModes();
    syncAlgoButtons();
    renderPresets();
    renderUserPresets();
    syncImageUI();
    syncFolds();
    bindEvents();

    scene = attachImage(buildScene(sceneOptions()));
    lastSceneKey = sceneKey();
    updateStats();
    layoutCanvas();
    paint();
    restoreImage();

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
      imageEl = null;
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
