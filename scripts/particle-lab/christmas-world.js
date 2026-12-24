/* v=9011 — AURORA NOËL · 极夜圣诞, batch 2 environment art.
   A physically layered, low-cost 3D stage for the existing particle tree:
     near   soft bokeh snow + out-of-focus pine boughs at the viewport edges
     main   (untouched: the Aurora Noël tree, ornaments, gifts and star)
     mid    sculpted snowfield, drift mound, snow-capped cedars, rocks, ice
     far    three instanced conifer layers, snow-roofed cabins with warm glass
     sky    (christmas-sky.js): polar night, stars, Milky Way, aurora curtains
   Everything is procedural and local. Geometry/materials/textures are created
   once per build, shared where possible, and disposed with the Christmas
   scene. Snow motion and glints run in vertex/fragment shaders; there is no
   per-frame allocation and no extra rAF. */

import { CHRISTMAS_GIFTS, placeChristmasGift } from './christmas.js?v=9011';

/* Decorative second-row gifts rendered by christmas-aurora.js. Only their
   grounding shadows live here, so the full arrangement sits in the snow. */
const SECONDARY_GIFTS = [
  { x: -2.15, y: 0.215, z: 0.98, hx: 0.23, hy: 0.215, hz: 0.21, yaw: 0.42 },
  { x: 1.95, y: 0.28, z: 1.03, hx: 0.25, hy: 0.28, hz: 0.22, yaw: -0.38 },
  { x: -2.02, y: 0.18, z: -0.55, hx: 0.22, hy: 0.18, hz: 0.20, yaw: 0.55 },
  { x: 2.18, y: 0.18, z: -0.46, hx: 0.26, hy: 0.18, hz: 0.22, yaw: -0.62 },
  { x: -2.42, y: 0.155, z: -1.02, hx: 0.20, hy: 0.155, hz: 0.18, yaw: 0.30 },
  { x: 2.48, y: 0.17, z: -1.14, hx: 0.19, hy: 0.17, hz: 0.17, yaw: -0.22 },
  { x: 0.08, y: 0.15, z: 1.48, hx: 0.30, hy: 0.15, hz: 0.20, yaw: 0.12 }
];

const TAU = Math.PI * 2;
function mulberry(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function sstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

/* Shared with the world snow shader. Keep the centre low and calm so the
   gift/contact-shadow group at y≈0 never sinks; drifts only begin outside
   r≈1.6, via the smoothstep gate. */
export function groundHeight(x, z) {
  const r = Math.hypot(x, z * 0.94);
  const mound = 0.165 * Math.exp(-(r / 0.60) * (r / 0.60));
  const outer = sstep(1.6, 3.4, r);
  const ripple = 0.058 * Math.sin(x * 0.58 + 1.2) * Math.cos(z * 0.43 - 0.5)
    + 0.032 * Math.sin(x * 1.27 + z * 0.71 + 2.1)
    + 0.018 * Math.sin(x * 2.5 - z * 1.6 + 0.7);
  const ridge = sstep(9, 52, Math.hypot(x * 0.85, z));
  const hill = 0.55 * ridge * (0.55 + 0.45 * Math.sin(x * 0.15 + 1.7) * Math.cos(z * 0.12 + 0.4));
  return mound + outer * ripple + hill;
}

function combineChunks(THREE, chunks) {
  const pos = [], nrm = [], col = [];
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const ch of chunks) {
    let g = ch.geo;
    const src = g.index ? g.toNonIndexed() : g;
    if (!src.attributes.normal) src.computeVertexNormals();
    const p = src.attributes.position;
    const na = src.attributes.normal;
    const c = ch.color;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); n.fromBufferAttribute(na, i);
      if (ch.matrix) { v.applyMatrix4(ch.matrix); n.transformDirection(ch.matrix); }
      pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z);
      const cc = ch.colorAt ? ch.colorAt(v.x, v.y, v.z, n.x, n.y, n.z, i) : c;
      col.push(cc[0], cc[1], cc[2]);
    }
    if (src !== g) src.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

function makePineGeometry(THREE, seed, opts) {
  /* 9007 — sculpted boreal pines instead of stacked cones: a tapered bark
     trunk, irregular whorls of drooping four-sided boughs (open cones, so
     each bough is only 4 triangles), selective snow-laden tips and a cold
     blue rim. Still ONE merged geometry per variant, one InstancedMesh per
     variant, zero extra draw calls. */
  const rand = mulberry(seed);
  const parts = [];
  const trunkH = opts.trunkH;
  const span = 1 - trunkH;
  const snowBias = typeof opts.snow === 'number' ? opts.snow : 0;
  const trunk = new THREE.CylinderGeometry(0.020, 0.042, trunkH, 6, 1, false);
  trunk.translate(0, trunkH / 2, 0);
  parts.push({
    geo: trunk, colorAt: (x, y, z, nx) => {
      const bark = 0.74 + 0.26 * Math.sin(y * 86 + seed);
      const rim = Math.max(0, nx) * 0.35;
      return [0.034 * bark + 0.020 * rim, 0.026 * bark + 0.036 * rim, 0.022 * bark + 0.052 * rim];
    }
  });

  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const obj = new THREE.Object3D();
  const whorls = opts.tiers + 4;
  const tipBaseY = trunkH * 0.70;
  for (let i = 0; i < whorls; i++) {
    const f = i / (whorls - 1);
    const y = tipBaseY + f * span * 0.88;
    const R = opts.radius * (1 - Math.pow(f, 0.92) * 0.86) * (0.82 + 0.30 * rand());
    const n = Math.max(3, Math.round(6 - f * 2.7 + rand() * 0.7));
    const phase = i * 2.39996 + rand() * 0.9;
    for (let k = 0; k < n; k++) {
      const a = phase + k * (TAU / n) + (rand() - 0.5) * 0.34;
      const len = R * (1.42 + 0.34 * rand()) * (0.92 + 0.22 * (1 - f));
      const droop = 0.18 + (1 - f) * 0.30 + 0.14 * rand();
      dir.set(Math.cos(a), -droop, Math.sin(a)).normalize();
      const w0 = R * (0.25 + 0.09 * rand());
      const baseX = Math.cos(a) * 0.014, baseZ = Math.sin(a) * 0.014;
      obj.position.set(baseX, y - 0.028 * rand(), baseZ);
      obj.quaternion.setFromUnitVectors(up, dir);
      obj.updateMatrix();

      const bough = new THREE.ConeGeometry(w0, len, 4, 1, true);
      bough.translate(0, len / 2, 0);
      bough.applyMatrix4(obj.matrix);
      const bSeed = rand() * 12.0;
      const shade = 0.80 + 0.26 * rand();
      parts.push({
        geo: bough, colorAt: (x, yy, z, nx, ny, nz) => {
          const upFace = clamp01(ny * 0.5 + 0.5);
          const radial = clamp01(Math.hypot(x, z) / (opts.radius * 1.70));
          const tip = clamp01((radial - 0.18) * 1.15);
          const leafN = 0.5 + 0.5 * Math.sin(x * 24 + z * 29 + yy * 19 + bSeed);
          const deep = [0.020 + 0.010 * leafN, 0.062 + 0.022 * leafN, 0.054 + 0.021 * leafN];
          const fresh = [0.062, 0.205, 0.170];
          const cc = mix3(deep, fresh, tip * tip * shade * 0.85);
          const rim = Math.pow(upFace, 1.5) * 0.50;
          return [clamp01(cc[0] + rim * 0.090), clamp01(cc[1] + rim * 0.190), clamp01(cc[2] + rim * 0.320)];
        }
      });

      /* Layered snow: only the upper side of selected boughs carries a
         narrower white-blue cap, leaving dark boughs visible between. */
      const snowGate = clamp01(0.50 + snowBias * 2.2 + f * 0.10);
      if (rand() < snowGate) {
        obj.position.set(baseX, y + 0.010 + 0.010 * rand(), baseZ);
        obj.updateMatrix();
        const capH = len * 0.82;
        const cap = new THREE.ConeGeometry(w0 * 0.66, capH, 4, 1, true);
        cap.translate(0, len * 0.17 + capH / 2, 0);
        cap.applyMatrix4(obj.matrix);
        parts.push({
          geo: cap, colorAt: (x, yy, z, nx, ny) => {
            const upFace = clamp01(ny * 0.5 + 0.5);
            const n = 0.5 + 0.5 * Math.sin(x * 31 + z * 37 + yy * 23 + bSeed);
            const rime = mix3([0.44, 0.57, 0.72], [0.70, 0.83, 0.96], upFace * 0.7 + n * 0.3);
            return rime;
          }
        });
      }
    }
  }
  /* Crown spire: a slim snow-dusted leader keeps the silhouette readable at
     distance instead of a blunt top. */
  {
    const spireH = span * 0.30;
    const spire = new THREE.ConeGeometry(0.040, spireH, 5, 1, true);
    spire.translate(0, tipBaseY + span * 0.82 + spireH / 2, 0);
    parts.push({
      geo: spire, colorAt: (x, y) => {
        const g = clamp01((y - tipBaseY) / span);
        const c = mix3([0.040, 0.130, 0.120], [0.50, 0.64, 0.78], clamp01((g - 0.86) * 5));
        return [c[0], c[1], c[2]];
      }
    });
  }
  return combineChunks(THREE, parts);
}

function makeRockGeometry(THREE, seed) {
  const rand = mulberry(seed);
  const parts = [];
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.80 + 0.30 * Math.sin(x * 5.3 + seed) * Math.sin(z * 4.1 + seed * 1.7) + 0.10 * (rand() - 0.5);
    p.setXYZ(i, x * k, y * k * 0.62 + 0.30, z * k * 0.88);
  }
  g.computeVertexNormals();
  parts.push({
    geo: g, colorAt: (x, y, z, nx, ny, nz) => {
      const cap = sstep(0.30, 0.80, ny + 0.22 * Math.sin(x * 9 + z * 7 + seed));
      const rock = [0.026, 0.036, 0.052];
      const snow = [0.36, 0.46, 0.58];
      return mix3(rock, snow, cap);
    }
  });
  return combineChunks(THREE, parts);
}

function makeHutGeometry(THREE, seed) {
  const rand = mulberry(seed);
  const parts = [];
  const w = 1.0, d = 0.72, wallH = 0.62, rise = 0.44;
  const wood = [0.042, 0.031, 0.024];
  const woodDark = [0.023, 0.019, 0.016];
  const addBox = (sx, sy, sz, x, y, z, color, rz) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    parts.push({ geo: g, color });
  };
  addBox(w, wallH, d, 0, wallH / 2, 0, wood);
  addBox(w * 0.97, rise * 0.82, d * 0.93, 0, wallH + rise * 0.36, 0, wood);
  for (const sx of [-1, 1]) addBox(0.065, wallH + 0.03, 0.07, sx * w * 0.48, wallH * 0.5, d * 0.48, woodDark);
  // A randomly pitched timber skirt just under the eaves.
  addBox(w * 1.035, 0.055, d * 1.06, 0, wallH - 0.015, 0, woodDark);
  const half = w * 0.5 + 0.12;
  const len = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(len + 0.02, 0.075, d + 0.24);
    g.rotateZ(side * ang);
    g.translate(side * half * 0.5, wallH + rise * 0.5, 0);
    parts.push({
      geo: g, colorAt: (x, y, z) => {
        const n = 0.5 + 0.5 * Math.sin(x * 18 + z * 13 + seed);
        return [0.33 + 0.10 * n, 0.43 + 0.09 * n, 0.55 + 0.08 * n];
      }
    });
  }
  if (rand() > 0.2) addBox(0.075, 0.32, 0.075, -w * 0.22, wallH + rise * 0.62, d * 0.10, [0.045, 0.050, 0.060]);
  return combineChunks(THREE, parts);
}

function makeDiscTexture(THREE, innerAlpha) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  if (!x) return null;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,' + innerAlpha + ')');
  g.addColorStop(0.42, 'rgba(255,255,255,' + (innerAlpha * 0.45) + ')');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* v9008 — tiny procedural, pre-softened conifer silhouettes for atmospheric
   perspective. Drawn once, uploaded as one texture, rendered by a single
   Points draw call; no DOF pass and no network fetch. */
function makeBlurForestTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 96; c.height = 128;
  const x = c.getContext('2d');
  if (!x) return null;
  x.clearRect(0, 0, 96, 128);
  x.shadowColor = 'rgba(104,143,172,0.95)';
  x.shadowBlur = 9;
  x.fillStyle = 'rgba(112,151,180,0.92)';
  for (let tier = 0; tier < 4; tier += 1) {
    const y = 22 + tier * 19;
    const half = 15 + tier * 7;
    x.beginPath();
    x.moveTo(48, y);
    x.lineTo(48 + half, y + 34);
    x.lineTo(48 + half * 0.45, y + 31);
    x.lineTo(48 + half * 0.80, y + 44);
    x.lineTo(48 - half * 0.80, y + 44);
    x.lineTo(48 - half * 0.45, y + 31);
    x.lineTo(48 - half, y + 34);
    x.closePath();
    x.fill();
  }
  x.fillRect(42, 88, 12, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

/* A dark, soft, procedural pine bough for the extreme foreground. It is
   drawn once into two mirrored canvases (blurred copy + restrained soft
   copy); never a stock PNG, never loaded at runtime. */
function makeBoughTexture(THREE, flip) {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const src = make();
  const a = src.getContext('2d');
  if (!a) return null;
  const rand = mulberry(flip ? 419.3 : 137.9);
  a.save();
  if (flip) { a.translate(size, 0); a.scale(-1, 1); }
  a.lineCap = 'round'; a.lineJoin = 'round';
  // Main bough: from the lower-left corner towards the upper right.
  const P0 = [6, 452], P1 = [190, 390], P2 = [470, 205];
  const at = (t) => [Math.pow(1 - t, 2) * P0[0] + 2 * (1 - t) * t * P1[0] + t * t * P2[0],
                     Math.pow(1 - t, 2) * P0[1] + 2 * (1 - t) * t * P1[1] + t * t * P2[1]];
  const tangent = (t) => { const x = 2 * (1 - t) * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0]); const y = 2 * (1 - t) * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1]); const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const strokeNeedle = (x, y, dx, dy, len, width, col) => {
    a.strokeStyle = col; a.lineWidth = width;
    a.beginPath(); a.moveTo(x, y); a.lineTo(x + dx * len, y + dy * len); a.stroke();
  };
  for (let pass = 0; pass < 2; pass++) {
    a.strokeStyle = pass === 0 ? 'rgba(5,19,20,0.95)' : 'rgba(14,37,35,0.85)';
    a.lineWidth = pass === 0 ? 22 : 10;
    a.beginPath(); a.moveTo(P0[0], P0[1]); a.quadraticCurveTo(P1[0], P1[1], P2[0], P2[1]); a.stroke();
  }
  // Twigs spring from the main bough, then clusters of needles from each.
  for (let k = 0; k < 16; k++) {
    const t = 0.13 + 0.80 * (k / 15);
    const [bx, by] = at(t); const [tx, ty] = tangent(t);
    const side = k % 2 ? 1 : -1;
    const len = (58 + 76 * (1 - t)) * (0.8 + 0.35 * rand());
    const tx2 = tx + side * -ty * 0.78; const ty2 = ty + side * tx * 0.78;
    const l2 = Math.hypot(tx2, ty2) || 1;
    const ex = bx + tx2 / l2 * len, ey = by + ty2 / l2 * len;
    a.strokeStyle = 'rgba(8,25,24,0.92)'; a.lineWidth = 5.2 - 2.2 * t;
    a.beginPath(); a.moveTo(bx, by); a.lineTo(ex, ey); a.stroke();
    const needles = 24;
    for (let j = 0; j < needles; j++) {
      const u = (j + 0.5) / needles;
      const px = bx + (ex - bx) * u, py = by + (ey - by) * u;
      for (const s of [-1, 1]) {
        const ang = Math.atan2(ty2, tx2) + s * (0.72 + 0.36 * rand()) + (rand() - 0.5) * 0.22;
        const nl = (20 + 22 * rand()) * (1 - 0.55 * u);
        const shade = rand();
        strokeNeedle(px, py, Math.cos(ang), Math.sin(ang), nl, 2.2 + 1.6 * rand(),
          shade > 0.82 ? 'rgba(46,83,74,0.62)' : 'rgba(' + Math.round(11 + 12 * shade) + ',' + Math.round(38 + 16 * shade) + ',' + Math.round(35 + 12 * shade) + ',0.90)');
      }
    }
  }
  // A few long fans along the bough itself for silhouette richness.
  for (let k = 0; k < 70; k++) {
    const t = 0.06 + 0.9 * rand();
    const [bx, by] = at(t); const [tx, ty] = tangent(t);
    const ang = Math.atan2(ty, tx) + (rand() > 0.5 ? 1 : -1) * (0.65 + 0.6 * rand());
    const shade = rand();
    strokeNeedle(bx, by, Math.cos(ang), Math.sin(ang), 20 + 26 * rand(), 2.2 + 1.9 * rand(),
      shade > 0.80 ? 'rgba(50,88,79,0.55)' : 'rgba(' + Math.round(9 + 10 * shade) + ',' + Math.round(33 + 14 * shade) + ',' + Math.round(31 + 12 * shade) + ',0.92)');
  }
  a.restore();
  const dst = make();
  const b = dst.getContext('2d');
  if (!b) return null;
  b.clearRect(0, 0, size, size);
  if ('filter' in b) {
    b.filter = 'blur(6px)'; b.globalAlpha = 0.95; b.drawImage(src, 0, 0);
    b.filter = 'blur(1.8px)'; b.globalAlpha = 0.62; b.drawImage(src, 0, 0);
  } else {
    b.drawImage(src, 0, 0);
  }
  const t = new THREE.CanvasTexture(dst);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

const SNOW_WORLD_VERT = `
uniform float uTime;
uniform float uPixelScale;
uniform float uSpan;
uniform float uWind;
uniform float uTurb;
uniform float uReveal;
uniform float uGroundBias;
attribute vec4 aParam;
varying float vAlpha;
float h21(vec2 p){ p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.7); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), u.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), u.x), u.y); }
float snowGround(vec2 xz){
  float r = length(vec2(xz.x, xz.y * 0.94));
  float mound = 0.165 * exp(-(r/0.60)*(r/0.60));
  float outer = smoothstep(1.6, 3.4, r);
  float rip = 0.058*sin(xz.x*0.58+1.2)*cos(xz.y*0.43-0.5)
            + 0.032*sin(xz.x*1.27+xz.y*0.71+2.1)
            + 0.018*sin(xz.x*2.5-xz.y*1.6+0.7);
  float ridge = smoothstep(9.0, 52.0, length(vec2(xz.x * 0.85, xz.y)));
  float hill = 0.55 * ridge * (0.55 + 0.45 * sin(xz.x * 0.15 + 1.7) * cos(xz.y * 0.12 + 0.4));
  return mound + outer*rip + hill + uGroundBias;
}
void main(){
  float spd = aParam.x, phase = aParam.y, size = aParam.z, alpha = aParam.w;
  float t = uTime;
  float g = snowGround(position.xz);
  float yrel = mod(position.y - g - t * spd, uSpan);
  float y = g + yrel;
  // A continuous low-frequency wind field: two independent noises advected
  // in different directions, plus a gust envelope and local eddies.
  float gust = 0.72 + 0.38 * sin(t * 0.23 + phase * 1.7 + position.x * 0.11);
  float wx = vnoise(vec2(position.x * 0.23 + t * 0.044, position.z * 0.19 - t * 0.031)) - 0.5;
  float wz = vnoise(vec2(position.x * 0.17 - t * 0.027 + 17.0, position.z * 0.21 + t * 0.036)) - 0.5;
  vec2 eddy = vec2(sin(t * 0.31 * spd * 4.0 + phase * 6.283 + position.z * 0.35),
                   cos(t * 0.27 * spd * 4.0 + phase * 5.1 + position.x * 0.29)) * uTurb;
  vec3 wp = vec3(position.x + wx * uWind * gust + eddy.x, y, position.z + wz * uWind * 0.55 * gust + eddy.y);
  float fadeIn = smoothstep(0.0, uSpan * 0.07, yrel);
  float fadeOut = 1.0 - smoothstep(uSpan * 0.92, uSpan, yrel);
  float groundFade = smoothstep(0.0, 0.040, yrel);
  // Sheltered by the canopy: fade inside a soft cone rather than passing
  // straight through the main tree and its ornaments.
  float pr = length(wp.xz);
  float crown = 1.48 * (1.0 - clamp((wp.y - 0.45) / 4.5, 0.0, 1.0)) + 0.16;
  float shelter = 1.0 - 0.88 * (1.0 - smoothstep(crown * 0.72, crown * 1.04, pr))
                    * smoothstep(0.35, 0.55, wp.y) * (1.0 - smoothstep(4.9, 5.4, wp.y));
  // Flakes catch a little warmth near the tree lights and stay cold-blue at
  // the edges — a cheap, constant-time colour transfer.
  float warmth = exp(-pr * 0.33) * 0.35;
  vec3 tint = mix(vec3(0.76, 0.86, 0.97), vec3(1.0, 0.90, 0.74), warmth);
  vAlpha = fadeIn * fadeOut * groundFade * shelter * alpha * uReveal;
  vec4 mv = modelViewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  float sz = size * mix(0.72, 1.06, clamp(yrel / uSpan, 0.0, 1.0)) * uPixelScale / max(0.8, -mv.z);
  gl_PointSize = clamp(sz, 1.15, 64.0);
}
`;
const SNOW_WORLD_FRAG = `
precision mediump float;
varying float vAlpha;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = (1.0 - smoothstep(0.35, 1.0, d)) * vAlpha;
  gl_FragColor = vec4(vec3(0.84, 0.92, 1.0), a);
}
`;
const SNOW_NEAR_VERT = `
uniform float uTime;
uniform float uPixelScale;
uniform float uReveal;
uniform float uSpan;
uniform float uBase;
uniform float uSpread;
attribute vec4 aParam;
varying float vAlpha;
varying float vWarm;
void main(){
  float spd = aParam.x, phase = aParam.y, size = aParam.z, alpha = aParam.w;
  float t = uTime;
  vec3 lp = position;
  float yrel = mod(lp.y - uBase * 0.0 - t * spd, uSpan);
  lp.y = uBase + yrel;
  lp.x *= uSpread;
  lp.x += 0.30 * sin(t * 0.19 + phase * 9.0 + lp.y * 0.7) + 0.18 * sin(t * 0.33 + phase * 15.0);
  lp.z += 0.20 * cos(t * 0.23 + phase * 7.0 + lp.x * 0.5);
  vec4 mv = vec4(lp, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uPixelScale / max(0.6, -mv.z), 3.0, 120.0);
  vWarm = 0.5 + 0.5 * sin(t * 0.11 + phase * 4.0);
  vAlpha = smoothstep(0.0, uSpan * 0.14, yrel) * (1.0 - smoothstep(uSpan * 0.86, uSpan, yrel))
         * alpha * uReveal;
}
`;
const SNOW_NEAR_FRAG = `
precision mediump float;
varying float vAlpha;
varying float vWarm;
void main(){
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  // Deliberately very soft: a large lens-bokeh disc with a clearer centre.
  float disc = 1.0 - smoothstep(0.62, 1.0, d);
  float core = 1.0 - smoothstep(0.0, 0.74, d);
  float a = (disc * 0.42 + core * 0.35) * vAlpha;
  vec3 tint = mix(vec3(0.80, 0.90, 1.0), vec3(1.0, 0.94, 0.82), 0.22 * vWarm);
  gl_FragColor = vec4(tint, a);
}
`;
const SPARKLE_VERT = `
uniform float uTime;
uniform float uPixelScale;
uniform float uReveal;
attribute vec3 aParam;
varying float vA;
varying vec3 vTint;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = sin(uTime * (0.55 + aParam.x * 2.7) + aParam.y * 6.283 + sin(uTime * 0.37 + aParam.y * 20.0) * 1.6);
  float glint = pow(max(tw, 0.0), 26.0);
  float r = length(position.xz);
  float warm = exp(-r * 0.72);
  vTint = mix(vec3(0.70, 0.86, 1.0), vec3(1.0, 0.84, 0.58), warm * 0.85);
  vA = glint * aParam.z * uReveal;
  gl_PointSize = clamp((0.020 + 0.030 * aParam.x) * uPixelScale / max(1.0, -mv.z), 1.0, 5.0);
}
`;
const SPARKLE_FRAG = `
precision mediump float;
varying float vA;
varying vec3 vTint;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float soft = 1.0 - smoothstep(0.0, 1.0, d);
  gl_FragColor = vec4(vTint, vA * soft);
}
`;

export function createChristmasWorld(options) {
  const THREE = options && options.THREE;
  const scene = options && options.scene;
  const renderer = options && options.renderer;
  const camera = options && options.camera;
  if (!THREE || !scene || !renderer) throw new Error('Christmas world needs THREE, scene and renderer');
  const mobile = !!options.mobile;
  const reduced = !!options.reduced;
  const rand = mulberry(mobile ? 7731 : 4271);
  const root = new THREE.Group();
  root.name = 'aurora-noel-world-v2';
  const textures = [];
  const shared = [];
  const uniformSets = [];
  let disposed = false;
  let time = 0;
  let prevFog = null;
  let layoutKey = '';
  let ageSeen = 0;

  /* --------------------------------------------------------------- lights */
  /* Only two extra lights: cold sky fill + a cold directional rim. The warm
     key and three point lights already come from Aurora Noël's own rig. */
  const hemi = new THREE.HemisphereLight(0x5b8bb8, 0x14212e, 0.56);
  root.add(hemi);
  const moon = new THREE.DirectionalLight(0xa6cceb, 0.68);
  moon.position.set(-5.5, 7.5, -6.0);
  root.add(moon);

  /* --------------------------------------------------------------- fog */
  prevFog = scene.fog || null;
  const FOG_COLOR = 0x081a2b;
  /* 9010 — lower mobile fog so navy sky/snow stay clean and pine tiers read. */
  scene.fog = new THREE.FogExp2(FOG_COLOR, mobile ? 0.012 : 0.018);

  /* -------------------------------------------------------------- snow */
  const discTex = makeDiscTexture(THREE, 0.95);
  if (discTex) textures.push(discTex);

  const makeParamAttr = (count, cfg) => {
    const a = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      a[i * 4] = cfg.speed[0] + rand() * (cfg.speed[1] - cfg.speed[0]);
      a[i * 4 + 1] = rand();
      a[i * 4 + 2] = cfg.size[0] + rand() * (cfg.size[1] - cfg.size[0]);
      a[i * 4 + 3] = cfg.alpha[0] + rand() * (cfg.alpha[1] - cfg.alpha[0]);
    }
    return new THREE.BufferAttribute(a, 4);
  };
  const makeWorldSnow = (count, xRange, zRange, yRange, cfg) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() * 2 - 1) * xRange;
      pos[i * 3 + 1] = yRange[0] + rand() * (yRange[1] - yRange[0]);
      pos[i * 3 + 2] = zRange[0] + rand() * (zRange[1] - zRange[0]);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aParam', makeParamAttr(count, cfg));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (yRange[0] + yRange[1]) * 0.5, (zRange[0] + zRange[1]) * 0.5),
      Math.max(xRange, yRange[1] - yRange[0]) * 2.2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SNOW_WORLD_VERT, fragmentShader: SNOW_WORLD_FRAG,
      uniforms: {
        uTime: { value: 0 }, uPixelScale: { value: 1000 }, uSpan: { value: cfg.span },
        uWind: { value: cfg.wind }, uTurb: { value: cfg.turb }, uReveal: { value: 1 },
        uGroundBias: { value: cfg.groundBias || 0 }
      },
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending
    });
    uniformSets.push(mat.uniforms);
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.name = 'world-snow-' + cfg.name;
    pts.renderOrder = 12;
    root.add(pts);
    return { pts, mat };
  };
  makeWorldSnow(mobile ? 150 : 300, mobile ? 4.0 : 8.5, [-2.5, 7.5], [0.10, 7.6], {
    name: 'mid', span: 7.6, speed: [0.42, 0.86], size: [0.030, 0.060], alpha: [0.42, 0.78],
    wind: 0.42, turb: 0.20, groundBias: 0.01
  });
  makeWorldSnow(mobile ? 340 : 840, mobile ? 8.5 : 21, [-28, 6.5], [0.10, 10.5], {
    name: 'far', span: 10.5, speed: [0.16, 0.42], size: [0.034, 0.066], alpha: [0.16, 0.36],
    wind: 0.26, turb: 0.11, groundBias: 0.22
  });
  {
    const count = mobile ? 12 : 26;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const nearHalfX = mobile ? 1.15 : 2.7;
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() * 2 - 1) * nearHalfX;
      pos[i * 3 + 1] = rand() * 5.2;
      pos[i * 3 + 2] = -2.3 - rand() * 2.2;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const cfg = { speed: [0.36, 0.66], size: mobile ? [0.026, 0.045] : [0.040, 0.074], alpha: [0.26, 0.50] };
    g.setAttribute('aParam', makeParamAttr(count, cfg));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -3), 8);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SNOW_NEAR_VERT, fragmentShader: SNOW_NEAR_FRAG,
      uniforms: { uTime: { value: 0 }, uPixelScale: { value: 1000 }, uReveal: { value: 1 }, uSpan: { value: 5.2 }, uBase: { value: 0 }, uSpread: { value: 1 } },
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending
    });
    uniformSets.push(mat.uniforms);
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 32;
    root.add(pts);
    var nearSnow = pts;
  }

  /* -------------------------------------------------- follow-camera near prop */
  const nearRoot = new THREE.Group();
  nearRoot.name = 'noel-near-prop';
  root.add(nearRoot);
  if (nearSnow) nearRoot.add(nearSnow);
  let boughL = null, boughR = null;

  /* ------------------------------------------------------------- snowfield */
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x9db3c4, roughness: 0.90, metalness: 0.0, vertexColors: true,
    envMapIntensity: 0.30, fog: true
  });
  shared.push(groundMat);
  {
    const segX = mobile ? 52 : 104;
    const segZ = mobile ? 42 : 80;
    const geo = new THREE.PlaneGeometry(mobile ? 64 : 108, 112, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -30);
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundHeight(x, z));
      const r = Math.hypot(x, z);
      const warm = Math.exp(-r * r / 4.2) * 0.72;
      // Cool hollows on drift lee-sides, a honeyed undertone under the tree.
      const driftShade = 0.5 + 0.5 * Math.sin(x * 0.58 + 1.2) * Math.cos(z * 0.43 - 0.5);
      const cold = 0.80 + 0.14 * driftShade;
      colors[i * 3] = cold + 0.20 * warm;
      colors[i * 3 + 1] = cold + 0.045 * warm;
      colors[i * 3 + 2] = cold * 1.06 - 0.20 * warm;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, groundMat);
    ground.name = 'noel-drift-field';
    ground.receiveShadow = false;
    root.add(ground);
  }

  /* Warm reflected pool: additive mesh that hugs the actual terrain height,
     so light pools in the drift hollows instead of floating as a decal. */
  let halo = null;
  {
    const R = 3.6, seg = 40;
    const g = new THREE.CircleGeometry(R, seg, 0, TAU);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundHeight(x, z) + 0.022);
      const d = Math.hypot(x, z) / R;
      const fall = Math.pow(Math.max(0, 1 - d), 2.4);
      cols[i * 3] = 0.34 * fall;
      cols[i * 3 + 1] = 0.185 * fall;
      cols[i * 3 + 2] = 0.065 * fall;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const m = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    shared.push(m);
    halo = new THREE.Mesh(g, m);
    halo.renderOrder = 2;
    halo.frustumCulled = false;
    root.add(halo);
  }

  /* Warm spilling contact glow. Deliberately additive and tiny: the old broad
     dark quads read as grey/black smears on the moonlit snow. */
  {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({
      map: discTex || null, transparent: true, opacity: 0.15, depthWrite: false,
      color: 0xffb66a, blending: THREE.AdditiveBlending, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    m.visible = !!discTex;
    if (discTex) shared.push(m);
    const gifts = CHRISTMAS_GIFTS.concat(SECONDARY_GIFTS);
    const inst = new THREE.InstancedMesh(geo, m, gifts.length + 1);
    inst.frustumCulled = false;
    inst.renderOrder = 1;
    const dm = new THREE.Object3D();
    for (let i = 0; i < gifts.length; i++) {
      const source = gifts[i];
      const g = i < CHRISTMAS_GIFTS.length ? placeChristmasGift(source, i, mobile) : source;
      const gy = groundHeight(g.x, g.z);
      dm.position.set(g.x - 0.045, gy + 0.016, g.z + 0.035);
      dm.rotation.set(0, g.yaw || 0, 0);
      dm.scale.set(g.hx * 2.9 + 0.16, 1, g.hz * 2.9 + 0.20);
      dm.updateMatrix();
      inst.setMatrixAt(i, dm.matrix);
    }
    dm.position.set(0, groundHeight(0, 0) + 0.012, 0);
    dm.rotation.set(0, 0, 0);
    dm.scale.set(4.2, 1, 3.2);
    dm.updateMatrix();
    inst.setMatrixAt(gifts.length, dm.matrix);
    inst.instanceMatrix.needsUpdate = true;
    inst.name = 'noel-contact-glow';
    root.add(inst);
  }

  /* ---------------------------------------------------------- trees (3D) */
  const pineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.86, metalness: 0.0, vertexColors: true,
    flatShading: true, envMapIntensity: 0.30, fog: true,
    emissive: 0x173b4a, emissiveIntensity: 0.52
  });
  shared.push(pineMat);
  const pineGeoA = makePineGeometry(THREE, 11.3, { tiers: 5, radius: 0.315, trunkH: 0.14, snow: 0.025 });
  const pineGeoB = makePineGeometry(THREE, 47.1, { tiers: 4, radius: 0.375, trunkH: 0.11, snow: -0.025 });
  const pineGeoC = makePineGeometry(THREE, 83.7, { tiers: 6, radius: 0.285, trunkH: 0.16, snow: 0.085 });
  const pineGeos = [pineGeoA, pineGeoB, pineGeoC];

  const addPines = (trees, name) => {
    const byVariant = [[], [], []];
    for (const t of trees) byVariant[t.v % 3].push(t);
    for (let v = 0; v < pineGeos.length; v++) {
      const list = byVariant[v];
      if (!list.length) continue;
      const inst = new THREE.InstancedMesh(pineGeos[v], pineMat, list.length);
      inst.name = 'noel-pines-' + name + '-' + v;
      inst.frustumCulled = false;
      const dm = new THREE.Object3D();
      const col = new THREE.Color();
      const cold = new THREE.Color(0x587b98);
      const farMix = name === 'far-b' ? 0.27 : (name === 'far-a' ? 0.14 : 0);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const gy = groundHeight(t.x, t.z);
        dm.position.set(t.x, gy - 0.035, t.z);
        dm.rotation.set(0, t.rot, 0);
        dm.scale.set(t.h * t.wide, t.h, t.h * t.wide);
        dm.updateMatrix();
        inst.setMatrixAt(i, dm.matrix);
        const g = t.tint || 1;
        col.setRGB(g * (0.86 + 0.12 * rand()), g * (0.93 + 0.08 * rand()), g * (0.96 + 0.08 * rand()));
        if (farMix) col.lerp(cold, farMix);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      root.add(inst);
    }
  };
  const makeTree = (x, z, h, wide, tint) => ({ x, z, h, wide, tint, v: Math.min(2, Math.floor(rand() * 3)), rot: rand() * TAU });
  {
    // A handful of small bog cedars around the clearing (mid-ground).
    const grove = mobile
      ? [[-3.05, 0.35, 1.30], [3.55, -2.60, 1.48], [-1.55, -3.65, 1.85]]
      : [[-3.20, -1.35, 1.85], [5.05, -2.85, 2.05], [-4.75, -3.10, 2.35], [4.85, -4.25, 2.15], [-2.80, -4.90, 1.80], [6.30, -1.85, 1.70]];
    addPines(grove.map((p) => makeTree(p[0], p[1], p[2], 0.90 + 0.12 * rand(), 0.95 + 0.08 * rand())), 'grove');
  }
  {
    // Layer 1 — dark near wood, flanking the clearing; never in front of it.
    const list = [];
    const n = mobile ? 9 : 18;
    const xr = mobile ? 5.4 : 18;
    for (let i = 0; i < n; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      const x = side * (2.45 + rand() * (xr - 2.45));
      const z = -10.5 - rand() * 10.5;
      list.push(makeTree(x, z, 1.55 + rand() * 1.35, 0.82 + rand() * 0.36, 0.88 + 0.10 * rand()));
    }
    addPines(list, 'mid');
  }
  {
    // Layer 2 — receding conifers, a colder tint and slightly longer silhouettes.
    const list = [];
    const n = mobile ? 16 : 40;
    const xr = mobile ? 8.0 : 30;
    for (let i = 0; i < n; i++) {
      list.push(makeTree((rand() * 2 - 1) * xr, -22 - rand() * 14, 2.25 + rand() * 1.75, 0.80 + rand() * 0.36, 0.92 + 0.08 * rand()));
    }
    addPines(list, 'far-a');
  }
  {
    // Layer 3 — farthest fine forest, kept short so it hugs the horizon under
    // the aurora instead of growing into the sky.
    const list = [];
    const n = mobile ? 24 : 58;
    const xr = mobile ? 10.5 : 48;
    for (let i = 0; i < n; i++) {
      list.push(makeTree((rand() * 2 - 1) * xr, -38 - rand() * 26, 2.7 + rand() * 2.15, 0.82 + rand() * 0.34, 0.96 + 0.06 * rand()));
    }
    addPines(list, 'far-b');
  }
  {
    /* v9008 — out-of-focus far wood: one procedural alpha texture, one
       Points draw call, fewer sprites on mobile. Fog + this layer do the
       depth-of-field read without any full-screen post pass. */
    const blurTex = makeBlurForestTexture(THREE);
    if (blurTex) {
      textures.push(blurTex);
      const count = mobile ? 14 : 30;
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        const x = (rand() * 2 - 1) * (mobile ? 10.5 : 25);
        const z = -34 - rand() * (mobile ? 9 : 15);
        pos[i * 3] = x;
        pos[i * 3 + 1] = groundHeight(x, z) + 2.8 + rand() * 1.1;
        pos[i * 3 + 2] = z;
        const v = 0.66 + rand() * 0.25;
        col[i * 3] = v * 0.82; col[i * 3 + 1] = v * 0.92; col[i * 3 + 2] = v;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        map: blurTex, size: mobile ? 6.2 : 7.8, sizeAttenuation: true, transparent: true,
        opacity: mobile ? 0.21 : 0.26, depthWrite: false, vertexColors: true,
        alphaTest: 0.018, fog: true, toneMapped: false
      });
      const points = new THREE.Points(geo, mat);
      points.name = 'noel-blurred-forest-bokeh';
      points.frustumCulled = false;
      points.renderOrder = -1;
      root.add(points);
    }
  }

  /* --------------------------------------------------- snow stones + ice */
  const rockGeo = makeRockGeometry(THREE, 3.7);
  {
    const rockSpots = mobile
      ? [[-2.55, 1.75, 0.24], [1.95, -1.55, 0.30], [-1.45, -3.25, 0.34]]
      : [[-3.15, 0.35, 0.34], [2.75, -1.45, 0.42], [-3.75, -2.55, 0.38], [3.40, -3.15, 0.46], [1.45, -3.65, 0.26]];
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0, vertexColors: true, flatShading: true, envMapIntensity: 0.25, fog: true });
    shared.push(mat);
    const inst = new THREE.InstancedMesh(rockGeo, mat, rockSpots.length);
    inst.frustumCulled = false;
    const dm = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < rockSpots.length; i++) {
      const [x, z, s] = rockSpots[i];
      dm.position.set(x, groundHeight(x, z) - 0.04, z);
      dm.rotation.set(0, rand() * TAU, 0);
      dm.scale.set(s * (1.0 + 0.3 * rand()), s * (0.85 + 0.25 * rand()), s * (0.85 + 0.3 * rand()));
      dm.updateMatrix();
      inst.setMatrixAt(i, dm.matrix);
      const k = 0.88 + 0.14 * rand();
      col.setRGB(k, k, k * 1.03);
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.name = 'noel-snow-stones';
    root.add(inst);

    // Ice crystal shards catch the tree light; low geometry, shared shader.
    const iceGeo = new THREE.OctahedronGeometry(1, 0);
    iceGeo.scale(0.24, 1.0, 0.24);
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xc7e9f1, roughness: 0.10, metalness: 0.0, transparent: true, opacity: 0.58,
      emissive: 0x1a414d, emissiveIntensity: 0.40, envMapIntensity: 1.3, clearcoat: 1.0, clearcoatRoughness: 0.1,
      depthWrite: false, fog: true
    });
    shared.push(iceMat);
    const clusters = mobile
      ? [[2.05, 0.45], [-1.72, -2.25], [1.45, -3.35]]
      : [[2.95, 0.85], [-3.05, 0.05], [3.55, -1.65], [-3.65, -2.30], [1.90, -3.30]];
    const shards = [];
    for (const [cx, cz] of clusters) {
      const k = 2 + (rand() > 0.55 ? 1 : 0);
      for (let j = 0; j < k; j++) {
        shards.push({
          x: cx + (rand() - 0.5) * 0.34, z: cz + (rand() - 0.5) * 0.30,
          h: 0.12 + rand() * 0.16, rx: (rand() - 0.5) * 0.45, rz: (rand() - 0.5) * 0.45, ry: rand() * TAU
        });
      }
    }
    const ice = new THREE.InstancedMesh(iceGeo, iceMat, shards.length);
    ice.frustumCulled = false;
    ice.renderOrder = 3;
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      dm.position.set(s.x, groundHeight(s.x, s.z) + s.h * 0.46, s.z);
      dm.rotation.set(s.rx, s.ry, s.rz);
      dm.scale.set(s.h * (0.75 + 0.45 * rand()), s.h, s.h * (0.75 + 0.45 * rand()));
      dm.updateMatrix();
      ice.setMatrixAt(i, dm.matrix);
    }
    ice.instanceMatrix.needsUpdate = true;
    ice.name = 'noel-ice-shards';
    root.add(ice);
  }

  /* ------------------------------------------------------------ snow glints */
  {
    const count = mobile ? 170 : 420;
    const pos = new Float32Array(count * 3);
    const prm = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 0.8 + Math.pow(rand(), 0.72) * (mobile ? 5.2 : 7.8);
      const a = rand() * TAU;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9 + 0.4;
      pos[i * 3] = x; pos[i * 3 + 1] = groundHeight(x, z) + 0.018; pos[i * 3 + 2] = z;
      prm[i * 3] = rand(); prm[i * 3 + 1] = rand(); prm[i * 3 + 2] = 0.35 + 0.65 * rand();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aParam', new THREE.BufferAttribute(prm, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 12);
    const m = new THREE.ShaderMaterial({
      vertexShader: SPARKLE_VERT, fragmentShader: SPARKLE_FRAG,
      uniforms: { uTime: { value: 0 }, uPixelScale: { value: 1000 }, uReveal: { value: 1 } },
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending
    });
    uniformSets.push(m.uniforms);
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    pts.name = 'noel-snow-glints';
    root.add(pts);
    var glintsMat = m;
  }

  /* -------------------------------------------------------------- cabins */
  {
    const hutMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0, vertexColors: true, flatShading: true, envMapIntensity: 0.2, fog: true });
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffc576, toneMapped: false, fog: true });
    const doorMat = new THREE.MeshBasicMaterial({ color: 0x05090d, toneMapped: true, fog: true });
    shared.push(hutMat, winMat, doorMat);
    const winGeo = new THREE.PlaneGeometry(1, 1);
    const glowMat = new THREE.SpriteMaterial({
      map: discTex, color: 0xffb45e, transparent: true, opacity: 0.30, depthWrite: false,
      depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false, fog: false
    });
    if (discTex) shared.push(glowMat);
    const huts = mobile
      ? [{ x: -3.45, z: -24.0, s: 2.05, v: 0 }, { x: 3.55, z: -28.5, s: 2.25, v: 1 }]
      : [{ x: -8.1, z: -26.0, s: 2.35, v: 0 }, { x: 9.6, z: -30.0, s: 2.55, v: 1 }, { x: -15.2, z: -36.0, s: 2.65, v: 0 }, { x: 15.7, z: -38.0, s: 2.50, v: 1 }];
    const hg = [makeHutGeometry(THREE, 5.1), makeHutGeometry(THREE, 23.7)];
    for (const h of huts) {
      const grp = new THREE.Group();
      grp.position.set(h.x, groundHeight(h.x, h.z) - 0.03, h.z);
      grp.rotation.y = (rand() - 0.5) * 0.55 + (h.x < 0 ? 0.16 : -0.16);
      grp.scale.setScalar(h.s);
      const body = new THREE.Mesh(hg[h.v], hutMat);
      grp.add(body);
      // Front facade (+z): two small warm panes and a dark door.
      // Children live in the hut's local (unscaled) units; grp.scale applies
      // to the whole cabin exactly once.
      const frontZ = 0.36 + 0.012;
      for (const sx of [-0.27, 0.27]) {
        const win = new THREE.Mesh(winGeo, winMat);
        win.position.set(sx, 0.39, frontZ);
        win.scale.set(0.135, 0.155, 1);
        grp.add(win);
      }
      const door = new THREE.Mesh(winGeo, doorMat);
      door.position.set(0, 0.25, frontZ);
      door.scale.set(0.115, 0.30, 1);
      grp.add(door);
      // One restrained warm halo around the windows, not a bloom pass.
      for (const sx of [-0.27, 0.27]) {
        if (!discTex) break;
        const sp = new THREE.Sprite(glowMat);
        sp.position.set(sx, 0.39, frontZ + 0.02);
        sp.scale.set(0.52, 0.48, 1);
        sp.renderOrder = 8;
        grp.add(sp);
      }
      grp.name = 'noel-cabin';
      root.add(grp);
    }
  }

  /* One interactive forest keep, built from shared low-cost primitives. It sits
     in the right-rear snowfield, clear of the hero tree and clickable gifts. */
  let cabinPick = null, cabinRef = null, cabinWindowMat = null, cabinDoorLampMat = null, cabinGlowMat = null;
  let doorPivot = null, doorPick = null, windowPick = null, shutterLeft = null, shutterRight = null;
  let windowWarmTex = null, windowSilhouetteTex = null, windowMode = 0, doorOpen = false;
  let doorAngle = 0, shutterOpen = 1;
  let snowmanWorldPos = null;
  function applyWindowLook() {
    if (!cabinWindowMat) return;
    const tex = windowMode === 2 ? null : (windowMode === 1 ? windowSilhouetteTex : windowWarmTex);
    if (cabinWindowMat.map !== tex) { cabinWindowMat.map = tex; cabinWindowMat.needsUpdate = true; }
    if (windowMode === 2) cabinWindowMat.color.setRGB(0.17, 0.21, 0.29);
    else cabinWindowMat.color.setRGB(1, 1, 1);
  }
  const propRefs = { fenceMesh: null, globes: null, haloMat: null, snowman: null, barrels: null, barrelSpots: null };
  {
    const cabin = new THREE.Group();
    cabin.name = 'noel-interactive-cabin';
    /* Generous forest keep (~1.5× the old model), pushed a little right and
       deeper into the snowfield so the hero tree and orbit ring stay clear. */
    /* 9010 — portrait ensemble: keep the warmly lit cabin tucked beside the
       tree (not pushed off the narrow FOV), with a smaller roof line. */
    const cx = mobile ? 2.06 : 3.88;
    const cz = mobile ? -1.72 : -1.68;
    cabin.position.set(cx, groundHeight(cx, cz) + 0.005, cz);
    cabin.rotation.y = mobile ? -0.18 : -0.30;
    /* v9009 — readable forest keep: 1.29× the v9008 desktop kit and 1.30×
       on compact screens, with its porch now parented to the same rig. */
    cabin.scale.setScalar(mobile ? 0.78 : 1.16);
    cabinRef = cabin;

    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3021, roughness: 0.84, metalness: 0.02 });
    const woodDark = new THREE.MeshStandardMaterial({ color: 0x241711, roughness: 0.92 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x473b3a, roughness: 0.78 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xdcebf4, roughness: 0.78, metalness: 0.0 });
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd58d, toneMapped: false });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe3a6, toneMapped: false });
    cabinWindowMat = windowMat; cabinDoorLampMat = lampMat;
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x24513b, roughness: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8ad62, roughness: 0.32, metalness: 0.72 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x8a4e2e, roughness: 0.78, metalness: 0.02 });
    const interiorMat = new THREE.MeshBasicMaterial({ color: 0xffb75c, toneMapped: false });
    const interiorLightMat = new THREE.MeshBasicMaterial({ color: 0xffe6aa, toneMapped: false });
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const mesh = (geo, mat, x, y, z, name) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (name) m.name = name;
      cabin.add(m);
      return m;
    };
    const canvasTex = (draw) => {
      try {
        if (typeof document === 'undefined') return null;
        const cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        const ctx = cv.getContext('2d');
        if (!ctx) return null;
        draw(ctx);
        const tex = new THREE.CanvasTexture(cv);
        if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
        textures.push(tex);
        return tex;
      } catch (err) { return null; }
    };
    windowWarmTex = canvasTex((ctx) => {
      const g = ctx.createRadialGradient(64, 48, 6, 64, 64, 86);
      g.addColorStop(0, '#fff0bf'); g.addColorStop(0.5, '#ffd17c'); g.addColorStop(1, '#e69a4a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = 'rgba(255,244,206,.75)'; ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, 116, 116);
    });
    windowSilhouetteTex = canvasTex((ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, '#ffe2a1'); g.addColorStop(0.72, '#ffc26d'); g.addColorStop(1, '#dc8b49');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'rgba(255,247,214,.85)';
      for (const [x, y, r] of [[26, 26, 2.2], [91, 20, 1.8], [103, 46, 2], [41, 53, 1.5]]) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#5a3322';
      ctx.beginPath(); ctx.moveTo(64, 30); ctx.lineTo(98, 110); ctx.lineTo(30, 110); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(64, 54); ctx.lineTo(104, 120); ctx.lineTo(24, 120); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3e271d'; ctx.fillRect(60, 101, 8, 17);
      ctx.fillStyle = '#ffe8ad'; ctx.beginPath(); ctx.arc(64, 29, 4, 0, Math.PI * 2); ctx.fill();
    });
    if (windowWarmTex) {
      windowMat.map = windowWarmTex;
      windowMat.color.setRGB(1, 1, 1);
      windowMat.needsUpdate = true;
    }
    mesh(box(1.34, 0.08, 1.02), new THREE.MeshStandardMaterial({ color: 0x5d6264, roughness: 0.95 }), 0, 0.04, 0, 'cabin-stone-foot');
    mesh(box(1.24, 0.72, 0.92), wood, 0, 0.44, 0, 'cabin-log-body');
    // Timber courses: a handful of slim shared ribs, not a texture or extra draw call per log.
    for (let i = 0; i < 4; i++) mesh(box(1.27, 0.023, 0.94), woodDark, 0, 0.19 + i * 0.17, 0, 'cabin-timber-course');

    // Front/back gables (one extruded pentagon shared by both ends).
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-0.62, 0); gableShape.lineTo(0, 0.38); gableShape.lineTo(0.62, 0); gableShape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.92, bevelEnabled: false, curveSegments: 1 });
    gableGeo.translate(0, 0, -0.46);
    mesh(gableGeo, wood, 0, 0.80, 0, 'cabin-gables');

    const roofGeo = box(0.83, 0.065, 1.10);
    const snowRoofGeo = box(0.78, 0.055, 1.06);
    const roofL = mesh(roofGeo, roofMat, -0.34, 0.985, 0, 'cabin-roof-left'); roofL.rotation.z = 0.54;
    const roofR = mesh(roofGeo, roofMat, 0.34, 0.985, 0, 'cabin-roof-right'); roofR.rotation.z = -0.54;
    const snowL = mesh(snowRoofGeo, snowMat, -0.34, 1.025, 0, 'cabin-snow-left'); snowL.rotation.z = 0.54;
    const snowR = mesh(snowRoofGeo, snowMat, 0.34, 1.025, 0, 'cabin-snow-right'); snowR.rotation.z = -0.54;
    mesh(box(0.12, 0.065, 1.12), snowMat, 0, 1.19, 0, 'cabin-ridge-snow');

    mesh(box(0.18, 0.46, 0.18), woodDark, 0.36, 1.14, -0.20, 'cabin-chimney');
    mesh(box(0.25, 0.075, 0.25), snowMat, 0.36, 1.40, -0.20, 'cabin-chimney-snow');

    // Warm window with mullions on the front facade (+Z).
    mesh(box(0.37, 0.35, 0.035), woodDark, -0.31, 0.51, 0.466, 'cabin-window-frame');
    mesh(box(0.30, 0.28, 0.022), windowMat, -0.31, 0.51, 0.49, 'cabin-window-light');
    mesh(box(0.026, 0.29, 0.028), woodDark, -0.31, 0.51, 0.505, 'cabin-window-mullion-v');
    mesh(box(0.31, 0.025, 0.028), woodDark, -0.31, 0.51, 0.505, 'cabin-window-mullion-h');
    // Hinged front door: warm interior backing is revealed when the leaf swings.
    mesh(box(0.24, 0.455, 0.012), interiorMat, 0.29, 0.31, 0.4615, 'cabin-door-interior');
    mesh(box(0.075, 0.15, 0.014), interiorLightMat, 0.255, 0.35, 0.469, 'cabin-interior-lamp');
    mesh(new THREE.ConeGeometry(0.052, 0.14, 6), greenMat, 0.32, 0.31, 0.476, 'cabin-interior-tree');
    mesh(box(0.035, 0.51, 0.045), woodDark, 0.135, 0.31, 0.476, 'cabin-door-frame');
    mesh(box(0.34, 0.035, 0.05), woodDark, 0.29, 0.575, 0.48, 'cabin-door-lintel');
    doorPivot = new THREE.Group();
    doorPivot.name = 'cabin-door-hinge';
    doorPivot.position.set(0.155, 0.31, 0.489);
    doorPivot.userData.dynamic = true;
    cabin.add(doorPivot);
    const doorLeaf = new THREE.Mesh(box(0.275, 0.50, 0.03), doorMat);
    doorLeaf.position.set(0.14, 0, 0); doorLeaf.name = 'cabin-door'; doorPivot.add(doorLeaf);
    for (const py of [0.115, -0.115]) {
      const inset = new THREE.Mesh(box(0.185, 0.155, 0.012), wood);
      inset.position.set(0.14, py, 0.018); doorPivot.add(inset);
    }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), goldMat);
    knob.position.set(0.248, 0.015, 0.034); doorPivot.add(knob);
    const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.017, 6, 16), greenMat);
    wreath.position.set(0.14, 0.05, 0.033); doorPivot.add(wreath);
    for (const [bx, by] of [[0.14, 0.128], [0.095, 0.095], [0.185, 0.095], [0.14, 0.02]]) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), goldMat);
      berry.position.set(bx, by, 0.049); doorPivot.add(berry);
    }
    const bow = new THREE.Mesh(box(0.07, 0.04, 0.022), goldMat);
    bow.position.set(0.14, -0.005, 0.043); doorPivot.add(bow);
    mesh(new THREE.SphereGeometry(0.048, 10, 8), lampMat, 0.29, 0.63, 0.50, 'cabin-door-lamp');
    // Hand-sized sign above the door: the wordless honey glow reads as "come in".
    mesh(box(0.22, 0.065, 0.03), woodDark, 0.29, 0.74, 0.48, 'cabin-sign');
    mesh(box(0.12, 0.018, 0.034), goldMat, 0.29, 0.74, 0.50, 'cabin-sign-inlay');

    // Hinged slatted shutters: open to reveal either warm glass or the silhouetted tree.
    const shutter = (dir, hx) => {
      const pivot = new THREE.Group();
      pivot.position.set(hx, 0.51, 0.503);
      pivot.userData.dynamic = true;
      cabin.add(pivot);
      const panel = new THREE.Mesh(box(0.145, 0.37, 0.026), greenMat);
      panel.position.x = dir * 0.0725; pivot.add(panel);
      for (let j = 0; j < 5; j++) {
        const slat = new THREE.Mesh(box(0.115, 0.012, 0.014), goldMat);
        slat.position.set(dir * 0.0725, -0.125 + j * 0.062, 0.019); pivot.add(slat);
      }
      return pivot;
    };
    shutterLeft = shutter(1, -0.495);
    shutterRight = shutter(-1, -0.125);
    shutterLeft.rotation.y = shutterRight.rotation.y = 0;
    shutterLeft.userData.closedAngle = -1.42;
    shutterRight.userData.closedAngle = 1.42;

    // Firewood stack at the left gable, flower box under the front window.
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3 - (row % 2); col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.27, 6), row === 1 ? wood : doorMat);
        log.rotation.x = Math.PI / 2;
        log.position.set(-0.73 + col * 0.072 + (row % 2) * 0.035, 0.125 + row * 0.067, 0.26 + (col % 2) * 0.027);
        log.name = 'cabin-firewood'; cabin.add(log);
      }
    }
    mesh(box(0.36, 0.055, 0.085), woodDark, -0.31, 0.305, 0.548, 'cabin-flowerbox');
    for (let k = 0; k < 5; k++) {
      const bloom = mesh(new THREE.IcosahedronGeometry(0.039, 0), k % 2 ? greenMat : goldMat,
        -0.455 + k * 0.072, 0.355 + (k % 2) * 0.018, 0.56, 'cabin-flowerbox-bloom');
      bloom.scale.set(1.1, 0.8, 1);
    }

    // Eave lantern string: one tiny additive Points draw call.
    if (discTex) {
      const lp = [], lc = [];
      const bulbs = mobile ? 11 : 17;
      for (let i = 0; i < bulbs; i++) {
        const t = i / (bulbs - 1);
        lp.push(-0.58 + t * 1.16, 0.915 - Math.sin(Math.PI * t) * 0.055, 0.615);
        const warm = 0.72 + 0.28 * Math.sin(i * 2.1 + 0.4);
        lc.push(1.0, 0.68 + 0.17 * warm, 0.36 + 0.2 * warm);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
      const lm = new THREE.PointsMaterial({
        map: discTex, vertexColors: true, size: mobile ? 0.075 : 0.062, sizeAttenuation: true,
        transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending,
        toneMapped: false, fog: false
      });
      const string = new THREE.Points(lg, lm);
      string.name = 'cabin-eave-lights'; string.frustumCulled = false; string.renderOrder = 5;
      cabin.add(string);
      mesh(box(1.16, 0.012, 0.015), woodDark, 0, 0.919, 0.618, 'cabin-eave-lamp-wire');
    }

    // Icicles beneath both snowy eaves: a single instanced mesh.
    const iceGeo = new THREE.ConeGeometry(0.022, 0.14, 5);
    iceGeo.rotateX(Math.PI);
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xc7e8fa, roughness: 0.2, metalness: 0.08, transparent: true, opacity: 0.82 });
    const iceCount = mobile ? 10 : 18;
    const icicles = new THREE.InstancedMesh(iceGeo, iceMat, iceCount);
    icicles.name = 'cabin-icicles';
    const iceDummy = new THREE.Object3D();
    for (let i = 0; i < iceCount; i++) {
      const side = i % 2 ? -1 : 1;
      iceDummy.position.set(side * (0.57 + (i % 3) * 0.020), 0.915 - (i % 3) * 0.010, -0.42 + (i * 0.113) % 0.84);
      iceDummy.scale.set(1, 0.65 + ((i * 7) % 5) * 0.12, 1);
      iceDummy.rotation.set(0, 0, 0); iceDummy.updateMatrix();
      icicles.setMatrixAt(i, iceDummy.matrix);
    }
    icicles.instanceMatrix.needsUpdate = true;
    cabin.add(icicles);

    if (discTex) {
      const haloMat = new THREE.MeshBasicMaterial({
        map: discTex, transparent: true, opacity: 0.30, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false, fog: false
      });
      const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3.0), haloMat);
      floorGlow.rotation.x = -Math.PI / 2;
      floorGlow.position.set(0, 0.018, 0.34);
      floorGlow.renderOrder = 3;
      cabin.add(floorGlow);

      const glowMat = new THREE.SpriteMaterial({
        map: discTex, color: 0xffc56e, transparent: true, opacity: 0.34,
        depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false
      });
      cabinGlowMat = glowMat;
    for (const [gx, gy, gz, gs] of [[-0.31, 0.51, 0.53, 0.82], [0.29, 0.63, 0.54, 0.46]]) {
        const sp = new THREE.Sprite(glowMat);
        sp.position.set(gx, gy, gz);
        sp.scale.set(gs, gs * 0.86, 1);
        sp.renderOrder = 6;
        cabin.add(sp);
      }
    }

    // Small roof snow-clumps catch the icy sky fill without extra lights.
    for (let i = 0; i < 4; i++) {
      const clump = mesh(new THREE.IcosahedronGeometry(0.085 + i * 0.012, 0), snowMat, -0.45 + i * 0.28, 0.915 - Math.abs(i - 1.5) * 0.11, 0.38 + (i % 2) * 0.10, 'cabin-eave-snow');
      clump.scale.set(1.6, 0.55, 1.0);
    }

    // Invisible ray proxy; generous enough for fingers on mobile.
    cabinPick = new THREE.Mesh(box(1.46, 1.44, 1.18), new THREE.MeshBasicMaterial({ visible: false }));
    cabinPick.position.set(0, 0.73, 0);
    cabinPick.visible = false;
    cabinPick.name = 'cabin-ray-proxy';
    cabin.add(cabinPick);
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    doorPick = new THREE.Mesh(box(0.31, 0.54, 0.10), proxyMat);
    doorPick.position.set(0.29, 0.31, 0.57); doorPick.visible = false; doorPick.name = 'cabin-door-ray-proxy';
    cabin.add(doorPick);
    windowPick = new THREE.Mesh(box(0.46, 0.40, 0.10), proxyMat);
    windowPick.position.set(-0.31, 0.51, 0.57); windowPick.visible = false; windowPick.name = 'cabin-window-ray-proxy';
    cabin.add(windowPick);
    root.add(cabin);
  }
  function pickCabin(raycaster) {
    if (!cabinPick) return null;
    const hit = raycaster.intersectObject(cabinPick, false)[0];
    return hit ? { type: 'cabin', mesh: cabinPick, distance: hit.distance, point: hit.point } : null;
  }

  /* v9008 — 平安果雕塑: a lacquered crystal-red apple with gold ribbon, bow,
     leaf, snow cap, plinth and a soft base halo. Entirely procedural (no
     network dependency); ~1.0× the cabin height. It wakes with the dressing
     phase and can be spun with a brief star-dust reply. */
  let appleRoot = null, appleSpin = null, applePick = null, appleGlowMat = null;
  let appleTurn = 0, appleShown = 0, appleStartAngle = 0.22, appleTargetAngle = 0.22;
  let appleX = 0, appleZ = 0, appleGround = 0, appleBaseScale = 1;
  const APPLE_TURN = 0.90;
  {
    /* 9010 — the apple sits at the right-front of the tree, where its warm
       ruby glow reads clearly in portrait instead of hiding behind the keep. */
    appleX = mobile ? 1.80 : 2.42;
    appleZ = mobile ? 0.74 : -2.58;
    appleBaseScale = mobile ? 0.64 : 0.88;
    appleGround = groundHeight(appleX, appleZ) + 0.012;
    appleRoot = new THREE.Group();
    appleRoot.name = 'noel-peace-apple';
    appleRoot.position.set(appleX, appleGround, appleZ);
    appleRoot.rotation.y = mobile ? -0.16 : -0.20;
    appleRoot.visible = false;
    root.add(appleRoot);
    const appleReveal = new THREE.Group();
    appleRoot.add(appleReveal);
    appleSpin = new THREE.Group();
    appleSpin.rotation.y = appleStartAngle;
    appleReveal.add(appleSpin);

    const profile = [
      [0.00, 0.19], [0.10, 0.21], [0.29, 0.27], [0.44, 0.40],
      [0.52, 0.56], [0.55, 0.72], [0.53, 0.88], [0.47, 1.02],
      [0.37, 1.14], [0.24, 1.22], [0.12, 1.25], [0.045, 1.24], [0.0, 1.27]
    ];
    const radiusAt = (y) => {
      for (let i = 1; i < profile.length; i += 1) {
        if (y <= profile[i][1]) {
          const a = profile[i - 1], b = profile[i];
          return a[0] + (b[0] - a[0]) * ((y - a[1]) / Math.max(0.0001, b[1] - a[1]));
        }
      }
      return 0.04;
    };
    const lacquer = new THREE.MeshPhysicalMaterial({
      color: 0xb91f2d, roughness: 0.19, metalness: 0.20, clearcoat: 1,
      clearcoatRoughness: 0.11, sheen: 0.65, sheenColor: new THREE.Color(0xff9a70),
      sheenRoughness: 0.3, emissive: new THREE.Color(0x2c070c), emissiveIntensity: 0.30,
      envMapIntensity: 1.10
    });
    const gold = new THREE.MeshPhysicalMaterial({
      color: 0xe7b45d, roughness: 0.24, metalness: 0.72, clearcoat: 0.70,
      clearcoatRoughness: 0.18, sheen: 0.70, sheenColor: new THREE.Color(0xffedc7)
    });
    const leafMat = new THREE.MeshPhysicalMaterial({
      color: 0x2e7553, roughness: 0.48, metalness: 0.05, clearcoat: 0.55,
      clearcoatRoughness: 0.26, sheen: 0.35, sheenColor: new THREE.Color(0x9cdbb0),
      emissive: new THREE.Color(0x06170f), emissiveIntensity: 0.35
    });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b2c1c, roughness: 0.82 });
    const capSnow = new THREE.MeshStandardMaterial({
      color: 0xe5f2ff, roughness: 0.72, metalness: 0, clearcoat: 0.32,
      clearcoatRoughness: 0.28, emissive: new THREE.Color(0x25394c), emissiveIntensity: 0.18
    });
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x231c30, roughness: 0.34, metalness: 0.42 });
    const addAppleMesh = (geo, mat, x, y, z, parent) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      (parent || appleSpin).add(m);
      return m;
    };

    // Apple body — lathe with a dimpled crown, true clearcoat lacquer.
    const bodyPts = profile.map((p) => new THREE.Vector2(p[0], p[1]));
    addAppleMesh(new THREE.LatheGeometry(bodyPts, mobile ? 22 : 34), lacquer, 0, 0, 0);
    // Gold jewel bands hug the widest curve.
    const bandHi = addAppleMesh(new THREE.TorusGeometry(radiusAt(0.70) + 0.007, 0.019, 8, mobile ? 24 : 40), gold, 0, 0.70, 0);
    bandHi.rotation.x = Math.PI / 2;
    const bandLo = addAppleMesh(new THREE.TorusGeometry(radiusAt(0.43) + 0.006, 0.011, 7, mobile ? 20 : 32), gold, 0, 0.43, 0);
    bandLo.rotation.x = Math.PI / 2;
    // Satin gold spiral ribbon climbing the body.
    const ribbonPts = [];
    for (let k = 0; k <= (mobile ? 22 : 30); k += 1) {
      const t = k / (mobile ? 22 : 30);
      const y = 0.34 + 0.80 * t;
      const a = -0.85 + t * TAU * 1.08;
      const rad = radiusAt(y) + 0.022;
      ribbonPts.push(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad));
    }
    const ribbonCurve = new THREE.CatmullRomCurve3(ribbonPts, false, 'centripetal', 0.5);
    addAppleMesh(new THREE.TubeGeometry(ribbonCurve, mobile ? 30 : 44, 0.024, 6, false), gold, 0, 0, 0);
    // Ribbon tails hanging from the front bow.
    const tailGeo = new THREE.BoxGeometry(0.034, 0.27, 0.014);
    const tailL = addAppleMesh(tailGeo, gold, -0.075, 1.055, 0.335);
    tailL.rotation.z = -0.30;
    const tailR = addAppleMesh(tailGeo, gold, 0.075, 1.055, 0.335);
    tailR.rotation.z = 0.30;
    // Bow loops + centre knot.
    const loopGeo = new THREE.TorusGeometry(0.092, 0.026, 7, mobile ? 12 : 18);
    const loopL = addAppleMesh(loopGeo, gold, -0.088, 1.215, 0.285);
    loopL.rotation.set(0.10, -0.20, 0.68);
    const loopR = addAppleMesh(loopGeo, gold, 0.088, 1.215, 0.285);
    loopR.rotation.set(0.10, 0.20, -0.68);
    addAppleMesh(new THREE.SphereGeometry(0.044, 10, 8), gold, 0, 1.215, 0.305);
    // Curved stem, leaf and soft snow crown.
    const stem = addAppleMesh(new THREE.CylinderGeometry(0.022, 0.038, 0.24, 8), stemMat, 0.024, 1.38, 0.01);
    stem.rotation.z = -0.25;
    const leaf = addAppleMesh(new THREE.SphereGeometry(1, mobile ? 10 : 14, 7), leafMat, 0.165, 1.365, 0.03);
    leaf.scale.set(0.155, 0.036, 0.073);
    leaf.rotation.z = 0.42;
    leaf.rotation.y = 0.20;
    const snowGeo = new THREE.SphereGeometry(1, mobile ? 10 : 14, 7);
    const s1 = addAppleMesh(snowGeo, capSnow, 0, 1.245, 0.0);
    s1.scale.set(0.215, 0.062, 0.195);
    const s2 = addAppleMesh(snowGeo, capSnow, -0.135, 1.205, 0.055);
    s2.scale.set(0.125, 0.048, 0.115);
    const s3 = addAppleMesh(snowGeo, capSnow, 0.12, 1.21, -0.045);
    s3.scale.set(0.135, 0.050, 0.125);
    // Soft base glow sprite + a small stone plinth and rim.
    if (discTex) {
      appleGlowMat = new THREE.SpriteMaterial({
        map: discTex, color: 0xffb466, transparent: true, opacity: 0, depthWrite: false,
        depthTest: true, blending: THREE.AdditiveBlending, toneMapped: false, fog: false
      });
      const glow = new THREE.Sprite(appleGlowMat);
      glow.position.set(0, 0.30, -0.12);
      glow.scale.set(2.15, 1.48, 1);
      glow.renderOrder = 2;
      appleReveal.add(glow);
    }
    addAppleMesh(new THREE.CylinderGeometry(0.52, 0.55, 0.045, mobile ? 18 : 28), plinthMat, 0, 0.023, 0, appleReveal);
    addAppleMesh(new THREE.CylinderGeometry(0.45, 0.50, 0.14, mobile ? 18 : 28), plinthMat, 0, 0.112, 0, appleReveal);
    const rim = addAppleMesh(new THREE.TorusGeometry(0.455, 0.023, 7, mobile ? 20 : 32), gold, 0, 0.185, 0, appleReveal);
    rim.rotation.x = Math.PI / 2;
    // Invisible raycast proxy — parented to the reveal group, never blocks the cabin.
    const pickMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
    applePick = new THREE.Mesh(new THREE.SphereGeometry(0.57, 10, 8), pickMat);
    applePick.name = 'noel-apple-pick';
    applePick.position.y = 0.80;
    appleReveal.add(applePick);
  }

  /* ------------------------------------ snowy trail props (low draw calls) */
  {
    const instMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.90, metalness: 0, flatShading: true,
      envMapIntensity: 0.22, fog: true
    });
    const propMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.90, metalness: 0, vertexColors: true,
      flatShading: true, envMapIntensity: 0.22, fog: true
    });
    shared.push(instMat, propMat);
    const dm = new THREE.Object3D();
    const tint = new THREE.Color();

    /* Wooden fence: posts, twin rails and snow caps share one InstancedMesh. */
    const fenceLine = mobile
      ? [[-4.15, -2.15], [-3.25, -2.72], [-2.38, -3.02]]
      : [[-4.88, -2.30], [-3.98, -2.92], [-3.02, -3.34], [-2.10, -3.28]];
    const fencePieces = [];
    for (let i = 0; i < fenceLine.length; i++) {
      const x = fenceLine[i][0], z = fenceLine[i][1];
      const gy = groundHeight(x, z);
      fencePieces.push({
        x, y: gy + 0.38, z, sx: 0.125, sy: 0.84, sz: 0.125,
        ry: (rand() - 0.5) * 0.16, c: [0.27, 0.19, 0.125]
      });
      fencePieces.push({
        x: x + 0.012, y: gy + 0.815, z, sx: 0.18, sy: 0.065, sz: 0.19,
        ry: (rand() - 0.5) * 0.2, c: [0.63, 0.73, 0.81]
      });
      if (i === 0) continue;
      const px = fenceLine[i - 1][0], pz = fenceLine[i - 1][1];
      const dx = x - px, dz = z - pz;
      const len = Math.hypot(dx, dz);
      const y0 = groundHeight(px, pz);
      const ry = Math.atan2(-dz, dx);
      for (let k = 0; k < 2; k++) {
        const level = k === 0 ? 0.32 : 0.63;
        fencePieces.push({
          x: (px + x) / 2, y: (y0 + gy) / 2 + level, z: (pz + z) / 2,
          sx: len - 0.06, sy: 0.065, sz: 0.06, ry, c: [0.22, 0.155, 0.10]
        });
      }
    }
    const fenceMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1), instMat, fencePieces.length
    );
    fenceMesh.name = 'noel-wood-fence';
    fenceMesh.frustumCulled = false;
    for (let i = 0; i < fencePieces.length; i++) {
      const p = fencePieces[i];
      dm.position.set(p.x, p.y, p.z);
      dm.rotation.set(0, p.ry, 0);
      dm.scale.set(p.sx, p.sy, p.sz);
      dm.updateMatrix();
      fenceMesh.setMatrixAt(i, dm.matrix);
      tint.setRGB(p.c[0], p.c[1], p.c[2]);
      fenceMesh.setColorAt(i, tint);
    }
    fenceMesh.instanceMatrix.needsUpdate = true;
    if (fenceMesh.instanceColor) fenceMesh.instanceColor.needsUpdate = true;
    root.add(fenceMesh);
    propRefs.fenceMesh = fenceMesh;

    /* Warm trail lanterns: instanced poles + globes, one points halo batch. */
    const lampSpots = mobile
      ? [[-3.72, -1.72, 0.92], [1.30, -2.96, 0.92]]
      : [[-4.42, -1.82, 1.0], [1.42, -3.15, 1.0], [-1.62, -4.22, 1.0]];
    const postGeo = new THREE.CylinderGeometry(0.035, 0.052, 1.22, 6);
    postGeo.translate(0, 0.61, 0);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x3a302a, roughness: 0.86, metalness: 0.08, flatShading: true,
      envMapIntensity: 0.3, fog: true
    });
    shared.push(postMat);
    const lanterns = new THREE.InstancedMesh(postGeo, postMat, lampSpots.length);
    lanterns.name = 'noel-trail-lantern-posts';
    lanterns.frustumCulled = false;
    const globeGeo = new THREE.SphereGeometry(0.105, 8, 6);
    globeGeo.scale(1, 1.16, 1);
    const globeMat = new THREE.MeshBasicMaterial({ color: 0xffd28c, toneMapped: false, fog: true });
    shared.push(globeMat);
    const globes = new THREE.InstancedMesh(globeGeo, globeMat, lampSpots.length);
    globes.name = 'noel-trail-lantern-globes';
    globes.frustumCulled = false;
    const haloPos = new Float32Array(lampSpots.length * 3);
    for (let i = 0; i < lampSpots.length; i++) {
      const x = lampSpots[i][0], z = lampSpots[i][1], s = lampSpots[i][2];
      const gy = groundHeight(x, z);
      dm.position.set(x, gy, z);
      dm.rotation.set(0, 0, 0);
      dm.scale.setScalar(s);
      dm.updateMatrix();
      lanterns.setMatrixAt(i, dm.matrix);
      dm.position.set(x, gy + 1.24 * s, z);
      dm.updateMatrix();
      globes.setMatrixAt(i, dm.matrix);
      haloPos[i * 3] = x; haloPos[i * 3 + 1] = gy + 1.24 * s; haloPos[i * 3 + 2] = z;
    }
    lanterns.instanceMatrix.needsUpdate = true;
    globes.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < lampSpots.length; i++) globes.setColorAt(i, new THREE.Color(0xffd28c));
    propRefs.globes = globes; propRefs.lanterns = lanterns; propRefs.lampCount = lampSpots.length;
    root.add(lanterns, globes);
    if (discTex) {
      const hg = new THREE.BufferGeometry();
      hg.setAttribute('position', new THREE.BufferAttribute(haloPos, 3));
      const hm = new THREE.PointsMaterial({
        map: discTex, color: 0xffbf73, size: 0.92, sizeAttenuation: true,
        transparent: true, opacity: 0.28, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false
      });
      shared.push(hm);
      const lights = new THREE.Points(hg, hm);
      lights.name = 'noel-trail-lantern-halos';
      lights.frustumCulled = false;
      lights.renderOrder = 4;
      root.add(lights);
      propRefs.haloMat = hm;
    }

    /* One merged low-poly snowman: three snowballs, carrot, coal, twig arms,
       striped tasselled scarf and a red Santa hat, parked on the porch side. */
    const part = (list, geo, color, x, y, z, rx, ry, rz, sx, sy, sz) => {
      geo.scale(sx || 1, sy || 1, sz || 1);
      if (rx) geo.rotateX(rx);
      if (ry) geo.rotateY(ry);
      if (rz) geo.rotateZ(rz);
      geo.translate(x || 0, y || 0, z || 0);
      list.push({ geo, color });
    };
    const sm = [];
    const snowLight = [0.78, 0.86, 0.92], snowBright = [0.88, 0.94, 0.98];
    const coal = [0.035, 0.045, 0.055], twig = [0.22, 0.16, 0.11];
    const scarf = [0.70, 0.075, 0.085], cream = [0.93, 0.91, 0.84], santa = [0.78, 0.085, 0.085];
    part(sm, new THREE.IcosahedronGeometry(0.20, 1), snowLight, 0, 0.17, 0, 0, 0, 0, 1, 0.94, 0.96);
    part(sm, new THREE.IcosahedronGeometry(0.15, 1), snowLight, 0, 0.39, 0, 0, 0, 0, 1, 0.95, 1);
    part(sm, new THREE.IcosahedronGeometry(0.115, 1), snowBright, 0, 0.565, 0);
    // Snow-grain highlights catch the warm porch light.
    for (const [hx, hy, hz, hr] of [[-0.105, 0.23, 0.135, 0.014], [0.075, 0.20, 0.155, 0.011],
      [-0.09, 0.43, 0.108, 0.011], [0.07, 0.60, 0.095, 0.010], [0.04, 0.64, 0.096, 0.007]]) {
      part(sm, new THREE.SphereGeometry(hr, 5, 4), [1.0, 0.96, 0.86], hx, hy, hz);
    }
    part(sm, new THREE.ConeGeometry(0.032, 0.13, 6), [0.95, 0.47, 0.09], 0, 0.57, 0.16, Math.PI / 2, 0, 0);
    part(sm, new THREE.SphereGeometry(0.021, 6, 5), coal, -0.043, 0.615, 0.102);
    part(sm, new THREE.SphereGeometry(0.021, 6, 5), coal, 0.043, 0.615, 0.102);
    for (const [mx, my] of [[-0.04, 0.53], [0, 0.515], [0.04, 0.53]]) {
      part(sm, new THREE.SphereGeometry(0.010, 5, 4), coal, mx, my, 0.108);
    }
    part(sm, new THREE.SphereGeometry(0.021, 6, 5), coal, 0, 0.43, 0.143);
    part(sm, new THREE.SphereGeometry(0.021, 6, 5), coal, 0, 0.372, 0.145);
    part(sm, new THREE.SphereGeometry(0.021, 6, 5), coal, 0, 0.314, 0.139);
    part(sm, new THREE.CylinderGeometry(0.014, 0.022, 0.34, 5), twig, -0.29, 0.43, 0, 0, 0, 1.12);
    part(sm, new THREE.CylinderGeometry(0.014, 0.022, 0.34, 5), twig, 0.29, 0.43, 0, 0, 0, -1.12);
    part(sm, new THREE.CylinderGeometry(0.009, 0.015, 0.14, 5), twig, -0.39, 0.51, 0, 0, 0, 0.48);
    part(sm, new THREE.CylinderGeometry(0.009, 0.015, 0.14, 5), twig, 0.39, 0.51, 0, 0, 0, -0.48);
    // Red-and-cream scarf, layered stripes and four little fringe tassels.
    part(sm, new THREE.TorusGeometry(0.103, 0.030, 5, 14), scarf, 0, 0.495, 0, Math.PI / 2, 0, 0);
    part(sm, new THREE.TorusGeometry(0.108, 0.010, 4, 14), cream, 0, 0.513, 0, Math.PI / 2, 0, 0);
    part(sm, new THREE.TorusGeometry(0.108, 0.010, 4, 14), cream, 0, 0.477, 0, Math.PI / 2, 0, 0);
    part(sm, new THREE.BoxGeometry(0.060, 0.065, 0.031), scarf, 0.095, 0.447, 0.088, 0, 0, -0.18);
    part(sm, new THREE.BoxGeometry(0.060, 0.040, 0.032), cream, 0.103, 0.405, 0.099, 0, 0, -0.18);
    part(sm, new THREE.BoxGeometry(0.060, 0.055, 0.031), scarf, 0.111, 0.363, 0.108, 0, 0, -0.18);
    for (let k = 0; k < 4; k++) {
      part(sm, new THREE.BoxGeometry(0.010, 0.046, 0.013), cream, 0.083 + k * 0.017, 0.323 - k * 0.005, 0.115, 0, 0, -0.18);
    }
    // Red Santa hat: soft cone, fluffy brim and pom-pom.
    part(sm, new THREE.ConeGeometry(0.145, 0.24, 12), santa, 0.012, 0.795, 0, 0, 0, -0.11);
    part(sm, new THREE.TorusGeometry(0.112, 0.030, 5, 14), cream, 0, 0.692, 0, Math.PI / 2, 0, 0);
    part(sm, new THREE.IcosahedronGeometry(0.042, 1), cream, 0.034, 0.918, 0);
    const snowman = new THREE.Mesh(combineChunks(THREE, sm), propMat);
    snowman.name = 'noel-snowman';
    {
      // Local to the enlarged keep: outside the left porch post, clear of the
      // door/apple and still generously finger-sized in world space.
      if (cabinRef && !mobile) {
        cabinRef.add(snowman);
        snowman.position.set(-1.02, 0.045, 0.56);
        snowman.rotation.y = 0.08;
        snowman.scale.setScalar(0.85);
      } else {
        const sx = mobile ? -1.56 : -3.04, sz = mobile ? -1.12 : -2.33;
        snowman.position.set(sx, groundHeight(sx, sz) - 0.015, sz);
        snowman.rotation.y = mobile ? 0.08 : 0.27;
        snowman.scale.setScalar(mobile ? 0.72 : 0.90);
        root.add(snowman);
      }
      snowman.updateMatrixWorld(true);
      snowmanWorldPos = snowman.getWorldPosition(new THREE.Vector3());
      propRefs.snowman = snowman;
    }

    /* Two snow-dusted oak barrels beside the keep (one InstancedMesh). */
    const barrelParts = [];
    const lathe = new THREE.LatheGeometry([
      new THREE.Vector2(0.105, 0), new THREE.Vector2(0.145, 0.08),
      new THREE.Vector2(0.17, 0.21), new THREE.Vector2(0.145, 0.34),
      new THREE.Vector2(0.115, 0.42)
    ], 10);
    part(barrelParts, lathe, [0.34, 0.23, 0.14], 0, 0, 0);
    part(barrelParts, new THREE.CylinderGeometry(0.162, 0.162, 0.028, 10, 1, true), [0.18, 0.20, 0.22], 0, 0.105, 0);
    part(barrelParts, new THREE.CylinderGeometry(0.164, 0.164, 0.028, 10, 1, true), [0.18, 0.20, 0.22], 0, 0.315, 0);
    part(barrelParts, new THREE.CylinderGeometry(0.095, 0.12, 0.045, 10), snowBright, 0, 0.432, 0);
    const barrelGeo = combineChunks(THREE, barrelParts);
    const barrelSpots = mobile
      ? [[2.28, -1.35, 0.90, 0.5]]
      : [[2.95, -1.22, 1.0, 0.4], [4.58, -1.25, 0.9, 1.1]];
    const barrels = new THREE.InstancedMesh(barrelGeo, propMat, barrelSpots.length);
    barrels.name = 'noel-snow-barrels';
    barrels.frustumCulled = false;
    for (let i = 0; i < barrelSpots.length; i++) {
      const x = barrelSpots[i][0], z = barrelSpots[i][1], s = barrelSpots[i][2], r = barrelSpots[i][3];
      dm.position.set(x, groundHeight(x, z) - 0.015, z);
      dm.rotation.set(0, r, 0);
      dm.scale.setScalar(s);
      dm.updateMatrix();
      barrels.setMatrixAt(i, dm.matrix);
    }
    barrels.instanceMatrix.needsUpdate = true;
    root.add(barrels);
    propRefs.barrels = barrels; propRefs.barrelSpots = barrelSpots;
  }

  /* ---------------------------------------------- 9007 scene depth & keeps */
  /* Everything below is built once from shared discTex and merged vertex-
     coloured geometry: far ridge (1 draw), low mist bands (1 instanced draw),
     sleigh ruts (1 draw), far hamlet + windows (2 draws), porch kit + frost
     pane (2 draws) and fence faerie garland (1 draw). Mobile halves counts
     and skips the second ridge layer. None of it allocates in update(). */
  let mistGroup = null, hamletWinMat = null, guideMat = null;
  {
    /* (1) Two-layer far ridge silhouette dissolving into the night haze. */
    const ridgeLayers = mobile ? 1 : 2;
    for (let L = 0; L < ridgeLayers; L++) {
      const cols = mobile ? 26 : 48;
      const z = -64 - L * 7.5;
      const pos = [], col = [];
      for (let i = 0; i < cols; i++) {
        const x0 = -78 + (156 * i) / cols, x1 = -78 + (156 * (i + 1)) / cols;
        const prof = (x) => 2.6 + L * 1.1
          + 3.1 * Math.abs(Math.sin(x * 0.085 + L * 1.7 + 0.4))
          + 2.0 * Math.abs(Math.sin(x * 0.21 + L * 0.6))
          + 0.9 * Math.sin(x * 0.63 + L * 2.2);
        const h0 = prof(x0), h1 = prof(x1);
        const base = -2.5, y0 = base, y1 = base;
        pos.push(x0, y0, z, x1, y1, z, x1, h1, z, x0, y0, z, x1, h1, z, x0, h0, z);
        const lo = [0.036 + L * 0.008, 0.068 + L * 0.010, 0.110 + L * 0.012];
        const hi = [0.185 + L * 0.045, 0.295 + L * 0.055, 0.450 + L * 0.060];
        col.push(...lo, ...lo, ...hi, ...lo, ...hi, ...hi);
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      rg.computeBoundingSphere();
      const rm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
      shared.push(rm);
      const ridge = new THREE.Mesh(rg, rm);
      ridge.name = 'noel-far-ridge-' + L;
      ridge.frustumCulled = false;
      root.add(ridge);
    }

    /* (2) Low blue mist bands hugging the valley floor between forest layers. */
    if (discTex) {
      const n = mobile ? 3 : 6;
      const pg = new THREE.PlaneGeometry(1, 1, 1, 1);
      const mm = new THREE.MeshBasicMaterial({
        map: discTex, color: 0x6f9bc8, transparent: true, opacity: 0.105,
        depthWrite: false, blending: THREE.AdditiveBlending, fog: true, toneMapped: false, side: THREE.DoubleSide
      });
      shared.push(mm);
      const mist = new THREE.InstancedMesh(pg, mm, n);
      mist.name = 'noel-low-mist-bands';
      mist.frustumCulled = false; mist.renderOrder = 2;
      const dm = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        dm.position.set((rand() - 0.5) * 26, 0.55 + rand() * 1.25, -14 - i * (mobile ? 9 : 6.2) - rand() * 3);
        dm.rotation.set(0, (rand() - 0.5) * 0.2, 0);
        dm.scale.set(22 + rand() * 16, 1.3 + rand() * 1.3, 1);
        dm.updateMatrix(); mist.setMatrixAt(i, dm.matrix);
      }
      mist.instanceMatrix.needsUpdate = true;
      mistGroup = new THREE.Group();
      mistGroup.name = 'noel-valley-mist';
      mistGroup.add(mist);
      root.add(mistGroup);
    }

    /* (3) Sleigh ruts: two tapered ribbons that follow the actual drift. */
    {
      const N = mobile ? 18 : 32, pos = [], col = [];
      const zStart = 4.4, zEnd = mobile ? -13.5 : -17.5;
      const centre = (z) => (mobile ? 1.78 : 2.10) + 0.34 * Math.sin(z * 0.27 + 0.85);
      for (let rail = -1; rail <= 1; rail += 2) {
        for (let i = 0; i < N; i++) {
          const za = zStart + (zEnd - zStart) * (i / N), zb = zStart + (zEnd - zStart) * ((i + 1) / N);
          const off = rail * 0.185;
          const xa = centre(za) + off, xb = centre(zb) + off;
          const w = 0.048;
          const ya = groundHeight(xa, za) + 0.028, yb = groundHeight(xb, zb) + 0.028;
          pos.push(xa - w, ya, za, xb - w, yb, zb, xb + w, yb, zb);
          pos.push(xa - w, ya, za, xb + w, yb, zb, xa + w, ya, za);
          const fadeA = 0.45 + 0.55 * (i / N), fadeB = 0.45 + 0.55 * ((i + 1) / N);
          const dark = [0.095, 0.140, 0.225];
          col.push(dark[0] * fadeA, dark[1] * fadeA, dark[2] * fadeA,
            dark[0] * fadeB, dark[1] * fadeB, dark[2] * fadeB,
            dark[0] * fadeB, dark[1] * fadeB, dark[2] * fadeB,
            dark[0] * fadeA, dark[1] * fadeA, dark[2] * fadeA,
            dark[0] * fadeB, dark[1] * fadeB, dark[2] * fadeB,
            dark[0] * fadeA, dark[1] * fadeA, dark[2] * fadeA);
        }
      }
      const rutGeo = new THREE.BufferGeometry();
      rutGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      rutGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      rutGeo.computeBoundingSphere();
      const rutMat = new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.50, depthWrite: false, fog: true
      });
      shared.push(rutMat);
      const ruts = new THREE.Mesh(rutGeo, rutMat);
      ruts.name = 'noel-sleigh-ruts';
      ruts.renderOrder = 1;
      ruts.frustumCulled = false;
      root.add(ruts);
    }

    /* (4) Far hamlet: one merged low-poly hut (dark timber + snow roof). */
    {
      const parts = [];
      const b = new THREE.BoxGeometry(0.62, 0.42, 0.52); b.translate(0, 0.21, 0);
      parts.push({
        geo: b, colorAt: (x, y) => {
          const n = 0.5 + 0.5 * Math.sin(x * 31 + y * 47 + 2.1);
          return [0.034 + 0.012 * n, 0.050 + 0.014 * n, 0.078 + 0.018 * n];
        }
      });
      const roof = new THREE.ConeGeometry(0.53, 0.36, 4, 1, false);
      roof.rotateY(Math.PI / 4); roof.translate(0, 0.60, 0);
      parts.push({
        geo: roof, colorAt: (x, y) => {
          const t = clamp01((y - 0.44) / 0.34);
          const c = mix3([0.26, 0.37, 0.52], [0.62, 0.76, 0.91], 0.35 + 0.65 * t);
          return [c[0], c[1], c[2]];
        }
      });
      const chimney = new THREE.BoxGeometry(0.065, 0.26, 0.065); chimney.translate(0.17, 0.62, -0.10);
      parts.push({ geo: chimney, color: [0.055, 0.065, 0.090] });
      const hamletGeo = combineChunks(THREE, parts);
      const spots = mobile
        ? [[-24, -42, 2.2, 0.3], [-9, -39, 1.7, -0.2], [14, -48, 2.0, 0.5], [28, -42, 2.3, -0.35]]
        : [[-29, -46, 2.4, 0.35], [-19, -52, 2.0, -0.25], [-10, -41, 1.7, 0.2], [7.5, -45, 1.8, -0.45],
           [16, -55, 2.2, 0.32], [25, -43, 2.0, -0.15], [34, -50, 2.5, 0.4], [-37, -58, 2.6, -0.3]];
      const hamletMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.95, metalness: 0, vertexColors: true, flatShading: true,
        envMapIntensity: 0.15, emissive: 0x0b1b2b, emissiveIntensity: 0.34, fog: true
      });
      shared.push(hamletMat);
      const hamlet = new THREE.InstancedMesh(hamletGeo, hamletMat, spots.length);
      hamlet.name = 'noel-far-hamlet';
      hamlet.frustumCulled = false;
      const dm = new THREE.Object3D();
      const winPos = new Float32Array(spots.length * 2 * 3);
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i], gy = groundHeight(s[0], s[1]);
        dm.position.set(s[0], gy - 0.05, s[1]);
        dm.rotation.set(0, s[3], 0);
        dm.scale.setScalar(s[2]);
        dm.updateMatrix(); hamlet.setMatrixAt(i, dm.matrix);
        const cs = Math.cos(s[3]), sn = Math.sin(s[3]);
        for (let j = 0; j < 2; j++) {
          const lx = j === 0 ? -0.16 : 0.16, lz = 0.267;
          const q = (i * 2 + j) * 3;
          winPos[q] = s[0] + (lx * cs + lz * sn) * s[2];
          winPos[q + 1] = gy - 0.05 + 0.245 * s[2];
          winPos[q + 2] = s[1] + (-lx * sn + lz * cs) * s[2];
        }
      }
      hamlet.instanceMatrix.needsUpdate = true;
      root.add(hamlet);
      if (discTex) {
        const wg = new THREE.BufferGeometry();
        wg.setAttribute('position', new THREE.BufferAttribute(winPos, 3));
        const wm = new THREE.PointsMaterial({
          map: discTex, color: 0xffb45e, size: mobile ? 0.34 : 0.30, sizeAttenuation: true,
          transparent: true, opacity: 0.68, depthWrite: false,
          blending: THREE.AdditiveBlending, toneMapped: false, fog: true
        });
        shared.push(wm);
        const wins = new THREE.Points(wg, wm);
        wins.name = 'noel-hamlet-windows';
        wins.frustumCulled = false; wins.renderOrder = 2;
        root.add(wins);
        hamletWinMat = wm;
      }
    }

    /* (5) Foreground keep: porch deck, posts, beam, snowy roof, sill + a faint
       frosted window sheen. Merged into a single vertex-coloured mesh. */
    {
      const pk = [];
      const pbox = (w, h, d, color, x, y, z, rx) => {
        const g = new THREE.BoxGeometry(w, h, d);
        if (rx) g.rotateX(rx);
        g.translate(x, y, z); pk.push({ geo: g, color });
      };
      const wood = [0.20, 0.135, 0.085], woodL = [0.285, 0.195, 0.120];
      const snowP = [0.60, 0.72, 0.85], snowS = [0.44, 0.56, 0.69];
      pbox(1.12, 0.050, 0.34, wood, 0, 0.060, 0.635);
      pbox(1.10, 0.020, 0.30, snowS, 0, 0.096, 0.63);
      // Two snowy steps face the hinged door at local x=.29; side handrails
      // frame the deck without masking the snowman or the window.
      pbox(0.32, 0.045, 0.17, woodL, 0.29, 0.032, 0.875);
      pbox(0.30, 0.018, 0.145, snowP, 0.29, 0.058, 0.875);
      pbox(0.27, 0.032, 0.13, wood, 0.29, 0.014, 1.005);
      pbox(0.25, 0.014, 0.11, snowP, 0.29, 0.034, 1.005);
      for (let side = -1; side <= 1; side += 2) {
        pbox(0.032, 0.032, 0.27, woodL, side * 0.505, 0.34, 0.64);
        pbox(0.026, 0.026, 0.24, wood, side * 0.505, 0.25, 0.64);
      }
      for (let s = -1; s <= 1; s += 2) {
        pbox(0.036, 0.41, 0.036, woodL, s * 0.47, 0.305, 0.792);
        pbox(0.075, 0.030, 0.075, snowP, s * 0.47, 0.522, 0.792);
        pbox(0.055, 0.20, 0.050, wood, s * 0.47, 0.175, 0.747);
      }
      pbox(1.06, 0.046, 0.050, woodL, 0, 0.492, 0.792);
      pbox(1.16, 0.034, 0.40, wood, 0, 0.542, 0.685, 0.135);
      pbox(1.16, 0.024, 0.34, snowP, 0, 0.573, 0.678, 0.135);
      pbox(0.40, 0.030, 0.085, snowP, -0.31, 0.342, 0.512);
      pbox(0.36, 0.030, 0.060, snowP, 0.00, 0.226, 0.520);
      /* Little snow drifts tucked against the porch skirt. */
      for (let s = -1; s <= 1; s += 2) {
        const mound = new THREE.IcosahedronGeometry(0.105, 0);
        mound.scale(1.5, 0.55, 0.9); mound.translate(s * 0.44, 0.035, 0.80);
        pk.push({ geo: mound, color: snowS });
      }
      const porchGeo = combineChunks(THREE, pk);
      const porchMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.90, metalness: 0, vertexColors: true,
        flatShading: true, envMapIntensity: 0.26, fog: true
      });
      shared.push(porchMat);
      const porch = new THREE.Mesh(porchGeo, porchMat);
      porch.name = 'noel-cabin-porch-kit';
      if (cabinRef) cabinRef.add(porch); else root.add(porch);
      const frostGeo = new THREE.PlaneGeometry(0.282, 0.258);
      const frostMat = new THREE.MeshBasicMaterial({
        color: 0xc4e4ff, transparent: true, opacity: 0.085, depthWrite: false,
        blending: THREE.AdditiveBlending, fog: true, toneMapped: false
      });
      shared.push(frostMat);
      const frostPane = new THREE.Mesh(frostGeo, frostMat);
      frostPane.name = 'noel-cabin-window-frost';
      frostPane.position.set(-0.31, 0.512, 0.5045);
      if (cabinRef) cabinRef.add(frostPane); else root.add(frostPane);
    }

    /* (6) Faerie-light garland swagged between the fence posts (one Points). */
    if (discTex) {
      const fl = mobile
        ? [[-4.15, -2.15], [-3.25, -2.72], [-2.38, -3.02]]
        : [[-4.88, -2.30], [-3.98, -2.92], [-3.02, -3.34], [-2.10, -3.28]];
      const per = mobile ? 5 : 7;
      const pos = [], col = [];
      for (let i = 0; i < fl.length - 1; i++) {
        const ax = fl[i][0], az = fl[i][1], bx = fl[i + 1][0], bz = fl[i + 1][1];
        const ga = groundHeight(ax, az), gb = groundHeight(bx, bz);
        for (let k = 0; k <= per; k++) {
          if (i > 0 && k === 0) continue;
          const t = k / per;
          pos.push(ax + (bx - ax) * t, ga + (gb - ga) * t + 0.78 - Math.sin(Math.PI * t) * 0.20,
            az + (bz - az) * t);
          const warm = 0.5 + 0.5 * Math.sin((i * per + k) * 2.3 + 0.7);
          col.push(1.0, 0.66 + 0.20 * warm, 0.36 + 0.24 * warm);
        }
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const gm = new THREE.PointsMaterial({
        map: discTex, vertexColors: true, color: 0xffffff, size: mobile ? 0.092 : 0.105,
        sizeAttenuation: true, transparent: true, opacity: 0.86, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false, fog: true
      });
      shared.push(gm);
      const garland = new THREE.Points(gg, gm);
      garland.name = 'noel-fence-faerie-lights';
      garland.frustumCulled = false; garland.renderOrder = 3;
      root.add(garland);
      guideMat = gm;
    }
  }

  /* Prop micro-interactions: fixed particle pools, shared media and zero per-frame allocation. */
  const fxSmoke = (() => {
    const cap = mobile ? 28 : 56;
    const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3);
    const size = new Float32Array(cap), alpha = new Float32Array(cap), seed = new Float32Array(cap);
    for (let i = 0; i < cap; i++) pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1).setUsage(THREE.DynamicDrawUsage));
    /* Per-particle projection size + soft normal-blended alpha lets a single
       tiny Points draw call carry the whole smoke trail: warm grey near the
       chimney, larger and translucent as the wind carries it to the right. */
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: discTex || null }, uScale: { value: mobile ? 500 : 720 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aAlpha;',
        'uniform float uScale; varying vec3 vColor; varying float vAlpha;',
        'void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0);',
        ' gl_PointSize=clamp(aSize*uScale/max(0.6,-mv.z),1.0,210.0);',
        ' gl_Position=projectionMatrix*mv; vColor=aColor; vAlpha=aAlpha; }'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; varying vec3 vColor; varying float vAlpha;',
        'void main(){ if(vAlpha<0.004) discard; vec4 t=texture2D(uMap,gl_PointCoord);',
        ' float d=length(gl_PointCoord-0.5); float soft=1.0-smoothstep(0.12,0.5,d);',
        ' float a=soft*soft*t.a*vAlpha; if(a<0.004) discard;',
        ' gl_FragColor=vec4(vColor, a); }'
      ].join('\n'),
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.NormalBlending, toneMapped: false
    });
    const points = new THREE.Points(geo, mat);
    points.name = 'noel-chimney-smoke'; points.frustumCulled = false; points.renderOrder = 4;
    root.add(points);
    return { cap, pos, col, size, alpha, seed, baseSize: new Float32Array(cap),
      colorAttr: 'aColor', geo, mat, points, life: new Float32Array(cap), max: new Float32Array(cap),
      vx: new Float32Array(cap), vy: new Float32Array(cap), vz: new Float32Array(cap),
      drag: new Float32Array(cap), gravity: new Float32Array(cap), cursor: 0 };
  })();
  const fxFlakes = (() => {
    const cap = mobile ? 40 : 88;
    const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 3);
    for (let i = 0; i < cap; i++) pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      map: discTex || null, size: mobile ? 0.085 : 0.105, sizeAttenuation: true, transparent: true,
      depthWrite: false, vertexColors: true, color: 0xffffff, blending: THREE.AdditiveBlending,
      toneMapped: false, fog: true
    });
    const points = new THREE.Points(geo, mat);
    points.name = 'noel-shake-flurries'; points.frustumCulled = false; points.renderOrder = 5;
    root.add(points);
    return { cap, pos, col, geo, mat, points, life: new Float32Array(cap), max: new Float32Array(cap),
      vx: new Float32Array(cap), vy: new Float32Array(cap), vz: new Float32Array(cap),
      drag: new Float32Array(cap), gravity: new Float32Array(cap), cursor: 0 };
  })();
  function emitFx(sys, x, y, z, vx, vy, vz, life, drag, gravity, baseSize, lifeSeed) {
    const i = sys.cursor;
    sys.cursor = (i + 1) % sys.cap;
    sys.pos[i * 3] = x; sys.pos[i * 3 + 1] = y; sys.pos[i * 3 + 2] = z;
    sys.vx[i] = vx; sys.vy[i] = vy; sys.vz[i] = vz;
    sys.life[i] = life; sys.max[i] = life; sys.drag[i] = drag; sys.gravity[i] = gravity;
    if (sys.baseSize) {
      sys.baseSize[i] = baseSize || 0.15;
      sys.seed[i] = lifeSeed == null ? Math.random() : lifeSeed;
      sys.size[i] = sys.baseSize[i] * 0.5;
      sys.alpha[i] = 0;
    }
  }
  function updateFx(sys, step, warm) {
    const pos = sys.pos, col = sys.col;
    for (let i = 0; i < sys.cap; i++) {
      if (sys.life[i] <= 0) continue;
      sys.life[i] -= step;
      if (sys.life[i] <= 0) {
        sys.life[i] = 0; pos[i * 3 + 1] = -999; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
        if (sys.alpha) { sys.alpha[i] = 0; sys.size[i] = 0; }
        continue;
      }
      const d = Math.exp(-sys.drag[i] * step);
      sys.vx[i] *= d; sys.vz[i] *= d; sys.vy[i] = sys.vy[i] * d - sys.gravity[i] * step;
      const f = sys.life[i] / sys.max[i];
      if (warm) {
        const rise = 1 - f, phase = sys.seed[i] * 6.283 + time * 0.55;
        // Lateral valley wind: a coherent rightward bend plus slow turbulence.
        pos[i * 3] += (0.075 * rise + Math.sin(phase + rise * 3.4) * 0.085) * step;
        pos[i * 3 + 2] += Math.cos(phase * 0.8 + rise * 2.1) * 0.042 * step;
        sys.vx[i] += 0.055 * rise * step;
        sys.size[i] = sys.baseSize[i] * (0.55 + rise * 2.35);
        const fadeIn = Math.min(1, (1 - f) * 7 + 0.12);
        sys.alpha[i] = fadeIn * Math.pow(f, 0.78) * Math.min(1, (1 - f) * 1.3) * 0.62;
        // Lit warm grey turning to pale champagne gold in the moonlit upper air.
        col[i * 3] = 0.74 + rise * 0.16;
        col[i * 3 + 1] = 0.70 + rise * 0.12;
        col[i * 3 + 2] = 0.66 + rise * 0.02;
      }
      pos[i * 3] += sys.vx[i] * step; pos[i * 3 + 1] += sys.vy[i] * step; pos[i * 3 + 2] += sys.vz[i] * step;
      if (warm) {
        // Color and alpha are already shaped by the warm-smoke branch above.
      } else {
        col[i * 3] = 0.88 * f; col[i * 3 + 1] = 0.94 * f; col[i * 3 + 2] = f;
      }
    }
    sys.geo.attributes.position.needsUpdate = true;
    if (sys.colorAttr) {
      sys.geo.attributes.aColor.needsUpdate = true;
      sys.geo.attributes.aSize.needsUpdate = true;
      sys.geo.attributes.aAlpha.needsUpdate = true;
    } else {
      sys.geo.attributes.color.needsUpdate = true;
    }
  }
  const chimneyPos = new THREE.Vector3(0.36, 1.47, -0.20);
  if (cabinRef) chimneyPos.applyEuler(cabinRef.rotation).multiplyScalar(cabinRef.scale.x).add(cabinRef.position);
  function emitSmoke(count) {
    for (let k = 0; k < count; k++) {
      const seed = Math.random() * 1000;
      emitFx(fxSmoke,
        chimneyPos.x + (Math.random() - 0.5) * 0.075, chimneyPos.y + Math.random() * 0.06,
        chimneyPos.z + (Math.random() - 0.5) * 0.075,
        0.16 + Math.random() * 0.10, 0.24 + Math.random() * 0.12, -0.02 + (Math.random() - 0.5) * 0.06,
        (mobile ? 4.4 : 4.9) + Math.random() * 1.35, 0.50 + Math.random() * 0.10, -0.024,
        mobile ? 0.145 : 0.155, seed * 0.01);
    }
  }
  function emitFenceFlurry(point, count) {
    const px = point && Number.isFinite(point.x) ? point.x : 0.6;
    const pz = point && Number.isFinite(point.z) ? point.z : 0.9;
    for (let k = 0; k < count; k++) {
      const x = px + (Math.random() - 0.5) * 1.25, z = pz + (Math.random() - 0.5) * 0.45;
      emitFx(fxFlakes, x, groundHeight(x, z) + 0.62 + Math.random() * 0.32, z,
        (Math.random() - 0.5) * 0.22, -0.02 + Math.random() * 0.12, (Math.random() - 0.5) * 0.15,
        1.05 + Math.random() * 0.85, 0.7, 0.85);
    }
  }
  const rippleCap = 2, rippleStates = [];
  const rippleGeo = new THREE.RingGeometry(0.42, 0.50, 28);
  rippleGeo.rotateX(-Math.PI / 2);
  let rippleCursor = 0;
  for (let i = 0; i < rippleCap; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbfe6ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.name = 'noel-snow-ripple'; mesh.visible = false; mesh.renderOrder = 2; root.add(mesh);
    rippleStates.push({ mesh, active: false, age: 0, delay: 0, life: 0.95 });
  }
  function spawnRipple(x, z, delay) {
    if (reduced) return;
    let s = rippleStates[rippleCursor];
    for (let i = 0; i < rippleCap; i++) if (!rippleStates[i].active) { s = rippleStates[i]; break; }
    rippleCursor = (rippleCursor + 1) % rippleCap;
    s.active = true; s.age = -delay; s.delay = delay;
    s.mesh.position.set(x, groundHeight(x, z) + 0.055, z);
    s.mesh.scale.setScalar(0.55); s.mesh.material.opacity = 0; s.mesh.visible = false;
  }
  const lampCount = propRefs.lampCount || 0;
  const lampOn = new Uint8Array(lampCount), lampLevel = new Float32Array(lampCount);
  lampOn.fill(1); lampLevel.fill(1);
  const barrelCount = propRefs.barrelSpots ? propRefs.barrelSpots.length : 0;
  const barrelTimers = new Float32Array(barrelCount);
  const propDummy = new THREE.Object3D();
  const propColor = new THREE.Color();
  let snowWobble = 0, windowPulse = 0, smokeTimer = 0.25, snowDensity = true;
  const BARREL_TIME = 1.15;
  function setBarrelPose(i, p) {
    const spot = propRefs.barrelSpots[i], direction = i % 2 ? -1 : 1;
    const roll = Math.sin(Math.min(1, p * 1.5) * Math.PI);
    propDummy.position.set(spot[0] + roll * 0.12 * direction, groundHeight(spot[0], spot[1]) - 0.015, spot[1]);
    propDummy.rotation.set(0, spot[3] + Math.sin(p * Math.PI * 2) * 0.30 * direction, roll * 0.065 * direction);
    propDummy.scale.setScalar(spot[2]);
    propDummy.updateMatrix();
    propRefs.barrels.setMatrixAt(i, propDummy.matrix);
    propRefs.barrels.instanceMatrix.needsUpdate = true;
  }
  function applyLampColors() {
    const globes = propRefs.globes;
    if (!globes) return;
    let sum = 0;
    for (let i = 0; i < lampCount; i++) {
      const v = lampLevel[i]; sum += v;
      propColor.setRGB(1.0 * v, 0.82 * v, 0.55 * v);
      globes.setColorAt(i, propColor);
    }
    if (globes.instanceColor) globes.instanceColor.needsUpdate = true;
    if (propRefs.haloMat) propRefs.haloMat.opacity = 0.28 * (lampCount ? sum / lampCount : 1);
  }
  function updateProps(step) {
    // Both openings ease around their real hinge. The door reveals the warm
    // miniature interior; shutters fold across the glass when the house is
    // switched off, and fan back open for warm-glass / silhouette modes.
    const targetDoor = doorOpen ? -1.46 : 0;
    const doorK = reduced ? 1 : 1 - Math.exp(-step * 9.5);
    doorAngle += (targetDoor - doorAngle) * doorK;
    if (Math.abs(doorAngle - targetDoor) < 0.0005) doorAngle = targetDoor;
    if (doorPivot) doorPivot.rotation.y = doorAngle;
    const targetClose = windowMode === 2 ? 1 : 0;
    shutterOpen += (targetClose - shutterOpen) * (reduced ? 1 : 1 - Math.exp(-step * 8.5));
    if (Math.abs(shutterOpen - targetClose) < 0.0005) shutterOpen = targetClose;
    if (shutterLeft) shutterLeft.rotation.y = shutterLeft.userData.closedAngle * shutterOpen;
    if (shutterRight) shutterRight.rotation.y = shutterRight.userData.closedAngle * shutterOpen;
    if (reduced) {
      for (let i = 0; i < lampCount; i++) lampLevel[i] = lampOn[i] ? 1 : 0.08;
      applyLampColors();
      if (cabinWindowMat) {
        if (windowMode === 2) cabinWindowMat.color.setRGB(0.17, 0.21, 0.29);
        else cabinWindowMat.color.setRGB(1.0, 0.96, 0.88);
      }
      if (cabinDoorLampMat) cabinDoorLampMat.color.setRGB(1.0, 0.89, 0.65);
      if (cabinGlowMat) cabinGlowMat.opacity = 0.34;
      return;
    }
    // Warm window breath, door lamp and chimneyside wisps.
    const breathe = 0.87 + 0.13 * Math.sin(time * 1.16 + 0.4);
    windowPulse = Math.max(0, windowPulse - step * 1.8);
    const glowK = Math.min(1.35, breathe + windowPulse * 0.38);
    if (cabinWindowMat) {
      if (windowMode === 2) cabinWindowMat.color.setRGB(0.17, 0.21, 0.29);
      else if (windowMode === 1) cabinWindowMat.color.setRGB(glowK, glowK, glowK);
      else cabinWindowMat.color.setRGB(glowK, glowK * 0.97, glowK * 0.9);
    }
    if (cabinDoorLampMat) cabinDoorLampMat.color.setRGB(1.0 * glowK, 0.89 * glowK, 0.65 * glowK);
    if (cabinGlowMat) cabinGlowMat.opacity = 0.34 * glowK;
    smokeTimer -= step;
    if (smokeTimer <= 0) { smokeTimer = mobile ? 0.40 : 0.20; emitSmoke(1); }
    // Snowman: short damped side-to-side wobble only while touched.
    if (propRefs.snowman) {
      if (snowWobble > 0) {
        snowWobble = Math.max(0, snowWobble - step * 1.45);
        const w = Math.sin(time * 25) * 0.14 * snowWobble;
        propRefs.snowman.rotation.z = w;
        propRefs.snowman.rotation.x = Math.sin(time * 21) * 0.045 * snowWobble;
      } else {
        propRefs.snowman.rotation.x = propRefs.snowman.rotation.z = 0;
      }
    }
    // Peace apple: a single eased ~60° turn, then settle. No looping motion.
    if (appleTurn > 0 && !reduced) {
      appleTurn = Math.max(0, appleTurn - step);
      const t = 1 - appleTurn / APPLE_TURN;
      const e = 1 - (1 - t) * (1 - t) * (1 - t);
      appleSpin.rotation.y = appleStartAngle + (appleTargetAngle - appleStartAngle) * e;
    }
    // Barrels rock and roll out a little, then settle back on their base spot.
    for (let i = 0; i < barrelCount; i++) {
      if (barrelTimers[i] > 0) {
        barrelTimers[i] = Math.max(0, barrelTimers[i] - step);
        setBarrelPose(i, 1 - barrelTimers[i] / BARREL_TIME);
      }
    }
    // Trail lanterns switch with a soft eased glow.
    let lampsChanged = false;
    for (let i = 0; i < lampCount; i++) {
      const target = lampOn[i] ? 1 : 0.06;
      if (Math.abs(lampLevel[i] - target) > 0.001) {
        lampLevel[i] += (target - lampLevel[i]) * Math.min(1, step * 7);
        lampsChanged = true;
      }
    }
    if (lampsChanged) applyLampColors();
    updateFx(fxSmoke, step, true);
    updateFx(fxFlakes, step, false);
    for (let i = 0; i < rippleCap; i++) {
      const s = rippleStates[i];
      if (!s.active) continue;
      s.age += step;
      if (s.age < 0) continue;
      if (!s.mesh.visible) s.mesh.visible = true;
      if (s.age >= s.life) { s.active = false; s.mesh.visible = false; s.mesh.material.opacity = 0; continue; }
      const k = s.age / s.life;
      s.mesh.scale.setScalar(0.55 + k * 3.3);
      s.mesh.material.opacity = 0.58 * (1 - k) * (1 - k);
    }
  }
  function pickProps(raycaster) {
    const best = [];
    const test = (object, type) => {
      if (!object) return;
      const hits = raycaster.intersectObject(object, false);
      if (hits.length && hits[0].distance <= raycaster.far) {
        best.push({ type, index: hits[0].instanceId == null ? 0 : hits[0].instanceId,
          point: hits[0].point, distance: hits[0].distance });
      }
    };
    test(propRefs.snowman, 'snowman'); test(propRefs.barrels, 'barrel');
    test(propRefs.lanterns, 'lantern'); test(propRefs.globes, 'lantern'); test(propRefs.fenceMesh, 'fence');
    if (appleShown > 0.5) test(applePick, 'apple');
    test(doorPick, 'cabin-door'); test(windowPick, 'cabin-window');
    const c = pickCabin(raycaster);
    if (c) best.push({ type: 'cabin', index: 0, point: c.point || null, distance: c.distance });
    if (!best.length) return null;
    best.sort((a, b) => a.distance - b.distance);
    return best[0];
  }
  function interact(hit) {
    if (!hit || disposed) return false;
    if (hit.type === 'apple') {
      if (!appleRoot || appleShown < 0.5) return false;
      if (reduced) { appleSpin.rotation.y = 0.62; return true; }
      if (appleTurn > 0) return false;
      appleTurn = APPLE_TURN;
      appleStartAngle = appleSpin.rotation.y;
      appleTargetAngle = appleStartAngle + 1.05;
      const n = mobile ? 7 : 11;
      for (let k = 0; k < n; k += 1) {
        const a = k * 2.399 + rand() * 0.5;
        const r = 0.56 + rand() * 0.30;
        emitFx(fxFlakes, appleX + Math.cos(a) * r, appleGround + 0.58 + rand() * 0.82,
          appleZ + Math.sin(a) * r, Math.cos(a) * 0.24, 0.14 + rand() * 0.22,
          Math.sin(a) * 0.24, 0.75 + rand() * 0.55, 1.25, 0.12);
      }
      return true;
    }
    if (hit.type === 'snowman') {
      if (reduced) return true;
      snowWobble = 1;
      const n = mobile ? 10 : 20;
      const sx = snowmanWorldPos ? snowmanWorldPos.x : 0;
      const sy = snowmanWorldPos ? snowmanWorldPos.y : 0.4;
      const sz = snowmanWorldPos ? snowmanWorldPos.z : -1.9;
      for (let k = 0; k < n; k++) {
        emitFx(fxFlakes, sx + (rand() - 0.5) * 0.5, sy + 0.15 + rand() * 0.72,
          sz + (rand() - 0.5) * 0.34, (rand() - 0.5) * 0.36, 0.15 + rand() * 0.28,
          (rand() - 0.5) * 0.30, 0.72 + rand() * 0.65, 1.15, 0.24);
      }
      return true;
    }
    if (hit.type === 'lantern') {
      const i = hit.index | 0;
      if (i < 0 || i >= lampCount) return false;
      lampOn[i] = lampOn[i] ? 0 : 1;
      if (reduced) { lampLevel[i] = lampOn[i] ? 1 : 0.06; applyLampColors(); }
      return true;
    }
    if (hit.type === 'barrel') {
      const i = hit.index | 0;
      if (reduced || i < 0 || i >= barrelCount) return false;
      barrelTimers[i] = BARREL_TIME; return true;
    }
    if (hit.type === 'fence') {
      if (reduced) return false;
      emitFenceFlurry(hit.point, mobile ? 14 : 26); return true;
    }
    if (hit.type === 'cabin-door') {
      doorOpen = !doorOpen;
      if (reduced) { doorAngle = doorOpen ? -1.46 : 0; if (doorPivot) doorPivot.rotation.y = doorAngle; }
      windowPulse = 1;
      return true;
    }
    if (hit.type === 'cabin-window') {
      windowMode = (windowMode + 1) % 3;
      applyWindowLook();
      if (reduced) { shutterOpen = windowMode === 2 ? 1 : 0; }
      windowPulse = 0.7;
      return true;
    }
    if (hit.type === 'cabin') {
      if (reduced) return true;
      windowPulse = 1; emitSmoke(mobile ? 3 : 5); return true;
    }
    return false;
  }
  function triggerShake(point) {
    if (reduced || disposed) return false;
    const count = mobile ? 32 : 68;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2, r = 0.22 + Math.sqrt(Math.random()) * 0.95;
      const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.72;
      emitFx(fxFlakes, x, 1.15 + Math.random() * 2.75, z,
        Math.cos(a) * (0.08 + Math.random() * 0.22), (Math.random() - 0.35) * 0.16,
        Math.sin(a) * (0.08 + Math.random() * 0.18), 1.35 + Math.random() * 1.25, 0.55, 0.58);
    }
    const px = point && Number.isFinite(point.x) ? point.x : 0;
    const pz = point && Number.isFinite(point.z) ? point.z : 0.95;
    spawnRipple(px, pz, 0); spawnRipple(px + 0.12, pz - 0.08, 0.13);
    return true;
  }
  function setSnowDensity(level) {
    snowDensity = !!level;
    if (nearSnow) nearSnow.visible = snowDensity;
    return snowDensity;
  }
  function getPropsDebug() {
    return { type: 'noel-prop-interactions', lampCount, lampOn: Array.from(lampOn), barrelCount,
      snowWobble, snowDensity, doorOpen, doorAngle: +doorAngle.toFixed(3), windowMode,
      shutterOpen: +shutterOpen.toFixed(3), flakeBudget: mobile ? 32 : 68, smokePool: fxSmoke.cap,
      flakePool: fxFlakes.cap, ripplePool: rippleCap };
  }
  function resetProps() {
    snowWobble = 0; windowPulse = 0; smokeTimer = 0.35;
    doorOpen = false; doorAngle = 0; windowMode = 0; shutterOpen = 1;
    if (doorPivot) doorPivot.rotation.y = 0;
    if (shutterLeft) shutterLeft.rotation.y = 0;
    if (shutterRight) shutterRight.rotation.y = 0;
    applyWindowLook();
    appleTurn = 0; appleShown = 0;
    if (appleRoot) appleRoot.visible = false;
    if (appleSpin) appleSpin.rotation.y = appleStartAngle = appleTargetAngle = 0.22;
    if (appleGlowMat) appleGlowMat.opacity = 0;
    if (propRefs.snowman) propRefs.snowman.rotation.x = propRefs.snowman.rotation.z = 0;
    lampOn.fill(1); lampLevel.fill(1); applyLampColors();
    for (let i = 0; i < barrelCount; i++) { barrelTimers[i] = 0; setBarrelPose(i, 0); }
    for (const sys of [fxSmoke, fxFlakes]) {
      sys.life.fill(0); sys.col.fill(0);
      for (let i = 0; i < sys.cap; i++) sys.pos[i * 3 + 1] = -999;
      sys.geo.attributes.position.needsUpdate = true;
      if (sys.colorAttr) {
        sys.size.fill(0); sys.alpha.fill(0);
        sys.geo.attributes.aColor.needsUpdate = true;
        sys.geo.attributes.aSize.needsUpdate = true;
        sys.geo.attributes.aAlpha.needsUpdate = true;
      } else {
        sys.geo.attributes.color.needsUpdate = true;
      }
    }
    for (let i = 0; i < rippleCap; i++) {
      rippleStates[i].active = false; rippleStates[i].mesh.visible = false; rippleStates[i].mesh.material.opacity = 0;
    }
  }

  scene.add(root);

  function layoutNear() {
    if (!camera) return;
    const el = renderer.domElement;
    const aspect = el && el.height > 0 ? el.width / el.height : 16 / 9;
    const fov = camera.fov || 38;
    const key = aspect.toFixed(3) + ':' + fov.toFixed(1);
    if (key === layoutKey) return;
    layoutKey = key;
    const tanHalf = Math.tan(fov * Math.PI / 360);
    const d = 3.0;
    const visH = 2 * d * tanHalf;
    const visW = visH * aspect;
    const s = visH * 0.60;
    const showBough = !mobile && aspect > 1.15;
    if (boughL) {
      boughL.visible = showBough;
      boughL.position.set(-visW * 0.405, -visH * 0.115, -d);
      boughL.scale.set(s, s, 1);
      boughL.material.rotation = 0.18;
    }
    if (boughR) {
      boughR.visible = showBough;
      boughR.position.set(visW * 0.405, visH * 0.055, -d);
      boughR.scale.set(s, s, 1);
      boughR.material.rotation = -0.20;
    }
    // Near snow: keep the wide volume of the screen filled on narrow devices.
    if (nearSnow) {
      nearSnow.material.uniforms.uSpread.value = mobile ? Math.min(1, visW * 0.54 / 1.15) : 1;
    }
    if (fxSmoke) fxSmoke.mat.uniforms.uScale.value = (el ? Math.max(1, el.height) : 720) / (2 * tanHalf);
  }

  const pixelScratch = { w: 0, h: 0 };
  function updateUniforms() {
    const el = renderer.domElement;
    const w = el ? el.width : 0, h = el ? el.height : 0;
    if (w !== pixelScratch.w || h !== pixelScratch.h) {
      pixelScratch.w = w; pixelScratch.h = h;
      const fov = (camera && camera.fov) || 38;
      const scale = Math.max(1, h) / (2 * Math.tan(fov * Math.PI / 360));
      if (fxSmoke) fxSmoke.mat.uniforms.uScale.value = scale;
      for (const u of uniformSets) {
        if (u.uPixelScale) u.uPixelScale.value = scale;
        u.uTime.value = time;
      }
      if (glintsMat) glintsMat.uniforms.uPixelScale.value = scale;
    } else {
      for (const u of uniformSets) u.uTime.value = time;
      if (glintsMat) glintsMat.uniforms.uPixelScale.value = Math.max(1, h) / (2 * Math.tan(((camera && camera.fov) || 38) * Math.PI / 360));
      if (fxSmoke) fxSmoke.mat.uniforms.uScale.value = Math.max(1, h) / (2 * Math.tan(((camera && camera.fov) || 38) * Math.PI / 360));
    }
  }

  function update(dt, tl) {
    if (disposed) return;
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.06) : 0;
    if (!reduced) time = (time + step) % 3600;
    // The snowfield, forest and lights belong to the place, not to the intro
    // or a selected tree: never let a timeline/story value dim them to black.
    for (const u of uniformSets) {
      if (u.uReveal) u.uReveal.value = 1;
    }
    if (glintsMat && glintsMat.uniforms.uReveal) glintsMat.uniforms.uReveal.value = 1;
    if (halo) halo.material.opacity = 0.72;
    // The near rig follows the camera transform with zero lag; because the
    // engine calls update after _updateCamera, the matrix is current.
    if (camera) {
      nearRoot.position.copy(camera.position);
      nearRoot.quaternion.copy(camera.quaternion);
    }
    layoutNear();
    updateUniforms();
    /* 9007 depth motion: slow drifting mist, breathing hamlet windows and a
       gentle twinkle on the fence garland. Scalars only, skipped for reduced. */
    if (!reduced) {
      if (mistGroup) {
        mistGroup.position.x = Math.sin(time * 0.045) * 0.9;
        mistGroup.position.z = Math.cos(time * 0.031) * 0.35;
      }
      if (hamletWinMat) hamletWinMat.opacity = 0.62 + 0.10 * Math.sin(time * 0.8);
      if (guideMat) guideMat.opacity = 0.80 + 0.12 * Math.sin(time * 1.7);
    }
    /* v9008 — sculpture reveal is tied to the single opening clock. Reduced
       motion shows it at once; normal play grows it after the tree finishes. */
    const reveal = !tl || tl.reduced ? 1 : clamp01(tl.apple == null ? 1 : tl.apple);
    appleShown = reveal;
    if (appleRoot) {
      appleRoot.visible = reveal > 0.004;
      appleRoot.scale.setScalar(appleBaseScale * (0.76 + 0.24 * reveal));
    }
    if (appleGlowMat) {
      appleGlowMat.opacity = reveal * (0.26 + 0.045 * Math.sin(time * 1.05) + 0.16 * (appleTurn / APPLE_TURN));
    }
    updateProps(reduced ? 0 : step);
  }

  function reset() {
    time = 0;
    ageSeen = 0;
    layoutKey = '';
    if (glintsMat) glintsMat.uniforms.uTime.value = 0;
    resetProps();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try {
      scene.remove(root);
      scene.fog = prevFog;
      const geos = new Set(), mats = new Set(), texs = new Set();
      root.traverse((o) => {
        if (o.geometry) geos.add(o.geometry);
        if (o.isInstancedMesh && typeof o.dispose === 'function') o.dispose();
        const mm = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
        for (const m of mm) if (m) mats.add(m);
      });
      for (const m of mats) {
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture) texs.add(v);
        }
        if (m.uniforms) {
          for (const k in m.uniforms) {
            const v = m.uniforms[k] && m.uniforms[k].value;
            if (v && v.isTexture) texs.add(v);
          }
        }
        if (m.map && m.map.isTexture) texs.add(m.map);
        if (typeof m.dispose === 'function') m.dispose();
      }
      for (const t of textures) if (t) texs.add(t);
      for (const g of geos) if (g && typeof g.dispose === 'function') g.dispose();
      for (const t of texs) if (t && typeof t.dispose === 'function') t.dispose();
      root.clear();
    } catch (err) { /* best-effort cleanup; the renderer is being torn down */ }
    uniformSets.length = 0;
    shared.length = 0;
  }

  /* v9009 — static local matrices are composed once. Hinges, shutters,
     snowman wobble, the apple turn and the camera-following near rig remain
     dynamic, so every animated transform still runs through the same rAF. */
  const dynamicRoots = new Set([nearRoot, appleRoot, appleSpin, propRefs.snowman,
    doorPivot, shutterLeft, shutterRight, mistGroup].concat(rippleStates.map((s) => s.mesh)));
  root.updateMatrixWorld(true);
  (function freezeStatic(o) {
    if (dynamicRoots.has(o)) return;
    if (o === root || o.isMesh || o.isPoints || o.isInstancedMesh) o.matrixAutoUpdate = false;
    for (let i = 0; i < o.children.length; i++) freezeStatic(o.children[i]);
  })(root);
  update(0, null);
  return { root, update, reset, dispose, heightAt: groundHeight, pickCabin, pickProps,
    interact, triggerShake, setSnowDensity, getPropsDebug };
}
