/* ==========================================================================
   V4 · WEATHER ENGINE
   One controlled Three.js/WebGL2 renderer for the cover installation.
   Layers: env IBL, volumetric-looking backdrop, weak-reflection floor,
   chrome orbital rings, fresnel glass shards, fluid vortex, GPU particle
   field (up to 100k), drifting fog, shockwaves, HDR post + bloom + DOF.
   No external assets: every texture is procedural.
   ========================================================================== */

import { PRESETS, QualityController, effectiveDpr } from './perf.js';
import { PostPipeline } from './post.js';
import * as SH from './shaders.js';

const THREE_SOURCES = [
  'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js',
  'https://unpkg.com/three@0.160.1/build/three.module.js',
  'https://esm.sh/three@0.160.1'
];

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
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
    wx,
    city: e.city || '',
    code: e.code != null ? e.code : null,
    hasData: temp !== null
  };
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
    this.exitBoost = 0;
    this.kick = 0;
    this.dolly = 0;
    this.windU = 0.18;
    this._form = null;
    this._currentPreset = null;
    this._particleCount = 0;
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
    this._buildVortex();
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
          uTop: { value: new THREE.Color().setRGB(0.06, 0.12, 0.14) },
          uBottom: { value: new THREE.Color().setRGB(0.004, 0.006, 0.009) },
          uHorizon: { value: new THREE.Color().setRGB(0.02, 0.05, 0.065) }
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
    panel(11, 1.4, new THREE.Color().setRGB(3.4, 3.7, 3.2), new THREE.Vector3(-4, 6.5, -4));
    panel(0.5, 11, new THREE.Color().setRGB(0.1, 1.5, 2.2), new THREE.Vector3(-8, 1, 2));
    panel(0.5, 11, new THREE.Color().setRGB(2.1, 2.7, 0.12), new THREE.Vector3(8, 1, 3));
    panel(8, 1, new THREE.Color().setRGB(0.35, 0.85, 1.05), new THREE.Vector3(0, -7, -3));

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
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(5, 7, 6);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x8fdcff, 1.25);
    rim.position.set(-6, 2, -4);
    this.scene.add(rim);

    const lime = new THREE.PointLight(0xccff00, 16, 16, 2);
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
        uDensity: { value: 0.55 },
        uIntro: { value: this.introEase },
        uColorA: { value: new THREE.Color().setRGB(0.006, 0.012, 0.016) },
        uColorB: { value: new THREE.Color().setRGB(0.05, 0.12, 0.15) }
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

    this.metalMat = new THREE.MeshStandardMaterial({
      color: 0x9aa3a8,
      metalness: 1,
      roughness: 0.2,
      envMapIntensity: 2.4
    });

    const ring = (radius, tube, rx, rz, mat) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 220), mat);
      m.rotation.x = rx;
      m.rotation.z = rz;
      this.ringGroup.add(m);
      return m;
    };
    this.ringA = ring(1.92, 0.018, 1.16, 0.18, this.metalMat);
    this.ringB = ring(2.24, 0.012, -0.52, 0.42, this.metalMat);
    this.ringC = ring(2.56, 0.008, 1.44, -0.36, this.metalMat);

    this.accentRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(0.85, 1.5, 0.02)
    });
    this.accentRing = ring(1.62, 0.005, 1.32, -0.12, this.accentRingMat);

    const sats = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.036, 1),
      new THREE.MeshStandardMaterial({ color: 0xd7dde0, metalness: 1, roughness: 0.14, envMapIntensity: 2.6 }),
      16
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + i * 0.37;
      const r = 1.95 + (i % 3) * 0.28;
      dummy.position.set(Math.cos(a) * r, Math.sin(a * 1.7) * 1.5, Math.sin(a) * r);
      dummy.rotation.set(i, a, i * 0.5);
      dummy.scale.setScalar(0.72 + (i % 4) * 0.16);
      dummy.updateMatrix();
      sats.setMatrixAt(i, dummy.matrix);
    }
    sats.instanceMatrix.needsUpdate = true;
    sats.frustumCulled = false;
    this.ringGroup.add(sats);
    this.sats = sats;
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
        uLight: { value: new THREE.Vector3(2.2, 3.4, 4.2) }
      }
    });

    const shellMat = base;
    shellMat.uniforms.uOpacity.value = 0.55;
    this.glassMats.push(shellMat);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(1.42, 64, 40), shellMat);
    shell.renderOrder = 25;
    this.world.add(shell);

    const shards = [
      [1.58, 48, 32, 0.2, 1.45, 0.5, 1.05, 0.25, 1.1, 0.3, 0.82],
      [1.62, 40, 28, 2.35, 0.95, 1.15, 0.9, -0.32, -0.7, 0.8, 0.72],
      [1.52, 44, 30, 4.1, 1.65, 0.75, 0.7, 0.62, 0.2, -0.4, 0.66]
    ];
    shards.forEach((s) => {
      const mat = base.clone();
      mat.uniforms.uOpacity.value = s[10];
      this.glassMats.push(mat);
      const origin = [s[0], s[1], s[2], s[3], s[4], s[5], s[6]];
      const geo = new THREE.SphereGeometry(origin[0], origin[1], origin[2], origin[3], origin[4], origin[5], origin[6]);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.set(s[7], s[8], s[9]);
      mesh.renderOrder = 24;
      this.world.add(mesh);
    });
  }

  _buildVortex() {
    const THREE = this.THREE;
    const mk = (top, bottom, height, opacity, flow) => {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SH.vortexVert,
        fragmentShader: SH.vortexFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uAmp: { value: 0.85 },
          uFlow: { value: flow },
          uOpacity: { value: opacity },
          uIce: { value: new THREE.Color(0x8fdcff) },
          uLime: { value: new THREE.Color(0xccff00) }
        }
      });
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 96, 24, true), mat);
      mesh.position.y = 0.05;
      mesh.renderOrder = 8;
      this.world.add(mesh);
      return mat;
    };
    this.vortexOuterMat = mk(1.02, 0.4, 3.4, 0.52, 1);
    this.vortexInnerMat = mk(0.74, 0.26, 3.0, 0.34, -1.7);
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
        uLime: { value: new THREE.Color(0xccff00) }
      }
    });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 4), this.coreMat);
    this.core.position.y = 0.05;
    this.core.renderOrder = 12;
    this.world.add(this.core);

    this.glowMat = new THREE.SpriteMaterial({
      map: this.softTexture,
      color: new THREE.Color(0x8fdcff),
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.position.y = 0.05;
    this.glow.scale.setScalar(3.2);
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
      const r = 0.2 + Math.pow(Math.random(), 0.62) * 2.15;
      const a = Math.random() * TAU;
      positions[i3] = Math.cos(a) * r;
      positions[i3 + 1] = (Math.random() * 2 - 1) * 2.1;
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
        uSize: { value: 3.2 },
        uPixelRatio: { value: 1 },
        uTurb: { value: 0.8 },
        uFlow: { value: 0.9 },
        uWind: { value: 0.3 },
        uWindDir: { value: new THREE.Vector2(-0.7, -0.7) },
        uPointer: { value: new THREE.Vector3(0, 0, 6) },
        uShock: { value: new THREE.Vector4(-999, -999, -999, -1) },
        uIntro: { value: this.introEase },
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
    const COUNT = 44;
    const positions = new Float32Array(COUNT * 3);
    const seeds = new Float32Array(COUNT * 2);
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (Math.random() * 2 - 1) * 5.4;
      positions[i * 3 + 1] = -1.4 + Math.random() * 4.2;
      positions[i * 3 + 2] = -4.6 + Math.random() * 5.2;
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
        uSize: { value: 108 },
        uPixelRatio: { value: 1 },
        uMap: { value: this.softTexture },
        uColor: { value: new THREE.Color(0x8fdcff) },
        uOpacity: { value: 0.12 },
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
    if (this.fog) this.fog.geometry.setDrawRange(0, preset.fogParticles || 44);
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
      clear: { vortex: 0.52, turb: 0.62, fog: 0.6, core: 1.0, flow: 0.8, psize: 1.0 },
      clouds: { vortex: 0.3, turb: 0.95, fog: 0.9, core: 0.65, flow: 0.65, psize: 1.15 },
      rain: { vortex: 0.62, turb: 1.25, fog: 1.0, core: 0.8, flow: 1.65, psize: 0.92 },
      snow: { vortex: 0.3, turb: 0.7, fog: 1.05, core: 0.9, flow: 0.42, psize: 1.55 },
      storm: { vortex: 0.92, turb: 1.65, fog: 1.15, core: 1.18, flow: 1.95, psize: 1.1 },
      fog: { vortex: 0.18, turb: 0.4, fog: 1.6, core: 0.45, flow: 0.28, psize: 1.3 },
      default: { vortex: 0.5, turb: 0.75, fog: 0.75, core: 0.9, flow: 0.9, psize: 1.0 }
    };
    const form = FORM[w.wx] || FORM.default;
    const preset = this._currentPreset || PRESETS.HIGH;
    const windU = clamp(wind / 34, 0, 1);
    const humN = hum / 100;
    this.windU = windU;
    this._form = form;
    this.tint = tint;
    this.accent = accent;

    const dirRad = (dir * Math.PI) / 180;
    const windDir = new THREE.Vector2(-Math.sin(dirRad), -Math.cos(dirRad));

    const pu = this.particlesMat.uniforms;
    pu.uSize.value = 3.2 * form.psize;
    pu.uTurb.value = form.turb * (0.6 + windU * 0.9);
    pu.uFlow.value = form.flow * (0.55 + windU * 1.15);
    pu.uWind.value = 0.2 + windU;
    pu.uWindDir.value.copy(windDir);
    pu.uColorA.value.copy(tint).lerp(new THREE.Color(0xbfefff), 0.3);
    pu.uColorB.value.copy(accent);

    if (this.vortexOuterMat) {
      this.vortexOuterMat.uniforms.uIce.value.copy(tint);
      this.vortexOuterMat.uniforms.uLime.value.copy(accent);
      this.vortexOuterMat.uniforms.uOpacity.value = 0.55 * form.vortex;
      this.vortexOuterMat.uniforms.uFlow.value = 0.6 + windU * 1.6;
    }
    if (this.vortexInnerMat) {
      this.vortexInnerMat.uniforms.uIce.value.copy(tint);
      this.vortexInnerMat.uniforms.uLime.value.copy(accent);
      this.vortexInnerMat.uniforms.uOpacity.value = 0.34 * form.vortex;
      this.vortexInnerMat.uniforms.uFlow.value = -(0.7 + windU * 1.4);
    }
    if (this.coreMat) {
      this.coreMat.uniforms.uIce.value.copy(tint);
      this.coreMat.uniforms.uLime.value.copy(accent);
      this.coreMat.uniforms.uOpacity.value = form.core;
    }
    if (this.glowMat) {
      this.glowMat.color.copy(tint);
      this.glowMat.opacity = 0.34 * form.core;
    }
    if (this.glassMats) {
      this.glassMats.forEach((m) => {
        m.uniforms.uIce.value.copy(tint);
        m.uniforms.uLime.value.copy(accent);
      });
    }
    if (this.bgMat) {
      this.bgMat.uniforms.uColorB.value.copy(tint).multiplyScalar(0.22);
      this.bgMat.uniforms.uDensity.value = (0.32 + humN * 0.42) * form.fog;
    }
    if (this.floorMat) {
      this.floorMat.uniforms.uAccent.value.copy(accent).multiplyScalar(0.8);
    }
    if (this.fogMat) {
      this.fogMat.uniforms.uColor.value.copy(tint).lerp(new THREE.Color(0xffffff), 0.25);
      this.fogMat.uniforms.uOpacity.value = (0.085 + humN * 0.075) * preset.fog * form.fog;
    }
    if (this.limeLight) this.limeLight.color.copy(accent);
    if (this.accentRingMat) this.accentRingMat.color.copy(accent).multiplyScalar(1.6);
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
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  setActive(active) {
    this.active = !!active;
    if (this.active) this.start();
    else this.stop();
  }

  setReduced(reduced) {
    this.reduced = !!reduced;
    if (this.reduced) {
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
    this.intro = Math.min(1, this.intro + dt / 2.4);
    this.introEase = 1 - Math.pow(1 - this.intro, 3);
    this.exitBoost = damp(this.exitBoost, 0, 2.2, dt);
    this.kick = Math.max(0, this.kick - dt * 2.2);
    this.pt.x = damp(this.pt.x, this.ptTarget.x, 3.4, dt);
    this.pt.y = damp(this.pt.y, this.ptTarget.y, 3.4, dt);
    this.worldPointer.lerp(this.worldTarget, 1 - Math.exp(-4.2 * dt));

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
    const targetZ = 10.8 - 3.35 * ease - this.dolly - this.exitBoost * 0.9;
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
      s.mat.uniforms.uOpacity.value = clamp(Math.pow(1 - k, 1.55) * 0.82, 0, 1);
      recent = s;
    }
    this._shockRecent = recent;
  }

  _updateUniforms() {
    const camera = this.camera;
    const time = this.time;
    const intro = this.introEase;

    const pu = this.particlesMat.uniforms;
    pu.uTime.value = time;
    pu.uIntro.value = intro;
    pu.uPixelRatio.value = this.renderer.getPixelRatio();
    pu.uPointer.value.copy(this.worldPointer);
    if (this._shockRecent) {
      const s = this._shockRecent;
      pu.uShock.value.set(s.mesh.position.x, s.mesh.position.y, s.mesh.position.z, clamp(s.age / s.life, 0, 1));
    } else if (pu.uShock.value.w >= 0) {
      pu.uShock.value.w = -1;
    }

    if (this.vortexOuterMat) {
      this.vortexOuterMat.uniforms.uTime.value = time;
      this.vortexInnerMat.uniforms.uTime.value = time;
    }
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
    if (this.glassMats) this.glassMats.forEach((m) => { m.uniforms.uTime.value = time; });

    if (this.ringA) {
      this.ringA.rotation.z = 0.18 + time * 0.05 * (1 + this.windU);
      this.ringB.rotation.z = 0.42 - time * 0.032 * (1 + this.windU);
      this.ringC.rotation.z = -0.36 + time * 0.018;
      this.accentRing.rotation.z = -0.12 - time * 0.075;
      this.sats.rotation.y = time * 0.06;
      this.ringGroup.rotation.y = Math.sin(time * 0.13) * 0.14 + this.pt.x * 0.04;
      this.ringGroup.rotation.x = 0.06 + Math.sin(time * 0.09) * 0.02 - this.pt.y * 0.02;
    }
    if (this.core) {
      const beat = 1 + Math.sin(time * 1.9) * 0.04;
      this.core.scale.setScalar(beat);
      this.glow.scale.setScalar(3.15 + Math.sin(time * 1.15) * 0.16);
    }
    this.world.rotation.z = Math.sin(time * 0.1) * 0.012;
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
      leave: () => this._pointerLeave(),
      wheel: (e) => this._wheel(e)
    };
    this._add(this.cover, 'pointermove', this._h.move, { passive: true });
    this._add(this.cover, 'pointerdown', this._h.down, { passive: true });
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
    this.ptTarget.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    this.ptTarget.y = clamp(-(((e.clientY - r.top) / r.height) * 2 - 1), -1, 1);
    this._trackWorld(e.clientX, e.clientY, r);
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
    this.ptTarget.x = 0;
    this.ptTarget.y = 0;
    this.worldTarget.set(0, 0, 6);
  }

  _wheel(e) {
    if (!this._ready || this.reduced) return;
    if (Math.abs(e.deltaY) < 1) return;
    this.dolly = clamp(this.dolly + e.deltaY * 0.0011, -1.6, 1.8);
  }

  _pointerDown(e) {
    if (!this._ready || this.reduced || (e.button != null && e.button !== 0)) return;
    const t = e.target;
    if (t && t.closest && t.closest('a, button, input, textarea, select, .v4-perf')) return;
    const now = performance.now();
    if (now - this._lastShockAt < 260) return;
    this._lastShockAt = now;
    const r = this._stageRect || this.stage.getBoundingClientRect();
    this._trackWorld(e.clientX, e.clientY, r);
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
