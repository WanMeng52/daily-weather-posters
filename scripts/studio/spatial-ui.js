/**
 * HJ-POSTER STUDIO · V6.1a · spatial diagram workspace controller
 *
 * Independent mode of the Studio page. Everything is local: the base plan is
 * read with FileReader, the diagram lives in localStorage and exports are
 * built with Blob/download URLs. No upload, no network for user drawings.
 *
 * Canvas coordinates are abstract drawing units. This is an environment
 * diagram, not a measured CAD plan: no scale, no real-world areas.
 */

import {
  SPATIAL_CANVAS,
  SPATIAL_HISTORY_LIMIT,
  SPATIAL_TOOLS,
  SPATIAL_LAYERS,
  ANNOTATION_KINDS,
  SPATIAL_PALETTES,
  ZONE_FILLS,
  ZONE_DEFAULT,
  FLOW_STYLES,
  createSpatialDoc,
  nextSpatialId,
  makeBackground,
  makeZone,
  makeFlow,
  makeAnnotation,
  refreshLegend,
  applySpatialPalette,
  rectPoints,
  normaliseRectPoints,
  movePoints,
  setRectVertex,
  setPolygonVertex,
  elementAt,
  removeElement,
  isLayerVisible,
  isLayerLocked,
  isElementVisible,
  isElementLocked,
  annotationName,
  annotationBounds,
  leaderPoints,
  legendBox,
  legendItemsVisible,
  layerOrderTopDown,
  moveLayerOrder,
  moveElementOrder,
  hitTestSpatial,
  vertexHit,
  arrowHead,
  flowArrowSize,
  dashArray,
  backgroundContainRect,
  fitViewBox,
  zoomViewBox,
  spatialCounts,
  spatialProjectFromDoc,
  parseSpatialProject,
  serialiseSpatialProject,
  spatialToSVG,
  spatialPngSize,
  cleanSpatialName,
  normaliseHex,
  isSafeBackgroundDataUrl,
  backgroundKind
} from './spatial.js?v=6.1b';

import { createHistory } from './history.js?v=4.8.0';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STORAGE_KEY = 'hjstudio.spatial.v1';
const MODE_KEY = 'hjstudio.workspace.v1';
const MAX_BG_BYTES = 3 * 1024 * 1024;
const MAX_SVG_TEXT_BYTES = 1200 * 1024;
const MAX_BG_DATA_CHARS = 4800000;
const SAVE_DEBOUNCE = 600;
const HISTORY_DEBOUNCE = 260;
const MIN_SCALE = 0.12;
const MAX_SCALE = 8;
const EXAMPLE_URL = new URL('../../assets/spatial/example-plan.svg', import.meta.url).href;

const TOOL_HINTS = {
  select: '选择 · 拖动元素或顶点，Delete 删除，Esc 取消',
  rect: '矩形分区 · 按住拖动绘制，Esc 取消',
  polygon: '多边形分区 · 单击加点，点击起点或双击/回车闭合',
  path: '动线 · 单击加点，双击/回车完成，Esc 取消',
  annotate: '标注 · 单击画布添加文字；选中后在右侧编辑内容、字号、颜色与对齐',
  pan: '平移画布 · 拖动移动视图，滚轮缩放'
};

const EXAMPLE_ZONES = [
  { name: '接待与等候', shape: 'rect', points: rectPoints(140, 170, 360, 230), fill: '#61c0bf', opacity: 0.24 },
  { name: '会议区', shape: 'polygon', points: [[560, 160], [980, 160], [980, 420], [760, 420], [560, 330]], fill: '#5b8ff9', opacity: 0.22 },
  { name: '开放工作区', shape: 'rect', points: rectPoints(560, 480, 760, 340), fill: '#f6bd16', opacity: 0.18 },
  { name: '服务核心', shape: 'rect', points: rectPoints(1360, 160, 160, 660), fill: '#7262fd', opacity: 0.2 }
];

const EXAMPLE_FLOWS = [
  {
    name: '主要到达动线',
    tier: 'primary',
    points: [[810, 980], [810, 760], [810, 620], [500, 620], [500, 430]]
  },
  {
    name: '次要内部动线',
    tier: 'secondary',
    points: [[500, 400], [500, 500], [640, 500], [640, 700], [1000, 700]]
  }
];

function safeStorage(action) {
  try {
    return action(window.localStorage);
  } catch (err) {
    return null;
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function formatTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsText(file);
  });
}

function measureImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth || 1600, height: image.naturalHeight || 1000 });
    image.onerror = () => reject(new Error('无法解析底图尺寸'));
    image.src = dataUrl;
  });
}

/**
 * SVG sanitiser: strip executable nodes, external references, inline styles
 * and event handlers. Returns a minimal serialised document plus dimensions.
 */
export function sanitiseSvgSource(text) {
  const source = String(text || '');
  if (!source.trim()) throw new Error('SVG 内容为空');
  if (source.length > MAX_SVG_TEXT_BYTES) throw new Error('SVG 文件过大');
  const parser = new DOMParser();
  const parsed = parser.parseFromString(source, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) throw new Error('SVG 解析失败');
  const root = parsed.documentElement;
  if (!root || root.localName.toLowerCase() !== 'svg') throw new Error('不是有效的 SVG 文件');

  const REMOVE = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed', 'audio', 'video', 'style', 'image', 'animate', 'set', 'animatetransform', 'animatemotion', 'discard']);
  const walk = (element) => {
    for (const child of Array.from(element.children)) {
      if (REMOVE.has(child.localName.toLowerCase())) {
        child.remove();
        continue;
      }
      walk(child);
    }
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        element.removeAttribute(attr.name);
        continue;
      }
      if (name === 'style' || name === 'src' || name === 'srcset' || name === 'data' || name === 'action' || name === 'poster') {
        element.removeAttribute(attr.name);
        continue;
      }
      if (name === 'href' || name === 'xlink:href') {
        if (!String(attr.value).trim().startsWith('#')) element.removeAttribute(attr.name);
        continue;
      }
      if (/url\s*\(\s*['"]?(?!#)/i.test(attr.value)) {
        element.removeAttribute(attr.name);
      }
    }
  };
  walk(root);
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  if (!root.getAttribute('viewBox')) {
    const width = parseFloat(root.getAttribute('width')) || 1600;
    const height = parseFloat(root.getAttribute('height')) || 1000;
    root.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  }
  const serialised = new XMLSerializer().serializeToString(root);
  if (!/<svg[\s>]/i.test(serialised)) throw new Error('SVG 净化失败');

  let width = parseFloat(root.getAttribute('width')) || 0;
  let height = parseFloat(root.getAttribute('height')) || 0;
  const viewBox = String(root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (viewBox.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) {
    width = width || viewBox[2];
    height = height || viewBox[3];
    if (!width || !height) {
      const ratio = viewBox[2] / viewBox[3];
      width = 1600;
      height = Math.round(width / ratio);
    }
  }
  if (!width || !height) {
    width = 1600;
    height = 1000;
  }
  return { svg: serialised, width: Math.max(1, width), height: Math.max(1, height) };
}

function sanitiseSvgDataUrl(dataUrl) {
  const text = String(dataUrl || '');
  const match = /^data:image\/svg\+xml(?:;charset=[^;,]+)?(;base64)?,(.*)$/is.exec(text);
  if (!match) return null;
  let source;
  try {
    source = match[1] ? atob(match[2]) : decodeURIComponent(match[2]);
  } catch (err) {
    return null;
  }
  const clean = sanitiseSvgSource(source);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clean.svg);
}

function prepareBackgroundDataUrl(dataUrl) {
  if (!isSafeBackgroundDataUrl(dataUrl)) throw new Error('底图数据无效');
  const kind = backgroundKind(dataUrl);
  if (kind === 'svg') {
    const clean = sanitiseSvgDataUrl(dataUrl);
    if (!clean) throw new Error('SVG 底图无效');
    if (clean.length > MAX_BG_DATA_CHARS) throw new Error('底图数据过大');
    return clean;
  }
  return dataUrl;
}

function createElement(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      node.setAttribute(key, String(value));
    }
  }
  if (text != null) node.textContent = text;
  return node;
}

function polygonPoints(points) {
  return points.map((p) => p[0] + ',' + p[1]).join(' ');
}

export function mountSpatialStudio() {
  if (activeController) return activeController;
  const root = document.querySelector('[data-spatial-root]');
  if (!root) return null;

  const section = document.getElementById('studio') || root.closest('section');
  const files = {
    background: root.querySelector('[data-bg-file]'),
    project: root.querySelector('[data-project-file]')
  };
  const ui = {
    svg: root.querySelector('[data-spatial-svg]'),
    viewport: root.querySelector('[data-spatial-viewport]'),
    empty: root.querySelector('[data-spatial-empty]'),
    hint: root.querySelector('[data-spatial-hint]'),
    coords: root.querySelector('[data-spatial-coords]'),
    counts: root.querySelector('[data-spatial-counts]'),
    zoom: root.querySelector('[data-spatial-zoom]'),
    saved: root.querySelector('[data-spatial-saved]'),
    inspector: root.querySelector('[data-spatial-inspector]'),
    layerList: root.querySelector('[data-layer-list]'),
    legendList: root.querySelector('[data-legend-list]'),
    panel: root.querySelector('[data-inspector-panel="props"]'),
    layerPanel: root.querySelector('[data-inspector-panel="layers"]')
  };
  if (!ui.svg || !ui.viewport) return null;

  const posterArt = section ? Array.from(section.querySelectorAll('[data-studio-art="poster"]')) : [];
  const modeButtons = section ? Array.from(section.querySelectorAll('[data-workspace-mode]')) : [];
  const toolButtons = Array.from(root.querySelectorAll('[data-spatial-tool]'));
  const toolLabel = root.querySelector('[data-spatial-tool-label]');
  const sections = {
    empty: root.querySelector('[data-inspector="empty"]'),
    background: root.querySelector('[data-inspector="background"]'),
    zone: root.querySelector('[data-inspector="zone"]'),
    flow: root.querySelector('[data-inspector="flow"]'),
    annotation: root.querySelector('[data-inspector="annotation"]'),
    legend: root.querySelector('[data-inspector="legend"]')
  };
  const actionButtons = {
    undo: root.querySelector('[data-spatial-action="undo"]'),
    redo: root.querySelector('[data-spatial-action="redo"]')
  };
  const bgFields = {
    name: root.querySelector('[data-bg-name]'),
    kind: root.querySelector('[data-bg-kind]'),
    opacity: root.querySelector('[data-bg-opacity]'),
    opacityOut: root.querySelector('[data-bg-opacity-out]'),
    lock: root.querySelector('[data-bg-lock]'),
    replace: root.querySelector('[data-bg-replace]'),
    import: root.querySelector('[data-bg-import]'),
    remove: root.querySelector('[data-bg-remove]')
  };
  const zoneFields = {
    name: root.querySelector('[data-zone-name]'),
    shape: root.querySelector('[data-zone-shape]'),
    fill: root.querySelector('[data-zone-fill]'),
    color: root.querySelector('[data-zone-color]'),
    opacity: root.querySelector('[data-zone-opacity]'),
    opacityOut: root.querySelector('[data-zone-opacity-out]'),
    points: root.querySelector('[data-zone-points]'),
    remove: root.querySelector('[data-zone-remove]')
  };
  const flowFields = {
    name: root.querySelector('[data-flow-name]'),
    color: root.querySelector('[data-flow-color]'),
    width: root.querySelector('[data-flow-width]'),
    widthOut: root.querySelector('[data-flow-width-out]'),
    dash: root.querySelector('[data-flow-dash]'),
    arrowStart: root.querySelector('[data-flow-arrow-start]'),
    arrowEnd: root.querySelector('[data-flow-arrow-end]'),
    points: root.querySelector('[data-flow-points]'),
    remove: root.querySelector('[data-flow-remove]')
  };
  const docFields = {
    name: root.querySelector('[data-doc-name]'),
    meta: root.querySelector('[data-doc-meta]'),
    exportJson: root.querySelector('[data-doc-action="json"]'),
    exportSvg: root.querySelector('[data-doc-action="svg"]'),
    palette: root.querySelector('[data-palette]'),
    exportBackground: root.querySelector('[data-export-bg]')
  };
  const annotationFields = {
    text: root.querySelector('[data-ann-text]'),
    size: root.querySelector('[data-ann-size]'),
    sizeOut: root.querySelector('[data-ann-size-out]'),
    color: root.querySelector('[data-ann-color]'),
    align: root.querySelector('[data-ann-align]'),
    meta: root.querySelector('[data-ann-meta]'),
    remove: root.querySelector('[data-ann-remove]')
  };
  const legendFields = {
    title: root.querySelector('[data-legend-title]'),
    list: ui.legendList
  };

  const state = {
    doc: createSpatialDoc(),
    selection: null,
    tool: 'select',
    view: { x: 0, y: 0, w: SPATIAL_CANVAS.width, h: SPATIAL_CANVAS.height, scale: 1 },
    saveTimer: 0,
    historyTimer: 0,
    savedAt: null,
    dirty: false,
    draft: null,
    hover: null,
    drag: null,
    pan: null,
    spaceDown: false,
    bgKeys: new Map(),
    bgCounter: 0,
    fitted: false,
    mode: 'poster',
    annotationKind: 'text',
    panel: 'props',
    panelCollapsed: false,
    exportBusy: false,
    mounted: true
  };
  const history = createHistory(SPATIAL_HISTORY_LIMIT);
  const abort = new AbortController();
  const signal = abort.signal;

  function ensureBgKey(bg) {
    if (!bg) return null;
    if (!bg._key) {
      state.bgCounter += 1;
      bg._key = 'bg-' + state.bgCounter;
      state.bgKeys.set(bg._key, bg.dataUrl);
    } else if (!state.bgKeys.has(bg._key)) {
      state.bgKeys.set(bg._key, bg.dataUrl);
    }
    return bg._key;
  }

  /** Snapshot without the full base-image payload; history resolves keys. */
  function snapshot() {
    const doc = clone(state.doc);
    if (doc.background) {
      ensureBgKey(state.doc.background);
      doc.background._key = state.doc.background._key;
      delete doc.background.dataUrl;
    }
    return { doc, selection: state.selection ? { ...state.selection } : null };
  }

  function restore(snap) {
    if (!snap || !snap.doc) return;
    const doc = clone(snap.doc);
    if (doc.background) {
      const key = doc.background._key;
      const dataUrl = key ? state.bgKeys.get(key) : null;
      if (dataUrl) {
        doc.background.dataUrl = dataUrl;
      } else {
        doc.background = null;
      }
    }
    state.doc = doc;
    state.selection = snap.selection || null;
    if (state.selection && !elementAt(state.doc, state.selection.kind, state.selection.id)) {
      state.selection = null;
    }
    syncAll();
  }

  function commitHistory() {
    window.clearTimeout(state.historyTimer);
    state.historyTimer = 0;
    history.push(snapshot());
    syncHistoryButtons();
  }

  function queueHistory() {
    window.clearTimeout(state.historyTimer);
    state.historyTimer = window.setTimeout(commitHistory, HISTORY_DEBOUNCE);
  }

  function markChanged({ history: record = true } = {}) {
    refreshLegend(state.doc);
    state.dirty = true;
    if (record) queueHistory();
    scheduleSave();
    syncCounts();
    syncSaved();
  }

  function scheduleSave(delay = SAVE_DEBOUNCE) {
    window.clearTimeout(state.saveTimer);
    state.saveTimer = window.setTimeout(persistNow, delay);
  }

  function persistNow() {
    window.clearTimeout(state.saveTimer);
    state.saveTimer = 0;
    if (!state.mounted) return;
    const project = spatialProjectFromDoc(state.doc);
    const result = safeStorage((storage) => {
      storage.setItem(STORAGE_KEY, serialiseSpatialProject(project));
      return true;
    });
    if (!result) {
      setSaved('本地保存失败 · 请导出工程', true);
      return;
    }
    state.savedAt = new Date();
    state.dirty = false;
    syncSaved();
  }

  function setSaved(text, isError) {
    if (!ui.saved) return;
    ui.saved.textContent = text;
    ui.saved.classList.toggle('is-error', !!isError);
  }

  function syncSaved() {
    if (state.dirty) {
      setSaved('未保存', false);
      return;
    }
    setSaved(state.savedAt ? '已保存 ' + formatTime(state.savedAt) : '就绪', false);
  }

  function syncCounts() {
    const counts = spatialCounts(state.doc);
    if (ui.counts) {
      const notes = (state.doc.annotations || []).length;
      ui.counts.textContent = '分区 ' + counts.zones + ' · 动线 ' + counts.flows +
        (notes ? ' · 标注 ' + notes : '') + (counts.background ? ' · 底图 1' : '');
    }
    if (ui.empty) {
      ui.empty.hidden = !!(counts.zones || counts.flows || counts.background || (state.doc.annotations || []).length);
    }
  }

  function syncHistoryButtons() {
    if (actionButtons.undo) actionButtons.undo.disabled = !history.canUndo();
    if (actionButtons.redo) actionButtons.redo.disabled = !history.canRedo();
  }

  function syncTool() {
    for (const button of toolButtons) {
      const active = button.dataset.spatialTool === state.tool;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (toolLabel) {
      const tool = SPATIAL_TOOLS.find((item) => item.id === state.tool);
      toolLabel.textContent = tool ? tool.zh + ' / ' + tool.en : '';
    }
    if (ui.hint) ui.hint.textContent = TOOL_HINTS[state.tool] || '';
    ui.svg.dataset.tool = state.tool;
    ui.svg.style.cursor = state.tool === 'pan' || state.spaceDown ? 'grab' : state.tool === 'select' ? 'default' : 'crosshair';
  }

  function syncSelectionUI() {
    const bg = state.doc.background;
    const zone = state.selection && state.selection.kind === 'zone' ? elementAt(state.doc, 'zone', state.selection.id) : null;
    const flow = state.selection && state.selection.kind === 'flow' ? elementAt(state.doc, 'flow', state.selection.id) : null;
    const note = state.selection && state.selection.kind === 'annotation' ? elementAt(state.doc, 'annotation', state.selection.id) : null;
    const legendSelected = !!(state.selection && state.selection.kind === 'legend');

    if (sections.background) sections.background.hidden = !bg;
    if (sections.zone) sections.zone.hidden = !zone;
    if (sections.flow) sections.flow.hidden = !flow;
    if (sections.annotation) sections.annotation.hidden = !note;
    if (sections.legend) sections.legend.hidden = !legendSelected;
    if (sections.empty) sections.empty.hidden = !!(zone || flow || note || bg || (state.doc.annotations || []).length);

    if (bg && bgFields.name) {
      bgFields.name.value = bg.name;
      bgFields.kind.textContent = (bg.kind === 'svg' ? 'SVG 矢量' : bg.kind === 'jpeg' ? 'JPG 位图' : 'PNG 位图') + ' · ' + Math.round(bg.width) + '×' + Math.round(bg.height);
      bgFields.opacity.value = String(Math.round(bg.opacity * 100));
      bgFields.opacityOut.textContent = Math.round(bg.opacity * 100) + '%';
      bgFields.lock.checked = !!bg.locked;
      bgFields.lock.setAttribute('aria-checked', bg.locked ? 'true' : 'false');
    }
    if (bgFields.import) bgFields.import.hidden = !!bg;
    if (bgFields.replace) bgFields.replace.hidden = !bg;
    if (bgFields.remove) bgFields.remove.hidden = !bg;

    if (zone) {
      zoneFields.name.value = zone.name;
      zoneFields.shape.textContent = zone.shape === 'rect' ? '矩形 · 4 顶点' : '多边形 · ' + zone.points.length + ' 顶点';
      zoneFields.color.value = zone.fill;
      zoneFields.opacity.value = String(Math.round(zone.opacity * 100));
      zoneFields.opacityOut.textContent = Math.round(zone.opacity * 100) + '%';
      zoneFields.points.textContent = zone.points.length + ' 个顶点 · 拖动顶点可编辑';
      for (const swatch of Array.from(zoneFields.fill.querySelectorAll('[data-zone-swatch]'))) {
        swatch.classList.toggle('is-active', swatch.dataset.zoneSwatch.toLowerCase() === zone.fill.toLowerCase());
      }
    }

    if (flow) {
      flowFields.name.value = flow.name;
      flowFields.color.value = flow.color;
      flowFields.width.value = String(flow.width);
      flowFields.widthOut.textContent = String(flow.width);
      flowFields.arrowStart.checked = !!flow.arrowStart;
      flowFields.arrowEnd.checked = !!flow.arrowEnd;
      flowFields.points.textContent = flow.points.length + ' 个顶点 · 拖动顶点可调整走线';
      for (const button of Array.from(root.querySelectorAll('[data-flow-tier]'))) {
        button.classList.toggle('is-active', button.dataset.flowTier === flow.tier);
      }
      for (const button of Array.from(flowFields.dash.querySelectorAll('[data-flow-dash-value]'))) {
        button.classList.toggle('is-active', button.dataset.flowDashValue === flow.dash);
      }
    }

    if (note) {
      if (annotationFields.text) annotationFields.text.value = note.text;
      if (annotationFields.size) annotationFields.size.value = String(Math.round(note.fontSize));
      if (annotationFields.sizeOut) annotationFields.sizeOut.textContent = String(Math.round(note.fontSize));
      if (annotationFields.color) annotationFields.color.value = note.color;
      if (annotationFields.meta) {
        annotationFields.meta.textContent = note.kind === 'leader'
          ? '拖动文字移动；拖动引线末端圆点调整指向。'
          : '拖动文字移动；右侧可编辑字体、颜色与对齐。';
      }
      for (const button of Array.from(root.querySelectorAll('[data-ann-kind]'))) {
        button.classList.toggle('is-active', button.dataset.annKind === note.kind);
      }
      for (const button of Array.from(root.querySelectorAll('[data-ann-align-value]'))) {
        button.classList.toggle('is-active', button.dataset.annAlignValue === note.align);
      }
    }
    if (legendSelected) {
      if (legendFields.title) legendFields.title.value = state.doc.legend.title;
      if (legendFields.list && !state.drag) {
        legendFields.list.replaceChildren();
        for (const item of state.doc.legend.items || []) {
          const row = document.createElement('label');
          row.className = 'spatial-legend-item';
          const fill = document.createElement('input');
          fill.type = 'color';
          fill.value = item.color;
          fill.disabled = true;
          fill.setAttribute('aria-label', '图例颜色（由图形决定）');
          const swatch = document.createElement('span');
          swatch.className = 'spatial-legend-item__type';
          swatch.textContent = item.type === 'zone' ? '分区' : '动线';
          const text = document.createElement('input');
          text.type = 'text';
          text.maxLength = 64;
          text.value = item.label;
          text.dataset.legendItemLabel = item.key;
          text.setAttribute('aria-label', '图例标签');
          const toggle = document.createElement('input');
          toggle.type = 'checkbox';
          toggle.checked = !item.hidden;
          toggle.dataset.legendItemVisible = item.key;
          toggle.setAttribute('aria-label', '显示此图例条目');
          row.append(fill, text, toggle);
          legendFields.list.append(row);
        }
      }
    }

    if (docFields.name) docFields.name.value = state.doc.name;
    if (docFields.meta) docFields.meta.textContent = Math.round(state.doc.canvas.width) + ' × ' + Math.round(state.doc.canvas.height) + ' 绘图单位 · 示意图，无比例';
    if (docFields.palette) docFields.palette.value = state.doc.palette || 'custom';
    if (docFields.exportBackground) docFields.exportBackground.value = state.doc.exportBackground || 'white';
    if (!state.drag) renderLayerList();
    syncHistoryButtons();
    syncCounts();
  }

  function layerElements(layerId) {
    if (layerId === 'background') return state.doc.background ? [{ kind: 'background', id: state.doc.background.id, item: state.doc.background, name: state.doc.background.name || '底图' }] : [];
    if (layerId === 'zones') return state.doc.zones.map((item) => ({ kind: 'zone', id: item.id, item, name: item.name || '功能区' }));
    if (layerId === 'flows') return state.doc.flows.map((item) => ({ kind: 'flow', id: item.id, item, name: item.name || '动线' }));
    if (layerId === 'annotations') return (state.doc.annotations || []).map((item) => ({ kind: 'annotation', id: item.id, item, name: annotationName(item) }));
    return [{ kind: 'legend', id: 'legend', item: state.doc.legend, name: state.doc.legend.title || '图例' }];
  }

  function layerOfSelection() {
    if (!state.selection) return null;
    if (state.selection.kind === 'zone') return 'zones';
    if (state.selection.kind === 'flow') return 'flows';
    if (state.selection.kind === 'annotation') return 'annotations';
    if (state.selection.kind === 'background') return 'background';
    if (state.selection.kind === 'legend') return 'legend';
    return null;
  }

  function layerButton(label, title, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'spatial-layer-btn';
    button.textContent = label;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      action(button);
    }, { signal });
    return button;
  }

  function renderLayerList() {
    if (!ui.layerList) return;
    const fragment = document.createDocumentFragment();
    const activeLayer = layerOfSelection();
    for (const layerId of layerOrderTopDown(state.doc)) {
      const layer = {
        name: state.doc.layers.names[layerId],
        visible: state.doc.layers.visible[layerId] !== false,
        locked: state.doc.layers.locked[layerId] === true
      };
      const row = document.createElement('section');
      row.className = 'spatial-layer' + (activeLayer === layerId ? ' is-active' : '') +
        (layer.visible === false ? ' is-hidden' : '');
      row.dataset.layerRow = layerId;
      const head = document.createElement('div');
      head.className = 'spatial-layer__head';
      head.addEventListener('click', () => selectLayer(layerId), { signal });
      const grip = document.createElement('span');
      grip.className = 'spatial-layer__grip';
      grip.textContent = '⋮⋮';
      const name = document.createElement('input');
      name.type = 'text';
      name.className = 'spatial-layer__name';
      name.value = layer.name;
      name.maxLength = 24;
      name.dataset.layerName = layerId;
      name.setAttribute('aria-label', '图层名称');
      name.addEventListener('click', (event) => event.stopPropagation(), { signal });
      name.addEventListener('change', () => {
        state.doc.layers.names[layerId] = cleanSpatialName(name.value, layerId);
        commitHistory();
        markChanged({ history: false });
      }, { signal });
      const eye = layerButton(layer.visible === false ? '○' : '◉', layer.visible === false ? '显示图层' : '隐藏图层', () => {
        state.doc.layers.visible[layerId] = layer.visible === false;
        if (state.doc.layers.visible[layerId] === false && layerOfSelection() === layerId) select(null);
        commitHistory();
        markChanged({ history: false });
        syncAll();
      });
      const lock = layerButton(layer.locked ? '▣' : '□', layer.locked ? '解锁图层' : '锁定图层', () => {
        state.doc.layers.locked[layerId] = !layer.locked;
        commitHistory();
        markChanged({ history: false });
        syncAll();
      });
      const up = layerButton('↑', '图层上移', () => {
        if (moveLayerOrder(state.doc, layerId, 'up')) {
          commitHistory();
          markChanged({ history: false });
          syncAll();
        }
      });
      const down = layerButton('↓', '图层下移', () => {
        if (moveLayerOrder(state.doc, layerId, 'down')) {
          commitHistory();
          markChanged({ history: false });
          syncAll();
        }
      });
      const focus = layerButton('⌖', '选中并定位图层', () => selectLayer(layerId, true));
      head.append(grip, name, eye, lock, up, down, focus);
      row.append(head);

      const items = layerElements(layerId);
      if (items.length && layerId !== 'legend') {
        const list = document.createElement('div');
        list.className = 'spatial-layer__items';
        for (const entry of items) {
          const itemRow = document.createElement('div');
          itemRow.className = 'spatial-layer__item' +
            (state.selection && state.selection.kind === entry.kind && state.selection.id === entry.id ? ' is-active' : '');
          const label = document.createElement('span');
          label.className = 'spatial-layer__label';
          label.textContent = entry.name;
          label.title = entry.name;
          label.addEventListener('click', () => {
            state.selection = { kind: entry.kind, id: entry.id, vertex: null };
            render();
            syncSelectionUI();
          }, { signal });
          const itemEye = layerButton(entry.item.visible === false ? '○' : '◉', '显示 / 隐藏对象', () => {
            entry.item.visible = entry.item.visible === false;
            commitHistory();
            markChanged({ history: false });
            syncAll();
          });
          const itemLock = layerButton(entry.item.locked ? '▣' : '□', '锁定 / 解锁对象', () => {
            entry.item.locked = !entry.item.locked;
            commitHistory();
            markChanged({ history: false });
            syncAll();
          });
          itemRow.append(label, itemEye, itemLock);
          if (entry.kind !== 'background') {
            itemRow.append(
              layerButton('↑', '对象上移', () => {
                if (moveElementOrder(state.doc, entry.kind, entry.id, 'up')) {
                  refreshLegend(state.doc);
                  commitHistory();
                  markChanged({ history: false });
                  syncAll();
                }
              }),
              layerButton('↓', '对象下移', () => {
                if (moveElementOrder(state.doc, entry.kind, entry.id, 'down')) {
                  refreshLegend(state.doc);
                  commitHistory();
                  markChanged({ history: false });
                  syncAll();
                }
              })
            );
          }
          list.append(itemRow);
        }
        row.append(list);
      }
      fragment.append(row);
    }
    ui.layerList.replaceChildren(fragment);
  }

  function centerOnBounds(bounds) {
    if (!bounds) return;
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    state.view.x = cx - state.view.w / 2;
    state.view.y = cy - state.view.h / 2;
    syncView();
  }

  function selectLayer(layerId, focus) {
    const items = layerElements(layerId).filter((entry) => entry.item.visible !== false);
    const chosen = items.find((entry) => state.selection && state.selection.kind === entry.kind && state.selection.id === entry.id) || items[items.length - 1];
    if (!chosen) {
      state.selection = null;
      render();
      syncSelectionUI();
      return;
    }
    state.selection = { kind: chosen.kind, id: chosen.id, vertex: null };
    render();
    syncSelectionUI();
    if (focus) {
      if (chosen.kind === 'legend') centerOnBounds(legendBox(state.doc));
      else {
        const b = chosen.item;
        if (chosen.kind === 'annotation') centerOnBounds(annotationBounds(b));
        else if (chosen.kind === 'background') centerOnBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        else {
          const xs = b.points.map((p) => p[0]);
          const ys = b.points.map((p) => p[1]);
          centerOnBounds({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) });
        }
      }
    }
  }

  function syncView() {
    const { x, y, w, h } = state.view;
    ui.svg.setAttribute('viewBox', [x, y, w, h].map((v) => Math.round(v * 100) / 100).join(' '));
    if (ui.zoom) ui.zoom.textContent = Math.round(state.view.scale * 100) + '%';
  }

  function syncAll() {
    state.selection = state.selection || null;
    render();
    syncSelectionUI();
    syncView();
    syncTool();
    syncCounts();
  }

  function viewRect() {
    return { x: state.view.x, y: state.view.y, width: state.view.w, height: state.view.h };
  }

  function fitView() {
    const width = ui.viewport.clientWidth;
    const height = ui.viewport.clientHeight;
    if (!width || !height) return;
    // The viewBox matches the viewport aspect so `scale` is the actual CSS
    // pixel per drawing unit. This keeps the zoom label, wheel anchoring and
    // pointer panning on one coordinate system (no hidden SVG letterbox).
    state.view = fitViewBox(state.doc.canvas, { width, height }, 0.94, MIN_SCALE, MAX_SCALE);
    state.fitted = true;
    syncView();
  }

  function zoomAt(nextScale, clientX, clientY) {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale));
    if (!Number.isFinite(scale) || scale === state.view.scale) return;
    const width = ui.viewport.clientWidth;
    const height = ui.viewport.clientHeight;
    if (!width || !height) return;
    const point = clientToView(clientX, clientY);
    if (!point) return;
    const next = zoomViewBox(state.view, point, scale, { width, height });
    if (next) {
      state.view = next;
      syncView();
    }
  }

  function clientToView(clientX, clientY) {
    const ctm = ui.svg.getScreenCTM();
    if (!ctm) return null;
    const point = ui.svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const result = point.matrixTransform(ctm.inverse());
    return { x: result.x, y: result.y };
  }

  function insideCanvas(point) {
    return !!point && point.x >= 0 && point.y >= 0 && point.x <= state.doc.canvas.width && point.y <= state.doc.canvas.height;
  }

  function render() {
    const defs = createElement('defs');
    const gridId = 'hj-spatial-grid';
    const pattern = createElement('pattern', { id: gridId, width: 40, height: 40, patternUnits: 'userSpaceOnUse' });
    pattern.append(
      createElement('path', { d: 'M 40 0 L 0 0 0 40', fill: 'none', stroke: '#efefec', 'stroke-width': 1 }),
      createElement('path', { d: 'M 200 0 L 0 0 0 200', fill: 'none', stroke: '#e5e4e0', 'stroke-width': 1 })
    );
    defs.append(pattern);

    const canvasRect = createElement('rect', { width: state.doc.canvas.width, height: state.doc.canvas.height, fill: '#fbfbf9' });
    const grid = createElement('rect', { width: state.doc.canvas.width, height: state.doc.canvas.height, fill: 'url(#' + gridId + ')' });
    const layerGroups = {
      background: createElement('g', { 'data-layer': 'background' }),
      zones: createElement('g', { 'data-layer': 'zones' }),
      flows: createElement('g', { 'data-layer': 'flows' }),
      annotations: createElement('g', { 'data-layer': 'annotations' }),
      legend: createElement('g', { 'data-layer': 'legend' })
    };
    const draftLayer = createElement('g', { 'data-layer': 'draft' });
    const overlay = createElement('g', { 'data-layer': 'overlay' });
    const bgLayer = layerGroups.background;
    const zoneLayer = layerGroups.zones;
    const flowLayer = layerGroups.flows;
    const bg = state.doc.background;
    if (bg && isLayerVisible(state.doc, 'background') && bg.visible !== false) {
      bgLayer.append(createElement('image', {
        href: bg.dataUrl,
        x: bg.x,
        y: bg.y,
        width: bg.width,
        height: bg.height,
        opacity: bg.opacity,
        preserveAspectRatio: 'none'
      }));
      if (state.selection && state.selection.kind === 'background' && !bg.locked && !isLayerLocked(state.doc, 'background')) {
        bgLayer.append(createElement('rect', {
          x: bg.x,
          y: bg.y,
          width: bg.width,
          height: bg.height,
          fill: 'none',
          stroke: '#2a2f35',
          'stroke-width': 1.5 / state.view.scale,
          'stroke-dasharray': [8 / state.view.scale, 5 / state.view.scale].join(' ')
        }));
      }
    }

    for (const zone of state.doc.zones) {
      if (!isLayerVisible(state.doc, 'zones') || zone.visible === false) continue;
      const selected = state.selection && state.selection.kind === 'zone' && state.selection.id === zone.id;
      const shape = zone.shape === 'rect'
        ? createElement('rect', rectAttrs(normaliseRectPoints(zone.points)))
        : createElement('polygon', { points: polygonPoints(zone.points) });
      shape.setAttribute('fill', zone.fill);
      shape.setAttribute('fill-opacity', String(zone.opacity));
      shape.setAttribute('stroke', zone.fill);
      shape.setAttribute('stroke-width', String(1 / state.view.scale));
      shape.setAttribute('stroke-opacity', String(Math.min(1, zone.opacity + 0.3)));
      shape.dataset.kind = 'zone';
      shape.dataset.id = zone.id;
      if (selected && !zone.locked && !isLayerLocked(state.doc, 'zones')) {
        shape.setAttribute('stroke', '#20252b');
        shape.setAttribute('stroke-width', String(1.8 / state.view.scale));
        shape.setAttribute('stroke-dasharray', [7 / state.view.scale, 4 / state.view.scale].join(' '));
      }
      zoneLayer.append(shape);
    }

    for (const flow of state.doc.flows) {
      if (!isLayerVisible(state.doc, 'flows') || flow.visible === false) continue;
      const selected = state.selection && state.selection.kind === 'flow' && state.selection.id === flow.id;
      const line = createElement('polyline', {
        points: polygonPoints(flow.points),
        fill: 'none',
        stroke: flow.color,
        'stroke-width': String(flow.width),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      });
      if (flow.dash === 'dashed') line.setAttribute('stroke-dasharray', dashArray(flow));
      line.dataset.kind = 'flow';
      line.dataset.id = flow.id;
      if (selected && !flow.locked && !isLayerLocked(state.doc, 'flows')) {
        const halo = createElement('polyline', {
          points: polygonPoints(flow.points),
          fill: 'none',
          stroke: '#20252b',
          'stroke-width': String(flow.width + 4 / state.view.scale),
          'stroke-opacity': 0.22,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        });
        flowLayer.append(halo);
      }
      flowLayer.append(line);
      const size = flowArrowSize(flow);
      if (flow.arrowEnd) {
        const head = arrowHead(flow.points, size, false);
        if (head) flowLayer.append(createElement('polygon', { points: polygonPoints(head.points), fill: flow.color }));
      }
      if (flow.arrowStart) {
        const head = arrowHead(flow.points, size, true);
        if (head) flowLayer.append(createElement('polygon', { points: polygonPoints(head.points), fill: flow.color }));
      }
    }

    if (isLayerVisible(state.doc, 'annotations')) {
      for (const note of state.doc.annotations || []) {
        if (note.visible === false) continue;
        const selected = state.selection && state.selection.kind === 'annotation' && state.selection.id === note.id;
        const box = annotationBounds(note);
        const fontSize = note.fontSize;
        const leader = leaderPoints(note);
        if (leader) {
          layerGroups.annotations.append(createElement('line', {
            x1: leader.from[0], y1: leader.from[1], x2: leader.to[0], y2: leader.to[1],
            stroke: note.color, 'stroke-width': 1.4, opacity: note.opacity
          }));
          layerGroups.annotations.append(createElement('circle', {
            cx: leader.to[0], cy: leader.to[1], r: 2.8, fill: note.color, opacity: note.opacity
          }));
        }
        const text = createElement('text', {
          x: note.align === 'center' ? box.x + box.width / 2 : note.align === 'right' ? box.x + box.width : box.x,
          y: box.y + fontSize * 0.86,
          'font-family': 'Helvetica, Arial, sans-serif',
          'font-size': fontSize,
          'font-weight': ANNOTATION_KINDS[note.kind].weight,
          fill: note.color,
          'text-anchor': note.align === 'center' ? 'middle' : note.align === 'right' ? 'end' : 'start',
          opacity: note.opacity
        });
        text.dataset.kind = 'annotation';
        text.dataset.id = note.id;
        const lines = String(note.text || '').split('\n').slice(0, 8);
        lines.forEach((line, index) => {
          const tspan = createElement('tspan', {
            x: note.align === 'center' ? box.x + box.width / 2 : note.align === 'right' ? box.x + box.width : box.x,
            y: box.y + fontSize * 0.86 + index * fontSize * 1.28
          });
          tspan.textContent = line;
          text.append(tspan);
        });
        layerGroups.annotations.append(text);
        if (selected && !note.locked && !isLayerLocked(state.doc, 'annotations')) {
          layerGroups.annotations.append(createElement('rect', {
            x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4,
            fill: 'none', stroke: '#20252b', 'stroke-width': 1.4 / state.view.scale,
            'stroke-dasharray': [5 / state.view.scale, 3 / state.view.scale].join(' ')
          }));
          if (leader) {
            overlay.append(createElement('circle', {
              cx: leader.to[0], cy: leader.to[1], r: 5.5 / state.view.scale,
              fill: '#ccff00', stroke: '#15181b', 'stroke-width': 1.4 / state.view.scale,
              'data-ann-leader-handle': '1'
            }));
          }
        }
      }
    }

    if (isLayerVisible(state.doc, 'legend') && state.doc.legend.visible !== false) {
      const box = legendBox(state.doc);
      const legendGroup = layerGroups.legend;
      legendGroup.dataset.kind = 'legend';
      legendGroup.dataset.id = 'legend';
      legendGroup.append(createElement('rect', {
        x: box.x, y: box.y, width: box.width, height: box.height,
        fill: '#ffffff', 'fill-opacity': 0.93, stroke: '#d6dbd6', 'stroke-width': 1
      }));
      const title = createElement('text', {
        x: box.x + 14, y: box.y + 24, 'font-family': 'Helvetica, Arial, sans-serif',
        'font-size': 14, 'font-weight': 700, fill: '#20252b'
      });
      title.textContent = box.title;
      legendGroup.append(title);
      box.items.forEach((item, index) => {
        const rowY = box.y + 40 + index * 22;
        legendGroup.append(createElement('rect', {
          x: box.x + 14, y: rowY - 8, width: 11, height: 11,
          fill: item.color, 'fill-opacity': item.type === 'zone' ? 0.78 : 1
        }));
        if (item.type === 'flow') {
          legendGroup.append(createElement('line', {
            x1: box.x + 14, y1: rowY - 2, x2: box.x + 25, y2: rowY - 2,
            stroke: '#ffffff', 'stroke-width': 1.2
          }));
        }
        const label = createElement('text', {
          x: box.x + 32, y: rowY + 2, 'font-family': 'Helvetica, Arial, sans-serif',
          'font-size': 12, fill: '#303840'
        });
        label.textContent = item.label;
        legendGroup.append(label);
      });
      if (state.selection && state.selection.kind === 'legend' && !isLayerLocked(state.doc, 'legend')) {
        legendGroup.append(createElement('rect', {
          x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4,
          fill: 'none', stroke: '#20262b', 'stroke-width': 1.5 / state.view.scale,
          'stroke-dasharray': [6 / state.view.scale, 4 / state.view.scale].join(' ')
        }));
      }
    }

    if (state.draft) {
      if (state.draft.kind === 'rect') {
        const rect = rectPoints(state.draft.start.x, state.draft.start.y, state.draft.current.x - state.draft.start.x, state.draft.current.y - state.draft.start.y);
        draftLayer.append(createElement('rect', { ...rectAttrs(rect), fill: ZONE_DEFAULT.fill, 'fill-opacity': 0.16, stroke: '#20252b', 'stroke-width': 1.5 / state.view.scale, 'stroke-dasharray': [6 / state.view.scale, 4 / state.view.scale].join(' ') }));
      } else {
        const points = state.draft.points.concat(state.draft.hover ? [state.draft.hover] : []);
        if (points.length) {
          const preview = createElement('polyline', {
            points: polygonPoints(points),
            fill: state.draft.kind === 'polygon' ? '#20252b' : 'none',
            'fill-opacity': 0.06,
            stroke: '#20252b',
            'stroke-width': (state.draft.kind === 'path' ? 2 : 1.5) / state.view.scale,
            'stroke-dasharray': [6 / state.view.scale, 4 / state.view.scale].join(' ')
          });
          draftLayer.append(preview);
          if (state.draft.kind === 'polygon' && state.draft.points.length >= 3) {
            draftLayer.append(createElement('line', {
              x1: state.draft.points[state.draft.points.length - 1][0],
              y1: state.draft.points[state.draft.points.length - 1][1],
              x2: state.draft.points[0][0],
              y2: state.draft.points[0][1],
              stroke: '#20252b',
              'stroke-width': 1 / state.view.scale,
              'stroke-dasharray': [3 / state.view.scale, 4 / state.view.scale].join(' ')
            }));
          }
          for (const p of state.draft.points) {
            draftLayer.append(createElement('circle', {
              cx: p[0], cy: p[1], r: 4 / state.view.scale, fill: '#ffffff', stroke: '#20252b', 'stroke-width': 1.4 / state.view.scale
            }));
          }
        }
      }
    }

    const selected = state.selection ? elementAt(state.doc, state.selection.kind, state.selection.id) : null;
    const selectedLocked = selected && (selected.locked || isLayerLocked(state.doc, layerOfSelection()));
    if (selected && Array.isArray(selected.points) && state.tool === 'select' && !selectedLocked) {
      const radius = 5.5 / state.view.scale;
      selected.points.forEach((p, index) => {
        overlay.append(createElement('circle', {
          cx: p[0], cy: p[1], r: radius, fill: '#ccff00', stroke: '#15181b', 'stroke-width': 1.4 / state.view.scale,
          'data-vertex': index
        }));
      });
    }

    const paintGroups = layerOrderTopDown(state.doc).reverse().map((layerId) => layerGroups[layerId]);
    ui.svg.replaceChildren(defs, canvasRect, grid, ...paintGroups, draftLayer, overlay);
  }

  function rectAttrs(points) {
    if (!points || points.length !== 4) return { x: 0, y: 0, width: 0, height: 0 };
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  }

  function select(kind, id, vertexIndex) {
    if (!kind) {
      state.selection = null;
    } else {
      state.selection = { kind, id, vertex: Number.isInteger(vertexIndex) ? vertexIndex : null };
    }
    render();
    syncSelectionUI();
  }

  function updateHint() {
    const base = TOOL_HINTS[state.tool] || '';
    if (state.draft && state.draft.kind === 'polygon') {
      ui.hint.textContent = '多边形 · 已添加 ' + state.draft.points.length + ' 点 · 点击起点/双击/回车闭合 · Esc 取消';
    } else if (state.draft && state.draft.kind === 'path') {
      ui.hint.textContent = '动线 · 已添加 ' + state.draft.points.length + ' 点 · 双击/回车完成 · Esc 取消';
    } else {
      ui.hint.textContent = base;
    }
  }

  function finishDraft() {
    if (!state.draft) return;
    const draft = state.draft;
    state.draft = null;
    if (draft.kind === 'path') {
      if (draft.points.length < 2) {
        render();
        updateHint();
        return;
      }
      const style = FLOW_STYLES.primary;
      const flow = makeFlow({
        id: nextSpatialId('flow', state.doc),
        tier: 'primary',
        points: draft.points,
        color: style.color,
        width: style.width,
        dash: style.dash,
        arrowEnd: true,
        arrowStart: false
      }, state.doc);
      if (flow) {
        state.doc.flows.push(flow);
        state.doc.palette = 'custom';
        refreshLegend(state.doc);
        commitHistory();
        markChanged({ history: false });
        select('flow', flow.id);
      }
    } else if (draft.kind === 'polygon') {
      if (draft.points.length >= 3) {
        const zone = makeZone({
          id: nextSpatialId('zone', state.doc),
          shape: 'polygon',
          points: draft.points,
          fill: ZONE_DEFAULT.fill,
          opacity: ZONE_DEFAULT.opacity
        }, state.doc);
        if (zone) {
          state.doc.zones.push(zone);
          state.doc.palette = 'custom';
          refreshLegend(state.doc);
          commitHistory();
          markChanged({ history: false });
          select('zone', zone.id);
        }
      } else {
        render();
      }
    }
    updateHint();
  }

  function cancelDraft() {
    if (!state.draft) return false;
    state.draft = null;
    render();
    updateHint();
    return true;
  }

  function onPointerDown(event) {
    if (!event.isPrimary || event.button === 2) return;
    const point = clientToView(event.clientX, event.clientY);
    if (!point) return;
    if (event.button === 1 || state.spaceDown || state.tool === 'pan') {
      event.preventDefault();
      state.pan = {
        startX: event.clientX,
        startY: event.clientY,
        viewX: state.view.x,
        viewY: state.view.y,
        perPx: state.view.w / Math.max(1, ui.viewport.clientWidth)
      };
      ui.svg.setPointerCapture(event.pointerId);
      ui.svg.style.cursor = 'grabbing';
      return;
    }
    if (!insideCanvas(point)) return;
    event.preventDefault();

    if (state.tool === 'rect') {
      state.draft = { kind: 'rect', start: point, current: point };
      ui.svg.setPointerCapture(event.pointerId);
      render();
      updateHint();
      return;
    }

    if (state.tool === 'polygon') {
      if (!state.draft || state.draft.kind !== 'polygon') {
        state.draft = { kind: 'polygon', points: [point], hover: point };
      } else {
        const first = state.draft.points[0];
        const closeDistance = 10 / state.view.scale;
        if (state.draft.points.length >= 3 && Math.hypot(point.x - first[0], point.y - first[1]) <= closeDistance) {
          finishDraft();
          return;
        }
        const last = state.draft.points[state.draft.points.length - 1];
        if (Math.hypot(point.x - last[0], point.y - last[1]) > 2) state.draft.points.push(point);
      }
      state.draft.hover = point;
      render();
      updateHint();
      return;
    }

    if (state.tool === 'path') {
      if (!state.draft || state.draft.kind !== 'path') {
        state.draft = { kind: 'path', points: [point], hover: point };
      } else {
        const last = state.draft.points[state.draft.points.length - 1];
        if (Math.hypot(point.x - last[0], point.y - last[1]) > 2) state.draft.points.push(point);
      }
      state.draft.hover = point;
      render();
      updateHint();
      return;
    }

    if (state.tool === 'annotate') {
      const kind = state.annotationKind;
      const meta = ANNOTATION_KINDS[kind] || ANNOTATION_KINDS.text;
      const note = makeAnnotation({
        id: nextSpatialId('ann', state.doc),
        kind,
        text: meta.defaultText,
        x: point.x,
        y: point.y,
        fontSize: kind === 'label' ? 22 : 18,
        color: '#20252b',
        align: 'left',
        leader: kind === 'leader' ? { x: point.x + 80, y: point.y + 46 } : undefined
      }, state.doc);
      if (!note) return;
      state.doc.annotations = state.doc.annotations || [];
      state.doc.annotations.push(note);
      state.doc.palette = 'custom';
      commitHistory();
      markChanged({ history: false });
      select('annotation', note.id);
      syncAll();
      return;
    }

    // select tool
    const tolerance = 10 / state.view.scale;
    const current = state.selection ? elementAt(state.doc, state.selection.kind, state.selection.id) : null;
    if (current && state.selection.kind === 'annotation' && current.kind === 'leader' &&
        !current.locked && !isLayerLocked(state.doc, 'annotations')) {
      const leader = leaderPoints(current);
      if (leader && Math.hypot(point.x - leader.to[0], point.y - leader.to[1]) <= tolerance + 2) {
        state.drag = {
          type: 'ann-leader', kind: 'annotation', id: current.id,
          start: point, orig: { x: current.leader.x, y: current.leader.y }, moved: false
        };
        ui.svg.setPointerCapture(event.pointerId);
        return;
      }
    }
    if (current && current.points && !current.locked && !isLayerLocked(state.doc, layerOfSelection())) {
      const index = vertexHit(current.points, [point.x, point.y], tolerance);
      if (index >= 0) {
        state.drag = {
          type: 'vertex',
          kind: state.selection.kind,
          id: state.selection.id,
          index,
          orig: current.points.map((p) => [p[0], p[1]]),
          start: point,
          moved: false
        };
        ui.svg.setPointerCapture(event.pointerId);
        return;
      }
    }

    const hit = hitTestSpatial(state.doc, [point.x, point.y], tolerance);
    if (!hit) {
      select(null);
      return;
    }
    select(hit.kind, hit.id);
    const target = elementAt(state.doc, hit.kind, hit.id);
    if (!target) return;
    if (hit.kind === 'background') {
      state.drag = { type: 'move-bg', start: point, orig: { x: target.x, y: target.y }, moved: false };
    } else if (hit.kind === 'annotation') {
      state.drag = { type: 'move-ann', start: point, orig: { x: target.x, y: target.y }, kind: 'annotation', id: hit.id, moved: false };
    } else if (hit.kind === 'legend') {
      state.drag = { type: 'move-legend', start: point, orig: { x: target.x, y: target.y }, kind: 'legend', id: 'legend', moved: false };
    } else {
      state.drag = { type: 'move', kind: hit.kind, id: hit.id, start: point, orig: target.points.map((p) => [p[0], p[1]]), moved: false };
    }
    ui.svg.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event) {
    const point = clientToView(event.clientX, event.clientY);
    if (point) {
      ui.coords.textContent = 'X ' + Math.round(point.x) + ' · Y ' + Math.round(point.y);
    }
    if (state.pan) {
      state.view.x = state.pan.viewX - (event.clientX - state.pan.startX) * state.pan.perPx;
      state.view.y = state.pan.viewY - (event.clientY - state.pan.startY) * state.pan.perPx;
      syncView();
      return;
    }
    if (!point) return;
    if (state.draft && state.draft.kind !== 'rect') {
      state.draft.hover = point;
      render();
      return;
    }
    if (state.draft && state.draft.kind === 'rect') {
      state.draft.current = point;
      render();
      return;
    }
    if (!state.drag) return;
    const dx = point.x - state.drag.start.x;
    const dy = point.y - state.drag.start.y;
    if (Math.hypot(dx, dy) > 1.2) state.drag.moved = true;

    if (state.drag.type === 'move-bg') {
      const bg = state.doc.background;
      if (!bg || bg.locked) return;
      bg.x = Math.round((state.drag.orig.x + dx) * 100) / 100;
      bg.y = Math.round((state.drag.orig.y + dy) * 100) / 100;
      render();
      syncSelectionUI();
      return;
    }

    if (state.drag.type === 'move-ann') {
      const note = elementAt(state.doc, 'annotation', state.drag.id);
      if (!note || note.locked) return;
      note.x = Math.round((state.drag.orig.x + dx) * 100) / 100;
      note.y = Math.round((state.drag.orig.y + dy) * 100) / 100;
      render();
      syncSelectionUI();
      return;
    }

    if (state.drag.type === 'ann-leader') {
      const note = elementAt(state.doc, 'annotation', state.drag.id);
      if (!note || note.locked || note.kind !== 'leader') return;
      note.leader = { x: point.x, y: point.y };
      render();
      syncSelectionUI();
      return;
    }

    if (state.drag.type === 'move-legend') {
      const legend = state.doc.legend;
      const box = legendBox(state.doc);
      legend.x = Math.max(0, Math.min(state.doc.canvas.width - box.width, Math.round((state.drag.orig.x + dx) * 100) / 100));
      legend.y = Math.max(0, Math.min(state.doc.canvas.height - box.height, Math.round((state.drag.orig.y + dy) * 100) / 100));
      render();
      syncSelectionUI();
      return;
    }

    const target = elementAt(state.doc, state.drag.kind, state.drag.id);
    if (!target) return;
    if (state.drag.type === 'vertex') {
      target.points = state.drag.kind === 'zone' && target.shape === 'rect'
        ? setRectVertex(state.drag.orig, state.drag.index, [point.x, point.y])
        : setPolygonVertex(state.drag.orig, state.drag.index, [point.x, point.y]);
    } else if (state.drag.type === 'move') {
      target.points = movePoints(state.drag.orig, dx, dy);
    }
    render();
    syncSelectionUI();
  }

  function onPointerUp(event) {
    if (state.pan) {
      state.pan = null;
      ui.svg.style.cursor = state.tool === 'pan' || state.spaceDown ? 'grab' : state.tool === 'select' ? 'default' : 'crosshair';
      if (ui.svg.hasPointerCapture(event.pointerId)) ui.svg.releasePointerCapture(event.pointerId);
      return;
    }
    if (state.draft && state.draft.kind === 'rect') {
      const { start, current } = state.draft;
      const width = Math.abs(current.x - start.x);
      const height = Math.abs(current.y - start.y);
      state.draft = null;
      if (width >= 8 && height >= 8) {
        const zone = makeZone({
          id: nextSpatialId('zone', state.doc),
          shape: 'rect',
          points: rectPoints(start.x, start.y, current.x - start.x, current.y - start.y),
          fill: ZONE_DEFAULT.fill,
          opacity: ZONE_DEFAULT.opacity
        }, state.doc);
        if (zone) {
          state.doc.zones.push(zone);
          state.doc.palette = 'custom';
          refreshLegend(state.doc);
          commitHistory();
          markChanged({ history: false });
          select('zone', zone.id);
        }
      } else {
        render();
      }
      updateHint();
      if (ui.svg.hasPointerCapture(event.pointerId)) ui.svg.releasePointerCapture(event.pointerId);
      return;
    }
    if (state.drag) {
      if (state.drag.moved) {
        commitHistory();
        markChanged({ history: false });
      }
      state.drag = null;
      if (ui.svg.hasPointerCapture(event.pointerId)) ui.svg.releasePointerCapture(event.pointerId);
    }
  }

  function onPointerCancel(event) {
    if (state.pan) {
      state.pan = null;
      ui.svg.style.cursor = state.tool === 'pan' || state.spaceDown ? 'grab' : state.tool === 'select' ? 'default' : 'crosshair';
    }
    if (state.drag) {
      if (state.drag.type === 'move-bg' && state.doc.background) {
        state.doc.background.x = state.drag.orig.x;
        state.doc.background.y = state.drag.orig.y;
      } else if (state.drag.type === 'move-ann' || state.drag.type === 'ann-leader') {
        const note = elementAt(state.doc, 'annotation', state.drag.id);
        if (note) {
          if (state.drag.type === 'move-ann') {
            note.x = state.drag.orig.x;
            note.y = state.drag.orig.y;
          } else if (state.drag.orig) {
            note.leader = { x: state.drag.orig.x, y: state.drag.orig.y };
          }
        }
      } else if (state.drag.type === 'move-legend' && state.doc.legend) {
        state.doc.legend.x = state.drag.orig.x;
        state.doc.legend.y = state.drag.orig.y;
      } else if (state.drag.type === 'move' || state.drag.type === 'vertex') {
        const target = elementAt(state.doc, state.drag.kind, state.drag.id);
        if (target) target.points = state.drag.orig.map((p) => [p[0], p[1]]);
      }
      state.drag = null;
    }
    state.draft = null;
    if (ui.svg.hasPointerCapture(event.pointerId)) ui.svg.releasePointerCapture(event.pointerId);
    render();
    syncSelectionUI();
    updateHint();
  }

  function onWheel(event) {
    event.preventDefault();
    const factor = Math.exp(-event.deltaY * 0.0015);
    zoomAt(state.view.scale * factor, event.clientX, event.clientY);
  }

  function onDoubleClick(event) {
    if (!state.draft || (state.draft.kind !== 'path' && state.draft.kind !== 'polygon')) return;
    event.preventDefault();
    finishDraft();
  }

  function onKeyDown(event) {
    if (state.mode !== 'spatial' || !state.mounted) return;
    const target = event.target;
    if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if ((mod && event.key.toLowerCase() === 'y')) {
      event.preventDefault();
      redo();
      return;
    }
    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      persistNow();
      return;
    }
    if (mod) return;
    if (event.key === 'Escape') {
      if (cancelDraft()) return;
      if (state.selection) select(null);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!state.selection) return;
      event.preventDefault();
      removeSelection();
      return;
    }
    if (event.key === 'Enter') {
      if (state.draft) {
        event.preventDefault();
        finishDraft();
      }
      return;
    }
    if (event.key === ' ') {
      state.spaceDown = true;
      syncTool();
      event.preventDefault();
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'v') setTool('select');
    else if (key === 'r') setTool('rect');
    else if (key === 'p') setTool('polygon');
    else if (key === 'l') setTool('path');
    else if (key === 't') setTool('annotate');
    else if (key === 'h') setTool('pan');
    else if (event.key === '0') { event.preventDefault(); fitView(); }
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomAt(state.view.scale * 1.2, ui.viewport.getBoundingClientRect().left + ui.viewport.clientWidth / 2, ui.viewport.getBoundingClientRect().top + ui.viewport.clientHeight / 2); }
    else if (event.key === '-') { event.preventDefault(); zoomAt(state.view.scale / 1.2, ui.viewport.getBoundingClientRect().left + ui.viewport.clientWidth / 2, ui.viewport.getBoundingClientRect().top + ui.viewport.clientHeight / 2); }
  }

  function onKeyUp(event) {
    if (event.key === ' ') {
      state.spaceDown = false;
      syncTool();
    }
  }

  function setTool(tool) {
    if (!SPATIAL_TOOLS.some((item) => item.id === tool)) return;
    if (state.tool !== tool) cancelDraft();
    state.tool = tool;
    syncTool();
    updateHint();
  }

  function undo() {
    if (!history.canUndo()) return;
    window.clearTimeout(state.historyTimer);
    const next = history.undo();
    if (next) {
      restore(next);
      markChanged({ history: false });
    }
    syncHistoryButtons();
  }

  function redo() {
    if (!history.canRedo()) return;
    window.clearTimeout(state.historyTimer);
    const next = history.redo();
    if (next) {
      restore(next);
      markChanged({ history: false });
    }
    syncHistoryButtons();
  }

  function removeSelection() {
    if (!state.selection) return;
    const { kind, id } = state.selection;
    const current = elementAt(state.doc, kind, id);
    if (current && (current.locked === true || isLayerLocked(state.doc, layerOfSelection()))) {
      setSaved('图层或对象已锁定 · 解锁后再删除', true);
      return;
    }
    if (kind === 'background') {
      state.doc.background = null;
    } else if (!removeElement(state.doc, kind, id)) {
      return;
    }
    if (kind === 'zone' || kind === 'flow') refreshLegend(state.doc);
    state.selection = null;
    commitHistory();
    markChanged({ history: false });
    syncAll();
  }

  function mutate(apply, { history: record = true } = {}) {
    apply();
    if (record) queueHistory();
    markChanged({ history: false });
    render();
  }

  function setBackgroundFromData(dataUrl, dims, name) {
    const key = 'bg-' + (++state.bgCounter);
    state.bgKeys.set(key, dataUrl);
    const rect = backgroundContainRect(dims.width, dims.height, state.doc.canvas);
    const bg = makeBackground({
      id: nextSpatialId('base', state.doc),
      name: name || 'Base plan',
      dataUrl,
      ...rect,
      opacity: 1,
      locked: false
    });
    if (!bg) throw new Error('底图数据无效');
    bg._key = key;
    state.doc.background = bg;
    state.selection = null;
    commitHistory();
    markChanged({ history: false });
    syncAll();
  }

  async function importBackground(file) {
    if (!file) return;
    try {
      if (file.size > MAX_BG_BYTES) throw new Error('底图上限 3 MB，请先压缩');
      const name = String(file.name || 'Base plan');
      let dataUrl;
      let dims;
      if (/svg/i.test(file.type) || /\.svg$/i.test(name)) {
        const text = await readFileAsText(file);
        const clean = sanitiseSvgSource(text);
        dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clean.svg);
        dims = { width: clean.width, height: clean.height };
      } else if (/^image\/(png|jpeg)$/i.test(file.type) || /\.(png|jpe?g)$/i.test(name)) {
        dataUrl = await readFileAsDataUrl(file);
        if (!/^data:image\/(png|jpeg);/i.test(dataUrl)) throw new Error('仅支持 PNG / JPG / SVG');
        dims = await measureImage(dataUrl);
      } else {
        throw new Error('仅支持 PNG / JPG / SVG 平面图');
      }
      if (dataUrl.length > MAX_BG_DATA_CHARS) throw new Error('底图数据过大（上限约 4.8 MB 字符）');
      setBackgroundFromData(dataUrl, dims, name.replace(/\.[^.]+$/, ''));
      setSaved('底图已导入 · 未保存', false);
    } catch (err) {
      setSaved(err && err.message ? err.message : '底图导入失败', true);
    } finally {
      if (files.background) files.background.value = '';
    }
  }

  async function loadExample() {
    try {
      setSaved('正在载入示例…', false);
      const response = await fetch(EXAMPLE_URL, { cache: 'no-store', signal });
      if (!response.ok) throw new Error('示例平面图读取失败');
      const text = await response.text();
      const clean = sanitiseSvgSource(text);
      const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clean.svg);
      const doc = createSpatialDoc('HJ · Spatial Study 01');
      state.doc = doc;
      const bg = makeBackground({
        id: nextSpatialId('base', doc),
        name: '示例平面图',
        dataUrl,
        ...backgroundContainRect(clean.width, clean.height, doc.canvas),
        opacity: 1,
        locked: true
      });
      bg._key = 'bg-' + (++state.bgCounter);
      state.bgKeys.set(bg._key, dataUrl);
      doc.background = bg;
      for (const zone of EXAMPLE_ZONES) {
        const created = makeZone({ ...zone, id: nextSpatialId('zone', doc) }, doc);
        if (created) doc.zones.push(created);
      }
      for (const flow of EXAMPLE_FLOWS) {
        const created = makeFlow({ ...flow, id: nextSpatialId('flow', doc), width: flow.tier === 'primary' ? 4 : 2, dash: flow.tier === 'primary' ? 'solid' : 'dashed' }, doc);
        if (created) doc.flows.push(created);
      }
      doc.annotations = [
        { kind: 'label', text: '接待与等候', x: 250, y: 205, fontSize: 20, align: 'left', color: '#1f2a33' },
        { kind: 'label', text: '会议区', x: 775, y: 275, fontSize: 20, align: 'center', color: '#1f2a33' },
        { kind: 'label', text: '开放工作区', x: 940, y: 640, fontSize: 20, align: 'center', color: '#1f2a33' },
        { kind: 'leader', text: '主要到达动线\n入口 → 接待 → 会议', x: 900, y: 805, fontSize: 16, align: 'left', color: '#a3412e', leader: { x: 810, y: 700 } },
        { kind: 'text', text: '空间分析示意 · 非真实工程图 · 无比例', x: 1120, y: 955, fontSize: 13, align: 'right', color: '#5f6b74' }
      ].map((record) => makeAnnotation({ ...record, id: nextSpatialId('ann', doc) }, doc)).filter(Boolean);
      doc.legend.title = '空间分析图例';
      doc.legend.x = 1210;
      doc.legend.y = 610;
      refreshLegend(doc);
      state.selection = null;
      state.draft = null;
      history.reset(snapshot());
      markChanged({ history: false });
      syncAll();
      fitView();
    } catch (err) {
      setSaved(err && err.message ? err.message : '示例载入失败', true);
    }
  }

  async function openProject(file) {
    if (!file) return;
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error('工程文件过大');
      const text = await readFileAsText(file);
      const result = parseSpatialProject(text);
      if (!result.ok) throw new Error(result.error);
      if (result.project.background) {
        result.project.background.dataUrl = prepareBackgroundDataUrl(result.project.background.dataUrl);
      }
      state.doc = result.project;
      state.bgKeys.clear();
      state.bgCounter = 0;
      if (state.doc.background) {
        state.doc.background._key = 'bg-' + (++state.bgCounter);
        state.bgKeys.set(state.doc.background._key, state.doc.background.dataUrl);
      }
      state.selection = null;
      state.draft = null;
      history.reset(snapshot());
      markChanged({ history: false });
      syncAll();
      fitView();
      setSaved('工程已恢复 · 未保存', false);
    } catch (err) {
      setSaved(err && err.message ? err.message : '工程恢复失败', true);
    } finally {
      if (files.project) files.project.value = '';
    }
  }

  function clearDocument() {
    state.doc = createSpatialDoc(state.doc.name === 'Untitled Spatial Diagram' ? undefined : state.doc.name);
    state.selection = null;
    state.draft = null;
    state.bgKeys.clear();
    history.reset(snapshot());
    markChanged({ history: false });
    syncAll();
    fitView();
  }

  function exportSvg() {
    try {
      const svg = spatialToSVG(state.doc, { background: state.doc.exportBackground || 'white' });
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'hj-spatial-diagram.svg');
      setSaved('SVG 已导出', false);
    } catch (err) {
      setSaved('SVG 导出失败' + (err && err.message ? '：' + err.message : ''), true);
    }
  }

  async function exportPng() {
    if (state.exportBusy) return;
    state.exportBusy = true;
    try {
      const svg = spatialToSVG(state.doc, { background: state.doc.exportBackground || 'white' });
      const size = spatialPngSize(state.doc.canvas, 3840);
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      const canvas = document.createElement('canvas');
      try {
        const image = new Image();
        image.decoding = 'async';
        await new Promise((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error('PNG 渲染失败'));
          image.src = url;
        });
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('无法创建导出画布');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        image.src = '';
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('PNG 编码失败');
        downloadBlob(blob, 'hj-spatial-diagram-4k.png');
        setSaved('PNG 4K 已导出 · ' + size.width + '×' + size.height, false);
      } finally {
        /* 4K 画布是单块大分配，用完后立即归还而不是等待 GC。 */
        canvas.width = 0;
        canvas.height = 0;
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setSaved(err && err.message ? err.message : 'PNG 导出失败', true);
    } finally {
      state.exportBusy = false;
    }
  }

  function exportProject() {
    persistNow();
    const project = spatialProjectFromDoc(state.doc);
    downloadBlob(new Blob([serialiseSpatialProject(project)], { type: 'application/json' }), 'hj-spatial-project.json');
    setSaved('工程已导出', false);
  }

  function setMode(mode, { persist = true } = {}) {
    const next = mode === 'spatial' ? 'spatial' : 'poster';
    state.mode = next;
    if (section) section.dataset.studioMode = next;
    for (const node of posterArt) node.hidden = next === 'spatial';
    root.hidden = next !== 'spatial';
    for (const button of modeButtons) {
      const active = button.dataset.workspaceMode === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (persist) safeStorage((storage) => storage.setItem(MODE_KEY, next));
    if (next === 'spatial') {
      updateHint();
      syncAll();
      requestAnimationFrame(() => {
        if (state.mode === 'spatial') fitView();
      });
    } else {
      cancelDraft();
      state.drag = null;
      state.pan = null;
      persistNow();
    }
  }

  function bindUi() {
    for (const button of toolButtons) {
      button.addEventListener('click', () => setTool(button.dataset.spatialTool), { signal });
    }
    if (actionButtons.undo) actionButtons.undo.addEventListener('click', undo, { signal });
    if (actionButtons.redo) actionButtons.redo.addEventListener('click', redo, { signal });
    for (const button of root.querySelectorAll('[data-view-action]')) {
      button.addEventListener('click', () => {
        if (button.dataset.viewAction === 'fit') fitView();
        else if (button.dataset.viewAction === 'in') zoomAt(state.view.scale * 1.2, ui.viewport.getBoundingClientRect().left + ui.viewport.clientWidth / 2, ui.viewport.getBoundingClientRect().top + ui.viewport.clientHeight / 2);
        else if (button.dataset.viewAction === 'out') zoomAt(state.view.scale / 1.2, ui.viewport.getBoundingClientRect().left + ui.viewport.clientWidth / 2, ui.viewport.getBoundingClientRect().top + ui.viewport.clientHeight / 2);
      }, { signal });
    }
    for (const button of modeButtons) {
      button.addEventListener('click', () => setMode(button.dataset.workspaceMode), { signal });
    }
    for (const button of root.querySelectorAll('[data-doc-action]')) {
      button.addEventListener('click', () => {
        switch (button.dataset.docAction) {
          case 'new': if (window.confirm('新建空白空间图解？未导出的修改将丢失，可先导出工程。')) clearDocument(); break;
          case 'example': loadExample(); break;
          case 'open': files.project && files.project.click(); break;
          case 'save': persistNow(); break;
          case 'svg': exportSvg(); break;
          case 'png': exportPng(); break;
          case 'json': exportProject(); break;
          case 'bg': files.background && files.background.click(); break;
          default: break;
        }
      }, { signal });
    }
    if (files.background) files.background.addEventListener('change', () => importBackground(files.background.files && files.background.files[0]), { signal });
    if (files.project) files.project.addEventListener('change', () => openProject(files.project.files && files.project.files[0]), { signal });
    if (zoneFields.remove) zoneFields.remove.addEventListener('click', removeSelection, { signal });
    if (flowFields.remove) flowFields.remove.addEventListener('click', removeSelection, { signal });
    if (annotationFields.remove) annotationFields.remove.addEventListener('click', removeSelection, { signal });

    for (const button of Array.from(root.querySelectorAll('[data-inspector-tab]'))) {
      button.addEventListener('click', () => {
        state.panel = button.dataset.inspectorTab === 'layers' ? 'layers' : 'props';
        for (const tab of Array.from(root.querySelectorAll('[data-inspector-tab]'))) {
          const active = tab.dataset.inspectorTab === state.panel;
          tab.classList.toggle('is-active', active);
          tab.setAttribute('aria-selected', active ? 'true' : 'false');
        }
        if (ui.panel) ui.panel.hidden = state.panel !== 'props';
        if (ui.layerPanel) ui.layerPanel.hidden = state.panel !== 'layers';
      }, { signal });
    }
    const panelButton = root.querySelector('[data-panel-action="inspector"]');
    if (panelButton) {
      panelButton.addEventListener('click', () => {
        state.panelCollapsed = !state.panelCollapsed;
        const host = root.querySelector('.spatial');
        if (host) host.classList.toggle('is-inspector-collapsed', state.panelCollapsed);
        panelButton.classList.toggle('is-active', state.panelCollapsed);
        panelButton.setAttribute('aria-pressed', state.panelCollapsed ? 'true' : 'false');
      }, { signal });
    }

    ui.svg.addEventListener('pointerdown', onPointerDown, { signal });
    ui.svg.addEventListener('pointermove', onPointerMove, { signal });
    ui.svg.addEventListener('pointerup', onPointerUp, { signal });
    ui.svg.addEventListener('pointercancel', onPointerCancel, { signal });
    ui.svg.addEventListener('wheel', onWheel, { signal, passive: false });
    ui.svg.addEventListener('dblclick', onDoubleClick, { signal });
    document.addEventListener('keydown', onKeyDown, { signal });
    document.addEventListener('keyup', onKeyUp, { signal });
    window.addEventListener('resize', () => {
      if (state.mode === 'spatial') fitView();
    }, { signal });

    if (bgFields.opacity) {
      bgFields.opacity.addEventListener('input', () => {
        if (!state.doc.background) return;
        state.doc.background.opacity = Math.min(1, Math.max(0.05, Number(bgFields.opacity.value) / 100));
        if (bgFields.opacityOut) bgFields.opacityOut.textContent = bgFields.opacity.value + '%';
        mutate(() => {}, { history: false });
        queueHistory();
      }, { signal });
      bgFields.opacity.addEventListener('change', () => commitHistory(), { signal });
    }
    if (bgFields.lock) {
      bgFields.lock.addEventListener('change', () => {
        if (!state.doc.background) return;
        mutate(() => { state.doc.background.locked = !!bgFields.lock.checked; });
      }, { signal });
    }
    if (bgFields.name) {
      bgFields.name.addEventListener('input', () => {
        if (!state.doc.background) return;
        state.doc.background.name = cleanSpatialName(bgFields.name.value, '底图');
        markChanged();
      }, { signal });
    }
    if (bgFields.replace) bgFields.replace.addEventListener('click', () => files.background && files.background.click(), { signal });
    if (bgFields.import) bgFields.import.addEventListener('click', () => files.background && files.background.click(), { signal });
    if (bgFields.remove) {
      bgFields.remove.addEventListener('click', () => {
        if (!state.doc.background) return;
        if (state.doc.background.locked || isLayerLocked(state.doc, 'background')) {
          setSaved('底图已锁定 · 解锁后再删除', true);
          return;
        }
        state.doc.background = null;
        state.selection = null;
        commitHistory();
        markChanged({ history: false });
        syncAll();
      }, { signal });
    }

    if (zoneFields.name) {
      zoneFields.name.addEventListener('input', () => {
        const zone = elementAt(state.doc, 'zone', state.selection && state.selection.id);
        if (!zone) return;
        zone.name = cleanSpatialName(zoneFields.name.value, '功能区');
        markChanged();
      }, { signal });
    }
    if (zoneFields.fill) {
      for (const swatch of Array.from(zoneFields.fill.querySelectorAll('[data-zone-swatch]'))) {
        swatch.addEventListener('click', () => {
          const zone = elementAt(state.doc, 'zone', state.selection && state.selection.id);
          if (!zone) return;
          zone.fill = normaliseHex(swatch.dataset.zoneSwatch, zone.fill);
          state.doc.palette = 'custom';
          commitHistory();
          markChanged({ history: false });
          render();
          syncSelectionUI();
        }, { signal });
      }
    }
    if (zoneFields.color) {
      zoneFields.color.addEventListener('input', () => {
        const zone = elementAt(state.doc, 'zone', state.selection && state.selection.id);
        if (!zone) return;
        zone.fill = normaliseHex(zoneFields.color.value, zone.fill);
        state.doc.palette = 'custom';
        mutate(() => {}, { history: false });
      }, { signal });
      zoneFields.color.addEventListener('change', () => {
        commitHistory();
        syncSelectionUI();
      }, { signal });
    }
    if (zoneFields.opacity) {
      zoneFields.opacity.addEventListener('input', () => {
        const zone = elementAt(state.doc, 'zone', state.selection && state.selection.id);
        if (!zone) return;
        zone.opacity = Math.min(0.9, Math.max(0.05, Number(zoneFields.opacity.value) / 100));
        if (zoneFields.opacityOut) zoneFields.opacityOut.textContent = zoneFields.opacity.value + '%';
        mutate(() => {}, { history: false });
        queueHistory();
      }, { signal });
      zoneFields.opacity.addEventListener('change', () => commitHistory(), { signal });
    }

    if (flowFields.name) {
      flowFields.name.addEventListener('input', () => {
        const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
        if (!flow) return;
        flow.name = cleanSpatialName(flowFields.name.value, '动线');
        markChanged();
      }, { signal });
    }
    if (flowFields.color) {
      flowFields.color.addEventListener('input', () => {
        const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
        if (!flow) return;
        flow.color = normaliseHex(flowFields.color.value, flow.color);
        state.doc.palette = 'custom';
        mutate(() => {}, { history: false });
      }, { signal });
      flowFields.color.addEventListener('change', () => {
        commitHistory();
        syncSelectionUI();
      }, { signal });
    }
    if (flowFields.width) {
      flowFields.width.addEventListener('input', () => {
        const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
        if (!flow) return;
        flow.width = Math.min(20, Math.max(1, Number(flowFields.width.value)));
        if (flowFields.widthOut) flowFields.widthOut.textContent = String(flow.width);
        mutate(() => {}, { history: false });
        queueHistory();
      }, { signal });
      flowFields.width.addEventListener('change', () => commitHistory(), { signal });
    }
    for (const button of Array.from(root.querySelectorAll('[data-flow-tier]'))) {
      button.addEventListener('click', () => {
        const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
        if (!flow) return;
        flow.tier = button.dataset.flowTier === 'secondary' ? 'secondary' : 'primary';
        const style = FLOW_STYLES[flow.tier];
        flow.color = style.color;
        flow.width = style.width;
        flow.dash = style.dash;
        state.doc.palette = 'custom';
        commitHistory();
        markChanged({ history: false });
        render();
        syncSelectionUI();
      }, { signal });
    }
    if (flowFields.dash) {
      for (const button of Array.from(flowFields.dash.querySelectorAll('[data-flow-dash-value]'))) {
        button.addEventListener('click', () => {
          const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
          if (!flow) return;
          flow.dash = button.dataset.flowDashValue === 'dashed' ? 'dashed' : 'solid';
          commitHistory();
          markChanged({ history: false });
          render();
          syncSelectionUI();
        }, { signal });
      }
    }
    if (flowFields.arrowStart) {
      flowFields.arrowStart.addEventListener('change', () => {
        const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
        if (!flow) return;
        mutate(() => { flow.arrowStart = !!flowFields.arrowStart.checked; });
      }, { signal });
    }
    if (flowFields.arrowEnd) {
      flowFields.arrowEnd.addEventListener('change', () => {
        const flow = elementAt(state.doc, 'flow', state.selection && state.selection.id);
        if (!flow) return;
        mutate(() => { flow.arrowEnd = !!flowFields.arrowEnd.checked; });
      }, { signal });
    }

    for (const button of Array.from(root.querySelectorAll('[data-ann-kind]'))) {
      button.addEventListener('click', () => {
        const kind = button.dataset.annKind;
        if (!ANNOTATION_KINDS[kind]) return;
        state.annotationKind = kind;
        const note = elementAt(state.doc, 'annotation', state.selection && state.selection.id);
        if (!note) return;
        note.kind = kind;
        if (kind === 'leader' && !note.leader) {
          note.leader = { x: note.x + 80, y: note.y + 46 };
        }
        commitHistory();
        markChanged({ history: false });
        syncAll();
      }, { signal });
    }
    if (annotationFields.text) {
      annotationFields.text.addEventListener('input', () => {
        const note = elementAt(state.doc, 'annotation', state.selection && state.selection.id);
        if (!note) return;
        note.text = annotationFields.text.value.slice(0, 240);
        markChanged();
        render();
        renderLayerList();
      }, { signal });
      annotationFields.text.addEventListener('change', () => {
        const note = elementAt(state.doc, 'annotation', state.selection && state.selection.id);
        if (!note) return;
        if (!note.text.trim()) note.text = '标注';
        commitHistory();
        syncSelectionUI();
      }, { signal });
    }
    if (annotationFields.size) {
      annotationFields.size.addEventListener('input', () => {
        const note = elementAt(state.doc, 'annotation', state.selection && state.selection.id);
        if (!note) return;
        note.fontSize = Math.min(72, Math.max(8, Number(annotationFields.size.value) || 18));
        if (annotationFields.sizeOut) annotationFields.sizeOut.textContent = String(Math.round(note.fontSize));
        markChanged();
        render();
      }, { signal });
      annotationFields.size.addEventListener('change', () => {
        commitHistory();
      }, { signal });
    }
    if (annotationFields.color) {
      annotationFields.color.addEventListener('input', () => {
        const note = elementAt(state.doc, 'annotation', state.selection && state.selection.id);
        if (!note) return;
        note.color = normaliseHex(annotationFields.color.value, note.color);
        state.doc.palette = 'custom';
        markChanged();
        render();
      }, { signal });
      annotationFields.color.addEventListener('change', () => commitHistory(), { signal });
    }
    for (const button of Array.from(root.querySelectorAll('[data-ann-align-value]'))) {
      button.addEventListener('click', () => {
        const note = elementAt(state.doc, 'annotation', state.selection && state.selection.id);
        if (!note) return;
        note.align = button.dataset.annAlignValue === 'center' || button.dataset.annAlignValue === 'right'
          ? button.dataset.annAlignValue : 'left';
        commitHistory();
        markChanged({ history: false });
        syncAll();
      }, { signal });
    }
    if (legendFields.title) {
      legendFields.title.addEventListener('input', () => {
        state.doc.legend.title = cleanSpatialName(legendFields.title.value, '图例').slice(0, 48);
        markChanged();
        render();
      }, { signal });
      legendFields.title.addEventListener('change', () => commitHistory(), { signal });
    }
    if (legendFields.list) {
      legendFields.list.addEventListener('input', (event) => {
        const labelInput = event.target.closest('[data-legend-item-label]');
        if (!labelInput) return;
        const item = state.doc.legend.items.find((entry) => entry.key === labelInput.dataset.legendItemLabel);
        if (!item) return;
        item.label = labelInput.value.slice(0, 64);
        item.custom = true;
        markChanged();
        render();
      }, { signal });
      legendFields.list.addEventListener('change', (event) => {
        const toggle = event.target.closest('[data-legend-item-visible]');
        if (toggle) {
          const item = state.doc.legend.items.find((entry) => entry.key === toggle.dataset.legendItemVisible);
          if (item) {
            item.hidden = !toggle.checked;
            commitHistory();
            markChanged({ history: false });
            render();
            syncSelectionUI();
          }
          return;
        }
        if (event.target.closest('[data-legend-item-label]')) commitHistory();
      }, { signal });
    }
    if (docFields.palette) {
      docFields.palette.addEventListener('change', () => {
        const key = docFields.palette.value;
        if (key === 'custom') {
          state.doc.palette = 'custom';
          commitHistory();
          markChanged({ history: false });
          return;
        }
        if (!SPATIAL_PALETTES[key]) return;
        applySpatialPalette(state.doc, key);
        commitHistory();
        markChanged({ history: false });
        syncAll();
      }, { signal });
    }
    if (docFields.exportBackground) {
      docFields.exportBackground.addEventListener('change', () => {
        state.doc.exportBackground = docFields.exportBackground.value === 'transparent' ? 'transparent' : 'white';
        commitHistory();
        markChanged({ history: false });
      }, { signal });
    }
    if (docFields.name) {
      docFields.name.addEventListener('input', () => {
        state.doc.name = cleanSpatialName(docFields.name.value, 'Untitled Spatial Diagram');
        markChanged();
      }, { signal });
    }
  }

  function boot() {
    const storedMode = safeStorage((storage) => storage.getItem(MODE_KEY));
    state.mode = storedMode === 'spatial' ? 'spatial' : 'poster';
    if (section) section.dataset.studioMode = state.mode;
    const stored = safeStorage((storage) => storage.getItem(STORAGE_KEY));
    if (stored) {
      const parsed = parseSpatialProject(stored);
      if (parsed.ok) {
        state.doc = parsed.project;
        if (state.doc.background) {
          try {
            state.doc.background.dataUrl = prepareBackgroundDataUrl(state.doc.background.dataUrl);
            state.doc.background._key = 'bg-' + (++state.bgCounter);
            state.bgKeys.set(state.doc.background._key, state.doc.background.dataUrl);
          } catch (err) {
            state.doc.background = null;
          }
        }
        state.savedAt = state.doc.savedAt ? new Date(state.doc.savedAt) : new Date();
        state.dirty = false;
      }
    }
    history.reset(snapshot());
    bindUi();
    setMode(state.mode, { persist: false });
    syncAll();
    updateHint();
    syncSaved();
    if (state.mode === 'spatial') requestAnimationFrame(() => fitView());
  }

  const controller = {
    activate() {
      setMode('spatial');
    },
    deactivate() {
      setMode('poster');
    },
    getState() {
      return { doc: state.doc, selection: state.selection, tool: state.tool, mode: state.mode };
    },
    destroy() {
      window.clearTimeout(state.saveTimer);
      window.clearTimeout(state.historyTimer);
      if (state.dirty) persistNow();
      state.mounted = false;
      abort.abort();
      state.doc = null;
      state.selection = null;
      state.drag = null;
      state.pan = null;
      state.draft = null;
      state.bgKeys.clear();
      if (ui.svg) ui.svg.replaceChildren();
      root.hidden = true;
      activeController = null;
    }
  };

  activeController = controller;
  boot();
  return controller;
}

let activeController = null;

export function unmountSpatialStudio() {
  if (!activeController) return;
  activeController.destroy();
}
