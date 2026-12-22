/* v=8819 — local, dependency-free Christmas night sky.
   One tiny low-DPR WebGL1 pass: midnight/teal gradient, layered aurora veils,
   fine + coarse twinkling stars, warm hillside lights and mountain ridges. The host engine's own rAF
   calls render(dt), so there is no second animation loop. CSS on the layer is
   the no-WebGL fallback. */

const VERT = [
  'attribute vec2 aPos;',
  'varying vec2 vUv;',
  'void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }'
].join('\n');

const FRAG = [
  'precision mediump float;',
  'varying vec2 vUv;',
  'uniform float uTime;',
  'uniform float uAspect;',
  'float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
  '  return mix(mix(hash21(i),hash21(i+vec2(1.0,0.0)),f.x), mix(hash21(i+vec2(0.0,1.0)),hash21(i+vec2(1.0,1.0)),f.x), f.y); }',
  'void main(){',
  '  vec2 uv = vUv;',
  '  vec2 p = vec2(uv.x * uAspect, uv.y);',
  '  vec3 col = mix(vec3(0.018,0.105,0.115), vec3(0.014,0.050,0.085), smoothstep(0.0,0.46,uv.y));',
  '  col = mix(col, vec3(0.008,0.020,0.058), smoothstep(0.38,0.95,uv.y));',
  '  vec2 sp = vec2(p.x * 40.0, uv.y * 70.0);',
  '  vec2 sid = floor(sp); vec2 sf = fract(sp) - 0.5;',
  '  float sr = hash21(sid);',
  '  vec2 so = (vec2(hash21(sid + 3.1), hash21(sid + 17.7)) - 0.5) * 0.55;',
  '  float star = (1.0 - smoothstep(0.0, 0.085, length(sf - so))) * step(0.948, sr);',
  '  star *= (0.52 + 0.48 * sin(uTime * (0.35 + sr) + sr * 39.0)) * smoothstep(0.32, 0.62, uv.y);',
  '  col += vec3(0.72, 0.86, 1.0) * star * 0.78;',
  '  vec2 fp = vec2(p.x * 82.0, uv.y * 124.0);',
  '  vec2 fid = floor(fp); vec2 ff = fract(fp) - 0.5;',
  '  float fr = hash21(fid + 57.3);',
  '  vec2 fo = (vec2(hash21(fid + 9.1), hash21(fid + 27.9)) - 0.5) * 0.50;',
  '  float fine = (1.0 - smoothstep(0.0, 0.10, length(ff - fo))) * step(0.962, fr);',
  '  fine *= (0.45 + 0.55 * sin(uTime * (0.45 + fr * 0.8) + fr * 51.0)) * smoothstep(0.34, 0.68, uv.y);',
  '  col += vec3(0.60, 0.78, 1.0) * fine * 0.38;',
  '  float curtain = 0.50 + 0.50 * smoothstep(0.22, 0.82, noise(vec2(p.x * 5.2, uTime * 0.018)));',
  '  float rays = 0.35 + 0.65 * smoothstep(0.18, 0.88, noise(vec2(p.x * 11.5 + uTime * 0.021, uv.y * 1.6 - uTime * 0.026)));',
  '  float w1 = 0.57 + 0.075 * sin(p.x * 0.85 + uTime * 0.045) + 0.032 * sin(p.x * 2.3 - uTime * 0.06) + 0.035 * (noise(vec2(p.x * 1.7, uTime * 0.03)) - 0.5);',
  '  float d1 = (uv.y - w1) / 0.125;',
  '  float a1 = exp(-d1 * d1) * (0.58 + 0.42 * sin(p.x * 1.45 - uTime * 0.05 + 1.1));',
  '  float w2 = 0.69 + 0.055 * sin(p.x * 1.2 - uTime * 0.032 + 2.1) + 0.022 * sin(p.x * 3.1 + uTime * 0.05);',
  '  float d2 = (uv.y - w2) / 0.080;',
  '  float a2 = exp(-d2 * d2) * (0.55 + 0.45 * sin(p.x * 2.0 + uTime * 0.038));',
  '  col += vec3(0.06, 0.48, 0.35) * max(a1, 0.0) * curtain * rays * 0.40;',
  '  col += vec3(0.07, 0.29, 0.48) * max(a2, 0.0) * curtain * (0.65 + 0.35 * rays) * 0.23;',
  '  float w3 = 0.635 + 0.060 * sin(p.x * 1.65 + uTime * 0.07 + 4.2) + 0.026 * sin(p.x * 5.2 - uTime * 0.05);',
  '  float d3 = (uv.y - w3) / 0.045;',
  '  float a3 = exp(-d3 * d3) * (0.48 + 0.52 * sin(p.x * 4.2 + uTime * 0.08 + 1.4));',
  '  col += vec3(0.08, 0.40, 0.32) * max(a3, 0.0) * curtain * (0.55 + 0.45 * rays) * 0.16;',
  '  col += vec3(0.28, 0.12, 0.38) * max(a1 * a2, 0.0) * 0.10;',
  '  float rf = 0.190 + 0.060 * sin(p.x * 1.8 + 2.2) + 0.036 * sin(p.x * 4.9 + 0.4) + 0.022 * sin(p.x * 12.1 + 1.3);',
  '  float mf = 1.0 - smoothstep(rf - 0.004, rf + 0.006, uv.y);',
  '  col = mix(col, vec3(0.017, 0.056, 0.082), mf * 0.78);',
  '  float farCrest = (1.0 - smoothstep(rf - 0.008, rf + 0.014, uv.y)) * smoothstep(rf - 0.026, rf + 0.002, uv.y);',
  '  col += vec3(0.035, 0.075, 0.105) * farCrest * 0.32;',
  '  float r1 = 0.120 + 0.045 * sin(p.x * 1.4) + 0.028 * sin(p.x * 3.2 + 1.2) + 0.016 * sin(p.x * 7.3 + 0.3);',
  '  float m1 = 1.0 - smoothstep(r1 - 0.004, r1 + 0.005, uv.y);',
  '  col = mix(col, vec3(0.020, 0.058, 0.078), m1);',
  '  float snowline = (1.0 - smoothstep(r1 - 0.010, r1 + 0.018, uv.y)) * smoothstep(r1 - 0.030, r1 + 0.002, uv.y);',
  '  col += vec3(0.10, 0.17, 0.19) * snowline * 0.55;',
  '  float r2 = 0.052 + 0.022 * sin(p.x * 2.1 + 0.8) + 0.013 * sin(p.x * 5.7 + 1.7);',
  '  float m2 = 1.0 - smoothstep(r2 - 0.006, r2 + 0.006, uv.y);',
  '  col = mix(col, vec3(0.025, 0.070, 0.085), m2);',
  '  float lband = smoothstep(r1 - 0.115, r1 - 0.035, uv.y) * (1.0 - smoothstep(r1 - 0.012, r1 + 0.006, uv.y));',
  '  vec2 lgrid = vec2(p.x * 56.0, uv.y * 56.0);',
  '  vec2 lid = floor(lgrid); vec2 lf = fract(lgrid) - 0.5;',
  '  float lr = hash21(lid + 31.4);',
  '  float lantern = (1.0 - smoothstep(0.02, 0.16, length(lf))) * step(0.91, lr) * lband;',
  '  lantern *= 0.58 + 0.42 * sin(uTime * 1.25 + hash21(lid + 9.2) * 6.28318);',
  '  col += vec3(1.0, 0.56, 0.24) * lantern * 0.62;',
  '  col += vec3(0.055, 0.105, 0.115) * (1.0 - smoothstep(0.0, 0.09, uv.y)) * 0.65;',
  '  col *= 0.88;',
  '  col += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;',
  '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
  '}'
].join('\n');

function compile(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(sh) || 'shader compile failed';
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
  if (!canvas) return { render() {}, reset() {}, dispose() {} };
  let gl = null;
  let program = null;
  let buffer = null;
  let time = 0;
  let aspect = 1;
  let locTime = null;
  let locAspect = null;
  let lost = false;
  let disposed = false;
  let failed = false;
  let frames = 0;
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
      return { render() {}, reset() {}, dispose() {} };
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
    return { render() {}, reset() {}, dispose() {} };
  }

  function render(dt) {
    if (disposed || failed || !gl) return;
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
    const step = Math.min(Math.max(numericDt, 0), 0.05);
    const nextTime = (time + step) % 86400;
    if (!Number.isFinite(nextTime)) {
      fail('non-finite-time');
      return;
    }
    const dpr = 1;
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

  return { render, reset, dispose };
}
