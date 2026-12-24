/* HJ.FORM — AURORA NOËL v2 (v=9016) / 2026 Christmas studio layer.
   ------------------------------------------------------------------------
   This module is renderer-agnostic: the caller passes THREE, the scene and
   the renderer. Everything else — procedural gift wrapping, faceted glass,
   satin ribbons, brass bells, snow crystals, warm / ice fairy lights, the
   brushed-metal crown star, snow and a tiny self-contained HDRI studio — is
   generated locally. No models, textures, fonts, CDN calls or paid assets.

   Coordinates share the particle tree's stage (BASE_Y .55, height 4.08,
   radius 1.40). Ornament hooks are sampled from the same analytic boughs
   (christmasHangingAnchors) that drive the new needle field. The three
   raycast gifts are the original CHRISTMAS_GIFTS[0..2] so the existing
   blessing text / chime wiring continues to work unchanged. */

import {
  CHRISTMAS_GIFTS,
  christmasHangingAnchors,
  christmasTreeProfile,
  normalizeChristmasMode,
  OPENING,
  placeChristmasGift
} from './christmas.js?v=9016';
import { groundHeight } from './christmas-world.js?v=9016';

const TAU = Math.PI * 2;
const NOEL_BASE_Y = 0.55;
const NOEL_TREE_H = 4.08;
const NOEL_RADIUS = 1.40;
const DECOR_AT = OPENING.decorStart;
const GROW_AT = OPENING.growStart;
const GROW_SPAN = OPENING.growEnd - OPENING.growStart;
const Y_AXIS = { x: 0, y: 1, z: 0 };
const Z_AXIS = { x: 0, y: 0, z: 1 };

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function smooth(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
function hash01(value) {
  const s = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
function rand32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trs(THREE, px, py, pz, rx, ry, rz, sx, sy, sz) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ')),
    new THREE.Vector3(sx, sy, sz)
  );
  return m;
}

/* The vendored BufferGeometryUtils imports an unversioned three module, which
   would instantiate a second copy at runtime. Merge only the attributes this
   module needs locally instead; all inputs are tiny (< 3k vertices). */
function mergeSimple(THREE, entries) {
  const prepared = [];
  let total = 0;
  for (const entry of entries) {
    const source = entry.geometry || entry;
    const matrix = entry.geometry ? entry.matrix : null;
    const g = source.index ? source.toNonIndexed() : source.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    prepared.push(g);
    total += g.getAttribute('position').count;
  }
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let cursor = 0;
  for (const g of prepared) {
    const gp = g.getAttribute('position');
    const gn = g.getAttribute('normal');
    const gu = g.getAttribute('uv');
    for (let i = 0; i < gp.count; i += 1) {
      const k = (cursor + i) * 3;
      pos[k] = gp.getX(i); pos[k + 1] = gp.getY(i); pos[k + 2] = gp.getZ(i);
      nor[k] = gn.getX(i); nor[k + 1] = gn.getY(i); nor[k + 2] = gn.getZ(i);
      const u = (cursor + i) * 2;
      if (gu) { uv[u] = gu.getX(i); uv[u + 1] = gu.getY(i); }
    }
    cursor += gp.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

function mergeAndDispose(THREE, entries) {
  const merged = mergeSimple(THREE, entries);
  for (const entry of entries) {
    const g = entry.geometry || entry;
    if (g && typeof g.dispose === 'function') g.dispose();
  }
  return merged;
}

/* A smooth, genuinely rounded unit cube. Normals come from the same rounded
   hull so the six original faces blend without seams under PBR lighting. */
function makeRoundedBoxGeometry(THREE, radius = 0.105, segments = 6) {
  const geo = new THREE.BoxGeometry(1, 1, 1, segments, segments, segments);
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const v = new THREE.Vector3();
  const q = new THREE.Vector3();
  const n = new THREE.Vector3();
  const core = 0.5 - radius;
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    q.set(clamp(v.x, -core, core), clamp(v.y, -core, core), clamp(v.z, -core, core));
    n.copy(v).sub(q);
    if (n.lengthSq() > 1e-12) n.normalize(); else n.set(0, 1, 0);
    pos.setXYZ(i, q.x + n.x * radius, q.y + n.y * radius, q.z + n.z * radius);
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  pos.needsUpdate = true; nor.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function makeGlowTexture(THREE, textures) {
  if (typeof document === 'undefined') return null;
  try {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.14, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.34, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    textures.push(tex);
    return tex;
  } catch (err) { return null; }
}

function makeSnowTexture(THREE, textures) {
  if (typeof document === 'undefined') return null;
  try {
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.translate(size / 2, size / 2);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.44);
    halo.addColorStop(0, 'rgba(255,255,255,0.90)');
    halo.addColorStop(0.20, 'rgba(235,246,255,0.46)');
    halo.addColorStop(0.55, 'rgba(225,240,255,0.10)');
    halo.addColorStop(1, 'rgba(225,240,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, size * 0.44, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 6; k += 1) {
      ctx.save(); ctx.rotate(k * Math.PI / 3);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -27);
      ctx.moveTo(0, -12); ctx.lineTo(-6, -18);
      ctx.moveTo(0, -12); ctx.lineTo(6, -18);
      ctx.stroke(); ctx.restore();
    }
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    textures.push(tex);
    return tex;
  } catch (err) { return null; }
}

function makeSparkleTexture(THREE, textures) {
  if (typeof document === 'undefined') return null;
  try {
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.translate(size / 2, size / 2);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.48);
    halo.addColorStop(0, 'rgba(255,252,236,0.95)');
    halo.addColorStop(0.16, 'rgba(255,236,190,0.50)');
    halo.addColorStop(0.48, 'rgba(255,220,155,0.10)');
    halo.addColorStop(1, 'rgba(255,220,155,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, size * 0.48, 0, TAU); ctx.fill();
    for (let k = 0; k < 2; k += 1) {
      const arm = k === 0 ? 44 : 25;
      const beam = k === 0 ? 3.1 : 1.8;
      ctx.save(); ctx.rotate(k * Math.PI / 4);
      const g = ctx.createLinearGradient(-arm, 0, arm, 0);
      g.addColorStop(0, 'rgba(255,240,205,0)');
      g.addColorStop(0.5, 'rgba(255,252,240,0.98)');
      g.addColorStop(1, 'rgba(255,240,205,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-arm, 0); ctx.lineTo(0, -beam);
      ctx.lineTo(arm, 0); ctx.lineTo(0, beam); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 7);
    core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    textures.push(tex);
    return tex;
  } catch (err) { return null; }
}

/* Wide, thin two-vertex ribbons are much cheaper than fat tubes, and give
   the orbiting light threads a soft, continuous additive bloom. */
function makeOrbitRibbonGeometry(THREE, a, b, width, segments) {
  const verts = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const ang = t * TAU;
    const cx = Math.cos(ang) * a, cy = Math.sin(ang) * b;
    const nx = Math.cos(ang) * b, ny = Math.sin(ang) * a;
    const nl = Math.hypot(nx, ny) || 1;
    const dx = nx / nl * width * 0.5, dy = ny / nl * width * 0.5;
    const o = i * 6;
    verts[o] = cx - dx; verts[o + 1] = cy - dy; verts[o + 2] = 0;
    verts[o + 3] = cx + dx; verts[o + 4] = cy + dy; verts[o + 5] = 0;
    const u = i * 4;
    uvs[u] = t; uvs[u + 1] = 0; uvs[u + 2] = t; uvs[u + 3] = 1;
    if (i < segments) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/* Real six-armed ice crystal: three crossed prisms with feathery twigs, built
   once and reused as a single InstancedMesh buffer. */
function makeIceCrystalGeometry(THREE) {
  const parts = [];
  const bar = () => new THREE.BoxGeometry(1, 1, 1);
  for (let k = 0; k < 3; k += 1) {
    parts.push({ geometry: bar(), matrix: trs(THREE, 0, 0, 0, 0, 0, k * Math.PI / 3, 0.070, 1.0, 0.070) });
  }
  for (let k = 0; k < 6; k += 1) {
    const ang = k * Math.PI / 3;
    for (let j = 0; j < 2; j += 1) {
      const radial = j === 0 ? 0.30 : 0.47;
      const len = j === 0 ? 0.24 : 0.16;
      for (let side = -1; side <= 1; side += 2) {
        const twAng = ang + side * Math.PI / 3;
        const px = Math.cos(ang) * radial + Math.cos(twAng) * len * 0.42;
        const py = Math.sin(ang) * radial + Math.sin(twAng) * len * 0.42;
        parts.push({
          geometry: bar(),
          matrix: trs(THREE, px, py, 0, 0, 0, twAng - Math.PI / 2, 0.042, len, 0.048)
        });
      }
    }
  }
  parts.push({ geometry: new THREE.BoxGeometry(0.16, 0.16, 0.16), matrix: trs(THREE, 0, 0, 0, 0.78, 0.62, 0, 1, 1, 1) });
  return mergeAndDispose(THREE, parts);
}

const WISH_CARD_FALLBACK = [
  '愿每一束星光，都落在心愿上。',
  '平安喜乐，万事顺意。',
  'May every light find its wish.',
  'Merry Christmas · 2026',
  '愿冬日的灯火温暖归途。',
  'A little magic, a lot of memories.'
];
const WISH_CARD_ART = [
  ['#0c233d', '#1b4c62', '#ffd583', '#83d9df'],
  ['#35203a', '#763447', '#ffdca1', '#ff9c9d'],
  ['#0c2f2a', '#18564c', '#ffe09a', '#91e5c0'],
  ['#181d44', '#3a3e78', '#ffdcae', '#c6b7ff'],
  ['#3d201d', '#814a33', '#ffe4a3', '#ffb27f'],
  ['#10273a', '#375872', '#fff0ca', '#a7dcff']
];

function roundRectCanvas(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function paintWishCard(canvas, slot, wish) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const art = WISH_CARD_ART[slot % WISH_CARD_ART.length];
  const text = wish && wish.text ? String(wish.text) : WISH_CARD_FALLBACK[slot % WISH_CARD_FALLBACK.length];
  const nick = wish && wish.nick ? String(wish.nick) : (wish && wish.text ? 'WISH' : 'HJ.FORM');
  /* Warm paper frame with a hairline gold edge. */
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 5;
  roundRectCanvas(ctx, 7, 7, W - 14, H - 14, 18);
  ctx.fillStyle = '#f5ecd9'; ctx.fill();
  ctx.restore();
  roundRectCanvas(ctx, 7, 7, W - 14, H - 14, 18);
  ctx.strokeStyle = 'rgba(217,171,95,0.86)'; ctx.lineWidth = 2.4; ctx.stroke();
  /* Procedural "memory photo": aurora washes, stars, pine silhouettes. */
  const px = 21, py = 21, pw = W - 42, ph = Math.round(H * 0.62);
  ctx.save();
  roundRectCanvas(ctx, px, py, pw, ph, 9); ctx.clip();
  if (wish && wish.image) {
    /* Local memory photo: cover-crop without distortion, then add a light vignette. */
    const img = wish.image;
    const iw = img.naturalWidth || img.videoWidth || img.width || 1;
    const ih = img.naturalHeight || img.videoHeight || img.height || 1;
    const targetRatio = pw / ph;
    let sw = iw, sh = ih, sx = 0, sy = 0;
    if (iw / ih > targetRatio) { sw = ih * targetRatio; sx = (iw - sw) * 0.5; }
    else { sh = iw / targetRatio; sy = (ih - sh) * 0.42; }
    ctx.fillStyle = '#091422'; ctx.fillRect(px, py, pw, ph);
    try { ctx.drawImage(img, sx, sy, sw, sh, px, py, pw, ph); } catch (_) { /* keep deep-blue fallback */ }
    const shade = ctx.createLinearGradient(0, py + ph * 0.52, 0, py + ph);
    shade.addColorStop(0, 'rgba(6,14,26,0)'); shade.addColorStop(1, 'rgba(6,14,26,0.56)');
    ctx.fillStyle = shade; ctx.fillRect(px, py, pw, ph);
  } else {
  const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
  grad.addColorStop(0, art[0]); grad.addColorStop(1, art[1]);
  ctx.fillStyle = grad; ctx.fillRect(px, py, pw, ph);
  const glow = ctx.createRadialGradient(px + pw * 0.68, py + ph * 0.33, 2, px + pw * 0.68, py + ph * 0.33, pw * 0.50);
  glow.addColorStop(0, art[2] + '88'); glow.addColorStop(0.45, art[2] + '22'); glow.addColorStop(1, art[2] + '00');
  ctx.fillStyle = glow; ctx.fillRect(px, py, pw, ph);
  /* Silk aurora ribbons. */
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k += 1) {
    ctx.beginPath();
    const yy = py + ph * (0.30 + k * 0.11);
    ctx.moveTo(px - 10, yy + 18);
    ctx.bezierCurveTo(px + pw * 0.26, yy - 30 - k * 6, px + pw * 0.61, yy + 36 + k * 3, px + pw + 12, yy - 12);
    ctx.strokeStyle = (k === 1 ? art[2] : art[3]) + (k === 1 ? '46' : '3a');
    ctx.lineWidth = 16 - k * 3; ctx.stroke();
  }
  for (let k = 0; k < 16; k += 1) {
    const sx = px + (0.06 + 0.88 * hash01(slot * 19.3 + k * 3.11)) * pw;
    const sy = py + (0.08 + 0.54 * hash01(slot * 7.9 + k * 5.23)) * ph;
    const sr = 0.5 + hash01(slot + k * 1.7) * 1.25;
    ctx.fillStyle = 'rgba(255,247,220,' + (0.35 + 0.45 * hash01(k + slot * 2.3)).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
  }
  /* Six-point ice star. */
  const starX = px + pw * 0.72, starY = py + ph * 0.30;
  ctx.save(); ctx.translate(starX, starY); ctx.strokeStyle = '#fff5d0'; ctx.shadowColor = art[2]; ctx.shadowBlur = 10; ctx.lineWidth = 1.8;
  for (let k = 0; k < 3; k += 1) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(0, 19); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, -11); ctx.moveTo(0, -6); ctx.lineTo(-5, -11); ctx.stroke();
  }
  ctx.restore();
  /* Snow ridges + little pines at the bottom of the "photo". */
  ctx.fillStyle = 'rgba(5,15,28,0.46)';
  ctx.beginPath(); ctx.moveTo(px, py + ph);
  ctx.quadraticCurveTo(px + pw * 0.28, py + ph * 0.76, px + pw * 0.58, py + ph * 0.92);
  ctx.quadraticCurveTo(px + pw * 0.82, py + ph * 0.78, px + pw, py + ph * 0.84);
  ctx.lineTo(px + pw, py + ph); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(4,12,24,0.68)';
  for (let k = 0; k < 7; k += 1) {
    const bx = px + pw * (0.08 + k * 0.13) + (hash01(slot + k * 4.1) - 0.5) * 8;
    const base = py + ph + 2;
    const h = 18 + hash01(k + slot * 2.7) * 20;
    ctx.beginPath(); ctx.moveTo(bx, base - h); ctx.lineTo(bx + h * 0.32, base); ctx.lineTo(bx - h * 0.32, base); ctx.closePath(); ctx.fill();
  }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,238,200,0.42)'; ctx.lineWidth = 1.2;
  roundRectCanvas(ctx, px, py, pw, ph, 9); ctx.stroke();
  /* Nickname pill on the image. */
  ctx.font = "600 13px 'Segoe UI', 'Microsoft YaHei', sans-serif";
  const nickText = Array.from(nick).slice(0, 14).join('').toUpperCase() || 'WISH';
  const nw = Math.min(pw - 22, Math.max(46, ctx.measureText(nickText).width + 20));
  roundRectCanvas(ctx, px + 10, py + ph - 32, nw, 23, 11);
  ctx.fillStyle = 'rgba(7,15,26,0.58)'; ctx.fill();
  ctx.fillStyle = art[2]; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(nickText, px + 20, py + ph - 20);
  /* Two-line caption from the local wish text (summary only). */
  ctx.fillStyle = '#2a2118'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const cjk = /[\u3400-\u9fff]/.test(text);
  ctx.font = cjk ? "600 19px 'Microsoft YaHei', 'PingFang SC', sans-serif" : "600 19px Georgia, 'Times New Roman', serif";
  const summary = Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, 48).join('');
  const maxW = W - 52, lines = [];
  let line = '';
  for (const ch of summary) {
    if (ctx.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; if (lines.length === 2) break; } else line += ch;
  }
  if (lines.length < 2 && line) lines.push(line);
  let remaining = summary.length > lines.join('').length;
  if (lines.length === 2 && remaining) lines[1] = lines[1].slice(0, Math.max(0, lines[1].length - 1)).trimEnd() + '…';
  for (let k = 0; k < lines.length; k += 1) ctx.fillText(lines[k], 25, H - 88 + k * 25);
  ctx.strokeStyle = 'rgba(154,110,58,0.48)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(25, H - 39); ctx.lineTo(W - 25, H - 39); ctx.stroke();
  ctx.font = "600 10px Georgia, 'Times New Roman', serif"; ctx.fillStyle = '#87673e'; ctx.textAlign = 'left';
  ctx.fillText('A LITTLE MAGIC · A LOT OF MEMORIES', 25, H - 24);
  ctx.textAlign = 'right'; ctx.fillStyle = '#9b7442';
  ctx.fillText('NOËL / 0' + (slot + 1), W - 25, H - 24);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

function makeWrapTexture(THREE, look, index, textures) {
  if (typeof document === 'undefined') return null;
  try {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = look.bg;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = look.ink;
    ctx.fillStyle = look.ink;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    if (look.style === 'stripes') {
      ctx.globalAlpha = 0.52;
      for (let x = -size; x < size * 2; x += 26) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + size, size); ctx.stroke();
      }
      ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5;
      for (let x = -size; x < size * 2; x += 26) {
        ctx.beginPath(); ctx.moveTo(x + 6, 0); ctx.lineTo(x + size + 6, size); ctx.stroke();
      }
    } else if (look.style === 'dots') {
      ctx.globalAlpha = 0.68;
      for (let y = 0; y < 4; y += 1) {
        for (let x = 0; x < 4; x += 1) {
          const px = 16 + x * 32 + (y % 2 ? 16 : 0), py = 16 + y * 32;
          ctx.beginPath(); ctx.arc(px, py, 3.0, 0, TAU); ctx.fill();
          if ((x + y + index) % 3 === 0) {
            ctx.globalAlpha = 0.26; ctx.beginPath(); ctx.arc(px, py, 7, 0, TAU); ctx.fill(); ctx.globalAlpha = 0.68;
          }
        }
      }
    } else if (look.style === 'grid') {
      ctx.globalAlpha = 0.34; ctx.lineWidth = 2;
      for (let k = 0; k <= size; k += 32) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
      }
      ctx.globalAlpha = 0.72;
      for (let y = 16; y < size; y += 32) for (let x = 16; x < size; x += 32) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-3.2, -3.2, 6.4, 6.4); ctx.restore();
      }
    } else if (look.style === 'snow') {
      ctx.globalAlpha = 0.68; ctx.lineWidth = 1.6;
      for (let y = 14; y < size; y += 30) for (let x = 14; x < size; x += 30) {
        ctx.save(); ctx.translate(x + ((y / 30) % 2 ? 14 : 0), y);
        for (let k = 0; k < 3; k += 1) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke(); }
        ctx.restore();
      }
    } else if (look.style === 'chevron') {
      ctx.globalAlpha = 0.52; ctx.lineWidth = 3.5;
      for (let y = -16; y < size + 26; y += 24) {
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const yy = y + (Math.floor(x / 16) % 2 === 0 ? x % 16 : 16 - (x % 16));
          if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    } else {
      // plaid: soft bands in both directions plus a fine golden seam
      ctx.globalAlpha = 0.22;
      for (let k = 0; k < size; k += 32) { ctx.fillRect(k, 0, 12, size); ctx.fillRect(0, k, size, 12); }
      ctx.globalAlpha = 0.62; ctx.lineWidth = 1.6;
      for (let k = 16; k < size; k += 32) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, size); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(size, k); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    textures.push(tex);
    return tex;
  } catch (err) { return null; }
}

function makeCandyTexture(THREE, textures) {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#fff5e4'; ctx.fillRect(0, 0, 128, 32);
    ctx.fillStyle = '#c92f3e';
    for (let x = -64; x < 160; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + 16, 0); ctx.lineTo(x + 32, 32); ctx.lineTo(x + 16, 32); ctx.closePath(); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.4, 1);
    textures.push(tex);
    return tex;
  } catch (err) { return null; }
}

/* Tiny scan-time studio light-room, captured once with PMREM. The bright
   rectangles are what the mercury / glass / brushed-gold surfaces reflect;
   the scene lights alone cannot make PBR metals read as metal. */
function createEnvironment(THREE, renderer) {
  if (!renderer || typeof renderer.getContext !== 'function' || typeof THREE.PMREMGenerator !== 'function') return null;
  let pmrem = null;
  let rt = null;
  let room = null;
  const disposeRoom = () => {
    if (!room) return;
    const geos = new Set(); const mats = new Set();
    room.traverse((o) => {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) mats.add(o.material);
    });
    geos.forEach((g) => { if (g.dispose) g.dispose(); });
    mats.forEach((m) => { if (m.dispose) m.dispose(); });
    room = null;
  };
  try {
    room = new THREE.Scene();
    room.background = new THREE.Color(0x02060c);
    const panel = (r, g, b, w, h, x, y, z) => {
      const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      mat.color.setRGB(r, g, b);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.set(x, y, z);
      mesh.lookAt(0, 1.45, 0);
      room.add(mesh);
      return mesh;
    };
    // warm key window / cool fill card / mint back card / a little rose kicker
    panel(5.6, 3.1, 1.55, 2.6, 4.3, -3.05, 2.9, 2.6);
    panel(0.55, 1.6, 2.9, 2.0, 3.8, 3.25, 2.05, 1.5);
    panel(0.42, 1.55, 1.05, 3.2, 2.7, 0.2, 2.2, -4.7);
    panel(1.75, 0.38, 0.44, 1.2, 2.2, 3.3, 0.9, -2.1);
    panel(0.85, 0.55, 0.25, 1.4, 1.4, -3.4, 0.8, -1.1);
    // ceiling kite-shaped softbox: a brighter strip above the stage
    panel(0.55, 0.95, 1.8, 5.0, 1.15, 0, 4.7, 0.3);
    // dim warm floor bounce so the underside of lids is not pitch black
    const floor = panel(0.20, 0.10, 0.055, 6.0, 6.0, 0, -2.1, 0.2);
    floor.rotation.z = 0.0;
    // small point-like windows that become "bokeh" highlights on a bauble
    for (const [x, y, z, r] of [[-2.2, 3.75, 2.25, 0.227], [2.75, 3.3, 1.9, 0.17], [0.4, 4.25, 2.65, 0.155], [-0.8, 3.0, 3.2, 0.11]]) {
      const mat = new THREE.MeshBasicMaterial();
      mat.color.setRGB(4.4, 4.1, 3.4);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
      ball.position.set(x, y, z); room.add(ball);
    }
    pmrem = new THREE.PMREMGenerator(renderer);
    if (typeof pmrem.compileCubemapShader === 'function') pmrem.compileCubemapShader();
    rt = pmrem.fromScene(room, 0.022, 0.1, 60);
    const texture = rt.texture;
    disposeRoom();
    if (typeof pmrem.dispose === 'function') pmrem.dispose();
    pmrem = null;
    return {
      texture,
      dispose() {
        if (rt && typeof rt.dispose === 'function') rt.dispose();
        else if (texture && typeof texture.dispose === 'function') texture.dispose();
      }
    };
  } catch (err) {
    disposeRoom();
    if (pmrem && typeof pmrem.dispose === 'function') { try { pmrem.dispose(); } catch (_) { /* noop */ } }
    if (rt && typeof rt.dispose === 'function') { try { rt.dispose(); } catch (_) { /* noop */ } }
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[Aurora Noël] Studio environment unavailable; using direct lights:', err && err.message ? err.message : err);
    }
    return null;
  }
}

/* Faceted five-point crown star, a real solid: each ridge raises to a front
   and back apex, producing ten mirror-like facets instead of a flat card. */
function makeStarGeometry(THREE, outer = 0.315, inner = 0.139, apex = 0.095) {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 === 0 ? outer : inner;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const arr = [];
  const push = (a, b, c) => arr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  const front = [0, 0.01, apex];
  const back = [0, 0.01, -apex];
  for (let i = 0; i < 10; i += 1) {
    const a = [pts[i][0], pts[i][1], 0];
    const b = [pts[(i + 1) % 10][0], pts[(i + 1) % 10][1], 0];
    push(a, b, front);
    push(b, a, back);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return geo;
}

/* Wrap / ribbon / bow geometry for one gift, authored in local dimensions.
   The base band spans the whole box; the lid decor is centered on the lid. */
function makeGiftPieceGeometries(THREE, g) {
  const ex = g.hx * 2, ey = g.hy * 2, ez = g.hz * 2;
  const rw = Math.min(g.hx, g.hz) * 0.38;
  const baseRibbon = mergeAndDispose(THREE, [
    new THREE.BoxGeometry(rw, ey + 0.016, ez + 0.018),
    new THREE.BoxGeometry(ex + 0.018, ey + 0.016, rw)
  ]);
  const lx = ex * 1.04, ly = ey * 0.34, lz = ez * 1.04;
  const halfLid = ly * 0.5;
  const bs = Math.min(g.hx, g.hz) * 0.60;
  const bowY = halfLid + bs * 0.22;
  const loop = new THREE.TorusGeometry(0.5, 0.18, 8, 24);
  const knot = new THREE.SphereGeometry(0.22, 12, 10);
  const tail = new THREE.BoxGeometry(1, 1, 1);
  const lidDecor = mergeAndDispose(THREE, [
    new THREE.BoxGeometry(rw * 0.94, ly + 0.014, lz + 0.018),
    new THREE.BoxGeometry(lx + 0.018, ly + 0.014, rw * 0.94),
    { geometry: loop, matrix: trs(THREE, -bs * 0.58, bowY, 0, 0, 0, 0.55, bs, bs, bs * 0.78) },
    { geometry: loop, matrix: trs(THREE, bs * 0.58, bowY, 0, 0, 0, -0.55, bs, bs, bs * 0.78) },
    { geometry: knot, matrix: trs(THREE, 0, bowY, 0, 0, 0, 0, bs, bs, bs * 0.76) },
    { geometry: tail, matrix: trs(THREE, -bs * 0.27, bowY - bs * 0.46, bs * 0.16, 0, 0, 0.28, bs * 0.21, bs * 0.95, bs * 0.075) },
    { geometry: tail, matrix: trs(THREE, bs * 0.27, bowY - bs * 0.46, bs * 0.16, 0, 0, -0.28, bs * 0.21, bs * 0.95, bs * 0.075) }
  ]);
  return {
    baseRibbon, lidDecor,
    lidX: lx, lidY: ly, lidZ: lz,
    lidRestY: g.hy + halfLid + 0.012
  };
}

const GIFT_LOOKS = [
  { bg: '#0c473a', paper: 0x0c473a, ink: '#d5af6b', style: 'stripes', ribbon: 0xdab15b, ribbonMetal: 0.72 },
  { bg: '#7a1f2a', paper: 0x7a1f2a, ink: '#f2d8b4', style: 'snow', ribbon: 0xefdcc0, ribbonMetal: 0.14 },
  { bg: '#173a67', paper: 0x173a67, ink: '#79d9ca', style: 'dots', ribbon: 0x70d2c1, ribbonMetal: 0.30 },
  { bg: '#89581d', paper: 0x89581d, ink: '#ffe1a0', style: 'stripes', ribbon: 0x641e2e, ribbonMetal: 0.20 },
  { bg: '#658ea6', paper: 0x658ea6, ink: '#f1fbff', style: 'snow', ribbon: 0xf0f6ff, ribbonMetal: 0.55 },
  { bg: '#492455', paper: 0x492455, ink: '#e4a8c1', style: 'grid', ribbon: 0xe4a3bd, ribbonMetal: 0.24 },
  { bg: '#d6c7ad', paper: 0xd6c7ad, ink: '#a77a3e', style: 'stripes', ribbon: 0x225a4d, ribbonMetal: 0.22 },
  { bg: '#ae483b', paper: 0xae483b, ink: '#ffe0b4', style: 'chevron', ribbon: 0xf0d199, ribbonMetal: 0.60 },
  { bg: '#376957', paper: 0x376957, ink: '#f0dda5', style: 'dots', ribbon: 0xefd296, ribbonMetal: 0.64 },
  { bg: '#5a1623', paper: 0x5a1623, ink: '#dfb363', style: 'plaid', ribbon: 0xdbb35e, ribbonMetal: 0.70 }
];

// Seven extra wrapped boxes join the three original interactive gifts.
const EXTRA_GIFTS = [
  { x: -2.15, y: 0.215, z: 0.98, hx: 0.23, hy: 0.215, hz: 0.21, yaw: 0.42 },
  { x: 1.95, y: 0.28, z: 1.03, hx: 0.25, hy: 0.28, hz: 0.22, yaw: -0.38 },
  { x: -2.02, y: 0.18, z: -0.55, hx: 0.22, hy: 0.18, hz: 0.20, yaw: 0.55 },
  { x: 2.18, y: 0.18, z: -0.46, hx: 0.26, hy: 0.18, hz: 0.22, yaw: -0.62 },
  { x: -2.42, y: 0.155, z: -1.02, hx: 0.20, hy: 0.155, hz: 0.18, yaw: 0.30 },
  { x: 2.48, y: 0.17, z: -1.14, hx: 0.19, hy: 0.17, hz: 0.17, yaw: -0.22 },
  { x: 0.08, y: 0.15, z: 1.48, hx: 0.30, hy: 0.15, hz: 0.20, yaw: 0.12 }
];

const ORNAMENT_DEFS = [
  { key: 'mercury', label: 'Mercury Glass', sound: 'light', weight: 0.18, palette: [0xf0c463, 0xb83039, 0x385d9f, 0x1d6b53, 0xc27b93, 0xd9e0e0, 0x8a59bf] },
  { key: 'ribbed', label: 'Ribbed Glass', sound: 'light', weight: 0.14, palette: [0xc7faf0, 0xf1b0c3, 0xb9a5ff, 0xffdf9f, 0xb5d9ff, 0x98e6ae] },
  { key: 'faceted', label: 'Faceted Jewel', sound: 'light', weight: 0.12, palette: [0xa5f0de, 0xffd88a, 0xd0a3ff, 0xff9e8d, 0xa7d8ff, 0xf7f0d6] },
  { key: 'bell', label: 'Brass Bell', sound: 'bell', weight: 0.12, palette: [0xf2c25b, 0xd9a441, 0xe7c69a, 0xd78153, 0xcaa55a] },
  { key: 'snowflake', label: 'Snow Crystal', sound: 'star', weight: 0.11, palette: [0xd6efff, 0xffffff, 0xc6d6ff, 0xe4fbff] },
  { key: 'candy', label: 'Peppermint Twist', sound: 'light', weight: 0.11, palette: [0xffffff, 0xffe5ea, 0xe5f7ff, 0xfff1d1] },
  { key: 'star', label: 'Champagne Star', sound: 'star', weight: 0.11, palette: [0xffd98a, 0xf7e5b6, 0xffffff, 0xe2b05a] },
  { key: 'pinecone', label: 'Gilded Pinecone', sound: 'bell', weight: 0.11, palette: [0x8b5a2b, 0xb07a3f, 0xc79a58, 0x9a6a3c] }
];

function addCrown(THREE, parts, ballRadius, yTop = null) {
  const cap = new THREE.CylinderGeometry(0.030, 0.043, 0.036, 12);
  const cy = (yTop == null ? ballRadius : yTop) + 0.009;
  parts.push({ geometry: cap, matrix: trs(THREE, 0, cy, 0, 0, 0, 0, 1, 1, 1) });
  const loop = new THREE.TorusGeometry(0.025, 0.0085, 6, 14);
  parts.push({ geometry: loop, matrix: trs(THREE, 0, cy + 0.034, 0, 0, 0, 0, 1, 1, 1) });
}

/* Eight low-poly but materially distinct ornament families. Every geometry is
   centered near the hanging origin; the caller computes topY from its bounds. */
function makeOrnamentKit(THREE, type, textures) {
  let geometry = null;
  let material = null;
  if (type === 'mercury') {
    const parts = [];
    parts.push(new THREE.SphereGeometry(0.112, 30, 22));
    addCrown(THREE, parts, 0.112);
    geometry = mergeAndDispose(THREE, parts);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.96, roughness: 0.135, clearcoat: 0.9, clearcoatRoughness: 0.08,
      envMapIntensity: 1.35
    });
  } else if (type === 'ribbed') {
    const sphere = new THREE.SphereGeometry(0.116, 38, 24);
    const pos = sphere.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const rib = 1 + 0.052 * Math.cos(ang * 12);
      pos.setXYZ(i, x * rib, y, z * rib);
    }
    pos.needsUpdate = true; sphere.computeVertexNormals();
    const parts = [sphere];
    addCrown(THREE, parts, 0.116);
    geometry = mergeAndDispose(THREE, parts);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.08, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.055,
      sheen: 0.45, sheenColor: new THREE.Color(0xd9f4ff), envMapIntensity: 1.28
    });
    if ('iridescence' in material) { material.iridescence = 0.20; material.iridescenceIOR = 1.32; }
  } else if (type === 'faceted') {
    const gem = new THREE.IcosahedronGeometry(0.123, 0);
    gem.scale(1.0, 1.12, 1.0);
    const parts = [gem];
    addCrown(THREE, parts, 0.132);
    geometry = mergeAndDispose(THREE, parts);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.86, roughness: 0.09, clearcoat: 0.85, clearcoatRoughness: 0.08,
      envMapIntensity: 1.35, flatShading: true
    });
  } else if (type === 'bell') {
    const pts = [[0.118, -0.118], [0.134, -0.107], [0.121, -0.078], [0.097, -0.02], [0.075, 0.052], [0.051, 0.095], [0.031, 0.114], [0.022, 0.121]]
      .map((p) => new THREE.Vector2(p[0], p[1]));
    const bell = new THREE.LatheGeometry(pts, 24);
    const parts = [bell];
    const clapper = new THREE.SphereGeometry(0.033, 10, 8);
    parts.push({ geometry: clapper, matrix: trs(THREE, 0, -0.143, 0, 0, 0, 0, 1, 1, 1) });
    const cap = new THREE.CylinderGeometry(0.025, 0.036, 0.03, 10);
    parts.push({ geometry: cap, matrix: trs(THREE, 0, 0.134, 0, 0, 0, 0, 1, 1, 1) });
    const loop = new THREE.TorusGeometry(0.025, 0.008, 6, 14);
    parts.push({ geometry: loop, matrix: trs(THREE, 0, 0.166, 0, 0, 0, 0, 1, 1, 1) });
    geometry = mergeAndDispose(THREE, parts);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.96, roughness: 0.22, clearcoat: 0.7, clearcoatRoughness: 0.12,
      envMapIntensity: 1.3
    });
  } else if (type === 'snowflake') {
    const parts = [];
    const bar = new THREE.BoxGeometry(1, 1, 1);
    for (let k = 0; k < 3; k += 1) {
      parts.push({ geometry: bar.clone(), matrix: trs(THREE, 0, 0, 0, 0, 0, k * Math.PI / 3, 0.30, 0.018, 0.016) });
    }
    for (let k = 0; k < 6; k += 1) {
      const a = k * Math.PI / 3;
      for (const side of [-1, 1]) {
        const ba = a + side * Math.PI / 4.1;
        const rad = 0.088;
        parts.push({ geometry: bar.clone(), matrix: trs(THREE, Math.cos(a) * rad + Math.cos(ba) * 0.037, Math.sin(a) * rad + Math.sin(ba) * 0.037, 0, 0, 0, ba, 0.112, 0.012, 0.013) });
      }
    }
    const hex = new THREE.CylinderGeometry(0.032, 0.032, 0.022, 6);
    parts.push({ geometry: hex, matrix: trs(THREE, 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 1) });
    const loop = new THREE.TorusGeometry(0.021, 0.007, 6, 12);
    parts.push({ geometry: loop, matrix: trs(THREE, 0, 0.176, 0, 0, 0, 0, 1, 1, 1) });
    geometry = mergeAndDispose(THREE, parts);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.36, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.07,
      envMapIntensity: 1.25
    });
  } else if (type === 'candy') {
    const path = [
      [-0.054, -0.186, 0], [-0.054, -0.10, 0], [-0.054, -0.018, 0], [-0.047, 0.032, 0],
      [-0.018, 0.070, 0], [0.034, 0.080, 0], [0.077, 0.059, 0], [0.094, 0.018, 0],
      [0.081, -0.018, 0], [0.050, -0.028, 0], [0.024, -0.014, 0]
    ].map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal', 0.5);
    const tube = new THREE.TubeGeometry(curve, 42, 0.029, 9, false);
    const loop = new THREE.TorusGeometry(0.022, 0.007, 6, 12);
    geometry = mergeAndDispose(THREE, [tube, { geometry: loop, matrix: trs(THREE, 0.035, 0.107, 0, 0, 0, 0, 1, 1, 1) }]);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, map: makeCandyTexture(THREE, textures), metalness: 0.04, roughness: 0.21,
      clearcoat: 1, clearcoatRoughness: 0.09, sheen: 0.5, sheenColor: new THREE.Color(0xfff3ea), envMapIntensity: 1.0
    });
  } else if (type === 'star') {
    const star = makeStarGeometry(THREE, 0.132, 0.056, 0.035);
    const loop = new THREE.TorusGeometry(0.021, 0.007, 6, 12);
    geometry = mergeAndDispose(THREE, [star, { geometry: loop, matrix: trs(THREE, 0, 0.155, 0, 0, 0, 0, 1, 1, 1) }]);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.95, roughness: 0.18, clearcoat: 0.8, clearcoatRoughness: 0.09,
      envMapIntensity: 1.35
    });
  } else {
    // pinecone: layered cone scales around a softly metallic core
    const parts = [];
    const core = new THREE.SphereGeometry(0.082, 14, 12);
    core.scale(1, 1.42, 1);
    parts.push(core);
    const cone = new THREE.ConeGeometry(0.037, 0.090, 5);
    for (let ring = 0; ring < 7; ring += 1) {
      const y = -0.115 + ring * 0.038;
      const r = 0.062 + 0.030 * Math.sin(Math.PI * (ring + 0.8) / 7.8);
      const n = ring % 2 === 0 ? 7 : 6;
      for (let k = 0; k < n; k += 1) {
        const a = k * TAU / n + ring * 0.55;
        const dir = new THREE.Vector3(Math.cos(a), -0.22 + ring * 0.075, Math.sin(a)).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), q, new THREE.Vector3(1, 1, 1)
        );
        parts.push({ geometry: cone.clone(), matrix: m });
      }
    }
    const loop = new THREE.TorusGeometry(0.022, 0.007, 6, 12);
    parts.push({ geometry: loop, matrix: trs(THREE, 0, 0.166, 0, 0, 0, 0, 1, 1, 1) });
    geometry = mergeAndDispose(THREE, parts);
    material = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.38, roughness: 0.43, clearcoat: 0.38, clearcoatRoughness: 0.35,
      sheen: 0.8, sheenColor: new THREE.Color(0xffe0b0), envMapIntensity: 1.0
    });
  }
  if (geometry) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return { geometry, material };
}

function helixAt(t, turns, phase, width) {
  const angle = t * TAU * turns + phase;
  const rad = (NOEL_RADIUS * width * Math.pow(1 - t, 0.94) * 0.92 + 0.040);
  const sag = (1 - Math.cos(angle * 5)) * 0.028 * (1 - t);
  return [Math.cos(angle) * rad, NOEL_BASE_Y + t * NOEL_TREE_H - 0.08 - sag, Math.sin(angle) * rad];
}

/* A single vertex-coloured, low-poly snow fir. Layered needle skirts, paired
   radial boughs, side sprays and snow clumps are merged into one geometry:
   one draw call, no bare bark skeleton at ANY orbit or deconstruct angle. */
function makeSnowFirGeometry(THREE, mobile) {
const segments = mobile ? 5 : 8;
  const source = new THREE.ConeGeometry(1, 1, segments, 1, true);
  const base = source.index ? source.toNonIndexed() : source;
  const bp = base.attributes.position.array;
  const bn = base.attributes.normal.array;
  const positions = [];
  const normals = [];
  const colors = [];
  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const toColor = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const leaf = [0x0a2e2b, 0x103b34, 0x17483c, 0x1d5544, 0x0d332f, 0x215443, 0x123f37].map(toColor);
const snow = [0x8fb7c9, 0xa8c9d5, 0xb8d6df, 0xd2e7eb].map(toColor);
  const bark = toColor(0x29372e);
  const addSpray = (x, y, z, dx, dy, dz, length, width, thick, rgb) => {
    axis.set(dx, dy, dz);
    if (axis.lengthSq() < 1e-8) return;
    axis.normalize();
    quat.setFromUnitVectors(up, axis);
    mid.set(x + axis.x * length * 0.5, y + axis.y * length * 0.5, z + axis.z * length * 0.5);
    matrix.compose(mid, quat, scale.set(width, length, thick));
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < bp.length; i += 3) {
      v.set(bp[i], bp[i + 1], bp[i + 2]).applyMatrix4(matrix);
      n.set(bn[i], bn[i + 1], bn[i + 2]).applyMatrix3(normalMatrix).normalize();
      const shade = 0.91 + Math.abs(bp[i + 1]) * 0.14;
      positions.push(v.x, v.y, v.z);
      normals.push(n.x, n.y, n.z);
      colors.push(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade);
    }
  };
const tiers = mobile ? 8 : 10;
const boughs = mobile ? 7 : 11;
  for (let k = 0; k < tiers; k += 1) {
    const t = k / (tiers - 1);
    const y = 0.56 + k * 0.405;
    /* Stay just inside the particle/lamp envelope (1.4 × width at the base)
       so baubles, bells and every bulb still hang outside the solid needles. */
    const radius = 1.30 * Math.pow(1 - t, 0.88) + 0.08;
    const spin = k * 0.67 + 0.18;
    addSpray(0, y - 0.08, 0, 0, 1, 0, 0.95 - t * 0.34, radius * 0.82, radius * 0.82, leaf[(k + 1) % leaf.length]);
    for (let j = 0; j < boughs; j += 1) {
      const a = spin + j * TAU / boughs;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const droop = 0.24 + (j % 3) * 0.07 + t * 0.04;
const length = radius * (0.97 + 0.09 * Math.sin(j * 2.3 + k * 0.9));
const tone = leaf[(k + j) % leaf.length];
addSpray(c * 0.06, y + 0.28, s * 0.06, c, -droop, s, length,
0.24 + (1 - t) * 0.09, 0.13 + (1 - t) * 0.05, tone);
const twigCount = mobile ? 1 : 3;
for (let q = 0; q < twigCount; q += 1) {
const u = q === 0 ? 0.38 : (q === 1 ? 0.62 : 0.82);
const bend = q === 0 ? -0.62 : (q === 1 ? 0.62 : (k % 2 ? 0.09 : -0.09));
const aa = a + bend + (k % 2 ? 0.06 : -0.04);
addSpray(c * length * u, y + 0.28 - droop * length * u * 0.48, s * length * u,
Math.cos(aa), q === 2 ? 0.08 : (q ? 0.03 : -0.08), Math.sin(aa), length * (q === 2 ? 0.20 : (q ? 0.23 : 0.28)),
0.14, 0.075, leaf[(k + j + q + 1) % leaf.length]);
}
}
addSpray(0, y + 0.13, 0, 0, 1, 0, 0.46 - t * 0.12, radius * 0.55, radius * 0.55, snow[k % snow.length]);
for (let j = 1; j < boughs; j += mobile ? 3 : 2) {
      const a = spin + j * TAU / boughs;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const droop = 0.24 + (j % 3) * 0.07 + t * 0.04;
      addSpray(c * 0.10, y + 0.36, s * 0.10, c, -droop * 0.48, s,
        radius * 0.60, 0.105 + (1 - t) * 0.035, 0.065, snow[(k + j) % snow.length]);
    }
  }
  addSpray(0, 0.28, 0, 0, 1, 0, 0.62, 0.18, 0.18, bark);
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.27 + 0.35;
    addSpray(Math.cos(a) * 0.05, 0.43, Math.sin(a) * 0.05,
      Math.cos(a), -0.30, Math.sin(a), 0.42, 0.105, 0.085, bark);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  source.dispose();
  if (base !== source) base.dispose();
  return geometry;
}

/* v9016 — two gilded heirloom families in just two InstancedMesh calls:
   hand-tied satin bows on the warm strand and crystal drops on the ice strand.
   Bow loops are real torus geometry (not billboards) so they catch the studio
   highlights as the camera orbits; drops pair faceted crystal with a brass cap
   and hanging loop. Instance colour gives every piece its own jewel tone. */
function makeHeirloomKit(THREE, mobile) {
  const loops = [];
  const loop = new THREE.TorusGeometry(0.058, 0.021, mobile ? 5 : 8, mobile ? 12 : 20);
  loops.push({ geometry: loop, matrix: trs(THREE, -0.058, 0.014, 0, 0, 0.13, 0.30, 1.12, 0.78, 0.72) });
  loops.push({ geometry: loop.clone(), matrix: trs(THREE, 0.058, 0.014, 0, 0, -0.13, -0.30, 1.12, 0.78, 0.72) });
  const knot = new THREE.SphereGeometry(0.030, mobile ? 8 : 12, mobile ? 6 : 9);
  knot.scale(0.95, 1.18, 0.90);
  loops.push({ geometry: knot, matrix: trs(THREE, 0, 0.002, 0.004, 0, 0, 0, 1, 1, 1) });
  const tail = new THREE.ConeGeometry(0.024, 0.118, mobile ? 5 : 7);
  loops.push({ geometry: tail, matrix: trs(THREE, -0.043, -0.090, 0.012, 0, 0, 0.36, 1, 1, 0.72) });
  loops.push({ geometry: tail.clone(), matrix: trs(THREE, 0.043, -0.090, 0.012, 0, 0, -0.36, 1, 1, 0.72) });
  const bowGeo = mergeAndDispose(THREE, loops);
  const jewelParts = [];
  const gem = new THREE.OctahedronGeometry(0.041, 0);
  gem.scale(1, 2.2, 1);
  jewelParts.push({ geometry: gem, matrix: trs(THREE, 0, -0.079, 0, 0, 0, 0, 1, 1, 1) });
  const brass = new THREE.ConeGeometry(0.018, 0.038, mobile ? 5 : 7);
  jewelParts.push({ geometry: brass, matrix: trs(THREE, 0, 0.012, 0, 0, 0, 0, 1, 1, 1) });
  const link = new THREE.TorusGeometry(0.012, 0.004, 4, 9);
  jewelParts.push({ geometry: link, matrix: trs(THREE, 0, 0.036, 0, 0, 0, 0, 1, 1, 1) });
  const jewelGeo = mergeAndDispose(THREE, jewelParts);
  const bowMat = mobile
    ? new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.28, roughness: 0.34, envMapIntensity: 0.88, transparent: true, opacity: 0 })
    : new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.40, roughness: 0.28, sheen: 1, sheenColor: new THREE.Color(0xffe4c4),
      sheenRoughness: 0.25, clearcoat: 0.55, clearcoatRoughness: 0.22, envMapIntensity: 1.16, transparent: true, opacity: 0
    });
  const jewelMat = mobile
    ? new THREE.MeshStandardMaterial({
      color: 0xffffff, metalness: 0.22, roughness: 0.13, emissive: 0x102532, emissiveIntensity: 0.20,
      envMapIntensity: 1.0, transparent: true, opacity: 0
    })
    : new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.14, roughness: 0.055, clearcoat: 1, clearcoatRoughness: 0.04,
      envMapIntensity: 1.75, emissive: 0x15343f, emissiveIntensity: 0.18, transparent: true, opacity: 0
    });
  return { bowGeo, bowMat, jewelGeo, jewelMat };
}

/* ======================================================================== */

export function createAuroraNoel(options = {}) {
  const THREE = options.THREE;
  const scene = options.scene;
  const renderer = options.renderer || null;
  const camera = options.camera || null;
  if (!THREE || !scene) throw new Error('Aurora Noël requires THREE and a scene');
  const mode = normalizeChristmasMode(options.mode);
  const mobile = !!options.mobile;
  const reduced = !!options.reduced;
  const profile = christmasTreeProfile(mode);
  const width = profile.width;

  const group = new THREE.Group();
  group.name = 'aurora-noel-v2';
  scene.add(group);
  const groundAt = typeof options.heightAt === 'function' ? options.heightAt : groundHeight;

  const textures = [];
  const env = createEnvironment(THREE, renderer);
  const previousEnvironment = scene.environment || null;
  if (env) scene.environment = env.texture;

  const glowTex = makeGlowTexture(THREE, textures);
  const sparkleTex = makeSparkleTexture(THREE, textures);
  const snowValues = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
  const still = reduced || snowValues;

  let disposed = false;
  let time = 0;
  let ready = false;
  let starMesh = null, starHalo = null, starHaloCore = null, giftLight = null;
  let growthParts = null;
  const revealables = [];
  const twinkles = [];
  const giftStates = [];
  const giftPuffs = [];
  const ornamentEntries = [];
  const ornamentMeshes = [];
  const ornamentListByMesh = new Map();
  const pickables = [];
  const WISH_CAP = 80;
  const WISH_FLIGHT_DURATION = 1.7;
  const WISH_WAVE_DURATION = 1.6;
  const wishPositions = new Float32Array(WISH_CAP * 3);
  const wishTarget = new THREE.Vector3();
  const wishFlight = {
    sprite: null, core: null, from: new THREE.Vector3(), c1: new THREE.Vector3(),
    c2: new THREE.Vector3(), pos: new THREE.Vector3()
  };
  let wishStars = null;
  let wishAttr = null;
  let wishMat = null;
  let wishCount = 0;
  let wishBirth = -10;
  let wishFreshSlot = -1;
  let wishWaveStart = -1;
  let hoveredGift = -1;
  let wishTexts = [];
  let decorRound = 0, lastDecorAt = -10, shakeEnergy = 0;
  const memoryOverrides = new Array(6).fill(null);
  const state = { mode, mobile };
  const scratch = {
    pos: new THREE.Vector3(), quat: new THREE.Quaternion(), quatY: new THREE.Quaternion(),
    quatZ: new THREE.Quaternion(), scale: new THREE.Vector3(), m: new THREE.Matrix4(), color: new THREE.Color(),
    euler: new THREE.Euler()
  };

  const removeEverything = () => {
    if (disposed) return;
    disposed = true;
    if (group.parent) group.parent.remove(group);
    const geos = new Set(); const mats = new Set();
group.traverse((obj) => {
if (obj.isInstancedMesh && typeof obj.dispose === 'function') obj.dispose();
if (obj.geometry) geos.add(obj.geometry);
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
        else mats.add(obj.material);
      }
    });
    geos.forEach((g) => { if (g && typeof g.dispose === 'function') g.dispose(); });
    mats.forEach((m) => { if (m && typeof m.dispose === 'function') m.dispose(); });
    for (const tex of textures) { if (tex && typeof tex.dispose === 'function') tex.dispose(); }
    if (env) {
      if (scene.environment === env.texture) scene.environment = previousEnvironment;
      env.dispose();
    }
  };

  try {
    /* ---------------------------------------------------------------- lights */
    group.add(new THREE.HemisphereLight(0x7cb4e8, 0x1e130d, mobile ? 0.34 : 0.42));
    const keyLight = new THREE.DirectionalLight(0xffdfb6, mobile ? 1.25 : 1.55);
    keyLight.position.set(2.8, 5.3, 3.2);
    keyLight.target.position.set(0, 1.55, 0);
    group.add(keyLight, keyLight.target);
    const warmLamp = new THREE.PointLight(0xff9a57, mobile ? 12 : 17, 8.5, 2.0);
    warmLamp.position.set(2.65, 2.3, 2.8);
    group.add(warmLamp);
    const iceLamp = new THREE.PointLight(0x4bbbe9, mobile ? 9 : 12, 7.5, 2.0);
    iceLamp.position.set(-2.55, 2.15, -1.3);
    group.add(iceLamp);
    if (!mobile) {
      const rimLamp = new THREE.PointLight(0x9b6ce8, 8, 6.5, 2.0);
      rimLamp.position.set(-2.7, 2.75, -2.75);
      group.add(rimLamp);
    }
    giftLight = new THREE.PointLight(0xffb45a, 0, 2.9, 2.0);
    giftLight.position.set(0, 0.9, 0.6);
    group.add(giftLight);

    /* ------------------------------------------ one-piece snow-covered fir */
    // The old brown fork skeleton is gone. Dense layered needle skirts and
    // frozen bough sprays live in ONE merged mesh, so desktop, mobile and
    // deconstruction never expose a bare trunk from any angle.
    {
const firMat = mobile
? new THREE.MeshLambertMaterial({
 color: 0xffffff, vertexColors: true, flatShading: true,
 emissive: 0x061a14, emissiveIntensity: 0.28
})
: new THREE.MeshStandardMaterial({
 color: 0xffffff, vertexColors: true, flatShading: true,
 roughness: 0.70, metalness: 0.035, emissive: 0x071a14, emissiveIntensity: 0.26, envMapIntensity: 0.82
});
      const crown = new THREE.Mesh(makeSnowFirGeometry(THREE, mobile), firMat);
      crown.name = 'noel-snow-fir-crown';
      crown.frustumCulled = false;
      group.add(crown);
      /* Keep the boughs/lamps in their original registration. Extend only the
         root below the trunk to the sampled snow, then close the seam with a
         low, terrain-conforming snow skirt. */
      const rootHeight = 0.38;
      const rootGeo = new THREE.CylinderGeometry(
        mobile ? 0.145 : 0.16, mobile ? 0.205 : 0.225, rootHeight, mobile ? 6 : 9, 1
      );
      rootGeo.translate(0, rootHeight * 0.5, 0);
      const rootCollar = new THREE.Mesh(rootGeo, new THREE.MeshStandardMaterial({
        color: 0x29372e, roughness: 0.94, metalness: 0, flatShading: true,
        emissive: 0x0a1d19, emissiveIntensity: 0.24
      }));
      rootCollar.name = 'noel-root-collar';
      rootCollar.position.set(0, groundAt(0, 0) - 0.008, 0);
      group.add(rootCollar);
      growthParts = { crown, rootCollar, skirt: null };
      const skirtRings = mobile ? 5 : 9;
      const skirtSegments = mobile ? 20 : 36;
      const skirtPos = [];
      const skirtIdx = [];
      for (let ri = 0; ri <= skirtRings; ri += 1) {
        const r = 1.22 * ri / skirtRings;
        for (let ai = 0; ai < skirtSegments; ai += 1) {
          const a = ai * TAU / skirtSegments;
          const x = Math.cos(a) * r, z = Math.sin(a) * r;
          const drift = 0.072 * Math.exp(-(r / 0.52) * (r / 0.52)) * (1 - ri / skirtRings);
          skirtPos.push(x, groundAt(x, z) + 0.018 + drift, z);
          if (ri < skirtRings) {
            const next = ri * skirtSegments + (ai + 1) % skirtSegments;
            const here = ri * skirtSegments + ai;
            skirtIdx.push(here, next, here + skirtSegments, next, next + skirtSegments, here + skirtSegments);
          }
        }
      }
      const skirtGeo = new THREE.BufferGeometry();
      skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
      skirtGeo.setIndex(skirtIdx);
      skirtGeo.computeVertexNormals();
      const skirt = new THREE.Mesh(skirtGeo, new THREE.MeshStandardMaterial({
        color: 0xb8d6df, roughness: 0.86, metalness: 0, emissive: 0x173a49,
        emissiveIntensity: 0.34, depthWrite: true
      }));
      skirt.name = 'noel-snow-skirt';
      skirt.renderOrder = 1;
      group.add(skirt);
      growthParts.skirt = skirt;
      if (glowTex) {
        const poolGeo = new THREE.PlaneGeometry(3.0, 2.4);
        poolGeo.rotateX(-Math.PI / 2);
        const pool = new THREE.Mesh(poolGeo, new THREE.MeshBasicMaterial({
          map: glowTex, color: 0xffbd78, transparent: true, opacity: 0.155,
          blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        }));
        pool.name = 'noel-root-contact-glow';
        pool.position.set(0, groundAt(0, 0) + 0.031, 0.04);
        pool.renderOrder = 2;
        group.add(pool);
      }
    }

    /* -------------------------------------------------------------- 10 gifts */
    const roundedBox = makeRoundedBoxGeometry(THREE, 0.105, 6);
    const allGifts = [...CHRISTMAS_GIFTS, ...EXTRA_GIFTS];
    if (allGifts.length > GIFT_LOOKS.length) allGifts.length = GIFT_LOOKS.length;
    const giftStarts = [DECOR_AT + 0.08, DECOR_AT + 0.42, DECOR_AT + 0.76];
    for (let i = 0; i < allGifts.length; i += 1) {
      const placed = placeChristmasGift(allGifts[i], i, mobile);
      const g = { ...placed, y: groundAt(placed.x, placed.z) + placed.hy + 0.006 };
      const look = GIFT_LOOKS[i];
      const wrapTex = makeWrapTexture(THREE, look, i, textures);
      const paperMat = new THREE.MeshPhysicalMaterial({
        color: wrapTex ? 0xffffff : look.paper, map: wrapTex || null,
        metalness: 0.22, roughness: 0.27, clearcoat: 1, clearcoatRoughness: 0.20,
        sheen: 0.72, sheenColor: new THREE.Color(0xfff1d8), sheenRoughness: 0.42, envMapIntensity: 1.05,
        emissive: new THREE.Color(0xffad55), emissiveIntensity: 0
      });
      const ribbonMat = new THREE.MeshPhysicalMaterial({
        color: look.ribbon, metalness: look.ribbonMetal, roughness: 0.245, clearcoat: 1, clearcoatRoughness: 0.16,
        sheen: 0.9, sheenColor: new THREE.Color(0xfff1d6), sheenRoughness: 0.30, envMapIntensity: 1.25,
        emissive: new THREE.Color(0xffc579), emissiveIntensity: 0
      });
      const pieces = makeGiftPieceGeometries(THREE, g);
      const root = new THREE.Group();
      root.name = 'noel-gift-' + i;
      root.position.set(g.x, g.y, g.z);
      root.rotation.y = g.yaw;
      group.add(root);
      const base = new THREE.Mesh(roundedBox, paperMat);
      base.scale.set(g.hx * 2, g.hy * 2, g.hz * 2);
      root.add(base);
      const baseRibbon = new THREE.Mesh(pieces.baseRibbon, ribbonMat);
      root.add(baseRibbon);
      const lidPivot = new THREE.Group();
      lidPivot.position.y = pieces.lidRestY;
      root.add(lidPivot);
      const lid = new THREE.Mesh(roundedBox, paperMat);
      lid.scale.set(pieces.lidX, pieces.lidY, pieces.lidZ);
      lidPivot.add(lid);
      const lidDecor = new THREE.Mesh(pieces.lidDecor, ribbonMat);
      lidPivot.add(lidDecor);
      let innerGlow = null;
      /* Eight independently wrap-able gifts: the original three plus five
         extras. The last two stay as quiet background props. */
      const interactive = i < 8;
      if (interactive) {
        if (glowTex) {
          const gm = new THREE.SpriteMaterial({
            map: glowTex, color: 0xffbf72, transparent: true, opacity: 0, depthWrite: false,
            depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
          });
          innerGlow = new THREE.Sprite(gm);
          innerGlow.position.set(0, g.hy - 0.015, 0);
          innerGlow.scale.set(1.35, 1.35, 1);
          innerGlow.renderOrder = 7;
          root.add(innerGlow);
        }
        for (const mesh of [base, baseRibbon, lid, lidDecor]) {
          mesh.userData.noel = { type: 'gift', index: i };
          pickables.push(mesh);
        }
      }
      giftStates.push({
        spec: g, index: i, root, lidPivot, lidRestY: pieces.lidRestY, lidX: pieces.lidX,
        lift: 0, openUntil: -Infinity, appear: 0, interactive,
        hover: 0, hoverTarget: 0, paperMat, ribbonMat, lidDecor, baseRibbon,
        startAt: i < 3 ? giftStarts[i] : DECOR_AT + 0.48 + 0.16 * (i - 3) + 0.10 * hash01(i * 7.3 + 2.1),
        innerGlow
      });
      /* A soft, short-lived snow-dust envelope on landing. One shared texture,
         one tiny sprite per gift; value driven by the same intro age. */
      if (glowTex) {
        const dust = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xd6e6f2, transparent: true, opacity: 0,
          depthWrite: false, depthTest: true, blending: THREE.NormalBlending, toneMapped: false
        }));
        dust.position.set(g.x, groundAt(g.x, g.z) + 0.035, g.z);
        dust.scale.set(0.3, 0.17, 1);
        dust.visible = false;
        dust.renderOrder = 4;
        group.add(dust);
        giftPuffs.push({ sprite: dust, startAt: giftStates[giftStates.length - 1].startAt + 0.50 });
      }
    }

    /* ----------------------------------------------------- 8 ornament classes */
    const anchors = christmasHangingAnchors(mode);
    const orderedAnchors = anchors.map((a, i) => ({ a, k: hash01(i * 11.37 + mode * 17.7) }))
      .sort((p, q) => p.k - q.k).map((o) => o.a);
    const anchorTotal = orderedAnchors.length;
    const desiredTotal = mobile ? 12 : 24;
    const total = Math.min(anchorTotal, desiredTotal);
    const rawCounts = ORNAMENT_DEFS.map((d) => d.weight * total);
    const counts = rawCounts.map(Math.floor);
    let remainder = total - counts.reduce((a, b) => a + b, 0);
    for (let i = 0; remainder > 0 && i < counts.length; i += 1, remainder -= 1) counts[i] += 1;
    let anchorCursor = 0;
    let ornamentId = 0;
    const HANG_Y = { mercury: 0.112, ribbed: 0.116, faceted: 0.13, bell: 0.12, snowflake: 0.15, candy: 0.12, star: 0.14, pinecone: 0.15 };
    for (let di = 0; di < ORNAMENT_DEFS.length; di += 1) {
      const def = ORNAMENT_DEFS[di];
      const n = counts[di];
      if (n <= 0) continue;
      const kit = makeOrnamentKit(THREE, def.key, textures);
      const topY = kit.geometry.boundingBox ? kit.geometry.boundingBox.max.y : HANG_Y[def.key];
      const mesh = new THREE.InstancedMesh(kit.geometry, kit.material, n);
      mesh.name = 'noel-ornaments-' + def.key;
      mesh.frustumCulled = false;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.55, 0), 4.8);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.userData.noel = { type: 'ornament' };
      const list = [];
      for (let j = 0; j < n; j += 1) {
        const anchor = orderedAnchors[anchorCursor % Math.max(1, anchorTotal)];
        anchorCursor += 1;
        const h1 = hash01(ornamentId * 5.17 + mode * 3.3 + 1.7);
        const h2 = hash01(ornamentId * 9.61 + 0.9);
        const h3 = hash01(ornamentId * 13.7 + 4.3);
        const norm = clamp(anchor.tier, 0, 1);
const scale = (0.78 + 0.32 * (1 - norm)) * (0.86 + 0.30 * h1);
        const col = new THREE.Color(def.palette[Math.floor(h2 * def.palette.length) % def.palette.length]);
        mesh.setColorAt(j, col);
        const entry = {
          id: ornamentId, mesh, index: j, defIndex: di, kindName: def.key, label: def.label,
          sound: def.sound, kindCode: 20 + di, anchor, scale, size: scale, topY,
          ax: anchor.x, ay: anchor.y, az: anchor.z, phase: h3 * TAU, phase01: h2,
          yaw: Math.PI / 2 - Math.atan2(anchor.z, anchor.x),
          appearAt: DECOR_AT + 0.05 + norm * 2.05 + h3 * 0.28,
          flatSpin: def.key === 'snowflake' || def.key === 'star' ? 1 : (def.key === 'candy' ? 0.35 : 0),
          spin: h3 * TAU, pulse: 0, appeared: false,
          x: anchor.x, y: anchor.y - topY * scale - 0.02, z: anchor.z, idInType: j
        };
        list.push(entry);
        ornamentEntries.push(entry);
        ornamentId += 1;
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      group.add(mesh);
      ornamentMeshes.push(mesh);
      ornamentListByMesh.set(mesh, list);
      pickables.push(mesh);
    }

    /* --------------------------------------------------- crown star + halo */
    const starGeo = makeStarGeometry(THREE, 0.315, 0.139, 0.095);
    const starMat = mobile
      ? new THREE.MeshStandardMaterial({
          color: 0xf0c36f, metalness: 0.82, roughness: 0.26,
          emissive: 0x2a1404, emissiveIntensity: 0.34, envMapIntensity: 1.15
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xf0c36f, metalness: 1.0, roughness: 0.22, clearcoat: 0.65, clearcoatRoughness: 0.16,
          emissive: 0x2a1404, emissiveIntensity: 0.28, envMapIntensity: 1.45
        });
    starMesh = new THREE.Mesh(starGeo, starMat);
    starMesh.position.set(0, 4.96 + 0.01, 0.025);
    starMesh.rotation.z = 0.0;
    group.add(starMesh);
    if (glowTex) {
      const haloTex = glowTex;
      const haloMat = new THREE.SpriteMaterial({
        map: haloTex, color: 0xffb763, transparent: true, opacity: 0.34, depthWrite: false,
        depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
      });
      starHalo = new THREE.Sprite(haloMat);
      starHalo.position.set(0, 4.98, 0.0);
      starHalo.scale.set(2.75, 2.75, 1);
      starHalo.renderOrder = 5;
      group.add(starHalo);
      const coreMat = new THREE.SpriteMaterial({
        map: haloTex, color: 0xffdc9a, transparent: true, opacity: 0.5, depthWrite: false,
        depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
      });
      starHaloCore = new THREE.Sprite(coreMat);
      starHaloCore.position.set(0, 4.97, 0.03);
      starHaloCore.scale.set(1.12, 1.12, 1);
      starHaloCore.renderOrder = 6;
      group.add(starHaloCore);
    }

    /* --------------------------------------- fairy light strands + wires */
    const bulbGeo = new THREE.SphereGeometry(0.021, mobile ? 5 : 8, mobile ? 4 : 6);
    const glowPositions = [];
    const glowBaseColors = [];
    const glowSpeeds = [];
    const glowPhases = [];
    /* Batch 2 — each strand lights along its own length, bottom to top,
       with a per-bulb delay and a slow individual shimmer. Drives only the
       existing instanceColor buffer; no new draw calls. */
    const bulbStrands = [];
    const bulbStart = (strandIndex) => DECOR_AT + strandIndex * 0.26;

    const addStrand = (config) => {
      const count = config.count;
      const points3 = [];
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, toneMapped: false });
      const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, count);
      bulbs.frustumCulled = false;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        const u = (i + 0.5) / count;
        const t = config.tMin + (config.tMax - config.tMin) * u
          + (hash01(i * 3.73 + config.seed * 17.2) - 0.5) * 0.006;
        const p = helixAt(t, config.turns, config.phase, width);
        positions[i * 3] = p[0]; positions[i * 3 + 1] = p[1]; positions[i * 3 + 2] = p[2];
        const pick = config.alternate && i % 5 === 0 ? config.palette[1] : config.palette[0];
        const lum = 0.82 + 0.30 * hash01(i * 8.9 + config.seed);
        colors[i * 3] = pick[0] * lum; colors[i * 3 + 1] = pick[1] * lum; colors[i * 3 + 2] = pick[2] * lum;
        scratch.pos.set(p[0], p[1], p[2]);
        scratch.quat.identity();
        scratch.scale.setScalar(1);
        scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
        bulbs.setMatrixAt(i, scratch.m);
        scratch.color.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
        bulbs.setColorAt(i, scratch.color);
        glowPositions.push(p[0], p[1], p[2]);
        glowBaseColors.push(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
        glowSpeeds.push(0.8 + hash01(i * 1.91 + config.seed) * 2.0);
        glowPhases.push(hash01(i * 4.67 + config.seed * 2.2) * TAU);
      }
      bulbs.instanceMatrix.needsUpdate = true;
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
      group.add(bulbs);
      bulbStrands.push({
        bulbs, bases: new Float32Array(colors), count, seed: config.seed,
        positions, start: bulbStart(bulbStrands.length), span: config.span || 2.15
      });
      revealables.push({ material: bulbMat, from: bulbStart(bulbStrands.length - 1), to: bulbStart(bulbStrands.length - 1) + 0.55, max: 1 });

      // wire: a smooth dark conductor threading between the bulbs
      const wirePts = [];
      for (let k = 0; k <= 210; k += 1) {
        const t = config.tMin + (config.tMax - config.tMin) * (k / 210);
        const p = helixAt(t, config.turns, config.phase, width);
        wirePts.push(new THREE.Vector3(p[0] * 0.985, p[1] + 0.005, p[2] * 0.985));
      }
      const wireCurve = new THREE.CatmullRomCurve3(wirePts, false, 'centripetal', 0.5);
      const wireGeo = new THREE.TubeGeometry(wireCurve, mobile ? 72 : 210, 0.0052, 4, false);
      const wireMat = mobile
        ? new THREE.MeshBasicMaterial({ color: config.wireColor || 0x1a1a12, transparent: true, opacity: 0 })
        : new THREE.MeshStandardMaterial({
            color: config.wireColor || 0x1a1a12, roughness: 0.48, metalness: 0.45, transparent: true, opacity: 0
          });
      const wire = new THREE.Mesh(wireGeo, wireMat);
      group.add(wire);
      revealables.push({ material: wireMat, from: DECOR_AT - 0.12, to: bulbStart(bulbStrands.length - 1) + 2.25, max: 1 });
    };

    addStrand({ count: mobile ? 36 : 116, turns: 4.25 + mode * 0.15, phase: 0.55, tMin: 0.06, tMax: 0.955, seed: 1.3, palette: [[1.95, 1.08, 0.40], [2.0, 1.38, 0.67]], alternate: true, wireColor: 0x2a1e10 });
    addStrand({ count: mobile ? 24 : 78, turns: 3.05 + mode * 0.10, phase: 2.25, tMin: 0.08, tMax: 0.945, seed: 4.7, palette: [[0.55, 1.35, 2.15], [0.8, 1.55, 1.95]], alternate: true, wireColor: 0x0c1b20 });

    /* Self-lit ribbons: warm-gold primary and a finer ice-white filament.
       Additive TubeGeometry supplies the local glow; global bloom is reduced
       in engine.js rather than boosted, so needles and baubles stay legible. */
    const energyBands = [];
    const addEnergyBand = (radius, color, samples, opacity, speed, phase, startAt) => {
      const pts = [];
      for (let i = 0; i <= samples; i += 1) {
        const p = helixAt(0.07 + 0.88 * i / samples, 4.25 + mode * 0.15, 0.55 + phase, 1.0);
        pts.push(new THREE.Vector3(p[0], p[1] + 0.006, p[2]));
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
      const geo = new THREE.TubeGeometry(curve, mobile ? 36 : 88, radius, mobile ? 4 : 5, false);
      const mat = new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      group.add(mesh);
      const from = DECOR_AT + startAt;
      const to = from + 1.4;
      revealables.push({ material: mat, from, to, max: opacity });
      energyBands.push({ material: mat, opacity, speed, phase, from, to });
    };
addEnergyBand(mobile ? 0.010 : 0.013, 0xffc45c, mobile ? 34 : 72, 0.82, 1.55, 0.0, 0.62);
addEnergyBand(mobile ? 0.0045 : 0.006, 0x9be7ff, mobile ? 32 : 68, 0.62, 2.15, 1.35, 0.86);
/* A third, hair-thin champagne thread gives the helix a counter-rhythm and
   keeps bright cores narrow: broad soft light + fine crisp filaments. */
if (!mobile) addEnergyBand(0.0038, 0xfff0cf, 66, 0.40, 1.12, 2.42, 1.00);
    {
      /* Sparse fluorescent-green string, tucked inside the warm/ice helix. */
      const count = mobile ? 10 : 20;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        const t = 0.16 + 0.72 * (i + 0.5) / count;
        const p = helixAt(t, 2.65 + mode * 0.08, 3.65, 0.93);
        pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: 0x83ff98, size: mobile ? 0.050 : 0.064, map: glowTex || null,
        transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, sizeAttenuation: true, toneMapped: false
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      points.renderOrder = 4;
      group.add(points);
      const from = DECOR_AT + 1.05;
      const to = from + 1.3;
      revealables.push({ material: mat, from, to, max: 0.78 });
      energyBands.push({ material: mat, opacity: 0.78, speed: 2.6, phase: 0.6, from, to });
    }

    if (glowPositions.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(glowPositions, 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(glowBaseColors), 3));
      const m = new THREE.PointsMaterial({
        size: mobile ? 0.115 : 0.145, map: glowTex || null, transparent: true, opacity: 0.60,
        vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
      });
      const pts = new THREE.Points(g, m);
      pts.frustumCulled = false;
      group.add(pts);
      const tw = {
        points: pts, attr: g.getAttribute('color'), base: new Float32Array(glowBaseColors),
        count: glowBaseColors.length / 3, speeds: glowSpeeds, phases: glowPhases, opacity: 0.60
      };
      twinkles.push(tw);
    }

    /* ------------------------------------------------------ beads and silk */
    const beadsCount = mobile ? 46 : 150;
    const beadsMat = mobile
      ? new THREE.MeshStandardMaterial({
          color: 0xffffff, metalness: 0.32, roughness: 0.20,
          transparent: true, opacity: 0, envMapIntensity: 0.9
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xffffff, metalness: 0.30, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.07,
          sheen: 1, sheenColor: new THREE.Color(0xffe6c0), transparent: true, opacity: 0
        });
    const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.015, mobile ? 5 : 8, mobile ? 4 : 6), beadsMat, beadsCount);
    beads.frustumCulled = false;
    const beadPalette = [0xffe7c1, 0xffffff, 0xb6d5ff, 0xffc9ca, 0xd9c0ff];
    for (let i = 0; i < beadsCount; i += 1) {
      const t = 0.09 + (i / (beadsCount - 1)) * 0.82;
      const p = helixAt(t, 3.65 + mode * 0.08, 1.15 + mode * 0.33, width);
      scratch.pos.set(p[0], p[1] + (i % 2 ? 0.010 : -0.010), p[2]);
      scratch.quat.identity();
      const ss = 0.82 + 0.35 * hash01(i * 6.3 + 0.4);
      scratch.scale.setScalar(ss);
      scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
      beads.setMatrixAt(i, scratch.m);
      scratch.color.set(beadPalette[Math.floor(hash01(i * 9.2 + 3.1) * beadPalette.length) % beadPalette.length]);
      beads.setColorAt(i, scratch.color);
    }
    beads.instanceMatrix.needsUpdate = true;
    if (beads.instanceColor) beads.instanceColor.needsUpdate = true;
    group.add(beads);
      revealables.push({ material: beadsMat, from: DECOR_AT + 0.12, to: DECOR_AT + 2.60, max: 1 });

    const addSilkGarland = (turns, phase, tubeRadius, color, metalness, roughness, seed) => {
      const pts = [];
      const silkSteps = mobile ? 72 : 190;
      for (let k = 0; k <= silkSteps; k += 1) {
        const t = 0.10 + 0.78 * (k / silkSteps);
        const p = helixAt(t, turns, phase, width);
        pts.push(new THREE.Vector3(p[0] * 1.009, p[1] + 0.010, p[2] * 1.009));
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
      const geometry = new THREE.TubeGeometry(curve, silkSteps, tubeRadius, mobile ? 4 : 5, false);
      const material = mobile
        ? new THREE.MeshStandardMaterial({
            color, metalness: Math.min(0.5, metalness + 0.18), roughness: roughness + 0.08,
            transparent: true, opacity: 0, envMapIntensity: 0.8
          })
        : new THREE.MeshPhysicalMaterial({
            color, metalness, roughness, clearcoat: 0.6, clearcoatRoughness: 0.18,
            sheen: 0.9, sheenColor: new THREE.Color(0xffe3c8), sheenRoughness: 0.28,
            transparent: true, opacity: 0, envMapIntensity: 1.05
          });
      const mesh = new THREE.Mesh(geometry, material);
      group.add(mesh);
      revealables.push({ material, from: DECOR_AT + seed * 0.2, to: DECOR_AT + 2.55, max: 0.94 });
    };
addSilkGarland(5.15 + mode * 0.12, 0.12, 0.012, 0x7c1828, 0.14, 0.27, 0.1);
if (!mobile) addSilkGarland(4.65 + mode * 0.10, 2.55, 0.009, 0xd3a954, 0.72, 0.24, 0.4);

/* -------------------------------------- gilded bows + crystal drops (9016) */
{
const heirlooms = makeHeirloomKit(THREE, mobile);
const bowTotal = mobile ? 7 : 15;
const bows = new THREE.InstancedMesh(heirlooms.bowGeo, heirlooms.bowMat, bowTotal);
bows.name = 'noel-heirloom-satin-bows';
bows.frustumCulled = false;
bows.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.55, 0), 4.9);
const bowPalette = [0x8f2032, 0x1f5b48, 0xd1a048, 0x273f6d, 0x722238, 0xb8433d, 0x2c6656];
for (let i = 0; i < bowTotal; i += 1) {
const t = 0.17 + 0.735 * (i + 0.5) / bowTotal + (hash01(i * 2.7 + mode) - 0.5) * 0.008;
const p = helixAt(t, 4.25 + mode * 0.15, 0.55, width);
const sc = (0.76 + 0.42 * hash01(i * 5.3 + 1.2)) * (mobile ? 0.94 : 1);
scratch.euler.set(0.04 + 0.10 * (hash01(i * 7.1) - 0.5), Math.atan2(p[0], p[2]) + 0.10 * (hash01(i * 8.2) - 0.5), (hash01(i * 9.7) - 0.5) * 0.42);
scratch.quat.setFromEuler(scratch.euler);
scratch.pos.set(p[0] * 1.012, p[1] + 0.012, p[2] * 1.012);
scratch.scale.setScalar(sc);
scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
bows.setMatrixAt(i, scratch.m);
scratch.color.set(bowPalette[Math.floor(hash01(i * 11.3 + 3.6) * bowPalette.length) % bowPalette.length]);
bows.setColorAt(i, scratch.color);
}
bows.instanceMatrix.needsUpdate = true;
if (bows.instanceColor) bows.instanceColor.needsUpdate = true;
group.add(bows);
revealables.push({ material: heirlooms.bowMat, from: DECOR_AT + 0.78, to: DECOR_AT + 2.62, max: 1 });

const dropTotal = mobile ? 9 : 22;
const drops = new THREE.InstancedMesh(heirlooms.jewelGeo, heirlooms.jewelMat, dropTotal);
drops.name = 'noel-heirloom-crystal-drops';
drops.frustumCulled = false;
drops.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.55, 0), 4.9);
const dropPalette = [0xc9f3ff, 0xffe5a8, 0x68dcb1, 0xffb6bd, 0xa9d7ff, 0xf7fbff, 0xa9e9df];
for (let i = 0; i < dropTotal; i += 1) {
const t = 0.115 + 0.79 * (i + 0.5) / dropTotal + (hash01(i * 3.4 + 7.9) - 0.5) * 0.01;
const p = helixAt(t, 3.05 + mode * 0.10, 2.25, width);
const sc = 0.62 + 0.62 * hash01(i * 5.9 + 4.9);
scratch.euler.set(0.06 * (hash01(i * 6.4) - 0.5), hash01(i * 7.3 + 1.4) * TAU, (hash01(i * 8.7) - 0.5) * 0.26);
scratch.quat.setFromEuler(scratch.euler);
scratch.pos.set(p[0] * 1.016, p[1] - 0.004, p[2] * 1.016);
scratch.scale.setScalar(sc);
scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
drops.setMatrixAt(i, scratch.m);
scratch.color.set(dropPalette[Math.floor(hash01(i * 12.1 + 2.2) * dropPalette.length) % dropPalette.length]);
drops.setColorAt(i, scratch.color);
}
drops.instanceMatrix.needsUpdate = true;
if (drops.instanceColor) drops.instanceColor.needsUpdate = true;
group.add(drops);
revealables.push({ material: heirlooms.jewelMat, from: DECOR_AT + 0.62, to: DECOR_AT + 2.58, max: 0.94 });
}

/* ------------------------------------------------------------ gold dust */
    const dustCount = mobile ? 52 : 148;
    {
      const dp = new Float32Array(dustCount * 3);
      const dc = new Float32Array(dustCount * 3);
      const ds = new Float32Array(dustCount);
      const dph = new Float32Array(dustCount);
      for (let i = 0; i < dustCount; i += 1) {
        const a = anchors[Math.floor(hash01(i * 3.17 + 1.0) * anchors.length) % anchors.length];
        const ang = Math.atan2(a.z, a.x);
        const rr = Math.hypot(a.x, a.z) * (0.94 + 0.12 * hash01(i * 9.3));
        dp[i * 3] = Math.cos(ang) * rr + (hash01(i * 2.4) - 0.5) * 0.06;
        dp[i * 3 + 1] = a.y + (hash01(i * 5.8) - 0.35) * 0.07;
        dp[i * 3 + 2] = Math.sin(ang) * rr + (hash01(i * 6.1) - 0.5) * 0.06;
        const warm = hash01(i * 7.7);
        dc[i * 3] = 1.9 * (0.7 + warm * 0.45); dc[i * 3 + 1] = 1.25 * (0.7 + warm * 0.30); dc[i * 3 + 2] = 0.48;
        ds[i] = 1.0 + hash01(i * 11.1) * 2.4;
        dph[i] = hash01(i * 13.7) * TAU;
      }
      const dgeo = new THREE.BufferGeometry();
      dgeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
      dgeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dc), 3));
      const dmat = new THREE.PointsMaterial({
        size: mobile ? 0.045 : 0.060, map: glowTex || null, transparent: true, opacity: 0.62,
        vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false
      });
      const dpoints = new THREE.Points(dgeo, dmat);
      dpoints.frustumCulled = false;
      group.add(dpoints);
      twinkles.push({ points: dpoints, attr: dgeo.getAttribute('color'), base: dc, count: dustCount, speeds: ds, phases: dph, opacity: 0.62 });
    }

    /* Snowfall now belongs exclusively to the three-layer GPU system in
       christmas-world.js. The former CPU snow field was removed so there is
       one wind model, one depth-sorted fall and no duplicated particle load. */

    /* ------------------------------------------ wishes as living star dust */
    {
      const colors = new Float32Array(WISH_CAP * 3);
      for (let i = 0; i < WISH_CAP; i += 1) {
        const angle = hash01(i * 4.13 + 0.31) * TAU;
        const radius = 1.32 + Math.pow(hash01(i * 6.71 + 1.3), 0.72) * 2.85;
        const y = 2.05 + hash01(i * 9.33 + 2.7) * 4.25;
        wishPositions[i * 3] = Math.cos(angle) * radius;
        wishPositions[i * 3 + 1] = y;
        wishPositions[i * 3 + 2] = Math.sin(angle) * radius;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(wishPositions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
      wishMat = new THREE.PointsMaterial({
        map: glowTex || null, color: 0xffffff, size: mobile ? 0.125 : 0.152,
        sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.92,
        depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
      });
      wishStars = new THREE.Points(geometry, wishMat);
      wishStars.name = 'noel-wish-stars';
      wishStars.frustumCulled = false;
      wishStars.renderOrder = 5;
      wishStars.visible = false;
      wishStars.userData.noel = { type: 'wish' };
      wishAttr = geometry.getAttribute('color');
      group.add(wishStars);
      pickables.push(wishStars);

      const flightMat = new THREE.SpriteMaterial({
        map: glowTex || null, color: 0xffd38a, transparent: true, opacity: 0,
        depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false
      });
      wishFlight.sprite = new THREE.Sprite(flightMat);
      wishFlight.sprite.name = 'noel-wish-flight';
      wishFlight.sprite.visible = false;
      wishFlight.sprite.scale.set(0.72, 0.72, 1);
      wishFlight.sprite.renderOrder = 12;
      group.add(wishFlight.sprite);

      const coreMat = flightMat.clone();
      coreMat.color.set(0xfff5df);
      coreMat.opacity = 0;
      wishFlight.core = new THREE.Sprite(coreMat);
      wishFlight.core.name = 'noel-wish-flight-core';
      wishFlight.core.visible = false;
      wishFlight.core.scale.set(0.25, 0.25, 1);
      wishFlight.core.renderOrder = 13;
      group.add(wishFlight.core);
      wishFlight.active = false;
      wishFlight.startAt = 0;
      wishFlight.arriveAt = 0;
      wishFlight.slot = -1;
    }

    /* ======================================================================
       GALAXY MEMORY — wide tilted light ribbons, floating wish cards, gem-like
       mini gifts, star orbs, spark dust and real rotating ice crystals.
       Everything here is procedural and shares one lightweight update pass.
       ====================================================================== */
    const galaxyRoot = new THREE.Group();
    galaxyRoot.name = 'noel-galaxy-memory';
    group.add(galaxyRoot);

    const orbitVert = [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'
    ].join('\n');
    const orbitFrag = [
      'precision highp float;',
      'uniform float uTime; uniform float uPresence; uniform float uPhase; uniform float uSpeed; uniform float uAlpha;',
      'uniform vec3 uColorA; uniform vec3 uColorB;',
      'varying vec2 vUv;',
      'void main() {',
      '  float band = smoothstep(0.0, 0.36, vUv.y) * smoothstep(0.0, 0.36, 1.0 - vUv.y);',
      '  float t = vUv.x;',
      '  float flow = 0.5 + 0.5 * sin(6.2831853 * (t * 2.0 - uTime * uSpeed * 3.2 + uPhase));',
      '  float g1 = pow(0.5 + 0.5 * sin(6.2831853 * (t - uTime * uSpeed * 3.2 + uPhase)), 8.0);',
      '  float g2 = pow(0.5 + 0.5 * sin(6.2831853 * (3.0 * t + uTime * uSpeed * 1.37 + uPhase * 1.9)), 10.0);',
      '  vec3 col = mix(uColorA, uColorB, flow);',
      '  // Separate silk widths/brightness per band so the five orbits read as layers.',
      '  float a = band * uAlpha * (0.085 + 0.15 * flow + 0.44 * g1 + 0.29 * g2) * uPresence;',
      '  gl_FragColor = vec4(col * (0.68 + 0.50 * flow + 0.55 * g1 + 0.42 * g2), a);',
      '  #include <colorspace_fragment>',
      '}'
    ].join('\n');
    const orbitDefs = [
      { a: 3.55, b: 1.85, width: 0.054, rx: 1.14, ry: 0.20, rz: 0.26, y: 2.50, cA: 0xffc66d, cB: 0xfff4d6, phase: 0.05, speed: 0.042, alpha: 0.92 },
      { a: 2.95, b: 2.05, width: 0.030, rx: 1.32, ry: -0.35, rz: -0.48, y: 2.34, cA: 0xff6b72, cB: 0xffd1a3, phase: 1.70, speed: 0.036, alpha: 0.72 },
      { a: 2.78, b: 1.34, width: 0.041, rx: 0.86, ry: 0.42, rz: 0.66, y: 2.78, cA: 0xc8e6ff, cB: 0xffedbc, phase: 3.20, speed: 0.052, alpha: 0.78 },
      { a: 3.98, b: 1.58, width: 0.024, rx: 1.52, ry: -0.18, rz: 0.14, y: 2.62, cA: 0xffd47d, cB: 0xffffff, phase: 5.00, speed: 0.030, alpha: 0.58 },
      { a: 2.62, b: 1.12, width: 0.035, rx: 1.04, ry: 0.64, rz: -0.52, y: 2.55, cA: 0xff667a, cB: 0xffe2b8, phase: 2.40, speed: 0.060, alpha: 0.68 }
    ];
    const orbits = [];
    const orbitSegments = mobile ? 38 : 84;
    const orbitLimit = mobile ? 3 : orbitDefs.length;
    for (let i = 0; i < orbitLimit; i += 1) {
      const def = orbitDefs[i];
      const material = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uPresence: { value: 0 }, uPhase: { value: def.phase }, uSpeed: { value: def.speed },
          uAlpha: { value: def.alpha },
          uColorA: { value: new THREE.Color(def.cA) }, uColorB: { value: new THREE.Color(def.cB) }
        },
        vertexShader: orbitVert, fragmentShader: orbitFrag,
        transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide, toneMapped: false
      });
      const mesh = new THREE.Mesh(makeOrbitRibbonGeometry(THREE, def.a, def.b, def.width, orbitSegments), material);
      mesh.name = 'noel-galaxy-orbit-' + i;
      mesh.position.y = def.y;
      mesh.rotation.set(def.rx, def.ry, def.rz);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      galaxyRoot.add(mesh);
      orbits.push({ mesh, material, phase: def.phase, speed: def.speed, baseSpeed: def.speed });
    }

    /* Polaroid wish cards: local wish text is painted into each canvas, so the
       wide star field carries real memories instead of external images. */
    const cardCount = mobile ? 4 : 6;
    const cardGeometry = new THREE.PlaneGeometry(1.0, 1.25);
    const cardStates = [];
    const cardRadii = [3.55, 3.00, 3.95, 3.35, 4.20, 3.10];
    for (let i = 0; i < cardCount; i += 1) {
      let canvas = null, ctx = null, tex = null;
      if (typeof document !== 'undefined') {
        canvas = document.createElement('canvas'); canvas.width = 288; canvas.height = 360;
        ctx = canvas.getContext('2d');
        paintWishCard(canvas, i, null);
        if (ctx) {
          tex = new THREE.CanvasTexture(canvas);
          if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
          tex.generateMipmaps = true;
          if (renderer && renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function') {
            tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
          }
          tex.needsUpdate = true;
          textures.push(tex);
        }
      }
      const mat = new THREE.MeshBasicMaterial({
        map: tex || null, color: tex ? 0xffffff : 0xf5ecd9, transparent: true, opacity: 0,
        depthWrite: false, depthTest: true, side: THREE.DoubleSide, toneMapped: false,
        alphaTest: 0.012, fog: false
      });
      const mesh = new THREE.Mesh(cardGeometry, mat);
      mesh.name = 'noel-wish-card-' + i;
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6;
      mesh.userData.noel = { type: 'memory', index: i };
      pickables.push(mesh);
      galaxyRoot.add(mesh);
      cardStates.push({
        canvas, ctx, tex, material: mat, mesh,
        angle: i * (TAU / cardCount) + 0.30 + hash01(i * 4.7 + 2.2) * 0.46,
        radius: cardRadii[i % cardRadii.length],
        y: 1.88 + hash01(i * 7.1 + 2.1) * 2.22,
        phase: hash01(i * 9.2 + 0.7) * TAU,
        speed: (i % 2 ? -1 : 1) * (0.032 + 0.012 * hash01(i + 4.4)),
        size: (mobile ? 0.22 : 0.26) * (0.89 + 0.17 * hash01(i * 3.3 + 1.9)),
        tiltBase: (i % 2 ? -1 : 1) * (0.07 + 0.06 * hash01(i + 8.8)),
        from: OPENING.cardsStart + i * 0.16
      });
    }
    function cardPaintData(index) {
      const memory = memoryOverrides[index];
      if (memory && (memory.image || memory.caption)) {
        return { image: memory.image || null, text: memory.caption || '', nick: 'LOCAL MEMORY' };
      }
      return wishTexts.length ? wishTexts[index % wishTexts.length] : null;
    }
    function repaintWishCards() {
      for (let i = 0; i < cardStates.length; i += 1) {
        const c = cardStates[i];
        if (!c.canvas || !c.ctx) continue;
        paintWishCard(c.canvas, i, cardPaintData(i));
        if (c.tex) c.tex.needsUpdate = true;
      }
    }

    /* Flying miniature gifts: two instanced draws (rounded boxes + cross
       ribbons), no new geometry or material per frame. */
    const miniCount = mobile ? 4 : 8;
    const miniMesh = new THREE.InstancedMesh(roundedBox, new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.34, metalness: 0.34, emissive: 0x81501e, emissiveIntensity: 0.12, envMapIntensity: 1.1
    }), miniCount);
    miniMesh.name = 'noel-galaxy-mini-gifts';
    miniMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    miniMesh.frustumCulled = false;
    miniMesh.visible = false;
    galaxyRoot.add(miniMesh);
    const ribbonMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({
      color: 0xffd583, roughness: 0.25, metalness: 0.68, emissive: 0xa76a1d, emissiveIntensity: 0.26, envMapIntensity: 1.2
    }), miniCount * 2);
    ribbonMesh.name = 'noel-galaxy-mini-ribbons';
    ribbonMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    ribbonMesh.frustumCulled = false;
    ribbonMesh.visible = false;
    galaxyRoot.add(ribbonMesh);
    const miniStates = [];
    const miniPalette = [0xe7685a, 0x3ba7a3, 0xf3bd61, 0x7489d8, 0xe8a3b6, 0xf1e1bf, 0x9c77d0, 0x76c48a];
    const miniColor = new THREE.Color();
    for (let i = 0; i < miniCount; i += 1) {
      miniMesh.setColorAt(i, miniColor.setHex(miniPalette[i % miniPalette.length]));
      const sz = 0.19 + hash01(i * 3.7 + 1.4) * 0.09;
      miniStates.push({
        angle: i * 2.399 + 0.5, radius: 1.95 + hash01(i * 6.1 + 2.2) * 2.25,
        y: 1.22 + hash01(i * 9.3 + 0.8) * 3.2, phase: hash01(i * 4.3 + 3.3) * TAU,
        speed: (i % 2 ? -1 : 1) * (0.045 + hash01(i * 7.7) * 0.035),
        dir: (i % 2 ? -1 : 1) * (0.35 + hash01(i * 8.2) * 0.5),
        w: sz * (0.95 + hash01(i + 1.1) * 0.25), h: sz * (0.72 + hash01(i + 2.3) * 0.22), d: sz * (0.9 + hash01(i + 4.8) * 0.25),
        tilt: (hash01(i * 2.7 + 5.1) - 0.5) * 0.7
      });
    }
    miniMesh.instanceColor.needsUpdate = true;

    const moteLayers = [];
    const makeMoteLayer = (count, sizeValue, tex, palette, rMin, rMax, yMin, yMax, speedBase, opacityValue) => {
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
      const mat = new THREE.PointsMaterial({
        map: tex || null, color: 0xffffff, size: sizeValue, sizeAttenuation: true, vertexColors: true,
        transparent: true, opacity: 0, depthWrite: false, depthTest: true,
        blending: THREE.AdditiveBlending, toneMapped: false
      });
      const points = new THREE.Points(geo, mat);
      points.name = 'noel-galaxy-dust'; points.frustumCulled = false; points.visible = false; points.renderOrder = 4;
      galaxyRoot.add(points);
      const layer = {
        points, material: mat, count, opacity: opacityValue, baseSize: sizeValue,
        posAttr: geo.getAttribute('position'), colAttr: geo.getAttribute('color'),
        angles: new Float32Array(count), radii: new Float32Array(count), ys: new Float32Array(count),
        phases: new Float32Array(count), speeds: new Float32Array(count), bases: new Float32Array(count * 3),
        palette: palette.map((c) => new THREE.Color(c))
      };
      for (let i = 0; i < count; i += 1) {
        layer.angles[i] = hash01(i * 3.17 + 1.3) * TAU;
        layer.radii[i] = rMin + (rMax - rMin) * Math.sqrt(hash01(i * 5.71 + 2.8));
        layer.ys[i] = yMin + (yMax - yMin) * Math.pow(hash01(i * 7.33 + 1.1), 0.85);
        layer.phases[i] = hash01(i * 9.23 + 0.4) * TAU;
        layer.speeds[i] = speedBase * (0.45 + hash01(i * 11.9 + 0.6));
        const c = layer.palette[i % layer.palette.length];
        layer.bases[i * 3] = c.r; layer.bases[i * 3 + 1] = c.g; layer.bases[i * 3 + 2] = c.b;
      }
      moteLayers.push(layer);
      return layer;
    };
    makeMoteLayer(mobile ? 3 : 11, mobile ? 0.25 : 0.30, glowTex,
      [0xffd58a, 0xa6dcff, 0xffb384, 0xffecc5, 0x9fe8cf], 1.9, 4.2, 1.35, 4.55, 0.13, 0.82);
    makeMoteLayer(mobile ? 14 : 58, mobile ? 0.105 : 0.135, sparkleTex || glowTex,
      [0xffe7b2, 0xc8ebff, 0xffb4a6, 0xfff8ea, 0xa3ecd5, 0xe2c7ff], 1.85, 4.5, 0.8, 4.85, 0.19, 0.86);

    /* Six-armed 3D ice crystals: one instanced geometry, tumbling while
       falling from near to far in the same wide orbital volume. */
    const snowCount = mobile ? 8 : 30;
    const snowMat = new THREE.MeshBasicMaterial({
      color: 0xe4f5ff, transparent: true, opacity: 0, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide, fog: false
    });
    const snowMesh = new THREE.InstancedMesh(makeIceCrystalGeometry(THREE), snowMat, snowCount);
    snowMesh.name = 'noel-3d-snow-crystals';
    snowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    snowMesh.frustumCulled = false; snowMesh.visible = false; snowMesh.renderOrder = 5;
    galaxyRoot.add(snowMesh);
    const snowStates = [];
    for (let i = 0; i < snowCount; i += 1) {
      snowStates.push({
        x: (hash01(i * 4.13 + 0.9) - 0.5) * 9.4,
        z: (hash01(i * 7.29 + 3.4) - 0.5) * 5.0,
        yBase: hash01(i * 2.53 + 1.2) * 8.4,
        span: 8.4 + hash01(i * 5.3) * 0.6,
        size: (mobile ? 0.105 : 0.125) + hash01(i * 8.9 + 0.5) * (mobile ? 0.10 : 0.145),
        speed: 0.26 + hash01(i * 3.3 + 2.0) * 0.34,
        sway: 0.14 + hash01(i * 6.7) * 0.28,
        phase: hash01(i * 9.1 + 4.7) * TAU,
        spinX: (hash01(i * 1.7 + 2.2) - 0.35) * 1.1,
        spinY: (hash01(i * 2.9 + 5.2) - 0.5) * 1.45,
        spinZ: (hash01(i * 3.7 + 7.1) - 0.5) * 0.95
      });
    }
    let snowLastPresence = -1;

    /* Gold-green energy helix wrapped around the solid trunk while it grows
       (and briefly re-lit during replay). The CPU work is only ~100 points. */
    const growthCount = mobile ? 28 : 96;
    const gp = new Float32Array(growthCount * 3);
    const gc = new Float32Array(growthCount * 3);
    const growthSeed = new Float32Array(growthCount * 4);
    const growthGeo = new THREE.BufferGeometry();
    growthGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3).setUsage(THREE.DynamicDrawUsage));
    growthGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3).setUsage(THREE.DynamicDrawUsage));
    const growthPosAttr = growthGeo.getAttribute('position');
    const growthColAttr = growthGeo.getAttribute('color');
    const growthMat = new THREE.PointsMaterial({
      map: glowTex || null, size: mobile ? 0.076 : 0.098, sizeAttenuation: true, vertexColors: true,
      transparent: true, opacity: 0.96, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending, toneMapped: false
    });
    const growthPoints = new THREE.Points(growthGeo, growthMat);
    growthPoints.name = 'noel-growth-energy-helix';
    growthPoints.frustumCulled = false; growthPoints.visible = false; growthPoints.renderOrder = 5;
    galaxyRoot.add(growthPoints);
    for (let i = 0; i < growthCount; i += 1) {
      growthSeed[i * 4] = hash01(i * 4.7 + 1.1);
      growthSeed[i * 4 + 1] = hash01(i * 6.3 + 2.2) * TAU;
      growthSeed[i * 4 + 2] = 0.17 + hash01(i * 8.1 + 0.3) * 0.17;
      growthSeed[i * 4 + 3] = i % 3 === 0 ? 1 : 0;
    }
    let galaxyReach = 0;
    let galaxyVelocity = 0;

    function setWishCardTexts(list) {
      if (!Array.isArray(list)) return;
      wishTexts = list.filter((w) => w && w.text).slice(0, 30).map((w) => ({ nick: w.nick || '', text: String(w.text) }));
      repaintWishCards();
    }

    function setMemoryCard(index, data) {
      if (disposed) return false;
      const i = clamp(Number(index) | 0, 0, cardStates.length - 1);
      const caption = data && typeof data.caption === 'string' ? data.caption.trim().slice(0, 80) : '';
      const image = data && data.image ? data.image : null;
      memoryOverrides[i] = (image || caption) ? { image, caption } : null;
      const c = cardStates[i];
      if (c && c.canvas && c.ctx) {
        paintWishCard(c.canvas, i, cardPaintData(i));
        if (c.tex) c.tex.needsUpdate = true;
      }
      return !!memoryOverrides[i];
    }

    function applyGrowth(ageValue) {
      if (!growthParts) return;
      const age = Number.isFinite(ageValue) ? ageValue : 0;
      const visible = age > GROW_AT - 0.06;
      const ty = visible ? (still ? 1 : smooth(0, 1, clamp((age - GROW_AT) / GROW_SPAN, 0, 1))) : 0;
      growthParts.crown.visible = ty > 0.001;
      if (growthParts.rootCollar) {
        growthParts.rootCollar.visible = ty > 0.001;
        growthParts.rootCollar.scale.set(0.86 + 0.14 * ty, Math.max(0.001, ty * 0.94), 0.86 + 0.14 * ty);
      }
      if (growthParts.skirt) growthParts.skirt.visible = ty > 0.28;
      if (!growthParts.crown.visible) return;
      const girth = 0.72 + 0.28 * ty;
      growthParts.crown.scale.set(girth, Math.max(0.001, ty), girth);
    }

    /* ------------------------------------------------------------- API ------ */
    const easeOutCubic = (v) => 1 - Math.pow(1 - clamp(v, 0, 1), 3);

    const updateReveal = (ageValue) => {
      const age = still ? 99 : ageValue;
      for (const item of revealables) {
        const k = easeOutCubic(clamp((age - item.from) / Math.max(1e-4, item.to - item.from), 0, 1));
        const op = item.max * k;
        if (item.material) {
          item.material.opacity = op;
          item.material.visible = op > 0.001;
        }
      }
    };

    function update(dtValue, tl, scatterValue) {
      if (disposed) return;
      const dt = clamp(Number.isFinite(dtValue) ? dtValue : 0, 0, 0.1);
      const scatter = clamp(Number.isFinite(scatterValue) ? scatterValue : 0, 0, 1);
      const age = tl && Number.isFinite(tl.age) ? tl.age : 0;
      ready = !!(tl && tl.ready);
      time += dt;
      const effectiveAge = still ? 99 : age;
      updateReveal(effectiveAge);
      for (const band of energyBands) {
        const reach = easeOutCubic(clamp((effectiveAge - band.from) / (band.to - band.from), 0, 1));
        const breath = still ? 1 : 0.67 + 0.33 * Math.sin(time * band.speed + band.phase);
        band.material.opacity = band.opacity * reach * breath;
      }
      applyGrowth(effectiveAge);

      /* Galaxy spring: open palm expands the orbits outwards, fist and hand
         loss gather them home with critically-ish damped settle. */
      if (still) {
        galaxyReach = 0; galaxyVelocity = 0;
      } else if (dt > 0) {
        /* ~1.6–1.9x radial flare: all orbit/card/mote multipliers below use
           galaxyReach, so one spring drives every floating layer together. */
        const target = clamp(scatter, 0, 1.16) * (mobile ? 1.55 : 1.72);
        const steps = Math.min(4, Math.max(1, Math.ceil(dt / 0.026)));
        const h = dt / steps;
        for (let step = 0; step < steps; step += 1) {
          galaxyVelocity += ((target - galaxyReach) * 21 - galaxyVelocity * 6.8) * h;
          galaxyReach += galaxyVelocity * h;
        }
        if (Math.abs(target - galaxyReach) < 0.0004 && Math.abs(galaxyVelocity) < 0.0004) {
          galaxyReach = target; galaxyVelocity = 0;
        }
      }
      const motionTime = still ? 0 : time;
      const galaxyPresence = still ? 1 : smooth(OPENING.orbitStart, OPENING.orbitEnd, effectiveAge);
      for (const orbit of orbits) {
        orbit.mesh.visible = galaxyPresence > 0.002;
        if (!orbit.mesh.visible) continue;
        orbit.mesh.scale.setScalar(1 + galaxyReach * 0.45);
        orbit.material.uniforms.uTime.value = motionTime;
        orbit.material.uniforms.uPresence.value = galaxyPresence;
      }

      // Sequenced light strands: one continuous ignition per strand.
      const wishWaveAge = (wishWaveStart > -1 && !still) ? time - wishWaveStart : -1;
for (const st of bulbStrands) {
if (!st.bulbs.instanceColor) continue;
if (!still && age < st.start) { st.bulbs.visible = false; continue; }
st.bulbs.visible = true;
        const arr = st.bulbs.instanceColor.array;
        const base = st.bases;
        for (let i = 0; i < st.count; i += 1) {
          const raw = still ? 1 : clamp((age - (st.start + (i / st.count) * st.span)) / 0.42, 0, 1);
          const e = raw * raw * (3 - 2 * raw);
          const shimmer = still ? 1 : 0.87 + 0.13 * Math.sin(time * (0.55 + hash01(i * 2.73 + st.seed) * 1.25) + i * 1.93 + st.seed);
          let wave = 0;
          if (wishWaveAge >= 0 && wishWaveAge < WISH_WAVE_DURATION + 0.9) {
            const dx = st.positions[i * 3] - wishTarget.x;
            const dy = st.positions[i * 3 + 1] - wishTarget.y;
            const dz = st.positions[i * 3 + 2] - wishTarget.z;
            const tt = wishWaveAge - Math.hypot(dx, dy, dz) * 0.115;
            if (tt > 0) wave = Math.exp(-Math.pow((tt - 0.34) / 0.30, 2)) * clamp(1 - wishWaveAge / WISH_WAVE_DURATION, 0, 1);
          }
          const k = e * shimmer * (0.66 + wave * 0.72);
          arr[i * 3] = base[i * 3] * k; arr[i * 3 + 1] = base[i * 3 + 1] * k; arr[i * 3 + 2] = base[i * 3 + 2] * k;
        }
        st.bulbs.instanceColor.needsUpdate = true;
      }

      // ornaments: appear from top to bottom / bob on the real bough anchors
      for (const mesh of ornamentMeshes) mesh.instanceMatrix.needsUpdate = true;
      for (const e of ornamentEntries) {
        const appRaw = still ? 1 : clamp((age - e.appearAt) / 0.46, 0, 1);
        const app = appRaw * appRaw * (3 - 2 * appRaw);
        e.appeared = app > 0.03;
        e.pulse = Math.max(0, e.pulse - dt * 1.7);
        const pop = app < 1 ? app * (1.18 - 0.18 * app) : 1;
        const s = Math.max(0.0001, e.scale * app * pop * (1 + e.pulse * 0.13));
        const speed = 0.62 + e.phase01 * 0.52;
        const swayX = Math.sin(time * speed + e.phase) * 0.036 + e.pulse * Math.sin(time * 8 + e.phase) * 0.012;
        const swayZ = Math.cos(time * speed * 0.83 + e.phase * 1.31) * 0.022;
        const radial = Math.hypot(e.ax, e.az) || 0.001;
        const outX = e.ax / radial, outZ = e.az / radial;
        const flare = scatter * (0.38 + 0.54 * e.phase01);
        const px = e.ax + swayX + outX * flare;
        const pz = e.az + swayZ + outZ * flare;
        const py = e.ay - e.topY * s - 0.022 + scatter * (0.08 + 0.18 * e.phase01);
        scratch.pos.set(px, py, pz);
        const yaw = e.yaw + Math.sin(time * 0.43 + e.phase) * 0.055 + e.pulse * 0.22 + scatter * Math.sin(e.phase * 1.7 + time * 1.4) * 1.35;
        scratch.quatY.setFromAxisAngle(Y_AXIS, yaw);
        const spin = e.spin + time * e.flatSpin * (1 + e.pulse * 1.4) + swayZ * 2.6 + e.pulse * 0.9 + scatter * (2.0 + e.phase01 * 1.6);
        scratch.quatZ.setFromAxisAngle(Z_AXIS, spin);
        scratch.quat.copy(scratch.quatY).multiply(scratch.quatZ);
        scratch.scale.setScalar(s);
        scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
        e.mesh.setMatrixAt(e.index, scratch.m);
        e.x = px; e.y = py; e.z = pz;
      }

      // gifts: drop, land with a soft overshoot, lift lid, warm spill
      let openLift = 0; let openSpec = null; let openPriority = -Infinity;
      for (const s of giftStates) {
        const raw = still ? 1 : clamp((age - s.startAt) / 0.62, 0, 1);
        const app = raw * raw * (3 - 2 * raw);
        s.appear = app;
        const pop = app < 1 ? app * (1.24 - 0.24 * app) : 1;
        const safe = Math.max(0.0001, app);
        const target = time < s.openUntil ? 1 : 0;
        if (still) s.lift = target;
        else s.lift += (target - s.lift) * (1 - Math.exp(-Math.max(0, dt) * 7.5));
        if (still) s.hover = s.hoverTarget;
        else s.hover += (s.hoverTarget - s.hover) * (1 - Math.exp(-Math.max(0, dt) * 9));
        s.paperMat.emissiveIntensity = s.hover * 0.24;
        s.ribbonMat.emissiveIntensity = s.hover * 0.34;
        s.lidDecor.rotation.z = s.hover * Math.sin(time * 4.4 + s.index * 1.9) * 0.14;
        s.root.visible = app > 0.001;
        s.root.position.set(
          s.spec.x + Math.sin(time * 37 + s.index * 2.1) * scatter * 0.012,
          s.spec.y - (1 - app) * 0.22 + Math.sin(time * 31 + s.index) * scatter * 0.008,
          s.spec.z + Math.cos(time * 33 + s.index * 1.3) * scatter * 0.010
        );
        s.root.rotation.y = s.spec.yaw + (1 - app) * 0.48;
        s.root.scale.set(safe * (0.9 + 0.1 * pop), safe * pop, safe * (0.9 + 0.1 * pop));
        s.lidPivot.position.y = s.lidRestY + s.lift * 0.27;
        s.lidPivot.rotation.z = s.lift * 0.42;
        s.lidPivot.rotation.x = s.lift * 0.045;
        if (s.innerGlow) {
          s.innerGlow.material.opacity = s.lift * (0.62 + 0.12 * Math.sin(time * 4.1 + s.index * 1.7));
          s.innerGlow.visible = s.lift > 0.015;
        }
        if (s.interactive && s.lift > 0.02) {
          if (s.lift > openLift) openLift = s.lift;
          if (!openSpec || s.openUntil > openPriority) { openPriority = s.openUntil; openSpec = s.spec; }
        }
      }
      if (giftLight) {
        giftLight.intensity = openLift * (mobile ? 8.5 : 11.0) * (0.92 + 0.08 * Math.sin(time * 5.2));
        if (openSpec) giftLight.position.set(openSpec.x, openSpec.y + openSpec.hy + 0.22, openSpec.z + 0.12);
      }
      for (const p of giftPuffs) {
        const q = still ? 0 : clamp((age - p.startAt) / 0.92, 0, 1);
        const env = q > 0 && q < 1 ? Math.sin(Math.PI * q) : 0;
        p.sprite.visible = env > 0.002;
        if (p.sprite.visible) {
          p.sprite.material.opacity = 0.34 * env * env;
          const sc = 0.34 + 1.15 * q;
          p.sprite.scale.set(sc, sc * 0.52, 1);
          p.sprite.position.y = 0.09 + 0.09 * q;
        }
      }

      // The newest wish rises from below the frame and settles onto its own
      // real point of light. Reduced-motion skips the flight entirely.
      if (wishFlight.active) {
        if (still) {
          wishFlight.active = false;
          wishBirth = time;
          wishWaveStart = -1;
          if (wishFlight.sprite) wishFlight.sprite.visible = false;
          if (wishFlight.core) wishFlight.core.visible = false;
        } else {
          const p = clamp((time - wishFlight.startAt) / WISH_FLIGHT_DURATION, 0, 1);
          const u = p * p * (3 - 2 * p);
          const iu = 1 - u;
          wishFlight.pos.set(
            iu * iu * iu * wishFlight.from.x + 3 * iu * iu * u * wishFlight.c1.x + 3 * iu * u * u * wishFlight.c2.x + u * u * u * wishTarget.x,
            iu * iu * iu * wishFlight.from.y + 3 * iu * iu * u * wishFlight.c1.y + 3 * iu * u * u * wishFlight.c2.y + u * u * u * wishTarget.y,
            iu * iu * iu * wishFlight.from.z + 3 * iu * iu * u * wishFlight.c1.z + 3 * iu * u * u * wishFlight.c2.z + u * u * u * wishTarget.z
          );
          const env = clamp(p / 0.10, 0, 1) * clamp((1 - p) / 0.07, 0, 1);
          const pulse = 0.86 + 0.14 * Math.sin(time * 17.0);
          if (wishFlight.sprite) {
            wishFlight.sprite.visible = env > 0.002;
            wishFlight.sprite.position.copy(wishFlight.pos);
            wishFlight.sprite.material.opacity = 0.78 * env;
            const fs = (0.70 + 0.10 * Math.sin(p * Math.PI)) * pulse;
            wishFlight.sprite.scale.set(fs, fs, 1);
          }
          if (wishFlight.core) {
            wishFlight.core.visible = env > 0.002;
            wishFlight.core.position.copy(wishFlight.pos);
            wishFlight.core.material.opacity = 0.92 * env;
            const cs = (0.24 + 0.05 * Math.sin(p * Math.PI)) * pulse;
            wishFlight.core.scale.set(cs, cs, 1);
          }
          if (p >= 1) {
            wishFlight.active = false;
            wishBirth = time;
            wishWaveStart = time;
            if (wishFlight.sprite) wishFlight.sprite.visible = false;
            if (wishFlight.core) wishFlight.core.visible = false;
          }
        }
      }

      // one shared breath for the crown star and all wish stars
      const wishPulse = wishBirth > -1
        ? clamp(1 - Math.max(0, time - wishBirth) / (still ? 1.25 : 0.95), 0, 1) : 0;
      const wishBreath = wishPulse > 0.0001 ? Math.sin(Math.PI * (1 - wishPulse)) : 0;

      // crown star
      if (starMesh) {
        const starIn = tl && Number.isFinite(tl.star) ? (still ? 1 : clamp(tl.star, 0, 1)) : 0;
        const pop = starIn * (1 + 0.045 * Math.sin(time * 0.85) + 0.085 * wishBreath);
        starMesh.visible = pop > 0.001;
        starMesh.scale.setScalar(pop);
        starMesh.rotation.y = 0.22 + time * 0.26;
        starMesh.rotation.z = Math.sin(time * 0.41) * 0.035;
        starMesh.rotation.x = Math.sin(time * 0.33 + 1.1) * 0.025;
        if (starHalo) {
          starHalo.material.opacity = starIn * (0.22 + 0.045 * Math.sin(time * 1.3) + 0.14 * wishBreath);
          const hs = 2.45 + 0.09 * Math.sin(time * 1.3) + 0.22 * (1 - starIn) + 0.18 * wishBreath;
          starHalo.scale.set(hs, hs, 1);
          starHalo.visible = starIn > 0.002;
        }
        if (starHaloCore) {
          starHaloCore.material.opacity = starIn * (0.34 + 0.055 * Math.sin(time * 2.1 + 1.7) + 0.14 * wishBreath);
          const hc = 0.99 + 0.055 * Math.sin(time * 1.7) + 0.10 * wishBreath;
          starHaloCore.scale.set(hc, hc, 1);
          starHaloCore.visible = starIn > 0.002;
        }
      }

      // Every saved wish is a real point of light, newest arrives with the breath.
      if (wishStars && wishAttr) {
        const arr = wishAttr.array;
        for (let i = 0; i < WISH_CAP; i += 1) {
          let k = 0;
          if (i < wishCount) {
            const inTransit = wishFlight.active && i === wishFlight.slot;
            if (!inTransit) {
              const speed = 0.55 + hash01(i * 2.17 + 4.1) * 1.15;
              const tw = still ? 0.95 : 0.70 + 0.30 * Math.sin(time * speed + i * 2.37 + hash01(i * 5.6 + 0.9) * TAU);
              k = 0.50 + 0.50 * tw;
              if (i === wishFreshSlot) k += wishPulse * 1.25;
              k += wishBreath * 0.16;
            }
          }
          const palette = i % 5;
          const r = palette === 2 ? 0.62 : (palette === 4 ? 0.79 : 1.0);
          const g = palette === 0 ? 0.82 : (palette === 1 ? 0.93 : (palette === 3 ? 0.86 : 0.89));
          const b = palette === 0 ? 0.55 : (palette === 1 ? 0.86 : (palette === 3 ? 1.0 : 0.74));
          arr[i * 3] = r * k; arr[i * 3 + 1] = g * k; arr[i * 3 + 2] = b * k;
        }
        wishAttr.needsUpdate = true;
        wishStars.visible = wishCount > 0;
      }

      // twinkle additive halos (lights / foliage dust)
const revealGlow = still ? 1 : clamp((age - DECOR_AT) / 1.85, 0, 1);
      if (revealGlow > 0.001) {
        for (const t of twinkles) {
        const arr = t.attr.array; const base = t.base;
        for (let i = 0; i < t.count; i += 1) {
          const k = (0.58 + 0.42 * Math.sin(time * t.speeds[i] + t.phases[i])) * revealGlow;
          arr[i * 3] = base[i * 3] * k; arr[i * 3 + 1] = base[i * 3 + 1] * k; arr[i * 3 + 2] = base[i * 3 + 2] * k;
        }
        t.attr.needsUpdate = true;
        t.points.material.opacity = t.opacity * (still ? 1 : clamp((age - DECOR_AT) / 1.75, 0, 1));
        }
      }

      /* Wish cards float on their own tilted ring, billboarded toward the
         camera so the local wish copy stays readable while breathing. */
      for (let i = 0; i < cardStates.length; i += 1) {
        const c = cardStates[i];
        const local = still ? 1 : smooth(0, 1, clamp((age - c.from) / 0.82, 0, 1));
        c.material.opacity = local;
        c.mesh.visible = local > 0.002;
        if (!c.mesh.visible) continue;
        const theta = c.angle + motionTime * c.speed * (1 + galaxyReach * 0.16);
        const radius = c.radius * (1 + galaxyReach * 0.58);
        c.mesh.position.set(
          Math.cos(theta) * radius,
          c.y + Math.sin(motionTime * 0.55 + c.phase) * 0.16 + galaxyReach * (0.34 + 0.06 * Math.sin(c.phase)),
          Math.sin(theta) * radius * 0.74
        );
        if (camera) scratch.quat.copy(camera.quaternion); else scratch.quat.identity();
        scratch.euler.set(0, 0, c.tiltBase + Math.sin(motionTime * 0.62 + c.phase) * 0.075
          + galaxyReach * Math.sin(c.phase * 1.7) * 0.05);
        scratch.quatY.setFromEuler(scratch.euler);
        scratch.quat.multiply(scratch.quatY);
        c.mesh.quaternion.copy(scratch.quat);
        const cardScale = c.size * (0.82 + 0.18 * local) * (1 + 0.012 * Math.sin(motionTime * 0.9 + c.phase));
        c.mesh.scale.set(cardScale, cardScale, 1);
      }

      /* Miniature gifts drift like tiny satellites, with two instanced ribbon
         strips around each rounded box. */
      const miniPresence = still ? 1 : smooth(OPENING.orbitStart + 0.35, OPENING.orbitEnd + 0.10, effectiveAge);
      miniMesh.visible = miniPresence > 0.002;
      ribbonMesh.visible = miniPresence > 0.002;
      if (miniMesh.visible) {
        const pop = 0.55 + 0.45 * miniPresence;
        for (let i = 0; i < miniCount; i += 1) {
          const g = miniStates[i];
          const theta = g.angle + motionTime * g.speed;
          const radius = g.radius * (1 + galaxyReach * 0.5);
          const px = Math.cos(theta) * radius;
          const py = g.y + Math.sin(motionTime * 0.66 + g.phase) * 0.16
            + galaxyReach * (0.36 + 0.10 * Math.sin(g.phase * 1.4));
          const pz = Math.sin(theta) * radius * 0.72;
          scratch.pos.set(px, py, pz);
          scratch.euler.set(Math.sin(motionTime * 0.51 + g.phase) * 0.22 + g.tilt,
            theta + motionTime * g.dir, Math.sin(motionTime * 0.37 + g.phase * 0.7) * 0.24 + g.tilt * 0.4);
          scratch.quat.setFromEuler(scratch.euler);
          scratch.scale.set(g.w * pop, g.h * pop, g.d * pop);
          scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
          miniMesh.setMatrixAt(i, scratch.m);
          scratch.scale.set(g.w * 1.03 * pop, g.h * 1.05 * pop, g.d * 0.23 * pop);
          scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
          ribbonMesh.setMatrixAt(i * 2, scratch.m);
          scratch.scale.set(g.w * 0.23 * pop, g.h * 1.05 * pop, g.d * 1.03 * pop);
          scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
          ribbonMesh.setMatrixAt(i * 2 + 1, scratch.m);
        }
        miniMesh.instanceMatrix.needsUpdate = true;
        ribbonMesh.instanceMatrix.needsUpdate = true;
      }

      /* Additive star orbs / spark dust. Positions and colours are tiny CPU
         buffers (60–70 points total) sharing the same expand amount. */
      const dustPresence = still ? 1 : smooth(DECOR_AT + 0.20, OPENING.orbitEnd, effectiveAge);
      for (const layer of moteLayers) {
        layer.points.visible = dustPresence > 0.002;
        if (!layer.points.visible) continue;
        layer.material.opacity = layer.opacity * dustPresence;
        layer.material.size = layer.baseSize * (1 + galaxyReach * 0.14);
        const pos = layer.posAttr.array, col = layer.colAttr.array, bases = layer.bases;
        for (let i = 0; i < layer.count; i += 1) {
          const theta = layer.angles[i] + motionTime * layer.speeds[i];
          const radius = layer.radii[i] * (1 + galaxyReach * 0.52);
          const ph = layer.phases[i];
          pos[i * 3] = Math.cos(theta) * radius + Math.sin(motionTime * 0.60 + ph) * 0.05;
          pos[i * 3 + 1] = layer.ys[i] + Math.sin(motionTime * (0.42 + layer.speeds[i]) + ph * 1.3) * 0.11
            + galaxyReach * (0.30 + 0.16 * Math.sin(ph));
          pos[i * 3 + 2] = Math.sin(theta) * radius * 0.76 + Math.cos(motionTime * 0.50 + ph) * 0.05;
          const tw = still ? 0.92 : 0.62 + 0.38 * Math.sin(motionTime * (1.15 + layer.speeds[i] * 5) + ph * 2.4);
          col[i * 3] = bases[i * 3] * tw;
          col[i * 3 + 1] = bases[i * 3 + 1] * tw;
          col[i * 3 + 2] = bases[i * 3 + 2] * tw;
        }
        layer.posAttr.needsUpdate = true;
        layer.colAttr.needsUpdate = true;
      }

      /* Genuine 3D snow crystals, rotated in world space. They bloom only
         after the lights wake and spread out slightly on an open palm. */
      const snowPresence = still ? 0 : smooth(OPENING.snowStart, OPENING.snowEnd, effectiveAge);
      snowMesh.visible = snowPresence > 0.002;
      if (snowMesh.visible) {
        snowMat.opacity = 0.64 * snowPresence;
        snowLastPresence = snowPresence;
        const spread = 1 + galaxyReach * 0.36;
        for (let i = 0; i < snowCount; i += 1) {
          const s = snowStates[i];
          const cyc = (s.yBase + time * s.speed) % s.span;
          const y = 7.55 - cyc + galaxyReach * (0.18 + 0.10 * Math.sin(s.phase * 1.5));
          scratch.pos.set(
            (s.x + Math.sin(time * 0.50 + s.phase) * s.sway) * spread,
            y,
            (s.z + Math.cos(time * 0.43 + s.phase) * s.sway * 0.7) * spread
          );
          scratch.euler.set(time * s.spinX + s.phase, time * s.spinY + s.phase * 1.3, time * s.spinZ + s.phase * 0.7);
          scratch.quat.setFromEuler(scratch.euler);
          const sc = s.size * 0.84 * (0.45 + 0.55 * snowPresence);
          scratch.scale.set(sc, sc, sc);
          scratch.m.compose(scratch.pos, scratch.quat, scratch.scale);
          snowMesh.setMatrixAt(i, scratch.m);
        }
        snowMesh.instanceMatrix.needsUpdate = true;
      }

      /* Gold-green spiral energy wrapping the solid trunk from root to tip. */
      if (still || age <= GROW_AT - 0.06 || age >= OPENING.growEnd + 0.04) {
        growthPoints.visible = false;
      } else {
        const fade = clamp((age - (GROW_AT - 0.06)) / 0.18, 0, 1) * clamp((OPENING.growEnd + 0.04 - age) / 0.35, 0, 1);
        growthPoints.visible = fade > 0.001;
        if (growthPoints.visible) {
          growthMat.opacity = 0.96 * fade;
          const frontY = 0.30 + smooth(0, 1, clamp((age - GROW_AT) / GROW_SPAN, 0, 1)) * 4.45;
          const gpos = growthPosAttr.array, gcol = growthColAttr.array;
          for (let i = 0; i < growthCount; i += 1) {
            const base = growthSeed[i * 4], phase = growthSeed[i * 4 + 1], speed = growthSeed[i * 4 + 2];
            const frac = (base + time * speed) % 1;
            const yLocal = 0.05 + frac * 4.15;
            const y = 0.30 + yLocal;
            const gate = 1 - smooth(frontY - 0.05, frontY + 0.30, y);
            const env = Math.sin(Math.PI * frac);
            const k = env * gate * (0.80 + 0.20 * Math.sin(time * 2.3 + i * 1.7));
            const rad = 0.085 + 0.225 * Math.pow(yLocal / 4.15, 0.8);
            const ang = phase + yLocal * 5.1 - time * 1.65 + Math.sin(time * 1.1 + phase) * 0.35;
            gpos[i * 3] = Math.cos(ang) * rad;
            gpos[i * 3 + 1] = y;
            gpos[i * 3 + 2] = Math.sin(ang) * rad;
            if (growthSeed[i * 4 + 3] > 0.5) {
              gcol[i * 3] = 1.65 * k; gcol[i * 3 + 1] = 1.12 * k; gcol[i * 3 + 2] = 0.44 * k;
            } else {
              gcol[i * 3] = 0.56 * k; gcol[i * 3 + 1] = 1.55 * k; gcol[i * 3 + 2] = 0.86 * k;
            }
          }
          growthPosAttr.needsUpdate = true;
          growthColAttr.needsUpdate = true;
        }
      }
      if (shakeEnergy > 0.0001) {
        shakeEnergy = Math.max(0, shakeEnergy - dt * 0.82);
        group.rotation.z = Math.sin(time * 34) * 0.024 * shakeEnergy * shakeEnergy;
        group.position.x = Math.sin(time * 29 + 0.7) * 0.013 * shakeEnergy;
      } else if (group.rotation.z !== 0 || group.position.x !== 0) {
        shakeEnergy = 0; group.rotation.z = 0; group.position.x = 0;
      }
    }

    function pick(raycaster) {
      if (!raycaster || disposed || !ready) return null;
      let hits;
      const pointsThreshold = raycaster.params && raycaster.params.Points
        ? raycaster.params.Points.threshold : undefined;
      if (raycaster.params && raycaster.params.Points) raycaster.params.Points.threshold = mobile ? 0.18 : 0.16;
      try {
        hits = raycaster.intersectObjects(pickables, false);
      } finally {
        if (raycaster.params && raycaster.params.Points && pointsThreshold !== undefined) {
          raycaster.params.Points.threshold = pointsThreshold;
        }
      }
      for (const hit of hits) {
        const meta = hit.object && hit.object.userData ? hit.object.userData.noel : null;
        if (!meta) continue;
        if (meta.type === 'wish') {
          if (hit.index == null || hit.index >= wishCount) continue;
          if (wishFlight.active && hit.index === wishFlight.slot) continue;
          return {
            type: 'wish', mesh: hit.object, instanceId: hit.index,
            wishIndex: wishCount - 1 - hit.index, distance: hit.distance, point: hit.point
          };
        }
        if (meta.type === 'memory') {
          const c = cardStates[meta.index];
          if (!c || !hit.object.visible || c.material.opacity < 0.14) continue;
          return {
            type: 'memory', mesh: hit.object, instanceId: meta.index,
            memoryIndex: meta.index, index: meta.index, distance: hit.distance, point: hit.point
          };
        }
        if (meta.type === 'gift') {
          const s = giftStates[meta.index];
          if (!s || !s.interactive || s.appear < 0.94) continue;
          return {
            type: 'gift', mesh: hit.object, instanceId: meta.index,
            giftIndex: meta.index, distance: hit.distance, point: hit.point
          };
        }
        const list = ornamentListByMesh.get(hit.object);
        if (!list || hit.instanceId == null) continue;
        const entry = list[hit.instanceId];
        if (!entry || !entry.appeared) continue;
        return {
          type: 'ornament', mesh: hit.object, instanceId: hit.instanceId,
          ornamentKind: entry.kindCode, entry, distance: hit.distance, point: hit.point
        };
      }
      return null;
    }

    function openGift(index) {
      if (disposed || !ready) return null;
      const s = giftStates[index];
      if (!s || !s.interactive || s.appear < 0.94) return null;
      s.openUntil = time + 4.8;
      if (still) s.lift = 1;
      return { index, x: s.spec.x, y: s.spec.y + s.spec.hy + 0.16, z: s.spec.z };
    }

    function setWishes(count, fresh, wishList) {
      if (disposed || !wishStars) return;
      if (Array.isArray(wishList)) setWishCardTexts(wishList);
      const next = clamp(Math.floor(Number(count) || 0), 0, WISH_CAP);
      wishCount = next;
      if (fresh === true && next > 0) {
        const slot = Math.max(0, next - 1);
        wishFreshSlot = slot;
        wishBirth = -10;
        wishWaveStart = -1;
        wishTarget.set(wishPositions[slot * 3], wishPositions[slot * 3 + 1], wishPositions[slot * 3 + 2]);
        if (still || !camera) {
          wishBirth = time;
          wishFlight.active = false;
          if (wishFlight.sprite) wishFlight.sprite.visible = false;
          if (wishFlight.core) wishFlight.core.visible = false;
        } else {
          wishFlight.from.set(-0.14, -1.08, 0.35).unproject(camera);
          wishFlight.c1.copy(wishFlight.from).lerp(wishTarget, 0.28);
          wishFlight.c1.x += 0.72; wishFlight.c1.y += 0.72; wishFlight.c1.z += 0.44;
          wishFlight.c2.copy(wishFlight.from).lerp(wishTarget, 0.72);
          wishFlight.c2.x -= 0.52; wishFlight.c2.y += 0.44; wishFlight.c2.z -= 0.24;
          wishFlight.startAt = time;
          wishFlight.arriveAt = time + WISH_FLIGHT_DURATION;
          wishFlight.slot = slot;
          wishFlight.active = true;
          if (wishFlight.sprite) { wishFlight.sprite.visible = true; wishFlight.sprite.position.copy(wishFlight.from); wishFlight.sprite.material.opacity = 0; }
          if (wishFlight.core) { wishFlight.core.visible = true; wishFlight.core.position.copy(wishFlight.from); wishFlight.core.material.opacity = 0; }
        }
      } else {
        wishBirth = -10;
        wishFreshSlot = -1;
        wishWaveStart = -1;
        wishFlight.active = false;
        if (wishFlight.sprite) wishFlight.sprite.visible = false;
        if (wishFlight.core) wishFlight.core.visible = false;
      }
      wishStars.visible = next > 0;
    }

    function hoverGift(index) {
      if (disposed) return;
      const next = Number.isInteger(index) ? index : -1;
      if (next === hoveredGift) return;
      hoveredGift = next;
      for (const s of giftStates) s.hoverTarget = (s.interactive && s.index === next) ? 1 : 0;
    }

    function ring(hit) {
      if (disposed || !ready || !hit || hit.type !== 'ornament' || !hit.entry) return null;
      const e = hit.entry;
      if (!e.appeared) return null;
      e.pulse = still ? 0 : 1;
      return {
        x: e.x, y: e.y, z: e.z, sound: e.sound, soundIndex: e.idInType + e.defIndex * 3,
        kindName: e.kindName, index: e.id, label: e.label + ' ' + String(e.id + 1).padStart(2, '0')
      };
    }

    function reset() {
      time = 0; ready = false; galaxyReach = 0; galaxyVelocity = 0; wishBirth = -10; wishFreshSlot = -1; wishWaveStart = -1;
      wishFlight.active = false; hoveredGift = -1;
      shakeEnergy = 0; group.rotation.z = 0; group.position.x = 0;
      applyGrowth(0);
      if (wishFlight.sprite) wishFlight.sprite.visible = false;
      if (wishFlight.core) wishFlight.core.visible = false;
      for (const s of giftStates) { s.lift = 0; s.openUntil = -Infinity; s.appear = 0; s.hover = 0; s.hoverTarget = 0; }
      for (const e of ornamentEntries) { e.pulse = 0; e.appeared = false; }
      if (starMesh) starMesh.scale.setScalar(0.0001);
      if (giftLight) giftLight.intensity = 0;
    }

    /* Called once per long-press peak by the deconstruct controller. Slots
       are permuted in place so raycast metadata and instanced mesh indices
       stay valid; geometry, materials and textures are never rebuilt. */
    function reconfigureDecor(roundValue) {
      if (disposed) return 0;
      const round = Math.max(1, Math.floor(Number(roundValue) || 1));
      decorRound = round; lastDecorAt = time;
      const groups = new Map();
      for (const e of ornamentEntries) {
        if (!groups.has(e.defIndex)) groups.set(e.defIndex, []);
        groups.get(e.defIndex).push(e);
      }
      const fields = ['ax', 'ay', 'az', 'anchor', 'yaw', 'phase', 'phase01'];
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        const shift = round % list.length;
        for (const f of fields) {
          const prev = list.map((e) => e[f]);
          for (let i = 0; i < list.length; i += 1) list[i][f] = prev[(i + shift) % list.length];
        }
        for (const e of list) e.pulse = 0.78;
      }
      const interactiveGifts = giftStates.filter((s) => s.interactive);
      if (interactiveGifts.length > 1) {
        const shift = 1 + ((round - 1) % (interactiveGifts.length - 1));
        const looks = interactiveGifts.map((s) => ({
          map: s.paperMat.map, color: s.paperMat.color.clone(), emissive: s.paperMat.emissive ? s.paperMat.emissive.clone() : null,
          ribbon: s.ribbonMat.color.clone(), rough: s.ribbonMat.roughness, metal: s.ribbonMat.metalness,
          ribbonEmissive: s.ribbonMat.emissive ? s.ribbonMat.emissive.clone() : null
        }));
        for (let i = 0; i < interactiveGifts.length; i += 1) {
          const s = interactiveGifts[i], look = looks[(i + shift) % looks.length];
          s.paperMat.map = look.map;
          if (s.paperMat.map) s.paperMat.needsUpdate = true;
          s.paperMat.color.copy(look.color);
          if (look.emissive && s.paperMat.emissive) s.paperMat.emissive.copy(look.emissive);
          s.ribbonMat.color.copy(look.ribbon); s.ribbonMat.roughness = look.rough; s.ribbonMat.metalness = look.metal;
          if (look.ribbonEmissive && s.ribbonMat.emissive) s.ribbonMat.emissive.copy(look.ribbonEmissive);
        }
      }
      const rotateSlots = (list, names, shift) => {
        if (list.length < 2 || !shift) return;
        const k = ((shift % list.length) + list.length) % list.length;
        for (const key of names) {
          const prev = list.map((o) => o[key]);
          for (let i = 0; i < list.length; i += 1) list[i][key] = prev[(i + k) % list.length];
        }
      };
      rotateSlots(cardStates, ['angle', 'radius', 'y', 'phase', 'speed', 'size', 'tiltBase'], round * 2 + 1);
      rotateSlots(miniStates, ['angle', 'radius', 'y', 'phase', 'speed', 'dir', 'tilt'], round * 3 + 1);
      for (let i = 0; i < orbits.length; i += 1) {
        const orbit = orbits[i], u = orbit.material.uniforms;
        orbit.phase = (orbit.phase + round * 0.37) % TAU;
        orbit.speed = orbit.baseSpeed * (1 + 0.07 * (((round + i) % 3) - 1));
        u.uPhase.value = orbit.phase; u.uSpeed.value = orbit.speed;
      }
      return decorRound;
    }
    function impulseShake(strength) {
      if (disposed || still) return false;
      shakeEnergy = Math.min(1, shakeEnergy + clamp(Number(strength) || 1, 0.25, 1));
      return true;
    }

    state.update = update;
    state.pick = pick;
    state.openGift = openGift;
    state.setWishes = setWishes;
    state.setMemoryCard = setMemoryCard;
    state.hoverGift = hoverGift;
    state.ring = ring;
    state.reset = reset;
    state.dispose = removeEverything;
    state.reconfigureDecor = reconfigureDecor;
    state.impulseShake = impulseShake;
    state.getDebug = () => ({
      ready, time, mode, mobile,
      decorRound, lastDecorAt: +lastDecorAt.toFixed(2), shakeEnergy: +shakeEnergy.toFixed(3),
      wishCount, wishFreshSlot, wishFlight: wishFlight.active, hoveredGift,
      galaxyReach, galaxyVelocity,
      gifts: giftStates.map((s) => ({ index: s.index, interactive: s.interactive, appear: s.appear, lift: s.lift, hover: s.hover })),
      ornaments: ornamentEntries.map((e) => ({ id: e.id, kind: e.kindName, index: e.index, x: e.x, y: e.y, z: e.z, appeared: e.appeared })),
      ornamentsByMesh: ornamentMeshes.map((mesh) => ornamentListByMesh.get(mesh)),
      pickables, starMesh,
      counts: Object.fromEntries(ORNAMENT_DEFS.map((d, i) => [d.key, counts[i]])),
      anchorCount: anchorTotal, totalOrnaments: ornamentEntries.length
    });
    state.getRoot = () => group;
    return state;
  } catch (err) {
    try { removeEverything(); } catch (_) { /* best effort */ }
    throw err;
  }
}
