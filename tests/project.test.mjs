/* ==========================================================================
   V6.0.1 作品案例回归测试
   覆盖：案例数据、媒体文件、发行视频、双语字典、音频互斥与路由接入
   运行：node --test tests/project.test.mjs
   ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const size = (p) => fs.statSync(path.join(ROOT, p)).size;

const DATA_PATH = 'projects/the-last-seed.json';
const data = JSON.parse(read(DATA_PATH));
const dict = read('scripts/i18n.js');
const hasKey = (key) => new RegExp(`\\n {4}${key}:\\s*\\{`).test(dict);

test('project data follows the reusable case schema', () => {
  assert.equal(data.schema, 'hj-form-project/1');
  assert.equal(data.slug, 'the-last-seed');
  assert.equal(data.title.zh, '最后一颗种子');
  assert.equal(data.title.en, 'THE LAST SEED');
  assert.equal(data.duration, '02:56');
  assert.ok(Math.abs(data.durationSeconds - 176.379) < 0.001, 'duration matches the master film');
  assert.equal(data.chapters.length, 6, 'six chapters are defined');
  assert.equal(data.characters.length, 5, 'five characters are defined');
  assert.equal(data.process.length, 5, 'five production steps are defined');
  assert.ok(data.palette.length >= 4, 'tonal palette is declared');
});

test('chapter timecodes stay ordered inside the real film length', () => {
  let previous = -1;
  for (const chapter of data.chapters) {
    assert.match(chapter.start, /^\d{2}:\d{2}$/);
    assert.ok(chapter.time > previous, `${chapter.no} starts after the previous chapter`);
    assert.ok(chapter.time < data.durationSeconds, `${chapter.no} starts inside the film`);
    previous = chapter.time;
  }
  assert.equal(data.chapters[0].time, 0);
});

test('every declared media file exists and stays web-sized', () => {
  const paths = [data.hero, data.video.src, data.video.poster];
  for (const chapter of data.chapters) paths.push(chapter.image);
  for (const character of data.characters) paths.push(character.image);
  for (const poster of data.posters) paths.push(poster.image);
  for (const scene of Object.values(data.scenes)) paths.push(scene);
  paths.push(data.board.thumb, data.board.full);

  for (const rel of paths) {
    assert.ok(exists(rel), `${rel} exists`);
    assert.ok(size(rel) > 1024, `${rel} is not empty`);
  }

  for (const chapter of data.chapters) {
    assert.ok(size(chapter.image) < 400 * 1024, `${chapter.image} stays below 400 KB`);
  }
});

test('the release video is a faststart 1080p file under the 100 MiB limit', () => {
  const video = data.video.src;
  const bytes = size(video);
  assert.ok(bytes > 20 * 1024 * 1024, 'the release film is a real encode');
  assert.ok(bytes < 100 * 1024 * 1024, 'the release film stays under 100 MiB');

  const head = fs.readFileSync(path.join(ROOT, video)).subarray(0, 4096);
  const text = head.toString('latin1');
  assert.ok(text.includes('ftyp'), 'MP4 container header is present');
  const moov = text.indexOf('moov');
  const mdat = text.indexOf('mdat');
  assert.ok(moov > -1 && (mdat === -1 || moov < mdat), 'moov precedes mdat (faststart)');
});

test('all case copy resolves through the shared i18n dictionary', () => {
  const keys = ['title_project', 'seed_kicker', 'seed_title', 'seed_tagline', 'seed_play'];
  for (const chapter of data.chapters) keys.push(chapter.titleKey, chapter.bodyKey);
  for (const character of data.characters) keys.push(character.nameKey, character.roleKey, character.metaKey);
  for (const poster of data.posters) keys.push(poster.captionKey, poster.altKey);
  for (const swatch of data.palette) keys.push(swatch.nameKey);
  for (const step of data.process) keys.push(step.titleKey, step.bodyKey);

  for (const key of keys) {
    assert.ok(hasKey(key), `i18n key ${key} is defined`);
    const entry = dict.slice(dict.indexOf(`    ${key}: {`));
    assert.match(entry.slice(0, 900), /zh:/, `${key} has a Chinese entry`);
    assert.match(entry.slice(0, 900), /en:/, `${key} has an English entry`);
  }
});

test('the film page never autoplays and defers the video download', () => {
  const html = read('project.html');
  assert.match(html, /<video[^>]*preload="none"/);
  assert.match(html, /poster="assets\/projects\/the-last-seed\/video-poster\.webp"/);
  assert.match(html, /playsinline/);
  assert.ok(!/autoplay/i.test(html), 'no autoplay attribute anywhere on the page');
  assert.match(html, /styles\/project\.css\?v=603/);
  assert.match(html, /scripts\/project\.js\?v=603/);
  assert.match(html, /data-i18n="seed_tagline"/);
});

test('video and ambience are mutually exclusive and release on page hide', () => {
  const js = read('scripts/project.js');
  assert.match(js, /HJ_AMBIENCE\.subscribe/, 'subscribes to ambience state');
  assert.match(js, /if \(window\.HJ_AMBIENCE && window\.HJ_AMBIENCE\.playing\)[\s\S]{0,120}pause\(\)/, 'film pauses ambience');
  assert.match(js, /state\.playing && video && !video\.paused\) video\.pause\(\)/, 'ambience pauses the film');
  assert.match(js, /addEventListener\('pagehide'/, 'stops on page hide');
  assert.match(js, /visibilitychange/, 'stops when the tab is hidden');
  assert.match(js, /hj:shell/, 'stops when hidden behind the page shell');
});

test('the case is reachable from projects and the page shell', () => {
  const nav = read('scripts/site-nav.js');
  assert.match(nav, /file === 'project\.html'\) return 'projects'/);

  const shell = read('scripts/page-shell.js');
  assert.match(shell, /'project\.html'/, 'the shell keeps music continuity on the case page');

  const projects = JSON.parse(read('projects.json'));
  const card = projects.works.find((work) => work.id === 'the-last-seed');
  assert.ok(card, 'the case is listed on the projects index');
  assert.equal(card.link, 'project.html?slug=the-last-seed');
  assert.ok(exists(card.image), 'the index card has a real preview image');
});

test('the case template supports a slug parameter for future works', () => {
  const js = read('scripts/project.js');
  assert.match(js, /URLSearchParams\(location\.search\)/);
  assert.match(js, /q\.get\('slug'\)/);
  assert.match(js, /fetch\('projects\/' \+ slug \+ '\.json'/, 'the template reads data by slug');
});

test('the Qingjiang film case reuses the film template with real media', () => {
  const data = JSON.parse(read('projects/qingjiang-tokens.json'));
  assert.equal(data.schema, 'hj-form-project/1');
  assert.equal(data.kind, 'film');
  assert.equal(data.slug, 'qingjiang-tokens');
  assert.equal(data.title.zh, '清江信物');
  assert.equal(data.durationSeconds, 244.4);
  assert.equal(data.video.width, 960);
  assert.equal(data.video.height, 544);
  assert.ok(exists(data.video.src), 'the approved 960p film resolves');
  assert.ok(exists(data.video.poster), 'the film poster resolves');
  assert.ok(exists(data.cover), 'the index cover resolves');
  assert.ok(exists(data.hero.image), 'the case hero resolves');
  assert.equal(data.chapters.length, 5, 'five acts');
  assert.deepEqual(
    data.chapters.map((chapter) => [chapter.start, chapter.end]),
    [
      ['00:00', '00:38'],
      ['00:38', '01:06'],
      ['01:06', '01:45'],
      ['01:45', '02:15'],
      ['02:15', '04:04']
    ],
    'act timecodes follow the cut points of the 244.4 s film'
  );
  assert.equal(data.characters.length, 4, 'four scripted characters');
  assert.equal(data.storyboard.length, 7, 'seven storyboard sheets');
  for (const chapter of data.chapters) {
    assert.match(chapter.start, /^\d\d:\d\d$/);
    assert.ok(chapter.title.zh && chapter.title.en, 'each chapter is bilingual');
    assert.ok(exists(chapter.image), `${chapter.image} resolves`);
  }
  for (const item of data.storyboard) assert.ok(exists(item.image), `${item.image} resolves`);

  const raw = read('projects/qingjiang-tokens.json') + read('projects.json');
  assert.ok(!/崖上|土豆花|豆包AI生成/.test(raw), 'old working titles and generator marks never ship');
});

test('image-led works reuse the case template without film-only fields', () => {
  const slugs = ['light-ring', 'ring-pavilion', 'herbal-landscape', 'public-seating', 'autumn-interior'];
  for (const slug of slugs) {
    const work = JSON.parse(read(`projects/${slug}.json`));
    assert.equal(work.schema, 'hj-form-project/1', `${slug} uses the shared case schema`);
    assert.equal(work.kind, 'image', `${slug} is an image-led case`);
    assert.equal(work.slug, slug);
    assert.ok(work.title.zh && work.title.en, `${slug} has bilingual titles`);
    assert.equal(work.video, undefined, `${slug} does not require a film`);
    assert.equal(work.chapters, undefined, `${slug} does not require a timeline`);
    const hero = typeof work.hero === 'string' ? work.hero : work.hero.image;
    assert.ok(exists(hero), `${slug} hero resolves`);
    assert.ok(exists(work.board.full), `${slug} board resolves`);
    assert.ok(work.sections.length >= 3, `${slug} is curated into sections`);
    for (const section of work.sections) {
      if (section.image) assert.ok(exists(section.image.src), `${slug} section image resolves`);
      for (const item of section.items || []) {
        assert.ok(exists(item.src), `${slug} drawing ${item.src} resolves`);
      }
    }
  }

  const html = read('project.html');
  assert.match(html, /id="case-image"/);
  assert.match(html, /id="case-board-sec"/);
  assert.match(read('scripts/project.js'), /function renderImage\(/);
  assert.match(read('scripts/project.js'), /function renderImageBoard\(/);
});
