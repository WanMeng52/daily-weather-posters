/* ==========================================================================
   HJ.FORM V4.9b · ATMOSPHERIC FIELD — GLSL
   --------------------------------------------------------------------------
   The vertex shader below is a particle rendering of the V4.6.8 fluid body.
   `centerPath` and the elliptical section are a direct GLSL port of
   scripts/v4/form.js (fluidCentreline / fluidSection) and
   scripts/v4/shaders.js (fluidVert); the V4.6.8 implementation stays the
   source of truth and is never modified by this lab.

   V4.9b adds a second, uniform-driven morphology layer on top of that body:
   open / gather / descend / vortex / diffuse / suspend / branch / fold /
   cavity / converge / asymmetry. Every weather front deforms the same
   sampled domain; no particle system is rebuilt.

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
uniform float uTxMix;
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

uniform float uOpen;
uniform float uGather;
uniform float uDescend;
uniform float uVortex;
uniform float uDiffuse;
uniform float uSuspend;
uniform float uBranch;
uniform float uFold;
uniform float uCavity;
uniform float uConverge;
uniform float uAsym;
uniform float uSparkle;
uniform float uBrightness;
uniform float uCoreGain;
uniform float uContrast;
uniform vec2 uSwirlDir;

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

uniform float uLiquid;
uniform float uLegacyForm;
uniform float uAssembly;
uniform float uPhaseTime;

/* v8.12 — one shared travel value bends the real vertices into a contracting
   spiral nebula.  At either end (0/1) the model surface is untouched. */
vec3 txPoint(vec3 p) {
  float t = clamp(uTxMix, 0.0, 1.0);
  float env = sin(t * PI);
  float tt = t * t;
  float ang = t * 5.8 + aSeed * 2.4 + aTheta * 0.8 + tt * 3.2;
  float c = cos(ang), s = sin(ang);
  vec2 q = mat2(c, -s, s, c) * p.xz;
  q *= 1.0 - 0.38 * sin(min(t * 1.8, 1.0) * PI) + 1.35 * tt;
  vec3 outP = vec3(q.x, p.y + (aSeed - 0.5) * 1.55 * tt
              + 0.50 * env * sin(aSeed * 29.0 + t * 9.0), q.y);
  outP.x += env * (0.32 + aSeed * 0.42) * sin(aSeed * 17.0 + t * 5.0);
  outP.z += env * (0.32 + aSeed * 0.42) * cos(aSeed * 23.0 + t * 5.0);
  return outP;
}
float txFade() {
  float t = clamp(uTxMix, 0.0, 1.0);
  return 1.0 - 0.42 * pow(t, 1.2) + 0.10 * sin(t * PI) * sin(aSeed * 33.0 + t * 7.0);
}
float txSize() {
  float t = clamp(uTxMix, 0.0, 1.0);
  return 1.0 + 0.55 * sin(t * PI) * (0.55 + 0.45 * aSize) - 0.28 * t;
}
void txTint(inout vec3 col, inout float alpha) {
  float t = clamp(uTxMix, 0.0, 1.0);
  float luma = max(col.r, max(col.g, col.b));
  vec3 cool = vec3(0.54, 0.82, 1.0) * (0.35 + 0.65 * luma);
  col = mix(col, cool * 1.35, 0.38 * sin(t * PI));
  col *= 1.0 - 0.20 * t;
  alpha *= txFade();
}

// Fixed material coordinates for both surfaces. No respawn at the morph seam.
void fluidSurface() {
  float t = uPhaseTime;
  float k = smoothstep(0.0, 1.0, uLiquid);
  float h = aU * 2.0 - 1.0;
  float skin = clamp(aRad, 0.0, 1.04);
  float lane = aCurrent * TAU / 3.0;
  // Every third Halton sample occupies one third of the base-3 circle.
  float phi = 3.0*aTheta + t*0.46 + 0.28*sin(4.0*h-0.81*t+lane);
  float envelope = sqrt(max(0.0, 1.0 - h*h));
  float wave = sin(5.1*h - t);
  float pitch = 4.5 + 1.15*uVortex + 0.55*uGather + 0.24*sin(0.58*t);
  float az = lane + pitch*h + 0.65*wave + t*0.57;
  float width = envelope * (0.44 + 0.20*cos(4.2*h + lane - t*0.6));
  float radius = envelope * (0.91 + 0.26*uOpen - 0.22*uGather + 0.19*wave);
  vec2 radial = vec2(cos(az),sin(az));
  vec2 across = vec2(-radial.y, radial.x);
  vec2 ribbon = radial * (radius + width*skin*cos(phi))
              + across * (0.12*skin*sin(phi) + 0.42*width*sin(2.0*phi));
  ribbon.x += 0.42*sin(3.2*h + 0.36*t);
  ribbon.y += 0.24*cos(3.8*h - 0.42*t);
  vec3 helix = vec3(ribbon.x, 2.12*h + 0.18*envelope*sin(phi+az), ribbon.y);

  // Differential rotation, closed polar caps and a travelling capillary depression.
  float lon = aTheta + 0.37*t + 1.55*h + 0.26*sin(5.0*h - t);
  vec3 n = vec3(envelope*cos(lon), h, envelope*sin(lon));
  vec3 pole = normalize(vec3(cos(t*0.54), 0.53*sin(0.92*t), sin(t*0.54)));
  float d = 1.0 - dot(n,pole);
  float pulse = 0.5 + 0.5*cos(t*1.7);
  float dent = -0.30*exp(-14.0*d)*pulse + 0.082*cos(22.0*d-2.6*t)*exp(-4.0*d);
  float pressure = 0.095*sin(3.1*n.x+1.2*t)*cos(3.4*n.y-t)
                 + 0.065*sin(3.8*n.z-0.7*t+2.0*n.y) + dent;
  float filament = pow(0.5+0.5*cos(86.0*h+6.0*n.x+5.0*n.z-t), 6.0);
  vec3 drop = n*(1.83 + pressure + 0.027*filament)*(0.58+0.42*skin);
  // Reuse a small fraction of the inner stratum for rising bubble rims.
  // Fade the ring at both ends so the vertical wrap is invisible.
  if (k > 0.0 && aRad < 0.44) {
    float groupId = floor(aSeed*7.0);
    float lift = fract(0.618*groupId + t*(0.045+0.004*groupId));
    float fade = smoothstep(0.0,0.13,lift)*(1.0-smoothstep(0.86,1.0,lift));
    float angle = groupId*2.4 + 0.24*sin(t+groupId);
    vec3 center = vec3(0.77*cos(angle),2.46*lift-1.23,0.77*sin(angle));
    drop = mix(drop,center + n*(0.058+0.012*groupId),fade);
    skin = mix(skin,fade,k);
  }
  vec3 p = mix(helix, drop, k) * (0.36 + 0.64*uAssembly);
  p += 0.34*sin(PI*k)*vec3(-p.z,0.24*sin(phi),p.x);
  vec3 diff = p-uMouse;
  float influence = exp(-dot(diff,diff)/max(0.04,uMouseRadius*uMouseRadius))*uMouseStrength;
  p += influence * (0.28*normalize(diff+vec3(0.0001)) - k*0.35*n);
  if (uDeconstruct > 0.0005) {
    p += uDeconstruct*((0.46+1.12*aSeed)*normalize(p+vec3(0.0001))
         + 0.35*fieldNoise(p+vec3(aSeed*5.0,t*0.22,0.0)));
  }
  if (uTxMix > 0.0001) p = txPoint(p);
  vec4 mv = modelViewMatrix * vec4(p,1.0);
  float depth = max(2.0,-mv.z);
  float face = (normalMatrix*n).z;
  float rim = pow(max(0.0,1.0-abs(face)), 3.0);
  float thread = mix(pow(0.5+0.5*cos(16.0*phi + 5.0*h - 2.0*t),5.0),filament,k);
  float visibility = mix(smoothstep(0.0,0.32,envelope),mix(0.15,1.0,smoothstep(-0.24,0.1,face)),k);
  float tint = clamp(0.56+0.22*skin+0.16*wave-0.23*thread,0.0,1.0);
  vec3 light = mix(uColorEdge,uColorCore,tint);
  light = mix(light,uColorAccent,0.68*thread);
  vColor = light*(0.92+0.22*thread+0.19*rim*k)*uBrightness;
  vAlpha = uOpacity*visibility*(0.32+0.36*aSeed+0.24*thread)*(0.42+0.58*skin);
  if (aRad < 0.44) vAlpha *= mix(1.0,skin*rim,k);
  vAlpha *= (0.7+0.3*uDensity)*(0.3+0.7*uAssembly);
  txTint(vColor, vAlpha);
  vDepth = depth;
  gl_PointSize = clamp(uSize*aSize*uPixelRatio*(17.0/depth)*(0.78+0.3*thread)*txSize(),1.0,7.0);
  gl_Position = projectionMatrix*mv;
}

void main() {
  if (uLegacyForm < 0.5) { fluidSurface(); return; }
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

  /* ---------------------------------------------------------------
     V4.9b · ONE CONTINUOUS MORPH FIELD
     The V4.6.8 body above is the mother surface. Every line below is a
     uniform-driven deformation of that same sampled domain, so a weather
     change bends the sculpture instead of swapping particle systems.
     --------------------------------------------------------------- */
  vec3 rdir = normalize(vec3(surf.x, 0.0, surf.z) + vec3(0.0001));
  float inner = 1.0 - smoothstep(0.10, 0.62, aRad);

  /* Hollow the core: interior samples move outward, leaving a real cavity. */
  surf += rdir * inner * uCavity * 0.28;

  /* Folded sheet: a two-lobe crease reads as an intersecting surface. */
  float foldWave = sin(2.0 * th + TAU * u * 1.7 + cw * flow * 0.5);
  surf += rdir * foldWave * uFold * 0.19;

  /* Organic branches: three arms that grow, drift and retract with height. */
  float armPhase = 3.0 * th + TAU * u * 1.15 + cw * 0.22 * flow;
  float arm = pow(max(0.0, cos(armPhase)), 6.0);
  float armEnv = smoothstep(0.08, 0.30, u) * (1.0 - smoothstep(0.62, 0.92, u))
               * max(0.0, 0.30 + 0.70 * sin(TAU * u * 2.4 + 1.1));
  surf += rdir * uBranch * arm * armEnv * 0.58;
  surf.y += uBranch * arm * armEnv * 0.11 * sin(TAU * u * 3.0 + cw * 0.3);

  /* Local convergence: three travelling ridges pull nearby particles in. */
  float ridge = pow(max(0.0, cos(3.0 * th + TAU * u * 2.0 + cw * 0.35)), 10.0);
  surf -= rdir * uConverge * ridge * 0.085;

  /* Clear opens the field, cloud gathers it, fog lets it diffuse. */
  surf.xz *= 1.0 + 0.34 * uOpen - 0.30 * uGather + 0.26 * uDiffuse;
  surf.y *= 1.0 + 0.28 * uOpen - 0.26 * uGather - 0.20 * uDiffuse
          - 0.12 * uSuspend + 0.06 * uDescend;
  /* Clear lifts the upper crown into an open, asymmetrical arch. */
  surf.y += uOpen * 0.22 * smoothstep(0.42, 1.0, u) * (0.65 + 0.35 * sin(cw * 1.3 + 0.6));

  /* Rain: the lower half splits into two falling, downward-stretched streams. */
  float lower = 1.0 - smoothstep(0.0, 0.68, u);
  surf += rdir * uDescend * lower * (0.14 + 0.34 * cos(2.0 * th + 0.8));
  surf.y -= uDescend * (0.26 + 0.44 * lower + 0.18 * u)
          * (0.55 + 0.45 * sin(uTime * 0.8 + aSeed * 13.0));

  /* Wind vortex: a directional spin plus lateral shear, not a colour shift. */
  vec2 windDir = normalize(uSwirlDir + vec2(0.0001));
  float spin = uVortex * (0.38 + 1.00 * u)
             * (0.85 + 0.15 * sin(uTime * 0.27));
  float ca = cos(spin);
  float sa = sin(spin);
  surf.xz = mat2(ca, -sa, sa, ca) * surf.xz;
  surf.xz += windDir * uVortex * 0.36 * sin(TAU * u + uTime * 0.35);
  /* Storm leans the axis sideways instead of only spinning a vertical column. */
  surf.x += windDir.x * uVortex * 0.52 * (u - 0.5);
  surf.z += windDir.y * uVortex * 0.52 * (u - 0.5);
  surf.y += uVortex * 0.24 * cos(TAU * u * 1.15 + cw * 0.3);

  /* Snow suspends the field; fog adds a slow volumetric drift. */
  surf.y += uSuspend * 0.18 * sin(uTime * 0.55 + aSeed * 17.0 + u * 5.0);
  /* Sixfold crystal facets: only snow's high suspend term makes them read. */
  float facets = pow(max(0.0, cos(6.0 * th + TAU * u * 5.0 + cw * 0.2)), 24.0);
  surf += rdir * uSuspend * facets * 0.26;
  surf.y += uSuspend * 0.12 * sin(TAU * u * 4.0 + cw * 0.8) * (0.4 + 0.6 * facets);
  surf += fieldNoise(surf * 0.62 + vec3(0.0, uTime * 0.09, 0.0))
        * uDiffuse * 0.32 * (0.4 + 0.6 * aSeed);

  /* Storm asymmetry: one flank pushes wider than the other. */
  surf.x += uAsym * 0.16 * sin(TAU * u * 1.35 + cw * 0.5 + 0.8);
  surf.z += uAsym * 0.11 * cos(TAU * u * 0.95 - cw * 0.4);

  /* The whole axis drifts, so the silhouette is an S-curve rather than a
     straight column. Clear weather keeps this almost imperceptible. */
  float axisBend = uAsym * sin(TAU * u * 0.9 + cw * 0.35 + 0.6);
  surf.x += axisBend * 0.30;
  surf.z += uAsym * 0.20 * cos(TAU * u * 0.72 + 1.1);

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

  if (uTxMix > 0.0001) surf = txPoint(surf);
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
  size *= 1.0 + 0.10 * uOpen + 0.18 * uDiffuse + 0.10 * uSuspend - 0.06 * uGather;
  size *= 1.0 - 0.18 * uDeconstruct;
  gl_PointSize = clamp(size * uPixelRatio * (18.0 / max(2.0, depth)) * txSize(), 0.0, 10.0);
  gl_Position = projectionMatrix * mv;

  float near = 1.0 - smoothstep(5.5, 11.0, depth);
  float depthFade = mix(0.55, 1.0, near);
  float layer = mix(0.78, 1.10, smoothstep(0.10, 1.0, aRad));
  layer = mix(1.0, layer, 0.70 + 0.30 * uContrast);
  float ridgeGlow = 1.0 + 0.35 * uConverge * ridge;

  vAlpha = uOpacity * keep * edgeFade * fringe
         * (0.34 + 0.56 * aSeed) * layer * ridgeGlow
         * (1.0 - 0.30 * uDeconstruct);

  vec3 base = mix(uColorEdge, uColorCore, pow(aSeed, 1.45));
  base = mix(base, uColorWarm, uWarm * 0.10);
  float glint = 0.82 + 0.18 * sin(uTime * 0.55 + aSeed * 43.0);
  float crystal = pow(max(0.0, sin(uTime * 1.6 + aSeed * 97.0 + aU * 23.0)), 16.0);
  vec3 col = base * glint * uBrightness;
  col += uColorCore * crystal * uSparkle * 0.45;

  float accentRoll = fract(aSeed * 71.13 + 0.11);
  float accentMask = step(0.984, accentRoll) * uAccent;
  col = mix(col, uColorAccent, accentMask * 0.70);

  /* A little more light at the heart of a current, never a global glow. */
  col *= 1.0 + 0.16 * (1.0 - smoothstep(0.0, 1.0, aRad))
       + uCoreGain * 0.22 * (1.0 - smoothstep(0.0, 0.85, aRad));
  col *= mix(1.0, 0.86 + 0.20 * uContrast, smoothstep(6.0, 12.0, depth));

  vColor = col * depthFade;
  txTint(vColor, vAlpha);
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
