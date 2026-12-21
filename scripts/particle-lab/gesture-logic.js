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
  /* Recognition cadence is independent from rendering. The controller
     measures inference latency and adapts inside [minHz, maxHz]. */
  baseHz: 24,
  minHz: 12,
  maxHz: 30,

  /* Lightweight adaptive exponential smoothing time constants (seconds).
     Static hands get the slower/stiller tau; fast motion blends towards the
     faster tau so control stays responsive without jitter. */
  centerTau: 0.085,
  featureTau: 0.11,
  gapTau: 0.12,
  centerTauStill: 0.135,
  centerTauFast: 0.038,
  featureTauStill: 0.155,
  featureTauFast: 0.055,
  gapTauStill: 0.17,
  gapTauFast: 0.065,
  centerSpeedStill: 0.12,
  centerSpeedFast: 1.0,
  featureSpeedStill: 0.5,
  featureSpeedFast: 2.5,
  gapSpeedStill: 0.05,
  gapSpeedFast: 0.45,

  /* MediaPipe's handedness score is a left/right classification score, not a
     landmark detection score. Keep only a very low sanity gate so a valid
     near/far hand is not repeatedly discarded; pose geometry is protected by
     the hysteresis/dwell state machine below. */
  minConfidence: 0.1,
  poseConfidenceMin: 0.06,
  poseConfidenceSpan: 0.25,
  maxCenterStep: 0.12,

  /* Scale-normalised finger extension ratios (tip-to-wrist / pip-to-wrist). */
  openEnter: 1.1,
  openExit: 1.02,
  openThumbEnter: 1.08,
  openThumbExit: 1.02,
  fistEnter: 0.9,
  fistExit: 0.98,

  /* Dwell + cooldown prevents jitter and rapid open/fist chatter (ms). */
  openConfirmMs: 180,
  fistConfirmMs: 200,
  cooldownMs: 420,
  unknownTimeoutMs: 320,

  /* Two-hand mode hysteresis and single-hand dropout tolerance (ms). */
  twoHandEnterMs: 180,
  twoHandExitMs: 320,
  handLostMs: 300,

  /* Hands smaller than this (wrist->middle MCP, normalised by frame height)
     are ignored: avoids noise from tiny/distant detections. */
  minHandScale: 0.045,

  /* Open-palm scatter amount range mapped from the mean finger ratio. */
  scatterMin: 0.55,
  scatterSpan: 0.35,
  scatterLevelEpsilon: 0.01,

  /* Fist emits gather once, then refreshes gently while held (ms). */
  gatherRefreshMs: 1000,

  /* Single-hand rotation mapping (normalised frame units -> radians). */
  rotateDeadzone: 0.0045,
  rotateGain: 2.3,
  rotateMaxStep: 0.05,

  /* Two-hand pinch mapping (log gap ratio -> engine zoom delta). */
  gapDeadzoneRel: 0.018,
  zoomMaxStep: 0.26,

  /* Distance normalisation: express two-hand spacing in palm-length units
     (relative to a typical 640x480 palm) so moving nearer/farther does not
     change the gesture scale. The factor is clamped for stability. */
  referenceHandScale: 0.16,
  gapScaleMin: 0.85,
  gapScaleMax: 1.3,
  rotateScaleMin: 0.7,
  rotateScaleMax: 1.5,

  /* Cross-scale scene switching (V8.0bc). Ordinary two-hand zoom lives inside
     [scenePrevRelease, sceneNextRelease]; a wider sustained spread (next) or
     close pinch (prev) is required, with dwell + cooldown + release latch so
     zooming never triggers a scene change. */
  sceneNextGapEnter: 0.88,
  sceneNextRelease: 0.66,
  scenePrevGapEnter: 0.12,
  scenePrevRelease: 0.24,
  sceneConfirmMs: 520,
  sceneCooldownMs: 1600,

  /* V8.4.0 — V-sign model navigation. Index + middle extended and spread,
     ring + pinky folded; hold until armed, then a deliberate swipe chooses
     the next (up/left) or previous (right/down) registered model. This is
     read from the same landmarks as pose/scale, never a second recognizer. */
  vExtendEnter: 1.12,
  vExtendExit: 1.045,
  vFoldEnter: 0.98,
  vFoldExit: 1.045,
  vSpreadEnter: 0.26,
  vSpreadExit: 0.20,
  vHoldMs: 400,
  vReleaseMs: 170,
  vSwipeThreshold: 1.02,
  vAxisDominance: 1.25,
  vCooldownMs: 560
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

function smoothStep(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function adaptiveTau(still, fast, speed, stillSpeed, fastSpeed) {
  const span = Math.max(1e-6, fastSpeed - stillSpeed);
  return still + (fast - still) * smoothStep((speed - stillSpeed) / span);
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

/* V-sign gate with a narrow hysteresis band. The landmark spread keeps a
   loosely held pair of fingers from being mistaken for a pointing pose. */
export function isVPose(landmarks, metrics, aspect, prevActive, cfg) {
  const c = cfg || GESTURE_CONFIG;
  if (!Array.isArray(landmarks) || landmarks.length < 21 || !metrics || !metrics.fingers) return false;
  const fingers = metrics.fingers;
  const extend = prevActive ? c.vExtendExit : c.vExtendEnter;
  const fold = prevActive ? c.vFoldExit : c.vFoldEnter;
  if (!(fingers[0] > extend && fingers[1] > extend)) return false;
  if (!(fingers[2] < fold && fingers[3] < fold)) return false;
  const spread = distance(landmarks[8], landmarks[12], aspect) / Math.max(metrics.scale, 1e-4);
  return spread > (prevActive ? c.vSpreadExit : c.vSpreadEnter);
}

/* Confidence for the *raw* pose classification. Only used to suppress
   borderline detections; the dwell/cooldown state machine still owns the
   stable label. A value <= 0.2 means the landmark ratios sit within ~5% of
   the classification threshold. */
export function poseConfidence(metrics, label, prev, cfg) {
  const c = cfg || GESTURE_CONFIG;
  const fingers = metrics && metrics.fingers;
  if (!fingers || fingers.length < 4) return 0;
  const span = c.poseConfidenceSpan > 0 ? c.poseConfidenceSpan : 0.25;
  let margin = 1;
  if (label === 'open') {
    const openTh = prev === 'open' ? c.openExit : c.openEnter;
    const thumbTh = prev === 'open' ? c.openThumbExit : c.openThumbEnter;
    for (let i = 0; i < 4; i += 1) {
      margin = Math.min(margin, (fingers[i] - openTh) / span);
    }
    margin = Math.min(margin, (metrics.thumbRatio - thumbTh) / span);
  } else if (label === 'fist') {
    const fistTh = prev === 'fist' ? c.fistExit : c.fistEnter;
    for (let i = 0; i < 4; i += 1) {
      margin = Math.min(margin, (fistTh - fingers[i]) / span);
    }
  } else {
    return 0;
  }
  return clamp(margin, 0, 1);
}

/* Kept for API compatibility: the controller now schedules by measured
   inference latency instead of deriving a cadence from the render FPS. */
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

/* Match current detections to the previous slots by centre distance. This
   prevents the left/right slots from swapping when two hands cross. */
function matchTwoSlots(prev, list, aspect) {
  const d00 =
    distance(prev[0].center, list[0].center, aspect) +
    distance(prev[1].center, list[1].center, aspect);
  const d01 =
    distance(prev[0].center, list[1].center, aspect) +
    distance(prev[1].center, list[0].center, aspect);
  return d00 <= d01 ? [0, 1] : [1, 0];
}

function nearestSlot(prev, m, aspect) {
  if (prev.length < 2) return 0;
  return distance(prev[0].center, m.center, aspect) <= distance(prev[1].center, m.center, aspect) ? 0 : 1;
}

/* Mutate an existing smoothed slot in place. The per-sample centre clamp
   stops a single noisy detection from throwing the model around. The time
   constants adapt to motion speed: slower when still (suppresses landmark
   jitter), faster when the hand moves (keeps control responsive). */
function smoothInto(slot, m, dtSeconds, ax, cfg) {
  const step = distance(m.center, slot.center, ax);
  const centerSpeed = dtSeconds > 0 ? step / dtSeconds : 0;
  const centerTau = adaptiveTau(
    cfg.centerTauStill,
    cfg.centerTauFast,
    centerSpeed,
    cfg.centerSpeedStill,
    cfg.centerSpeedFast
  );
  let featureDelta = Math.max(
    Math.abs(m.mean - slot.mean),
    Math.abs(m.thumbRatio - slot.thumbRatio)
  );
  for (let k = 0; k < 4; k += 1) {
    featureDelta = Math.max(featureDelta, Math.abs(m.fingers[k] - slot.fingers[k]));
  }
  const featureSpeed = dtSeconds > 0 ? featureDelta / dtSeconds : 0;
  const featureTau = adaptiveTau(
    cfg.featureTauStill,
    cfg.featureTauFast,
    featureSpeed,
    cfg.featureSpeedStill,
    cfg.featureSpeedFast
  );
  const centerA = easeAlpha(dtSeconds, centerTau);
  const featureA = easeAlpha(dtSeconds, featureTau);
  const maxStep = cfg.maxCenterStep > 0 ? cfg.maxCenterStep : 0.12;
  const dx = clamp(m.center.x - slot.center.x, -maxStep, maxStep);
  const dy = clamp(m.center.y - slot.center.y, -maxStep, maxStep);
  slot.center.x += dx * centerA;
  slot.center.y += dy * centerA;
  slot.mean += (m.mean - slot.mean) * featureA;
  slot.thumbRatio += (m.thumbRatio - slot.thumbRatio) * featureA;
  slot.scale += (m.scale - slot.scale) * featureA;
  for (let k = 0; k < 4; k += 1) {
    slot.fingers[k] += (m.fingers[k] - slot.fingers[k]) * featureA;
  }
  return slot;
}

export class GestureTracker {
  constructor(overrides) {
    this.config = mergeConfig(overrides);
    this.explodeMode = false;
    this.reset();
  }

  /* Pavilion-only EXPLODE mode. It is deliberately a tracker mode rather than
     a second recognizer: the existing landmarks, pose classifier, smoothing
     and loss timers remain the single source of truth. */
  setExplodeMode(on) {
    const next = !!on;
    if (this.explodeMode === next) return;
    this.explodeMode = next;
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
    this._resetVSign();
  }

  _resetVSign() {
    this._vActive = false;
    this._vSeenAt = -Infinity;
    this._vSince = 0;
    this._vArmed = false;
    this._vAnchor = null;
    this._vSwiped = false;
    this._vLastSwipeAt = -Infinity;
    this._vSettleSince = 0;
  }

  /* Reads the V shape from the same smoothed features used by open/fist.
     The pointer is the smoothed palm centre in the visible (mirrored) x
     orientation; displacement is divided by palm scale so near/far hands
     need the same travel. One completed swipe emits one command. */
  _updateVSign(landmarks, metrics, t, aspect, cfg, emit) {
    const idle = { active: false, armed: false, fired: 0, mode: 'idle', progress: 0 };
    const ok = isVPose(landmarks, metrics, aspect, this._vActive, cfg);
    if (!ok) {
      if (this._vActive && t - this._vSeenAt <= cfg.vReleaseMs) {
        return {
          active: true,
          armed: this._vArmed,
          fired: 0,
          mode: this._vSwiped ? 'vArmed' : (this._vArmed ? 'vArmed' : 'vHold'),
          progress: this._vArmed ? 1 : clamp((t - this._vSince) / cfg.vHoldMs, 0, 1),
          grace: true
        };
      }
      this._resetVSign();
      return idle;
    }
    this._vSeenAt = t;
    if (!this._vActive) {
      this._vActive = true;
      this._vSince = t;
      this._vArmed = false;
      this._vSwiped = false;
      this._vAnchor = { x: metrics.center.x, y: metrics.center.y, scale: metrics.scale };
      this._vSettleSince = 0;
      return { active: true, armed: false, fired: 0, mode: 'vHold', progress: 0 };
    }
    if (!this._vArmed) {
      const progress = clamp((t - this._vSince) / Math.max(cfg.vHoldMs, 1), 0, 1);
      if (t - this._vSince >= cfg.vHoldMs) {
        this._vArmed = true;
        this._vAnchor = { x: metrics.center.x, y: metrics.center.y, scale: metrics.scale };
        this._vSwiped = false;
        this._vSettleSince = t;
        return { active: true, armed: true, fired: 0, mode: 'vArmed', progress: 1 };
      }
      return { active: true, armed: false, fired: 0, mode: 'vHold', progress };
    }
    if (this._vSwiped) {
      /* One V pose = one swipe. Keep the latch for as long as the V is held;
         only lowering the pose (release grace expires -> _resetVSign) and
         making a fresh V re-arms navigation. */
      return { active: true, armed: true, fired: 0, mode: 'vArmed', progress: 1, swiped: true };
    }
    if (t - this._vLastSwipeAt < cfg.vCooldownMs) {
      return { active: true, armed: true, fired: 0, mode: 'vArmed', progress: 1, cooldown: true };
    }
    const scale = Math.max(this._vAnchor.scale || metrics.scale, cfg.minHandScale, 1e-4);
    const dx = -(metrics.center.x - this._vAnchor.x) * aspect / scale;
    const dy = (metrics.center.y - this._vAnchor.y) / scale;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    const major = Math.max(absX, absY);
    const minor = Math.min(absX, absY);
    if (major >= cfg.vSwipeThreshold && major >= minor * cfg.vAxisDominance) {
      /* Carousel convention: flicking content up or left advances to the next
         model; down or right returns to the previous one. */
      const direction = absX >= absY ? (dx < 0 ? 1 : -1) : (dy < 0 ? 1 : -1);
      emit(direction > 0 ? 'modelNext' : 'modelPrev', { direction });
      this._vSwiped = true;
      this._vLastSwipeAt = t;
      this._vSettleSince = 0;
      return {
        active: true,
        armed: true,
        fired: direction,
        mode: direction > 0 ? 'vNext' : 'vPrev',
        progress: 1,
        swiped: true,
        dx,
        dy
      };
    }
    return { active: true, armed: true, fired: 0, mode: 'vArmed', progress: 1, dx, dy };
  }

  _gap(smoothed, aspect) {
    if (smoothed.length < 2) return 0;
    const raw = distance(smoothed[0].center, smoothed[1].center, aspect);
    const avgScale = (smoothed[0].scale + smoothed[1].scale) * 0.5;
    if (!(avgScale > 0)) return raw;
    const factor = clamp(
      this.config.referenceHandScale / avgScale,
      this.config.gapScaleMin,
      this.config.gapScaleMax
    );
    return raw * factor;
  }

  /**
   * @param {Array<Array<{x:number,y:number}>>} rawHands up to 2 landmark lists
   * @param {number} now monotonically increasing ms timestamp
   * @param {number} aspect videoWidth / videoHeight
   * @param {number[]} [confidence] per-detection confidence (0..1)
   */
  update(rawHands, now, aspect, confidence) {
    const cfg = this.config;
    const t = Number.isFinite(now) ? now : 0;
    const ax = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const commands = [];
    const emit = (action, payload) => commands.push({ action, payload: payload || {} });

    const dtMs = this._lastUpdate > 0 ? Math.max(0, Math.min(t - this._lastUpdate, 250)) : 16;
    const dtSeconds = dtMs / 1000;
    this._lastUpdate = t;

    const list = [];
    const detected = [];
    const raw = Array.isArray(rawHands) ? rawHands : [];
    const scores = Array.isArray(confidence) ? confidence : null;
    for (let i = 0; i < raw.length && list.length < 2; i += 1) {
      if (!isValidHand(raw[i])) continue;
      if (scores && Number.isFinite(scores[i]) && scores[i] < cfg.minConfidence) continue;
      const m = handMetrics(raw[i], ax);
      if (m.scale < cfg.minHandScale) continue;
      list.push(m);
      detected.push(raw[i]);
    }
    const handCount = list.length;

    /* --- smoothing ------------------------------------------------------ */
    const prevSmoothed = this._smoothed;
    if (handCount === 0) {
      /* Keep the last smoothed pose during the short grace period below so a
         masked blink does not jump the particles. */
    } else if (prevSmoothed.length === 0) {
      this._smoothed = list.map(copyMetrics);
    } else if (prevSmoothed.length === handCount) {
      if (handCount === 1) {
        smoothInto(prevSmoothed[0], list[0], dtSeconds, ax, cfg);
      } else {
        const order = matchTwoSlots(prevSmoothed, list, ax);
        smoothInto(prevSmoothed[0], list[order[0]], dtSeconds, ax, cfg);
        smoothInto(prevSmoothed[1], list[order[1]], dtSeconds, ax, cfg);
      }
    } else if (prevSmoothed.length === 2 && handCount === 1) {
      const match = nearestSlot(prevSmoothed, list[0], ax);
      const updated = smoothInto(prevSmoothed[match], list[0], dtSeconds, ax, cfg);
      /* During two-hand exit hysteresis the second slot remains as a ghost
         until the remaining hand is re-seeded below. */
      this._smoothed = this._twoActive ? [updated, prevSmoothed[1 - match]] : [updated];
    } else if (prevSmoothed.length === 1 && handCount === 2) {
      const match = nearestSlot(list, prevSmoothed[0], ax);
      smoothInto(prevSmoothed[0], list[match], dtSeconds, ax, cfg);
      this._smoothed = [prevSmoothed[0], copyMetrics(list[1 - match])];
    } else {
      this._smoothed = list.map(copyMetrics);
    }
    const smoothed = this._smoothed;
    const centerNow = smoothed.length ? { x: smoothed[0].center.x, y: smoothed[0].center.y } : null;

    if (handCount > 0) {
      this._lastHandsAt = t;
      this._handGone = false;
      this._poseWasHand = true;
    }

    /* --- hand lost ------------------------------------------------------ */
    if (handCount === 0) {
      const lostFor = t - this._lastHandsAt;
      if (!this._handGone && lostFor < cfg.handLostMs) {
        /* Hold the last pose/zoom/skeleton state for a brief dropout. */
        this._prevCenter = null;
        this._prevHandCount = 0;
        /* Suppress the first zoom step after reacquisition so a hand that
           moved during the dropout cannot jump the scale. */
        this._prevGap = 0;
        return {
          handCount: 0,
          pose: this.pose,
          mode: 'idle',
          label: 'none',
          twoHand: this.twoHand,
          holding: true,
          commands
        };
      }
      const wasPresent = !this._handGone;
      this._twoSince = -1;
      this._oneSince = -1;
      this._twoActive = false;
      this._prevGap = 0;
      this._smoothedGap = 0;
      this._prevCenter = null;
      this._prevHandCount = 0;
      this._gatherActive = false;
      this._resetVSign();
      this._sceneLatch = '';
      this._sceneCandidate = '';
      this._sceneCandidateSince = 0;
      this._handGone = true;
      this._smoothed = [];
      this._candidate = 'none';
      this._candidateSince = t;
      this._label = 'none';
      this._lastSwitch = t;
      if (wasPresent && !this.explodeMode && (this._scatterActive || this._poseWasHand)) emit('gather', {});
      this._scatterActive = false;
      this._scatterLevel = -1;
      this._poseWasHand = false;
      this.pose = 'none';
      this.mode = 'idle';
      this.label = 'none';
      this.firstHand = null;
      this.twoHand = false;
      return {
        handCount: 0,
        pose: 'none',
        mode: 'idle',
        label: 'none',
        twoHand: false,
        commands
      };
    }

    /* --- pavilion EXPLODE: two hands own only the decomposition amount.
       No zoom, scene dwell, scatter or gather is emitted in this mode, so a
       single spread cannot mix camera travel with structural separation. */
    if (handCount === 2 && this.explodeMode) {
      this._resetVSign();
      this._oneSince = -1;
      this._scatterActive = false;
      this._scatterLevel = -1;
      this._gatherActive = false;
      this._sceneLatch = '';
      this._sceneCandidate = '';
      this._sceneCandidateSince = 0;
      if (!this._twoActive) {
        if (this._twoSince < 0) this._twoSince = t;
        if (t - this._twoSince < cfg.twoHandEnterMs) {
          this.pose = 'transition';
          this.mode = 'idle';
          this.label = 'none';
          this.firstHand = null;
          this.twoHand = false;
          this._prevGap = 0;
          this._prevCenter = null;
          this._prevHandCount = 2;
          return { handCount: 2, pose: 'transition', mode: 'idle', label: 'none', twoHand: false, commands };
        }
        this._twoActive = true;
        this._label = 'none';
        this._candidate = 'none';
        this._candidateSince = t;
        this._lastSwitch = t;
        this._smoothedGap = this._gap(smoothed, ax);
        this._prevGap = this._smoothedGap;
      } else {
        const rawGap = this._gap(smoothed, ax);
        const gapRate = this._smoothedGap > 0 && dtSeconds > 0
          ? Math.abs(rawGap - this._smoothedGap) / this._smoothedGap / dtSeconds
          : 0;
        const gapTau = adaptiveTau(
          cfg.gapTauStill,
          cfg.gapTauFast,
          gapRate,
          cfg.gapSpeedStill,
          cfg.gapSpeedFast
        );
        if (!this._smoothedGap) this._smoothedGap = rawGap;
        this._smoothedGap += (rawGap - this._smoothedGap) * easeAlpha(dtSeconds, gapTau);
        if (this._prevGap > 1e-4) {
          const rel = (this._smoothedGap - this._prevGap) / this._prevGap;
          if (Math.abs(rel) > cfg.gapDeadzoneRel) {
            const delta = clamp(Math.log(this._smoothedGap / this._prevGap) / Math.log(1.30), -0.32, 0.32);
            if (Math.abs(delta) > 1e-4) {
              emit('decomposeGap', { delta });
              this._prevGap = this._smoothedGap;
            }
          }
        } else {
          /* First stable frame (and the first frame after tracker loss):
             seed the reference only. There is never a jump on reacquisition. */
          this._prevGap = this._smoothedGap;
        }
      }
      this.pose = 'two';
      this.mode = 'explodeTwo';
      this.label = 'none';
      this.firstHand = null;
      this.twoHand = true;
      this._prevCenter = null;
      this._prevHandCount = 2;
      return { handCount: 2, pose: 'two', mode: 'explodeTwo', label: 'none', twoHand: true, commands };
    }

    /* --- two-hand zoom arbitration -------------------------------------- */
    if (handCount === 2) {
      this._resetVSign();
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
      const gapRate = this._smoothedGap > 0 && dtSeconds > 0
        ? Math.abs(rawGap - this._smoothedGap) / this._smoothedGap / dtSeconds
        : 0;
      const gapTau = adaptiveTau(
        cfg.gapTauStill,
        cfg.gapTauFast,
        gapRate,
        cfg.gapSpeedStill,
        cfg.gapSpeedFast
      );
      const gapA = easeAlpha(dtSeconds, gapTau);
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

    /* Pavilion EXPLODE is intentionally two-hand only. One hand waits in the
       same tracker, with the pose pipeline still running but no command. */
    if (this.explodeMode) {
      this._twoSince = -1;
      this._twoActive = false;
      this._oneSince = -1;
      this._prevGap = 0;
      this._prevCenter = null;
      this._prevHandCount = 1;
      this._scatterActive = false;
      this._scatterLevel = -1;
      this._gatherActive = false;
      this._resetVSign();
      this._label = 'none';
      this._candidate = 'none';
      this._candidateSince = t;
      this.pose = 'transition';
      this.mode = 'explodeWait';
      this.label = 'none';
      this.firstHand = null;
      this.twoHand = false;
      return { handCount: 1, pose: 'transition', mode: 'explodeWait', label: 'none', twoHand: false, commands };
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

    /* --- single-hand pose: V first, then open/fist, then rotate -------- */
    const s = smoothed[0];
    const vState = this._updateVSign(detected[0], s, t, ax, cfg, emit);
    let rawLabel = 'unknown';
    let acting = false;
    let mode = 'idle';
    if (vState.armed) {
      /* Only the *confirmed* V owns the single-hand channel. The 400 ms hold
         before arming is a confirmation dwell for the V swipe, not a global
         interaction freeze: rotation and open/fist keep working while a
         provisional V is forming. After confirmation, V must never also
         rotate, scatter or gather. */
      if (this._scatterActive) {
        emit('gather', {});
        this._scatterActive = false;
        this._scatterLevel = -1;
      }
      this._gatherActive = false;
      this._label = 'none';
      this._candidate = 'none';
      this._candidateSince = t;
      this._lastStableAt = t;
      acting = true;
      mode = vState.mode;
    } else {
      rawLabel = rawPose(s, this._label, cfg);
      if (rawLabel !== 'unknown' && poseConfidence(s, rawLabel, this._label, cfg) < cfg.poseConfidenceMin) {
        rawLabel = 'unknown';
      }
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

      /* --- map stable state to engine commands -------------------------- */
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
    }

    /* Rotation is suppressed while a discrete pose is active so dissolve /
       gather always win the single-hand channel (fast switches never fight). */
    if (!acting && this._prevHandCount === 1 && this._prevCenter) {
      /* The camera image is unmirrored while the on-screen preview is CSS
         mirrored; flip x so rotating turns with the visible hand direction.
         Motion is normalised by palm scale so a near/far hand turns at the
         same angular speed for the same visible travel. */
      const rotateScale = clamp(
        cfg.referenceHandScale / Math.max(s.scale, 1e-4),
        cfg.rotateScaleMin,
        cfg.rotateScaleMax
      );
      const dx = -(s.center.x - this._prevCenter.x) * rotateScale;
      const dy = (s.center.y - this._prevCenter.y) * rotateScale;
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
    this.pose = vState.active
      ? 'v'
      : this._label === 'open'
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
