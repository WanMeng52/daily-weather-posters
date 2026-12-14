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
  CURATED_PALETTES,
  DEFAULT_SEED,
  DEFAULT_STYLE,
  MAX_PATHS,
  MAX_POINTS,
  MODE_ORDER,
  RENDER_MODES,
  SIZE_OPTIONS,
  STYLE_DEFS,
  buildScene,
  createRng,
  defaultsFor,
  modesFor,
  normalizeColors,
  normalizeHex,
  normalizeImage,
  normalizeParams,
  normalizeRenderMode,
  normalizeSeed,
  normalizeStyle,
  presetList,
  presetPayload,
  randomizeArtwork,
  resolvePreset,
  sanitizeUserPreset,
  sizeById
} from './engine.js';
import { paintScene, sceneToSVG, STROKE_REFERENCE, strokeWidthFor } from './render.js';
import {
  EXPORT_EDGES,
  MAX_PROJECT_CHARS,
  exportDimensions,
  parseProject,
  projectFromState,
  serialiseProject
} from './project.js';
import { createHistory } from './history.js';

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

/** Minimal Canvas2D recorder for image/style projection tests. */
function imageContextMock(seen) {
  if (!Array.isArray(seen.widths)) seen.widths = [];
  if (!Array.isArray(seen.alphas)) seen.alphas = [];
  const state = {};
  return {
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    rect() {},
    clip() {
      seen.clip = (seen.clip || 0) + 1;
    },
    drawImage() {
      seen.drawImage = (seen.drawImage || 0) + 1;
    },
    fill() {},
    stroke() {},
    fillRect() {},
    set fillStyle(v) {
      state.fill = v;
    },
    get fillStyle() {
      return state.fill;
    },
    set strokeStyle(v) {
      state.stroke = v;
    },
    get strokeStyle() {
      return state.stroke;
    },
    set lineWidth(v) {
      seen.widths.push(v);
    },
    get lineWidth() {
      return 0;
    },
    set globalAlpha(v) {
      seen.alphas.push(v);
    },
    get globalAlpha() {
      return state.alpha;
    },
    set lineCap(v) {},
    set lineJoin(v) {}
  };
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
    for (const width of widths) assert.ok(width >= 0.3 && width <= 2, algoId + ' stroke width ' + width);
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
/* V4.4.3 · render modes, palettes, style, image and saved presets             */
/* -------------------------------------------------------------------------- */

test('the sculptural algorithms expose wireframe, solid and hybrid modes', () => {
  assert.deepEqual(MODE_ORDER, ['wireframe', 'solid', 'hybrid']);
  assert.deepEqual(RENDER_MODES.map((m) => m.id), MODE_ORDER);
  for (const mode of RENDER_MODES) assert.ok(mode.zh && mode.en, mode.id + ' needs bilingual labels');

  for (const algoId of ['flow', 'topo', 'modular']) {
    assert.deepEqual(modesFor(algoId), ['wireframe'], algoId + ' stays wireframe only');
    assert.equal(normalizeRenderMode(algoId, 'solid'), 'wireframe', algoId + ' rejects unsupported modes');
  }
  for (const algoId of ['silk', 'terrain', 'arch']) {
    assert.deepEqual(modesFor(algoId), MODE_ORDER, algoId + ' supports all three modes');
    assert.equal(normalizeRenderMode(algoId, 'nope'), ALGORITHMS[algoId].defaultMode);
    assert.equal(normalizeRenderMode(algoId, undefined), ALGORITHMS[algoId].defaultMode);
  }
});

test('solid and hybrid modes build closed filled faces, wireframe stays pure', () => {
  for (const algoId of ['silk', 'terrain', 'arch']) {
    const opts = { algoId, params: defaultsFor(algoId).params, colors: defaultsFor(algoId).colors, seed: 4321, sizeId: 'wide' };
    const wire = buildScene({ ...opts, renderMode: 'wireframe' });
    const solid = buildScene({ ...opts, renderMode: 'solid' });
    const hybrid = buildScene({ ...opts, renderMode: 'hybrid' });

    assert.equal(wire.paths.every((p) => p.fill === null), true, algoId + ' wireframe must not fill');
    assert.equal(solid.paths.some((p) => p.fill !== null), true, algoId + ' solid needs filled faces');
    assert.equal(hybrid.paths.some((p) => p.fill !== null), true, algoId + ' hybrid needs filled faces');
    assert.equal(hybrid.paths.some((p) => p.stroke !== null), true, algoId + ' hybrid needs strokes');

    for (const path of solid.paths) {
      if (!path.fill) continue;
      assert.equal(path.closed, true, algoId + ' filled faces must be closed');
      assert.ok(path.lines.length >= 1);
    }

    // Same mode + seed is deterministic; mode switches really change geometry.
    const again = buildScene({ ...opts, renderMode: 'solid' });
    assert.equal(JSON.stringify(solid), JSON.stringify(again), algoId + ' solid must reproduce');
    assert.notEqual(JSON.stringify(wire.paths), JSON.stringify(solid.paths), algoId + ' modes must differ');

    const svg = sceneToSVG(solid);
    assert.ok(/fill="#[0-9a-f]{6}"/.test(svg), algoId + ' solid SVG must contain filled faces');
    assert.ok(!svg.includes('fill="none"') || svg.includes('<path '));
  }
});

test('curated palettes ship twelve distinct, valid swatches', () => {
  assert.equal(CURATED_PALETTES.length, 12);
  const ids = new Set();
  const triples = new Set();
  for (const palette of CURATED_PALETTES) {
    assert.ok(!ids.has(palette.id), 'duplicate palette id ' + palette.id);
    ids.add(palette.id);
    assert.ok(palette.nameZh && palette.nameEn, palette.id + ' needs bilingual labels');
    for (const key of ['bg', 'ink', 'accent']) {
      assert.match(palette[key], /^#[0-9a-f]{6}$/, palette.id + ' ' + key);
    }
    assert.notEqual(palette.ink, palette.bg, palette.id + ' ink must be visible on its ground');
    triples.add(palette.bg + palette.ink + palette.accent);
  }
  assert.equal(triples.size, 12, 'palettes must be genuinely different');
  assert.ok(CURATED_PALETTES.some((p) => p.id === 'silver'), 'silver palette is the house default');
});

test('style controls clamp to their ranges and repaint both renderers', () => {
  assert.equal(STYLE_DEFS.length, 3);
  const clamped = normalizeStyle({ strokeScale: 99, opacity: -4, frameScale: 0.01 });
  assert.equal(clamped.strokeScale, STYLE_DEFS[0].max);
  assert.equal(clamped.opacity, STYLE_DEFS[1].min);
  assert.equal(clamped.frameScale, STYLE_DEFS[2].min);
  assert.deepEqual(normalizeStyle({}), DEFAULT_STYLE);

  const style = { strokeScale: 1.5, opacity: 0.4, frameScale: 0.8 };
  const s = buildScene({
    algoId: 'flow',
    params: defaultsFor('flow').params,
    colors: defaultsFor('flow').colors,
    seed: 909,
    sizeId: 'square',
    style
  });
  const svg = sceneToSVG(s);
  const widths = [...svg.matchAll(/stroke-width="([0-9.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(widths.every((w) => w <= 2), 'style stroke scale must not exceed 2 px');
  const opacities = [...svg.matchAll(/opacity="([0-9.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(opacities.length > 0 && opacities.every((o) => o <= 0.4), 'style opacity must cap alphas');

  // Canvas receives the same scaled opacity and width.
  const seen = { widths: [], alphas: [] };
  const ctx = imageContextMock(seen);
  paintScene(ctx, s, 800, 800);
  assert.ok(seen.widths.every((w) => Number.isFinite(w) && w > 0));
  // The painter resets globalAlpha to 1 once after drawing; all path paints obey the cap.
  assert.equal(seen.alphas[seen.alphas.length - 1], 1, 'alpha reset after painting');
  assert.ok(seen.alphas.slice(0, -1).every((a) => a <= 0.4), 'path alphas obey style opacity');
});

test('local images embed in SVG exports in the right layer', () => {
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
  const opts = {
    algoId: 'modular',
    params: defaultsFor('modular').params,
    colors: defaultsFor('modular').colors,
    seed: 77,
    sizeId: 'portrait'
  };
  const base = buildScene(opts);
  assert.equal(base.image, null);

  const back = buildScene({
    ...opts,
    image: { dataUrl, width: 640, height: 480, fit: 'cover', opacity: 0.5, layer: 'back' }
  });
  const front = buildScene({
    ...opts,
    image: { dataUrl, width: 640, height: 480, fit: 'contain', opacity: 0.9, layer: 'front' }
  });
  assert.equal(back.image.fit, 'cover');
  assert.equal(front.image.layer, 'front');

  const backSvg = sceneToSVG(back);
  const frontSvg = sceneToSVG(front);
  assert.ok(backSvg.includes('<image href="data:image/png;base64,'), 'image must be embedded');
  assert.ok(backSvg.includes('preserveAspectRatio="xMidYMid slice"'));
  assert.ok(frontSvg.includes('preserveAspectRatio="xMidYMid meet"'));
  assert.ok(backSvg.indexOf('<image ') < backSvg.indexOf('<path '), 'back layer paints first');
  assert.ok(frontSvg.indexOf('<image ') > frontSvg.lastIndexOf('<path '), 'front layer paints last');
});

test('normalizeImage rejects remote or oversized sources and clamps fields', () => {
  assert.equal(normalizeImage(null), null);
  assert.equal(normalizeImage({ dataUrl: 'https://example.com/a.png', width: 10, height: 10 }), null);
  assert.equal(normalizeImage({ dataUrl: 'data:image/png;base64,AAAA', width: 0, height: 10 }), null);
  const huge = 'data:image/png;base64,' + 'A'.repeat(4000001);
  assert.equal(normalizeImage({ dataUrl: huge, width: 10, height: 10 }), null);

  const image = normalizeImage({
    dataUrl: 'data:image/png;base64,AAAA',
    width: 99999,
    height: 12.6,
    fit: 'weird',
    opacity: 9,
    layer: 'front'
  });
  assert.equal(image.width, 12000);
  assert.equal(image.height, 13);
  assert.equal(image.fit, 'contain');
  assert.equal(image.opacity, 1);
  assert.equal(image.layer, 'front');
});

test('PNG painter draws the imported image at the requested opacity', () => {
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';
  const s = buildScene({
    algoId: 'flow',
    params: defaultsFor('flow').params,
    colors: defaultsFor('flow').colors,
    seed: 12,
    sizeId: 'wide',
    image: { dataUrl, width: 400, height: 300, fit: 'cover', opacity: 0.6, layer: 'back' }
  });
  s.image.el = { naturalWidth: 400, naturalHeight: 300 };
  const calls = { drawImage: 0, clip: 0, widths: [], alphas: [] };
  const ctx = imageContextMock(calls);
  paintScene(ctx, s, 900, 600);
  assert.equal(calls.drawImage, 1);
  assert.equal(calls.clip, 1, 'cover mode must clip to the frame');
  assert.ok(calls.alphas.includes(0.6));
});

test('user presets round-trip through validation', () => {
  const payload = presetPayload({
    id: 'u-test',
    name: '  My Sculpture  ',
    algo: 'arch',
    seed: 555,
    params: { density: 999, amplitude: -3, scale: 50, rotation: 45, complexity: 6 },
    colors: { bg: '#000000', ink: '#ffffff', accent: '#ccff00' },
    renderMode: 'solid',
    style: { strokeScale: 1.25, opacity: 0.8, frameScale: 0.9 },
    createdAt: 1700000000000
  });
  assert.ok(payload);
  assert.equal(payload.name, 'My Sculpture');
  assert.equal(payload.algo, 'arch');
  assert.equal(payload.renderMode, 'solid');
  assert.deepEqual(payload.style, { strokeScale: 1.25, opacity: 0.8, frameScale: 0.9 });
  assert.equal(payload.params.density, 100, 'params are clamped');

  const restored = sanitizeUserPreset(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(restored, payload, 'localStorage round-trip must be lossless');

  assert.equal(sanitizeUserPreset({ algo: 'nope', name: 'x' }), null);
  assert.equal(sanitizeUserPreset({ algo: 'flow', name: '   ' }), null);
  const fallback = sanitizeUserPreset({ algo: 'flow', name: 'x', renderMode: 'solid' });
  assert.equal(fallback.renderMode, 'wireframe', 'unsupported render mode falls back');
  assert.equal(sanitizeUserPreset({ algo: 'flow', name: 'y'.repeat(80) }).name.length, 40);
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
    'id="studio-modes"',
    'id="studio-palettes"',
    'id="studio-advanced"',
    'id="studio-user-presets"',
    'id="studio-preset-name"',
    'id="studio-image-input"',
    'id="studio-image-controls"',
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

test('stroke widths are normalized to 0.3–2 px at the 1000 px reference', () => {
  // V4.4.3 solid/hybrid faces legitimately use fine 0.35 px edges.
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
          assert.ok(path.width >= 0.3 && path.width <= 2,
            `${algoId}/${preset.id}/${sizeId} stroke ${path.width} outside 0.3–2 px`);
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
  assert.ok(Math.min(...widths) >= 0.3, 'SVG stroke widths must stay above 0.3 px');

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

/* -------------------------------------------------------------------------- */
/* V4.4.4 · export sizes, project files, undo/redo                             */
/* -------------------------------------------------------------------------- */

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function sampleState(overrides = {}) {
  return {
    algo: 'silk',
    title: 'Contour Study',
    seed: 314159,
    size: 'wide',
    paramsByAlgo: { silk: { ...defaultsFor('silk').params, density: 42 } },
    colorsByAlgo: { silk: { bg: '#08090a', ink: '#f5f5f5', accent: '#ccff00' } },
    renderModeByAlgo: { silk: 'hybrid' },
    style: { strokeScale: 1.6, opacity: 0.8, composition: 1.2 },
    image: null,
    ...overrides
  };
}

test('export sizes keep the source aspect and the requested long edge', () => {
  assert.deepEqual(EXPORT_EDGES, [1080, 2048, 3840]);

  assert.deepEqual(exportDimensions(1, 1080), { w: 1080, h: 1080, edge: 1080 });
  assert.deepEqual(exportDimensions(4 / 3, 2048), { w: 2048, h: 1536, edge: 2048 });
  assert.deepEqual(exportDimensions(16 / 9, 3840), { w: 3840, h: 2160, edge: 3840 });
  assert.deepEqual(exportDimensions(2 / 3, 1080), { w: 720, h: 1080, edge: 1080 });
  assert.deepEqual(exportDimensions(9 / 16, 2048), { w: 1152, h: 2048, edge: 2048 });

  // Invalid edges fall back to the smallest supported size; bad aspects square.
  assert.deepEqual(exportDimensions(1, 9999), { w: 1080, h: 1080, edge: 1080 });
  assert.deepEqual(exportDimensions(NaN, 2048), { w: 2048, h: 2048, edge: 2048 });
  assert.deepEqual(exportDimensions(-3, 3840), { w: 3840, h: 3840, edge: 3840 });

  // Every studio size agrees with the canvas arithmetic.
  for (const size of SIZE_OPTIONS) {
    const dims = exportDimensions(size.w / size.h, 3840);
    assert.equal(Math.max(dims.w, dims.h), 3840, size.id + ' must hit the requested edge');
    assert.ok(Math.abs(dims.w / dims.h - size.w / size.h) < 0.01, size.id + ' aspect drifted');
  }
});

test('project files round-trip every creative field and drop unknown keys', () => {
  const image = { name: 'mark.png', fit: 'contain', opacity: 0.6, layer: 'front', width: 1, height: 1, dataUrl: TINY_PNG };
  const state = sampleState({ image });
  const project = projectFromState(state, 1700000000000);

  assert.equal(project.format, 'hj-poster-studio');
  assert.equal(project.version, 1);
  assert.equal(project.savedAt, '2023-11-14T22:13:20.000Z');
  assert.equal(project.title, 'Contour Study');
  assert.equal(project.algo, 'silk');
  assert.equal(project.seed, 314159);
  assert.equal(project.size, 'wide');
  assert.equal(project.params.density, 42);
  assert.deepEqual(project.colors, { bg: '#08090a', ink: '#f5f5f5', accent: '#ccff00' });
  assert.equal(project.renderMode, 'hybrid');
  assert.equal(project.style.strokeScale, 1.6);
  assert.equal(project.image.fit, 'contain');
  assert.equal(project.image.layer, 'front');
  assert.ok(project.image.dataUrl.startsWith('data:image/png'));

  const text = serialiseProject(project);
  const parsed = parseProject(text);
  assert.equal(parsed.ok, true, parsed.ok ? '' : parsed.error);
  assert.deepEqual(parsed.project, project);

  // Unknown keys from a hand-edited file never reach the canonical project.
  const tampered = JSON.parse(text);
  tampered.evil = '<script>alert(1)</script>';
  tampered.params.unknownParam = 12345;
  const cleaned = parseProject(tampered);
  assert.equal(cleaned.ok, true, cleaned.ok ? '' : cleaned.error);
  assert.equal('evil' in cleaned.project, false);
  assert.equal('unknownParam' in cleaned.project.params, false);
  assert.equal(JSON.stringify(cleaned.project).includes('alert(1)'), false);

  // A project with no image stays image:null.
  const bare = parseProject(projectFromState(sampleState(), 0));
  assert.equal(bare.ok, true);
  assert.equal(bare.project.image, null);
});

test('project validation rejects foreign, stale and oversized payloads', () => {
  const good = projectFromState(sampleState(), 0);

  assert.equal(parseProject('not json').ok, false);
  assert.equal(parseProject('[]').ok, false);
  assert.equal(parseProject('null').ok, false);
  assert.equal(parseProject({ ...good, format: 'other' }).ok, false);
  assert.equal(parseProject({ ...good, version: 99 }).ok, false);
  assert.equal(parseProject({ ...good, algo: 'nope' }).ok, false);
  assert.equal(parseProject('x'.repeat(MAX_PROJECT_CHARS + 1)).ok, false);

  const hugeImage = { ...good, image: { name: 'a.png', fit: 'cover', opacity: 1, layer: 'back', width: 10, height: 10, dataUrl: 'data:image/png;base64,' + 'A'.repeat(4_100_000) } };
  assert.equal(parseProject(hugeImage).ok, false);

  // Titles are clamped and blank titles restored.
  const title = parseProject({ ...good, title: 'x'.repeat(200) });
  assert.equal(title.ok, true);
  assert.equal(title.project.title.length, 64);
  assert.equal(parseProject({ ...good, title: '   ' }).project.title, 'Untitled Composition');

  // Invalid size / seed / mode fall back instead of throwing.
  const fallback = parseProject({ ...good, size: 'giant', seed: 'NaN', renderMode: 'xray', style: { strokeScale: 99 } });
  assert.equal(fallback.ok, true);
  assert.equal(fallback.project.size, 'square');
  assert.ok(Number.isFinite(fallback.project.seed));
  assert.equal(fallback.project.renderMode, 'hybrid');
  assert.ok(fallback.project.style.strokeScale <= 3);
});

test('undo/redo is bounded, deduplicated and drops the redo branch', () => {
  const history = createHistory(3);
  assert.equal(history.limit(), 3);
  assert.equal(history.canUndo(), false);
  assert.equal(history.undo(), null);
  assert.equal(history.redo(), null);

  assert.equal(history.push({ n: 1 }), true);
  assert.equal(history.push({ n: 1 }), false, 'identical head must not create a step');
  assert.equal(history.push({ n: 2 }), true);
  assert.equal(history.push({ n: 3 }), true);
  assert.equal(history.size(), 3);
  assert.deepEqual(history.undo(), { n: 2 });
  assert.deepEqual(history.undo(), { n: 1 });
  assert.equal(history.undo(), null);
  assert.deepEqual(history.redo(), { n: 2 });

  // New work after undo truncates the redo tail.
  assert.equal(history.push({ n: 9 }), true);
  assert.equal(history.canRedo(), false);
  assert.deepEqual(history.undo(), { n: 2 });

  // Bounded: the oldest step falls off once the limit is exceeded.
  const small = createHistory(3);
  small.reset({ n: 1 });
  small.push({ n: 2 });
  small.push({ n: 3 });
  small.push({ n: 4 });
  assert.equal(small.size(), 3);
  assert.deepEqual(small.undo(), { n: 3 });
  assert.deepEqual(small.undo(), { n: 2 });
  assert.equal(small.undo(), null);
  small.clear();
  assert.equal(small.size(), 0);
  assert.equal(small.limit(), 3);
});

test('studio V4.4.4 UI wires export sizes, work library and undo', () => {
  const html = readSite('resources.html');
  for (const marker of [
    'id="studio-library"',
    'id="studio-project-input"',
    'id="studio-export-dim"',
    'data-studio-export-edge="1080"',
    'data-studio-export-edge="2048"',
    'data-studio-export-edge="3840"',
    'data-studio-action="undo"',
    'data-studio-action="redo"',
    'data-studio-action="library-save"',
    'data-studio-action="project-export"',
    'data-workspace-mode="spatial"',
    'data-spatial-root',
    'data-spatial-svg'
  ]) {
    assert.ok(html.includes(marker), 'resources.html missing ' + marker);
  }
  assert.match(html, /studio\.css\?v=[\w.]+/);
  assert.match(html, /studio\.js\?v=611/);

  const studioSrc = readFileSync(resolve(HERE, 'studio.js'), 'utf8');
  for (const marker of ['indexedDB', 'from \'./project.js', 'from \'./history.js', 'recordHistory', 'exportDimensions', 'parseProject']) {
    assert.ok(studioSrc.includes(marker), 'studio.js missing ' + marker);
  }

  // The new modules must stay local/pure like the rest of the studio bundle.
  for (const file of ['engine.js', 'render.js', 'project.js', 'history.js', 'studio.js', 'spatial.js']) {
    const src = readFileSync(resolve(HERE, file), 'utf8');
    assert.ok(!/\bfetch\s*\(/.test(src), file + ' must not call fetch');
    assert.ok(!/XMLHttpRequest|WebSocket|EventSource/.test(src), file + ' must not open sockets');
    assert.ok(!/from ['"](?!\.\/)/.test(src), file + ' must only import local modules');
  }
});
