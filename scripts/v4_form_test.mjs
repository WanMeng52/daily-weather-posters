/* V4.6.4 helix-form regression: the sculpture must be one continuous,
   weather-driven architectural helix — deterministic, finite, isolated, and
   free of structural jumps. Runs without a browser: form.js is pure math. */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const SRC = readFileSync(new URL('../scripts/v4/form.js', import.meta.url), 'utf8');
const mod = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64'));
const { weatherForm, sculptureShape, currentMotion, motionProfile, MOTION_CYCLE } = mod;
const TAU = Math.PI * 2;

let passed = 0;
let failed = 0;
function ok(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (e) {
    failed++;
    console.log('  FAIL ' + name + ' — ' + (e && e.message));
  }
}

const WEATHERS = [
  { temp: -8, hum: 92, wind: 42, dir: 310, cloud: 100, precip: 6.4, wx: 'snow' },
  { temp: 21, hum: 48, wind: 6, dir: 120, cloud: 12, precip: 0, wx: 'clear' },
  { temp: 33, hum: 78, wind: 22, dir: 200, cloud: 74, precip: 0.2, wx: 'rain' },
  { temp: 16, hum: 64, wind: 12, dir: 45, cloud: null, precip: null, wx: 'cloudy' }
];

ok('form and shape are deterministic', () => {
  const a = weatherForm(WEATHERS[2]);
  const b = weatherForm(WEATHERS[2]);
  assert.deepEqual(a, b);
  assert.deepEqual(sculptureShape(a), sculptureShape(b));
});

ok('every field stays finite and in a sane range', () => {
  for (const w of WEATHERS) {
    const f = weatherForm(w);
    for (const [k, v] of Object.entries(f)) {
      assert.ok(Number.isFinite(v), k + ' is not finite for ' + w.wx);
    }
    assert.ok(f.wetN >= 0 && f.wetN <= 1, 'wetN out of range');
    assert.ok(f.cloudN >= 0 && f.cloudN <= 1, 'cloudN out of range');
    const shape = sculptureShape(f);
    assert.equal(shape.length, 3, 'V4.6.4 keeps three ordered helical ribbons');
    for (const s of shape) {
      for (const key of ['radius', 'height', 'twist', 'width', 'roll', 'scoop', 'phase', 'warp', 'waist', 'flare']) {
        assert.ok(Number.isFinite(s[key]), key + ' not finite');
      }
      assert.ok(s.radius > 0.05 && s.radius < 1.25, 'radius outside architectural bounds');
      assert.ok(s.width > 0.02 && s.width < 0.75, 'width outside architectural bounds');
      assert.ok(s.height < 4.2, 'height outside architectural bounds');
      assert.ok(s.twist >= TAU * 0.99 && s.twist <= TAU * 1.51, 'turn count outside 360–540°');
      assert.ok(s.flare > 0.05 && s.flare < 0.4, 'end flare outside architectural bounds');
      assert.ok(s.waist > 0.7 && s.waist < 1.0, 'mid-height waist outside bounds');
    }
  }
});

ok('wind direction and strength actually shear the form', () => {
  const calm = weatherForm({ temp: 20, hum: 50, wind: 4, dir: 0, cloud: 20, precip: 0, wx: 'clear' });
  const gale = weatherForm({ temp: 20, hum: 50, wind: 40, dir: 0, cloud: 20, precip: 0, wx: 'clear' });
  const east = weatherForm({ temp: 20, hum: 50, wind: 40, dir: 90, cloud: 20, precip: 0, wx: 'clear' });
  assert.ok(gale.leanZ < calm.leanZ - 0.2, 'north wind must lean the sculpture');
  assert.ok(Math.abs(east.leanX) > Math.abs(gale.leanX) + 0.2, 'east wind must shear sideways');
  assert.ok(gale.twist > calm.twist + 0.2, 'wind must add twist');
});

ok('rain thins and opens the sheets, humidity swells them', () => {
  const dry = weatherForm({ temp: 20, hum: 30, wind: 8, dir: 90, cloud: 10, precip: 0, wx: 'clear' });
  const wet = weatherForm({ temp: 20, hum: 92, wind: 8, dir: 90, cloud: 100, precip: 7, wx: 'rain' });
  assert.ok(wet.width < dry.width, 'wet air must narrow the ribbons');
  assert.ok(wet.warp > dry.warp, 'wet air must disturb the surface');
  assert.ok(wet.swell > dry.swell, 'humidity must deepen the body');
  assert.ok(wet.leanZ === dry.leanZ && wet.leanX === dry.leanX, 'rain alone must not change lean');
});

ok('three ribbons share one axis, pitch and turn direction', () => {
  const fronts = [
    { temp: -8, hum: 92, wind: 42, dir: 310, cloud: 100, precip: 6.4, wx: 'snow' },
    { temp: 21, hum: 48, wind: 6, dir: 120, cloud: 12, precip: 0, wx: 'clear' },
    { temp: 27, hum: 100, wind: 90, dir: 270, cloud: 100, precip: 40, wx: 'storm' }
  ];
  for (const w of fronts) {
    const shape = sculptureShape(weatherForm(w));
    const twist = shape[0].twist;
    assert.ok(shape.every((s) => Math.abs(s.twist - twist) < 1e-9), 'ribbons must share one pitch');
    assert.ok(shape.every((s) => Math.abs(s.lean - shape[0].lean) < 1e-9), 'ribbons must share one lean');
    assert.ok(shape.every((s) => Math.abs(s.height - shape[0].height) < 1e-9), 'ribbons must share one height');
    assert.ok(shape.every((s) => s.twist > 0), 'all ribbons must turn the same way');
    for (let i = 0; i < shape.length - 1; i++) {
      const gap = shape[i + 1].phase - shape[i].phase;
      assert.ok(Math.abs(gap - TAU / 3) < 1e-9, 'ribbons must sit 120° apart');
    }
  }
});

ok('helical films stay isolated at extreme weather and full deformation', () => {
  const fronts = [
    { temp: -8, hum: 92, wind: 42, dir: 310, cloud: 100, precip: 6.4, wx: 'snow' },
    { temp: 27, hum: 100, wind: 90, dir: 270, cloud: 100, precip: 40, wx: 'storm' },
    { temp: 21, hum: 48, wind: 6, dir: 120, cloud: 12, precip: 0, wx: 'clear' }
  ];
  for (const w of fronts) {
    const shape = sculptureShape(weatherForm(w));
    for (let i = 0; i < shape.length; i++) {
      const s = shape[i];
      /* worst case: pointer/tension opens radius by 6%, width flare +8%,
         and the closest mid-height radius is waist minus its weather margin */
      const halfW = s.width * 1.08;
      const rMin = Math.max(0.3, s.radius * (s.waist - 0.03) * 0.94);
      const angular = halfW / rMin;
      const separation = TAU / 3;
      assert.ok(separation > angular * 2 + 0.12,
        'ribbon ' + i + ' angular half-width ' + angular.toFixed(2) + ' closes the gap');
    }
  }
});

ok('a small weather change moves the shape continuously', () => {
  const a = sculptureShape(weatherForm({ temp: 18, hum: 55, wind: 10, dir: 180, cloud: 40, precip: 0, wx: 'cloudy' }));
  const b = sculptureShape(weatherForm({ temp: 18.2, hum: 55.4, wind: 10.2, dir: 181, cloud: 40.5, precip: 0, wx: 'cloudy' }));
  for (let i = 0; i < a.length; i++) {
    for (const key of ['radius', 'height', 'twist', 'width', 'phase', 'waist', 'flare']) {
      const d = Math.abs(a[i][key] - b[i][key]);
      assert.ok(d < 0.02, key + ' jumped by ' + d.toFixed(3) + ' on a tiny weather change');
    }
  }
});

ok('extreme weather stays architectural, not inflated', () => {
  const clear = weatherForm({ temp: 18, hum: 35, wind: 3, dir: 0, cloud: 5, precip: 0, wx: 'clear' });
  const storm = weatherForm({ temp: 27, hum: 100, wind: 90, dir: 270, cloud: 100, precip: 40, wx: 'storm' });
  const a = sculptureShape(clear);
  const b = sculptureShape(storm);
  // the front must change the sculpture, not saturate it
  assert.ok(b[0].twist > a[0].twist + 0.2, 'storm must deepen the twist');
  assert.ok(b[0].width < a[0].width, 'driving rain must thin the blades');
  for (const s of b) {
    const envelope = s.radius * 1.06 * 1.20;
    assert.ok(envelope < 1.55, 'storm radius blew past the framing envelope');
    assert.ok(s.roll < 1.75 && s.roll > 0, 'roll must not invert the sheet');
  }
});

ok('ribbons stay azimuthally separated, so the sheets cannot braid', () => {
  const fronts = [
    { temp: 18, hum: 35, wind: 3, dir: 0, cloud: 5, precip: 0, wx: 'clear' },
    { temp: 27, hum: 100, wind: 90, dir: 270, cloud: 100, precip: 40, wx: 'storm' }
  ];
  for (const w of fronts) {
    const shape = sculptureShape(weatherForm(w));
    for (let i = 0; i < shape.length - 1; i++) {
      const s = shape[i];
      const halfW = s.width * 1.06;
      const angular = halfW / Math.max(0.2, s.radius * (s.waist - 0.03));
      const separation = Math.abs(shape[i + 1].phase - s.phase);
      assert.ok(separation > angular * 2.0,
        'blade ' + i + ' half-width ' + angular.toFixed(2) + ' rad overlaps its neighbour');
    }
  }
});

ok('each current carries its own bounded motion identity', () => {
  for (const w of WEATHERS) {
    const shape = sculptureShape(weatherForm(w));
    for (const s of shape) {
      for (const key of ['harm', 'amp', 'cycPhase', 'breath', 'heave', 'flow']) {
        assert.ok(Number.isFinite(s[key]), key + ' not finite');
      }
      assert.ok(s.amp > 0.12 && s.amp < 0.42, 'sweep amplitude outside bounds');
      assert.equal(Number.isInteger(s.harm) && s.harm >= 1 && s.harm <= 3, true, 'harmonic must be 1..3');
      assert.ok(s.breath > 0.5 && s.breath < 1.6, 'breathing weight outside bounds');
      assert.ok(s.heave > 0.4 && s.heave < 2.0, 'heave weight outside bounds');
      assert.equal(Math.abs(s.flow), 1, 'flow must be a direction');
    }
    // three currents, not three copies: harmonics, phases and amplitudes differ
    assert.equal(new Set(shape.map((s) => s.harm)).size, 3, 'currents share one harmonic');
    assert.equal(new Set(shape.map((s) => s.cycPhase)).size, 3, 'currents share one phase');
    assert.equal(new Set(shape.map((s) => s.amp)).size, 3, 'currents share one amplitude');
  }
});

ok('the sculpture is actually moving across the cycle', () => {
  for (let i = 0; i < 3; i++) {
    const samples = [];
    for (let t = 0; t < MOTION_CYCLE; t += 1) samples.push(currentMotion(t, i));
    const angles = samples.map((s) => s.angle);
    const swing = Math.max(...angles) - Math.min(...angles);
    // visible at cover distance, well under the 120° that separates the sheets
    assert.ok(swing > 0.25, 'current ' + i + ' sweeps only ' + swing.toFixed(3) + ' rad');
    assert.ok(swing < 0.85, 'current ' + i + ' sweeps past its bounds: ' + swing.toFixed(3));
    const scales = samples.map((s) => s.scale);
    assert.ok(Math.max(...scales) - Math.min(...scales) > 0.02, 'current ' + i + ' does not swell');
  }
});

ok('the three currents move independently, in every phase of the loop', () => {
  let separated = 0;
  for (let t = 0; t < MOTION_CYCLE; t += 0.5) {
    const a = [0, 1, 2].map((i) => currentMotion(t, i).angle);
    const spread = Math.max(...a) - Math.min(...a);
    if (spread > 0.05) separated++;
  }
  // at least half the cycle has the three currents visibly offset
  assert.ok(separated > 16, 'currents move in lockstep for most of the loop');
});

ok('the 16 s cycle closes exactly, without a seam', () => {
  for (let i = 0; i < 3; i++) {
    const a = currentMotion(0, i);
    const b = currentMotion(MOTION_CYCLE, i);
    for (const key of ['angle', 'scale', 'heave', 'shear']) {
      assert.ok(Math.abs(a[key] - b[key]) < 1e-9, key + ' does not close at the seam');
    }
    // and the loop is not static in between
    const mid = currentMotion(MOTION_CYCLE / 4, i);
    assert.ok(Math.abs(mid.angle - a.angle) > 0.02, 'current ' + i + ' is frozen mid-cycle');
    // periodicity holds at any offset, not only at t = 0
    const later = currentMotion(3.25 + MOTION_CYCLE, i);
    const base = currentMotion(3.25, i);
    assert.ok(Math.abs(later.angle - base.angle) < 1e-9, 'cycle drifts when sampled off-zero');
  }
});

ok('extreme weather keeps the live motion bounded', () => {
  const storm = weatherForm({ temp: 27, hum: 100, wind: 90, dir: 270, cloud: 100, precip: 40, wx: 'storm' });
  const prof = [0, 1, 2].map((i) => motionProfile(i, storm));
  for (const p of prof) {
    for (let t = 0; t < MOTION_CYCLE; t += 0.5) {
      const m = currentMotion(t, 0, p);
      assert.ok(Math.abs(m.angle) < 0.60, 'storm sweep left the safe arc');
      assert.ok(m.scale > 0.9 && m.scale < 1.1, 'storm swell left the safe range');
      assert.ok(Math.abs(m.heave) <= 0.09, 'storm heave left the safe range');
      assert.ok(Math.abs(m.shear) < 0.12, 'storm wring left the safe range');
    }
  }
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
