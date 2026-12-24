import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ChristmasPointer,
  christmasPointerSample,
} from '../scripts/particle-lab/christmas-pointer.js';

const STRAIGHT = Object.freeze({ indexExt: 1.15, midExt: 0.8, ringExt: 0.8, pinkyExt: 0.8 });
const sample = (overrides = {}) => ({ x: 0.5, y: 0.5, ...STRAIGHT, ...overrides });
const bent = (overrides = {}) => sample({ indexExt: 0.9, ...overrides });

test('landmark adapter mirrors X and rejects incomplete hands', () => {
  const hand = Array.from({ length: 21 }, () => ({}));
  hand[0] = { x: 0.5, y: 0.6 };
  hand[6] = { x: 0.5, y: 0.4 };
  hand[8] = { x: 0.3, y: 0.2 };
  hand[10] = { x: 0.5, y: 0.4 };
  hand[12] = { x: 0.5, y: 0.58 };
  hand[14] = { x: 0.6, y: 0.4 };
  hand[16] = { x: 0.61, y: 0.56 };
  hand[18] = { x: 0.7, y: 0.4 };
  hand[20] = { x: 0.71, y: 0.55 };
  hand[4] = hand[5] = hand[9] = hand[13] = { x: 0.5, y: 0.5 };
  hand[19] = { x: 0.7, y: 0.48 };
  const s = christmasPointerSample(hand);
  assert.equal(s.x, 0.7);
  assert.equal(s.y, 0.2);
  assert.ok(s.indexExt > 2);
  assert.ok(s.midExt < 0.2);
  hand[8] = { x: NaN, y: 0.2 };
  assert.equal(christmasPointerSample(hand), null);
  assert.equal(christmasPointerSample(hand.slice(0, 20)), null);
  assert.equal(christmasPointerSample(null), null);
});

test('straight index with three folded fingers points, then arms after confirmation', () => {
  const p = new ChristmasPointer();
  let out = p.update(sample(), 1000);
  assert.equal(out.active, true);
  assert.equal(out.phase, 'tracking');
  assert.equal(out.armed, false);
  out = p.update(sample(), 1099);
  assert.equal(out.armed, false);
  out = p.update(sample(), 1110);
  assert.equal(out.armed, true);
  assert.equal(out.pressed, false);
});

test('requires an index point with at least two other fingers folded', () => {
  const p = new ChristmasPointer();
  assert.equal(p.update(sample({ midExt: 1.2, ringExt: 1.2 }), 1000).active, false);
  assert.equal(p.update(sample({ indexExt: 1.04 }), 1200).active, false);
  let out = p.update(sample({ indexExt: 1.1, midExt: 1.04 }), 1400);
  assert.equal(out.active, true);
  out = p.update(sample({ indexExt: 1.06 }), 1420);
  assert.equal(out.active, true);
  out = p.update(sample({ indexExt: 1.04 }), 1430);
  assert.equal(out.active, false);
});

test('an early curl before arming is not a click', () => {
  const p = new ChristmasPointer();
  p.update(sample(), 1000);
  let out = p.update(bent(), 1040);
  assert.equal(out.active, false);
  assert.equal(out.clicked, false);
  out = p.update(sample(), 1120);
  assert.equal(out.phase, 'tracking');
  assert.equal(out.armed, false);
  assert.equal(out.clickCount, 0);
});

test('curl fires exactly one click after the short dwell and holds the latch', () => {
  const p = new ChristmasPointer();
  p.update(sample(), 1000);
  p.update(sample(), 1110);
  let out = p.update(bent(), 1115);
  assert.equal(out.phase, 'bending');
  assert.equal(out.pressed, true);
  assert.equal(out.clicked, false);
  assert.equal(out.progress, 0);
  out = p.update(bent(), 1170);
  assert.equal(out.phase, 'bending');
  assert.equal(out.clicked, false);
  assert.ok(out.progress > 0.8 && out.progress < 0.9);
  out = p.update(bent(), 1181);
  assert.equal(out.phase, 'latched');
  assert.equal(out.clicked, true);
  assert.equal(out.progress, 1);
  assert.equal(out.clickCount, 1);
  for (const t of [1190, 1240, 1290, 1340, 1390, 1440, 1490, 1540, 1590, 1640]) {
    out = p.update(bent(), t);
    assert.equal(out.phase, 'latched');
    assert.equal(out.clicked, false);
    assert.equal(out.clickCount, 1);
  }
});

test('straightening releases after debounce and requires a new arm before the next click', () => {
  const p = new ChristmasPointer();
  p.update(sample(), 1000);
  p.update(sample(), 1110);
  p.update(bent(), 1115);
  assert.equal(p.update(bent(), 1181).clicked, true);
  let out = p.update(sample({ indexExt: 1.08 }), 1220);
  assert.equal(out.phase, 'latched');
  assert.equal(out.armed, false);
  out = p.update(sample({ indexExt: 1.08 }), 1280);
  assert.equal(out.phase, 'latched');
  out = p.update(sample({ indexExt: 1.08 }), 1291);
  assert.equal(out.phase, 'latched');
  out = p.update(sample({ indexExt: 1.08 }), 1301);
  assert.equal(out.phase, 'tracking');
  assert.equal(out.pressed, false);
  assert.equal(out.armed, false);
  out = p.update(bent(), 1310);
  assert.equal(out.phase, 'idle');
  assert.equal(out.clickCount, 1);
  for (const t of [1320, 1360, 1400, 1435]) p.update(sample(), t);
  out = p.update(bent(), 1440);
  assert.equal(out.phase, 'bending');
  out = p.update(bent(), 1510);
  assert.equal(out.clicked, true);
  assert.equal(out.clickCount, 2);
});

test('straightening during click dwell cancels instead of firing late', () => {
  const p = new ChristmasPointer();
  p.update(sample(), 1000);
  p.update(sample(), 1110);
  let out = p.update(bent(), 1115);
  assert.equal(out.phase, 'bending');
  out = p.update(sample({ indexExt: 1.08 }), 1125);
  assert.equal(out.phase, 'tracking');
  assert.equal(out.clicked, false);
  assert.equal(out.armed, false);
  assert.equal(out.pressed, false);
  for (const t of [1140, 1160, 1180, 1200, 1220, 1240]) {
    out = p.update(sample({ indexExt: 1.08 }), t);
    assert.equal(out.clicked, false);
    assert.equal(out.clickCount, 0);
  }
  assert.equal(out.armed, true);
});

test('lost landmarks hide the pointer immediately and require rearming on return', () => {
  const p = new ChristmasPointer();
  p.update(sample(), 1000);
  p.update(sample(), 1110);
  let out = p.update(null, 1130);
  assert.equal(out.active, false);
  assert.equal(out.phase, 'idle');
  assert.equal(out.armed, false);
  out = p.update(sample({ x: 0.9 }), 1150);
  assert.equal(out.phase, 'tracking');
  assert.equal(out.armed, false);
  assert.equal(out.x, 0.9);
  out = p.update(sample({ x: 0.9 }), 1260);
  assert.equal(out.armed, true);
  out = p.update(null, 1600);
  assert.equal(out.active, false);
  out = p.update(sample({ x: 0.2 }), 1900);
  assert.equal(out.x, 0.2);
  assert.equal(out.armed, false);
});

test('smoothing follows the fingertip, jumps snap, and screen coordinates clamp to margins', () => {
  const p = new ChristmasPointer();
  p.update(sample({ x: 0.5 }), 1000);
  const alpha = 1 - Math.exp(-16 / p.config.smoothTauMs);
  let out = p.update(sample({ x: 0.65 }), 1016);
  assert.ok(Math.abs(out.x - (0.5 + 0.15 * alpha)) < 1e-9);
  out = p.update(sample({ x: 0.9 }), 1032);
  assert.equal(out.x, 0.9);
  out = p.update(sample({ x: 1.2, y: -0.5 }), 1048);
  assert.equal(out.x, 1 + p.config.rangeMargin);
  assert.equal(out.y, -p.config.rangeMargin);
});
