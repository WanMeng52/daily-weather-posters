/* ==========================================================================
   HJ.FORM V4.9d.1 · TERRAIN FIELD / V4.9b · ATMOSPHERIC FIELD — engine
   --------------------------------------------------------------------------
   One THREE.Points, one additive draw call, one GPU vertex program. There is
   no per-frame CPU loop over particles: either the V4.6.8 body (atmosphere
   mode, the homepage default) or the V4.9d deterministic terrain (terrain
   mode, lab only) is evaluated in the vertex shader from static attributes.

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
  stepChristmasQuality,
  buildStratifiedOrder,
  pickInitialCount,
  presetWeather,
  PARTICLE_TIERS,
  MOTION_CYCLE,
  clamp01
} from './field.js?v=9014';
import { applyPalette } from './palette.js?v=8818';
import { PARTICLE_VERT, PARTICLE_FRAG } from './shaders.js?v=8818';
import {
  buildTerrainState,
  easeTerrainState,
  terrainStateDelta,
  sampleTerrainParticles,
  terrainVariantFor
} from './terrain.js?v=8818';
import { TERRAIN_VERT, TERRAIN_FRAG } from './terrain-shaders.js?v=8818';
import {
  sampleUrbanParticles, urbanWeatherProfile, URBAN_CAMERA
} from './urban.js?v=8818';
import { URBAN_VERT, URBAN_FRAG } from './urban-shaders.js?v=8818';
import {
  sampleMobiusParticles, mobiusWeatherProfile, MOBIUS_CAMERA
} from './mobius.js?v=8818';
import { MOBIUS_VERTEX, MOBIUS_FRAGMENT } from './mobius-shaders.js?v=8818';
import { pavilionModelFor } from './particle-pavilion-models.js?v=8818';
import { PAVILION_VERT, PAVILION_FRAG } from './pavilion-shaders.js?v=8818';
import {
  CHRISTMAS_TREES, CHRISTMAS_DEFAULT_MODE, CHRISTMAS_GIFTS, christmasOrnamentAnchors,
  normalizeChristmasMode, sampleChristmasParticles, OPENING, FLIGHT, sampleSleigh, CHRISTMAS_OPENING_RATE
} from './christmas.js?v=9014';
import { createAuroraNoel } from './christmas-aurora.js?v=9011';
import { createChristmasWorld } from './christmas-world.js?v=9011';
import { createChristmasFrost } from './christmas-frost.js?v=9014';
import { createChristmasSnow } from './christmas-snow.js?v=9011';
import { enhanceChristmasVertexShader, createChristmasDeconstruct } from './christmas-deconstruct.js?v=9011';
import {
  CHRISTMAS_VERT, CHRISTMAS_FRAG, AURORA_VERT, AURORA_FRAG,
  CHRISTMAS_BLOOM_VERT, CHRISTMAS_BLOOM_EXTRACT,
  CHRISTMAS_BLOOM_BLUR, CHRISTMAS_BLOOM_COMPOSITE
} from './christmas-shaders.js?v=9005';
import {
  EARTH_RADIUS, sampleEarth, earthOrientationFor, prepareScenes,
  regionForCity, sampleRegion, REGION_VIEW_RADIUS, REGION_FRAME_FILL
} from './scene-source.js?v=8818';
import {
  EARTH_FRAME_FILL,
  SCENE_TRANSITION_MS,
  cameraRigAt,
  TERRAIN_CAMERA_PITCH,
  TERRAIN_CAMERA_YAW
} from './earth-transition.js?v=8818';
import {
  SpatialMachine, SCENES, SPATIAL_VERSION, normalizeScene
} from './spatial-state.js?v=8818';
import { createWeatherLayer } from './weather-layer.js?v=8818';
import { createThreeLoader } from './three-loader.js?v=9012';
import { ChristmasPointer, christmasPointerSample } from './christmas-pointer.js?v=9015';

const THREE_VERSION = '0.160.1';
const TERRAIN_FOV = 30;
const PAVILION_FOV = 36;
/* V1.2 visual fix — Timber-only look. The procedural pavilion keeps its
   original framing, palette, blending and point program defaults. */
const TIMBER_LOOK = Object.freeze({
  yaw: 0.72,
  pitch: 0.50,
  centerY: 1.12,
  fill: 0.93,
  palette: Object.freeze({
    night: Object.freeze({
      accent: [0.64, 1.00, 0.23], roof: [0.82, 0.91, 1.00], frame: [0.80, 0.62, 0.40],
      wall: [0.56, 0.74, 0.94], base: [0.88, 0.70, 0.44], core: [0.58, 0.49, 0.38],
      stair: [0.58, 0.82, 0.86], site: [0.18, 0.27, 0.37]
    }),
    day: Object.freeze({
      accent: [0.27, 0.52, 0.04], roof: [0.11, 0.24, 0.38], frame: [0.40, 0.26, 0.12],
      wall: [0.09, 0.25, 0.42], base: [0.46, 0.29, 0.11], core: [0.25, 0.19, 0.13],
      stair: [0.10, 0.34, 0.37], site: [0.34, 0.40, 0.46]
    })
  })
});
const TIMBER_POINT = Object.freeze({
  opacity: 0.86,
  brightness: 1.07,
  scale: 1.48,
  minCssPx: 1.55,
  maxScale: 1.35
});
const TERRAIN_YAW = -0.40;
const TERRAIN_PITCH = 0.74;
const TERRAIN_TARGET_Y = 0.30;
const TERRAIN_FIT_H = 1.95;
const TERRAIN_FIT_V = 1.68;
const TERRAIN_PITCH_MIN = 0.16;
const TERRAIN_PITCH_MAX = 1.15;
const TERRAIN_ZOOM_MIN = 0.72;
const TERRAIN_ZOOM_MAX = 1.45;
const THREE_LOCAL = new URL('../../vendor/three/three.module.js?v=8818', import.meta.url).href;
/* v9012 — patient single-flight loader; see three-loader.js for the details. */
const { loadThree } = createThreeLoader({ localUrl: THREE_LOCAL });

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* v8818 — measured against the visible centre stage (not the full canvas).
   The gains fill the free stage; the shifts compensate for each silhouette's
   camera-space bias so HUD panels, the title column and dock never cover it. */
const STAGE_MODEL_GAIN = Object.freeze({
  earth: 1.18, terrain: 1.20, region: 1.10, urban: 1.13,
  helix: 1.18, liquid: 1.18, legacy: 1.18, mobius: 1.10, pavilion: 0.55
});
const STAGE_MODEL_SHIFT = Object.freeze({
  earth: [-2, -107], terrain: [6, -98], region: [1, -12], urban: [-8, -107],
  helix: [-30, -83], liquid: [7, -86], legacy: [1, -116], mobius: [-27, -99],
  pavilion: [31, -102]
});

function stageComposition(safe, key) {
  // The standalone lab fits projected geometry directly. Never stack the
  // cover's calibration gains or pixel offsets on top of this fit.
  if (safe.viewportWidth) {
    const fraction = safe.focused ? null : { terrain: 0.44, urban: 0.50, mobius: 0.43 }[key];
    const w = Math.min(safe.width * 0.96, fraction ? safe.viewportWidth * fraction : Infinity);
    const h = safe.height * 0.92;
    return { x: safe.cx - w / 2, y: safe.cy - h / 2, w, h };
  }
  const target = STAGE_MODEL_GAIN[key] || 1;
  const shift = STAGE_MODEL_SHIFT[key] || [0, 0];
  /* On compact stages leave more air: the close-up eases back in proportion
     to the free width. The over-wide pavilion keeps its shrink relative to
     that width so it also fits narrow screens. */
  const amount = target < 1
    ? Math.min(1, Math.max(0.25, safe.width / 688))
    : clamp((safe.width - 240) / 448, 0, 1);
  return {
    gain: 1 + (target - 1) * amount,
    shiftX: shift[0] * amount,
    shiftY: shift[1] * amount
  };
}

function introEase(t) {
  const x = clamp(Number.isFinite(t) ? t : 1, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function weatherModeIndex(wx) {
  switch (wx) {
    case 'clear': return 0;
    case 'clouds': return 1;
    case 'rain': return 2;
    case 'snow': return 3;
    case 'storm': return 4;
    case 'fog': return 5;
    default: return 1;
  }
}

function weatherIntensity(wx) {
  const c = (v, a, b) => clamp(Number.isFinite(Number(v)) ? Number(v) : (a + b) / 2, a, b);
  switch (wx && wx.wx) {
    case 'clear': return 0.26;
    case 'clouds': return c(wx.cloud, 15, 100) / 100;
    case 'rain': return c(wx.precip, 1.6, 8) / 8;
    case 'snow': return c(wx.snow != null ? wx.snow : wx.precip, 0.4, 3.5) / 3.5;
    case 'storm': return c(wx.gust != null ? wx.gust : wx.wind, 20, 55) / 55;
    case 'fog': return wx.vis == null ? 0.8 : clamp(1 - c(wx.vis, 600, 16000) / 16000, 0.25, 1);
    default: return 0.5;
  }
}

/* V8809 — three palettes map Astral's aurora/curtain colours onto the
   existing fluorescent-lime particle field without changing other modes. */
const CHRISTMAS_THEMES = Object.freeze([
  Object.freeze({
    id: 'borealis', label: '极光青', en: 'BOREALIS',
    aurora: [[0.12, 0.72, 0.55], [0.10, 0.42, 0.80], [0.42, 0.26, 0.86]],
    palette: [[0.64, 1.00, 0.23], [0.80, 0.90, 1.00], [1.00, 0.72, 0.45], [0.92, 0.48, 0.43], [0.38, 0.80, 0.66], [0.58, 0.56, 0.96]]
  }),
  Object.freeze({
    id: 'ember', label: '鎏金星河', en: 'EMBER GALAXY',
    aurora: [[0.95, 0.55, 0.25], [0.72, 0.28, 0.58], [0.36, 0.28, 0.82]],
    palette: [[1.00, 0.82, 0.44], [0.95, 0.90, 1.00], [1.00, 0.74, 0.45], [1.00, 0.50, 0.55], [0.78, 0.60, 0.36], [0.72, 0.52, 0.90]]
  }),
  Object.freeze({
    id: 'rose', label: '冰玫极夜', en: 'ROSE POLAR',
    aurora: [[0.92, 0.30, 0.52], [0.24, 0.55, 0.92], [0.54, 0.34, 0.90]],
    palette: [[0.76, 1.00, 0.56], [0.88, 0.93, 1.00], [1.00, 0.76, 0.66], [1.00, 0.48, 0.66], [0.52, 0.88, 0.92], [0.84, 0.58, 1.00]]
  })
]);
/* v8813 — one clock for the whole Christmas opening. Sky, sledge, seed,
   particle growth, gifts, ornaments, crown star, theme UI and title all read
   these eased segments from the same frame, never independent timers. */
const CHRISTMAS_INTRO_DURATION = OPENING.total;
const CHRISTMAS_REDUCED_DURATION = 0.55;
const christmasEase = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const christmasSeg = (age, from, to) => christmasEase((age - from) / Math.max(0.0001, to - from));

// The carriage and deer face local -X. Pitch, yaw and banking follow the
// derivative, never a lerp between wrapped Euler angles.
function poseCaravanPart(part, pose, scale, bank, lift) {
  part.position.set(pose.x, pose.y + lift, pose.z);
  part.rotation.set(bank, Math.atan2(pose.dz, -pose.dx),
    -Math.atan2(pose.dy, Math.hypot(pose.dx, pose.dz)), 'YZX');
  part.scale.setScalar(scale);
}

function flyCaravan(sky, tl, cameraYaw) {
  const { age, sleighAlpha } = tl;
  const { carriage, team, wake, reins, pose, sleigh } = sky;
  if (sky.launchYaw == null) sky.launchYaw = cameraYaw;
  sleigh.rotation.y = sky.launchYaw;
  const departure = age - FLIGHT.start - FLIGHT.lap;
  const bank = 0.14 * christmasSeg(age, FLIGHT.start - 1.70, FLIGHT.start - 0.55)
    * (1 - christmasSeg(departure, 0, 0.85));
  const size = 0.50 * (1 - 0.43 * christmasSeg(departure, 0, 2.45));
  const view = cameraYaw - sky.launchYaw;
  const sin = Math.sin(view), cos = Math.cos(view);
  sampleSleigh(age, pose);
  poseCaravanPart(carriage, pose, size, bank, 0);
  const depth = pose.x * sin + pose.z * cos;
  // Transparent particles don't write depth. Sort the whole convoy before
  // the tree on the far arc, including nested GLB and deer groups.
  const order = depth < 0 ? -2 : 2;
  if (sleigh.renderOrder !== order) {
    sleigh.traverse(o => { if (o.isGroup) o.renderOrder = order; });
  }
  const alpha = sleighAlpha * (0.65 + 0.35 * christmasSeg(depth, -1.6, 0.3));
  for (const m of sky.sleighMats) m.opacity = m.userData.baseOpacity * alpha;

  // Advance by arc length, not by a fixed time delay. This keeps the harness
  // attached when the team accelerates away into the distance.
  let time = age;
  let previous = carriage;
  for (let i = 0; i < team.length; i++) {
    const deer = team[i];
    const length = (i ? 0.97 : 1.48) * size;
    for (let n = 0; n < 4; n++) {
      time += length * 0.25 / Math.hypot(pose.dx, pose.dy, pose.dz);
      sampleSleigh(time, pose);
    }
    const stride = age * 10.9 - i * 1.36;
    poseCaravanPart(deer, pose, size, bank, size * (0.12 + 0.07 * Math.sin(stride)));
    for (const leg of deer.userData.legs) {
      const cycle = stride + leg.phase;
      leg.hip.rotation.z = leg.rest + 0.54 * Math.sin(cycle);
      leg.knee.rotation.z = leg.flex * (0.42 + 0.39 * Math.cos(cycle));
    }
    const line = reins[i];
    const attr = line.geometry.attributes.position;
    for (let k = 0; k < attr.count; k++) {
      const u = k / (attr.count - 1);
      const v = 1 - u, a = previous.position, b = deer.position;
      attr.setXYZ(k, a.x*v + b.x*u, a.y*v + b.y*u + size * (0.09 - 0.50*u*v), a.z*v + b.z*u);
    }
    attr.needsUpdate = true;
    previous = deer;
  }

  // Reconstruct a short wake on the same clock. No frame history is needed
  // when replaying, restoring a hidden tab or dropping a frame.
  const attr = wake.geometry.attributes.position;
  for (let k = 0; k < attr.count; k++) {
    const u = k / (attr.count - 1);
    sampleSleigh(age - 0.095 - 0.73 * u, pose);
    attr.setXYZ(k, pose.x + 0.085*u*Math.sin(k*4.1), pose.y + 0.045*Math.sin(k*2.3) - 0.16*u,
      pose.z + 0.10*u*Math.cos(k*2.7));
  }
  attr.needsUpdate = true;
  wake.material.opacity = 0.82 * christmasSeg(age, FLIGHT.start - 0.35, FLIGHT.start + 0.10)
    * (1 - christmasSeg(age, FLIGHT.end - 0.65, FLIGHT.end - 0.05));
}

export class ParticleEngine {
  constructor(canvas, options) {
    this.canvas = canvas;
    this.options = options || {};
    this.reduced = !!this.options.reduced;
    this.mode = ['urban', 'terrain', 'mobius', 'pavilion', 'christmas'].includes(this.options.mode)
      ? this.options.mode
      : 'atmosphere';
    /* Standalone XMAS: the DOM sky behind the canvas must show through the
       particle stage. Legacy embedded XMAS keeps its opaque midnight backstop. */
    this.transparentStage = this.mode === 'christmas' && this.options.transparentStage === true;
    this.christmas = {
      treeMode: normalizeChristmasMode(this.options.treeMode),
      auto: false,
      polarity: 1,
      burstAge: Infinity,
      burstOrigin: null,
      introAge: 1,
      theme: 0,
      morphFrom: normalizeChristmasMode(this.options.treeMode),
      morphAge: 1,
      morphDuration: 0.92,
      morphPending: null,
      fallbackMorph: null,
      scatter: 0,
      scatterTarget: 0,
      scatterVelocity: 0,
      scatterLatched: false,
      scatterBurstAt: -Infinity
    };
    this.christmas.autoAge = 0;
    this._christmasFallback = false;
    this._christmasFallbackBase = null;
    this._christmasFallbackBursting = false;
    this._shaderError = null;
    this._shaderNeedsFallback = false;
    this._christmasFrost = null;
    this._christmasSnow = null;
    this._christmasDeconstruct = null;
    this._christmasMuted = false;
    this._christmasFrostStrength = 1;
    this._christmasSnowAmount = true;
    this._christmasLastClickAt = -1;
    this._christmasLastClickX = 0;
    this._christmasLastClickY = 0;
    this._contextLost = false;
    this._glVersion = 0;
    /* V8806 — procedural sky, low-poly gifts and synthetic ornaments. All
       three are self-contained Three/WebAudio resources owned by this engine. */
    this.auroraScene = null;
    this.auroraCamera = null;
    this.auroraMesh = null;
    this.auroraMaterial = null;
    this._auroraUniforms = null;
    this._auroraEnabled = false;
    this._auroraRendering = false;
    this._pureView = !!(this.options.stageInsets && this.options.pureView);
    this.gifts = null;
    this.ornaments = null;
    this._audioCtx = null;
    this._audioMasters = new Set();
    this._christmasAudioArmed = false;
    this._christmasSleighPlayed = false;
    this._christmasSleighEl = null;
    this.pavilionModel = pavilionModelFor(this.options.pavilionModel);
    this.atmosForm = ['liquid','legacy'].includes(this.options.form) ? this.options.form : 'helix';
    this.stage = (canvas && canvas.parentElement) || canvas;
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
      pointScale: clampNum(framing.pointScale, 0.8, 1.4, 1),
      /* Cover-only home zoom for the TERRAIN scene. The lab keeps 1. */
      terrainZoom: clampNum(framing.terrainZoom, 0.8, 1.45, 1)
    };
    this._terrainHomeZoom = this.framing.terrainZoom;

    this.THREE = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.points = null;
    this.geometry = null;
    this.data = null;
    this.material = null;
    this.uniforms = null;
    this.weatherLayer = null;
    this._weatherFailed = false;
    /* V8.2.2: the dedicated cloud/rain/snow/fog layer stays as a research
       capability but is disabled for the formal cover by default. The
       cold-white contour terrain keeps its weather-driven morphing. */
    this._weatherLayerEnabled = this.options.weatherLayer === true;
    /* The cover can be switched to the light paper theme. Additive cold-white
       points vanish on a light sheet, so day mode uses normal alpha blending
       and a graphite/blue palette while keeping the same geometry and motion. */
    this._dayMode = !!this.options.dayMode;
    this.quality = null;
    this.gestureActive = false;
    /* Gesture-aware render budget: cap RAF presentation at 60 FPS while
       camera recognition is active, and remember the pre-gesture quality so
       closing the camera restores the user's original adaptive settings. */
    this._gestureFpsCap = 60;
    this._nextGestureFrameAt = 0;
    this._gestureQualitySnapshot = null;

    this.currentState = null;
    this.targetState = null;
    this.time = 6.2;
    /* V8.2.1: the formal cover opens on the complete EARTH object while the
       lab and explicitly-terrain callers keep the accepted TERRAIN framing. */
    let initialScene = this.mode === 'terrain'
      ? (normalizeScene(this.options.scene) || SCENES.TERRAIN)
      : SCENES.TERRAIN;
    this._terrainCity = this.options.city || null;
    this._region = regionForCity(this._terrainCity);
    if (initialScene === SCENES.REGION && !this.hasRegion) initialScene = SCENES.EARTH;
    const initialEarth = initialScene === SCENES.EARTH || initialScene === SCENES.REGION;
    this.yaw = initialEarth ? TERRAIN_CAMERA_YAW : (this.mode === 'terrain' ? TERRAIN_YAW : 0.58);
    this.pitch = initialEarth ? 0.13 : (this.mode === 'terrain' ? TERRAIN_PITCH : 0.10);
    if (this.mode === 'urban') {
      this.yaw = URBAN_CAMERA.yaw;
      this.pitch = URBAN_CAMERA.pitch;
    } else if (this.mode === 'mobius') {
      this.yaw = MOBIUS_CAMERA.yaw;
      this.pitch = MOBIUS_CAMERA.pitch;
    } else if (this.mode === 'pavilion') {
      this.yaw = this.pavilionModel && this.pavilionModel.id === 'timber' ? TIMBER_LOOK.yaw : 0.62;
      this.pitch = this.pavilionModel && this.pavilionModel.id === 'timber' ? TIMBER_LOOK.pitch : 0.34;
    } else if (this.mode === 'christmas') {
      // v9008 — closer, lower opening lens: more aurora and snow depth.
      this.yaw = 0.16;
      this.pitch = 0.045;
    }
    this.zoomFactor = initialEarth ? 1 : this._terrainHomeZoom;
    this.terrainVariant = terrainVariantFor(this._terrainCity);
    this._earth = {
      active: initialEarth,
      progress: initialEarth ? 0 : 1,
      yaw: 0,
      tilt: 0,
      mode: initialEarth ? 'direct' : null,
      directReady: initialEarth
    };
    this._spatial = new SpatialMachine({
      scene: initialScene,
      duration: this.reduced ? 0 : SCENE_TRANSITION_MS,
      reduced: this.reduced,
      onChange: (state) => this._onSpatialChange(state)
    });
    this._sceneCams = {
      EARTH: { yaw: TERRAIN_CAMERA_YAW, pitch: 0.13, zoom: 1 },
      REGION: { yaw: TERRAIN_CAMERA_YAW, pitch: 0.54, zoom: 1 },
      TERRAIN: { yaw: TERRAIN_CAMERA_YAW, pitch: TERRAIN_CAMERA_PITCH, zoom: this._terrainHomeZoom }
    };
    if (initialEarth) {
      const o = earthOrientationFor(this._terrainCity || this.options.city, TERRAIN_CAMERA_YAW);
      this._earth.yaw = o.yaw;
      this._earth.tilt = o.tilt;
    }
    this._earthDistance = 10.4;
    this._regionDistance = 8.2;
    this._pendingWeather = null;
    this._intro = this.reduced ? 1 : 0;
    this._introDuration = 1.5;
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
    /* V8.4.0 — independent, persistent city-editing state. Recognition stays
       in the existing gesture controller; this state only receives deltas
       and maps them to continuous GPU uniforms. */
    this.urban = {
      height: 1,
      heightTarget: 1,
      range: 0.5,
      rangeTarget: 0.5,
      operation: 'idle',
      operationAt: 0,
      weather: urbanWeatherProfile(this.options.weather || null),
      accent: [0.79, 1.0, 0.28],
      mode: this.reduced ? 'STILL' : 'FLOW'
    };
    this.mobius = {
      weather: mobiusWeatherProfile(this.options.weather || null),
      mode: this.reduced ? 'STILL' : 'FLOW'
    };
    this._mobiusFlowTime = 0;
    /* V1.2 — display-only decomposition state, independent of the exported
       construction geometry and its numeric parameters. */
    this.decompose = {
      value: 0,
      target: 0,
      focus: -1,
      isolate: false,
      profile: this.mode === 'pavilion' ? 'pavilion' : 'none',
      lastEmit: ''
    };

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
    this._viewCenterY = 0.16;
    this._viewDistance = 10.4;
    this._exit = {
      active: false,
      progress: 0,
      duration: 1.5,
      centerY: 0.16,
      startDist: 1,
      endDist: 0.1,
      startPos: null,
      promise: null,
      resolve: null,
      timer: 0
    };
    /* v8.11 — shared model-switch nebula transition drive.
       One uniform is injected into the active particle vertex shader so the
       old field can spin/scatter away before a rebuild and the new field can
       gather back from the nebula centre without touching particle buffers. */
    this._txUniform = this.options.morphUniform || { value: 0 };
    this._tx = { active: false, from: 0, to: 0, start: 0, duration: 380, resolve: null, timer: 0 };
    this._handlers = [];
    this._observer = null;
    this._motionQuery = null;
  }

  init() {
    if (this._disposed) return Promise.reject(new Error('DISPOSED'));
    return this._initPromise ||= this._initialize();
  }

async _initialize() {
    if (!this.canvas) throw new Error('CANVAS_MISSING');

    [this.THREE] = await Promise.all([
      loadThree((info) => {
        if (this.mode !== 'christmas' || !this.options.onStatus) return;
        this.options.onStatus({ state: 'loading', phase: 'three', elapsedMs: info.totalMs, attempt: info.attempt });
      }),
      this.mode === 'terrain' && prepareScenes()
    ]);
    this._region = regionForCity(this._terrainCity);
    if (this._disposed) throw new Error('DISPOSED');
    const THREE = this.THREE;
    this._txAttach(this.material);

    const contextAttrs = {
      alpha: true,
      antialias: false,
      depth: true,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: this.mobile ? 'default' : 'high-performance',
      failIfMajorPerformanceCaveat: false
    };
    const allowWebGL1 = this.mode === 'christmas';
    let gl = this.canvas.getContext('webgl2', contextAttrs);
    if (gl) this._glVersion = 2;
    if (!gl && allowWebGL1) {
      gl = this.canvas.getContext('webgl', contextAttrs);
      if (gl) this._glVersion = 1;
    }
    if (!gl) throw new Error(allowWebGL1 ? 'WEBGL_UNAVAILABLE' : 'WEBGL2_UNAVAILABLE');
    /* XMAS is always a dark night stage. Never inherit a previous light skin. */
    if (this.mode === 'christmas') this._dayMode = false;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context: gl,
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: this.mobile ? 'default' : 'high-performance'
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._christmasFallback = false;
    this._shaderError = null;
    this._shaderNeedsFallback = false;
    if (this.renderer.debug) {
      this.renderer.debug.checkShaderErrors = true;
      this.renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
        const logs = [
          gl.getProgramInfoLog(program),
          gl.getShaderInfoLog(vertexShader),
          gl.getShaderInfoLog(fragmentShader)
        ].filter(Boolean).join(' | ');
        const message = 'WEBGL_SHADER_LINK_FAILED' + (logs ? ': ' + logs : '');
        this._shaderError = message;
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ParticleLab] ' + message, {
            mode: this.mode,
            treeMode: this.christmas.treeMode,
            fallback: this._christmasFallback,
            material: this.material && this.material.type
          });
        }
        if (this.mode === 'christmas' && !this._christmasFallback && !this._auroraRendering) {
          /* Never swap materials inside Three's compile callback. Record the
             failure and let _renderFrame install the fallback after render. */
          this._shaderNeedsFallback = true;
        }
      };
    }

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      this.mode === 'urban'
        ? 34
        : (this.mode === 'terrain' ? TERRAIN_FOV : (this.mode === 'mobius' ? 40 : (this.mode === 'pavilion' ? PAVILION_FOV : (this.mode === 'christmas' ? 34 : 42)))),
      1, 0.1, 80
    );
    this.camera.position.set(0, 0.6, 7);

    this._raycaster = new THREE.Raycaster();
    this._globe = new THREE.Sphere(new THREE.Vector3(), EARTH_RADIUS);
    this._plane = new THREE.Plane();
    this._dir = new THREE.Vector3();
    this._origin = new THREE.Vector3(0, 0, 0);
    this._hit = new THREE.Vector3();
    this._mouse = new THREE.Vector3(0, 0, 0);
    this._mouseTargetVec = new THREE.Vector3(0, 0, 0);
    this._ndc = new THREE.Vector2();
    this._christmasFocus = new THREE.Vector3(0, 2.15, 0);

    /* Weather may arrive from the homepage environment pipeline while the
       Three.js module is still loading. It is kept as a pending target and
       becomes the FIRST state of the engine instead of being overwritten by
       the default preset. */
    const baseWeather = this._pendingWeather || this.options.weather || presetWeather('clouds');
    this._pendingWeather = null;
    if (this.mode === 'christmas') {
      this.currentState = null;
      this.targetState = null;
      if (this.options.forceChristmasFallback) {
        this._shaderError = this._shaderError || 'FORCED_BASIC_PARTICLE_FALLBACK';
        try {
          this._initChristmasFallbackPipeline();
        } catch (fallbackErr) {
          if (typeof console !== 'undefined' && console.error) {
            console.error('[ParticleLab] Forced Christmas base-particle fallback failed:', fallbackErr && fallbackErr.stack ? fallbackErr.stack : fallbackErr);
          }
          throw fallbackErr;
        }
      } else {
        try {
          this._initChristmasPipeline();
        } catch (err) {
          if (typeof console !== 'undefined' && console.error) {
            console.error('[ParticleLab] Christmas shader pipeline failed; using base particles:', err && err.stack ? err.stack : err);
          }
          this._shaderError = err && err.message ? err.message : String(err);
          if (this.points && this.points.parent) this.points.parent.remove(this.points);
          if (this.geometry && typeof this.geometry.dispose === 'function') this.geometry.dispose();
          if (this.material && typeof this.material.dispose === 'function') this.material.dispose();
          this._disposeChristmasSpriteAtlas();
          this.points = null; this.geometry = null; this.material = null; this.uniforms = null;
          try {
            this._initChristmasFallbackPipeline();
          } catch (fallbackErr) {
            if (typeof console !== 'undefined' && console.error) {
              console.error('[ParticleLab] Christmas base-particle fallback failed:', fallbackErr && fallbackErr.stack ? fallbackErr.stack : fallbackErr);
            }
            throw fallbackErr;
          }
        }
      }
    } else if (this.mode === 'mobius') {
      this.mobius.weather = mobiusWeatherProfile(baseWeather);
      this.currentState = null;
      this.targetState = null;
      this._initMobiusPipeline();
    } else if (this.mode === 'urban') {
      this.urban.weather = urbanWeatherProfile(baseWeather);
      this.currentState = null;
      this.targetState = null;
      this._initUrbanPipeline();
    } else if (this.mode === 'pavilion') {
      this.currentState = null;
      this.targetState = null;
      this._initPavilionPipeline();
    } else if (this.mode === 'terrain') {
      this.currentState = buildTerrainState(baseWeather);
      this.targetState = this.currentState;
      this._initTerrainPipeline();
      if (this._earth.mode === 'direct') this._applySceneUniforms();
    } else {
      this.currentState = buildFieldState(baseWeather);
      this.targetState = this.currentState;
      this._initAtmospherePipeline();
    }

    this._paletteReady = false;
    this._bindEvents();
    this._resize();
    this._applyQuality();
    if (this.mode === 'christmas') this._resetChristmasRenderState('first-frame');

    this._initialized = true;
    this._enabled = true;
    try {
      this._renderFrame(0);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] First frame failed:', err && err.stack ? err.stack : err, {
          mode: this.mode,
          fallback: this._christmasFallback
        });
      }
      if (this.mode !== 'christmas') throw err;
      const reason = err && err.message ? err.message : 'FIRST_FRAME_ERROR';
      this._shaderError = this._shaderError || reason;
      try {
        if (!this._christmasFallback) this._installChristmasFallback(reason);
        this._renderFrame(0);
      } catch (fallbackErr) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ParticleLab] Christmas fallback frame failed:', fallbackErr && fallbackErr.stack ? fallbackErr.stack : fallbackErr);
        }
        throw fallbackErr;
      }
    }
    this.options.onStatus && this.options.onStatus({
      state: 'ready',
      count: this.data.count,
      mobile: this.mobile,
      three: THREE_VERSION
    });

    if (!this.reduced) this._start();
    return this;
  }

  /* V4.9b atmospheric pipeline — byte-for-byte the same contract the
     homepage cover adapter and the V4.9b lab mode already rely on. */
  _initAtmospherePipeline() {
    const THREE = this.THREE;
    this.uniforms = {
      uTime: { value: 0 },
      uCycle: { value: MOTION_CYCLE },
      uLiquid: { value: this.atmosForm === 'liquid' ? 1 : 0 },
      uLegacyForm: { value: this.atmosForm === 'legacy' ? 1 : 0 },
      uPhaseTime: { value: 0 },
      uAssembly: { value: 1 },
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
      uEarthProgress: { value: 1 },
      uEarthYaw: { value: 0 },
      uEarthTilt: { value: 0 },
      uEarthRadius: { value: EARTH_RADIUS },
      /* V8.0bc: 0 = intro timing path, 1 = direct scene blend path where
         uEarthProgress 0 is a fully assembled EARTH and 1 is TERRAIN. */
      uEarthMode: { value: 0 },
      uStage: { value: 2 },
      uWeatherMode: { value: 1 },
      uLegacyWeather: { value: 0 },
      uWeatherIntensity: { value: 0.5 },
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
    if (this._dayMode) this.material.blending = THREE.NormalBlending;

    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const initialCount = pickInitialCount({ mobile: this.mobile });
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = createQualityState(initialCount, { mobile: this.mobile });
    this.quality.gesture = this.gestureActive;
    this.geometry = this._createGeometry(initialCount);

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    this._applyBodyUniforms(this.currentState);
    this._applyVisualUniforms(this.currentState.visual);
    this._applyMorphUniforms(this.currentState);
  }

  /* V4.9d terrain pipeline — same renderer, same quality governor, same
     one-draw-call lifecycle; only the sampling law and shader change. */
  _initTerrainPipeline() {
    const THREE = this.THREE;
    this.uniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uSize: { value: 1 },
      uOpacity: { value: 0.8 },
      uDensity: { value: 1 },
      uAccent: { value: 0.6 },
      uBrightness: { value: 1 },
      uContrast: { value: 0.8 },
      uGather: { value: 0 },
      uDescend: { value: 0 },
      uRunoff: { value: 0 },
      uSuspend: { value: 0 },
      uCrystal: { value: 0 },
      uDiffuse: { value: 0 },
      uWake: { value: 0 },
      uOutline: { value: 1 },
      uTurb: { value: 0.15 },
      uFlowSpeed: { value: 0.03 },
      uIntro: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0, 1) },
      uDeconstruct: { value: 0 },
      uMouse: { value: this._mouse },
      uMouseStrength: { value: 0 },
      uMouseRadius: { value: 1.05 },
      /* V8.0bc: the earth uniforms must exist on the terrain material from
         the first frame; at 1 the shader takes the untouched V4.9d.3 path. */
      uEarthProgress: { value: 1 },
      uEarthYaw: { value: 0 },
      uEarthTilt: { value: 0 },
      uEarthRadius: { value: EARTH_RADIUS },
      uEarthMode: { value: 0 },
      /* V8.0bc.1: direct blend stage 0 EARTH · 1 REGION · 2 TERRAIN;
         weather vocabulary index 0 clear · 1 clouds · 2 rain · 3 snow ·
         4 wind · 5 fog, applied to the existing flow particles only. */
      uStage: { value: 2 },
      uWeatherMode: { value: 1 },
      uLegacyWeather: { value: 0 },
      uExit: { value: 0 },
      uExplode: { value: 0 },
      uPartFocus: { value: -1 },
      uPartIsolate: { value: 0 },
      uPartMode: { value: 2 },
      uDayMode: { value: this._dayMode ? 1 : 0 },

      uColorCore: { value: new THREE.Color(0.88, 0.93, 0.97) },
      uColorEdge: { value: new THREE.Color(0.50, 0.57, 0.63) },
      uColorAccent: { value: new THREE.Color(0.64, 1.00, 0.23) },
      uColorMist: { value: new THREE.Color(0.72, 0.80, 0.86) }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: TERRAIN_VERT,
      fragmentShader: TERRAIN_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    if (this._dayMode) this.material.blending = THREE.NormalBlending;

    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const initialCount = pickInitialCount({ mobile: this.mobile });
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = createQualityState(initialCount, { mobile: this.mobile });
    this.geometry = this._createTerrainGeometry(initialCount);

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    if (this._weatherLayerEnabled) {
      try {
        this.weatherLayer = createWeatherLayer({
          THREE,
          scene: this.scene,
          parent: this.points,
          camera: this.camera,
          variant: this.terrainVariant,
          mobile: this.mobile
        });
      } catch (err) {
        this.weatherLayer = null;
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[V8.1.1] weather layer unavailable:', err);
        }
      }
    }

    this._applyTerrainUniforms(this.currentState.terrain, this.currentState.weather && this.currentState.weather.wx);
  }

  /* V1.2 — PAVILION FIELD. One more sampling law on the same renderer,
     scene, quality governor and Points lifecycle; no second WebGL context. */
  _initPavilionPipeline() {
    const THREE = this.THREE;
    const model = this.pavilionModel || pavilionModelFor('procedural');
    const colors = model.colors || [];
    const swatch = (i, fallback) => {
      const c = colors[i] || fallback;
      return new THREE.Color(c[0], c[1], c[2]);
    };
    this.uniforms = {
      uTime: { value: 0 },
      uSize: { value: 1.14 },
      uPixelRatio: { value: 1 },
      uOpacity: { value: 1 },
      uBrightness: { value: 1 },
      uPointScale: { value: 1 },
      uMinCssPx: { value: 0 },
      uMaxScale: { value: 1 },
      uExit: { value: 0 },
      uDayMode: { value: this._dayMode ? 1 : 0 },
      uExplode: { value: 0 },
      uPartFocus: { value: -1 },
      uPartIsolate: { value: 0 },
      uPartMode: { value: 3 },
      uColorAccent: { value: new THREE.Color(0.64, 1.00, 0.23) },
      uColorRoof: { value: swatch(0, [0.63, 0.78, 0.98]) },
      uColorFrame: { value: swatch(1, [0.37, 0.52, 0.69]) },
      uColorWall: { value: swatch(2, [0.49, 0.61, 0.72]) },
      uColorBase: { value: swatch(3, [0.23, 0.34, 0.45]) },
      uColorCore: { value: swatch(4, [0.82, 0.70, 0.53]) },
      uColorStair: { value: swatch(5, [0.36, 0.74, 0.82]) },
      uColorSite: { value: new THREE.Color(...(model.siteColor || [0.25, 0.36, 0.44])) }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: PAVILION_VERT,
      fragmentShader: PAVILION_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: this._dayMode ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false
    });
    if (model.id === 'timber') {
      this.uniforms.uOpacity.value = TIMBER_POINT.opacity;
      this.uniforms.uBrightness.value = TIMBER_POINT.brightness;
      this.uniforms.uPointScale.value = TIMBER_POINT.scale;
      this.uniforms.uMinCssPx.value = TIMBER_POINT.minCssPx;
      this.uniforms.uMaxScale.value = TIMBER_POINT.maxScale;
    }
    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const initialCount = pickInitialCount({ mobile: this.mobile });
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = createQualityState(initialCount, { mobile: this.mobile });
    this.geometry = this._createPavilionGeometry(initialCount);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    if (this._isTimber()) this._applyDayPalette();
    this._applyPavilionUniforms(0);
  }

  _isTimber() {
    return this.mode === 'pavilion' && !!this.pavilionModel && this.pavilionModel.id === 'timber';
  }

  _applyPavilionUniforms(dt) {
    if (!this.uniforms || this.mode !== 'pavilion') return;
    this.uniforms.uTime.value = this.time;
    if (this.uniforms.uSize) this.uniforms.uSize.value = 1.14 * this.framing.pointScale;
    if (this.uniforms.uOpacity) {
      this.uniforms.uOpacity.value = this._isTimber() ? TIMBER_POINT.opacity : 1;
    }
  }

  /* Cache a bounded sample of the existing buffers, including both
     endpoints of the pavilion's assembly. No per-frame geometry reads. */
  _stageFitSamples(centerY) {
    const d = this.data;
    if (!d?.position) return null;
    if (this._fitSource === d.position) return this._fitSamples;
    const stride = Math.max(1, Math.floor(d.count / (this.options.stageInsets ? 1600 : 720)));
    const pts = [];
    for (let i = 0; i < d.count; i += stride) {
      const j = i * 3;
      const x = d.position[j], y = d.position[j + 1] - centerY, z = d.position[j + 2];
      pts.push(x, y, z);
      if (d.aExplode) pts.push(x + d.aExplode[j], y + d.aExplode[j + 1], z + d.aExplode[j + 2]);
    }
    this._fitSource = d.position;
    this._fitSamples = new Float32Array(pts);
    return this._fitSamples;
  }

  _fitStageRect(rect, width, height, rig = TIMBER_LOOK) {
    const pts = this._stageFitSamples(rig.centerY ?? rig.targetY);
    if (!pts?.length) return null;
    const fov = (this.camera.fov * Math.PI) / 180;
    const tanV = Math.tan(fov / 2);
    const tanH = tanV * Math.max(0.40, width / height);
    const { yaw, pitch } = rig;
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    /* Camera-space right, up and toward-camera vectors for the home rig. */
    const dx = sy * cp, dy = sp, dz = cy * cp;
    const rx = cy, rz = -sy;
    const ux = -sy * sp, uy = cp, uz = -cy * sp;
    const fill = rig.fill ?? 1;
    const kx = tanH * Math.max(0.05, rect.w / width) * fill;
    const ky = tanV * Math.max(0.05, rect.h / height) * fill;
    let need = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i], y = pts[i + 1], z = pts[i + 2];
      const off = x * dx + y * dy + z * dz;
      const lat = x * rx + z * rz;
      const vert = x * ux + y * uy + z * uz;
      need = Math.max(need, off + Math.max(Math.abs(lat) / kx, Math.abs(vert) / ky));
    }
    let distance = need * 1.012 + 0.01;
    let minX, maxX, minY, maxY;
    // A skewed silhouette can leave one half of the fitted box empty.
    // Refine its projected span before centering, only on layout changes.
    const passes = this.options.stageInsets && this.mode !== 'pavilion' ? 3 : 1;
    for (let pass = 0; pass < passes; pass++) {
      minX = minY = Infinity;
      maxX = maxY = -Infinity;
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i], y = pts[i + 1], z = pts[i + 2];
        const off = x * dx + y * dy + z * dz;
        const depth = Math.max(0.05, distance - off);
        const nx = (x * rx + z * rz) / (depth * tanH);
        const ny = (x * ux + y * uy + z * uz) / (depth * tanV);
        minX = Math.min(minX, nx);
        maxX = Math.max(maxX, nx);
        minY = Math.min(minY, ny);
        maxY = Math.max(maxY, ny);
      }
      if (pass + 1 < passes) {
        const ratio = Math.max((maxX - minX) * width / (2 * rect.w), (maxY - minY) * height / (2 * rect.h));
        distance *= 1 + 0.75 * (ratio - 1);
      }
    }
    /* setViewOffset shifts the optical axis, not the orbit pivot: dragging
       still rotates the pavilion about its own centre. */
    const currentX = width * 0.5 + (minX + maxX) * width * 0.25;
    const currentY = height * 0.5 - (minY + maxY) * height * 0.25;
    return {
      distance,
      offsetX: -((rect.x + rect.w * 0.5) - currentX),
      offsetY: -((rect.y + rect.h * 0.5) - currentY)
    };
  }

  _timberViewRects(width, height) {
    const doc = (this.canvas && this.canvas.ownerDocument) ||
      (typeof document !== 'undefined' ? document : null);
    const measure = (selector) => {
      if (!doc) return null;
      const el = doc.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1
        ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
        : null;
    };
    const header = measure('.pl-head');
    const intro = measure('.pl-intro');
    const side = measure('.pl-side');
    const deck = measure('.pl-forecast-deck');
    const dock = measure('.pl-mode-dock');
    const pad = 14;
    const top = Math.max(header ? header.bottom + 10 : pad, pad);
    let bottom = deck ? Math.min(height - pad, deck.top - 12) : height - pad;
    if (dock) bottom = Math.min(bottom, dock.top - 10);
    bottom = Math.max(top + 120, bottom);
    const rects = [];
    /* First choice: the central column between the title and weather notes. */
    const x1 = intro ? intro.right + 16 : pad;
    const x2 = side ? side.left - 16 : width - pad;
    if (x2 - x1 >= 210 && bottom - top >= 180) {
      rects.push({ x: x1, y: top, w: x2 - x1, h: bottom - top });
    }
    /* Second choice on short/wide screens: the clear band below both notes. */
    const below = Math.max(top, intro ? intro.bottom + 12 : top, side ? side.bottom + 12 : top);
    if (bottom - below >= 150) {
      rects.push({ x: pad, y: below, w: width - 2 * pad, h: bottom - below });
    }
    /* Narrow stacks (the existing <=940px layout scrolls its notes) still
       get a fitted, unclipped default camera inside the safe viewport band. */
    if (!rects.length) {
      rects.push({ x: pad, y: top, w: width - 2 * pad, h: Math.max(120, bottom - top) });
    }
    return rects;
  }

  _applyDecomposeUniforms(step) {
    if (!this.uniforms) return;
    const d = this.decompose;
    const profile = this._decomposeProfile();
    const limit = this._decomposeLimit(profile);
    let structural = false;
    if (profile !== d.profile) {
      d.profile = profile;
      d.focus = -1;
      d.isolate = false;
      structural = true;
    }
    if (d.focus >= limit) {
      d.focus = -1;
      d.isolate = false;
      structural = true;
    }
    if (this.reduced) d.value = d.target;
    else {
      d.value += (d.target - d.value) * (1 - Math.exp(-6.4 * step));
      if (Math.abs(d.target - d.value) < 0.0008) d.value = d.target;
    }
    const u = this.uniforms;
    if (u.uExplode) u.uExplode.value = d.value;
    if (u.uPartFocus) u.uPartFocus.value = d.focus;
    if (u.uPartIsolate) u.uPartIsolate.value = d.isolate ? 1 : 0;
    if (u.uPartMode) u.uPartMode.value = profile === 'earth' ? 0 : (profile === 'region' ? 1 : (profile === 'terrain' ? 2 : 3));
    if (structural) this._emitDecompose(true);
  }

  /* V8.4.0 — URBAN FIELD. Same renderer/scene/Points contract as TERRAIN;
     only the target-point generator and vertex stage are new. */
  _initUrbanPipeline() {
    const THREE = this.THREE;
    const profile = this.urban.weather;
    this.uniforms = {
      uTime: { value: 0 },
      uSize: { value: 1.28 * this.framing.pointScale },
      uOpacity: { value: 1 },
      uPixelRatio: { value: 1 },
      uHeight: { value: this.urban.height },
      uRange: { value: this.urban.range },
      uDeconstruct: { value: 0 },
      uDayMode: { value: this._dayMode ? 1 : 0 },
      uWeatherMode: { value: profile.mode },
      uWindDrive: { value: profile.windDrive },
      uHumidity: { value: profile.humidity },
      uExit: { value: 0 },
      uExplode: { value: 0 },
      uPartFocus: { value: -1 },
      uPartIsolate: { value: 0 },
      uPartMode: { value: 4 },
      uAccent: { value: new THREE.Color(profile.accent[0], profile.accent[1], profile.accent[2]) }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: URBAN_VERT,
      fragmentShader: URBAN_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: this._dayMode ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false
    });
    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const initialCount = pickInitialCount({ mobile: this.mobile });
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = createQualityState(initialCount, { mobile: this.mobile });
    this.geometry = this._createUrbanGeometry(initialCount);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this._applyUrbanUniforms();
  }

  /* V8.4.1 — CHRISTMAS TREE FIELD. Five deterministic samplers share one
     Points object, one material and one GPU program. Tree mode changes swap
     only static attributes (no timers, textures or extra render passes). */
  /* Public, side-effect-free view of the shared opening clock. The page overlay
     reads this in onRenderFrame so it never owns a second rAF or timer. */
  christmasTimeline() {
    return this._christmasTimeline();
  }

  _christmasTimeline() {
    const reduced = !!this.reduced;
    const age = Math.max(0, Number(this.christmas && this.christmas.introAge) || 0);
    const duration = reduced ? CHRISTMAS_REDUCED_DURATION : CHRISTMAS_INTRO_DURATION;
    const progress = clamp(age / duration, 0, 1);
    if (reduced) {
      return {
        age, duration, progress, reduced: true, ready: progress >= 1,
        night: progress, sleigh: 1, sleighAlpha: 0, seedFall: 0, seedAlpha: 0,
        ripple: 1, rippleAlpha: 0, ground: 1, grow: 1, star: 1, theme: progress,
        decor: 1, apple: 1, orbit: 1, cards: 1, snow: 1,
        title: progress, skyReveal: progress, phase: progress < 1 ? 5 : 6,
        phaseLabel: progress < 1 ? '温暖渐显' : 'Merry Christmas'
      };
    }
    const night = christmasSeg(age, 0.18, 1.95);
    const sleigh = clamp((age - FLIGHT.start) / FLIGHT.lap, 0, 1);
    const sleighAlpha = christmasSeg(age, FLIGHT.start - 0.25, FLIGHT.start + 0.25)
      * (1 - christmasSeg(age, FLIGHT.end - 0.55, FLIGHT.end));
    const seedFall = clamp((age - FLIGHT.drop) / (OPENING.seedLand - FLIGHT.drop), 0, 1);
    const seedAlpha = christmasSeg(age, FLIGHT.drop, FLIGHT.drop + 0.22)
      * (1 - christmasSeg(age, OPENING.seedLand - 0.08, OPENING.seedLand + 0.22));
    const ripple = christmasSeg(age, OPENING.seedLand - 0.02, OPENING.rippleEnd);
    const rippleAlpha = 1 - ripple;
    const ground = christmasSeg(age, OPENING.seedLand - 0.04, OPENING.rippleEnd - 0.05);
    const grow = christmasSeg(age, OPENING.growStart, OPENING.growEnd);
    const star = christmasSeg(age, OPENING.growEnd, OPENING.growEnd + 1.15);
    const theme = christmasSeg(age, OPENING.decorStart, OPENING.themeEnd);
    const decor = christmasSeg(age, OPENING.decorStart, OPENING.decorStart + 1.45);
    const apple = christmasSeg(age, OPENING.appleStart, OPENING.appleEnd);
    const orbit = christmasSeg(age, OPENING.orbitStart, OPENING.orbitEnd);
    const cards = christmasSeg(age, OPENING.cardsStart, OPENING.cardsEnd);
    const snow = christmasSeg(age, OPENING.snowStart, OPENING.snowEnd);
    const title = christmasSeg(age, OPENING.titleStart, OPENING.titleEnd);
    const ready = age >= OPENING.total;
    let phase = 6;
    if (age < 0.45) phase = 0;
    else if (age < FLIGHT.drop) phase = 1;
    else if (age < OPENING.growStart) phase = 2;
    else if (age < OPENING.growEnd) phase = 3;
    else if (age < OPENING.themeEnd) phase = 4;
    else if (!ready) phase = 5;
    const phaseLabels = ['极夜初醒', '星夜雪橇', '星种落地', '松林生长', '灯火苏醒', '星夜盛放', 'Merry Christmas'];
    return {
      age, duration, progress, reduced: false, ready,
      night, sleigh, sleighAlpha, seedFall, seedAlpha, ripple, rippleAlpha,
      ground, grow, star, theme, decor, apple, orbit, cards, snow, title,
      skyReveal: clamp(night * 0.62 + theme * 0.38, 0, 1),
      phase, phaseLabel: phaseLabels[phase]
    };
  }

  _christmasCountBudget() {
    if (!this.mobile) return 80000;
    let mem = 4, cores = 4;
    try {
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      mem = (nav && Number(nav.deviceMemory)) || 4;
      cores = (nav && Number(nav.hardwareConcurrency)) || 4;
    } catch (err) { /* conservative defaults */ }
    if (this._glVersion === 1 || mem <= 2 || cores <= 4) return 15000;
    if (mem <= 4 || cores <= 6) return 20000;
    return 24000;
  }

  _capChristmasDpr(quality, count) {
    if (!quality) return quality;
    if (this.mobile) {
      quality.maxDpr = Math.min(this._deviceDpr || 2, 2);
      quality.maxDpr = Math.max(1.5, quality.maxDpr);
    } else {
      quality.maxDpr = Math.min(quality.maxDpr || 1.5, 1.5);
    }
    return quality;
  }

  _initChristmasPipeline() {
    const THREE = this.THREE;
    const CH = this.christmas;
    if (!CH.burstOrigin) CH.burstOrigin = new THREE.Vector3(0, 2.15, 0);
    const spriteAtlas = this._createChristmasSpriteAtlas();
    this.uniforms = {
      uSprites: { value: spriteAtlas },
      uTime: { value: this.time },
      uSize: { value: 1 },
      uPixelRatio: { value: this.renderer.getPixelRatio() },
      uOpacity: { value: 1 },
      uDayMode: { value: this._dayMode ? 1 : 0 },
      uPointer: { value: new THREE.Vector3() },
      uPointerStrength: { value: 0 },
      uPointerPolarity: { value: 1 },
      uBurst: { value: 0 },
      uBurstPulse: { value: 0 },
      uScatter: { value: 0 },
      uDecon: { value: 0 },
      uDeconTime: { value: 0 },
      uBurstOrigin: { value: CH.burstOrigin },
      uIntro: { value: this.reduced ? 1 : 0 },
      uMode: { value: CH.treeMode },
      uMorph: { value: 0 },
      uColorLime: { value: new THREE.Color(0.34, 0.78, 0.24) },
      uColorIce: { value: new THREE.Color(0.38, 0.64, 0.74) },
      uColorWarm: { value: new THREE.Color(0.90, 0.62, 0.32) },
      uColorRose: { value: new THREE.Color(0.82, 0.32, 0.30) },
      uColorMint: { value: new THREE.Color(0.18, 0.58, 0.42) },
      uColorViolet: { value: new THREE.Color(0.36, 0.34, 0.68) }
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: enhanceChristmasVertexShader(CHRISTMAS_VERT),
      fragmentShader: CHRISTMAS_FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      toneMapped: false,
      precision: (this.mobile || this._glVersion === 1) ? 'mediump' : 'highp'
    });
    const initialCount = this._christmasCountBudget();
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = this._capChristmasDpr(createQualityState(initialCount, { mobile: this.mobile }), initialCount);
    this.geometry = this._createChristmasGeometry(initialCount);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this._initChristmasExtras();
    CH.introAge = 0;
    this._applyChristmasUniforms(0);
  }

  /* A small, dependency-free safety net for hostile GPUs/drivers. The five
     samplers stay intact; only the bespoke ShaderMaterial is replaced by the
     stock Three.js PointsMaterial when a shader cannot be built or linked. */
  _initChristmasFallbackPipeline() {
    const THREE = this.THREE;
    const CH = this.christmas;
    if (!THREE || !this.scene || !CH) throw new Error('CHRISTMAS_FALLBACK_NO_SCENE');
    if (!CH.burstOrigin) CH.burstOrigin = new THREE.Vector3(0, 2.15, 0);
    const initialCount = this._christmasCountBudget();
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = this._capChristmasDpr(createQualityState(initialCount, { mobile: this.mobile }), initialCount);
    this._christmasFallback = true;
    const geometry = this._createChristmasGeometry(initialCount);
    this.geometry = geometry;
    this.material = this._createChristmasBasicMaterial();
    this.uniforms = null;
    this._prepareChristmasFallbackGeometry(geometry);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this._initChristmasExtras();
    CH.introAge = 0;
    this._notifyChristmasFallback();
  }

  /* V8806 — pure-code aurora sky. A single full-screen triangle is rendered
     into the same WebGL canvas before the particle scene. It never touches
     the tree material, geometry or rAF loop, and any failure disables only
     the sky layer. */
  _initAuroraVeil() {
    const THREE = this.THREE;
    if (this.transparentStage) {
      /* christmas.html owns a dedicated, always-on DOM aurora layer. */
      this._disposeChristmasAurora();
      return;
    }
    if (!THREE || !AURORA_VERT || !AURORA_FRAG) return;
    this._disposeChristmasAurora();
    try {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute([
        -1, -1, 0, 3, -1, 0, -1, 3, 0
      ], 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
        0, 0, 2, 0, 0, 2
      ], 2));
      const uniforms = {
        uAuroraTime: { value: 0 },
        uAuroraIntensity: { value: this.reduced ? 0.40 : 1 },
        uSkyReveal: { value: 0 },
        uDayMode: { value: this._dayMode ? 1 : 0 },
        uAuroraA: { value: new THREE.Color().setRGB(0.12, 0.72, 0.55) },
        uAuroraB: { value: new THREE.Color().setRGB(0.10, 0.42, 0.80) },
        uAuroraC: { value: new THREE.Color().setRGB(0.42, 0.26, 0.86) }
      };
      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        transparent: true,
        toneMapped: false
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      const scene = new THREE.Scene();
      scene.add(mesh);
      this.auroraGeometry = geometry;
      this.auroraScene = scene;
      this.auroraCamera = new THREE.Camera();
      this.auroraMesh = mesh;
      this.auroraMaterial = material;
      this._auroraUniforms = uniforms;
      this._auroraEnabled = true;
    } catch (err) {
      this._auroraEnabled = false;
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Aurora veil disabled; particle tree continues:', err && err.stack ? err.stack : err);
      }
    }
  }

  _disposeChristmasAurora() {
    this._auroraEnabled = false;
    this._auroraRendering = false;
    if (this.auroraMesh && this.auroraMesh.parent) this.auroraMesh.parent.remove(this.auroraMesh);
    if (this.auroraGeometry && typeof this.auroraGeometry.dispose === 'function') this.auroraGeometry.dispose();
    if (this.auroraMaterial && typeof this.auroraMaterial.dispose === 'function') this.auroraMaterial.dispose();
    this.auroraGeometry = null;
    this.auroraScene = null;
    this.auroraCamera = null;
    this.auroraMesh = null;
    this.auroraMaterial = null;
    this._auroraUniforms = null;
  }

  _applyAuroraUniforms() {
    const U = this._auroraUniforms;
    const tl = this._christmasTimeline();
    const theme = CHRISTMAS_THEMES[(this.christmas.theme || 0) % CHRISTMAS_THEMES.length] || CHRISTMAS_THEMES[0];
    if (U) {
      U.uAuroraTime.value = this.reduced ? 14.0 : this.time;
      U.uAuroraIntensity.value = this.reduced ? 0.40 : (this._dayMode ? 0.58 : 1.0) * (0.55 + 0.45 * tl.theme);
      if (U.uSkyReveal) U.uSkyReveal.value = tl.skyReveal;
      U.uDayMode.value = this._dayMode ? 1 : 0;
      if (U.uAuroraA) U.uAuroraA.value.setRGB(theme.aurora[0][0], theme.aurora[0][1], theme.aurora[0][2]);
      if (U.uAuroraB) U.uAuroraB.value.setRGB(theme.aurora[1][0], theme.aurora[1][1], theme.aurora[1][2]);
      if (U.uAuroraC) U.uAuroraC.value.setRGB(theme.aurora[2][0], theme.aurora[2][1], theme.aurora[2][2]);
    }
    const C = this.uniforms;
    if (C && C.uColorLime) {
      const p = theme.palette;
      C.uColorLime.value.setRGB(p[0][0], p[0][1], p[0][2]);
      C.uColorIce.value.setRGB(p[1][0], p[1][1], p[1][2]);
      C.uColorWarm.value.setRGB(p[2][0], p[2][1], p[2][2]);
      C.uColorRose.value.setRGB(p[3][0], p[3][1], p[3][2]);
      C.uColorMint.value.setRGB(p[4][0], p[4][1], p[4][2]);
      C.uColorViolet.value.setRGB(p[5][0], p[5][1], p[5][2]);
    }
  }

  /* V8807 — one 256px canvas atlas keeps every festive point shape in a
     single GPU draw: soft dot, four-ray star, six-arm snowflake, and bokeh. */
  _createChristmasSpriteAtlas() {
    const THREE = this.THREE;
    if (!THREE) return null;
    const doc = (this.canvas && this.canvas.ownerDocument)
      || (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.createElement !== 'function') return null;
    try {
      const canvas = doc.createElement('canvas');
      canvas.width = 256; canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.clearRect(0, 0, 256, 256);
      const white = (a) => 'rgba(255,255,255,' + a + ')';
      let g = ctx.createRadialGradient(64, 64, 0, 64, 64, 60);
      g.addColorStop(0, white(1)); g.addColorStop(0.2, white(0.96));
      g.addColorStop(0.48, white(0.38)); g.addColorStop(1, white(0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
      ctx.save();
      ctx.beginPath(); ctx.rect(128, 0, 128, 128); ctx.clip();
      g = ctx.createRadialGradient(192, 64, 0, 192, 64, 62);
      g.addColorStop(0, white(0.55)); g.addColorStop(0.3, white(0.24));
      g.addColorStop(0.68, white(0.06)); g.addColorStop(1, white(0));
      ctx.fillStyle = g; ctx.fillRect(128, 0, 128, 128);
      ctx.translate(192, 64); ctx.globalCompositeOperation = 'lighter';
      const ray = (len, wid, rot, alpha) => {
        ctx.save(); ctx.rotate(rot); ctx.beginPath();
        ctx.moveTo(0, -len);
        ctx.quadraticCurveTo(wid, -wid, len, 0);
        ctx.quadraticCurveTo(wid, wid, 0, len);
        ctx.quadraticCurveTo(-wid, wid, -len, 0);
        ctx.quadraticCurveTo(-wid, -wid, 0, -len);
        ctx.fillStyle = white(alpha); ctx.fill(); ctx.restore();
      };
      ray(58, 3.0, 0, 0.98); ray(58, 3.0, Math.PI / 2, 0.98);
      ray(42, 1.8, Math.PI / 4, 0.56); ray(42, 1.8, -Math.PI / 4, 0.56);
      ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 128, 128, 128); ctx.clip();
      ctx.translate(64, 192);
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, 56);
      g.addColorStop(0, white(0.34)); g.addColorStop(0.5, white(0.1)); g.addColorStop(1, white(0));
      ctx.fillStyle = g; ctx.fillRect(-64, -64, 128, 128);
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = white(0.96); ctx.lineCap = 'round'; ctx.lineWidth = 2.7;
      for (let k = 0; k < 6; k += 1) {
        ctx.save(); ctx.rotate(k * Math.PI / 3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -52); ctx.stroke();
        for (const [r, b] of [[24, 10], [37, 8]]) {
          ctx.beginPath(); ctx.moveTo(0, -r);
          ctx.lineTo(b, -r - b * 0.85); ctx.moveTo(0, -r);
          ctx.lineTo(-b, -r - b * 0.85); ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      g = ctx.createRadialGradient(192, 192, 0, 192, 192, 62);
      g.addColorStop(0, white(0.36)); g.addColorStop(0.28, white(0.26));
      g.addColorStop(0.6, white(0.1)); g.addColorStop(0.77, white(0.5));
      g.addColorStop(0.88, white(0.24)); g.addColorStop(1, white(0));
      ctx.fillStyle = g; ctx.fillRect(128, 128, 128, 128);
      const texture = new THREE.CanvasTexture(canvas);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      if (THREE.ClampToEdgeWrapping) {
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
      }
      texture.needsUpdate = true;
      this._christmasSpriteAtlas = texture;
      return texture;
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas sprite atlas unavailable:', err && err.stack ? err.stack : err);
      }
      return null;
    }
  }

  _disposeChristmasSpriteAtlas() {
    if (this._christmasSpriteAtlas && typeof this._christmasSpriteAtlas.dispose === 'function') {
      this._christmasSpriteAtlas.dispose();
    }
    this._christmasSpriteAtlas = null;
  }

  /* V8807 — two-pass, half-resolution bloom. The base scene renders to a
     linear target; a threshold extract + separable blur + toned composite
     returns to the canvas. Any failure drops back to the direct renderer
     path without touching the particle material or animation loop. */
  /* V8.8.2 — first-switch and first-frame parity. A fresh XMAS engine may be
     created while the previous model's canvas/theme is still on screen, so
     normalize every renderer/post-process value that can leak into frame 0. */
  _resetChristmasRenderState(reason) {
    if (this.mode !== 'christmas' || !this.renderer) return;
    const renderer = this.renderer;
    const THREE = this.THREE;
    try {
      if (typeof renderer.setRenderTarget === 'function') renderer.setRenderTarget(null);
      renderer.autoClear = true;
      if ('autoClearColor' in renderer) {
        renderer.autoClearColor = true;
        renderer.autoClearDepth = true;
        renderer.autoClearStencil = true;
      }
      /* v=8818 — the standalone Christmas page passes transparentStage:true so
         its own aurora sky layer shows through the particle stage. Root XMAS
         (now only a redirect) keeps an opaque midnight clear. Never force
         opaque here when transparentStage is explicitly requested. */
      if (typeof renderer.setClearColor === 'function') renderer.setClearColor(this.transparentStage ? 0x000000 : 0x050807, this.transparentStage ? 0 : 1);
      if (typeof renderer.setClearAlpha === 'function') renderer.setClearAlpha(this.transparentStage ? 0 : 1);
      if (typeof renderer.setScissorTest === 'function') renderer.setScissorTest(false);
      if (typeof renderer.setViewport === 'function') {
        /* Viewport is in CSS pixels. Derive it from the drawing buffer we just
           sized in _resize(); a freshly mounted canvas can still report 0
           clientWidth on its first frame, which would leave a 1×1 scissor. */
        const pr = typeof renderer.getPixelRatio === 'function' ? Math.max(0.01, renderer.getPixelRatio()) : 1;
        const vw = Math.floor((this.canvas.width || 0) / pr);
        const vh = Math.floor((this.canvas.height || 0) / pr);
        renderer.setViewport(0, 0, Math.max(1, vw), Math.max(1, vh));
      }
      if (THREE) renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1;
      if (this.scene && THREE) {
        if (!(this._christmasFallbackBackground instanceof THREE.Color)) {
          this._christmasFallbackBackground = new THREE.Color(0x050807);
        }
        this.scene.background = this.transparentStage ? null : this._christmasFallbackBackground;
      }
      const day = false; /* XMAS owns a fixed dark expose; site day/night cannot leak in. */
      if (this._bloomExtractMaterial) {
        this._bloomExtractMaterial.uniforms.uThreshold.value = 0.90;
      }
      if (this._bloomCompositeMaterial) {
        const CU = this._bloomCompositeMaterial.uniforms;
        CU.uStrength.value = 0.14;
        if (CU.uExposure) CU.uExposure.value = 0.82;
        if (CU.uDayMode) CU.uDayMode.value = 0;
      }
      if (this._auroraUniforms) {
        const U = this._auroraUniforms;
        const auroraTime = Number(U.uAuroraTime.value);
        U.uAuroraTime.value = Number.isFinite(auroraTime) ? Math.max(0, Math.min(auroraTime, 3600)) : 0;
        U.uAuroraIntensity.value = this.reduced ? 0.30 : 0.64;
        U.uDayMode.value = 0;
        const theme = CHRISTMAS_THEMES[(this.christmas.theme || 0) % CHRISTMAS_THEMES.length] || CHRISTMAS_THEMES[0];
        U.uAuroraA.value.setRGB(theme.aurora[0][0], theme.aurora[0][1], theme.aurora[0][2]);
        U.uAuroraB.value.setRGB(theme.aurora[1][0], theme.aurora[1][1], theme.aurora[1][2]);
        U.uAuroraC.value.setRGB(theme.aurora[2][0], theme.aurora[2][1], theme.aurora[2][2]);
      }
      if (this._bloomEnabled) {
        const mipsOk = Array.isArray(this._bloomMips) && this._bloomMips.length === 2
          && this._bloomMips.every((mip) => !!(mip && mip.a && mip.b && mip.w > 0 && mip.h > 0));
        const valid = !!(mipsOk && this._bloomTargetMain
          && this._bloomExtractMaterial && this._bloomBlurMaterial && this._bloomCompositeMaterial
          && this._bloomBlurMaterial.uniforms.uTexel.value.x > 0
          && this._bloomBlurMaterial.uniforms.uTexel.value.y > 0);
        if (!valid) this._bloomEnabled = false;
      }
    } catch (err) {
      this._bloomEnabled = false;
      try {
        if (typeof renderer.setClearColor === 'function') renderer.setClearColor(this.transparentStage ? 0x000000 : 0x050807, this.transparentStage ? 0 : 1);
        if (typeof renderer.setClearAlpha === 'function') renderer.setClearAlpha(this.transparentStage ? 0 : 1);
        if (this.scene && THREE) {
          if (!(this._christmasFallbackBackground instanceof THREE.Color)) {
            this._christmasFallbackBackground = new THREE.Color(0x050807);
          }
          this.scene.background = this.transparentStage ? null : this._christmasFallbackBackground;
        }
      } catch (fallbackError) { /* keep the direct dark renderer path alive */ }
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas render-state reset failed; using direct dark render:', reason || '', err && err.stack ? err.stack : err);
      }
    }
  }

  _initChristmasBloom(w, h, pixelRatio) {
    const THREE = this.THREE;
    if (!THREE || !this.renderer) return;
    if (this.mobile || this.reduced) {
      this._bloomEnabled = false;
      if (this._bloomScene) {
        try { this._disposeChristmasBloom(); } catch (err) { /* direct render remains available */ }
      }
      return;
    }
    try {
      if (!this._bloomScene) {
        const makeMaterial = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
          uniforms,
          vertexShader: CHRISTMAS_BLOOM_VERT,
          fragmentShader,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          transparent: false,
          toneMapped: false
        });
        this._bloomScene = new THREE.Scene();
        this._bloomCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this._bloomGeometry = new THREE.PlaneGeometry(2, 2);
        this._bloomExtractMaterial = makeMaterial(CHRISTMAS_BLOOM_EXTRACT, {
          tBase: { value: null }, uThreshold: { value: 0.70 }
        });
        this._bloomBlurMaterial = makeMaterial(CHRISTMAS_BLOOM_BLUR, {
          tInput: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) },
          uDirection: { value: new THREE.Vector2(1, 0) }
        });
        this._bloomCompositeMaterial = makeMaterial(CHRISTMAS_BLOOM_COMPOSITE, {
          tBase: { value: null }, tBloom0: { value: null }, tBloom1: { value: null },
          tBloom2: { value: null }, uStrength: { value: 0.14 }, uExposure: { value: 0.82 },
          uDayMode: { value: 0 }
        });
        /* v8.13 — the bloom pass now paints premultiplied coverage onto the
           transparent canvas. The opening sky stays visible behind it and the
           local WebGL sky hands over to the aurora without a hard cut. */
        this._bloomCompositeMaterial.transparent = true;
        this._bloomCompositeMaterial.premultipliedAlpha = true;
        this._bloomCompositeMaterial.blending = THREE.NormalBlending;
        this._bloomQuad = new THREE.Mesh(this._bloomGeometry, this._bloomExtractMaterial);
        this._bloomQuad.frustumCulled = false;
        this._bloomScene.add(this._bloomQuad);
        let hdrType = THREE.UnsignedByteType;
        let hdr = false;
        try {
          const ext = this.renderer.extensions;
          const gl2 = !!(this.renderer.capabilities && this.renderer.capabilities.isWebGL2);
          if (ext && typeof ext.has === 'function') {
            hdr = gl2
              ? (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))
              : (ext.has('EXT_color_buffer_half_float') && ext.has('OES_texture_half_float_linear'));
          }
        } catch (probeErr) { hdr = false; }
        if (hdr && THREE.HalfFloatType) hdrType = THREE.HalfFloatType;
        this._bloomHdr = hdr;
        const targetOptions = {
          minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
          depthBuffer: false, stencilBuffer: false, type: hdrType
        };
        this._bloomTargetMain = new THREE.WebGLRenderTarget(1, 1, {
          minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
          depthBuffer: true, stencilBuffer: false, type: hdrType
        });
        this._bloomMips = [];
        for (let i = 0; i < 2; i += 1) {
          const a = new THREE.WebGLRenderTarget(1, 1, targetOptions);
          const b = new THREE.WebGLRenderTarget(1, 1, targetOptions);
          this._bloomMips.push({ a, b, w: 1, h: 1 });
        }
        this._bloomSize = { w: 0, h: 0 };
      }
      const rw = Math.max(1, Math.round(w * pixelRatio));
      const rh = Math.max(1, Math.round(h * pixelRatio));
      if (this._bloomSize.w !== rw || this._bloomSize.h !== rh) {
        this._bloomTargetMain.setSize(rw, rh);
        for (let i = 0; i < 2; i += 1) {
          const mip = this._bloomMips[i];
          const scale = 0.5 / Math.pow(2, i);
          mip.w = Math.max(1, Math.round(rw * scale));
          mip.h = Math.max(1, Math.round(rh * scale));
          mip.a.setSize(mip.w, mip.h);
          mip.b.setSize(mip.w, mip.h);
        }
        this._bloomBlurMaterial.uniforms.uTexel.value.set(1 / this._bloomMips[0].w, 1 / this._bloomMips[0].h);
        this._bloomSize = { w: rw, h: rh };
      }
      this._bloomCompositeMaterial.uniforms.tBloom0.value = this._bloomMips[0].a.texture;
      this._bloomCompositeMaterial.uniforms.tBloom1.value = this._bloomMips[1].a.texture;
      this._bloomCompositeMaterial.uniforms.tBloom2.value = this._bloomMips[1].a.texture;
      this._bloomEnabled = true;
    } catch (err) {
      this._bloomEnabled = false;
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas bloom disabled; direct render continues:', err && err.stack ? err.stack : err);
      }
      try { this._disposeChristmasBloom(); } catch (disposeErr) { /* best effort */ }
    }
  }

  _disposeChristmasBloom() {
    this._bloomEnabled = false;
    for (const key of ['_bloomTargetMain']) {
      const target = this[key];
      if (target && typeof target.dispose === 'function') target.dispose();
      this[key] = null;
    }
    if (Array.isArray(this._bloomMips)) {
      for (const mip of this._bloomMips) {
        for (const target of [mip && mip.a, mip && mip.b]) {
          if (target && typeof target.dispose === 'function') target.dispose();
        }
      }
    }
    this._bloomMips = null;
    if (this._bloomQuad && this._bloomQuad.parent) this._bloomQuad.parent.remove(this._bloomQuad);
    for (const key of ['_bloomGeometry', '_bloomExtractMaterial', '_bloomBlurMaterial', '_bloomCompositeMaterial']) {
      const item = this[key];
      if (item && typeof item.dispose === 'function') item.dispose();
      this[key] = null;
    }
    this._bloomScene = null;
    this._bloomCamera = null;
    this._bloomQuad = null;
    this._bloomSize = null;
  }

  _renderChristmasBloom() {
    const renderer = this.renderer;
    const previousTarget = typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null;
    const previousAutoClear = renderer.autoClear;
    try {
      renderer.setRenderTarget(this._bloomTargetMain);
      renderer.autoClear = true;
      renderer.clear(true, true, true);
      if (this._auroraEnabled && this.auroraScene && this.auroraCamera) {
        try {
          this._auroraRendering = true;
          renderer.autoClear = true;
          renderer.render(this.auroraScene, this.auroraCamera);
        } catch (err) {
          this._auroraEnabled = false;
          if (typeof console !== 'undefined' && console.error) {
            console.error('[ParticleLab] Aurora veil failed in bloom path; particle tree continues:', err && err.stack ? err.stack : err);
          }
        } finally {
          this._auroraRendering = false;
        }
      }
      renderer.autoClear = false;
      renderer.render(this.scene, this.camera);
      const quad = this._bloomQuad;
      const mips = this._bloomMips;
      if (!Array.isArray(mips) || mips.length !== 2) throw new Error('CHRISTMAS_BLOOM_MIPS_MISSING');
      renderer.autoClear = true;
      quad.material = this._bloomExtractMaterial;
      this._bloomExtractMaterial.uniforms.tBase.value = this._bloomTargetMain.texture;
      this._bloomExtractMaterial.uniforms.uThreshold.value = 0.86;
      renderer.setRenderTarget(mips[0].a);
      renderer.render(this._bloomScene, this._bloomCamera);
      const blur = this._bloomBlurMaterial;
      for (let i = 0; i < 2; i += 1) {
        const mip = mips[i];
        if (i > 0) {
          const src = mips[i - 1];
          quad.material = blur;
          blur.uniforms.tInput.value = src.a.texture;
          blur.uniforms.uTexel.value.set(0.5 / src.w, 0.5 / src.h);
          blur.uniforms.uDirection.value.set(1, 1);
          renderer.setRenderTarget(mip.a);
          renderer.render(this._bloomScene, this._bloomCamera);
        }
        quad.material = blur;
        blur.uniforms.tInput.value = mip.a.texture;
        blur.uniforms.uTexel.value.set(1 / mip.w, 1 / mip.h);
        blur.uniforms.uDirection.value.set(1, 0);
        renderer.setRenderTarget(mip.b);
        renderer.render(this._bloomScene, this._bloomCamera);
        blur.uniforms.tInput.value = mip.b.texture;
        blur.uniforms.uDirection.value.set(0, 1);
        renderer.setRenderTarget(mip.a);
        renderer.render(this._bloomScene, this._bloomCamera);
      }
      const composite = this._bloomCompositeMaterial;
      quad.material = composite;
      composite.uniforms.tBase.value = this._bloomTargetMain.texture;
      composite.uniforms.tBloom0.value = mips[0].a.texture;
      composite.uniforms.tBloom1.value = mips[1].a.texture;
      composite.uniforms.tBloom2.value = mips[1].a.texture;
      composite.uniforms.uStrength.value = 0.12;
      composite.uniforms.uExposure.value = 0.82;
      composite.uniforms.uDayMode.value = 0;
      renderer.setRenderTarget(null);
      renderer.render(this._bloomScene, this._bloomCamera);
    } finally {
      renderer.setRenderTarget(previousTarget);
      renderer.autoClear = previousAutoClear;
    }
  }

  _renderChristmasScene() {
    const renderer = this.renderer;
    if (!renderer || !this.scene || !this.camera) return;
    this._resetChristmasRenderState('render');
    if (this._bloomEnabled && (!this.quality || this.quality.bloom !== false) && this._txUniform.value <= 0.001) {
      try {
        this._renderChristmasBloom();
        return;
      } catch (err) {
        this._bloomEnabled = false;
        this._resetChristmasRenderState('bloom-fallback');
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ParticleLab] Christmas bloom pass failed; direct render continues:', err && err.stack ? err.stack : err);
        }
      }
    }
    let auroraDrawn = false;
    if (this._auroraEnabled && this.auroraScene && this.auroraCamera) {
      const previousAutoClear = renderer.autoClear;
      try {
        renderer.autoClear = true;
        this._auroraRendering = true;
        renderer.render(this.auroraScene, this.auroraCamera);
        auroraDrawn = true;
      } catch (err) {
        this._auroraEnabled = false;
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ParticleLab] Aurora veil failed; particle tree continues:', err && err.stack ? err.stack : err);
        }
      } finally {
        this._auroraRendering = false;
        renderer.autoClear = previousAutoClear;
      }
    }
    const previousAutoClear = renderer.autoClear;
    try {
      /* Keep the sky veil drawn above: only the first aurora pass clears. */
      renderer.autoClear = auroraDrawn ? false : previousAutoClear;
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.autoClear = previousAutoClear;
    }
  }

  _initChristmasGround() {
    const THREE = this.THREE;
    if (!THREE || !this.scene) return;
    this._disposeChristmasGround();
    try {
      const group = new THREE.Group();
      group.name = 'christmas-ground-glow';
      group.position.y = 0.012;
      const make = (geometry, color, opacity, phase) => {
        const material = new THREE.MeshBasicMaterial({
          color, transparent: true, opacity, depthWrite: false, depthTest: true,
          blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide
        });
        material.userData.baseOpacity = opacity;
        material.userData.phase = phase;
        const mesh = new THREE.Mesh(geometry, material);
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = 2;
        mesh.frustumCulled = false;
        group.add(mesh);
        return material;
      };
      const materials = [
        make(new THREE.CircleGeometry(1.62, 64), new THREE.Color(0.18, 0.62, 0.46), 0.045, 0),
        make(new THREE.RingGeometry(0.78, 0.815, 64), new THREE.Color(0.42, 0.86, 0.30), 0.085, 1.3),
        make(new THREE.RingGeometry(1.18, 1.2, 64), new THREE.Color(0.28, 0.62, 0.66), 0.05, 2.6),
        make(new THREE.CircleGeometry(0.58, 48), new THREE.Color(1.0, 0.58, 0.26), 0.032, 3.8)
      ];
      this.scene.add(group);
      this.christmasGround = { group, materials };
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas ground glow unavailable:', err && err.stack ? err.stack : err);
      }
      this.christmasGround = null;
    }
  }

  _disposeChristmasGround() {
    if (!this.christmasGround) return;
    const { group } = this.christmasGround;
    if (group && group.parent) group.parent.remove(group);
    if (group && Array.isArray(group.children)) {
      for (const mesh of group.children) {
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
        if (mesh.material && typeof mesh.material.dispose === 'function') mesh.material.dispose();
      }
    }
    this.christmasGround = null;
  }

  _initChristmasExtras() {
    this._initAuroraVeil();
    this._initChristmasFrost();
    if (typeof this._initChristmasProps === 'function') this._initChristmasProps();
    if (typeof this._initChristmasWorld === 'function') this._initChristmasWorld();
    /* Snow trails follow the sculpted drift height, so they cover the cabin's
       outer ring without sinking beneath the surrounding snowfield. */
    this._initChristmasSnow();
  }

  _initChristmasFrost() {
    this._disposeChristmasFrost();
    if (this.mode !== 'christmas') return;
    const canvas = (typeof document !== 'undefined' && document.getElementById('christmas-frost-canvas'))
      || (this.stage && this.stage.querySelector && this.stage.querySelector('.xmas-frost__canvas'));
    if (!canvas) return;
    try {
      this._christmasFrost = createChristmasFrost({ canvas, mobile: !!this.mobile, reduced: !!this.reduced });
      this._christmasFrost.resize(this.canvas.clientWidth || 1280, this.canvas.clientHeight || 720);
      if (typeof this._christmasFrost.setStrength === 'function') this._christmasFrost.setStrength(this._christmasFrostStrength);
    } catch (err) {
      this._christmasFrost = null;
      if (typeof console !== 'undefined' && console.warn) console.warn('[ParticleLab] Frost garden disabled:', err && err.message ? err.message : err);
    }
  }

  _disposeChristmasFrost() {
    if (!this._christmasFrost) return;
    try { this._christmasFrost.dispose(); } catch (err) { /* best effort */ }
    this._christmasFrost = null;
  }

  _initChristmasSnow() {
    this._disposeChristmasSnow();
    if (this.mode !== 'christmas' || this.reduced || !this.THREE || !this.scene || !this.camera) return;
    try {
      this._christmasSnow = createChristmasSnow({
        THREE: this.THREE, scene: this.scene, camera: this.camera, canvas: this.canvas,
        mobile: !!this.mobile, reduced: !!this.reduced,
        heightAt: this._christmasWorld && this._christmasWorld.heightAt ? this._christmasWorld.heightAt : null
      });
    } catch (err) {
      this._christmasSnow = null;
      if (typeof console !== 'undefined' && console.warn) console.warn('[ParticleLab] Snow rose interaction disabled:', err && err.message ? err.message : err);
    }
  }

  _disposeChristmasSnow() {
    if (!this._christmasSnow) return;
    try { this._christmasSnow.dispose(); } catch (err) { /* best effort */ }
    this._christmasSnow = null;
  }

  _initChristmasDeconstruct() {
    this._disposeChristmasDeconstruct();
    if (this.mode !== 'christmas' || !this.uniforms || !this.uniforms.uDecon) return;
    try {
      this._christmasDeconstruct = createChristmasDeconstruct({
        THREE: this.THREE, scene: this.scene, camera: this.camera, uniforms: this.uniforms,
        aurora: this._auroraNoel || null, points: this.points || null,
        mobile: !!this.mobile, reduced: !!this.reduced
      });
    } catch (err) {
      this._christmasDeconstruct = null;
      if (typeof console !== 'undefined' && console.warn) console.warn('[ParticleLab] Long-press deconstruction disabled:', err && err.message ? err.message : err);
    }
  }

  _disposeChristmasDeconstruct() {
    if (!this._christmasDeconstruct) return;
    try { this._christmasDeconstruct.dispose(); } catch (err) { /* best effort */ }
    this._christmasDeconstruct = null;
  }

  _resetChristmasComfortLayers() {
    if (this.mode !== 'christmas') return;
    this._initChristmasFrost();
    this._initChristmasSnow();
    if (this._christmasWorld && typeof this._christmasWorld.reset === 'function') this._christmasWorld.reset();
    if (this._christmasDeconstruct) {
      if (this.reduced) this._longActive = false;
      this._initChristmasDeconstruct();
    }
  }

  getChristmasEffectsDebug() {
    return {
      mobile: !!this.mobile, glVersion: this._glVersion, reduced: !!this.reduced,
      blurDisabled: !this._bloomEnabled, count: this.data && this.data.count,
      frost: this._christmasFrost && this._christmasFrost.getDebug ? this._christmasFrost.getDebug() : null,
      snow: this._christmasSnow && this._christmasSnow.getDebug ? this._christmasSnow.getDebug() : null,
      deconstruct: this._christmasDeconstruct && this._christmasDeconstruct.getDebug ? this._christmasDeconstruct.getDebug() : null,
      world: this._christmasWorld && this._christmasWorld.getPropsDebug ? this._christmasWorld.getPropsDebug() : null,
      muted: !!this._christmasMuted, frostStrength: this._christmasFrostStrength, snowAmount: !!this._christmasSnowAmount
    };
  }

  /* AURORA NOËL batch 2 — five-layer 3D environment. Owns its geometry,
     materials, textures, lights, procedural ice/forest instances and its
     scoped exp-fog; all are released on tree change or scene exit. */
  _initChristmasWorld() {
    this._disposeChristmasWorld();
    if (this.mode !== 'christmas' || !this.THREE || !this.scene || !this.renderer) return;
    try {
      this._christmasWorld = createChristmasWorld({
        THREE: this.THREE, scene: this.scene, renderer: this.renderer, camera: this.camera,
        mobile: !!this.mobile, reduced: !!this.reduced
      });
      if (this._christmasWorld && typeof this._christmasWorld.setSnowDensity === 'function') {
        this._christmasWorld.setSnowDensity(this._christmasSnowAmount);
      }
    } catch (err) {
      this._christmasWorld = null;
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[ParticleLab] Aurora Noël environment unavailable; tree continues:', err && err.message ? err.message : err);
      }
    }
  }

  _disposeChristmasWorld() {
    if (this._christmasWorld) {
      try { this._christmasWorld.dispose(); } catch (err) { /* best effort */ }
      this._christmasWorld = null;
    }
    /* Legacy classic ground glow is no longer used under the sculpted drift;
       keep its disposal path for hot reloads of older instances. */
    if (this.christmasGround) this._disposeChristmasGround();
  }

  _disposeChristmasSkyStory() {
    const sky = this._christmasSky;
    if (!sky || !sky.root) { this._christmasSky = null; return; }
    const geometries = new Set();
    const materials = new Set();
    sky.root.traverse((o) => {
      if (o.geometry) geometries.add(o.geometry);
      if (Array.isArray(o.material)) {
        for (const material of o.material) if (material) materials.add(material);
      } else if (o.material) {
        materials.add(o.material);
      }
    });
    if (sky.root.parent) sky.root.parent.remove(sky.root);
    for (const g of geometries) if (typeof g.dispose === 'function') g.dispose();
    const textures = new Set();
    for (const m of materials) {
      for (const key in m) {
        const value = m[key];
        if (value && value.isTexture) textures.add(value);
      }
      if (typeof m.dispose === 'function') m.dispose();
    }
    for (const t of textures) if (typeof t.dispose === 'function') t.dispose();
    this._christmasSky = null;
  }

  /* A single lightweight cut-out caravan for the opening. It is built from
     shared unit primitives in a few draw calls' worth of warm silhouette: no
     texture, no external request. A local GLB may replace the sleigh visual
     asynchronously; this remains the always-available fallback. */
  _initChristmasSkyStory() {
    const THREE = this.THREE;
    this._disposeChristmasSkyStory();
    try {
      const root = new THREE.Group();
      root.name = 'christmas-sky-story';
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const sphereGeo = new THREE.SphereGeometry(1, 8, 6);
      const sleigh = new THREE.Group();
      sleigh.name = 'solstice-flight';
      const carriage = new THREE.Group();
      const team = [];
      const reins = [];
      sleigh.add(carriage);
      const makeMat = (hex, opacity, additive, list) => {
        const m = new THREE.MeshBasicMaterial({
          color: hex, transparent: true, opacity, depthWrite: false, depthTest: false,
          toneMapped: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        m.userData.baseOpacity = opacity;
        if (list) list.push(m);
        return m;
      };
      const sleighMats = [];
      const seedMats = [];
      const box = (parent, sx, sy, sz, x, y, z, hex, op, rz, ry, additive, list) => {
        const mesh = new THREE.Mesh(boxGeo, makeMat(hex, op, additive, list));
        mesh.scale.set(sx, sy, sz);
        mesh.position.set(x, y, z);
        mesh.rotation.set(0, ry || 0, rz || 0);
        mesh.renderOrder = 9;
        parent.add(mesh);
        return mesh;
      };
      const ball = (parent, sx, sy, sz, x, y, z, hex, op, additive, list) => {
        const mesh = new THREE.Mesh(sphereGeo, makeMat(hex, op, additive, list));
        mesh.scale.set(sx, sy, sz);
        mesh.position.set(x, y, z);
        mesh.renderOrder = 9;
        parent.add(mesh);
        return mesh;
      };
      /* Sleigh: curved body, tall back, gold runners, two tied parcels and a
         warm lantern. All parts sit behind the particle tree during the fly-by. */
      box(carriage, 0.84, 0.20, 0.44, 0.18, 0.0, 0, 0x9b6b3f, 0.95, 0, 0, false, sleighMats);
      ball(carriage, 0.28, 0.13, 0.23, -0.28, 0.06, 0, 0xc99a59, 0.96, false, sleighMats);
      box(carriage, 0.17, 0.45, 0.44, 0.60, 0.18, 0, 0xb07a42, 0.96, 0.10, 0, false, sleighMats);
      box(carriage, 0.76, 0.085, 0.045, 0.17, 0.13, 0.21, 0xe5b45e, 0.95, 0, 0, false, sleighMats);
      box(carriage, 0.76, 0.085, 0.045, 0.17, 0.13, -0.21, 0xe5b45e, 0.95, 0, 0, false, sleighMats);
      for (const side of [-1, 1]) {
        box(carriage, 1.06, 0.04, 0.045, 0.13, -0.30, side * 0.225, 0xf2d18a, 0.98, 0, 0, false, sleighMats);
        box(carriage, 0.035, 0.24, 0.035, -0.12, -0.18, side * 0.215, 0xe5b45e, 0.9, 0, 0, false, sleighMats);
        box(carriage, 0.035, 0.24, 0.035, 0.53, -0.18, side * 0.215, 0xe5b45e, 0.9, 0, 0, false, sleighMats);
        const curl = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.025, 6, 14, Math.PI * 1.35), makeMat(0xf2d18a, 0.96, false, sleighMats));
        curl.position.set(-0.40, -0.25, side * 0.225);
        curl.rotation.z = 0.82;
        curl.renderOrder = 9;
        carriage.add(curl);
      }
      box(carriage, 0.27, 0.24, 0.26, 0.28, 0.24, 0.02, 0xb8463f, 0.97, 0.14, 0.32, false, sleighMats);
      box(carriage, 0.04, 0.26, 0.28, 0.28, 0.25, 0.02, 0xffdc8c, 0.96, 0.14, 0.32, false, sleighMats);
      box(carriage, 0.29, 0.05, 0.05, 0.28, 0.25, 0.03, 0xffdc8c, 0.96, 0.14, 0.32, false, sleighMats);
      box(carriage, 0.22, 0.19, 0.21, 0.52, 0.20, -0.04, 0x2b9f80, 0.97, -0.1, -0.22, false, sleighMats);
      box(carriage, 0.04, 0.21, 0.23, 0.52, 0.21, -0.04, 0xffe2a1, 0.95, -0.1, -0.22, false, sleighMats);
      ball(carriage, 0.07, 0.07, 0.07, -0.44, 0.17, 0.24, 0xffd47a, 0.98, true, sleighMats);
      ball(carriage, 0.15, 0.15, 0.09, -0.44, 0.17, 0.25, 0xffb64e, 0.22, true, sleighMats);
      /* Two reindeer in front, with antlers, legs, red harness and golden bells. */
      const deer = () => {
        const d = new THREE.Group();
        d.userData.legs = [];
        ball(d, 0.29, 0.14, 0.125, 0, 0.03, 0, 0x8a6a48, 0.95, false, sleighMats);
        box(d, 0.12, 0.31, 0.11, -0.21, 0.18, 0, 0x8a6a48, 0.95, -0.50, 0, false, sleighMats);
        ball(d, 0.115, 0.095, 0.09, -0.34, 0.35, 0, 0xb58b5b, 0.97, false, sleighMats);
        box(d, 0.10, 0.065, 0.08, -0.44, 0.31, 0, 0x6f533a, 0.95, -0.10, 0, false, sleighMats);
        for (const lx of [-0.19, 0.20]) {
          for (const lz of [-0.075, 0.075]) {
            const hip = new THREE.Group(), knee = new THREE.Group();
            hip.position.set(lx, -0.04, lz);
            knee.position.y = -0.185;
            d.add(hip);
            hip.add(knee);
            box(hip, 0.059, 0.205, 0.057, 0, -0.089, 0, 0x93653b, 0.98, 0, 0, false, sleighMats);
            box(knee, 0.037, 0.19, 0.039, 0, -0.09, 0, 0x765030, 0.96, 0, 0, false, sleighMats);
            d.userData.legs.push({ hip, knee, phase: (lx < 0 ? 0 : 2.65) + (lz < 0 ? 0.7 : 0),
              rest: lx < 0 ? -0.55 : 0.55, flex: lx < 0 ? 1 : -1 });
          }
        }
        for (const side of [-1, 1]) {
          box(d, 0.024, 0.25, 0.026, -0.34, 0.49, side * 0.07, 0xf0cd8a, 0.97, side * -0.34, 0, false, sleighMats);
          box(d, 0.022, 0.15, 0.024, -0.43, 0.57, side * 0.12, 0xf0cd8a, 0.92, side * 0.58, 0, false, sleighMats);
          box(d, 0.022, 0.11, 0.024, -0.39, 0.63, side * 0.15, 0xf0cd8a, 0.92, side * -0.36, 0, false, sleighMats);
          box(d, 0.10, 0.035, 0.03, -0.27, 0.39, side * 0.09, 0x8a6a48, 0.9, side * 0.65, 0, false, sleighMats);
        }
        box(d, 0.055, 0.14, 0.13, -0.19, 0.13, 0, 0xc54f43, 0.98, -0.45, 0, false, sleighMats);
        ball(d, 0.034, 0.034, 0.034, -0.155, 0.075, 0, 0xffd577, 0.98, true, sleighMats);
        ball(d, 0.055, 0.055, 0.055, 0.28, 0.08, 0, 0xffe3bf, 0.92, false, sleighMats);
        ball(d, 0.036, 0.032, 0.034, -0.49, 0.315, 0, 0xff6443, 0.92, true, sleighMats);
        team.push(d);
        sleigh.add(d);
        const rope = new THREE.BufferGeometry();
        rope.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 3), 3));
        const line = new THREE.Line(rope, makeMat(0xffcd7d, 0.78, true, sleighMats));
        line.frustumCulled = false;
        reins.push(line);
        sleigh.add(line);
      };
      deer();
      deer();
      const dust = new THREE.BufferGeometry();
      const colors = new Float32Array(96 * 3);
      for (let k = 0; k < 96; k++) {
        const light = (1 - k / 96) ** 1.65 * (0.72 + 0.28 * Math.cos(k * 2.79));
        colors.set([light, light * 0.62, light * 0.22], k * 3);
      }
      dust.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
      dust.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const wake = new THREE.Points(dust, new THREE.PointsMaterial({
        vertexColors: true, size: 0.075, transparent: true, depthWrite: false,
        toneMapped: false, blending: THREE.AdditiveBlending
      }));
      wake.frustumCulled = false;
      sleigh.add(wake);
      root.add(sleigh);

      const seed = new THREE.Group();
      seed.name = 'christmas-seed';
      ball(seed, 0.085, 0.085, 0.085, 0, 0, 0, 0xffe3a2, 1, true, seedMats);
      ball(seed, 0.18, 0.18, 0.18, 0, 0, 0, 0xffc66c, 0.24, true, seedMats);
      ball(seed, 0.30, 0.30, 0.30, 0, 0, 0, 0xb8ffd0, 0.11, true, seedMats);
      root.add(seed);
      const ringMaterial = (opacity) => makeMat(0xffd88f, opacity, true, []);
      const ringA = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), ringMaterial(0));
      const ringB = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56), ringMaterial(0));
      ringA.rotation.x = ringB.rotation.x = -Math.PI / 2;
      ringA.position.y = ringB.position.y = 0.035;
      ringA.renderOrder = ringB.renderOrder = 7;
      root.add(ringA, ringB);
      this.scene.add(root);
      this._christmasSky = { root, sleigh, carriage, team, reins, wake, pose: {}, drop: { x: 0, y: 5.35, z: 0 }, up: new THREE.Vector3(0, 1, 0), seed, rings: [ringA, ringB], sleighMats, seedMats };
      this._updateChristmasSkyStory(this._christmasTimeline());
      this._initChristmasSleighModel();
    } catch (err) {
      this._christmasSky = null;
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas sky story unavailable; tree continues:', err && err.stack ? err.stack : err);
      }
    }
  }

  _updateChristmasSkyStory(tl) {
    const sky = this._christmasSky;
    if (!sky || !tl) return;
    sky.sleigh.visible = !tl.reduced && tl.age > FLIGHT.start - 0.35 && tl.age < FLIGHT.end && tl.sleighAlpha > 0.001;
    if (sky.sleigh.visible) {
      flyCaravan(sky, tl, this.yaw);
      sky.carriage.visible = tl.sleighAlpha > 0;
      // A slow GLB decode must not replace the carriage during a pass.
      if (sky.model && !sky.usingModel && tl.age < FLIGHT.start - 0.2) this._showChristmasCarriage(sky);
    }
    const seedVisible = tl.seedAlpha > 0.002;
    sky.seed.visible = seedVisible;
    if (seedVisible) {
      const p = tl.seedFall;
      const fall = p * p;
      const rem = 1 - christmasEase(p);
      sky.seed.position.set(sky.drop.x * rem, sky.drop.y * (1 - fall) + 0.10 * fall, sky.drop.z * rem)
        .applyAxisAngle(sky.up, sky.launchYaw || 0);
      const ss = (0.72 + 0.40 * Math.sin(p * Math.PI)) * (0.55 + 0.45 * tl.seedAlpha);
      sky.seed.scale.set(ss, ss, ss);
      for (const m of sky.seedMats) m.opacity = m.userData.baseOpacity * tl.seedAlpha;
    }
    const rippleSpan = OPENING.rippleEnd - OPENING.seedLand;
    const rippleA = clamp((tl.age - (OPENING.seedLand - 0.02)) / (rippleSpan * 0.56), 0, 1);
    const rippleB = clamp((tl.age - (OPENING.seedLand + 0.18)) / (rippleSpan * 0.54), 0, 1);
    const rA = sky.rings[0]; const rB = sky.rings[1];
    rA.visible = tl.reduced ? false : rippleA > 0.001 && rippleA < 1;
    rB.visible = tl.reduced ? false : rippleB > 0.001 && rippleB < 1;
    if (rA.visible) {
      const e = 1 - Math.pow(1 - rippleA, 2);
      const s = 0.20 + 2.7 * e;
      rA.scale.set(s, s, s);
      rA.material.opacity = 0.56 * Math.pow(1 - rippleA, 1.6);
    }
    if (rB.visible) {
      const e = 1 - Math.pow(1 - rippleB, 2);
      const s = 0.16 + 2.05 * e;
      rB.scale.set(s, s, s);
      rB.material.opacity = 0.36 * Math.pow(1 - rippleB, 1.5);
    }
  }

  _showChristmasCarriage(sky) {
    for (const part of sky.carriage.children) part.visible = part === sky.model;
    sky.usingModel = true;
  }

  /* Progressive enhancement only: a self-contained CC0 local GLB (Grab3D,
     vendored at v8813) replaces the carriage mesh when it decodes in time;
     the procedural deer, trails and full fallback above never depend on it. */
  _initChristmasSleighModel() {
    const sky = this._christmasSky;
    if (!sky || !sky.sleigh || this.reduced || this.mode !== 'christmas') return;
    const THREE = this.THREE;
    import('../../vendor/three/GLTFLoader.js?v=9012')
      .then((mod) => {
        if (this._christmasSky !== sky) return null;
        const loader = new mod.GLTFLoader();
        return loader.loadAsync(new URL('../../vendor/models/sleigh-light.glb', import.meta.url).href)
          .then((gltf) => {
            if (this._christmasSky !== sky || !gltf || !gltf.scene) {
              if (gltf && gltf.scene) gltf.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
              return;
            }
            const model = gltf.scene;
            model.name = 'sleigh-cc0-grab3d';
            model.traverse((o) => {
              if (!o.isMesh) return;
              o.frustumCulled = false;
              o.renderOrder = 10;
              const old = o.material;
              const list = Array.isArray(old) ? old : [old];
              const next = list.map((m) => {
                const basic = new THREE.MeshBasicMaterial({
                  map: m && m.map ? m.map : null,
                  color: m && m.color ? m.color.clone() : 0xffffff,
                  transparent: true, opacity: 0.95, depthWrite: false, depthTest: false,
                  toneMapped: false
                });
                basic.userData.baseOpacity = 0.95;
                sky.sleighMats.push(basic);
                if (m && typeof m.dispose === 'function') m.dispose();
                return basic;
              });
              o.material = Array.isArray(old) ? next : next[0];
            });
            model.position.set(0.12, -0.34, 0);
            model.rotation.y = -Math.PI / 2;
            model.scale.setScalar(0.54);
            model.visible = false;
            sky.carriage.add(model);
            sky.model = model;
            if (!sky.sleigh.visible) this._showChristmasCarriage(sky);
          });
      })
      .catch((err) => {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[ParticleLab] Sleigh GLB unavailable; procedural caravan stays active:', err && err.message ? err.message : err);
        }
      });
  }

  _disposeChristmasProps() {
    this._disposeChristmasDeconstruct();
    if (this._auroraNoel) {
      try { this._auroraNoel.dispose(); } catch (err) { /* the classic cleanup still runs below */ }
      this._auroraNoel = null;
    }
    const meshes = [];
    if (this.gifts) meshes.push(this.gifts.bases, this.gifts.lids, this.gifts.baseRibbons, this.gifts.lidRibbons, ...(this.gifts.bows || []), this.gifts.starAura);
    if (this.ornaments) meshes.push(this.ornaments.bells, this.ornaments.lights, this.ornaments.stars);
    const seenGeometry = new Set();
    const seenMaterial = new Set();
    for (const mesh of meshes) {
      if (!mesh) continue;
      if (mesh.parent) mesh.parent.remove(mesh);
      if (mesh.geometry && !seenGeometry.has(mesh.geometry)) {
        seenGeometry.add(mesh.geometry);
        if (typeof mesh.geometry.dispose === 'function') mesh.geometry.dispose();
      }
      if (mesh.material && !seenMaterial.has(mesh.material)) {
        seenMaterial.add(mesh.material);
        if (typeof mesh.material.dispose === 'function') mesh.material.dispose();
      }
    }
    this.gifts = null;
    this.ornaments = null;
    this._propDummy = null;
    this._disposeChristmasSkyStory();
  }

  _initAuroraNoelProps() {
    if (this._auroraNoel) return true;
    try {
      this._auroraNoel = createAuroraNoel({
        THREE: this.THREE,
        scene: this.scene,
        renderer: this.renderer,
        camera: this.camera,
        mode: this.christmas.treeMode,
        mobile: !!this.mobile,
        reduced: !!this.reduced
      });
      return true;
    } catch (err) {
      this._auroraNoel = null;
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[ParticleLab] Aurora Noël v2 unavailable; using classic props:', err && err.stack ? err.stack : err);
      }
      return false;
    }
  }

  _initChristmasProps() {
    const THREE = this.THREE;
        if (!THREE || !this.scene || this.mode !== 'christmas') return;
    this._disposeChristmasProps();
    if (this._initAuroraNoelProps()) {
      try {
        this._initChristmasSkyStory();
        this._updateChristmasProps(0);
      } catch (err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[ParticleLab] Aurora Noël sky-layer init warning:', err && err.message ? err.message : err);
        }
      }
      this._initChristmasDeconstruct();
      return;
    }
    try {
      /* Softly rounded box: start from a segmented cube and inflate every
         vertex toward a rounded-corner hull. MeshBasic needs no normals, so
         this stays a tiny, dependency-free geometry shared by all gifts. */
      const boxGeometry = new THREE.BoxGeometry(1, 1, 1, 5, 5, 5);
      {
        const r = 0.112;
        const core = 0.5 - r;
        const pos = boxGeometry.getAttribute('position');
        const v = new THREE.Vector3();
        const q = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i);
          q.set(clamp(v.x, -core, core), clamp(v.y, -core, core), clamp(v.z, -core, core));
          v.sub(q);
          if (v.lengthSq() > 1e-8) v.normalize().multiplyScalar(r);
          pos.setXYZ(i, q.x + v.x, q.y + v.y, q.z + v.z);
        }
        pos.needsUpdate = true;
      }
      const baseMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const lidMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const ribbonMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const giftCount = CHRISTMAS_GIFTS.length;
      const bases = new THREE.InstancedMesh(boxGeometry, baseMaterial, giftCount);
      const lids = new THREE.InstancedMesh(boxGeometry, lidMaterial, giftCount);
      const baseRibbons = new THREE.InstancedMesh(boxGeometry, ribbonMaterial, giftCount * 2);
      const lidRibbons = new THREE.InstancedMesh(boxGeometry, ribbonMaterial, giftCount * 2);
      bases.frustumCulled = false; lids.frustumCulled = false;
      baseRibbons.frustumCulled = false; lidRibbons.frustumCulled = false;
      bases.renderOrder = 3; lids.renderOrder = 4;
      baseRibbons.renderOrder = 4; lidRibbons.renderOrder = 5;
      bases.userData.christmasProp = 'gift';
      lids.userData.christmasProp = 'gift';
      const dummy = new THREE.Object3D();
      const colors = [[1.0, 0.31, 0.24], [0.94, 0.72, 0.28], [0.24, 0.86, 0.62]];
      const ribbonColors = [[1.0, 0.86, 0.46], [1.0, 0.76, 0.68], [0.62, 1.0, 0.78]];
      const bowGeometry = new THREE.TorusGeometry(0.5, 0.19, 6, 14);
      const bowKnotGeometry = new THREE.SphereGeometry(0.5, 8, 6);
      const bowL = new THREE.InstancedMesh(bowGeometry, ribbonMaterial, giftCount);
      const bowR = new THREE.InstancedMesh(bowGeometry, ribbonMaterial, giftCount);
      const bowKnot = new THREE.InstancedMesh(bowKnotGeometry, ribbonMaterial, giftCount);
      for (const mesh of [bowL, bowR, bowKnot]) {
        mesh.frustumCulled = false;
        mesh.renderOrder = 6;
        mesh.userData.christmasProp = 'gift';
        this.scene.add(mesh);
      }
      const giftState = [];
      const ribbonWidths = [];
      for (let i = 0; i < CHRISTMAS_GIFTS.length; i += 1) {
        const g = CHRISTMAS_GIFTS[i];
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(0, g.yaw, 0);
        dummy.scale.set(g.hx * 2, g.hy * 2, g.hz * 2);
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);
        bases.setColorAt(i, new THREE.Color(colors[i][0], colors[i][1], colors[i][2]));
        const rc = new THREE.Color(ribbonColors[i][0], ribbonColors[i][1], ribbonColors[i][2]);
        for (const mesh of [bowL, bowR, bowKnot]) mesh.setColorAt(i, rc);
        const ribbonW = Math.min(g.hx, g.hz) * 0.38;
        ribbonWidths.push(ribbonW);
        for (let axis = 0; axis < 2; axis += 1) {
          dummy.position.set(g.x, g.y, g.z);
          dummy.rotation.set(0, g.yaw, 0);
          if (axis === 0) dummy.scale.set(g.hx * 2 + 0.018, g.hy * 2 + 0.018, ribbonW);
          else dummy.scale.set(ribbonW, g.hy * 2 + 0.018, g.hz * 2 + 0.018);
          dummy.updateMatrix();
          baseRibbons.setMatrixAt(i * 2 + axis, dummy.matrix);
          baseRibbons.setColorAt(i * 2 + axis, new THREE.Color(ribbonColors[i][0], ribbonColors[i][1], ribbonColors[i][2]));
          lidRibbons.setColorAt(i * 2 + axis, new THREE.Color(ribbonColors[i][0], ribbonColors[i][1], ribbonColors[i][2]));
        }
        giftState.push({ openUntil: -Infinity, lift: 0 });
      }
      bases.instanceMatrix.needsUpdate = true;
      if (bases.instanceColor) bases.instanceColor.needsUpdate = true;
      baseRibbons.instanceMatrix.needsUpdate = true;
      if (baseRibbons.instanceColor) baseRibbons.instanceColor.needsUpdate = true;
      if (lidRibbons.instanceColor) lidRibbons.instanceColor.needsUpdate = true;
      this.scene.add(bases);
      this.scene.add(lids);
      this.scene.add(baseRibbons);
      this.scene.add(lidRibbons);
      for (const mesh of [bowL, bowR, bowKnot]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      /* Warm core glow behind the crown star; a cheap additive sprite-free
         halo keeps its brightness bounded so bloom never turns into a blob. */
      const starAuraMaterial = new THREE.MeshBasicMaterial({
        color: 0xffd57a, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      });
      const starAura = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 28), starAuraMaterial);
      starAura.position.set(0, 4.96, 0.05);
      starAura.renderOrder = 6;
      this.scene.add(starAura);
      this.gifts = { bases, lids, baseRibbons, lidRibbons, state: giftState, ribbonWidths, bows: [bowL, bowR, bowKnot], starAura };

      const anchors = christmasOrnamentAnchors(this.christmas.treeMode);
      const bellsAnchors = anchors.filter((a) => a.kind === 10);
      const lightsAnchors = anchors.filter((a) => a.kind === 11);
      const starsAnchors = anchors.filter((a) => a.kind === 12);
      starsAnchors.push({ kind: 12, x: 0, y: 4.96, z: 0 });
      const bellGeometry = new THREE.ConeGeometry(0.13, 0.25, 6, 1);
      const lightGeometry = new THREE.OctahedronGeometry(0.105, 0);
      const starGeometry = new THREE.OctahedronGeometry(0.14, 0);
      const ornamentMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const makeMesh = (geometry, count, kind) => {
        const mesh = new THREE.InstancedMesh(geometry, ornamentMaterial, count);
        mesh.frustumCulled = false;
        mesh.renderOrder = 5;
        mesh.userData.christmasProp = 'ornament';
        mesh.userData.ornamentKind = kind;
        return mesh;
      };
      const bells = makeMesh(bellGeometry, bellsAnchors.length, 10);
      const lights = makeMesh(lightGeometry, lightsAnchors.length, 11);
      const stars = makeMesh(starGeometry, starsAnchors.length, 12);
      const entries = [];
      const fill = (mesh, group, kind, palette) => {
        group.forEach((anchor, i) => {
          mesh.setColorAt(i, new THREE.Color(palette[i % palette.length][0], palette[i % palette.length][1], palette[i % palette.length][2]));
          entries.push({ mesh, index: i, x: anchor.x, y: anchor.y, z: anchor.z, kind, phase: i * 1.71 + kind * 0.37, norm: clamp((anchor.y - 0.45) / 4.25, 0, 1) });
        });
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        this.scene.add(mesh);
      };
      fill(bells, bellsAnchors, 10, [[1.0, 0.77, 0.34], [0.75, 1.0, 0.30]]);
      fill(lights, lightsAnchors, 11, [[0.48, 0.95, 0.95], [1.0, 0.53, 0.60], [0.73, 0.90, 1.0]]);
      fill(stars, starsAnchors, 12, [[1.0, 0.88, 0.42]]);
      this.ornaments = { bells, lights, stars, entries };
      this._initChristmasSkyStory();
      this._updateChristmasProps(0);
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas props unavailable; particles continue:', err && err.stack ? err.stack : err);
      }
      this.gifts = null;
      this.ornaments = null;
    }
    this._initChristmasDeconstruct();
  }

  _updateChristmasProps(dt) {
    const THREE = this.THREE;
    if (!THREE || this.mode !== 'christmas') return;
    const tl = this._christmasTimeline();
    this._updateChristmasSkyStory(tl);
    const dummy = this._propDummy || (this._propDummy = new THREE.Object3D());
    if (this.christmasGround) {
      for (const material of this.christmasGround.materials) {
        const base = material.userData.baseOpacity || 0;
        const breath = this.reduced ? 1 : 0.88 + 0.18 * Math.sin(this.time * 0.95 + (material.userData.phase || 0));
        material.opacity = base * breath * (0.18 + 0.82 * tl.ground);
      }
    }
    if (this._auroraNoel) {
      this._auroraNoel.update(dt, tl, this.christmas.scatter);
      return;
    }
    if (this.gifts) {
      const { bases, lids, baseRibbons, lidRibbons, state, ribbonWidths, bows, starAura } = this.gifts;
      const [bowL, bowR, bowKnot] = bows || [];
      const giftStarts = [5.82, 6.22, 6.58];
      for (let i = 0; i < CHRISTMAS_GIFTS.length; i += 1) {
        const g = CHRISTMAS_GIFTS[i];
        const s = state[i];
        const appearRaw = clamp((tl.age - giftStarts[i]) / 0.62, 0, 1);
        const appear = tl.reduced ? 1 : appearRaw * appearRaw * (3 - 2 * appearRaw);
        const pop = appear < 1 ? appear * (1.24 - 0.24 * appear) : 1;
        const safe = Math.max(0.0001, appear);
        const target = this.time < s.openUntil ? 1 : 0;
        if (this.reduced) s.lift = target;
        else s.lift += (target - s.lift) * (1 - Math.exp(-Math.max(0, dt) * 7.5));
        /* The box, its ribbons and its bow share this single appear factor and
           gift drop, so no part can float in ahead of the rest. */
        dummy.position.set(g.x, g.y - (1 - appear) * 0.22, g.z);
        dummy.rotation.set(0, g.yaw + (1 - appear) * 0.48, 0);
        dummy.scale.set(g.hx * 2 * safe * (0.9 + 0.1 * pop), g.hy * 2 * safe * pop, g.hz * 2 * safe * (0.9 + 0.1 * pop));
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);
        for (let axis = 0; axis < 2; axis += 1) {
          dummy.position.copy(dummy.position);
          const ribbonW = ribbonWidths[i];
          dummy.scale.set(0.0001, 0.0001, 0.0001);
          dummy.rotation.set(0, g.yaw + (1 - appear) * 0.48, 0);
          if (axis === 0) dummy.scale.set((g.hx * 2 + 0.018) * safe, (g.hy * 2 + 0.018) * safe, ribbonW * pop);
          else dummy.scale.set(ribbonW * pop, (g.hy * 2 + 0.018) * safe, (g.hz * 2 + 0.018) * safe);
          dummy.updateMatrix();
          baseRibbons.setMatrixAt(i * 2 + axis, dummy.matrix);
        }
        const lidY = g.y + g.hy + 0.075 + s.lift * 0.27 - (1 - appear) * 0.22;
        const lidScale = safe * (0.88 + 0.12 * pop);
        dummy.position.set(g.x, lidY, g.z);
        dummy.rotation.set(0, g.yaw + (1 - appear) * 0.48, s.lift * 0.42);
        dummy.scale.set(g.hx * 2.08 * lidScale, g.hy * 0.34 * lidScale * pop, g.hz * 2.08 * lidScale);
        dummy.updateMatrix();
        lids.setMatrixAt(i, dummy.matrix);
        if (lidRibbons) {
          const ribbonW = ribbonWidths[i];
          for (let axis = 0; axis < 2; axis += 1) {
            dummy.position.set(g.x, lidY, g.z);
            dummy.rotation.set(0, g.yaw + (1 - appear) * 0.48, s.lift * 0.42);
            if (axis === 0) dummy.scale.set(g.hx * 2.1 * lidScale, (g.hy * 0.34 + 0.016) * lidScale * pop, ribbonW * pop);
            else dummy.scale.set(ribbonW * pop, (g.hy * 0.34 + 0.016) * lidScale * pop, g.hz * 2.1 * lidScale);
            dummy.updateMatrix();
            lidRibbons.setMatrixAt(i * 2 + axis, dummy.matrix);
          }
        }
        if (bowL && bowR && bowKnot) {
          const yaw = g.yaw + (1 - appear) * 0.48;
          const tilt = s.lift * 0.42;
          const cosT = Math.cos(tilt); const sinT = Math.sin(tilt);
          const bowY = lidY + 0.105 * lidScale * pop * cosT;
          const bowX = g.x - 0.105 * lidScale * pop * sinT;
          const bw = Math.max(0.0001, appear);
          const lobeS = 0.21 * bw * (g.hx + g.hz) * 0.92;
          for (const [mesh, side] of [[bowL, -1], [bowR, 1]]) {
            dummy.position.set(bowX + Math.cos(yaw) * side * lobeS * 0.53, bowY, g.z - Math.sin(yaw) * side * lobeS * 0.53);
            dummy.rotation.set(0, yaw, side * 0.34 + tilt);
            dummy.scale.set(lobeS, lobeS * 0.66, lobeS * 0.42);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          }
          dummy.position.set(bowX, bowY, g.z);
          dummy.rotation.set(0, yaw, tilt);
          const knotS = Math.max(0.0001, 0.115 * bw * (g.hx + g.hz) * 0.5);
          dummy.scale.set(knotS, knotS * 0.82, knotS);
          dummy.updateMatrix();
          bowKnot.setMatrixAt(i, dummy.matrix);
        }
      }
      bases.instanceMatrix.needsUpdate = true;
      baseRibbons.instanceMatrix.needsUpdate = true;
      lids.instanceMatrix.needsUpdate = true;
      if (lidRibbons) lidRibbons.instanceMatrix.needsUpdate = true;
      if (bowL) {
        dummy.scale.set(1, 1, 1);
        bowL.instanceMatrix.needsUpdate = true;
        bowR.instanceMatrix.needsUpdate = true;
        bowKnot.instanceMatrix.needsUpdate = true;
      }
      if (starAura) {
        const auraPulse = 0.86 + 0.14 * Math.sin(this.time * 2.2);
        starAura.scale.setScalar((0.65 + 0.55 * tl.star) * auraPulse);
        starAura.material.opacity = 0.34 * tl.star * auraPulse;
        starAura.visible = tl.star > 0.002;
      }
    }
    if (this.ornaments) {
      const { entries } = this.ornaments;
      const touched = new Set();
      for (const entry of entries) {
        const lightStart = entry.kind === 12 ? 0 : 5.55 + entry.norm * 2.35;
        const a = entry.kind === 12 ? tl.star : (tl.reduced ? 1 : christmasSeg(tl.age, lightStart, lightStart + 0.52));
        const pop = a < 1 ? a * (1.32 - 0.32 * a) : 1;
        const pulse = (entry.kind === 11 ? 1 + 0.14 * Math.sin(this.time * 2.8 + entry.phase) : 1) * pop;
        const sway = entry.kind === 10 ? Math.sin(this.time * 1.15 + entry.phase) * 0.014 : 0;
        dummy.position.set(entry.x, entry.y + sway + (entry.kind === 12 ? 0.03 * Math.sin(this.time * 1.8) : 0), entry.z);
        dummy.rotation.set(entry.kind === 10 ? Math.PI : 0,
          this.time * (entry.kind === 12 ? 0.55 : 0.28) + entry.phase,
          entry.kind === 10 ? Math.sin(this.time * 0.9 + entry.phase) * 0.12 : 0);
        dummy.scale.set(pulse, pulse * (entry.kind === 12 ? 1.72 : 1), pulse);
        dummy.updateMatrix();
        entry.mesh.setMatrixAt(entry.index, dummy.matrix);
        touched.add(entry.mesh);
      }
      for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  _pickChristmasProp(clientX, clientY) {
    if (this.mode !== 'christmas' || !this._raycaster || !this.camera) return null;
    if (!this._christmasTimeline().ready) return null;
    if (!this.gifts && !this.ornaments && !this._auroraNoel && !this._christmasWorld) return null;
    const ndc = this._ndcFromEvent({ clientX, clientY });
    this._raycaster.setFromCamera(ndc, this.camera);
    const auroraHit = this._auroraNoel ? this._auroraNoel.pick(this._raycaster) : null;
    const worldHit = this._christmasWorld
      ? (this._christmasWorld.pickProps
        ? this._christmasWorld.pickProps(this._raycaster)
        : (this._christmasWorld.pickCabin ? this._christmasWorld.pickCabin(this._raycaster) : null))
      : null;
    const candidates = [];
    if (auroraHit) candidates.push(auroraHit);
    if (worldHit) candidates.push(worldHit);
    const targets = [];
    if (this.gifts) targets.push(this.gifts.bases, this.gifts.lids);
    if (this.ornaments) targets.push(this.ornaments.bells, this.ornaments.lights, this.ornaments.stars);
    const hits = this._raycaster.intersectObjects(targets.filter(Boolean), false);
    const hit = hits[0];
    if (hit && hit.instanceId != null && hit.object && hit.object.userData.christmasProp) {
      candidates.push({
        type: hit.object.userData.christmasProp,
        mesh: hit.object,
        instanceId: hit.instanceId,
        ornamentKind: hit.object.userData.ornamentKind || 0,
        distance: hit.distance,
        point: hit.point
      });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0];
  }

  _openChristmasGift(index) {
    if (this.mode !== 'christmas') return false;
    if (!this._christmasTimeline().ready) return false;
    const decorRound = this._christmasDeconstruct && this._christmasDeconstruct.state
      ? Math.max(0, Number(this._christmasDeconstruct.state.decorRound) | 0) : 0;
    if (this._auroraNoel) {
      const opened = this._auroraNoel.openGift(index);
      if (!opened) return false;
      if (this.christmas.burstOrigin) this.christmas.burstOrigin.set(opened.x, opened.y, opened.z);
      this.christmas.burstAge = this.reduced ? 0.68 : 0;
      this._setMode('BURST');
      this._playChristmasChime(index + 1, 'gift');
      if (typeof this.options.onGift === 'function') {
        try {
          this.options.onGift({ index, label: 'GIFT ' + String(index + 1).padStart(2, '0'), decorRound });
        } catch (err) {
          if (typeof console !== 'undefined' && console.error) console.error('[ParticleLab] onGift callback failed:', err && err.stack ? err.stack : err);
        }
      }
      this._requestRender();
      return true;
    }
    if (!this.gifts || !this.gifts.state[index]) return false;
    const s = this.gifts.state[index];
    const g = CHRISTMAS_GIFTS[index];
    s.openUntil = this.time + 4.8;
    if (this.reduced) s.lift = 1;
    if (this.christmas.burstOrigin) this.christmas.burstOrigin.set(g.x, g.y + g.hy + 0.16, g.z);
    this.christmas.burstAge = this.reduced ? 0.68 : 0;
    this._setMode('BURST');
    this._playChristmasChime(index + 1, 'gift');
    if (typeof this.options.onGift === 'function') {
      try {
        this.options.onGift({ index, label: 'GIFT ' + String(index + 1).padStart(2, '0'), decorRound });
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) console.error('[ParticleLab] onGift callback failed:', err && err.stack ? err.stack : err);
      }
    }
    this._requestRender();
    return true;
  }

  _ringChristmasOrnament(hit) {
    if (this.mode !== 'christmas' || !hit) return false;
    if (!this._christmasTimeline().ready) return false;
    if (this._auroraNoel) {
      const info = this._auroraNoel.ring(hit);
      if (!info) return false;
      if (this.christmas.burstOrigin) this.christmas.burstOrigin.set(info.x, info.y, info.z);
      this.christmas.burstAge = this.reduced ? 0.68 : 0;
      this._setMode('BURST');
      this._playChristmasChime(info.soundIndex, info.sound);
      if (typeof this.options.onOrnament === 'function') {
        try {
          this.options.onOrnament({ kind: info.kindName, index: info.index, label: info.label });
        } catch (err) {
          if (typeof console !== 'undefined' && console.error) console.error('[ParticleLab] onOrnament callback failed:', err && err.stack ? err.stack : err);
        }
      }
      this._requestRender();
      return true;
    }
    if (!this.ornaments) return false;
    const entry = this.ornaments.entries.find((item) => item.mesh === hit.mesh && item.index === hit.instanceId);
    if (!entry) return false;
    if (this.christmas.burstOrigin) this.christmas.burstOrigin.set(entry.x, entry.y, entry.z);
    this.christmas.burstAge = this.reduced ? 0.68 : 0;
    this._setMode('BURST');
    const kindName = entry.kind === 10 ? 'bell' : (entry.kind === 11 ? 'light' : 'star');
    this._playChristmasChime(entry.index, entry.kind === 12 ? 'star' : kindName);
    if (typeof this.options.onOrnament === 'function') {
      try {
        const label = kindName.toUpperCase() + ' ' + String(entry.index + 1).padStart(2, '0');
        this.options.onOrnament({ kind: kindName, index: entry.index, label });
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) console.error('[ParticleLab] onOrnament callback failed:', err && err.stack ? err.stack : err);
      }
    }
    this._requestRender();
    return true;
  }

  /* Called synchronously from the page's first real user gesture. Nothing in
     the opening creates/resumes AudioContext before that gesture. */
  unlockChristmasAudio() {
    if (typeof window === 'undefined') return false;
    this._christmasAudioArmed = true;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) {
        if (!this._audioCtx) this._audioCtx = new AudioCtor();
        if (this._audioCtx.state === 'suspended') {
          const p = this._audioCtx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      }
      if (!this._christmasSleighEl && typeof Audio !== 'undefined') {
        const el = new Audio(new URL('../../assets/audio/sleigh-bells.ogg', import.meta.url).href);
        el.preload = 'auto';
        /* v8.15 — keep the sleigh bells above the 0.22 background-music bed. */
        el.volume = 0.30;
        this._christmasSleighEl = el;
      }
    } catch (err) { /* Web Audio fallback remains available */ }
    this._maybePlaySleighIntro(this._christmasTimeline());
    return true;
  }

  playChristmasSleigh() {
    if (this._christmasMuted) return false;
    this._christmasSleighPlayed = true;
    const el = this._christmasSleighEl;
    if (el && typeof el.play === 'function') {
      try {
        el.currentTime = 0;
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => this._playChristmasChime(0, 'sleigh'));
        return true;
      } catch (err) { /* fall through to synthesised sleigh bell */ }
    }
    this._playChristmasChime(0, 'sleigh');
    return false;
  }

  _maybePlaySleighIntro(tl) {
    if (this._christmasMuted || !this._christmasAudioArmed || this._christmasSleighPlayed || tl.reduced) return;
    if (tl.age >= FLIGHT.start - 0.35 && tl.age <= FLIGHT.end - 0.15) this.playChristmasSleigh();
  }

  _playChristmasChime(index, kind) {
    if (this._christmasMuted) return;
    if (typeof window === 'undefined') return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      if (!this._audioCtx) {
        this._audioCtx = new AudioCtor();
        this._audioMasters = new Set();
      }
      const ctx = this._audioCtx;
      if (ctx.state === 'suspended') {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      }
      if (ctx.state === 'closed') return;
      const bellNotes = [783.99, 880.0, 987.77, 1046.5, 1174.66];
      const base = kind === 'gift' ? (261.63 * (1 + (index % 3) * 0.12))
        : kind === 'light' ? 1174.66 * (1 + (index % 4) * 0.08)
          : kind === 'star' ? 1567.98 : kind === 'sleigh' ? 987.77
            : kind === 'wish' ? 1318.51 : kind === 'gather' ? 523.25
              : kind === 'share' ? 880.0 : bellNotes[index % bellNotes.length];
      const partials = kind === 'gift'
        ? [[1, 0.15], [1.25, 0.09], [1.5, 0.07]]
        : kind === 'light'
          ? [[1, 0.065], [1.5, 0.038], [2, 0.024]]
          : kind === 'wish' ? [[1, 0.055], [1.5, 0.032], [2.01, 0.018]]
            : kind === 'gather' ? [[1, 0.065], [2.0, 0.026]]
              : kind === 'share' ? [[1, 0.055], [1.5, 0.028], [2.0, 0.016]]
                : [[1, 0.095], [2.01, 0.055], [2.99, 0.028]];
      const duration = kind === 'gift' ? 1.15 : kind === 'sleigh' ? 1.35
        : kind === 'wish' ? 1.6 : kind === 'gather' ? 1.25 : 0.9;
      const master = ctx.createGain();
      /* v8.15 — chime / sleigh-bell channel stays above the BGM master (0.22). */
      master.gain.value = kind === 'sleigh' ? 0.16
        : (kind === 'wish' || kind === 'gather' || kind === 'share') ? 0.16 : 0.30;
      master.connect(ctx.destination);
      this._audioMasters.add(master);
      let remaining = partials.length;
      const now = ctx.currentTime + 0.008;
      for (const [multiple, peak] of partials) {
        const osc = ctx.createOscillator();
        const envelope = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * multiple, now);
        envelope.gain.setValueAtTime(0.0001, now);
        envelope.gain.exponentialRampToValueAtTime(peak, now + 0.012);
        envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(envelope);
        envelope.connect(master);
        osc.onended = () => {
          try { osc.disconnect(); envelope.disconnect(); } catch (err) { /* already torn down */ }
          remaining -= 1;
          if (remaining <= 0) {
            try { master.disconnect(); } catch (err) { /* already torn down */ }
            this._audioMasters.delete(master);
          }
        };
        osc.start(now);
        osc.stop(now + duration + 0.04);
      }
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] Christmas chime unavailable:', err && err.stack ? err.stack : err);
      }
    }
  }

  playChristmasHint(kind) {
    if (this.mode !== 'christmas') return false;
    const name = ['wish', 'gather', 'share'].includes(kind) ? kind : 'share';
    this._playChristmasChime(0, name);
    return true;
  }

  setChristmasMuted(muted) {
    this._christmasMuted = !!muted;
    if (this._christmasMuted && this._christmasSleighEl) {
      try { this._christmasSleighEl.pause(); } catch (err) { /* optional */ }
    }
    this._requestRender();
    return this._christmasMuted;
  }

  setChristmasFrostStrength(value) {
    const strength = clamp(Number(value) || 1, 0.25, 1.5);
    this._christmasFrostStrength = strength;
    if (this._christmasFrost && typeof this._christmasFrost.setStrength === 'function') {
      this._christmasFrost.setStrength(strength);
    }
    this._requestRender();
    return strength;
  }

  setChristmasSnowAmount(enabled) {
    this._christmasSnowAmount = !!enabled;
    if (this._christmasWorld && typeof this._christmasWorld.setSnowDensity === 'function') {
      this._christmasWorld.setSnowDensity(this._christmasSnowAmount);
    }
    this._requestRender();
    return this._christmasSnowAmount;
  }

  /* Narrow hit-test for the sculpted tree axis so ornaments/gifts keep priority. */
  _isChristmasTreeTap(clientX, clientY) {
    if (this.mode !== 'christmas' || !this._raycaster || !this.camera) return false;
    const ndc = this._ndcFromEvent({ clientX, clientY });
    this._raycaster.setFromCamera(ndc, this.camera);
    const ray = this._raycaster.ray;
    const a = ray.direction.x * ray.direction.x + ray.direction.z * ray.direction.z;
    if (a < 1e-6) return false;
    const b = 2 * (ray.origin.x * ray.direction.x + ray.origin.z * ray.direction.z);
    const c = ray.origin.x * ray.origin.x + ray.origin.z * ray.origin.z - 0.86 * 0.86;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return false;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t <= 0) return false;
    const y = ray.origin.y + ray.direction.y * t;
    return y > -0.08 && y < 4.45;
  }

  _triggerChristmasShake(fromSnow, clientX, clientY) {
    if (this.mode !== 'christmas' || !this._christmasTimeline().ready) return false;
    if (this._christmasWorld && typeof this._christmasWorld.triggerShake === 'function') {
      this._christmasWorld.triggerShake({ x: 0, z: 0.95 });
    }
    if (this._auroraNoel && typeof this._auroraNoel.impulseShake === 'function') {
      this._auroraNoel.impulseShake(1);
    }
    if (this._christmasSnow) {
      if (fromSnow && Number.isFinite(clientX) && Number.isFinite(clientY)) {
        this._christmasSnow.clusterAt(clientX, clientY, this.mobile ? 4 : 6);
      } else if (typeof this._christmasSnow.clusterPoint === 'function') {
        this._christmasSnow.clusterPoint(0, 1.04, this.mobile ? 4 : 6);
      }
    }
    this.christmas.burstAge = this.reduced ? 0.72 : 0;
    if (this.christmas.burstOrigin) this.christmas.burstOrigin.set(0, 2.15, 0);
    this._setMode('BURST');
    this._playChristmasChime(0, 'star');
    this._requestRender();
    return true;
  }

  shakeChristmasTree() {
    return this._triggerChristmasShake(false);
  }

  _suspendChristmasAudio() {
    if (this._christmasSleighEl) {
      try { this._christmasSleighEl.pause(); } catch (err) { /* not playing */ }
    }
    const ctx = this._audioCtx;
    if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
      const p = ctx.suspend();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  _disposeChristmasAudio() {
    if (this._christmasSleighEl) {
      try {
        this._christmasSleighEl.pause();
        this._christmasSleighEl.removeAttribute('src');
        this._christmasSleighEl.load();
      } catch (err) { /* optionally unsupported */ }
    }
    this._christmasSleighEl = null;
    this._christmasAudioArmed = false;
    this._christmasSleighPlayed = false;
    const ctx = this._audioCtx;
    this._audioCtx = null;
    if (this._audioMasters) this._audioMasters.clear();
    if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
      const p = ctx.close();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  _createChristmasBasicMaterial() {
    const THREE = this.THREE;
    return new THREE.PointsMaterial({
      size: 0.068,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      toneMapped: false
    });
  }

  _prepareChristmasFallbackGeometry(geometry) {
    if (!geometry || !this.data) throw new Error('CHRISTMAS_FALLBACK_GEOMETRY_MISSING');
    this._ensureChristmasBasicColors(geometry);
    const positions = geometry.getAttribute('position');
    const n = this.data.count;
    if (!positions || !positions.array || positions.array.length < n * 3) {
      throw new Error('CHRISTMAS_FALLBACK_POSITION_INVALID');
    }
    const base = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i += 1) {
      const v = positions.array[i];
      if (Number.isFinite(v)) base[i] = v;
      else { base[i] = 0; positions.array[i] = 0; }
    }
    positions.needsUpdate = true;
    this._christmasFallbackBase = base;
    this._christmasFallbackBursting = false;
  }

  _notifyChristmasFallback() {
    if (typeof this.options.onFallback !== 'function') return;
    try {
      this.options.onFallback({
        mode: 'christmas', kind: 'basic-particle-tree', reason: this._shaderError || 'CHRISTMAS_PIPELINE_ERROR'
      });
    } catch (err) {
      if (typeof console !== 'undefined' && console.error) {
        console.error('[ParticleLab] onFallback callback failed:', err && err.stack ? err.stack : err);
      }
    }
  }

  _ensureChristmasBasicColors(geometry) {
    if (!geometry || geometry.getAttribute('color') || !this.data || !this.THREE) return;
    const kinds = this.data.kinds;
    const seeds = this.data.seeds;
    const n = this.data.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      const k = kinds ? kinds[i] : 0;
      const s = seeds ? seeds[i] : 0;
      let r = 0.36; let g = 0.72; let b = 0.40;
      if (k === 1) { r = 0.48; g = 0.80; b = 0.42; }
      else if (k === 2) { if (s < 0.34) { r = 0.90; g = 0.66; b = 0.32; } else if (s < 0.67) { r = 0.84; g = 0.36; b = 0.40; } else { r = 0.36; g = 0.76; b = 0.78; } }
      else if (k === 3) { r = 0.56; g = 0.72; b = 0.82; }
      else if (k === 5) { if (s < 0.34) { r = 0.86; g = 0.36; b = 0.30; } else if (s < 0.67) { r = 0.86; g = 0.68; b = 0.36; } else { r = 0.32; g = 0.70; b = 0.50; } }
      else if (k === 6) { r = 0.26; g = 0.66; b = 0.30; }
      else if (k === 7) { r = 0.28; g = 0.52; b = 0.76; }
      else if (k === 8) { r = 0.78; g = 0.62; b = 0.38; }
      else if (k === 9) { r = 0.48; g = 0.72; b = 0.78; }
      else if (k === 10) { r = 0.90; g = 0.68; b = 0.32; }
      else if (k === 11) { r = 0.76; g = 0.62; b = 0.82; }
      else if (k === 12) { r = 0.30; g = 0.62; b = 0.58; }
      const j = i * 3;
      colors[j] = r; colors[j + 1] = g; colors[j + 2] = b;
    }
    geometry.setAttribute('color', new this.THREE.BufferAttribute(colors, 3));
  }

  _installChristmasFallback(reason) {
    if (this._christmasFallback || !this.THREE || this.mode !== 'christmas') return true;
    this._shaderError = reason || this._shaderError || 'CHRISTMAS_PIPELINE_ERROR';
    if (!this.geometry || !this.points) {
      if (this.points && this.points.parent) this.points.parent.remove(this.points);
      this.points = null; this.geometry = null; this.uniforms = null;
      this._disposeChristmasSpriteAtlas();
      this._initChristmasFallbackPipeline();
      return true;
    }
    if (this.material && typeof this.material.dispose === 'function') this.material.dispose();
    this._disposeChristmasSpriteAtlas();
    this._prepareChristmasFallbackGeometry(this.geometry);
    this.material = this._createChristmasBasicMaterial();
    this.uniforms = null;
    this.points.material = this.material;
    this._christmasFallback = true;
    this._notifyChristmasFallback();
    return true;
  }

  _createChristmasGeometry(count) {
    const THREE = this.THREE;
    const data = sampleChristmasParticles(count, this.christmas.treeMode);
    for (let i = 0; i < data.positions.length; i += 1) {
      if (!Number.isFinite(data.positions[i])) data.positions[i] = 0;
    }
    /* 9007 — prune ~30% of the over-dense needle/snow micro-sprays (kinds 15
       and 16), deterministically by seed. Boughs, twigs, lights, ornaments
       and the crown stay untouched, so the silhouette gets cleaner and the
       vertex/overdraw budget actually shrinks instead of only shrinking size. */
    {
      let drop = 0;
      const keep = new Uint8Array(data.count);
      for (let i = 0; i < data.count; i += 1) {
        const k = data.kinds[i];
        if (k > 14.5 && data.seeds[i] < 0.30) { drop += 1; continue; }
        keep[i] = 1;
      }
      if (drop > 0) {
        const n = data.count - drop;
        const pos = new Float32Array(n * 3), kinds = new Float32Array(n);
        const seeds = new Float32Array(n), sizes = new Float32Array(n);
        let o = 0;
        for (let i = 0; i < data.count; i += 1) {
          if (!keep[i]) continue;
          pos[o * 3] = data.positions[i * 3]; pos[o * 3 + 1] = data.positions[i * 3 + 1]; pos[o * 3 + 2] = data.positions[i * 3 + 2];
          kinds[o] = data.kinds[i]; seeds[o] = data.seeds[i]; sizes[o] = data.sizes[i];
          o += 1;
        }
        data.positions = pos; data.kinds = kinds; data.seeds = seeds; data.sizes = sizes; data.count = n;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('aMorphTarget', new THREE.BufferAttribute(new Float32Array(data.positions), 3));
    geometry.setAttribute('aKind', new THREE.BufferAttribute(data.kinds, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(data.seeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(data.sizes, 1));
    geometry.setDrawRange(0, data.count);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.2, 0), 5.3);
    this.data = data;
    this._ensureChristmasBasicColors(geometry);
    return geometry;
  }

  /* One underdamped spring drives both the GPU scatter and the solid extras.
     Sub-stepping keeps the larger flare stable on slow frames; the Points
     stage expands radially by ~1.8x (mobile keeps a lighter budget). */
  _stepChristmasScatter(dt) {
    const CH = this.christmas;
    CH.scatterTarget = clamp(Number(CH.scatterTarget) || 0, 0, 1);
    CH.scatter = Number.isFinite(CH.scatter) ? CH.scatter : 0;
    CH.scatterVelocity = Number.isFinite(CH.scatterVelocity) ? CH.scatterVelocity : 0;
    if (this.reduced) {
      CH.scatter = CH.scatterTarget;
      CH.scatterVelocity = 0;
    } else if (dt > 0) {
      const steps = Math.min(5, Math.max(1, Math.ceil(dt / 0.0167)));
      const h = Math.min(dt, 0.05) / steps;
      let s = CH.scatter;
      let v = CH.scatterVelocity;
      for (let i = 0; i < steps; i += 1) {
        const accel = (CH.scatterTarget - s) * 120 - v * 16;
        v += accel * h;
        s += v * h;
      }
      CH.scatter = Math.max(-0.09, Math.min(1.16, s));
      CH.scatterVelocity = Math.max(-6, Math.min(6, v));
    }
    if (this.points) {
      const radial = Math.max(0, CH.scatter) * (this.mobile ? 0.62 : 0.82);
      this.points.scale.set(1 + radial, 1 + radial * 0.20, 1 + radial);
    }
    return CH.scatter;
  }

  _applyChristmasUniforms(dt, wallDt = dt) {
    if (this.mode !== 'christmas' || !this.uniforms) return;
    const CH = this.christmas;
    const U = this.uniforms;
    /* The opening is a wall-clock timeline, not a physics step. At low frame
       rates `step` is capped at 50 ms to keep motion stable, which used to
       stretch the 9 s opening into half a minute. Advance its clock by the
       real (bounded) frame interval so every device sees the same pacing. */
    const introStep = clamp(Number(wallDt) || dt, dt, 0.25);
    CH.introAge += introStep * CHRISTMAS_OPENING_RATE;
    CH.burstAge += dt;
    CH.autoAge += dt;
    this._maybePlaySleighIntro(this._christmasTimeline());
    if (CH.morphAge < 1) {
      CH.morphAge = this.reduced ? 1 : Math.min(1, CH.morphAge + dt / CH.morphDuration);
      if (CH.morphAge >= 0.999) this._finishChristmasMorph();
    } else if (!this.reduced && CH.auto && !this._down && !this._dragging && CH.autoAge > 30) {
      CH.autoAge = 0;
      if (typeof this.options.onAutoChristmasTree === 'function') this.options.onAutoChristmasTree(1);
      else this.cycleChristmasTree(1);
    }
    const age = CH.burstAge;
    const active = Number.isFinite(age) && age < 1.45;
    const phase = clamp(age / 1.45, 0, 1);
    U.uTime.value = this.time;
    U.uSize.value = this.mobile ? 1.46 : 1.66;
    U.uOpacity.value = clamp(0.58 * (Number.isFinite(this._opacityScale) ? this._opacityScale : 1), 0.44, 0.64);
    U.uPointer.value.copy(this._mouse);
    U.uPointerStrength.value = this.mouseStrength;
    U.uPointerPolarity.value = CH.polarity;
    U.uMode.value = CH.morphAge < 1 ? CH.morphFrom : CH.treeMode;
    if (U.uMorph) U.uMorph.value = CH.morphAge < 1 ? CH.morphAge : 0;
    U.uIntro.value = this.reduced ? 1 : this._christmasTimeline().grow;
    U.uBurst.value = active ? 1 - phase : 0;
    U.uBurstPulse.value = active ? Math.sin(phase * Math.PI) : 0;
    this._stepChristmasScatter(dt);
    if (U.uScatter) U.uScatter.value = CH.scatter;
    if (CH.burstOrigin) U.uBurstOrigin.value.copy(CH.burstOrigin);
    U.uDayMode.value = this._dayMode ? 1 : 0;
    this._applyAuroraUniforms();
  }

  _finishChristmasMorph() {
    const CH = this.christmas;
    const target = CH.morphPending;
    const geom = this.geometry;
    if (!target || !geom) { CH.morphAge = 1; CH.morphPending = null; return; }
    const pos = geom.getAttribute('position');
    const kind = geom.getAttribute('aKind');
    const seed = geom.getAttribute('aSeed');
    const size = geom.getAttribute('aSize');
    if (pos) { pos.array.set(target.positions); pos.needsUpdate = true; }
    if (kind) { kind.array.set(target.kinds); kind.needsUpdate = true; }
    if (seed) { seed.array.set(target.seeds); seed.needsUpdate = true; }
    if (size) { size.array.set(target.sizes); size.needsUpdate = true; }
    this.data = target;
    CH.morphPending = null;
    CH.morphFrom = CH.treeMode;
    CH.morphAge = 1;
    if (this.uniforms) {
      this.uniforms.uMorph.value = 0;
      this.uniforms.uMode.value = CH.treeMode;
    }
    this._initChristmasProps();
    if (this._christmasFallback) {
      geom.deleteAttribute('color');
      this._ensureChristmasBasicColors(geom);
      this._christmasFallbackBase = new Float32Array(target.positions);
      this._christmasFallbackBursting = false;
      this._fallbackTxActive = false;
    }
  }

  _applyChristmasFallbackFrame(dt, wallDt = dt) {
    if (this.mode !== 'christmas') return;
    const CH = this.christmas;
    const introStep = clamp(Number(wallDt) || dt, dt, 0.25);
    CH.introAge += introStep * CHRISTMAS_OPENING_RATE;
    CH.burstAge += dt;
    CH.autoAge += dt;
    this._stepChristmasScatter(dt);
    this._maybePlaySleighIntro(this._christmasTimeline());
    if (CH.morphAge < 1 && CH.morphPending) {
      CH.morphAge = this.reduced ? 1 : Math.min(1, CH.morphAge + dt / CH.morphDuration);
      if (CH.morphAge >= 0.999) this._finishChristmasMorph();
    }
    const age = CH.burstAge;
    const active = Number.isFinite(age) && age < 1.45;
    const phase = active ? clamp(age / 1.45, 0, 1) : 1;
    const pulse = active ? Math.sin(phase * Math.PI) : 0;
    if (this.material) {
      const intro = this.reduced ? 1 : this._christmasTimeline().grow;
      this.material.size = 0.068 * (1 + 0.45 * pulse) * (0.30 + 0.70 * intro);
      this.material.opacity = 0.84 * intro;
    }
    const geom = this.geometry;
    const attr = geom && typeof geom.getAttribute === 'function' ? geom.getAttribute('position') : null;
    const base = this._christmasFallbackBase;
    const morphing = !!(CH.morphPending && CH.morphAge < 1);
    if (morphing && attr && attr.array && base) {
      const target = CH.morphPending;
      const arr = attr.array;
      const n = Math.min(target.count, attr.count || 0);
      const t = CH.morphAge;
      const e = t * t * (3 - 2 * t);
      const arc = Math.sin(e * Math.PI);
      const seeds = target.seeds || (this.data && this.data.seeds);
      for (let i = 0; i < n; i += 1) {
        const j = i * 3;
        const seed = seeds && seeds[i] != null ? seeds[i] : 0.5;
        const a = arc * (1.1 + t * 1.4) * (0.55 + 0.45 * seed);
        const c = Math.cos(a); const s = Math.sin(a);
        const x = base[j] + (target.positions[j] - base[j]) * e;
        const y = base[j + 1] + (target.positions[j + 1] - base[j + 1]) * e;
        const z = base[j + 2] + (target.positions[j + 2] - base[j + 2]) * e;
        const scale = 1 - 0.30 * arc + 0.12 * arc * Math.sin(seed * 19.0 + t * 6.0);
        arr[j] = (c * x - s * z) * scale;
        arr[j + 1] = y + arc * (0.16 + 0.22 * seed) * Math.sin(seed * 37.0 + t * 7.0);
        arr[j + 2] = (s * x + c * z) * scale;
      }
      attr.needsUpdate = true;
      this._christmasFallbackBursting = false;
    } else if (attr && attr.array && base) {
      const n = Math.min(this.data ? this.data.count : 0, attr.count || 0);
      const arr = attr.array;
      if (active) {
        const origin = CH.burstOrigin || this._christmasFocus;
        const ox = origin.x; const oy = origin.y; const oz = origin.z;
        const seeds = this.data.seeds;
        for (let i = 0; i < n; i += 1) {
          const j = i * 3;
          const x = base[j]; const y = base[j + 1]; const z = base[j + 2];
          const dx = x - ox; const dy = y - oy; const dz = z - oz;
          const dist2 = dx * dx + dy * dy + dz * dz;
          const reach = Math.exp(-dist2 * 0.48) * pulse;
          const inv = 1 / Math.sqrt(dist2 + 0.0016);
          const seed = seeds && seeds[i] != null ? seeds[i] : 0.5;
          const push = reach * (0.36 + 0.36 * seed);
          arr[j] = x + dx * inv * push + Math.sin(seed * 97.0) * reach * 0.16;
          arr[j + 1] = y + dy * inv * push + ((seed - 0.45) * 0.55 + 0.18) * reach;
          arr[j + 2] = z + dz * inv * push + Math.cos(seed * 63.0) * reach * 0.16;
        }
        attr.needsUpdate = true;
        this._christmasFallbackBursting = true;
      } else if (this._christmasFallbackBursting) {
        arr.set(base.subarray(0, n * 3), 0);
        attr.needsUpdate = true;
        this._christmasFallbackBursting = false;
      }
    }
    const tx = clamp(Number(this._txUniform.value) || 0, 0, 1);
    if (!morphing && !(CH.morphPending && CH.morphAge < 1) && attr && attr.array && this._christmasFallbackBase) {
      const arr = attr.array;
      const stable = this._christmasFallbackBase;
      const seeds = (this.data && this.data.seeds) || [];
      const n = Math.min(this.data ? this.data.count : 0, attr.count || 0);
      if (tx > 0.0001) {
        const env = Math.sin(tx * Math.PI);
        for (let i = 0; i < n; i += 1) {
          const j = i * 3;
          const seed = seeds[i] != null ? seeds[i] : 0.5;
          const a = tx * 5.8 + seed * 2.4 + tx * tx * 3.2;
          const c = Math.cos(a); const s = Math.sin(a);
          const scale = 1 - 0.38 * Math.sin(Math.min(tx * 1.8, 1) * Math.PI) + 1.35 * tx * tx;
          const x = stable[j]; const y = stable[j + 1]; const z = stable[j + 2];
          arr[j] = (c * x - s * z) * scale + env * (0.32 + seed * 0.42) * Math.sin(seed * 17.0 + tx * 5.0);
          arr[j + 1] = y + (seed - 0.5) * 1.55 * tx * tx + 0.50 * env * Math.sin(seed * 29.0 + tx * 9.0);
          arr[j + 2] = (s * x + c * z) * scale + env * (0.32 + seed * 0.42) * Math.cos(seed * 23.0 + tx * 5.0);
        }
        attr.needsUpdate = true;
        this._fallbackTxActive = true;
      } else if (this._fallbackTxActive) {
        arr.set(stable.subarray(0, n * 3), 0);
        attr.needsUpdate = true;
        this._fallbackTxActive = false;
      }
    }
    this._applyAuroraUniforms();
    if (this._mode === 'BURST' && CH.burstAge >= 1.45) this._setMode('FLOW');
  }

  setTreeMode(value) {
    if (this._disposed || this.mode !== 'christmas' || !this.geometry) return false;
    const next = normalizeChristmasMode(value);
    if (next === this.christmas.treeMode) return true;
    if (this.christmas.morphPending) this._finishChristmasMorph();
    const count = this.data ? this.data.count : this.quality.active;
    const target = sampleChristmasParticles(count, next);
    for (let i = 0; i < target.positions.length; i += 1) {
      if (!Number.isFinite(target.positions[i])) target.positions[i] = 0;
    }
    const from = this.christmas.treeMode;
    this.christmas.treeMode = next;
    this.christmas.burstAge = Infinity;
    if (this.reduced) {
      const geom = this.geometry;
      const transfer = (name, source) => {
        const attr = geom.getAttribute(name);
        if (attr && attr.array && attr.array.length === source.length) { attr.array.set(source); attr.needsUpdate = true; }
      };
      transfer('position', target.positions); transfer('aKind', target.kinds);
      transfer('aSeed', target.seeds); transfer('aSize', target.sizes);
      this.data = target;
      this.christmas.morphFrom = next;
      this.christmas.morphAge = 1;
      this.christmas.morphPending = null;
      if (this._christmasFallback) {
        geom.deleteAttribute('color');
        this._prepareChristmasFallbackGeometry(geom);
      }
      if (this.uniforms) { this.uniforms.uMorph.value = 0; this.uniforms.uMode.value = next; }
      this._initChristmasProps();
    } else if (this._christmasFallback || !this.uniforms) {
      this.christmas.morphFrom = from;
      this.christmas.morphPending = target;
      this.christmas.morphAge = 0;
      this.christmas.introAge = CHRISTMAS_INTRO_DURATION + 0.2;
      this.christmas.burstAge = Infinity;
    } else {
      const morph = this.geometry.getAttribute('aMorphTarget');
      if (!morph || !morph.array || morph.array.length !== target.positions.length) return false;
      morph.array.set(target.positions);
      morph.needsUpdate = true;
      this.christmas.morphFrom = from;
      this.christmas.morphPending = target;
      this.christmas.morphAge = 0;
      this.christmas.introAge = CHRISTMAS_INTRO_DURATION + 0.2;
    }
    this.christmas.autoAge = 0;
    this._setMode('FLOW');
    if (typeof this.options.onTreeMode === 'function') this.options.onTreeMode(this.christmasSnapshot());
    this._requestRender();
    return true;
  }

  cycleChristmasTree(direction) {
    if (this.mode !== 'christmas') return false;
    if (this.time - (this._christmasTreeCycleAt || -10) < 0.9) return false;
    this._christmasTreeCycleAt = this.time;
    const dir = Number(direction) < 0 ? -1 : 1;
    const current = this.christmas.treeMode;
    return this.setTreeMode((current + dir + CHRISTMAS_TREES.length) % CHRISTMAS_TREES.length);
  }

  christmasSnapshot() {
    const mode = this.christmas.treeMode;
    const tree = CHRISTMAS_TREES[mode] || CHRISTMAS_TREES[0];
    const timeline = this._christmasTimeline();
    return {
      treeMode: mode,
      id: tree.id,
      label: tree.label,
      labelEn: tree.en,
      morphing: this.christmas.morphAge < 1,
      morphProgress: clamp(this.christmas.morphAge, 0, 1),
      morphFrom: this.christmas.morphFrom,
      auto: this.christmas.auto && !this.reduced,
      theme: (this.christmas.theme || 0) % CHRISTMAS_THEMES.length,
      themeId: (CHRISTMAS_THEMES[this.christmas.theme % CHRISTMAS_THEMES.length] || CHRISTMAS_THEMES[0]).id,
      themeLabel: (CHRISTMAS_THEMES[this.christmas.theme % CHRISTMAS_THEMES.length] || CHRISTMAS_THEMES[0]).label,
      themeLabelEn: (CHRISTMAS_THEMES[this.christmas.theme % CHRISTMAS_THEMES.length] || CHRISTMAS_THEMES[0]).en,
      introAge: timeline.age,
      introProgress: timeline.progress,
      introReady: timeline.ready,
      introPlaying: !timeline.ready,
      introPhase: timeline.phase,
      introPhaseLabel: timeline.phaseLabel,
      reduced: this.reduced
    };
  }

  /* Read-only governor telemetry for diagnostics and deterministic tests. */
  christmasPerformance() {
    const q = this.quality || {};
    return {
      emaMs: Number.isFinite(q.ema) ? +q.ema.toFixed(2) : 0,
      dprScale: Number.isFinite(q.dprScale) ? q.dprScale : 1,
      activeFraction: Number.isFinite(q.activeFraction) ? q.activeFraction : 1,
      level: q.christmasLevel || 0,
      bloom: q.bloom !== false,
      rendererDpr: this.renderer && this.renderer.getPixelRatio ? this.renderer.getPixelRatio() : 0
    };
  }

  setChristmasTheme(value) {
    if (this.mode !== 'christmas') return false;
    let next = Number(value);
    if (!Number.isInteger(next)) {
      next = CHRISTMAS_THEMES.findIndex((theme) => theme.id === String(value));
    }
    if (!Number.isInteger(next) || next < 0 || next >= CHRISTMAS_THEMES.length) next = 0;
    this.christmas.theme = next;
    this._applyAuroraUniforms();
    this._requestRender();
    if (typeof this.options.onTheme === 'function') {
      try { this.options.onTheme(this.christmasSnapshot()); } catch (err) { /* optional callback */ }
    }
    return true;
  }

  cycleChristmasTheme(direction) {
    if (this.mode !== 'christmas') return false;
    const dir = Number(direction) < 0 ? -1 : 1;
    const current = Number.isInteger(this.christmas.theme) ? this.christmas.theme : 0;
    return this.setChristmasTheme((current + dir + CHRISTMAS_THEMES.length) % CHRISTMAS_THEMES.length);
  }

  setChristmasAuto(on) {
    if (this.mode !== 'christmas') return false;
    const next = on == null ? !this.christmas.auto : !!on;
    this.christmas.auto = next && !this.reduced;
    if (next) this.christmas.autoAge = 0;
    this._requestRender();
    return this.christmas.auto && !this.reduced;
  }

  toggleChristmasAuto() {
    return this.setChristmasAuto(!this.christmas.auto);
  }

  christmasBurst() {
    if (this.mode !== 'christmas') return false;
    if (!this._christmasTimeline().ready) return false;
    const origin = this.christmas.burstOrigin;
    if (origin) origin.set(0, 2.15, 0);
    this.christmas.burstAge = this.reduced ? 0.72 : 0;
    this._setMode('BURST');
    this._playChristmasChime(0, 'star');
    this._requestRender();
    return true;
  }

  setChristmasWishes(count, fresh, wishList) {
    if (this.mode !== 'christmas' || !this._auroraNoel || typeof this._auroraNoel.setWishes !== 'function') return false;
    this._auroraNoel.setWishes(count, fresh === true, Array.isArray(wishList) ? wishList : undefined);
    this._requestRender();
    return true;
  }

  replayChristmasIntro() {
    if (this.mode !== 'christmas') return false;
    this.christmas.introAge = 0;
    if (this._auroraNoel && typeof this._auroraNoel.reset === 'function') this._auroraNoel.reset();
    if (this._christmasWorld && typeof this._christmasWorld.reset === 'function') this._christmasWorld.reset();
    if (this._christmasSky) {
      const sky = this._christmasSky;
      sky.launchYaw = null;
      if (sky.model && !sky.usingModel) this._showChristmasCarriage(sky);
    }
    this.christmas.burstAge = Infinity;
    this.christmas.autoAge = 0;
    this.christmas.scatterTarget = 0;
    this.christmas.scatter = 0;
    this.christmas.scatterVelocity = 0;
    this.christmas.scatterLatched = false;
    if (this.points) this.points.scale.set(1, 1, 1);
    this._christmasSleighPlayed = false;
    this._setMode('FLOW');
    if (this.uniforms) this.uniforms.uIntro.value = 0;
    this._requestRender();
    if (typeof this.options.onIntro === 'function') {
      try { this.options.onIntro(); } catch (err) { /* optional callback */ }
    }
    return true;
  }

  /* Skip is a single clock jump, not a second timeline: every opening
     segment, including the sleigh and title, resolves from introAge. */
  skipChristmasIntro() {
    if (this.mode !== 'christmas' || this.reduced) return false;
    if (this.christmas.introAge >= CHRISTMAS_INTRO_DURATION) return false;
    this.christmas.introAge = CHRISTMAS_INTRO_DURATION + 0.01;
    this._christmasSleighPlayed = true;
    this.christmas.burstAge = Infinity;
    if (this._christmasSky) this._christmasSky.sleigh.visible = false;
    if (this.uniforms) this.uniforms.uIntro.value = 1;
    this._setMode('FLOW');
    this._requestRender();
    return true;
  }

  _burstChristmasAt(clientX, clientY) {
    if (this.mode !== 'christmas') return false;
    if (!this._christmasTimeline().ready) return false;
    const ndc = this._ndcFromEvent({ clientX, clientY });
    this._setPointerFromNdc(ndc.x, ndc.y);
    if (this.christmas.burstOrigin) this.christmas.burstOrigin.copy(this._mouseTargetVec);
    this.christmas.burstAge = this.reduced ? 0.72 : 0;
    this._setMode('BURST');
    this._playChristmasChime(0, 'star');
    this._requestRender();
    return true;
  }

  _interactChristmas(named, payload) {
    switch (named) {
      case 'modelNext': case 'sceneNext': case 'treeNext': return this.cycleChristmasTree(1);
      case 'modelPrev': case 'scenePrev': case 'treePrev': return this.cycleChristmasTree(-1);
      case 'treeMode': case 'setTreeMode':
        return this.setTreeMode(payload && typeof payload === 'object'
          ? (payload.mode ?? payload.index ?? payload.id)
          : payload);
      case 'burst': return this.christmasBurst();
      case 'fireworks': return this.christmasBurst();
      case 'themeNext': case 'nextTheme': case 'cycleTheme': return this.cycleChristmasTheme(1);
      case 'themePrev': return this.cycleChristmasTheme(-1);
      case 'setTheme': return this.setChristmasTheme(payload && typeof payload === 'object'
        ? (payload.theme ?? payload.id ?? payload.index)
        : payload);
      case 'autoRotate': return this.toggleChristmasAuto();
      case 'replayIntro': return this.replayChristmasIntro();
      case 'scatter': {
        const p = payload || {};
        const CH = this.christmas;
        const amount = clamp(Number(p.amount) || 0, 0, 1);
        CH.scatterTarget = amount;
        /* One latch per open-palm episode; a fist or a released pose rearms it.
           The short time lock also prevents duplicate gesture dispatches. */
        if (amount > 0.02 && !this.reduced && !CH.scatterLatched && this.time - CH.scatterBurstAt > 0.55) {
          CH.scatterLatched = true;
          CH.scatterBurstAt = this.time;
          if (CH.burstOrigin) CH.burstOrigin.set(0, 2.05, 0);
          CH.burstAge = 0;
          this._setMode('BURST');
        }
        if (this.reduced) CH.scatter = CH.scatterTarget;
        this._requestRender();
        return true;
      }
      case 'gather': {
        const CH = this.christmas;
        CH.scatterTarget = 0;
        CH.scatterLatched = false;
        if (this.reduced) { CH.scatter = 0; CH.scatterVelocity = 0; }
        this._requestRender();
        return true;
      }
      case 'zoom': {
        const p = payload || {};
        const delta = clamp(Number(p.delta) || 0, -0.4, 0.4);
        if (Math.abs(delta) < 0.0002) return false;
        this.zoomFactor = clamp(this.zoomFactor * Math.pow(1.16, delta), TERRAIN_ZOOM_MIN, TERRAIN_ZOOM_MAX);
        this._requestRender();
        return true;
      }
      case 'noelHands': return this._handleChristmasHands(payload);
      default: return null;
    }
  }

  /* v9015 — gesture mouse on top of the classifier stream:
     open/fist stay continuous, a quick fist onset adds a cooldown-latched
     micro burst, horizontal palm sweeps cycle the five trees. A straight
     index finger with the other three folded drives a smoothed on-screen
     capture point; curling only the index finger clicks at that point.
     The reticle snaps to a nearby 3D hotspot so small props stay reachable. */
  christmasGestureAim() {
    const s = this._noelHandState;
    if (!s) return null;
    return {
      active: s.aimActive, x: s.aimX, y: s.aimY, pinch: s.pinchClosed,
      screenX: s.aimScreenX, screenY: s.aimScreenY,
      phase: s.pointerPhase || 'idle', armed: !!s.pointerArmed,
      pressed: !!s.pointerPressed, progress: s.pointerProgress || 0,
      snapped: !!s.pointerSnapped, target: s.pointerTargetInfo || null
    };
  }

  _christmasPropKey(prop) {
    if (!prop) return '';
    const meshKey = prop.mesh && prop.mesh.uuid ? prop.mesh.uuid : '';
    const n = prop.instanceId ?? prop.index ?? prop.memoryIndex ?? prop.wishIndex ?? '';
    return `${prop.type}|${prop.ornamentKind ?? ''}|${n}|${meshKey}`;
  }

  _christmasAimTargetInfo(prop) {
    if (!prop) return null;
    return {
      type: prop.type,
      instanceId: prop.instanceId ?? prop.index ?? null,
      ornamentKind: prop.ornamentKind || 0
    };
  }

  _setChristmasAimHover(giftIndex) {
    const s = this._noelHandState;
    if (!s) return;
    const next = Number.isInteger(giftIndex) ? giftIndex : -1;
    if (s.aimHoverGift === next) return;
    s.aimHoverGift = next;
    if (this._auroraNoel && typeof this._auroraNoel.hoverGift === 'function') this._auroraNoel.hoverGift(next);
    this._noelHoveredGift = next;
    if (typeof this.options.onGiftHover === 'function') {
      try { this.options.onGiftHover(next >= 0 ? { index: next } : null); } catch (err) { /* optional callback */ }
    }
  }

  /* Direct ray first. On a near miss, probe two rings of ten rays around the
     fingertip and snap to the nearest real hit. Twenty probes run only on
     frames where the fingertip is near, but not on, a pick result. */
  _findChristmasAimTarget(clientX, clientY, radius) {
    const direct = this._pickChristmasProp(clientX, clientY);
    if (direct) return { prop: direct, clientX, clientY, distance: 0, snapped: false };
    const rect = this.canvas && this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : null;
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const maxR = Math.max(18, Number(radius) || 56);
    const rings = [0.48, 1];
    const steps = 10;
    let best = null;
    for (let ri = 0; ri < rings.length; ri += 1) {
      const r = maxR * rings[ri];
      const phase = ri % 2 === 0 ? 0 : Math.PI / steps;
      for (let k = 0; k < steps; k += 1) {
        const a = phase + k * Math.PI * 2 / steps;
        const sx = clientX + Math.cos(a) * r;
        const sy = clientY + Math.sin(a) * r;
        if (sx < rect.left + 1 || sx > rect.right - 1 || sy < rect.top + 1 || sy > rect.bottom - 1) continue;
        const prop = this._pickChristmasProp(sx, sy);
        if (!prop) continue;
        const distance = Math.hypot(sx - clientX, sy - clientY);
        if (!best || distance < best.distance) best = { prop, clientX: sx, clientY: sy, distance, snapped: true };
      }
    }
    return best;
  }

  _christmasGestureFallbackAt(clientX, clientY) {
    const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const lastAt = this._christmasLastClickAt;
    const isDouble = lastAt > 0 && nowMs - lastAt > 35 && nowMs - lastAt < 360
      && Math.hypot(clientX - this._christmasLastClickX, clientY - this._christmasLastClickY) < 30;
    let ok = false;
    if (this._isChristmasTreeTap(clientX, clientY)) {
      this._christmasLastClickAt = -1;
      ok = this._triggerChristmasShake(false, clientX, clientY);
    } else if (isDouble) {
      this._christmasLastClickAt = -1;
      ok = this._triggerChristmasShake(true, clientX, clientY);
    } else {
      this._christmasLastClickAt = nowMs;
      this._christmasLastClickX = clientX;
      this._christmasLastClickY = clientY;
      ok = this._burstChristmasAt(clientX, clientY);
      if (this._christmasSnow && typeof this._christmasSnow.clickAt === 'function') {
        this._christmasSnow.clickAt(clientX, clientY);
      }
    }
    return ok;
  }

  _handleChristmasHands(payload) {
    if (this.mode !== 'christmas') return false;
    const CH = this.christmas;
    const s = this._noelHandState || (this._noelHandState = {
      openActive: false, openLevel: 0, openReleaseAt: 0, fistLatched: false,
      fistBurstAt: -10, lastWaveAt: -10, prevX: null, waveDir: 0, waveTravel: 0,
      aimActive: false, aimX: 0.5, aimY: 0.5, pinchClosed: false, pointLatched: false,
      lastAimAt: -10, aimFired: false, pointer: null, pointerPhase: 'idle',
      pointerArmed: false, pointerPressed: false, pointerProgress: 0, pointerSnapped: false,
      aimScreenX: 0, aimScreenY: 0, aimTargetProp: null, pointerTargetInfo: null,
      aimHoverGift: -1
    });
    if (!s.pointer) s.pointer = new ChristmasPointer();
    const now = this.time;
    const p = payload || {};
    const hands = Array.isArray(p.hands) ? p.hands : [];
    const result = p.result || {};
    const count = Math.min(2, hands.length);
    s.aimActive = false;
    const pointerNow = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
    let pointer = null;
    if (!count || result.paused || count !== 1 || p.pointerBlocked) {
      s.pointer.reset();
      s.pinchClosed = false; s.pointLatched = false; s.aimFired = false;
      s.pointerPhase = 'idle'; s.pointerArmed = false; s.pointerPressed = false;
      s.pointerProgress = 0; s.pointerSnapped = false;
      s.aimTargetProp = null; s.pointerTargetInfo = null;
      this._setChristmasAimHover(-1);
    } else {
      pointer = s.pointer.update(christmasPointerSample(hands[0]), pointerNow);
    }
    if (!count || result.paused) {
      if (s.openActive) { s.openActive = false; s.openReleaseAt = now + (result.paused ? 0 : 0.5); }
      if (result.paused) s.openReleaseAt = 0;
      s.prevX = null; s.waveDir = 0; s.waveTravel = 0;
      s.fistLatched = false; s.pinchClosed = false; s.pointLatched = false; s.aimFired = false;
      if (s.openReleaseAt && now < s.openReleaseAt) {
        CH.scatterTarget = s.openLevel;
      } else if (s.openReleaseAt) {
        s.openReleaseAt = 0;
        if (CH.scatterTarget > 0) CH.scatterTarget = 0;
      } else if (result.paused && CH.scatterTarget > 0) {
        CH.scatterTarget = 0;
      }
      return true;
    }
    const pose = result.pose;
    const mode = result.mode;
    const isOpen = pose === 'open' || mode === 'scatter';
    const isFist = !isOpen && (pose === 'fist' || mode === 'gather');
    if (isOpen) {
      s.openActive = true;
      s.openLevel = clamp(CH.scatterTarget || 0.72, 0.4, 1);
      s.openReleaseAt = now + 0.6;
      s.fistLatched = false;
      s.prevX = null; s.waveTravel = 0; s.waveDir = 0;
    } else if (isFist) {
      if (s.openActive || s.openReleaseAt) { s.openActive = false; s.openReleaseAt = 0; CH.scatterTarget = 0; }
      s.prevX = null; s.waveTravel = 0; s.waveDir = 0;
      if (!s.fistLatched) {
        s.fistLatched = true;
        /* Curling an armed pointing index is a mouse click, not the quick
           fist-burst command. The other three folds are already in place. */
        const pointerIntent = !!(pointer && pointer.active && (pointer.armed || pointer.pressed));
        if (!pointerIntent && !this.reduced && now - s.fistBurstAt >= 1.2) {
          s.fistBurstAt = now;
          if (CH.burstOrigin) CH.burstOrigin.set(0.92, 0.82, -1.05);
          CH.burstAge = 0;
          this._setMode('BURST');
          this._playChristmasChime(0, 'star');
          this._requestRender();
        }
      }
    } else {
      s.fistLatched = false;
      if (s.openActive) { s.openActive = false; s.openReleaseAt = now + 0.6; CH.scatterTarget = s.openLevel; }
      else if (s.openReleaseAt && now < s.openReleaseAt) { CH.scatterTarget = s.openLevel; }
      else if (s.openReleaseAt) { s.openReleaseAt = 0; if (CH.scatterTarget > 0) CH.scatterTarget = 0; }
    }
    /* Wave reads palm X only. The reticle now has its own pure state machine:
       pointing arms, a curled index clicks once, straightening releases. */
    const h = count === 1 ? hands[0] : null;
    let palmX = 0, visibleX = 0, canWave = false;
    if (h && h.length >= 21) {
      palmX = (h[0].x + h[5].x + h[9].x + h[13].x + h[17].x) * 0.2;
      visibleX = 1 - palmX;
    }
    if (pointer && pointer.active && h && h.length >= 21) {
      const rect = this.canvas && this.canvas.getBoundingClientRect ? this.canvas.getBoundingClientRect() : null;
      if (rect && rect.width > 0 && rect.height > 0) {
        const rawX = rect.left + pointer.x * rect.width;
        const rawY = rect.top + pointer.y * rect.height;
        const target = this._findChristmasAimTarget(rawX, rawY, this.reduced ? 48 : 56);
        const sx = target ? target.clientX : rawX;
        const sy = target ? target.clientY : rawY;
        const docEl = this.canvas.ownerDocument && this.canvas.ownerDocument.documentElement;
        const vw = Math.max(1, (docEl && docEl.clientWidth) || rect.width);
        const vh = Math.max(1, (docEl && docEl.clientHeight) || rect.height);
        s.aimActive = true;
        s.aimScreenX = sx; s.aimScreenY = sy;
        s.aimX = clamp(sx / vw, -0.05, 1.05);
        s.aimY = clamp(sy / vh, -0.05, 1.05);
        s.pointerPhase = pointer.phase;
        s.pointerArmed = pointer.armed;
        s.pointerPressed = pointer.pressed;
        s.pointerProgress = pointer.progress;
        s.pointerSnapped = !!(target && target.snapped);
        s.aimTargetProp = target ? target.prop : null;
        s.pointerTargetInfo = target ? this._christmasAimTargetInfo(target.prop) : null;
        const giftIndex = target && target.prop.type === 'gift'
          ? (target.prop.giftIndex ?? target.prop.instanceId) : -1;
        this._setChristmasAimHover(giftIndex);
        if (pointer.clicked) {
          s.lastAimAt = now;
          this._activateChristmasAim(sx, sy, target ? target.prop : null);
        }
      }
    }
    if (!s.aimActive) {
      s.pointerPhase = 'idle'; s.pointerArmed = false; s.pointerPressed = false;
      s.pointerProgress = 0; s.pointerSnapped = false;
      s.aimTargetProp = null; s.pointerTargetInfo = null;
      this._setChristmasAimHover(-1);
    }
    canWave = !isOpen && !isFist && !(pointer && pointer.active) && pose !== 'v' && mode !== 'v';
    if (canWave) {
      if (s.prevX != null) {
        const stepX = visibleX - s.prevX;
        if (Math.abs(stepX) > 0.0006) {
          const dir = stepX > 0 ? 1 : -1;
          if (dir === s.waveDir) s.waveTravel += stepX;
          else { s.waveDir = dir; s.waveTravel = stepX; }
          if (Math.abs(s.waveTravel) > 0.17 && now - s.lastWaveAt >= 1.0) {
            this.cycleChristmasTree(dir);
            s.lastWaveAt = now; s.waveTravel = 0; s.waveDir = 0;
          }
        }
      }
      s.prevX = visibleX;
    } else { s.prevX = null; s.waveTravel = 0; s.waveDir = 0; }
    this._requestRender();
    return true;
  }

  _activateChristmasAim(clientX, clientY, propOverride) {
    if (this.mode !== 'christmas' || !this._christmasTimeline().ready) return false;
    const prop = propOverride !== undefined ? propOverride : this._pickChristmasProp(clientX, clientY);
    if (!prop) {
      const fallback = this._christmasGestureFallbackAt(clientX, clientY);
      if (fallback) this._requestRender();
      return fallback;
    }
    let ok = false;
    if (prop.type === 'gift') ok = this._openChristmasGift(prop.instanceId);
    else if (prop.type === 'ornament') ok = this._ringChristmasOrnament(prop);
    else if (prop.type === 'memory') {
      if (typeof this.options.onMemory === 'function') { try { this.options.onMemory({ index: prop.memoryIndex }); } catch (err) {} }
      ok = true;
    } else if (prop.type === 'wish') {
      this._playChristmasHint('wish');
      if (typeof this.options.onWish === 'function') { try { this.options.onWish({ index: prop.wishIndex }); } catch (err) {} }
      ok = true;
    } else if (prop.type === 'cabin') {
      if (this._christmasWorld && typeof this._christmasWorld.interact === 'function') {
        this._christmasWorld.interact(prop);
        this._playChristmasHint('gift');
        if (typeof this.options.onCabin === 'function') {
          try { this.options.onCabin({}); } catch (err) { /* optional callback */ }
        }
        ok = true;
      }
    } else if (this._christmasWorld && typeof this._christmasWorld.interact === 'function' && this._christmasWorld.interact(prop)) {
      ok = true;
      this._playChristmasChime(prop.type === 'lantern' ? 2 : 3, prop.type === 'lantern' ? 'light' : 'star');
    } else if (prop.type === 'snowman' || prop.type === 'lantern' || prop.type === 'barrel' || prop.type === 'fence' || prop.type === 'apple') {
      ok = this._christmasGestureFallbackAt(clientX, clientY);
    }
    if (ok) this._requestRender();
    return ok;
  }

  /* V8.4.0 — MÖBIUS FIELD. A single half-twisted ribbon sampled once into
     GPU attributes. Woven dust, counterflowing lanes and the single boundary
     all share this renderer, Points object, quality governor and dispose path. */
  _initMobiusPipeline() {
    const THREE = this.THREE;
    const profile = this.mobius.weather;
    this.uniforms = {
      uTime: { value: 0 },
      uFlowTime: { value: 0 },
      uSize: { value: 1.18 * this.framing.pointScale },
      uOpacity: { value: 0.96 },
      uPixelRatio: { value: 1 },
      uDeconstruct: { value: 0 },
      uDayMode: { value: this._dayMode ? 1 : 0 },
      uWeatherMode: { value: profile.mode },
      uWindDrive: { value: profile.windDrive },
      uHumidity: { value: profile.humidity },
      uExit: { value: 0 },
      uAccent: { value: new THREE.Color(profile.accent[0], profile.accent[1], profile.accent[2]) },
      uMouse: { value: new THREE.Vector3(0, 0, 0) },
      uMouseStrength: { value: 0 }
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: MOBIUS_VERTEX,
      fragmentShader: MOBIUS_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: this._dayMode ? THREE.NormalBlending : THREE.AdditiveBlending,
      toneMapped: false
    });
    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const initialCount = pickInitialCount({ mobile: this.mobile });
    this._opacityScale = clamp(Math.sqrt(80000 / initialCount), 0.72, 1.2);
    this.quality = createQualityState(initialCount, { mobile: this.mobile });
    this.geometry = this._createMobiusGeometry(initialCount);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this._applyMobiusUniforms(0);
  }

  /* ------------------------------------------------------------- geometry */

  _weatherLayerFailed(err) {
    if (this._weatherFailed) return;
    this._weatherFailed = true;
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[V8.1.1] weather layer disabled; terrain continues:', err);
    }
    if (this.weatherLayer) {
      try { this.weatherLayer.dispose(); } catch (e) { /* best effort */ }
      this.weatherLayer = null;
    }
  }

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

  _createTerrainGeometry(count) {
    const THREE = this.THREE;
    const data = sampleTerrainParticles(count, 49, this.terrainVariant);
    const earth = sampleEarth(count);
    data.earth = earth.dirs;
    data.earthLand = earth.land;
    data.earthCoast = earth.coast;
    const region = this.hasRegion ? sampleRegion(count, this._region) : null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(data.aKind, 1));
    g.setAttribute('aElev', new THREE.BufferAttribute(data.aElev, 1));
    g.setAttribute('aParam', new THREE.BufferAttribute(data.aParam, 2));
    g.setAttribute('aDown', new THREE.BufferAttribute(data.aDown, 2));
    g.setAttribute('aShade', new THREE.BufferAttribute(data.aShade, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(data.aSeed, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(data.aSize, 1));
    g.setAttribute('aEarth', new THREE.BufferAttribute(earth.dirs, 3));
    g.setAttribute('aEarthLand', new THREE.BufferAttribute(earth.land, 1));
    g.setAttribute('aEarthCoast', new THREE.BufferAttribute(earth.coast, 1));
    if (region) {
      g.setAttribute('aRegion', new THREE.BufferAttribute(region.position, 3));
      g.setAttribute('aRegionKind', new THREE.BufferAttribute(region.kind, 1));
    }
    g.setDrawRange(0, data.count);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 3.4);

    this.data = data;
    return g;
  }

  _createPavilionGeometry(count) {
    const THREE = this.THREE;
    const model = this.pavilionModel || pavilionModelFor('procedural');
    const data = model.sample(count);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('aPart', new THREE.BufferAttribute(data.aPart, 1));
    g.setAttribute('aExplode', new THREE.BufferAttribute(data.aExplode, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(data.aSeed, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(data.aSize, 1));
    g.setDrawRange(0, data.count);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.08, 0), 5.6);
    this.data = data;
    return g;
  }

  _createUrbanGeometry(count) {
    const THREE = this.THREE;
    const data = sampleUrbanParticles(count);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(data.aKind, 1));
    g.setAttribute('aMorph', new THREE.BufferAttribute(data.aMorph, 4));
    g.setAttribute('aCenter', new THREE.BufferAttribute(data.aCenter, 2));
    g.setAttribute('aAnchor', new THREE.BufferAttribute(data.aAnchor, 2));
    g.setAttribute('aSize', new THREE.BufferAttribute(data.aSize, 1));
    g.setDrawRange(0, data.count);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.38, 0), 6.2);
    this.data = data;
    return g;
  }

  _createMobiusGeometry(count) {
    const THREE = this.THREE;
    const data = sampleMobiusParticles(count);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    g.setAttribute('aMob', new THREE.BufferAttribute(data.aMob, 4));
    g.setAttribute('aMobMeta', new THREE.BufferAttribute(data.aMobMeta, 4));
    g.setDrawRange(0, data.count);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.9);
    this.data = data;
    return g;
  }

  _rebuild(count) {
    if (!this.THREE || this._disposed) return;
    if (this.mode === 'christmas') {
      count = Math.min(80000, Math.max(240, Math.round(Number(count) || 240)));
    }
    let next;
    if (this.mode === 'christmas') next = this._createChristmasGeometry(count);
    else if (this.mode === 'pavilion') next = this._createPavilionGeometry(count);
    else if (this.mode === 'mobius') next = this._createMobiusGeometry(count);
    else if (this.mode === 'urban') next = this._createUrbanGeometry(count);
    else if (this.mode === 'terrain') next = this._createTerrainGeometry(count);
    else next = this._createGeometry(count);
    if (this.mode === 'christmas' && this._christmasFallback) this._prepareChristmasFallbackGeometry(next);
    const old = this.geometry;
    this.geometry = next;
    this.points.geometry = next;
    if (old) old.dispose();
    this._opacityScale = clamp(Math.sqrt(80000 / count), 0.72, 1.2);
    this.quality = createQualityState(count, { mobile: this.mobile });
    this.quality.gesture = this.gestureActive;
    this._applyQuality();
    if (this.weatherLayer) {
      try {
        this.weatherLayer.rebuild(this.terrainVariant);
      } catch (err) {
        this._weatherLayerFailed(err);
      }
    }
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

  setAtmosForm(form) {
    if (this._disposed || this.mode !== 'atmosphere' || !['helix','liquid','legacy'].includes(form)) return false;
    this.atmosForm = form;
    this._requestRender();
    return true;
  }

  _advanceForm(dt, assembly) {
    const u = this.uniforms;
    if (!u?.uLiquid) return;
    const target = this.atmosForm === 'liquid' ? 1 : 0;
    u.uLegacyForm.value = this.atmosForm === 'legacy' ? 1 : 0;
    const delta = target - u.uLiquid.value;
    u.uLiquid.value += this.reduced ? delta : clamp(delta, -dt / 1.65, dt / 1.65);
    u.uAssembly.value = this.reduced ? 1 : assembly;
    if (!this.reduced) u.uPhaseTime.value += dt * (0.45 + 0.55 * u.uVortex.value + 0.24 * u.uOpen.value + 0.25 * u.uDescend.value);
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

  _applyTerrainUniforms(t, wx) {
    if (!t || !this.uniforms) return;
    const u = this.uniforms;
    u.uDensity.value = t.density;
    u.uSize.value = t.pointSize * this.framing.pointScale;
    u.uOpacity.value = t.opacity * this._opacityScale;
    u.uAccent.value = t.accent;
    u.uBrightness.value = t.brightness;
    u.uContrast.value = t.contrast;
    u.uGather.value = t.gather;
    u.uDescend.value = t.descend;
    u.uRunoff.value = t.runoff;
    u.uSuspend.value = t.suspend;
    u.uCrystal.value = t.crystal;
    u.uDiffuse.value = t.diffuse;
    /* Keep the wind deformation bounded and transient: a short gust envelope
       raises the contour ripple only for the duration of the gust. */
    let wake = t.wake;
    const weatherNow = this.currentState && this.currentState.weather;
    if (weatherNow) {
      const gustN = Math.min(1, Math.max(0, (Number(weatherNow.gust) || 0)
        - (Number(weatherNow.wind) || 0)) / 10);
      const pulse = Math.pow(Math.max(0, Math.sin((this.time || 0) * 0.92 + 0.7)), 4);
      wake *= 1 + gustN * 0.42 * pulse;
    }
    u.uWake.value = wake;
    u.uOutline.value = t.outline;
    u.uTurb.value = t.turbulence;
    u.uFlowSpeed.value = t.flowSpeed;
    u.uWindDir.value.set(t.windX, t.windZ);
    u.uIntro.value = introEase(this._intro);
    if (wx !== undefined && u.uWeatherMode) u.uWeatherMode.value = weatherModeIndex(wx);
    if (wx !== undefined && u.uWeatherIntensity) u.uWeatherIntensity.value = weatherIntensity(wx);
  }

  /* V8.4.0 — city uniforms. Targets ease a few frames toward the new value,
     so both held gestures and sliders produce continuous edits. */
  _applyUrbanUniforms(dt) {
    if (this.mode !== 'urban' || !this.uniforms) return;
    const u = this.uniforms;
    const st = this.urban;
    const p = st.weather;
    const step = Number.isFinite(dt) ? clamp(dt, 0, 0.06) : 0;
    const ease = step > 0 ? 1 - Math.exp(-12 * step) : 1;
    st.height += (st.heightTarget - st.height) * ease;
    st.range += (st.rangeTarget - st.range) * ease;
    if (Math.abs(st.height - st.heightTarget) < 0.0003) st.height = st.heightTarget;
    if (Math.abs(st.range - st.rangeTarget) < 0.0002) st.range = st.rangeTarget;
    u.uTime.value = this.time;
    u.uSize.value = 1.25 * this.framing.pointScale;
    u.uOpacity.value = 0.98 * this._opacityScale;
    u.uPixelRatio.value = this.renderer ? this.renderer.getPixelRatio() : 1;
    u.uHeight.value = st.height;
    u.uRange.value = st.range;
    u.uDeconstruct.value = this.deconstruct;
    u.uDayMode.value = this._dayMode ? 1 : 0;
    u.uWeatherMode.value = p.mode;
    u.uWindDrive.value = p.windDrive;
    u.uHumidity.value = p.humidity;
    u.uAccent.value.setRGB(p.accent[0], p.accent[1], p.accent[2]);
    u.uExit.value = this._exit.active ? this._exitEase(this._exit.progress) : 0;
  }

  /* Möbius flow integrates wind speed into stream phase (no time
     discontinuities), while humidity thickens the same woven filaments and
     weather re-tints the restrained accent. This is an artistic mapping. */
  _applyMobiusUniforms(dt) {
    if (this.mode !== 'mobius' || !this.uniforms) return;
    const u = this.uniforms;
    const p = this.mobius.weather;
    const step = Number.isFinite(dt) ? clamp(dt, 0, 0.06) : 0;
    const windRate = 0.78 + p.windDrive * 0.72;
    this._mobiusFlowTime += step * windRate;
    u.uTime.value = this.time;
    u.uFlowTime.value = this._mobiusFlowTime;
    u.uSize.value = 1.18 * this.framing.pointScale;
    u.uOpacity.value = 0.96 * this._opacityScale;
    u.uPixelRatio.value = this.renderer ? this.renderer.getPixelRatio() : 1;
    u.uDeconstruct.value = this.deconstruct;
    u.uDayMode.value = this._dayMode ? 1 : 0;
    u.uWeatherMode.value = p.mode;
    u.uWindDrive.value = p.windDrive;
    u.uHumidity.value = p.humidity;
    u.uAccent.value.setRGB(p.accent[0], p.accent[1], p.accent[2]);
    u.uMouse.value.copy(this._mouse);
    u.uMouseStrength.value = this.mouseStrength;
    u.uExit.value = this._exit.active ? this._exitEase(this._exit.progress) : 0;
  }

  /* Public city controls for both the gesture adapter and HUD sliders. */
  setUrbanEdit(patch) {
    if (this.mode !== 'urban' || !patch) return false;
    const st = this.urban;
    if (Number.isFinite(Number(patch.height))) {
      st.heightTarget = clamp(Number(patch.height), 0.60, 1.68);
    }
    if (Number.isFinite(Number(patch.range))) {
      st.rangeTarget = clamp(Number(patch.range), 0, 1);
    }
    if (Number.isFinite(Number(patch.deconstruct))) {
      const amount = clamp(Number(patch.deconstruct), 0, 1);
      this._deconstructTarget = amount;
      this._longActive = amount > 0.01;
      if (this.reduced) this.deconstruct = amount;
    }
    if (typeof patch.operation === 'string') {
      st.operation = patch.operation;
      st.operationAt = this.time;
    }
    if (this.reduced) {
      st.height = st.heightTarget;
      st.range = st.rangeTarget;
    }
    this._requestRender();
    return true;
  }

  /* Continuous gesture-slot deltas. The caller supplies elapsed seconds;
     there is no per-frame city rebuild and no new recognition loop. */
  nudgeUrban(op, amount) {
    if (this.mode !== 'urban') return false;
    const a = Number(amount);
    if (!Number.isFinite(a) || Math.abs(a) < 0.00001) return false;
    const st = this.urban;
    if (op === 'raise') st.heightTarget = clamp(st.heightTarget + a, 0.60, 1.68);
    else if (op === 'lower') st.heightTarget = clamp(st.heightTarget - a, 0.60, 1.68);
    else if (op === 'expand') st.rangeTarget = clamp(st.rangeTarget + a, 0, 1);
    else if (op === 'contract') st.rangeTarget = clamp(st.rangeTarget - a, 0, 1);
    else return false;
    st.operation = op;
    st.operationAt = this.time;
    if (this.reduced) {
      st.height = st.heightTarget;
      st.range = st.rangeTarget;
    }
    this._requestRender();
    return true;
  }

  /* City gestures share the V8.3.10 tracker output, never the terrain camera
     or the old single-hand orbit path. Rotation deltas become architecture
     height edits (up = taller), pinch deltas become urban span/density edits,
     open/fist keep their deconstruct/reassemble meaning inside city state. */
  _interactUrban(action, payload) {
    const p = payload || {};
    if (action === 'gesture') {
      return this._setGestureBudget(p.active !== false);
    }
    if (action === 'rotate') {
      const dy = Number(p.dy) || 0;
      if (Math.abs(dy) < 0.0002) return false;
      return this.nudgeUrban(dy < 0 ? 'raise' : 'lower', Math.min(0.10, Math.abs(dy) * 1.15));
    }
    if (action === 'zoom') {
      const delta = clamp(Number(p.delta) || 0, -0.4, 0.4);
      if (Math.abs(delta) < 0.0002) return false;
      return this.nudgeUrban(delta > 0 ? 'expand' : 'contract', Math.min(0.16, Math.abs(delta) * 0.46));
    }
    if (action === 'scatter') {
      const amount = Number.isFinite(Number(p.amount)) ? clamp(Number(p.amount), 0, 1) : 1;
      this._deconstructTarget = amount;
      this._longActive = amount > 0.01;
      if (amount <= 0.01) this._gatherUntil = this.time + 1.15;
      if (this.reduced) this.deconstruct = amount;
      this.urban.operation = amount > 0.01 ? 'dissolve' : 'gather';
      this.urban.operationAt = this.time;
      this._lastInteract = this.time;
      this._requestRender();
      return true;
    }
    if (action === 'gather') {
      this._longActive = false;
      this._deconstructTarget = 0;
      if (this.reduced) this.deconstruct = 0;
      this._gatherUntil = this.time + 1.15;
      this.urban.operation = 'gather';
      this.urban.operationAt = this.time;
      this._lastInteract = this.time;
      this._requestRender();
      return true;
    }
    /* At the widest/narrowest spacing the unchanged V8.3.10 tracker emits a
       one-shot scene command. Inside URBAN those gestures keep editing the
       city span instead of switching or rebuilding a scene. */
    if (action === 'sceneNext' || action === 'scenePrev') {
      return this.nudgeUrban(
        action === 'sceneNext' ? 'expand' : 'contract',
        action === 'sceneNext' ? 0.10 : 0.08
      );
    }
    /* Large two-hand sweeps normally request a scene move in EARTH/TERRAIN.
       URBAN has one protected field, so orbit/disturb fall through as no-ops. */
    return false;
  }

  resetUrbanEdit() {
    if (this.mode !== 'urban') return false;
    this.urban.heightTarget = 1;
    this.urban.rangeTarget = 0.5;
    this._deconstructTarget = 0;
    this._longActive = false;
    this.urban.operation = 'idle';
    this.urban.operationAt = this.time;
    this._gatherUntil = 0;
    if (this.reduced) {
      this.urban.height = 1;
      this.urban.range = 0.5;
      this.deconstruct = 0;
    }
    this._requestRender();
    return true;
  }

  urbanSnapshot() {
    if (this.mode !== 'urban') return null;
    const st = this.urban;
    return {
      height: st.heightTarget,
      range: st.rangeTarget,
      heightNow: st.height,
      rangeNow: st.range,
      deconstruct: this.deconstruct,
      deconstructTarget: this._deconstructTarget || 0,
      operation: st.operation,
      operationAge: Math.max(0, this.time - st.operationAt),
      span: 0.82 + 0.36 * st.rangeTarget,
      density: (0.28 + 0.64 * st.rangeTarget) / 0.60,
      weather: st.weather
    };
  }

  /* ---------------------------------------------------------------- public */

  /* V8.0bc — FROM EARTH TO HERE. The intro only overrides the vertex position,
     point size, alpha and colour while uEarthProgress < 1; at exactly 1 the
     shader takes the untouched V4.9d.3 path and the camera rig equals the
     accepted terrain framing, so the final terrain is pixel-identical. */
  startEarthIntro(city) {
    if (this._disposed || this.mode !== 'terrain' || !this._initialized || !this.uniforms) return false;
    /* V8.2.1: allow replay from the cover's direct EARTH shot (as well as
       from TERRAIN). The intro still owns the camera and earth uniforms. */
    if (this._earth.active && this._earth.mode !== 'direct') return false;
    if (this._spatial.transitioning || this._spatial.scene !== SCENES.TERRAIN) {
      this._spatial.go(SCENES.TERRAIN, { instant: true });
    }
    const u = this.uniforms;
    if (!u.uEarthProgress || !u.uEarthYaw || !u.uEarthTilt || !u.uEarthRadius) return false;
    const o = earthOrientationFor(city || this._terrainCity || this.options.city, TERRAIN_CAMERA_YAW);
    this._earth.active = true;
    this._earth.mode = 'intro';
    this._earth.progress = 0;
    this._earth.yaw = o.yaw;
    this._earth.tilt = o.tilt;
    /* The earth shot owns the camera while active. Reset the interactive
       orbit so the rig at progress 1 and the stable terrain camera are the
       same view (yaw -0.40, pitch 0.74, zoom 1). */
    this.yaw = TERRAIN_CAMERA_YAW;
    this.pitch = TERRAIN_CAMERA_PITCH;
    this.zoomFactor = this._terrainHomeZoom;
    this._intro = 1;
    this._sceneCams.TERRAIN = { yaw: TERRAIN_CAMERA_YAW, pitch: TERRAIN_CAMERA_PITCH, zoom: this._terrainHomeZoom };
    /* A replay may follow user interaction: start from a clean sculpture. */
    this._longActive = false;
    this._down = false;
    this._dragging = false;
    this._deconstructTarget = 0;
    this.deconstruct = 0;
    this.mouseStrength = 0;
    this._pointerTarget = 0;
    if (this._longTimer) {
      clearTimeout(this._longTimer);
      this._longTimer = 0;
    }
    this._setMode('FLOW');
    u.uEarthProgress.value = 0;
    u.uEarthYaw.value = o.yaw;
    u.uEarthTilt.value = o.tilt;
    u.uEarthRadius.value = EARTH_RADIUS;
    u.uEarthMode.value = 0;
    u.uStage.value = 0;
    this._requestRender();
    return true;
  }

  setEarthIntro(progress) {
    if (!this._earth.active || this._disposed || !this.uniforms) return false;
    const p = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
    this._earth.progress = p;
    this.uniforms.uEarthProgress.value = p;
    this.uniforms.uEarthYaw.value = this._earth.yaw + p * 0.62;
    this._requestRender();
    return true;
  }

  endEarthIntro() {
    if (!this._earth || !this._earth.active) return false;
    this._earth.active = false;
    this._earth.mode = null;
    this._earth.progress = 1;
    if (this.uniforms) {
      this.uniforms.uEarthProgress.value = 1;
      this.uniforms.uEarthYaw.value = this._earth.yaw;
      this.uniforms.uEarthTilt.value = this._earth.tilt;
      this.uniforms.uEarthMode.value = 0;
      this.uniforms.uStage.value = 2;
    }
    this.yaw = TERRAIN_CAMERA_YAW;
    this.pitch = TERRAIN_CAMERA_PITCH;
    this.zoomFactor = this._terrainHomeZoom;
    this._sceneCams.TERRAIN = { yaw: TERRAIN_CAMERA_YAW, pitch: TERRAIN_CAMERA_PITCH, zoom: this._terrainHomeZoom };
    this._lastInteract = this.time;
    this._requestRender();
    return true;
  }

  get earthIntro() {
    return {
      active: this._earth.active,
      mode: this._earth.mode,
      progress: this._earth.progress
    };
  }

  /* V8.0bc — unified scene command entry. Accepts scene names or command
     aliases: 'earth' / 'returnEarth' / 'terrain' / 'enterTerrain'. */
  goToScene(command, opts = {}) {
    if (this._disposed || this.mode !== 'terrain' || !this._initialized || !this.uniforms) return false;
    if (this._earth.mode === 'intro' && this._earth.active) return false;
    const next = normalizeScene(command);
    if (!next || (next === SCENES.REGION && !this.hasRegion)) return false;
    if (next && (this._spatial.transitioning || next !== this._spatial.scene)) {
      if (!this._spatial.transitioning) {
        const cur = this._spatial.scene;
        this._sceneCams[cur] = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoomFactor };
      }
      const cam = this._sceneCams[next];
      if (cam) {
        this.yaw = cam.yaw;
        this.pitch = cam.pitch;
        this.zoomFactor = cam.zoom;
      }
      if (next === SCENES.EARTH && !this._earth.directReady) {
        const o = earthOrientationFor(this._terrainCity || this.options.city, TERRAIN_CAMERA_YAW);
        this._earth.yaw = o.yaw;
        this._earth.tilt = o.tilt;
        this._earth.directReady = true;
      }
    }
    const accepted = this._spatial.go(command, opts);
    if (!accepted) return false;
    this._lastInteract = this.time;
    this._requestRender();
    return true;
  }

  command(name, payload) {
    const cmd = String(name || '');
    if (cmd === 'voice') {
      /* Reserved unified voice command bridge: accepts a transcript-level
         command object, never opens a microphone or any audio device. */
      const inner = payload && (payload.command || payload.action || payload.name);
      if (!inner || String(inner) === 'voice') return false;
      return this.command(String(inner), payload.payload || payload);
    }
    if (cmd === 'toggleScene') {
      const order = this.sceneOrder;
      const idx = order.indexOf(this._spatial.scene);
      return this.goToScene(order[(idx + 1) % order.length], payload);
    }
    if (cmd === 'region' || cmd === 'enterRegion' || cmd === 'enterTerrain' || cmd === 'returnEarth' || cmd === 'earth' || cmd === 'terrain') {
      return this.goToScene(cmd, payload);
    }
    if (cmd === 'nextScene' || cmd === 'advanceScene') {
      return this._stepScene(1, payload);
    }
    if (cmd === 'prevScene' || cmd === 'backScene') {
      return this._stepScene(-1, payload);
    }
    if (cmd === 'cancelSceneTransition') return this.cancelSceneTransition();
    if (cmd === 'skipSceneTransition') return this.skipSceneTransition();
    if (cmd === 'scene') return this.goToScene(payload && payload.scene ? payload.scene : payload, payload);
    return this.interact(cmd, payload);
  }

  cancelSceneTransition() {
    if (this._disposed || this._earth.mode === 'intro') return false;
    const ok = this._spatial.cancel();
    if (ok) this._requestRender();
    return ok;
  }

  get hasRegion() {
    return this.mode === 'terrain' && this._region?.kind === 'natural-earth-boundary';
  }

  get sceneOrder() {
    return this.hasRegion ? [SCENES.EARTH, SCENES.REGION, SCENES.TERRAIN] : [SCENES.EARTH, SCENES.TERRAIN];
  }

  _stepScene(direction, payload) {
    const order = this.sceneOrder;
    const from = this._spatial.transitioning ? this._spatial.target : this._spatial.scene;
    const next = order[order.indexOf(from) + direction];
    return !!next && this.goToScene(next, payload);
  }

  skipSceneTransition() {
    if (this._disposed || this._earth.mode === 'intro') return false;
    const ok = this._spatial.skip();
    if (ok) this._requestRender();
    return ok;
  }

  get sceneName() { return this._spatial.scene; }
  get sceneState() {
    return {
      version: SPATIAL_VERSION,
      ...this._spatial.state,
      camera: {
        yaw: this.yaw,
        pitch: this.pitch,
        zoom: this.zoomFactor
      }
    };
  }

  _sceneBusy() {
    return (this._earth.active && this._earth.mode === 'intro') || this._spatial.transitioning;
  }

  _sceneForPitch() {
    if (this._earth.mode === 'intro') return 'TERRAIN';
    if (this._earth.mode === 'direct' || this._spatial.scene === SCENES.EARTH) {
      return this._spatial.scene === SCENES.REGION ? SCENES.REGION : SCENES.EARTH;
    }
    return this._spatial.scene === SCENES.REGION ? SCENES.REGION : SCENES.TERRAIN;
  }

  _onSpatialChange(state) {
    if (!this.uniforms) return;
    if (state.target === SCENES.EARTH && !this._earth.directReady) {
      const o = earthOrientationFor(this._terrainCity || this.options.city, TERRAIN_CAMERA_YAW);
      this._earth.yaw = o.yaw;
      this._earth.tilt = o.tilt;
      this._earth.directReady = true;
    }
    if (this._spatial.transitioning) {
      this._earth.active = true;
      this._earth.mode = 'direct';
      this._deconstructTarget = 0;
      if (this.reduced) this.deconstruct = 0;
    } else if (state.target === SCENES.EARTH || state.target === SCENES.REGION) {
      this._earth.active = true;
      this._earth.mode = 'direct';
    } else if (this._earth.mode === 'direct') {
      this._earth.active = false;
      this._earth.mode = null;
    }
    this._applySceneUniforms();
    if (typeof this.options.onSceneChange === 'function') {
      try { this.options.onSceneChange(state); } catch (err) { /* page callback */ }
    }
  }

  _applySceneUniforms() {
    if (!this.uniforms || !this.uniforms.uEarthMode) return;
    const u = this.uniforms;
    const direct = this._earth.mode === 'direct';
    if (!direct) {
      if (this._earth.mode !== 'intro') {
        u.uEarthProgress.value = 1;
        u.uEarthMode.value = 0;
        u.uStage.value = 2;
      }
      return;
    }
    u.uEarthMode.value = this.hasRegion ? 2 : 1;
    const p = clamp(this._spatial.progress, 0, 1);
    u.uEarthProgress.value = this.hasRegion ? Math.min(1, p * 2) : p;
    u.uStage.value = this.hasRegion ? p * 2 : p;
    u.uEarthYaw.value = this._earth.yaw;
    u.uEarthTilt.value = this._earth.tilt;
    u.uEarthRadius.value = EARTH_RADIUS;
  }

  setWeather(env) {
    if (this._disposed) return;
    if (!this._initialized) this._pendingWeather = env;
    /* Christmas owns its palette, sky and aurora. Weather must never fall
       through to the field pipeline: its uniforms (uRadius …) do not exist
       on the Christmas material, and the thrown TypeError used to tear the
       whole engine down right after the switch, leaving a blank canvas. */
  if (this.mode === 'christmas') return;
  /* PAVILION / timber is a drawing with its own uniform set (uColorRoof …),
     not the shared field material: the generic fallback below has no uRadius.
     Weather never drove the pavilion palette, so skip it like Christmas. */
  if (this.mode === 'pavilion') return;
  if (this.mode === 'mobius') {
      this.mobius.weather = mobiusWeatherProfile(env || null);
      if (this.uniforms) {
        const p = this.mobius.weather;
        this.uniforms.uWeatherMode.value = p.mode;
        this.uniforms.uWindDrive.value = p.windDrive;
        this.uniforms.uHumidity.value = p.humidity;
        this.uniforms.uAccent.value.setRGB(p.accent[0], p.accent[1], p.accent[2]);
      }
      this._requestRender();
      return;
    }
    if (this.mode === 'urban') {
      this.urban.weather = urbanWeatherProfile(env || null);
      if (this.uniforms) {
        const p = this.urban.weather;
        this.uniforms.uWeatherMode.value = p.mode;
        this.uniforms.uWindDrive.value = p.windDrive;
        this.uniforms.uHumidity.value = p.humidity;
        this.uniforms.uAccent.value.setRGB(p.accent[0], p.accent[1], p.accent[2]);
      }
      this._requestRender();
      return;
    }
    if (this.mode === 'terrain') {
      const target = buildTerrainState(env);
      this.targetState = target;
      if (!this.currentState || this.reduced) {
        this.currentState = target;
      }
      this._applyTerrainUniforms(this.currentState.terrain, this.currentState.weather && this.currentState.weather.wx);
      this.options.onWeather && this.options.onWeather(target);
      this._requestRender();
      return;
    }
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

  /* V8.3.6 — day/light cover tuning. No new geometry, camera or shader: only
     the existing material blend mode and the existing colour uniforms. */
  setDayMode(on) {
    const next = this.mode === 'christmas' ? false : !!on;
    const changed = this._dayMode !== next;
    this._dayMode = next;
    if (this.uniforms && this.uniforms.uDayMode) {
      this.uniforms.uDayMode.value = next ? 1 : 0;
    }
    this._applyAuroraUniforms();
    if (changed && this.material && this.THREE) {
      const blending = next ? this.THREE.NormalBlending : this.THREE.AdditiveBlending;
      if (this.material.blending !== blending) {
        this.material.blending = blending;
        this.material.needsUpdate = true;
      }
    }
    this._applyDayPalette();
    if (changed) this._requestRender();
  }

  _applyDayPalette() {
    if (this.mode === 'pavilion' && this.uniforms) {
      /* The pavilion is a drawing first: night uses cold luminous minerals on
         graphite, day switches to dense ink colours for the paper surface.
         The same uniforms and point sprites are reused; no second material. */
      const set = (name, r, g, b) => {
        const u = this.uniforms[name];
        if (u && u.value && typeof u.value.setRGB === 'function') u.value.setRGB(r, g, b);
      };
      if (this._isTimber()) {
        /* Timber study: cold crisp roof, warm joinery and a cooler structural
           frame. Day uses deep inks on paper; night is drawn on graphite. */
        const p = TIMBER_LOOK.palette[this._dayMode ? 'day' : 'night'];
        set('uColorAccent', ...p.accent);
        set('uColorRoof', ...p.roof);
        set('uColorFrame', ...p.frame);
        set('uColorWall', ...p.wall);
        set('uColorBase', ...p.base);
        set('uColorCore', ...p.core);
        set('uColorStair', ...p.stair);
        set('uColorSite', ...p.site);
        return;
      }
      if (this._dayMode) {
        set('uColorAccent', 0.27, 0.46, 0.06);
        set('uColorRoof', 0.10, 0.22, 0.38);
        set('uColorFrame', 0.12, 0.27, 0.43);
        set('uColorWall', 0.21, 0.31, 0.41);
        set('uColorBase', 0.08, 0.14, 0.21);
        set('uColorCore', 0.47, 0.31, 0.11);
        set('uColorStair', 0.07, 0.35, 0.44);
        set('uColorSite', 0.42, 0.47, 0.52);
      } else {
        set('uColorAccent', 0.64, 1.00, 0.23);
        set('uColorRoof', 0.63, 0.78, 0.98);
        set('uColorFrame', 0.37, 0.52, 0.69);
        set('uColorWall', 0.49, 0.61, 0.72);
        set('uColorBase', 0.23, 0.34, 0.45);
        set('uColorCore', 0.82, 0.70, 0.53);
        set('uColorStair', 0.36, 0.74, 0.82);
        set('uColorSite', 0.25, 0.36, 0.44);
      }
      return;
    }
    if (this.mode === 'urban' || this.mode === 'mobius' || this.mode === 'christmas') return;
    if (!this._dayMode || !this.uniforms) return;
    const set = (name, r, g, b) => {
      const u = this.uniforms[name];
      if (u && u.value && typeof u.value.setRGB === 'function') u.value.setRGB(r, g, b);
    };
    const scene = this._spatial
      ? (this._spatial.transitioning ? this._spatial.target : this._spatial.scene)
      : null;
    if (this.mode === 'terrain' && scene === 'TERRAIN') {
      /* TERRAIN keeps its contour model: deep blue ridges + steel-blue lines. */
      set('uColorCore', 0.094, 0.247, 0.737);   /* #183FBC */
      set('uColorEdge', 0.235, 0.384, 0.616);   /* #3C629D */
      set('uColorAccent', 0.094, 0.247, 0.737);
      set('uColorMist', 0.235, 0.384, 0.616);
    } else if (this.mode === 'terrain') {
      /* EARTH: graphite body, cold-blue weather streams. */
      set('uColorCore', 0.125, 0.165, 0.208);   /* #202A35 */
      set('uColorEdge', 0.141, 0.349, 0.769);   /* #2459C4 */
      set('uColorAccent', 0.141, 0.349, 0.769);
      set('uColorMist', 0.141, 0.349, 0.769);
    } else {
      /* Atmosphere forms (HELIX / LIQUID) keep graphite bodies and blue accents. */
      set('uColorCore', 0.125, 0.165, 0.208);
      set('uColorEdge', 0.141, 0.349, 0.769);
      set('uColorAccent', 0.094, 0.247, 0.737);  /* #183FBC */
      set('uColorWarm', 0.141, 0.349, 0.769);
    }
    /* Normal alpha blending on paper needs a slightly denser particle body;
       this only raises opacity in day mode and never touches night mode. */
    const opacity = this.uniforms.uOpacity;
    if (opacity && typeof opacity.value === 'number') {
      opacity.value = Math.min(1, Math.max(opacity.value, 0.9));
    }
  }

  setPreset(name) {
    const env = presetWeather(name);
    this.setWeather(env);
    return env;
  }

  setCount(count) {
    /* V8810 budget: 24k–80k keeps morph/update costs bounded on laptops. */
    const n = clamp(Math.round(count || 0), 24000, 80000);
    if (this.data && this.data.count === n) return;
    this._rebuild(n);
  }

  /* V4.9d.1 · city-driven artistic terrain variant. It only changes the
     deterministic artistic parameters (rotation / shift / relief / contour
     count) of the terrain field, never the weather. */
  setCity(city) {
    if (this._disposed) return false;
    const next = terrainVariantFor(city);
    const nextRegion = regionForCity(city || null);
    const regionChanged = nextRegion?.key !== this._region?.key;
    this._region = nextRegion;
    if (!this.hasRegion && (this._spatial.scene === SCENES.REGION || this._spatial.target === SCENES.REGION)) {
      this.goToScene(SCENES.TERRAIN, { instant: true });
    }
    this._terrainCity = city || null;
    const o = earthOrientationFor(city || null, TERRAIN_CAMERA_YAW);
    this._earth.yaw = o.yaw;
    this._earth.tilt = o.tilt;
    this._earth.directReady = true;
    if (this._earth.mode === 'direct') this._applySceneUniforms();
    if (next.key === this.terrainVariant.key && !regionChanged) return true;
    this.terrainVariant = next;
    if (this.mode === 'terrain' && this._initialized && this.data) {
      this._rebuild(this.data.count);
    }
    return true;
  }

  holdStart() {
    if (this._disposed || this._sceneBusy()) return;
    this._longActive = true;
    if (this.mode === 'christmas') {
      if (this._christmasFocus) this._setPointerFromNdc(0, 0);
      this.christmas.polarity = -1;
      this._pointerTarget = 1;
      if (this.reduced) {
        this.mouseStrength = 1;
        if (this._mouse) this._mouse.copy(this._mouseTargetVec);
      }
      this._lastInteract = this.time;
      this._lastMove = this.time;
      this._setMode('REPEL');
      this._requestRender();
      return;
    }
    this._deconstructTarget = 1;
    if (this.reduced) this.deconstruct = 1;
    if (this.mode === 'urban') {
      this.urban.operation = 'dissolve';
      this.urban.operationAt = this.time;
    }
    this._lastInteract = this.time;
    this._setMode('DISSOLVE');
    this._requestRender();
  }

  holdEnd() {
    if (this._disposed) return;
    this._longActive = false;
    if (this.mode === 'christmas') {
      this.christmas.polarity = 1;
      this._pointerTarget = 0;
      this._setMode('FLOW');
      this._requestRender();
      return;
    }
    this._deconstructTarget = 0;
    if (this.reduced) this.deconstruct = 0;
    this._gatherUntil = this.time + 1.15;
    if (this.mode === 'urban') {
      this.urban.operation = 'gather';
      this.urban.operationAt = this.time;
    }
    this._setMode('GATHER');
    this._requestRender();
  }

  /* V1.2 — unified decomposition API. Display only; nothing here changes the
     project geometry, named construction parts or DAE/JSON export paths. */
  _decomposeProfile(scene) {
    if (this.mode === 'pavilion') return 'pavilion';
    if (this.mode === 'urban') return 'urban';
    if (this.mode !== 'terrain') return 'none';
    const s = scene || (this._spatial && (this._spatial.transitioning ? this._spatial.target : this._spatial.scene));
    return s === SCENES.EARTH ? 'earth' : s === SCENES.REGION ? 'region' : 'terrain';
  }

  _decomposeLimit(profile) {
    return { pavilion: 6, terrain: 4, urban: 7, earth: 4, region: 4 }[profile] || 0;
  }

  _decomposeLabels(profile) {
    if (profile === 'pavilion') return (this.pavilionModel || pavilionModelFor('procedural')).parts.map((p) => p.label);
    if (profile === 'terrain') return ['等高线', '气象流', '低地体素', '高地层'];
    if (profile === 'earth') return ['海洋底网', '陆地轮廓', '海岸亮线', '气象流线'];
    if (profile === 'region') return ['城市光晕', '腹地网格', '行政边界', '城市标点'];
    if (profile === 'urban') return ['基底线', '山体', '水系', '建筑体量', '路网', '桥梁', '原生岛'];
    return [];
  }

  decomposeInfo() {
    const d = this.decompose;
    const profile = this._decomposeProfile();
    return {
      profile,
      label: { pavilion: 'PAVILION', terrain: 'TERRAIN', urban: 'URBAN', earth: 'EARTH', region: 'REGION', none: '' }[profile] || '',
      labels: this._decomposeLabels(profile),
      limit: this._decomposeLimit(profile),
      amount: d.target,
      progress: d.value,
      focus: d.focus,
      isolate: d.isolate
    };
  }

  _emitDecompose(force) {
    const info = this.decomposeInfo();
    const key = [info.profile, info.amount.toFixed(3), info.focus, info.isolate ? 1 : 0].join('|');
    if (!force && key === this.decompose.lastEmit) return;
    this.decompose.lastEmit = key;
    this.options.onDecompose && this.options.onDecompose(info);
  }

  setDecompose(patch) {
    if (this._disposed) return false;
    const p = patch || {};
    const profile = this._decomposeProfile();
    const limit = this._decomposeLimit(profile);
    if (!limit) return false;
    const d = this.decompose;
    if (p.profile && p.profile !== d.profile) {
      d.focus = -1;
      d.isolate = false;
    }
    let amount = d.target;
    const raw = p.amount != null ? p.amount : (p.value != null ? p.value : p.explode);
    if (raw != null && Number.isFinite(Number(raw))) amount = clamp(Number(raw), 0, 1);
    if (p.delta != null && Number.isFinite(Number(p.delta))) amount = clamp(amount + Number(p.delta) * 0.92, 0, 1);
    if (amount !== d.target) {
      d.target = amount;
      if (this.reduced) d.value = amount;
    }
    if (p.focus !== undefined || p.part !== undefined) {
      const rawFocus = p.focus !== undefined ? p.focus : p.part;
      const n = rawFocus == null || rawFocus === '' ? -1 : Math.round(Number(rawFocus));
      d.focus = Number.isFinite(n) && n >= 0 && n < limit ? n : -1;
      if (d.focus < 0) d.isolate = false;
      if (d.focus >= 0 && p.autoExplode !== false && d.target < 0.52) {
        d.target = 0.66;
        if (this.reduced) d.value = d.target;
      }
    }
    if (p.isolate !== undefined) d.isolate = d.focus >= 0 && p.isolate !== false;
    d.profile = profile;
    this._requestRender();
    this._emitDecompose();
    return true;
  }

  explodeBy(delta) {
    return this.setDecompose({ delta: Number(delta) || 0 });
  }

  clearDecomposeSelection() {
    return this.setDecompose({ focus: -1, isolate: false });
  }

  /* Screen-space nearest sample pick. The point cloud is already the model,
     so no hidden proxy mesh or second picking scene is needed. */
  pickPartAt(clientX, clientY, threshold) {
    if (this._disposed || this.mode !== 'pavilion' || !this.data || !this.camera || !this.geometry) return -1;
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return -1;
    const px = Number(clientX) - r.left;
    const py = Number(clientY) - r.top;
    const limit = Number(threshold) > 0 ? Number(threshold) : 30;
    const maxCount = Math.min(this.data.count, this.geometry.drawRange ? this.geometry.drawRange.count : this.data.count);
    const d = this.data;
    const e = this.decompose.value;
    const vec = this._pickVec || (this._pickVec = new this.THREE.Vector3());
    let best = -1;
    let bestD2 = limit * limit;
    for (let i = 0; i < maxCount; i += 1) {
      const part = Math.round(d.aPart[i]);
      if (part >= 6) continue;
      const j = i * 3;
      vec.set(
        d.position[j] + d.aExplode[j] * e,
        d.position[j + 1] + d.aExplode[j + 1] * e,
        d.position[j + 2] + d.aExplode[j + 2] * e
      ).project(this.camera);
      if (vec.z < -1 || vec.z > 1) continue;
      const dx = (vec.x * 0.5 + 0.5) * r.width - px;
      const dy = (-vec.y * 0.5 + 0.5) * r.height - py;
      const dist2 = dx * dx + dy * dy;
      if (dist2 < bestD2) {
        bestD2 = dist2;
        best = part;
      }
    }
    return best;
  }

  selectPartAt(clientX, clientY, threshold) {
    const part = this.pickPartAt(clientX, clientY, threshold);
    if (part >= 0) this.setDecompose({ focus: part });
    else if (this.decompose.focus >= 0) this.clearDecomposeSelection();
    return part;
  }

  _handleDecomposeAction(action, payload) {
    const p = payload || {};
    switch (action) {
      case 'explode': case 'decompose': {
        if (p.amount != null || p.value != null || p.explode != null || p.delta != null) return this.setDecompose(p);
        const d = this.decompose;
        return this.setDecompose({ amount: d.target > 0.5 ? 0 : 1, focus: d.target > 0.5 ? d.focus : -1 });
      }
      case 'decomposeGap': case 'explodeGap':
        return this.setDecompose({ delta: Number(p.delta) || 0 });
      case 'focusPart': case 'selectPart': {
        const part = p.part != null ? p.part : p.focus;
        return this.setDecompose({ focus: part, isolate: p.isolate });
      }
      case 'isolatePart': return this.setDecompose({ isolate: p.isolate !== false });
      case 'clearParts': return this.setDecompose({ focus: -1, isolate: false });
      case 'resetDecompose': return this.setDecompose({ amount: 0, focus: -1, isolate: false });
      default: return null;
    }
  }

  /* V4.9d · unified interaction surface, reserved for the next-round
     MediaPipe gesture layer. No camera is opened in this round.
       rotate  { dx, dy }            radians
       zoom    { delta }             -2..2 (positive = closer)
       disturb { x, y, strength }    x/y normalised 0..1 screen coords
       scatter { amount }            0..1 (long-press deconstruction)
       gather  {}                    release / smooth re-gather
       gesture { active }            true while a gesture layer owns input;
                                     lets the quality governor trim the
                                     drawn particle count further when the
                                     measured frame time is slow
     Returns true when the action was recognised. */
  interact(action, payload) {
    if (this._disposed) return false;
    const named = String(action || '');
    if (this.mode === 'christmas') {
      const christmas = this._interactChristmas(named, payload);
      if (christmas !== null) return christmas;
    }
    if (action === 'modelNext' || action === 'modelPrev') {
      const step = this.options && this.options.onModelStep;
      if (typeof step !== 'function') return false;
      const dir = action === 'modelNext' ? 1 : -1;
      const result = step(dir, payload || {});
      return result !== false;
    }
    const decomp = this._handleDecomposeAction(named, payload);
    if (decomp !== null) return decomp;
    /* In PAVILION FIELD the existing open-palm / fist vocabulary speaks the
       same language as the parts slider. Open palm enters decomposition
       continuously; fist or release gathers smoothly back to 0%. EXPLODE mode
       is a separate, explicitly enabled two-hand channel in the tracker. */
    if (this.mode === 'pavilion' && (named === 'scatter' || named === 'gather')) {
      const p = payload || {};
      return this.setDecompose({ amount: named === 'gather' ? 0 : clamp(Number(p.amount) || 0, 0, 1) });
    }
    if (this.mode === 'urban') return this._interactUrban(named, payload);
    if (action === 'sceneNext' || action === 'scenePrev') {
      return this._stepScene(action === 'sceneNext' ? 1 : -1, payload);
    }
    if (action !== 'gesture' && this._sceneBusy()) return false;
    const p = payload || {};
    switch (String(action || '')) {
      case 'rotate': {
        const dx = Number(p.dx) || 0;
        const dy = Number(p.dy) || 0;
        this.yaw -= dx;
        this.pitch = clamp(this.pitch + dy, this._pitchMin(), this._pitchMax());
        this._lastInteract = this.time;
        this._setMode('ORBIT');
        this._requestRender();
        return true;
      }
      case 'zoom': {
        const delta = clamp(Number(p.delta) || 0, -2, 2);
        if (!delta) return false;
        this.zoomFactor = clamp(
          this.zoomFactor * Math.pow(1.18, delta),
          TERRAIN_ZOOM_MIN,
          TERRAIN_ZOOM_MAX
        );
        this._requestRender();
        return true;
      }
      case 'disturb': {
        if (Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
          const nx = clamp(Number(p.x), 0, 1) * 2 - 1;
          const ny = 1 - clamp(Number(p.y), 0, 1) * 2;
          this._setPointerFromNdc(nx, ny);
        }
        const strength = Number.isFinite(Number(p.strength))
          ? clamp(Number(p.strength), 0, 1)
          : 1;
        this._pointerTarget = strength;
        this._lastMove = this.time;
        if (this.reduced) {
          this.mouseStrength = strength;
          if (this._mouse) this._mouse.copy(this._mouseTargetVec);
        }
        this._setMode('DISTURB');
        this._requestRender();
        return true;
      }
      case 'scatter': {
        const amount = Number.isFinite(Number(p.amount))
          ? clamp(Number(p.amount), 0, 1)
          : 1;
        if (amount > 0.01) {
          this._longActive = true;
          this._deconstructTarget = amount;
          if (this.reduced) this.deconstruct = amount;
          this._setMode('DISSOLVE');
        } else {
          this._longActive = false;
          this._deconstructTarget = 0;
          if (this.reduced) this.deconstruct = 0;
          this._gatherUntil = this.time + 1.15;
          this._setMode('GATHER');
        }
        this._lastInteract = this.time;
        this._requestRender();
        return true;
      }
      case 'gather': {
        this._longActive = false;
        this._deconstructTarget = 0;
        if (this.reduced) this.deconstruct = 0;
        this._gatherUntil = this.time + 1.15;
        this._lastInteract = this.time;
        this._setMode('GATHER');
        this._requestRender();
        return true;
      }
      case 'gesture': {
        return this._setGestureBudget(p.active !== false);
      }
      case 'sceneNext':
        return this._stepScene(1, p);
      case 'scenePrev':
        return this._stepScene(-1, p);
      default:
        return false;
    }
  }

  rotate(dx, dy) { return this.interact('rotate', { dx: dx, dy: dy }); }
  zoom(delta) { return this.interact('zoom', { delta: delta }); }
  disturb(x, y, strength) { return this.interact('disturb', { x: x, y: y, strength: strength }); }
  scatter(amount) { return this.interact('scatter', { amount: amount }); }
  gather() { return this.interact('gather'); }
  setGestureActive(active) { return this.interact('gesture', { active: active }); }

  _setGestureBudget(active) {
    const next = active !== false;
    if (next === this.gestureActive) {
      if (this.quality) this.quality.gesture = next;
      return true;
    }
    this.gestureActive = next;
    const q = this.quality;
    if (next) {
      if (q) {
        this._gestureQualitySnapshot = { dprScale: q.dprScale, activeFraction: q.activeFraction };
        q.gesture = true;
        q.ema = 16.7;
        q.elapsed = 0;
        q.acc = 0;
        q.slow = 0;
        q.fast = 0;
        q.changed = false;
      }
      this._nextGestureFrameAt = 0;
    } else {
      const snapshot = this._gestureQualitySnapshot;
      if (q) {
        q.gesture = false;
        q.ema = 16.7;
        q.elapsed = 0;
        q.acc = 0;
        q.slow = 0;
        q.fast = 0;
        let changed = false;
        if (snapshot) {
          changed = q.dprScale !== snapshot.dprScale || q.activeFraction !== snapshot.activeFraction;
          q.dprScale = snapshot.dprScale;
          q.activeFraction = snapshot.activeFraction;
        }
        q.changed = changed;
        if (changed) this._applyQuality();
      }
      this._gestureQualitySnapshot = null;
      this._nextGestureFrameAt = 0;
    }
    this._requestRender();
    return true;
  }

  _pitchMin() {
    if (this.mode === 'pavilion') return -0.08;
    if (this.mode === 'christmas') return -0.10;
    if (this.mode === 'urban') return URBAN_CAMERA.pitchMin;
    if (this.mode === 'mobius') return MOBIUS_CAMERA.pitchMin;
    if (this._sceneForPitch() === SCENES.EARTH) return -0.62;
    if (this._sceneForPitch() === SCENES.REGION) return -0.10;
    return this.mode === 'terrain' ? TERRAIN_PITCH_MIN : -0.32;
  }
  _pitchMax() {
    if (this.mode === 'pavilion') return 1.25;
    if (this.mode === 'christmas') return 0.92;
    if (this.mode === 'urban') return URBAN_CAMERA.pitchMax;
    if (this.mode === 'mobius') return MOBIUS_CAMERA.pitchMax;
    if (this._sceneForPitch() === SCENES.EARTH) return 0.88;
    if (this._sceneForPitch() === SCENES.REGION) return 1.05;
    return this.mode === 'terrain' ? TERRAIN_PITCH_MAX : 0.52;
  }

  pause() {
    this._enabled = false;
    this._stop();
  }

  /* V8.2.2 cinematic cover exit: push the existing camera along the current
     view direction while the existing particle system scatters and fades.
     Reuses this renderer/camera/geometry; creates nothing new to dispose. */
  startExitTransition(opts) {
    const o = opts || {};
    if (this._disposed || !this._initialized || !this.camera || !this.THREE) {
      return Promise.resolve({ ok: false, reason: 'NOT_READY' });
    }
    if (this._exit.active) return this._exit.promise;
    if (this.reduced) return Promise.resolve({ ok: false, reason: 'REDUCED' });
    if (typeof this.camera.position.clone !== 'function') {
      return Promise.resolve({ ok: false, reason: 'NO_CAMERA' });
    }
    // Public API and timers are milliseconds. The simulation integrates seconds.
    const durationMs = clamp(Number(o.durationMs) || 1500, 1200, 1800);
    const duration = durationMs / 1000;
    const center = new this.THREE.Vector3(0, this._viewCenterY, 0);
    const startPos = this.camera.position.clone();
    const dir = startPos.clone().sub(center);
    const startDist = dir.length();
    if (!Number.isFinite(startDist) || startDist < 0.001) {
      return Promise.resolve({ ok: false, reason: 'NO_CAMERA' });
    }
    dir.multiplyScalar(1 / startDist);
    const scene = this._spatial ? this._spatial.scene : SCENES.EARTH;
    const endRatio = scene === SCENES.EARTH ? 0.07 : 0.12;
    const ex = this._exit;
    ex.active = true;
    ex.progress = 0;
    ex.duration = duration;
    ex.center = center;
    ex.dir = dir;
    ex.startDist = startDist;
    ex.endDist = startDist * endRatio;
    ex.timer = 0;
    ex.promise = new Promise((resolve) => { ex.resolve = resolve; });
    if (this.uniforms && this.uniforms.uExit) this.uniforms.uExit.value = 0;
    if (!this._running && this._enabled) this._start();
    /* Safety net if RAF is suspended (hidden tab / lost context). */
    if (typeof setTimeout === 'function') {
      ex.timer = setTimeout(() => this._finishExit(false), durationMs + 600);
    }
    return ex.promise;
  }

  _exitEase(p) {
    const t = clamp(p, 0, 1);
    return t * t * (3 - 2 * t);
  }

  _finishExit(completed) {
    const ex = this._exit;
    if (!ex || !ex.active) return;
    ex.active = false;
    if (ex.timer && typeof clearTimeout === 'function') clearTimeout(ex.timer);
    ex.timer = 0;
    const resolve = ex.resolve;
    ex.resolve = null;
    if (resolve) resolve({ ok: !!completed, reason: completed ? 'DONE' : 'TIMEOUT' });
  }

  resume() {
    if (this._disposed || this._contextLost) return;
    this._enabled = true;
    if (!this.reduced) this._start();
    else this._requestRender();
  }

  get state() {
    return {
      ready: this._initialized,
      mode: this._mode,
      labMode: this.mode,
      time: this.time,
      count: this.data ? this.data.count : 0,
      active: this.geometry ? this.geometry.drawRange.count : 0,
      dpr: this.renderer ? this.renderer.getPixelRatio() : 0,
      zoom: this.zoomFactor,
      gesture: this.gestureActive,
      scene: this._spatial.scene,
      target: this._spatial.target,
      sceneTransitioning: this._spatial.transitioning,
    region: this._region ? {
      key: this._region.key,
      kind: this._region.kind,
      title: this._region.title,
      titleZh: this._region.titleZh,
      subtitle: this._region.subtitle,
      disclaimer: this._region.disclaimer,
      dataMeta: this._region.dataMeta || null
    } : null,
      variant: this.terrainVariant ? this.terrainVariant.key : null,
      quality: this.quality,
      weather: this.targetState ? this.targetState.weather : null
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._finishExit(false);
    this._finishTx(false);
    this._spatial.dispose();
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
    this._disposeChristmasBloom();
    this._disposeChristmasAurora();
    this._disposeChristmasGround();
    this._disposeChristmasSnow();
    this._disposeChristmasFrost();
    this._disposeChristmasProps();
    this._disposeChristmasWorld();
    this._disposeChristmasAudio();
    this._disposeChristmasSpriteAtlas();
    if (this.weatherLayer) {
      try { this.weatherLayer.dispose(); } catch (err) { /* best effort */ }
      this.weatherLayer = null;
    }
    if (this.geometry) this.geometry.dispose();
    if (this.material) this.material.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    }
    this.geometry = null;
    this.material = null;
    this.points = null;
    if (this.christmas) this.christmas.burstOrigin = null;
    this._christmasFallbackBase = null;
    this._christmasFallbackBursting = false;
    this._fitSource = this._fitSamples = null;
    this.data = null;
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
    /* XMAS is a five-tree gallery: christmas.html maps wheel to tree switching. */
    if (this.mode !== 'christmas') this._bind(c, 'wheel', (e) => {
      e.preventDefault();
      this.interact('zoom', { delta: clamp(-Math.sign(e.deltaY) * 0.5, -1, 1) });
    }, { passive: false });

    this._bind(c, 'webglcontextlost', (e) => {
      e.preventDefault();
      this._stop();
      this._contextLost = true;
      this._finishExit(false);
      this.options.onStatus && this.options.onStatus({ state: 'lost' });
    }, false);
    this._bind(c, 'webglcontextrestored', () => {
      this._contextLost = false;
      try {
        this._shaderNeedsFallback = false;
        this._resetChristmasRenderState('context-restored');
        this._resize();
        this._renderFrame(0);
        if (this._enabled && !this.reduced && !this._raf) this._start();
        this.options.onStatus && this.options.onStatus({ state: 'restored' });
      } catch (err) {
        this._shaderError = err && err.message ? err.message : String(err);
        if (this.mode === 'christmas') {
          try { this._installChristmasFallback(this._shaderError); this._resize(); this._renderFrame(0); } catch (fallbackErr) { this._stop(); }
        }
        this.options.onStatus && this.options.onStatus({ state: 'fallback', reason: this._shaderError });
      }
    });

    this._onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        this._suspendChristmasAudio();
        this._stop();
      } else if (this._enabled && !this.reduced) {
        this._start();
      }
    };
    this._bind(document, 'visibilitychange', this._onVisibility);
    this._bind(window, 'pageshow', (event) => {
      if (event.persisted && this._enabled && !document.hidden) this.resume();
    });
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
        if (next === this.reduced || this._contextLost) return;
        this.reduced = next;
        this._spatial.setReduced(next);
        if (this.mode === 'christmas') this._resetChristmasComfortLayers();
        if (next) {
          this._stop();
          this._finishExit(false);
          if (this.targetState) this.currentState = this.targetState;
          this._renderFrame(0);
        } else if (this._enabled) {
          this._start();
        }
        this.options.onStatus && this.options.onStatus({ state: next ? 'reduced' : 'motion' });
      };
      this._motionQuery.addEventListener('change', this._onMotionChange);
    }

    // The standalone page observes canvas and panels together in one rAF.
    if (this.options.stageInsets) return;
    if (typeof ResizeObserver !== 'undefined') {
      this._observer = new ResizeObserver(() => this._resize());
      this._observer.observe(this.stage);
      if (this.canvas !== this.stage) this._observer.observe(this.canvas);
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
    this._setPointerFromNdc(ndc.x, ndc.y);
    this._pointerTarget = 1;
    if (this.reduced) {
      this.mouseStrength = 1;
      this._mouse.copy(this._mouseTargetVec);
    }
    this._lastMove = this.time;
    if (this.mode === 'christmas') this.christmas.polarity = 1;
    this._setMode('DISTURB');
  }

  _setPointerFromNdc(nx, ny) {
    if (!this.camera) return;
    this._ndc.set(clamp(nx, -1, 1), clamp(ny, -1, 1));
    this._raycaster.setFromCamera(this._ndc, this.camera);
    if (this.mode === 'terrain' && this.sceneName === SCENES.EARTH && this._globe &&
        this._raycaster.ray.intersectSphere(this._globe, this._hit)) {
      this._mouseTargetVec.copy(this._hit);
      return;
    }
    this.camera.getWorldDirection(this._dir);
    const focus = this.mode === 'christmas' && this._christmasFocus ? this._christmasFocus : this._origin;
    this._plane.setFromNormalAndCoplanarPoint(this._dir, focus);
    if (this._raycaster.ray.intersectPlane(this._plane, this._hit)) {
      this._mouseTargetVec.copy(this._hit);
    }
  }

  _onDown(e) {
    if (this._disposed || this._sceneBusy()) return;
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
    if (this.mode === 'christmas') {
      const ndc = this._ndcFromEvent(e);
      this._setPointerFromNdc(ndc.x, ndc.y);
      if (this.reduced) this._mouse.copy(this._mouseTargetVec);
    }
    try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }

    if (this._longTimer) clearTimeout(this._longTimer);
    const holdMs = this.mode === 'christmas' ? 600 : 420;
    this._longTimer = setTimeout(() => {
      this._longTimer = 0;
      if (!this._down || this._dragging || this._disposed) return;
      if (this.mode === 'christmas') {
        const fired = !!(this._christmasDeconstruct && this._christmasDeconstruct.trigger());
        this._longActive = fired;
        this._requestRender();
        return;
      }
      this._longActive = true;
      this._deconstructTarget = 1;
      if (this.reduced) this.deconstruct = 1;
      if (this.mode === 'urban') {
        this.urban.operation = 'dissolve';
        this.urban.operationAt = this.time;
      }
      this._setMode('DISSOLVE');
      this._requestRender();
    }, holdMs);
  }

  _onMove(e) {
    if (this._disposed) return;
    if (this._down) {
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      if (Math.abs(dx) + Math.abs(dy) > 0.8) {
        if (!this._dragging && Math.abs(dx) + Math.abs(dy) > 5) {
          this._dragging = true;
          if (this.mode === 'christmas' && this._christmasDeconstruct) this._christmasDeconstruct.release();
          if (this._longTimer) {
            clearTimeout(this._longTimer);
            this._longTimer = 0;
          }
        }
        this._lastX = e.clientX;
        this._lastY = e.clientY;
        if (this._dragging) {
          this.yaw -= dx * 0.0048;
          this.pitch = clamp(this.pitch + dy * 0.0031, this._pitchMin(), this._pitchMax());
          this._lastInteract = this.time;
          this._setMode('ORBIT');
        }
      }
      return;
    }
    this._updatePointer(e);
    if (this.mode === 'christmas' && this._auroraNoel && this.canvas && this.canvas.style) {
      const hoverNow = (typeof performance !== 'undefined' ? performance.now() : 0);
      if (!this._noelHoverAt || hoverNow - this._noelHoverAt > 70) {
        this._noelHoverAt = hoverNow;
        const prop = this._pickChristmasProp(e.clientX, e.clientY);
        const hoveredGift = prop && prop.type === 'gift' ? prop.instanceId : -1;
        this.canvas.style.cursor = prop ? 'pointer' : '';
        if (typeof this._auroraNoel.hoverGift === 'function') {
          this._auroraNoel.hoverGift(hoveredGift);
        }
        if (this._noelHoveredGift === undefined) this._noelHoveredGift = -1;
        if (hoveredGift !== this._noelHoveredGift) {
          this._noelHoveredGift = hoveredGift;
          if (typeof this.options.onGiftHover === 'function') {
            try { this.options.onGiftHover(hoveredGift >= 0 ? { index: hoveredGift } : null); } catch (err) { /* optional callback */ }
          }
        }
      }
    }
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
    const wasDragging = this._dragging;
    const wasChristmas = this.mode === 'christmas';
    this._down = false;
    this._dragging = false;
    this._longActive = false;
    this._dragId = null;
    this._lastInteract = this.time;

    let clickBurst = false;
    if (wasChristmas && !wasLong && !wasDragging && !this.gestureActive && e.type === 'pointerup') {
      const prop = this._pickChristmasProp(e.clientX, e.clientY);
      if (prop && prop.type === 'gift') clickBurst = this._openChristmasGift(prop.instanceId);
      else if (prop && prop.type === 'ornament') clickBurst = this._ringChristmasOrnament(prop);
      else if (prop && prop.type === 'memory') {
        if (typeof this.options.onMemory === 'function') {
          try { this.options.onMemory({ index: prop.memoryIndex }); } catch (err) { /* optional callback */ }
        }
      }
      else if (prop && prop.type === 'wish') {
        this._playChristmasHint('wish');
        if (typeof this.options.onWish === 'function') {
          try { this.options.onWish({ index: prop.wishIndex }); } catch (err) { /* optional callback */ }
        }
      }
      else if (prop && (prop.type === 'cabin-door' || prop.type === 'cabin-window')) {
        const opened = !!(this._christmasWorld && typeof this._christmasWorld.interact === 'function'
          && this._christmasWorld.interact(prop));
        if (opened) {
          clickBurst = true;
          this._playChristmasChime(3, 'star');
          this._requestRender();
        }
      }
      else if (prop && prop.type === 'cabin') {
        if (this._christmasWorld && typeof this._christmasWorld.interact === 'function') this._christmasWorld.interact(prop);
        this._playChristmasHint('gift');
        if (typeof this.options.onCabin === 'function') {
          try { this.options.onCabin({}); } catch (err) { /* optional callback */ }
        }
      }
      else if (prop && (prop.type === 'snowman' || prop.type === 'lantern' || prop.type === 'barrel' || prop.type === 'fence' || prop.type === 'apple')) {
        const handled = !!(this._christmasWorld && typeof this._christmasWorld.interact === 'function' && this._christmasWorld.interact(prop));
        if (handled) {
          clickBurst = true;
          this._playChristmasChime(prop.type === 'lantern' ? 2 : 3, prop.type === 'lantern' ? 'light' : 'star');
          this._requestRender();
        } else {
          clickBurst = this._burstChristmasAt(e.clientX, e.clientY);
        }
      }
      else {
        const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const lastAt = this._christmasLastClickAt;
        const isDouble = lastAt > 0 && now - lastAt > 35 && now - lastAt < 360
          && Math.hypot(e.clientX - this._christmasLastClickX, e.clientY - this._christmasLastClickY) < 30;
        if (this._isChristmasTreeTap(e.clientX, e.clientY)) {
          this._christmasLastClickAt = -1;
          clickBurst = this._triggerChristmasShake(false, e.clientX, e.clientY);
        } else if (isDouble) {
          this._christmasLastClickAt = -1;
          clickBurst = this._triggerChristmasShake(true, e.clientX, e.clientY);
        } else {
          this._christmasLastClickAt = now;
          this._christmasLastClickX = e.clientX;
          this._christmasLastClickY = e.clientY;
          clickBurst = this._burstChristmasAt(e.clientX, e.clientY);
          if (this._christmasSnow && typeof this._christmasSnow.clickAt === 'function') {
            this._christmasSnow.clickAt(e.clientX, e.clientY);
          }
        }
      }
    }
    if (!wasChristmas && !wasLong && !wasDragging && !this.gestureActive && e.type === 'pointerup' && this._decomposeLimit(this._decomposeProfile()) > 0) {
      this.selectPartAt(e.clientX, e.clientY, 30);
    }
    if (wasLong) {
      if (wasChristmas) {
        if (this._christmasDeconstruct) this._christmasDeconstruct.release();
        this.christmas.polarity = 1;
        this._pointerTarget = 0;
        this._deconstructTarget = 0;
        if (this.reduced) this.deconstruct = 0;
        this._setMode('FLOW');
      } else {
        this._deconstructTarget = 0;
        if (this.reduced) this.deconstruct = 0;
        this._gatherUntil = this.time + 1.15;
        if (this.mode === 'urban') {
          this.urban.operation = 'gather';
          this.urban.operationAt = this.time;
        }
        this._setMode('GATHER');
      }
    } else {
      if (wasChristmas) {
        this.christmas.polarity = 1;
        this._pointerTarget = 0;
      }
      if (!clickBurst) this._setMode('FLOW');
    }
    this._requestRender();
  }

  _onLeave() {
    if (this._down) return;
    if (this._christmasDeconstruct) this._christmasDeconstruct.release();
    if (this.canvas && this.canvas.style) this.canvas.style.cursor = '';
    this._noelHoverAt = 0;
    this._noelHoveredGift = -1;
    if (this._auroraNoel && typeof this._auroraNoel.hoverGift === 'function') this._auroraNoel.hoverGift(-1);
    if (typeof this.options.onGiftHover === 'function') {
      try { this.options.onGiftHover(null); } catch (err) { /* optional callback */ }
    }
    if (this.mode === 'christmas') this.christmas.polarity = 1;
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

  setPureView(on, topDelta = 0) {
    this._pureView = !!on;
    if (this.mode === 'christmas') return this._resize();
    if (!this.options.stageInsets) return;
    const previous = this.camera?.view;
    if (this.reduced || !previous?.enabled || !this._initialized) return this._resize();

    // Map the last projection into the resized canvas before easing to the
    // new fit. The orbit, user zoom and model transforms stay untouched.
    const before = { ...previous };
    const keys = this.mode === 'terrain' ? ['fitDistance', '_earthDistance', '_regionDistance'] : ['fitDistance'];
    const distances = keys.map(key => this[key]);
    this._resize();
    const view = this.camera.view;
    const ratio = view.fullHeight / before.fullHeight;
    this._focusMove = {
      elapsed: 0, w: view.fullWidth, h: view.fullHeight,
      x: before.offsetX + (view.fullWidth - before.fullWidth) / 2,
      y: before.offsetY + (view.fullHeight - before.fullHeight) / 2 + topDelta,
      endX: view.offsetX, endY: view.offsetY,
      distances: keys.map((key, i) => ({ key, start: distances[i] * ratio, end: this[key] }))
    };
    this._advanceFocus(0);
  }

  _advanceFocus(dt) {
    const move = this._focusMove;
    move.elapsed += dt;
    const t = this.reduced ? 1 : Math.min(1, move.elapsed / 0.38);
    const ease = t * t * (3 - 2 * t);
    const blend = (a, b) => a + (b - a) * ease;
    for (const d of move.distances) this[d.key] = blend(d.start, d.end);
    this.camera.setViewOffset(move.w, move.h, blend(move.x, move.endX), blend(move.y, move.endY), move.w, move.h);
    if (t === 1) this._focusMove = null;
  }

  /* --------------------------------------------------------------- render */

  _stageSafe(w, h) {
    /* 9010 — portrait Christmas gets its own tight safe box. The title sits
       over the upper sky, the dock stays below, and the tree fills the space
       between without shrinking into a postage stamp. */
    if (this.mode === 'christmas' && this.mobile) {
      const top = Math.min(118, h * 0.20);
      const bottom = h - Math.min(78, Math.max(54, h * 0.075));
      const height = Math.max(1, bottom - top);
      return {
        left: 10, right: w - 10, top, bottom,
        width: Math.max(1, w - 20), height,
        cx: w / 2, cy: top + height * 0.54, scale: 1
      };
    }
    const insets = this._pureView && this.options.stageInsets
      ? { left: 0, right: 0, top: 0, bottom: 0 }
      : this.options.stageInsets?.();
    if (insets) {
      const gap = clamp(w * 0.012, 10, 20);
      const left = insets.left + gap, right = w - insets.right - gap;
      const top = insets.top + gap, bottom = h - insets.bottom - gap;
      return {
        left, right, top, bottom, viewportWidth: w, focused: this._pureView,
        width: Math.max(1, right - left), height: Math.max(1, bottom - top),
        cx: (left + right) / 2, cy: (top + bottom) / 2
      };
    }
    if (this._pureView) {
      const left = 16;
      const right = Math.max(left + 1, w - 16);
      const top = 12;
      const bottom = Math.max(top + 1, h - 12);
      const width = Math.max(1, right - left);
      const height = Math.max(1, bottom - top);
      return {
        left, right, top, bottom, width, height,
        cx: (left + right) / 2,
        cy: (top + bottom) / 2,
        /* Immersive Christmas view: ignore panel/dock insets and let the
           model own 65–75% of the frame while keeping a 16px breathing edge. */
        scale: Math.min(1.2, Math.max(1.12, w / width, h / height))
      };
    }
    let left;
    let right;
    let top;
    let bottom;
    const doc = (this.canvas && this.canvas.ownerDocument) ||
      (typeof document !== 'undefined' ? document : null);
    const root = doc && doc.documentElement;
    let dockInset = 74;
    const dock = doc && doc.getElementById('mode-dock');
    if (dock) {
      const rect = dock.getBoundingClientRect();
      /* v8.11 — expanded FIELD CONTROLS is taller; allow up to 64% of the
         stage so the safe centre still lifts every model fully above it. */
      if (rect && rect.height > 1) dockInset = Math.min(h * 0.64, rect.height + 12);
    }
    if (w < 960) {
      left = 12;
      right = w - 12;
      top = h < 620 ? 168 : 190;
      bottom = h - dockInset;
    } else {
      const pad = clamp(w * 0.04, 20, 56);
      left = pad + 320 + 20;
      right = w - 24;
      if (root && (root.getAttribute('data-hud') === 'on' || root.getAttribute('data-urban-open') === 'on')) {
        right -= 332;
      }
      top = 16;
      bottom = h - dockInset;
    }
    if (right - left < 180) { left = 12; right = w - 12; }
    if (bottom - top < 160) { top = 12; bottom = Math.max(top + 120, h - 60); }
    const width = Math.max(1, right - left);
    const height = Math.max(1, bottom - top);
    return {
      left, right, top, bottom, width, height,
      cx: (left + right) / 2,
      cy: (top + bottom) / 2,
      /* Do not let UI-safe-area insets shrink the model into a dot. The view
         offset keeps it centred in the free area; this cap lets it fill the
         generous centre of typical desktop viewports. */
      scale: Math.min(1.38, Math.max(1, w / width, h / height))
    };
  }

  _alignTerrainFrame(mix) {
    const frame = this._terrainFrame;
    if (!frame || frame.mix === mix) return;
    frame.mix = mix;
    const { w, h, safe, shiftX, shiftY } = frame;
    this._applyStageView(w, h, safe, shiftX * mix, shiftY * mix);
  }

  _applyStageView(w, h, safe, shiftX = 0, shiftY = 0) {
    if (!this.camera || typeof this.camera.setViewOffset !== 'function') return;
    const dx = safe.cx - w / 2 + shiftX;
    const dy = safe.cy - h / 2 + shiftY;
    if (this._focusMove) {
      this._focusMove.endX = -dx;
      this._focusMove.endY = -dy;
      return;
    }
    this.camera.setViewOffset(w, h, -dx, -dy, w, h);
    this.camera.updateProjectionMatrix();
  }

  /* v8.11 — inject the shared vortex transition snippet into a particle
     vertex shader once. Pure function of uTxMix: 0 is the untouched model. */
  _txAttach(material) {
    if (!material || material.isShaderMaterial !== true || !material.uniforms || typeof material.vertexShader !== 'string') return material;
    if (!material.userData) material.userData = {};
    if (material.userData.__txAttached) return material;
    material.userData.__txAttached = true;
    material.uniforms.uTxMix = this._txUniform;
    const vs = material.vertexShader;
    const close = vs.lastIndexOf('}');
    if (close > 0 && vs.indexOf('uTxMix') < 0 && vs.indexOf('varying vec3 vColor') >= 0 && vs.indexOf('varying float vAlpha') >= 0) {
      const snippet = [
        'if (uTxMix > 0.0001) {',
        '  float txT = clamp(uTxMix, 0.0, 1.0);',
        '  float txEnv = sin(txT * 3.14159265);',
        '  float txSeed = fract(sin(dot(position.xyz, vec3(12.9898, 37.719, 17.31))) * 43758.5453);',
        '  float txAngle = txT * 5.2 + txSeed * 4.2 + txT * txT * 2.6;',
        '  float txC = cos(txAngle);',
        '  float txS = sin(txAngle);',
        '  vec2 txTmp = gl_Position.xy / max(abs(gl_Position.w), 0.0001);',
        '  txTmp = vec2(txC * txTmp.x - txS * txTmp.y, txS * txTmp.x + txC * txTmp.y);',
        '  txTmp *= 1.0 - 0.38 * sin(min(txT * 1.8, 1.0) * 3.14159265) + 1.18 * txT * txT;',
        '  txTmp += txEnv * (0.10 + 0.34 * txSeed) * vec2(cos(txSeed * 29.0 + txT * 7.0), sin(txSeed * 23.0 + txT * 6.0));',
        '  gl_Position.xy = txTmp * gl_Position.w;',
        '  gl_PointSize *= max(0.0, 1.0 + 0.55 * txEnv * (0.55 + 0.45 * txSeed) - 0.20 * txT);',
        '  vec3 txCool = vec3(0.54, 0.82, 1.0) * (0.35 + 0.65 * max(vColor.r, max(vColor.g, vColor.b)));',
        '  vColor = mix(vColor, txCool * 1.35, 0.35 * txEnv) * (1.0 - 0.18 * txT);',
        '  vAlpha *= 1.0 - 0.42 * pow(txT, 1.2) + 0.08 * txEnv * sin(txSeed * 31.0 + txT * 6.0);',
        '}'
      ].join('\n');
      material.vertexShader = 'uniform float uTxMix;\n' + vs.slice(0, close) + snippet + '\n' + vs.slice(close);
      material.needsUpdate = true;
    }
    return material;
  }

  setTransitionMix(value) {
    const v = clamp(Number(value) || 0, 0, 1);
    this._txUniform.value = v;
    this._requestRender();
    return v;
  }

  /* Returns a promise that resolves when the eased vortex mix reaches its
     target. 'out' = 0→1 (old field spins/scatters), 'in' = 1→0 (new field
     gathers back). A safety timer guarantees the page state machine settles
     even when rAF is throttled in a hidden tab. */
  playTransitionFx(mode, durationMs) {
    if (this._disposed) return Promise.resolve();
    const to = mode === 'in' ? 0 : 1;
    const dur = clamp(Number(durationMs) || 380, 40, 1600);
    if (this._tx && this._tx.active) this._finishTx(true);
    if (this.reduced || typeof performance === 'undefined') {
      this._txUniform.value = to;
      this._requestRender();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const tx = this._tx;
      tx.active = true;
      tx.from = this._txUniform.value;
      tx.to = to;
      tx.start = performance.now();
      tx.duration = dur;
      tx.resolve = resolve;
      tx.timer = setTimeout(() => this._finishTx(true), dur + 160);
      if (this._enabled && !document.hidden) this._start();
    });
  }

  _finishTx(complete) {
    const tx = this._tx;
    if (!tx) return;
    if (tx.timer) { clearTimeout(tx.timer); tx.timer = 0; }
    if (complete && tx.active) this._txUniform.value = tx.to;
    const resolve = tx.resolve;
    tx.resolve = null;
    tx.active = false;
    if (resolve) resolve();
  }

  _resize() {
    if (!this.renderer || !this.camera || this._disposed) return;
    this._focusMove = null;
    const w = Math.max(1, this.canvas.clientWidth || this.stage.clientWidth || 1);
    const h = Math.max(1, this.canvas.clientHeight || this.stage.clientHeight || 1);

    this._deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const maxDpr = this.quality ? this.quality.maxDpr : 2;
    const dprScale = this.quality ? this.quality.dprScale : 1;
    /* 9010 — never trade mobile sharpness for frame rate. Keep at least a
       1.5× backing store (up to the true 2×/device cap) and cut work instead. */
    const ratio = this.mode === 'christmas' && this.mobile
      ? clamp(Math.max(Math.min(this._deviceDpr || 2, maxDpr), 1.5), 1.5, maxDpr)
      : clamp(Math.min(this._deviceDpr, maxDpr) * dprScale, 0.5, maxDpr);

    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    if (this._christmasFrost) this._christmasFrost.resize(w, h);

    this.camera.aspect = w / h;
    if (this.camera.view && this.camera.view.enabled && typeof this.camera.clearViewOffset === 'function') {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();

    const fov = (this.camera.fov * Math.PI) / 180;
    const safe = this._stageSafe(w, h);
    if (safe.viewportWidth) {
      const focal = h / (2 * Math.tan(fov / 2));
      const rect = stageComposition(safe, this.mode);
      const rig = this.mode === 'terrain' ? { yaw: TERRAIN_YAW, pitch: TERRAIN_PITCH, centerY: TERRAIN_TARGET_Y }
        : this.mode === 'urban' ? URBAN_CAMERA : this.mode === 'mobius' ? MOBIUS_CAMERA
        : this._isTimber() ? TIMBER_LOOK : { yaw: 0.62, pitch: 0.34, centerY: 1.08 };
      const fit = this.mode === 'atmosphere' ? null : this._fitStageRect(rect, w, h, rig);
      this._framingCompact = w < 520 || h < 360;
      this._framingZoom = 1;
      this._terrainLift = 0;
      // The atmospheric forms are generated in the vertex shader, so
      // use their design envelopes instead of the empty position buffer.
      const span = this.atmosForm === 'liquid' ? 4.35 : 4.75;
      this.fitDistance = fit?.distance ?? focal * Math.max(4.55 / rect.w, span / rect.h);
      const shiftX = fit ? w / 2 - fit.offsetX - safe.cx : 0;
      const shiftY = fit ? h / 2 - fit.offsetY - safe.cy : 0;
      if (this.mode === 'terrain') {
        const diameter = (safe.focused ? 0.84 : 0.76) * Math.min(safe.width, safe.height);
        this._earthDistance = EARTH_RADIUS * Math.hypot(1, 2 * focal / diameter);
        this._regionDistance = (this._earthDistance + this.fitDistance) / 2;
        this._terrainFrame = { w, h, safe, shiftX, shiftY, mix: null };
        this._alignTerrainFrame(this._earth.mode === 'direct' ? this._spatial.progress : 1);
      } else {
        this._applyStageView(w, h, safe, shiftX, shiftY);
      }
      if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      return;
    }
    if (this.mode === 'christmas') {
      const tanV = Math.tan(fov / 2);
      const tanH = tanV * Math.max(0.40, this.camera.aspect);
      const tight = this.camera.aspect < 0.84 || h < 640;
      this._framingCompact = tight;
      this._framingZoom = 1;
      this._terrainLift = 0;
      if (this.mobile) {
        /* 9010 — dedicated mobile framing: the whole ensemble (tree, cabin,
           apple, snowman and clustered gifts) shares a slightly right-shifted
           optical centre, so it reads full and centred rather than ragged. */
        const aspect = this.camera.aspect;
        /* 5.1 leaves room for the right-hand cabin + apple and left snowman
           once the optical centre is shifted right by ~0.42 world units. */
        const needW = aspect < 0.72 ? 5.1 : (aspect < 1 ? 5.25 : 6.2);
        const fitH = needW / (2 * tanH);
        /* Fit by screen intent, not a fixed world box: crown lands just below
           the compact title while the trunk base sits above the dock. */
        const targetTop = h < 640 ? 205 : (h < 720 ? 236 : Math.min(268, h * 0.315));
        const targetBase = h - Math.max(92, h * 0.15);
        const fitV = 5 * h / Math.max(1, targetBase - targetTop) / (2 * tanV);
        this.fitDistance = Math.max(fitH, fitV);
        const viewH = 2 * this.fitDistance * tanV;
        this._christmasCenterY = 5 + (targetTop / h - 0.5) * viewH;
        this._christmasPanX = aspect < 1.05 ? 0.42 : 0.24;
        this._earthDistance = this.fitDistance;
        this._regionDistance = this.fitDistance;
        this._applyStageView(w, h, safe, 0, 0);
        if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
        this._initChristmasBloom(w, h, this.renderer.getPixelRatio());
        return;
      }
      this._christmasPanX = 0;
      this._christmasCenterY = 2.30;
      /* v8818 — desktop fills ~65–75% of the free height. Portrait/mobile
         drops exactly one framing tier (capped scale, not a tiny tree), so
         the star, gifts and ground halo remain fully visible below the title. */
      const shiftK = clamp((safe.width - 260) / 428, 0, 1);
      this.fitDistance = Math.max(6.4 / (2 * tanV), 4.9 / (2 * tanH))
        * (tight ? 1.08 * 1.10 : 1.06 * 0.92 * 0.86);
      const frameScale = this.camera.aspect < 0.84 ? Math.min(safe.scale, 1.08) : safe.scale;
      this.fitDistance *= frameScale;
      this._earthDistance = this.fitDistance;
      this._regionDistance = this.fitDistance;
      this._applyStageView(w, h, safe, -20 * shiftK, 35 * shiftK);
      if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      this._initChristmasBloom(w, h, this.renderer.getPixelRatio());
      return;
    }
    if (this.mode === 'terrain') {
      /* The whole stylised region (width + height projection) must stay in
         frame at every aspect ratio, portrait included. */
      const tanV = Math.tan(fov / 2);
      const tanH = tanV * Math.max(0.36, this.camera.aspect);
      const fitV = TERRAIN_FIT_V / tanV;
      const fitH = TERRAIN_FIT_H / tanH;
      const tight = this.camera.aspect < 0.9 || h < 700;
      this._framingCompact = false;
      this._framingZoom = 1;
      this._terrainLift = tight ? 0.34 : 0.08;
      this.fitDistance = Math.max(fitV, fitH) * (tight ? 1.22 : 1.04);
      /* V8.0bc: the assembled globe fills EARTH_FRAME_FILL of the limiting
         viewport dimension, with the same projection in the wide shot. */
      const earthR = EARTH_RADIUS / EARTH_FRAME_FILL;
      this._earthDistance = Math.max(
        earthR / tanV,
        earthR / (tanV * Math.max(0.36, this.camera.aspect)),
        this.fitDistance * 1.08
      );
      const regionR = REGION_VIEW_RADIUS / REGION_FRAME_FILL;
      this._regionDistance = Math.max(
        regionR / tanV,
        regionR / (tanV * Math.max(0.36, this.camera.aspect))
      );
      this.fitDistance *= safe.scale;
      this._earthDistance *= safe.scale;
      this._regionDistance *= safe.scale;
      const viewTerrain = stageComposition(safe, 'terrain');
      this.fitDistance /= stageComposition(safe, 'terrain').gain;
      this._earthDistance /= stageComposition(safe, 'earth').gain;
      this._regionDistance /= stageComposition(safe, 'region').gain;
      this._applyStageView(w, h, safe, viewTerrain.shiftX, viewTerrain.shiftY);
      if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      return;
    }
    if (this.mode === 'urban') {
      /* The whole Changsha field (west relief, river, island, east skyline)
         stays in frame at every aspect. Camera pitch owns vertical framing;
         the fit only follows the projection, never city-edit parameters. */
      const tanV = Math.tan(fov / 2);
      const tanH = tanV * Math.max(0.40, this.camera.aspect);
      const tight = this.camera.aspect < 0.82 || h < 640;
      this._framingCompact = tight;
      this._framingZoom = 1;
      this._terrainLift = 0;
      /* fitH / fitW below are the desired FULL visible extents in world
         units; the camera distance to achieve them includes the 2·tan(θ)
         half-angle factor. Without it the whole city would sit at ~30% of
         the viewport, so keep this at one half. */
      const fitV = URBAN_CAMERA.fitH / (2 * tanV);
      const fitH = URBAN_CAMERA.fitW / (2 * tanH);
      this.fitDistance = Math.max(fitV, fitH) * (tight ? 1.10 : 1.035);
      this.fitDistance *= safe.scale;
      const viewUrban = stageComposition(safe, 'urban');
      this.fitDistance /= viewUrban.gain;
      this._earthDistance = this.fitDistance;
      this._regionDistance = this.fitDistance;
      this._applyStageView(w, h, safe, viewUrban.shiftX, viewUrban.shiftY);
      if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      return;
    }
    if (this.mode === 'pavilion') {
      const tanV = Math.tan(fov / 2);
      const tanH = tanV * Math.max(0.40, this.camera.aspect);
      const tight = this.camera.aspect < 0.84 || h < 640;
      this._framingCompact = tight;
      this._framingZoom = 1;
      this._terrainLift = 0;
      if (this._isTimber()) {
        let best = null;
        for (const rect of this._timberViewRects(w, h)) {
          const fit = this._fitStageRect(rect, w, h);
          if (fit && (!best || fit.distance < best.distance)) best = fit;
        }
        if (best) {
          this.fitDistance = best.distance;
          this.camera.setViewOffset(w, h, best.offsetX, best.offsetY, w, h);
          this._earthDistance = this.fitDistance;
          this._regionDistance = this.fitDistance;
          if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
          return;
        }
      }
      const fitV = 4.7 / (2 * tanV);
      const fitH = 5.9 / (2 * tanH);
      this.fitDistance = Math.max(fitV, fitH) * (tight ? 1.14 : 1.04);
      this.fitDistance *= safe.scale;
      const viewPavilion = stageComposition(safe, 'pavilion');
      this.fitDistance /= viewPavilion.gain;
      this._earthDistance = this.fitDistance;
      this._regionDistance = this.fitDistance;
      this._applyStageView(w, h, safe, viewPavilion.shiftX, viewPavilion.shiftY);
      if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      return;
    }
    if (this.mode === 'mobius') {
      const tanV = Math.tan(fov / 2);
      const tanH = tanV * Math.max(0.40, this.camera.aspect);
      const tight = this.camera.aspect < 0.86 || h < 650;
      this._framingCompact = tight;
      this._framingZoom = 1;
      this._terrainLift = 0;
      const fitV = MOBIUS_CAMERA.fitH / (2 * tanV);
      const fitH = MOBIUS_CAMERA.fitW / (2 * tanH);
      this.fitDistance = Math.max(fitV, fitH) * (tight ? 1.16 : 1.06);
      this.fitDistance *= safe.scale;
      const viewMobius = stageComposition(safe, 'mobius');
      this.fitDistance /= viewMobius.gain;
      this._earthDistance = this.fitDistance;
      this._regionDistance = this.fitDistance;
      this._applyStageView(w, h, safe, viewMobius.shiftX, viewMobius.shiftY);
      if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
      return;
    }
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
    this.fitDistance *= safe.scale;
    const viewFluid = stageComposition(safe, this.atmosForm);
    this.fitDistance /= viewFluid.gain;
    this._applyStageView(w, h, safe, viewFluid.shiftX, viewFluid.shiftY);

    if (this.uniforms) this.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
  }

  _applyQuality() {
    if (!this.renderer || !this.geometry || !this.quality) return;
    this._resize();
    if (!this.geometry.index) {
      /* Drawing a contiguous prefix would delete whole contour loops when
         the budget drops (gesture quality floor 0.4). A stratified index
         order keeps every contour represented at any fraction. */
      const order = buildStratifiedOrder(this.data.count);
      const IndexArray = this.data.count > 65535 ? Uint32Array : Uint16Array;
      this.geometry.setIndex(new this.THREE.BufferAttribute(IndexArray.from(order), 1));
    }
    const n = Math.max(1, Math.min(this.data.count, Math.round(this.data.count * this.quality.activeFraction)));
    this.geometry.setDrawRange(0, n);
  }

  _updateCamera(dt) {
    if (this._focusMove) this._advanceFocus(dt);
    if (this._exit.active && this._exit.center && this._exit.dir) {
      const e = this._exitEase(this._exit.progress);
      const dist = this._exit.startDist + (this._exit.endDist - this._exit.startDist) * e;
      this.camera.position.copy(this._exit.center).addScaledVector(this._exit.dir, dist);
      this.camera.lookAt(this._exit.center);
      return;
    }
    const zoom = clamp(this.zoomFactor, TERRAIN_ZOOM_MIN, TERRAIN_ZOOM_MAX);
    // Follow the existing eased separation without changing the user's
    // orbit or zoom. Pavilion already includes both endpoints in its fit.
    const separation = this.options.stageInsets ? this.decompose.value : 0;
    if (this.mode === 'pavilion') {
      if (this._isTimber()) {
        /* Fixed drawing rig: an immediate, slowable drag still owns yaw/pitch
           and wheel/zoom is untouched. No unattended orbit or breathing. */
        const dist = this.fitDistance / zoom;
        const cp = Math.cos(this.pitch);
        const centerY = TIMBER_LOOK.centerY;
        this.camera.position.set(
          Math.sin(this.yaw) * cp * dist,
          centerY + Math.sin(this.pitch) * dist,
          Math.cos(this.yaw) * cp * dist
        );
        this.camera.lookAt(0, centerY, 0);
        this._viewCenterY = centerY;
        this._viewDistance = dist;
        return;
      }
      if (this.reduced) {
        this.yaw = 0.62;
        this.pitch = 0.34;
      } else if (!this._down && !this._dragging && this.time - this._lastInteract > 5.8) {
        this.yaw += dt * 0.023 * Math.cos(this.time * 0.075 + 0.3);
      }
      const dist = this.fitDistance * (0.995 + Math.sin(this.time * 0.19) * 0.005) / zoom;
      const cp = Math.cos(this.pitch);
      const centerY = 1.08;
      this.camera.position.set(
        Math.sin(this.yaw) * cp * dist,
        centerY + Math.sin(this.pitch) * dist,
        Math.cos(this.yaw) * cp * dist
      );
      this.camera.lookAt(0, centerY, 0);
      this._viewCenterY = centerY;
      this._viewDistance = dist;
      return;
    }
    if (this.mode === 'christmas') {
      if (!this.reduced && this.christmas.auto && !this._down && !this._dragging) {
        this.yaw += dt * 0.105 * christmasSeg(this.christmas.introAge, FLIGHT.end - 0.4, FLIGHT.end + 0.5);
      }
      const dist = this.fitDistance / zoom;
      const cp = Math.cos(this.pitch);
      const mobileFraming = !!this.mobile;
      const centerY = mobileFraming ? (this._christmasCenterY || 2.35) : (this._framingCompact ? 2.15 : 2.30);
      const tx = mobileFraming ? (this._christmasPanX || 0) : (this._framingCompact ? 0 : this.framing.targetX);
      this.camera.position.set(
        tx + Math.sin(this.yaw) * cp * dist,
        centerY + Math.sin(this.pitch) * dist,
        tx + Math.cos(this.yaw) * cp * dist
      );
      this.camera.lookAt(tx, centerY, 0);
      this._viewCenterY = centerY;
      this._viewDistance = dist;
      return;
    }
    if (this.mode === 'urban') {
      if (this.reduced) {
        this.yaw = URBAN_CAMERA.yaw;
        this.pitch = URBAN_CAMERA.pitch;
      } else if (!this._down && !this._dragging && this.time - this._lastInteract > 5.2) {
        /* Bounded, very slow survey drift; a gesture or drag re-centres it. */
        this.yaw += dt * 0.013 * Math.cos(this.time * 0.085 + 0.25);
      }
      const dist = this.fitDistance * (1 + 0.20 * separation) * (0.992 + Math.sin(this.time * 0.17) * 0.008) / zoom;
      const cp = Math.cos(this.pitch);
      const centerY = URBAN_CAMERA.targetY + 0.16 * separation;
      this.camera.position.set(
        Math.sin(this.yaw) * cp * dist,
        centerY + Math.sin(this.pitch) * dist,
        Math.cos(this.yaw) * cp * dist
      );
      this.camera.lookAt(0, centerY, 0);
      this._viewCenterY = centerY;
      this._viewDistance = dist;
      return;
    }
    if (this.mode === 'mobius') {
      if (this.reduced) {
        this.yaw = MOBIUS_CAMERA.yaw;
        this.pitch = MOBIUS_CAMERA.pitch;
      } else if (!this._down && !this._dragging && this.time - this._lastInteract > 4.2) {
        /* A slow, bounded gallery orbit lets the half-twist reveal itself. */
        this.yaw += dt * 0.082 * Math.cos(this.time * 0.095 + 0.2);
      }
      const dist = this.fitDistance * (0.994 + Math.sin(this.time * 0.21) * 0.006) / zoom;
      const cp = Math.cos(this.pitch);
      const centerY = MOBIUS_CAMERA.targetY;
      this.camera.position.set(
        Math.sin(this.yaw) * cp * dist,
        centerY + Math.sin(this.pitch) * dist,
        Math.cos(this.yaw) * cp * dist
      );
      this.camera.lookAt(0, centerY, 0);
      this._viewCenterY = centerY;
      this._viewDistance = dist;
      return;
    }
    if (this.mode === 'terrain') {
      if (this._earth.active && this._earth.mode === 'intro') {
        const zoom = clamp(this.zoomFactor, TERRAIN_ZOOM_MIN, TERRAIN_ZOOM_MAX);
        const rig = cameraRigAt(this._earth.progress, this.fitDistance / zoom, this._earthDistance);
        const breath = 0.988 + Math.sin(this.time * 0.17) * 0.012;
        const dist = rig.distance * breath;
        const cp = Math.cos(rig.pitch);
        if (this._terrainFrame) this._alignTerrainFrame(rig.camMix);
        const centerY = rig.centerY - (this._terrainFrame ? 0.16 * (1 - rig.camMix) : (this._terrainLift || 0) * rig.camMix);
        this.camera.position.set(
          Math.sin(rig.yaw) * cp * dist,
          centerY + Math.sin(rig.pitch) * dist,
          Math.cos(rig.yaw) * cp * dist
        );
        this.camera.lookAt(0, centerY, 0);
        this._viewCenterY = centerY;
        this._viewDistance = dist;
        return;
      }
      if (this._earth.mode === 'direct') {
        const transitioning = this._spatial.transitioning;
        if (!transitioning) {
          const scene = this._spatial.scene;
          this._sceneCams[scene] = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoomFactor };
          // Let the globe orbit continuously. Survey the relief with a shallow,
          // reversing camera drift that never takes ownership during a drag.
          const idle = this.time - this._lastInteract;
          if (!this.reduced && !this._down && !this._dragging && idle > 3.4) {
            const speed = scene === SCENES.EARTH ? 0.045
              : scene === SCENES.REGION ? 0.017 * Math.cos(this.time * 0.13)
              : 0.012 * Math.cos(this.time * 0.10);
            this.yaw += dt * speed * Math.min(1, idle - 3.4);
            this._sceneCams[scene].yaw = this.yaw;
          }
        }
        const scene = this._spatial.scene;
        const stage = transitioning
          ? clamp(this._spatial.progress, 0, 1) * 2
          : (scene === SCENES.EARTH ? 0 : scene === SCENES.REGION ? 1 : 2);
        const ec = this._sceneCams.EARTH;
        const rc = this._sceneCams.REGION;
        const tc = this._sceneCams.TERRAIN;
        const breath = 0.988 + Math.sin(this.time * 0.17) * 0.012;
        const earthDist = this._earthDistance * (1 + 0.22 * separation) / clamp(ec.zoom, TERRAIN_ZOOM_MIN, TERRAIN_ZOOM_MAX);
        const regionDist = this._regionDistance / clamp(rc.zoom, TERRAIN_ZOOM_MIN, TERRAIN_ZOOM_MAX);
        const terrainDist = this.fitDistance * (1 + 0.18 * separation) * breath / clamp(tc.zoom, TERRAIN_ZOOM_MIN, TERRAIN_ZOOM_MAX);
        const terrainY = TERRAIN_TARGET_Y - (this._terrainLift || 0) + 0.24 * separation;
        if (this._terrainFrame) this._alignTerrainFrame(stage * 0.5);
        const earthY = this._terrainFrame ? 0.32 * separation : 0.16;
        const regionY = 0.22;
        let dist;
        let yaw;
        let pitch;
        let centerY;
        if (!this.hasRegion) {
          const t = stage * 0.5;
          dist = earthDist + (terrainDist - earthDist) * t;
          yaw = ec.yaw + (tc.yaw - ec.yaw) * t;
          pitch = ec.pitch + (tc.pitch - ec.pitch) * t;
          centerY = earthY + (terrainY - earthY) * t;
        } else if (stage <= 1) {
          const t = stage;
          dist = earthDist + (regionDist - earthDist) * t;
          yaw = ec.yaw + (rc.yaw - ec.yaw) * t;
          pitch = ec.pitch + (rc.pitch - ec.pitch) * t;
          centerY = earthY + (regionY - earthY) * t;
        } else {
          const t = stage - 1;
          dist = regionDist + (terrainDist - regionDist) * t;
          yaw = rc.yaw + (tc.yaw - rc.yaw) * t;
          pitch = rc.pitch + (tc.pitch - rc.pitch) * t;
          centerY = regionY + (terrainY - regionY) * t;
        }
        const cp = Math.cos(pitch);
        this.camera.position.set(
          Math.sin(yaw) * cp * dist,
          centerY + Math.sin(pitch) * dist,
          Math.cos(yaw) * cp * dist
        );
        this.camera.lookAt(0, centerY, 0);
        this._viewCenterY = centerY;
        this._viewDistance = dist;
        return;
      }
      if (!this.reduced && !this._down && !this._dragging && this.time - this._lastInteract > 3.2) {
        this.yaw += dt * 0.012 * Math.cos(this.time * 0.10) * Math.min(1, this.time - this._lastInteract - 3.2);
      }
      if (this._terrainFrame) this._alignTerrainFrame(1);
      this._sceneCams.TERRAIN = { yaw: this.yaw, pitch: this.pitch, zoom: this.zoomFactor };
      const dist = this.fitDistance * (1 + 0.18 * separation) * (0.988 + Math.sin(this.time * 0.17) * 0.012) / zoom;
      const cp = Math.cos(this.pitch);
      const centerY = TERRAIN_TARGET_Y - (this._terrainLift || 0) + 0.24 * separation;
      this.camera.position.set(
        Math.sin(this.yaw) * cp * dist,
        centerY + Math.sin(this.pitch) * dist,
        Math.cos(this.yaw) * cp * dist
      );
      this.camera.lookAt(0, centerY, 0);
      this._viewCenterY = centerY;
      this._viewDistance = dist;
      return;
    }
    if (this.reduced) {
      this.yaw = 0.58;
      this.pitch = 0.10;
    } else if (!this._down && this.time - this._lastInteract > 2.6) {
      this.yaw += dt * 0.032;
    }
    const dist = this.fitDistance * (0.988 + Math.sin(this.time * 0.17) * 0.012) / zoom;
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

  /* V8.2.1: the local weather field belongs to TERRAIN only. The replay
     intro keeps the spatial machine parked at TERRAIN while uEarthProgress
     runs 0→1, so spatial.progress alone would leave the full weather field
     visible on the replayed globe. Gate on the actual earth blend instead. */
  _weatherVisibility() {
    if (!this._earth) return 0;
    if (this._earth.mode === 'intro') {
      return clamp((this._earth.progress - 0.92) / 0.08, 0, 1);
    }
    const progress = this._spatial ? this._spatial.progress : 1;
    return clamp((progress - 0.72) / 0.26, 0, 1);
  }

  _renderFrame(dt) {
    if (this._disposed || !this.renderer) return;
    if (this.mode === 'christmas' && this._initialized
        && (this.canvas.width <= 2 || this.canvas.height <= 2)
        && ((this.canvas.clientWidth || this.stage.clientWidth) > 2 || (this.canvas.clientHeight || this.stage.clientHeight) > 2)) {
      this._resize();
    }
    this._txAttach(this.material);
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.06);
    this.time += step;
    if (this._spatial.transitioning) {
      try {
        this._spatial.tick(step * 1000);
      } catch (err) {
        /* Rendering failure during a scene change falls back to the target. */
        this._spatial.fail('error');
      }
    }
    if (this._intro < 1) {
      this._intro = Math.min(1, this._intro + step / this._introDuration);
    }
    const ie = introEase(this._intro);

    if (!this.reduced && this.targetState && this.currentState) {
      if (this.mode === 'terrain') {
        const delta = terrainStateDelta(this.currentState, this.targetState);
        if (delta > 0.0004) {
          this.currentState = easeTerrainState(this.currentState, this.targetState, step, 1.8);
        } else if (this.currentState !== this.targetState) {
          this.currentState = this.targetState;
        }
      } else {
        const delta = stateDelta(this.currentState, this.targetState);
        if (delta > 0.0004) {
          this.currentState = easeState(this.currentState, this.targetState, step, 1.7);
        } else if (this.currentState !== this.targetState) {
          this.currentState = this.targetState;
        }
      }
    }

    if (this.mode === 'christmas') {
      const introDt = this._lastRawFrameDt > 0 ? this._lastRawFrameDt : step;
      if (this.uniforms) this._applyChristmasUniforms(step, introDt);
      else this._applyChristmasFallbackFrame(step, introDt);
      this._updateChristmasProps(step);
      if (this._christmasDeconstruct) {
        try { this._christmasDeconstruct.update(step); } catch (err) { this._disposeChristmasDeconstruct(); }
      }
      try { if (this._christmasFrost) this._christmasFrost.update(step); } catch (err) { this._disposeChristmasFrost(); }
      try { if (this._christmasSnow) this._christmasSnow.update(step); } catch (err) { this._disposeChristmasSnow(); }
      if (this._mode === 'BURST' && this.christmas.burstAge >= 1.45) this._setMode('FLOW');
    } else if (this.mode === 'mobius') {
      this._applyMobiusUniforms(step);
    } else if (this.mode === 'urban') {
      this._applyUrbanUniforms(step);
    } else if (this.mode === 'pavilion') {
      this._applyPavilionUniforms(step);
    } else if (this.mode === 'terrain') {
      this._applyTerrainUniforms(this.currentState.terrain, this.currentState.weather && this.currentState.weather.wx);
    } else {
      this._applyBodyUniforms(this.currentState);
      this._applyVisualUniforms(this.currentState.visual);
      this._applyMorphUniforms(this.currentState);
      /* opening beat: start from the tight seed (closed, gathered) and ease
         into the weather target over `_introDuration` seconds */
      this._advanceForm(step, ie);
      this.uniforms.uOpen.value *= ie;
      this.uniforms.uGather.value = 1 + (this.uniforms.uGather.value - 1) * ie;
    }
    this._applyDecomposeUniforms(step);

    const dk = 1 - Math.exp(-7 * step);
    this.deconstruct += (this._deconstructTarget - this.deconstruct) * dk;
    if (Math.abs(this.deconstruct - this._deconstructTarget) < 0.0005) {
      this.deconstruct = this._deconstructTarget;
    }

    if (!this._down) {
      const want = this._pointerTarget;
      this.mouseStrength += (want - this.mouseStrength) * (1 - Math.exp(-6 * step));
      this._mouse.lerp(this._mouseTargetVec, 1 - Math.exp(-9 * step));
    } else if (this.mode === 'christmas' && this._longActive) {
      this.mouseStrength += (this._pointerTarget - this.mouseStrength) * (1 - Math.exp(-10 * step));
      this._mouse.lerp(this._mouseTargetVec, 1 - Math.exp(-10 * step));
    } else {
      this.mouseStrength += (0 - this.mouseStrength) * (1 - Math.exp(-8 * step));
    }

    if (this.mode !== 'urban' && this.mode !== 'mobius' && this.mode !== 'pavilion' && this.mode !== 'christmas') {
      applyPalette(this.uniforms, this.targetState?.weather?.wx, step, this.reduced || !this._paletteReady);
      this._applyDayPalette();
      this._paletteReady = true;
    }
    if (this.uniforms && this.uniforms.uTime) this.uniforms.uTime.value = this.time;
    /* PAVILION carries its own part-focus decomposition uniforms and has no
       shared uDeconstruct slot. Other fields keep the shared drive. */
    if (this.uniforms && this.uniforms.uDeconstruct) this.uniforms.uDeconstruct.value = this.deconstruct;
    if (this.uniforms && this.uniforms.uMouseStrength) this.uniforms.uMouseStrength.value = this.mouseStrength;

    if (this._exit.active) {
      this._exit.progress = Math.min(1, this._exit.progress + step / this._exit.duration);
      if (this.uniforms && this.uniforms.uExit) this.uniforms.uExit.value = this._exitEase(this._exit.progress);
      this.options.onExitProgress?.(this._exit.progress);
    }

    if (this._tx && this._tx.active) {
      const tx = this._tx;
      const raw = clamp((performance.now() - tx.start) / tx.duration, 0, 1);
      const eased = raw * raw * (3 - 2 * raw);
      this._txUniform.value = tx.from + (tx.to - tx.from) * eased;
      if (raw >= 1) this._finishTx(true);
    }

    this._updateCamera(step);
    if (this.mode === 'christmas' && this._christmasWorld) {
      try {
        this._christmasWorld.update(step, this._christmasTimeline());
      } catch (err) {
        try { this._christmasWorld.dispose(); } catch (e) { /* ignore */ }
        this._christmasWorld = null;
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[ParticleLab] Aurora Noël environment update stopped:', err && err.message ? err.message : err);
        }
      }
    }
    if (this.weatherLayer && !this._weatherFailed) {
      const exitFade = this.uniforms && this.uniforms.uExit ? 1 - clamp(this.uniforms.uExit.value, 0, 1) : 1;
      /* The dedicated cloud/rain/fog sprites are additive cold-white graphics.
         On paper they would read as grey-white haze, so day mode keeps them off;
         the main field still carries the weather streams in graphite/cold blue. */
      const visibility = this._dayMode ? 0 : this._weatherVisibility() * exitFade;
      const budget = this.quality ? Math.min(1, Math.max(0.45, this.quality.count / 80000)) : 1;
      const dom = this.renderer.domElement;
      try {
        this.weatherLayer.update(
          this.currentState, this.time, this.camera,
          dom ? dom.height : 900, this.camera ? this.camera.fov : TERRAIN_FOV,
          visibility, budget
        );
      } catch (err) {
        this._weatherLayerFailed(err);
      }
    }
    if (this.mode === 'christmas') this._renderChristmasScene();
    else this.renderer.render(this.scene, this.camera);
    /* v8.12 — optional inspection hook; normal model switches keep one rAF and
       expose renderMorphFrame() for a deterministic manual frame if needed. */
    if (typeof this.options.onMorphFrame === 'function') this.options.onMorphFrame(this, step);
    if (typeof this.options.onRenderFrame === 'function') this.options.onRenderFrame(step);
    if (this.mode === 'christmas' && this._shaderNeedsFallback && !this._christmasFallback) {
      /* onShaderError only sets the flag. Swap outside the compile callback,
         then redraw the base particles immediately so the first frame is not
         left black. If this also fails, the page retries in forced-fallback
         mode and never rolls back to the previous model. */
      this._shaderNeedsFallback = false;
      try {
        this._installChristmasFallback(this._shaderError || 'WEBGL_SHADER_LINK_FAILED');
        this._applyChristmasFallbackFrame(0);
        this._renderChristmasScene();
      } catch (fallbackErr) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[ParticleLab] Christmas fallback install/render failed:', fallbackErr && fallbackErr.stack ? fallbackErr.stack : fallbackErr);
        }
        throw fallbackErr;
      }
    }
    if (this._exit.active && this._exit.progress >= 1) this._finishExit(true);

    if (!this.reduced) {
      /* 9010 — mobile Christmas holds its crisp DPR and forced particle tier;
         the adaptive governor no longer trades resolution for fps here. */
      if (this.mobile && this.mode === 'christmas') {
        this._updateStats(step);
      } else if (this.mode === 'christmas') {
        /* Christmas is fill-rate bound: use real wall-clock samples, not the
           50 ms-capped simulation step, and its own faster quality ladder. */
        const rawDt = clamp(Number(this._lastRawFrameDt) || step, 0.001, 0.25);
        const next = stepChristmasQuality(this.quality, rawDt * 1000, rawDt);
        this.quality = next;
        if (next.changed) this._applyQuality();
        this._updateStats(rawDt);
      } else {
        const next = stepQuality(this.quality, step * 1000, step);
        this.quality = next;
        if (next.changed) this._applyQuality();
        this._updateStats(step);
      }
      if (this._mode === 'DISTURB' && this.time - this._lastMove > 1.6 && this.time > this._gatherUntil) {
        this._setMode('FLOW');
      }
      if (this._mode === 'GATHER' && this.time > this._gatherUntil && !this._longActive) {
        this._setMode('FLOW');
      }
    }
  }

  renderMorphFrame(step) {
    if (this._disposed || !this.renderer) return;
    this._renderFrame(Number.isFinite(step) ? step : 0);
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
        ? clamp01((this.mode === 'terrain'
          ? terrainStateDelta(this.currentState, this.targetState)
          : stateDelta(this.currentState, this.targetState)) * 8)
        : 0
    });
  }

  _requestRender() {
    if (this.reduced && !this._disposed) this._renderFrame(0);
  }

  /* Gate render frames while gestures are active. Returns true when this rAF
     may draw; otherwise the caller simply queues the next rAF. A small
     tolerance avoids halving a 60 Hz display because of (16.6 vs 16.67 ms)
     timestamp jitter. */
  _allowGestureFrame(now) {
    const interval = 1000 / Math.max(1, this._gestureFpsCap || 60);
    if (this._nextGestureFrameAt && now + 0.75 < this._nextGestureFrameAt) return false;
    if (!this._nextGestureFrameAt) {
      this._nextGestureFrameAt = now + interval;
    } else {
      do {
        this._nextGestureFrameAt += interval;
      } while (this._nextGestureFrameAt <= now);
    }
    return true;
  }

  _allowNoelFrame(now) {
    const interval = 1000 / Math.max(1, this.mobile ? 30 : 60);
    if (this._nextNoelFrameAt && now + 0.75 < this._nextNoelFrameAt) return false;
    if (!this._nextNoelFrameAt) {
      this._nextNoelFrameAt = now + interval;
    } else {
      do {
        this._nextNoelFrameAt += interval;
      } while (this._nextNoelFrameAt <= now);
    }
    return true;
  }

  _start() {
    if (this._running || this._disposed || this.reduced || !this._enabled || this._contextLost ||
        (typeof document !== 'undefined' && document.hidden)) return;
    this._running = true;
    this._lastFrame = performance.now();
    this._nextGestureFrameAt = 0;
    this._nextNoelFrameAt = 0;
    const tick = (now) => {
      if (!this._running) return;
      if (this.gestureActive) {
        if (!this._allowGestureFrame(now)) {
          this._raf = requestAnimationFrame(tick);
          return;
        }
      } else {
        this._nextGestureFrameAt = 0;
      }
      if (this.mode === 'christmas' && this._auroraNoel && !this.reduced) {
        if (!this._allowNoelFrame(now)) {
          this._raf = requestAnimationFrame(tick);
          return;
        }
      } else {
        this._nextNoelFrameAt = 0;
      }
      const rawDt = Math.max(0.001, (now - this._lastFrame) / 1000);
      const dt = clamp(rawDt, 0.001, 0.05);
      this._lastFrame = now;
      this._lastRawFrameDt = rawDt;
      this._renderFrame(dt);
      this._lastRawFrameDt = 0;
      if (this._running) this._raf = requestAnimationFrame(tick);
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
