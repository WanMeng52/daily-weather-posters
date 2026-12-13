/**
 * HJ-POSTER STUDIO · V6.1a · spatial diagram model (pure)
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
export const SPATIAL_VERSION = 1;
export const SPATIAL_CANVAS = { width: 1600, height: 1000 };
export const SPATIAL_HISTORY_LIMIT = 30;
export const MAX_SPATIAL_CHARS = 12000000;
export const MAX_SPATIAL_BACKGROUND_CHARS = 5000000;
export const MAX_SPATIAL_ZONES = 200;
export const MAX_SPATIAL_FLOWS = 200;
export const MAX_SPATIAL_VERTICES = 256;
export const MAX_SPATIAL_NAME = 64;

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
  { id: 'pan', zh: '平移画布', en: 'PAN', key: 'H' }
];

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
  return {
    format: SPATIAL_FORMAT,
    version: SPATIAL_VERSION,
    name: cleanSpatialName(name, 'Untitled Spatial Diagram'),
    canvas: { width: SPATIAL_CANVAS.width, height: SPATIAL_CANVAS.height },
    background: null,
    zones: [],
    flows: []
  };
}

export function nextSpatialId(prefix, doc) {
  const used = new Set();
  if (doc && doc.background && doc.background.id) used.add(doc.background.id);
  for (const zone of (doc && doc.zones) || []) used.add(zone.id);
  for (const flow of (doc && doc.flows) || []) used.add(flow.id);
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
    locked: record.locked !== false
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
    opacity: round2(clamp(finite(record.opacity, ZONE_DEFAULT.opacity), 0.05, 0.9))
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
    arrowStart: record.arrowStart === true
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
  if (kind === 'background') return doc.background && doc.background.id === id ? doc.background : null;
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
  return false;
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
  for (let i = (doc.flows || []).length - 1; i >= 0; i -= 1) {
    const flow = doc.flows[i];
    if (distanceToPolyline(point, flow.points) <= pad + flow.width / 2) {
      return { kind: 'flow', id: flow.id };
    }
  }
  for (let i = (doc.zones || []).length - 1; i >= 0; i -= 1) {
    const zone = doc.zones[i];
    if (pointInPolygon(point, zone.points)) return { kind: 'zone', id: zone.id };
  }
  const bg = doc.background;
  if (bg && !bg.locked && pointInRect(point, bg)) return { kind: 'background', id: bg.id };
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
  const zoneUsed = new Set();
  const flowUsed = new Set();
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
  return {
    format: SPATIAL_FORMAT,
    version: SPATIAL_VERSION,
    savedAt,
    name: cleanSpatialName(source.name, 'Untitled Spatial Diagram'),
    canvas,
    background,
    zones,
    flows
  };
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
  if (raw.version !== SPATIAL_VERSION) {
    return { ok: false, error: '空间工程版本不受支持（需要 v' + SPATIAL_VERSION + '）' };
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

/**
 * Clean export SVG. This is the shared interface future PNG/vector export and
 * legend/annotation work will call — no UI handles, no grids, no selection.
 */
export function spatialToSVG(doc) {
  if (!doc || !Array.isArray(doc.zones) || !Array.isArray(doc.flows)) {
    throw new Error('spatialToSVG: invalid document');
  }
  const canvas = doc.canvas || SPATIAL_CANVAS;
  const width = finite(canvas.width, SPATIAL_CANVAS.width);
  const height = finite(canvas.height, SPATIAL_CANVAS.height);
  const out = [];
  out.push(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
      'width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height +
      '" role="img" aria-label="' + escapeXml(doc.name || 'Spatial diagram') + '" ' +
      'data-hj-spatial="' + SPATIAL_VERSION + '">'
  );
  out.push('<rect width="' + width + '" height="' + height + '" fill="#f7f7f5"/>');

  if (doc.background) {
    const bg = doc.background;
    out.push(
      '<image href="' + escapeXml(bg.dataUrl) + '" x="' + round2(bg.x) + '" y="' + round2(bg.y) +
        '" width="' + round2(bg.width) + '" height="' + round2(bg.height) +
        '" preserveAspectRatio="none" opacity="' + round2(bg.opacity) + '"/>'
    );
  }

  for (const zone of doc.zones) {
    if (!zone.points || zone.points.length < 3) continue;
    out.push(
      '<polygon points="' + pointsAttr(zone.points) + '" fill="' + zone.fill +
        '" fill-opacity="' + round2(zone.opacity) + '" stroke="' + zone.fill +
        '" stroke-opacity="' + round2(Math.min(1, zone.opacity + 0.28)) + '" stroke-width="1"/>'
    );
  }

  for (const flow of doc.flows) {
    if (!flow.points || flow.points.length < 2) continue;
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

  out.push('</svg>');
  return out.join('\n');
}
