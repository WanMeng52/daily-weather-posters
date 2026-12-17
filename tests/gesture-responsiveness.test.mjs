import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { GestureController } from '../scripts/particle-lab/gesture-controller.js';
import { GestureFeedback } from '../scripts/particle-lab/gesture-feedback.js';
import { GestureTracker } from '../scripts/particle-lab/gesture-logic.js';
import { ParticleEngine } from '../scripts/particle-lab/engine.js';
import { createQualityState } from '../scripts/particle-lab/field.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const ASPECT = 16 / 9;

function hand(pose = 'v', dx = 0, dy = 0, cx = 0, cy = 0) {
  const base = [
    [0, 0.12], [-0.03, 0.10], [-0.05, 0.085], [-0.065, 0.075], [-0.07, 0.08],
    [-0.06, 0.02], [-0.075, 0.035], [-0.095, -0.01], [-0.12, -0.065],
    [0, 0], [0, 0.025], [0.06, -0.02], [0.13, -0.07],
    [0.055, 0.015], [0.085, 0.035], [0.08, 0.085], [0.075, 0.11],
    [0.10, 0.035], [0.12, 0.05], [0.105, 0.10], [0.10, 0.12]
  ];
  if (pose === 'neutral') {
    base[19] = [0.13, 0.02];
    base[20] = [0.14, -0.03];
  }
  return base.map(([x, y]) => ({ x: cx + dx + x, y: cy + dy + y, z: 0 }));
}

function fakeClock(start = 0) {
  const clock = { now: start, pending: new Map(), nextId: 1, delays: [] };
  clock.nowFn = () => clock.now;
  clock.setTimer = (fn, ms) => {
    const id = clock.nextId++;
    clock.delays.push(ms);
    clock.pending.set(id, { at: clock.now + Math.max(0, ms), fn });
    return id;
  };
  clock.clearTimer = (id) => clock.pending.delete(id);
  clock.advance = (ms) => {
    const target = clock.now + ms;
    for (;;) {
      let pick = null;
      for (const [id, task] of clock.pending) {
        if (task.at <= target && (!pick || task.at < pick.task.at)) pick = { id, task };
      }
      if (!pick) break;
      clock.pending.delete(pick.id);
      clock.now = pick.task.at;
      pick.task.fn();
    }
    clock.now = target;
  };
  return clock;
}

function makeController(clock, extra = {}) {
  const c = new GestureController({
    now: clock.nowFn,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    config: { baseHz: 20, minHz: 20, maxHz: 20 },
    ...extra
  });
  c._running = true;
  c._backend = 'main';
  c._state = 'active';
  c._lastDispatchAt = clock.now;
  return c;
}

function fakeCanvasContext() {
  const gradient = { addColorStop() {} };
  const ctx = {
    globalAlpha: 1,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    measureText: () => ({ width: 12 })
  };
  return new Proxy(ctx, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    }
  });
}

function makeFeedback(clock, onExpire) {
  const fb = new GestureFeedback({
    ctx: fakeCanvasContext(),
    now: clock.nowFn,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onExpire
  });
  fb.visible = true;
  fb.mode = 'particles';
  return fb;
}

test('skeleton preview holds brief dropouts for 320 ms, then expires on its own timer', () => {
  const clock = fakeClock();
  let expired = 0;
  const fb = makeFeedback(clock, () => { expired += 1; });
  const points = [hand()];

  assert.equal(fb.present(points, { aspect: ASPECT }), true);
  assert.equal(clock.pending.size, 1);

  clock.advance(200);
  fb.present(points, { aspect: ASPECT });
  clock.advance(100);
  fb.present([], { aspect: ASPECT });
  assert.ok(fb._lastHands, 'a brief empty result keeps fading the real landmarks');
  assert.equal(expired, 0);

  clock.advance(30);
  assert.ok(fb._lastHands, 'no expiry before 320 ms from the last real landmarks');
  assert.equal(expired, 0);
  assert.equal(clock.pending.size, 1, 'an early timer wake re-arms for the remaining hold');

  clock.advance(190);
  assert.ok(fb._lastHands);
  assert.equal(expired, 0);
  clock.advance(2);
  assert.equal(fb._lastHands, null, 'stale skeleton is cleared');
  assert.equal(expired, 1, 'page is notified exactly once');
  assert.equal(clock.pending.size, 0);
});

test('a stalled inference loop cannot leave a stale skeleton or delay no-hand state', () => {
  const clock = fakeClock();
  let expired = 0;
  const fb = makeFeedback(clock, () => { expired += 1; });
  fb.present([hand()], { aspect: ASPECT });
  // No further present() call at all: this models inference freezing.
  clock.advance(322);
  assert.equal(expired, 1);
  assert.equal(fb._lastHands, null);
  assert.equal(clock.pending.size, 0);

  fb.present([hand()], { aspect: ASPECT });
  assert.equal(clock.pending.size, 1);
  fb.setMode('camera');
  assert.equal(clock.pending.size, 0, 'changing preview mode cancels the pending expiry');
  fb.present([], { aspect: ASPECT });
  assert.equal(expired, 1, 'camera mode never emits particle skeleton-expiry');
});

test('raw landmarks are published before classification and survive classifier failure', () => {
  const clock = fakeClock(1000);
  const order = [];
  const c = makeController(clock);
  c._tracker = {
    update() { order.push('classify'); throw new Error('classifier failure'); },
    reset() { order.push('reset'); }
  };
  c.onLandmarks = (hands, meta) => {
    order.push('landmarks');
    assert.equal(hands.length, 1);
    assert.equal(meta.handCount, 1);
  };
  c.onHands = (hands, result) => {
    order.push('hands');
    assert.equal(clock.pending.size, 1, 'next capture is armed before external callbacks');
    assert.equal(clock.delays.at(-1), 50, 'completion schedules for the remainder of the cadence');
    assert.equal(result.pose, 'none');
  };
  c.onState = () => {
    order.push('state');
    throw new Error('diagnostics callback failure');
  };

  assert.doesNotThrow(() => c._handleResult({ hands: [hand()], scores: [0.9], ts: 1000 }));
  assert.equal(order[0], 'landmarks', 'skeleton callback must precede classification');
  assert.ok(order.indexOf('hands') > order.indexOf('classify'));
  assert.ok(order.includes('state'));
  assert.equal(c._pending, false, 'a handled result releases the single-flight lock');
  assert.ok(c._timer, 'a watchdog/next capture is always armed after a result');
});

test('paused classification keeps refreshing landmarks and still pumps the next capture', () => {
  const clock = fakeClock(1000);
  const c = makeController(clock);
  c._paused = true;
  c._lastDispatchAt = 990;
  let landmarks = 0;
  let pausedHands = null;
  c.onLandmarks = () => { landmarks += 1; };
  c.onHands = (hands, result) => {
    pausedHands = result;
    assert.equal(clock.pending.size, 1);
    assert.equal(clock.delays.at(-1), 40);
  };
  c._tracker = { update() { throw new Error('classifier must not run while paused'); } };

  assert.doesNotThrow(() => c._handleResult({ hands: [hand()], scores: [0.9], ts: 1001 }));
  assert.equal(landmarks, 1);
  assert.equal(pausedHands.paused, true);
  assert.equal(c._mode, 'paused');
});

test('single-flight scheduling rejects backlog and polls cheaply when no fresh frame exists', () => {
  const clock = fakeClock(1000);
  const c = makeController(clock);
  c._backend = 'worker';
  c._worker = {};
  c._pending = true;
  let sends = 0;
  c._sendWorkerFrame = () => { sends += 1; return true; };
  c._tick();
  assert.equal(sends, 0, 'a pending inference blocks another frame');
  assert.equal(clock.delays.at(-1), 50);
  c._tick();
  assert.equal(sends, 0);

  const videoClock = fakeClock();
  const posted = [];
  const c2 = makeController(videoClock, {
    video: { readyState: 2, currentTime: 1 },
    createImageBitmap: async () => ({ close() {} })
  });
  c2._worker = { postMessage(message, transfer) { posted.push({ message, transfer }); } };
  c2._lastVideoTime = -1;
  assert.equal(c2._sendWorkerFrame(c2._session), true);
  assert.equal(c2._videoFrameChanged(), false, 'same camera time is never posted twice');
  assert.equal(c2._sendWorkerFrame(c2._session), false);
  assert.equal(c2._pending, true);
  return Promise.resolve().then(() => Promise.resolve()).then(() => {
    assert.equal(posted.length, 1);
    assert.equal(posted[0].message.type, 'frame');
    c2.video.currentTime = 2;
    assert.equal(c2._videoFrameChanged(), true);
  });
});

test('provisional V hold does not take over rotation before confirmation', () => {
  const tracker = new GestureTracker();
  const v = hand();
  let r = tracker.update([v], 0, ASPECT);
  assert.equal(r.pose, 'v', 'the V is provisionally tracked but not armed yet');
  assert.notEqual(r.mode, 'vNext');
  assert.notEqual(r.mode, 'vPrev');
  r = tracker.update([hand('v', 0.02, 0.012)], 50, ASPECT);
  assert.equal(r.mode, 'rotate');
  assert.ok(r.commands.some((c) => c.action === 'rotate'));
  assert.ok(!r.commands.some((c) => c.action === 'modelNext' || c.action === 'modelPrev'));
});

test('active gesture rendering is capped near 60 fps and keeps a jittery 60 Hz display full-rate', () => {
  const engine = new ParticleEngine(null, { mode: 'mobius', reduced: true });
  let allowed144 = 0;
  for (let i = 0; i < 1440; i += 1) {
    if (engine._allowGestureFrame(i * (1000 / 1440))) allowed144 += 1;
  }
  assert.ok(allowed144 >= 59 && allowed144 <= 61, '144 Hz rAF yields ~60 rendered frames, got ' + allowed144);

  const sixty = new ParticleEngine(null, { mode: 'mobius', reduced: true });
  let allowed60 = 0;
  for (let i = 0; i < 60; i += 1) {
    if (sixty._allowGestureFrame(i * 16.6)) allowed60 += 1;
  }
  assert.ok(allowed60 >= 59, 'timestamp jitter at 60 Hz must not silently halve the rate; got ' + allowed60);
});

test('gesture quality overrides are restored when recognition stops', () => {
  const engine = new ParticleEngine(null, { mode: 'mobius', reduced: true });
  let applyCalls = 0;
  engine._requestRender = () => {};
  engine._applyQuality = () => { applyCalls += 1; };
  engine.quality = createQualityState(80000, { mobile: false });
  const q = engine.quality;
  q.dprScale = 0.85;
  q.activeFraction = 0.75;
  q.changed = false;

  assert.equal(engine.setGestureActive(true), true);
  assert.equal(q.gesture, true);
  assert.equal(engine._gestureFpsCap, 60);
  // Simulate the adaptive governor lowering load only while gestures are on.
  q.dprScale = 0.64;
  q.activeFraction = 0.48;
  assert.equal(engine.setGestureActive(false), true);
  assert.equal(q.gesture, false);
  assert.equal(q.dprScale, 0.85);
  assert.equal(q.activeFraction, 0.75);
  assert.equal(q.changed, true);
  assert.equal(applyCalls, 1);
  assert.equal(engine._gestureQualitySnapshot, null);
  assert.equal(engine._nextGestureFrameAt, 0);
});

test('HUD diagnosis and landmark channels are wired without a second panel or new browser loop', () => {
  const html = readFileSync(resolve(ROOT, 'particle-lab.html'), 'utf8');
  const css = readFileSync(resolve(ROOT, 'styles/particle-lab.css'), 'utf8');
  const page = readFileSync(resolve(ROOT, 'scripts/particle-lab/page.js'), 'utf8');
  const controller = readFileSync(resolve(ROOT, 'scripts/particle-lab/gesture-controller.js'), 'utf8');
  const engine = readFileSync(resolve(ROOT, 'scripts/particle-lab/engine.js'), 'utf8');

  for (const id of ['gesture-diag-state', 'gesture-diag-hz', 'gesture-diag-infer', 'gesture-diag-hands', 'gesture-diag-pose']) {
    assert.ok(html.includes('id="' + id + '"'), id + ' lives inside the existing HUD');
  }
  assert.match(css, /\.pl-gdiag-grid \{[\s\S]*?grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(page, /onLandmarks: \(hands, meta\) => handleGestureLandmarks\(hands, meta\)/);
  assert.match(page, /onHands: \(hands, result\) => handleGestureHands\(hands, result\)/);
  assert.match(page, /onExpire: \(\) => handleGestureLandmarksExpired\(\)/);
  assert.match(page, /function handleGestureLandmarks\([\s\S]*?feedback\.present\(list, \{ aspect \}\);/);
  assert.match(page, /function handleGestureLandmarksExpired\([\s\S]*?updateGestureDiag\(true\)/);
  assert.match(page, /if \(!force && now - app\.gestureDiagAt < 1000\) return;/);
  assert.match(page, /const expired = active && app\.gestureVisualExpired;[\s\S]*?gestureModeDiagText\(shown, en\)/);
  assert.match(controller, /this\.onLandmarks\(hands,[\s\S]*?this\._tracker\.update\(/);
  assert.match(controller, /_pumpNext\(\) \{\s*if \(!this\._running/);
  assert.match(engine, /if \(this\._nextGestureFrameAt && now \+ 0\.75 < this\._nextGestureFrameAt\) return false;/);
  // Existing single-renderer / single-RAF contracts remain.
  assert.equal((engine.match(/new THREE\.WebGLRenderer\(/g) || []).length, 1);
  assert.doesNotMatch(controller, /setInterval\(/);
});
