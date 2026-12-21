import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import {
  MOBIUS_CAMERA,
  mobiusPoint,
  mobiusWeatherProfile,
  mobiusSummary,
  sampleMobiusParticles
} from '../scripts/particle-lab/mobius.js';
import {
  MOBIUS_VERTEX,
  MOBIUS_FRAGMENT
} from '../scripts/particle-lab/mobius-shaders.js';
import {
  MODEL_REGISTRY,
  MODEL_IDS,
  DEFAULT_MODEL_ID,
  resolveModelId,
  modelFor,
  modelIdForMode,
  nextModelId,
  modelEngineOptions
} from '../scripts/particle-lab/model-registry.js';
import {
  GESTURE_CONFIG,
  handMetrics,
  isVPose,
  GestureTracker
} from '../scripts/particle-lab/gesture-logic.js';
import { ParticleEngine } from '../scripts/particle-lab/engine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const TAU = Math.PI * 2;
const ASPECT = 16 / 9;

test('Möbius rest geometry is a true half-twisted ruled band', () => {
  const seamA = mobiusPoint(0, 0.37);
  const seamB = mobiusPoint(TAU, -0.37);
  for (let i = 0; i < 3; i += 1) assert.ok(Math.abs(seamA[i] - seamB[i]) < 1e-12);

  const opposite = mobiusPoint(0, 1);
  const oppositeFace = mobiusPoint(0, -1);
  assert.ok(Math.abs(opposite[0] - oppositeFace[0]) > 1.0, 'width is a real second coordinate');
  const other = mobiusPoint(TAU, 1);
  assert.ok(Math.hypot(other[0] - opposite[0], other[2] - opposite[2]) > 0.5,
    'one full circuit lands on the antipode, not the starting point');
  const s = mobiusSummary(30000);
  assert.ok(s.seamError < 1e-12);
  assert.ok(s.maxRadius > 2.2 && s.maxRadius < 2.7);
  assert.ok(s.minY < -0.65 && s.maxY > 0.65, 'half twist lifts both edges above/below the ring');
});

test('Möbius particles are deterministic, three-layered and fit the three tiers', () => {
  for (const count of [30000, 80000, 150000]) {
    const a = sampleMobiusParticles(count);
    const b = sampleMobiusParticles(count);
    assert.equal(a.count, count);
    assert.equal(a.position.length, count * 3);
    assert.equal(a.aMob.length, count * 4);
    assert.equal(a.aMobMeta.length, count * 4);
    const layers = [0, 0, 0];
    const lanes = new Set();
    let counterflow = 0;
    for (let i = 0; i < count; i += 1) {
      const u = a.aMob[i * 4];
      const v = a.aMob[i * 4 + 1];
      const speed = a.aMob[i * 4 + 2];
      const lane = a.aMob[i * 4 + 3];
      const kind = a.aMobMeta[i * 4];
      assert.ok(u >= 0 && u < TAU);
      assert.ok(v >= -1 && v <= 1);
      assert.ok(Number.isInteger(kind) && kind >= 0 && kind <= 2);
      layers[kind] += 1;
      lanes.add(lane);
      assert.ok(Number.isFinite(a.aMobMeta[i * 4 + 1]) && a.aMobMeta[i * 4 + 1] >= 0 && a.aMobMeta[i * 4 + 1] < 1);
      assert.ok(a.aMobMeta[i * 4 + 3] > 0.7 && a.aMobMeta[i * 4 + 3] < 1.4);
      if (kind === 1 && speed < 0) counterflow += 1;
      if (i < 64) {
        const p = mobiusPoint(u, v);
        assert.ok(Math.abs(p[0] - a.position[i * 3]) < 1e-5);
        assert.ok(Math.abs(p[1] - a.position[i * 3 + 1]) < 1e-5);
        assert.ok(Math.abs(p[2] - a.position[i * 3 + 2]) < 1e-5);
      }
    }
    assert.ok(Math.abs(layers[0] / count - 0.56) < 1e-3);
    assert.ok(Math.abs(layers[1] / count - 0.32) < 1e-3);
    assert.ok(Math.abs(layers[2] / count - 0.12) < 1e-3);
    assert.ok(lanes.size >= 12);
    assert.ok(counterflow > count * 0.05, 'at least one stream lane runs against the others');
    assert.deepEqual(a.position, b.position, `tier ${count} must be reproducible`);
  }
});

test('weather mapping is continuous, bounded and only drives the flow parameters', () => {
  const calm = mobiusWeatherProfile({ wx: 'clear', wind: 0, hum: 0 });
  const mild = mobiusWeatherProfile({ wx: 'clear', wind: 8, hum: 62 });
  const wild = mobiusWeatherProfile({ wx: 'storm', wind: 42, hum: 100 });
  assert.equal(calm.windDrive, 0.06);
  assert.ok(mild.windDrive > calm.windDrive && wild.windDrive > mild.windDrive);
  assert.equal(wild.windDrive, 1);
  assert.equal(wild.humidity, 1);
  assert.equal(wild.mode, 4);
  // Accept the live-weather "hum" spelling as well as the descriptive alias.
  assert.equal(mobiusWeatherProfile({ wx: 'fog', wind: 13, humidity: 45 }).humidity, 0.45);
  assert.equal(mobiusWeatherProfile({ wx: 'fog', wind: 13, hum: 45 }).humidity, 0.45);
  assert.equal(mobiusWeatherProfile({}).mode, 1);
  assert.equal(mobiusWeatherProfile({ wx: 'cloudy' }).name, 'clouds');
  assert.equal(mobiusWeatherProfile({ wx: 'rain', wind: 'bad', hum: 170 }).humidity, 1);
  assert.deepEqual(calm.accent, [0.81, 1.0, 0.25]);
});

test('Möbius shader keeps a single continuous ribbon, GPU-only motion and the two palettes', () => {
  assert.match(MOBIUS_VERTEX, /attribute vec4 aMob;/);
  assert.match(MOBIUS_VERTEX, /attribute vec4 aMobMeta;/);
  assert.match(MOBIUS_VERTEX, /uniform float uFlowTime;/);
  assert.match(MOBIUS_VERTEX, /lap = floor\(q\)/);
  assert.match(MOBIUS_VERTEX, /mod\(lap, 2\.0\)/);
  assert.match(MOBIUS_VERTEX, /radialWave = 0\.032/);
  assert.match(MOBIUS_VERTEX, /uHumidity/);
  assert.match(MOBIUS_VERTEX, /uDayMode > 0\.5/);
  assert.match(MOBIUS_VERTEX, /alpha = clamp\(alpha \* 1\.65 \+ 0\.16, 0\.0, 0\.96\)/);
  assert.match(MOBIUS_VERTEX, /uDeconstruct/);
  assert.match(MOBIUS_VERTEX, /gl_PointSize/);
  assert.match(MOBIUS_FRAGMENT, /gl_PointCoord/);
  assert.doesNotMatch(MOBIUS_VERTEX, /texture2D|sampler2D|texture\(/);
  assert.doesNotMatch(MOBIUS_FRAGMENT, /texture2D|sampler2D|texture\(/);
  // No random shader input: every frame is a pure function of time, weather
  // uniforms and the fixed per-particle attributes.
  assert.doesNotMatch(MOBIUS_VERTEX + MOBIUS_FRAGMENT, /gl_FragCoord\.xy.*sin|fract\(sin\(/);
});

test('Möbius engine path reuses one renderer and one Points object with GPU-only edits', () => {
  const engine = new ParticleEngine(null, { mode: 'mobius', reduced: true });
  engine.uniforms = {
    uTime: { value: 0 },
    uFlowTime: { value: 0 },
    uSize: { value: 1 },
    uOpacity: { value: 1 },
    uPixelRatio: { value: 1 },
    uDeconstruct: { value: 0 },
    uDayMode: { value: 0 },
    uWeatherMode: { value: 1 },
    uWindDrive: { value: 0 },
    uHumidity: { value: 0 },
    uExit: { value: 0 },
    uAccent: { value: { r: 0, g: 0, b: 0, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; } } },
    uMouse: { value: { x: 0, y: 0, z: 0, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; } } },
    uMouseStrength: { value: 0 }
  };
  engine.renderer = { getPixelRatio: () => 1 };
  engine._mouse = { x: 0.2, y: 0.3, z: 0.4 };
  engine.mouseStrength = 0.5;
  // The synthetic engine has no canvas loop; inspect weather writes synchronously.
  engine._requestRender = () => {};

  engine.setWeather({ wx: 'rain', wind: 42, hum: 88 });
  assert.equal(engine.uniforms.uWeatherMode.value, 2);
  assert.equal(engine.uniforms.uWindDrive.value, 1);
  assert.equal(engine.uniforms.uHumidity.value, 0.88);
  assert.equal(engine.uniforms.uAccent.value.r, 0.42);
  engine._applyMobiusUniforms(0.05);
  const firstFlow = engine.uniforms.uFlowTime.value;
  assert.ok(Math.abs(firstFlow - 0.05 * 1.5) < 1e-9);
  engine._applyMobiusUniforms(0.05);
  assert.ok(Math.abs(engine.uniforms.uFlowTime.value - 0.15) < 1e-9);
  // A long render stall is clamped: wind never teleports the streamers.
  engine._applyMobiusUniforms(2);
  assert.ok(Math.abs(engine.uniforms.uFlowTime.value - 0.24) < 1e-9);
  assert.equal(engine.uniforms.uMouseStrength.value, 0.5);
  assert.equal(engine.uniforms.uMouse.value.x, 0.2);

  // Structural contract: exactly one renderer allocation in the whole engine,
  // Möbius objects stay GPU-side, and quality rebuilds only swap the buffer.
  const src = readFileSync(resolve(ROOT, 'scripts/particle-lab/engine.js'), 'utf8');
  assert.equal((src.match(/new THREE\.WebGLRenderer\(/g) || []).length, 1);
  assert.match(src, /_initMobiusPipeline\(\)/);
  assert.match(src, /sampleMobiusParticles\(count\)/);
  assert.match(src, /_createMobiusGeometry\(count\)/);
  assert.match(src, /_applyMobiusUniforms\(step\)/);
  assert.match(src, /uWindDrive\.value = p\.windDrive/);
  assert.match(src, /this\._mobiusFlowTime \+= step \* windRate/);
  assert.doesNotMatch(src, /new THREE\.WebGLRenderer\([\s\S]*_initMobiusPipeline[\s\S]*new THREE\.WebGLRenderer\(/);
});

test('model registry drives one seven-entry catalogue and legacy URLs resolve', () => {
  assert.deepEqual([...MODEL_IDS], ['pavilion', 'mobius', 'urban', 'terrain', 'helix', 'liquid', 'legacy']);
  assert.equal(MODEL_REGISTRY.length, 7);
  assert.equal(DEFAULT_MODEL_ID, 'terrain');
  assert.equal(resolveModelId('MÖBIUS FIELD'), 'mobius');
  assert.equal(resolveModelId('v4.9'), 'legacy');
  assert.equal(resolveModelId('changsha'), 'urban');
  assert.equal(resolveModelId('earth'), null, 'EARTH stays an internal terrain scene, not a seventh model');
  assert.equal(modelIdForMode('atmosphere', 'liquid'), 'liquid');
  assert.equal(modelIdForMode('atmosphere', 'legacy'), 'legacy');
  assert.equal(modelIdForMode('atmosphere', 'wat'), 'helix');
  assert.equal(modelIdForMode('mobius', null), 'mobius');
  assert.equal(modelFor('not-a-model'), null);
  assert.equal(resolveModelId('pavilion'), 'pavilion');
  assert.equal(modelFor('pavilion').mode, 'pavilion');
  assert.deepEqual(modelEngineOptions('legacy'), { mode: 'atmosphere', form: 'legacy' });
  let cur = 'mobius';
  const forward = [];
  for (let i = 0; i < 7; i += 1) { cur = nextModelId(cur, 1); forward.push(cur); }
  assert.deepEqual(forward, ['urban', 'terrain', 'helix', 'liquid', 'legacy', 'pavilion', 'mobius']);
  assert.equal(nextModelId('mobius', -1), 'pavilion');
  assert.equal(nextModelId('legacy', 1), 'pavilion');
});

/*
 * Canonical synthetic hand: 21 MediaPipe-shaped landmarks. Moving every point
 * by (dx,dy) is a pure translation of the palm centre and leaves the pose
 * ratios untouched. Only two fingers are extended for the V pose.
 */
function hand(pose = 'v', dx = 0, dy = 0, cx = 0, cy = 0) {
  const base = [
    [0, 0.12], [-0.03, 0.10], [-0.05, 0.085], [-0.065, 0.075], [-0.07, 0.08],
    [-0.06, 0.02], [-0.075, 0.035], [-0.095, -0.01], [-0.12, -0.065],
    [0, 0], [0, 0.025], [0.06, -0.02], [0.13, -0.07],
    [0.055, 0.015], [0.085, 0.035], [0.08, 0.085], [0.075, 0.11],
    [0.10, 0.035], [0.12, 0.05], [0.105, 0.10], [0.10, 0.12]
  ];
  if (pose === 'neutral') {
    // One extra finger out: genuine V fails the folded-pinky gate, open fails
    // the four-finger gate, fist fails too → raw pose stays unknown.
    base[19] = [0.13, 0.02]; base[20] = [0.14, -0.03];
  }
  return base.map(([x, y]) => ({ x: cx + dx + x, y: cy + dy + y, z: 0 }));
}

test('V-sign geometry accepts two spread fingers with two folded and rejects open/fist', () => {
  const v = hand('v');
  const m = handMetrics(v, ASPECT);
  assert.ok(m.scale >= GESTURE_CONFIG.minHandScale);
  assert.ok(m.fingers[0] > GESTURE_CONFIG.vExtendEnter);
  assert.ok(m.fingers[1] > GESTURE_CONFIG.vExtendEnter);
  assert.ok(m.fingers[2] < GESTURE_CONFIG.vFoldEnter);
  assert.ok(m.fingers[3] < GESTURE_CONFIG.vFoldEnter);
  assert.equal(isVPose(v, m, ASPECT, false), true);
  // Open-hand gate and V are mutually exclusive here.
  assert.notEqual(isVPose(hand('neutral'), handMetrics(hand('neutral'), ASPECT), ASPECT, false), true);
});

test('V-sign navigates one model per pose, with four directions and no rotate conflict', () => {
  // Raw camera coordinates are unmirrored while the preview is mirrored, so
  // a visible leftward flick is +x in the raw landmark stream.
  for (const [label, dx, dy, expected] of [
    ['left', 0.16, 0, 'modelNext'],
    ['up', 0, -0.16, 'modelNext'],
    ['right', -0.16, 0, 'modelPrev'],
    ['down', 0, 0.16, 'modelPrev']
  ]) {
    const tracker = new GestureTracker();
    assert.equal(tracker.config.vHoldMs, 400, 'V dwell target stays near 400 ms');
    assert.equal(tracker.config.vCooldownMs, 560, 'fresh V commands keep a short cooldown');
    const actions = (t, hands) => tracker.update(hands, t, ASPECT).commands.map(c => c.action);
    let t = 0;
    assert.deepEqual(actions(t, [hand('v')]), []);
    t += 260;
    assert.deepEqual(actions(t, [hand('v')]), [], 'under hold time: not armed');
    t += 160; // total 420 ms > 400 ms dwell
    const armed = tracker.update([hand('v')], t, ASPECT);
    assert.equal(armed.mode, 'vArmed');
    assert.deepEqual(armed.commands, []);

    // The palm-centre clamp smooths a fast flick over 1–2 camera frames, so
    // keep travelling in the same direction until the swipe commits.
    let swipeCommands = [];
    let swipeResult = null;
    for (let k = 0; k < 8 && !swipeCommands.length; k += 1) {
      t += 40;
      const r = tracker.update([hand('v', dx, dy)], t, ASPECT);
      if (r.commands.length) { swipeCommands = r.commands; swipeResult = r; }
    }
    assert.ok(swipeResult, label + ' swipe commits');
    assert.equal(swipeResult.pose, 'v', label);
    assert.equal(swipeResult.mode, expected === 'modelNext' ? 'vNext' : 'vPrev', label);
    assert.deepEqual(swipeCommands.map(c => c.action), [expected], label);
    assert.ok(!swipeCommands.some(c => ['rotate', 'scatter', 'gather', 'zoom'].includes(c.action)), label);

    // Returning to the anchor while still holding V does not re-arm the same pose.
    for (let k = 0; k < 6; k += 1) {
      t += 40;
      const held = tracker.update([hand('v', 0, 0)], t, ASPECT);
      assert.ok(!held.commands.some(c => c.action === 'modelNext' || c.action === 'modelPrev'), label + ' repeat while held');
    }

    // Lower the V: the release grace expires, so the next fresh V needs a new dwell.
    for (let k = 0; k < 5; k += 1) {
      t += 40;
      actions(t, [hand('neutral')]);
    }
    // Smoothed pose features recover over a few frames after the neutral hand;
    // wait for the fresh provisional V (pose === 'v'), then measure its own
    // confirmation window. Rotation/idle are allowed during this pre-arm dwell;
    // only an armed V reports vArmed / vNext / vPrev.
    let fresh = null;
    for (let k = 0; k < 12 && !fresh; k += 1) {
      t += 40;
      const r = tracker.update([hand('v')], t, ASPECT);
      if (r.pose === 'v') fresh = r;
    }
    assert.ok(fresh, label + ' fresh V eventually recognized');
    assert.equal(fresh.commands.length, 0, label + ' fresh V starts unarmed');
    assert.ok(!['vArmed', 'vNext', 'vPrev'].includes(fresh.mode), label + ' fresh V starts unarmed');
    t += 200;
    const provisional = tracker.update([hand('v')], t, ASPECT);
    assert.equal(provisional.pose, 'v', label + ' still tracking provisional V');
    assert.ok(!['vArmed', 'vNext', 'vPrev'].includes(provisional.mode), label + ' not yet armed at 200 ms');
    t += 220;
    assert.equal(tracker.update([hand('v')], t, ASPECT).mode, 'vArmed', label + ' armed after 420 ms');
    let secondCommands = [];
    for (let k = 0; k < 8 && !secondCommands.length; k += 1) {
      t += 40;
      secondCommands = tracker.update([hand('v', dx, dy)], t, ASPECT).commands.map(c => c.action);
    }
    assert.deepEqual(secondCommands, [expected], label + ' second fresh pose');
  }
});

test('two hands keep zoom/scene priority and never trigger V model switching', () => {
  const tracker = new GestureTracker();
  const left = hand('v', 0, 0, -0.22, 0.02);
  const right = hand('v', 0, 0, 0.22, 0.02);
  let t = 0;
  let r = tracker.update([left, right], t, ASPECT);
  assert.equal(r.handCount, 2);
  assert.equal(r.twoHand, false);
  assert.ok(!r.commands.some(c => c.action === 'modelNext' || c.action === 'modelPrev'));
  t += 100;
  r = tracker.update([left, right], t, ASPECT);
  assert.ok(!r.commands.some(c => c.action === 'modelNext' || c.action === 'modelPrev'));
  t += 100;
  r = tracker.update([left, right], t, ASPECT);
  assert.equal(r.twoHand, true);
  assert.equal(r.pose, 'two');
  // No model command may appear across the two-hand transition either.
  for (const c of r.commands) assert.notEqual(c.action, 'modelNext');
  for (const c of r.commands) assert.notEqual(c.action, 'modelPrev');
});

test('V8.4.0 page wiring exposes six models and keeps URBAN/TERRAIN paths', () => {
  const html = readFileSync(resolve(ROOT, 'particle-lab.html'), 'utf8');
  const page = readFileSync(resolve(ROOT, 'scripts/particle-lab/page.js'), 'utf8');
  const css = readFileSync(resolve(ROOT, 'styles/form-field.css'), 'utf8');
  const registry = readFileSync(resolve(ROOT, 'scripts/particle-lab/model-registry.js'), 'utf8');
  assert.match(html, /data-lab-model="mobius"/);
  assert.match(html, /data-lab-model="urban"/);
  assert.match(html, /data-lab-model="terrain"/);
  assert.match(html, /data-lab-model="helix"/);
  assert.match(html, /data-lab-model="liquid"/);
  assert.match(html, /data-lab-model="legacy"/);
  assert.match(html, /data-scene-target="EARTH"/);
  assert.match(html, /data-scene-target="TERRAIN"/);
  assert.match(html, /data-model="V8\.4\.0"/);
  assert.match(page, /onModelStep: \(direction\) => switchModel\(nextModelId\(app\.model, direction\), true\)/);
  assert.match(page, /if \(e\.code === 'KeyM' && !e\.repeat\) switchModel\(nextModelId\(app\.model, 1\), true\)/);
  assert.match(page, /if \(e\.code === 'KeyU' && !e\.repeat\) switchModel\('urban', true\)/);
  assert.match(page, /target\.mode === 'atmosphere'[\s\S]{0,500}setAtmosForm/);
  assert.match(registry, /id: 'mobius'/);
  assert.match(css, /html:not\(\[data-lab-mode="terrain"\]\) #scene-switch \{ display: none; \}/);
});

test('Möbius and registry modules stay deterministic and free of application globals', () => {
  const files = [
    'scripts/particle-lab/mobius.js',
    'scripts/particle-lab/mobius-shaders.js',
    'scripts/particle-lab/model-registry.js'
  ];
  for (const file of files) {
    const src = readFileSync(resolve(ROOT, file), 'utf8');
    assert.doesNotMatch(src, /Math\.random/, file);
    assert.doesNotMatch(src, /document\.|window\./, file);
  }
  assert.ok(MOBIUS_CAMERA.fitW > 3.64 && MOBIUS_CAMERA.fitH > 3.64);
});
