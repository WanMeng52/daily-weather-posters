/* ==========================================================================
   HJ-POSTER · GALLERY TESTS (V4.2)
   Run: node scripts/gallery_test.mjs   (exit 0 = all pass)
   Pure logic only — no DOM, no browser, no network, no subprocesses.
   ========================================================================== */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
  assert.equal(anchor, entries[0].date, 'anchor is the newest real date');

  const nums = entries.map((e) => parseInt(e.idx, 10));
  for (let i = 1; i < nums.length; i++) {
    assert.ok(nums[i - 1] >= nums[i], 'idx must descend');
  }
  const latest = entries.filter((e) => e.date === anchor);
  assert.equal(latest.length, 3, 'the newest day ships three works');
  for (let i = 1; i < latest.length; i++) {
    assert.ok(Number(latest[i - 1].idx) > Number(latest[i].idx), 'newest day stays idx-desc');
  }
  assert.ok(latest.every((e) => e.file.includes(anchor.replaceAll('-', ''))),
    'newest day files belong to the newest date');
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

  const genres = core.genres(entries, manifesto);
  assert.ok(genres.length >= 30, 'expected the full style vocabulary');
  const total = genres.reduce((sum, g) => sum + g.count, 0);
  assert.equal(total, entries.length);
});

test('V5 works are classified by their real design school, not the inspiration style', () => {
  const day = entries.filter((e) => e.date === anchor)
    .sort((a, b) => Number(a.idx) - Number(b.idx));
  assert.equal(day.length, 3, 'the newest day ships three V5 works');
  assert.ok(day.every((e) => core.isV5(e)), 'newest day works carry design params');
  assert.equal(entries.filter((e) => core.isV5(e)).length,
    entries.filter((e) => e.design && e.design.school).length,
    'isV5 follows the recorded design school');
  assert.ok(entries.some((e) => !core.isV5(e)), 'legacy works stay non-V5');

  const vapor = day.find((e) => /vaporwave/i.test(String(e.style || '')));
  if (vapor) {
    assert.equal(core.genreKey(vapor), 'risograph', 'vaporwave inspiration resolves to RISOGRAPH');
    assert.equal(core.genreLabel(vapor, manifesto), 'RISOGRAPH');
    assert.equal(core.genreZh(vapor, manifesto), '孔版印刷');
    assert.equal(core.genreCode(vapor), 'RISO');
    assert.notEqual(core.genreKey(vapor), 'vaporwave', 'inspiration name must not leak into the key');
  }
});

test('genre families collapse legacy aliases into one filter entry', () => {
  const genres = core.genres(entries, manifesto);
  const byKey = new Map(genres.map((g) => [g.key, g]));

  const glitch = byKey.get('glitch');
  assert.ok(glitch, 'glitch + glitch-art must share one family');
  assert.equal(glitch.count, entries.filter((e) => /glitch/i.test(String(e.style || ''))).length);
  assert.equal(glitch.label, 'GLITCH');
  assert.equal(glitch.count, 3);

  const y2k = byKey.get('y2k');
  assert.equal(y2k.count, entries.filter((e) => /y2k/i.test(String(e.style || ''))).length);

  assert.equal(new Set(genres.map((g) => g.label)).size, genres.length, 'labels must be unique');
  assert.ok(genres.every((g) => g.count > 0));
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
  const glass = entries.find((e) => !core.isV5(e) && e.style === 'glassmorphism');
  const glassProfile = core.resolveProfile(glass, manifesto);
  assert.equal(glassProfile.source, 'STYLE PROFILE / 风格档案');
  assert.ok(glassProfile.desc.length > 20, 'style description must come from manifesto.json');
  assert.ok(glassProfile.title.length > 0);

  const glitch = entries.find((e) => e.style === 'glitch');
  const glitchProfile = core.resolveProfile(glitch, manifesto);
  assert.equal(glitchProfile.source, 'STYLE PROFILE / 风格档案', 'legacy slug must reach the glitch-art profile');

  const spatial = entries.find((e) => e.style === 'spatial');
  const spatialProfile = core.resolveProfile(spatial, manifesto);
  assert.ok(['STYLE PROFILE / 风格档案', 'MODULE PROFILE / 模块档案'].includes(spatialProfile.source));
  assert.ok(spatialProfile.desc.length > 0);

  const facts = core.resolveProfile({ style: 'zzz-unknown', styleName: 'Unknown', module: 'ZZZ' }, manifesto);
  assert.equal(facts.source, 'STRUCTURE / 结构记录');

  const bare = core.resolveProfile({}, null);
  assert.equal(bare.source, 'STRUCTURE / 结构记录');
});

test('V5 profile reads real design parameters and never the inspiration name', () => {
  const entry = entries.find((e) => e.file === 'poster_20261211.html');
  const profile = core.resolveProfile(entry, manifesto);
  assert.ok(profile.source.startsWith('V5 DESIGN SYSTEM / 生成参数'));
  assert.ok(profile.source.includes('PARAM'));
  assert.equal(profile.title, 'PARAMETRIC');
  assert.ok(profile.zh.includes('参数化生成艺术'));
  assert.ok(profile.desc.includes('构图'));
  assert.ok(profile.desc.includes('静态结构评分'));
  assert.ok(!profile.desc.includes(entry.design.styleName), 'inspiration style is not a design parameter');
});

test('fitScale keeps the 560 × 995.56 canvas inside the box (contain)', () => {
  const exact = core.fitScale(560, 995.5555556);
  assert.ok(Math.abs(exact - 1) < 1e-6, 'full canvas fits at 1×');

  const half = core.fitScale(280, 497.7777778);
  assert.ok(Math.abs(half - 0.5) < 1e-6);

  const wide = core.fitScale(1000, 100);
  assert.ok(Math.abs(wide - 100 / core.CANVAS.height) < 1e-9, 'height is the limiting side');

  const tall = core.fitScale(100, 1000);
  assert.ok(Math.abs(tall - 100 / core.CANVAS.width) < 1e-9, 'width is the limiting side');

  assert.equal(core.fitScale(0, 500), 0);
  assert.equal(core.fitScale(500, 0), 0);
  assert.equal(core.CANVAS.width, 560);
  assert.ok(Math.abs(core.CANVAS.height - 995.5555556) < 1e-6);
});

test('archive and detail pages use the shared frame scaler and taxonomy', () => {
  const archiveHtml = readFileSync(join(root, 'archive.html'), 'utf8');
  assert.ok(archiveHtml.includes('styles/gallery.css'));
  assert.ok(archiveHtml.includes('scripts/gallery-core.js'));
  assert.ok(archiveHtml.includes('scripts/poster-frame.js'));
  assert.ok(archiveHtml.includes('id="gal-filter-toggle"'));
  assert.ok(archiveHtml.includes('id="gal-index"'));
  assert.ok(archiveHtml.includes('id="gv-frame"'));

  const detailHtml = readFileSync(join(root, 'detail.html'), 'utf8');
  assert.ok(detailHtml.includes('scripts/gallery-core.js'));
  assert.ok(detailHtml.includes('scripts/poster-frame.js'));
  assert.ok(/<iframe id="poster"[^>]*scrolling="no"/.test(detailHtml),
    'detail poster must not scroll internally');

  const galleryJs = readFileSync(join(root, 'scripts/gallery.js'), 'utf8');
  assert.ok(galleryJs.includes('FRAME.watch(el.frameBox)'), 'viewer poster is scaled by the shared module');
  assert.ok(galleryJs.includes('FRAME.unwatch'));

  const detailCss = readFileSync(join(root, 'styles/detail.css'), 'utf8');
  assert.ok(/\.viewer\s*\{[^}]*height:\s*100dvh/s.test(detailCss),
    'detail viewer owns the viewport height so the poster cannot push the page');
  assert.ok(/\.frame\s*\{[^}]*position:\s*absolute[^}]*inset:/s.test(detailCss),
    'detail frame is the available stage box (contain-fit, no aspect-ratio reflow)');
  assert.ok(/\.frame iframe\s*\{[^}]*width:\s*560px[^}]*height:\s*995\.56px/s.test(detailCss),
    'poster keeps its fixed 560 × 995.56 canvas');
  assert.ok(/\.notes\s*\{[^}]*overflow-y:\s*auto/s.test(detailCss),
    'notes column scrolls independently');
});

/* ---------------- V5.1.1：查看器与预览链接回归 ---------------- */

test('gallery viewer frame is a sized box that the shared scaler fits into', () => {
  const css = readFileSync(join(root, 'styles/gallery.css'), 'utf8');
  const block = /\.gv-frame\s*\{([^}]*)\}/s.exec(css);
  assert.ok(block, 'gallery viewer frame rule must exist');
  assert.match(block[1], /position:\s*absolute/, 'frame is positioned inside the stage');
  assert.match(block[1], /inset:/, 'frame takes the stage box, not a computed width');
  assert.ok(!/aspect-ratio/.test(block[1]), 'aspect-ratio on the scaled text frame causes reflow');
  assert.match(css, /\.gal-viewer\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/s,
    'viewer covers the viewport instead of inheriting page height');
  assert.match(css, /\.gv-stage\s*\{[^}]*overflow:\s*hidden/s);
});

test('material preview index links point at existing files', () => {
  const script = readFileSync(join(root, 'scripts/v5_material_preview.mjs'), 'utf8');
  assert.ok(!script.includes('`materials/${file}`'), 'index href must not double the materials/ prefix');
  assert.match(script, /summary[\s\S]{0,400}file,\s*\n/s, 'summary keeps the bare file name for links');
  const css = readFileSync(join(root, 'styles/gallery.css'), 'utf8');
  assert.match(css, /\.gv-stage\s*\{[^}]*place-items:\s*center/s, 'poster is centred in the stage');
});

/* ---------------- V5.1.2：站点内实验作品预览 ---------------- */

test('lab index is a separate, self-describing dataset outside the manifest', () => {
  const lab = JSON.parse(readFileSync(join(root, 'lab/index.json'), 'utf8'));
  assert.equal(lab.version, '5.3.0');
  assert.equal(lab.simulatedWeather, true);
  assert.equal(lab.items.length, 15);

  assert.ok(manifest.entries.length > 0);
  assert.ok(manifest.entries.every((e) => !String(e.file).startsWith('lab/') && !String(e.src || '').includes('lab/posters')),
    'lab works must never be appended to the manifest');

  for (const item of lab.items) {
    assert.equal(item.lab, true);
    assert.equal(item.simulatedWeather, true);
    assert.ok(item.src.startsWith('lab/posters/'));
    assert.doesNotThrow(() => readFileSync(join(root, item.src), 'utf8'), item.src);
    assert.ok(item.note.length > 10, 'every lab work carries its own note');
    assert.ok(item.style && item.styleZh);
  }
  assert.deepEqual(lab.items.map((i) => i.style),
    ['parametric', 'parametric', 'risograph', 'glassmorphism', 'oriental-min', 'vaporwave',
      'parametric', 'parametric', 'parametric', 'parametric', 'parametric', 'parametric',
      'risograph', 'risograph', 'risograph']);
  assert.deepEqual(lab.items.map((i) => i.art),
    ['param-shell', 'param-terrain', 'riso-plates', 'glass-shards', 'zen-scroll', 'vapor-horizon',
      'param-shell', 'param-ribbon', 'param-flow', 'param-flow', 'param-terrain', 'param-strata',
      'photo-collage', 'photo-collage', 'photo-collage']);
  assert.deepEqual([...new Set(lab.items.slice(6).map((i) => i.direction))],
    ['参数化曲面', '气象流场', '空间地貌', '摄影拼贴']);
  assert.ok(lab.items.slice(6).filter((i) => i.art === 'photo-collage').every((i) => i.material),
    'every collage keeps a real material attribution');
});

test('lab publish appends without deleting history', () => {
  const script = readFileSync(join(root, 'scripts/v5_lab_showcase.mjs'), 'utf8');
  assert.ok(!script.includes('unlinkSync') && !script.includes('readdirSync(OUT)'),
    'showcase must not delete existing lab posters');
  assert.ok(script.includes("readFileSync(INDEX") && script.includes('...old, ...fresh'),
    'showcase merges previous lab items instead of replacing them');
  assert.ok(script.includes("writeFileSync(INDEX"),
    'showcase owns lab/index.json');
  const files = readdirSync(join(root, 'lab/posters')).filter((n) => n.endsWith('.html'));
  assert.equal(files.length, 15);
});

test('archive page exposes the collapsible preview entry and versioned assets', () => {
  const html = readFileSync(join(root, 'archive.html'), 'utf8');
  assert.ok(html.includes('id="gal-lab"') && html.includes('id="gal-lab-toggle"'));
  assert.ok(html.includes('id="gal-lab-grid"'));
  assert.ok(/id="gal-lab-body"[^>]*hidden/.test(html), 'preview body starts collapsed');
  assert.ok(html.includes('styles/gallery.css?v=453'), 'gallery css is cache-versioned');
  assert.ok(html.includes('scripts/gallery.js?v=527'));
  assert.ok(html.includes('scripts/gallery-core.js?v=522'));
  assert.ok(html.includes('scripts/poster-frame.js?v=527'));

  const js = readFileSync(join(root, 'scripts/gallery.js'), 'utf8');
  assert.ok(js.includes("fetchJSON('lab/index.json?v=530')"));
  assert.ok(js.includes('viewer.list'), 'viewer navigates whichever list opened it');
  assert.ok(js.includes('{ list: labEntries }'), 'lab cards open the shared viewer');
  assert.ok(js.includes('function srcOf'), 'lab src and archive src share one resolver');
});

test('summary counts real distinct days', () => {
  const s = core.summary(entries);
  const days = [...new Set(entries.map((e) => e.date))].sort();
  assert.equal(s.works, entries.length);
  assert.equal(s.days, days.length);
  assert.equal(s.first, days[0]);
  assert.equal(s.last, days[days.length - 1]);
});

test('detail links target the existing detail page contract', () => {
  const entry = entries.find((e) => e.file === 'poster_20261211-2.html');
  const href = core.posterHref(entry);
  assert.ok(href.startsWith('detail.html?p=archive%2Fposter_20261211-2.html'));
  assert.ok(href.includes('cat=typo'));
  assert.ok(href.includes(moduleParam(entry)));
  assert.ok(href.includes(encodeURIComponent('ORIENTAL MINIMAL · 东方极简')),
    'V5 detail link carries the design school, not the inspiration name');
});

function moduleParam(entry) {
  return 'module=' + encodeURIComponent(entry.module);
}

console.log('\n' + passed + ' passed, ' + failures.length + ' failed');
if (failures.length) process.exit(1);
