/**
 * HJ.FORM · SPATIAL STUDIO V1.2 — architectural + sculpt particle sampling (pure).
 *
 * Particles are a display layer only. Sampling uses the same local triangle
 * mesh as the solid geometry and COLLADA exporter: area-weighted surface
 * points plus sharp-edge points, so footprints and silhouettes survive.
 * Coordinates returned here are local engineering millimetres (Z-up).
 */

import { buildLocalMesh } from './spatial-model.js';
import { isSculptType } from './spatial-sculpt.js';

export const PARTICLE_DEFAULTS = Object.freeze({
  density: 84,       // surface points per m²
  minSurface: 240,
  maxSurface: 5200,
  maxEdges: 1800,
  minSpacingMm: 55
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function length3(v) {
  return Math.hypot(v[0], v[1], v[2]);
}

function normalize3(v) {
  const len = length3(v);
  return len > 1e-9 ? [v[0] / len, v[1] / len, v[2] / len] : [1, 0, 0];
}

/**
 * Sample one editable object. The result contains Float32Arrays that can be
 * uploaded directly as Three.js attributes after the S:R mapping.
 *
 * @param {{type: string, size: {width:number, depth:number, height:number}, id?: string}} object
 * @param {{density?:number, maxSurface?:number, maxEdges?:number, minSpacingMm?:number}} options
 */
export function sampleParticleCloud(object, options = {}) {
  const sculpt = isSculptType(object.type);
  const config = { ...PARTICLE_DEFAULTS, ...(sculpt ? { minSurface: 1100, maxSurface: 6400, maxEdges: 3000 } : {}), ...options };
  const mesh = buildLocalMesh(object.type, object.size, object.deform);
  const pos = mesh.positions;
  const idx = mesh.indices;
  const triangleCount = Math.floor(idx.length / 3);
  const tris = [];
  const normals = [];
  const edgeMap = new Map();
  let totalArea = 0;

  for (let t = 0; t < triangleCount; t += 1) {
    const ia = idx[t * 3], ib = idx[t * 3 + 1], ic = idx[t * 3 + 2];
    const a = [pos[ia * 3], pos[ia * 3 + 1], pos[ia * 3 + 2]];
    const b = [pos[ib * 3], pos[ib * 3 + 1], pos[ib * 3 + 2]];
    const c = [pos[ic * 3], pos[ic * 3 + 1], pos[ic * 3 + 2]];
    const ab = sub(b, a), ac = sub(c, a);
    const n = normalize3(cross(ab, ac));
    const area = 0.5 * length3(cross(ab, ac));
    tris.push({ a, b, c, n, area });
    normals.push(n);
    totalArea += area;
    for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]]) {
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      let edge = edgeMap.get(key);
      if (!edge) {
        edge = { a: u, b: v, faces: [] };
        edgeMap.set(key, edge);
      }
      edge.faces.push(t);
    }
  }

  const surfaceCount = clamp(Math.round((totalArea / 1e6) * config.density), config.minSurface, config.maxSurface);
  const vertices = [];
  const directions = [];
  const phases = [];
  const random = mulberry32(hashString(`${object.type}|${object.size.width}|${object.size.depth}|${object.size.height}|${sculpt ? JSON.stringify(object.deform || {}) : ''}`));

  // Area-weighted barycentric samples on every real triangle (cylinder caps included).
  const prefix = [];
  let running = 0;
  for (const tri of tris) {
    running += tri.area;
    prefix.push(running);
  }
  for (let i = 0; i < surfaceCount && tris.length; i += 1) {
    const target = random() * totalArea;
    let lo = 0, hi = prefix.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (prefix[mid] >= target) hi = mid; else lo = mid + 1;
    }
    const triIndex = lo;
    const tri = tris[triIndex];
    const r1 = Math.sqrt(random());
    const r2 = random();
    const w0 = 1 - r1, w1 = r1 * (1 - r2), w2 = r1 * r2;
    const x = tri.a[0] * w0 + tri.b[0] * w1 + tri.c[0] * w2;
    const y = tri.a[1] * w0 + tri.b[1] * w1 + tri.c[1] * w2;
    const z = tri.a[2] * w0 + tri.b[2] * w1 + tri.c[2] * w2;
    const tangent = normalize3(sub(tri.c, tri.a));
    // Constrain the flow strictly to the surface plane and fan directions out.
    const dir = tri.n[2] > 0.9 || tri.n[2] < -0.9
      ? normalize3([tri.c[1] - tri.a[1], tri.a[0] - tri.c[0], 0])
      : tangent;
    const lift = tri.n[0] * 5 + tri.n[1] * 5 + tri.n[2] * 5;
    vertices.push(x + lift, y + lift, z + lift);
    directions.push(dir[0], dir[1], dir[2]);
    phases.push(random() * Math.PI * 2);
  }

  // Sharp edges only: skip triangle diagonals and the shallow cylinder seams.
  const COS_SHARP = Math.cos(10 * Math.PI / 180);
  const edgeBuffer = [];
  for (const edge of edgeMap.values()) {
    const firstNormal = normals[edge.faces[0]];
    let sharp = edge.faces.length < 2;
    for (let i = 1; i < edge.faces.length && !sharp; i += 1) {
      const n2 = normals[edge.faces[i]];
      const dot = firstNormal[0] * n2[0] + firstNormal[1] * n2[1] + firstNormal[2] * n2[2];
      if (dot < COS_SHARP) sharp = true;
    }
    if (!sharp) continue;
    const a = [pos[edge.a * 3], pos[edge.a * 3 + 1], pos[edge.a * 3 + 2]];
    const b = [pos[edge.b * 3], pos[edge.b * 3 + 1], pos[edge.b * 3 + 2]];
    const delta = sub(b, a);
    const len = length3(delta);
    if (len < 1e-6) continue;
    const segments = clamp(Math.ceil(len / Math.max(12, config.minSpacingMm || 55)), 2, 58);
    edgeBuffer.push({ a, delta, dir: normalize3(delta), segments, len });
  }
  edgeBuffer.sort((left, right) => right.len - left.len);
  let edgeBudget = config.maxEdges;
  for (const edge of edgeBuffer) {
    if (edgeBudget <= 0) break;
    const take = Math.min(edge.segments, edgeBudget);
    for (let i = 0; i < take; i += 1) {
      const t = take > 1 ? (i + 0.5) / take : 0.5;
      vertices.push(edge.a[0] + edge.delta[0] * t, edge.a[1] + edge.delta[1] * t, edge.a[2] + edge.delta[2] * t);
      directions.push(edge.dir[0], edge.dir[1], edge.dir[2]);
      phases.push(random() * Math.PI * 2);
    }
    edgeBudget -= take;
  }

  const count = phases.length;
  const drift = sculpt
    ? clamp(Math.max(object.size.width, object.size.depth, object.size.height) * 0.0028, 6, 16)
    : clamp(Math.max(object.size.width, object.size.depth, object.size.height) * 0.0065, 14, 62);
  return {
    positions: new Float32Array(vertices),
    directions: new Float32Array(directions),
    phases: new Float32Array(phases),
    count,
    drift,
    surfaceCount,
    triangleCount,
    totalArea
  };
}
