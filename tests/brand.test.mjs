/* ==========================================================================
   V6.0 品牌回归测试：标识资产、favicon、双语字典覆盖、iframe 语言同步
   运行：node --test tests/brand.test.mjs
   ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

const HJ_PATH = /M12 7 H18 V20 H30 V7 H36 V31 L26 41 H21 V35 H24 L30 29 V26 H18 V41 H12 Z/;

test('brand mark assets share one geometric path and 48×48 viewBox', () => {
  const files = [
    'assets/brand/hj-mark.svg',
    'assets/brand/hj-mark-lime.svg',
    'assets/brand/hj-mark-dark.svg',
    'assets/brand/hj-mark-mono.svg',
    'assets/brand/hj-mark-mono-white.svg',
    'favicon.svg'
  ];
  for (const file of files) {
    assert.ok(exists(file), `${file} exists`);
    const svg = read(file);
    assert.match(svg, /viewBox="0 0 48 48"/, `${file} keeps the 48×48 viewBox`);
    assert.match(svg, HJ_PATH, `${file} uses the approved HJ path`);
  }
  assert.match(read('assets/brand/hj-mark-lime.svg'), /#CCFF00/);
  assert.match(read('assets/brand/hj-mark-dark.svg'), /#08090A/);
});

test('wordmark keeps the mark and the HJ.FORM lockup', () => {
  const svg = read('assets/brand/hj-form-wordmark.svg');
  assert.match(svg, HJ_PATH);
  assert.match(svg, /HJ\.FORM/);
});

test('favicon is linked and the old registered-mark glyph is gone', () => {
  for (const page of ['index.html', 'archive.html', 'resources.html', 'detail.html', 'projects.html', 'about.html']) {
    const html = read(page);
    assert.match(html, /rel="icon"[^>]*href="favicon\.svg"/, `${page} links favicon.svg`);
    assert.match(html, /styles\/brand\.css\?v=600/, `${page} loads the brand layer`);
    assert.ok(!/®/.test(html), `${page} carries no ® glyph`);
  }
});

test('brand identity is present on the shell pages', () => {
  const index = read('index.html');
  assert.match(index, /class="v4-brand__svg"/);
  assert.match(index, /class="v4-brand__sub"[^>]*>COMPUTATIONAL ART/);
  assert.match(index, /FORM IN MOTION/);
  assert.match(index, /translate="no"/);
  assert.match(read('about.html'), /HJ<em>\.<\/em>FORM/);
  assert.match(read('projects.html'), /class="practice-grid"/);
});

test('every data-i18n key used on the home page exists in the dictionary', () => {
  const dict = read('scripts/i18n.js');
  const keys = new Set();
  for (const m of read('index.html').matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  for (const m of read('about.html').matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  for (const m of read('projects.html').matchAll(/data-i18n="([^"]+)"/g)) keys.add(m[1]);
  assert.ok(keys.size > 20);
  for (const key of keys) {
    assert.ok(dict.includes(`\n    ${key}: {`), `dictionary defines ${key}`);
  }
  for (const pair of ['zh:', 'en:']) {
    assert.ok(dict.includes(pair), `dictionary keeps ${pair} values`);
  }
});

test('dictionary defines no duplicate keys', () => {
  const dict = read('scripts/i18n.js');
  const seen = new Set();
  for (const m of dict.matchAll(/\n {4}([a-z][a-z0-9_]*):\s*\{/g)) {
    assert.ok(!seen.has(m[1]), `duplicate dictionary key: ${m[1]}`);
    seen.add(m[1]);
  }
  assert.ok(seen.size > 150, 'the shared dictionary remains substantial');
});

test('language sync covers storage events, iframe title and document lang', () => {
  const js = read('scripts/page-shell.js');
  assert.match(js, /addEventListener\('storage'/);
  assert.match(js, /contentDocument/);
  assert.match(js, /documentElement\.setAttribute\('lang'/);
  const i18n = read('scripts/i18n.js');
  assert.match(i18n, /syncFromStorage/);
  assert.match(i18n, /setAttribute\('lang'/);
});

test('projects data keeps three disciplines and lists only real works', () => {
  const data = JSON.parse(read('projects.json'));
  assert.equal(data.schema, 'hj-form-projects/1');
  assert.deepEqual(data.disciplines.map((d) => d.id), ['spatial', 'moving', 'computational']);
  for (const discipline of data.disciplines) {
    assert.equal(discipline.works.length, 0, `${discipline.id} stays an empty curated slot`);
  }
  assert.equal(data.works.length, 7, 'two film cases plus five real design works');
  const ids = data.works.map((work) => work.id);
  assert.deepEqual(ids, [
    'the-last-seed',
    'qingjiang-tokens',
    'light-ring',
    'ring-pavilion',
    'herbal-landscape',
    'public-seating',
    'autumn-interior'
  ]);
  assert.ok(!ids.includes('spatial-typography'), 'the default spatial study is removed');
  assert.ok(!ids.includes('interface-exploration'), 'the default interface study is removed');
  for (const work of data.works) {
    assert.ok(work.discipline, `${work.id} is mapped to a discipline`);
    assert.ok(work.title.zh && work.title.en, `${work.id} has bilingual titles`);
    assert.ok(work.desc.zh && work.desc.en, `${work.id} has bilingual descriptions`);
    assert.ok(exists(work.image.replace(/^assets\//, 'assets/')), `${work.id} image resolves`);
  }
  const seed = data.works.find((work) => work.id === 'the-last-seed');
  assert.ok(seed, 'the last seed film case is listed');
  assert.equal(seed.featured, true, 'the film case is marked as featured');
  assert.equal(seed.link, 'project.html?slug=the-last-seed', 'the card deep-links into the case template');
  assert.ok(exists('projects/the-last-seed.json'), 'the last seed project data resolves');

  const qingjiang = data.works.find((work) => work.id === 'qingjiang-tokens');
  assert.ok(qingjiang, 'the Qingjiang film case is listed');
  assert.equal(qingjiang.title.zh, '清江信物');
  assert.equal(qingjiang.link, 'project.html?slug=qingjiang-tokens');
  assert.ok(exists('projects/qingjiang-tokens.json'), 'the Qingjiang project data resolves');
  assert.ok(exists('assets/projects/qingjiang-tokens/cover.webp'), 'the Qingjiang cover resolves');

  for (const slug of ['light-ring', 'ring-pavilion', 'herbal-landscape', 'public-seating', 'autumn-interior']) {
    assert.equal(data.works.find((work) => work.id === slug).link, `project.html?slug=${slug}`);
    assert.ok(exists(`projects/${slug}.json`), `${slug} project data resolves`);
    assert.ok(exists(`assets/projects/${slug}/board.webp`), `${slug} board resolves`);
  }
});
