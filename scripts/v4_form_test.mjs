/* V4.6 weather-form regression: the sculpture must be driven continuously by
   the live weather, deterministic, finite, and free of structural jumps.
   Runs without a browser: form.js is pure math. */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const SRC = readFileSync(new URL('../scripts/v4/form.js', import.meta.url), 'utf8');
const mod = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64'));
const { weatherForm, sculptureShape } = mod;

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
    assert.equal(shape.length, 3, 'V4.6.1 keeps three ordered blades');
    for (const s of shape) {
      for (const key of ['radius', 'height', 'twist', 'width', 'roll', 'scoop', 'phase', 'warp', 'cut']) {
        assert.ok(Number.isFinite(s[key]), key + ' not finite');
      }
      assert.ok(s.radius > 0.05 && s.radius < 1.25, 'radius outside architectural bounds');
      assert.ok(s.width > 0.02 && s.width < 0.75, 'width outside architectural bounds');
      assert.ok(s.height < 4.2, 'height outside architectural bounds');
      assert.ok(s.twist > 0, 'all blades must twist the same way');
      assert.ok(s.cut >= 0 && s.cut < 0.25, 'slit must stay a slit');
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

ok('a small weather change moves the shape continuously', () => {
  const a = sculptureShape(weatherForm({ temp: 18, hum: 55, wind: 10, dir: 180, cloud: 40, precip: 0, wx: 'cloudy' }));
  const b = sculptureShape(weatherForm({ temp: 18.2, hum: 55.4, wind: 10.2, dir: 181, cloud: 40.5, precip: 0, wx: 'cloudy' }));
  for (let i = 0; i < a.length; i++) {
    for (const key of ['radius', 'height', 'twist', 'width', 'phase', 'cut']) {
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

ok('blades stay azimuthally separated, so the sheets cannot braid', () => {
  const fronts = [
    { temp: 18, hum: 35, wind: 3, dir: 0, cloud: 5, precip: 0, wx: 'clear' },
    { temp: 27, hum: 100, wind: 90, dir: 270, cloud: 100, precip: 40, wx: 'storm' }
  ];
  for (const w of fronts) {
    const shape = sculptureShape(weatherForm(w));
    for (let i = 0; i < shape.length - 1; i++) {
      const s = shape[i];
      // worst-case half width at full flare over the worst-case mid radius
      const halfW = s.width * 1.06;
      const angular = halfW / Math.max(0.2, s.radius * 1.06);
      const separation = Math.abs(shape[i + 1].phase - s.phase);
      assert.ok(separation > angular * 2.0,
        'blade ' + i + ' half-width ' + angular.toFixed(2) + ' rad overlaps its neighbour');
    }
  }
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exit(1);
