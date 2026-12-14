/* ==========================================================================
   HJ.FORM V4.9b · ATMOSPHERIC FIELD — engine
   --------------------------------------------------------------------------
   One THREE.Points, one additive draw call, one GPU vertex program. There is
   no per-frame CPU loop over particles: the V4.6.8 body is evaluated in the
   vertex shader from six static attributes.

   Three.js 0.160.1 (MIT) is the same CDN build the current V4 sculpture uses,
   so no new dependency enters the project.
   ========================================================================== */

import {
  buildFieldState,
  easeState,
  stateDelta,
  buildParticleData,
  createQualityState,
  stepQuality,
  pickInitialCount,
  presetWeather,
  PARTICLE_TIERS,
  MOTION_CYCLE,
  clamp01
} from './field.js';
import { PARTICLE_VERT, PARTICLE_FRAG } from './shaders.js';

const THREE_VERSION = '0.160.1';
const THREE_SOURCES = [
  'https://cdn.jsdelivr.net/npm/three@' + THREE_VERSION + '/build/three.module.js',
  'https://unpkg.com/three@' + THREE_VERSION + '/build/three.module.js',
  'https://esm.sh/three@' + THREE_VERSION
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function timeout(ms) {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('THREE_LOAD_TIMEOUT')), ms);
  });
}

async function loadThree() {
  let lastError = null;
  for (let i = 0; i < THREE_SOURCES.length; i += 1) {
    try {
      const mod = await Promise.race([import(THREE_SOURCES[i]), timeout(9000)]);
      if (mod && mod.WebGLRenderer && mod.Scene) return mod;
      lastError = new Error('THREE_MODULE_INCOMPLETE');
    } catch (err) {
      lastError = err;
    }
  }
  throw new Error('THREE_LOAD_FAILED' + (lastError ? ': ' + lastError.message : ''));
}

export class ParticleEngine {
  constructor(canvas, options) {
    this.canvas = canvas;
    this.options = options || {};
    this.stage = (canvas && canvas.parentElement) || canvas;
    this.reduced = !!this.options.reduced;
    this.mobile = this.options.mobile != null
      ? !!this.options.mobile
      : (typeof window !== 'undefined' &&
         (window.matchMedia('(max-width: 760px)').matches ||
          window.matchMedia('(pointer: coarse)').matches));
    /* Framing never changes the V4.6.8 body: it only moves/scales the camera
       and the point sprite. The particle lab keeps the neutral defaults. */
    const framing = this.options.framing || {};
    const clampNum = (v, a, b, fallback) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : fallback;
    };
    this.framing = {
      zoom: clampNum(framing.zoom, 0.8, 1.3, 1),
      targetX: clampNum(framing.targetX, -0.4, 0.4, 0),
      targetY: clampNum(framing.targetY, -0.4, 0.4, 0.03),
      pointScale: clampNum(framing.pointScale, 0.8, 1.4, 1)
    };

    this.THREE = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.points = null;
    this.geometry = null;
    this.data = null;
    this.material = null;
    this.uniforms = null;
    this.quality = null;

    this.currentState = null;
    this.targetState = null;
    this.time = 6.2;
    this.yaw = 0.58;
    this.pitch = 0.10;
    this.fitDistance = 7;
    this._deviceDpr = 1;
    this._baseDpr = 1;

    this.deconstruct = 0;
    this._deconstructTarget = 0;
    this.mouseStrength = 0;
    this._mouseTarget = 0;
    this._pointerTarget = 0;
    this._lastMove = 0;
    this._lastInteract = 0;
    this._mode = 'FLOW';
    this._gatherUntil = 0;

    this._down = false;
    this._dragging = false;
    this._longActive = false;
    this._longTimer = 0;
    this._dragId = null;
    this._lastX = 0;
    this._lastY = 0;

    this._running = false;
    this._enabled = false;
    this._raf = 0;
    this._lastFrame = 0;
    this._statAcc = 0;
    this._statFrames = 0;
    this._opacityScale = 1;
    this._disposed = false;
    this._initialized = false;
    this._handlers = [];
    this._observer = null;
    this._motionQuery = null;
  }

  async init() {
    if (this._initialized) return this;
    if (!this.canvas) throw new Error('CANVAS_MISSING');

    this.THREE = await loadThree();
    const THREE = this.THREE;

    const contextAttrs = {
      alpha: true,
      antialias: false,
      depth: true,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false
    };
    const gl = this.canvas.getContext('webgl2', contextAttrs);
    if (!gl) throw new Error('WEBGL2_UNAVAILABLE');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context: gl,
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    this.camera.position.set(0, 0.6, 7);

    this._raycaster = new THREE.Raycaster();
    this._plane = new THREE.Plane();
    this._dir = new THREE.Vector3();
    this._origin = new THREE.Vector3(0, 0, 0);
    this._hit = new THREE.Vector3();
    this._mouse = new THREE.Vector3(0, 0, 0);
    this._mouseTargetVec = new THREE.Vector3(0, 0, 0);
    this._ndc = new THREE.Vector2();

    this.currentState = buildFieldState(this.options.weather || presetWeather('clouds'));
    this.targetState = this.currentState;

    this.uniforms = {
      uTime: { value: 0 },
      uCycle: { value: MOTION_CYCLE },
      uHeight: { value: this.currentState.body[0].height },
      uLean: { value: new THREE.Vector2(this.currentState.body[0].leanX, this.currentState.body[0].leanZ) },

      uRadius: { value: new THREE.Vector3() },
      uWidth: { value: new THREE.Vector3() },
      uThick: { value: new THREE.Vector3() },
      uTwist: { value: new THREE.Vector3() },
      uPhase: { value: new THREE.Vector3() },
      uWarp: { value: new THREE.Vector3() },
      uHarm: { value: new THREE.Vector3() },
      uAmp: { value: new THREE.Vector3() },
      uCycPhase: { value: new THREE.Vector3() },
      uBreath: { value: new THREE.Vector3() },
      uHeave: { value: new THREE.Vector3() },
      uFlowDir: { value: new THREE.Vector3() },

      uOpen: { value: 0 },
      uGather: { value: 0 },
      uDescend: { value: 0 },
      uVortex: { value: 0 },
      uDiffuse: { value: 0 },
      uSuspend: { value: 0 },
      uBranch: { value: 0 },
      uFold: { value: 0 },
      uCavity: { value: 0 },
      uConverge: { value: 0 },
      uAsym: { value: 0 },
      uSparkle: { value: 0 },
      uBrightness: { value: 1 },
      uCoreGain: { value: 0 },
      uContrast: { value: 0 },
      uSwirlDir: { value: new THREE.Vector2(0, -1) },

      uPixelRatio: { value: 1 },
      uDensity: { value: this.currentState.visual.density },
      uTurbulence: { value: this.currentState.visual.turbulence },
      uDrift: { value: this.currentState.visual.drift },
      uFall: { value: this.currentState.visual.fall },
      uSize: { value: this.currentState.visual.pointSize },
      uOpacity: { value: this.currentState.visual.opacity },
      uAccent: { value: this.currentState.visual.accent },
      uWarm: { value: this.currentState.visual.warm },
      uDeconstruct: { value: 0 },
      uMouse: { value: this._mouse },
      uMouseStrength: { value: 0 },
      uMouseRadius: { value: 1.25 },

      uColorCore: { value: new THREE.Color(0.80, 0.91, 1.00) },
      uColorEdge: { value: new THREE.Color(0.44, 0.52, 0.58) },
      uColorAccent: { value: new THREE.Color(0.64, 1.00, 0.23) },
      uColorWarm: { value: new THREE.Color(1.00, 0.96, 0.90) }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });

    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const initialCount = pickInitialCount({ mobile: this.mobile });
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = createQualityState(initialCount, { mobile: this.mobile });
    this.geometry = this._createGeometry(initialCount);

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    this._applyBodyUniforms(this.currentState);
    this._applyVisualUniforms(this.currentState.visual);
    this._applyMorphUniforms(this.currentState);
    this._bindEvents();
    this._resize();
    this._applyQuality();

    this._initialized = true;
    this._enabled = true;
    this._renderFrame(0);
    this.options.onStatus && this.options.onStatus({
      state: 'ready',
      count: this.data.count,
      mobile: this.mobile,
      three: THREE_VERSION
    });

    if (!this.reduced) this._start();
    return this;
  }

  /* ------------------------------------------------------------- geometry */

  _createGeometry(count) {
    const THREE = this.THREE;
    const data = buildParticleData(count, 49);
    const g = new THREE.BufferGeometry();
    const position = new Float32Array(data.count * 3);

    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('aU', new THREE.BufferAttribute(data.aU, 1));
    g.setAttribute('aTheta', new THREE.BufferAttribute(data.aTheta, 1));
    g.setAttribute('aRad', new THREE.BufferAttribute(data.aRad, 1));
    g.setAttribute('aCurrent', new THREE.BufferAttribute(data.aCurrent, 1));
    g.setAttribute('aCurrentB', new THREE.BufferAttribute(data.aCurrentB, 1));
    g.setAttribute('aBlend', new THREE.BufferAttribute(data.aBlend, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(data.aSeed, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(data.aSize, 1));
    g.setDrawRange(0, data.count);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 5.2);

    this.data = data;
    return g;
  }

  _rebuild(count) {
    if (!this.THREE || this._disposed) return;
    const next = this._createGeometry(count);
    const old = this.geometry;
    this.geometry = next;
    this.points.geometry = next;
    if (old) old.dispose();
    this._opacityScale = clamp(Math.sqrt(80000 / count), 0.72, 1.2);
    this.quality = createQualityState(count, { mobile: this.mobile });
    this._applyQuality();
    this.options.onTier && this.options.onTier({ count: this.data.count });
    this._requestRender();
  }

  /* -------------------------------------------------------------- uniforms */

  _applyBodyUniforms(state) {
    if (!state || !this.uniforms) return;
    const b = state.body;
    const set3 = (name, key) => {
      const v = this.uniforms[name].value;
      v.set(b[0][key], b[1][key], b[2][key]);
    };
    set3('uRadius', 'radius');
    set3('uWidth', 'width');
    set3('uThick', 'thick');
    set3('uTwist', 'twist');
    set3('uPhase', 'phase');
    set3('uWarp', 'warp');
    set3('uHarm', 'harm');
    set3('uAmp', 'amp');
    set3('uCycPhase', 'cycPhase');
    set3('uBreath', 'breath');
    set3('uHeave', 'heave');
    set3('uFlowDir', 'flow');

    this.uniforms.uHeight.value = b[0].height;
    this.uniforms.uLean.value.set(b[0].leanX, b[0].leanZ);
  }

  _applyVisualUniforms(visual) {
    if (!visual || !this.uniforms) return;
    this.uniforms.uDensity.value = visual.density;
    this.uniforms.uTurbulence.value = visual.turbulence;
    this.uniforms.uDrift.value = visual.drift;
    this.uniforms.uFall.value = visual.fall;
    this.uniforms.uSize.value = visual.pointSize * this.framing.pointScale;
    this.uniforms.uOpacity.value = visual.opacity * this._opacityScale;
    this.uniforms.uAccent.value = visual.accent;
    this.uniforms.uWarm.value = visual.warm;
  }

  _applyMorphUniforms(state) {
    if (!state || !state.morph || !this.uniforms) return;
    const m = state.morph;
    this.uniforms.uOpen.value = m.open;
    this.uniforms.uGather.value = m.gather;
    this.uniforms.uDescend.value = m.descend;
    this.uniforms.uVortex.value = m.vortex;
    this.uniforms.uDiffuse.value = m.diffuse;
    this.uniforms.uSuspend.value = m.suspend;
    this.uniforms.uBranch.value = m.branch;
    this.uniforms.uFold.value = m.fold;
    this.uniforms.uCavity.value = m.cavity;
    this.uniforms.uConverge.value = m.converge;
    this.uniforms.uAsym.value = m.asym;
    this.uniforms.uSparkle.value = m.sparkle;
    this.uniforms.uBrightness.value = m.brightness;
    this.uniforms.uCoreGain.value = m.coreGain;
    this.uniforms.uContrast.value = m.contrast;
    this.uniforms.uSwirlDir.value.set(m.swirlX, m.swirlZ);
  }

  /* ---------------------------------------------------------------- public */

  setWeather(env) {
    if (this._disposed) return;
    const target = buildFieldState(env);
    this.targetState = target;
    if (!this.currentState || this.reduced) {
      this.currentState = target;
    }
    this._applyBodyUniforms(this.currentState);
    this._applyVisualUniforms(this.currentState.visual);
    this._applyMorphUniforms(this.currentState);
    this.options.onWeather && this.options.onWeather(target);
    this._requestRender();
  }

  setPreset(name) {
    const env = presetWeather(name);
    this.setWeather(env);
    return env;
  }

  setCount(count) {
    const n = clamp(Math.round(count || 0), 1000, 300000);
    if (this.data && this.data.count === n) return;
    this._rebuild(n);
  }

  holdStart() {
    if (this._disposed) return;
    this._longActive = true;
    this._deconstructTarget = 1;
    if (this.reduced) this.deconstruct = 1;
    this._lastInteract = this.time;
    this._setMode('DISSOLVE');
    this._requestRender();
  }

  holdEnd() {
    if (this._disposed) return;
    this._longActive = false;
    this._deconstructTarget = 0;
    if (this.reduced) this.deconstruct = 0;
    this._gatherUntil = this.time + 1.15;
    this._setMode('GATHER');
    this._requestRender();
  }

  pause() {
    this._enabled = false;
    this._stop();
  }

  resume() {
    this._enabled = true;
    if (!this.reduced) this._start();
    else this._requestRender();
  }

  get state() {
    return {
      ready: this._initialized,
      mode: this._mode,
      time: this.time,
      count: this.data ? this.data.count : 0,
      active: this.geometry ? this.geometry.drawRange.count : 0,
      dpr: this.renderer ? this.renderer.getPixelRatio() : 0,
      quality: this.quality,
      weather: this.targetState ? this.targetState.weather : null
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._stop();
    if (this._longTimer) clearTimeout(this._longTimer);
    this._longTimer = 0;

    for (let i = 0; i < this._handlers.length; i += 1) {
      const h = this._handlers[i];
      h[0].removeEventListener(h[1], h[2], h[3]);
    }
    this._handlers.length = 0;

    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    if (this._motionQuery && this._onMotionChange) {
      this._motionQuery.removeEventListener('change', this._onMotionChange);
    }

    if (this.points && this.scene) this.scene.remove(this.points);
    if (this.geometry) this.geometry.dispose();
    if (this.material) this.material.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    }
    this.geometry = null;
    this.material = null;
    this.points = null;
    this.renderer = null;
    this.options.onStatus && this.options.onStatus({ state: 'disposed' });
  }

  /* --------------------------------------------------------------- events */

  _bind(target, type, fn, opts) {
    if (!target) return;
    target.addEventListener(type, fn, opts);
    this._handlers.push([target, type, fn, opts]);
  }

  _bindEvents() {
    const c = this.canvas;
    c.style.touchAction = 'none';

    this._bind(c, 'pointerdown', (e) => this._onDown(e));
    this._bind(c, 'pointermove', (e) => this._onMove(e));
    this._bind(c, 'pointerup', (e) => this._onUp(e));
    this._bind(c, 'pointercancel', (e) => this._onUp(e));
    this._bind(c, 'pointerleave', () => this._onLeave());
    this._bind(c, 'contextmenu', (e) => e.preventDefault());

    this._bind(c, 'webglcontextlost', (e) => {
      e.preventDefault();
      this._stop();
      this.options.onStatus && this.options.onStatus({ state: 'lost' });
    }, false);

    this._onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        this._wasRunning = this._running;
        this._stop();
      } else if (this._enabled && this._wasRunning && !this.reduced) {
        this._start();
      }
    };
    this._bind(document, 'visibilitychange', this._onVisibility);
    this._bind(window, 'pagehide', (event) => {
      /* Entering the back/forward cache must not destroy the GPU context. */
      if (event && event.persisted) {
        this._stop();
        return;
      }
      this.dispose();
    });

    if (typeof window !== 'undefined' && window.matchMedia) {
      this._motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this._onMotionChange = () => {
        const next = this._motionQuery.matches;
        if (next === this.reduced) return;
        this.reduced = next;
        if (next) {
          this._stop();
          if (this.targetState) this.currentState = this.targetState;
          this._renderFrame(0);
        } else if (this._enabled) {
          this._start();
        }
        this.options.onStatus && this.options.onStatus({ state: next ? 'reduced' : 'motion' });
      };
      this._motionQuery.addEventListener('change', this._onMotionChange);
    }

    if (typeof ResizeObserver !== 'undefined') {
      this._observer = new ResizeObserver(() => this._resize());
      this._observer.observe(this.stage);
    } else {
      this._bind(window, 'resize', () => this._resize());
    }
  }

  _ndcFromEvent(e) {
    const r = this.canvas.getBoundingClientRect();
    this._ndc.set(
      ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1,
      -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1)
    );
    return this._ndc;
  }

  _updatePointer(e) {
    if (!this.camera) return;
    const ndc = this._ndcFromEvent(e);
    this._raycaster.setFromCamera(ndc, this.camera);
    this.camera.getWorldDirection(this._dir);
    this._plane.setFromNormalAndCoplanarPoint(this._dir, this._origin);
    if (this._raycaster.ray.intersectPlane(this._plane, this._hit)) {
      this._mouseTargetVec.copy(this._hit);
    }
    this._pointerTarget = 1;
    if (this.reduced) {
      this.mouseStrength = 1;
      this._mouse.copy(this._mouseTargetVec);
    }
    this._lastMove = this.time;
    this._setMode('DISTURB');
  }

  _onDown(e) {
    if (this._disposed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this._down = true;
    this._dragging = false;
    this._longActive = false;
    this._dragId = e.pointerId;
    this._lastX = e.clientX;
    this._lastY = e.clientY;
    this._lastInteract = this.time;
    this._pointerTarget = 0;
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    if (this._longTimer) clearTimeout(this._longTimer);
    this._longTimer = setTimeout(() => {
      this._longTimer = 0;
      if (!this._down || this._dragging || this._disposed) return;
      this._longActive = true;
      this._deconstructTarget = 1;
      if (this.reduced) this.deconstruct = 1;
      this._setMode('DISSOLVE');
      this._requestRender();
    }, 420);
  }

  _onMove(e) {
    if (this._disposed) return;
    if (this._down) {
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      if (Math.abs(dx) + Math.abs(dy) > 0.8) {
        if (!this._dragging && Math.abs(dx) + Math.abs(dy) > 5) {
          this._dragging = true;
          if (this._longTimer) {
            clearTimeout(this._longTimer);
            this._longTimer = 0;
          }
        }
        this._lastX = e.clientX;
        this._lastY = e.clientY;
        if (this._dragging) {
          this.yaw -= dx * 0.0048;
          this.pitch = clamp(this.pitch + dy * 0.0031, -0.32, 0.52);
          this._lastInteract = this.time;
          this._setMode('ORBIT');
        }
      }
      return;
    }
    this._updatePointer(e);
  }

  _onUp(e) {
    if (this._disposed) return;
    if (this._dragId != null && e.pointerId != null && e.pointerId !== this._dragId) return;
    if (this._longTimer) {
      clearTimeout(this._longTimer);
      this._longTimer = 0;
    }
    try { this.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    const wasLong = this._longActive;
    this._down = false;
    this._dragging = false;
    this._longActive = false;
    this._dragId = null;
    this._lastInteract = this.time;

    if (wasLong) {
      this._deconstructTarget = 0;
      if (this.reduced) this.deconstruct = 0;
      this._gatherUntil = this.time + 1.15;
      this._setMode('GATHER');
    } else {
      this._setMode('FLOW');
    }
    this._requestRender();
  }

  _onLeave() {
    if (this._down) return;
    this._pointerTarget = 0;
    if (this.reduced) this.mouseStrength = 0;
    this._lastMove = this.time;
    this._setMode('FLOW');
  }

  _setMode(mode) {
    if (this._mode === mode) return;
    this._mode = mode;
    this.options.onMode && this.options.onMode(mode);
  }

  /* --------------------------------------------------------------- render */

  _resize() {
    if (!this.renderer || !this.camera || this._disposed) return;
    const w = Math.max(1, this.stage.clientWidth || this.canvas.clientWidth || 1);
    const h = Math.max(1, this.stage.clientHeight || this.canvas.clientHeight || 1);

    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const maxDpr = this.quality ? this.quality.maxDpr : 2;
    const dprScale = this.quality ? this.quality.dprScale : 1;
    const ratio = clamp(Math.min(this._deviceDpr, maxDpr) * dprScale, 0.5, maxDpr);

    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const fov = (this.camera.fov * Math.PI) / 180;
    const fitH = 4.8 / (2 * Math.tan(fov / 2));
    const fitW = 4.0 / (2 * Math.tan(fov / 2) * Math.max(0.46, this.camera.aspect));
    /* Visual framing: desktop gets the full +20% close-up; compact/mobile
       stages and narrow aspect ratios ease back so the sculpture never
       crops against the stage edges or the title block. */
    const aspectGuard = clamp(this.camera.aspect / 1.05, 0.84, 1);
    const compact = h < 360 || w < 520;
    const requestedZoom = 1 + (this.framing.zoom - 1) * aspectGuard;
    const zoom = compact ? Math.min(requestedZoom, 1.08) : requestedZoom;
    this._framingCompact = compact;
    this._framingZoom = zoom;
    this.fitDistance = Math.max(fitH, fitW) * 1.08 / zoom;

    if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
  }

  _applyQuality() {
    if (!this.renderer || !this.geometry || !this.quality) return;
    this._resize();
    const n = Math.max(1, Math.round(this.data.count * this.quality.activeFraction));
    this.geometry.setDrawRange(0, n);
  }

  _updateCamera(dt) {
    if (this.reduced) {
      this.yaw = 0.58;
      this.pitch = 0.10;
    } else if (!this._down && this.time - this._lastInteract > 2.6) {
      this.yaw += dt * 0.032;
    }
    const dist = this.fitDistance * (0.988 + Math.sin(this.time * 0.17) * 0.012);
    const cp = Math.cos(this.pitch);
    const tx = this._framingCompact ? 0 : this.framing.targetX;
    const ty = this.framing.targetY;
    this.camera.position.set(
      tx + Math.sin(this.yaw) * cp * dist,
      ty + Math.sin(this.pitch) * dist,
      Math.cos(this.yaw) * cp * dist
    );
    this.camera.lookAt(tx, ty, 0);
  }

  _renderFrame(dt) {
    if (this._disposed || !this.renderer) return;
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.06);
    this.time += step;

    if (!this.reduced && this.targetState && this.currentState) {
      const delta = stateDelta(this.currentState, this.targetState);
      if (delta > 0.0004) {
        this.currentState = easeState(this.currentState, this.targetState, step, 1.7);
      } else if (this.currentState !== this.targetState) {
        this.currentState = this.targetState;
      }
    }

    this._applyBodyUniforms(this.currentState);
    this._applyVisualUniforms(this.currentState.visual);
    this._applyMorphUniforms(this.currentState);

    const dk = 1 - Math.exp(-7 * step);
    this.deconstruct += (this._deconstructTarget - this.deconstruct) * dk;
    if (Math.abs(this.deconstruct - this._deconstructTarget) < 0.0005) {
      this.deconstruct = this._deconstructTarget;
    }

    if (!this._down) {
      const want = this._pointerTarget;
      this.mouseStrength += (want - this.mouseStrength) * (1 - Math.exp(-6 * step));
      this._mouse.lerp(this._mouseTargetVec, 1 - Math.exp(-9 * step));
    } else {
      this.mouseStrength += (0 - this.mouseStrength) * (1 - Math.exp(-8 * step));
    }

    this.uniforms.uTime.value = this.time;
    this.uniforms.uDeconstruct.value = this.deconstruct;
    this.uniforms.uMouseStrength.value = this.mouseStrength;

    this._updateCamera(step);
    this.renderer.render(this.scene, this.camera);

    if (!this.reduced) {
      const next = stepQuality(this.quality, step * 1000, step);
      this.quality = next;
      if (next.changed) this._applyQuality();
      this._updateStats(step);
      if (this._mode === 'DISTURB' && this.time - this._lastMove > 1.6 && this.time > this._gatherUntil) {
        this._setMode('FLOW');
      }
      if (this._mode === 'GATHER' && this.time > this._gatherUntil && !this._longActive) {
        this._setMode('FLOW');
      }
    }
  }

  _updateStats(dt) {
    this._statAcc += dt;
    this._statFrames += 1;
    if (this._statAcc < 0.5) return;
    const fps = this._statFrames / this._statAcc;
    const frameMs = (this._statAcc * 1000) / this._statFrames;
    this._statAcc = 0;
    this._statFrames = 0;
    this.options.onStats && this.options.onStats({
      fps,
      frameMs,
      mode: this._mode,
      count: this.data ? this.data.count : 0,
      active: this.geometry ? this.geometry.drawRange.count : 0,
      dpr: this.renderer ? this.renderer.getPixelRatio() : 0,
      quality: this.quality,
      morph: this.currentState && this.targetState
        ? clamp01(stateDelta(this.currentState, this.targetState) * 8)
        : 0
    });
  }

  _requestRender() {
    if (this.reduced && !this._disposed) this._renderFrame(0);
  }

  _start() {
    if (this._running || this._disposed || this.reduced || !this._enabled) return;
    this._running = true;
    this._lastFrame = performance.now();
    const tick = (now) => {
      if (!this._running) return;
      const dt = clamp((now - this._lastFrame) / 1000, 0.001, 0.05);
      this._lastFrame = now;
      this._renderFrame(dt);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _stop() {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }
}

export { PARTICLE_TIERS, THREE_VERSION };
