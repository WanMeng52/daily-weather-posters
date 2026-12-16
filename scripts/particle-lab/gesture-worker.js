/* HJ.FORM V4.9e — MediaPipe Hand Landmarker inference worker.
 *
 * Runs the local @mediapipe/tasks-vision bundle off the render thread so
 * hand inference never blocks the particle render loop. All assets are
 * served from the same origin (/vendor/mediapipe); no network is needed
 * after the page loads. One frame is in flight at a time (the controller
 * enforces backpressure).
 *
 * Protocol (main -> worker):
 *   { type:'init', bundleUrl, wasmDir, modelUrl, numHands }
 *   { type:'frame', bitmap: ImageBitmap, ts }
 *   { type:'dispose' }
 * Worker -> main:
 *   { type:'ready', delegate }
 *   { type:'result', hands: [[{x,y},...21], ...], scores: [0..1], ts }
 *   { type:'error', message }
 */

let landmarker = null;
let busy = false;
let disposed = false;
let delegateUsed = 'GPU';

/* Reuse the per-hand landmark cells across frames. postMessage structured-
   clones them, so the worker can safely keep writing into the same objects. */
const handCells = [];

function compactHands(result) {
  const hands = [];
  const scores = [];
  const lists = (result && result.landmarks) || [];
  const handed = (result && result.handedness) || [];
  for (let h = 0; h < lists.length && hands.length < 2; h += 1) {
    const src = lists[h];
    if (!src || src.length < 21) continue;
    const slot = hands.length;
    let out = handCells[slot];
    if (!out) {
      out = handCells[slot] = new Array(21);
      for (let i = 0; i < 21; i += 1) out[i] = { x: 0, y: 0 };
    }
    for (let i = 0; i < 21; i += 1) {
      out[i].x = src[i].x;
      out[i].y = src[i].y;
    }
    hands.push(out);
    const entry = handed[h] && handed[h][0];
    scores.push(entry && Number.isFinite(entry.score) ? entry.score : 1);
  }
  return { hands, scores };
}

async function createLandmarker(msg) {
  const vision = await import(msg.bundleUrl);
  const fileset = await vision.FilesetResolver.forVisionTasks(msg.wasmDir);
  const options = (delegate) => ({
    baseOptions: {
      modelAssetPath: msg.modelUrl,
      delegate
    },
    runningMode: 'VIDEO',
    numHands: Math.max(1, Math.min(2, msg.numHands || 2)),
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5
  });
  try {
    delegateUsed = 'GPU';
    return await vision.HandLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (gpuErr) {
    /* GPU delegate can be unavailable in headless/blocked WebGL workers:
       CPU is a compatible fallback, just slower. */
    delegateUsed = 'CPU';
    return await vision.HandLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

self.addEventListener('message', (event) => {
  const msg = event && event.data;
  if (!msg || !msg.type) return;
  if (msg.type === 'dispose') {
    disposed = true;
    try {
      if (landmarker && typeof landmarker.close === 'function') landmarker.close();
    } catch (err) {
      /* best effort */
    }
    landmarker = null;
    return;
  }
  if (msg.type === 'init') {
    if (disposed || landmarker) return;
    createLandmarker(msg)
      .then((instance) => {
        if (disposed) {
          try {
            instance.close && instance.close();
          } catch (err) {
            /* best effort */
          }
          return;
        }
        landmarker = instance;
        self.postMessage({ type: 'ready', delegate: delegateUsed });
      })
      .catch((err) => {
        self.postMessage({ type: 'error', message: String((err && err.message) || err || 'INIT_FAILED') });
      });
    return;
  }
  if (msg.type === 'frame') {
    const bitmap = msg.bitmap;
    if (!landmarker || busy || disposed) {
      try {
        bitmap && bitmap.close && bitmap.close();
      } catch (err) {
        /* best effort */
      }
      return;
    }
    busy = true;
    try {
      const finish = (result) => {
        busy = false;
        try {
          bitmap && bitmap.close && bitmap.close();
        } catch (err) {
          /* best effort */
        }
        const compact = compactHands(result);
        self.postMessage({ type: 'result', hands: compact.hands, scores: compact.scores, ts: msg.ts });
      };
      /* In a worker there is no main-thread event loop to yield to: the
         synchronous return form is the compatible path in 0.10.14. */
      const result = landmarker.detectForVideo(bitmap, msg.ts);
      finish(result);
    } catch (err) {
      busy = false;
      try {
        bitmap && bitmap.close && bitmap.close();
      } catch (closeErr) {
        /* best effort */
      }
      self.postMessage({ type: 'error', message: String((err && err.message) || err || 'FRAME_FAILED') });
    }
  }
});
