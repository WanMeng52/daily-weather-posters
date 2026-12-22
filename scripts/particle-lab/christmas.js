/* HJ.FORM — Christmas tree field sampler.
   Pure deterministic CPU sampling. No renderer, timers or external assets:
   the output is one particle buffer consumed by the existing rAF engine.

   Layers (one aKind channel): 0 needles, 1 boughs, 2 garland bulbs, 3 snow,
   4 stars, 5 gift glitter, 6 ground halo, 7 aurora motes, 8 trunk, 9 frost,
   10 bells, 11 warm lights, 12 low mist. All five silhouettes are built from
   the same conical volume: dense shells, drooping whorls, frost tips and
   independently breathing garlands, wrapped around the existing three gifts. */

export const CHRISTMAS_TREES = Object.freeze([
  { id: 'spiral', label: '经典螺旋树', short: 'SPIRAL', en: 'CLASSIC SPIRAL' },
  { id: 'cedar', label: '松针雪松', short: 'CEDAR', en: 'SNOW CEDAR' },
  { id: 'pulse', label: '彩灯脉冲树', short: 'PULSE', en: 'PULSE LIGHTS' },
  { id: 'gifts', label: '星顶礼物树', short: 'GIFTS', en: 'STAR & GIFTS' },
  { id: 'aurora', label: '极光雪夜树', short: 'AURORA', en: 'AURORA NIGHT' },
]);

export const CHRISTMAS_DEFAULT_MODE = 0;
const TAU = Math.PI * 2;
const BASE_Y = 0.55;
const TREE_H = 4.08;
const RADIUS = 1.34;
const STAR_Y = 4.96;

/* Weights are laid out back-to-front: canopy, snow, halo, garlands, gifts,
   low mist, optional aurora motes, ornaments, trunk, then the rest is star. */
const RECIPES = [
  { tree: 0.708, snow: 0.070, halo: 0.032, lights: 0.060, gift: 0.035, mist: 0.035, aurora: 0, ornaments: 0.022, trunk: 0.022, star: 0.016 },
  { tree: 0.716, snow: 0.075, halo: 0.030, lights: 0.055, gift: 0.035, mist: 0.030, aurora: 0, ornaments: 0.020, trunk: 0.024, star: 0.015 },
  { tree: 0.688, snow: 0.065, halo: 0.032, lights: 0.085, gift: 0.035, mist: 0.032, aurora: 0, ornaments: 0.025, trunk: 0.022, star: 0.016 },
  { tree: 0.635, snow: 0.060, halo: 0.033, lights: 0.055, gift: 0.105, mist: 0.030, aurora: 0, ornaments: 0.040, trunk: 0.026, star: 0.016 },
  { tree: 0.585, snow: 0.100, halo: 0.030, lights: 0.055, gift: 0.035, mist: 0.035, aurora: 0.090, ornaments: 0.025, trunk: 0.030, star: 0.015 },
];

const GIFTS = [
  { x: -1.36, y: 0.28, z: 0.42, hx: 0.28, hy: 0.28, hz: 0.24, yaw: -0.28 },
  { x: 1.24, y: 0.22, z: 0.46, hx: 0.22, hy: 0.22, hz: 0.19, yaw: 0.34 },
  { x: 1.02, y: 0.20, z: -0.95, hx: 0.20, hy: 0.20, hz: 0.18, yaw: 0.16 },
];

export const CHRISTMAS_GIFTS = Object.freeze(GIFTS.map((gift) => Object.freeze({ ...gift })));

/* World-space anchors shared with the instanced bell/star meshes. They sit on
   the outer shell of the conical canopy, clear of the particle ribbons. */
export function christmasOrnamentAnchors(modeValue = 0) {
  const mode = normalizeChristmasMode(modeValue);
  const scale = [1, 0.95, 0.97, 1.04, 0.82][mode];
  const anchors = [
    { kind: 10, t: 0.12, angle: 0.48 },
    { kind: 11, t: 0.19, angle: 1.72 },
    { kind: 10, t: 0.29, angle: 2.86 },
    { kind: 11, t: 0.36, angle: 4.05 },
    { kind: 10, t: 0.48, angle: 0.96 },
    { kind: 11, t: 0.55, angle: 2.22 },
    { kind: 10, t: 0.65, angle: 3.56 },
    { kind: 11, t: 0.73, angle: 5.13 },
    { kind: 11, t: 0.80, angle: 1.18 }
  ];
  return anchors.map((anchor) => {
    const t = anchor.t;
    const rad = (RADIUS * Math.pow(1 - t, 1.02) * 0.97 + 0.055) * scale;
    return {
      ...anchor,
      x: Math.cos(anchor.angle) * rad,
      y: BASE_Y + t * TREE_H,
      z: Math.sin(anchor.angle) * rad
    };
  });
}

export function normalizeChristmasMode(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < CHRISTMAS_TREES.length ? n : CHRISTMAS_DEFAULT_MODE;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function giftPoint(rng, g) {
  let lx;
  let ly;
  let lz;
  if (rng() < 0.68) {
    const axis = Math.floor(rng() * 3);
    const s1 = rng() < 0.5 ? -1 : 1;
    const s2 = rng() < 0.5 ? -1 : 1;
    const t = rng() * 2 - 1;
    if (axis === 0) { lx = t * g.hx; ly = s1 * g.hy; lz = s2 * g.hz; }
    else if (axis === 1) { lx = s1 * g.hx; ly = t * g.hy; lz = s2 * g.hz; }
    else { lx = s1 * g.hx; ly = s2 * g.hy; lz = t * g.hz; }
  } else {
    const axis = Math.floor(rng() * 3);
    const s = rng() < 0.5 ? -1 : 1;
    const u = rng() * 2 - 1;
    const v = rng() * 2 - 1;
    if (axis === 0) { lx = s * g.hx; ly = u * g.hy; lz = v * g.hz; }
    else if (axis === 1) { lx = u * g.hx; ly = s * g.hy; lz = v * g.hz; }
    else { lx = u * g.hx; ly = v * g.hy; lz = s * g.hz; }
  }
  const c = Math.cos(g.yaw);
  const s = Math.sin(g.yaw);
  return [g.x + lx * c + lz * s, g.y + ly, g.z - lx * s + lz * c];
}

export function sampleChristmasParticles(count, modeValue = 0) {
  const n = Math.max(240, Math.floor(Number(count) || 80000));
  const mode = normalizeChristmasMode(modeValue);
  const recipe = RECIPES[mode];
  const baseSeed = (0xc0ffee + Math.imul(mode + 1, 0x9e3779b1)) >>> 0;
  const rng = mulberry32(baseSeed);
  const position = new Float32Array(n * 3);
  const aKind = new Float32Array(n);
  const aSeed = new Float32Array(n);
  const aSize = new Float32Array(n);
  const width = mode === 3 ? 1.06 : (mode === 4 ? 0.82 : 1);

  const treeEnd = Math.floor(n * recipe.tree);
  const snowEnd = treeEnd + Math.floor(n * recipe.snow);
  const haloEnd = snowEnd + Math.floor(n * recipe.halo);
  const lightsEnd = haloEnd + Math.floor(n * recipe.lights);
  const giftEnd = lightsEnd + Math.floor(n * recipe.gift);
  const mistEnd = giftEnd + Math.floor(n * recipe.mist);
  const auroraEnd = mode === 4 ? mistEnd + Math.floor(n * recipe.aurora) : mistEnd;
  const ornamentsEnd = auroraEnd + Math.floor(n * recipe.ornaments);
  const trunkEnd = ornamentsEnd + Math.floor(n * recipe.trunk);
  const starStart = Math.min(n - 2, trunkEnd);

  const write = (i, x, y, z, kind, seed, size) => {
    const k = i * 3;
    position[k] = x;
    position[k + 1] = y;
    position[k + 2] = z;
    aKind[i] = kind;
    aSeed[i] = seed;
    aSize[i] = size;
  };

  for (let i = 0; i < n; i += 1) {
    const seed = rng();

    /* ---- Canopy: layered volume, from trunk to frosty crown ------------ */
    if (i < treeEnd) {
      const t = Math.min(0.992, 1 - Math.sqrt(1 - rng() * 0.995));
      if (mode === 1) {
        const layer = Math.floor(rng() * 12);
        const tt = Math.min(0.992, (layer + 0.08 + Math.pow(rng(), 0.86) * 0.94) / 12);
        const s = Math.pow(rng(), 0.58);
        const branch = Math.floor(rng() * 16);
        const theta = branch * (TAU / 16) + layer * 0.36 + (rng() - 0.5) * (0.08 + 0.14 * s);
        const rad = Math.max(0.025, RADIUS * width * (1 - tt) * s * 0.97 + (rng() - 0.5) * 0.03);
        const y = BASE_Y + tt * TREE_H + s * 0.18 - s * s * 0.31 + (rng() - 0.5) * 0.04;
        const frost = s > 0.62 && seed < 0.60;
        const kind = frost ? 9 : (s > 0.42 && seed > 0.88 ? 1 : 0);
        write(i, Math.cos(theta) * rad, y, Math.sin(theta) * rad, kind, seed, (frost ? 0.72 : 0.52) + rng() * 0.5);
      } else {
        const envelope = RADIUS * width * Math.pow(1 - t, mode === 4 ? 1.08 : 0.98) + 0.028;
        const shell = rng() < 0.76 ? 0.72 + 0.26 * Math.pow(rng(), 0.56) : Math.pow(rng(), 0.7);
        const turns = mode === 0 ? 5.2 : (mode === 2 ? 3.6 : 2.7);
        const angle = rng() < 0.36
          ? t * TAU * turns + (rng() - 0.5) * (mode === 4 ? 0.60 : 0.36)
          : rng() * TAU;
        const rad = Math.max(0.02, envelope * shell);
        const wave = Math.sin(t * (mode === 3 ? 42 : 34) + angle * 0.5) * 0.022;
        const y = BASE_Y + t * TREE_H + (rng() - 0.5) * 0.045 - (1 - shell) * 0.028 + wave;
        const frost = (t > 0.48 && seed < 0.26) || seed < 0.055;
        const stem = !frost && seed > 0.935;
        const kind = frost ? 9 : (stem ? 1 : 0);
        write(i, Math.cos(angle) * rad, y, Math.sin(angle) * rad, kind, seed, (frost ? 0.66 : 0.48) + rng() * (mode === 4 ? 0.30 : 0.48));
      }
      continue;
    }

    /* ---- Snow field and circular ground light pool --------------------- */
    if (i < snowEnd) {
      const angle = rng() * TAU;
      const rad = Math.sqrt(rng()) * 2.7;
      write(i, Math.cos(angle) * rad, 0.12 + rng() * 5.85, Math.sin(angle) * rad * 0.72 - 0.12,
        3, seed, 0.72 + rng() * 1.25);
      continue;
    }
    if (i < haloEnd) {
      const angle = rng() * TAU;
      const rad = 0.28 + Math.pow(rng(), 0.68) * (mode === 3 ? 2.1 : 1.85);
      write(i, Math.cos(angle) * rad, 0.016 + rng() * 0.035, Math.sin(angle) * rad,
        6, seed, 0.72 + rng() * 1.0);
      continue;
    }

    /* ---- Breathing spiral garlands (bell gold, warm + mint bulbs) ------ */
    if (i < lightsEnd) {
      const t = rng();
      const strandCount = mode === 2 ? 6 : (mode === 0 ? 4 : 5);
      const strand = Math.floor(rng() * strandCount);
      const rad = RADIUS * width * (1 - t) * (mode === 1 ? 0.94 : 0.98) + 0.06 + (rng() - 0.5) * 0.035;
      const angle = t * TAU * (mode === 0 ? 5.0 : (mode === 2 ? 4.2 : 3.6)) + strand * (TAU / strandCount) + (rng() - 0.5) * 0.05;
      const y = BASE_Y + t * TREE_H + (rng() - 0.5) * 0.035 - (mode === 1 ? 0.035 : 0);
      const pick = rng();
      const kind = pick < 0.16 ? 10 : (pick < 0.52 ? 11 : 2);
      write(i, Math.cos(angle) * rad, y, Math.sin(angle) * rad, kind, seed,
        (kind === 10 ? 1.35 : (kind === 11 ? 1.12 : 1.28)) + rng() * 0.62);
      continue;
    }

    /* ---- Wrapped gifts: face and ribbon particle glitter -------------- */
    if (i < giftEnd) {
      const pick = rng();
      const g = pick < 0.36 ? GIFTS[0] : pick < 0.69 ? GIFTS[1] : GIFTS[2];
      const p = giftPoint(rng, g);
      write(i, p[0], p[1], p[2], 5, seed, 0.62 + rng() * 0.42);
      continue;
    }

    /* ---- Low bokeh mist hugging the floor ------------------------------ */
    if (i < mistEnd) {
      const angle = rng() * TAU;
      const rad = 0.25 + Math.sqrt(rng()) * 2.45;
      write(i, Math.cos(angle) * rad, 0.03 + Math.pow(rng(), 2.4) * 0.62, Math.sin(angle) * rad * 0.72 - 0.1,
        12, seed, 1.1 + rng() * 1.8);
      continue;
    }

    /* ---- Aurora dust in the back of the stage -------------------------- */
    if (i < auroraEnd) {
      const band = Math.floor(rng() * 3);
      const x = (rng() * 2 - 1) * 2.7;
      const y = 1.0 + Math.pow(rng(), 0.7) * 4.4;
      const z = -1.55 - band * 0.16 + Math.sin(x * 1.05 + y * 0.48 + band * 1.9) * 0.32 + (rng() - 0.5) * 0.14;
      write(i, x, y, z, 7, seed, 0.72 + Math.pow(rng(), 2.0) * 1.65);
      continue;
    }

    /* ---- Mounted ornaments: small gold stars, bells and wicks ---------- */
    if (i < ornamentsEnd) {
      const t = 0.10 + rng() * 0.76;
      const angle = rng() * TAU;
      const rad = RADIUS * width * (1 - t) * (0.88 + rng() * 0.10) + 0.04;
      const pick = rng();
      const kind = pick < 0.36 ? 10 : (pick < 0.70 ? 4 : 11);
      write(i, Math.cos(angle) * rad, BASE_Y + t * TREE_H, Math.sin(angle) * rad, kind, seed,
        (kind === 4 ? 1.55 : 1.25) + rng() * 0.55);
      continue;
    }

    /* ---- Trunk core ----------------------------------------------------- */
    if (i < trunkEnd) {
      const angle = rng() * TAU;
      const rad = Math.sqrt(rng()) * (0.105 - (rng() - 0.5) * 0.015);
      write(i, Math.cos(angle) * rad, 0.10 + rng() * 0.72, Math.sin(angle) * rad, 8, seed, 0.78 + rng() * 0.38);
      continue;
    }

    /* ---- Four-arm crown star with dense warm core ----------------------- */
    const arm = Math.floor(rng() * 4);
    const rad = Math.pow(rng(), 1.32) * 0.43;
    const angle = arm * (Math.PI / 2) + (rng() - 0.5) * 0.15;
    write(i, Math.cos(angle) * rad + (rng() - 0.5) * 0.025, STAR_Y + Math.sin(angle) * rad, (rng() - 0.5) * 0.075,
      4, seed, 1.9 + rng() * 1.05);
  }

  return {
    count: n,
    positions: position,
    kinds: aKind,
    seeds: aSeed,
    sizes: aSize,
    mode,
    seed: mulberry32(baseSeed)(),
    bounds: { height: 5.9, radius: 2.8 },
  };
}

/* Optional, non-blocking GLTF hand-off for a future CC0 tree asset. The
   particle sampler never waits for a network asset and remains the complete
   default renderer; no external model is requested by the current lab. */
export function loadOptionalChristmasGltf(loaderFactory, url) {
  if (typeof loaderFactory !== 'function' || !url) return null;
  try {
    const loader = loaderFactory();
    return loader && typeof loader.loadAsync === 'function' ? loader.loadAsync(url) : null;
  } catch (err) {
    return null;
  }
}
