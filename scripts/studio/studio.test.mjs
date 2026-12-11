/**
 * HJ-POSTER STUDIO · Node test suite
 *
 * Run: cd scripts/studio && node --test studio.test.mjs
 * Covers: determinism, parameter boundaries, export data, protected site features.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ALGORITHMS,
  ALGO_ORDER,
  DEFAULT_SEED,
  MAX_PATHS,
  MAX_POINTS,
  SIZE_OPTIONS,
  buildScene,
  createRng,
  defaultsFor,
  normalizeColors,
  normalizeHex,
  normalizeParams,
  normalizeSeed,
  presetList,
  randomizeArtwork,
  resolvePreset,
  sizeById
} from './engine.js';
import { paintScene, sceneToSVG, STROKE_REFERENCE, strokeWidthFor } from './render.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = resolve(HERE, '..', '..');

function scene(algoId, params, seed, sizeId) {
  const defaults = defaultsFor(algoId);
  return buildScene({
    algoId,
    params: { ...defaults.params, ...(params || {}) },
    colors: defaults.colors,
    seed: seed == null ? DEFAULT_SEED : seed,
    sizeId: sizeId || 'square'
  });
}

/* -------------------------------------------------------------------------- */
/* Determinism                                                                 */
/* -------------------------------------------------------------------------- */

test('every algorithm is deterministic for identical seed and params', () => {
  for (const algoId of ALGO_ORDER) {
    const a = scene(algoId, null, 123456, 'portrait');
    const b = scene(algoId, null, 123456, 'portrait');
    assert.equal(JSON.stringify(a), JSON.stringify(b), algoId + ' must be reproducible');
    assert.ok(a.stats.paths > 0, algoId + ' must produce paths');
  }
});

test('different seeds change the geometry', () => {
  for (const algoId of ALGO_ORDER) {
    const a = scene(algoId, null, 1, 'square');
    const b = scene(algoId, null, 2, 'square');
    assert.notEqual(JSON.stringify(a.paths), JSON.stringify(b.paths), algoId);
  }
});

test('different parameters change the geometry', () => {
  const low = scene('flow', { density: 10, complexity: 1 }, 7);
  const high = scene('flow', { density: 90, complexity: 9 }, 7);
  assert.notEqual(JSON.stringify(low.paths), JSON.stringify(high.paths));
  assert.ok(high.paths.length > low.paths.length);
});

test('size id controls aspect and output dimensions', () => {
  for (const size of SIZE_OPTIONS) {
    const s = scene('modular', null, 99, size.id);
    assert.equal(s.aspect, size.w / size.h);
    assert.deepEqual(s.size, size);
  }
  assert.equal(sizeById('nope').id, 'square');
});

test('seeded RNG is stable and bounded', () => {
  const a = createRng(42);
  const b = createRng(42);
  for (let i = 0; i < 20; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
});

/* -------------------------------------------------------------------------- */
/* Parameters and colors                                                       */
/* -------------------------------------------------------------------------- */

test('parameters are clamped to their declared ranges', () => {
  for (const algoId of ALGO_ORDER) {
    const algo = ALGORITHMS[algoId];
    const extreme = normalizeParams(algoId, {
      density: -500,
      amplitude: 99999,
      scale: Number.NaN,
      rotation: 720,
      complexity: '3'
    });
    assert.ok(extreme.density >= 10 && extreme.density <= 100);
    assert.ok(extreme.amplitude >= 0 && extreme.amplitude <= 100);
    assert.ok(extreme.scale >= 10 && extreme.scale <= 100);
    assert.ok(extreme.rotation >= 0 && extreme.rotation <= 360);
    assert.ok(extreme.complexity >= 1 && extreme.complexity <= 10);
    assert.equal(extreme.scale, algo.defaults.params.scale, 'NaN falls back to default');
    assert.equal(extreme.complexity, 3, 'numeric strings are accepted');
    assert.equal(Number.isInteger(extreme.rotation), true);
  }
});

test('partial parameter objects are completed from defaults', () => {
  const p = normalizeParams('topo', { density: 44 });
  assert.equal(p.density, 44);
  assert.equal(p.rotation, ALGORITHMS.topo.defaults.params.rotation);
  assert.equal(Object.keys(p).length, 5);
});

test('colors are normalised to lowercase 6-digit hex', () => {
  assert.equal(normalizeHex('#ABCDEF'), '#abcdef');
  assert.equal(normalizeHex('0f0'), '#00ff00');
  assert.equal(normalizeHex('red', '#000000'), '#000000');
  assert.equal(normalizeHex(null, '#123456'), '#123456');
  assert.equal(normalizeHex('#12345', '#123456'), '#123456');

  const colors = normalizeColors({ bg: '#GGGGGG', ink: '#FFF', accent: '#CCFF00' }, 'flow');
  assert.equal(colors.bg, ALGORITHMS.flow.defaults.colors.bg);
  assert.equal(colors.ink, '#ffffff');
  assert.equal(colors.accent, '#ccff00');
});

test('seed normalisation keeps reproducible integers', () => {
  assert.equal(normalizeSeed('123'), 123);
  assert.equal(normalizeSeed(-5), 5);
  assert.equal(normalizeSeed(12.9), 12);
  assert.equal(normalizeSeed('abc'), DEFAULT_SEED);
  assert.equal(normalizeSeed(1e12) % 1, 0);
});

test('randomise stays inside every boundary', () => {
  for (const algoId of ALGO_ORDER) {
    for (let i = 0; i < 12; i++) {
      const r = randomizeArtwork(algoId);
      assert.ok(r.seed >= 1 && r.seed <= 999999999);
      const normalised = normalizeParams(algoId, r.params);
      assert.deepEqual(r.params, normalised);
      assert.match(r.colors.bg, /^#[0-9a-f]{6}$/);
      const built = buildScene({ algoId, ...r, sizeId: 'wide' });
      assert.ok(built.stats.paths > 0);
    }
  }
});

/* -------------------------------------------------------------------------- */
/* Presets                                                                     */
/* -------------------------------------------------------------------------- */

test('each algorithm ships at least two genuinely different presets', () => {
  for (const algoId of ALGO_ORDER) {
    const presets = presetList(algoId);
    assert.ok(presets.length >= 2, algoId + ' needs 2+ presets');
    const signatures = new Set(presets.map((p) => JSON.stringify(p.params)));
    assert.equal(signatures.size, presets.length, algoId + ' presets must differ in params');
    for (const preset of presets) {
      const built = buildScene({
        algoId,
        params: preset.params,
        colors: preset.colors,
        seed: 321,
        sizeId: 'square'
      });
      assert.ok(built.stats.paths > 0, algoId + '/' + preset.id + ' must render');
    }
  }
});

test('preset resolution does not mutate defaults', () => {
  const before = JSON.stringify(ALGORITHMS.topo.defaults);
  const preset = resolvePreset('topo', 'topo-ridge');
  assert.ok(preset);
  assert.equal(JSON.stringify(ALGORITHMS.topo.defaults), before);
  assert.equal(resolvePreset('topo', 'missing'), null);
});

/* -------------------------------------------------------------------------- */
/* V4.4.2 catalogue: six algorithms, eighteen presets                          */
/* -------------------------------------------------------------------------- */

test('studio ships six algorithms and eighteen presets', () => {
  assert.deepEqual(ALGO_ORDER, ['flow', 'topo', 'modular', 'silk', 'terrain', 'arch']);
  assert.equal(presetList('flow').length + presetList('topo').length + presetList('modular').length, 9);
  let total = 0;
  for (const algoId of ALGO_ORDER) {
    const presets = presetList(algoId);
    total += presets.length;
    assert.equal(presets.length, 3, algoId + ' must ship exactly three curated presets');
    const algo = ALGORITHMS[algoId];
    assert.ok(algo.nameEn && algo.nameZh, algoId + ' needs bilingual labels');
    for (const preset of presets) {
      assert.ok(preset.nameZh && preset.nameEn, preset.id + ' needs bilingual labels');
      assert.ok(/^#[0-9a-f]{6}$/.test(preset.colors.bg));
      assert.ok(/^#[0-9a-f]{6}$/.test(preset.colors.ink));
      assert.ok(/^#[0-9a-f]{6}$/.test(preset.colors.accent));
    }
  }
  assert.equal(total, 18);
});

test('the three advanced algorithms have distinct presets and a composed frame', () => {
  for (const algoId of ['silk', 'terrain', 'arch']) {
    const presets = presetList(algoId);
    const signatures = new Set();
    for (const preset of presets) {
      const built = scene(algoId, preset.params, 4242, 'square');
      signatures.add(JSON.stringify(built.paths));
      assert.ok(built.stats.paths > 0);
    }
    assert.equal(signatures.size, presets.length, algoId + ' presets must look different');

    for (const preset of presets) {
      const built = scene(algoId, preset.params, 7, 'square');
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const path of built.paths) {
        for (const line of path.lines) {
          for (const [x, y] of line) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      }
      assert.ok(minX > 0.02 && maxX < built.aspect - 0.02, algoId + '/' + preset.id + ' must leave a side margin');
      assert.ok(minY > 0.1 && maxY < 0.96, algoId + '/' + preset.id + ' must leave a vertical margin');
      assert.ok(maxY - minY > 0.4, algoId + '/' + preset.id + ' must not collapse to a stripe');
    }
  }
});

test('advanced algorithms export real SVG geometry with bounded strokes', () => {
  for (const algoId of ['silk', 'terrain', 'arch']) {
    const built = scene(algoId, null, 2026, 'portrait');
    const svg = sceneToSVG(built);
    assert.ok(svg.includes('<path '), algoId + ' SVG must contain geometry');
    assert.ok(!svg.includes('NaN'));
    const widths = [...svg.matchAll(/stroke-width="([0-9.]+)"/g)].map((m) => Number(m[1]));
    assert.ok(widths.length > 0, algoId + ' SVG must stroke paths');
    for (const width of widths) assert.ok(width >= 0.5 && width <= 2, algoId + ' stroke width ' + width);
  }
});

/* -------------------------------------------------------------------------- */
/* Geometry integrity and complexity caps                                      */
/* -------------------------------------------------------------------------- */

test('geometry stays finite, in-bounds and within complexity caps', () => {
  const sizes = SIZE_OPTIONS.map((s) => s.id);
  for (const algoId of ALGO_ORDER) {
    for (const sizeId of sizes) {
      for (const extreme of [
        { density: 100, amplitude: 100, scale: 100, rotation: 360, complexity: 10 },
        { density: 10, amplitude: 0, scale: 10, rotation: 0, complexity: 1 }
      ]) {
        const s = scene(algoId, extreme, 777, sizeId);
        assert.ok(s.stats.paths <= MAX_PATHS);
        assert.ok(s.stats.points <= MAX_POINTS);
        assert.ok(s.paths.length > 0);
        for (const path of s.paths) {
          assert.ok(Array.isArray(path.lines) && path.lines.length > 0);
          assert.ok(path.stroke === null || ['ink', 'accent'].includes(path.stroke));
          assert.ok(path.fill === null || ['ink', 'accent'].includes(path.fill));
          assert.ok(path.alpha > 0 && path.alpha <= 1);
          for (const line of path.lines) {
            assert.ok(line.length >= 2);
            for (const [x, y] of line) {
              assert.equal(Number.isFinite(x), true);
              assert.equal(Number.isFinite(y), true);
              assert.ok(x >= -0.1 && x <= s.aspect + 0.1, 'x out of bounds: ' + x);
              assert.ok(y >= -0.1 && y <= 1.1, 'y out of bounds: ' + y);
            }
          }
        }
      }
    }
  }
});

test('topography produces contour segments, not a single path', () => {
  const s = scene('topo', { density: 60, complexity: 5 }, 2024);
  assert.ok(s.paths.length >= 5, 'multiple contour levels expected');
  const segments = s.paths.reduce((n, p) => n + p.lines.length, 0);
  assert.ok(segments > 100, 'contours should have many segments');
});

/* -------------------------------------------------------------------------- */
/* Export data                                                                 */
/* -------------------------------------------------------------------------- */

test('SVG export is standalone, sized and complete', () => {
  const s = scene('flow', null, 5150, 'wide');
  const svg = sceneToSVG(s);

  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('width="1920"'));
  assert.ok(svg.includes('height="1080"'));
  assert.ok(svg.includes('viewBox="0 0 1777.78 1000"'));
  assert.ok(svg.includes('fill="' + s.colors.bg + '"'));
  assert.ok(!svg.includes('NaN'));
  assert.ok(!svg.includes('undefined'));

  const paths = (svg.match(/<path /g) || []).length;
  assert.equal(paths, s.paths.length);
  assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
});

test('SVG export rejects an invalid scene', () => {
  assert.throws(() => sceneToSVG(null));
  assert.throws(() => sceneToSVG({}));
});

test('PNG painter fills the background and strokes geometry', () => {
  const s = scene('modular', null, 808, 'portrait');
  const calls = { fillRect: 0, stroke: 0, fill: 0, lineWidths: [] };
  const style = {};
  const ctx = {
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fillRect() {
      calls.fillRect++;
    },
    fill() {
      calls.fill++;
    },
    stroke() {
      calls.stroke++;
    },
    set fillStyle(v) {
      style.fill = v;
    },
    get fillStyle() {
      return style.fill;
    },
    set strokeStyle(v) {
      style.stroke = v;
    },
    get strokeStyle() {
      return style.stroke;
    },
    set lineWidth(v) {
      calls.lineWidths.push(v);
    },
    get lineWidth() {
      return 0;
    },
    set globalAlpha(v) {
      style.alpha = v;
    },
    get globalAlpha() {
      return style.alpha;
    },
    set lineCap(v) {},
    set lineJoin(v) {}
  };

  paintScene(ctx, s, 720, 900);
  assert.equal(calls.fillRect, 1);
  assert.ok(calls.stroke > 0);
  assert.ok(calls.lineWidths.every((w) => Number.isFinite(w) && w > 0));
});

/* -------------------------------------------------------------------------- */
/* Protected site features                                                     */
/* -------------------------------------------------------------------------- */

function readSite(rel) {
  return readFileSync(resolve(SITE, rel), 'utf8');
}

test('homepage keeps cover, tarot, gallery and engine entry points', () => {
  const html = readSite('index.html');
  for (const marker of ['id="v4-stage"', 'id="tarot-stage"', 'id="boot-screen"', 'archive.html', 'scripts/main.js', 'data-engine="pending"']) {
    assert.ok(html.includes(marker), 'index.html lost ' + marker);
  }
});

test('studio entry lives in resources.html and wires the module bundle', () => {
  const html = readSite('resources.html');
  for (const marker of [
    'data-studio-root',
    'id="studio-canvas"',
    'id="studio-sliders"',
    'id="studio-colors"',
    'scripts/studio/studio.js',
    'styles/studio.css',
    'id="panel-studio"',
    'id="tab-studio"'
  ]) {
    assert.ok(html.includes(marker), 'resources.html lost ' + marker);
  }
  assert.match(html, /type="module" src="scripts\/studio\/studio\.js\?v=[\w.-]+"/);
  for (const algoId of ALGO_ORDER) {
    assert.ok(html.includes('data-studio-algo="' + algoId + '"'), 'resources.html missing algo button: ' + algoId);
  }
  assert.ok(
    /scroll-margin-top:\s*calc\(var\(--site-nav-h/.test(html),
    'studio must clear the fixed site nav'
  );
  const studioSrc = readFileSync(resolve(HERE, 'studio.js'), 'utf8');
  assert.ok(studioSrc.includes('studio-preset__thumb'), 'preset thumbnails must be wired');
  for (const gone of ['fetchWeather', 'open-meteo', 'studio-poster', 'studio-city', 'Open-Meteo']) {
    assert.equal(html.toLowerCase().includes(gone.toLowerCase()), false, 'legacy studio remains: ' + gone);
  }
});

test('daily generation pipeline and archive are untouched', () => {
  const workflow = readSite('.github/workflows/daily.yml');
  assert.ok(workflow.includes('node scripts/generate_daily.mjs'));
  assert.ok(existsSync(resolve(SITE, 'scripts/generate_daily.mjs')));
  assert.ok(existsSync(resolve(SITE, 'scripts/v5/engine.mjs')));
  const archive = resolve(SITE, 'archive');
  assert.ok(existsSync(archive));
  assert.ok(readdirSync(archive).length > 50);
  assert.ok(existsSync(resolve(SITE, 'lab/index.json')));
});

test('studio bundle has no network, AI or heavy dependencies', () => {
  for (const file of ['engine.js', 'render.js', 'studio.js']) {
    const src = readFileSync(resolve(HERE, file), 'utf8');
    assert.ok(!/\bfetch\s*\(/.test(src), file + ' must not call fetch');
    assert.ok(!/XMLHttpRequest|WebSocket|EventSource/.test(src), file + ' must not open sockets');
    assert.ok(!/from ['"](?!\.\/)/.test(src), file + ' must only import local modules');
  }
  // Generation and rendering must never use Math.random: only the explicit
  // user-triggered "randomise" actions may, and those live in engine/studio.
  const renderSrc = readFileSync(resolve(HERE, 'render.js'), 'utf8');
  assert.ok(!/Math\.random/.test(renderSrc), 'render.js must be deterministic');
});

/* -------------------------------------------------------------------------- */
/* Stroke units (V4.4.1 hotfix)                                                */
/* -------------------------------------------------------------------------- */

test('stroke widths are normalized to 0.5–2 px at the 1000 px reference', () => {
  for (const algoId of ALGO_ORDER) {
    for (const preset of presetList(algoId)) {
      for (const sizeId of ['square', 'portrait', 'wide']) {
        const s = buildScene({
          algoId,
          params: { ...defaultsFor(algoId).params, ...preset.params },
          colors: defaultsFor(algoId).colors,
          seed: preset.seed,
          sizeId
        });
        for (const path of s.paths) {
          assert.ok(path.width >= 0.5 && path.width <= 2,
            `${algoId}/${preset.id}/${sizeId} stroke ${path.width} outside 0.5–2 px`);
        }
      }
    }
  }
});

test('preview, PNG and SVG strokes share one proportional unit', () => {
  assert.equal(STROKE_REFERENCE, 1000);
  const w = 1.2;
  assert.equal(strokeWidthFor(w, 1000), w);
  assert.equal(strokeWidthFor(w, 2000), 2.4);
  assert.ok(Math.abs(strokeWidthFor(w, 500) - 0.6) < 1e-12);

  const s = scene('flow', null, 4242, 'wide');
  const svg = sceneToSVG(s);
  const widths = [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(widths.length > 0, 'SVG must contain strokes');
  assert.ok(Math.max(...widths) <= 2, 'SVG stroke widths must stay under 2 px at 1000 px height');
  assert.ok(Math.min(...widths) >= 0.5, 'SVG stroke widths must stay above 0.5 px');

  // SVG viewBox height is the reference height, so the numeric stroke width is
  // exactly the normalized width (no second scaling).
  const path = s.paths.find((p) => p.stroke);
  assert.ok(svg.includes('stroke-width="' + Math.round(path.width * 100) / 100 + '"'));
});

test('no algorithm floods the canvas with stroke ink', () => {
  for (const algoId of ALGO_ORDER) {
    for (const preset of presetList(algoId)) {
      for (const sizeId of ['square', 'portrait', 'wide']) {
        const size = sizeById(sizeId);
        const s = buildScene({
          algoId,
          params: { ...defaultsFor(algoId).params, ...preset.params },
          colors: defaultsFor(algoId).colors,
          seed: preset.seed,
          sizeId
        });
        let ink = 0;
        for (const path of s.paths) {
          if (!path.stroke) continue;
          for (const line of path.lines) {
            for (let i = 1; i < line.length; i++) {
              ink += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) * size.h * path.width;
            }
          }
        }
        const coverage = ink / (size.w * size.h);
        assert.ok(coverage < 0.25,
          `${algoId}/${preset.id}/${sizeId} covers ${(coverage * 100).toFixed(1)}% with strokes`);
      }
    }
  }
});

test('topography keeps every contour level on every size and extreme corner', () => {
  for (const preset of presetList('topo')) {
    for (const sizeId of ['square', 'portrait', 'wide']) {
      const s = buildScene({
        algoId: 'topo',
        params: { ...defaultsFor('topo').params, ...preset.params },
        colors: defaultsFor('topo').colors,
        seed: preset.seed,
        sizeId
      });
      assert.equal(s.stats.truncated, false, `topo/${preset.id}/${sizeId} was truncated`);
      assert.ok(s.stats.paths >= 5, `topo/${preset.id}/${sizeId} lost contour levels`);
    }
  }
  const d = defaultsFor('topo');
  for (const sizeId of ['square', 'portrait', 'wide']) {
    const s = buildScene({
      algoId: 'topo',
      params: { ...d.params, density: 100, complexity: 10, amplitude: 100, scale: 100 },
      colors: d.colors,
      seed: DEFAULT_SEED,
      sizeId
    });
    assert.equal(s.stats.truncated, false, `extreme topo/${sizeId} was truncated`);
    assert.ok(s.stats.points <= MAX_POINTS);
  }
});
