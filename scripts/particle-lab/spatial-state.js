/* ==========================================================================
   HJ.FORM V8.0bc · MULTISCALE TERRAIN FIELD — unified spatial state machine
   --------------------------------------------------------------------------
   EARTH, REGION and TERRAIN are three persistent scenes. This module owns the scene
   state, the unified command vocabulary, transition timing/cancellation and
   error fallback. It is DOM / Three.js independent so the same commands can
   be reused by future NATION / REGION / LOCAL scenes and by a voice layer.

   Progress convention: 0 = assembled EARTH, 0.5 = REGION, 1 = settled TERRAIN.
   A transition may be reversed at any moment from its current progress, so
   repeated switching never snaps or leaks. NATION / LOCAL are
   reserved names only; no fake geographic model is created in this round.
   ========================================================================== */

export const SPATIAL_VERSION = '8.3.0';

export const SCENES = Object.freeze({
  EARTH: 'EARTH',
  REGION: 'REGION',
  TERRAIN: 'TERRAIN'
});

export const SCENE_ORDER = Object.freeze([SCENES.EARTH, SCENES.REGION, SCENES.TERRAIN]);

/* Reserved extension points. They intentionally have no implementation. */
export const RESERVED_SCENES = Object.freeze(['NATION', 'LOCAL']);

export const SCENE_BY_COMMAND = Object.freeze({
  earth: SCENES.EARTH,
  returnEarth: SCENES.EARTH,
  region: SCENES.REGION,
  enterRegion: SCENES.REGION,
  terrain: SCENES.TERRAIN,
  enterTerrain: SCENES.TERRAIN
});

export const DEFAULT_SCENE_DURATION_MS = 1900;
export const MIN_SCENE_DURATION_MS = 1500;
export const MAX_SCENE_DURATION_MS = 2500;

export function normalizeScene(value) {
  if (value === SCENES.EARTH || value === SCENES.REGION || value === SCENES.TERRAIN) return value;
  if (typeof value === 'string') {
    const fromCommand = SCENE_BY_COMMAND[value];
    if (fromCommand) return fromCommand;
    const upper = value.toUpperCase();
    if (upper === SCENES.EARTH || upper === SCENES.REGION || upper === SCENES.TERRAIN) return upper;
  }
  return null;
}

/* Normalised dual-hand gap (0 = hands together, 1 = arms open). Frame-rate
   independent smoothing used by both the gesture tracker and tests. */
export function approach(current, target, dtSeconds, tauSeconds) {
  const c = Number.isFinite(current) ? current : 0;
  const t = Number.isFinite(target) ? target : c;
  const dt = Math.max(0, Number(dtSeconds) || 0);
  const tau = Number.isFinite(tauSeconds) && tauSeconds > 0 ? tauSeconds : 0.08;
  return c + (t - c) * (1 - Math.exp(-dt / tau));
}

export function sceneProgressOf(scene) {
  if (scene === SCENES.EARTH) return 0;
  if (scene === SCENES.REGION) return 0.5;
  return 1;
}

export function nextScene(scene) {
  const i = SCENE_ORDER.indexOf(scene);
  return SCENE_ORDER[Math.min(SCENE_ORDER.length - 1, Math.max(0, i) + 1)];
}

export function prevScene(scene) {
  const i = SCENE_ORDER.indexOf(scene);
  return SCENE_ORDER[Math.max(0, Math.min(SCENE_ORDER.length - 1, i) - 1)];
}

export function sceneDistance(progress) {
  const p = Math.min(1, Math.max(0, Number(progress) || 0));
  return 1 - Math.sin(p * Math.PI / 2);
}

export class SpatialMachine {
  constructor(options = {}) {
    const initial = normalizeScene(options.scene) || SCENES.TERRAIN;
    const target = normalizeScene(options.target) || initial;
    const duration = Number.isFinite(options.duration)
      ? Math.min(MAX_SCENE_DURATION_MS, Math.max(MIN_SCENE_DURATION_MS, options.duration))
      : DEFAULT_SCENE_DURATION_MS;
    this.reduced = !!options.reduced;
    this.duration = duration;
    this.onChange = typeof options.onChange === 'function' ? options.onChange : null;
    this._scene = initial;             // settled scene, or origin while moving
    this._target = target;
    this._progress = sceneProgressOf(target);
    this._transitioning = initial !== target;
    this._reason = '';
    this._cancelled = false;
    this._disposed = false;
    this._emit();
  }

  get scene() { return this._transitioning ? this._scene : this._target; }
  get target() { return this._target; }
  get transitioning() { return this._transitioning; }
  get progress() { return this._progress; }
  get direction() {
    if (!this._transitioning) return 0;
    return sceneProgressOf(this._target) > sceneProgressOf(this._scene) ? 1 : -1;
  }
  get state() {
    return {
      version: SPATIAL_VERSION,
      scene: this.scene,
      target: this._target,
      transitioning: this._transitioning,
      progress: this._progress,
      stage: this._progress * 2,
      direction: this.direction,
      duration: this.duration,
      reduced: this.reduced,
      cancelled: this._cancelled,
      reason: this._reason
    };
  }

  /* Unified command entry. Accepts a scene name or a command alias. */
  go(value, opts = {}) {
    if (this._disposed) return false;
    const next = normalizeScene(value);
    if (!next) return false;
    const instant = !!opts.instant ||
      (opts.animate === false) ||
      (this.reduced && opts.allowReduced !== true);
    const from = this.scene;
    if (!this._transitioning && next === this._target) {
      if (instant && this._progress !== sceneProgressOf(next)) {
        this._progress = sceneProgressOf(next);
        this._emit();
      }
      return false;
    }
    if (instant) {
      this._scene = next;
      this._target = next;
      this._progress = sceneProgressOf(next);
      this._transitioning = false;
      this._reason = opts.reason || (this.reduced ? 'reduced' : 'instant');
      this._emit();
      return true;
    }
    /* Retarget or reverse from the current progress: continuous, no snap. */
    const reversing = this._transitioning && next === this._scene;
    this._scene = from;                // origin stays the scene we are leaving
    this._target = next;
    this._transitioning = true;
    this._cancelled = reversing;
    this._reason = reversing ? 'cancel' : (opts.reason || 'command');
    this._emit();
    return true;
  }

  cancel() {
    if (!this._transitioning || this._disposed) return false;
    const origin = this._scene;
    if (this._target === origin) return false;
    this._target = origin;
    this._cancelled = true;
    this._reason = 'cancel';
    this._emit();
    return true;
  }

  skip() {
    if (!this._transitioning || this._disposed) return false;
    this._progress = sceneProgressOf(this._target);
    this._scene = this._target;
    this._transitioning = false;
    this._reason = 'skip';
    this._emit();
    return true;
  }

  /* Error fallback: settle immediately on the target scene. */
  fail(reason = 'error') {
    if (this._disposed) return false;
    const changed = this._transitioning;
    this._scene = this._target;
    this._progress = sceneProgressOf(this._target);
    this._transitioning = false;
    this._reason = reason;
    if (changed) this._emit();
    return changed;
  }

  /* Advance by dt milliseconds. Returns true when the state changed. */
  tick(dtMs) {
    if (this._disposed || !this._transitioning) return false;
    const dt = Math.max(0, Number(dtMs) || 0);
    const goal = sceneProgressOf(this._target);
    const span = Math.max(1, this.duration) / Math.max(1e-4, Math.abs(goal - this._progress));
    const rate = dt / this.duration;
    if (goal > this._progress) this._progress = Math.min(goal, this._progress + rate);
    else this._progress = Math.max(goal, this._progress - rate);
    void span;
    if (Math.abs(goal - this._progress) < 1e-5) {
      this._progress = goal;
      this._scene = this._target;
      this._transitioning = false;
      this._reason = this._cancelled ? 'cancel' : 'complete';
    }
    this._emit();
    return true;
  }

  setReduced(reduced) {
    this.reduced = !!reduced;
    if (this.reduced && this._transitioning) return this.fail('reduced');
    return false;
  }

  dispose() {
    this._disposed = true;
  }

  _emit() {
    if (!this.onChange) return;
    try { this.onChange(this.state); } catch (err) { /* caller owns fallback */ }
  }
}
