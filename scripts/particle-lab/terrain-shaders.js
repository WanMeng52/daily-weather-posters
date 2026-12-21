/* ==========================================================================
   HJ.FORM V4.9d.3 · TERRAIN FIELD — GLSL
   --------------------------------------------------------------------------
   One additive point program, GPU-only vertex motion, no textures, no post.

   Attributes (see terrain.js):
     position  base model-space position (contour rim, terrain body, flow seed)
     aKind     0 contour · 1 terrain body · 2 weather flow
     aElev     normalised elevation / height band
     aParam    contour [level, arcT]; body [terraceMix, elevation];
               flow [phase along streamline, lateral offset]
     aDown     body downhill unit vector (rain runoff / cloud gather)
     aShade    baked surface lighting factor
     aSeed     stable identity; aSize per-particle weight

   Contour particles are baked in arc-length order along Marching Squares
   iso-contours and only ever slide ALONG their own tangent (a coherent wave
   driven by arc order, not per-particle noise), so the line stays continuous
   in every weather state. Weather never applies per-particle precipitation
   or turbulence displacement to a contour, and pointer disturbance only
   reaches a contour at 16% strength, so neither weather flow nor the mouse
   can erode the skeleton over time. Every weather offset is a bounded
   function of uTime, never an accumulated drift. Fog diffuses only
   volume/flow particles; rain sends body particles downhill (uRunoff) and
   down (uDescend); snow suspends and glints (uSuspend / uCrystal); wind
   streams the flow band along uWindDir and shifts body wakes (uWake), while
   the body offset from its terrain anchor is clamped so the support volume
   cannot drift into a loose cloud.
   V4.9d.3 also lifts valley shade/tone, trims ridge crest brightness and
   rolls off the highest particles so peaks do not blow out under additive
   blending.
   ========================================================================== */

export const TERRAIN_VERT = `
precision highp float;

attribute float aKind;
attribute float aElev;
attribute vec2 aParam;
attribute vec2 aDown;
attribute float aShade;
attribute float aSeed;
attribute float aSize;
attribute vec3 aEarth;
attribute float aEarthLand;
attribute float aEarthCoast;
attribute vec3 aRegion;
attribute float aRegionKind;

uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;
uniform float uOpacity;
uniform float uDensity;
uniform float uAccent;
uniform float uBrightness;
uniform float uContrast;
uniform float uGather;
uniform float uDescend;
uniform float uRunoff;
uniform float uSuspend;
uniform float uCrystal;
uniform float uDiffuse;
uniform float uWake;
uniform float uOutline;
uniform float uTurb;
uniform float uFlowSpeed;
uniform float uIntro;
uniform vec2 uWindDir;
uniform float uDeconstruct;
uniform float uEarthProgress;
uniform float uEarthYaw;
uniform float uEarthTilt;
uniform float uEarthRadius;
uniform int uEarthMode;
uniform float uStage;
uniform float uExit;
uniform float uExplode;
uniform float uPartFocus;
uniform float uPartIsolate;
uniform float uPartMode;
uniform float uWeatherMode;
uniform float uLegacyWeather;
uniform float uWeatherIntensity;
uniform vec3 uMouse;
uniform float uMouseStrength;
uniform float uMouseRadius;
uniform vec3 uColorCore;
uniform vec3 uColorEdge;
uniform vec3 uColorAccent;
uniform vec3 uColorMist;
uniform float uDayMode;

varying vec3 vColor;
varying float vAlpha;
varying float vDepth;
varying float vWeather;
varying float vSeed;
varying float vSlant;

/* V8.0bc globe calibration. These constants only feed the earth branch;
   at uEarthProgress >= 0.9999 the V4.9d.3 terrain path is untouched.
   Front-land peak brightness is the V8.0a value times
   (EARTH_ALPHA_LAND / 0.36) * EARTH_GAIN_LAND = ~2.31x, while ocean is lifted
   just enough to read the full sphere (0.13 alpha, 1.04 gain) and the
   land/ocean density contrast is kept. */
const float EARTH_ALPHA_OCEAN = 0.28;
const float EARTH_ALPHA_LAND = 0.80;
const float EARTH_ALPHA_CAP = 0.92;
const float EARTH_GAIN_OCEAN = 1.36;
const float EARTH_GAIN_LAND = 1.64;
const float EARTH_SIZE_OCEAN = 0.84;
const float EARTH_SIZE_LAND = 1.20;
const float EARTH_SIZE_CAP = 9.0;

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

vec3 displaceParticle(vec3 p, float isContour) {
  /* ----------------------------------------------- long-press scatter --- */
  if (uDeconstruct > 0.0005) {
    vec3 outward = normalize(vec3(p.x, p.y + 0.45, p.z) + vec3(0.0001));
    p += outward * uDeconstruct * (0.35 + 0.85 * aSeed) * 0.85;
    p.y += uDeconstruct * (0.10 + 0.35 * aSeed);
    p += fieldNoise(p * 1.1 + vec3(0.0, uTime * 0.22, 0.0)) * uDeconstruct * 0.28;
  }

  /* ------------------------------------------------- pointer disturbance */
  if (uMouseStrength > 0.001) {
    vec3 d = p - uMouse;
    float dd = dot(d, d);
    float infl = exp(-dd / max(0.04, uMouseRadius * uMouseRadius));
    vec3 dir = normalize(d + vec3(0.0001));
    vec3 swirl = normalize(cross(dir, vec3(0.0, 1.0, 0.0)) + vec3(0.0001));
    p += (dir * 0.60 + swirl * 0.35) * infl * uMouseStrength * 0.40
       * mix(1.0, 0.16, isContour);
  }

  return p;
}

// Rotate ordered arcs about two pressure centres on the unit sphere.
vec3 curlArc(vec3 v, vec3 axis, float spin) {
  float c = dot(v,axis);
  float a = spin * exp(-14.0 * max(0.0,1.0-c));
  return v*cos(a) + cross(axis,v)*sin(a) + axis*c*(1.0-cos(a));
}

vec3 currentArc(float id, out float intensity) {
  float packet = floor(id/160.0);
  float u = mod(id,160.0)/159.0;
  float band = floor(packet/3.0);
  float y = (fract(0.5+band*0.618034)-0.5)*2.32 + (mod(packet,3.0)-1.0)*0.012;
  float lon = 6.2831853*fract(band*0.38137+band*band*0.023)
            + 0.89*u + uTime*(0.062+0.034*cos(y*4.0));
  float lat = y + 0.15*cos(2.0*lon+3.0*y) + 0.054*sin(5.0*lon-y+0.17*uTime);
  vec3 v = vec3(sin(lon)*cos(lat),sin(lat),cos(lon)*cos(lat));
  v = curlArc(v,normalize(vec3(0.86,0.12,-0.57)),6.9+0.42*sin(0.37*uTime));
  v = curlArc(v,normalize(vec3(-0.58,0.41,0.72)),-5.7);
  intensity = smoothstep(0.0,0.28,u)*(1.0-smoothstep(0.84,1.0,u))
            *(0.71+0.26*cos(8.0*u-0.73*uTime+band+0.34*sin(0.3*uTime+band)));
  return v*(1.014+0.012*sin(3.0*lon+band)+0.012*uWake);
}

void main() {
  float wm = uLegacyWeather > 0.5 ? uWeatherMode : -2.0;
  float isContour = step(aKind, 0.5);
  float isFlow = step(1.5, aKind);
  float isBody = 1.0 - isContour - isFlow;

  vec3 p = position;
  vec2 wind = normalize(uWindDir + vec2(0.0001));
  vec2 perp = vec2(-wind.y, wind.x);

  /* Soft global breathing keeps the sculpture alive; contours breathe as a
     coherent wave along the line instead (see the contour block). */
  p.y += 0.006 * sin(uTime * 0.9 + aSeed * 29.0) * (1.0 - isContour);

  /* ------------------------------------------------------------ body ---- */
  if (isBody > 0.5) {
    vec3 pBody0 = p;

    /* Cloud: particles aggregate uphill toward ridge crests. */
    vec2 uphill = -aDown;
    p.xz += uphill * uGather * 0.09 * (0.35 + 0.65 * aElev);
    p.xz *= 1.0 - 0.03 * uGather;
    p.y += uGather * 0.030 * aElev;

    /* Rain: downhill runoff + downward sink. Valleys collect the runoff. */
    p.xz += aDown * uRunoff * (0.10 + 0.04 * sin(uTime * 0.6 + aSeed * 17.0));
    p.y -= uDescend * (0.05 + 0.18 * (1.0 - aElev))
         * (0.65 + 0.35 * sin(uTime * 0.8 + aSeed * 23.0));

    /* Snow: suspension lifts high ground a little more. */
    p.y += uSuspend * (0.03 + 0.08 * aElev)
         * (0.70 + 0.30 * sin(uTime * 0.65 + aSeed * 31.0));

    /* Wind: lee-side shift along the wind vector, stronger on high ground. */
    p.xz += wind * uWake * 0.07 * (0.35 + 0.65 * aElev)
          * (0.75 + 0.25 * sin(uTime * 0.5 + aSeed * 11.0));

    /* Fog / turbulence: diffuse the interior volume only. */
    vec3 n = fieldNoise(p * 1.45 + vec3(0.0, uTime * 0.10, 0.0));
    p += n * (uTurb * 0.020 + uDiffuse * 0.055 * (0.45 + 0.55 * aElev))
       * (0.35 + 0.65 * aSeed);

    /* Hard cap on the volume particle's offset from its terrain anchor: the
       body supports the relief, it never wanders off as loose cloud. */
    vec2 bodyOff = p.xz - pBody0.xz;
    float bodyLen = length(bodyOff);
    p.xz = pBody0.xz + bodyOff * min(1.0, 0.10 / max(bodyLen, 1e-4));
    p.y = pBody0.y + clamp(p.y - pBody0.y, -0.07, 0.07);
  }

  /* --------------------------------------------------------- contour ---- */
  if (isContour > 0.5) {
    /* The contour skeleton is protected. aDown stores the unit tangent along
       the loop and aParam.y its arc order: an ordered wave slides particles
       along their own line, so motion is coherent and the line never breaks.
       No per-seed noise, no per-seed rain/snow/fog displacement here. */
    float phase = aParam.y * 6.2831853;
    float wave = sin(uTime * (0.45 + 0.35 * uWake + 0.25 * uDiffuse) - phase * 3.0);
    p.xz += aDown * wave * (0.004 + 0.004 * uWake + 0.003 * uDiffuse);
    p.y += 0.0022 * sin(uTime * 0.7 - phase * 2.0);
    /* Strong wind: a bounded, coherent ripple normal to each iso-contour.
       It is a pure function of time + arc order (never accumulated), capped
       below the contour spacing so the skeleton stays legible and recovers
       as uWake eases back down. */
    vec2 contourN = vec2(-aDown.y, aDown.x);
    float windWave = sin(uTime * 2.2 - phase * 2.0);
    p.xz += contourN * windWave * uWake * 0.024;
    p.y += 0.006 * sin(uTime * 2.0 - phase * 3.0) * uWake;
    /* weather only adds a small coherent drift / sink for the whole layer */
    p.xz += wind * (uWake * 0.006 + uDiffuse * 0.003);
    p.y -= uDescend * 0.004;
  }

  /* ------------------------------------------------------------ flow ---- */
  if (isFlow > 0.5 && wm > -0.5) {
    float speed = uFlowSpeed * (0.6 + 0.8 * aSeed) * (0.55 + 0.90 * uWeatherIntensity);
    float s = fract(aParam.x + uTime * speed);
    float along = (s - 0.5) * 3.8;
    float across = aParam.y;
    float meander = sin(s * 12.566 + aSeed * 9.0 + uTime * 0.3) * (0.06 + 0.18 * uWake);
    float fy = 0.10 + aElev * 0.95
             + sin(s * 9.425 + aSeed * 17.0 + uTime * 0.55) * (0.05 + 0.10 * uWake)
             + uSuspend * 0.07 * sin(uTime * 0.6 + aSeed * 23.0)
             - uDescend * 0.05;
    p = vec3(wind.x * along + perp.x * (across + meander),
             fy,
             wind.y * along + perp.y * (across + meander));
    p += fieldNoise(p * 0.9 + vec3(0.0, uTime * 0.07, 0.0)) * uDiffuse * 0.06;

    /* V8.0bc.1 weather vocabulary, applied to the EXISTING flow particles
       only. 0 clear · 1 clouds · 2 rain · 3 snow · 4 wind · 5 fog. Every
       offset is a bounded function of time; the contour skeleton above is
       never touched by any of these branches. */
    if (wm > -0.5 && wm < 0.5) {
      /* clear: weightless motes floating slowly in a loose volume */
      float cs = fract(aParam.x + uTime * speed * 0.35);
      float ca = (cs - 0.5) * 3.2;
      float lift = 0.34 + 0.22 * aElev + 0.14 * sin(uTime * 0.45 + aSeed * 31.0);
      float sway = sin(uTime * 0.38 + aSeed * 19.0 + cs * 6.0) * 0.20;
      p = vec3(wind.x * ca + perp.x * (across * 0.72 + sway),
               lift + 0.07 * sin(uTime * 0.7 + aSeed * 13.0),
               wind.y * ca + perp.y * (across * 0.72 + sway));
    } else if (wm > 0.5 && wm < 1.5) {
      /* overcast: layered, slowly breathing cloud volume above the relief.
         Three height bands + per-seed depth give the deck thickness; edges
         stay soft through the fragment sprite. The terrain is not covered. */
      float cs = fract(aParam.x + uTime * speed * 0.26);
      float ca = (cs - 0.5) * 4.2;
      float tier = floor(fract(aSeed * 7.31) * 3.0) / 2.0;
      float layer = 0.56 + tier * 0.30 + aElev * 0.14
                  + 0.055 * sin(ca * 2.4 + aSeed * 11.0 + tier * 6.28);
      float band = across * (0.42 + 0.20 * tier)
                 + sin(cs * 6.283 + aSeed * 7.0) * 0.16;
      p = vec3(wind.x * ca + perp.x * band,
               layer + 0.035 * sin(uTime * 0.35 + aSeed * 17.0 + tier * 9.0),
               wind.y * ca + perp.y * band);
    } else if (wm > 1.5 && wm < 2.5) {
      /* rain: directional falling particles plus downhill slope flow */
      float rs = fract(aParam.x + uTime * speed * 2.20);
      float ca = (rs - 0.5) * 3.8;
      float fall = 1.50 - rs * 1.52;
      float slant = -0.44 * (1.0 - rs);
      p = vec3(wind.x * ca + perp.x * (across * 0.72) + wind.x * slant,
               fall + 0.04 * aElev,
               wind.y * ca + perp.y * (across * 0.72) + wind.y * slant);
      p.xz += aDown * uRunoff * 0.10 * (0.4 + 0.6 * aSeed);
      p.y -= uDescend * 0.08;
    } else if (wm > 2.5 && wm < 3.5) {
      /* snow: slow drifting crystal fall with lateral sway */
      float ss = fract(aParam.x + uTime * speed * 0.19);
      float ca = (ss - 0.5) * 3.4;
      float fa = 1.45 - ss * 1.26;
      float sway = sin(uTime * 0.46 + aSeed * 23.0 + ss * 7.0) * 0.20;
      p = vec3(wind.x * ca + perp.x * (across * 0.80 + sway),
               fa + 0.05 * sin(uTime * 0.8 + aSeed * 29.0) + uSuspend * 0.04,
               wind.y * ca + perp.y * (across * 0.80 + sway));
    } else if (wm > 3.5 && wm < 4.5) {
      /* strong wind: tight directional stream along the wind vector */
      float ws = fract(aParam.x + uTime * speed * 1.35);
      float ca = (ws - 0.5) * 4.4;
      float band = across * 0.46 + sin(ws * 9.4 + aSeed * 5.0) * 0.06;
      float lift = 0.38 + aElev * 0.62 + 0.05 * sin(ws * 12.5 + aSeed * 13.0);
      p = vec3(wind.x * ca + perp.x * band,
               lift,
               wind.y * ca + perp.y * band);
    } else {
      /* fog: low ground-hugging diffuse layer with soft volume noise */
      float fs = fract(aParam.x + uTime * speed * 0.22);
      float ca = (fs - 0.5) * 3.6;
      float spread = across * 0.95;
      p = vec3(wind.x * ca + perp.x * spread,
               0.09 + aElev * 0.20 + 0.045 * sin(uTime * 0.3 + aSeed * 17.0),
               wind.y * ca + perp.y * spread);
      p += fieldNoise(p * 1.1 + vec3(0.0, uTime * 0.05, 0.0)) * 0.11;
    }
  }

  p = displaceParticle(p, isContour);

  /* ------------------------------------------------ open / transition rise */
  float rise = smoothstep(0.0, 1.0, clamp(uIntro, 0.0, 1.0));
  p.y = mix(0.03 + p.y * 0.16, p.y, rise);

  /* ----------------------------------------- earth -> terrain (V8.0bc) -- */
  float earthForm = 0.0;
  float earthAssemble = 0.0;
  float earthFacing = 1.0;
  float arcLight = 0.0;
  float regionPulse = 0.0;
  bool arc = gl_VertexID % 6 == 0;
  float earthToRegion = 0.0;
  float regionToTerrain = 1.0;
  if (uEarthProgress < 0.9999 || uEarthMode != 0) {
    float t = clamp(uEarthProgress, 0.0, 1.0);
    if (uEarthMode == 2) {
      /* V8.0bc.1 direct scene blend: uStage 0 EARTH · 1 REGION · 2 TERRAIN. */
      earthAssemble = 1.0;
      float stage = clamp(uStage, 0.0, 2.0);
      earthToRegion = smoothstep(0.0, 1.0, stage);
      regionToTerrain = smoothstep(1.0, 2.0, stage);
      earthForm = regionToTerrain;
    } else if (uEarthMode == 1) {
      earthAssemble = 1.0;
      earthForm = smoothstep(0.0, 1.0, t);
    } else {
      /* V8.0bc intro timing: 0.22–0.49 readable globe hold. */
      earthAssemble = smoothstep(0.0, 0.22, t);
      earthForm = smoothstep(0.49, 0.985, t);
      earthToRegion = 0.0;
      regionToTerrain = 0.0;
    }
    float cy = cos(uEarthYaw);
    float sy = sin(uEarthYaw);
    vec3 origin = aEarth;
    if (arc) origin = currentArc(float(gl_VertexID / 6), arcLight);
    vec3 e = vec3(origin.x * cy + origin.z * sy, origin.y, -origin.x * sy + origin.z * cy);
    float cx = cos(uEarthTilt);
    float sx = sin(uEarthTilt);
    e = vec3(e.x, e.y * cx - e.z * sx, e.y * sx + e.z * cx);
    vec3 scatter = e * (uEarthRadius * (1.0 + 0.16 * (1.0 - earthAssemble)))
                 + fieldNoise(aEarth * 8.0 + vec3(aSeed * 3.1)) * 0.22 * (1.0 - earthAssemble);
    vec3 earthPos = mix(scatter, e * uEarthRadius, earthAssemble);
    if (uEarthMode != 0 && uEarthProgress < 1.0) {
      earthPos = displaceParticle(earthPos, 0.0);
    }
    if (uEarthMode == 2) {
      /* Regional particle target in local space, with the same semantic
         deconstruct gesture as the terrain (open palm / long press). */
      vec3 rp = aRegion;
      if (uDeconstruct > 0.0005) {
        vec3 rOut = normalize(vec3(rp.x, rp.y + 0.30, rp.z) + vec3(0.0001));
        rp += rOut * uDeconstruct * (0.28 + 0.62 * aSeed);
        rp.y += uDeconstruct * (0.06 + 0.20 * aSeed);
        rp += fieldNoise(rp * 1.2 + vec3(0.0, uTime * 0.20, 0.0)) * uDeconstruct * 0.16;
      }
      // A bounded travelling wave follows the tangent of a curved phase field.
      // Only interior points participate. No displacement of outline or markers.
      if (aRegionKind > 0.5 && aRegionKind < 1.5) {
        float bend = 2.6*aRegion.x + 0.35*sin(uTime*0.31);
        float stream = 8.0*aRegion.z + 2.3*sin(bend) + 2.0*aRegion.y;
        float phaseR = stream - 1.12*uTime;
        vec2 tangent = normalize(vec2(8.0, -5.98*cos(bend)));
        regionPulse = pow(0.5+0.5*cos(phaseR), 5.0);
        rp.xz += tangent * (0.022*sin(phaseR) + 0.009*sin(2.0*phaseR));
        rp.y += 0.019*sin(phaseR) + 0.012*regionPulse;
      }
      vec3 e2r = mix(earthPos, rp, earthToRegion);
      e2r += (e + vec3(0.0, 0.25, 0.0)) * sin(earthToRegion * 3.14159265) * (0.26 + 0.32 * aSeed);
      p = mix(e2r, p, regionToTerrain);
      p += (vec3(aRegion.x, 0.25 + aRegion.y, aRegion.z)) * sin(regionToTerrain * 3.14159265) * (0.18 + 0.26 * aSeed);
    } else {
      float openArc = sin(earthForm * 3.14159265);
      p = mix(earthPos, p, earthForm) + e * openArc * (0.45 + 0.40 * aSeed);
    }
    /* Front/back separation: the back hemisphere is nearly extinguished so
       the globe reads as a solid body instead of an additive centre blob. */
    earthFacing = dot(normalize(e), normalize(cameraPosition - e * uEarthRadius + vec3(0.0001)));
  }

  /* --------------------------------------------- cover exit push (V8.2.2) */
  if (uExit > 0.0001) {
    float ex = clamp(uExit, 0.0, 1.0);
    vec3 exitDir = normalize(p + vec3(0.0, 0.35, 0.0001));
    p += exitDir * ex * ex * (1.10 + 1.90 * aSeed);
    p += fieldNoise(p * 1.2 + vec3(0.0, aSeed * 5.0, uTime * 0.15)) * ex * 0.65;
    p.y += ex * ex * 0.35;
  }

  /* V1.2 — display-only part decomposition. uPartMode selects the current
     field: 0 EARTH, 1 REGION, 2 TERRAIN. */
  float part = 2.0;
  vec3 partExp = vec3(0.0);
  if (uPartMode < 0.5) {
    /* The existing Earth pass draws weather arcs from every sixth vertex.
       Keep those authored arcs as their own abstract-flow layer instead of
       folding them into a land or ocean class. */
    bool earthArc = gl_VertexID % 6 == 0;
    part = earthArc ? 3.0 : ((aEarthCoast > 0.5) ? 2.0 : ((aEarthLand < 0.5) ? 0.0 : 1.0));
    if (part < 0.5) partExp = vec3(0.0, -0.26, 0.0);
    else if (part < 1.5) partExp = vec3(0.0, 0.08, 0.0);
    else if (part < 2.5) partExp = vec3(0.0, 0.36, 0.0);
    else partExp = vec3(0.0, 1.02, 0.0);
  } else if (uPartMode < 1.5) {
    part = floor(aRegionKind + 0.5);
    if (part < 0.5) partExp = vec3(0.0, -0.30, 0.0);
    else if (part < 1.5) partExp = vec3(0.0, -0.10, 0.0);
    else if (part < 2.5) partExp = vec3(0.0, 0.14, 0.0);
    else partExp = vec3(0.0, 0.42, 0.0);
  } else {
    part = isContour > 0.5 ? 0.0 : (isFlow > 0.5 ? 1.0 : (aElev < 0.42 ? 2.0 : 3.0));
    if (part < 0.5) partExp = vec3(0.0, 0.34, 0.0);
    else if (part < 1.5) partExp = vec3(0.0, 0.70, 0.0);
    else if (part < 2.5) partExp = vec3(0.0, -0.12, 0.0);
    else partExp = vec3(0.0, 0.46, 0.0);
  }
  p += partExp * clamp(uExplode, 0.0, 1.0);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = max(0.0, -mv.z);
  gl_Position = projectionMatrix * mv;

  /* --------------------------------------------------------- culling ---- */
  float keepRoll = fract(aSeed * 43.17 + 0.37);
  float keep = 1.0 - smoothstep(uDensity - 0.04, uDensity + 0.04, keepRoll);
  /* contour particles are never density-culled: the outline is fixed */
  keep = mix(keep, 1.0, isContour);
  float sNow = fract(aParam.x + uTime * uFlowSpeed * (0.6 + 0.8 * aSeed));
  float flowFade = smoothstep(0.0, 0.12, sNow) * (1.0 - smoothstep(0.88, 1.0, sNow));
  keep *= mix(1.0, flowFade, isFlow);
  /* Weather strength controls how much of the weather band is present:
     cloud cover, rainfall, snowfall, gust strength or fog density. */
  keep *= mix(1.0, 0.35 + 0.65 * uWeatherIntensity, isFlow);
  /* V8.1.1: the dedicated weather layer replaces the legacy flow ribbons.
     Hide them entirely instead of letting them fall through to the fog
     branch (wm = -2), which would paint an oversized ground haze. */
  keep *= mix(1.0, step(0.5, uLegacyWeather), isFlow);

  /* ------------------------------------------------------------ size ---- */
  float sizeVar = mix(0.72 + 0.42 * aSeed, 0.92 + 0.10 * aSeed, isContour);
  float size = uSize * aSize * sizeVar;
  size *= 1.0 + 0.06 * isContour * uOutline + 0.04 * isBody * aElev;
  size *= 1.0 - 0.15 * uDeconstruct;
  size *= 1.0 + 0.18 * uSuspend * isBody * step(0.62, aElev);
  float wSize = 1.0;
  if (wm > -0.5 && wm < 0.5) wSize = 1.0;
  else if (wm > 0.5 && wm < 1.5) wSize = 1.58;
  else if (wm > 1.5 && wm < 2.5) wSize = 1.02;
  else if (wm > 2.5 && wm < 3.5) wSize = 1.34;
  else if (wm > 3.5 && wm < 4.5) wSize = 0.90;
  else wSize = 1.52;
  size *= mix(1.0, wSize, isFlow);
  gl_PointSize = clamp(size * uPixelRatio * (18.0 / max(2.0, depth)), 0.0, 10.0);
  /* Rain needs enough sprite area for the slanted line drawn in the
     fragment stage; clouds/snow/fog benefit from a larger soft sprite. */
  if (isFlow > 0.5) {
    float minFlowPx = 0.0;
    if (wm > 0.5 && wm < 1.5) minFlowPx = 7.0;
    else if (wm > 1.5 && wm < 2.5) minFlowPx = 9.0;
    else if (wm > 2.5 && wm < 3.5) minFlowPx = 5.0;
    else if (wm > 4.5) minFlowPx = 7.0;
    gl_PointSize = clamp(max(gl_PointSize, minFlowPx * uPixelRatio), 0.0, 18.0);
  }

  /* ----------------------------------------------------------- alpha ---- */
  float depthFade = mix(0.70, 1.0, 1.0 - smoothstep(7.5, 16.0, depth));
  float alphaVar = mix(0.44 + 0.44 * aSeed, 0.58 + 0.28 * aSeed, isContour);
  float alpha = uOpacity * keep * depthFade * alphaVar;
  alpha *= mix(1.0, 1.08, isContour * uOutline);
  alpha *= mix(0.84, 1.0, aShade);
  alpha *= mix(1.0, 0.60, isBody * uDiffuse);
  alpha *= mix(1.0, 0.45 + 0.45 * uWake, isFlow);
  float wAlpha = 1.0;
  if (wm > -0.5 && wm < 0.5) wAlpha = 1.0;
  else if (wm > 0.5 && wm < 1.5) wAlpha = 1.02;
  else if (wm > 1.5 && wm < 2.5) wAlpha = 1.12;
  else if (wm > 2.5 && wm < 3.5) wAlpha = 1.18;
  else if (wm > 3.5 && wm < 4.5) wAlpha = 0.96;
  else wAlpha = 0.78;
  alpha *= mix(1.0, wAlpha, isFlow);
  alpha *= mix(1.0, 0.65 + 0.50 * uWeatherIntensity, isFlow);
  alpha *= mix(0.35, 1.0, rise);

  /* ----------------------------------------------------------- colour --- */
  float shade = mix(0.80, 0.96, aShade);
  shade = mix(0.92, shade, uContrast);
  float tone = clamp(0.44 + 0.34 * aElev + 0.22 * aShade, 0.0, 1.0);
  /* contour lines keep a readable tone floor even in shaded basins */
  tone = mix(tone, max(tone, 0.50 + 0.28 * aElev), isContour);
  vec3 base = mix(uColorEdge, uColorCore, tone);
  /* contour lines use the same elevation-tone ramp as the body: no single
     over-bright outer ring, the internal relief carries the structure */
  base *= 1.0 + 0.06 * isContour;
  base = mix(base, uColorMist, isFlow * 0.55);
  if (wm > 1.5 && wm < 2.5) base = mix(base, uColorCore, isFlow * 0.30);
  if (wm > 2.5 && wm < 3.5) base = mix(base, uColorCore, isFlow * 0.34);
  if (wm > 4.5) base = mix(base, uColorMist, isFlow * 0.20);
  float crest = smoothstep(0.62, 0.94, aElev);
  base += uColorCore * crest * 0.05 * isBody;

  vec3 col = base * shade * uBrightness;
  /* ridge rolloff: high particles lose a little brightness so additive
     overlap at ridge crests does not wash the structure out */
  col *= 1.0 - 0.10 * smoothstep(0.72, 1.0, aElev) * (1.0 - isFlow);

  /* snow: sparse crystal glints on high ground */
  float glint = pow(max(0.0, sin(uTime * 1.7 + aSeed * 97.0 + aElev * 41.0)), 18.0);
  col += uColorCore * glint * uCrystal * 0.28 * (0.35 + 0.65 * step(0.5, aElev));

  /* sparse theme accent — never a general wash */
  float accentRoll = fract(aSeed * 71.13 + 0.11);
  float accentMask = step(0.985, accentRoll) * uAccent;
  col = mix(col, uColorAccent, accentMask * 0.72);

  // Use baked normal lighting and the existing contour arc order.
  float basin = 1.0 - smoothstep(0.12,0.68,aElev);
  float relief = smoothstep(0.28,0.94,aShade);
  // Integer cycles in arc length keep both ends of each closed isoline joined.
  float travel = 37.699112*aParam.y - 1.45*uTime + 8.0*aElev;
  float run = pow(0.5+0.5*cos(travel+0.45*sin(0.19*uTime+5.0*aElev)),12.0)
            * isContour * (0.38+0.62*basin);
  col = mix(col,uColorEdge,0.32*basin*(1.0-0.48*relief));
  /* Night keeps the cold-white crest. Day swaps that hard-coded white for the
     active edge palette so crests stay deep blue/graphite on paper, never glow. */
  vec3 crestTint = mix(vec3(0.94,0.97,1.0), uColorEdge, uDayMode);
  col = mix(col,crestTint,crest*relief*0.39);
  col = mix(col,uColorAccent,run*0.67) + uColorCore*(0.09*run);
  alpha *= 1.04 + isContour*(0.14*relief+0.26*run+0.08*crest);
  col = min(col, vec3(1.08));
  col *= mix(1.0, 0.92, smoothstep(8.0, 14.0, depth));

  if (uEarthProgress < 0.9999 || uEarthMode != 0) {
    float land = aEarthLand;
    float coast = aEarthCoast;
    float terrSize = gl_PointSize;
    float terrAlpha = alpha;
    vec3 terrCol = col;
    float depthFadeE = mix(0.62, 1.0, 1.0 - smoothstep(9.0, 22.0, depth));
    /* Suppress only the back centre; the limb (|facing| ≈ 0) stays readable
       so the sphere has a complete, delicate silhouette. */
    float earthFace = smoothstep(-0.32, 0.16, earthFacing);
    float face = mix(0.10, 1.0, earthFace);
    float earthSize = uSize * mix(EARTH_SIZE_OCEAN, EARTH_SIZE_LAND, land) * (0.72 + 0.42 * aSeed);
    // Raise midtone coverage on the neutral shell; keep high-density land legible.
    float midShell = 1.0 - abs(2.0 * land - 1.0);
    earthSize *= (1.05 + 0.17 * midShell) * (1.0 + 0.08 * (1.0 - earthAssemble));
    earthSize *= 1.0 + coast * 0.07;
    float sizeE = clamp(earthSize * uPixelRatio * (18.0 / max(2.0, depth)), 0.0, EARTH_SIZE_CAP);
    /* Limb/rim light: strongest at the silhouette, absent at the disc centre,
       giving the sphere depth without a bloom pass. */
    float rim = pow(1.0 - clamp(abs(earthFacing), 0.0, 1.0), 2.4);
    float earthAlpha = mix(EARTH_ALPHA_OCEAN, EARTH_ALPHA_LAND, land) * depthFadeE
      * mix(0.30, 1.0, earthAssemble) * face * (1.0 + rim * 0.16);
    earthAlpha = clamp(earthAlpha, 0.0, EARTH_ALPHA_CAP);
    vec3 earthCol = mix(uColorEdge * 0.86, uColorCore, 0.24 + 0.72 * land);
    earthCol *= mix(EARTH_GAIN_OCEAN, EARTH_GAIN_LAND, land) * (0.90 + 0.12 * aSeed);
    earthCol *= mix(0.88, 1.0, earthFace);
    // Increase sea/land separation while keeping the neutral public shell unchanged.
    earthCol *= 1.0 + (land - 0.52) * 0.14;
    earthCol += mix(uColorEdge, uColorCore, 0.55) * rim * (0.20 + 0.16 * land);
    earthAlpha = min(EARTH_ALPHA_CAP, earthAlpha*(1.48-0.16*land+0.48*midShell+0.30*rim+0.14*coast));
    vec3 rimTint = mix(vec3(0.94,0.97,1.0), uColorEdge, uDayMode);
    earthCol = mix(earthCol, rimTint, rim*0.40);
    /* Coastline layer: a restrained bright seam on the land/ocean boundary. */
    vec3 coastTint = mix(vec3(0.94,0.97,1.0), uColorEdge, uDayMode);
    earthCol = mix(earthCol, coastTint, coast * 0.24);
    if (arc) {
      earthCol = mix(uColorEdge,uColorAccent,0.42+0.55*arcLight);
      earthAlpha = arcLight*earthFace*earthAssemble*(0.78+0.18*uWake);
      sizeE = min(EARTH_SIZE_CAP, uSize*uPixelRatio*15.0/max(2.0,depth));
    }
    earthCol = min(earthCol, vec3(1.12));

    if (uEarthMode == 2) {
      /* REGION look: particle-drawn boundary, cool-white interior relief and
         a dim wide halo for depth. No texture, no grid, no bloom. */
      float rKind = aRegionKind;
      float rMarker = step(2.5, rKind);
      float rBoundary = step(1.5, rKind) * (1.0 - rMarker);
      float rHalo = 1.0 - step(0.5, rKind);
      float rInterior = 1.0 - rHalo - rBoundary - rMarker;
      float rDepthFade = mix(0.64, 1.0, 1.0 - smoothstep(7.5, 16.0, depth));
      float rSizeBase = mix(0.80, 1.0, rInterior + rMarker);
      rSizeBase = mix(rSizeBase, 1.20, rBoundary);
      rSizeBase = mix(rSizeBase, 0.58, rHalo);
      float rSize = clamp(uSize * rSizeBase * (0.78 + 0.36 * aSeed) * uPixelRatio * (18.0 / max(2.0, depth)), 0.0, 8.5);
      float rAlpha = mix(mix(0.22, 0.48, rInterior), 0.80, rBoundary);
      rAlpha = mix(rAlpha, 0.11, rHalo);
      rAlpha = mix(rAlpha, 0.86, rMarker);
      rAlpha = rAlpha * rDepthFade * (0.86 + 0.20 * aSeed) * uOpacity;
      rAlpha = clamp(rAlpha, 0.0, 0.86);
      vec3 rCol = mix(uColorEdge * 0.86, uColorCore, 0.36 + 0.20 * aSeed);
      rCol = mix(rCol, uColorCore * 1.02, rBoundary);
      rCol = mix(rCol, uColorEdge * 0.62, rHalo);
      rCol = mix(rCol, uColorAccent * 0.94, rMarker);
      rCol *= mix(0.84, 1.0, smoothstep(6.0, 13.0, depth));
      rCol = mix(rCol, uColorAccent, 0.44*regionPulse);
      rAlpha *= 1.0 + 0.34*regionPulse;
      rCol = min(rCol, vec3(1.06));

      gl_PointSize = mix(mix(sizeE, rSize, earthToRegion), terrSize, regionToTerrain);
      alpha = mix(mix(earthAlpha, rAlpha, earthToRegion), terrAlpha, regionToTerrain);
      col = mix(mix(earthCol, rCol, earthToRegion), terrCol, regionToTerrain);
    } else {
      gl_PointSize = mix(sizeE, terrSize, earthForm);
      alpha = mix(earthAlpha, terrAlpha, earthForm);
      col = mix(earthCol, terrCol, earthForm);
    }
  }

  /* Selected construction part → signal lime. Isolate dims context, not the
     actual geometry or the existing weather/contour behaviour. */
  float decomFocus = (uPartFocus > -0.5) ? 1.0 - step(0.5, abs(part - uPartFocus)) : 0.0;
  float decomOther = (uPartFocus > -0.5) ? 1.0 - decomFocus : 0.0;
  col = mix(col, uColorAccent, decomFocus * 0.94);
  col *= mix(1.0, 0.26, uPartIsolate * decomOther);
  alpha *= mix(1.0, 0.075, uPartIsolate * decomOther);

  vColor = col;
  vAlpha = clamp(alpha, 0.0, 0.92) * (1.0 - smoothstep(0.04, 0.90, uExit));
  vDepth = depth;
  vWeather = wm;
  vSeed = aSeed;
  vSlant = wind.x * 0.85;
}
`;

export const TERRAIN_FRAG = `
precision highp float;

varying vec3 vColor;
varying float vAlpha;
varying float vDepth;
varying float vWeather;
varying float vSeed;
varying float vSlant;

void main() {
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  float soft;
  float core;
  float a;

  /* V8.0bc.2 weather sprites. Rain is a thin slanted streak, not a dot;
     cloud/fog sprites are wider and softer; snow keeps a tiny bright core. */
  if (vWeather > 1.5 && vWeather < 2.5) {
    vec2 qs = q;
    qs.x += q.y * vSlant * 1.35;
    float lineD = abs(qs.x) / 0.075 + abs(q.y) / 0.50;
    if (lineD > 1.0) discard;
    float streak = pow(max(0.0, 1.0 - lineD), 1.4);
    a = streak * vAlpha * 1.18;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * (0.92 + 0.18 * streak), a);
    return;
  }
  if (d > 1.0) discard;
  soft = pow(max(0.0, 1.0 - d), 2.4);
  core = smoothstep(0.50, 0.0, d) * 0.32;
  if (vWeather > 0.5 && vWeather < 1.5) {
    soft = pow(max(0.0, 1.0 - d), 1.6) * 0.72;
    core *= 0.40;
  } else if (vWeather > 4.5) {
    soft = pow(max(0.0, 1.0 - d), 1.7) * 0.78;
    core *= 0.34;
  } else if (vWeather > 2.5 && vWeather < 3.5) {
    core = smoothstep(0.42, 0.0, d) * 0.52;
  }
  a = (soft + core) * vAlpha;
  if (a < 0.003) discard;

  gl_FragColor = vec4(vColor * (0.90 + 0.22 * core), a);
}
`;
