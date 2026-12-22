/* HJ.FORM — Christmas tree field sampler (v=8818).
   Astral-noel inspired layered sampling, still deterministic pure CPU:
   drooping tiered boughs, winding ribbons, ornament clusters on the shared
   raycast anchors, a five-arm crown star and the original gift boxes.
   No renderer, timers or external assets; one buffer for the existing rAF. */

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
const RADIUS = 1.40;
const STAR_Y = 4.96;

/* Canopy, halo, garlands, gifts, aurora motes, ornaments, trunk, crown.
   v8810 removes local snowfall and low mist: the tree itself must read. */
const RECIPES = [
  { tree: 0.771, snow: 0, halo: 0.025, lights: 0.075, gift: 0.040, mist: 0, aurora: 0.009, ornaments: 0.035, trunk: 0.026, star: 0.019 },
  { tree: 0.786, snow: 0, halo: 0.022, lights: 0.070, gift: 0.038, mist: 0, aurora: 0.009, ornaments: 0.030, trunk: 0.028, star: 0.017 },
  { tree: 0.741, snow: 0, halo: 0.025, lights: 0.105, gift: 0.040, mist: 0, aurora: 0.009, ornaments: 0.035, trunk: 0.027, star: 0.018 },
  { tree: 0.688, snow: 0, halo: 0.025, lights: 0.070, gift: 0.115, mist: 0, aurora: 0.009, ornaments: 0.048, trunk: 0.028, star: 0.017 },
  { tree: 0.695, snow: 0, halo: 0.022, lights: 0.075, gift: 0.036, mist: 0, aurora: 0.090, ornaments: 0.035, trunk: 0.027, star: 0.020 },
];

const GIFTS = [
  { x: -1.36, y: 0.28, z: 0.42, hx: 0.28, hy: 0.28, hz: 0.24, yaw: -0.28 },
  { x: 1.24, y: 0.22, z: 0.46, hx: 0.22, hy: 0.22, hz: 0.19, yaw: 0.34 },
  { x: 1.02, y: 0.20, z: -0.95, hx: 0.20, hy: 0.20, hz: 0.18, yaw: 0.16 },
];

export const CHRISTMAS_GIFTS = Object.freeze(GIFTS.map((gift) => Object.freeze({ ...gift })));

/* World-space anchors shared with the instanced bell/star/light meshes. */
export function christmasOrnamentAnchors(modeValue = 0) {
  const mode = normalizeChristmasMode(modeValue);
  const scale = [1, 0.95, 0.97, 1.04, 0.84][mode];
  const anchors = [
    { kind: 10, t: 0.12, angle: 0.48 },
    { kind: 11, t: 0.19, angle: 1.72 },
    { kind: 10, t: 0.29, angle: 2.86 },
    { kind: 11, t: 0.36, angle: 4.05 },
    { kind: 10, t: 0.48, angle: 0.96 },
    { kind: 11, t: 0.55, angle: 2.22 },
    { kind: 10, t: 0.65, angle: 3.56 },
    { kind: 11, t: 0.73, angle: 5.13 },
    { kind: 10, t: 0.80, angle: 1.18 },
    { kind: 11, t: 0.88, angle: 2.68 },
    /* v8818 — staggered outer-edge baubles, bells and little stars; the
       matching instanced meshes share these exact raycast anchors. */
    { kind: 12, t: 0.22, angle: 0.88 },
    { kind: 10, t: 0.06, angle: 3.42 },
    { kind: 11, t: 0.15, angle: 5.12 },
    { kind: 10, t: 0.24, angle: 1.32 },
    { kind: 12, t: 0.41, angle: 2.48 },
    { kind: 11, t: 0.43, angle: 5.72 },
    { kind: 12, t: 0.58, angle: 4.72 },
    { kind: 10, t: 0.61, angle: 2.02 },
    { kind: 11, t: 0.69, angle: 4.42 },
    { kind: 12, t: 0.78, angle: 4.02 },
    { kind: 10, t: 0.86, angle: 3.22 },
    { kind: 12, t: 0.91, angle: 1.02 },
    { kind: 11, t: 0.94, angle: 2.08 },
  ];
  return anchors.map((anchor) => {
    const t = anchor.t;
    const rad = (RADIUS * Math.pow(1 - t, 0.98) * 0.96 + 0.050) * scale;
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
  const width = mode === 3 ? 1.10 : (mode === 4 ? 0.90 : (mode === 1 ? 1.01 : 1.04));
  const anchors = christmasOrnamentAnchors(mode);

  const treeEnd = Math.floor(n * recipe.tree);
  const snowEnd = treeEnd + Math.floor(n * recipe.snow);
  const haloEnd = snowEnd + Math.floor(n * recipe.halo);
  const lightsEnd = haloEnd + Math.floor(n * recipe.lights);
  const giftEnd = lightsEnd + Math.floor(n * recipe.gift);
  const mistEnd = giftEnd + Math.floor(n * recipe.mist);
  const auroraEnd = mistEnd + Math.floor(n * recipe.aurora);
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

  const whorlCount = mode === 1 ? 15 : (mode === 2 ? 12 : (mode === 4 ? 10 : 13));
  const branchCount = mode === 1 ? 20 : (mode === 3 ? 18 : 18);

  for (let i = 0; i < n; i += 1) {
    const seed = rng();

    /* ---- Layered Astral-style boughs: whorled tiers, drooping tips ------- */
    if (i < treeEnd) {
      const spiralMode = mode === 0 && rng() < 0.34;
      let t;
      let angle;
      let radialFrac;
      let droop;
      let ribbon;
      if (spiralMode) {
        t = Math.min(0.992, Math.pow(rng(), 0.92));
        angle = t * TAU * 5.2 + (rng() - 0.5) * 0.44;
        radialFrac = 0.66 + 0.30 * Math.pow(rng(), 0.6);
        droop = 0.06;
        ribbon = seed > 0.80;
      } else {
        const raw = rng();
        const layer = Math.floor(raw * whorlCount);
        const local = Math.pow(rng(), 0.86);
        t = Math.min(0.992, (layer + 0.05 + local * 0.94) / whorlCount);
        const branch = Math.floor(rng() * branchCount);
        const reach = Math.pow(rng(), 0.62);
        const tierTwist = layer * (mode === 1 ? 0.36 : 0.58) + (mode === 4 ? layer * 0.16 : 0);
        angle = branch * (TAU / branchCount) + tierTwist + (rng() - 0.5) * (0.07 + 0.14 * reach);
        radialFrac = mode === 1 ? 0.22 + reach * 0.76 : 0.35 + reach * 0.64;
        droop = reach * (mode === 1 ? 0.17 : 0.12) - reach * reach * (mode === 1 ? 0.29 : 0.23);
        ribbon = mode !== 1 && reach > 0.58 && seed > 0.84;
      }
      const envelope = RADIUS * width * Math.pow(1 - t, 0.98) + 0.022;
      const rad = Math.max(0.018, envelope * radialFrac + (rng() - 0.5) * 0.028);
      const wave = Math.sin(t * 38 + angle * 0.7) * 0.020;
      const y = BASE_Y + t * TREE_H + droop + wave + (rng() - 0.5) * 0.030;
      if (ribbon) {
        const ribbonTurns = mode === 2 ? 4.2 : 3.4;
        const ribbonAngle = t * TAU * ribbonTurns + (seed > 0.9 ? 1.2 : 0.2);
        const ribbonRad = envelope * 0.985 + 0.045 + (rng() - 0.5) * 0.026;
        write(i, Math.cos(ribbonAngle) * ribbonRad, BASE_Y + t * TREE_H + 0.015, Math.sin(ribbonAngle) * ribbonRad,
          1, seed, 0.72 + rng() * 0.40);
      } else {
        const highFrost = mode === 4 && seed < 0.22;
        const frost = highFrost || (radialFrac > 0.78 && seed < 0.14) || seed < 0.018;
        const kind = frost ? 9 : 0;
        write(i, Math.cos(angle) * rad, y, Math.sin(angle) * rad,
          kind, seed, (frost ? 0.66 : 0.50) + rng() * (mode === 4 ? 0.34 : 0.46));
      }
      continue;
    }

    /* ---- Snow field and circular ground light pool ----------------------- */
    if (i < snowEnd) {
      const angle = rng() * TAU;
      const rad = Math.sqrt(rng()) * (mode === 4 ? 3.0 : 2.75);
      write(i, Math.cos(angle) * rad, 0.12 + rng() * 5.85, Math.sin(angle) * rad * 0.72 - 0.12,
        3, seed, 0.72 + rng() * 1.20);
      continue;
    }
    if (i < haloEnd) {
      const angle = rng() * TAU;
      const rad = 0.26 + Math.pow(rng(), 0.72) * (mode === 3 ? 2.25 : (mode === 4 ? 1.9 : 1.95));
      write(i, Math.cos(angle) * rad, 0.014 + rng() * 0.032, Math.sin(angle) * rad,
        6, seed, 0.62 + rng() * 0.75);
      continue;
    }

    /* ---- Breathing spiral garlands (bell gold, warm + mint bulbs) -------- */
    if (i < lightsEnd) {
      const t = rng();
      const strandCount = mode === 2 ? 6 : (mode === 0 ? 4 : 5);
      const strand = Math.floor(rng() * strandCount);
      const envelope = RADIUS * width * Math.pow(1 - t, 0.98);
      const rad = envelope + 0.055 + (rng() - 0.5) * 0.034;
      const angle = t * TAU * (mode === 0 ? 5.0 : (mode === 2 ? 4.6 : 3.9)) + strand * (TAU / strandCount) + (rng() - 0.5) * 0.05;
      const y = BASE_Y + t * TREE_H - (mode === 1 ? 0.03 : 0) + (rng() - 0.5) * 0.030;
      const pick = rng();
      const kind = pick < 0.16 ? 10 : (pick < 0.52 ? 11 : 2);
      write(i, Math.cos(angle) * rad, y, Math.sin(angle) * rad, kind, seed,
        (kind === 10 ? 1.28 : (kind === 11 ? 1.08 : 1.22)) + rng() * 0.52);
      continue;
    }

    /* ---- Wrapped gifts: face, edge and ribbon particle glitter ----------- */
    if (i < giftEnd) {
      const pick = rng();
      const g = pick < 0.36 ? GIFTS[0] : pick < 0.69 ? GIFTS[1] : GIFTS[2];
      const p = giftPoint(rng, g);
      write(i, p[0], p[1], p[2], 5, seed, 0.60 + rng() * 0.42);
      continue;
    }

    /* ---- Low bokeh mist hugging the floor -------------------------------- */
    if (i < mistEnd) {
      const angle = rng() * TAU;
      const rad = 0.25 + Math.sqrt(rng()) * (mode === 4 ? 2.55 : 2.35);
      write(i, Math.cos(angle) * rad, 0.03 + Math.pow(rng(), 2.4) * 0.58, Math.sin(angle) * rad * 0.72 - 0.1,
        12, seed, 1.1 + rng() * 1.8);
      continue;
    }

    /* ---- Aurora dust in the back of the stage ---------------------------- */
    if (i < auroraEnd) {
      const band = Math.floor(rng() * 3);
      const x = (rng() * 2 - 1) * 2.7;
      const y = 1.0 + Math.pow(rng(), 0.7) * 4.5;
      const z = -1.55 - band * 0.16 + Math.sin(x * 1.05 + y * 0.48 + band * 1.9) * 0.32 + (rng() - 0.5) * 0.14;
      write(i, x, y, z, 7, seed, 0.72 + Math.pow(rng(), 2.0) * 1.65);
      continue;
    }

    /* ---- Ornament clusters around the exact raycast anchors -------------- */
    if (i < ornamentsEnd) {
      const anchor = anchors[Math.floor(rng() * anchors.length)];
      if (rng() < 0.16) {
        const t = 0.10 + rng() * 0.78;
        const angle = rng() * TAU;
        const rad = RADIUS * width * Math.pow(1 - t, 0.98) * (0.90 + rng() * 0.08) + 0.04;
        const pick = rng();
        const kind = pick < 0.44 ? 10 : (pick < 0.74 ? 4 : 11);
        write(i, Math.cos(angle) * rad, BASE_Y + t * TREE_H, Math.sin(angle) * rad, kind, seed,
          (kind === 4 ? 1.48 : 1.18) + rng() * 0.46);
      } else {
        const spread = Math.pow(rng(), 0.72) * (seed < 0.5 ? 0.085 : 0.045);
        const spin = rng() * TAU;
        const lift = (rng() - 0.5) * 0.11;
        const kind = rng() < 0.30 ? 4 : anchor.kind;
        write(i,
          anchor.x + Math.cos(spin) * spread,
          anchor.y + lift,
          anchor.z + Math.sin(spin) * spread,
          kind, seed, (kind === 4 ? 1.42 : 1.18) + rng() * 0.48);
      }
      continue;
    }

    /* ---- Trunk core ------------------------------------------------------- */
    if (i < trunkEnd) {
      const angle = rng() * TAU;
      const rad = Math.sqrt(rng()) * (0.105 - (rng() - 0.5) * 0.015);
      write(i, Math.cos(angle) * rad, 0.10 + rng() * 0.74, Math.sin(angle) * rad, 8, seed, 0.78 + rng() * 0.38);
      continue;
    }

    /* ---- Five-arm crown star with dense warm core ------------------------- */
    if (i < starStart) {
      const arm = Math.floor(rng() * 8);
      const core = rng() < 0.34;
      const ray = (arm % 2 === 0) ? 0.46 : 0.28;
      const rad = core ? Math.pow(rng(), 1.3) * 0.16 : Math.pow(rng(), 1.42) * ray;
      const angle = arm * (TAU / 8) + Math.PI / 2 + (rng() - 0.5) * 0.085;
      write(i, Math.cos(angle) * rad + (rng() - 0.5) * 0.022, STAR_Y + Math.sin(angle) * rad, (rng() - 0.5) * 0.070,
        4, seed, (core ? 1.65 : 1.88) + rng() * 0.95);
      continue;
    }

    /* ---- The few remaining points reinforce the crown core ---------------- */
    const fade = Math.pow(rng(), 1.15) * 0.30;
    const theta = rng() * TAU;
    write(i, Math.cos(theta) * fade, STAR_Y + Math.sin(theta) * fade, (rng() - 0.5) * 0.05,
      4, seed, 1.75 + rng() * 0.85);
  }

  return {
    count: n,
    positions: position,
    kinds: aKind,
    seeds: aSeed,
    sizes: aSize,
    mode,
    seed: mulberry32(baseSeed)(),
    bounds: { height: 5.9, radius: 2.9 },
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
