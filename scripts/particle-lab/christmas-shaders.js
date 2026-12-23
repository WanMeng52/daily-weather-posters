/* HJ.FORM — Christmas field shaders (v=9000).
   Astral visual language adapted to Three.js GLSL1: analytic premultiplied
   sprites (no texture/asset requests), layered particle motion, a two-curtain
   procedural aurora, and a three-level HDR bloom compositor. */

export const CHRISTMAS_VERT = /* glsl */ `
attribute float aKind;
attribute float aSeed;
attribute float aSize;
attribute vec3 aMorphTarget;

uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uOpacity;
uniform float uDayMode;
uniform float uPointerStrength;
uniform float uPointerPolarity;
uniform float uBurst;
uniform float uBurstPulse;
uniform float uScatter;
uniform float uIntro;
uniform float uMode;
uniform float uMorph;
uniform vec3 uPointer;
uniform vec3 uBurstOrigin;
uniform vec3 uColorLime;
uniform vec3 uColorIce;
uniform vec3 uColorWarm;
uniform vec3 uColorRose;
uniform vec3 uColorMint;
uniform vec3 uColorViolet;

varying vec3 vColor;
varying float vAlpha;
varying float vType;
varying float vPhase;
varying float vHeight;
varying float vBurst;

mat2 rotate2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  float morphT = smoothstep(0.0, 1.0, clamp(uMorph, 0.0, 1.0));
  float morphArc = sin(morphT * 3.14159265);
  vec3 basePos = mix(position, aMorphTarget, morphT);
  /* v8.12 — the actual vertices co-spiral, pinch, widen and untwist while
     morphing from the old tree shape into the new one. No buffer rebuild. */
  vec2 morphXZ = rotate2(morphArc * (1.1 + morphT * 1.4) * (0.55 + 0.45 * aSeed)) * basePos.xz;
  morphXZ *= 1.0 - 0.30 * morphArc + 0.12 * morphArc * sin(aSeed * 19.0 + morphT * 6.0);
  basePos = vec3(morphXZ.x, basePos.y + morphArc * (0.16 + 0.22 * aSeed) * sin(aSeed * 37.0 + morphT * 7.0), morphXZ.y);
  vec3 p = basePos;
  float kind = aKind;
  float seed = aSeed;
  float height = clamp((basePos.y - 0.55) / 4.08, 0.0, 1.0);

  /* Analytic Astral sprite family: 0 dust, 1 shard, 2 diamond, 3 snowflake,
     4 starburst, 5 ribbon, 6 crown star, 7 crescent, 8 rosette, 9 sparkle. */
  float type = 0.0;
  float sizeMul = 1.0;
  float alpha = 0.70;
  vec3 col = uColorMint;
  float crown = 0.0;

  if (kind < 0.5) {
    if (seed < 0.055) type = 2.0;
    else if (seed < 0.105) type = 1.0;
    else if (seed < 0.155) type = 3.0;
    else if (seed < 0.19) type = 8.0;
    else type = 0.0;
    col = mix(uColorMint, uColorLime, smoothstep(0.06, 0.92, height) * (0.38 + 0.22 * seed));
    col = mix(col, uColorIce, smoothstep(0.72, 1.0, height) * 0.20);
    if (uMode > 3.5) col = mix(col, uColorIce, 0.22);
    // Separate shaded inner needles from the lit branch tips.
    float rim = smoothstep(0.22, 0.95, length(basePos.xz) / max(0.075, 1.44 * (1.0 - height)));
    col *= mix(vec3(0.45, 0.58, 0.63), vec3(1.03, 1.05, 1.01), rim);
    alpha = mix(0.43, 0.71, rim);
  } else if (kind < 1.5) {
    type = 5.0;
    col = mix(uColorIce, uColorWarm, smoothstep(0.18, 0.92, seed));
    col = mix(col, vec3(1.0, 0.65, 0.22), 0.50);
    if (uMode > 3.5) col = mix(col, uColorIce, 0.30);
    sizeMul = 1.08;
    alpha = 0.73;
  } else if (kind < 2.5) {
    if (seed < 0.46) { type = 8.0; col = mix(uColorLime, uColorIce, 0.18); }
    else if (seed < 0.72) { type = 9.0; col = uColorWarm; }
    else if (seed < 0.87) { type = 8.0; col = uColorRose; }
    else { type = 9.0; col = uColorMint; }
    if (uMode > 3.5) col = mix(col, uColorViolet, 0.22);
    sizeMul = 1.20;
    alpha = 0.98;
  } else if (kind < 3.5) {
    type = 3.0;
    col = uColorIce * (1.0 + 0.10 * sin(uTime * 0.8 + seed * 23.0));
    sizeMul = 1.15;
    alpha = 0.74;
  } else if (kind < 4.5) {
    crown = step(4.56, basePos.y);
    if (crown > 0.5) {
      type = 6.0;
      col = mix(vec3(1.0, 0.62, 0.20), uColorWarm, 0.28);
      // The crown shape comes from its geometry. Keep the facets legible.
      col *= mix(0.72, 1.08, smoothstep(0.02, 0.24, length(basePos.xy - vec2(0.0, 4.96))));
      sizeMul = 1.16;
    } else {
      type = seed < 0.44 ? 4.0 : 8.0;
      col = mix(uColorWarm, uColorRose, 0.20 + 0.45 * seed);
      if (uMode > 2.5 && uMode < 3.5) col = mix(col, uColorWarm, 0.20);
      sizeMul = 1.08;
    }
    alpha = 1.0;
  } else if (kind < 5.5) {
    type = seed < 0.66 ? 8.0 : 1.0;
    if (seed < 0.25) col = mix(uColorMint, uColorIce, 0.32);
    else if (seed < 0.50) col = mix(uColorRose, uColorWarm, 0.26);
    else if (seed < 0.76) col = uColorWarm;
    else col = mix(uColorViolet, uColorIce, 0.18);
    sizeMul = 1.08;
    alpha = 0.90;
  } else if (kind < 6.5) {
    type = 9.0;
    col = mix(uColorLime, uColorMint, 0.36 + 0.40 * seed);
    sizeMul = 2.25;
    alpha = 0.20;
  } else if (kind < 7.5) {
    type = 0.0;
    col = mix(mix(uColorMint, uColorViolet, smoothstep(0.20, 0.90, seed)), uColorLime, 0.24);
    sizeMul = 1.45;
    alpha = 0.28;
  } else if (kind < 8.5) {
    type = 0.0;
    col = mix(vec3(0.18, 0.08, 0.04), uColorWarm, 0.28);
    sizeMul = 0.9;
    alpha = 0.30;
  } else if (kind < 9.5) {
    type = seed < 0.34 ? 3.0 : 0.0;
    col = mix(uColorIce, vec3(0.90, 0.98, 1.0), seed);
    sizeMul = 1.12;
    alpha = 0.70;
  } else if (kind < 10.5) {
    type = 7.0;
    col = mix(uColorWarm, vec3(1.0, 0.72, 0.25), 0.45);
    sizeMul = 1.65;
    alpha = 1.0;
  } else if (kind < 11.5) {
    type = seed < 0.50 ? 8.0 : 9.0;
    col = mix(uColorWarm, uColorRose, 0.18 + 0.42 * seed);
    sizeMul = 1.30;
    alpha = 1.0;
  } else if (kind < 12.5) {
    type = 0.0;
    col = mix(uColorViolet, uColorMint, 0.50);
    sizeMul = 3.1;
    alpha = 0.13;
  } else if (kind < 13.5) {
    // v2 tree anatomy: dark main boughs, lighter twigs, lit needle sprays and
    // snow caps. These read as a real conifer at both desktop and phone sizes.
    type = 0.0;
    col = mix(vec3(0.050, 0.185, 0.115), uColorMint, 0.23 + 0.16 * seed);
    col = mix(col, uColorIce, smoothstep(0.84, 1.0, height) * 0.16);
    sizeMul = 0.82;
    alpha = 0.73;
  } else if (kind < 14.5) {
    type = seed < 0.20 ? 1.0 : 0.0;
    col = mix(vec3(0.075, 0.265, 0.155), uColorMint, 0.28 + 0.20 * seed);
    col = mix(col, uColorLime, smoothstep(0.38, 0.96, height) * 0.24);
    sizeMul = 0.94;
    alpha = 0.78;
  } else if (kind < 15.5) {
    type = seed < 0.24 ? 8.0 : (seed < 0.43 ? 1.0 : 0.0);
    col = mix(vec3(0.105, 0.375, 0.200), uColorMint, 0.30 + 0.36 * seed);
    col = mix(col, uColorLime, smoothstep(0.34, 0.94, height) * 0.42);
    if (uMode > 3.5) col = mix(col, uColorIce, 0.18);
    sizeMul = 1.10 + 0.16 * seed;
    alpha = 0.86;
  } else if (kind < 16.5) {
    type = seed < 0.62 ? 3.0 : 0.0;
    col = mix(uColorIce, vec3(0.92, 0.975, 1.0), seed);
    sizeMul = 0.98 + 0.24 * seed;
    alpha = 0.84;
  }

  /* Boughs breathe while needles shimmer; the silhouette stays volumetric. */
  if (kind < 1.5 || (kind > 8.5 && kind < 9.5) || (kind > 12.5 && kind < 16.5)) {
    float helix = sin(uTime * 0.34 + seed * 6.28318 + basePos.y * 0.86) * 0.020
                + sin(uTime * 0.21 + basePos.y * 1.65) * 0.010;
    p.xz = rotate2(helix) * p.xz;
    p.y += sin(uTime * 0.72 + seed * 17.0 + position.x * 1.4) * 0.014;
  }
  if (kind > 1.5 && kind < 2.5) {
    p.xz *= 1.0 + 0.022 * sin(uTime * 1.4 + seed * 20.0 + height * 7.0);
    p.y += 0.014 * sin(uTime * 1.1 + seed * 12.0);
  }
  if (kind > 2.5 && kind < 3.5) {
    float speed = 0.18 + 0.23 * seed;
    p.y = 0.12 + mod(basePos.y - 0.12 - uTime * speed, 5.85);
    p.x += sin(uTime * 0.43 + seed * 18.0 + basePos.y * 0.8) * 0.20;
    p.z += cos(uTime * 0.31 + seed * 13.0) * 0.12;
  }
  if (kind > 3.5 && kind < 4.5) {
    p.y += sin(uTime * 0.92 + seed * 6.28318) * 0.032;
    p.xz *= 1.0 + 0.024 * sin(uTime * 0.9 + seed * 5.0);
  }
  if (kind > 5.5 && kind < 6.5) {
    p.xz *= 1.0 + 0.035 * sin(uTime * 0.72 + seed * 6.28318);
  }
  if (kind > 6.5 && kind < 7.5) {
    p.x += sin(uTime * 0.24 + p.y * 0.65 + seed * 0.7) * 0.26;
    p.z += sin(uTime * 0.20 + p.x * 0.9) * 0.10;
    p.y += 0.04 * sin(uTime * 0.50 + seed * 9.0);
  }
  if (kind > 11.5 && kind < 12.5) {
    p.x += sin(uTime * 0.18 + seed * 5.0 + position.y * 0.5) * 0.16;
    p.y += sin(uTime * 0.31 + seed * 9.0) * 0.035;
  }

  /* Ignite timeline: every particle climbs a spiral, crown pops, ornaments
     switch on in a seeded cascade, then the stable breathing state remains. */
  float introRaw = clamp(uIntro, 0.0, 1.0);
  float revealDelay = height * 0.42;
  if ((kind > 1.5 && kind < 2.5) || (kind > 9.5 && kind < 11.5)) revealDelay = max(revealDelay, 0.48 + seed * 0.22);
  else if ((kind > 2.5 && kind < 3.5) || (kind > 6.5 && kind < 7.5) || (kind > 11.5 && kind < 12.5)) revealDelay = 0.12;
  else if (kind > 4.5 && kind < 5.5) revealDelay = 0.26;
  float localIntro = smoothstep(0.0, min(0.44, 1.0 - revealDelay), introRaw - revealDelay);
  float spin = (1.0 - localIntro) * (2.4 + seed * 2.4);
  p.xz = rotate2(spin) * p.xz * mix(0.035, 1.0, localIntro);
  p.y = mix(0.55 + (basePos.y - 0.55) * 0.03, p.y, localIntro);
  float crownPop = sin(clamp((introRaw - 0.62) / 0.32, 0.0, 1.0) * 3.14159265);
  crownPop *= smoothstep(0.36, 1.0, height);
  p.xz *= 1.0 + 0.14 * crownPop * smoothstep(0.45, 1.0, height);
  p.y += 0.05 * crownPop * smoothstep(0.40, 1.0, height);
  vec3 popDir = vec3(basePos.x, max(0.25, basePos.y - 2.2), basePos.z);
  p += normalize(popDir + vec3(0.0001)) * crownPop * 0.14;

  /* Pointer attraction / hold-to-repel against the camera-facing plane. */
  vec3 pd = uPointer - p;
  float pl = length(pd);
  float pin = exp(-pl * pl * 0.85) * uPointerStrength;
  float pointerMask = (kind > 2.5 && kind < 3.5) ? 0.50 : 1.0;
  p += (pd / max(pl, 0.05)) * uPointerPolarity * pin * 0.22 * pointerMask;

  /* Tap, fist, star or gift burst: radial shock, crown ring and glitter. */
  float burstAge = clamp(uBurst, 0.0, 1.0);
  float burstFade = 1.0 - smoothstep(0.28, 1.0, burstAge);
  float burstForce = uBurstPulse * burstFade;
  vec3 bd = p - uBurstOrigin;
  float bl = length(bd);
  float reach = exp(-bl * bl * 0.42) * burstForce;
  vec3 bdir = bd / max(bl, 0.04);
  p += bdir * reach * (0.48 + 0.56 * seed);
  p += vec3(sin(seed * 97.0), (seed - 0.42) * 1.45, cos(seed * 63.0)) * reach * 0.46;
  float crownDelta = (basePos.y - 4.86) * 1.35;
  float crownShock = exp(-(crownDelta * crownDelta)) * burstForce;
  p.xz += normalize(p.xz + vec2(0.0001)) * crownShock * 0.10;

  /* Open-palm / fist interaction: breathe the tree and snowfall outward
     while the existing growth timeline stays untouched underneath. */
  float scatter = clamp(uScatter, 0.0, 1.0);
  if (scatter > 0.0001 && kind > 3.5) {
    vec2 outDir = normalize(p.xz + vec2(sin(seed * 17.0), cos(seed * 13.0)) * 0.05);
    float reachOut = scatter * scatter * (0.42 + 0.86 * seed);
    p.xz += outDir * reachOut;
    p.y += scatter * (0.08 + 0.46 * seed);
    p.xz += vec2(sin(uTime * 0.8 + seed * 28.0), cos(uTime * 0.7 + seed * 19.0)) * scatter * 0.08;
  }
  if (scatter > 0.0001 && kind > 2.5 && kind < 3.5) {
    /* Open palm nudges the snowfall with the same soft breath as the lights. */
    p.x += sin(uTime * 0.64 + seed * 23.0) * scatter * 0.16;
    p.z += cos(uTime * 0.52 + seed * 17.0) * scatter * 0.09;
  }

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float px = aSize * uSize * (2.65 + 0.20 * uMode) * sizeMul * uPixelRatio
           * projectionMatrix[1][1] * (6.1 / max(1.0, -mvPosition.z));
  if (kind > 4.5 && kind < 5.5) px *= 0.92;
  if (kind > 1.5 && kind < 2.5) px *= 1.0 + 0.12 * sin(uTime * 2.15 + seed * 6.28318);
  if (kind > 9.5 && kind < 10.5) px *= 1.0 + 0.11 * sin(uTime * 3.0 + seed * 20.0);
  if (kind > 10.5 && kind < 11.5) px *= 1.0 + 0.16 * sin(uTime * 5.2 + seed * 21.0);
  px *= max(0.10, 1.0 + 0.52 * morphArc * (0.55 + 0.45 * aSize) - 0.16 * morphT);
  gl_PointSize = clamp(px, 1.0, 56.0 * uPixelRatio);

  /* Local lighting: breathing bulb depth, star twinkle, aurora motes, and
     a subtle HDR lift so only accents feed the bloom threshold. */
  if (kind > 1.5 && kind < 2.5) {
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 - position.y * 2.8 + seed * 6.28318);
    float depth = (uMode > 1.5 && uMode < 2.5) ? mix(0.58, 1.12, pulse) : mix(0.72, 1.10, pulse);
    col *= depth;
    col *= 1.0 + scatter * (0.10 + 0.06 * sin(uTime * 1.15 + seed * 9.0));
  }
  if (kind > 3.5 && kind < 4.5) col *= 0.86 + 0.24 * sin(uTime * 2.6 + seed * 15.0);
  if (kind > 5.5 && kind < 6.5) col *= 0.88 + 0.20 * sin(uTime * 0.8 + seed * 6.28318);
  if (kind > 6.5 && kind < 7.5) col *= 0.58 + 0.32 * sin(uTime * 0.55 + p.x * 1.7 + p.y * 0.8 + seed * 2.0);
  if (kind > 9.5 && kind < 10.5) col *= 0.88 + 0.26 * sin(uTime * 2.7 + seed * 6.28318);
  if (kind > 10.5 && kind < 11.5) col *= 0.80 + 0.32 * sin(uTime * 5.2 + seed * 12.0);
  if (kind > 0.5 && kind < 1.5) col *= 1.0 + 0.10 * sin(uTime * 1.1 + seed * 24.0);
  if (crown > 0.5) col *= 1.04 + 0.08 * sin(uTime * 1.7 + seed * 9.0);
  if (type > 2.5 && type < 3.5) col *= 1.08;

  col = mix(col, uColorLime, pin * 0.42);
  col = mix(col, mix(uColorLime, uColorIce, 0.45), clamp(uBurst * 0.42 + reach * 0.34 + burstForce * 0.20, 0.0, 0.72));

  col = mix(col, vec3(0.72, 0.91, 1.0) * (0.55 + 0.35 * max(col.r, max(col.g, col.b))), 0.34 * morphArc);
  col *= 1.0 - 0.14 * morphT;
  vColor = clamp(col, vec3(0.0), vec3(1.12));
  vAlpha = clamp(alpha * uOpacity * mix(0.015, 1.0, localIntro) * (1.0 - 0.16 * morphArc), 0.0, 1.0);
  vType = type;
  vPhase = seed;
  vHeight = height;
  vBurst = clamp(uBurst * 0.35 + burstForce * (0.62 + 0.38 * sin(seed * 40.0)), 0.0, 1.25);
}
`;

export const CHRISTMAS_FRAG = /* glsl */ `
uniform float uTime;
uniform float uDayMode;

varying vec3 vColor;
varying float vAlpha;
varying float vType;
varying float vPhase;
varying float vHeight;
varying float vBurst;

float sat(float x) { return clamp(x, 0.0, 1.0); }

float blob(float r) {
  return exp(-r * r * 7.0) * 0.72 + (1.0 - smoothstep(0.05, 0.78, r)) * 0.28;
}

/* One of six radial arms with tapering twiglets. */
float snowflake(vec2 p, float r, float a) {
  float arms = pow(abs(cos(a * 3.0)), 34.0);
  float twigs = pow(abs(cos(a * 3.0 + 0.78)), 22.0) * 0.62;
  float band = smoothstep(0.22, 0.42, r) * (1.0 - smoothstep(0.54, 0.98, r));
  float core = exp(-r * r * 24.0);
  return max(max(arms, twigs * band), core * 0.92);
}

/* Analytic pointed star with a controllable inner waist. */
float starShape(float r, float a, float n, float inner, float sharp) {
  float petals = pow(max(0.0, 0.5 + 0.5 * cos(a * n)), sharp);
  float limit = mix(inner, 1.0, petals);
  return 1.0 - smoothstep(limit - 0.10, limit + 0.02, r);
}

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  q.y = -q.y;
  float r = length(q);
  float a = atan(q.y, q.x);
  float mask = 0.0;
  float type = vType;

  if (type < 0.5) {
    /* Frost dust: soft bloom core with a quiet bokeh falloff. */
    mask = blob(r);
  } else if (type < 1.5) {
    /* Crystal shard / icicle splinter. */
    vec2 p = vec2(q.x * 1.75, q.y * 0.88 + 0.04);
    float d = abs(p.x) + abs(p.y * 0.82);
    mask = (1.0 - smoothstep(0.42, 0.62, d)) * 0.92
         + (1.0 - smoothstep(0.02, 0.06, abs(p.x))) * (1.0 - smoothstep(0.35, 0.95, abs(p.y))) * 0.35;
  } else if (type < 2.5) {
    /* Faceted diamond with cut reflections. */
    float d = abs(q.x) * 0.92 + abs(q.y) * 0.70;
    float body = 1.0 - smoothstep(0.62, 0.80, max(d, max(abs(q.x) * 0.62 + abs(q.y), abs(q.y) * 0.55)));
    float facet = 1.0 - smoothstep(0.025, 0.075, abs(q.x * 0.86 - q.y * 0.50));
    float inner = 1.0 - smoothstep(0.22, 0.40, length(q - vec2(-0.13, 0.13)));
    mask = body * (0.64 + 0.30 * facet) + body * inner * 0.26;
  } else if (type < 3.5) {
    /* Six-arm moon snowflake. */
    mask = snowflake(q, r, a);
  } else if (type < 4.5) {
    /* Four-point starburst: long diagonal needles + short cross rays + core. */
    float s1 = starShape(r, a + 0.785398, 4.0, 0.10, 1.15);
    float s2 = starShape(r, a, 4.0, 0.16, 2.2) * 0.78;
    float core = exp(-r * r * 20.0);
    mask = max(max(s1, s2), core * 0.95);
  } else if (type < 5.5) {
    /* Flowing curling ribbon: a sine-folded strip with feathered ends. */
    vec2 p = q;
    p.x += 0.22 * sin(p.y * 4.4 + vPhase * 6.28318);
    float strip = 1.0 - smoothstep(0.13, 0.26, abs(p.x));
    float ends = 1.0 - smoothstep(0.68, 1.02, abs(q.y));
    float spine = 1.0 - smoothstep(0.01, 0.055, abs(p.x));
    mask = strip * ends * (0.72 + 0.28 * spine);
  } else if (type < 6.5) {
    /* Five-point crown star with a hot gem centre. */
    float outer = starShape(r, a + 1.570796, 5.0, 0.40, 2.0);
    float inner = starShape(r * 1.28, a + 1.570796, 5.0, 0.32, 1.6) * 0.55;
    float core = exp(-r * r * 22.0);
    mask = max(max(outer, inner), core * 1.05);
  } else if (type < 7.5) {
    /* Crescent bell / ornament silhouette with a bright inner rim. */
    vec2 p = q;
    float outer = 1.0 - smoothstep(0.66, 0.84, length(p));
    float cut = 1.0 - smoothstep(0.56, 0.75, length(p - vec2(0.24, 0.10)));
    float rim = (1.0 - smoothstep(0.035, 0.085, abs(length(p - vec2(-0.06, 0.0)) - 0.58))) * 0.32;
    mask = max(outer - cut, 0.0) + (outer - cut > 0.02 ? rim : 0.0);
  } else if (type < 8.5) {
    /* Six-petal rosette / ornament firework. */
    float petals = pow(0.5 + 0.5 * cos(a * 6.0 + vPhase * 2.0), 2.2);
    float limit = 0.15 + 0.74 * petals;
    float body = 1.0 - smoothstep(limit - 0.12, limit + 0.02, r);
    float core = exp(-r * r * 30.0);
    mask = max(body * 0.92, core);
  } else if (type < 9.5) {
    /* Eight-ray sparkle: used for lanterns, bulbs and crown shock rings. */
    float needle = pow(abs(cos(a * 4.0 + vPhase * 3.0)), 30.0);
    float rays = needle * (1.0 - smoothstep(0.12, 0.94, r));
    float diag = pow(abs(cos(a * 4.0 + vPhase * 3.0 + 0.785398)), 42.0)
               * (1.0 - smoothstep(0.08, 0.62, r)) * 0.60;
    float core = exp(-r * r * 22.0);
    mask = max(max(rays, diag), core);
  } else {
    mask = blob(r);
  }

  float edge = 1.0 - smoothstep(0.90, 1.02, r);
  mask *= edge;
  if (mask < 0.006) discard;

  vec3 col = vColor;
  if (type > 1.5 && type < 2.5) col *= 1.22;
  else if (type > 2.5 && type < 3.5) col *= 1.16;
  else if (type > 3.5 && type < 4.5) col *= 1.22;
  else if (type > 5.5 && type < 6.5) col *= 1.28;
  else if (type > 7.5 && type < 8.5) col *= 1.10;
  float flicker = 0.92 + 0.08 * sin(vPhase * 43.0 + vHeight * 21.0 + uTime * 2.1);
  col *= flicker;
  col = mix(col, vec3(1.16, 1.24, 1.32), clamp(vBurst, 0.0, 1.0) * 0.28);

  float alpha = vAlpha * sat(mask) * mix(1.0, 0.88, sat(uDayMode));
  /* Keep a lit core for the star, but retain the deep pine volume around it. */
  gl_FragColor = vec4(min(col * 0.88, vec3(1.06)), sat(alpha));
}
`;

/* Procedural two-layer aurora curtain (Astral SKY_LAKE logic adapted to the
   existing Three.js GLSL1 fullscreen veil). uAuroraA/B/C drive theme colours. */
export const AURORA_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const AURORA_FRAG = /* glsl */ `
uniform float uAuroraTime;
uniform float uAuroraIntensity;
uniform float uSkyReveal;
uniform float uDayMode;
uniform vec3 uAuroraA;
uniform vec3 uAuroraB;
uniform vec3 uAuroraC;
varying vec2 vUv;

float auroraHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float auroraNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(auroraHash(i), auroraHash(i + vec2(1.0, 0.0)), f.x),
             mix(auroraHash(i + vec2(0.0, 1.0)), auroraHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float auroraFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 3; i++) {
    v += auroraNoise(p) * a;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  float t = uAuroraTime * 0.22;
  float day = step(0.5, uDayMode);
  vec3 nightTop = vec3(0.005, 0.016, 0.042);
  vec3 nightLow = vec3(0.012, 0.052, 0.064);
  /* Daytime is still a deep night-sky stage: never paper-white behind XMAS. */
  vec3 dayTop = vec3(0.007, 0.020, 0.046);
  vec3 dayLow = vec3(0.015, 0.048, 0.060);
  vec3 col = mix(mix(nightLow, nightTop, smoothstep(0.0, 1.0, uv.y)),
                 mix(dayLow, dayTop, smoothstep(0.0, 1.0, uv.y)), day);
  col += vec3(0.0, 0.020, 0.030) * exp(-pow((uv.x - 0.58) * 1.7, 2.0)) * (1.0 - smoothstep(0.10, 0.74, uv.y));

  float az = uv.x * 2.0 - 1.0;
  float cloud = auroraNoise(vec2(uv.x * 3.2 + t * 0.10, uv.y * 2.6 - t * 0.06));
  col += vec3(0.008, 0.020, 0.034) * cloud * (1.0 - 0.42 * day);

  /* Pinned stars; night only, and never bright enough to compete with the tree. */
  vec2 starCell = floor(uv * vec2(170.0, 92.0));
  vec2 starLocal = fract(uv * vec2(170.0, 92.0)) - 0.5;
  float starSeed = auroraHash(starCell + 2.7);
  float star = step(0.9905, starSeed) * (1.0 - smoothstep(0.04, 0.36, length(starLocal)));
  star *= 0.38 + 0.42 * sin(t * 3.1 + starSeed * 31.0 + starCell.x * 1.7);
  col += vec3(0.62, 0.82, 0.95) * star * 0.55 * (1.0 - day);

  /* Two curtains: teal body + thin cyan/ violet rays with rising hem glow. */
  vec3 glow = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float wave = sin(az * (3.2 + fi * 1.3) + t * (0.90 - fi * 0.25) + fi * 2.1) * 0.075
               + sin(az * (6.4 - fi * 1.4) - t * (0.62 + fi * 0.17) + fi * 1.3) * 0.032
               + (auroraFbm(vec2(az * 2.2 + t * 0.18, fi * 5.3 + t * 0.07)) - 0.5) * 0.105;
    float base = 0.53 + fi * 0.14 + wave;
    float h = uv.y - base;
    if (h > -0.035 && h < 0.42) {
      float low = smoothstep(-0.028, 0.018, h);
      float high = exp(-max(h, 0.0) * (i == 0 ? 5.2 : 4.4));
      float flow = az * (12.0 + fi * 5.5) + sin(az * 3.8 + t * 0.55) * 2.4 + t * (0.55 - fi * 0.25);
      float rayA = pow(0.5 + 0.5 * sin(flow + cloud * 5.5), 2.2);
      float rayB = pow(0.5 + 0.5 * sin(flow * 2.1 - t * 0.80 + h * 1.7 + fi * 1.7), 2.4);
      float folds = smoothstep(0.22, 0.88, auroraFbm(vec2(az * 2.8 - t * 0.20, h * 1.3 + fi * 4.1)));
      float rays = (0.28 + 0.72 * rayA) * (0.42 + 0.58 * rayB) * (0.38 + 0.62 * folds);
      float hn = clamp(h / 0.30, 0.0, 1.0);
      vec3 fringe = mix(uAuroraA, uAuroraB, smoothstep(0.02, 0.42, hn));
      fringe = mix(fringe, uAuroraC, smoothstep(0.30, 0.92, hn));
      float hemDelta = (h - 0.022) * 35.0;
      float hem = exp(-(hemDelta * hemDelta));
      fringe += uAuroraA * hem * 0.75;
      float azDelta = az * (0.95 + fi * 0.12);
      float env = exp(-(azDelta * azDelta)) * (1.0 - smoothstep(0.36, 1.02, uv.y));
      float energy = low * high * rays * env * (i == 0 ? 0.85 : 0.58);
      glow += fringe * energy;
    }
  }
  float intensity = clamp(uAuroraIntensity, 0.0, 0.72) * mix(1.0, 0.62, day);
  col += glow * intensity;

  /* Low horizon haze anchors the aurora behind the tree and gifts. */
  col += uAuroraA * 0.014 * (1.0 - smoothstep(0.0, 0.22, abs(uv.y - 0.36))) * intensity;

  /* v8.12 — restrained free local scenery, all procedural: a far midnight
     ridge, a snowline and a faint frost sheen. Kept under the tree's light. */
  float ridge = 0.245 + 0.082 * (auroraFbm(vec2(uv.x * 4.1 + 1.7, 2.3)) - 0.5)
              + 0.034 * (auroraNoise(vec2(uv.x * 11.0 + 4.0, 7.0)) - 0.5);
  float ridgeMask = 1.0 - smoothstep(0.0, 0.006, uv.y - ridge);
  vec3 ridgeCol = mix(vec3(0.006, 0.018, 0.028), vec3(0.014, 0.038, 0.046), smoothstep(0.0, ridge, uv.y));
  ridgeCol += vec3(0.018, 0.034, 0.040) * (1.0 - smoothstep(0.0, 0.018, ridge - uv.y));
  col = mix(col, ridgeCol, ridgeMask * 0.90);
  float snowLine = 0.168 + 0.014 * sin(uv.x * 6.2 + 0.7) + 0.010 * (auroraNoise(vec2(uv.x * 7.0, 1.3)) - 0.5);
  float snowMask = 1.0 - smoothstep(0.0, 0.010, uv.y - snowLine);
  float frost = auroraNoise(vec2(uv.x * 21.0, uv.y * 34.0));
  vec3 snowCol = vec3(0.030, 0.064, 0.075) + vec3(0.018, 0.030, 0.036) * frost;
  snowCol += vec3(0.040, 0.030, 0.014) * exp(-pow((uv.x - 0.50) * 3.6, 2.0)) * snowMask;
  col = mix(col, snowCol, snowMask * 0.62);

  float vig = 1.0 - smoothstep(0.45, 1.08, length(vec2(az * 0.78, uv.y * 0.85 - 0.44)));
  col *= mix(0.68, 1.0, vig);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(uSkyReveal, 0.0, 1.0));
}
`;

/* Shared fullscreen vertex for the three-level HDR bloom pipeline. */
export const CHRISTMAS_BLOOM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const CHRISTMAS_BLOOM_EXTRACT = /* glsl */ `
uniform sampler2D tBase;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = max(texture2D(tBase, vUv).rgb, vec3(0.0));
  c = min(c, vec3(8.0));
  float lum = max(c.r, max(c.g, c.b));
  float soft = clamp((lum - clamp(uThreshold, 0.25, 1.5)) / max(lum, 0.0001), 0.0, 1.0);
  soft *= soft;
  gl_FragColor = vec4(c * soft, 1.0);
}
`;

export const CHRISTMAS_BLOOM_BLUR = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uTexel;
uniform vec2 uDirection;
varying vec2 vUv;
void main() {
  vec2 stepv = uTexel * uDirection;
  vec3 sum = texture2D(tInput, vUv).rgb * 0.227027;
  sum += (texture2D(tInput, vUv + stepv).rgb + texture2D(tInput, vUv - stepv).rgb) * 0.1945946;
  sum += (texture2D(tInput, vUv + stepv * 2.0).rgb + texture2D(tInput, vUv - stepv * 2.0).rgb) * 0.1216216;
  sum += (texture2D(tInput, vUv + stepv * 3.0).rgb + texture2D(tInput, vUv - stepv * 3.0).rgb) * 0.054054;
  sum += (texture2D(tInput, vUv + stepv * 4.0).rgb + texture2D(tInput, vUv - stepv * 4.0).rgb) * 0.016216;
  gl_FragColor = vec4(sum, 1.0);
}
`;

export const CHRISTMAS_BLOOM_COMPOSITE = /* glsl */ `
uniform sampler2D tBase;
uniform sampler2D tBloom0;
uniform sampler2D tBloom1;
uniform sampler2D tBloom2;
uniform float uStrength;
uniform float uExposure;
uniform float uDayMode;
varying vec2 vUv;
bool badColor(vec3 c) {
  return !(c.r >= 0.0 && c.r < 32.0 && c.g >= 0.0 && c.g < 32.0 && c.b >= 0.0 && c.b < 32.0);
}
void main() {
  vec4 baseSample = texture2D(tBase, vUv);
  vec3 base = max(baseSample.rgb, vec3(0.0));
  vec3 b0 = max(texture2D(tBloom0, vUv).rgb, vec3(0.0));
  vec3 b1 = max(texture2D(tBloom1, vUv).rgb, vec3(0.0));
  vec3 b2 = max(texture2D(tBloom2, vUv).rgb, vec3(0.0));
  if (badColor(base)) base = vec3(0.0);
  if (badColor(b0)) b0 = vec3(0.0);
  if (badColor(b1)) b1 = vec3(0.0);
  if (badColor(b2)) b2 = vec3(0.0);
  vec3 glow = b0 * 0.46 + b1 * 0.34 + b2 * 0.20;
  vec3 hdr = clamp(base, vec3(0.0), vec3(6.0)) + clamp(glow, vec3(0.0), vec3(6.0)) * clamp(uStrength, 0.0, 1.25);
  hdr = clamp(hdr, vec3(0.0), vec3(2.4)) * clamp(uExposure, 0.65, 1.04);
  /* ACES filmic shoulder keeps HDR accents warm without clipping to white. */
  vec3 mapped = (hdr * (2.51 * hdr + 0.03)) / (hdr * (2.43 * hdr + 0.59) + 0.14);
  mapped = clamp(mapped, vec3(0.0), vec3(1.0));
  /* Standalone stage: the DOM aurora layer sits behind this transparent
     canvas. Composite material uses premultipliedAlpha, so RGB must also be
     premultiplied by coverage or low-alpha particles/glow turn overly bright. */
  float coverage = clamp(baseSample.a, 0.0, 1.0);
  gl_FragColor = vec4(mapped * coverage, coverage);
}
`;
