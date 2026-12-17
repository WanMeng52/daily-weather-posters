/* ==========================================================================
   HJ.FORM V8.0bc · FROM EARTH TO HERE — transition state machine
   --------------------------------------------------------------------------
   Independent of the lab DOM and of Three.js so the cinematic intro can be
   reused by the future cover. It owns time, phases, first-visit session
   memory, skip / replay, reduced-motion fallback and error fallback.

   Four acts over 5.6 s:
     0.00–0.22  ASSEMBLE   particles gather into a slowly turning earth
     0.22–0.49  HOLD       the assembled globe stays readable (~1.51 s)
     0.49–0.68  APPROACH   camera closes in, sphere opens into local space
     0.68–1.00  TERRAIN    particles reform the accepted V4.9d.3 terrain
   No per-particle randomness lives here: the engine/shader own the visual
   interpolation, this module only drives validated timing.

   V4.9f cover contract (not implemented in V8.0bc; lab only):
     · keep the existing ENTER / 进入网站 button at bottom-centre as the
       primary entry, usable at any time during the animation;
     · gesture remains an independent, secondary, camera-off entry;
     · leaving the cover stops this intro and releases camera + render work;
     · keep existing navigation, music, theme and page-jump logic intact.
   ========================================================================== */

export const EARTH_DURATION_MS = 5600;
export const EARTH_PHASES = Object.freeze([
  Object.freeze({ id: 'assemble', label: '聚合为地球', start: 0, end: 0.22 }),
  Object.freeze({ id: 'hold', label: '地球停留', start: 0.22, end: 0.49 }),
  Object.freeze({ id: 'approach', label: '接近并展开', start: 0.49, end: 0.68 }),
  Object.freeze({ id: 'terrain', label: '重组为地形', start: 0.68, end: 1 })
]);
export const EARTH_STORAGE_KEY = 'hjform.particleLab.earthIntro.v1';

export const TERRAIN_CAMERA_YAW = -0.40;
export const TERRAIN_CAMERA_PITCH = 0.74;
export const EARTH_VERSION = '8.3.0';
/* V8.4.0: the earth/terrain hand-off is ~42% shorter. The cinematic ENTER
   intro (EARTH_DURATION_MS = 5600 above) keeps its own timing. */
export const SCENE_TRANSITION_MS = 1100;

/* Direct scene blend used by bidirectional switching: p=0 EARTH stable,
   p=1 TERRAIN stable. Camera, size, alpha and colour all use this same p. */
export function cameraRigBlend(p, fitDistance, earthDistance, yawEarth, pitchEarth, yawTerrain, pitchTerrain) {
  const t = clamp01(p);
  const e = Number.isFinite(fitDistance) ? fitDistance : 6.8;
  const d0 = Number.isFinite(earthDistance) ? earthDistance : 9.6;
  const lerp = (a, b) => a + (b - a) * t;
  return {
    camMix: t,
    yaw: lerp(Number.isFinite(yawEarth) ? yawEarth : TERRAIN_CAMERA_YAW, Number.isFinite(yawTerrain) ? yawTerrain : TERRAIN_CAMERA_YAW),
    pitch: lerp(Number.isFinite(pitchEarth) ? pitchEarth : 0.13, Number.isFinite(pitchTerrain) ? pitchTerrain : TERRAIN_CAMERA_PITCH),
    distance: lerp(d0, e),
    centerY: lerp(0.16, 0.30)
  };
}
/* Assembled globe diameter as a fraction of the limiting viewport dimension. */
export const EARTH_FRAME_FILL = 0.70;

export function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

export function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a || 1));
  return t * t * (3 - 2 * t);
}

export function phaseAt(progress) {
  const t = clamp01(progress);
  if (t < EARTH_PHASES[0].end) return EARTH_PHASES[0];
  if (t < EARTH_PHASES[1].end) return EARTH_PHASES[1];
  if (t < EARTH_PHASES[2].end) return EARTH_PHASES[2];
  return EARTH_PHASES[3];
}

/* Elapsed ms -> clamped progress + current act. */
export function progressAt(elapsedMs, durationMs = EARTH_DURATION_MS) {
  const total = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : EARTH_DURATION_MS;
  const progress = clamp01(Number(elapsedMs) / total);
  return { progress, phase: phaseAt(progress).id };
}

/* Camera rig blend shared by the engine and tests. camMix 0 is the wide
   earth shot, 1 is the exact accepted terrain framing. */
export function cameraMixAt(progress) {
  /* V8.0bc: the camera stays on the wide globe shot through the whole hold
     (0.22–0.49) and only starts blending towards the terrain rig after it. */
  return smoothstep(0.49, 0.97, clamp01(progress));
}

export function cameraRigAt(progress, fitDistance, earthDistance) {
  const mix = cameraMixAt(progress);
  const d = Number.isFinite(fitDistance) ? fitDistance : 6.8;
  const e = Number.isFinite(earthDistance) ? earthDistance : 9.6;
  const lerp = (a, b) => a + (b - a) * mix;
  return {
    camMix: mix,
    yaw: TERRAIN_CAMERA_YAW,
    pitch: lerp(0.13, TERRAIN_CAMERA_PITCH, mix),
    distance: lerp(e, d, mix),
    centerY: lerp(0.16, 0.30, mix)
  };
}

function defaultNow() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

function defaultRaf(cb) {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
  return setTimeout(() => cb(defaultNow()), 16);
}

function defaultCancel(id) {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
  else clearTimeout(id);
}

/* Storage is optional (private mode / Node tests). A session-only memory
   flag still guarantees "play once per session" when storage is unavailable. */
function safeStorage(storage) {
  return {
    get(key) {
      try { return storage && typeof storage.getItem === 'function' ? storage.getItem(key) : null; }
      catch (err) { return null; }
    },
    set(key, value) {
      try {
        if (storage && typeof storage.setItem === 'function') storage.setItem(key, value);
        return true;
      } catch (err) { return false; }
    }
  };
}

export class EarthIntro {
  constructor(options = {}) {
    this.duration = Number.isFinite(options.duration) && options.duration > 0
      ? options.duration
      : EARTH_DURATION_MS;
    this.reduced = !!options.reduced;
    this.storageKey = options.storageKey || EARTH_STORAGE_KEY;
    this.store = safeStorage(options.storage);
    this.now = typeof options.now === 'function' ? options.now : defaultNow;
    this.raf = typeof options.raf === 'function' ? options.raf : defaultRaf;
    this.cancel = typeof options.cancel === 'function' ? options.cancel : defaultCancel;
    this.onStart = typeof options.onStart === 'function' ? options.onStart : null;
    this.onFrame = typeof options.onFrame === 'function' ? options.onFrame : null;
    this.onDone = typeof options.onDone === 'function' ? options.onDone : null;

    this._playing = false;
    this._progress = 0;
    this._startedAt = 0;
    this._rafId = 0;
    this._memorySeen = false;
    this._reason = '';
    this._disposed = false;
    this._tick = (now) => this._frame(now);
  }

  _seen() {
    return this._memorySeen || !!this.store.get(this.storageKey);
  }

  _markSeen() {
    this._memorySeen = true;
    this.store.set(this.storageKey, '1');
  }

  shouldAutoPlay() {
    return !this._disposed && !this.reduced && !this._seen();
  }

  get playing() { return this._playing; }
  get progress() { return this._progress; }
  get reason() { return this._reason; }
  get state() {
    return {
      playing: this._playing,
      progress: this._progress,
      phase: phaseAt(this._progress).id,
      reason: this._reason,
      seen: this._seen(),
      reduced: this.reduced,
      disposed: this._disposed
    };
  }

  /* Returns true when the animation actually starts. A skipped start runs
     onDone('done') synchronously so the page can settle into stable terrain. */
  start(opts = {}) {
    if (this._disposed) return false;
    const force = !!opts.force;
    if (this._playing) return false;
    if (this.reduced) {
      this._progress = 1;
      this._finish('reduced');
      return false;
    }
    if (!force && this._seen()) {
      this._progress = 1;
      this._finish('seen');
      return false;
    }
    try {
      if (this.onStart && this.onStart() === false) {
        this._progress = 1;
        this._finish('fallback');
        return false;
      }
    } catch (err) {
      this._progress = 1;
      this._finish('error');
      return false;
    }
    this._markSeen();
    this._playing = true;
    this._reason = '';
    this._progress = 0;
    this._startedAt = this.now();
    this._emit(0);
    if (this._playing) this._rafId = this.raf(this._tick);
    return true;
  }

  replay() {
    return this.start({ force: true });
  }

  skip() {
    if (!this._playing) return false;
    this._cancelFrame();
    this._progress = 1;
    this._emit(1);
    if (this._playing) {
      this._playing = false;
      this._safeDone('skip');
    }
    return true;
  }

  pageHide(persisted) {
    if (this.playing) this.skip();
    if (!persisted) this.dispose();
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._playing = false;
    this._cancelFrame();
  }

  _cancelFrame() {
    if (this._rafId) {
      try { this.cancel(this._rafId); } catch (err) { /* ignore */ }
      this._rafId = 0;
    }
  }

  _emit(progress) {
    try {
      if (this.onFrame) this.onFrame(progress, phaseAt(progress).id);
    } catch (err) {
      this._cancelFrame();
      this._progress = 1;
      this._playing = false;
      this._safeDone('error');
    }
  }

  _safeDone(reason) {
    this._reason = reason;
    try {
      if (this.onDone) this.onDone(reason);
    } catch (err) { /* the page already owns the stable terrain fallback */ }
  }

  _frame(now) {
    this._rafId = 0;
    if (!this._playing || this._disposed) return;
    const elapsed = Math.max(0, Number(now) - this._startedAt);
    const { progress } = progressAt(elapsed, this.duration);
    this._progress = progress;
    this._emit(progress);
    if (!this._playing || this._disposed) return;
    if (progress >= 1) {
      this._playing = false;
      this._safeDone('complete');
      return;
    }
    this._rafId = this.raf(this._tick);
  }

  _finish(reason) {
    this._playing = false;
    this._cancelFrame();
    this._safeDone(reason);
  }
}
