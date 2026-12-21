/**
 * HJ.FORM SPATIAL STUDIO V1.2 — parametric sculpt meshes (pure, millimetres).
 *
 * Sculpt objects remain ordinary objects with a unique id, name and engineering
 * transform. This module only turns their dimensions + deform parameters into
 * real indexed triangle meshes. Pipeline: STRETCH → BEND → TWIST.
 * No Three.js dependency: the viewport, surface sampler and COLLADA exporter
 * all consume the same buffers.
 */

export const SCULPT_TYPES = Object.freeze(['sculpt-block', 'sculpt-cylinder', 'sculpt-sphere']);

export const SCULPT_DEFS = Object.freeze({
  'sculpt-block': { label: '雕塑体块', en: 'SCULPT BLOCK', size: { width: 4000, depth: 3000, height: 6000 }, color: '#B8C3C6' },
  'sculpt-cylinder': { label: '雕塑圆柱', en: 'SCULPT CYLINDER', size: { width: 3000, depth: 3000, height: 6000 }, color: '#E4E8E8' },
  'sculpt-sphere': { label: '球形雕塑体', en: 'SCULPT SPHERE', size: { width: 4600, depth: 4600, height: 4600 }, color: '#B8C3C6' }
});

export const DEFAULT_DEFORM = Object.freeze({
  stretch: Object.freeze({ x: 1, y: 1, z: 1 }),
  bend: Object.freeze({ axis: 'x', angle: 0 }),
  twist: Object.freeze({ angle: 0 })
});

export const DEFORM_LIMITS = Object.freeze({
  stretchMin: 0.1, stretchMax: 4, bendMin: -75, bendMax: 75, twistMin: -180, twistMax: 180,
  stretch: Object.freeze({ min: 0.1, max: 4 }),
  bend: Object.freeze({ min: -75, max: 75 }),
  twist: Object.freeze({ min: -180, max: 180 })
});

export function isSculptType(type) {
  return SCULPT_TYPES.includes(type);
}

const finite = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Strict-enough normalisation for documents; unknown fields are discarded. */
export function normalizeDeform(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const stretch = source.stretch && typeof source.stretch === 'object' ? source.stretch : {};
  const bend = source.bend && typeof source.bend === 'object' ? source.bend : {};
  const twist = source.twist && typeof source.twist === 'object' ? source.twist : {};
  const axis = bend.axis === 'y' ? 'y' : 'x';
  return {
    stretch: {
      x: round(clamp(finite(stretch.x, 1), DEFORM_LIMITS.stretchMin, DEFORM_LIMITS.stretchMax), 4),
      y: round(clamp(finite(stretch.y, 1), DEFORM_LIMITS.stretchMin, DEFORM_LIMITS.stretchMax), 4),
      z: round(clamp(finite(stretch.z, 1), DEFORM_LIMITS.stretchMin, DEFORM_LIMITS.stretchMax), 4)
    },
    bend: {
      axis,
      angle: round(clamp(finite(bend.angle, 0), DEFORM_LIMITS.bendMin, DEFORM_LIMITS.bendMax), 3)
    },
    twist: {
      angle: round(clamp(finite(twist.angle, 0), DEFORM_LIMITS.twistMin, DEFORM_LIMITS.twistMax), 3)
    }
  };
}

export function cloneDeform(raw) {
  return normalizeDeform(raw);
}

export function isDeformActive(raw) {
  const d = normalizeDeform(raw);
  return Math.abs(d.stretch.x - 1) > 0.0001 || Math.abs(d.stretch.y - 1) > 0.0001 || Math.abs(d.stretch.z - 1) > 0.0001 || Math.abs(d.bend.angle) > 0.0001 || Math.abs(d.twist.angle) > 0.0001;
}

function addTriangle(indices, a, b, c) {
  indices.push(a, b, c);
}

function addQuad(indices, a, b, c, d) {
  indices.push(a, b, c, a, c, d);
}

function pushVertex(positions, x, y, z) {
  positions.push(x, y, z);
  return positions.length / 3 - 1;
}

/** Subdivided box, each side kept as its own strip so flat faces stay crisp. */
function blockBase(w, d, h, segments) {
  const positions = [];
  const indices = [];
  const hw = w / 2, hd = d / 2, hh = h / 2;
  const sides = [
    [[hw, -hd], [hw, hd]],
    [[-hw, hd], [-hw, -hd]],
    [[hw, hd], [-hw, hd]],
    [[-hw, -hd], [hw, -hd]]
  ];
  for (const [from, to] of sides) {
    const start = positions.length / 3;
    for (let k = 0; k <= segments; k += 1) {
      const z = -hh + (k / segments) * h;
      pushVertex(positions, from[0], from[1], z);
      pushVertex(positions, to[0], to[1], z);
    }
    for (let k = 0; k < segments; k += 1) {
      const a = start + k * 2;
      addQuad(indices, a, a + 1, a + 3, a + 2);
    }
  }
  const topStart = positions.length / 3;
  [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([x, y]) => pushVertex(positions, x, y, hh));
  addQuad(indices, topStart, topStart + 1, topStart + 2, topStart + 3);
  const bottomStart = positions.length / 3;
  [[-hw, -hd], [-hw, hd], [hw, hd], [hw, -hd]].forEach(([x, y]) => pushVertex(positions, x, y, -hh));
  addQuad(indices, bottomStart, bottomStart + 1, bottomStart + 2, bottomStart + 3);
  return { positions, indices };
}

function cylinderBase(w, d, h, segments) {
  const positions = [];
  const indices = [];
  const rx = w / 2, ry = d / 2, hh = h / 2;
  const radial = 32, slices = 14;
  const start = positions.length / 3;
  for (let s = 0; s <= slices; s += 1) {
    const z = -hh + (s / slices) * h;
    for (let i = 0; i <= radial; i += 1) {
      const a = (i / radial) * Math.PI * 2;
      pushVertex(positions, Math.cos(a) * rx, Math.sin(a) * ry, z);
    }
  }
  for (let s = 0; s < slices; s += 1) {
    for (let i = 0; i < radial; i += 1) {
      const a = start + s * (radial + 1) + i;
      const b = a + radial + 1;
      addQuad(indices, a, a + 1, b + 1, b);
    }
  }
  const topStart = positions.length / 3;
  for (let i = 0; i < radial; i += 1) {
    const a = (i / radial) * Math.PI * 2;
    pushVertex(positions, Math.cos(a) * rx, Math.sin(a) * ry, hh);
  }
  for (let i = 1; i < radial - 1; i += 1) addTriangle(indices, topStart, topStart + i, topStart + i + 1);
  const bottomStart = positions.length / 3;
  for (let i = 0; i < radial; i += 1) {
    const a = (i / radial) * Math.PI * 2;
    pushVertex(positions, Math.cos(a) * rx, Math.sin(a) * ry, -hh);
  }
  for (let i = 1; i < radial - 1; i += 1) addTriangle(indices, bottomStart, bottomStart + i + 1, bottomStart + i);
  return { positions, indices };
}

function sphereBase(w, d, h) {
  const positions = [];
  const indices = [];
  const rx = w / 2, ry = d / 2, rz = h / 2;
  const radial = 32, bands = 18;
  for (let b = 1; b < bands; b += 1) {
    const lat = -Math.PI / 2 + (b / bands) * Math.PI;
    const cr = Math.cos(lat);
    for (let i = 0; i <= radial; i += 1) {
      const lon = (i / radial) * Math.PI * 2;
      pushVertex(positions, Math.cos(lon) * cr * rx, Math.sin(lon) * cr * ry, Math.sin(lat) * rz);
    }
  }
  for (let band = 0; band < bands - 2; band += 1) {
    for (let i = 0; i < radial; i += 1) {
      const a = band * (radial + 1) + i;
      const b = a + radial + 1;
      addQuad(indices, a, a + 1, b + 1, b);
    }
  }
  const bottom = pushVertex(positions, 0, 0, -rz);
  const bottomRing = 0;
  for (let i = 0; i < radial; i += 1) addTriangle(indices, bottom, bottomRing + i + 1, bottomRing + i);
  const top = pushVertex(positions, 0, 0, rz);
  const topRing = (bands - 2) * (radial + 1);
  for (let i = 0; i < radial; i += 1) addTriangle(indices, top, topRing + i, topRing + i + 1);
  return { positions, indices };
}

function recomputeNormals(positions, indices) {
  const normals = new Float64Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    for (const k of [a, b, c]) { normals[k] += nx; normals[k + 1] += ny; normals[k + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len; normals[i + 1] /= len; normals[i + 2] /= len;
  }
  return Array.from(normals);
}

function computeBounds(positions) {
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ }, center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 }, size: { width: maxX - minX, depth: maxY - minY, height: maxZ - minZ } };
}

/** Returns unscaled deformation buffers centred on their actual bounding box. */
export function buildSculptBuffers(type, size, rawDeform) {
  if (!isSculptType(type)) throw new Error('未知的雕塑类型');
  const w = Math.max(1, finite(size && size.width, 1000));
  const d = Math.max(1, finite(size && size.depth, 1000));
  const h = Math.max(1, finite(size && size.height, 1000));
  const deform = normalizeDeform(rawDeform);
  const base = type === 'sculpt-sphere' ? sphereBase(w, d, h) : type === 'sculpt-cylinder' ? cylinderBase(w, d, h) : blockBase(w, d, h, 12);
  const s = deform.stretch;
  const stretchH = h * s.z;
  const theta = deform.bend.angle * Math.PI / 180;
  const radius = Math.abs(theta) > 1e-6 ? stretchH / theta : 0;
  const bendAxis = deform.bend.axis;
  const twist = deform.twist.angle * Math.PI / 180;
  const positions = new Float64Array(base.positions.length);
  for (let i = 0; i < base.positions.length; i += 3) {
    let x = base.positions[i] * s.x;
    let y = base.positions[i + 1] * s.y;
    let z = base.positions[i + 2] * s.z;
    const t = clamp((z + stretchH / 2) / stretchH, 0, 1);
    if (Math.abs(theta) > 1e-6) {
      const phi = theta * t;
      const cx = radius * (1 - Math.cos(phi));
      const cz = radius * Math.sin(phi) - stretchH / 2;
      if (bendAxis === 'x') {
        const ox = x;
        x = cx + ox * Math.cos(phi);
        z = cz - ox * Math.sin(phi);
      } else {
        const oy = y;
        y = cx + oy * Math.cos(phi);
        z = cz - oy * Math.sin(phi);
      }
    }
    if (Math.abs(twist) > 1e-6) {
      const a = twist * t;
      const c = Math.cos(a), sn = Math.sin(a);
      const nx = x * c - y * sn;
      const ny = x * sn + y * c;
      x = nx; y = ny;
    }
    positions[i] = x; positions[i + 1] = y; positions[i + 2] = z;
  }
  const rawBounds = computeBounds(positions);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= rawBounds.center.x; positions[i + 1] -= rawBounds.center.y; positions[i + 2] -= rawBounds.center.z;
  }
  const bounds = {
    min: { x: rawBounds.min.x - rawBounds.center.x, y: rawBounds.min.y - rawBounds.center.y, z: rawBounds.min.z - rawBounds.center.z },
    max: { x: rawBounds.max.x - rawBounds.center.x, y: rawBounds.max.y - rawBounds.center.y, z: rawBounds.max.z - rawBounds.center.z },
    center: { x: 0, y: 0, z: 0 },
    size: rawBounds.size
  };
  const normals = recomputeNormals(positions, base.indices);
  return { positions: Array.from(positions), normals, indices: base.indices.slice(), bounds, deform, type, size: { width: w, depth: d, height: h } };
}

export function sculptBounds(type, size, deform) {
  return buildSculptBuffers(type, size, deform).bounds;
}

/** Solve stretch.z so the actual deformed Z extent equals targetHeight. */
export function solveSculptHeight(type, size, deform, targetHeight) {
  const next = normalizeDeform(deform);
  const wanted = clamp(finite(targetHeight, size.height), 100, 200000);
  const measure = (z) => buildSculptBuffers(type, size, { ...next, stretch: { ...next.stretch, z } }).bounds.size.height;
  // With a fixed bend angle the Z extent is not proportional to stretch.z,
  // so ratio iteration converges slowly. Bisection is monotone and bounded.
  let low = DEFORM_LIMITS.stretchMin;
  let high = DEFORM_LIMITS.stretchMax;
  if (wanted <= measure(low)) {
    next.stretch.z = low;
    return next;
  }
  if (wanted >= measure(high)) {
    next.stretch.z = high;
    return next;
  }
  for (let pass = 0; pass < 30; pass += 1) {
    const mid = (low + high) / 2;
    if (measure(mid) < wanted) low = mid;
    else high = mid;
  }
  next.stretch.z = round(clamp((low + high) / 2, low, high), 4);
  return next;
}

/** Base-plane elevation delta after deformation changes, in engineering mm.
 *  Sculpt meshes stay centred on their bounding box in XY, so only Z shifts. */
export function deformationAnchorDelta(type, size, previous, next, nextSize = size) {
  const a = buildSculptBuffers(type, size, previous).bounds;
  const b = buildSculptBuffers(type, nextSize, next).bounds;
  return { x: a.center.x - b.center.x, y: a.center.y - b.center.y, z: a.min.z - b.min.z };
}
