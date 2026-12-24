import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING, CHRISTMAS_OPENING_RATE } from '../scripts/particle-lab/christmas.js';
import {
  CHRISTMAS_QUALITY_TIERS, createQualityState, stepChristmasQuality
} from '../scripts/particle-lab/field.js';

function run(q, frameMs, seconds) {
  const dt = frameMs / 1000;
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i += 1) q = stepChristmasQuality(q, frameMs, dt);
  return q;
}

test('the opening clock keeps every beat but finishes in about 9.4 s', () => {
  assert.equal(OPENING.total, 15);
  assert.ok(CHRISTMAS_OPENING_RATE > 1);
  const wallSeconds = OPENING.total / CHRISTMAS_OPENING_RATE;
  assert.ok(wallSeconds > 8.5 && wallSeconds < 10, `unexpected opening length ${wallSeconds}`);
  // No stage may be scheduled after its all-dressed title hand-off.
  for (const key of ['flightStart', 'flightEnd', 'seedDrop', 'seedLand', 'rippleEnd', 'growStart', 'growEnd', 'decorStart', 'appleStart', 'appleEnd', 'orbitStart', 'orbitEnd', 'cardsStart', 'cardsEnd', 'snowStart', 'snowEnd', 'themeEnd', 'titleStart', 'titleEnd']) {
    assert.ok(Number.isFinite(OPENING[key]) && OPENING[key] >= 0 && OPENING[key] <= OPENING.total, key);
  }
});

test('a smooth 60 fps Christmas stage stays at full quality with bloom', () => {
  const q = run(createQualityState(80000), 16.7, 8);
  assert.equal(q.christmasLevel || 0, 0);
  assert.equal(q.dprScale, 1);
  assert.equal(q.activeFraction, 1);
  assert.equal(q.bloom, true);
  assert.ok(q.ema < 18);
});

test('sustained low fps steps through resolution, bloom and particle budget', () => {
  const start = createQualityState(80000);
  const first = run(start, 50, 2.4);
  assert.ok((first.christmasLevel || 0) >= 1, 'first slow windows should lower quality');
  assert.ok(first.dprScale < 1);
  const last = run(first, 90, 8);
  assert.equal(last.christmasLevel, CHRISTMAS_QUALITY_TIERS.length - 1);
  assert.equal(last.bloom, false);
  assert.ok(last.dprScale <= 0.48 + 1e-9);
  assert.ok(last.activeFraction <= 0.46 + 1e-9);
  assert.ok(last.activeFraction >= 0.40, 'never drops below the gesture floor');
});

test('quality climbs back after sustained smooth frames', () => {
  const low = run(createQualityState(80000), 100, 8);
  assert.equal(low.bloom, false);
  const restored = run(low, 16.7, 20);
  assert.equal(restored.christmasLevel, 0);
  assert.equal(restored.bloom, true);
  assert.ok(restored.dprScale > low.dprScale);
  assert.ok(restored.activeFraction > low.activeFraction);
});
