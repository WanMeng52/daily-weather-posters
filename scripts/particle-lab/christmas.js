/* HJ.FORM — Christmas tree field sampler (v=9016).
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

// One shared intro clock (seconds). The carriage crosses the sky BEFORE the
// seed lands; growth only starts after the ripple, and dressing follows it.
export const OPENING = Object.freeze({
  flightStart: 0.55, flightEnd: 4.35, seedDrop: 4.42, seedLand: 5.72, rippleEnd: 7.45,
  growStart: 5.86, growEnd: 8.82, decorStart: 8.90,
  appleStart: 9.05, appleEnd: 10.35,
  orbitStart: 9.20, orbitEnd: 10.85,
  cardsStart: 9.25, cardsEnd: 11.15,
  snowStart: 9.70, snowEnd: 11.25, themeEnd: 11.40,
  titleStart: 11.80, titleEnd: 13.80, total: 15.00
});
/* The opening clock advances faster than wall-clock time while every staged
   gesture keeps its original spacing. 1.6× turns the 15 s score into ~9.4 s
   without shortening the seed flight, growth, or title reveal themselves. */
export const CHRISTMAS_OPENING_RATE = 1.6;
export const FLIGHT = Object.freeze({
  drop: OPENING.seedDrop, start: OPENING.flightStart,
  lap: OPENING.flightEnd - OPENING.flightStart, end: OPENING.flightEnd
});
export function sampleSleigh(age, out) {
  const t = age - FLIGHT.start;
  // A straight, high, one-way crossing over the crown. No second lap: once
  // the carriage leaves the right edge it stays gone while the seed falls.
  const raw = t / FLIGHT.lap;
  const u = Math.max(0, Math.min(1, raw));
  const inside = raw > 0 && raw < 1;
  out.x = -7.2 + 14.4 * u;
  out.y = 4.72 + 0.32 * Math.sin(Math.PI * u) + 0.08 * Math.sin(4 * Math.PI * u + 0.4);
  out.z = -3.0 + 0.55 * u;
  out.dx = inside ? 14.4 / FLIGHT.lap : 0;
  out.dy = inside
    ? (-0.32 * Math.PI * Math.cos(Math.PI * u) - 0.32 * Math.PI * Math.cos(4 * Math.PI * u + 0.4)) / FLIGHT.lap
    : 0;
  out.dz = inside ? 0.55 / FLIGHT.lap : 0;
  return out;
}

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

/* 9010 — portrait gift clusters. Desktop keeps the generous two-row scatter;
   the phone stage uses one compact half-ring under the tree so every box,
   the apple, snowman and cabin remain inside the same narrow frame. */
const MOBILE_GIFT_XZ = Object.freeze([
  [-1.13, 1.06], [1.00, 1.18], [0.45, 1.38],
  [-0.23, 1.84], [-1.00, 1.59], [-1.62, 0.83],
  [-1.59, -0.43], [1.59, -0.74], [2.05, 0.00], [0.35, 1.97]
]);

export function placeChristmasGift(gift, index, mobile) {
  if (!mobile || !gift) return gift;
  const xz = MOBILE_GIFT_XZ[index];
  return xz ? { ...gift, x: xz[0], z: xz[1] } : gift;
}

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

/* AURORA NOËL v2 — shared bough grammar for both the needle field and the
   instanced 3D ornaments / fairy-light wiring. Five silhouettes, all built
   from the same deterministic maths so hung objects always meet a real bough. */
const TREE_PROFILES = [
  { width: 1.04, whorls: 13, branches: 15, twist: 2.39996, swirl: 0.26, droop: 0.80, tipLift: 0.34, lift: 0.20, open: 0.05, ornamentDensity: 0.50, snow: 0.25 },
  { width: 1.01, whorls: 15, branches: 18, twist: 2.10, swirl: 0.12, droop: 1.02, tipLift: 0.32, lift: 0.19, open: 0.00, ornamentDensity: 0.42, snow: 0.52 },
  { width: 1.04, whorls: 12, branches: 15, twist: 2.39996, swirl: 0.20, droop: 0.80, tipLift: 0.37, lift: 0.20, open: 0.10, ornamentDensity: 0.55, snow: 0.17 },
  { width: 1.10, whorls: 13, branches: 15, twist: 1.92, swirl: 0.15, droop: 0.86, tipLift: 0.35, lift: 0.20, open: 0.00, ornamentDensity: 0.47, snow: 0.22 },
  { width: 0.90, whorls: 10, branches: 15, twist: 2.62, swirl: 0.34, droop: 0.65, tipLift: 0.40, lift: 0.18, open: 0.22, ornamentDensity: 0.54, snow: 0.43 }
];

function auroraHash(value) {
  const x = Math.sin(value * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function christmasTreeProfile(modeValue = 0) {
  const mode = normalizeChristmasMode(modeValue);
  return { ...TREE_PROFILES[mode], mode };
}

/* Each bough is a curved, sagging spine ending in a gently lifted tip. Twigs
   branch from that analytic spine, never from a flat cone. */
export function christmasBranchLayout(modeValue = 0) {
  const mode = normalizeChristmasMode(modeValue);
  const p = christmasTreeProfile(mode);
  const out = [];
  for (let layer = 0; layer < p.whorls; layer += 1) {
    const tier = (layer + 0.55) / p.whorls;
    const count = Math.max(6, Math.round(p.branches * (1 - 0.56 * tier)));
    for (let index = 0; index < count; index += 1) {
      const h1 = auroraHash(layer * 3.17 + index * 5.73 + mode * 17.31);
      const h2 = auroraHash(layer * 9.71 + index * 2.39 + mode * 4.13);
      const phase = Math.sin(layer * 31.7 + index * 11.3);
      const spine = index * TAU / count + layer * p.twist + 0.10 * phase;
      const lengthScale = (0.86 + 0.14 * h1) * (1 - p.open * 0.5 * h1 * h1) * (0.94 + 0.06 * Math.abs(phase));
      const reach = (RADIUS * p.width * Math.pow(1 - tier, 0.94) + 0.015) * lengthScale;
      const droop = p.droop * (0.86 + 0.22 * h2);
      const tip = (p.tipLift - p.lift + 2 * droop) / 5;
      out.push({
        layer, tier, index, count, spine, phase, reach,
        baseY: BASE_Y + TREE_H * tier,
        droop, tip, lift: p.lift,
        bend: (h2 * 2 - 1) * (0.12 + p.open * 0.22) + p.swirl,
        swirl: 0
      });
    }
  }
  return out;
}

export function sampleChristmasBough(branch, u, out = [0, 0, 0]) {
  const uu = Math.max(0, Math.min(1, u));
  const angle = branch.spine + branch.bend * Math.pow(uu, 1.55) + branch.swirl * uu * uu;
  const rad = 0.032 + (branch.reach - 0.032) * Math.pow(uu, 0.92);
  out[0] = Math.cos(angle) * rad;
  out[1] = branch.baseY + branch.lift * uu - branch.droop * uu * uu + branch.tip * Math.pow(uu, 5);
  out[2] = Math.sin(angle) * rad;
  return out;
}

/* Hanging points are sampled on the outer third of real boughs, from the
   lower tiers to the top. The renderer adds hooks, cords and silver caps. */
export function christmasHangingAnchors(modeValue = 0) {
  const mode = normalizeChristmasMode(modeValue);
  const p = christmasTreeProfile(mode);
  const layout = christmasBranchLayout(mode);
  const byLayer = [];
  for (const b of layout) {
    if (!byLayer[b.layer]) byLayer[b.layer] = [];
    byLayer[b.layer].push(b);
  }
  const anchors = [];
  const tmp = [0, 0, 0];
  for (let layer = 0; layer < p.whorls - 1; layer += 1) {
    const row = byLayer[layer];
    if (!row) continue;
    const k = Math.max(2, Math.round(row.length * p.ornamentDensity));
    for (let j = 0; j < k; j += 1) {
      const bi = Math.floor(((j + 0.5) * row.length / k + layer * 0.37 + j * 0.19) % row.length);
      const b = row[bi];
      const h = auroraHash(layer * 17.3 + j * 5.9 + mode * 101.7);
      const u = 0.72 + 0.22 * h;
      sampleChristmasBough(b, u, tmp);
      anchors.push({
        x: tmp[0], y: tmp[1] - 0.02, z: tmp[2], u, tier: b.tier, layer,
        angle: b.spine, reach: b.reach
      });
    }
  }
  anchors.sort((a, b) => a.y - b.y);
  return anchors;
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
  const profile = christmasTreeProfile(mode);
  const width = profile.width;
  const anchors = christmasOrnamentAnchors(mode);
  const frostRatio = profile.snow;
  const branchLayout = christmasBranchLayout(mode);

  const treeEnd = Math.floor(n * recipe.tree);
  const snowEnd = treeEnd + Math.floor(n * recipe.snow);
  const haloEnd = snowEnd + Math.floor(n * recipe.halo);
  const lightsEnd = haloEnd + Math.floor(n * recipe.lights);
  const giftEnd = lightsEnd + Math.floor(n * recipe.gift);
  const mistEnd = giftEnd + Math.floor(n * recipe.mist);
  const auroraEnd = mistEnd + Math.floor(n * recipe.aurora);
  const ornamentsEnd = auroraEnd + Math.floor(n * recipe.ornaments);
  const trunkEnd = ornamentsEnd + Math.floor(n * recipe.trunk);

  const write = (i, x, y, z, kind, seed, size) => {
    const k = i * 3;
    position[k] = x;
    position[k + 1] = y;
    position[k + 2] = z;
    aKind[i] = kind;
    aSeed[i] = seed;
    aSize[i] = size;
  };

  const bp = [0, 0, 0];
  const twigA = [0, 0, 0];
  const twigB = [0, 0, 0];

  for (let i = 0; i < n; i += 1) {
    const seed = rng();

    /* ---- Aurora Noël v2: analytic boughs → twigs → needle sprays → snow ---
       Each point is sampled from the same bough geometry used to hang the
       glass baubles and wire the fairy lights. Evenly spaced whorls, a real
       down-swept spine and a lifted tip replace the old cone of noise. */
    if (i < treeEnd) {
      if (rng() < 0.012) {
        // The terminal shoot meets the lower points of the crown.
        const u = rng(), a = TAU * rng(), r = (1 - u) * 0.084 * rng();
        write(i, r * Math.cos(a), 4.32 + 0.46 * u, r * Math.sin(a),
          13, seed, 0.52 + 0.24 * seed);
        continue;
      }
      const b = branchLayout[Math.floor(rng() * branchLayout.length)];
      const tier = b.tier;
      const roll = rng();
      const side = rng() < 0.5 ? -1 : 1;
      if (roll < 0.11) {
        // Main bough spine: a fine dark-green line from layer to lifted tip.
        const u = 0.03 + 0.95 * rng();
        sampleChristmasBough(b, u, bp);
        write(i, bp[0] + (rng() - 0.5) * 0.008, bp[1] + (rng() - 0.5) * 0.008, bp[2] + (rng() - 0.5) * 0.008,
          13, seed, 0.50 + 0.24 * seed);
        continue;
      }
      // A twig sprouts sideways from a point along the bough. Its direction
      // blends the drooping spine tangent with an outward radial vector.
      const uTwig = 0.22 + 0.76 * rng();
      sampleChristmasBough(b, uTwig, twigA);
      sampleChristmasBough(b, Math.min(0.995, uTwig + 0.035), twigB);
      let tx = twigB[0] - twigA[0];
      let ty = twigB[1] - twigA[1];
      let tz = twigB[2] - twigA[2];
      const twigAngle = Math.atan2(twigA[2], twigA[0]);
      const sx = -Math.sin(twigAngle);
      const sz = Math.cos(twigAngle);
      let dx = tx * 0.62 + sx * side * 0.88;
      let dy = ty * 0.62 + 0.10 + (rng() - 0.5) * 0.10;
      let dz = tz * 0.62 + sz * side * 0.88;
      const dl = Math.hypot(dx, dy, dz) || 1;
      dx /= dl; dy /= dl; dz /= dl;
      const twigLen = b.reach * (0.045 + 0.095 * rng())
        * (0.55 + 0.55 * Math.sin(Math.PI * Math.min(1, uTwig + 0.06)));
      if (roll < 0.43) {
        // Twig spine.
        const s = twigLen * (0.10 + 0.86 * rng());
        write(i, twigA[0] + dx * s + (rng() - 0.5) * 0.006, twigA[1] + dy * s + (rng() - 0.5) * 0.006,
          twigA[2] + dz * s + (rng() - 0.5) * 0.006, 14, seed, 0.48 + 0.26 * seed);
        continue;
      }
      if (roll < 0.88) {
        // Paired needle sprays: a soft green feather around each twig.
        const s = twigLen * (0.18 + 0.82 * Math.sqrt(rng()));
        const taper = 0.38 + 0.75 * (1 - s / Math.max(0.0001, twigLen));
        const flare = (rng() - 0.5) * 0.07 * taper;
        const drop = (rng() - 0.28) * 0.045;
        const back = (rng() - 0.5) * 0.03;
        const frost = rng() < frostRatio * 0.5;
        write(i, twigA[0] + dx * s + sx * flare + dx * back, twigA[1] + dy * s + drop,
          twigA[2] + dz * s + sz * flare + dz * back, frost ? 16 : 15, seed, 0.42 + 0.30 * rng());
        continue;
      }
      // Snow rests on the upper face of the outer boughs and in fork caps.
      const uSnow = 0.50 + 0.47 * rng();
      sampleChristmasBough(b, uSnow, bp);
      const snowAngle = Math.atan2(bp[2], bp[0]);
      const snowOut = (rng() - 0.1) * 0.03;
      write(i, bp[0] + Math.cos(snowAngle) * snowOut + (rng() - 0.5) * 0.025,
        bp[1] + 0.018 + 0.035 * rng(),
        bp[2] + Math.sin(snowAngle) * snowOut + (rng() - 0.5) * 0.025,
        16, seed, 0.52 + 0.34 * rng());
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
      // One fine catenary-like garland per helix, with distinct spaced bulbs.
      const turns = mode === 0 ? 4.65 : (mode === 1 ? 3.2 : 3.8);
      const paired = mode === 2 || mode === 4;
      const strand = paired && rng() < 0.5 ? Math.PI : 0;
      const bulb = rng() < (mode === 2 ? 0.34 : 0.18);
      const u = bulb ? (Math.floor(rng() * 68) + rng() * 0.18) / 68 : rng();
      const t = 0.038 + u * 0.925;
      const angle = t * TAU * turns + strand + 0.45 + (rng() - 0.5) * 0.032;
      const sag = (1 - Math.cos(angle * 5)) * 0.033 * (1 - t);
      const rad = RADIUS * width * Math.pow(1 - t, 0.92) + 0.043 + (rng() - 0.5) * 0.025;
      const y = BASE_Y + t * TREE_H - sag + (rng() - 0.5) * 0.024;
      write(i, Math.cos(angle) * rad, y, Math.sin(angle) * rad, bulb ? 2 : 1,
        bulb ? seed : 0.55 + seed * 0.44, bulb ? 1.15 + rng() * 0.40 : 0.47 + rng() * 0.26);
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

    // Faceted five-point crown. Two faces share the ridge and the outer
    // contour so that the star still has volume when viewed edge-on.
    const vertex = Math.floor(rng() * 10);
    const a = Math.PI / 2 + vertex * TAU / 10;
    const b = a + TAU / 10;
    const r0 = vertex % 2 ? 0.147 : 0.354;
    const r1 = vertex % 2 ? 0.354 : 0.147;
    const u = rng();
    const edge = seed < 0.50;
    const v = edge ? 0.96 + 0.04 * rng() : Math.sqrt(rng());
    const x = (Math.cos(a) * r0 * (1 - u) + Math.cos(b) * r1 * u) * v;
    const y = (Math.sin(a) * r0 * (1 - u) + Math.sin(b) * r1 * u) * v;
    const z = (rng() < 0.5 ? -1 : 1) * (1 - v) * 0.145;
    write(i, x, STAR_Y + y, z, 4, seed, (edge ? 0.95 : 0.57) + rng() * 0.32);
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
