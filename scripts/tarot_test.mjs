#!/usr/bin/env node
/* ==========================================================================
   HJ-POSTER · TAROT TESTS (V4.3)
   --------------------------------------------------------------------------
   Run: node scripts/tarot_test.mjs   (exit 0 = all pass)

   Pure logic + static-source checks only. No DOM, no browser, no network and
   no writes: the suite reads the real manifest, the real archive and the tarot
   sources. It verifies state, daily mapping, degradation wiring and the
   protection boundaries around Studio / daily generation / history.
   ========================================================================== */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const core = require('./tarot-core.js');

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (error) {
    failures.push({ name, error });
    console.error('  FAIL ' + name);
    console.error('       ' + String(error && error.message ? error.message : error).split('\n')[0]);
  }
}

function readText(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return core.dateKey(date);
}

/* --------------------------- real archive data -------------------------- */

const manifest = JSON.parse(readText('manifest.json'));
const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
const latestDate = entries.map((e) => e.date).filter(Boolean).sort().pop();
const today = core.dateKey();
const posters = core.pickPosters(manifest);

/* ------------------------------- data ---------------------------------- */

test('three newest archived works map to LOVE / CAREER / WEALTH in order', () => {
  assert.equal(posters.length, 3, 'tarot must always map three cards');
  assert.deepEqual(
    posters.map((p) => p.date),
    [latestDate, latestDate, latestDate],
    'all three cards must come from the newest issue'
  );

  const expected = entries.filter((e) => e.date === latestDate).slice(0, 3).map((e) => e.file);
  assert.deepEqual(posters.map((p) => p.file), expected, 'stable manifest order keeps the daily mapping');

  posters.forEach((poster) => {
    const file = join(root, 'archive', poster.file);
    assert.ok(existsSync(file), 'missing real archive work: ' + poster.file);
    assert.ok(statSync(file).size > 1000, 'poster looks empty: ' + poster.file);
    assert.match(readText(join('archive', poster.file)), /<\/html>/i);
    assert.equal(core.posterHref(poster), 'archive/' + poster.file);
  });
});

test('pickPosters tolerates empty / malformed manifests without inventing data', () => {
  assert.deepEqual(core.pickPosters(null), []);
  assert.deepEqual(core.pickPosters({}), []);
  assert.deepEqual(core.pickPosters({ entries: [{ file: 1 }, null, { file: '' }] }), []);
  const two = core.pickPosters({
    entries: [
      { date: '2026-01-01', file: 'a.html' },
      { date: '2026-01-02', file: 'b.html' }
    ]
  });
  assert.deepEqual(two.map((p) => p.file), ['b.html', 'a.html']);
});

test('daily copy is stable within the day and reshuffles across days', () => {
  core.CARD_DEFS.forEach((def) => {
    const first = core.pickCopy(def.copies, '2026-12-12', def.id);
    const again = core.pickCopy(def.copies, '2026-12-12', def.id);
    assert.equal(first, again, 'same day + salt must be deterministic');
    assert.ok(def.copies.includes(first));
  });

  const dayOne = core.CARD_DEFS.map((def) => core.pickCopy(def.copies, '2026-12-12', def.id));
  const dayTwo = core.CARD_DEFS.map((def) => core.pickCopy(def.copies, '2026-12-13', def.id));
  assert.notDeepEqual(dayOne, dayTwo, 'a new day must rotate at least one card copy');
});

test('weather line is derived from real entries and empty when absent', () => {
  const line = core.weatherLine(posters[0]);
  const weather = posters[0].weather || {};
  assert.match(line, /阴/);
  assert.ok(line.includes((Math.round(weather.temp * 10) / 10).toFixed(1) + '°'),
    'temperature comes from the real entry');
  assert.ok(line.includes(weather.hum + '%'), 'humidity comes from the real entry');
  assert.ok(line.includes('风' + weather.wind), 'wind comes from the real entry');
  assert.equal(core.weatherLine(null), '');
  assert.equal(core.weatherLine({}), '');
  assert.match(core.weatherLine({ temp: 10, cond: '晴' }), /晴 · 10\.0°/);
});

/* ------------------------------- state --------------------------------- */

test('saved dates only restore the same local day', () => {
  const saved = { love: '2026-12-12', career: '2026-12-11', wealth: null };
  assert.deepEqual(
    core.initialStates(saved, '2026-12-12'),
    ['front', 'back', 'back']
  );
  assert.deepEqual(
    core.initialStates({ love: '2026-12-12', career: '2026-12-12', wealth: '2026-12-12' }, '2026-12-13'),
    ['back', 'back', 'back'],
    'a new day must lock every card again'
  );
});

test('flip machine locks duplicates and supports reduced motion', () => {
  assert.equal(core.flipNext('back', false), 'flipping');
  assert.equal(core.flipNext('back', true), 'front');
  assert.equal(core.flipNext('flipping', false), null);
  assert.equal(core.flipNext('front', false), null);
  assert.equal(core.flipNext('front', true), null);
  assert.equal(core.settleState('flipping'), 'front');
  assert.equal(core.settleState('front'), 'front');
  assert.equal(core.canFlip('back'), true);
  assert.equal(core.canFlip('flipping'), false);

  let state = 'back';
  let reveals = 0;
  for (let i = 0; i < 100; i += 1) {
    const next = core.flipNext(state, false);
    if (next !== null) {
      state = next;
      reveals += 1;
    }
    if (state === 'flipping') state = core.settleState(state);
  }
  assert.equal(reveals, 1, '100 rapid clicks must produce exactly one reveal');
});

test('reveal counter and status line are consistent', () => {
  assert.equal(core.revealCount(['back', 'back', 'back']), 0);
  assert.equal(core.revealCount(['front', 'flipping', 'back']), 2);
  assert.match(core.statusText(0), /AWAITING DRAW/);
  assert.match(core.statusText(2), /02 \/ 03/);
  assert.match(core.statusText(3), /ALL DATA REVEALED/);
});

test('freshness reports today, stale and missing issues honestly', () => {
  assert.equal(core.freshness(posters, latestDate).state, 'today');
  assert.equal(core.freshness([], today).state, 'empty');
  assert.match(core.freshness([], today).text, /缺失/);

  const tomorrow = addDays(latestDate, 1);
  const stale = core.freshness(posters, tomorrow);
  assert.equal(stale.state, 'stale');
  assert.match(stale.text, /LATEST ISSUE/);
  assert.ok(stale.text.includes(latestDate.replace(/-/g, '.')), 'stale state must name the real issue date');
  assert.ok(!stale.text.includes(tomorrow.replace(/-/g, '.')), 'stale state must not imply today was generated');
});

/* ---------------------------- interaction ------------------------------ */

test('tilt targets are clamped and calmer once a card is revealed', () => {
  assert.deepEqual(core.tiltTarget(0, 0, false), { rx: 0, ry: 0, gx: 50, gy: 50, turn: 0 });

  const extreme = core.tiltTarget(9, -9, false);
  assert.equal(extreme.ry, 8.5);
  assert.equal(extreme.rx, 6.5);
  assert.equal(extreme.gx, 100);
  assert.equal(extreme.gy, 0);

  const flipped = core.tiltTarget(1, 0, true);
  assert.ok(Math.abs(flipped.ry) < Math.abs(extreme.ry), 'revealed cards must stay more stable');
});

test('low-end and reduced-motion environments switch to lite', () => {
  assert.equal(core.isLiteDevice({ reduced: true }), true);
  assert.equal(core.isLiteDevice({ deviceMemory: 2, hardwareConcurrency: 8 }), true);
  assert.equal(core.isLiteDevice({ hardwareConcurrency: 2 }), true);
  assert.equal(core.isLiteDevice({ deviceMemory: 8, hardwareConcurrency: 8 }), false);
});

/* --------------------------- static structure -------------------------- */

test('stylesheet keeps the card layers and degradation paths', () => {
  const css = stripComments(readText('styles/tarot.css'));
  ['.tarot-tilt', '.tarot-float', '.tarot-inner', '.tarot-back', '.tarot-front',
    '.tarot-art', '.tarot-holo', '.tarot-glare', '.tarot-info'].forEach((selector) => {
    assert.ok(css.includes(selector), 'missing layer/selector: ' + selector);
  });
  assert.match(css, /aspect-ratio:\s*9\s*\/\s*16/, 'poster box must keep the native 9:16');
  assert.match(css, /--tarot-scale/, 'poster canvas must be scaled, not reflowed');
  assert.match(css, /@media \(max-width: 760px\)/, 'mobile layout must exist');
  assert.match(css, /prefers-reduced-motion/, 'reduced-motion fallback must exist');
  assert.match(css, /scroll-snap-type/, 'mobile trio must keep the snap rail');
  assert.match(css, /tarot-lite/, 'low-end fallback must exist');

  assert.ok(!/position\s*:\s*fixed/.test(css), 'tarot must not introduce another fixed overlay');
  assert.ok(!/(^|[}\s])(body|html|:root)\s*[{,]/.test(css), 'tarot.css must not touch global selectors');
  assert.ok(!css.includes('z-index: 2147483647'), 'tarot must not fight the quick-bar z-index');
});

test('runtime wires state, freshness, physics and pausing', () => {
  const js = readText('scripts/tarot.js');
  ['.tarot-tilt', 'core.flipNext', 'core.freshness', 'core.posterHref',
    'IntersectionObserver', 'requestAnimationFrame', 'prefers-reduced-motion',
    'visibilitychange', 'tarot-lite', 'tarot-art-pending'].forEach((token) => {
    assert.ok(js.includes(token), 'tarot.js missing: ' + token);
  });
  assert.ok(!/XMLHttpRequest/.test(js), 'no extra network stack');
  assert.ok(!/writeFile|createWriteStream|\bfs\b/.test(js), 'tarot must never write files');
  assert.ok(!/studio|STUDIO/.test(js), 'tarot must not reach into Studio');
});

test('index loads the core before the module and exposes the state nodes', () => {
  const html = readText('index.html');
  const coreAt = html.indexOf('scripts/tarot-core.js');
  const moduleAt = html.indexOf('scripts/tarot.js');
  assert.ok(coreAt > -1 && moduleAt > coreAt, 'tarot-core.js must load before tarot.js');
  assert.ok(html.includes('id="tarot-stage"'));
  assert.ok(html.includes('id="tarot-status"'));
  assert.ok(html.includes('id="tarot-fresh"'));
  assert.ok(html.includes('styles/tarot.css'));
});

/* ------------------------------ protection ----------------------------- */

test('history archive stays intact and complete', () => {
  assert.ok(entries.length >= 54, 'archive must keep every historical work');
  const uniqueDates = new Set(entries.map((e) => e.date));
  assert.ok(uniqueDates.size >= 11, 'historical days must remain present');

  posters.forEach((poster) => {
    assert.ok(existsSync(join(root, 'archive', poster.file)));
  });

  const oldest = entries.slice().sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  assert.ok(existsSync(join(root, 'archive', oldest.file)), 'oldest archived work must still exist');
});

test('Studio entry and daily generator remain present', () => {
  assert.ok(existsSync(join(root, 'resources.html')));
  const resources = readText('resources.html');
  assert.ok(resources.includes('styles/studio.css'), 'Studio stylesheet must stay linked');
  assert.ok(resources.includes('panel-studio'), 'Studio panel must stay mounted');

  const daily = readText('scripts/generate_daily.mjs');
  assert.ok(daily.includes('rebuildIndex'), 'daily generator must keep rebuilding the index');
  assert.ok(daily.includes('writeFileSync'), 'daily generator must keep writing its own outputs');

  const workflow = readText('.github/workflows/daily.yml');
  assert.ok(workflow.includes('node scripts/generate_daily.mjs'), 'daily workflow must stay runnable');
});

/* -------------------------------- report -------------------------------- */

console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) {
  failures.forEach((failure) => {
    console.error('\n--- ' + failure.name + ' ---');
    console.error(String(failure.error && failure.error.stack ? failure.error.stack : failure.error));
  });
  process.exitCode = 1;
}
