/**
 * HJ.FORM · SPATIAL STUDIO V1.2 — serialisable geometry model (pure)
 *
 * The project document is the single source of truth for both the WebGL
 * viewport and file exchange. Engineering coordinates are millimetres, Z-up,
 * X-east / Y-north; an object's position is the centre of its bounding box.
 * Rotation is intrinsic XYZ (R = Rz · Ry · Rx) expressed in degrees.
 *
 * No DOM, Three.js or network APIs are used here, so scene data, geometry and
 * COLLADA export can be validated independently from the browser.
 */

export const MODEL_FORMAT = 'hj-form-spatial-studio';
export const MODEL_VERSION = 1;
export const MODEL_MAX_OBJECTS = 300;
export const MODEL_MAX_FILE_CHARS = 2000000;

import { SCULPT_TYPES, SCULPT_DEFS, DEFAULT_DEFORM, isSculptType, normalizeDeform, solveSculptHeight, deformationAnchorDelta, buildSculptBuffers } from './spatial-sculpt.js';

export const PRIMITIVE_TYPES = ['block', 'cylinder', 'wall', 'column', 'beam', 'slab', ...SCULPT_TYPES];
export const STRUCTURE_TYPES = ['block', 'cylinder', 'wall', 'column', 'beam', 'slab'];

export const PRIMITIVE_DEFS = Object.freeze({
  block: { label: '矩形体块', en: 'BLOCK', size: { width: 2000, depth: 2000, height: 2000 }, color: '#B8C3C6' },
  cylinder: { label: '圆柱', en: 'CYLINDER', size: { width: 1200, depth: 1200, height: 3000 }, color: '#B8C3C6' },
  wall: { label: '墙体', en: 'WALL', size: { width: 3600, depth: 200, height: 2800 }, color: '#E4E8E8' },
  column: { label: '建筑柱', en: 'COLUMN', size: { width: 600, depth: 600, height: 3600 }, color: '#E4E8E8' },
  beam: { label: '梁', en: 'BEAM', size: { width: 3600, depth: 300, height: 450 }, color: '#B8C3C6' },
  slab: { label: '楼板', en: 'SLAB', size: { width: 6000, depth: 5000, height: 200 }, color: '#8B989D' },
  ...SCULPT_DEFS
});

export const MODEL_SWATCHES = Object.freeze([
  { value: '#E4E8E8', label: '冷白' },
  { value: '#B8C3C6', label: '雾灰' },
  { value: '#8B989D', label: '钛灰' },
  { value: '#5E6A6F', label: '深灰' },
  { value: '#3A4347', label: '炭灰' }
]);

const DIM_MIN = 1;
const DIM_MAX = 200000;
const POS_LIMIT = 10000000;
const ROT_LIMIT = 360;
const CYLINDER_SEGMENTS = 32;

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => JSON.parse(JSON.stringify(value));

function cleanName(value, fallback, max = 64) {
  if (typeof value !== 'string') return fallback;
  const text = value.replace(/\s+/g, ' ').trim().slice(0, max);
  return text || fallback;
}

function normalizeColor(value, fallback = '#B8C3C6') {
  if (typeof value !== 'string') return fallback;
  const text = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    return ('#' + text.slice(1).split('').map((c) => c + c).join('')).toUpperCase();
  }
  return fallback;
}

function numberIn(value, min, max, label, fallback) {
  if (value == null && fallback != null) return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) throw new Error(`${label} 必须是有效数字`);
  if (n < min || n > max) throw new Error(`${label} 超出允许范围 ${min}–${max}`);
  return Math.round(n * 10000) / 10000;
}

function readVec(raw, keys, min, max, label, fallback) {
  if (!isObject(raw)) throw new Error(`${label} 数据缺失`);
  const out = {};
  for (const key of keys) {
    out[key] = numberIn(raw[key], min, max, `${label}.${key}`, fallback ? fallback[key] : undefined);
  }
  return out;
}

function validId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 4) {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
}

export function normaliseRotation(angle) {
  let value = ((Number(angle) + 180) % 360 + 360) % 360 - 180;
  if (value === -180 && angle > 0) value = 180;
  return round(value, 3);
}

export function createBlankProject(name = '未命名空间') {
  return {
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    unit: 'mm',
    upAxis: 'Z',
    name: cleanName(name, '未命名空间'),
    objects: []
  };
}

function cloneObject(object) {
  const next = {
    id: object.id,
    name: object.name,
    type: object.type,
    size: { ...object.size },
    position: { ...object.position },
    rotation: { ...object.rotation },
    color: object.color
  };
  if (isSculptType(object.type) || object.deform) next.deform = normalizeDeform(object.deform);
  return next;
}

export function cloneProject(project) {
  return {
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    unit: 'mm',
    upAxis: 'Z',
    name: cleanName(project && project.name, '未命名空间'),
    objects: Array.isArray(project && project.objects) ? project.objects.map(cloneObject) : []
  };
}

function newId(objects, prefix = 'obj') {
  const used = new Set(objects.map((object) => object.id));
  for (let i = 1; i <= MODEL_MAX_OBJECTS + 1; i += 1) {
    const id = `${prefix}-${String(i).padStart(3, '0')}`;
    if (!used.has(id)) return id;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

function uniqueName(objects, wanted) {
  const base = cleanName(wanted, '构件');
  const names = new Set(objects.map((object) => object.name));
  if (!names.has(base)) return base;
  for (let i = 2; i < 10000; i += 1) {
    const suffix = ` ${i}`;
    const candidate = base.slice(0, 64 - suffix.length) + suffix;
    if (!names.has(candidate)) return candidate;
  }
  return base.slice(0, 55) + ' ' + Date.now().toString(36).slice(-8);
}

function defaultName(project, type) {
  const label = PRIMITIVE_DEFS[type].label;
  const count = project.objects.filter((object) => object.type === type).length + 1;
  return uniqueName(project.objects, `${label} ${String(count).padStart(2, '0')}`);
}

/**
 * Strict validation for imported/local project documents. IDs that are missing,
 * malformed or duplicated are replaced; semantic fields are preserved.
 */
export function normalizeProject(raw) {
  if (!isObject(raw)) throw new Error('项目文件不是有效对象');
  if (raw.format !== MODEL_FORMAT) throw new Error('不是 HJ.FORM SPATIAL STUDIO 项目文件');
  if (Number(raw.version) !== MODEL_VERSION) throw new Error('不支持的项目版本');
  if (raw.unit != null && raw.unit !== 'mm') throw new Error('仅支持毫米（mm）工程');
  if (raw.upAxis != null && raw.upAxis !== 'Z') throw new Error('仅支持 Z 轴向上的工程');
  if (!Array.isArray(raw.objects)) throw new Error('项目缺少 objects 数组');
  if (raw.objects.length > MODEL_MAX_OBJECTS) throw new Error(`对象数量超过上限 ${MODEL_MAX_OBJECTS}`);

  const seen = new Set();
  const objects = raw.objects.map((entry, index) => {
    const at = `对象 ${index + 1}`;
    if (!isObject(entry)) throw new Error(`${at} 数据无效`);
    if (!PRIMITIVE_TYPES.includes(entry.type)) throw new Error(`${at} 的构件类型无效`);
    const def = PRIMITIVE_DEFS[entry.type];
    let id = validId(entry.id) ? entry.id : newId(raw.objects);
    if (seen.has(id)) id = newId(raw.objects.filter((o) => isObject(o) && seen.has(o.id)));
    seen.add(id);
    const size = readVec(entry.size, ['width', 'depth', 'height'], DIM_MIN, DIM_MAX, `${at} 尺寸`, def.size);
    const position = readVec(entry.position, ['x', 'y', 'z'], -POS_LIMIT, POS_LIMIT, `${at} 坐标`, { x: 0, y: 0, z: 0 });
    const rotation = readVec(entry.rotation, ['x', 'y', 'z'], -360, 360, `${at} 旋转`, { x: 0, y: 0, z: 0 });
    const object = {
      id,
      name: cleanName(entry.name, `${def.label} ${String(index + 1).padStart(2, '0')}`),
      type: entry.type,
      size,
      position,
      rotation,
      color: normalizeColor(entry.color, def.color)
    };
    if (isSculptType(entry.type)) object.deform = normalizeDeform(entry.deform);
    return object;
  });
  return {
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    unit: 'mm',
    upAxis: 'Z',
    name: cleanName(raw.name, '未命名空间'),
    objects
  };
}

export function parseProjectText(text) {
  if (typeof text !== 'string') throw new Error('项目内容不是文本');
  if (text.length > MODEL_MAX_FILE_CHARS) throw new Error('项目文件过大（上限 2 MB）');
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error('JSON 语法无效，无法读取项目');
  }
  return normalizeProject(raw);
}

export function serializeProject(project, { savedAt = new Date().toISOString() } = {}) {
  const safe = cloneProject(project);
  return JSON.stringify({
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    unit: 'mm',
    upAxis: 'Z',
    coordinates: { origin: 'object-center', rotationOrder: 'XYZ', units: 'millimetres' },
    savedAt,
    name: safe.name,
    objects: safe.objects
  }, null, 2);
}

/* -------------------------------------------------------------------------- */
/* Initial architectural frame                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Editable concept frame, not a structurally calculated design.
 * Slab 12000×8000×200; four 600×600×3600 columns; four beams connecting the
 * column heads (beam soffit overlaps column tops by 100 mm). All values mm.
 */
export function createExampleProject() {
  const objects = [
    {
      id: 'slab-01',
      name: '楼板 · 基础',
      type: 'slab',
      size: { width: 12000, depth: 8000, height: 200 },
      position: { x: 0, y: 0, z: 100 },
      rotation: { x: 0, y: 0, z: 0 },
      color: '#8B989D'
    }
  ];
  const columnXZ = [
    [-4500, -2500, 'C-01 · 西南'],
    [4500, -2500, 'C-02 · 东南'],
    [4500, 2500, 'C-03 · 东北'],
    [-4500, 2500, 'C-04 · 西北']
  ];
  columnXZ.forEach(([x, y, label], index) => {
    objects.push({
      id: `column-0${index + 1}`,
      name: label,
      type: 'column',
      size: { width: 600, depth: 600, height: 3600 },
      position: { x, y, z: 200 + 1800 },
      rotation: { x: 0, y: 0, z: 0 },
      color: '#E4E8E8'
    });
  });
  const beamZ = 200 + 3600 + 225;
  [
    ['beam-x-01', '梁 BX-01 · 南', 0, -2500, 9600, 300],
    ['beam-x-02', '梁 BX-02 · 北', 0, 2500, 9600, 300],
    ['beam-y-01', '梁 BY-01 · 西', -4500, 0, 300, 5600],
    ['beam-y-02', '梁 BY-02 · 东', 4500, 0, 300, 5600]
  ].forEach(([id, name, x, y, width, depth]) => {
    objects.push({
      id,
      name,
      type: 'beam',
      size: { width, depth, height: 450 },
      position: { x, y, z: beamZ },
      rotation: { x: 0, y: 0, z: 0 },
      color: '#B8C3C6'
    });
  });
  return {
    format: MODEL_FORMAT,
    version: MODEL_VERSION,
    unit: 'mm',
    upAxis: 'Z',
    name: '建筑框架 · 01',
    objects
  };
}

/* -------------------------------------------------------------------------- */
/* Immutable editing operations                                                */
/* -------------------------------------------------------------------------- */

export function addPrimitive(project, type, placement = {}) {
  if (!PRIMITIVE_TYPES.includes(type)) throw new Error('未知的构件类型');
  if (project.objects.length >= MODEL_MAX_OBJECTS) throw new Error(`对象数量已达上限 ${MODEL_MAX_OBJECTS}`);
  const def = PRIMITIVE_DEFS[type];
  const requestedSize = isObject(placement.size) ? placement.size : {};
  const size = {
    width: numberIn(requestedSize.width == null ? def.size.width : requestedSize.width, DIM_MIN, DIM_MAX, '长'),
    depth: numberIn(requestedSize.depth == null ? def.size.depth : requestedSize.depth, DIM_MIN, DIM_MAX, '宽'),
    height: numberIn(requestedSize.height == null ? def.size.height : requestedSize.height, DIM_MIN, DIM_MAX, '高')
  };
  const x = numberIn(placement.x == null ? 0 : placement.x, -POS_LIMIT, POS_LIMIT, 'X 坐标');
  const y = numberIn(placement.y == null ? 0 : placement.y, -POS_LIMIT, POS_LIMIT, 'Y 坐标');
  const z = numberIn(placement.z == null ? size.height / 2 : placement.z, -POS_LIMIT, POS_LIMIT, 'Z 坐标');
  const object = {
    id: newId(project.objects),
    name: uniqueName(project.objects, typeof placement.name === 'string' && placement.name.trim() ? placement.name : defaultName(project, type)),
    type,
    size,
    position: { x, y, z },
    rotation: { x: 0, y: 0, z: 0 },
    color: def.color
  };
  if (isSculptType(type)) object.deform = normalizeDeform(placement.deform);
  const next = cloneProject(project);
  next.objects.push(object);
  return { project: next, object };
}

export function updateObject(project, id, patch = {}) {
  const index = project.objects.findIndex((object) => object.id === id);
  if (index < 0) return { project, object: null, changed: false };
  const current = project.objects[index];
  const next = cloneObject(current);
  if (isSculptType(next.type) && !next.deform) next.deform = normalizeDeform();
  let changed = false;
  const assign = (target, key, value) => {
    if (value !== target[key]) {
      target[key] = value;
      changed = true;
    }
  };
  if (patch.name != null && typeof patch.name === 'string') {
    const name = cleanName(patch.name, current.name);
    assign(next, 'name', name);
  }
  if (patch.type != null && PRIMITIVE_TYPES.includes(patch.type)) assign(next, 'type', patch.type);
  if (isSculptType(next.type) && !next.deform) next.deform = normalizeDeform();
  if (!isSculptType(next.type) && next.deform != null) {
    delete next.deform;
    changed = true;
  }
  const originalType = current.type;
  const originalDeform = isSculptType(originalType) ? JSON.stringify(normalizeDeform(current.deform)) : null;
  const originalSculptSize = isSculptType(originalType) ? JSON.stringify(next.size) : null;
  if (patch.deform != null && isSculptType(next.type) && patch.deform && typeof patch.deform === 'object') {
    const incoming = patch.deform;
    const beforeDeform = JSON.stringify(next.deform);
    for (const group of ['stretch', 'bend', 'twist']) {
      if (!incoming[group] || typeof incoming[group] !== 'object') continue;
      for (const key of Object.keys(incoming[group])) {
        if (next.deform[group] && Object.prototype.hasOwnProperty.call(next.deform[group], key)) {
          next.deform[group][key] = incoming[group][key];
        }
      }
    }
    next.deform = normalizeDeform(next.deform);
    if (JSON.stringify(next.deform) !== beforeDeform) changed = true;
  }
  if (isObject(patch.size)) {
    for (const key of ['width', 'depth', 'height']) {
      if (patch.size[key] == null) continue;
      assign(next.size, key, clamp(round(Number(patch.size[key]) || 1, 4), DIM_MIN, DIM_MAX));
    }
  }
  if (isSculptType(next.type)) {
    // Internal rollback passes solveHeight:false so a saved base height and
    // stretch value can be restored verbatim, without re-fitting the stretch.
    const explicitHeight = patch.solveHeight !== false &&
      (patch.targetHeight != null || (isObject(patch.size) && patch.size.height != null));
    if (explicitHeight) {
      const requestedHeight = Number(patch.targetHeight != null ? patch.targetHeight : next.size.height);
      const wantedHeight = clamp(Number.isFinite(requestedHeight) ? requestedHeight : next.size.height, 100, 200000);
      const beforeSolve = JSON.stringify(next.deform);
      next.deform = solveSculptHeight(next.type, next.size, next.deform, wantedHeight);
      if (JSON.stringify(next.deform) !== beforeSolve) changed = true;
    }
    const geometryChanged = next.type !== originalType || JSON.stringify(next.deform) !== originalDeform || JSON.stringify(next.size) !== originalSculptSize;
    if (patch.anchor !== false && geometryChanged && isSculptType(originalType) && isSculptType(next.type)) {
      const d = deformationAnchorDelta(current.type, current.size, current.deform, next.deform, next.size);
      const r = rotationMatrix(next.rotation);
      next.position.x = clamp(round(next.position.x + r[0][0] * d.x + r[0][1] * d.y + r[0][2] * d.z, 4), -POS_LIMIT, POS_LIMIT);
      next.position.y = clamp(round(next.position.y + r[1][0] * d.x + r[1][1] * d.y + r[1][2] * d.z, 4), -POS_LIMIT, POS_LIMIT);
      next.position.z = clamp(round(next.position.z + r[2][0] * d.x + r[2][1] * d.y + r[2][2] * d.z, 4), -POS_LIMIT, POS_LIMIT);
    }
  }
  if (isObject(patch.position)) {
    for (const key of ['x', 'y', 'z']) {
      if (patch.position[key] == null) continue;
      assign(next.position, key, clamp(round(Number(patch.position[key]) || 0, 4), -POS_LIMIT, POS_LIMIT));
    }
  }
  if (isObject(patch.rotation)) {
    for (const key of ['x', 'y', 'z']) {
      if (patch.rotation[key] == null) continue;
      assign(next.rotation, key, clamp(round(Number(patch.rotation[key]) || 0, 3), -ROT_LIMIT, ROT_LIMIT));
    }
  }
  if (patch.color != null) assign(next, 'color', normalizeColor(patch.color, current.color));
  if (!changed) return { project, object: current, changed: false };
  const nextProject = {
    ...project,
    objects: project.objects.map((object, i) => (i === index ? next : object))
  };
  return { project: nextProject, object: next, changed: true };
}

export function removeObject(project, id) {
  if (!project.objects.some((object) => object.id === id)) return { project, removed: null };
  const removed = project.objects.find((object) => object.id === id);
  return {
    project: { ...project, objects: project.objects.filter((object) => object.id !== id) },
    removed
  };
}

export function duplicateObject(project, id, offset = { x: 200, y: 0, z: 0 }) {
  if (project.objects.length >= MODEL_MAX_OBJECTS) throw new Error(`对象数量已达上限 ${MODEL_MAX_OBJECTS}`);
  const source = project.objects.find((object) => object.id === id);
  if (!source) return { project, object: null };
  const object = cloneObject(source);
  object.id = newId(project.objects);
  object.name = uniqueName(project.objects, `${source.name} 副本`);
  object.position = {
    x: clamp(round(source.position.x + (Number(offset.x) || 0), 4), -POS_LIMIT, POS_LIMIT),
    y: clamp(round(source.position.y + (Number(offset.y) || 0), 4), -POS_LIMIT, POS_LIMIT),
    z: clamp(round(source.position.z + (Number(offset.z) || 0), 4), -POS_LIMIT, POS_LIMIT)
  };
  const next = cloneProject(project);
  next.objects.push(object);
  return { project: next, object };
}

export function renameProject(project, name) {
  return { ...project, name: cleanName(name, project.name) };
}

/**
 * Unified command seam for future gesture, voice and parametric modules.
 * State is { project, selectedId }; command examples:
 *   { type: 'create', primitive: 'column', placement: { x, y } }
 *   { type: 'update', id, patch: { name, size, position, rotation, color } }
 *   { type: 'move', id, delta: { x, y, z } }
 *   { type: 'rotate', id, delta: { x, y, z } }
 *   { type: 'resize', id, size: { width, depth, height } }
 *   { type: 'duplicate', id } | { type: 'delete', id } | { type: 'select', id }
 */
export function applyModelCommand(state, command) {
  const project = state.project;
  const selectedId = state.selectedId || null;
  const cmd = isObject(command) ? command : {};
  const fail = (error) => ({ project, selectedId, result: null, ok: false, error });

  if (cmd.type === 'select') {
    const exists = project.objects.some((object) => object.id === cmd.id);
    if (!exists && cmd.id != null) return fail('对象不存在');
    return { project, selectedId: exists ? cmd.id : null, result: null, ok: true, error: null };
  }
  if (cmd.type === 'create') {
    try {
      const { project: next, object } = addPrimitive(project, cmd.primitive, cmd.placement || {});
      return { project: next, selectedId: object.id, result: object, ok: true, error: null };
    } catch (err) {
      return fail(err.message);
    }
  }
  const target = project.objects.find((object) => object.id === cmd.id);
  if (!target) return fail('对象不存在');
  if (cmd.type === 'update') {
    const { project: next, object } = updateObject(project, cmd.id, cmd.patch);
    return { project: next, selectedId, result: object, ok: true, error: null };
  }
  if (cmd.type === 'move' || cmd.type === 'rotate') {
    const delta = isObject(cmd.delta) ? cmd.delta : {};
    const base = target[cmd.type === 'move' ? 'position' : 'rotation'];
    const patch = {};
    patch[cmd.type === 'move' ? 'position' : 'rotation'] = {
      x: base.x + (Number(delta.x) || 0),
      y: base.y + (Number(delta.y) || 0),
      z: base.z + (Number(delta.z) || 0)
    };
    const { project: next, object } = updateObject(project, cmd.id, patch);
    return { project: next, selectedId, result: object, ok: true, error: null };
  }
  if (cmd.type === 'resize') {
    const { project: next, object } = updateObject(project, cmd.id, { size: cmd.size || {} });
    return { project: next, selectedId, result: object, ok: true, error: null };
  }
  if (cmd.type === 'duplicate') {
    try {
      const { project: next, object } = duplicateObject(project, cmd.id, cmd.offset || { x: 200, y: 0, z: 0 });
      return { project: next, selectedId: object ? object.id : selectedId, result: object, ok: !!object, error: null };
    } catch (err) {
      return fail(err.message);
    }
  }
  if (cmd.type === 'delete') {
    const { project: next, removed } = removeObject(project, cmd.id);
    return { project: next, selectedId: removed && selectedId === cmd.id ? null : selectedId, result: removed, ok: !!removed, error: null };
  }
  return fail('未知操作');
}

/* -------------------------------------------------------------------------- */
/* Engineering-space geometry                                                  */
/* -------------------------------------------------------------------------- */

const DEG = Math.PI / 180;

/** Row-major rotation R = Rz(z) · Ry(y) · Rx(x). */
export function rotationMatrix(rotation = { x: 0, y: 0, z: 0 }) {
  const rx = (Number(rotation.x) || 0) * DEG;
  const ry = (Number(rotation.y) || 0) * DEG;
  const rz = (Number(rotation.z) || 0) * DEG;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx]
  ];
}

/** Inverse of rotationMatrix; returns engineering XYZ degrees in [-180, 180]. */
export function rotationFromMatrix(r) {
  const rawY = clamp(-r[2][0], -1, 1);
  const y = Math.asin(rawY);
  const cy = Math.cos(y);
  let x;
  let z;
  if (Math.abs(cy) > 1e-7) {
    x = Math.atan2(r[2][1], r[2][2]);
    z = Math.atan2(r[1][0], r[0][0]);
  } else {
    x = 0;
    z = Math.atan2(-r[0][1], r[1][1]);
  }
  return {
    x: normaliseRotation(x / DEG),
    y: normaliseRotation(y / DEG),
    z: normaliseRotation(z / DEG)
  };
}

export function transformPoint(point, rotation, position = { x: 0, y: 0, z: 0 }) {
  const r = rotationMatrix(rotation);
  return {
    x: r[0][0] * point.x + r[0][1] * point.y + r[0][2] * point.z + (Number(position.x) || 0),
    y: r[1][0] * point.x + r[1][1] * point.y + r[1][2] * point.z + (Number(position.y) || 0),
    z: r[2][0] * point.x + r[2][1] * point.y + r[2][2] * point.z + (Number(position.z) || 0)
  };
}

function boxMesh(size) {
  const hw = size.width / 2;
  const hd = size.depth / 2;
  const hh = size.height / 2;
  const faces = [
    { n: [1, 0, 0], c: [[hw, -hd, -hh], [hw, hd, -hh], [hw, hd, hh], [hw, -hd, hh]] },
    { n: [-1, 0, 0], c: [[-hw, -hd, -hh], [-hw, -hd, hh], [-hw, hd, hh], [-hw, hd, -hh]] },
    { n: [0, 1, 0], c: [[hw, hd, -hh], [-hw, hd, -hh], [-hw, hd, hh], [hw, hd, hh]] },
    { n: [0, -1, 0], c: [[-hw, -hd, -hh], [hw, -hd, -hh], [hw, -hd, hh], [-hw, -hd, hh]] },
    { n: [0, 0, 1], c: [[-hw, -hd, hh], [hw, -hd, hh], [hw, hd, hh], [-hw, hd, hh]] },
    { n: [0, 0, -1], c: [[-hw, -hd, -hh], [-hw, hd, -hh], [hw, hd, -hh], [hw, -hd, -hh]] }
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  faces.forEach((face, faceIndex) => {
    face.c.forEach((corner) => {
      positions.push(corner[0], corner[1], corner[2]);
      normals.push(face.n[0], face.n[1], face.n[2]);
    });
    const b = faceIndex * 4;
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return { positions, normals, indices };
}

function cylinderMesh(size, segments = CYLINDER_SEGMENTS) {
  const rx = size.width / 2;
  const ry = size.depth / 2;
  const hz = size.height / 2;
  const positions = [];
  const normals = [];
  const indices = [];

  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const nxRaw = c / rx;
    const nyRaw = s / ry;
    const nLen = Math.hypot(nxRaw, nyRaw) || 1;
    const nx = nxRaw / nLen;
    const ny = nyRaw / nLen;
    positions.push(rx * c, ry * s, -hz, rx * c, ry * s, hz);
    normals.push(nx, ny, 0, nx, ny, 0);
  }
  for (let i = 0; i < segments; i += 1) {
    const b = i * 2;
    const t = b + 1;
    const bn = b + 2;
    const tn = b + 3;
    indices.push(b, bn, tn, b, tn, t);
  }

  const topCenter = positions.length / 3;
  positions.push(0, 0, hz);
  normals.push(0, 0, 1);
  const topRing = positions.length / 3;
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    positions.push(rx * Math.cos(angle), ry * Math.sin(angle), hz);
    normals.push(0, 0, 1);
  }
  for (let i = 0; i < segments; i += 1) {
    indices.push(topCenter, topRing + i, topRing + i + 1);
  }

  const bottomCenter = positions.length / 3;
  positions.push(0, 0, -hz);
  normals.push(0, 0, -1);
  const bottomRing = positions.length / 3;
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    positions.push(rx * Math.cos(angle), ry * Math.sin(angle), -hz);
    normals.push(0, 0, -1);
  }
  for (let i = 0; i < segments; i += 1) {
    indices.push(bottomCenter, bottomRing + i + 1, bottomRing + i);
  }

  return { positions, normals, indices };
}

/** Local, centred, Z-up mesh in millimetres. Cylinder has 32 smooth sides. */
export function buildLocalMesh(type, size, deform) {
  if (!PRIMITIVE_TYPES.includes(type)) throw new Error('未知的构件类型');
  if (isSculptType(type)) {
    return buildSculptBuffers(type, size, deform);
  }
  if (type === 'cylinder') return cylinderMesh(size);
  return boxMesh(size);
}

/** World-space mesh after applying the object's rotation and centre position. */
export function buildWorldMesh(object) {
  const local = buildLocalMesh(object.type, object.size, object.deform);
  const r = rotationMatrix(object.rotation);
  const p = object.position;
  const positions = new Array(local.positions.length);
  const normals = new Array(local.normals.length);
  for (let i = 0; i < local.positions.length; i += 3) {
    const x = local.positions[i], y = local.positions[i + 1], z = local.positions[i + 2];
    positions[i] = r[0][0] * x + r[0][1] * y + r[0][2] * z + p.x;
    positions[i + 1] = r[1][0] * x + r[1][1] * y + r[1][2] * z + p.y;
    positions[i + 2] = r[2][0] * x + r[2][1] * y + r[2][2] * z + p.z;
    const nx = local.normals[i], ny = local.normals[i + 1], nz = local.normals[i + 2];
    normals[i] = r[0][0] * nx + r[0][1] * ny + r[0][2] * nz;
    normals[i + 1] = r[1][0] * nx + r[1][1] * ny + r[1][2] * nz;
    normals[i + 2] = r[2][0] * nx + r[2][1] * ny + r[2][2] * nz;
  }
  return { positions, normals, indices: local.indices };
}

/** Axis-aligned world bounds across real geometry. Null for an empty scene. */
export function getSceneBounds(objects) {
  if (!Array.isArray(objects) || !objects.length) return null;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const object of objects) {
    const mesh = buildWorldMesh(object);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i], y = mesh.positions[i + 1], z = mesh.positions[i + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 },
    size: { width: maxX - minX, depth: maxY - minY, height: maxZ - minZ }
  };
}

/* -------------------------------------------------------------------------- */
/* COLLADA 1.4.1 export                                                        */
/* -------------------------------------------------------------------------- */

function fmt(value, digits = 6) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  const out = n.toFixed(digits).replace(/\.?0+$/, '');
  return out === '-0' ? '0' : out;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToRgb(hex) {
  const safe = normalizeColor(hex);
  return [
    parseInt(safe.slice(1, 3), 16) / 255,
    parseInt(safe.slice(3, 5), 16) / 255,
    parseInt(safe.slice(5, 7), 16) / 255
  ];
}

/**
 * Real COLLADA 1.4.1 triangle meshes, one named node per component.
 * Units: millimetres via <unit meter="0.001"/>, Z_UP. Geometry is centred in
 * local coordinates and each node matrix carries its engineering rotation and
 * centre translation. This is a standard DAE intended for SketchUp import;
 * it is not a native SKP writer.
 */
export function exportCollada(project, { created, modified } = {}) {
  const safe = normalizeProject(project);
  if (!safe.objects.length) throw new Error('场景为空，无法导出 DAE');
  const now = new Date().toISOString();
  const createdIso = created || now;
  const modifiedIso = modified || now;
  const lines = [];
  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push('<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">');
  lines.push('  <asset>');
  lines.push('    <contributor><authoring_tool>HJ.FORM SPATIAL STUDIO V1.2</authoring_tool></contributor>');
  lines.push(`    <created>${escapeXml(createdIso)}</created>`);
  lines.push(`    <modified>${escapeXml(modifiedIso)}</modified>`);
  lines.push('    <unit meter="0.001" name="millimeter"/>');
  lines.push('    <up_axis>Z_UP</up_axis>');
  lines.push('  </asset>');

  lines.push('  <library_effects>');
  safe.objects.forEach((object, index) => {
    const tag = `obj-${String(index + 1).padStart(4, '0')}`;
    const rgb = hexToRgb(object.color).map((c) => fmt(c, 6)).join(' ');
    lines.push(`    <effect id="effect-${tag}" name="${tag}-effect">`);
    lines.push('      <profile_COMMON>');
    lines.push('        <technique sid="common">');
    lines.push('          <lambert>');
    lines.push('            <emission><color>0 0 0 1</color></emission>');
    lines.push(`            <ambient><color>${rgb} 1</color></ambient>`);
    lines.push(`            <diffuse><color>${rgb} 1</color></diffuse>`);
    lines.push('          </lambert>');
    lines.push('        </technique>');
    lines.push('      </profile_COMMON>');
    lines.push('    </effect>');
  });
  lines.push('  </library_effects>');

  lines.push('  <library_materials>');
  safe.objects.forEach((object, index) => {
    const tag = `obj-${String(index + 1).padStart(4, '0')}`;
    lines.push(`    <material id="mat-${tag}" name="${escapeXml(object.name)}">`);
    lines.push(`      <instance_effect url="#effect-${tag}"/>`);
    lines.push('    </material>');
  });
  lines.push('  </library_materials>');

  lines.push('  <library_geometries>');
  safe.objects.forEach((object, index) => {
    const tag = `obj-${String(index + 1).padStart(4, '0')}`;
    const mesh = buildLocalMesh(object.type, object.size, object.deform);
    const vertexCount = mesh.positions.length / 3;
    const triCount = mesh.indices.length / 3;
    const p = [];
    for (const vertexIndex of mesh.indices) p.push(`${vertexIndex} ${vertexIndex}`);
    lines.push(`    <geometry id="geom-${tag}" name="${escapeXml(object.name)}">`);
    lines.push('      <mesh>');
    lines.push(`        <source id="geom-${tag}-positions">`);
    lines.push(`          <float_array id="geom-${tag}-positions-array" count="${mesh.positions.length}">${mesh.positions.map((v) => fmt(v, 4)).join(' ')}</float_array>`);
    lines.push('          <technique_common>');
    lines.push(`            <accessor source="#geom-${tag}-positions-array" count="${vertexCount}" stride="3">`);
    lines.push('              <param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/>');
    lines.push('            </accessor>');
    lines.push('          </technique_common>');
    lines.push('        </source>');
    lines.push(`        <source id="geom-${tag}-normals">`);
    lines.push(`          <float_array id="geom-${tag}-normals-array" count="${mesh.normals.length}">${mesh.normals.map((v) => fmt(v, 6)).join(' ')}</float_array>`);
    lines.push('          <technique_common>');
    lines.push(`            <accessor source="#geom-${tag}-normals-array" count="${vertexCount}" stride="3">`);
    lines.push('              <param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/>');
    lines.push('            </accessor>');
    lines.push('          </technique_common>');
    lines.push('        </source>');
    lines.push(`        <vertices id="geom-${tag}-vertices">`);
    lines.push(`          <input semantic="POSITION" source="#geom-${tag}-positions"/>`);
    lines.push('        </vertices>');
    lines.push(`        <triangles material="surface" count="${triCount}">`);
    lines.push(`          <input semantic="VERTEX" source="#geom-${tag}-vertices" offset="0"/>`);
    lines.push(`          <input semantic="NORMAL" source="#geom-${tag}-normals" offset="1"/>`);
    lines.push(`          <p>${p.join(' ')}</p>`);
    lines.push('        </triangles>');
    lines.push('      </mesh>');
    lines.push('    </geometry>');
  });
  lines.push('  </library_geometries>');

  lines.push('  <library_visual_scenes>');
  lines.push('    <visual_scene id="Scene" name="Scene">');
  safe.objects.forEach((object, index) => {
    const tag = `obj-${String(index + 1).padStart(4, '0')}`;
    const r = rotationMatrix(object.rotation);
    const matrix = [
      r[0][0], r[0][1], r[0][2], object.position.x,
      r[1][0], r[1][1], r[1][2], object.position.y,
      r[2][0], r[2][1], r[2][2], object.position.z,
      0, 0, 0, 1
    ].map((v) => fmt(v, 8)).join(' ');
    lines.push(`      <node id="${tag}" name="${escapeXml(object.name)}" type="NODE">`);
    lines.push(`        <matrix sid="transform">${matrix}</matrix>`);
    lines.push(`        <instance_geometry url="#geom-${tag}">`);
    lines.push('          <bind_material>');
    lines.push('            <technique_common>');
    lines.push(`              <instance_material symbol="surface" target="#mat-${tag}"/>`);
    lines.push('            </technique_common>');
    lines.push('          </bind_material>');
    lines.push('        </instance_geometry>');
    lines.push('      </node>');
  });
  lines.push('    </visual_scene>');
  lines.push('  </library_visual_scenes>');
  lines.push('  <scene>');
  lines.push('    <instance_visual_scene url="#Scene"/>');
  lines.push('  </scene>');
  lines.push('</COLLADA>');
  return lines.join('\n') + '\n';
}
