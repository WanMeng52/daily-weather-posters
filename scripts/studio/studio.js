/**
 * HJ-POSTER STUDIO · UI controller
 *
 * Browser entry for the studio panel inside resources.html.
 * Owns: parameter state, presets (curated + user), render mode, style controls,
 * local image asset, canvas fit/zoom, PNG + SVG export, the IndexedDB work
 * library, project JSON import/export, bounded undo/redo, shortcuts,
 * persistence and teardown-safe listeners.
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
  PARAM_HINTS,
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
} from './engine.js?v=4.8.0';
import { paintScene, sceneToSVG } from './render.js?v=4.8.0';
import {
  EXPORT_EDGES,
  MAX_LIBRARY_WORKS,
  MAX_PROJECT_CHARS,
  exportDimensions,
  parseProject,
  projectCharSize,
  projectFromState,
  serialiseProject
} from './project.js?v=4.8.0';
import { createHistory } from './history.js?v=4.8.0';

const STORAGE_KEY = 'hjstudio.v1';
const PRESET_KEY = 'hjstudio.presets.v1';
const LIBRARY_DB = 'hjstudio.library';
const LIBRARY_STORE = 'works';
const MAX_USER_PRESETS = 24;
const MAX_IMAGE_BYTES = 3500000;
const MAX_IMPORT_BYTES = 12500000;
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
    image: null,
    exportEdge: EXPORT_EDGES[0]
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
    if (EXPORT_EDGES.includes(Number(saved.exportEdge))) state.exportEdge = Number(saved.exportEdge);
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

function readAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsText(file);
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
/* IndexedDB work library                                                      */
/* -------------------------------------------------------------------------- */

function openLibraryDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('当前浏览器不支持 IndexedDB'));
      return;
    }
    let request;
    try {
      request = window.indexedDB.open(LIBRARY_DB, 1);
    } catch (err) {
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LIBRARY_STORE)) {
        db.createObjectStore(LIBRARY_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB 打开失败'));
    request.onblocked = () => reject(new Error('IndexedDB 被其他页面占用'));
  });
}

function dbRequest(mode, run) {
  return openLibraryDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        let tx;
        try {
          tx = db.transaction(LIBRARY_STORE, mode);
        } catch (err) {
          reject(err);
          return;
        }
        const store = tx.objectStore(LIBRARY_STORE);
        let result;
        try {
          result = run(store);
        } catch (err) {
          reject(err);
          return;
        }
        tx.oncomplete = () => {
          db.close();
          resolve(result && result.result !== undefined ? result.result : result);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error || new Error('IndexedDB 事务失败'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error || new Error('IndexedDB 事务取消'));
        };
      })
  );
}

function readLibrary() {
  return dbRequest('readonly', (store) => store.getAll());
}

function writeLibrary(record) {
  return dbRequest('readwrite', (store) => store.put(record));
}

function deleteLibraryRecord(id) {
  return dbRequest('readwrite', (store) => store.delete(id));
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
    exportToggle: root.querySelector('[data-studio-action="export-menu"]'),
    exportDim: root.querySelector('#studio-export-dim'),
    exportEdges: Array.from(root.querySelectorAll('[data-studio-export-edge]')),
    undo: root.querySelector('[data-studio-action="undo"]'),
    redo: root.querySelector('[data-studio-action="redo"]'),
    library: root.querySelector('#studio-library'),
    projectInput: root.querySelector('#studio-project-input'),
    libSave: root.querySelector('[data-studio-action="library-save"]'),
    projectExport: root.querySelector('[data-studio-action="project-export"]')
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
  let sliderNote = null;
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
  let libraryWorks = [];
  let libraryReady = false;
  let libraryError = '';
  const history = createHistory(30);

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

  /* ---------------- undo / redo ---------------- */

  // Imported images are multi-megabyte data URLs, so history never clones them.
  // Snapshots carry a compact key and one shared, bounded map keeps the image
  // objects alive for undo/redo without multiplying memory by 30 steps.
  const IMAGE_HISTORY_LIMIT = 16;
  const imageHistory = new Map();

  function imageKey(image) {
    if (!image || !image.dataUrl) return null;
    const source = image.dataUrl + '|' + image.fit + '|' + image.opacity + '|' + image.layer;
    let hash = 2166136261;
    for (let i = 0; i < source.length; i++) {
      hash ^= source.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'img-' + (hash >>> 0).toString(36) + '-' + source.length;
  }

  function rememberImage(image) {
    const key = imageKey(image);
    if (!key) return null;
    if (!imageHistory.has(key)) {
      imageHistory.set(key, image);
      if (imageHistory.size > IMAGE_HISTORY_LIMIT) {
        imageHistory.delete(imageHistory.keys().next().value);
      }
    }
    return key;
  }

  function historySnapshot() {
    return {
      algo: state.algo,
      title: state.title,
      seed: state.seed,
      size: state.size,
      paramsByAlgo: JSON.parse(JSON.stringify(state.paramsByAlgo)),
      colorsByAlgo: JSON.parse(JSON.stringify(state.colorsByAlgo)),
      renderModeByAlgo: { ...state.renderModeByAlgo },
      style: { ...state.style },
      imageKey: rememberImage(state.image)
    };
  }

  function syncHistoryButtons() {
    if (dom.undo) dom.undo.disabled = !history.canUndo();
    if (dom.redo) dom.redo.disabled = !history.canRedo();
  }

  function recordHistory() {
    if (history.push(historySnapshot())) syncHistoryButtons();
  }

  function applySnapshot(snapshot) {
    state.algo = ALGORITHMS[snapshot.algo] ? snapshot.algo : state.algo;
    state.title = typeof snapshot.title === 'string' ? snapshot.title.slice(0, 64) : state.title;
    state.seed = normalizeSeed(snapshot.seed);
    state.size = SIZE_OPTIONS.some((s) => s.id === snapshot.size) ? snapshot.size : 'square';
    state.paramsByAlgo = JSON.parse(JSON.stringify(snapshot.paramsByAlgo || state.paramsByAlgo));
    state.colorsByAlgo = JSON.parse(JSON.stringify(snapshot.colorsByAlgo || state.colorsByAlgo));
    state.renderModeByAlgo = { ...(snapshot.renderModeByAlgo || state.renderModeByAlgo) };
    state.style = normalizeStyle(snapshot.style || state.style);
    state.image = snapshot.imageKey ? imageHistory.get(snapshot.imageKey) || null : null;
    imageEl = null;
    zoom = 1;
    if (dom.title) dom.title.value = state.title;
    if (dom.seed) dom.seed.value = String(state.seed);
    if (dom.size) dom.size.value = state.size;
    syncSliders();
    syncColors();
    syncStyle();
    syncModes();
    syncAlgoButtons();
    syncExportEdge();
    renderPresets();
    syncImageUI();
    lastSceneKey = '';
    commit();
    if (state.image) restoreImage();
    else {
      updateStats();
      repaintOnly();
    }
    syncHistoryButtons();
  }

  function undo() {
    const snapshot = history.undo();
    if (!snapshot) {
      syncHistoryButtons();
      setStatus('没有可撤销的操作');
      return;
    }
    applySnapshot(snapshot);
    setStatus('已撤销 · UNDO');
  }

  function redo() {
    const snapshot = history.redo();
    if (!snapshot) {
      syncHistoryButtons();
      setStatus('没有可重做的操作');
      return;
    }
    applySnapshot(snapshot);
    setStatus('已重做 · REDO');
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
    sliderNote = createEl('p', 'studio-sliders__note');
    dom.sliders.append(sliderNote);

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

      const hint = createEl('p', 'studio-slider__hint');
      hint.id = 'studio-param-hint-' + def.key;

      row.append(head, input, hint);
      dom.sliders.append(row);
      sliderRefs.set(def.key, { input, value, hint, def });
    }
  }

  function syncSliders() {
    const params = currentParams();
    const hints = PARAM_HINTS[state.algo] || {};
    if (sliderNote) sliderNote.textContent = hints.summary || '';
    for (const [key, ref] of sliderRefs) {
      const value = params[key];
      ref.input.value = String(value);
      ref.value.textContent = String(value) + (ref.def.unit || '');
      ref.input.setAttribute('aria-valuetext', ref.def.zh + ' ' + value + (ref.def.unit || ''));
      ref.hint.textContent = hints[key] || '';
      ref.hint.hidden = !hints[key];
      ref.input.setAttribute('aria-describedby', 'studio-param-hint-' + key);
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
    recordHistory();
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
    recordHistory();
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
    recordHistory();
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
    recordHistory();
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
    recordHistory();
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
    recordHistory();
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

  function applyImageChange(record) {
    persist();
    repaintOnly();
    syncImageUI();
    if (record !== false) recordHistory();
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

  function setImageOpacity(raw, record) {
    if (!state.image) return;
    const value = Math.max(0.1, Math.min(1, Math.round(Number(raw) * 100) / 100));
    state.image = { ...state.image, opacity: value };
    if (dom.imageOpacityValue) dom.imageOpacityValue.textContent = Math.round(value * 100) + '%';
    applyImageChange(record !== false);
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
    recordHistory();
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

  function syncExportEdge() {
    const dims = exportDimensions(sizeById(state.size).w / sizeById(state.size).h, state.exportEdge);
    for (const btn of dom.exportEdges) {
      const edge = Number(btn.getAttribute('data-studio-export-edge'));
      const active = edge === state.exportEdge;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (dom.exportDim) dom.exportDim.textContent = dims.w + ' × ' + dims.h + ' px';
    return dims;
  }

  function setExportEdge(edge) {
    const value = Number(edge);
    if (!EXPORT_EDGES.includes(value)) return;
    state.exportEdge = value;
    persist();
    const dims = syncExportEdge();
    setStatus('PNG 长边 · ' + dims.edge + 'px（输出 ' + dims.w + '×' + dims.h + '）');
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
    const dims = syncExportEdge();
    setStatus('正在真实重绘 ' + dims.w + '×' + dims.h + ' PNG …');
    let out;
    let outCtx;
    try {
      out = document.createElement('canvas');
      out.width = dims.w;
      out.height = dims.h;
      outCtx = out.getContext('2d');
      if (!outCtx) throw new Error('no context');
      paintScene(outCtx, scene, dims.w, dims.h);
    } catch (err) {
      out = null;
      setStatus('PNG 导出失败：内存不足或画布不可用', 'error');
      return;
    }
    /* A 4K export buffer is one flat allocation (4096×4096×4 ≈ 64 MB). Hand it
       back as soon as the blob exists instead of waiting for the next GC. */
    const release = () => {
      out.width = 0;
      out.height = 0;
      out = null;
      outCtx = null;
    };
    try {
      out.toBlob((blob) => {
        if (!blob) {
          release();
          setStatus('PNG 导出失败（未生成数据）', 'error');
          return;
        }
        download(blob, fileBase() + '-' + dims.w + 'x' + dims.h + '.png');
        release();
        setStatus('PNG 已导出 · ' + dims.w + '×' + dims.h);
      }, 'image/png');
    } catch (err) {
      release();
      setStatus('PNG 导出失败：' + (err && err.name ? err.name : '未知错误'), 'error');
    }
  }

  /* ---------------- work library (IndexedDB) ---------------- */

  function formatChars(chars) {
    if (!chars) return '0 KB';
    return Math.max(1, Math.round(chars / 1024)) + ' KB';
  }

  function libraryThumbnail() {
    if (!scene) return '';
    const aspect = scene.size.w / scene.size.h;
    const long = 320;
    const w = aspect >= 1 ? long : Math.max(1, Math.round(long * aspect));
    const h = aspect >= 1 ? Math.max(1, Math.round(long / aspect)) : long;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const tctx = canvas.getContext('2d');
      if (!tctx) return '';
      paintScene(tctx, scene, w, h);
      return canvas.toDataURL('image/jpeg', 0.72);
    } catch (err) {
      return '';
    }
  }

  function renderLibrary() {
    if (!dom.library) return;
    dom.library.textContent = '';
    if (!libraryReady) {
      dom.library.append(createEl('p', 'studio-library__empty', '正在读取本机作品库 …'));
      return;
    }
    if (libraryError) {
      dom.library.append(createEl('p', 'studio-library__empty', libraryError));
      return;
    }
    if (!libraryWorks.length) {
      dom.library.append(createEl('p', 'studio-library__empty', '尚无作品 · SAVE YOUR FIRST'));
      return;
    }
    for (const record of libraryWorks) {
      const row = createEl('div', 'studio-library__item');
      const thumb = createEl('span', 'studio-library__thumb');
      if (record.thumbnail) thumb.style.backgroundImage = 'url("' + record.thumbnail + '")';
      const main = createEl('button', 'studio-library__main');
      main.type = 'button';
      main.setAttribute('data-studio-library-load', record.id);
      main.title = '加载「' + record.name + '」';
      const name = createEl('span', 'studio-library__name', record.name || 'Untitled');
      const algo = record.project && ALGORITHMS[record.project.algo];
      const meta = createEl(
        'span',
        'studio-library__meta',
        (algo ? algo.nameZh : 'Studio') + ' · ' +
          new Date(record.updatedAt || Date.now()).toLocaleDateString('zh-CN')
      );
      main.append(name, meta);
      const del = createEl('button', 'studio-library__del', '删除');
      del.type = 'button';
      del.setAttribute('data-studio-library-delete', record.id);
      del.setAttribute('aria-label', '删除作品 ' + (record.name || 'Untitled'));
      row.append(thumb, main, del);
      dom.library.append(row);
    }
  }

  async function refreshLibrary() {
    try {
      const all = await readLibrary();
      libraryWorks = (Array.isArray(all) ? all : [])
        .filter((record) => record && typeof record.id === 'string')
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      libraryError = '';
    } catch (err) {
      libraryWorks = [];
      libraryError = '作品库不可用：' + (err && err.message ? err.message : '浏览器存储被禁用');
    }
    libraryReady = true;
    renderLibrary();
  }

  async function saveToLibrary() {
    if (libraryWorks.length >= MAX_LIBRARY_WORKS) {
      setStatus('作品库已满（' + MAX_LIBRARY_WORKS + ' 件），请先删除旧作品', 'error');
      return;
    }
    let project;
    try {
      project = projectFromState(state);
    } catch (err) {
      setStatus('无法序列化当前作品', 'error');
      return;
    }
    const chars = projectCharSize(project);
    if (chars > MAX_PROJECT_CHARS) {
      setStatus('作品过大（' + formatChars(chars) + '），请移除图片后再保存', 'error');
      return;
    }
    const record = {
      id: 'w-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      name: (state.title || 'Untitled Composition').slice(0, 64),
      updatedAt: Date.now(),
      project,
      thumbnail: libraryThumbnail()
    };
    setStatus('正在保存到本机作品库 …');
    try {
      await writeLibrary(record);
      libraryWorks.unshift(record);
      libraryError = '';
      libraryReady = true;
      renderLibrary();
      setStatus('已保存到作品库 · ' + record.name + ' · ' + formatChars(chars));
    } catch (err) {
      setStatus('保存失败：本地存储可能已满或被禁用', 'error');
    }
  }

  async function applyProject(project) {
    state.algo = project.algo;
    state.title = project.title;
    state.seed = project.seed;
    state.size = project.size;
    state.paramsByAlgo[project.algo] = { ...project.params };
    state.colorsByAlgo[project.algo] = { ...project.colors };
    state.renderModeByAlgo[project.algo] = project.renderMode;
    state.style = { ...project.style };
    state.image = project.image ? { ...project.image } : null;
    imageEl = null;
    zoom = 1;
    if (dom.title) dom.title.value = state.title;
    if (dom.seed) dom.seed.value = String(state.seed);
    if (dom.size) dom.size.value = state.size;
    syncSliders();
    syncColors();
    syncStyle();
    syncModes();
    syncAlgoButtons();
    syncExportEdge();
    renderPresets();
    syncImageUI();
    lastSceneKey = '';
    commit();
    if (state.image) await restoreImage();
    else {
      updateStats();
      repaintOnly();
    }
  }

  async function loadLibraryWork(id) {
    const record = libraryWorks.find((item) => item.id === id);
    if (!record) return;
    const parsed = parseProject(record.project);
    if (!parsed.ok) {
      setStatus('无法加载：' + parsed.error, 'error');
      return;
    }
    try {
      await applyProject(parsed.project);
      recordHistory();
      setStatus('已从作品库加载 · ' + (record.name || 'Untitled'));
    } catch (err) {
      setStatus('作品加载失败', 'error');
    }
  }

  async function deleteLibraryWork(id) {
    const record = libraryWorks.find((item) => item.id === id);
    if (!record) return;
    if (!window.confirm('删除作品「' + (record.name || 'Untitled') + '」？')) return;
    try {
      await deleteLibraryRecord(id);
      libraryWorks = libraryWorks.filter((item) => item.id !== id);
      renderLibrary();
      setStatus('已从作品库删除');
    } catch (err) {
      setStatus('删除失败', 'error');
    }
  }

  function exportProjectFile() {
    let project;
    try {
      project = projectFromState(state);
    } catch (err) {
      setStatus('无法导出工程', 'error');
      return;
    }
    const text = serialiseProject(project);
    download(new Blob([text], { type: 'application/json;charset=utf-8' }), fileBase() + '.json');
    setStatus('工程 JSON 已导出 · ' + formatChars(text.length));
  }

  async function importProjectFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setStatus('工程文件过大（上限约 12 MB）', 'error');
      return;
    }
    setStatus('正在校验工程文件 …');
    let text;
    try {
      text = typeof file.text === 'function' ? await file.text() : await readAsText(file);
    } catch (err) {
      setStatus('工程文件读取失败', 'error');
      return;
    }
    const parsed = parseProject(text);
    if (!parsed.ok) {
      setStatus('工程校验失败：' + parsed.error, 'error');
      return;
    }
    try {
      await applyProject(parsed.project);
      recordHistory();
      setStatus('已导入工程 · ' + parsed.project.algo + ' · seed ' + parsed.project.seed);
    } catch (err) {
      setStatus('工程应用失败', 'error');
    }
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
          '[data-studio-image-fit],[data-studio-image-layer],[data-studio-export-edge],' +
          '[data-studio-library-load],[data-studio-library-delete]'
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

      const edge = target.getAttribute('data-studio-export-edge');
      if (edge) return setExportEdge(edge);

      const libraryLoad = target.getAttribute('data-studio-library-load');
      if (libraryLoad) return loadLibraryWork(libraryLoad);

      const libraryDelete = target.getAttribute('data-studio-library-delete');
      if (libraryDelete) return deleteLibraryWork(libraryDelete);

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
      else if (action === 'undo') undo();
      else if (action === 'redo') redo();
      else if (action === 'export-menu') toggleExportMenu();
      else if (action === 'export-svg') exportSVG();
      else if (action === 'export-png') exportPNG();
      else if (action === 'save-preset') saveUserPreset();
      else if (action === 'library-save') saveToLibrary();
      else if (action === 'project-export') exportProjectFile();
      else if (action === 'image-remove') removeImage();
    });

    on(document, 'click', (event) => {
      if (!dom.exportMenu || dom.exportMenu.hidden) return;
      if (!event.target.closest('[data-studio-export]')) closeExportMenu();
    });

    on(document, 'keydown', (event) => {
      // V6.1a: the spatial workspace owns its own shortcuts.
      if (document.getElementById('studio')?.dataset.studioMode === 'spatial') return;
      if (event.key === 'Escape') {
        closeExportMenu();
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.altKey) return;
      const tag = (event.target && event.target.tagName ? event.target.tagName : '').toLowerCase();
      const editing =
        tag === 'input' || tag === 'textarea' || tag === 'select' || !!(event.target && event.target.isContentEditable);
      if (editing) return;
      const key = String(event.key || '').toLowerCase();
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === 'y') {
        event.preventDefault();
        redo();
      } else if (key === 's') {
        event.preventDefault();
        saveToLibrary();
      }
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
      if (event.target.closest('[data-studio-param]')) {
        renderPresets();
        recordHistory();
      }
    });

    on(dom.advanced, 'input', (event) => {
      const input = event.target.closest('[data-studio-style]');
      if (!input) return;
      setStyle(input.getAttribute('data-studio-style'), Number(input.value));
      syncStyle();
    });

    on(dom.advanced, 'change', (event) => {
      if (event.target.closest('[data-studio-style]')) recordHistory();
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
      if (event.target.closest('[data-studio-color]')) {
        renderPresets();
        recordHistory();
      }
    });

    if (dom.imageInput) {
      on(dom.imageInput, 'change', () => {
        const file = dom.imageInput.files && dom.imageInput.files[0];
        importImage(file);
        dom.imageInput.value = '';
      });
    }

    if (dom.projectInput) {
      on(dom.projectInput, 'change', () => {
        const file = dom.projectInput.files && dom.projectInput.files[0];
        importProjectFile(file);
        dom.projectInput.value = '';
      });
    }

    if (dom.imageOpacity) {
      on(dom.imageOpacity, 'input', () => setImageOpacity(dom.imageOpacity.value, false));
      on(dom.imageOpacity, 'change', () => recordHistory());
    }

    if (dom.title) {
      on(dom.title, 'input', () => updateTitle(dom.title.value));
      on(dom.title, 'change', () => {
        if (!state.title) {
          state.title = 'Untitled Composition';
          dom.title.value = state.title;
          persist();
        }
        recordHistory();
      });
    }

    if (dom.seed) {
      on(dom.seed, 'change', () => {
        state.seed = normalizeSeed(dom.seed.value);
        dom.seed.value = String(state.seed);
        setStatus('seed · ' + state.seed);
        recordHistory();
        commit();
      });
    }

    if (dom.seedRandom) {
      on(dom.seedRandom, 'click', () => {
        state.seed = Math.floor(1 + Math.random() * 999999998);
        if (dom.seed) dom.seed.value = String(state.seed);
        setStatus('seed · ' + state.seed);
        recordHistory();
        commit();
      });
    }

    if (dom.size) {
      on(dom.size, 'change', () => {
        if (!SIZE_OPTIONS.some((s) => s.id === dom.size.value)) return;
        state.size = dom.size.value;
        zoom = 1;
        syncAlgoButtons();
        syncExportEdge();
        setStatus('画布 · ' + sizeById(state.size).label + ' ' + sizeById(state.size).w + '×' + sizeById(state.size).h);
        recordHistory();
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
    syncExportEdge();
    syncFolds();
    syncHistoryButtons();
    bindEvents();

    scene = attachImage(buildScene(sceneOptions()));
    lastSceneKey = sceneKey();
    updateStats();
    layoutCanvas();
    paint();
    restoreImage();
    history.reset(historySnapshot());
    syncHistoryButtons();
    refreshLibrary();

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
  if (!root || activeStudio) return null;
  activeStudio = initStudio(root);
  return activeStudio;
}

function unmount() {
  if (!activeStudio) return;
  try { activeStudio.destroy(); } catch (e) { /* 单个控件清理失败不应阻断页面切换 */ }
  activeStudio = null;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mount, { once: true });
} else {
  mount();
}

export { initStudio, mount as mountStudio, unmount as unmountStudio };
