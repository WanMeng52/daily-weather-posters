/* ==========================================================================
   HJ-POSTER · GALLERY TESTS (V4.2)
   Run: node scripts/gallery_test.mjs   (exit 0 = all pass)
   Pure logic only — no DOM, no browser, no network, no subprocesses.
   ========================================================================== */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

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

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const core = require('./gallery-core.js');

const manifest = JSON.parse(readFileSync(join(root, 'archive/manifest.json'), 'utf8'));
const manifesto = JSON.parse(readFileSync(join(root, 'manifesto.json'), 'utf8'));
const entries = core.sortEntries(manifest.entries);
const anchor = core.latestDate(entries);

test('manifest is read from the real archive and sorted newest first', () => {
  assert.ok(entries.length >= 54, 'expected at least 54 archived works');
  assert.equal(anchor, '2026-12-11');

  const nums = entries.map((e) => parseInt(e.idx, 10));
  for (let i = 1; i < nums.length; i++) {
    assert.ok(nums[i - 1] >= nums[i], 'idx must descend');
  }
  assert.deepEqual(
    entries.filter((e) => e.date === '2026-12-11').map((e) => e.file),
    ['poster_20261211-3.html', 'poster_20261211-2.html', 'poster_20261211.html']
  );
});

test('every archived work resolves to an existing poster file', () => {
  for (const entry of entries) {
    const file = join(root, 'archive', entry.file);
    assert.doesNotThrow(() => readFileSync(file, { encoding: 'utf8', flag: 'r' }), entry.file);
    assert.match(core.posterSrc(entry), /^archive\/poster_[\w.-]+\.html$/);
  }
});

test('years / months / genres are derived, not hard-coded', () => {
  assert.deepEqual(core.years(entries).map((y) => y.key), ['2026']);
  const months = core.months(entries, 'ALL');
  assert.equal(months.length, 1);
  assert.equal(months[0].key, '2026-12');
  assert.equal(months[0].label, 'DEC 2026');
  assert.equal(months[0].count, entries.length);

  assert.equal(core.months(entries, '2026').length, 1);
  assert.equal(core.months(entries, '2025').length, 0);

  const genres = core.genres(entries);
  assert.ok(genres.length >= 30, 'expected the full style vocabulary');
  const total = genres.reduce((sum, g) => sum + g.count, 0);
  assert.equal(total, entries.length);
});

test('filters combine year, month, range, genre and query', () => {
  const all = core.filterEntries(entries, { year: 'ALL', month: 'ALL', genre: 'ALL', range: 'ALL' }, { anchor });
  assert.equal(all.length, entries.length);

  const latestDay = core.filterEntries(entries, { page: 1 }, { anchor })
    .filter((e) => e.date === anchor);
  assert.equal(latestDay.length, 3);

  const last7 = core.filterEntries(entries, { range: '7' }, { anchor });
  const last7Days = new Set(last7.map((e) => e.date));
  assert.equal(last7Days.size, 7);
  assert.ok(last7.every((e) => e.date > '2026-12-04'), '7-day window ends on the anchor date');

  const day30 = core.filterEntries(entries, { range: '30' }, { anchor });
  assert.ok(day30.length >= last7.length);

  const glass = core.filterEntries(entries, { genre: 'glassmorphism' }, { anchor });
  assert.ok(glass.length >= 1);
  assert.ok(glass.every((e) => core.genreKey(e) === 'glassmorphism'));

  const byQuery = core.filterEntries(entries, { q: '玻璃' }, { anchor });
  assert.ok(byQuery.length >= 1);
  assert.ok(byQuery.every((e) => JSON.stringify(e).includes('玻璃') || e.styleZh === '玻璃拟态'));

  const december = core.filterEntries(entries, { month: '2026-12' }, { anchor });
  assert.equal(december.length, entries.length);
  assert.equal(core.filterEntries(entries, { month: '2026-11' }, { anchor }).length, 0);
});

test('normalizeState drops values that the manifest cannot satisfy', () => {
  const s = core.normalizeState({ year: '2024', month: '2026-11', genre: 'nope', range: 'x', page: -3 }, entries);
  assert.equal(s.year, 'ALL');
  assert.equal(s.month, 'ALL');
  assert.equal(s.genre, 'ALL');
  assert.equal(s.range, 'ALL');
  assert.equal(s.page, 1);

  const kept = core.normalizeState({ year: '2026', genre: 'glassmorphism' }, entries);
  assert.equal(kept.year, '2026');
  assert.equal(kept.genre, 'glassmorphism');
});

test('pagination caps each page at 24 works and never overflows', () => {
  assert.equal(core.PAGE_SIZE, 24);
  const page1 = core.paginate(entries, 1, core.PAGE_SIZE);
  assert.equal(page1.items.length, 24);
  assert.equal(page1.total, entries.length);
  assert.equal(page1.pages, Math.ceil(entries.length / 24));
  assert.equal(page1.start, 1);
  assert.equal(page1.end, 24);

  const last = core.paginate(entries, page1.pages, core.PAGE_SIZE);
  assert.ok(last.items.length > 0 && last.items.length <= 24);
  assert.equal(last.end, entries.length);

  const clamped = core.paginate(entries, 999, core.PAGE_SIZE);
  assert.equal(clamped.page, page1.pages);
  assert.equal(core.paginate(entries, 0, core.PAGE_SIZE).page, 1);

  const union = [];
  for (let p = 1; p <= page1.pages; p++) union.push(...core.paginate(entries, p).items);
  assert.equal(new Set(union.map((e) => e.file)).size, entries.length, 'pages must not overlap or drop works');
});

test('page button model inserts gaps around the current page', () => {
  assert.deepEqual(core.pageItems(1, 1, 1), [{ type: 'page', n: 1 }]);
  const items = core.pageItems(9, 5, 1);
  assert.deepEqual(items, [
    { type: 'page', n: 1 },
    { type: 'gap' },
    { type: 'page', n: 4 },
    { type: 'page', n: 5 },
    { type: 'page', n: 6 },
    { type: 'gap' },
    { type: 'page', n: 9 }
  ]);
  const pages = items.filter((i) => i.type === 'page').map((i) => i.n);
  assert.deepEqual(pages, [...new Set(pages)], 'no duplicate page buttons');
});

test('hash state round-trips and omits defaults', () => {
  assert.equal(core.stateToHash(core.emptyState()), '');
  assert.equal(core.stateToHash({ ...core.emptyState(), year: '2026', genre: 'glassmorphism', page: 1 }), 'y=2026&g=glassmorphism');
  assert.equal(core.stateToHash({ ...core.emptyState(), page: 3, w: 'poster_20261211.html' }), 'p=3&w=poster_20261211.html');

  const state = { year: '2026', month: '2026-12', genre: 'all', range: '7', q: '玻璃', page: 2, w: 'poster_20261211-2.html' };
  const round = core.hashToState('#' + core.stateToHash(state));
  assert.equal(round.year, '2026');
  assert.equal(round.month, '2026-12');
  assert.equal(round.range, '7');
  assert.equal(round.q, '玻璃');
  assert.equal(round.page, '2');
  assert.equal(round.w, 'poster_20261211-2.html');
  assert.equal(core.hashToState('#y=2026&nope=1').nope, undefined);
});

test('weather line uses the recorded measurements only', () => {
  const entry = entries.find((e) => e.file === 'poster_20261211.html');
  assert.equal(core.weatherLine(entry), '阴 · 9.9°C · 湿度 78% · 风 3 km/h · 体感 8.6° · 11.1° / 5.3°');
  assert.equal(core.weatherLine({ weather: { cond: '晴', temp: 20 } }), '晴 · 20°C');
  assert.equal(core.weatherLine(null), '');
});

test('genre profiles resolve to real manifesto copy with module fallbacks', () => {
  const glass = entries.find((e) => e.style === 'glassmorphism');
  const glassProfile = core.resolveProfile(glass, manifesto);
  assert.equal(glassProfile.source, 'STYLE PROFILE / 风格档案');
  assert.ok(glassProfile.desc.length > 20, 'style description must come from manifesto.json');
  assert.ok(glassProfile.title.length > 0);

  const glitch = entries.find((e) => e.style === 'glitch');
  const glitchProfile = core.resolveProfile(glitch, manifesto);
  assert.equal(glitchProfile.source, 'STYLE PROFILE / 风格档案', 'alias must reach glitch-art profile');

  const spatial = entries.find((e) => e.style === 'spatial');
  const spatialProfile = core.resolveProfile(spatial, manifesto);
  assert.ok(['STYLE PROFILE / 风格档案', 'MODULE PROFILE / 模块档案'].includes(spatialProfile.source));
  assert.ok(spatialProfile.desc.length > 0);

  const facts = core.resolveProfile({ ...glass, style: 'zzz-unknown', styleName: 'Unknown' }, manifesto);
  assert.equal(facts.source, 'STRUCTURE / 结构记录');
  assert.ok(facts.desc.includes('流派'));

  const bare = core.resolveProfile({}, null);
  assert.equal(bare.source, 'STRUCTURE / 结构记录');
});

test('summary counts real distinct days', () => {
  const s = core.summary(entries);
  assert.equal(s.works, entries.length);
  assert.equal(s.days, 11);
  assert.equal(s.first, '2026-12-01');
  assert.equal(s.last, '2026-12-11');
});

test('detail links target the existing detail page contract', () => {
  const entry = entries.find((e) => e.file === 'poster_20261211-2.html');
  const href = core.posterHref(entry);
  assert.ok(href.startsWith('detail.html?p=archive%2Fposter_20261211-2.html'));
  assert.ok(href.includes('cat=typo'));
  assert.ok(href.includes('module=WEATHER'));
  assert.ok(href.includes(encodeURIComponent('Wabi-Sabi · 侘寂')));
});

console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) process.exit(1);
