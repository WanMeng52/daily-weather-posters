/* HJ.FORM V1.2 — PAVILION FIELD shaders.
 * Six construction parts share one GPU point program. aExplode is authored in
 * model space so the exploded axonometric still reads as one drawing.
 */

export const PAVILION_VERT = /* glsl */`
precision highp float;
attribute float aPart;
attribute vec3 aExplode;
attribute float aSeed;
attribute float aSize;

uniform float uTime;
uniform float uSize;
uniform float uPixelRatio;
uniform float uOpacity;
uniform float uBrightness;
uniform float uPointScale;
uniform float uMinCssPx;
uniform float uMaxScale;
uniform float uExplode;
uniform float uPartFocus;
uniform float uPartIsolate;
uniform float uExit;
uniform vec3 uColorAccent;
uniform vec3 uColorRoof;
uniform vec3 uColorFrame;
uniform vec3 uColorWall;
uniform vec3 uColorBase;
uniform vec3 uColorCore;
uniform vec3 uColorStair;
uniform vec3 uColorSite;

varying vec3 vColor;
varying float vAlpha;

float partIs(float id) {
  return 1.0 - step(0.5, abs(aPart - id));
}

vec3 partColor() {
  vec3 c = uColorSite;
  c = mix(c, uColorRoof, partIs(0.0));
  c = mix(c, uColorFrame, partIs(1.0));
  c = mix(c, uColorWall, partIs(2.0));
  c = mix(c, uColorBase, partIs(3.0));
  c = mix(c, uColorCore, partIs(4.0));
  c = mix(c, uColorStair, partIs(5.0));
  return c;
}

void main() {
  float site = step(5.5, aPart);
  float focus = (uPartFocus > -0.5) ? (1.0 - step(0.5, abs(aPart - uPartFocus))) * (1.0 - site) : 0.0;
  float e = clamp(uExplode, 0.0, 1.0);
  vec3 p = position + aExplode * e;

  /* Restrained internal motion: almost still when assembled, gently alive
     when separated. The silhouette never drifts by more than a few pixels. */
  float seedT = aSeed * 6.2831853;
  float breath = sin(uTime * 0.52 + seedT + aPart * 1.31);
  p += vec3(
    sin(uTime * 0.31 + seedT * 1.7) * 0.013,
    breath * 0.016,
    cos(uTime * 0.27 + seedT * 1.3) * 0.012
  ) * (0.20 + 0.80 * e) * (1.0 - site * 0.55);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float depth = max(0.8, -mv.z);
  float worldSize = uSize * aSize * (0.84 + 0.26 * fract(aSeed * 17.31));
  /* DPR-aware minimum: the original 1 physical pixel becomes half a CSS
     pixel on 2× displays. Defaults keep the original pavilion unchanged;
     the timber study opts into a 1.55 CSS px floor for a readable drawing. */
  float minPixels = max(1.0, uMinCssPx * uPixelRatio);
  float maxPixels = max(1.0, 6.2 * uMaxScale);
  gl_PointSize = clamp(
    worldSize * uPixelRatio * (7.3 / depth) * uPointScale,
    minPixels,
    maxPixels
  );

  vec3 col = partColor();
  float grain = 0.88 + 0.12 * sin(aSeed * 37.0 + uTime * 0.41);
  col *= grain * uBrightness;
  float alpha = mix(0.88, 0.30, site) * uOpacity;
  alpha *= 1.0 - 0.74 * site * smoothstep(0.0, 0.55, e);

  /* The selected part goes to signal-lime. Isolate keeps only a ghost of the
     other parts so the selected construction still has spatial context. */
  col = mix(col, uColorAccent, focus * 0.94);
  float other = (uPartFocus > -0.5) ? (1.0 - focus) : 0.0;
  col *= mix(1.0, 0.26, uPartIsolate * other);
  alpha *= mix(1.0, 0.055, uPartIsolate * other);
  alpha *= 1.0 - smoothstep(0.05, 0.92, uExit);

  vColor = col;
  vAlpha = alpha;
}
`;

export const PAVILION_FRAG = /* glsl */`
precision highp float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 4.2);
  float halo = pow(max(0.0, 1.0 - r2), 2.0);
  float alpha = vAlpha * mix(core, halo, 0.34);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(vColor * (0.92 + 0.20 * core), alpha);
}
`;
