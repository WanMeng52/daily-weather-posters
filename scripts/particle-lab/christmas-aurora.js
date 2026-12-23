/* HJ.FORM — AURORA NOËL v2 / 2026 Christmas studio layer.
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
  normalizeChristmasMode
} from './christmas.js?v=9002';

const TAU = Math.PI * 2;
const NOEL_BASE_Y = 0.55;
const NOEL_TREE_H = 4.08;
const NOEL_RADIUS = 1.40;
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

  const textures = [];
  const env = createEnvironment(THREE, renderer);
  const previousEnvironment = scene.environment || null;
  if (env) scene.environment = env.texture;

  const glowTex = makeGlowTexture(THREE, textures);
  const snowValues = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
  const still = reduced || snowValues;

  let disposed = false;
  let time = 0;
  let ready = false;
  let starMesh = null, starHalo = null, starHaloCore = null, giftLight = null;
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

    /* ------------------------------------------- solid trunk + branch skeleton */
    // One shared bark material and one shared unit-branch geometry keep this
    // structural layer almost free. The particle needles wrap around it.
    {
      const barkMat = new THREE.MeshStandardMaterial({
        color: 0x4a3021, roughness: 0.94, metalness: 0.02, flatShading: true
      });
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.255, 2.18, 9, 5), barkMat);
      trunk.name = 'noel-solid-trunk';
      trunk.position.y = 1.39;
      group.add(trunk);
      const branchGeo = new THREE.CylinderGeometry(0.58, 1.0, 1.0, 6, 1);
      const branchMat = barkMat;
      const up = new THREE.Vector3(0, 1, 0);
      const specs = [
        [1.24, 0.76, 0.058, 0.25, 0.22], [1.55, 0.80, 0.055, 1.68, 0.20],
        [1.83, 0.72, 0.052, 3.05, 0.17], [2.08, 0.63, 0.048, 4.42, 0.15],
        [2.31, 0.53, 0.044, 5.48, 0.14], [2.53, 0.43, 0.039, 0.93, 0.13],
        [2.74, 0.33, 0.035, 2.42, 0.12], [2.96, 0.24, 0.030, 4.12, 0.11],
        [3.15, 0.17, 0.025, 5.78, 0.12]
      ];
      const dir = new THREE.Vector3();
      for (let i = 0; i < specs.length; i++) {
        const [y, len, thick, az, droop] = specs[i];
        const tilt = 0.28 + (i % 3) * 0.16;
        dir.set(Math.cos(az) * Math.cos(tilt), -droop - Math.sin(tilt) * 0.30, Math.sin(az) * Math.cos(tilt)).normalize();
        const b = new THREE.Mesh(branchGeo, branchMat);
        b.name = 'noel-branch';
        b.position.set(dir.x * len * 0.5, y + dir.y * len * 0.5, dir.z * len * 0.5);
        b.quaternion.setFromUnitVectors(up, dir);
        b.scale.set(thick, len, thick);
        group.add(b);
      }
      // Low roots flare out of the snow just enough to seat the trunk.
      for (let i = 0; i < 5; i++) {
        const az = i * 1.27 + 0.3;
        const root = new THREE.Mesh(branchGeo, branchMat);
        root.name = 'noel-root';
        root.position.set(Math.cos(az) * 0.23, 0.35, Math.sin(az) * 0.23);
        dir.set(Math.cos(az), -0.16, Math.sin(az)).normalize();
        root.quaternion.setFromUnitVectors(up, dir);
        root.scale.set(0.064, 0.50, 0.064);
        group.add(root);
      }
    }

    /* -------------------------------------------------------------- 10 gifts */
    const roundedBox = makeRoundedBoxGeometry(THREE, 0.105, 6);
    const allGifts = [...CHRISTMAS_GIFTS, ...EXTRA_GIFTS];
    if (allGifts.length > GIFT_LOOKS.length) allGifts.length = GIFT_LOOKS.length;
    const giftStarts = [5.82, 6.22, 6.58];
    for (let i = 0; i < allGifts.length; i += 1) {
      const g = allGifts[i];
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
      const interactive = i < 3;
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
        startAt: i < 3 ? giftStarts[i] : 6.80 + 0.19 * (i - 3) + 0.14 * hash01(i * 7.3 + 2.1),
        innerGlow
      });
      /* A soft, short-lived snow-dust envelope on landing. One shared texture,
         one tiny sprite per gift; value driven by the same intro age. */
      if (glowTex) {
        const dust = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xd6e6f2, transparent: true, opacity: 0,
          depthWrite: false, depthTest: true, blending: THREE.NormalBlending, toneMapped: false
        }));
        dust.position.set(g.x, 0.085, g.z);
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
    const desiredTotal = mobile ? 16 : 24;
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
        const scale = (0.84 + 0.23 * (1 - norm)) * (0.90 + 0.20 * h1);
        const col = new THREE.Color(def.palette[Math.floor(h2 * def.palette.length) % def.palette.length]);
        mesh.setColorAt(j, col);
        const entry = {
          id: ornamentId, mesh, index: j, defIndex: di, kindName: def.key, label: def.label,
          sound: def.sound, kindCode: 20 + di, anchor, scale, size: scale, topY,
          ax: anchor.x, ay: anchor.y, az: anchor.z, phase: h3 * TAU, phase01: h2,
          yaw: Math.PI / 2 - Math.atan2(anchor.z, anchor.x),
          appearAt: 5.35 + norm * 1.95 + h3 * 0.30,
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
    const starMat = new THREE.MeshPhysicalMaterial({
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
    const bulbGeo = new THREE.SphereGeometry(0.021, 8, 6);
    const glowPositions = [];
    const glowBaseColors = [];
    const glowSpeeds = [];
    const glowPhases = [];
    /* Batch 2 — each strand lights along its own length, bottom to top,
       with a per-bulb delay and a slow individual shimmer. Drives only the
       existing instanceColor buffer; no new draw calls. */
    const bulbStrands = [];
    const bulbStart = (strandIndex) => 5.35 + strandIndex * 0.28;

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
      const wireGeo = new THREE.TubeGeometry(wireCurve, 210, 0.0052, 4, false);
      const wireMat = new THREE.MeshStandardMaterial({
        color: config.wireColor || 0x1a1a12, roughness: 0.48, metalness: 0.45, transparent: true, opacity: 0
      });
      const wire = new THREE.Mesh(wireGeo, wireMat);
      group.add(wire);
      revealables.push({ material: wireMat, from: 5.22, to: bulbStart(bulbStrands.length - 1) + 2.35, max: 1 });
    };

    addStrand({ count: mobile ? 72 : 116, turns: 4.25 + mode * 0.15, phase: 0.55, tMin: 0.06, tMax: 0.955, seed: 1.3, palette: [[1.95, 1.08, 0.40], [2.0, 1.38, 0.67]], alternate: true, wireColor: 0x2a1e10 });
    addStrand({ count: mobile ? 48 : 78, turns: 3.05 + mode * 0.10, phase: 2.25, tMin: 0.08, tMax: 0.945, seed: 4.7, palette: [[0.55, 1.35, 2.15], [0.8, 1.55, 1.95]], alternate: true, wireColor: 0x0c1b20 });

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
    const beadsCount = mobile ? 92 : 150;
    const beadsMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0.30, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.07,
      sheen: 1, sheenColor: new THREE.Color(0xffe6c0), transparent: true, opacity: 0
    });
    const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.015, 8, 6), beadsMat, beadsCount);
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
      revealables.push({ material: beadsMat, from: 5.50, to: 8.0, max: 1 });

    const addSilkGarland = (turns, phase, tubeRadius, color, metalness, roughness, seed) => {
      const pts = [];
      for (let k = 0; k <= 190; k += 1) {
        const t = 0.10 + 0.78 * (k / 190);
        const p = helixAt(t, turns, phase, width);
        pts.push(new THREE.Vector3(p[0] * 1.009, p[1] + 0.010, p[2] * 1.009));
      }
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
      const geometry = new THREE.TubeGeometry(curve, 190, tubeRadius, 5, false);
      const material = new THREE.MeshPhysicalMaterial({
        color, metalness, roughness, clearcoat: 0.6, clearcoatRoughness: 0.18,
        sheen: 0.9, sheenColor: new THREE.Color(0xffe3c8), sheenRoughness: 0.28,
        transparent: true, opacity: 0, envMapIntensity: 1.05
      });
      const mesh = new THREE.Mesh(geometry, material);
      group.add(mesh);
      revealables.push({ material, from: 5.5 + seed * 0.2, to: 8.05, max: 0.94 });
    };
    addSilkGarland(5.15 + mode * 0.12, 0.12, 0.012, 0x7c1828, 0.14, 0.27, 0.1);
    addSilkGarland(4.65 + mode * 0.10, 2.55, 0.009, 0xd3a954, 0.72, 0.24, 0.4);

    /* ------------------------------------------------------------ gold dust */
    const dustCount = mobile ? 84 : 148;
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
      updateReveal(age);

      // Sequenced light strands: one continuous ignition per strand.
      const wishWaveAge = (wishWaveStart > -1 && !still) ? time - wishWaveStart : -1;
      for (const st of bulbStrands) {
        if (!st.bulbs.instanceColor) continue;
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
        const flare = scatter * (0.22 + 0.32 * e.phase01);
        const px = e.ax + swayX + outX * flare;
        const pz = e.az + swayZ + outZ * flare;
        const py = e.ay - e.topY * s - 0.022 + scatter * (0.045 + 0.11 * e.phase01);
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
      const revealGlow = still ? 1 : clamp((age - 5.15) / 1.85, 0, 1);
      for (const t of twinkles) {
        const arr = t.attr.array; const base = t.base;
        for (let i = 0; i < t.count; i += 1) {
          const k = (0.58 + 0.42 * Math.sin(time * t.speeds[i] + t.phases[i])) * revealGlow;
          arr[i * 3] = base[i * 3] * k; arr[i * 3 + 1] = base[i * 3 + 1] * k; arr[i * 3 + 2] = base[i * 3 + 2] * k;
        }
        t.attr.needsUpdate = true;
        t.points.material.opacity = t.opacity * (still ? 1 : clamp((age - 5.15) / 1.75, 0, 1));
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
            wishIndex: wishCount - 1 - hit.index, distance: hit.distance
          };
        }
        if (meta.type === 'gift') {
          const s = giftStates[meta.index];
          if (!s || !s.interactive || s.appear < 0.94) continue;
          return {
            type: 'gift', mesh: hit.object, instanceId: meta.index,
            giftIndex: meta.index, distance: hit.distance
          };
        }
        const list = ornamentListByMesh.get(hit.object);
        if (!list || hit.instanceId == null) continue;
        const entry = list[hit.instanceId];
        if (!entry || !entry.appeared) continue;
        return {
          type: 'ornament', mesh: hit.object, instanceId: hit.instanceId,
          ornamentKind: entry.kindCode, entry, distance: hit.distance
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

    function setWishes(count, fresh) {
      if (disposed || !wishStars) return;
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
      time = 0; ready = false; wishBirth = -10; wishFreshSlot = -1; wishWaveStart = -1;
      wishFlight.active = false; hoveredGift = -1;
      if (wishFlight.sprite) wishFlight.sprite.visible = false;
      if (wishFlight.core) wishFlight.core.visible = false;
      for (const s of giftStates) { s.lift = 0; s.openUntil = -Infinity; s.appear = 0; s.hover = 0; s.hoverTarget = 0; }
      for (const e of ornamentEntries) { e.pulse = 0; e.appeared = false; }
      if (starMesh) starMesh.scale.setScalar(0.0001);
      if (giftLight) giftLight.intensity = 0;
    }

    state.update = update;
    state.pick = pick;
    state.openGift = openGift;
    state.setWishes = setWishes;
    state.hoverGift = hoverGift;
    state.ring = ring;
    state.reset = reset;
    state.dispose = removeEverything;
    state.getDebug = () => ({
      ready, time, mode, mobile,
      wishCount, wishFreshSlot, wishFlight: wishFlight.active, hoveredGift,
      gifts: giftStates.map((s) => ({ index: s.index, interactive: s.interactive, appear: s.appear, lift: s.lift, hover: s.hover })),
      ornaments: ornamentEntries.map((e) => ({ id: e.id, kind: e.kindName, index: e.index, x: e.x, y: e.y, z: e.z, appeared: e.appeared })),
      ornamentsByMesh: ornamentMeshes.map((mesh) => ornamentListByMesh.get(mesh)),
      pickables, starMesh,
      counts: Object.fromEntries(ORNAMENT_DEFS.map((d, i) => [d.key, counts[i]])),
      anchorCount: anchorTotal, totalOrnaments: ornamentEntries.length
    });
    return state;
  } catch (err) {
    try { removeEverything(); } catch (_) { /* best effort */ }
    throw err;
  }
}
