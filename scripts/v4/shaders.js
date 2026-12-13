/* ==========================================================================
   V4 · GLSL LIBRARY
   Everything is authored for WebGL2 / GLSL ES 1.00 via three ShaderMaterial.

   Art direction (docs: concept-02):
   · deep black space, no full-frame grey veil — light lives only on the object
   · a sculpted storm: asymmetric, organic, multi-layer fluid sheets (liquid metal)
   · glass reduced to silhouettes: hard fresnel rim, almost clear face-on
   · fluorescent lime filaments travel along fibre optics and metal edges
   ========================================================================== */

export const NOISE = `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

/* ---------- backdrop ---------------------------------------------------- */

export const bgVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/* Opaque deep-space plate. One noise octave, a faint core halo, sparse ice
   dust. No large grey veil: the previous four-octave sheet was the haze. */
export const bgFrag = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uDensity;
uniform float uIntro;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
${NOISE}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = vUv;
  vec2 p = (uv - vec2(0.5, 0.52)) * vec2(1.86, 1.06);
  float r = length(p * vec2(1.0, 1.18));

  // true black base, the faintest cool lift behind the sculpture
  vec3 col = uColorA;
  col += uColorB * exp(-r * 3.9) * 0.62 * uDensity;

  // a single very low aurora band, wide and dim, kept near the horizon
  float n = snoise(vec3(p.x * 1.15, p.y * 2.35 - uTime * 0.021, uTime * 0.017));
  float band = smoothstep(0.16, 1.0, n) * exp(-r * 2.45);
  band *= 1.0 - smoothstep(0.55, 1.25, abs(p.y));
  col += mix(uColorB, uColorC, 0.18) * band * 0.10 * uDensity;

  // V4.6.7: the water is the subject — the field is almost empty now, just
  // enough grain that the dark behind the currents is not a dead flat plane.
  vec2 g = uv * vec2(168.0, 94.0);
  vec2 gi = floor(g);
  float h = hash21(gi);
  float star = smoothstep(0.070, 0.0, length(fract(g) - 0.5)) * step(0.988, h);
  col += vec3(0.42, 0.66, 0.92) * star * (0.09 + 0.24 * hash21(gi + 9.13));

  gl_FragColor = vec4(col * uIntro, 1.0);
}
`;

export const floorVert = `
varying vec3 vWorldPosition;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPosition = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const floorFrag = `
precision highp float;
varying vec3 vWorldPosition;
uniform float uTime;
uniform float uIntro;
uniform vec3 uColor;
uniform vec3 uAccent;
void main() {
  vec2 p = vWorldPosition.xz;
  float r = length(p);
  vec2 f = abs(fract(p * 0.62) - 0.5);
  float grid = 1.0 - smoothstep(0.0, 0.018, min(f.x, f.y));
  float glow = exp(-r * 0.82);
  float ring = 1.0 - smoothstep(0.0, 0.03, abs(r - 1.42 - sin(uTime * 0.32) * 0.06));
  vec3 col = uColor * glow * 0.24;
  col += uAccent * ring * 0.09;
  col += uColor * grid * 0.05 * (1.0 - smoothstep(0.0, 9.0, r));
  float alpha = (glow * 0.26 + grid * 0.045 + ring * 0.14) * (1.0 - smoothstep(3.4, 15.0, r));
  gl_FragColor = vec4(col, alpha * uIntro);
}
`;

/* ---------- glass shell ------------------------------------------------ */

export const glassVert = `
varying vec3 vWorldPosition;
varying vec3 vNormalW;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPosition = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/* Smoked glass: three fresnel scales (silhouette, second surface, broad
   absorption) plus a double contour line. The white shell is gone; what is
   left is a cool, thin wall with a bright edge and a dark body. */
export const glassFrag = `
precision highp float;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
varying vec2 vUv;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uIce;
uniform vec3 uLime;
uniform vec3 uLight;
uniform float uHum;
uniform float uHaze;
void main() {
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing) N = -N;
  // directional micro-ripple on the glass: breaks the fresnel into a brushed
  // sheen instead of a perfectly smooth (and synthetic) bubble
  vec3 up = abs(N.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 T = normalize(cross(up, N));
  float ripple = sin(vUv.y * 38.0 + uTime * 0.22) * 0.6
               + sin(vUv.x * 12.0 - uTime * 0.16) * 0.4;
  N = normalize(N + T * ripple * 0.035);

  vec3 V = normalize(cameraPosition - vWorldPosition);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float graze = clamp(1.0 - ndv, 0.0, 1.0);

  float rim = pow(graze, 6.5);          // silhouette only
  float inner = pow(graze, 2.2);        // second wall: reads as thickness
  float sheen = pow(graze, 1.2);        // broad absorption falloff

  vec3 R = reflect(-V, N);
  float band = smoothstep(-0.62, 0.92, R.y);
  // Dark, cool glass: the reflection stays low so the shell reads as smoked
  // crystal with a silver edge instead of a milky white bubble.
  vec3 refl = mix(vec3(0.002, 0.004, 0.006), vec3(0.10, 0.16, 0.20), band);
  refl *= 0.35 + 0.30 * smoothstep(-0.9, 0.4, R.y);
  vec3 L = normalize(uLight);
  float key = pow(max(dot(R, L), 0.0), 220.0);
  float keyWide = pow(max(dot(R, L), 0.0), 18.0);
  float limeRefl = pow(max(dot(R, normalize(vec3(1.0, -0.25, 0.35))), 0.0), 90.0);

  // thin equatorial contour lines: engraved glass, only where it curves away
  float contour = sin(vUv.y * 36.0 - uTime * 0.34 + sin(vUv.x * 6.0) * 1.4);
  float hair = smoothstep(0.955, 1.0, contour) * graze;
  // a second, slightly offset line reads as the far wall of the glass
  float contour2 = sin(vUv.y * 36.0 + 0.55 - uTime * 0.34 + sin(vUv.x * 6.0) * 1.4);
  float hair2 = smoothstep(0.975, 1.0, contour2) * graze * 0.5;

  float clearK = 1.0 - uHaze * 0.20;
  // smoked body: cool absorption near the silhouette, not a white film
  vec3 absorb = mix(vec3(0.012, 0.026, 0.032), uIce * 0.10, 0.55);
  vec3 col = absorb * (0.45 + 0.55 * inner)
           + uIce * sheen * 0.02 * uHum
           + uIce * rim * 0.55 * clearK
           + refl * (0.06 + graze * 0.18)
           + uIce * key * 0.55 * clearK
           + uIce * keyWide * 0.035
           + uLime * limeRefl * 0.025
           + uIce * (hair + hair2) * 0.085;
  // cold bounce from below separates overlapping shells
  col += uIce * pow(max(dot(N, normalize(vec3(0.10, -0.80, 0.20))), 0.0), 4.0) * 0.05;

  float alpha = (0.003 + rim * 0.34 + inner * 0.05 + hair * 0.07) * uOpacity
              * (1.0 + uHaze * 0.10 + (uHum - 0.5) * 0.08);
  gl_FragColor = vec4(clamp(col, 0.0, 4.0), clamp(alpha, 0.0, 1.0));
}
`;

/* ---------- sculpted fluid sheets ------------------------------------- */

export const fluidVert = `
precision highp float;
attribute float aEdge;
attribute float aLayer;
attribute float aU;
attribute float aTone;
attribute vec3 aPosNext;
attribute vec3 aNrmNext;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
varying float vEdge;
varying float vLayer;
varying float vU;
varying float vTone;
varying float vFlowDir;
uniform float uTime;
uniform float uMorph;
uniform float uReveal;
uniform vec2 uWindDir;
uniform float uAir;
uniform float uTemp;
uniform vec3 uTension;
uniform float uFlow;
uniform float uWet;
uniform float uCycle;
uniform vec3 uHarm;
uniform vec3 uAmp;
uniform vec3 uCycPhase;
uniform vec3 uBreath;
uniform vec3 uHeave;
uniform vec3 uFlowDir;
void main() {
  // smoothstep on the blend: weather fronts ease in and settle, no linear snap
  float t = uMorph * uMorph * (3.0 - 2.0 * uMorph);
  vec3 p = mix(position, aPosNext, t);
  vec3 n = normalize(mix(normalize(normal), normalize(aNrmNext), t));
  // slow breathing: subtle, the silhouette must stay sculptural
  float w = sin(p.y * 1.9 + uTime * 0.62 + aLayer * 6.2831);
  p += n * w * 0.014 * (0.35 + aEdge) * (1.0 - t * 0.7);

  /* Generation: each sheet waits its turn, then untwists and stretches out of
     the seed. uReveal only runs during the first second; afterwards the term
     is exactly 1 and the shader costs the same as before. */
  float delay = 0.08 + 0.09 * aLayer + 0.08 * aU;
  float e = smoothstep(delay, delay + 0.52, uReveal);
  float grow = e * e * (3.0 - 2.0 * e);
  float ang = (1.0 - grow) * (0.85 + 0.45 * aLayer);
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 rxz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
  rxz *= mix(0.05, 1.0, grow);
  p.x = rxz.x;
  p.z = rxz.y;
  p.y *= mix(0.02, 1.0, smoothstep(0.0, 0.86, e));

  /* Wind is a live field, not only a baked lean: a directional sway runs
     through the sheets after they form. Amplitude stays small so the
     architecture never turns into cloth. */
  float gust = sin(uTime * (0.55 + uAir * 0.9) + p.y * 0.85 + aLayer * 4.2);
  p.xz += uWindDir * gust * (0.008 + 0.038 * uAir) * (0.35 + aU) * grow;
  /* Warm air lets the sheets stand a fraction taller; cold draws them in.
     Kept at 1.2% so temperature reads as tension, not as a different object. */
  p.xz *= 1.0 + uTemp * 0.012;

  /* Held tension (long press): a reversible breath and twist. With
     uTension.z at 0 the branch is skipped and the vertex cost is unchanged. */
  if (uTension.z > 0.0005) {
    float breath = 0.5 + 0.5 * sin(uTime * 1.7 + aLayer * 2.0);
    p.xz *= 1.0 + uTension.z * (0.040 + 0.020 * breath);
    p.y *= 1.0 + uTension.z * uTension.y * 0.055;
    float tang = uTension.x * uTension.z * 0.15 * (0.30 + aU);
    float ct = cos(tang);
    float st = sin(tang);
    p.xz = vec2(p.x * ct - p.z * st, p.x * st + p.z * ct);
  }

  /* V4.6.7 · LIVING WATER
     One current per ribbon, all on a 16 s cycle, each at its own integer
     harmonic (1 / 2 / 3) and phase. The integer harmonics make the whole piece
     repeat exactly every 16 s, so the loop has no seam; the different
     harmonics make the three sheets lead, chase and overtake each other. */
  float kH = aLayer < 0.25 ? uHarm.x : (aLayer < 0.75 ? uHarm.y : uHarm.z);
  float kAmp = aLayer < 0.25 ? uAmp.x : (aLayer < 0.75 ? uAmp.y : uAmp.z);
  float kPhase = aLayer < 0.25 ? uCycPhase.x : (aLayer < 0.75 ? uCycPhase.y : uCycPhase.z);
  float kBreath = aLayer < 0.25 ? uBreath.x : (aLayer < 0.75 ? uBreath.y : uBreath.z);
  float kHeave = aLayer < 0.25 ? uHeave.x : (aLayer < 0.75 ? uHeave.y : uHeave.z);
  float kDir = aLayer < 0.25 ? uFlowDir.x : (aLayer < 0.75 ? uFlowDir.y : uFlowDir.z);
  float cw = 6.2831853 * (uTime / uCycle) * kH + kPhase;

  /* 1. the sheet sweeps around the shared axis, one flank ahead of the other */
  float spin = kAmp * (sin(cw) + 0.35 * sin(2.0 * cw + 1.10));
  /* 2. the whole sheet swells and settles */
  p.xz *= 1.0 + 0.060 * kBreath * sin(2.0 * cw + 0.40);
  /* 3. a shallow vertical ride, bounded well inside the framing envelope */
  p.y += 0.055 * kHeave * sin(cw + 1.70);
  /* 4. the sheet wrings: a twist that varies along its height */
  spin += 0.085 * sin(aU * 9.4248 - cw * kDir);
  float cs = cos(spin);
  float ss = sin(spin);
  p.xz = vec2(p.x * cs - p.z * ss, p.x * ss + p.z * cs);
  n.xz = vec2(n.x * cs - n.z * ss, n.x * ss + n.z * cs);

  /* 5. water running along the spiral: crests travel the sheet's length, an
     integer number of passes per cycle so the motion also closes cleanly.
     Short wavelength, small amplitude: ripples, not a flapping flag. */
  float flowPh = aU * 25.133 - 6.2831853 * (uTime / uCycle) * 5.0 * kDir + kPhase;
  float crest = sin(flowPh) * 0.62 + sin(flowPh * 1.5 + 1.7) * 0.26;
  p += n * crest * (0.026 + 0.014 * uWet) * kBreath * (0.70 + 0.55 * uAir);

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPosition = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * n);
  vEdge = aEdge;
  vLayer = aLayer;
  vU = aU;
  vTone = aTone;
  vFlowDir = kDir;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

/* V4.6.7 · LIVING WATER
   The sheet is water carrying light, not a painted surface. Three roles share
   one model: the dark current underneath gives the body depth, the lit front
   current reflects the room, and the thin outer veil transmits it. There is no
   metal/glass switch and no hard studio panel: one soft analytic environment,
   one fake refraction gradient, a flow-warped normal and a thin body gradient.
   Ripples travel at whole passes per 16 s cycle so the loop closes; thickness
   drives colour and alpha so the near current genuinely occludes the far one.
   Everything is cheap: a few sine waves, one reflect, one refract. */
export const fluidFrag = `
precision highp float;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
varying float vEdge;
varying float vLayer;
varying float vU;
varying float vTone;
varying float vFlowDir;
uniform float uTime;
uniform float uCycle;
uniform float uOpacity;
uniform float uFlow;
uniform float uGlow;
uniform vec3 uIce;
uniform vec3 uLime;
uniform vec3 uDeep;
uniform vec3 uCursor;
uniform float uCursorAmt;
uniform float uTemp;
uniform float uHum;
uniform float uHaze;
uniform float uWet;
uniform float uCloud;
uniform float uFocus;
void main() {
  vec3 N0 = normalize(vNormalW);
  /* back faces are the far wall of the same current: invert, darken, less spec */
  float back = gl_FrontFacing ? 0.0 : 1.0;
  if (back > 0.5) N0 = -N0;
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float ndv = clamp(dot(N0, V), 0.0, 1.0);

  /* Depth role, not material: 0.30 dark current, 1.00 lit current, 0.58 veil. */
  float silver = smoothstep(0.78, 0.99, vTone);
  float veil = smoothstep(0.40, 0.66, vTone) * (1.0 - silver);

  /* Flow-warped normal: ripples travel the sheet, so the reflection moves
     across the surface instead of sliding with the geometry. The time base is
     quantised to whole passes per cycle, so the loop has no seam. */
  float dir = vFlowDir < 0.0 ? -1.0 : 1.0;
  float ts = 6.2831853 * (uTime / uCycle);
  float ph = vU * 8.0 + vLayer * 6.2831 * dir + ts * 3.0 * dir;
  vec2 rip = vec2(sin(ph * 2.0 + vEdge * 3.1), sin(ph * 3.1 - vEdge * 2.2 + 1.7));
  rip += 0.55 * vec2(sin(ph * 5.3 + 0.9), cos(ph * 4.3 + 2.4));
  /* a second, slower swell crossing the fast ripples: interference, not a comb.
     Both terms run whole cycles per 16 s so the surface also closes at the seam. */
  float ph2 = vU * 3.4 - ts * 2.0 * dir + vLayer * 2.1;
  rip += 0.45 * vec2(sin(ph2), cos(ph2 * 1.5 + 0.8));
  vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N0) + vec3(0.0001, 0.0, 0.0));
  vec3 B = cross(N0, T);
  float amp = (0.095 + 0.075 * uWet + 0.045 * uHaze) * (0.80 + 0.45 * uFlow);
  vec3 N = normalize(N0 + (T * rip.x + B * rip.y) * amp * (1.0 + back * 0.6));

  /* Soft room: a broad sky, one soft window, a low horizon band. Cloud and
     haze widen the window and flatten the contrast. */
  vec3 R = reflect(-V, N);
  vec3 sky = mix(vec3(0.012, 0.024, 0.032), vec3(0.105, 0.160, 0.200),
                 smoothstep(-0.55, 0.85, R.y));
  float win = pow(max(dot(R, normalize(vec3(-0.52, 0.74, -0.40))), 0.0),
                  mix(46.0, 12.0, uCloud));
  vec3 env = sky + vec3(0.58, 0.70, 0.82) * win * (0.85 - 0.30 * uCloud);
  env += vec3(0.10, 0.15, 0.18) * pow(max(1.0 - abs(R.y), 0.0), 6.0);

  /* Refraction, faked with one analytic gradient: the film reads as a lens
     without a scene texture or a second pass. */
  vec3 Tr = refract(-V, N, 0.76);
  vec3 thru = mix(uDeep * 1.5, vec3(0.19, 0.29, 0.35), smoothstep(-0.60, 0.70, Tr.y));
  thru += vec3(0.50, 0.64, 0.75) * win * 0.26;

  /* Body: thin rims are pale and see-through, the thick spine is deep water.
     Thickness drives both colour and opacity — no uniform milky veil. */
  float thick = clamp((1.0 - vEdge) * 0.80 + (1.0 - ndv) * 0.20, 0.0, 1.0);
  vec3 bodyDeep = mix(uDeep * 2.4, vec3(0.022, 0.050, 0.066), 0.50);
  vec3 bodyThin = mix(vec3(0.40, 0.50, 0.57), uIce, 0.24);
  vec3 body = mix(bodyThin, bodyDeep, smoothstep(0.12, 0.86, thick));

  float fres = pow(1.0 - ndv, 3.2);
  vec3 col = env * (0.24 + 0.34 * silver + fres * 0.80)
           + thru * (0.34 - 0.12 * silver) * (1.0 - fres)
           + body * (0.50 + 0.09 * uHaze + 0.05 * uHum);

  /* Wet streaks running the sheet: the highlighted lanes of a moving current. */
  float laneU = fract(vU * 3.0 - ts * 4.0 * dir + vLayer * 0.37);
  float streak = smoothstep(0.82, 0.995, laneU) * (1.0 - smoothstep(0.995, 1.0, laneU));
  col += vec3(0.40, 0.56, 0.66) * streak * (0.10 + 0.10 * silver) * (1.0 - veil * 0.5);

  /* Light skimming the surface: a broken glint, not a dead white patch. */
  vec3 L = normalize(vec3(-0.52, 0.74, 0.42));
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float glint = pow(nh, mix(380.0, 90.0, uCloud));
  glint *= 0.55 + 0.45 * (0.5 + 0.5 * rip.x);
  float sheen = pow(nh, 10.0) * 0.22;
  vec3 specTint = mix(vec3(0.86, 0.95, 1.06), vec3(1.0, 0.97, 0.92),
                      clamp(uTemp * 0.5 + 0.5, 0.0, 1.0));
  col += specTint * (glint * 1.45 + sheen) * uGlow * (1.0 - back * 0.45);

  /* Cold air: a pale hairline in the thin parts, not an ice block. */
  float ice = (1.0 - smoothstep(0.0, 0.45, uTemp)) * pow(1.0 - ndv, 7.0);
  col += vec3(0.55, 0.78, 0.95) * ice * 0.22;

  /* Cut edge: the film's boundary catches a little more light than its face. */
  float cut = pow(smoothstep(0.88, 1.0, vEdge), 12.0);
  col += vec3(0.60, 0.74, 0.86) * cut * 0.22;

  /* Pointer: a local lift in the reflection and a slow ripple, no spotlight. */
  float halo = (1.0 - smoothstep(0.0, 1.25, distance(vWorldPosition, uCursor))) * uCursorAmt;
  col += (env * 0.25 + vec3(0.35, 0.45, 0.55)) * halo * (0.20 + uFocus * 0.35);

  /* One lime hairline, only where the surface turns: an accent, not a colour. */
  float lane = smoothstep(0.70, 0.995, vEdge);
  float s = sin((vU * 10.0 - ts * 2.0 * dir) * 6.2831 + vLayer * 9.7);
  col += uLime * pow(smoothstep(0.93, 1.0, s), 4.0) * lane * 0.07;

  col *= 1.0 - 0.10 * uHaze;
  /* HDR knee: highlights compress before bloom, so nothing clips to white. */
  col = col / (1.0 + max(col, vec3(0.0)) * 0.16);
  /* Thin rim is nearly clear, the thick spine is dense water; depth writes keep
     the three currents genuinely in front of and behind one another. */
  float alpha = clamp(0.34 + 0.46 * thick + 0.10 * fres + 0.05 * silver, 0.0, 0.96);
  gl_FragColor = vec4(clamp(col, 0.0, 3.0), alpha * uOpacity);
}
`;

/* ---------- fibre optics ----------------------------------------------- */

export const fiberVert = `
precision highp float;
attribute float aT;
attribute float aSeed;
varying float vT;
varying float vSeed;
varying vec3 vWorld;
uniform vec2 uLean;
uniform float uSwell;
void main() {
  vT = aT;
  vSeed = aSeed;
  vec3 p = position;
  // strands trail the sculpted weather lean so they never detach from the sheets
  p.xz += uLean * (p.y * 0.16 + 0.10) * 0.9;
  p.xz *= 1.0 + (uSwell - 0.78) * 0.16;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const fiberFrag = `
precision highp float;
varying float vT;
varying float vSeed;
varying vec3 vWorld;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uIce;
uniform vec3 uLime;
uniform vec3 uCursor;
void main() {
  // a bright packet travelling the strand, one per fibre, phase-shifted
  float pulse = fract(vT * 1.15 - uTime * (0.16 + vSeed * 0.22) + vSeed);
  float spark = pow(smoothstep(0.52, 1.0, pulse), 2.6);

  vec3 col = mix(uIce * 0.55, uLime, smoothstep(0.30, 0.95, vT));
  col = mix(col, vec3(1.1, 1.7, 1.5), spark * 0.40);
  float alpha = (0.13 + spark * 0.92) * uOpacity;
  // the optical strands lean toward the cursor light for a moment
  float near = 1.0 - smoothstep(0.0, 0.9, distance(vWorld, uCursor));
  col += uIce * near * 0.22;
  alpha *= 1.0 + near * 0.50;
  // V4.6.5: another step down, so the fibre never becomes a green floodlight.
  float level = 0.58 * (0.7 + spark * 1.4);
  gl_FragColor = vec4(clamp(col * level, 0.0, 3.2), clamp(alpha, 0.0, 1.0));
}
`;

/* ---------- energy core ------------------------------------------------ */

export const coreVert = `
precision highp float;
uniform float uTime;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
${NOISE}
void main() {
  vec3 p = position;
  float n = snoise(p * 2.3 + vec3(0.0, uTime * 0.55, uTime * 0.2));
  p += normal * n * 0.055;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPosition = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const coreFrag = `
precision highp float;
varying vec3 vWorldPosition;
varying vec3 vNormalW;
uniform float uTime;
uniform float uOpacity;
uniform vec3 uIce;
uniform vec3 uLime;
uniform float uFocus;
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPosition);
  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float f = pow(max(1.0 - ndv, 0.0), 1.5);
  float pulse = 0.58 + 0.42 * sin(uTime * 1.9);
  // hovering the core pulls the internal energy forward, never a new shape
  float flow = 0.5 + 0.5 * sin(uTime * 2.6 + vWorldPosition.y * 4.0);
  float lift = 1.0 + uFocus * (0.16 + 0.12 * flow);
  // white-hot heart, cold shell, lime only at the outer fringe
  vec3 col = mix(vec3(0.86, 1.18, 1.42), uIce, 0.45) * (0.52 + f * 0.95);
  col += mix(uIce, uLime, 0.20) * f * 0.70;
  gl_FragColor = vec4(clamp(col * pulse * lift, 0.0, 4.0),
                      clamp((0.34 + f * 0.58) * uOpacity, 0.0, 1.0));
}
`;

/* ---------- particle field -------------------------------------------- */

export const particleVert = `
precision highp float;
attribute vec4 aSeed;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uTurb;
uniform float uFlow;
uniform float uWind;
uniform vec2 uWindDir;
uniform vec3 uPointer;
uniform vec4 uShock;
uniform float uIntro;
uniform float uFall;
uniform float uDensity;
uniform float uGather;
uniform float uDisturb;
uniform vec2 uPointerVel;
uniform float uPitch;
uniform float uRadius;
uniform float uWaist;
uniform vec3 uColorA;
uniform vec3 uColorB;
varying vec3 vColor;
varying float vAlpha;
${NOISE}
void main() {
  vec3 p = position;
  float seed = aSeed.w;
  float r = length(p.xz);
  float angle = atan(p.z, p.x);

  /* The field shares the sculpture's axis and pitch: one continuous helix,
     wind from form.js, so the dust turns with the sheets instead of orbiting
     them. */
  float u = clamp(p.y * 0.48 + 0.5, 0.0, 1.0);
  float flare = pow(max(sin(3.14159 * u), 0.0), 0.58);
  /* Same twist as the ribbons: u is the height coordinate the geometry uses,
     so the dust turns on the sculpture's helix instead of an unrelated one. */
  float helix = (u - 0.5) * uPitch;
  angle += helix + uTime * uFlow * (0.15 + 0.85 / (r + 0.70));

  // the mist rides the sculpture's skin, with a little spread in and out of it
  float radius = uRadius * (uWaist * 0.92 + 0.30 * flare) + 0.20
               + aSeed.x * 0.40 + (aSeed.w - 0.5) * 0.46;

  p.xz = vec2(cos(angle), sin(angle)) * mix(r, radius, 0.88);
  p.y += sin(uTime * 0.42 + seed * 8.0 + r * 1.4) * 0.07;

  p.xz += uWindDir * sin(uTime * 0.35 + seed * 6.283) * 0.10 * uWind;

  /* Precipitation reads as direction, not density: rain and storm packets
     drop through the field, snow barely drifts, clear air holds still. */
  if (uFall > 0.001) {
    p.y = mod(p.y - uTime * uFall * 0.40 + 3.0, 6.0) - 3.0;
  }

  float n = snoise(vec3(p.xz * 0.5 + uWindDir * 0.30, p.y * 0.36 + uTime * 0.10));
  p += vec3(cos(seed * 12.5 + n * 2.0), sin(seed * 7.3 + n * 1.4),
            sin(n * 2.6 + seed * 3.1)) * n * 0.11 * uTurb;

  /* Pointer disturbance: moving the pointer bends the local flow sideways
     along its motion, with a small radial give. Recoil decays in engine. */
  vec3 d = uPointer - p;
  float dl = length(d) + 0.0001;
  vec3 dn = d / dl;
  float near = 1.0 - smoothstep(0.0, 1.45, dl);
  vec3 swirl = normalize(cross(vec3(0.0, 1.0, 0.0), dn) + vec3(0.0, 0.0001, 0.0));
  p += swirl * near * uDisturb * (0.10 + 0.045 * seed);
  p += dn * near * uDisturb * 0.030;
  p.xz += uPointerVel * near * 0.035;

  /* Long press: the vapour turns into a slow vortex around the pointer, the
     way mist curls around a hand. Nothing is stored, so release restores the
     field instantly: every position is rebuilt from the base attribute. */
  if (uGather > 0.001) {
    vec3 rel = p - uPointer;
    float a2 = uGather * near * (0.85 + 0.55 * aSeed.y);
    float c2 = cos(a2);
    float s2 = sin(a2);
    rel = vec3(rel.x * c2 - rel.z * s2, rel.y, rel.x * s2 + rel.z * c2);
    p = uPointer + rel + dn * near * uGather * 0.04;
  }

  float age = uShock.w;
  if (age > 0.0 && age < 1.0) {
    vec3 sd = p - uShock.xyz;
    float sl = length(sd) + 0.0001;
    float w = 1.0 - smoothstep(0.0, 0.24, abs(sl - age * 2.7));
    p += (sd / sl) * w * (1.0 - age) * 0.62;
  }

  p.y += (1.0 - uIntro) * -1.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float depthFade = 1.0 - smoothstep(3.2, 11.0, -mv.z);
  /* Weather-driven density: a low-frequency cluster field breaks the mist into
     banks and clearings instead of an even sprinkle; particles above the live
     budget collapse to zero size, and the engine also trims drawRange. */
  /* Cheap bank pattern (two slow waves, no second noise fetch): the mist drifts
     in banks and clearings, not an even sprinkle. */
  float clus = 0.55
             + 0.30 * sin(p.y * 1.10 + angle * 1.70 + uTime * 0.03)
             + 0.15 * sin(angle * 3.00 - p.y * 0.70 + seed * 0.9);
  float keep = step(aSeed.z, clamp(uDensity * (0.55 + 0.55 * clus), 0.0, 1.0));
  gl_PointSize = uSize * uPixelRatio * (0.42 + aSeed.y * 0.85) * (3.0 / max(-mv.z, 0.25)) * keep;
  gl_PointSize = clamp(gl_PointSize, 0.0, 7.5 * uPixelRatio);

  vColor = mix(uColorA, uColorB, smoothstep(0.1, 0.95, fract(seed * 3.77)));
  // the field leans metal near the sculpture, lime only on a minority
  vColor = mix(vColor, uColorA, 0.18);
  vAlpha = depthFade * (0.12 + 0.50 * fract(seed * 11.3)) * keep
         * (0.55 + 0.45 * uDensity);
}
`;

export const particleFrag = `
precision highp float;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = 1.0 - smoothstep(0.0, 0.5, d);
  float alpha = clamp(core * core * vAlpha * 0.16, 0.0, 1.0);
  // sparse, dim packets: the field recedes behind the sculpture and stops
  // feeding the bloom pass a wall of clipped specks
  gl_FragColor = vec4(clamp(vColor * (0.45 + core * 0.62), 0.0, 3.0), alpha);
}
`;

/* ---------- drifting mist (low, thin, never a grey wall) ---------------- */

export const fogVert = `
precision highp float;
attribute vec2 aSeed;
uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
varying float vAlpha;
varying float vRot;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.026 + aSeed.x * 6.283) * 1.3;
  p.y += cos(uTime * 0.021 + aSeed.x * 4.1) * 0.45;
  p.z += sin(uTime * 0.019 + aSeed.x * 8.7) * 0.8;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uSize * aSeed.y * (9.0 / max(-mv.z, 0.5)) * uPixelRatio, 8.0, 260.0);
  vAlpha = (1.0 - smoothstep(4.0, 18.0, -mv.z)) * (0.30 + 0.60 * fract(aSeed.x * 7.3));
  vRot = aSeed.x * 6.283;
}
`;

export const fogFrag = `
precision highp float;
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uIntro;
varying float vAlpha;
varying float vRot;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float cs = cos(vRot);
  float sn = sin(vRot);
  c = mat2(cs, -sn, sn, cs) * c + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) discard;
  float a = texture2D(uMap, c).a;
  a *= smoothstep(0.0, 0.24, c.x) * (1.0 - smoothstep(0.76, 1.0, c.x));
  a *= smoothstep(0.0, 0.24, c.y) * (1.0 - smoothstep(0.76, 1.0, c.y));
  gl_FragColor = vec4(clamp(uColor, 0.0, 8.0), clamp(a * vAlpha * uOpacity * uIntro, 0.0, 1.0));
}
`;

export const shockVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const shockFrag = `
precision highp float;
varying vec2 vUv;
uniform float uOpacity;
uniform vec3 uColor;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float ring = smoothstep(0.70, 0.90, d) * (1.0 - smoothstep(0.90, 1.0, d));
  float core = (1.0 - smoothstep(0.0, 0.30, d)) * 0.12;
  float alpha = clamp((ring * 0.80 + core) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(clamp(uColor * (1.1 + ring * 1.7), 0.0, 8.0), alpha);
}
`;

/* ---------- post-processing ------------------------------------------- */

export const fsVert = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const brightFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform float uThreshold;
void main() {
  // Cap HDR before computing the threshold ratio: Inf/Inf becomes NaN and
  // blooms into black rectangles on some drivers.
  vec3 c = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 16.0);
  float l = max(c.r, max(c.g, c.b));
  // Soft knee: a hard threshold at this level would band the highlights, the
  // knee keeps only genuinely hot pixels and fades them in smoothly.
  float knee = max(uThreshold * 0.55, 0.001);
  float soft = clamp(l - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 0.0001);
  float k = max(soft, l - uThreshold) / max(l, 0.0001);
  gl_FragColor = vec4(clamp(c * k, 0.0, 16.0), 1.0);
}
`;

export const blurFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uDir;
void main() {
  vec3 s = texture2D(tDiffuse, vUv).rgb * 0.227027;
  s += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
  s += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
  s += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(s, 1.0);
}
`;

export const compositeFrag = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform sampler2D tBloom1;
uniform sampler2D tBloom2;
uniform sampler2D tDepth;
uniform vec2 uRes;
uniform float uTime;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uBloom;
uniform float uBloomMips;
uniform float uDof;
uniform float uChroma;
uniform float uGrain;
uniform float uVignette;
uniform float uExposure;
uniform float uBlack;
uniform float uIntro;

float linearDepth(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// A NaN or negative sample turns into black/bloom rectangles on some drivers.
// Do not let a bad pixel poison the whole composite.
vec3 finite3(vec3 c) {
  if (!(c.r >= 0.0)) c.r = 0.0;
  if (!(c.g >= 0.0)) c.g = 0.0;
  if (!(c.b >= 0.0)) c.b = 0.0;
  return c;
}

void main() {
  vec2 uv = vUv;
  vec3 base = finite3(clamp(texture2D(tScene, uv).rgb, 0.0, 16.0));

  if (uDof > 0.5) {
    float dz = linearDepth(uv);
    float coc = clamp(abs(dz - uFocus) / max(uFocus * 0.55, 0.8), 0.0, 1.0);
    if (coc > 0.015) {
      vec3 blur = base;
      float total = 1.0;
      for (int i = 0; i < 8; i++) {
        float a = float(i) * 0.785398 + 0.35;
        vec2 off = vec2(cos(a), sin(a)) * coc * 6.5 / uRes;
        blur += clamp(texture2D(tScene, uv + off).rgb, 0.0, 16.0);
        total += 1.0;
      }
      base = mix(base, blur / total, smoothstep(0.015, 0.65, coc) * 0.9);
    }
  }

  // chromatic aberration only where the lens would bend: the corners
  if (uChroma > 0.001) {
    vec2 dir = uv - 0.5;
    float ca = uChroma * dot(dir, dir);
    vec3 shifted;
    shifted.r = clamp(texture2D(tScene, uv + dir * ca * 0.004).r, 0.0, 16.0);
    shifted.g = base.g;
    shifted.b = clamp(texture2D(tScene, uv - dir * ca * 0.004).b, 0.0, 16.0);
    base = clamp(mix(base, shifted, 0.8), 0.0, 16.0);
  }

  vec3 bloom = texture2D(tBloom1, uv).rgb * 0.72;
  if (uBloomMips > 0.5) bloom += texture2D(tBloom2, uv).rgb * 0.95;
  base += clamp(finite3(bloom), 0.0, 8.0) * uBloom;

  base = finite3(clamp(base * uExposure, 0.0, 12.0));
  // Stable ACES: denominator is bounded away from zero, inputs are finite.
  base = (base * (2.51 * base + 0.03)) / max(base * (2.43 * base + 0.59) + 0.14, 0.14);

  // Film black point: crush the toe so space stays true black, not lift-grey.
  base = max(base - uBlack, 0.0) / max(1.0 - uBlack, 0.001);

  // split tone: shadows lean deep ice-blue, highlights stay neutral-cool
  float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
  base *= mix(vec3(0.88, 0.96, 1.08), vec3(0.99, 1.0, 1.02), smoothstep(0.03, 0.62, l));

  base = clamp(pow(max(base, 0.0), vec3(1.0 / 2.2)), 0.0, 1.0);

  float vig = 1.0 - smoothstep(0.26, 0.96, length(uv - 0.5) * 1.22);
  base *= mix(1.0, vig, uVignette);

  // grain rides the image, never the void
  float g = hash(uv * uRes + fract(uTime) * 431.0) - 0.5;
  base += g * uGrain * smoothstep(0.015, 0.22, dot(base, vec3(0.333)));

  base *= uIntro;
  gl_FragColor = vec4(clamp(base, 0.0, 1.0), 1.0);
}
`;
