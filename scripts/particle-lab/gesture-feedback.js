/* HJ.FORM V4.9e.1 — GESTURE FIELD feedback (independent of the lab page).
 *
 * Draws the hand landmarks that the existing gesture controller already
 * received from MediaPipe: cold-white particles along a clear skeleton, a
 * short trail from the previous real frame, and a distance guide while two
 * hands zoom. It never runs inference and never touches WebGL; the page can
 * reuse it later for the homepage by passing its own canvas/video nodes.
 *
 * Visibility contract:
 *   - only `particles` and `camera` modes draw;
 *   - `hidden` mode / setVisible(false) skips every draw;
 *   - frames arrive at the recognition cadence (adaptive 12–30 Hz), so drawing
 *     needs no extra timer; a short dropout keeps the last skeleton fading
 *     instead of making the hand vanish for one frame.
 */

export const GESTURE_VIEW_MODES = Object.freeze(['particles', 'camera', 'hidden']);
export const GESTURE_ACTION_LABELS = Object.freeze({
  scatter: '解构',
  gather: '重聚',
  rotate: '旋转',
  zoomIn: '放大',
  zoomOut: '缩小',
  enterTerrain: '进入地形',
  returnEarth: '返回地球',
  vHold: 'V 形 · 保持',
  vArmed: 'V 形 · 滑动切换',
  vNext: '下一模型',
  vPrev: '上一模型',
  wait: '等待识别'
});

/* MediaPipe hand connections (wrist, four fingers, thumb, palm). */
const CONNECTIONS = Object.freeze([
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
]);
const PALM = Object.freeze([0, 5, 9, 13, 17]);
const TIPS = Object.freeze([4, 8, 12, 16, 20]);
const TRAIL_LENGTH = 5;

export function normalizeGestureView(mode) {
  return GESTURE_VIEW_MODES.indexOf(mode) >= 0 ? mode : 'particles';
}

export function nextGestureView(mode) {
  const m = normalizeGestureView(mode);
  return GESTURE_VIEW_MODES[(GESTURE_VIEW_MODES.indexOf(m) + 1) % GESTURE_VIEW_MODES.length];
}

export function viewLabel(mode) {
  const m = normalizeGestureView(mode);
  return m === 'particles' ? '粒子视图' : m === 'camera' ? '实拍画面' : '窗口隐藏';
}

/* Maps one tracker result to the action that actually took effect this frame.
   Zoom direction is kept while two hands stay in zoom mode so the label does
   not flicker to "waiting" during a pause in the pinch. */
export function resolveGestureAction(result, lastZoomDirection, scene, hasRegion = false) {
  const r = result || {};
  const mode = r.mode || 'idle';
  const commands = Array.isArray(r.commands) ? r.commands : [];
  let direction = lastZoomDirection || '';
  for (const cmd of commands) {
    if (!cmd || !cmd.action) continue;
    if (cmd.action === 'zoom') {
      const delta = Number(cmd.payload && cmd.payload.delta) || 0;
      if (delta > 0) direction = 'in';
      else if (delta < 0) direction = 'out';
    }
  }
  if (mode === 'scatter') return { label: GESTURE_ACTION_LABELS.scatter, zoomDirection: direction };
  if (mode === 'gather') return { label: GESTURE_ACTION_LABELS.gather, zoomDirection: direction };
  if (mode === 'rotate') return { label: GESTURE_ACTION_LABELS.rotate, zoomDirection: direction };
  if (mode === 'vHold') return { label: GESTURE_ACTION_LABELS.vHold, zoomDirection: '' };
  if (mode === 'vArmed') return { label: GESTURE_ACTION_LABELS.vArmed, zoomDirection: '' };
  if (mode === 'vNext') return { label: GESTURE_ACTION_LABELS.vNext, zoomDirection: '' };
  if (mode === 'vPrev') return { label: GESTURE_ACTION_LABELS.vPrev, zoomDirection: '' };
  if (mode === 'sceneNext') {
    return {
      label: hasRegion && scene === 'EARTH' ? '进入区域'
        : scene === 'EARTH' || scene === 'REGION' ? GESTURE_ACTION_LABELS.enterTerrain : GESTURE_ACTION_LABELS.wait,
      zoomDirection: ''
    };
  }
  if (mode === 'scenePrev') {
    return {
      label: hasRegion && scene === 'TERRAIN' ? '返回区域'
        : scene === 'TERRAIN' || scene === 'REGION' ? GESTURE_ACTION_LABELS.returnEarth : GESTURE_ACTION_LABELS.wait,
      zoomDirection: ''
    };
  }
  if (mode === 'zoom') {
    if (direction === 'in') return { label: GESTURE_ACTION_LABELS.zoomIn, zoomDirection: direction };
    if (direction === 'out') return { label: GESTURE_ACTION_LABELS.zoomOut, zoomDirection: direction };
  }
  return { label: GESTURE_ACTION_LABELS.wait, zoomDirection: direction };
}

/* Cover-fit a normalised landmark into the canvas. The canvas is mirrored by
   CSS (scaleX(-1)), so x stays unflipped here and the mirror stays exact. */
export function mapFeedbackPointInto(pt, aspect, width, height, out) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3;
  const w = width > 0 ? width : 280;
  const h = height > 0 ? height : 200;
  const scale = Math.max(w / a, h);
  const dw = a * scale;
  const dh = scale;
  const ox = (w - dw) / 2;
  const oy = (h - dh) / 2;
  out.x = ox + (Number(pt && pt.x) || 0) * dw;
  out.y = oy + (Number(pt && pt.y) || 0) * dh;
  return out;
}

export function mapFeedbackPoint(pt, aspect, width, height) {
  return mapFeedbackPointInto(pt, aspect, width, height, { x: 0, y: 0 });
}

function palmCenter(points) {
  let x = 0;
  let y = 0;
  for (const i of PALM) {
    x += points[i].x;
    y += points[i].y;
  }
  return { x: x / PALM.length, y: y / PALM.length };
}

export class GestureFeedback {
  constructor(options) {
    const o = options || {};
    this.canvas = o.canvas || null;
    this.video = o.video || null;
    this.mode = normalizeGestureView(o.mode);
    this.visible = false;
    this._ctx = o.ctx || null;
    this._forcedDpr = Number.isFinite(o.dpr) ? Math.max(0.1, o.dpr) : 0;
    this._dpr = this._readDpr();
    this._fallbackWidth = Number.isFinite(o.width) ? o.width : 280;
    this._fallbackHeight = Number.isFinite(o.height) ? o.height : 200;
    this._w = this._fallbackWidth;
    this._h = this._fallbackHeight;
    this._tracks = [];
    this._lastAction = GESTURE_ACTION_LABELS.wait;
    this._cssWidth = 0;
    this._cssHeight = 0;
    this._backingWidth = 0;
    this._backingHeight = 0;
    this._mapped = [];
    this._mappedList = [];
    this._lastHands = null;
    this._lastSeenAt = -Infinity;
    this._lastAspect = 4 / 3;
    this._holdMs = 320;
    this._now = typeof o.now === 'function'
      ? o.now
      : () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    this._setTimer = typeof o.setTimer === 'function' ? o.setTimer : (fn, ms) => setTimeout(fn, ms);
    this._clearTimer = typeof o.clearTimer === 'function' ? o.clearTimer : (id) => clearTimeout(id);
    this.onExpire = typeof o.onExpire === 'function' ? o.onExpire : null;
    this._expiryTimer = 0;
    this._needsResize = true;
    this._lastResizeAt = 0;
    this._resizeObserver = null;
    if (this.canvas && typeof ResizeObserver === 'function') {
      try {
        this._resizeObserver = new ResizeObserver(() => {
          this._needsResize = true;
        });
        this._resizeObserver.observe(this.canvas);
      } catch (err) {
        this._resizeObserver = null;
      }
    }
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    if (!this.canvas || typeof this.canvas.getContext !== 'function') return null;
    try {
      this._ctx = this.canvas.getContext('2d');
    } catch (err) {
      this._ctx = null;
    }
    return this._ctx;
  }

  _readDpr() {
    if (this._forcedDpr) return this._forcedDpr;
    const raw = typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0
      ? Number(window.devicePixelRatio) : 1;
    return Math.min(3, raw);
  }

  resize() {
    if (!this.canvas) {
      this._needsResize = false;
      return;
    }
    const rect = typeof this.canvas.getBoundingClientRect === 'function'
      ? this.canvas.getBoundingClientRect()
      : null;
    const cw = (rect && rect.width) || this.canvas.clientWidth || this._fallbackWidth;
    const ch = (rect && rect.height) || this.canvas.clientHeight || this._fallbackHeight;
    const w = Math.max(80, Math.round(cw));
    const h = Math.max(60, Math.round(ch));
    const dpr = this._readDpr();
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    this._w = w;
    this._h = h;
    this._dpr = dpr;
    this._needsResize = false;
    if (this._cssWidth === w && this._cssHeight === h &&
        this._backingWidth === bw && this._backingHeight === bh) return;
    this._cssWidth = w;
    this._cssHeight = h;
    this._backingWidth = bw;
    this._backingHeight = bh;
    this.canvas.width = bw;
    this.canvas.height = bh;
    const ctx = this._ensureContext();
    if (ctx && typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  setMode(mode) {
    this.mode = normalizeGestureView(mode);
    if (this.mode !== 'particles') this.clear();
  }

  setVisible(visible) {
    this.visible = !!visible;
    if (!this.visible) this.clear();
  }

  setAction(label) {
    this._lastAction = label || GESTURE_ACTION_LABELS.wait;
    return this._lastAction;
  }

  clear() {
    if (this._expiryTimer) {
      this._clearTimer(this._expiryTimer);
      this._expiryTimer = 0;
    }
    this._tracks = [];
    this._lastHands = null;
    this._lastSeenAt = -Infinity;
    const ctx = this._ensureContext();
    if (ctx && typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, this._w, this._h);
    }
  }

  /* The 320 ms dropout grace is driven by a timer, not by the next inference
     result: if inference stalls or no more frames arrive, the held skeleton
     must still disappear and the page must still report "no hand detected". */
  _armExpiry() {
    if (this._expiryTimer || !this.visible || this.mode !== 'particles' || !this._lastHands) return;
    const remaining = this._holdMs - (this._now() - this._lastSeenAt);
    this._expiryTimer = this._setTimer(() => {
      this._expiryTimer = 0;
      this._expireIfStale();
    }, Math.max(0, Math.ceil(remaining) + 1));
  }

  _notifyExpired() {
    if (typeof this.onExpire !== 'function') return;
    try {
      this.onExpire();
    } catch (err) {
      /* diagnostics/feedback must never interrupt gesture processing */
    }
  }

  _expireIfStale() {
    if (!this._lastHands) return;
    if (this._now() - this._lastSeenAt <= this._holdMs) {
      this._armExpiry();
      return;
    }
    this.clear();
    this._notifyExpired();
  }

  _aspect(meta) {
    if (meta && Number.isFinite(meta.aspect) && meta.aspect > 0) return meta.aspect;
    const v = this.video;
    if (v && v.videoWidth > 0 && v.videoHeight > 0) return v.videoWidth / v.videoHeight;
    return 4 / 3;
  }

  _mapHands(hands, aspect, w, h) {
    const mapped = this._mappedList;
    mapped.length = 0;
    for (let i = 0; i < hands.length && i < 2; i += 1) {
      const hand = hands[i];
      if (!Array.isArray(hand) || hand.length < 21) continue;
      const slot = mapped.length;
      let pts = this._mapped[slot];
      if (!pts) {
        pts = this._mapped[slot] = new Array(21);
        for (let k = 0; k < 21; k += 1) pts[k] = { x: 0, y: 0 };
      }
      for (let k = 0; k < 21; k += 1) {
        mapFeedbackPointInto(hand[k], aspect, w, h, pts[k]);
      }
      mapped.push(pts);
    }
    return mapped;
  }

  /* Keep the last real skeleton for a brief dropout, fading it out. This is
     only visual; tracking/pose decisions still use the real recognition
     cadence and the tracker's own 300ms hold. */
  _paintHeld(ctx, w, h, aspect, fade) {
    if (!this._lastHands) return;
    const mapped = this._mapHands(this._lastHands, this._lastAspect || aspect, w, h);
    ctx.clearRect(0, 0, w, h);
    if (!mapped.length) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, fade));
    this._drawTrails(ctx, w, h);
    for (const pts of mapped) this._drawHand(ctx, pts, w, h);
    if (mapped.length === 2) this._drawDistance(ctx, mapped, w, h);
    ctx.restore();
  }

  /* Draw one real recognition result. Returns true when it painted. */
  present(hands, meta) {
    if (!this.visible || this.mode === 'hidden') return false;
    const ctx = this._ensureContext();
    if (!ctx) return false;
    const now = this._now();
    if (this._needsResize || this._readDpr() !== this._dpr ||
        (!this._resizeObserver && now - this._lastResizeAt > 900)) {
      this.resize();
      this._lastResizeAt = now;
    }
    const w = this._w;
    const h = this._h;
    const aspect = this._aspect(meta);

    const list = Array.isArray(hands) ? hands : [];
    if (list.length === 0) {
      if (this.mode !== 'camera' && this._lastHands && now - this._lastSeenAt <= this._holdMs) {
        const fade = 1 - (now - this._lastSeenAt) / this._holdMs;
        this._paintHeld(ctx, w, h, aspect, fade);
        this._armExpiry();
        return true;
      }
      const hadHeld = !!this._lastHands;
      this.clear();
      if (hadHeld && this.mode === 'particles') this._notifyExpired();
      return true;
    }

    ctx.clearRect(0, 0, w, h);
    if (this.mode === 'camera') {
      /* Clear camera view shows only the raw video; stale skeletons/trails are
         dropped immediately so they can never linger behind the feed. */
      this._tracks = [];
      this._lastHands = null;
      this._lastSeenAt = -Infinity;
      return true;
    }
    const mapped = this._mapHands(list, aspect, w, h);
    if (!mapped.length) {
      const hadHeld = !!this._lastHands;
      this.clear();
      if (hadHeld) this._notifyExpired();
      return true;
    }
    this._lastHands = list;
    this._lastSeenAt = now;
    this._lastAspect = aspect;

    this._updateTracks(mapped, w, h);
    this._drawTrails(ctx, w, h);
    if (this.mode === 'particles') {
      for (const pts of mapped) this._drawHand(ctx, pts, w, h);
      if (mapped.length === 2) this._drawDistance(ctx, mapped, w, h);
      this._armExpiry();
    }
    return true;
  }

  _updateTracks(mapped, w, h) {
    const nextTracks = [];
    const limit = Math.max(w, h) * 0.28;
    let used0 = false;
    let used1 = false;
    for (const pts of mapped) {
      const center = palmCenter(pts);
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < this._tracks.length; i += 1) {
        if ((i === 0 && used0) || (i === 1 && used1)) continue;
        const d = Math.hypot(this._tracks[i].center.x - center.x, this._tracks[i].center.y - center.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      let trail = [];
      if (best >= 0 && bestD <= limit) {
        if (best === 0) used0 = true;
        else if (best === 1) used1 = true;
        trail = this._tracks[best].trail.slice();
      }
      const tips = TIPS.map((i) => ({ x: pts[i].x, y: pts[i].y }));
      trail.push({ center, tips });
      if (trail.length > TRAIL_LENGTH) trail = trail.slice(trail.length - TRAIL_LENGTH);
      nextTracks.push({ center, trail });
    }
    this._tracks = nextTracks;
  }

  _drawTrails(ctx, w, h) {
    ctx.lineCap = 'round';
    for (const track of this._tracks) {
      const trail = track.trail;
      if (trail.length < 2) continue;
      for (let t = 1; t < trail.length; t += 1) {
        const a = (t / trail.length) * 0.22;
        const prev = trail[t - 1];
        const curr = trail[t];
        ctx.strokeStyle = 'rgba(206, 232, 240, ' + a.toFixed(3) + ')';
        ctx.lineWidth = 0.8 + a * 2;
        ctx.beginPath();
        ctx.moveTo(prev.center.x, prev.center.y);
        ctx.lineTo(curr.center.x, curr.center.y);
        ctx.stroke();
        for (let k = 0; k < TIPS.length; k += 1) {
          ctx.beginPath();
          ctx.moveTo(prev.tips[k].x, prev.tips[k].y);
          ctx.lineTo(curr.tips[k].x, curr.tips[k].y);
          ctx.stroke();
        }
      }
      /* A few deterministic particles along the latest trail segment. */
      const last = trail[trail.length - 1];
      const before = trail[trail.length - 2];
      for (let k = 0; k < TIPS.length; k += 1) {
        for (let j = 1; j <= 2; j += 1) {
          const f = j / 3;
          const px = before.tips[k].x + (last.tips[k].x - before.tips[k].x) * f;
          const py = before.tips[k].y + (last.tips[k].y - before.tips[k].y) * f;
          ctx.fillStyle = 'rgba(214, 236, 243, 0.28)';
          ctx.beginPath();
          ctx.arc(px, py, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  _drawHand(ctx, pts, w, h) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    /* Hard bone lines are kept only as a faint spatial reference; the visible
       structure is the cold-white particle cloud sampled on the real joints. */
    ctx.strokeStyle = 'rgba(232, 244, 248, 0.24)';
    ctx.lineWidth = 0.72;
    ctx.beginPath();
    for (const [a, b] of CONNECTIONS) {
      ctx.moveTo(pts[a].x, pts[a].y);
      ctx.lineTo(pts[b].x, pts[b].y);
    }
    ctx.stroke();

    /* Cold-white particles sampled deterministically along every bone; this is
       the actual skeleton shape, never random filler. */
    for (let c = 0; c < CONNECTIONS.length; c += 1) {
      const [a, b] = CONNECTIONS[c];
      const pa = pts[a];
      const pb = pts[b];
      const len = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      const steps = Math.max(2, Math.min(10, Math.round(len / 4.5)));
      const nx = len > 0.001 ? -(pb.y - pa.y) / len : 0;
      const ny = len > 0.001 ? (pb.x - pa.x) / len : 0;
      for (let j = 1; j <= steps; j += 1) {
        const f = j / (steps + 1);
        const wobble = Math.sin((c + 1) * 2.3 + j * 1.9) * Math.min(1.3, len * 0.032);
        const drift = Math.cos((c + 1) * 1.7 + j * 2.6) * 0.38;
        ctx.fillStyle = j % 3 === 0
          ? 'rgba(238, 248, 251, 0.58)'
          : 'rgba(206, 232, 240, 0.42)';
        ctx.beginPath();
        ctx.arc(
          pa.x + (pb.x - pa.x) * f + nx * (wobble + drift) + (nx ? 0 : drift * 0.4),
          pa.y + (pb.y - pa.y) * f + ny * (wobble + drift),
          j % 3 === 0 ? 0.82 : 0.66,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    for (let i = 0; i < 21; i += 1) {
      const tip = TIPS.indexOf(i) >= 0;
      /* Deterministic micro-cloud around each real landmark, including the
         thumb tip; no random positions and no extra inference. */
      for (let k = 0; k < 3; k += 1) {
        const angle = (i * 1.37 + k * 2.09) % (Math.PI * 2);
        const radius = (tip ? 2.6 : 1.7) + ((i + k) % 3) * 0.55;
        ctx.fillStyle = 'rgba(214, 236, 243, 0.3)';
        ctx.beginPath();
        ctx.arc(
          pts[i].x + Math.cos(angle) * radius,
          pts[i].y + Math.sin(angle) * radius,
          0.55,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.fillStyle = tip ? 'rgba(242, 250, 253, 0.98)' : 'rgba(226, 242, 248, 0.86)';
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, tip ? 1.9 : 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDistance(ctx, mapped, w, h) {
    const a = palmCenter(mapped[0]);
    const b = palmCenter(mapped[1]);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(232, 244, 248, 0.36)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(201, 255, 79, 0.72)';
    for (const p of [a, b]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  destroy() {
    if (this._resizeObserver) {
      try {
        this._resizeObserver.disconnect();
      } catch (err) {
        /* best effort */
      }
      this._resizeObserver = null;
    }
    this.clear();
    this._ctx = null;
    this._tracks = [];
    this.visible = false;
  }
}
