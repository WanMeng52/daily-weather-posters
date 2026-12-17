import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import {
  WEATHER_PRESETS,
  presetWeather,
  normalizeWeather,
  wxOf,
  buildFieldState,
  deriveMorph,
  easeState,
  stateDelta,
  buildParticleData,
  PARTICLE_TIERS,
  pickInitialCount,
  createQualityState,
  stepQuality,
  qualityLabel
} from '../scripts/particle-lab/field.js';
import { weatherForm, fluidBody } from '../scripts/v4/form.js';
import { PARTICLE_VERT, PARTICLE_FRAG } from '../scripts/particle-lab/shaders.js';
import { ParticleEngine } from '../scripts/particle-lab/engine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

function runFrames(q, seconds, frameMs, fps) {
  let s = q;
  const dt = 1 / fps;
  const n = Math.round(seconds * fps);
  for (let i = 0; i < n; i += 1) s = stepQuality(s, frameMs, dt);
  return s;
}

test('V4.6.8 body is reused verbatim, not re-derived by the lab', () => {
  const preset = presetWeather('rain');
  const direct = fluidBody(weatherForm(preset));
  const state = buildFieldState(preset);
  assert.deepEqual(state.body, direct);
  assert.equal(state.body.length, 3);
  for (const current of state.body) {
    for (const key of ['radius', 'width', 'thick', 'twist', 'height', 'warp', 'harm', 'amp', 'breath', 'heave', 'flow']) {
      assert.ok(Number.isFinite(current[key]), key + ' must be finite');
    }
  }
});

test('weather presets map through the V4.6.8 structural vector', () => {
  const clear = buildFieldState(presetWeather('clear'));
  const clouds = buildFieldState(presetWeather('clouds'));
  const rain = buildFieldState(presetWeather('rain'));

  for (const state of [clear, clouds, rain]) {
    assert.ok(state.form.turns >= 1 && state.form.turns <= 1.5);
    assert.ok(state.form.width > 0.4 && state.form.width < 1.2);
    assert.ok(state.visual.density >= 0.55 && state.visual.density <= 1);
    assert.ok(state.visual.turbulence > 0 && state.visual.turbulence < 0.6);
    assert.ok(state.visual.drift > 0 && state.visual.drift < 0.06);
    assert.ok(state.visual.pointSize > 0.7 && state.visual.pointSize < 1.3);
  }

  assert.ok(rain.form.turns > clear.form.turns, 'rain must open the pitch');
  assert.ok(rain.form.width < clear.form.width, 'rain must thin the current');
  assert.ok(rain.visual.turbulence > clouds.visual.turbulence, 'rain must disturb more than cloud');
  assert.ok(clouds.visual.turbulence > clear.visual.turbulence, 'cloud must disturb more than clear');
  assert.ok(rain.visual.density >= clouds.visual.density, 'rain must carry at least cloud density');
});

test('V4.9b maps six weather types to distinct continuous morphologies', () => {
  const keys = ['clear', 'clouds', 'rain', 'snow', 'storm', 'fog'];
  const states = {};
  for (const key of keys) states[key] = buildFieldState(presetWeather(key));

  for (const key of keys) {
    const m = states[key].morph;
    assert.ok(m, key + ' must publish a morph target');
    for (const field of ['open', 'gather', 'descend', 'vortex', 'diffuse', 'suspend', 'branch', 'fold', 'cavity', 'converge', 'asym', 'sparkle']) {
      assert.ok(Number.isFinite(m[field]), key + '.' + field + ' must be finite');
      assert.ok(m[field] >= 0 && m[field] <= 1, key + '.' + field + ' must stay normalized');
    }
    assert.ok(Number.isFinite(m.brightness) && m.brightness >= 0.75 && m.brightness <= 1.32);
    assert.ok(Number.isFinite(m.swirlX) && Number.isFinite(m.swirlZ));
  }

  assert.ok(states.clear.morph.open > states.clouds.morph.open, 'clear must open the field');
  assert.ok(states.clouds.morph.gather > states.clear.morph.gather, 'cloud must gather the field');
  assert.ok(states.rain.morph.descend > states.clouds.morph.descend, 'rain must descend');
  assert.ok(states.rain.morph.descend > 0.9, 'rain must strongly stretch downward');
  assert.ok(states.storm.morph.vortex > states.rain.morph.vortex, 'storm must add directional vortex');
  assert.ok(states.storm.morph.vortex > 0.9, 'storm vortex must be dominant');
  assert.ok(states.fog.morph.diffuse > states.clouds.morph.diffuse, 'fog must diffuse');
  assert.ok(states.fog.morph.diffuse > 0.9, 'fog diffusion must be dominant');
  assert.ok(states.snow.morph.suspend > states.rain.morph.suspend, 'snow must suspend');
  assert.ok(states.snow.morph.suspend > 0.9, 'snow suspension must be dominant');
  assert.ok(Math.hypot(states.storm.morph.swirlX, states.storm.morph.swirlZ) > 0.5, 'storm must carry a wind direction');

  const direct = deriveMorph(states.clear.form, states.clear.weather);
  assert.deepEqual(direct, states.clear.morph, 'deriveMorph must be pure and deterministic');
});

test('morph target eases in the same continuous transition as the body', () => {
  const clear = buildFieldState(presetWeather('clear'));
  const storm = buildFieldState(presetWeather('storm'));
  const mid = easeState(clear, storm, 1 / 30, 1.7);
  assert.ok(mid.morph, 'transition must carry a morph state');
  assert.ok(mid.morph.vortex > clear.morph.vortex && mid.morph.vortex < storm.morph.vortex);
  assert.ok(mid.morph.open < clear.morph.open && mid.morph.open > storm.morph.open);
  assert.ok(stateDelta(mid, storm) < stateDelta(clear, storm));
});

test('weather → form is continuous for a tiny weather change', () => {
  const base = presetWeather('clouds');
  const a = buildFieldState(base);
  const b = buildFieldState({ ...base, temp: base.temp + 0.01, wind: base.wind + 0.01 });
  let max = 0;
  for (let i = 0; i < a.body.length; i += 1) {
    for (const key of Object.keys(a.body[i])) {
      if (typeof a.body[i][key] !== 'number') continue;
      max = Math.max(max, Math.abs(a.body[i][key] - b.body[i][key]));
    }
  }
  assert.ok(max < 0.01, 'a 0.01 weather step must not jump the body: ' + max);
});

test('normalizeWeather keeps missing fields missing and maps cloudy', () => {
  const a = normalizeWeather({ wx: 'cloudy', temp: '12', hum: '', cloud: null, city: 'X' });
  assert.equal(a.wx, 'clouds');
  assert.equal(a.temp, 12);
  assert.equal(a.hum, null);
  assert.equal(a.cloud, null);
  assert.equal(a.hasData, true);
  assert.equal(a.city, 'X');

  const b = normalizeWeather({});
  assert.equal(b.wx, 'clouds');
  assert.equal(b.temp, null);
  assert.equal(b.hasData, false);
});

test('WMO codes map to the supported conditions', () => {
  assert.equal(wxOf(0), 'clear');
  assert.equal(wxOf(2), 'clouds');
  assert.equal(wxOf(45), 'fog');
  assert.equal(wxOf(61), 'rain');
  assert.equal(wxOf(71), 'snow');
  assert.equal(wxOf(81), 'rain');
  assert.equal(wxOf(95), 'storm');
  assert.equal(wxOf(undefined), 'clouds');
});

test('continuous weather transition converges without overshoot', () => {
  const a = buildFieldState(presetWeather('clear'));
  const b = buildFieldState(presetWeather('rain'));
  const start = stateDelta(a, b);
  let s = a;
  let previous = start;
  for (let i = 0; i < 90; i += 1) {
    s = easeState(s, b, 1 / 60, 1.7);
    const d = stateDelta(s, b);
    assert.ok(d <= previous + 1e-6, 'eased state must not diverge');
    previous = d;
  }
  assert.ok(previous < start * 0.2, '2 s should remove most of the delta');

  for (let i = 0; i < 600; i += 1) s = easeState(s, b, 1 / 60, 1.7);
  assert.ok(stateDelta(s, b) < 1e-4, 'transition must settle');

  const clamped = easeState(a, b, 10, 1.7);
  assert.ok(stateDelta(clamped, b) > 0.05, 'a huge dt must not teleport');
});

test('particle sampler is deterministic and stratified', () => {
  const count = 30000;
  const a = buildParticleData(count, 49);
  const b = buildParticleData(count, 49);
  assert.equal(a.count, count);
  for (const key of ['aU', 'aTheta', 'aRad', 'aCurrent', 'aCurrentB', 'aBlend', 'aSeed', 'aSize']) {
    assert.ok(a[key] instanceof Float32Array);
    assert.equal(a[key].length, count);
    for (let i = 0; i < count; i += 1) {
      assert.equal(a[key][i], b[key][i], key + ' must be deterministic at ' + i);
    }
  }

  let shell = 0;
  let volume = 0;
  let weave = 0;
  let fringe = 0;
  const perCurrent = [0, 0, 0];
  for (let i = 0; i < count; i += 1) {
    const u = a.aU[i];
    const th = a.aTheta[i];
    const rad = a.aRad[i];
    assert.ok(u >= 0 && u < 1, 'u out of range');
    assert.ok(th >= 0 && th < Math.PI * 2 + 1e-6, 'theta out of range');
    assert.ok(rad >= 0.15 && rad <= 1.82, 'radial fraction out of range');
    assert.ok(a.aSize[i] >= 0.54 && a.aSize[i] <= 1.61, 'size out of range');
    assert.ok(a.aSeed[i] >= 0 && a.aSeed[i] < 1, 'seed out of range');
    const current = a.aCurrent[i];
    assert.ok(current === 0 || current === 1 || current === 2);
    const currentB = a.aCurrentB[i];
    const blend = a.aBlend[i];
    assert.ok(currentB === 0 || currentB === 1 || currentB === 2);
    assert.ok(blend >= 0 && blend <= 1, 'blend out of range');
    assert.ok(blend <= 0.01 || currentB !== current, 'weave must use a different current');
    perCurrent[current] += 1;
    if (blend > 0.01) weave += 1;
    else if (rad < 0.99) volume += 1;
    else if (rad > 1.02) fringe += 1;
    else shell += 1;
  }

  for (const n of perCurrent) {
    assert.ok(Math.abs(n / count - 1 / 3) < 0.01, 'three currents must stay balanced');
  }
  assert.ok(Math.abs(shell / count - 0.54) < 0.01, 'skin fraction');
  assert.ok(Math.abs(volume / count - 0.22) < 0.01, 'volume fraction');
  assert.ok(Math.abs(weave / count - 0.14) < 0.01, 'weave fraction');
  assert.ok(Math.abs(fringe / count - 0.10) < 0.01, 'fringe fraction');
});

test('particle tiers and initial count follow the brief', () => {
  assert.deepEqual(PARTICLE_TIERS.map((t) => t.count), [30000, 80000, 150000]);
  assert.equal(pickInitialCount({ mobile: true }), 30000);
  assert.equal(pickInitialCount({ mobile: false }), 80000);
  assert.equal(pickInitialCount({}), 80000);
});

test('quality governor degrades DPR then budget, and restores them', () => {
  let q = createQualityState(80000, { mobile: false });
  assert.equal(q.dprScale, 1);
  assert.equal(q.activeFraction, 1);
  assert.equal(q.maxDpr, 2);

  q = runFrames(q, 7, 30, 30);
  assert.ok(q.dprScale < 1, 'sustained slow frames must lower DPR');
  assert.ok(q.activeFraction <= 1);
  assert.ok(q.dprScale >= 0.7);

  q = runFrames(q, 40, 30, 30);
  assert.ok(q.activeFraction < 1, 'the governor must eventually trim geometry too');
  assert.ok(q.activeFraction >= 0.55, 'never below the geometry floor');
  assert.ok(q.dprScale >= 0.7, 'never below the DPR floor');
  assert.match(qualityLabel(q), /^AUTO · DPR \d+% · \d+%$/);

  q = runFrames(q, 40, 8, 60);
  assert.equal(q.activeFraction, 1, 'fast frames must restore the budget');
  assert.equal(q.dprScale, 1, 'fast frames must restore DPR');
});

test('quality governor floors hold under a long stall', () => {
  let q = createQualityState(30000, { mobile: true });
  assert.equal(q.maxDpr, 1.75);
  q = runFrames(q, 120, 60, 20);
  assert.ok(q.dprScale >= 0.7);
  assert.ok(q.activeFraction >= 0.55);
});

test('interaction state machine exposes dissolve → gather, and weather targets', () => {
  let latest = null;
  const engine = new ParticleEngine(null, {
    reduced: true,
    mobile: true,
    onWeather: (state) => { latest = state; }
  });

  assert.equal(engine.state.mode, 'FLOW');
  engine.holdStart();
  assert.equal(engine.state.mode, 'DISSOLVE');
  engine.holdEnd();
  assert.equal(engine.state.mode, 'GATHER');

  engine.setPreset('rain');
  assert.equal(latest.weather.wx, 'rain');
  assert.equal(latest.weather.precip, 4.8);
  assert.equal(engine.state.mode, 'GATHER');
  engine.dispose();
});

test('shader source keeps one additive point program and the V4 centreline', () => {
  assert.match(PARTICLE_VERT, /attribute float aU;/);
  assert.match(PARTICLE_VERT, /attribute float aCurrent;/);
  assert.match(PARTICLE_VERT, /attribute float aCurrentB;/);
  assert.match(PARTICLE_VERT, /attribute float aBlend;/);
  assert.match(PARTICLE_VERT, /float pick3m\(vec3 v\)/);
  assert.match(PARTICLE_VERT, /float curMix = mix\(aCurrent, aCurrentB, aBlend\)/);
  assert.match(PARTICLE_VERT, /vec3 centerPath\(/);
  assert.match(PARTICLE_VERT, /uniform float uDrift;/);
  assert.match(PARTICLE_VERT, /uDeconstruct/);
  assert.match(PARTICLE_VERT, /uniform float uOpen;/);
  assert.match(PARTICLE_VERT, /uniform float uVortex;/);
  assert.match(PARTICLE_VERT, /uniform float uSuspend;/);
  assert.match(PARTICLE_VERT, /uniform vec2 uSwirlDir;/);
  assert.match(PARTICLE_VERT, /float ridge =/);
  assert.match(PARTICLE_VERT, /uBrightness/);
  assert.match(PARTICLE_VERT, /uSparkle/);
  assert.match(PARTICLE_VERT, /axisBend/);
  assert.match(PARTICLE_VERT, /facets/);
  assert.match(PARTICLE_VERT, /gl_PointSize/);
  assert.match(PARTICLE_FRAG, /gl_PointCoord/);
  assert.doesNotMatch(PARTICLE_VERT, /texture2D|sampler2D/);
  assert.doesNotMatch(PARTICLE_FRAG, /texture2D|sampler2D/);
});

test('engine keeps the rendering contract: one draw call, GPU-only motion, disposal', () => {
  const engine = readFileSync(resolve(ROOT, 'scripts/particle-lab/engine.js'), 'utf8');
  assert.match(engine, /const THREE_VERSION = '0\.160\.1'/);
  assert.match(engine, /new THREE\.Points\(/);
  assert.match(engine, /_applyMorphUniforms/);
  assert.match(engine, /uSwirlDir\.value\.set/);
  assert.match(engine, /setAttribute\('aBlend'/);
  assert.match(engine, /setDrawRange/);
  assert.match(engine, /visibilitychange/);
  assert.match(engine, /forceContextLoss/);
  assert.match(engine, /prefers-reduced-motion/);
  assert.doesNotMatch(engine, /Math\.random/);

  const field = readFileSync(resolve(ROOT, 'scripts/particle-lab/field.js'), 'utf8');
  assert.doesNotMatch(field, /Math\.random/);
  assert.match(field, /from '\.\.\/v4\/form\.js'/);
});

test('page exposes the lab without replacing the homepage', () => {
  const html = readFileSync(resolve(ROOT, 'particle-lab.html'), 'utf8');
  assert.match(html, /id="field-canvas"/);
  assert.match(html, /data-weather="clear"/);
  assert.match(html, /data-weather="clouds"/);
  assert.match(html, /data-weather="rain"/);
  assert.match(html, /data-weather="snow"/);
  assert.match(html, /data-weather="storm"/);
  assert.match(html, /data-weather="fog"/);
  assert.match(html, /data-lab-model="mobius"/);
  assert.match(html, /data-lab-model="legacy"/);
  assert.match(html, /data-model="V8\.4\.0"/);
  assert.match(html, /data-count="30000"/);
  assert.match(html, /data-count="80000"/);
  assert.match(html, /data-count="150000"/);
  assert.match(html, /id="hold-btn"/);
  assert.match(html, /scripts\/particle-lab\/page\.js/);
  /* The V8.4.0 registry surfaces the legacy liquid form again as a
     first-class model; the old embedded v4 hero/wx3d canvases stay gone. */
  assert.doesNotMatch(html, /wx3d-canvas|v4-hero/i);
});
