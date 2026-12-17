/**
 * MÖBIUS FIELD — one-sided ruled surface, sampled as particles.
 * The geometry is a genuine (R + v·cos(u/2), v·sin(u/2)) half-twist:
 * after one trip around u: 0→2π a point at +v sits at the seam's −v side.
 * The vertex shader advances streamers by laps and flips v on every odd lap,
 * so the flow is continuous across the seam and across both faces.
 */
export const MOBIUS_VERTEX = /* glsl */ `
  attribute vec4 aMob;      // u0, v (normalised -1..1), angular speed, lane
  attribute vec4 aMobMeta;  // kind (0 surface / 1 flow / 2 edge), phase, seed, size
  uniform float uTime;
  uniform float uFlowTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uOpacity;
  uniform float uDeconstruct;
  uniform float uDayMode;
  uniform float uWeatherMode;
  uniform float uWindDrive;
  uniform float uHumidity;
  uniform float uExit;
  uniform vec3 uAccent;
  uniform vec3 uMouse;
  uniform float uMouseStrength;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlow;

  const float PI = 3.141592653589793;
  const float TAU = 6.283185307179586;
  const float RADIUS = 1.82;
  const float HALF_WIDTH = 0.72;

  vec3 surfacePoint(float u, float v) {
    float halfU = u * 0.5;
    float cHalf = cos(halfU);
    float sHalf = sin(halfU);
    float width = v * HALF_WIDTH;
    /* A slow undulation travels around the band; it is a function of u
       only, so the seam closes exactly. */
    float radialWave = 0.032 * sin(u * 3.0 - uTime * 0.42);
    float liftWave = 0.038 * sin(u * 2.0 + uTime * 0.31);
    float r = RADIUS + width * cHalf + radialWave;
    return vec3(
      r * cos(u),
      width * sHalf + liftWave,
      r * sin(u)
    );
  }

  void main() {
    float u0 = aMob.x;
    float v0 = aMob.y;
    float speed = aMob.z;
    float lane = aMob.w;
    float kind = aMobMeta.x;
    float phase = aMobMeta.y;
    float seed = aMobMeta.z;
    float pointSize = aMobMeta.w;

    float u = u0;
    float v = v0;
    float lap = 0.0;
    bool isStreamer = kind > 0.5;

    if (isStreamer) {
      float q = (u0 + uFlowTime * speed) / TAU;
      lap = floor(q);
      u = TAU * (q - lap);
      /* mod(lap,2): 1 on odd laps. The width coordinate flips at the seam,
         following the single boundary / one-sided face. */
      v = v0 * (mod(lap, 2.0) < 0.5 ? 1.0 : -1.0);
    } else {
      /* Surface dust breathes laterally but stays in its local chart. */
      v = v0 + 0.018 * sin(uTime * 0.34 + phase * TAU + lane * 3.1);
    }

    vec3 p = surfacePoint(u, v);
    float wave = 0.5 + 0.5 * sin(u * 5.0 + phase * TAU + lane * 2.4);
    /* A quiet breathing of the ribbon thickness. */
    p *= 1.0 + 0.010 * sin(uTime * 0.26 + u * 2.0);

    /* Pointer agitation: a soft wake pulls grains off the ribbon and returns. */
    vec3 mouseDelta = p - uMouse;
    float mouseDist = length(mouseDelta.xz);
    float mouseField = exp(-mouseDist * mouseDist * 1.7) * uMouseStrength;
    float mouseAngle = 0.75 + 0.25 * sin(uTime * 0.6 + seed * 8.0);
    vec2 mv = mouseDelta.xz;
    float mc = cos(mouseAngle), ms = sin(mouseAngle);
    vec2 swirl = vec2(mv.x * mc - mv.y * ms, mv.x * ms + mv.y * mc);
    p.xz += (swirl - mv) * (0.16 * mouseField);
    p.y += 0.055 * mouseField * sin(u * 4.0 + seed * 9.0);

    /* Shared hold-to-dissolve: surface dust lifts most, the silhouette edges
       resist longest so the ribbon can be read while coming apart. */
    float susceptibility = kind < 0.5 ? 0.92 : (kind < 1.5 ? 0.72 : 0.36);
    float burst = smoothstep(0.0, 1.0, uDeconstruct * susceptibility);
    vec3 radial = normalize(vec3(p.x, 0.0001, p.z));
    float swirlAngle = burst * (0.55 + seed * 1.15) * (0.7 + 0.22 * uWindDrive);
    float sa = cos(swirlAngle), sb = sin(swirlAngle);
    vec3 swirled = vec3(
      p.x * sa - p.z * sb,
      p.y + burst * (0.16 + 0.72 * seed) * (0.65 + 0.35 * sin(phase * TAU + uTime * 0.6)),
      p.x * sb + p.z * sa
    );
    swirled += radial * burst * (0.32 + 0.62 * seed);
    swirled.y += burst * (0.24 + 0.50 * seed) * (0.6 + 0.4 * sin(u * 3.0 + phase * TAU));
    p = mix(p, swirled, burst);

    /* Exit to another scene: push outward along the view cone and fade. */
    if (uExit > 0.001) {
      vec3 outDirection = normalize(vec3(p.x, p.y + 0.25, p.z));
      p += outDirection * uExit * (0.7 + seed * 0.9);
    }

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    /* ---------------------------------------------------------- palette */
    vec3 ice = vec3(0.76, 0.90, 1.00);
    vec3 steel = vec3(0.36, 0.56, 0.82);
    vec3 deep = vec3(0.12, 0.20, 0.36);
    vec3 nightColor = ice;
    float alpha = 0.4;
    float glow = 0.0;

    if (uDayMode > 0.5) {
      /* Day: graphite + deep ink-blue, no glow-only legibility. */
      ice = vec3(0.055, 0.105, 0.22);
      steel = vec3(0.105, 0.19, 0.36);
      deep = vec3(0.035, 0.060, 0.13);
    }

    if (kind < 0.5) {
      /* Surface weave: 9 fine longitudinal filaments, quiet between them. */
      float filament = 0.5 + 0.5 * cos((lane * 0.5 + 0.5) * PI * 18.0 + phase * 0.7);
      float ridge = smoothstep(0.48, 0.98, filament);
      nightColor = mix(steel, ice, ridge * 0.82 + seed * 0.18);
      if (uDayMode > 0.5) nightColor = mix(steel, ice, 0.30 + 0.55 * ridge);
      alpha = 0.24 + 0.24 * ridge + 0.11 * seed;
      glow = 0.10 + 0.36 * ridge;
    } else if (kind < 1.5) {
      /* Flow streams ride 12 lanes. Most are cool white; a restrained few
         carry the fluorescent yellow-green accent. */
      float accentLane = step(0.70, lane) * step(0.0, lane);
      float shimmer = pow(0.5 + 0.5 * sin(u * 5.0 + phase * TAU + lane * 8.0), 3.0);
      nightColor = mix(ice, uAccent, accentLane * (0.42 + 0.32 * shimmer));
      if (uDayMode > 0.5) nightColor = mix(steel, mix(uAccent, deep, 0.35), accentLane * 0.55);
      alpha = 0.46 + 0.34 * shimmer + 0.12 * seed;
      glow = 0.34 + 0.46 * shimmer;
    } else {
      /* One boundary curve: both halves shimmer and hand over at the seam. */
      float glint = pow(0.5 + 0.5 * sin(u * 4.0 - uTime * 0.85 + phase * TAU), 6.0);
      float accentMix = 0.16 + 0.46 * glint;
      nightColor = mix(ice, uAccent, accentMix);
      if (uDayMode > 0.5) nightColor = mix(steel, mix(uAccent, deep, 0.45), 0.30 + 0.35 * glint);
      alpha = 0.56 + 0.34 * glint + 0.10 * seed;
      glow = 0.46 + 0.54 * glint;
    }

    /* Weather is an artistic mapping only: weather state re-tints the accent,
       humidity coheres/condenses the weave, wind is integrated upstream as
       uFlowTime (never a discontinuous time multiplier). */
    vec3 weatherTint = vec3(0.0);
    float tintAmount = 0.0;
    if (uWeatherMode < 0.5) {           // clear: a breath of warm white
      weatherTint = vec3(1.0, 0.93, 0.78); tintAmount = 0.10;
    } else if (uWeatherMode < 1.5) {    // clouds: cool steel
      weatherTint = vec3(0.56, 0.72, 0.94); tintAmount = 0.20;
    } else if (uWeatherMode < 2.5) {    // rain: saturated blue-cyan
      weatherTint = vec3(0.28, 0.62, 1.0); tintAmount = 0.42;
    } else if (uWeatherMode < 3.5) {    // snow: pale blue-white
      weatherTint = vec3(0.86, 0.95, 1.0); tintAmount = 0.52;
    } else if (uWeatherMode < 4.5) {    // storm: electric lime
      weatherTint = vec3(0.84, 1.0, 0.14); tintAmount = 0.46;
    } else {                            // fog: misty silver-blue
      weatherTint = vec3(0.64, 0.75, 0.86); tintAmount = 0.34;
    }
    if (uDayMode > 0.5) {
      weatherTint = mix(deep, weatherTint, 0.24);
      tintAmount *= 0.36;
    }
    nightColor = mix(nightColor, weatherTint, tintAmount * (kind < 0.5 ? 0.55 : 0.85));

    /* Day ink is darker, so give the same weave a fuller body on paper-white
       rather than letting thin alpha wash graphite out to pale grey-blue. */
    if (uDayMode > 0.5) alpha = clamp(alpha * 1.65 + 0.16, 0.0, 0.96);

    if (kind < 0.5) {
      /* Humidity gathers dust into thicker filaments. */
      float gathered = 0.5 + 0.5 * cos((lane * 0.5 + 0.5) * PI * 18.0 + phase * 0.7);
      float condensation = mix(1.0, 0.76 + 0.54 * smoothstep(0.3, 0.9, gathered), uHumidity);
      alpha *= condensation;
      nightColor = mix(nightColor, ice, uHumidity * 0.10);
    }

    float twinkle = 0.92 + 0.08 * sin(uTime * 1.15 + seed * 41.0);
    alpha *= twinkle;
    alpha *= mix(1.0, 0.88, uHumidity * (kind > 0.5 ? 0.25 : 0.0));
    alpha *= (1.0 - 0.84 * uExit);

    /* Fine, legible particles: smaller on the weave, fuller on streaming
       fibres. Perspective shrink is bounded so distant twists stay visible. */
    float perspective = clamp(8.2 / max(1.2, -mvPosition.z), 0.72, 1.72);
    gl_PointSize = clamp(uSize * pointSize * uPixelRatio * perspective, 1.0, 9.0);
    vColor = nightColor;
    vAlpha = alpha * uOpacity;
    vGlow = glow;
  }
`;

export const MOBIUS_FRAGMENT = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlow;
  uniform float uDayMode;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.0, 0.5, d);
    float disc = pow(core, 1.6);
    float dayGain = uDayMode > 0.5 ? 0.95 : 1.0;
    gl_FragColor = vec4(vColor * (dayGain + 0.08 * vGlow), vAlpha * disc);
  }
`;
