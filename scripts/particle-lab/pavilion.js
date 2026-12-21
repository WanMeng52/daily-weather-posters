/* HJ.FORM V1.2 — PAVILION FIELD
 * An original, sampled architectural pavilion. Every point is baked from a
 * real three-dimensional construction part; the decomposition shader only
 * moves these samples, so the assembled silhouette stays exact at rest.
 */

export const PAVILION_PARTS = Object.freeze([
  { id: 'roof', label: '屋面', labelEn: 'ROOF', color: '#c8e2ff', hint: '悬挑折板与纵向肋' },
  { id: 'frame', label: '结构框架', labelEn: 'FRAME', color: '#8fafd2', hint: '四榀门式刚架' },
  { id: 'wall', label: '竖向墙体', labelEn: 'SCREENS', color: '#aebdca', hint: '侧向竖向格栅' },
  { id: 'base', label: '基座平台', labelEn: 'PLINTH', color: '#61798e', hint: '双层台地与模数线' },
  { id: 'core', label: '核心筒', labelEn: 'CORE', color: '#e2d3b9', hint: '圆形展陈台与设备核' },
  { id: 'stair', label: '阶梯', labelEn: 'STEPS', color: '#8bd3df', hint: '前场步入式台阶' }
]);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

function roofPoint(u, v, side) {
  const x = u * 2.55;
  const z = v * 1.92;
  const y = 2.02 + 0.22 * Math.cos(clamp01(Math.abs(u)) * Math.PI * 0.5) + 0.055 * Math.cos(z * 1.2);
  const ex = x * 0.16;
  const ey = 0.96 - 0.10 * Math.abs(u);
  const ez = z * 0.10;
  return { x, y, z, ex, ey, ez, size: side === 'rib' ? 0.92 : 0.76 };
}

function framePoint(r, t, which) {
  const z = -1.28 + r * (2.56 / 3);
  const x0 = 1.52;
  if (which === 'column') {
    const x = t < 0.5 ? -x0 : x0;
    const y = 0.06 + ((t * 2) % 1) * 1.72;
    return { x, y, z, ex: 0, ey: 0.10, ez: 0, size: 1.04 };
  }
  if (which === 'cross') {
    const x = lerp(-x0, x0, t);
    return { x, y: 1.78 + 0.13 * Math.cos(x * 1.08), z, ex: 0, ey: 0.10, ez: 0, size: 0.98 };
  }
  if (which === 'rafter') {
    const x = lerp(-x0, x0, t);
    return { x, y: 1.78 + 0.13 * Math.cos(x * 1.08), z, ex: 0, ey: 0.10, ez: 0, size: 1.0 };
  }
  const x = t < 0.5 ? -x0 : x0;
  const y = lerp(0.56, 1.73, (t * 2) % 1);
  return { x, y, z, ex: 0, ey: 0.10, ez: 0, size: 0.76 };
}

function wallPoint(kind, t, side, rand) {
  const y0 = 0.06 + rand() * 0.025;
  if (kind === 'louver') {
    const z = (side === 0 ? -1 : 1) * lerp(0.12, 1.30, t);
    return { x: side * 1.94, y: lerp(y0, 1.58, t), z, ex: side * 0.80, ey: 0.02, ez: 0, size: 0.86 };
  }
  if (kind === 'rail') {
    const z = (side === 0 ? -1 : 1) * lerp(0.12, 1.30, rand());
    const y = 0.42 + Math.floor(t * 4) * 0.38;
    return { x: side * 1.94, y, z, ex: side * 0.80, ey: 0.02, ez: 0, size: 0.72 };
  }
  const x = lerp(-1.32, 1.32, t);
  const y = lerp(0.06, 1.64, rand());
  return { x, y, z: -1.51, ex: 0, ey: 0.04, ez: -0.66, size: 0.8 };
}

function basePoint(kind, t, rand) {
  const y = 0.055;
  if (kind === 'edge') {
    const p = t * 4;
    const s = Math.floor(p);
    const q = p - s;
    if (s === 0) return { x: lerp(-2.25, 2.25, q), y, z: -1.56, ex: 0, ey: -0.42, ez: 0, size: 0.92 };
    if (s === 1) return { x: 2.25, y, z: lerp(-1.56, 1.56, q), ex: 0, ey: -0.42, ez: 0, size: 0.92 };
    if (s === 2) return { x: lerp(2.25, -2.25, q), y, z: 1.56, ex: 0, ey: -0.42, ez: 0, size: 0.92 };
    return { x: -2.25, y, z: lerp(1.56, -1.56, q), ex: 0, ey: -0.42, ez: 0, size: 0.92 };
  }
  if (kind === 'inner') {
    const inset = 0.10 + Math.floor(t * 3) * 0.11;
    const w = 2.25 - inset;
    const d = 1.56 - inset;
    const p = rand() * 4;
    const s = Math.floor(p);
    const q = p - s;
    const z = s === 0 ? -d : s === 1 ? d : lerp(-d, d, q);
    const x = s === 0 || s === 2 ? lerp(-w, w, q) : s === 1 ? w : -w;
    return { x, y, z, ex: 0, ey: -0.42, ez: 0, size: 0.68 };
  }
  const row = Math.floor(t * 11);
  const z = lerp(-1.48, 1.48, row / 10);
  return { x: lerp(-2.12, 2.12, rand()), y, z, ex: 0, ey: -0.42, ez: 0, size: 0.48 };
}

function corePoint(kind, t, rand) {
  const radius = 0.43;
  const cx = 0.33;
  const cz = -0.42;
  const angle = rand() * Math.PI * 2;
  const ex = 0.20;
  const ey = 0.24;
  const ez = 0.30;
  if (kind === 'deck') {
    /* A low circular exhibition deck anchors the core to the plinth. Its
       rim and floor samples share the core group so one voice/gesture
       command can highlight or separate the complete display nucleus. */
    const rim = rand() < 0.55;
    const r = rim ? 0.82 : Math.sqrt(rand()) * 0.80;
    return {
      x: cx + Math.cos(angle) * r,
      y: rim ? 0.19 + rand() * 0.035 : 0.17,
      z: cz + Math.sin(angle) * r,
      ex, ey, ez, size: rim ? 0.86 : 0.62 + rand() * 0.12
    };
  }
  if (kind === 'ring') {
    const ring = Math.floor(t * 5);
    const a = rand() * Math.PI * 2;
    return {
      x: cx + Math.cos(a) * radius,
      y: 0.10 + ring * 0.39,
      z: cz + Math.sin(a) * radius,
      ex, ey, ez, size: 0.82
    };
  }
  const rib = Math.floor(t * 18);
  const a = (rib / 18) * Math.PI * 2;
  return {
    x: cx + Math.cos(a) * radius,
    y: lerp(0.08, 1.66, rand()),
    z: cz + Math.sin(a) * radius,
    ex, ey, ez, size: 0.78 + (kind === 'cap' ? 0.15 : 0)
  };
}

function stairPoint(kind, t, rand) {
  const width = 0.88;
  if (kind === 'step') {
    const n = Math.floor(t * 6);
    const z = lerp(1.56, 2.48, n / 5);
    const y = lerp(0.05, 0.012, n / 5);
    return { x: lerp(-width, width, rand()), y, z, ex: 0, ey: -0.10, ez: 0.86, size: 0.64 };
  }
  if (kind === 'riser') {
    const n = Math.floor(t * 6);
    const z = lerp(1.56, 2.48, n / 5);
    return { x: rand() < 0.5 ? -width : width, y: lerp(0.015, 0.06, rand()), z, ex: 0, ey: -0.10, ez: 0.86, size: 0.9 };
  }
  const z = lerp(1.56, 2.48, rand());
  return { x: rand() < 0.5 ? -width : width, y: lerp(0.02, 0.065, rand()), z, ex: 0, ey: -0.10, ez: 0.86, size: 0.9 };
}

function sitePoint(t, rand) {
  const z = -2.6 + Math.floor(rand() * 27) * 0.2;
  if (t < 0.5) return { x: -3.0 + rand() * 6.0, y: 0, z, ex: 0, ey: 0, ez: 0, size: 0.48 };
  const x = -3.0 + Math.floor(rand() * 31) * 0.2;
  return { x, y: 0, z: -2.6 + rand() * 5.2, ex: 0, ey: 0, ez: 0, size: 0.48 };
}

export function samplePavilionParticles(count) {
  const n = Math.max(1, Math.round(Number(count) || 80000));
  const rand = mulberry32(0x1a2b3c4d);
  const position = new Float32Array(n * 3);
  const aPart = new Float32Array(n);
  const aExplode = new Float32Array(n * 3);
  const aSeed = new Float32Array(n);
  const aSize = new Float32Array(n);
  const edgeZ = [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0, 5.5, 6.0];
  const edgeX = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
  for (let i = 0; i < n; i += 1) {
    const pick = rand();
    let p;
    let part = 6;
    if (pick < 0.12) {
      p = sitePoint(rand(), rand);
    } else if (pick < 0.27) {
      part = 3;
      const k = rand();
      p = basePoint(k < 0.34 ? 'edge' : k < 0.55 ? 'inner' : 'hatch', rand(), rand);
    } else if (pick < 0.47) {
      part = 1;
      const r = Math.floor(rand() * 4);
      const k = rand();
      p = k < 0.42 ? framePoint(r, rand(), 'column') : k < 0.67 ? framePoint(r, rand(), 'cross') : k < 0.86 ? framePoint(r, rand(), 'rafter') : framePoint(r, rand(), 'tie');
    } else if (pick < 0.66) {
      part = 0;
      const k = rand();
      if (k < 0.45) {
        const z = edgeZ[Math.floor(rand() * edgeZ.length)] / 1.92 - 1;
        p = roofPoint(lerp(-1, 1, rand()), z, 'rib');
      } else if (k < 0.78) {
        const u = edgeX[Math.floor(rand() * edgeX.length)] / 6.5 - 1;
        p = roofPoint(u, lerp(-1, 1, rand()), 'rib');
      } else {
        p = roofPoint(lerp(-1, 1, rand()), lerp(-1, 1, rand()), 'skin');
      }
    } else if (pick < 0.81) {
      part = 2;
      const k = rand();
      const side = rand() < 0.5 ? -1 : 1;
      if (k < 0.16) p = wallPoint('back', rand(), side, rand);
      else if (k < 0.58) {
        const bay = Math.floor(rand() * 10);
        p = wallPoint('louver', bay / 9, side, rand);
      } else p = wallPoint('rail', rand(), side, rand);
    } else if (pick < 0.92) {
      part = 4;
      const k = rand();
      p = corePoint(k < 0.16 ? 'deck' : k < 0.42 ? 'ring' : k < 0.94 ? 'rib' : 'cap', rand(), rand);
    } else {
      part = 5;
      const k = rand();
      p = stairPoint(k < 0.48 ? 'step' : k < 0.7 ? 'riser' : 'edge', rand(), rand);
    }
    const j = i * 3;
    // small grain on line samples keeps the cloud tactile without softening
    // the silhouette beyond one coarse point diameter.
    const grain = part === 6 ? 0.008 : 0.012;
    position[j] = p.x + (rand() - 0.5) * grain;
    position[j + 1] = p.y + (rand() - 0.5) * grain;
    position[j + 2] = p.z + (rand() - 0.5) * grain;
    aPart[i] = part;
    aExplode[j] = p.ex;
    aExplode[j + 1] = p.ey;
    aExplode[j + 2] = p.ez;
    aSeed[i] = rand();
    aSize[i] = p.size || 0.8;
  }
  return { count: n, position, aPart, aExplode, aSeed, aSize };
}
