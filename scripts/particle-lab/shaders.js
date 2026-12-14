/* ==========================================================================
   HJ.FORM V4.9a · ATMOSPHERIC FIELD — GLSL
   --------------------------------------------------------------------------
   The vertex shader below is a particle rendering of the V4.6.8 fluid body.
   `centerPath` and the elliptical section are a direct GLSL port of
   scripts/v4/form.js (fluidCentreline / fluidSection) and
   scripts/v4/shaders.js (fluidVert); the V4.6.8 implementation stays the
   source of truth and is never modified by this lab.

   The particle layer adds only what a point cloud needs:
   · u drift along the existing surface (with per-particle speed),
   · value-noise turbulence in the current's local volume,
   · local pointer displacement,
   · a reversible long-press deconstruction,
   · soft round sprites, depth fade and a sparse lime minority.

   Value noise hash after Inigo Quilez (MIT). No external texture, no post.
   ========================================================================== */

export const PARTICLE_VERT = `
precision highp float;

attribute float aU;
attribute float aTheta;
attribute float aRad;
attribute float aCurrent;
attribute float aCurrentB;
attribute float aBlend;
attribute float aSeed;
attribute float aSize;

uniform float uTime;
uniform float uCycle;
uniform float uHeight;
uniform vec2 uLean;

uniform vec3 uRadius;
uniform vec3 uWidth;
uniform vec3 uThick;
uniform vec3 uTwist;
uniform vec3 uPhase;
uniform vec3 uWarp;
uniform vec3 uHarm;
uniform vec3 uAmp;
uniform vec3 uCycPhase;
uniform vec3 uBreath;
uniform vec3 uHeave;
uniform vec3 uFlowDir;

uniform float uPixelRatio;
uniform float uDensity;
uniform float uTurbulence;
uniform float uDrift;
uniform float uFall;
uniform float uSize;
uniform float uOpacity;
uniform float uAccent;
uniform float uWarm;
uniform float uDeconstruct;
uniform vec3 uMouse;
uniform float uMouseStrength;
uniform float uMouseRadius;

uniform vec3 uColorCore;
uniform vec3 uColorEdge;
uniform vec3 uColorAccent;
uniform vec3 uColorWarm;

varying vec3 vColor;
varying float vAlpha;
varying float vDepth;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

float pick3(vec3 v) {
  return aCurrent < 0.5 ? v.x : (aCurrent < 1.5 ? v.y : v.z);
}

float pick3b(vec3 v) {
  return aCurrentB < 0.5 ? v.x : (aCurrentB < 1.5 ? v.y : v.z);
}

/* Weave particles sit between two adjacent currents: blending the V4.6.8
   parameters creates a bridge surface rather than a fourth arbitrary body. */
float pick3m(vec3 v) {
  return mix(pick3(v), pick3b(v), aBlend);
}

/* Exact V4.6.8 centreline law. */
vec3 centerPath(float u, float R, float twist, float phase, float amp,
                float breath, float heaveA, float flow, float cw) {
  float flare = pow(max(sin(PI * u), 0.0), 0.62);
  float env = 0.84 + 0.30 * flare;
  float rad = R * env
            * (1.0 + 0.15 * sin(TAU * 1.5 * u - cw * flow)
                   + 0.050 * sin(TAU * 3.0 * u + cw * 2.0 * flow));
  rad *= 1.0 + 0.05 * breath * sin(cw * 2.0 + 0.40);
  float phi = phase + twist * TAU * u + amp * sin(cw)
            + 0.14 * sin(TAU * u + cw * flow);
  vec3 p;
  p.x = cos(phi) * rad + uLean.x * (u - 0.5) * 1.2;
  p.z = sin(phi) * rad + uLean.y * (u - 0.5) * 1.2;
  p.y = (u - 0.5) * uHeight + heaveA * 0.055 * sin(cw + 1.70)
      + 0.055 * sin(TAU * u + cw * flow);
  return p;
}

/* Stable hash → smooth 3D value noise. */
float hash31(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}

vec3 fieldNoise(vec3 p) {
  return vec3(
    vnoise(p),
    vnoise(p + vec3(19.19, 7.13, 4.71)),
    vnoise(p + vec3(-11.37, 23.71, 9.13))
  ) * 2.0 - 1.0;
}

void main() {
  float harm = pick3m(uHarm);
  float amp = pick3m(uAmp);
  float ph = pick3m(uCycPhase);
  float breath = pick3m(uBreath);
  float heaveA = pick3m(uHeave);
  float flow = pick3m(uFlowDir);
  float R = pick3m(uRadius);
  float W = pick3m(uWidth);
  float T = pick3m(uThick);
  float tw = pick3m(uTwist);
  float phase = pick3m(uPhase);
  float warp = pick3m(uWarp);
  float curMix = mix(aCurrent, aCurrentB, aBlend);

  float cw = TAU * (uTime / uCycle) * harm + ph;

  /* Flow along the existing surface. Per-particle speed shears the field;
     the current's own flow sign keeps counter-currents opposing. */
  float speed = mix(0.55, 1.45, aSeed);
  float u = fract(aU + uTime * uDrift * speed * flow + 1.0);

  float du = 1.0 / 96.0;
  vec3 p0 = centerPath(u, R, tw, phase, amp, breath, heaveA, flow, cw);
  vec3 pp = centerPath(min(1.0, u + du), R, tw, phase, amp, breath, heaveA, flow, cw);
  vec3 pm = centerPath(max(0.0, u - du), R, tw, phase, amp, breath, heaveA, flow, cw);
  vec3 Tn = normalize(pp - pm + vec3(0.000001, 0.0, 0.0));

  vec3 radial = normalize(vec3(p0.x, 0.0, p0.z) + vec3(0.0001, 0.0, 0.0));
  vec3 Bv = normalize(cross(Tn, radial));
  vec3 Nv = normalize(cross(Bv, Tn));

  float th = aTheta;
  float ct = cos(th);
  float st = sin(th);

  float flare = pow(max(sin(PI * u), 0.0), 0.62);
  float taper = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.94, 1.0, u));

  float wob = 1.0 + 0.08 * warp * sin(TAU * 2.5 * u + cw * flow + curMix * 2.0);
  float rx = W * (0.34 + 0.66 * flare)
           * (1.0 + 0.20 * sin(TAU * 2.0 * u - cw * flow)) * taper * wob;
  float ry = T * (0.40 + 0.60 * flare) * taper * wob;
  float lobe = 1.0 + 0.22 * sin(3.0 * th + TAU * u + cw * flow);
  float rsec = ry * lobe;

  /* aRad = 1 is the skin; <1 fills the volume; >1 is the atmospheric fringe. */
  vec3 surf = p0 + Nv * (rx * ct * aRad) + Bv * (rsec * st * aRad);

  vec3 tq = surf * 1.05 + vec3(0.0, uTime * 0.22, 0.0) + curMix * vec3(5.1, 2.3, 7.7);
  vec3 turb = fieldNoise(tq);
  float noiseAmp = uTurbulence * (0.09 + 0.17 * aSeed);
  surf += turb * noiseAmp;

  /* Precipitation only pulls the field down; it never deforms the body. */
  surf.y -= uFall * (0.25 + 0.55 * aSeed)
          * (0.55 + 0.45 * sin(uTime * 0.8 + aSeed * 17.0));

  if (uMouseStrength > 0.001) {
    vec3 d = surf - uMouse;
    float dd = dot(d, d);
    float infl = exp(-dd / max(0.04, uMouseRadius * uMouseRadius));
    vec3 dir = normalize(d + vec3(0.0001));
    vec3 swirl = normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + vec3(0.0001));
    surf += (dir * 0.55 + swirl * 0.35) * infl * uMouseStrength * 0.46;
  }

  if (uDeconstruct > 0.0005) {
    float held = 0.55 + 0.45 * sin(uTime * 1.15 + aSeed * 23.0);
    vec3 outward = normalize(surf - vec3(0.0, (u - 0.5) * uHeight * 0.25, 0.0) + vec3(0.0001));
    surf += outward * uDeconstruct * (0.55 + 1.05 * aSeed) * (0.85 + 0.35 * held);
    surf += turb * uDeconstruct * 0.42;
  }

  vec4 mv = modelViewMatrix * vec4(surf, 1.0);
  float depth = max(0.0, -mv.z);

  /* The taper closes both ends; fading the sprite keeps the wrap invisible. */
  float edgeFade = smoothstep(0.0, 0.075, u) * (1.0 - smoothstep(0.925, 1.0, u));
  /* Density and colour must not share the same roll, otherwise the lime
     minority is culled first in clear weather. */
  float keepRoll = fract(aSeed * 43.17 + 0.37);
  float keep = 1.0 - smoothstep(uDensity - 0.05, uDensity + 0.05, keepRoll);
  float fringe = mix(1.0, 0.52, smoothstep(1.0, 1.78, aRad));

  float size = uSize * aSize * (0.62 + 0.52 * aSeed) * edgeFade * keep;
  size *= 1.0 - 0.18 * uDeconstruct;
  gl_PointSize = clamp(size * uPixelRatio * (18.0 / max(2.0, depth)), 0.0, 9.0);
  gl_Position = projectionMatrix * mv;

  float near = 1.0 - smoothstep(5.5, 11.0, depth);
  float depthFade = mix(0.55, 1.0, near);

  vAlpha = uOpacity * keep * edgeFade * fringe
         * (0.34 + 0.56 * aSeed) * (1.0 - 0.30 * uDeconstruct);

  vec3 base = mix(uColorEdge, uColorCore, pow(aSeed, 1.45));
  base = mix(base, uColorWarm, uWarm * 0.10);
  float glint = 0.82 + 0.18 * sin(uTime * 0.55 + aSeed * 43.0);
  vec3 col = base * glint;

  float accentRoll = fract(aSeed * 71.13 + 0.11);
  float accentMask = step(0.984, accentRoll) * uAccent;
  col = mix(col, uColorAccent, accentMask * 0.70);

  /* A little more light at the heart of a current, never a global glow. */
  col *= 1.0 + 0.16 * (1.0 - smoothstep(0.0, 1.0, aRad));

  vColor = col * depthFade;
  vDepth = depth;
}
`;

export const PARTICLE_FRAG = `
precision highp float;

varying vec3 vColor;
varying float vAlpha;
varying float vDepth;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  if (d > 1.0) discard;

  float soft = pow(max(0.0, 1.0 - d), 2.15);
  float core = smoothstep(0.55, 0.0, d) * 0.38;
  float a = (soft + core) * vAlpha;
  if (a < 0.003) discard;

  gl_FragColor = vec4(vColor * (0.88 + 0.30 * core), a);
}
`;
