/**
 * HJ-POSTER STUDIO · V6.1b · spatial diagram model (pure)
 *
 * A spatial diagram is a schematic 2D drawing: one local base image, filled
 * zones (rectangle / polygon) and circulation flows (polyline + arrowheads).
 * It is deliberately NOT a CAD document: there are no real-world units, no
 * scale inference and no area measurement. Canvas coordinates are abstract
 * drawing units.
 *
 * Everything here is DOM-free and network-free so the browser controller
 * (spatial-ui.js) and the Node test suite share exactly one implementation of
 * ids, geometry, validation, serialisation and SVG export.
 */

export const SPATIAL_FORMAT = 'hj-spatial-diagram';
export const SPATIAL_VERSION = 2;
export const SPATIAL_CANVAS = { width: 1600, height: 1000 };
export const SPATIAL_HISTORY_LIMIT = 30;
export const MAX_SPATIAL_CHARS = 12000000;
export const MAX_SPATIAL_BACKGROUND_CHARS = 5000000;
export const MAX_SPATIAL_ZONES = 200;
export const MAX_SPATIAL_FLOWS = 200;
export const MAX_SPATIAL_ANNOTATIONS = 160;
export const MAX_SPATIAL_VERTICES = 256;
export const MAX_SPATIAL_NAME = 64;
export const MAX_SPATIAL_TEXT = 240;
export const MAX_SPATIAL_LEGEND_TITLE = 48;
export const MAX_SPATIAL_LEGEND_LABEL = 64;
export const MAX_SPATIAL_FONT_SIZE = 72;
export const MIN_SPATIAL_FONT_SIZE = 8;

export const ZONE_FILLS = ['#5b8ff9', '#61c0bf', '#f6bd16', '#7262fd', '#78d3a7', '#b37feb'];
export const FLOW_STYLES = {
  primary: { label: '主交通', en: 'PRIMARY', color: '#e2543e', width: 4, dash: 'solid' },
  secondary: { label: '次交通', en: 'SECONDARY', color: '#5b6674', width: 2, dash: 'dashed' }
};
export const ZONE_DEFAULT = { fill: ZONE_FILLS[0], opacity: 0.28 };
export const SPATIAL_TOOLS = [
  { id: 'select', zh: '选择', en: 'SELECT', key: 'V' },
  { id: 'rect', zh: '矩形分区', en: 'ZONE · RECT', key: 'R' },
  { id: 'polygon', zh: '多边形分区', en: 'ZONE · POLY', key: 'P' },
  { id: 'path', zh: '动线', en: 'FLOW', key: 'L' },
  { id: 'annotate', zh: '标注', en: 'ANNOTATION', key: 'T' },
  { id: 'pan', zh: '平移画布', en: 'PAN', key: 'H' }
];

export const SPATIAL_LAYERS = [
  { id: 'background', label: '底图', en: 'BASE' },
  { id: 'zones', label: '分区', en: 'ZONES' },
  { id: 'flows', label: '动线', en: 'FLOWS' },
  { id: 'annotations', label: '标注', en: 'ANNOTATIONS' },
  { id: 'legend', label: '图例', en: 'LEGEND' }
];
export const SPATIAL_LAYER_IDS = SPATIAL_LAYERS.map((layer) => layer.id);

export const ANNOTATION_KINDS = {
  text: { label: '文字', en: 'TEXT', defaultText: '文字标注', weight: 500 },
  label: { label: '空间名称', en: 'SPACE LABEL', defaultText: '空间名称', weight: 700 },
  leader: { label: '引线标注', en: 'CALLOUT', defaultText: '引线标注', weight: 500 }
};

export const SPATIAL_PALETTES = {
  arch: {
    label: '建筑分析',
    zones: ['#7c9fbe', '#96b3a2', '#d4b16a', '#b49ac4', '#8fae9c'],
    flows: { primary: '#c4553d', secondary: '#4e5a66' },
    text: '#1f2a33',
    muted: '#5f6b74'
  },
  muted: {
    label: '低饱和',
    zones: ['#a9b5b0', '#c4b8a6', '#b4bec9', '#cfc3b3', '#b9c4bb'],
    flows: { primary: '#9c6b5d', secondary: '#6c7880' },
    text: '#2d3336',
    muted: '#71787b'
  },
  mono: {
    label: '黑白红',
    zones: ['#e6e6e6', '#c9c9c9', '#9d9d9d', '#f1f1f1', '#b3b3b3'],
    flows: { primary: '#c62828', secondary: '#303030' },
    text: '#111111',
    muted: '#595959'
  },
  nature: {
    label: '自然景观',
    zones: ['#8db58b', '#7fa9c6', '#d8b56d', '#b08b67', '#9bbb98'],
    flows: { primary: '#b5643a', secondary: '#5d7d55' },
    text: '#233029',
    muted: '#61705f'
  }
};

const LAYER_SET = new Set(SPATIAL_LAYER_IDS);
const ANNOTATION_SET = new Set(Object.keys(ANNOTATION_KINDS));
const PALETTE_SET = new Set(Object.keys(SPATIAL_PALETTES));

const IMAGE_DATA_RE = /^data:image\/(?:png|jpeg|jpg|svg\+xml);/i;
const HEX_RE = /^#[0-9a-f]{6}$/i;

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function finite(value, fallback) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function normaliseHex(value, fallback) {
  const text = String(value || '').trim();
  if (HEX_RE.test(text)) return text.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    return ('#' + text.slice(1).split('').map((c) => c + c).join('')).toLowerCase();
  }
  return fallback;
}

export function cleanSpatialName(value, fallback) {
  const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, MAX_SPATIAL_NAME) : fallback;
}

/** Multi-line annotation text: control characters are dropped, never HTML. */
export function cleanSpatialText(value, fallback) {
  const text = String(value == null ? '' : value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter((line, index, lines) => line || (index > 0 && index < lines.length - 1))
    .slice(0, 8)
    .join('\n')
    .trim();
  return text ? text.slice(0, MAX_SPATIAL_TEXT) : fallback;
}

function cleanLegendLabel(value, fallback) {
  return cleanSpatialName(value, fallback).slice(0, MAX_SPATIAL_LEGEND_LABEL);
}

function normaliseLayerOrder(order) {
  const result = [];
  if (Array.isArray(order)) {
    for (const id of order) {
      if (LAYER_SET.has(id) && !result.includes(id)) result.push(id);
    }
  }
  for (const id of SPATIAL_LAYER_IDS) {
    if (!result.includes(id)) result.push(id);
  }
  return result;
}

export function createLayerState(source) {
  const raw = isPlainObject(source) ? source : {};
  const names = isPlainObject(raw.names) ? raw.names : {};
  const visible = isPlainObject(raw.visible) ? raw.visible : {};
  const locked = isPlainObject(raw.locked) ? raw.locked : {};
  const out = {
    order: normaliseLayerOrder(raw.order),
    names: {},
    visible: {},
    locked: {}
  };
  for (const layer of SPATIAL_LAYERS) {
    out.names[layer.id] = cleanSpatialName(names[layer.id], layer.label);
    out.visible[layer.id] = visible[layer.id] !== false;
    out.locked[layer.id] = locked[layer.id] === true;
  }
  return out;
}

/** Move a layer group in paint order: up = closer to the viewer. */
export function moveLayerOrder(doc, layerId, direction) {
  if (!doc || !doc.layers || !LAYER_SET.has(layerId)) return false;
  const order = normaliseLayerOrder(doc.layers.order);
  const index = order.indexOf(layerId);
  const step = direction === 'up' ? 1 : direction === 'down' ? -1 : 0;
  const next = index + step;
  if (!step || next < 0 || next >= order.length) return false;
  [order[index], order[next]] = [order[next], order[index]];
  doc.layers.order = order;
  return true;
}

/** Reorder one object inside its own layer: up = painted later. */
export function moveElementOrder(doc, kind, id, direction) {
  if (!doc) return false;
  const list = kind === 'zone' ? doc.zones : kind === 'flow' ? doc.flows : kind === 'annotation' ? doc.annotations : null;
  if (!Array.isArray(list)) return false;
  const index = list.findIndex((item) => item.id === id);
  const step = direction === 'up' ? 1 : direction === 'down' ? -1 : 0;
  const next = index + step;
  if (index < 0 || !step || next < 0 || next >= list.length) return false;
  [list[index], list[next]] = [list[next], list[index]];
  return true;
}

export function makeAnnotation(record, doc) {
  if (!isPlainObject(record)) return null;
  const rawKind = ANNOTATION_SET.has(record.kind) ? record.kind : 'text';
  const meta = ANNOTATION_KINDS[rawKind];
  const text = cleanSpatialText(record.text, null);
  if (!text) return null;
  const canvas = isPlainObject(doc && doc.canvas) ? doc.canvas : SPATIAL_CANVAS;
  const fallbackX = canvas.width * 0.5;
  const fallbackY = canvas.height * 0.5;
  const x = round2(clamp(finite(record.x, fallbackX), -20000, 20000));
  const y = round2(clamp(finite(record.y, fallbackY), -20000, 20000));
  const fontSize = round2(clamp(finite(record.fontSize, rawKind === 'label' ? 20 : 18), MIN_SPATIAL_FONT_SIZE, MAX_SPATIAL_FONT_SIZE));
  const align = record.align === 'center' || record.align === 'right' ? record.align : 'left';
  const color = normaliseHex(record.color, '#20252b');
  const used = new Set();
  for (const note of (doc && doc.annotations) || []) used.add(note.id);
  const sourceLeader = isPlainObject(record.leader) ? record.leader : {};
  const leader = rawKind === 'leader'
    ? {
        x: round2(clamp(finite(sourceLeader.x, x - 80), -20000, 20000)),
        y: round2(clamp(finite(sourceLeader.y, y + 56), -20000, 20000))
      }
    : null;
  return {
    id: cleanId(record.id, 'note', used),
    type: 'annotation',
    kind: rawKind,
    text,
    x,
    y,
    fontSize,
    color,
    align,
    leader,
    opacity: round2(clamp(finite(record.opacity, 1), 0.2, 1)),
    visible: record.visible !== false,
    locked: record.locked === true
  };
}

export function createLegendState(canvas, source) {
  const raw = isPlainObject(source) ? source : {};
  const cw = Math.max(320, finite(canvas && canvas.width, SPATIAL_CANVAS.width));
  const ch = Math.max(320, finite(canvas && canvas.height, SPATIAL_CANVAS.height));
  return {
    title: cleanSpatialName(raw.title, '图例').slice(0, MAX_SPATIAL_LEGEND_TITLE),
    x: round2(clamp(finite(raw.x, cw - 300), 0, Math.max(0, cw - 80))),
    y: round2(clamp(finite(raw.y, 64), 0, Math.max(0, ch - 60))),
    items: Array.isArray(raw.items) ? raw.items.slice(0, 200).map((item) => ({
      key: String(item && item.key || ''),
      type: item && item.type === 'flow' ? 'flow' : 'zone',
      label: cleanLegendLabel(item && item.label, ''),
      color: normaliseHex(item && item.color, '#7c8490'),
      hidden: !!(item && item.hidden),
      custom: !!(item && item.custom)
    })).filter((item) => item.key) : []
  };
}

/**
 * Rebuild the legend from actual zones and flows. Colours and default labels
 * follow the drawing; only an explicit custom label or hidden flag survives.
 */
export function refreshLegend(doc) {
  if (!doc) return [];
  const previous = new Map(((doc.legend && doc.legend.items) || []).map((item) => [item.key, item]));
  const derived = [];
  const seen = new Set();
  for (const zone of Array.isArray(doc.zones) ? doc.zones : []) {
    // Keys stay stable across palette / colour changes so custom labels and
    // hidden flags survive; same-name zones are intentionally merged.
    const key = 'zone:' + zone.name;
    if (seen.has(key)) continue;
    seen.add(key);
    derived.push({
      key,
      type: 'zone',
      defaultLabel: cleanLegendLabel(zone.name, '功能区'),
      color: normaliseHex(zone.fill, ZONE_DEFAULT.fill)
    });
  }
  for (const flow of Array.isArray(doc.flows) ? doc.flows : []) {
    const style = FLOW_STYLES[flow.tier] || FLOW_STYLES.primary;
    const key = 'flow:' + flow.tier;
    if (seen.has(key)) continue;
    seen.add(key);
    derived.push({
      key,
      type: 'flow',
      defaultLabel: style.label,
      color: normaliseHex(flow.color, style.color)
    });
  }
  const items = derived.slice(0, 200).map((item) => {
    const old = previous.get(item.key);
    return {
      key: item.key,
      type: item.type,
      label: old && old.custom ? cleanLegendLabel(old.label, item.defaultLabel) : item.defaultLabel,
      color: item.color,
      hidden: !!(old && old.hidden),
      custom: !!(old && old.custom)
    };
  });
  if (isPlainObject(doc.legend)) doc.legend.items = items;
  return items;
}

export function applySpatialPalette(doc, key) {
  if (!doc || !PALETTE_SET.has(key)) return false;
  const palette = SPATIAL_PALETTES[key];
  doc.palette = key;
  doc.zones = (doc.zones || []).map((zone, index) => ({
    ...zone,
    fill: palette.zones[index % palette.zones.length],
    locked: zone.locked,
    visible: zone.visible
  }));
  doc.flows = (doc.flows || []).map((flow) => ({
    ...flow,
    color: palette.flows[flow.tier] || palette.flows.primary
  }));
  doc.annotations = (doc.annotations || []).map((note) => ({ ...note, color: palette.text }));
  refreshLegend(doc);
  return true;
}

export function isSafeBackgroundDataUrl(value) {
  return typeof value === 'string' && value.length <= MAX_SPATIAL_BACKGROUND_CHARS && IMAGE_DATA_RE.test(value);
}

export function backgroundKind(dataUrl) {
  const match = /^data:image\/(png|jpeg|jpg|svg\+xml);/i.exec(String(dataUrl || ''));
  if (!match) return null;
  const kind = match[1].toLowerCase();
  if (kind === 'svg+xml') return 'svg';
  return kind === 'jpg' ? 'jpeg' : kind;
}

function cleanId(value, prefix, used) {
  let id = String(value || '').trim();
  if (!/^[a-z0-9][a-z0-9-]{0,48}$/i.test(id) || used.has(id)) {
    let n = 1;
    do {
      id = prefix + '-' + n;
      n += 1;
    } while (used.has(id));
  }
  used.add(id);
  return id;
}

function normalisePoint(point, fallback) {
  if (!Array.isArray(point) || point.length < 2) return fallback;
  const x = finite(point[0], NaN);
  const y = finite(point[1], NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return fallback;
  return [round2(x), round2(y)];
}

function normalisePoints(points, minimum) {
  if (!Array.isArray(points)) return [];
  const out = [];
  for (const point of points) {
    const next = normalisePoint(point, null);
    if (!next) continue;
    const last = out[out.length - 1];
    if (last && last[0] === next[0] && last[1] === next[1]) continue;
    out.push(next);
    if (out.length >= MAX_SPATIAL_VERTICES) break;
  }
  return out.length >= minimum ? out : [];
}

/** Axis-aligned rectangle points in TL, TR, BR, BL order. */
export function rectPoints(x, y, width, height) {
  const x1 = round2(Math.min(x, x + width));
  const y1 = round2(Math.min(y, y + height));
  const x2 = round2(Math.max(x, x + width));
  const y2 = round2(Math.max(y, y + height));
  return [
    [x1, y1],
    [x2, y1],
    [x2, y2],
    [x1, y2]
  ];
}

export function normaliseRectPoints(points) {
  // A rectangle can be described by two opposite corners (imports, tests) or
  // by its four corners (interactive drafting). Both reduce to a bounds fit.
  const valid = normalisePoints(points, 2);
  if (!valid.length) return [];
  const xs = valid.map((p) => p[0]);
  const ys = valid.map((p) => p[1]);
  return rectPoints(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

export function createSpatialDoc(name) {
  const doc = {
    format: SPATIAL_FORMAT,
    version: SPATIAL_VERSION,
    name: cleanSpatialName(name, 'Untitled Spatial Diagram'),
    canvas: { width: SPATIAL_CANVAS.width, height: SPATIAL_CANVAS.height },
    background: null,
    zones: [],
    flows: [],
    annotations: [],
    layers: createLayerState(),
    legend: null,
    palette: 'custom',
    exportBackground: 'white'
  };
  doc.legend = createLegendState(doc.canvas);
  return doc;
}

export function nextSpatialId(prefix, doc) {
  const used = new Set();
  if (doc && doc.background && doc.background.id) used.add(doc.background.id);
  for (const zone of (doc && doc.zones) || []) used.add(zone.id);
  for (const flow of (doc && doc.flows) || []) used.add(flow.id);
  for (const note of (doc && doc.annotations) || []) used.add(note.id);
  let n = 1;
  while (used.has(prefix + '-' + n)) n += 1;
  return prefix + '-' + n;
}

export function makeBackground(record) {
  if (!isPlainObject(record) || !isSafeBackgroundDataUrl(record.dataUrl)) return null;
  const canvas = isPlainObject(record.canvas) ? record.canvas : SPATIAL_CANVAS;
  const width = clamp(finite(record.width, canvas.width), 40, 12000);
  const height = clamp(finite(record.height, canvas.height), 40, 12000);
  return {
    id: cleanId(record.id, 'base', new Set()),
    kind: backgroundKind(record.dataUrl) || 'png',
    name: cleanSpatialName(record.name, 'Base plan'),
    dataUrl: record.dataUrl,
    x: round2(clamp(finite(record.x, 0), -12000, 12000)),
    y: round2(clamp(finite(record.y, 0), -12000, 12000)),
    width: round2(width),
    height: round2(height),
    opacity: round2(clamp(finite(record.opacity, 1), 0.05, 1)),
    locked: record.locked !== false,
    visible: record.visible !== false
  };
}

export function makeZone(record, doc) {
  if (!isPlainObject(record)) return null;
  const points = record.shape === 'rect' ? normaliseRectPoints(record.points) : normalisePoints(record.points, 3);
  if (!points.length) return null;
  const shape = record.shape === 'rect' ? 'rect' : 'polygon';
  const used = new Set();
  if (doc && doc.background) used.add(doc.background.id);
  for (const zone of (doc && doc.zones) || []) used.add(zone.id);
  return {
    id: cleanId(record.id, 'zone', used),
    type: 'zone',
    shape,
    name: cleanSpatialName(record.name, shape === 'rect' ? '功能区' : '多边形分区'),
    points,
    fill: normaliseHex(record.fill, ZONE_DEFAULT.fill),
    opacity: round2(clamp(finite(record.opacity, ZONE_DEFAULT.opacity), 0.05, 0.9)),
    visible: record.visible !== false,
    locked: record.locked === true
  };
}

export function makeFlow(record, doc) {
  if (!isPlainObject(record)) return null;
  const points = normalisePoints(record.points, 2);
  if (!points.length) return null;
  const tier = record.tier === 'secondary' ? 'secondary' : 'primary';
  const style = FLOW_STYLES[tier];
  const used = new Set();
  if (doc && doc.background) used.add(doc.background.id);
  for (const flow of (doc && doc.flows) || []) used.add(flow.id);
  return {
    id: cleanId(record.id, 'flow', used),
    type: 'flow',
    tier,
    name: cleanSpatialName(record.name, tier === 'primary' ? '主要动线' : '次要动线'),
    points,
    color: normaliseHex(record.color, style.color),
    width: round2(clamp(finite(record.width, style.width), 1, 20)),
    dash: record.dash === 'solid' || record.dash === 'dashed' ? record.dash : style.dash,
    arrowEnd: record.arrowEnd !== false,
    arrowStart: record.arrowStart === true,
    visible: record.visible !== false,
    locked: record.locked === true
  };
}

export function boundsOf(points) {
  if (!Array.isArray(points) || !points.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    if (point[0] < minX) minX = point[0];
    if (point[1] < minY) minY = point[1];
    if (point[0] > maxX) maxX = point[0];
    if (point[1] > maxY) maxY = point[1];
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function movePoints(points, dx, dy) {
  return points.map((point) => [round2(point[0] + dx), round2(point[1] + dy)]);
}

/**
 * Move one vertex of a rectangle while keeping it axis-aligned and non-inverted.
 * The opposite corner stays put; the two adjacent corners follow the dragged one.
 */
export function setRectVertex(points, index, point) {
  if (!Array.isArray(points) || points.length !== 4) return points;
  const i = ((Number(index) % 4) + 4) % 4;
  const next = points.map((p) => [p[0], p[1]]);
  const opposite = points[(i + 2) % 4];
  let x = finite(point[0], next[i][0]);
  let y = finite(point[1], next[i][1]);

  if (i === 0) {
    x = Math.min(x, opposite[0] - 4);
    y = Math.min(y, opposite[1] - 4);
    next[0] = [round2(x), round2(y)];
    next[1][1] = next[0][1];
    next[3][0] = next[0][0];
  } else if (i === 1) {
    x = Math.max(x, opposite[0] + 4);
    y = Math.min(y, opposite[1] - 4);
    next[1] = [round2(x), round2(y)];
    next[0][1] = next[1][1];
    next[2][0] = next[1][0];
  } else if (i === 2) {
    x = Math.max(x, opposite[0] + 4);
    y = Math.max(y, opposite[1] + 4);
    next[2] = [round2(x), round2(y)];
    next[1][0] = next[2][0];
    next[3][1] = next[2][1];
  } else {
    x = Math.min(x, opposite[0] - 4);
    y = Math.max(y, opposite[1] + 4);
    next[3] = [round2(x), round2(y)];
    next[0][0] = next[3][0];
    next[2][1] = next[3][1];
  }
  return next;
}

export function setPolygonVertex(points, index, point) {
  if (!Array.isArray(points) || index < 0 || index >= points.length) return points;
  const next = points.map((p) => [p[0], p[1]]);
  next[index] = [round2(finite(point[0], next[index][0])), round2(finite(point[1], next[index][1]))];
  return next;
}

export function elementAt(doc, kind, id) {
  if (!doc || !id) return null;
  if (kind === 'zone') return (doc.zones || []).find((zone) => zone.id === id) || null;
  if (kind === 'flow') return (doc.flows || []).find((flow) => flow.id === id) || null;
  if (kind === 'annotation') return (doc.annotations || []).find((note) => note.id === id) || null;
  if (kind === 'background') return doc.background && doc.background.id === id ? doc.background : null;
  if (kind === 'legend') return doc.legend || null;
  return null;
}

export function removeElement(doc, kind, id) {
  if (kind === 'background' && doc.background && doc.background.id === id) {
    doc.background = null;
    return true;
  }
  if (kind === 'zone') {
    const before = doc.zones.length;
    doc.zones = doc.zones.filter((zone) => zone.id !== id);
    return doc.zones.length !== before;
  }
  if (kind === 'flow') {
    const before = doc.flows.length;
    doc.flows = doc.flows.filter((flow) => flow.id !== id);
    return doc.flows.length !== before;
  }
  if (kind === 'annotation') {
    if (!Array.isArray(doc.annotations)) return false;
    const before = doc.annotations.length;
    doc.annotations = doc.annotations.filter((note) => note.id !== id);
    if (doc.annotations.length !== before) refreshLegend(doc);
    return doc.annotations.length !== before;
  }
  return false;
}

export function layerIdForKind(kind) {
  if (kind === 'zone') return 'zones';
  if (kind === 'flow') return 'flows';
  if (kind === 'annotation') return 'annotations';
  if (kind === 'background') return 'background';
  if (kind === 'legend') return 'legend';
  return kind || null;
}

export function isLayerVisible(doc, layerId) {
  return !(doc && doc.layers && doc.layers.visible && doc.layers.visible[layerId] === false);
}

export function isLayerLocked(doc, layerId) {
  return !!(doc && doc.layers && doc.layers.locked && doc.layers.locked[layerId] === true);
}

export function isElementVisible(doc, kind, item) {
  const layerId = layerIdForKind(kind);
  if (!isLayerVisible(doc, layerId)) return false;
  if (kind === 'legend') return true;
  return !item || item.visible !== false;
}

export function isElementLocked(doc, kind, item) {
  const layerId = layerIdForKind(kind);
  if (isLayerLocked(doc, layerId)) return true;
  if (kind === 'legend') return false;
  return !!(item && item.locked);
}

export function layerOrderTopDown(doc) {
  const order = doc && doc.layers ? normaliseLayerOrder(doc.layers.order) : SPATIAL_LAYER_IDS.slice();
  return order.slice().reverse();
}

export function annotationName(note) {
  const line = String((note && note.text) || '').split('\n')[0].trim();
  return line ? line.slice(0, 32) : '标注';
}

export function annotationLines(note) {
  return String((note && note.text) || '').split('\n').slice(0, 8);
}

function textUnits(line) {
  let units = 0;
  for (const char of String(line || '')) {
    units += char.codePointAt(0) > 255 ? 1 : 0.56;
  }
  return units;
}

/** Approximate text bounds in drawing units; used for selection and export. */
export function annotationBounds(note) {
  const fontSize = clamp(finite(note && note.fontSize, 18), MIN_SPATIAL_FONT_SIZE, MAX_SPATIAL_FONT_SIZE);
  const lines = annotationLines(note);
  const width = Math.max(12, ...lines.map((line) => textUnits(line) * fontSize));
  const height = Math.max(fontSize, lines.length * fontSize * 1.28);
  return {
    x: finite(note && note.x, 0),
    y: finite(note && note.y, 0),
    width: round2(width),
    height: round2(height)
  };
}

/** Start/end of a callout leader, from the text edge to its anchor point. */
export function leaderPoints(note) {
  if (!note || note.kind !== 'leader' || !note.leader) return null;
  const box = annotationBounds(note);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const tx = finite(note.leader.x, cx);
  const ty = finite(note.leader.y, cy);
  const dx = tx - cx;
  const dy = ty - cy;
  let edge = [cx, cy + box.height / 2];
  if (dx || dy) {
    const sx = dx ? (box.width / 2) / Math.abs(dx) : Infinity;
    const sy = dy ? (box.height / 2) / Math.abs(dy) : Infinity;
    const t = Math.min(sx, sy, 1);
    edge = [cx + dx * t, cy + dy * t];
  }
  return {
    from: [round2(edge[0]), round2(edge[1])],
    to: [round2(tx), round2(ty)]
  };
}

export function legendItemsVisible(doc) {
  return ((doc && doc.legend && doc.legend.items) || []).filter((item) => item && !item.hidden);
}

/** Shared legend geometry for canvas, SVG and PNG export (drawing units). */
export function legendBox(doc) {
  const items = legendItemsVisible(doc);
  const title = cleanSpatialName(doc && doc.legend && doc.legend.title, '图例');
  const longest = items.reduce((max, item) => Math.max(max, textUnits(item.label)), textUnits(title));
  const width = clamp(round2(longest * 9.5 + 54), 150, 320);
  const height = round2(38 + Math.max(1, items.length) * 22 + 9);
  return {
    x: finite(doc && doc.legend && doc.legend.x, 0),
    y: finite(doc && doc.legend && doc.legend.y, 0),
    width,
    height,
    title,
    items
  };
}

export function elementBounds(doc, kind, id) {
  const item = elementAt(doc, kind, id);
  if (!item) return null;
  if (kind === 'background') return { x: item.x, y: item.y, width: item.width, height: item.height };
  if (kind === 'legend') return legendBox(doc);
  if (kind === 'annotation') {
    const box = annotationBounds(item);
    const leader = leaderPoints(item);
    if (leader) {
      const xs = [box.x, box.x + box.width, leader.to[0]];
      const ys = [box.y, box.y + box.height, leader.to[1]];
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
    }
    return box;
  }
  return (item.points && boundsOf(item.points)) || null;
}

export function pointInRect(point, rect) {
  return point[0] >= rect.x && point[0] <= rect.x + rect.width && point[1] >= rect.y && point[1] <= rect.y + rect.height;
}

export function pointInPolygon(point, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];
    const intersects = yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi || 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function distanceToSegment(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  if (!lengthSq) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  let t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSq;
  t = clamp(t, 0, 1);
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

export function distanceToPolyline(point, points) {
  let best = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    best = Math.min(best, distanceToSegment(point, points[i - 1], points[i]));
    if (best === 0) break;
  }
  return best;
}

/**
 * Topmost hit under a canvas point. Flows paint above zones, so they are
 * tested first (last drawn first). Background is only selectable while
 * unlocked.
 */
export function hitTestSpatial(doc, point, tolerance) {
  const pad = Math.max(0, finite(tolerance, 8));
  if (!doc || !Array.isArray(point)) return null;
  for (const layerId of layerOrderTopDown(doc)) {
    if (!isLayerVisible(doc, layerId) || isLayerLocked(doc, layerId)) continue;
    if (layerId === 'legend') {
      if (pointInRect(point, legendBox(doc))) return { kind: 'legend', id: 'legend' };
      continue;
    }
    if (layerId === 'annotations') {
      for (let i = (doc.annotations || []).length - 1; i >= 0; i -= 1) {
        const note = doc.annotations[i];
        if (note.visible === false || note.locked) continue;
        const box = annotationBounds(note);
        const textHit = point[0] >= box.x - pad && point[0] <= box.x + box.width + pad &&
          point[1] >= box.y - pad && point[1] <= box.y + box.height + pad;
        const leader = leaderPoints(note);
        const lineHit = leader && distanceToSegment(point, leader.from, leader.to) <= pad;
        if (textHit || lineHit) return { kind: 'annotation', id: note.id };
      }
      continue;
    }
    if (layerId === 'flows') {
      for (let i = (doc.flows || []).length - 1; i >= 0; i -= 1) {
        const flow = doc.flows[i];
        if (flow.visible === false || flow.locked) continue;
        if (distanceToPolyline(point, flow.points) <= pad + flow.width / 2) {
          return { kind: 'flow', id: flow.id };
        }
      }
      continue;
    }
    if (layerId === 'zones') {
      for (let i = (doc.zones || []).length - 1; i >= 0; i -= 1) {
        const zone = doc.zones[i];
        if (zone.visible === false || zone.locked) continue;
        if (pointInPolygon(point, zone.points)) return { kind: 'zone', id: zone.id };
      }
      continue;
    }
    const bg = doc.background;
    if (layerId === 'background' && bg && bg.visible !== false && !bg.locked && pointInRect(point, bg)) {
      return { kind: 'background', id: bg.id };
    }
  }
  return null;
}

export function vertexHit(points, point, tolerance) {
  const pad = Math.max(0, finite(tolerance, 10));
  let best = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const distance = Math.hypot(point[0] - points[i][0], point[1] - points[i][1]);
    if (distance <= pad && distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

/** Arrowhead triangle at one end of a polyline. */
export function arrowHead(points, size, atStart) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const tip = atStart ? points[0] : points[points.length - 1];
  const prev = atStart ? points[1] : points[points.length - 2];
  const angle = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
  const length = clamp(finite(size, 14), 6, 60);
  const spread = Math.PI / 7;
  const left = [tip[0] - length * Math.cos(angle - spread), tip[1] - length * Math.sin(angle - spread)];
  const right = [tip[0] - length * Math.cos(angle + spread), tip[1] - length * Math.sin(angle + spread)];
  return {
    tip: [round2(tip[0]), round2(tip[1])],
    points: [
      [round2(tip[0]), round2(tip[1])],
      [round2(left[0]), round2(left[1])],
      [round2(right[0]), round2(right[1])]
    ]
  };
}

export function flowArrowSize(flow) {
  return clamp(finite(flow.width, 2) * 3 + 8, 10, 40);
}

export function dashArray(flow) {
  if (flow.dash !== 'dashed') return '';
  const width = clamp(finite(flow.width, 2), 1, 20);
  return round2(width * 2.4) + ' ' + round2(width * 1.6);
}

export function backgroundContainRect(imageWidth, imageHeight, canvas) {
  const iw = Math.max(1, finite(imageWidth, 1));
  const ih = Math.max(1, finite(imageHeight, 1));
  const cw = Math.max(1, finite(canvas && canvas.width, SPATIAL_CANVAS.width));
  const ch = Math.max(1, finite(canvas && canvas.height, SPATIAL_CANVAS.height));
  const fit = Math.min(cw / iw, ch / ih);
  const width = iw * fit;
  const height = ih * fit;
  return {
    x: round2((cw - width) / 2),
    y: round2((ch - height) / 2),
    width: round2(width),
    height: round2(height)
  };
}

/**
 * Fit the whole canvas inside a viewport without letterboxing. The returned
 * `scale` is the real CSS pixel per drawing unit: viewBox width = viewport
 * width / scale. Keeping this pure is what lets the UI test zoom/pan math.
 */
export function fitViewBox(canvas, viewport, padding, minScale, maxScale) {
  const cw = Math.max(1, finite(canvas && canvas.width, SPATIAL_CANVAS.width));
  const ch = Math.max(1, finite(canvas && canvas.height, SPATIAL_CANVAS.height));
  const vw = Math.max(1, finite(viewport && viewport.width, 1));
  const vh = Math.max(1, finite(viewport && viewport.height, 1));
  const pad = clamp(finite(padding, 0.94), 0.1, 1);
  const raw = Math.min(vw / cw, vh / ch) * pad;
  const scale = clamp(raw, finite(minScale, 0.01), finite(maxScale, 100));
  const w = vw / scale;
  const h = vh / scale;
  return {
    x: round2((cw - w) / 2),
    y: round2((ch - h) / 2),
    w: round2(w),
    h: round2(h),
    scale
  };
}

/**
 * Zoom around a canvas-space anchor while keeping the same document point
 * under the cursor. `viewport` supplies the CSS size the viewBox maps onto.
 */
export function zoomViewBox(view, point, nextScale, viewport) {
  const scale = finite(nextScale, view && view.scale);
  const vw = Math.max(1, finite(viewport && viewport.width, 1));
  const vh = Math.max(1, finite(viewport && viewport.height, 1));
  if (!view || !point || !(scale > 0) || !(view.w > 0) || !(view.h > 0)) return null;
  const rx = (point.x - view.x) / view.w;
  const ry = (point.y - view.y) / view.h;
  const w = vw / scale;
  const h = vh / scale;
  return { x: point.x - rx * w, y: point.y - ry * h, w, h, scale };
}

export function spatialCounts(doc) {
  return {
    zones: (doc && doc.zones ? doc.zones.length : 0),
    flows: (doc && doc.flows ? doc.flows.length : 0),
    background: !!(doc && doc.background)
  };
}

function projectFromDoc(doc, savedAt) {
  const source = isPlainObject(doc) ? doc : createSpatialDoc();
  const canvas = {
    width: round2(clamp(finite(source.canvas && source.canvas.width, SPATIAL_CANVAS.width), 320, 4096)),
    height: round2(clamp(finite(source.canvas && source.canvas.height, SPATIAL_CANVAS.height), 320, 4096))
  };
  const background = makeBackground(source.background ? { ...source.background, canvas } : null);
  const zones = [];
  const flows = [];
  const annotations = [];
  const zoneUsed = new Set();
  const flowUsed = new Set();
  const noteUsed = new Set();
  for (const raw of Array.isArray(source.zones) ? source.zones.slice(0, MAX_SPATIAL_ZONES) : []) {
    const zone = makeZone(raw, { background, zones });
    if (!zone || zoneUsed.has(zone.id)) continue;
    zoneUsed.add(zone.id);
    zones.push(zone);
  }
  for (const raw of Array.isArray(source.flows) ? source.flows.slice(0, MAX_SPATIAL_FLOWS) : []) {
    const flow = makeFlow(raw, { background, flows });
    if (!flow || flowUsed.has(flow.id)) continue;
    flowUsed.add(flow.id);
    flows.push(flow);
  }
  for (const raw of Array.isArray(source.annotations) ? source.annotations.slice(0, MAX_SPATIAL_ANNOTATIONS) : []) {
    const note = makeAnnotation(raw, { annotations });
    if (!note || noteUsed.has(note.id)) continue;
    noteUsed.add(note.id);
    annotations.push(note);
  }
  const project = {
    format: SPATIAL_FORMAT,
    version: SPATIAL_VERSION,
    savedAt,
    name: cleanSpatialName(source.name, 'Untitled Spatial Diagram'),
    canvas,
    background,
    zones,
    flows,
    annotations,
    layers: createLayerState(source.layers),
    legend: createLegendState(canvas, source.legend),
    palette: PALETTE_SET.has(source.palette) ? source.palette : 'custom',
    exportBackground: source.exportBackground === 'transparent' ? 'transparent' : 'white'
  };
  refreshLegend(project);
  return project;
}

export function spatialProjectFromDoc(doc, now) {
  const stamp = now == null ? Date.now() : Number(now);
  const date = new Date(Number.isFinite(stamp) ? stamp : Date.now()).toISOString();
  return projectFromDoc(doc, date);
}

export function parseSpatialProject(source) {
  let raw = source;
  if (typeof source === 'string') {
    if (source.length > MAX_SPATIAL_CHARS) return { ok: false, error: '空间工程文件过大（上限约 12 MB）' };
    try {
      raw = JSON.parse(source);
    } catch (err) {
      return { ok: false, error: '空间工程不是有效的 JSON' };
    }
  }
  if (!isPlainObject(raw)) return { ok: false, error: '空间工程结构无效' };
  if (raw.format !== SPATIAL_FORMAT) return { ok: false, error: '不是 HJ Studio 空间图解工程' };
  if (raw.version !== 1 && raw.version !== SPATIAL_VERSION) {
    return { ok: false, error: '空间工程版本不受支持（支持 v1 与 v' + SPATIAL_VERSION + '）' };
  }
  if (!isPlainObject(raw.canvas)) return { ok: false, error: '空间工程缺少画布尺寸' };
  if (raw.background != null) {
    if (!isPlainObject(raw.background) || !isSafeBackgroundDataUrl(raw.background.dataUrl)) {
      return { ok: false, error: '底图无效或超过 5 MB 上限' };
    }
  }
  const project = projectFromDoc(raw, typeof raw.savedAt === 'string' ? raw.savedAt : new Date(0).toISOString());
  if (JSON.stringify(project).length > MAX_SPATIAL_CHARS) {
    return { ok: false, error: '空间工程数据过大（上限约 12 MB）' };
  }
  return { ok: true, project };
}

export function serialiseSpatialProject(project) {
  return JSON.stringify(project, null, 2);
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function pointsAttr(points) {
  return points.map((p) => round2(p[0]) + ',' + round2(p[1])).join(' ');
}

function annotationToSVG(note) {
  if (!note) return '';
  const lines = annotationLines(note);
  const box = annotationBounds(note);
  const fontSize = clamp(finite(note.fontSize, 18), MIN_SPATIAL_FONT_SIZE, MAX_SPATIAL_FONT_SIZE);
  const align = note.align === 'center' || note.align === 'right' ? note.align : 'left';
  const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
  const anchorX = align === 'center' ? box.x + box.width / 2 : align === 'right' ? box.x + box.width : box.x;
  const weight = note.kind === 'label' ? 700 : 500;
  const out = [];
  const leader = leaderPoints(note);
  if (leader) {
    out.push('<line x1="' + round2(leader.from[0]) + '" y1="' + round2(leader.from[1]) +
      '" x2="' + round2(leader.to[0]) + '" y2="' + round2(leader.to[1]) +
      '" stroke="' + note.color + '" stroke-width="1.4" opacity="' + round2(note.opacity) + '"/>');
    out.push('<circle cx="' + round2(leader.to[0]) + '" cy="' + round2(leader.to[1]) +
      '" r="2.8" fill="' + note.color + '" opacity="' + round2(note.opacity) + '"/>');
  }
  const tspans = lines.map((line, index) =>
    '<tspan x="' + round2(anchorX) + '" y="' + round2(box.y + fontSize * 0.86 + index * fontSize * 1.28) + '">' +
      escapeXml(line) + '</tspan>'
  ).join('');
  out.push('<text x="' + round2(anchorX) + '" y="' + round2(box.y + fontSize * 0.86) +
    '" font-family="Helvetica, Arial, sans-serif" font-size="' + round2(fontSize) +
    '" font-weight="' + weight + '" fill="' + note.color + '" text-anchor="' + anchor +
    '" opacity="' + round2(note.opacity) + '" data-annotation="' + escapeXml(note.kind) + '">' +
    tspans + '</text>');
  return out.join('\n');
}

function legendToSVG(doc) {
  const box = legendBox(doc);
  const out = [];
  out.push('<g data-legend="1">');
  out.push('<rect x="' + round2(box.x) + '" y="' + round2(box.y) + '" width="' + round2(box.width) +
    '" height="' + round2(box.height) + '" fill="#ffffff" fill-opacity="0.93" stroke="#d6dbd6" stroke-width="1"/>');
  out.push('<text x="' + round2(box.x + 14) + '" y="' + round2(box.y + 24) +
    '" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="700" fill="#20252b">' +
    escapeXml(box.title) + '</text>');
  box.items.forEach((item, index) => {
    const rowY = box.y + 40 + index * 22;
    out.push('<rect x="' + round2(box.x + 14) + '" y="' + round2(rowY - 8) + '" width="11" height="11" fill="' +
      item.color + '" fill-opacity="' + (item.type === 'zone' ? '0.78' : '1') + '"/>');
    if (item.type === 'flow') {
      out.push('<line x1="' + round2(box.x + 14) + '" y1="' + round2(rowY - 2) + '" x2="' + round2(box.x + 25) +
        '" y2="' + round2(rowY - 2) + '" stroke="#ffffff" stroke-width="1.2"/>');
    }
    out.push('<text x="' + round2(box.x + 32) + '" y="' + round2(rowY + 2) +
      '" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#303840">' +
      escapeXml(item.label) + '</text>');
  });
  out.push('</g>');
  return out.join('\n');
}

/**
 * Clean, self-contained export SVG. No UI handles, grid, selection boxes,
 * editor controls or external resources — only embedded data-URL images and
 * inline typography. Layer order/visibility and annotation/legend state are
 * shared with the editor renderer.
 */
export function spatialToSVG(doc, options) {
  if (!doc || !Array.isArray(doc.zones) || !Array.isArray(doc.flows)) {
    throw new Error('spatialToSVG: invalid document');
  }
  const opts = isPlainObject(options) ? options : {};
  const background = opts.background === 'transparent' || (opts.background == null && doc.exportBackground === 'transparent')
    ? 'transparent'
    : 'white';
  const canvas = doc.canvas || SPATIAL_CANVAS;
  const width = finite(canvas.width, SPATIAL_CANVAS.width);
  const height = finite(canvas.height, SPATIAL_CANVAS.height);
  const out = [];
  out.push(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
      'width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height +
      '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + escapeXml(doc.name || 'Spatial diagram') + '" ' +
      'data-hj-spatial="' + SPATIAL_VERSION + '">'
  );
  out.push('<title>' + escapeXml(doc.name || 'Spatial diagram') + '</title>');
  out.push('<desc>Original schematic spatial analysis. Drawing units only; not real-world dimensions or scale.</desc>');
  if (background === 'white') {
    out.push('<rect width="' + width + '" height="' + height + '" fill="#ffffff"/>');
  }

  const order = layerOrderTopDown(doc).reverse();
  for (const layerId of order) {
    if (!isLayerVisible(doc, layerId)) continue;
    if (layerId === 'background') {
      const bg = doc.background;
      if (!bg || bg.visible === false) continue;
      out.push(
        '<image href="' + escapeXml(bg.dataUrl) + '" x="' + round2(bg.x) + '" y="' + round2(bg.y) +
          '" width="' + round2(bg.width) + '" height="' + round2(bg.height) +
          '" preserveAspectRatio="none" opacity="' + round2(bg.opacity) + '"/>'
      );
    } else if (layerId === 'zones') {
      for (const zone of doc.zones) {
        if (zone.visible === false || !zone.points || zone.points.length < 3) continue;
        out.push(
          '<polygon points="' + pointsAttr(zone.points) + '" fill="' + zone.fill +
            '" fill-opacity="' + round2(zone.opacity) + '" stroke="' + zone.fill +
            '" stroke-opacity="' + round2(Math.min(1, zone.opacity + 0.28)) + '" stroke-width="1"/>'
        );
      }
    } else if (layerId === 'flows') {
      for (const flow of doc.flows) {
        if (flow.visible === false || !flow.points || flow.points.length < 2) continue;
        const dash = dashArray(flow);
        out.push(
          '<polyline points="' + pointsAttr(flow.points) + '" fill="none" stroke="' + flow.color +
            '" stroke-width="' + round2(flow.width) + '" stroke-linecap="round" stroke-linejoin="round"' +
            (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>'
        );
        const size = flowArrowSize(flow);
        if (flow.arrowEnd) {
          const head = arrowHead(flow.points, size, false);
          if (head) out.push('<polygon points="' + pointsAttr(head.points) + '" fill="' + flow.color + '"/>');
        }
        if (flow.arrowStart) {
          const head = arrowHead(flow.points, size, true);
          if (head) out.push('<polygon points="' + pointsAttr(head.points) + '" fill="' + flow.color + '"/>');
        }
      }
    } else if (layerId === 'annotations') {
      for (const note of doc.annotations || []) {
        if (note.visible === false) continue;
        const markup = annotationToSVG(note);
        if (markup) out.push(markup);
      }
    } else if (layerId === 'legend') {
      out.push(legendToSVG(doc));
    }
  }

  out.push('</svg>');
  return out.join('\n');
}

/** Export pixel size: longest edge fixed at 3840, original aspect preserved. */
export function spatialPngSize(canvas, longest) {
  const target = clamp(finite(longest, 3840), 640, 8192);
  const cw = Math.max(1, finite(canvas && canvas.width, SPATIAL_CANVAS.width));
  const ch = Math.max(1, finite(canvas && canvas.height, SPATIAL_CANVAS.height));
  const max = Math.max(cw, ch);
  const scale = target / max;
  return {
    width: Math.max(1, Math.round(cw * scale)),
    height: Math.max(1, Math.round(ch * scale)),
    scale: round2(scale)
  };
}
