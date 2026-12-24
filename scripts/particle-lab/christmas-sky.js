/* v=9000 — AURORA NOËL, batch 2. Dependency-free polar-night sky.
   One low-DPR WebGL1 pass: three fbm mountain ridges with air perspective,
   a quiet Milky Way, three star magnitudes with independent twinkle, three
   ribbon-like aurora curtains (folded rays, green→cyan→violet, breathing
   coverage, dimmed behind the crown star) and sparse meteors. The host
   engine's single rAF calls render(dt); there is no second loop. CSS on the
   layer remains the no-WebGL fallback. No textures or external assets. */

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform float uTime;
uniform float uAspect;
uniform float uNight;
uniform float uTheme;

float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return s;
}
float ridge1(float x, float seed){
  float s = 0.0, a = 0.55;
  for (int i = 0; i < 4; i++) { s += a * noise(vec2(x, seed * 2.7 + float(i) * 4.13)); a *= 0.5; x *= 2.07; }
  return s;
}

/* Star layers: four sub-pixel classes, each with its own magnitude, colour
   temperature and two incommensurate twinkle frequencies (never global). */
vec3 starLayer(vec2 q, float threshold, float seed, float bright){
  vec2 id = floor(q), f = fract(q) - 0.5;
  float h = hash21(id + seed);
  vec2 off = (vec2(hash21(id + seed + 3.1), hash21(id + seed + 11.7)) - 0.5) * 0.60;
  float d = length(f - off);
  float mag = hash21(id + seed + 23.4);
  float rad = mix(0.045, 0.095, mag * mag);
  float core = 1.0 - smoothstep(rad * 0.25, rad, d);
  float tw = 0.64 + 0.36 * sin(uTime * (0.24 + mag * 2.3) + h * 49.0)
                         * sin(uTime * (0.09 + mag * 0.41) + mag * 17.0 + 1.3);
  vec3 tint = mix(vec3(0.66, 0.81, 1.0), vec3(1.0, 0.86, 0.68), step(0.86, mag));
  return tint * core * step(threshold, h) * mix(0.32, 1.0, mag) * tw * bright;
}

/* One continuous aurora curtain. xw is domain-warped by a slow noise so the
   vertical rays fold and drift; the curtain's lower hem wanders with three
   incommensurate waves. The body falls away upward with a soft exponential
   tail, so edges stay transparent and never become a hard band. */
float curtain(vec2 uv, float base, float seed, float tilt, float height, float rayFreq, float strength){
  float ax = uv.x * uAspect;
  float wave = 0.034 * sin(ax * 2.1 + seed * 1.7 + uTime * 0.050)
             + 0.017 * sin(ax * 4.6 - seed + uTime * 0.033)
             + 0.050 * (noise(vec2(ax * 1.35 + seed * 2.3, uTime * 0.020 + seed)) - 0.5);
  float lower = base + tilt * (uv.x - 0.5) + wave;
  float d = uv.y - lower;
  float bend = noise(vec2(ax * 2.4 + seed * 3.1, uv.y * 3.6 + uTime * 0.021)) - 0.5;
  float xw = ax + bend * 0.11 + 0.020 * sin(uv.y * 24.0 + ax * 3.2 + seed * 2.0 + uTime * 0.055);
  float ray1 = noise(vec2(xw * rayFreq + seed * 4.7, uv.y * 1.4 - uTime * 0.026));
  float ray2 = noise(vec2(xw * rayFreq * 2.65 + 7.3, -uTime * 0.031 + seed * 1.9));
  float rays = 0.18 + 0.82 * smoothstep(0.20, 0.84, ray1 * 0.72 + ray2 * 0.28);
  float body = smoothstep(-0.012, 0.022, d) * exp(-max(d, 0.0) / height);
  float topFade = 1.0 - smoothstep(0.985, 1.0, uv.y);
  float cover = smoothstep(0.30, 0.70, noise(vec2(ax * 0.62 + seed * 5.1 + uTime * 0.011, seed + uTime * 0.016)));
  float slowBreath = 0.70 + 0.20 * sin(uTime * 0.046 + seed) + 0.10 * sin(uTime * 0.019 + seed * 2.7);
  return body * rays * cover * topFade * slowBreath * strength;
}

/* Rare, unhurried meteors. A 10.5 s slot has ~48% chance to carry one; the
   start time, duration, brightness and path differ per slot. */
float meteor(vec2 uv){
  float slot = floor(uTime / 10.5);
  float active = step(0.52, hash21(vec2(slot, 7.3)));
  float t = fract(uTime / 10.5) * 10.5;
  float start = 0.7 + 5.2 * hash21(vec2(slot, 3.1));
  float life = 0.62 + 0.42 * hash21(vec2(slot, 9.7));
  float m = (t - start) / life;
  if (m < 0.0 || m > 1.0 || active < 0.5) return 0.0;
  vec2 sp = vec2(uAspect * (0.10 + 0.52 * hash21(vec2(slot, 4.4))), 0.87 + 0.085 * hash21(vec2(slot, 6.6)));
  float ang = -0.50 - 0.28 * hash21(vec2(slot, 12.9));
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 head = sp + dir * 0.165 * m;
  vec2 q = uv - head;
  float along = dot(q, dir);
  float perp = abs(q.x * dir.y - q.y * dir.x);
  float len = 0.095 + 0.045 * hash21(vec2(slot, 2.4));
  float grad = smoothstep(-len, 0.0, along);
  float behind = 1.0 - smoothstep(0.0, 0.0035, along);
  float width = 0.00045 + 0.00115 * (1.0 - grad) * grad * 4.0;
  float line = 1.0 - smoothstep(0.0, width + 0.0006, perp);
  return line * grad * behind * sin(m * 3.14159) * (0.7 + 0.3 * hash21(vec2(slot, 5.9)));
}

void main(){
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * uAspect, uv.y);
  float above = smoothstep(0.58, 0.78, uv.y);

  /* Deep polar-night gradient: darkest at the zenith, a colder blue-grey
     airglow at the horizon. */
  vec3 col = mix(vec3(0.014, 0.045, 0.070), vec3(0.016, 0.064, 0.108), smoothstep(0.55, 0.76, uv.y));
  col = mix(col, vec3(0.010, 0.026, 0.074), smoothstep(0.74, 1.0, uv.y));
  float glowA = (uv.y - 0.675) / 0.075;
  col += vec3(0.010, 0.030, 0.048) * exp(-glowA * glowA);

  /* Milky Way: a soft diagonal river, dust lanes cut by a second fbm. */
  float mwAxis = uv.y - (0.66 + 0.34 * (uv.x - 0.42) + 0.030 * sin(uv.x * 5.3 + 0.4));
  float mw = exp(-(mwAxis * mwAxis) / 0.0032) * smoothstep(0.62, 0.78, uv.y);
  float mwCloud = 0.42 + 0.58 * fbm(vec2(p.x * 3.3 + 2.0, uv.y * 5.1 + 1.0));
  float mwDust = smoothstep(0.44, 0.66, fbm(vec2(p.x * 7.5 + 9.0, uv.y * 10.3 + 3.0)));
  col += vec3(0.115, 0.155, 0.245) * mw * mwCloud * (0.085 - 0.050 * mwDust);

  /* Stars — sparse blue-white giants, medium field, tiny dust, and a faint
     Milky Way over-density. All fade out into the horizon haze. */
  col += starLayer(vec2(p.x * 27.0, uv.y * 38.0), 0.930, 1.3, 1.15) * above;
  col += starLayer(vec2(p.x * 71.0, uv.y * 104.0), 0.895, 17.7, 0.62) * above;
  col += starLayer(vec2(p.x * 150.0, uv.y * 212.0), 0.845, 37.1, 0.30) * above;
  col += starLayer(vec2(p.x * 52.0, uv.y * 75.0), 0.80, 63.5, 0.45) * mw * mwCloud * above * 2.2;

  /* Three aurora curtains: high jade-violet giant, colder cyan mid, low
     green hem. The centre is held back behind the crown star. */
  float crown = (uv.x - 0.5) / 0.115;
  float centre = 1.0 - 0.62 * exp(-crown * crown);
  float themeK = mix(0.46, 1.0, uTheme);
  float a1 = curtain(uv, 0.845, 1.3, 0.020, 0.165, 24.0, 1.05) * centre * themeK;
  float a2 = curtain(uv, 0.790, 4.1, -0.045, 0.115, 31.0, 1.00) * centre * themeK;
  float a3 = curtain(uv, 0.748, 7.7, 0.070, 0.062, 43.0, 1.00) * centre * themeK;
  vec3 jade = vec3(0.105, 0.640, 0.470);
  vec3 cyan = vec3(0.135, 0.470, 0.640);
  vec3 violet = vec3(0.255, 0.175, 0.470);
  vec3 aCol = mix(jade, cyan, smoothstep(0.78, 0.93, uv.y));
  aCol = mix(aCol, violet, smoothstep(0.925, 1.0, uv.y) * 0.72);
  col += aCol * a1 * 0.52;
  col += mix(cyan, violet, smoothstep(0.82, 0.98, uv.y) * 0.55) * a2 * 0.40;
  col += mix(jade, cyan, smoothstep(0.74, 0.86, uv.y)) * a3 * 0.34;

  /* A restrained cold glow where the rivers meet the mountain haze. */
  float glowB = (uv.y - 0.685) / 0.06;
  col += vec3(0.10, 0.17, 0.20) * exp(-glowB * glowB)
       * (0.055 + 0.035 * sin(p.x * 0.9 + 1.7));

  col += vec3(0.70, 0.83, 1.0) * meteor(uv) * 0.72;

  /* Mountains: far snow massif (hazier, brighter crest), middle range, and
     a near dark foothill. Each ridge is a different multi-octave 1D fbm. */
  float ax = p.x;
  float rA = 0.700 + 0.050 * (ridge1(ax * 0.92 + 1.3, 2.0) - 0.5) * 1.9
           + 0.011 * sin(ax * 1.1 + 0.4) + 0.006 * sin(ax * 3.7 + 1.3);
  float mA = 1.0 - smoothstep(rA - 0.004, rA + 0.007, uv.y);
  vec3 mColA = mix(vec3(0.024, 0.062, 0.090), vec3(0.052, 0.095, 0.128), smoothstep(rA - 0.045, rA, uv.y));
  col = mix(col, mColA, mA * 0.94);
  float crestA = (1.0 - smoothstep(rA - 0.030, rA - 0.004, uv.y)) * mA;
  col += vec3(0.105, 0.160, 0.200) * crestA * 0.52;

  float rB = 0.669 + 0.034 * (ridge1(ax * 1.65 + 5.2, 5.0) - 0.5) * 1.9
           + 0.008 * sin(ax * 2.7 + 1.1);
  float mB = 1.0 - smoothstep(rB - 0.004, rB + 0.005, uv.y);
  col = mix(col, mix(vec3(0.014, 0.040, 0.064), vec3(0.030, 0.060, 0.086), smoothstep(rB - 0.030, rB, uv.y)), mB * 0.96);
  float crestB = (1.0 - smoothstep(rB - 0.018, rB - 0.003, uv.y)) * mB;
  col += vec3(0.075, 0.118, 0.150) * crestB * 0.48;

  float rC = 0.650 + 0.016 * (ridge1(ax * 3.3 + 9.1, 9.0) - 0.5) * 1.9
           + 0.004 * sin(ax * 5.2 + 0.6);
  float mC = 1.0 - smoothstep(rC - 0.004, rC + 0.004, uv.y);
  col = mix(col, vec3(0.011, 0.031, 0.050), mC);
  float crestC = (1.0 - smoothstep(rC - 0.010, rC - 0.002, uv.y)) * mC;
  col += vec3(0.045, 0.075, 0.100) * crestC * 0.40;

  /* Low band of airglow / distant snow haze ties the 3D snowfield horizon
     into the painted sky. */
  float haze = (uv.y - 0.635) / 0.028;
  col += vec3(0.040, 0.078, 0.100) * exp(-haze * haze) * 0.65;
  float cabinGlowY = (uv.y - 0.650) / 0.012;
  float cabinGlowX = (uv.x - 0.70) / 0.15;
  col += vec3(0.30, 0.19, 0.085) * exp(-cabinGlowY * cabinGlowY)
       * exp(-cabinGlowX * cabinGlowX) * 0.055;

  /* Faint valley mist drifting across the lowest ridge; gives the woods
     something to recede into and keeps the dark areas structured. */
  float mistY = (uv.y - 0.665) / 0.030;
  float mist = exp(-mistY * mistY) * (0.5 + 0.5 * fbm(vec2(p.x * 2.2 + uTime * 0.012, 4.2)));
  col = mix(col, vec3(0.045, 0.089, 0.118), mist * 0.22);

  col *= uNight;
  float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) * (1.4 / 255.0);
  gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
}
`;

function compile(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog() || 'shader compile failed';
    gl.deleteShader(sh);
    throw new Error(msg);
  }
  return sh;
}

function markSkyFallback(canvas, hidden) {
  if (!canvas) return;
  try {
    const host = canvas.parentElement;
    if (host) host.setAttribute('data-christmas-sky-fallback', '1');
    canvas.style.visibility = hidden ? 'hidden' : '';
  } catch (err) { /* best effort */ }
}

export function createChristmasSky(canvas) {
  if (!canvas) return { render() {}, reset() {}, setStory() {}, setBudget() {}, dispose() {} };
  let gl = null;
  let program = null;
  let buffer = null;
  let time = 0;
  let aspect = 1;
  let night = 1;
  let theme = 1;
  let reduced = false;
  let locTime = null;
  let locAspect = null;
  let locNight = null;
  let locTheme = null;
  let lost = false;
  let disposed = false;
  let failed = false;
  let frames = 0;
  let renderScale = 1;
  const host = canvas.parentElement;
  try {
    if (host) host.removeAttribute('data-christmas-sky-fallback');
    canvas.style.visibility = '';
  } catch (err) { /* best effort */ }

  function fail(reason, err) {
    if (disposed || failed) return;
    failed = true;
    lost = true;
    markSkyFallback(canvas, true);
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[particle-lab] Christmas sky dark fallback:', reason, err && err.message ? err.message : (err || ''));
    }
  }

  try {
    gl = canvas.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false,
      preserveDrawingBuffer: false, powerPreference: 'low-power'
    });
    if (!gl) {
      fail('no-webgl');
      return { render() {}, reset() {}, setStory() {}, setBudget() {}, dispose() {} };
    }
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'program link failed');
    }
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(program);
    locTime = gl.getUniformLocation(program, 'uTime');
    locAspect = gl.getUniformLocation(program, 'uAspect');
    locNight = gl.getUniformLocation(program, 'uNight');
    locTheme = gl.getUniformLocation(program, 'uTheme');
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      fail('context-lost');
    }, false);
  } catch (err) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[particle-lab] Christmas sky GLSL fallback:', err && err.message ? err.message : err);
    try { gl && gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) {}
    gl = null;
    program = null;
    buffer = null;
    fail('shader-init', err);
    return { render() {}, reset() {}, setStory() {}, setBudget() {}, dispose() {} };
  }

  /* Shared story clock: the page passes its single timeline here. */
  function setStory(n, t, still) {
    night = Math.min(1, Math.max(0.18, Number.isFinite(Number(n)) ? Number(n) : 1));
    theme = Math.min(1, Math.max(0, Number.isFinite(Number(t)) ? Number(t) : 1));
    reduced = !!still;
  }

  /* Under sustained low frame rate the slow polar sky is the first thing to
     trade: 0.68× internal resolution still reads as an aurora, while its
     full-screen fragment cost falls by more than half. Page cadence also
     drops; the sky animates with accumulated dt so no choreography is lost. */
  function setBudget(stressed) {
  const next = stressed ? 0.55 : 1;
    if (next !== renderScale) renderScale = next;
  }

  function render(dt) {
    if (disposed || failed || !gl) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (lost || gl.isContextLost()) {
      fail('context-lost');
      return;
    }
    const numericDt = Number(dt);
    if (!Number.isFinite(numericDt)) {
      fail('non-finite-dt');
      return;
    }
    const cw = Number(canvas.clientWidth);
    const ch = Number(canvas.clientHeight);
    if (!Number.isFinite(cw) || !Number.isFinite(ch) || cw <= 0 || ch <= 0) return;
    const step = reduced ? 0 : Math.min(Math.max(numericDt, 0), 0.05);
    const nextTime = (time + step) % 3600;
    if (!Number.isFinite(nextTime)) {
      fail('non-finite-time');
      return;
    }
    /* The sky stays at the device's CSS resolution: a full-screen fragment
       pass has no business doubling its cost for invisible stars. */
    const dpr = renderScale;
    const w = Math.min(8192, Math.max(1, Math.round(cw * dpr)));
    const h = Math.min(8192, Math.max(1, Math.round(ch * dpr)));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    const nextAspect = w / h;
    if (!Number.isFinite(nextAspect) || nextAspect <= 0) {
      fail('non-finite-aspect');
      return;
    }
    if (locTime === null || locAspect === null) {
      fail('missing-uniform');
      return;
    }
    time = nextTime;
    aspect = nextAspect;
    gl.uniform1f(locAspect, aspect);
    gl.uniform1f(locTime, time);
    gl.uniform1f(locNight, night);
    gl.uniform1f(locTheme, theme);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    frames += 1;
    if (frames <= 2) {
      const glError = gl.getError();
      if (glError !== gl.NO_ERROR) fail('webgl-error-' + String(glError));
    }
  }

  function reset() {
    if (disposed || failed || !gl) return;
    time = 0;
    aspect = 1;
    frames = 0;
    try {
      if (host) host.removeAttribute('data-christmas-sky-fallback');
      canvas.style.visibility = '';
      gl.viewport(0, 0, Math.max(1, canvas.width), Math.max(1, canvas.height));
      gl.clearColor(0.0196, 0.0314, 0.0275, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } catch (err) {
      fail('reset', err);
    }
  }

  function dispose() {
    disposed = true;
    if (!gl) return;
    try {
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch (err) { /* best effort */ }
    gl = null;
    program = null;
    buffer = null;
  }

  return { render, reset, setStory, setBudget, dispose };
}
