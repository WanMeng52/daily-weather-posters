import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const require = createRequire(import.meta.url);
const weather = require('../scripts/weather-location.js');

function read(rel) {
  return readFileSync(resolve(ROOT, rel), 'utf8');
}

test('homepage weather request asks for seven daily forecast days', () => {
  const url = weather.weatherUrl({ lat: 28.1941, lon: 112.9823, tz: 'Asia/Shanghai' });
  assert.match(url, /current=temperature_2m/);
  assert.match(url, /daily=weather_code/);
  assert.match(url, /forecast_days=7/);
  assert.match(url, /timezone=auto/);
});

test('WMO mapping covers the six particle scenes', () => {
  assert.equal(weather.wxOf(0), 'clear');
  assert.equal(weather.wxOf(3), 'clouds');
  assert.equal(weather.wxOf(45), 'fog');
  assert.equal(weather.wxOf(48), 'fog');
  assert.equal(weather.wxOf(61), 'rain');
  assert.equal(weather.wxOf(80), 'rain');
  assert.equal(weather.wxOf(71), 'snow');
  assert.equal(weather.wxOf(86), 'snow');
  assert.equal(weather.wxOf(96), 'storm');
});

test('daily forecast mapping is bounded and tolerates missing series', () => {
  const json = {
    daily: {
      time: ['2026-12-14', '2026-12-15', '2026-12-16'],
      weather_code: [3, 61, null],
      temperature_2m_max: [9.4, 12.2, 8],
      temperature_2m_min: [3.1, 7, 2]
    }
  };
  const days = weather.mapDailyForecast(json);
  assert.equal(days.length, 3);
  assert.deepEqual(days.map(d => d.wx), ['clouds', 'rain', 'clouds']);
  assert.equal(days[0].hi, 9.4);
  assert.equal(days[0].lo, 3.1);
  assert.equal(days[0].temp, 9.4);
  assert.equal(weather.mapDailyForecast({}).length, 0);
});

test('homepage keeps one particle canvas, no experimental HUD, and forecast controls', () => {
  const html = read('index.html');
  assert.match(html, /FORM IN MOTION\./);
  assert.match(html, /id="wx3d-canvas"/);
  assert.match(html, /气象粒子雕塑/);
  assert.equal((html.match(/id="wx3d-canvas"/g) || []).length, 1);
  assert.doesNotMatch(html, /v4-perf-toggle/);
  assert.doesNotMatch(html, /v4-perf"/);
  assert.match(html, /id="v4-forecast-toggle"/);
  assert.match(html, /id="v4-forecast-days"/);
  assert.match(html, /id="v4-restore-live"/);
  assert.doesNotMatch(html, /scripts\/v4\/engine\.js/);
});

test('cover boots the shared particle adapter, not a second renderer', () => {
  const boot = read('scripts/boot.js');
  assert.match(boot, /scripts\/particle-lab\/cover\.js/);
  assert.match(boot, /engine=v468/);
  assert.match(boot, /scripts\/v4\/engine\.js/);
  assert.match(boot, /forecastToggle/);
  assert.match(boot, /selectForecast/);
  assert.match(boot, /restoreLive/);
  assert.match(boot, /previewIndex/);
});

test('the homepage adapter keeps the engine lifecycle surface', () => {
  const cover = read('scripts/particle-lab/cover.js');
  for (const method of ['init', 'setWeather', 'setActive', 'start', 'stop', 'exit', 'resize', 'setMode', 'setReduced', 'dispose']) {
    assert.match(cover, new RegExp('\\b' + method + '\\s*\\('), method + ' must exist');
  }
  assert.match(cover, /new ParticleEngine/);
  assert.match(cover, /onStatus/);
  assert.match(cover, /onTier/);
  assert.match(cover, /onStats/);
});

test('main reuses the shared WMO mapping and labels live vs archive', () => {
  const main = read('scripts/main.js');
  assert.match(main, /W\.wxOf\s*===\s*'function'\)\s*return\s*W\.wxOf\(code\)/);
  assert.match(main, /env\.scope\s*=\s*'archive'/);
  assert.match(main, /mapDailyForecast/);
  assert.match(main, /scope:\s*'live'/);
});
