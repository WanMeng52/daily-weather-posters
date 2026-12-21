/* HJ.FORM × Innerscene — TIMBER PAVILION particle adapter.
 * Geometry comes from the CC0 IFC sample converted by
 * scripts/build/convert_timber_pavilion.py. Points are sampled on each real
 * body's twelve edges and six faces; this file only maps that geometry into
 * the existing PAVILION point shader contract (part / explode / seed / size).
 */
import { TIMBER_PAVILION } from './timber-pavilion-data.js?v=8500';

export const TIMBER_PARTS = Object.freeze(TIMBER_PAVILION.groups.map((g, index) => Object.freeze({
  id: g.id,
  label: g.label,
  labelEn: g.labelEn,
  color: g.color,
  hint: ['CC0 IFC 屋面', '十根独立木柱', '两道边梁', '九根跨越椽条', '独立平台板', '三步踏步与后侧栏板'][index] || ''
})));

export const TIMBER_META = Object.freeze({
  ...TIMBER_PAVILION.source,
  objects: TIMBER_PAVILION.objects,
  engineeringSize: '8600 × 5800 × 4420 mm',
  note: '第三方公开样本 · Innerscene 原创 / CC0 · 本页仅作粒子转换与交互展示，非 HJ.FORM 原创模型'
});

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EDGE_AXES = [[0, 1], [0, 2], [1, 2]];
/* Roof edges, timber posts, edge beams and the plinth carry the pavilion's
   outline. Rafters are numerous and long, so the raw length law over-sampled
   them and starved the roof. These weights only redistribute display samples. */
const GROUP_SAMPLE_WEIGHT = [2.0, 1.12, 1.55, 0.64, 1.14, 1.28];
const GROUP_EDGE_SHARE = [0.82, 0.72, 0.76, 0.80, 0.74, 0.72];

function makeBody(part) {
  const [x0, y0, z0] = part.min;
  const [x1, y1, z1] = part.max;
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const corners = [];
  for (const bit of [0, 4, 6, 2, 1, 5, 7, 3]) {
    corners.push([bit & 1 ? x1 : x0, bit & 2 ? y1 : y0, bit & 4 ? z1 : z0]);
  }
  const edges = [];
  let edgeTotal = 0;
  for (const [u, v] of [[0, 4], [4, 6], [6, 2], [2, 0], [1, 5], [5, 7], [7, 3], [3, 1], [0, 1], [2, 3], [4, 5], [6, 7]]) {
    const a = corners[u], b = corners[v];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    edges.push({ a, b, length, end: edgeTotal + length });
    edgeTotal += length;
  }
  const areaY = dx * dz, areaX = dy * dz, areaZ = dx * dy;
  const faceArea = 2 * (areaY + areaX + areaZ);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const group = part.group;
  let explode;
  if (group === 0) explode = [0, 0.74, 0];
  else if (group === 1) explode = [(cx >= 0 ? 1 : -1) * 0.27, -0.12, (cz >= 0 ? 1 : -1) * 0.23];
  else if (group === 2) explode = [0, 0.24, (cz >= 0 ? 1 : -1) * 0.38];
  else if (group === 3) explode = [(cx >= 0 ? 1 : -1) * 0.24, 0.40, 0];
  else if (group === 4) explode = [0, -0.26, 0];
  else explode = part.name.startsWith('Rail') ? [0, 0.18, -0.50] : [0, -0.38, 0.56];
  return {
    part, corners, edges, edgeTotal, dx, dy, dz, x0, y0, z0, x1, y1, z1,
    areas: [areaY, areaY, areaX, areaX, areaZ, areaZ],
    faceTotal: faceArea, explode,
    weight: (edgeTotal * 1.55 + faceArea * 1.0 + 0.28) * (GROUP_SAMPLE_WEIGHT[group] || 1)
  };
}

function sampleBody(body, rand, edgeShare) {
  if (rand() < edgeShare) {
    const pick = rand() * body.edgeTotal;
    let edge = body.edges[body.edges.length - 1];
    for (const item of body.edges) { if (pick <= item.end) { edge = item; break; } }
    const t = rand();
    return {
      x: edge.a[0] + (edge.b[0] - edge.a[0]) * t,
      y: edge.a[1] + (edge.b[1] - edge.a[1]) * t,
      z: edge.a[2] + (edge.b[2] - edge.a[2]) * t,
      edge: true
    };
  }
  let pick = rand() * body.faceTotal;
  let face = 5;
  for (let i = 0; i < body.areas.length; i += 1) {
    if (pick <= body.areas[i]) { face = i; break; }
    pick -= body.areas[i];
  }
  const u = rand(), v = rand();
  if (face < 2) return { x: face === 0 ? body.x0 : body.x1, y: body.y0 + body.dy * u, z: body.z0 + body.dz * v, edge: false };
  if (face < 4) return { x: body.x0 + body.dx * u, y: face === 2 ? body.y0 : body.y1, z: body.z0 + body.dz * v, edge: false };
  return { x: body.x0 + body.dx * u, y: body.y0 + body.dy * v, z: face === 4 ? body.z0 : body.z1, edge: false };
}

let cachedBodies = null;
function bodies() {
  if (!cachedBodies) cachedBodies = TIMBER_PAVILION.parts.map(makeBody);
  return cachedBodies;
}

export function sampleTimberPavilionParticles(count) {
  const n = Math.max(1, Math.round(Number(count) || 80000));
  const rand = mulberry32(0x54494d42);
  const position = new Float32Array(n * 3);
  const aPart = new Float32Array(n);
  const aExplode = new Float32Array(n * 3);
  const aSeed = new Float32Array(n);
  const aSize = new Float32Array(n);
  const list = bodies();
  let total = 0;
  for (const body of list) total += body.weight;
  // Put a floor under every body so thin rafters never disappear at low tiers.
  const floor = Math.min(1.6, total / (list.length * 8));
  let adjusted = 0;
  for (const body of list) { body.share = body.weight + floor; adjusted += body.share; }
  const thresholds = [];
  let acc = 0;
  for (const body of list) { acc += body.share / adjusted; thresholds.push(acc); }
  for (let i = 0; i < n; i += 1) {
    const pick = rand();
    let b = 0;
    while (b < thresholds.length - 1 && pick > thresholds[b]) b += 1;
    const body = list[b];
    const p = sampleBody(body, rand, GROUP_EDGE_SHARE[body.part.group] ?? 0.70);
    const j = i * 3;
    const grain = p.edge ? 0.0035 : 0.002;
    position[j] = p.x + (rand() - 0.5) * grain;
    position[j + 1] = p.y + (rand() - 0.5) * grain;
    position[j + 2] = p.z + (rand() - 0.5) * grain;
    aPart[i] = body.part.group;
    aExplode[j] = body.explode[0];
    aExplode[j + 1] = body.explode[1];
    aExplode[j + 2] = body.explode[2];
    aSeed[i] = rand();
    aSize[i] = (p.edge ? 1.03 : 0.72) * (0.84 + rand() * 0.28);
  }
  return { count: n, position, aPart, aExplode, aSeed, aSize };
}
