/* HJ.FORM V4.9e — pure hand gesture decision logic.
 *
 * No DOM, no timers, no MediaPipe imports: everything here is deterministic
 * and unit-testable. The controller (gesture-controller.js) feeds raw
 * landmarks at a throttled cadence; this module normalises by hand scale,
 * smooths with time constants, applies hysteresis/dwell/cooldown and maps
 * the stable state to ParticleEngine.interact() commands.
 *
 * Pipeline per update:
 *   landmarks -> handMetrics (scale-normalised ratios)
 *             -> exponential smoothing (centers, finger ratios, thumb)
 *             -> raw pose -> dwell / hysteresis / cooldown -> stable label
 *             -> single / two hand mode arbitration -> commands
 *
 * Determinism: callers pass `now` (ms) and aspect (videoWidth / videoHeight).
 */

export const GESTURE_CONFIG = Object.freeze({
  /* Discretised recognition cadence (Hz); adaptive down to minHz. */
  baseHz: 18,
  minHz: 8,
  maxHz: 20,

  /* One Euro-free exponential smoothing time constants (seconds). */
  centerTau: 0.07,
  featureTau: 0.09,
  gapTau: 0.08,

  /* Scale-normalised finger extension ratios (tip-to-wrist / pip-to-wrist). */
  openEnter: 1.1,
  openExit: 1.02,
  openThumbEnter: 1.08,
  openThumbExit: 1.02,
  fistEnter: 0.9,
  fistExit: 0.98,

  /* Dwell + cooldown prevents jitter and rapid open/fist chatter (ms). */
  openConfirmMs: 110,
  fistConfirmMs: 120,
  cooldownMs: 260,
  unknownTimeoutMs: 260,

  /* Two-hand mode hysteresis and single-hand dropout tolerance (ms). */
  twoHandEnterMs: 150,
  twoHandExitMs: 240,
  handLostMs: 160,

  /* Hands smaller than this (wrist->middle MCP, normalised by frame height)
     are ignored: avoids noise from tiny/distant detections. */
  minHandScale: 0.045,

  /* Open-palm scatter amount range mapped from the mean finger ratio. */
  scatterMin: 0.55,
  scatterSpan: 0.35,
  scatterLevelEpsilon: 0.004,

  /* Fist emits gather once, then refreshes gently while held (ms). */
  gatherRefreshMs: 700,

  /* Single-hand rotation mapping (normalised frame units -> radians). */
  rotateDeadzone: 0.0035,
  rotateGain: 2.6,
  rotateMaxStep: 0.055,

  /* Two-hand pinch mapping (log gap ratio -> engine zoom delta). */
  gapDeadzoneRel: 0.012,
  zoomMaxStep: 0.32,

  /* Cross-scale scene switching (V8.0bc). Ordinary two-hand zoom lives inside
     [scenePrevRelease, sceneNextRelease]; a wider sustained spread (next) or
     close pinch (prev) is required, with dwell + cooldown + release latch so
     zooming never triggers a scene change. */
  sceneNextGapEnter: 0.86,
  sceneNextRelease: 0.64,
  scenePrevGapEnter: 0.14,
  scenePrevRelease: 0.26,
  sceneConfirmMs: 420,
  sceneCooldownMs: 1400
});

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finite(v, fallback) {
  return Number.isFinite(v) ? v : fallback;
}

function mergeConfig(overrides) {
  return { ...GESTURE_CONFIG, ...(overrides || {}) };
}

function easeAlpha(dtSeconds, tau) {
  if (!(dtSeconds > 0) || !(tau > 0)) return 1;
  return 1 - Math.exp(-dtSeconds / tau);
}

/* ------------------------------------------------------------ landmarks */

export function isValidHand(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 21) return false;
  for (let i = 0; i < 21; i += 1) {
    const p = landmarks[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  }
  return true;
}

export function distance(a, b, aspect) {
  const ax = aspect > 0 ? aspect : 1;
  return Math.hypot((a.x - b.x) * ax, a.y - b.y);
}

const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];
const PALM = [0, 5, 9, 13, 17];

/* Hand-proportion normalisation: ratios are scale invariant so a near or
   far hand produces the same pose classification. */
export function handMetrics(landmarks, aspect) {
  const ax = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const wrist = landmarks[0];
  const scale = Math.max(distance(wrist, landmarks[9], ax), 1e-4);
  const fingers = TIPS.map((tip, i) => {
    const tipDist = distance(landmarks[tip], wrist, ax);
    const pipDist = distance(landmarks[PIPS[i]], wrist, ax);
    return tipDist / Math.max(pipDist, 1e-4);
  });
  const thumbRatio =
    distance(landmarks[4], landmarks[17], ax) /
    Math.max(distance(landmarks[3], landmarks[17], ax), 1e-4);
  const mean = fingers.reduce((s, r) => s + r, 0) / fingers.length;
  let cx = 0;
  let cy = 0;
  for (const i of PALM) {
    cx += landmarks[i].x;
    cy += landmarks[i].y;
  }
  return {
    scale,
    fingers,
    thumbRatio,
    mean,
    center: { x: cx / PALM.length, y: cy / PALM.length }
  };
}

/* Raw (instantaneous) pose from the smoothed feature vector. `prev` selects
   the exit side of the hysteresis band. */
export function rawPose(metrics, prev, cfg) {
  const c = cfg || GESTURE_CONFIG;
  const fingers = metrics.fingers;
  if (!fingers || fingers.length < 4) return 'unknown';
  const isOpen = prev === 'open';
  const isFist = prev === 'fist';
  let openCount = 0;
  let closedCount = 0;
  for (let i = 0; i < 4; i += 1) {
    if (fingers[i] > (isOpen ? c.openExit : c.openEnter)) openCount += 1;
    if (fingers[i] < (isFist ? c.fistExit : c.fistEnter)) closedCount += 1;
  }
  const thumbOpen = metrics.thumbRatio > (isOpen ? c.openThumbExit : c.openThumbEnter);
  if (openCount >= 4 && thumbOpen) return 'open';
  if (closedCount >= 4) return 'fist';
  return 'unknown';
}

/* Recognition cadence from the render FPS: slow renderers are sampled at a
   lower frequency, fast ones up to maxHz. Pure and clamped. */
export function recognitionHzFor(fps, options) {
  const c = { ...GESTURE_CONFIG, ...(options || {}) };
  const f = Number.isFinite(fps) && fps > 0 ? fps : 60;
  let hz = Math.max(c.minHz, Math.min(c.maxHz, Math.round(f * 0.35)));
  if (f < 30) hz = Math.min(hz, 12);
  if (f < 20) hz = Math.min(hz, c.minHz);
  return hz;
}

/* ------------------------------------------------------------ tracker */

function zeroHand() {
  return {
    center: { x: 0, y: 0 },
    fingers: [0, 0, 0, 0],
    thumbRatio: 0,
    mean: 0,
    scale: 0
  };
}

function copyMetrics(m) {
  return {
    center: { x: m.center.x, y: m.center.y },
    fingers: m.fingers.slice(),
    thumbRatio: m.thumbRatio,
    mean: m.mean,
    scale: m.scale
  };
}

export class GestureTracker {
  constructor(overrides) {
    this.config = mergeConfig(overrides);
    this.reset();
  }

  reset() {
    this._smoothed = [];
    this._prevCenter = null;
    this._prevHandCount = 0;
    this._lastUpdate = 0;
    this._lastHandsAt = -Infinity;
    this._lastStableAt = -Infinity;
    this._handGone = true;

    this._label = 'none';
    this._candidate = 'none';
    this._candidateSince = 0;
    this._lastSwitch = -Infinity;

    this._twoActive = false;
    this._twoSince = -1;
    this._oneSince = -1;
    this._smoothedGap = 0;
    this._prevGap = 0;
    this._sceneLatch = '';
    this._sceneCandidate = '';
    this._sceneCandidateSince = 0;
    this._sceneLastAt = -Infinity;

    this._scatterActive = false;
    this._scatterLevel = -1;
    this._gatherActive = false;
    this._lastGatherAt = -Infinity;
    this._poseWasHand = false;

    this.pose = 'none';
    this.mode = 'idle';
    this.label = 'none';
    this.firstHand = null;
    this.twoHand = false;
  }

  _gap(smoothed, aspect) {
    if (smoothed.length < 2) return 0;
    return distance(smoothed[0].center, smoothed[1].center, aspect);
  }

  /**
   * @param {Array<Array<{x:number,y:number}>>} rawHands up to 2 landmark lists
   * @param {number} now monotonically increasing ms timestamp
   * @param {number} aspect videoWidth / videoHeight
   */
  update(rawHands, now, aspect) {
    const cfg = this.config;
    const t = Number.isFinite(now) ? now : 0;
    const ax = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const commands = [];
    const emit = (action, payload) => commands.push({ action, payload: payload || {} });

    const dtMs = this._lastUpdate > 0 ? Math.max(0, Math.min(t - this._lastUpdate, 250)) : 16;
    this._lastUpdate = t;

    const list = [];
    const raw = Array.isArray(rawHands) ? rawHands : [];
    for (let i = 0; i < raw.length && list.length < 2; i += 1) {
      if (!isValidHand(raw[i])) continue;
      const m = handMetrics(raw[i], ax);
      if (m.scale < cfg.minHandScale) continue;
      list.push(m);
    }
    /* MediaPipe may return two hands in either order; sort before smoothing
       so the left/right slots never swap between consecutive frames. */
    list.sort((a, b) => a.center.x - b.center.x || a.center.y - b.center.y);
    const handCount = list.length;

    /* --- smoothing ------------------------------------------------------ */
    const centerA = easeAlpha(dtMs / 1000, cfg.centerTau);
    const featureA = easeAlpha(dtMs / 1000, cfg.featureTau);
    if (this._smoothed.length !== handCount) {
      /* Hand set changed (0->1, 1->2, ...): re-seed from the current frame so
         a new hand never inherits another hand's history. */
      this._smoothed = list.map(copyMetrics);
    } else {
      for (let i = 0; i < handCount; i += 1) {
        const s = this._smoothed[i];
        const m = list[i];
        s.center.x += (m.center.x - s.center.x) * centerA;
        s.center.y += (m.center.y - s.center.y) * centerA;
        s.mean += (m.mean - s.mean) * featureA;
        s.thumbRatio += (m.thumbRatio - s.thumbRatio) * featureA;
        s.scale += (m.scale - s.scale) * featureA;
        for (let k = 0; k < 4; k += 1) {
          s.fingers[k] += (m.fingers[k] - s.fingers[k]) * featureA;
        }
      }
    }
    /* Stable left/right ordering so "hand 0" never swaps mid-gesture. */
    this._smoothed.sort((a, b) => a.center.x - b.center.x || a.center.y - b.center.y);
    const smoothed = this._smoothed;
    const centerNow = smoothed.length ? { x: smoothed[0].center.x, y: smoothed[0].center.y } : null;

    if (handCount > 0) {
      this._lastHandsAt = t;
      this._handGone = false;
      this._poseWasHand = true;
    }

    /* --- hand lost ------------------------------------------------------ */
    if (handCount === 0) {
      this._twoSince = -1;
      this._oneSince = -1;
      this._twoActive = false;
      this._prevGap = 0;
      this._smoothedGap = 0;
      this._prevCenter = null;
      this._prevHandCount = 0;
      this._gatherActive = false;
      this._sceneLatch = '';
      this._sceneCandidate = '';
      this._sceneCandidateSince = 0;
      if (!this._handGone && t - this._lastHandsAt >= cfg.handLostMs) {
        this._handGone = true;
        this._twoActive = false;
        this._candidate = 'none';
        this._candidateSince = t;
        this._label = 'none';
        this._lastSwitch = t;
        if (this._scatterActive || this._poseWasHand) emit('gather', {});
        this._scatterActive = false;
        this._scatterLevel = -1;
        this.pose = 'none';
        this.mode = 'idle';
        this.label = 'none';
        this.firstHand = null;
        this.twoHand = false;
      } else {
        this.mode = 'idle';
        this.label = 'none';
        this.firstHand = null;
        this.twoHand = false;
      }
      return {
        handCount: 0,
        pose: this._handGone ? 'none' : this.pose,
        mode: 'idle',
        label: 'none',
        twoHand: false,
        commands
      };
    }

    /* --- two-hand zoom arbitration -------------------------------------- */
    if (handCount === 2) {
      this._oneSince = -1;
      if (!this._twoActive) {
        if (this._twoSince < 0) this._twoSince = t;
        if (t - this._twoSince >= cfg.twoHandEnterMs) {
          this._twoActive = true;
          this._label = 'none';
          this._candidate = 'none';
          this._candidateSince = t;
          this._lastSwitch = t;
          this._scatterActive = false;
          this._scatterLevel = -1;
          this._gatherActive = false;
          this._smoothedGap = this._gap(smoothed, ax);
          this._prevGap = this._smoothedGap;
          this._prevCenter = null;
          /* A two-hand pinch always owns the scene: cancel any dissolve. */
          emit('gather', {});
          this.pose = 'two';
          this.mode = 'zoom';
          this.label = 'none';
          this.firstHand = null;
          this.twoHand = true;
          this._prevHandCount = 2;
          return { handCount: 2, pose: 'two', mode: 'zoom', label: 'none', twoHand: true, commands };
        }
        this.pose = 'transition';
        this.mode = 'idle';
        this.label = 'none';
        this.firstHand = null;
        this.twoHand = false;
        this._prevCenter = null;
        this._prevHandCount = 2;
        return { handCount: 2, pose: 'transition', mode: 'idle', label: 'none', twoHand: false, commands };
      }

      /* active two-hand: zoom is proportional to the smoothed gap change. */
      const rawGap = this._gap(smoothed, ax);
      const gapA = easeAlpha(dtMs / 1000, cfg.gapTau);
      if (!this._smoothedGap) this._smoothedGap = rawGap;
      this._smoothedGap += (rawGap - this._smoothedGap) * gapA;
      /* --- cross-scale arbitration: spread -> next scene, pinch -> prev --- */
      if (this._sceneLatch === 'next' && this._smoothedGap <= cfg.sceneNextRelease) this._sceneLatch = '';
      if (this._sceneLatch === 'prev' && this._smoothedGap >= cfg.scenePrevRelease) this._sceneLatch = '';
      const wantNext = this._sceneLatch !== 'next' && this._smoothedGap >= cfg.sceneNextGapEnter;
      const wantPrev = this._sceneLatch !== 'prev' && this._smoothedGap <= cfg.scenePrevGapEnter;
      const want = wantNext ? 'next' : (wantPrev ? 'prev' : '');
      if (want !== this._sceneCandidate) {
        this._sceneCandidate = want;
        this._sceneCandidateSince = t;
      }
      const sceneMode = want === 'next' || this._sceneLatch === 'next'
        ? 'sceneNext'
        : (want === 'prev' || this._sceneLatch === 'prev' ? 'scenePrev' : '');
      if (want && t - this._sceneCandidateSince >= cfg.sceneConfirmMs &&
          t - this._sceneLastAt >= cfg.sceneCooldownMs) {
        this._sceneLatch = want;
        this._sceneLastAt = t;
        this._sceneCandidate = 'none';
        this._sceneCandidateSince = t;
        this._prevGap = this._smoothedGap;
        emit(want === 'next' ? 'sceneNext' : 'scenePrev', { direction: want === 'next' ? 1 : -1 });
        this.pose = 'two';
        this.mode = want === 'next' ? 'sceneNext' : 'scenePrev';
        this.label = 'none';
        this.firstHand = null;
        this.twoHand = true;
        this._prevCenter = null;
        this._prevHandCount = 2;
        return { handCount: 2, pose: 'two', mode: this.mode, label: 'none', twoHand: true, commands };
      }
      if (sceneMode) {
        /* dwell / hold / latch: zoom is suppressed while the scene action
           is pending or latched, so one spread never both zooms and switches. */
        this._prevGap = this._smoothedGap;
        this.pose = 'two';
        this.mode = sceneMode;
        this.label = 'none';
        this.firstHand = null;
        this.twoHand = true;
        this._prevCenter = null;
        this._prevHandCount = 2;
        return { handCount: 2, pose: 'two', mode: sceneMode, label: 'none', twoHand: true, commands };
      }
      if (this._prevGap > 1e-4) {
        const rel = (this._smoothedGap - this._prevGap) / this._prevGap;
        if (Math.abs(rel) > cfg.gapDeadzoneRel) {
          const delta = clamp(Math.log(this._smoothedGap / this._prevGap) / Math.log(1.18), -cfg.zoomMaxStep, cfg.zoomMaxStep);
          if (Math.abs(delta) > 1e-4) {
            emit('zoom', { delta });
            this._prevGap = this._smoothedGap;
          }
        }
      } else {
        this._prevGap = this._smoothedGap;
      }
      this.pose = 'two';
      this.mode = 'zoom';
      this.label = 'none';
      this.firstHand = null;
      this.twoHand = true;
      this._prevCenter = null;
      this._prevHandCount = 2;
      return { handCount: 2, pose: 'two', mode: 'zoom', label: 'none', twoHand: true, commands };
    }

    /* handCount === 1 */
    this._twoSince = -1;
    if (this._twoActive) {
      if (this._oneSince < 0) this._oneSince = t;
      if (t - this._oneSince < cfg.twoHandExitMs) {
        this._prevCenter = null;
        this._prevHandCount = 1;
        return { handCount: 1, pose: 'two', mode: 'idle', label: 'none', twoHand: false, commands };
      }
      /* Exit hysteresis elapsed: fall back to single-hand control cleanly. */
      this._twoActive = false;
      this._oneSince = -1;
      this._prevGap = 0;
      this._smoothedGap = 0;
      this._label = 'none';
      this._candidate = 'none';
      this._candidateSince = t;
      this._lastSwitch = t;
      this._prevCenter = null;
    }

    /* --- single-hand pose: dwell + hysteresis + cooldown ---------------- */
    const s = smoothed[0];
    const rawLabel = rawPose(s, this._label, cfg);
    if (rawLabel !== this._candidate) {
      this._candidate = rawLabel;
      this._candidateSince = t;
    }
    if (rawLabel === 'unknown') {
      if (this._label !== 'none' && t - this._lastStableAt > cfg.unknownTimeoutMs) {
        this._label = 'none';
        this._lastStableAt = t;
      }
    } else if (rawLabel === this._label) {
      this._lastStableAt = t;
    } else {
      const confirm = rawLabel === 'open' ? cfg.openConfirmMs : cfg.fistConfirmMs;
      if (t - this._candidateSince >= confirm && t - this._lastSwitch >= cfg.cooldownMs) {
        this._label = rawLabel;
        this._lastSwitch = t;
        this._lastStableAt = t;
      }
    }

    /* --- map stable state to engine commands ---------------------------- */
    let acting = false;
    let mode = 'idle';
    if (this._label === 'open') {
      const amount = clamp(
        cfg.scatterMin + cfg.scatterSpan * ((s.mean - cfg.openEnter) / 0.45),
        0,
        1
      );
      if (!this._scatterActive || Math.abs(amount - this._scatterLevel) > cfg.scatterLevelEpsilon) {
        emit('scatter', { amount });
        this._scatterLevel = amount;
      }
      this._scatterActive = true;
      this._gatherActive = false;
      acting = true;
      mode = 'scatter';
    } else if (this._label === 'fist') {
      if (!this._gatherActive || t - this._lastGatherAt >= cfg.gatherRefreshMs) {
        emit('gather', {});
        this._lastGatherAt = t;
      }
      this._gatherActive = true;
      this._scatterActive = false;
      this._scatterLevel = -1;
      acting = true;
      mode = 'gather';
    } else {
      this._gatherActive = false;
      if (this._scatterActive) {
        emit('gather', {});
        this._scatterActive = false;
        this._scatterLevel = -1;
      }
    }

    /* Rotation is suppressed while a discrete pose is active so dissolve /
       gather always win the single-hand channel (fast switches never fight). */
    if (!acting && this._prevHandCount === 1 && this._prevCenter) {
      const dx = s.center.x - this._prevCenter.x;
      const dy = s.center.y - this._prevCenter.y;
      if (Math.abs(dx) >= cfg.rotateDeadzone || Math.abs(dy) >= cfg.rotateDeadzone) {
        emit('rotate', {
          dx: clamp(dx * cfg.rotateGain, -cfg.rotateMaxStep, cfg.rotateMaxStep),
          dy: clamp(dy * cfg.rotateGain, -cfg.rotateMaxStep, cfg.rotateMaxStep)
        });
        mode = 'rotate';
      }
    }

    this._prevCenter = centerNow;
    this._prevHandCount = 1;
    this.pose =
      this._label === 'open'
        ? 'open'
        : this._label === 'fist'
          ? 'fist'
          : rawLabel === 'unknown'
            ? 'none'
            : 'transition';
    this.mode = mode;
    this.label = this._label;
    this.firstHand = { x: s.center.x, y: s.center.y, scale: s.scale };
    this.twoHand = false;

    return {
      handCount: 1,
      pose: this.pose,
      mode,
      label: this.label,
      twoHand: false,
      commands
    };
  }
}
