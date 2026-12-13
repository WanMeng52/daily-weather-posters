/* ==========================================================================
   V4.6.7 · WEATHER ENGINE — LIVING WATER
   One controlled Three.js/WebGL2 renderer for the cover installation.
   Layers: env IBL, deep-space backdrop, weak-reflection floor,
   chrome orbital rings at distinct inclinations, a smoked-glass shell,
   three weather-shaped helical currents (continuous vertex morph, independent
   sway/phase per current), fibre optics, a vapour field sharing the sculpture
   axis (up to 100k), drifting low mist, shockwaves,
   HDR post + controlled bloom + DOF.
   No external assets: every texture and every vertex is procedural.
   ========================================================================== */

import { PRESETS, QualityController, effectiveDpr } from './perf.js?v=468';
import { PostPipeline } from './post.js?v=468';
import * as SH from './shaders.js?v=468';
import { weatherForm, sculptureShape, hash1, vnoise, MOTION_CYCLE } from './form.js?v=468';

const THREE_SOURCES = [
  'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js',
  'https://unpkg.com/three@0.160.1/build/three.module.js',
  'https://esm.sh/three@0.160.1'
];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / Math.max(1e-6, b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

async function loadThree() {
  const errors = [];
  for (let i = 0; i < THREE_SOURCES.length; i++) {
    try {
      const mod = await import(THREE_SOURCES[i]);
      if (mod && mod.WebGLRenderer) return mod;
      errors.push('no WebGLRenderer in ' + THREE_SOURCES[i]);
    } catch (err) {
      errors.push(THREE_SOURCES[i] + ' :: ' + (err && err.message ? err.message : err));
    }
  }
  const e = new Error('THREE_LOAD_FAILED');
  e.details = errors;
  throw e;
}

function normalizeWeather(env) {
  const e = env || {};
  const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const temp = num(e.temp);
  const rawWx = e.wx === 'cloudy' ? 'clouds' : e.wx;
  const wx = ['clear', 'clouds', 'rain', 'snow', 'storm', 'fog'].indexOf(rawWx) >= 0 ? rawWx : 'default';
  return {
    temp,
    hum: num(e.hum),
    wind: num(e.wind),
    dir: num(e.dir),
    cloud: num(e.cloud),
    precip: num(e.precip),
    wx,
    city: e.city || '',
    code: e.code != null ? e.code : null,
    hasData: temp !== null
  };
}

/* Only weather fields that actually re-sculpt the ribbons take part; colour
   and particle uniforms are free to update on every call. */
function shapeSignature(w) {
  if (!w) return '';
  return [w.temp, w.hum, w.wind, w.dir, w.cloud, w.precip, w.wx].join('|');
}

function radialTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* ---------- procedural sculpture helpers (JS, one-time build) ---------- */

function disposeMaterial(m) {
  if (!m) return;
  Object.keys(m).forEach((k) => {
    const v = m[k];
    if (v && v.isTexture) v.dispose();
  });
  m.dispose();
}

export class WeatherEngine {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.stage = canvas.parentElement || canvas;
    this.reduced = !!options.reduced;
    this.onStats = options.onStats || function () {};
    this.onStatus = options.onStatus || function () {};
    this.onTier = options.onTier || function () {};

    this.weather = normalizeWeather(options.weather || null);
    this.time = 0;
    this.intro = this.reduced ? 1 : 0;
    this.introEase = this.reduced ? 1 : 0;
    /* One short generation beat: seed → orbit → glass → three blades. */
    this.introDuration = 1.05;
    this._coreBaseOpacity = 0.90;
    this._glowBaseOpacity = 0.12;
    this.exitBoost = 0;
    this.kick = 0;
    this.dolly = 0;
    /* Pointer-driven observation: a damped orbit, a held tension breath and
       a soft core focus. All of it runs through uniforms on the existing RAF. */
    this.orbit = { yaw: 0, pitch: 0 };
    this.orbitTarget = { yaw: 0, pitch: 0 };
    this.orbitVel = { yaw: 0, pitch: 0 };
    this.drag = {
      active: false, startX: 0, startY: 0, lastX: 0, lastY: 0,
      startT: 0, lastT: 0, moved: false, long: false
    };
    this.tension = { x: 0, y: 0, amt: 0 };
    this.tensionTarget = { x: 0, y: 0, amt: 0 };
    this.focus = 0;
    this.focusTarget = 0;
    this.humN = 0.55;
    this.wetN = 0.16;
    this.cloudN = 0.40;
    this.hazeN = 0.50;
    this.tempWarm = 0;
    this._holdTimer = 0;
    this._pointerInside = false;
    this.windU = 0.18;
    this._form = null;
    this._morph = 0;
    this._shapeSig = null;
    this._currentPreset = null;
    this._particleCount = 0;
    this._density = 1;
    this.gather = 0;
    this.gatherTarget = 0;
    this.disturb = 0;
    this.ptrVel = { x: 0, y: 0 };
    this._ptSpeed = 0;
    this._ptLastX = null;
    this._ptLastY = null;
    this._ptLastT = 0;
    this._dpr = 1;
    this._ready = false;
    this.disposed = false;
    this.running = false;
    this.active = true;
    this._raf = 0;
    this._last = 0;
    this._statsAt = 0;
    this._frames = 0;
    this._frameSum = 0;
    this._fps = 0;
    this._shockCursor = 0;
    this._shockRecent = null;
    this._shockLimit = 3;
    this._lastShockAt = 0;
    this._listeners = [];
    this._ro = null;
    this._contextLost = false;
    this._w = 0;
    this._h = 0;
    this._stageRect = null;

    this.pt = { x: 0, y: 0 };
    this.ptTarget = { x: 0, y: 0 };

    this._loop = this._loop.bind(this);
    this._visibility = this._visibility.bind(this);
    this._pageHide = this._pageHide.bind(this);
  }

  /* ---------------------------------------------------------------- boot */

  async init() {
    const t0 = performance.now();
    this._setStatus('loading');
    const THREE = await loadThree();
    this.THREE = THREE;

    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    });
    if (!gl) throw new Error('WEBGL2_UNAVAILABLE');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context: gl,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x05070a, 1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.info.autoReset = false;

    this._bufSize = new THREE.Vector2(1, 1);
    this._ray = new THREE.Vector3();
    this._ndc = new THREE.Vector3();
    this._worldTmp = new THREE.Vector3();
    this.worldPointer = new THREE.Vector3(0, 0, 6);
    this.worldTarget = new THREE.Vector3(0, 0, 6);

    this._buildScene();

    this.quality = new QualityController({
      onApply: (info) => this._applyQuality(info),
      reduced: this.reduced
    });

    this._ready = true;
    this.quality.apply(true);
    this._bind();

    if (this.reduced) {
      this.intro = 1;
      this.introEase = 1;
      this._renderOnce();
      this._setStatus('reduced', { initMs: Math.round(performance.now() - t0) });
    } else {
      if (this.active) this.start();
      this._setStatus('live', { initMs: Math.round(performance.now() - t0) });
    }
  }

  /* --------------------------------------------------------------- scene */

  _buildScene() {
    const THREE = this.THREE;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    this._camPos = new THREE.Vector3(0, 0.18, 10.8);
    this.camera.position.copy(this._camPos);

    this.world = new THREE.Group();
    this.world.position.y = 0.1;
    this.scene.add(this.world);

    this.softTexture = radialTexture(THREE);

    this._buildEnvironment();
    this._buildLights();
    this._buildBackdrop();
    this._buildFloor();
    this._buildRings();
    this._buildGlass();
    this._buildSculpture();
    this._buildFibers();
    this._buildCore();
    this._buildParticles();
    this._buildFog();
    this._buildShocks();

    this.post = new PostPipeline(THREE, this.renderer, { dof: true });
    this.post.setSize(2, 2);

    this._applyWeather(this.weather);
  }

  _buildEnvironment() {
    const THREE = this.THREE;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(24, 24, 12),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color().setRGB(0.016, 0.036, 0.048) },
          uBottom: { value: new THREE.Color().setRGB(0.0015, 0.0022, 0.003) },
          uHorizon: { value: new THREE.Color().setRGB(0.006, 0.016, 0.024) }
        },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec3 vP; uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uHorizon;',
          'void main(){',
          '  float h = normalize(vP).y;',
          '  vec3 c = mix(uBottom, uHorizon, smoothstep(-0.25, 0.08, h));',
          '  c = mix(c, uTop, smoothstep(0.05, 0.8, h));',
          '  gl_FragColor = vec4(c, 1.0);',
          '}'
        ].join('\n')
      })
    );
    env.add(sky);

    const panel = (w, h, color, pos, rotZ) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false })
      );
      m.position.copy(pos);
      if (rotZ) m.rotation.z = rotZ;
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    // Baked strip lights are what make the metal read as liquid, not plastic:
    // one broad skylight, two ice edges, two lime slivers, one low bounce.
    panel(11, 1.4, new THREE.Color().setRGB(3.8, 4.1, 3.6), new THREE.Vector3(-4, 6.5, -4));
    panel(0.5, 11, new THREE.Color().setRGB(0.1, 1.7, 2.5), new THREE.Vector3(-8, 1, 2));
    panel(0.22, 12, new THREE.Color().setRGB(0.5, 1.5, 2.3), new THREE.Vector3(-7.2, -0.6, 4.2));
    panel(0.5, 11, new THREE.Color().setRGB(2.3, 3.0, 0.14), new THREE.Vector3(8, 1, 3));
    /* The lime panel is a reflection cue; at 1.8/2.4 it painted a green streak
       across every polished face. */
    panel(0.14, 9, new THREE.Color().setRGB(0.80, 1.05, 0.05), new THREE.Vector3(7.2, 3.2, -2));
    panel(8, 1, new THREE.Color().setRGB(0.30, 0.78, 1.0), new THREE.Vector3(0, -7, -3));

    const rt = pmrem.fromScene(env, 0.02, 0.1, 100);
    this.envRT = rt;
    this.scene.environment = rt.texture;

    pmrem.dispose();
    env.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
  }

  _buildLights() {
    const THREE = this.THREE;
    // three layers: neutral key, cold edge behind, faint bounce underneath
    const key = new THREE.DirectionalLight(0xffffff, 2.05);
    key.position.set(5, 7, 6);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x8fdcff, 0.95);
    rim.position.set(-6, 2, -4);
    this.scene.add(rim);

    const top = new THREE.DirectionalLight(0xdce9ff, 0.85);
    top.position.set(0, 9, -2);
    this.scene.add(top);

    const fill = new THREE.DirectionalLight(0x5f8ab0, 0.52);
    fill.position.set(-3, -4, 5);
    this.scene.add(fill);

    const lime = new THREE.PointLight(0xccff00, 3.0, 7, 2);
    lime.position.set(1.6, 0.6, 2.2);
    this.scene.add(lime);
    this.limeLight = lime;
  }

  _buildBackdrop() {
    const THREE = this.THREE;
    this.bgMat = new THREE.ShaderMaterial({
      vertexShader: SH.bgVert,
      fragmentShader: SH.bgFrag,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      uniforms: {
        uTime: { value: 0 },
        uDensity: { value: 0.42 },
        uIntro: { value: this.introEase },
        uColorA: { value: new THREE.Color().setRGB(0.0016, 0.0024, 0.0034) },
        uColorB: { value: new THREE.Color().setRGB(0.018, 0.042, 0.056) },
        uColorC: { value: new THREE.Color().setRGB(0.09, 0.16, 0.20) }
      }
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 42), this.bgMat);
    mesh.position.set(0, 1, -14);
    mesh.renderOrder = -100;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  _buildFloor() {
    const THREE = this.THREE;
    this.floorMat = new THREE.ShaderMaterial({
      vertexShader: SH.floorVert,
      fragmentShader: SH.floorFrag,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uIntro: { value: this.introEase },
        uColor: { value: new THREE.Color().setRGB(0.012, 0.02, 0.026) },
        uAccent: { value: new THREE.Color(0xccff00) }
      }
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), this.floorMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, -2.35, -4);
    mesh.renderOrder = -50;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  _buildRings() {
    const THREE = this.THREE;
    this.ringGroup = new THREE.Group();
    this.ringGroup.rotation.x = 0.06;
    this.world.add(this.ringGroup);

    // Auxiliary instruments are deliberately sparse: one fine metal orbit and
    // one lime hairline. The sculpture, not the machinery, must own the frame.
    this.metalMat = new THREE.MeshStandardMaterial({
      color: 0x7c868c,
      metalness: 1,
      roughness: 0.32,
      envMapIntensity: 1.05,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });

    const ring = (radius, tube, rx, rz, mat, arc) => {
      const geo = arc
        ? new THREE.TorusGeometry(radius, tube, 6, 140, arc)
        : new THREE.TorusGeometry(radius, tube, 6, 160);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = rx;
      m.rotation.z = rz;
      this.ringGroup.add(m);
      return m;
    };

    this.ringA = ring(2.35, 0.007, 1.32, 0.24, this.metalMat);

    this.accentRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(0.55, 0.95, 0.02),
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    /* A partial lime hairline, not a closed ring: a cue, not an ornament. */
    this.accentRing = ring(1.84, 0.0035, 0.52, 1.28, this.accentRingMat, Math.PI * 0.62);
  }

  _buildGlass() {
    const THREE = this.THREE;
    this.glassMats = [];
    const base = new THREE.ShaderMaterial({
      vertexShader: SH.glassVert,
      fragmentShader: SH.glassFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uIce: { value: new THREE.Color(0x8fdcff) },
        uLime: { value: new THREE.Color(0xccff00) },
        uLight: { value: new THREE.Vector3(2.2, 3.4, 4.2) },
        uHum: { value: 0.55 },
        uHaze: { value: 0.5 }
      }
    });

    // One open glass arc + one shard. No closed bubble: the shell is a veil
    // behind the blades that only catches the silhouette.
    const shellMat = base;
    /* V4.6.7: the shell is a silhouette cue only; at 0.30 it veiled the water */
    shellMat.uniforms.uOpacity.value = 0.16;
    shellMat.userData.baseOpacity = 0.16;
    this.glassMats.push(shellMat);
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1.92, 48, 28, Math.PI * 0.14, Math.PI * 0.92, Math.PI * 0.30, Math.PI * 0.58),
      shellMat
    );
    shell.rotation.set(0.08, 1.9, 0.12);
    shell.renderOrder = 25;
    this.world.add(shell);

    const shards = [
      [1.62, 40, 26, 0.2, 1.25, 0.45, 0.85, 0.25, 2.3, 0.3, 0.12]
    ];
    shards.forEach((s) => {
      const mat = base.clone();
      mat.uniforms.uOpacity.value = s[10];
      mat.userData.baseOpacity = s[10];
      this.glassMats.push(mat);
      const origin = [s[0], s[1], s[2], s[3], s[4], s[5], s[6]];
      const geo = new THREE.SphereGeometry(origin[0], origin[1], origin[2], origin[3], origin[4], origin[5], origin[6]);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(s[7], s[8], s[9]);
      mesh.renderOrder = 24;
      this.world.add(mesh);
    });
  }

  /* Three weather-shaped ribbons on one axis, 120° apart and sharing one
     turn count. Each is a continuous helical film with a staggered radius,
     a mid-height waist and open ends. Positions come from continuous weather
     form, so wind opens the pitch, humidity swells the body, rain thins the
     films and direction shears the axis. Two endpoint buffers (base + target)
     let the vertex shader morph between weathers — one draw call, one
     geometry, no per-frame CPU rebuild. */
  _buildSculpture() {
    const THREE = this.THREE;
    const wf = weatherForm(this.weather);
    const shape = sculptureShape(wf);
    const data = this._sculptureData(shape, wf);
    const normals = this._computeNormals(data.pos, data.index);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('aPosNext', new THREE.BufferAttribute(data.pos.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aNrmNext', new THREE.BufferAttribute(normals.slice(), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aEdge', new THREE.BufferAttribute(data.edge, 1));
    geo.setAttribute('aLayer', new THREE.BufferAttribute(data.layer, 1));
    geo.setAttribute('aU', new THREE.BufferAttribute(data.u, 1));
    geo.setAttribute('aTone', new THREE.BufferAttribute(data.tone, 1));
    geo.setIndex(new THREE.BufferAttribute(data.index, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 5.2);

    this.fluidMat = new THREE.ShaderMaterial({
      vertexShader: SH.fluidVert,
      fragmentShader: SH.fluidFrag,
      side: THREE.DoubleSide,
      /* V4.6.7: the film writes depth. With three stacked sheets and no depth
         write, every seam blended again and again and the piece turned milky;
         writing depth gives real occlusion — the near current hides the far
         one — while the fragment alpha keeps thin rims clear. */
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: this._morph },
        uReveal: { value: this.reduced ? 1 : 0 },
        uOpacity: { value: 1 },
        uFlow: { value: 1 },
        uGlow: { value: 1 },
        uIce: { value: new THREE.Color(0x8fdcff) },
        uLime: { value: new THREE.Color(0xccff00) },
        uDeep: { value: new THREE.Color().setRGB(0.010, 0.014, 0.019) },
        uWindDir: { value: new THREE.Vector2(-0.7, -0.7) },
        uAir: { value: 0 },
        uTension: { value: new THREE.Vector3(0, 0, 0) },
        uCursor: { value: new THREE.Vector3(0, 0, 6) },
        uCursorAmt: { value: 0 },
        uTemp: { value: 0 },
        uHum: { value: 0.55 },
        uHaze: { value: 0.5 },
        uFocus: { value: 0 },
        uWet: { value: 0 },
        uCloud: { value: 0.5 },
        /* per-current motion: harmonic, amplitude (rad), phase, breath, heave,
           flow direction. 16 s cycle, integer harmonics (see form.js). */
        uCycle: { value: MOTION_CYCLE },
        uHarm: { value: new THREE.Vector3(1, 2, 3) },
        uAmp: { value: new THREE.Vector3(0.26, 0.20, 0.30) },
        uCycPhase: { value: new THREE.Vector3(0, TAU / 3, (TAU * 2) / 3) },
        uBreath: { value: new THREE.Vector3(1.0, 1.15, 0.9) },
        uHeave: { value: new THREE.Vector3(1.0, 0.75, 1.25) },
        uFlowDir: { value: new THREE.Vector3(1, -1, 1) }
      }
    });

    const mesh = new THREE.Mesh(geo, this.fluidMat);
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    this.world.add(mesh);
    this.sculpture = mesh;
    this._shapeSig = shapeSignature(this.weather);
  }

  /** Build one vertex buffer for all ribbons. Keeps the V4 attribute contract
      so the fragment shader and fibre field continue to work. */
  _sculptureData(shape, form) {
    const NU = 64;
    const NV = 10;
    const DU = 1e-3;
    const nL = shape.length;
    const per = (NU + 1) * (NV + 1);
    const total = per * nL;
    const pos = new Float32Array(total * 3);
    const edge = new Float32Array(total);
    const layerA = new Float32Array(total);
    const uA = new Float32Array(total);
    const toneA = new Float32Array(total);
    const index = new Uint16Array(nL * NU * NV * 6);
    const c0 = [0, 0, 0];
    const cp = [0, 0, 0];
    const cm = [0, 0, 0];
    let v = 0;
    let ii = 0;

    const center = (L, u, out) => {
      const flare = Math.pow(Math.max(Math.sin(Math.PI * u), 0), 0.62);
      /* waist at mid-height, ends open outward: the middle wraps the core,
         the two ends stay readable as distinct helical entries. */
      const envelope = L.waist + L.flare * (1 - flare);
      const radius = L.radius * envelope *
        (1 + 0.030 * Math.sin(u * TAU * 2.6 + 0.8) + 0.012 * Math.sin(u * TAU * 5.1));
      const swell = 1 + (form.swell - 0.82) * 0.20 * (flare - 0.45);
      const tight = 1 - form.windN * 0.06 * flare;
      const r = radius * swell * tight;
      const phi = L.phase + L.twist * u;
      const shear = (u - 0.5) * 0.9 + 0.08 * Math.sin(Math.PI * u);
      out[0] = Math.cos(phi) * r + form.leanX * L.lean * shear;
      out[1] = (u - 0.5) * L.height + Math.sin(u * TAU * 1.5 + 0.7) * 0.018 * L.warp;
      out[2] = Math.sin(phi) * r + form.leanZ * L.lean * shear;
    };

    for (let k = 0; k < nL; k++) {
      const L = shape[k];
      const base = v;

      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        center(L, u, c0);
        center(L, Math.min(1, u + DU), cp);
        center(L, Math.max(0, u - DU), cm);
        let tx = cp[0] - cm[0];
        let ty = cp[1] - cm[1];
        let tz = cp[2] - cm[2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;

        const phi = L.phase + L.twist * u;
        let rx = Math.cos(phi);
        let rz = Math.sin(phi);
        const rd = rx * tx + rz * tz;
        rx -= tx * rd; rz -= tz * rd;
        const rl = Math.hypot(rx, rz) || 1;
        rx /= rl; rz /= rl;

        // width direction = tangent × radial; normal = width × tangent
        let bx = ty * rz;
        let by = tz * rx - tx * rz;
        let bz = -ty * rx;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl; by /= bl; bz /= bl;
        let nx = by * tz - bz * ty;
        let ny = bz * tx - bx * tz;
        let nz = bx * ty - by * tx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;

        const roll = L.roll0 + L.roll * u;
        const cr = Math.cos(roll);
        const sr = Math.sin(roll);
        const wdx = bx * cr + nx * sr;
        const wdy = by * cr + ny * sr;
        const wdz = bz * cr + nz * sr;
        const ndx = -bx * sr + nx * cr;
        const ndy = -by * sr + ny * cr;
        const ndz = -bz * sr + nz * cr;

        const flare = Math.pow(Math.max(Math.sin(Math.PI * u), 0), 0.62);
        let halfW = L.width * (0.16 + 0.92 * flare) *
          (1 + 0.025 * Math.sin(u * TAU * 3.0 + L.phase));
        halfW = Math.max(0.018, halfW);

        for (let j = 0; j <= NV; j++) {
          const w = -1 + (2 * j) / NV;
          const cup = L.scoop * halfW * (w * w - 0.34) +
            L.scoop * halfW * 0.04 * Math.sin(u * 15.0 + L.phase) * w;
          let px = c0[0] + wdx * w * halfW + ndx * cup;
          let py = c0[1] + wdy * w * halfW + ndy * cup;
          let pz = c0[2] + wdz * w * halfW + ndz * cup;

          const amp = 0.05 + 0.12 * form.warp;
          const n1 = vnoise(px * 0.82 + L.seed, py * 0.72, pz * 0.82 + k * 1.7);
          const n2 = vnoise(py * 1.55 + L.seed * 2.3, px * 1.05, pz * 1.05);
          px += (n1 - 0.5) * amp;
          py += (n2 - 0.5) * amp * 0.72;
          pz += (n2 - 0.5) * amp;

          const o = v * 3;
          pos[o] = px;
          pos[o + 1] = py;
          pos[o + 2] = pz;
          edge[v] = Math.abs(w);
          layerA[v] = k / (nL - 1);
          uA[v] = u;
          toneA[v] = L.tone;
          v++;
        }
      }

      for (let i = 0; i < NU; i++) {
        for (let j = 0; j < NV; j++) {
          const a = base + i * (NV + 1) + j;
          const b = a + (NV + 1);
          index[ii++] = a; index[ii++] = b; index[ii++] = a + 1;
          index[ii++] = b; index[ii++] = b + 1; index[ii++] = a + 1;
        }
      }
    }

    return { pos, edge, layer: layerA, u: uA, tone: toneA, index };
  }

  _computeNormals(pos, index) {
    const THREE = this.THREE;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeVertexNormals();
    const n = geo.attributes.normal.array;
    geo.dispose();
    return n;
  }

  /** Bake the in-flight blend into the base buffers so a new weather front can
      start from exactly what is on screen. Runs once per weather change. */
  _bakeSculpture() {
    if (!this.sculpture || this._morph <= 1e-4) return;
    const attrs = this.sculpture.geometry.attributes;
    const pos = attrs.position.array;
    const next = attrs.aPosNext.array;
    const nrm = attrs.normal.array;
    const nnext = attrs.aNrmNext.array;
    const m = this._morph;
    // match the shader's smoothstep so a fast weather switch cannot jump
    const t = m * m * (3 - 2 * m);
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += (next[i] - pos[i]) * t;
      pos[i + 1] += (next[i + 1] - pos[i + 1]) * t;
      pos[i + 2] += (next[i + 2] - pos[i + 2]) * t;
      let x = nrm[i] + (nnext[i] - nrm[i]) * t;
      let y = nrm[i + 1] + (nnext[i + 1] - nrm[i + 1]) * t;
      let z = nrm[i + 2] + (nnext[i + 2] - nrm[i + 2]) * t;
      const l = Math.hypot(x, y, z) || 1;
      nrm[i] = x / l; nrm[i + 1] = y / l; nrm[i + 2] = z / l;
    }
    this._morph = 0;
    attrs.position.needsUpdate = true;
    attrs.normal.needsUpdate = true;
  }

  _setSculptureShape(form, instant) {
    if (!this.sculpture) return;
    const shape = sculptureShape(form);
    const data = this._sculptureData(shape, form);
    const normals = this._computeNormals(data.pos, data.index);
    const attrs = this.sculpture.geometry.attributes;

    if (instant) {
      attrs.position.array.set(data.pos);
      attrs.normal.array.set(normals);
      attrs.aPosNext.array.set(data.pos);
      attrs.aNrmNext.array.set(normals);
      this._morph = 1;
    } else {
      this._bakeSculpture();
      attrs.aPosNext.array.set(data.pos);
      attrs.aNrmNext.array.set(normals);
      this._morph = 0;
    }
    attrs.position.needsUpdate = true;
    attrs.normal.needsUpdate = true;
    attrs.aPosNext.needsUpdate = true;
    attrs.aNrmNext.needsUpdate = true;
    this.fluidMat.uniforms.uMorph.value = this._morph;
  }

  /* Precision fibre optics: hair-thin strands following the same helix
     direction as the ribbons, bright packets travelling outward. One
     LineSegments draw call. */
  _buildFibers() {
    const THREE = this.THREE;
    const STRANDS = 8;
    const STEPS = 40;
    const segs = STRANDS * STEPS;
    const pos = new Float32Array(segs * 2 * 3);
    const tA = new Float32Array(segs * 2);
    const seedA = new Float32Array(segs * 2);
    let o = 0;

    for (let s = 0; s < STRANDS; s++) {
      const ph = (s / STRANDS) * TAU + 0.4;
      const rBase = 0.88 + (s % 4) * 0.07;
      const height = 4.0;
      const turns = 1.10 + (s % 3) * 0.035;
      const seed = hash1(s * 3.77 + 1.3);

      for (let i = 0; i < STEPS; i++) {
        for (let e = 0; e < 2; e++) {
          const t = (i + e) / STEPS;
          const flare = Math.pow(Math.max(Math.sin(Math.PI * t), 0), 0.62);
          const rr = rBase * (0.86 + 0.22 * flare) * (1 + 0.04 * Math.sin(t * 11 + ph));
          const a = ph + turns * t * TAU;
          const px = Math.cos(a) * rr;
          const pz = Math.sin(a) * rr;
          const py = (t - 0.5) * height + 0.06 * Math.sin(t * TAU * 2.0 + ph);
          pos[o] = px + (vnoise(px, py, pz) - 0.5) * 0.12;
          pos[o + 1] = py;
          pos[o + 2] = pz + (vnoise(pz, py, px) - 0.5) * 0.12;
          tA[o / 3] = t;
          seedA[o / 3] = seed;
          o += 3;
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aT', new THREE.BufferAttribute(tA, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seedA, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4.2);

    this.fiberMat = new THREE.ShaderMaterial({
      vertexShader: SH.fiberVert,
      fragmentShader: SH.fiberFrag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.9 },
        uLean: { value: new THREE.Vector2(0, 0) },
        uSwell: { value: 0.8 },
        uIce: { value: new THREE.Color(0x8fdcff) },
        uLime: { value: new THREE.Color(0xccff00) },
        uCursor: { value: new THREE.Vector3(0, 0, 6) }
      }
    });

    this.fibers = new THREE.LineSegments(geo, this.fiberMat);
    this.fibers.renderOrder = 11;
    this.fibers.frustumCulled = false;
    this.world.add(this.fibers);
  }

  _buildCore() {
    const THREE = this.THREE;
    this.coreMat = new THREE.ShaderMaterial({
      vertexShader: SH.coreVert,
      fragmentShader: SH.coreFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.9 },
        uIce: { value: new THREE.Color(0x8fdcff) },
        uLime: { value: new THREE.Color(0xccff00) },
        uFocus: { value: 0 }
      }
    });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 3), this.coreMat);
    this.core.position.y = 0.05;
    this.core.renderOrder = 12;
    this.world.add(this.core);

    this.glowMat = new THREE.SpriteMaterial({
      map: this.softTexture,
      color: new THREE.Color(0x8fdcff),
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.position.y = 0.05;
    this.glow.scale.setScalar(1.25);
    this.glow.renderOrder = 9;
    this.world.add(this.glow);
  }

  _buildParticles() {
    const THREE = this.THREE;
    const MAX = 100000;
    const positions = new Float32Array(MAX * 3);
    const seeds = new Float32Array(MAX * 4);
    for (let i = 0; i < MAX; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      /* V4.6.5: the dust is a shell around the sculpture, not a sphere that
         fills the frame. Nearly all of it sits in the ribbon band. */
      const r = 0.62 + Math.pow(Math.random(), 0.70) * 1.55;
      const y = (Math.random() * 2 - 1) * 2.05;
      /* V4.6.4: a gentle helical bias in the cloud, so the dust reads as
         part of the sculpture's rotation instead of a random sphere. */
      const a = Math.random() * TAU + (y / 2.1) * 0.75;
      positions[i3] = Math.cos(a) * r;
      positions[i3 + 1] = y;
      positions[i3 + 2] = Math.sin(a) * r;
      seeds[i4] = Math.random();
      seeds[i4 + 1] = Math.random();
      seeds[i4 + 2] = Math.random();
      seeds[i4 + 3] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 4);

    this.particlesMat = new THREE.ShaderMaterial({
      vertexShader: SH.particleVert,
      fragmentShader: SH.particleFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 1.9 },
        uPixelRatio: { value: 1 },
        uTurb: { value: 0.8 },
        uFlow: { value: 0.9 },
        uWind: { value: 0.3 },
        uWindDir: { value: new THREE.Vector2(-0.7, -0.7) },
        uPointer: { value: new THREE.Vector3(0, 0, 6) },
        uShock: { value: new THREE.Vector4(-999, -999, -999, -1) },
        uIntro: { value: this.introEase },
        uFall: { value: 0 },
        uDensity: { value: 1 },
        uGather: { value: 0 },
        uDisturb: { value: 0 },
        uPointerVel: { value: new THREE.Vector2(0, 0) },
        uPitch: { value: TAU * 1.2 },
        uRadius: { value: 1.0 },
        uWaist: { value: 0.9 },
        uColorA: { value: new THREE.Color(0x8fdcff) },
        uColorB: { value: new THREE.Color(0xccff00) }
      }
    });

    this.particles = new THREE.Points(geo, this.particlesMat);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 10;
    this.world.add(this.particles);
  }

  _buildFog() {
    const THREE = this.THREE;
    // Fewer, smaller, closer to the floor: mist collects under the sculpture
    // instead of veiling the whole frame in grey.
    const COUNT = 36;
    const positions = new Float32Array(COUNT * 3);
    const seeds = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * 4.8;
      positions[i * 3 + 1] = -1.9 + Math.random() * 2.5;
      positions[i * 3 + 2] = -5.2 + Math.random() * 4.4;
      seeds[i * 2] = Math.random();
      seeds[i * 2 + 1] = 0.4 + Math.random() * 0.8;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));

    this.fogMat = new THREE.ShaderMaterial({
      vertexShader: SH.fogVert,
      fragmentShader: SH.fogFrag,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: 92 },
        uPixelRatio: { value: 1 },
        uMap: { value: this.softTexture },
        uColor: { value: new THREE.Color(0x8fdcff) },
        uOpacity: { value: 0.09 },
        uIntro: { value: this.introEase }
      }
    });
    this.fog = new THREE.Points(geo, this.fogMat);
    this.fog.frustumCulled = false;
    this.fog.renderOrder = 7;
    this.world.add(this.fog);
  }

  _buildShocks() {
    const THREE = this.THREE;
    this.shocks = [];
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SH.shockVert,
        fragmentShader: SH.shockFrag,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uOpacity: { value: 0 },
          uColor: { value: new THREE.Color(0xccff00) }
        }
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.visible = false;
      mesh.renderOrder = 30;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.shocks.push({ mesh, mat, age: -1, life: 1.15 });
    }
  }

  /* ------------------------------------------------------------- quality */

  _applyQuality(info) {
    if (!this.renderer || !this.post) return;
    const preset = (info && info.preset) || PRESETS[(info && info.tier) || 'HIGH'] || PRESETS.HIGH;
    this._currentPreset = preset;
    this._dpr = effectiveDpr(preset, (info && info.scale) || 1, window.devicePixelRatio || 1);
    this._particleCount = preset.particles;
    this._shockLimit = preset.shock || 1;

    if (this.particles) this.particles.geometry.setDrawRange(0, this._particleCount);
    // Fewer large additive fog sprites = less overdraw on the small tiers.
    if (this.fog) this.fog.geometry.setDrawRange(0, preset.fogParticles || 36);
    this.post.setQuality(preset);
    this._applyWeather(this.weather);
    this._resize(true);

    this.onTier({
      tier: info && info.tier ? info.tier : preset.key,
      mode: info && info.mode ? info.mode : 'AUTO',
      auto: !!(info && info.auto),
      scale: info && info.scale ? info.scale : 1,
      dpr: this._dpr,
      particles: this._particleCount
    });
  }

  setMode(mode) {
    if (!this.quality) return null;
    const state = this.quality.setMode(mode);
    return state;
  }

  snapshot() {
    if (!this.quality) return null;
    const buf = this.renderer ? this.renderer.getDrawingBufferSize(this._bufSize) : { x: 0, y: 0 };
    const s = this.quality.snapshot(this.renderer, buf, this._particleCount);
    s.fps = this.reduced ? 0 : this._fps;
    return s;
  }

  /* -------------------------------------------------------------- weather */

  setWeather(env) {
    this.weather = normalizeWeather(env);
    this._applyWeather(this.weather);
    // reduced-motion users get one settled frame per weather change, not a loop
    if (this.reduced && this._ready) this._renderOnce();
  }

  _applyWeather(w) {
    if (!this.THREE || !this.particlesMat) return;
    const THREE = this.THREE;
    const temp = w.temp == null ? 18 : w.temp;
    const hum = w.hum == null ? 55 : clamp(w.hum, 0, 100);
    const wind = w.wind == null ? 6 : clamp(w.wind, 0, 80);
    const dir = w.dir == null ? 240 : w.dir;

    const COLD = new THREE.Color(0x86d8ff);
    const MID = new THREE.Color(0xe6f2ed);
    const WARM = new THREE.Color(0xffb36b);
    const LIME = new THREE.Color(0xccff00);
    const AMBER = new THREE.Color(0xff7a3c);

    let tint;
    if (temp <= 18) {
      tint = COLD.clone().lerp(MID, clamp((temp + 10) / 28, 0, 1));
    } else {
      tint = MID.clone().lerp(WARM, clamp((temp - 18) / 18, 0, 1));
    }
    const accent = LIME.clone().lerp(AMBER, clamp((temp - 24) / 14, 0, 1) * 0.75);

    const FORM = {
      // fluid = how much the sheets twist and swell, fibre = optic brightness
      clear: { fluid: 0.58, fibre: 0.60, turb: 0.62, fog: 0.5, core: 1.0, flow: 0.8, psize: 1.0 },
      clouds: { fluid: 0.40, fibre: 0.45, turb: 0.95, fog: 0.8, core: 0.65, flow: 0.65, psize: 1.15 },
      rain: { fluid: 0.70, fibre: 0.72, turb: 1.25, fog: 0.95, core: 0.8, flow: 1.65, psize: 0.92 },
      snow: { fluid: 0.34, fibre: 0.50, turb: 0.7, fog: 1.0, core: 0.9, flow: 0.42, psize: 1.55 },
      storm: { fluid: 0.95, fibre: 0.95, turb: 1.65, fog: 1.05, core: 1.18, flow: 1.95, psize: 1.1 },
      fog: { fluid: 0.22, fibre: 0.30, turb: 0.4, fog: 1.45, core: 0.45, flow: 0.28, psize: 1.3 },
      default: { fluid: 0.55, fibre: 0.58, turb: 0.75, fog: 0.7, core: 0.9, flow: 0.9, psize: 1.0 }
    };
    const form = FORM[w.wx] || FORM.default;
    const preset = this._currentPreset || PRESETS.HIGH;
    const windU = clamp(wind / 34, 0, 1);
    const humN = hum / 100;
    const wf = weatherForm(w);
    this.windU = windU;
    this.humN = humN;
    this.wetN = wf.wetN;
    this.cloudN = wf.cloudN;
    this.hazeN = clamp(form.fog / 1.5, 0, 1);
    this.tempWarm = clamp((temp - 18) / 18, -1, 1);
    this._form = form;
    this.tint = tint;
    this.accent = accent;

    const dirRad = (dir * Math.PI) / 180;
    const windDir = new THREE.Vector2(-Math.sin(dirRad), -Math.cos(dirRad));

    /* Structural frontier: morph the ribbons only when a sculpting field
       really changed. Colour and particle uniforms still update every call. */
    const sig = shapeSignature(w);
    if (this.sculpture && sig !== this._shapeSig) {
      this._shapeSig = sig;
      this._setSculptureShape(wf, this.reduced || !this._ready);
    }

    const pu = this.particlesMat.uniforms;
    /* snow reads as larger soft flakes, rain as a finer, faster grain */
    const flakeK = w.wx === 'snow' ? 1.35
      : (w.wx === 'rain' || w.wx === 'storm') ? 0.90
        : w.wx === 'fog' ? 1.12 : 1.0;
    pu.uSize.value = 1.9 * form.psize * flakeK;
    pu.uTurb.value = form.turb * (0.6 + windU * 0.9);
    pu.uFlow.value = form.flow * (0.55 + windU * 1.15);
    pu.uWind.value = 0.2 + windU;
    pu.uWindDir.value.copy(windDir);
    /* Precipitation direction: rain/storm fall, snow drifts, clear air holds. */
    const fallBase = w.wx === 'snow' ? 0.14
      : w.wx === 'rain' ? 0.90
        : w.wx === 'storm' ? 1.35
          : w.wx === 'fog' ? 0.04 : 0.0;
    pu.uFall.value = fallBase * (0.55 + wf.wetN * 0.90);
    pu.uColorA.value.copy(tint).lerp(new THREE.Color(0xbfefff), 0.3);
    /* The lime end of the field is pulled toward cool steel: a green minority,
       never a fluorescent majority. */
    pu.uColorB.value.copy(accent).lerp(new THREE.Color(0x9fc4d0), 0.42);

    /* One shape table per weather update, shared by the camera, the film and
       the particle field so posture, pitch and motion never disagree. */
    const shape = sculptureShape(wf);
    const body = shape[0];
    pu.uPitch.value = body.twist;
    pu.uRadius.value = body.radius;
    pu.uWaist.value = body.waist;

    /* Density follows cloud, humidity and precipitation. The shader collapses
       the surplus to zero size and the draw range shrinks too, so a clear day
       costs less vertex work than a storm. */
    const dens = clamp(0.34 + wf.cloudN * 0.26 + humN * 0.22 + wf.wetN * 0.18, 0.30, 1.0);
    this._density = dens;
    pu.uDensity.value = dens;
    if (this.particles && this._particleCount) {
      const n = Math.round(this._particleCount * (0.50 + 0.50 * dens));
      this.particles.geometry.setDrawRange(0, Math.min(this._particleCount, Math.max(600, n)));
    }

    if (this.fluidMat) {
      const fu = this.fluidMat.uniforms;
      fu.uIce.value.copy(tint);
      fu.uLime.value.copy(accent);
      fu.uFlow.value = 0.55 + windU * 1.7;
      fu.uGlow.value = 0.42 + form.fluid * 0.55;
      fu.uWindDir.value.copy(windDir);
      fu.uAir.value = windU;
      fu.uTemp.value = this.tempWarm;
      fu.uHum.value = humN;
      fu.uHaze.value = this.hazeN;
      fu.uWet.value = wf.wetN;
      fu.uCloud.value = wf.cloudN;
      fu.uHarm.value.set(shape[0].harm, shape[1].harm, shape[2].harm);
      fu.uAmp.value.set(shape[0].amp, shape[1].amp, shape[2].amp);
      fu.uCycPhase.value.set(shape[0].cycPhase, shape[1].cycPhase, shape[2].cycPhase);
      fu.uBreath.value.set(shape[0].breath, shape[1].breath, shape[2].breath);
      fu.uHeave.value.set(shape[0].heave, shape[1].heave, shape[2].heave);
      fu.uFlowDir.value.set(shape[0].flow, shape[1].flow, shape[2].flow);
    }
    if (this.fiberMat) {
      const fb = this.fiberMat.uniforms;
      fb.uIce.value.copy(tint);
      fb.uLime.value.copy(accent);
      fb.uLean.value.set(wf.leanX, wf.leanZ);
      fb.uSwell.value = wf.swell;
      fb.uCursor.value.copy(this.worldPointer);
      // eight strands at low luminance: the flow interaction stays, the glare goes.
      fb.uOpacity.value = (0.30 + form.fibre * 0.50) * 0.55;
    }
    if (this.coreMat) {
      this.coreMat.uniforms.uIce.value.copy(tint);
      this.coreMat.uniforms.uLime.value.copy(accent);
      /* temperature raises/lowers the core slightly: cold is dimmer and
         bluer, warm is brighter without turning the piece amber */
      const tempLift = 0.88 + 0.20 * (this.tempWarm * 0.5 + 0.5);
      this._coreBaseOpacity = clamp(form.core * tempLift, 0, 1.35);
      this.coreMat.uniforms.uOpacity.value = this._coreBaseOpacity;
    }
    if (this.glowMat) {
      this.glowMat.color.copy(tint);
      this._glowBaseOpacity = 0.075 * form.core * (0.86 + 0.26 * (this.tempWarm * 0.5 + 0.5));
      this.glowMat.opacity = this._glowBaseOpacity;
    }
    if (this.glassMats) {
      this.glassMats.forEach((m) => {
        m.uniforms.uIce.value.copy(tint);
        m.uniforms.uLime.value.copy(accent);
        m.uniforms.uHum.value = humN;
        m.uniforms.uHaze.value = this.hazeN;
      });
    }
    if (this.bgMat) {
      // deep space: colour only in the core halo and the aurora sliver
      const bu = this.bgMat.uniforms;
      bu.uColorB.value.copy(tint).multiplyScalar(0.10);
      bu.uColorC.value.copy(accent).multiplyScalar(0.10).add(
        tint.clone().multiplyScalar(0.05)
      );
      bu.uDensity.value = (0.30 + humN * 0.24 + this.cloudN * 0.10) * form.fog;
    }
    if (this.floorMat) {
      this.floorMat.uniforms.uAccent.value.copy(accent).multiplyScalar(0.8);
    }
    if (this.fogMat) {
      this.fogMat.uniforms.uColor.value.copy(tint).lerp(new THREE.Color(0xffffff), 0.18);
      this.fogMat.uniforms.uOpacity.value = (0.05 + humN * 0.045) * preset.fog * form.fog;
    }
    if (this.limeLight) this.limeLight.color.copy(accent);
    if (this.accentRingMat) this.accentRingMat.color.copy(accent).multiplyScalar(0.50);
    if (this.shocks) {
      this.shocks.forEach((s) => s.mat.uniforms.uColor.value.copy(accent));
    }
  }

  /* --------------------------------------------------------------- resize */

  _resize(force) {
    if (!this.renderer || !this.post) return false;
    const rect = this.stage.getBoundingClientRect();
    this._stageRect = rect;
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = this._dpr || 1;
    if (!force && w === this._w && h === this._h && dpr === this._lastDpr) return false;
    this._w = w;
    this._h = h;
    this._lastDpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    if (this.world) {
      let fit = 1;
      if (h < 330) fit = 0.78;
      else if (h < 430) fit = 0.86;
      else if (h < 560) fit = 0.93;
      if (w / h < 0.92) fit *= 0.84;
      this.world.scale.setScalar(fit);
    }

    const buf = this.renderer.getDrawingBufferSize(this._bufSize);
    this.post.setSize(buf.x, buf.y);
    if (this.particlesMat) this.particlesMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    if (this.fogMat) this.fogMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();

    if (this.reduced && this._ready) this._renderOnce();
    return true;
  }

  resize() {
    this._resize(true);
  }

  /* ------------------------------------------------------------ animation */

  start() {
    this.active = true;
    if (this.reduced || this.disposed || !this._ready || document.hidden || this.running) {
      if (this.reduced && this._ready) this._renderOnce();
      return;
    }
    this.running = true;
    this._last = performance.now();
    this._statsAt = this._last;
    this._frames = 0;
    this._frameSum = 0;
    this._raf = requestAnimationFrame(this._loop);
  }

  stop() {
    if (this.drag.active || this._holdTimer) this._pointerCancel();
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  setActive(active) {
    this.active = !!active;
    if (this.active) {
      /* The cover may have released its render targets while it was hidden. */
      if (this.post) this.post.resume();
      this.start();
    } else {
      this.stop();
      /* Hidden cover: keep geometry/materials (instant re-entry) but hand the
         render-target pool back instead of holding it for the whole visit. */
      if (this.post) this.post.suspend();
    }
  }

  setReduced(reduced) {
    this.reduced = !!reduced;
    if (this.reduced) {
      this._pointerCancel();
      this._pointerInside = false;
      this.focusTarget = 0;
      this.stop();
      this.intro = 1;
      this.introEase = 1;
      this._renderOnce();
      this._setStatus('reduced');
    } else {
      this.intro = 0;
      this.introEase = 0;
      this._setStatus('live');
      if (this.active) this.start();
    }
  }

  _loop(now) {
    if (!this.running) return;
    this._raf = requestAnimationFrame(this._loop);
    const raw = Math.max(1, Math.min(80, now - (this._last || now - 16.7)));
    this._last = now;
    const dt = Math.min(0.05, raw / 1000);
    try {
      this._step(dt, raw, now);
    } catch (err) {
      this.stop();
      this._setStatus('static', { reason: 'render-error' });
      if (window.console && console.error) console.error('[V4] render stopped:', err);
    }
  }

  _step(dt, raw, now) {
    this.time += dt;
    this.intro = Math.min(1, this.intro + dt / this.introDuration);
    this.introEase = 1 - Math.pow(1 - this.intro, 3);
    this.exitBoost = damp(this.exitBoost, 0, 2.2, dt);
    this.kick = Math.max(0, this.kick - dt * 2.2);
    /* While dragging, the hand owns the sculpture: keep the camera parallax
       still so rotation reads cleanly, then hand the pointer back on release. */
    const lookX = this.drag.active ? 0 : this.ptTarget.x;
    const lookY = this.drag.active ? 0 : this.ptTarget.y;
    this.pt.x = damp(this.pt.x, lookX, 3.4, dt);
    this.pt.y = damp(this.pt.y, lookY, 3.4, dt);
    this.worldPointer.lerp(this.worldTarget, 1 - Math.exp(-4.2 * dt));
    this.focus = damp(this.focus, this.focusTarget, 6, dt);
    this.tension.amt = damp(this.tension.amt, this.tensionTarget.amt, 5, dt);
    this.tension.x = damp(this.tension.x, this.tensionTarget.x, 7, dt);
    this.tension.y = damp(this.tension.y, this.tensionTarget.y, 7, dt);
    /* Particle interaction: gather follows the long press, disturbance decays
       on its own so a flick of the pointer leaves no residue. */
    this.gather = damp(this.gather, this.gatherTarget, 4.6, dt);
    this.disturb = damp(this.disturb, 0, 3.2, dt);
    this.ptrVel.x = damp(this.ptrVel.x, 0, 5.5, dt);
    this.ptrVel.y = damp(this.ptrVel.y, 0, 5.5, dt);

    /* Orbit inertia: only coasts when the hand is off the piece. */
    if (!this.drag.active) {
      this.orbitTarget.yaw = clamp(this.orbitTarget.yaw + this.orbitVel.yaw * dt, -1.05, 1.05);
      this.orbitTarget.pitch = clamp(this.orbitTarget.pitch + this.orbitVel.pitch * dt, -0.16, 0.22);
      const decay = Math.exp(-2.6 * dt);
      this.orbitVel.yaw *= decay;
      this.orbitVel.pitch *= decay;
    }
    this.orbit.yaw = damp(this.orbit.yaw, this.orbitTarget.yaw, 6.2, dt);
    this.orbit.pitch = damp(this.orbit.pitch, this.orbitTarget.pitch, 6.2, dt);

    this._updateCamera(dt);
    this._updateShocks(dt);
    this._updateUniforms(dt);

    this.renderer.info.reset();
    this.post.render(this.scene, this.camera, {
      time: this.time,
      intro: this.introEase,
      focus: Math.max(3.5, this._camPos.length() - 0.4)
    });

    this._collectStats(raw, now);
    this.quality.update(raw, now);
  }

  _renderOnce() {
    if (!this.post || !this.scene) return;
    this.intro = 1;
    this.introEase = 1;
    this.worldPointer.copy(this.worldTarget);
    this._updateCamera(1);
    this._updateShocks(0);
    this._updateUniforms(0);
    this.renderer.info.reset();
    this.post.render(this.scene, this.camera, {
      time: this.time,
      intro: 1,
      focus: Math.max(3.5, this._camPos.length() - 0.4)
    });
    this._fps = 0;
    this._emitStats();
  }

  _updateCamera(dt) {
    const ease = this.introEase;
    /* V4.6.6: a little closer, so the fuller body owns more of the stage. */
    const targetZ = 10.8 - 3.10 * ease - this.dolly - this.exitBoost * 0.9;
    this._camPos.x = damp(this._camPos.x, this.pt.x * 0.55, 3.2, dt);
    this._camPos.y = damp(this._camPos.y, 0.18 + this.pt.y * 0.34, 3.2, dt);
    this._camPos.z = damp(this._camPos.z, targetZ, ease < 1 ? 2.6 : 4.2, dt);
    this.camera.position.copy(this._camPos);
    this.camera.lookAt(0, 0.06 + this.pt.y * 0.08, 0);
    this.camera.rotation.z = this.pt.x * 0.012;
    if (this.kick > 0.001) {
      this.camera.position.x += Math.sin(this.time * 83) * this.kick * 0.03;
      this.camera.position.y += Math.cos(this.time * 71) * this.kick * 0.02;
    }
  }

  _updateShocks(dt) {
    let recent = null;
    for (let i = 0; i < this.shocks.length; i++) {
      const s = this.shocks[i];
      if (s.age < 0) continue;
      s.age += dt;
      const k = s.age / s.life;
      if (k >= 1) {
        s.age = -1;
        s.mesh.visible = false;
        continue;
      }
      s.mesh.quaternion.copy(this.camera.quaternion);
      const scale = 0.8 + k * 5.8;
      s.mesh.scale.set(scale, scale, scale);
      /* V4.6.6: a ripple in the air, not a game shockwave. */
      s.mat.uniforms.uOpacity.value = clamp(Math.pow(1 - k, 1.55) * 0.30, 0, 1);
      recent = s;
    }
    this._shockRecent = recent;
  }

  _updateUniforms(dt) {
    const camera = this.camera;
    const time = this.time;
    const intro = this.introEase;
    const reveal = this.intro;
    /* Staged generation: seed first, then the orbit, then glass, then blades. */
    const coreIn = smoothstep(0.02, 0.30, reveal);
    const orbitIn = smoothstep(0.06, 0.44, reveal);
    const glassIn = smoothstep(0.26, 0.72, reveal);
    const particleIn = smoothstep(0.02, 0.50, reveal);

    const pu = this.particlesMat.uniforms;
    pu.uTime.value = time;
    pu.uIntro.value = particleIn;
    pu.uPixelRatio.value = this.renderer.getPixelRatio();
    pu.uPointer.value.copy(this.worldPointer);
    pu.uGather.value = this.gather;
    pu.uDisturb.value = this.disturb;
    pu.uPointerVel.value.set(this.ptrVel.x, this.ptrVel.y);
    if (this._shockRecent) {
      const s = this._shockRecent;
      pu.uShock.value.set(s.mesh.position.x, s.mesh.position.y, s.mesh.position.z, clamp(s.age / s.life, 0, 1));
    } else if (pu.uShock.value.w >= 0) {
      pu.uShock.value.w = -1;
    }

    if (this.fluidMat) {
      const fu = this.fluidMat.uniforms;
      fu.uTime.value = time;
      fu.uReveal.value = reveal;
      fu.uCursor.value.copy(this.worldPointer);
      fu.uCursorAmt.value = this._pointerInside ? 1 : 0;
      fu.uFocus.value = this.focus;
      fu.uTension.value.set(this.tension.x, this.tension.y, this.tension.amt);
      // weather morph runs on a fixed ~1.6s cadence; the shader smooth-steps it
      if (this._morph < 1 && dt > 0) {
        this._morph = Math.min(1, this._morph + dt / 1.6);
        fu.uMorph.value = this._morph;
      }
    }
    if (this.fiberMat) {
      this.fiberMat.uniforms.uTime.value = time;
      this.fiberMat.uniforms.uCursor.value.copy(this.worldPointer);
    }
    if (this.coreMat) this.coreMat.uniforms.uFocus.value = this.focus;
    if (this.coreMat) this.coreMat.uniforms.uTime.value = time;
    if (this.bgMat) {
      this.bgMat.uniforms.uTime.value = time;
      this.bgMat.uniforms.uIntro.value = intro;
    }
    if (this.floorMat) {
      this.floorMat.uniforms.uTime.value = time;
      this.floorMat.uniforms.uIntro.value = intro;
    }
    if (this.fogMat) {
      this.fogMat.uniforms.uTime.value = time;
      this.fogMat.uniforms.uIntro.value = intro;
    }
    if (this.glassMats) {
      this.glassMats.forEach((m) => {
        m.uniforms.uTime.value = time;
        m.uniforms.uOpacity.value = (m.userData.baseOpacity || 0) * glassIn;
      });
    }

    if (this.ringA) {
      // One slow metal orbit and one lime hairline: instruments, not decoration.
      const w = 1 + this.windU;
      this.ringA.rotation.z = 0.24 + time * 0.022 * w;
      this.accentRing.rotation.z = 1.28 - time * 0.030;
      this.ringGroup.rotation.y = Math.sin(time * 0.09) * 0.08 + this.pt.x * 0.03;
      this.ringGroup.rotation.x = 0.06 + Math.sin(time * 0.07) * 0.014 - this.pt.y * 0.014;
      this.ringGroup.scale.setScalar(0.94 + 0.06 * orbitIn);
      /* V4.6.7: the rails are a frame for the water, not a second subject */
      this.metalMat.opacity = orbitIn * 0.46;
      this.accentRingMat.opacity = orbitIn * 0.26;
    }
    if (this.core) {
      const beat = 1 + Math.sin(time * 1.9) * 0.035;
      const focus = this.focus;
      this.core.scale.setScalar(beat * (0.62 + 0.38 * coreIn) * (1 + 0.10 * focus));
      this.glow.scale.setScalar(
        (0.98 + 0.57 * coreIn) * (1 + 0.16 * focus) + Math.sin(time * 1.15) * 0.06
      );
      this.glowMat.opacity = this._glowBaseOpacity * (0.30 + 0.70 * coreIn) * (1 + 0.40 * focus);
      if (this.coreMat) {
        this.coreMat.uniforms.uOpacity.value =
          this._coreBaseOpacity * (0.55 + 0.45 * coreIn) * (1 + 0.14 * focus);
      }
    }
    this.world.rotation.z = Math.sin(time * 0.1) * 0.012;
    // a slow orbit of the whole installation: parallax without touching the
    // pointer response, and the glass shell keeps catching new reflections
    this.world.rotation.y = Math.sin(time * 0.075) * 0.055 + this.orbit.yaw;
    this.world.rotation.x = this.orbit.pitch;
  }

  _collectStats(raw, now) {
    this._frames++;
    this._frameSum += raw;
    if (now - this._statsAt < 520) return;
    this._fps = (this._frames * 1000) / Math.max(1, this._frameSum);
    this._frames = 0;
    this._frameSum = 0;
    this._statsAt = now;
    this._emitStats();
  }

  _emitStats() {
    if (!this.quality || !this.renderer) return;
    const buf = this.renderer.getDrawingBufferSize(this._bufSize);
    const s = this.quality.snapshot(this.renderer, buf, this._particleCount);
    s.fps = this.reduced ? 0 : this._fps;
    s.frameMs = this.reduced || !this._fps ? 0 : 1000 / this._fps;
    s.reduced = this.reduced;
    this.onStats(s);
  }

  /* ---------------------------------------------------------- interaction */

  _bind() {
    this.cover = this.stage.closest('#boot-screen') || this.stage;
    this._h = {
      move: (e) => this._pointerMove(e),
      down: (e) => this._pointerDown(e),
      up: (e) => this._pointerUp(e),
      cancel: (e) => this._pointerCancel(e),
      leave: () => this._pointerLeave(),
      wheel: (e) => this._wheel(e)
    };
    this._add(this.cover, 'pointermove', this._h.move, { passive: true });
    this._add(this.cover, 'pointerdown', this._h.down, { passive: true });
    this._add(this.cover, 'pointerup', this._h.up, { passive: true });
    this._add(this.cover, 'pointercancel', this._h.cancel, { passive: true });
    this._add(this.cover, 'lostpointercapture', this._h.cancel, { passive: true });
    this._add(this.cover, 'pointerleave', this._h.leave, { passive: true });
    this._add(this.cover, 'wheel', this._h.wheel, { passive: true });
    this._add(document, 'visibilitychange', this._visibility);
    this._add(window, 'resize', () => this._resize(false));
    this._add(window, 'pagehide', this._pageHide);
    this._add(window, 'pageshow', () => {
      if (this.disposed) return;
      if (this.reduced) this._renderOnce();
      else if (this.active && !document.hidden) this.start();
    });
    this._add(this.canvas, 'webglcontextlost', (e) => this._contextLostEvent(e), false);
    this._add(this.canvas, 'webglcontextrestored', () => this._contextRestoredEvent(), false);

    if ('ResizeObserver' in window) {
      this._ro = new ResizeObserver(() => this._resize(false));
      this._ro.observe(this.stage);
    }
  }

  _add(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this._listeners.push([target, type, fn, opts]);
  }

  _unbind() {
    this._clearHold();
    this._listeners.forEach((l) => l[0].removeEventListener(l[1], l[2], l[3]));
    this._listeners = [];
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
  }

  _pointerMove(e) {
    if (!this._ready || this.reduced) return;
    const r = this._stageRect || this.stage.getBoundingClientRect();
    if (!r || r.width < 2 || r.height < 2) return;
    const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    const ny = clamp(-(((e.clientY - r.top) / r.height) * 2 - 1), -1, 1);
    this.ptTarget.x = nx;
    this.ptTarget.y = ny;
    this._pointerInside = true;
    this.focusTarget = 1 - smoothstep(0.20, 0.55, Math.hypot(nx, ny));
    this._trackWorld(e.clientX, e.clientY, r);

    /* Pointer velocity in world-ish units: the particle field bends along the
       hand's motion, not only toward its position. */
    if (this._ptLastX != null) {
      const vx = ((e.clientX - this._ptLastX) / r.width) * 6;
      const vy = (-(e.clientY - this._ptLastY) / r.height) * 6;
      const sp = Math.hypot(vx, vy);
      this.ptrVel.x += (clamp(vx, -3, 3) - this.ptrVel.x) * 0.25;
      this.ptrVel.y += (clamp(vy, -3, 3) - this.ptrVel.y) * 0.25;
      this._ptSpeed = damp(this._ptSpeed, clamp(sp / 2.4, 0, 1), 9, 0.016);
      this.disturb = Math.max(this.disturb, clamp(sp / 2.4, 0, 1));
    }
    this._ptLastX = e.clientX;
    this._ptLastY = e.clientY;
    this._ptLastT = performance.now();

    if (this.drag.active) {
      const dx = e.clientX - this.drag.lastX;
      const dy = e.clientY - this.drag.lastY;
      const now = performance.now();
      const dt = Math.max(8, now - this.drag.lastT) / 1000;
      this.drag.lastX = e.clientX;
      this.drag.lastY = e.clientY;
      this.drag.lastT = now;
      if (Math.hypot(e.clientX - this.drag.startX, e.clientY - this.drag.startY) > 5) {
        this.drag.moved = true;
        this._clearHold();
      }
      if (this.drag.moved && !this.drag.long) {
        this.orbitTarget.yaw = clamp(this.orbitTarget.yaw - dx * 0.0042, -1.05, 1.05);
        this.orbitTarget.pitch = clamp(this.orbitTarget.pitch + dy * 0.0022, -0.16, 0.22);
        this.orbitVel.yaw = clamp((-dx * 0.0042 / dt) * 0.22, -2.4, 2.4);
        this.orbitVel.pitch = clamp((dy * 0.0022 / dt) * 0.18, -1.2, 1.2);
      }
      if (this.drag.long) {
        this.tensionTarget.x = clamp((e.clientX - this.drag.startX) / r.width * 2.4, -1, 1);
        this.tensionTarget.y = clamp(-(e.clientY - this.drag.startY) / r.height * 2.4, -1, 1);
      }
    }
  }

  _trackWorld(clientX, clientY, r) {
    const rect = r || this._stageRect || this.stage.getBoundingClientRect();
    if (!rect || rect.width < 2 || rect.height < 2) return;
    this._ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
      0
    );
    this._ndc.unproject(this.camera);
    this._ray.subVectors(this._ndc, this.camera.position).normalize();
    if (Math.abs(this._ray.z) < 0.0001) return;
    const t = -this.camera.position.z / this._ray.z;
    if (t <= 0 || t > 60) return;
    this._worldTmp.copy(this.camera.position).addScaledVector(this._ray, t);
    this.worldTarget.set(clamp(this._worldTmp.x, -3.6, 3.6), clamp(this._worldTmp.y, -2.8, 2.8), 0);
  }

  _pointerLeave() {
    if (this.drag.active) return;
    this._pointerInside = false;
    this._ptLastX = null;
    this._ptLastY = null;
    this.focusTarget = 0;
    this.ptTarget.x = 0;
    this.ptTarget.y = 0;
    this.worldTarget.set(0, 0, 6);
    this.gatherTarget = 0;
  }

  _wheel(e) {
    if (!this._ready || this.reduced) return;
    if (this.drag.active) return;
    if (Math.abs(e.deltaY) < 1) return;
    this.dolly = clamp(this.dolly + e.deltaY * 0.0011, -1.6, 1.8);
  }

  _pointerDown(e) {
    if (!this._ready || this.reduced || (e.button != null && e.button !== 0)) return;
    if (this.drag.active) return;
    const t = e.target;
    if (t && t.closest && t.closest('a, button, input, textarea, select, .v4-perf')) return;
    const now = performance.now();
    this.drag.active = true;
    this.drag.startX = this.drag.lastX = e.clientX;
    this.drag.startY = this.drag.lastY = e.clientY;
    this.drag.startT = this.drag.lastT = now;
    this.drag.moved = false;
    this.drag.long = false;
    this.orbitVel.yaw = 0;
    this.orbitVel.pitch = 0;
    try {
      if (this.cover.setPointerCapture) this.cover.setPointerCapture(e.pointerId);
    } catch (err) { /* capture is an enhancement */ }
    this._clearHold();
    /* Touch and mouse share the same path; a still press becomes a tension
       breath after a short, deliberate hold. */
    this._holdTimer = window.setTimeout(() => this._beginHold(), 340);
    const r = this._stageRect || this.stage.getBoundingClientRect();
    this._trackWorld(e.clientX, e.clientY, r);
    this._pointerInside = true;
    if (r && r.width > 2 && r.height > 2) {
      const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      const ny = clamp(-(((e.clientY - r.top) / r.height) * 2 - 1), -1, 1);
      this.focusTarget = 1 - smoothstep(0.20, 0.55, Math.hypot(nx, ny));
    }
  }

  _beginHold() {
    this._holdTimer = 0;
    if (!this.drag.active || this.drag.moved) return;
    this.drag.long = true;
    this.tensionTarget.amt = 1;
    this.tensionTarget.x = 0;
    this.tensionTarget.y = 0;
    this.gatherTarget = 1;
    this.kick = Math.min(0.05, this.kick + 0.02);
  }

  _clearHold() {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = 0;
    }
  }

  _pointerUp(e) {
    if (!this.drag.active) return;
    const wasLong = this.drag.long;
    const moved = this.drag.moved;
    const elapsed = performance.now() - this.drag.startT;
    const r = this._stageRect || this.stage.getBoundingClientRect();
    const outside = !!r && r.width > 2 && r.height > 2
      && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    this._clearHold();
    this.drag.active = false;
    this.drag.long = false;
    this.gatherTarget = 0;
    try {
      if (this.cover.releasePointerCapture) this.cover.releasePointerCapture(e.pointerId);
    } catch (err) { /* already released */ }
    if (outside) this._pointerLeave();
    if (wasLong) {
      this.tensionTarget.amt = 0;
      this.tensionTarget.x = 0;
      this.tensionTarget.y = 0;
    } else if (!outside && !moved && elapsed < 520) {
      /* A tap is still the old ripple: a small punctuation, not a control. */
      this._tap(e.clientX, e.clientY);
    }
  }

  _pointerCancel() {
    this._clearHold();
    this.drag.active = false;
    this.drag.long = false;
    /* A cancelled gesture must not leave the field gathered or bent. */
    this.gatherTarget = 0;
    this.gather = 0;
    this.disturb = 0;
    this.ptrVel.x = 0;
    this.ptrVel.y = 0;
    this._ptLastX = null;
    this._ptLastY = null;
    this.tensionTarget.amt = 0;
    this.tensionTarget.x = 0;
    this.tensionTarget.y = 0;
  }

  _tap(clientX, clientY) {
    const now = performance.now();
    if (now - this._lastShockAt < 260) return;
    this._lastShockAt = now;
    const r = this._stageRect || this.stage.getBoundingClientRect();
    this._trackWorld(clientX, clientY, r);
    this._triggerShock(this.worldTarget);
    this.worldPointer.copy(this.worldTarget);
    this.kick = Math.min(0.1, this.kick + 0.06);
  }

  _triggerShock(pos) {
    if (!this.shocks || !this.shocks.length) return;
    const n = Math.max(1, Math.min(this._shockLimit, this.shocks.length));
    const s = this.shocks[this._shockCursor % n];
    this._shockCursor++;
    s.age = 0;
    s.mesh.visible = true;
    s.mesh.position.set(
      clamp(Number.isFinite(pos.x) ? pos.x : 0, -5, 5),
      clamp(Number.isFinite(pos.y) ? pos.y : 0, -4, 4),
      0
    );
    s.mesh.quaternion.copy(this.camera.quaternion);
    s.mesh.scale.setScalar(0.8);
    this._shockRecent = s;
  }

  exit() {
    this.exitBoost = 1;
    // Reuse the scratch vector: exit can fire during a scroll/animation frame.
    this._worldTmp.set(0, 0.1, 0);
    this._triggerShock(this._worldTmp);
  }

  /* -------------------------------------------------------------- events */

  _visibility() {
    if (document.hidden) this.stop();
    else if (this.active && !this.reduced) this.start();
  }

  _pageHide(e) {
    this.stop();
    if (!e.persisted) this.dispose();
  }

  _contextLostEvent(e) {
    e.preventDefault();
    this._contextLost = true;
    this.stop();
    this._setStatus('static', { reason: 'context-lost' });
  }

  _contextRestoredEvent() {
    if (!this._contextLost) return;
    this._contextLost = false;
    try {
      this._rebuild();
      this._setStatus(this.reduced ? 'reduced' : 'live', { reason: 'restored' });
      if (!this.reduced) this.start();
    } catch (err) {
      this._setStatus('static', { reason: 'restore-failed' });
    }
  }

  _rebuild() {
    const st = this.quality ? this.quality.state : null;
    if (this.post) {
      this.post.dispose();
      this.post = null;
    }
    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (Array.isArray(o.material)) o.material.forEach(disposeMaterial);
          else disposeMaterial(o.material);
        }
      });
      this.scene.clear();
    }
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    if (this.softTexture) {
      this.softTexture.dispose();
      this.softTexture = null;
    }
    this._buildScene();
    if (st) {
      this._applyQuality({ tier: st.tier, preset: st.preset, scale: st.scale, mode: st.mode, auto: st.auto });
    }
  }

  _setStatus(state, extra) {
    this.onStatus(Object.assign({
      state,
      tier: this.quality ? this.quality.tier : null,
      dpr: this._dpr,
      particles: this._particleCount
    }, extra || {}));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this._unbind();
    try {
      if (this.scene) {
        this.scene.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (Array.isArray(o.material)) o.material.forEach(disposeMaterial);
            else disposeMaterial(o.material);
          }
        });
        this.scene.clear();
      }
      if (this.post) this.post.dispose();
      if (this.envRT) this.envRT.dispose();
      if (this.softTexture) this.softTexture.dispose();
      if (this.renderer) this.renderer.dispose();
    } catch (err) { /* context may already be gone */ }
    this.post = null;
    this.scene = null;
    this.renderer = null;
    this.quality = null;
  }
}
