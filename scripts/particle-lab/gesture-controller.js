/* HJ.FORM V4.9e — hand gesture controller (camera lifecycle + inference).
 *
 * Responsibilities:
 *   - camera permission is requested ONLY from enable() (user gesture);
 *     the page never opens a camera on load. Audio is never requested.
 *   - runs MediaPipe HandLandmarker locally (bundled under /vendor):
 *       preferred: module worker (gesture-worker.js) -> off main thread
 *       fallback : main thread, rate limited to mainThreadHz
 *     if the worker fails for any reason, falls back once to the main thread.
 *   - schedules inference from its own cadence (independent of the render
 *     FPS): frames are skipped while one is in flight, and the cadence adapts
 *     from measured inference latency inside [minHz, maxHz].
 *   - forwards debounced commands from gesture-logic.js to
 *     ParticleEngine.interact(); it never mutates particles directly.
 *   - while active reports isGestureActive=true to the engine, which enables
 *     its gesture quality budget (quality.gesture / activeFraction floor 0.4).
 *   - releases every resource on disable(), page hide, mode switch, init
 *     failure: stream tracks, recognizer, worker, timers, video source.
 *
 * All browser dependencies are injectable so tests run in Node without
 * a camera, WebGL, worker or network.
 */

import { GestureTracker, GESTURE_CONFIG } from './gesture-logic.js?v=8500';

export const DEFAULT_ASSET_URLS = Object.freeze({
  bundle: new URL('../../vendor/mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url).href,
  wasmDir: new URL('../../vendor/mediapipe/tasks-vision/wasm', import.meta.url).href,
  model: new URL('../../vendor/mediapipe/models/hand_landmarker.task', import.meta.url).href,
  worker: new URL('./gesture-worker.js?v=8314', import.meta.url).href
});

function stopStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  try {
    for (const track of stream.getTracks()) {
      try {
        track.stop && track.stop();
      } catch (err) {
        /* best effort */
      }
    }
  } catch (err) {
    /* best effort */
  }
}

export function classifyGumError(err) {
  const name = String((err && err.name) || '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'no-camera';
  }
  if (name === 'NotSupportedError' || name === 'TypeError') return 'unsupported';
  return 'error';
}

function compactHands(result) {
  const hands = [];
  const scores = [];
  const lists = (result && result.landmarks) || [];
  const handed = (result && result.handedness) || [];
  for (let h = 0; h < lists.length && hands.length < 2; h += 1) {
    const src = lists[h];
    if (!src || src.length < 21) continue;
    const out = new Array(21);
    for (let i = 0; i < 21; i += 1) {
      out[i] = { x: src[i].x, y: src[i].y };
    }
    hands.push(out);
    const entry = handed[h] && handed[h][0];
    scores.push(entry && Number.isFinite(entry.score) ? entry.score : 1);
  }
  return { hands, scores };
}

function meanScore(scores, count) {
  if (!Array.isArray(scores) || !(count > 0)) return 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < scores.length && i < count; i += 1) {
    if (Number.isFinite(scores[i])) {
      sum += scores[i];
      n += 1;
    }
  }
  return n > 0 ? sum / n : 0;
}

/* Default main-thread recognizer factory (used only if the worker is not
   available or fails). Loads the same local vendor bundle as the worker. */
async function createMainThreadRecognizer(assets) {
  const vision = await import(assets.bundle);
  const fileset = await vision.FilesetResolver.forVisionTasks(assets.wasmDir);
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: assets.model, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  try {
    return await vision.HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (err) {
    return await vision.HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

/* Seven user-visible stages. The existing lifecycle states remain intact for
   callers; `stage` is a stable projection of them plus the latest result. */
export const GESTURE_STAGES = Object.freeze([
  Object.freeze({ id: 'off', index: 1, label: '摄像头关闭' }),
  Object.freeze({ id: 'permission', index: 2, label: '等待摄像头授权' }),
  Object.freeze({ id: 'loading', index: 3, label: '加载本地手势模型' }),
  Object.freeze({ id: 'waiting', index: 4, label: '等待手部入镜' }),
  Object.freeze({ id: 'detecting', index: 5, label: '检测到手部 · 等待稳定' }),
  Object.freeze({ id: 'tracking', index: 6, label: '识别中' }),
  Object.freeze({ id: 'error', index: 7, label: '手势不可用' })
]);

export function gestureStageFor(state, detected, hands, holding) {
  if (state === 'idle') return GESTURE_STAGES[0];
  if (state === 'requesting') return GESTURE_STAGES[1];
  if (state === 'loading') return GESTURE_STAGES[2];
  if (state === 'active') {
    if (holding || hands > 0) return GESTURE_STAGES[5];
    if (detected > 0) return GESTURE_STAGES[4];
    return GESTURE_STAGES[3];
  }
  return GESTURE_STAGES[6];
}

export class GestureController {
  constructor(options) {
    const o = options || {};
    this._engine = typeof o.getEngine === 'function' ? o.getEngine : () => o.engine || null;
    this.video = o.video || null;
    this.mediaDevices =
      o.mediaDevices !== undefined
        ? o.mediaDevices
        : typeof navigator !== 'undefined'
          ? navigator.mediaDevices
          : null;
    this._secureContext = o.isSecureContext !== undefined
      ? !!o.isSecureContext
      : (typeof window === 'undefined' || window.isSecureContext !== false);
    this.onState = typeof o.onState === 'function' ? o.onState : null;
    this.onHands = typeof o.onHands === 'function' ? o.onHands : null;
    /* Raw/keypoint presentation is deliberately separate from onHands:
       the skeleton is drawn as soon as a result arrives, even when the
       classifier is paused, throws, or has not committed a pose yet. */
    this.onLandmarks = typeof o.onLandmarks === 'function' ? o.onLandmarks : null;
    this._now =
      typeof o.now === 'function'
        ? o.now
        : () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
    this.setTimer = typeof o.setTimer === 'function' ? o.setTimer : (fn, ms) => setTimeout(fn, ms);
    this.clearTimer = typeof o.clearTimer === 'function' ? o.clearTimer : (id) => clearTimeout(id);
    this._assetUrls = { ...DEFAULT_ASSET_URLS, ...(o.assetUrls || {}) };
    this._createImageBitmap =
      o.createImageBitmap !== undefined
        ? o.createImageBitmap
        : typeof createImageBitmap === 'function'
          ? createImageBitmap.bind(globalThis)
          : null;
    this.config = { ...GESTURE_CONFIG, ...(o.config || {}) };
    this.mainThreadHz = Number.isFinite(o.mainThreadHz) ? o.mainThreadHz : 10;
    this.workerTimeoutMs = Number.isFinite(o.workerTimeoutMs) ? o.workerTimeoutMs : 15000;

    if (o.createWorker) {
      this.createWorker = o.createWorker;
    } else if (typeof Worker === 'function') {
      /* Classic worker: MediaPipe's FilesetResolver loads the WASM loader with
         importScripts, which module workers do not provide. The worker itself
         pulls the ESM bundle in with a dynamic import(). */
      this.createWorker = (url) => new Worker(url);
    } else {
      this.createWorker = null;
    }
    this.createRecognizer =
      typeof o.createRecognizer === 'function' ? o.createRecognizer : createMainThreadRecognizer;

    this._tracker = new GestureTracker(this.config);
    this._state = 'idle';
    this._message = '';
    this._backend = null;
    this._hz = this.config.baseHz;
    this._renderFps = 60;
    this._inferMs = 0;
    this._slowStreak = 0;
    this._fastStreak = 0;
    this._frameStart = 0;
    this._hands = 0;
    this._detected = 0;
    this._confidence = 0;
    this._holding = false;
    this._delegate = '';
    this._pose = 'none';
    this._mode = 'idle';

    this._session = 0;
    this._running = false;
    this._busy = false;
    this._disposed = false;
    this._fallingBack = false;
    this._hadEngineGesture = false;
    this._timer = 0;
    this._pending = false;
    this._errors = 0;
    this._lastTs = 0;
    this._lastResultAt = 0;
    this._lastVideoTime = -1;
    this._lastDispatchAt = 0;
    this._paused = false;
    this._stream = null;
    this._track = null;
    this._trackEnded = null;
    this._videoTrack = null;

    this._worker = null;
    this._workerListeners = null;
    this._abortWorkerInit = null;
    this._recognizer = null;
    this._lastSignature = '';
  }

  get active() {
    return this._running;
  }

  get busy() {
    return this._busy;
  }

  getState() {
    const stage = gestureStageFor(this._state, this._detected, this._hands, this._holding);
    return {
      state: this._state,
      stage: stage.id,
      stageIndex: stage.index,
      stageLabel: stage.label,
      backend: this._backend || '',
      hz: this._hz,
      hands: this._hands,
      detected: this._detected,
      confidence: this._confidence,
      inferMs: this._inferMs,
      holding: this._holding,
      delegate: this._delegate,
      pose: this._pose,
      mode: this._mode,
      active: this._running,
      busy: this._busy,
      paused: !!this._paused,
      pending: !!this._pending,
      hasStream: !!this._stream,
      message: this._message
    };
  }

  _notify() {
    const snapshot = this.getState();
    const sig = [
      snapshot.state,
      snapshot.stage,
      snapshot.backend,
      snapshot.hz,
      snapshot.active,
      snapshot.busy,
      snapshot.hasStream,
      snapshot.hands,
      snapshot.detected,
      snapshot.pose,
      snapshot.mode,
      snapshot.holding,
      snapshot.message
    ].join('|');
    if (sig === this._lastSignature) return;
    this._lastSignature = sig;
    if (this.onState) {
      try {
        this.onState(snapshot);
      } catch (err) {
        /* diagnostics must never stop the recognition loop */
      }
    }
  }

  _setState(state, message) {
    this._state = state;
    this._message = message || '';
    if (state !== 'active') {
      this._hands = 0;
      this._detected = 0;
      this._confidence = 0;
      this._holding = false;
      this._pose = 'none';
      this._mode = 'idle';
    }
    this._notify();
  }

  _intervalMs() {
    return Math.max(25, 1000 / Math.max(1, this._hz));
  }

  _minHz() {
    const min = this.config.minHz;
    return this._backend === 'main' ? Math.min(min, this.mainThreadHz) : min;
  }

  _targetHz() {
    let hz = this.config.baseHz;
    if (this._backend === 'main') hz = Math.min(hz, this.mainThreadHz);
    const lo = this._minHz();
    const hi = Math.max(lo, this.config.maxHz);
    return Math.max(lo, Math.min(hi, hz));
  }

  /* Average inference latency (ms) and adapt the next cadence. A few slow
     samples lower the rate; a sustained fast window raises it slowly so the
     controller never oscillates between two rates. */
  _recordInference(ms) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this._inferMs = this._inferMs > 0 ? this._inferMs + (ms - this._inferMs) * 0.2 : ms;
    const budget = 1000 / Math.max(1, this._hz);
    let next = this._hz;
    if (this._inferMs > budget * 1.25) {
      this._fastStreak = 0;
      this._slowStreak += 1;
      if (this._slowStreak >= 3) {
        next = Math.max(this._minHz(), this._hz - 2);
        this._slowStreak = 0;
      }
    } else if (this._inferMs < budget * 0.45) {
      this._slowStreak = 0;
      this._fastStreak += 1;
      if (this._fastStreak >= 24) {
        next = Math.min(this.config.maxHz, this._hz + 1);
        this._fastStreak = 0;
      }
    } else {
      this._slowStreak = 0;
      this._fastStreak = 0;
    }
    const hi = this._backend === 'main'
      ? Math.min(this.config.maxHz, this.mainThreadHz)
      : this.config.maxHz;
    next = Math.max(this._minHz(), Math.min(hi, next));
    if (next !== this._hz) {
      this._hz = next;
      this._notify();
    }
  }

  _aspect() {
    const v = this.video;
    if (v && Number.isFinite(v.videoWidth) && Number.isFinite(v.videoHeight) && v.videoWidth > 0 && v.videoHeight > 0) {
      return v.videoWidth / v.videoHeight;
    }
    return 4 / 3;
  }

  _nextTimestamp() {
    let ts = Math.round(this._now());
    if (ts <= this._lastTs) ts = this._lastTs + 1;
    this._lastTs = ts;
    return ts;
  }

  /* Kept for compatibility. Rendering cadence no longer drives recognition:
     the recognition loop runs on its own schedule and adapts from measured
     inference latency, so a slow renderer cannot starve gesture input. */
  setRenderFps(fps) {
    if (!Number.isFinite(fps) || fps <= 0) return;
    this._renderFps = fps;
  }

  /* The recognizer and inference loop are untouched; this only selects how
     two-hand gap deltas are interpreted for the PAVILION FIELD EXPLODE mode.
     Resetting the tracker drops any in-flight reference so re-entry cannot
     jump the decomposition amount. */
  setExplodeMode(on) {
    const next = !!on;
    if (this._tracker.explodeMode === next) return;
    this._tracker.setExplodeMode(next);
    if (this._mode === 'explodeTwo' || this._mode === 'explodeWait') this._mode = 'idle';
  }

  getExplodeMode() {
    return !!this._tracker.explodeMode;
  }

  /* ------------------------------------------------------------ camera */

  async enable() {
    if (this._disposed || this._busy || this._running) return false;
    const session = ++this._session;
    this._busy = true;
    this._fallingBack = false;
    this._hadEngineGesture = false;
    this._errors = 0;
    this._lastTs = 0;
    this._lastResultAt = 0;
    this._lastVideoTime = -1;
    this._paused = false;
    this._backend = null;
    this._delegate = '';
    this._hands = 0;
    this._detected = 0;
    this._confidence = 0;
    this._holding = false;
    this._pose = 'none';
    this._mode = 'idle';
    this._tracker.reset();
    this._setState('requesting');

    if (!this._secureContext) {
      if (session === this._session) {
        this._busy = false;
        this._setState('unsupported', 'INSECURE_CONTEXT');
      }
      return false;
    }

    const media = this.mediaDevices;
    if (!media || typeof media.getUserMedia !== 'function') {
      if (session === this._session) {
        this._busy = false;
        this._setState('unsupported', 'NO_MEDIA_DEVICES');
      }
      return false;
    }

    let stream;
    try {
      /* Audio is never requested; the camera is only opened here, after a
         user gesture. */
      stream = await media.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 30 }
        }
      });
    } catch (err) {
      if (session !== this._session) return false;
      this._busy = false;
      this._setState(classifyGumError(err), (err && err.name) || 'GUM_FAILED');
      return false;
    }
    if (session !== this._session || this._disposed) {
      stopStream(stream);
      return false;
    }
    const tracks = stream && typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
    if (!tracks || tracks.length === 0) {
      stopStream(stream);
      this._busy = false;
      this._setState('no-camera', 'NO_VIDEO_TRACK');
      return false;
    }
    this._stream = stream;
    this._track = tracks[0];
    this._watchTrack(session);

    try {
      if (this.video) {
        this.video.muted = true;
        this.video.playsInline = true;
        this.video.srcObject = stream;
        if (typeof this.video.play === 'function') {
          try {
            const p = this.video.play();
            if (p && typeof p.then === 'function') await p;
          } catch (err) {
            if (session !== this._session) return false;
            this._cleanup({ gather: false });
            this._busy = false;
            this._running = false;
            this._backend = null;
            this._setState('error', (err && err.name === 'NotAllowedError')
              ? 'CAMERA_AUTOPLAY_BLOCKED' : 'CAMERA_PLAY_FAILED');
            return false;
          }
        }
      }
      if (session !== this._session) {
        this._cleanup({ gather: false });
        return false;
      }
      this._setState('loading');

      let backend = null;
      if (typeof this.createWorker === 'function') {
        try {
          await this._initWorker(session);
          backend = 'worker';
        } catch (err) {
          this._teardownWorker();
          if (session !== this._session) {
            this._cleanup({ gather: false });
            return false;
          }
          backend = null;
        }
      }
      if (session !== this._session) {
        this._cleanup({ gather: false });
        return false;
      }

      if (backend !== 'worker') {
        const recognizer = await this.createRecognizer(this._assetUrls, session);
        if (session !== this._session || this._disposed) {
          if (recognizer && typeof recognizer.close === 'function') {
            try {
              recognizer.close();
            } catch (err) {
              /* best effort */
            }
          }
          this._cleanup({ gather: false });
          return false;
        }
        this._recognizer = recognizer;
        backend = 'main';
      }

      if (session !== this._session || this._disposed || !this._stream) {
        this._cleanup({ gather: false });
        return false;
      }
      this._backend = backend;
      this._running = true;
      this._busy = false;
      this._fallingBack = false;
      this._lastTs = 0;
      this._lastResultAt = 0;
      this._tracker.reset();
      this._inferMs = 0;
      this._slowStreak = 0;
      this._fastStreak = 0;
      this._frameStart = 0;
      this._lastVideoTime = -1;
      this._hz = this._targetHz();
      const engine = this._engine();
      if (engine && typeof engine.setGestureActive === 'function') {
        engine.setGestureActive(true);
        this._hadEngineGesture = true;
      }
      this._setState('active');
      this._schedule();
      return true;
    } catch (err) {
      if (session === this._session) {
        this._cleanup({ gather: this._hadEngineGesture });
        this._busy = false;
        this._running = false;
        this._backend = null;
        this._setState('error', (err && err.message) || 'GESTURE_INIT_FAILED');
      } else {
        this._cleanup({ gather: false });
      }
      return false;
    }
  }

  _watchTrack(session) {
    const track = this._track;
    if (!track || typeof track.addEventListener !== 'function') return;
    this._trackEnded = () => {
      if (session === this._session && this._running) {
        this._stopWithError('error', new Error('CAMERA_TRACK_ENDED'));
      }
    };
    this._track.addEventListener('ended', this._trackEnded);
  }

  /* ------------------------------------------------------------ worker */

  _initWorker(session) {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        worker = this.createWorker(this._assetUrls.worker);
      } catch (err) {
        reject(err);
        return;
      }
      this._worker = worker;
      let settled = false;
      const cleanupListeners = () => {
        try {
          worker.removeEventListener('message', onMessage);
          worker.removeEventListener('error', onError);
        } catch (err) {
          /* best effort */
        }
      };
      const timer = this.setTimer(() => {
        if (settled) return;
        settled = true;
        cleanupListeners();
        reject(new Error('WORKER_INIT_TIMEOUT'));
      }, this.workerTimeoutMs);
      const onMessage = (event) => {
        const msg = event && event.data;
        if (!msg || !msg.type) return;
        if (msg.type === 'ready') {
          if (settled) return;
          settled = true;
          this._delegate = typeof msg.delegate === 'string' ? msg.delegate : '';
          this.clearTimer(timer);
          this._abortWorkerInit = null;
          resolve();
          return;
        }
        if (msg.type === 'error') {
          if (!settled) {
            settled = true;
            this.clearTimer(timer);
            cleanupListeners();
            reject(new Error(msg.message || 'WORKER_INIT_FAILED'));
            return;
          }
          this._onBackendFailure('worker', new Error(msg.message || 'WORKER_ERROR'));
          return;
        }
        if (msg.type === 'result' && settled) {
          this._pending = false;
          if (session === this._session) {
            const latency = this._frameStart ? this._now() - this._frameStart : 0;
            this._frameStart = 0;
            this._recordInference(latency);
            this._handleResult(msg);
          }
        }
      };
      const onError = (event) => {
        const err = new Error((event && event.message) || 'WORKER_ERROR');
        if (!settled) {
          settled = true;
          this.clearTimer(timer);
          cleanupListeners();
          reject(err);
          return;
        }
        this._onBackendFailure('worker', err);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      this._workerListeners = { onMessage, onError };
      /* Cancelling a pending enable() rejects this promise; the worker is
         terminated by _teardownWorker. */
      this._abortWorkerInit = (err) => {
        if (settled) return;
        settled = true;
        this.clearTimer(timer);
        cleanupListeners();
        reject(err || new Error('WORKER_CANCELLED'));
      };
      try {
        worker.postMessage({
          type: 'init',
          bundleUrl: this._assetUrls.bundle,
          wasmDir: this._assetUrls.wasmDir,
          modelUrl: this._assetUrls.model,
          numHands: 2
        });
      } catch (err) {
        if (!settled) {
          settled = true;
          this.clearTimer(timer);
          cleanupListeners();
          reject(err);
        }
      }
    });
  }

  _teardownWorker() {
    const abort = this._abortWorkerInit;
    this._abortWorkerInit = null;
    if (abort) abort(new Error('WORKER_CANCELLED'));
    const worker = this._worker;
    this._worker = null;
    const listeners = this._workerListeners;
    this._workerListeners = null;
    if (worker) {
      try {
        if (listeners) {
          worker.removeEventListener('message', listeners.onMessage);
          worker.removeEventListener('error', listeners.onError);
        }
      } catch (err) {
        /* best effort */
      }
      try {
        worker.postMessage({ type: 'dispose' });
      } catch (err) {
        /* best effort */
      }
      try {
        worker.terminate();
      } catch (err) {
        /* best effort */
      }
    }
    this._pending = false;
    this._frameStart = 0;
    this._delegate = '';
  }

  _onBackendFailure(backend, err) {
    if (this._disposed || !this._running) return;
    if (backend === 'worker' && this._backend === 'worker' && !this._fallingBack) {
      /* Worker died: fall back once to throttled main-thread inference
         instead of tearing the session down. */
      this._fallingBack = true;
      const session = this._session;
      this._pending = false;
      this._teardownWorker();
      this._backend = null;
      this._hands = 0;
      this._detected = 0;
      this._confidence = 0;
      this._holding = false;
      this._pose = 'none';
      this._mode = 'idle';
      this._setState('loading', 'WORKER_FALLBACK');
      Promise.resolve()
        .then(() => this.createRecognizer(this._assetUrls, session))
        .then((recognizer) => {
          if (session !== this._session || this._disposed || !this._running) {
            if (recognizer && typeof recognizer.close === 'function') {
              try {
                recognizer.close();
              } catch (e) {
                /* best effort */
              }
            }
            return;
          }
          this._recognizer = recognizer;
          this._backend = 'main';
          this._fallingBack = false;
          this._errors = 0;
          this._lastTs = 0;
          this._lastResultAt = 0;
          this._tracker.reset();
          this._inferMs = 0;
          this._slowStreak = 0;
          this._fastStreak = 0;
          this._frameStart = 0;
          this._lastVideoTime = -1;
          this._delegate = '';
          this._hz = this._targetHz();
          this._setState('active');
        })
        .catch((e) => {
          if (session === this._session) {
            this._fallingBack = false;
            if (this._running) this._stopWithError('error', e);
          }
        });
      return;
    }
    if (backend === 'main') this._stopWithError('error', err);
  }

  /* ------------------------------------------------------------ inference */

  _schedule(delay) {
    if (!this._running || this._disposed) return;
    if (this._timer) this.clearTimer(this._timer);
    const wait = Number.isFinite(delay) ? Math.max(0, delay) : this._intervalMs();
    this._timer = this.setTimer(() => {
      this._timer = 0;
      this._tick();
    }, wait);
  }

  /* Completion drives the next capture immediately (within the adaptive
     cadence) instead of waiting for the tail of a fixed polling slot. The
     single-flight flag still guarantees at most one inference is in flight. */
  _pumpNext() {
    if (!this._running || this._disposed) return;
    const sinceDispatch = this._lastDispatchAt ? this._now() - this._lastDispatchAt : this._intervalMs();
    this._schedule(Math.max(0, this._intervalMs() - sinceDispatch));
  }

  _tick() {
    if (!this._running || this._disposed) return;
    const session = this._session;
    if (this._pending) {
      /* Safety watchdog only; a result normally reschedules first. */
      this._schedule(this._intervalMs());
      return;
    }
    if (this._backend === 'worker' && this._worker) {
      const sent = this._sendWorkerFrame(session);
      if (this._running && session === this._session) {
        /* While a frame is in flight this is just a watchdog. When no fresh
           video frame exists, poll lightly so a newly arrived frame is not
           forced to wait a whole recognition interval. */
        this._schedule(sent ? this._intervalMs() : Math.min(8, this._intervalMs()));
      }
      return;
    }
    if (this._backend === 'main' && this._recognizer) {
      const ran = this._inferMain();
      if (!ran && this._running && !this._disposed && session === this._session) {
        this._schedule(this._intervalMs());
      }
    }
  }

  /* Avoid posting the same camera frame twice: the worker is async, and
     camera streams are commonly 24-30fps while our cadence can be higher.
     Re-reading an identical frame only wastes inference and adds latency. */
  _videoFrameChanged() {
    const video = this.video;
    if (!video) return false;
    const time = video.currentTime;
    if (!Number.isFinite(time)) return true;
    if (time === this._lastVideoTime) return false;
    this._lastVideoTime = time;
    return true;
  }

  _sendWorkerFrame(session) {
    const video = this.video;
    if (!video) return false;
    if (video.readyState !== undefined && video.readyState < 2) return false;
    if (!this._videoFrameChanged()) return false;
    const fn = this._createImageBitmap;
    if (typeof fn !== 'function') {
      this._onBackendFailure('worker', new Error('NO_IMAGE_BITMAP'));
      return false;
    }
    this._pending = true;
    this._frameStart = this._now();
    this._lastDispatchAt = this._frameStart;
    let pending;
    try {
      pending = fn(video);
    } catch (err) {
      this._pending = false;
      this._onBackendFailure('worker', err);
      return false;
    }
    Promise.resolve(pending)
      .then((bitmap) => {
        if (session !== this._session || !this._running || this._disposed || !this._worker) {
          this._pending = false;
          try {
            bitmap && bitmap.close && bitmap.close();
          } catch (err) {
            /* best effort */
          }
          return;
        }
        if (!bitmap) {
          this._pending = false;
          return;
        }
        try {
          this._worker.postMessage({ type: 'frame', bitmap, ts: this._nextTimestamp() }, [bitmap]);
        } catch (err) {
          this._pending = false;
          try {
            bitmap.close && bitmap.close();
          } catch (closeErr) {
            /* best effort */
          }
          this._onBackendFailure('worker', err);
        }
      })
      .catch(() => {
        this._pending = false;
      });
    return true;
  }

  _inferMain() {
    try {
      if (!this._videoFrameChanged()) return false;
      const ts = this._nextTimestamp();
      const started = this._now();
      this._lastDispatchAt = started;
      const res = this._recognizer.detectForVideo(this.video, ts);
      const compact = compactHands(res);
      this._errors = 0;
      this._recordInference(Math.max(0, this._now() - started));
      this._handleResult({ hands: compact.hands, scores: compact.scores, ts });
      return true;
    } catch (err) {
      this._errors += 1;
      if (this._errors >= 5) this._onBackendFailure('main', err);
      return false;
    }
  }

  _handleResult(msg) {
    if (!this._running || this._disposed) return;
    const hands = Array.isArray(msg && msg.hands) ? msg.hands : [];
    const scores = Array.isArray(msg && msg.scores) ? msg.scores : null;
    const confidence = meanScore(scores, hands.length);

    /* Channel 1 -> 2: publish keypoints before any classification gate. The
       preview therefore cannot disappear just because V/open/fist has not
       been confirmed (or because a classifier callback fails this frame). */
    if (this.onLandmarks) {
      try {
        this.onLandmarks(hands, {
          handCount: hands.length,
          confidence,
          aspect: this._aspect(),
          ts: Number.isFinite(Number(msg && msg.ts)) ? Number(msg.ts) : 0,
          paused: !!this._paused
        });
      } catch (err) {
        /* drawing is isolated from recognition and control */
      }
    }

    if (this._paused) {
      /* Scene transition in progress: keep the authorised camera and model
         alive, pause commands, still refresh landmark feedback. */
      this._detected = hands.length;
      this._confidence = confidence;
      this._holding = false;
      this._hands = hands.length;
      this._pose = 'none';
      this._mode = 'paused';
      this._pumpNext();
      if (this.onHands) {
        try {
          this.onHands(hands, { handCount: hands.length, pose: 'none', mode: 'idle', label: 'none', twoHand: false, commands: [], paused: true });
        } catch (err) { /* feedback is non-critical */ }
      }
      return;
    }
    const t = this._now();
    if (this._lastResultAt && t - this._lastResultAt > 1000) this._tracker.reset();
    this._lastResultAt = t;

    /* Channel 3: classification/control is isolated. A failed classifier
       update degrades to "waiting" for this frame without touching channel 2. */
    let result;
    try {
      result = this._tracker.update(hands, t, this._aspect(), scores);
    } catch (err) {
      try { this._tracker.reset(); } catch (resetErr) { /* best effort */ }
      result = {
        handCount: hands.length,
        pose: 'none',
        mode: 'idle',
        label: 'none',
        twoHand: false,
        holding: false,
        commands: []
      };
    }
    const engine = this._engine();
    if (engine && typeof engine.interact === 'function') {
      for (const cmd of result.commands) {
        if (!cmd || !cmd.action) continue;
        try {
          engine.interact(cmd.action, cmd.payload || {});
          this._hadEngineGesture = true;
        } catch (err) {
          /* one rejected edit must not block pose UI or future results */
        }
      }
    }
    /* Publish the fresh state before the feedback callback so diagnostics read
       the same frame as the skeleton, not one frame behind. */
    this._detected = hands.length;
    this._confidence = confidence;
    this._holding = !!result.holding;
    this._hands = result.handCount;
    this._pose = result.pose;
    this._mode = result.mode;
    /* Arm the next capture before external callbacks run. Result-driven
       scheduling removes the old "wait for the next polling tick" delay. */
    this._pumpNext();
    /* Feedback reads the same landmarks and commands; it never runs inference
       and must never be able to interrupt gesture handling. */
    if (this.onHands) {
      try {
        this.onHands(hands, result);
      } catch (err) {
        /* feedback is non-critical */
      }
    }
    this._notify();
  }

  /* V8.0bc — pause/resume control without releasing camera or model. */
  pause() {
    if (this._disposed || !this._running) return false;
    if (this._paused) return false;
    this._paused = true;
    this._tracker.reset();
    this._hands = 0;
    this._detected = 0;
    this._confidence = 0;
    this._holding = false;
    this._pose = 'none';
    this._mode = 'idle';
    this._notify();
    return true;
  }

  resume() {
    if (this._disposed) return false;
    if (!this._paused) return false;
    this._paused = false;
    this._tracker.reset();
    this._lastResultAt = 0;
    this._lastVideoTime = -1;
    this._notify();
    return true;
  }

  /* ------------------------------------------------------------ teardown */

  _stopStream() {
    const track = this._track;
    if (track && this._trackEnded && typeof track.removeEventListener === 'function') {
      try {
        track.removeEventListener('ended', this._trackEnded);
      } catch (err) {
        /* best effort */
      }
    }
    this._track = null;
    this._trackEnded = null;
    if (this.video) {
      try {
        if (this.video.srcObject) this.video.srcObject = null;
      } catch (err) {
        /* best effort */
      }
    } else if (this._videoTrack) {
      try {
        this._videoTrack.stop && this._videoTrack.stop();
      } catch (err) {
        /* best effort */
      }
    }
    this._videoTrack = null;
    const stream = this._stream;
    this._stream = null;
    stopStream(stream);
  }

  _cleanup(opts) {
    if (this._timer) {
      this.clearTimer(this._timer);
      this._timer = 0;
    }
    this._teardownWorker();
    const recognizer = this._recognizer;
    this._recognizer = null;
    if (recognizer && typeof recognizer.close === 'function') {
      try {
        recognizer.close();
      } catch (err) {
        /* best effort */
      }
    }
    this._stopStream();
    this._pending = false;
    this._frameStart = 0;
    this._lastVideoTime = -1;
    this._errors = 0;
    this._lastResultAt = 0;
    this._lastDispatchAt = 0;
    this._lastTs = 0;
    this._inferMs = 0;
    this._detected = 0;
    this._confidence = 0;
    this._holding = false;
    this._delegate = '';
    this._slowStreak = 0;
    this._fastStreak = 0;
    this._fallingBack = false;
    this._tracker.reset();
    const engine = this._engine();
    if (engine && typeof engine.setGestureActive === 'function') {
      try {
        engine.setGestureActive(false);
      } catch (err) {
        /* best effort */
      }
    }
    if (opts && opts.gather && engine && typeof engine.interact === 'function') {
      try {
        engine.interact('gather', {});
      } catch (err) {
        /* best effort */
      }
    }
    this._hadEngineGesture = false;
  }

  _stopWithError(state, err) {
    if (this._disposed) return;
    const hadSession = this._running || this._busy || this._hadEngineGesture;
    this._session += 1;
    this._cleanup({ gather: hadSession });
    this._running = false;
    this._busy = false;
    this._backend = null;
    this._setState(state, (err && err.message) || String(err || 'GESTURE_ERROR'));
  }

  /* Stop driving gestures and release camera/worker/recognizer. Safe to call
     in any state; a second call is a no-op. The controller can be enabled
     again afterwards (no duplicate initialisation: enable() is guarded). */
  disable() {
    if (this._disposed) return;
    const hadSession = this._running || this._busy || this._hadEngineGesture || this._state !== 'idle';
    this._session += 1;
    this._cleanup({ gather: hadSession });
    this._running = false;
    this._busy = false;
    this._backend = null;
    this._hands = 0;
    this._detected = 0;
    this._confidence = 0;
    this._holding = false;
    this._pose = 'none';
    this._mode = 'idle';
    this._hz = this.config.baseHz;
    this._inferMs = 0;
    this._slowStreak = 0;
    this._fastStreak = 0;
    this._frameStart = 0;
    this._lastVideoTime = -1;
    this._lastDispatchAt = 0;
    this._delegate = '';
    this._setState('idle');
  }

  /* Permanent teardown (page hide / mode switch): releases everything and
     refuses further enables. */
  dispose() {
    if (this._disposed) return;
    this.disable();
    this._disposed = true;
  }
}
