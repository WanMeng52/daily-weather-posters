/* christmas-pointer.js — v9015 gesture mouse for the Christmas stage.
   Pure geometry + timing: no DOM, camera or MediaPipe dependency, so the
   exact finger-bend state machine can be replayed in Node tests.

   Point with a straight index finger (other three folded). The cursor follows
   the fingertip with light smoothing. Curl only the index finger to click;
   hold the curl to latch one click, straighten to release. */

export const CHRISTMAS_POINTER_CONFIG = Object.freeze({
  /* A pointing hand: index straight, at least two of the other fingers folded. */
  indexStraightEnter: 1.085,
  indexStraightExit: 1.05,
  otherFoldedMax: 1.035,
  minFoldedOthers: 2,
  /* A click is the transition from straight to bent, never the first frame. */
  indexBendEnter: 0.955,
  pointConfirmMs: 110,
  bendDwellMs: 65,
  releaseMs: 80,
  /* Follow the fingertip; never interpolate across a lost/reacquired hand. */
  smoothTauMs: 52,
  maxStepMs: 80,
  jumpReset: 0.2,
  handLostMs: 180,
  rangeMargin: 0.035,
});

export function christmasPointerSample(hand) {
  if (!hand || hand.length < 21) return null;
  const p = [0, 4, 5, 6, 8, 9, 10, 12, 13, 14, 16, 18, 20];
  for (const i of p) {
    const point = hand[i];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  }
  const dx = (a, b) => hand[a].x - hand[b].x;
  const dy = (a, b) => hand[a].y - hand[b].y;
  const dist = (a, b) => Math.hypot(dx(a, b), dy(a, b));
  const ratio = (tip, pip) => dist(tip, 0) / Math.max(dist(pip, 0), 1e-4);
  /* Mirror X so the visible cursor moves in the same direction as the hand. */
  return {
    x: 1 - hand[8].x,
    y: hand[8].y,
    indexExt: ratio(8, 6),
    midExt: ratio(12, 10),
    ringExt: ratio(16, 14),
    pinkyExt: ratio(20, 18),
  };
}

export class ChristmasPointer {
  constructor(config = {}) {
    this.config = { ...CHRISTMAS_POINTER_CONFIG, ...config };
    this.reset();
  }

  reset() {
    this.phase = 'idle';
    this.x = NaN;
    this.y = NaN;
    this.pointing = false;
    this.pointSince = -Infinity;
    this.bendSince = -Infinity;
    this.releaseSince = -Infinity;
    this.lastClickAt = -Infinity;
    this.lastSeenAt = -Infinity;
    this.lastNow = -Infinity;
    this.armed = false;
    this.clickCount = 0;
    this.hovering = false;
  }

  _foldedCount(sample) {
    let folded = 0;
    if (sample.midExt < this.config.otherFoldedMax) folded += 1;
    if (sample.ringExt < this.config.otherFoldedMax) folded += 1;
    if (sample.pinkyExt < this.config.otherFoldedMax) folded += 1;
    return folded;
  }

  _snapshot(now, clicked = false) {
    const pressed = this.phase === 'bending' || this.phase === 'latched';
    let progress = 0;
    if (this.phase === 'bending') {
      progress = Math.max(0, Math.min(1, (now - this.bendSince) / this.config.bendDwellMs));
    } else if (this.phase === 'latched') {
      progress = 1;
    }
    return {
      active: this.pointing && Number.isFinite(this.x) && Number.isFinite(this.y),
      phase: this.phase,
      armed: this.armed,
      pressed,
      progress,
      x: this.x,
      y: this.y,
      clicked,
      clickCount: this.clickCount,
      pointing: this.pointing,
    };
  }

  /* sample: {x,y,indexExt,midExt,ringExt,pinkyExt} from christmasPointerSample.
     now: milliseconds on a monotonic clock. Returns the renderable state. */
  update(sample, now) {
    const c = this.config;
    const t = Number.isFinite(now) ? now : 0;
    this.lastNow = t;
    if (!sample || !Number.isFinite(sample.x) || !Number.isFinite(sample.y) || !Number.isFinite(sample.indexExt)) {
      /* Dropout: hide at once so a stale reticle never looks clickable. Keep
         the last point briefly so a single lost inference does not jerk aim. */
      if (t - this.lastSeenAt > c.handLostMs) this.reset();
      this.pointing = false;
      this.armed = false;
      this.hovering = false;
      this.phase = 'idle';
      return this._snapshot(t);
    }

    const dt = Math.max(0, Math.min(c.maxStepMs, Number.isFinite(this.lastSeenAt) && this.lastSeenAt > 0 ? t - this.lastSeenAt : 0));
    const reacquired = this.lastSeenAt < 0 || t - this.lastSeenAt > c.handLostMs || !Number.isFinite(this.x);
    this.lastSeenAt = t;
    const sx = Math.max(-c.rangeMargin, Math.min(1 + c.rangeMargin, sample.x));
    const sy = Math.max(-c.rangeMargin, Math.min(1 + c.rangeMargin, sample.y));
    if (reacquired || Math.hypot(sx - this.x, sy - this.y) > c.jumpReset) {
      this.x = sx;
      this.y = sy;
    } else {
      const alpha = 1 - Math.exp(-dt / c.smoothTauMs);
      this.x += (sx - this.x) * alpha;
      this.y += (sy - this.y) * alpha;
    }

    const foldedEnough = this._foldedCount(sample) >= c.minFoldedOthers;
    const isBending = this.phase === 'bending' || this.phase === 'latched';
    const curling = this.phase === 'tracking' && this.armed && sample.indexExt <= c.indexBendEnter;
    const indexStraight = sample.indexExt >= (this.pointing ? c.indexStraightExit : c.indexStraightEnter);
    /* Once armed, the bent finger keeps driving the same cursor: straighten
       to release, never drop the hand just because the index is curled. */
    const canPoint = foldedEnough && (indexStraight || isBending || curling);
    const wasPointing = this.pointing;
    this.pointing = canPoint;

    if (!this.pointing) {
      this.armed = false;
      this.pointSince = -Infinity;
      this.bendSince = -Infinity;
      this.releaseSince = -Infinity;
      this.hovering = false;
      this.phase = 'idle';
      return this._snapshot(t);
    }

    if (reacquired || !wasPointing) {
      this.pointSince = t;
      this.armed = false;
      this.phase = 'tracking';
      this.bendSince = -Infinity;
      this.releaseSince = -Infinity;
    }
    this.hovering = true;

    switch (this.phase) {
      case 'tracking': {
        if (!this.armed && t - this.pointSince >= c.pointConfirmMs) this.armed = true;
        if (this.armed && sample.indexExt <= c.indexBendEnter) {
          this.phase = 'bending';
          this.armed = false;
          this.bendSince = t;
          this.releaseSince = -Infinity;
        }
        break;
      }
      case 'bending': {
        /* The click fires after a short dwell so a one-frame landmark glitch
           does not unpack a gift. Straightening during the dwell cancels the
           press instead of clicking late; a real click latches below. */
        if (indexStraight) {
          this.phase = 'tracking';
          this.pointSince = t;
          this.armed = false;
          this.bendSince = -Infinity;
        } else if (t - this.bendSince >= c.bendDwellMs) {
          this.phase = 'latched';
          this.clickCount += 1;
          this.lastClickAt = t;
          return this._snapshot(t, true);
        }
        break;
      }
      case 'latched': {
        if (indexStraight) {
          if (this.releaseSince < 0) this.releaseSince = t;
          if (t - this.releaseSince >= c.releaseMs) {
            this.phase = 'tracking';
            this.pointSince = t;
            this.armed = false;
            this.releaseSince = -Infinity;
          }
        } else {
          this.releaseSince = -Infinity;
        }
        break;
      }
      default:
        this.phase = 'tracking';
    }
    return this._snapshot(t);
  }
}
