/**
 * HJ.FORM · SPATIAL STUDIO V1.1 — pinch gesture interpreter (pure).
 *
 * Consumes the 21 compact landmarks already produced by the particle lab's
 * GestureController. It does not load or run a recogniser. Screen mapping and
 * debounce live here so the thresholds can be checked without a camera.
 */

export const PINCH_DEFAULTS = Object.freeze({
  enterRatio: 0.36,
  exitRatio: 0.52,
  enterDebounceMs: 90,
  releaseDebounceMs: 80,
  lossGraceMs: 240
});

const INDEX_TIP = 8;
const THUMB_TIP = 4;
const WRIST = 0;
const MIDDLE_MCP = 9;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

function distance(a, b) {
  return Math.hypot((Number(a.x) || 0) - (Number(b.x) || 0), (Number(a.y) || 0) - (Number(b.y) || 0));
}

/** Mirror the selfie image so the hand and the pointer move in the same direction. */
export function mapLandmarkToViewport(landmark) {
  return {
    x: clamp01(1 - (Number(landmark && landmark.x) || 0)),
    y: clamp01(Number(landmark && landmark.y) || 0)
  };
}

export function pinchMetrics(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return null;
  const palm = Math.max(0.02, distance(landmarks[WRIST], landmarks[MIDDLE_MCP]));
  const gap = distance(landmarks[THUMB_TIP], landmarks[INDEX_TIP]);
  const index = mapLandmarkToViewport(landmarks[INDEX_TIP]);
  const thumb = mapLandmarkToViewport(landmarks[THUMB_TIP]);
  const middle = {
    x: (index.x + thumb.x) / 2,
    y: (index.y + thumb.y) / 2
  };
  return {
    ratio: gap / palm,
    gap,
    palm,
    hover: index,
    pinch: middle
  };
}

/**
 * Debounced open ↔ pinch state machine.
 * update(landmarks|null, now) returns { phase, events, pointer, ratio }.
 * Events: hover | start | move | end | cancel. A missing hand for longer than
 * lossGraceMs cancels an active pinch; it never invents an end/commit event.
 */
export class PinchTracker {
  constructor(options = {}) {
    this.config = { ...PINCH_DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.phase = 'open';
    this.pressSince = 0;
    this.releaseSince = 0;
    this.lastSeen = -Infinity;
    this.lastPointer = null;
    this.lastRatio = null;
  }

  get pinching() {
    return this.phase === 'pinch';
  }

  /** Cancel any partial press or active pinch and return a cancel event if needed. */
  cancel(reason = 'manual') {
    const wasPinching = this.phase === 'pinch';
    this.reset();
    return wasPinching ? { type: 'cancel', reason } : null;
  }

  update(landmarks, now = Date.now()) {
    const t = Number.isFinite(now) ? now : Date.now();
    const metrics = pinchMetrics(landmarks);
    if (!metrics) {
      this.pressSince = 0;
      if (this.phase === 'pinch' && t - this.lastSeen > this.config.lossGraceMs) {
        this.reset();
        return { phase: 'open', events: [{ type: 'cancel', reason: 'lost' }], pointer: null, ratio: null };
      }
      return { phase: this.phase, events: [], pointer: this.lastPointer, ratio: this.lastRatio };
    }

    this.lastSeen = t;
    this.lastRatio = metrics.ratio;
    const events = [];

    if (this.phase === 'open') {
      this.lastPointer = metrics.hover;
      if (metrics.ratio <= this.config.enterRatio) {
        if (!this.pressSince) this.pressSince = t;
        if (t - this.pressSince >= this.config.enterDebounceMs) {
          this.phase = 'pinch';
          this.pressSince = 0;
          this.releaseSince = 0;
          this.lastPointer = metrics.pinch;
          events.push({ type: 'start', pointer: { ...metrics.pinch } });
        }
      } else {
        this.pressSince = 0;
        if (metrics.ratio > this.config.exitRatio) events.push({ type: 'hover', pointer: { ...metrics.hover } });
      }
    } else {
      this.lastPointer = metrics.pinch;
      if (metrics.ratio >= this.config.exitRatio) {
        if (!this.releaseSince) this.releaseSince = t;
        if (t - this.releaseSince >= this.config.releaseDebounceMs) {
          this.reset();
          events.push({ type: 'end', pointer: { ...metrics.pinch } });
          return { phase: 'open', events, pointer: null, ratio: metrics.ratio };
        }
      } else {
        this.releaseSince = 0;
        events.push({ type: 'move', pointer: { ...metrics.pinch } });
      }
    }

    return { phase: this.phase, events, pointer: this.lastPointer, ratio: metrics.ratio };
  }
}
