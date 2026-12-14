/**
 * HJ-POSTER STUDIO · V6.1a · spatial diagram model tests
 *
 * Run: cd scripts/studio && node --test spatial.test.mjs
 * Covers the DOM-free model shared by the controller and SVG export: stable
 * ids, validation bounds, geometry, hit-testing, project round-trip, SVG
 * layering/escaping and the protected example asset.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  FLOW_STYLES,
  SPATIAL_LAYERS,
  SPATIAL_LAYER_IDS,
  SPATIAL_PALETTES,
  MAX_SPATIAL_BACKGROUND_CHARS,
  MAX_SPATIAL_CHARS,
  MAX_SPATIAL_FLOWS,
  MAX_SPATIAL_NAME,
  MAX_SPATIAL_ZONES,
  SPATIAL_CANVAS,
  SPATIAL_FORMAT,
  SPATIAL_VERSION,
  ZONE_DEFAULT,
  applySpatialPalette,
  arrowHead,
  backgroundContainRect,
  backgroundKind,
  boundsOf,
  cleanSpatialName,
  createSpatialDoc,
  dashArray,
  distanceToPolyline,
  elementAt,
  fitViewBox,
  flowArrowSize,
  hitTestSpatial,
  isElementLocked,
  isElementVisible,
  isSafeBackgroundDataUrl,
  makeBackground,
  makeAnnotation,
  makeFlow,
  makeZone,
  layerOrderTopDown,
  movePoints,
  nextSpatialId,
  normaliseHex,
  normaliseRectPoints,
  moveElementOrder,
  moveLayerOrder,
  parseSpatialProject,
  pointInPolygon,
  rectPoints,
  removeElement,
  refreshLegend,
  serialiseSpatialProject,
  setPolygonVertex,
  setRectVertex,
  spatialCounts,
  spatialPngSize,
  spatialProjectFromDoc,
  spatialToSVG,
  vertexHit,
  zoomViewBox
} from './spatial.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = resolve(HERE, '..', '..');
const PNG = 'data:image/png;base64,AAAA';
const PNG2 = 'data:image/png;base64,BBBB';
const SVG_DATA = 'data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E';

test('document starts empty with the fixed canvas and format', () => {
  const doc = createSpatialDoc('');
  assert.equal(doc.format, SPATIAL_FORMAT);
  assert.equal(doc.version, SPATIAL_VERSION);
  assert.deepEqual(doc.canvas, { width: 1600, height: 1000 });
  assert.equal(doc.background, null);
  assert.deepEqual(doc.zones, []);
  assert.deepEqual(doc.flows, []);
  assert.equal(doc.name, 'Untitled Spatial Diagram');
  assert.deepEqual(spatialCounts(doc), { zones: 0, flows: 0, background: false });
});

test('nextSpatialId skips used ids across all layers', () => {
  const doc = createSpatialDoc();
  doc.background = makeBackground({ id: 'base-1', dataUrl: PNG, width: 100, height: 100 });
  doc.zones = [makeZone({ id: 'zone-1', shape: 'rect', points: rectPoints(0, 0, 10, 10) })];
  doc.flows = [makeFlow({ id: 'flow-2', points: [[0, 0], [10, 10]] })];
  assert.equal(nextSpatialId('zone', doc), 'zone-2');
  assert.equal(nextSpatialId('flow', doc), 'flow-1');
  assert.equal(nextSpatialId('base', doc), 'base-2');
});

test('name and hex helpers normalise and bound input', () => {
  assert.equal(cleanSpatialName('  Open   Work  ', 'x'), 'Open Work');
  assert.equal(cleanSpatialName('   ', 'fallback'), 'fallback');
  assert.equal(cleanSpatialName('a'.repeat(100), 'x').length, MAX_SPATIAL_NAME);
  assert.equal(normaliseHex('#ABC', '#000000'), '#aabbcc');
  assert.equal(normaliseHex(' #123456 ', '#000000'), '#123456');
  assert.equal(normaliseHex('red', '#000000'), '#000000');
});

test('background data URLs are restricted to embedded raster/SVG images', () => {
  assert.equal(isSafeBackgroundDataUrl(PNG), true);
  assert.equal(isSafeBackgroundDataUrl(SVG_DATA), true);
  assert.equal(isSafeBackgroundDataUrl('https://example.com/plan.png'), false);
  assert.equal(isSafeBackgroundDataUrl('data:image/gif;base64,AAAA'), false);
  assert.equal(isSafeBackgroundDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeBackgroundDataUrl('data:image/png;base64,' + 'a'.repeat(MAX_SPATIAL_BACKGROUND_CHARS)), false);
  assert.equal(backgroundKind(PNG), 'png');
  assert.equal(backgroundKind(SVG_DATA), 'svg');
  assert.equal(backgroundKind('data:image/jpeg;base64,AAAA'), 'jpeg');
  assert.equal(backgroundKind('nope'), null);
});

test('makeBackground validates, clamps and defaults to locked', () => {
  const bg = makeBackground({ dataUrl: PNG, width: 3200, height: 2000, opacity: 9, name: '' });
  assert.ok(bg);
  assert.equal(bg.kind, 'png');
  assert.equal(bg.width, 3200);
  assert.equal(bg.height, 2000);
  assert.equal(bg.opacity, 1);
  assert.equal(bg.locked, true);
  assert.equal(bg.name, 'Base plan');
  assert.equal(makeBackground({ dataUrl: 'http://x/plan.png' }), null);
  assert.equal(makeBackground(null), null);
  const tiny = makeBackground({ dataUrl: PNG, width: -5, height: 1, opacity: 0, locked: false });
  assert.equal(tiny.width, 40);
  assert.equal(tiny.height, 40);
  assert.equal(tiny.opacity, 0.05);
  assert.equal(tiny.locked, false);
});

test('rect zones normalise inverted drags to TL/TR/BR/BL', () => {
  const zone = makeZone({ shape: 'rect', points: [[100, 80], [20, 30]], fill: '#ABC', opacity: 2 });
  assert.equal(zone.shape, 'rect');
  assert.deepEqual(zone.points, [[20, 30], [100, 30], [100, 80], [20, 80]]);
  assert.equal(zone.fill, '#aabbcc');
  assert.equal(zone.opacity, 0.9);
  assert.deepEqual(makeZone({ shape: 'rect', points: [[0, 0], [1, 1]] }).points, [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1]
  ]);
  assert.equal(makeZone({ shape: 'rect', points: [[0, 0], [0, 0]] }), null);
  assert.equal(makeZone(null), null);
});

test('polygon zones require three distinct points and default fill', () => {
  const zone = makeZone({ shape: 'polygon', points: [[0, 0], [40, 0], [20, 30], [20, 30]] });
  assert.equal(zone.shape, 'polygon');
  assert.equal(zone.points.length, 3);
  assert.equal(zone.fill, ZONE_DEFAULT.fill);
  assert.equal(zone.opacity, ZONE_DEFAULT.opacity);
  assert.equal(makeZone({ shape: 'polygon', points: [[0, 0], [10, 10]] }), null);
});

test('flows inherit tier styles, clamp width and keep arrow options', () => {
  const primary = makeFlow({ points: [[0, 0], [10, 10]] });
  assert.equal(primary.tier, 'primary');
  assert.equal(primary.color, FLOW_STYLES.primary.color);
  assert.equal(primary.width, 4);
  assert.equal(primary.dash, 'solid');
  assert.equal(primary.arrowEnd, true);
  assert.equal(primary.arrowStart, false);
  assert.equal(primary.name, '主要动线');

  const secondary = makeFlow({
    points: [[0, 0], [10, 10], [20, 0]],
    tier: 'secondary',
    name: 'Staff route',
    width: 99,
    dash: 'solid',
    arrowStart: true
  });
  assert.equal(secondary.tier, 'secondary');
  assert.equal(secondary.width, 20);
  assert.equal(secondary.dash, 'solid');
  assert.equal(secondary.arrowStart, true);
  assert.equal(secondary.name, 'Staff route');
  assert.equal(makeFlow({ points: [[1, 1]] }), null);
  assert.equal(makeFlow({ points: [[0, 0], [0, 0]] }), null);
});

test('bounds and point moves stay rounded', () => {
  const points = [[10, 20], [30, 5], [25, 40]];
  assert.deepEqual(boundsOf(points), { x: 10, y: 5, width: 20, height: 35 });
  assert.equal(boundsOf([]), null);
  assert.deepEqual(movePoints(points, 2.345, -1.111), [[12.35, 18.89], [32.35, 3.89], [27.35, 38.89]]);
});

test('setRectVertex keeps axis alignment and forbids inversion', () => {
  const points = rectPoints(100, 100, 100, 100);
  assert.deepEqual(setRectVertex(points, 0, [20, 30]), [[20, 30], [200, 30], [200, 200], [20, 200]]);
  assert.deepEqual(setRectVertex(points, 2, [400, 400]), [[100, 100], [400, 100], [400, 400], [100, 400]]);
  const clamped = setRectVertex(points, 0, [500, 500]);
  assert.deepEqual(clamped, [[196, 196], [200, 196], [200, 200], [196, 200]]);
  const negative = setRectVertex(points, 2, [-50, -60]);
  assert.deepEqual(negative, [[100, 100], [104, 100], [104, 104], [100, 104]]);
});

test('setPolygonVertex edits one point and ignores invalid indexes', () => {
  const points = [[0, 0], [100, 0], [50, 80]];
  assert.deepEqual(setPolygonVertex(points, 2, [60.555, 90]), [[0, 0], [100, 0], [60.56, 90]]);
  assert.equal(setPolygonVertex(points, -1, [1, 1]), points);
  assert.equal(setPolygonVertex(points, 3, [1, 1]), points);
});

test('point-in-polygon and polyline distance drive hit testing', () => {
  const triangle = [[0, 0], [100, 0], [50, 100]];
  assert.equal(pointInPolygon([50, 40], triangle), true);
  assert.equal(pointInPolygon([0, 100], triangle), false);
  assert.equal(distanceToPolyline([50, 10], [[0, 0], [100, 0]]), 10);
  assert.equal(distanceToPolyline([50, 10], [[0, 0], [0, 20]]), 50);
});

test('flows win over zones, zones over unlocked background', () => {
  const doc = createSpatialDoc();
  doc.background = makeBackground({ id: 'base-1', dataUrl: PNG, width: 300, height: 300, x: 0, y: 0, locked: false });
  doc.zones = [makeZone({ id: 'zone-1', shape: 'rect', points: rectPoints(50, 50, 100, 100) })];
  doc.flows = [makeFlow({ id: 'flow-1', points: [[50, 100], [150, 100]] })];
  assert.deepEqual(hitTestSpatial(doc, [100, 100], 2), { kind: 'flow', id: 'flow-1' });
  assert.deepEqual(hitTestSpatial(doc, [60, 60], 2), { kind: 'zone', id: 'zone-1' });
  assert.deepEqual(hitTestSpatial(doc, [5, 5], 2), { kind: 'background', id: 'base-1' });
  doc.background.locked = true;
  assert.equal(hitTestSpatial(doc, [5, 5], 2), null);
  assert.equal(hitTestSpatial(doc, [500, 500], 2), null);
});

test('vertexHit returns the nearest handle inside tolerance', () => {
  const points = [[0, 0], [50, 0], [50, 50]];
  assert.equal(vertexHit(points, [49, 1], 4), 1);
  assert.equal(vertexHit(points, [24, 24], 4), -1);
  assert.equal(vertexHit(points, [50, 52], 3), 2);
});

test('arrowheads point away from the previous vertex and clamp size', () => {
  const head = arrowHead([[0, 0], [100, 0]], 20, false);
  assert.deepEqual(head.tip, [100, 0]);
  assert.ok(head.points[1][0] < 100 && head.points[2][0] < 100);
  const start = arrowHead([[0, 0], [100, 0]], 20, true);
  assert.deepEqual(start.tip, [0, 0]);
  assert.ok(start.points[1][0] > 0 && start.points[2][0] > 0);
  assert.equal(arrowHead([[0, 0]], 20, false), null);
  const huge = arrowHead([[0, 0], [100, 0]], 1000, false);
  assert.ok(Math.abs(huge.points[1][0] - (100 - 60 * Math.cos(Math.PI / 7))) < 0.01);
  assert.equal(flowArrowSize({ width: 1 }), 11);
  assert.equal(flowArrowSize({ width: 20 }), 40);
  assert.equal(dashArray({ dash: 'solid', width: 4 }), '');
  assert.equal(dashArray({ dash: 'dashed', width: 4 }), '9.6 6.4');
});

test('backgroundContainRect preserves aspect ratio and centres the plan', () => {
  assert.deepEqual(backgroundContainRect(2000, 1000, { width: 1600, height: 1000 }), {
    x: 0,
    y: 100,
    width: 1600,
    height: 800
  });
  assert.deepEqual(backgroundContainRect(1000, 2000, { width: 1600, height: 1000 }), {
    x: 550,
    y: 0,
    width: 500,
    height: 1000
  });
  const square = backgroundContainRect(500, 500, SPATIAL_CANVAS);
  assert.equal(square.width, square.height);
  assert.equal(square.x, 300);
});

test('fitViewBox maps viewport pixels to drawing units without letterboxing', () => {
  const view = fitViewBox({ width: 1600, height: 1000 }, { width: 1000, height: 500 }, 0.94, 0.12, 8);
  assert.equal(view.scale, 0.47);
  assert.ok(Math.abs(view.w - 1000 / 0.47) < 0.01);
  assert.ok(Math.abs(view.h - 500 / 0.47) < 0.01);
  assert.ok(Math.abs(view.x - (1600 - 1000 / 0.47) / 2) < 0.01);
  assert.ok(Math.abs(view.y - (1000 - 500 / 0.47) / 2) < 0.01);
  assert.equal(view.w / view.h, 2, 'viewBox matches the viewport aspect');
  const square = fitViewBox({ width: 1600, height: 1000 }, { width: 800, height: 800 }, 0.94, 0.12, 8);
  assert.equal(square.scale, 0.47);
  assert.equal(square.w / square.h, 1);
});

test('zoomViewBox keeps the anchor point fixed while changing scale', () => {
  const view = fitViewBox({ width: 1600, height: 1000 }, { width: 1000, height: 625 }, 1);
  const anchor = { x: 420, y: 310 };
  const beforeX = (anchor.x - view.x) / view.w;
  const beforeY = (anchor.y - view.y) / view.h;
  const zoomed = zoomViewBox(view, anchor, 1.6, { width: 1000, height: 625 });
  assert.ok(zoomed);
  assert.equal(zoomed.scale, 1.6);
  assert.ok(Math.abs((anchor.x - zoomed.x) / zoomed.w - beforeX) < 1e-9);
  assert.ok(Math.abs((anchor.y - zoomed.y) / zoomed.h - beforeY) < 1e-9);
  assert.equal(zoomViewBox(null, anchor, 2, { width: 1000, height: 625 }), null);
  assert.equal(zoomViewBox(view, anchor, 0, { width: 1000, height: 625 }), null);
});

test('elementAt and removeElement address each layer by stable id', () => {
  const doc = createSpatialDoc();
  const zone = makeZone({ id: 'zone-1', shape: 'rect', points: rectPoints(0, 0, 10, 10) });
  const flow = makeFlow({ id: 'flow-1', points: [[0, 0], [10, 10]] });
  doc.zones = [zone];
  doc.flows = [flow];
  assert.equal(elementAt(doc, 'zone', 'zone-1'), zone);
  assert.equal(elementAt(doc, 'flow', 'flow-1'), flow);
  assert.equal(elementAt(doc, 'zone', 'missing'), null);
  assert.equal(removeElement(doc, 'zone', 'zone-1'), true);
  assert.equal(removeElement(doc, 'zone', 'zone-1'), false);
  assert.equal(removeElement(doc, 'flow', 'flow-1'), true);
  assert.equal(doc.zones.length, 0);
  assert.equal(doc.flows.length, 0);
});

test('project round-trip preserves document and caps collections', () => {
  const doc = createSpatialDoc('Plan A');
  doc.background = makeBackground({ id: 'base-1', dataUrl: PNG, width: 1600, height: 1000, locked: false });
  doc.zones = [makeZone({ id: 'zone-1', shape: 'polygon', points: [[0, 0], [40, 0], [20, 30]], name: 'Focus' })];
  doc.flows = [
    makeFlow({ id: 'flow-1', points: [[0, 0], [60, 60]], tier: 'secondary', name: 'Staff route' })
  ];
  const project = spatialProjectFromDoc(doc, 1700000000000);
  assert.equal(project.format, SPATIAL_FORMAT);
  assert.equal(project.version, SPATIAL_VERSION);
  assert.equal(project.savedAt, '2023-11-14T22:13:20.000Z');
  const parsed = parseSpatialProject(serialiseSpatialProject(project));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.project.name, 'Plan A');
  assert.equal(parsed.project.background.id, 'base-1');
  assert.equal(parsed.project.background.locked, false);
  assert.equal(parsed.project.zones[0].name, 'Focus');
  assert.equal(parsed.project.flows[0].tier, 'secondary');
  assert.equal(parsed.project.flows[0].name, 'Staff route');

  const many = createSpatialDoc();
  many.zones = Array.from({ length: MAX_SPATIAL_ZONES + 5 }, (_, i) =>
    makeZone({ id: 'zone-' + (i + 1), shape: 'rect', points: rectPoints(i, i, 10, 10) })
  );
  many.flows = Array.from({ length: MAX_SPATIAL_FLOWS + 5 }, (_, i) =>
    makeFlow({ id: 'flow-' + (i + 1), points: [[i, i], [i + 10, i + 10]] })
  );
  const capped = spatialProjectFromDoc(many, 0);
  assert.equal(capped.zones.length, MAX_SPATIAL_ZONES);
  assert.equal(capped.flows.length, MAX_SPATIAL_FLOWS);
});

test('parseSpatialProject rejects foreign, future or unsafe projects', () => {
  assert.equal(parseSpatialProject('{').ok, false);
  assert.equal(parseSpatialProject(null).ok, false);
  assert.equal(parseSpatialProject({ format: 'other', version: 1, canvas: {} }).ok, false);
  assert.equal(parseSpatialProject({ format: SPATIAL_FORMAT, version: SPATIAL_VERSION + 1, canvas: {} }).ok, false);
  assert.equal(parseSpatialProject({ format: SPATIAL_FORMAT, version: 1 }).ok, false);
  assert.equal(
    parseSpatialProject({
      format: SPATIAL_FORMAT,
      version: 1,
      canvas: {},
      background: { dataUrl: 'https://example.com/plan.png' }
    }).ok,
    false
  );
  const huge = 'x'.repeat(MAX_SPATIAL_CHARS + 1);
  assert.equal(parseSpatialProject(huge).ok, false);
});

test('project import keeps ids unique across background, zones and flows', () => {
  const parsed = parseSpatialProject({
    format: SPATIAL_FORMAT,
    version: SPATIAL_VERSION,
    canvas: { width: 1600, height: 1000 },
    background: { id: 'shared-1', dataUrl: PNG, width: 100, height: 100 },
    zones: [{ id: 'shared-1', shape: 'rect', points: [[0, 0], [10, 10]] }],
    flows: [{ id: 'shared-1', points: [[0, 0], [20, 20]] }]
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.project.background.id, 'shared-1');
  assert.notEqual(parsed.project.zones[0].id, 'shared-1');
  assert.notEqual(parsed.project.flows[0].id, 'shared-1');
  assert.notEqual(parsed.project.zones[0].id, parsed.project.flows[0].id);
});

test('SVG export layers background, zones and flows and escapes text', () => {
  const doc = createSpatialDoc('A & B <plan>');
  doc.background = makeBackground({ id: 'base-1', dataUrl: PNG, width: 1600, height: 1000, opacity: 0.5, locked: true });
  doc.zones = [makeZone({ id: 'zone-1', shape: 'rect', points: rectPoints(10, 20, 100, 50), fill: '#5b8ff9' })];
  doc.flows = [makeFlow({ id: 'flow-1', points: [[0, 0], [100, 100]], tier: 'primary' })];
  const svg = spatialToSVG(doc);
  assert.ok(svg.startsWith('<svg xmlns='));
  assert.ok(svg.includes('aria-label="A &amp; B &lt;plan&gt;"'));
  assert.ok(svg.includes('<image '));
  assert.ok(svg.includes('<polygon points="10,20 110,20 110,70 10,70"'));
  assert.ok(svg.includes('<polyline points="0,0 100,100"'));
  assert.equal(svg.match(/<polygon/g).length, 2, 'one zone + one end arrowhead');
  assert.ok(svg.indexOf('<image ') < svg.indexOf('<polygon '));
  assert.ok(svg.indexOf('<polygon ') < svg.indexOf('<polyline '));
  assert.ok(!svg.includes('data-vertex'));
  assert.ok(!svg.includes('<script'));
  assert.throws(() => spatialToSVG(null), /invalid document/);
});

test('SVG export omits arrowheads when disabled and keeps dash arrays', () => {
  const doc = createSpatialDoc();
  doc.flows = [makeFlow({ points: [[0, 0], [50, 0]], tier: 'secondary', arrowEnd: false })];
  const svg = spatialToSVG(doc);
  assert.ok(svg.includes('stroke-dasharray="4.8 3.2"'));
  assert.equal(svg.match(/<polygon/g), null);
});

test('example plan is an original safe SVG with no external resources', () => {
  const file = resolve(SITE, 'assets', 'spatial', 'example-plan.svg');
  assert.ok(existsSync(file), 'example plan missing');
  const source = readFileSync(file, 'utf8');
  assert.ok(source.startsWith('<svg'));
  assert.ok(source.includes('viewBox="0 0 1600 1000"'));
  assert.ok(source.includes('NOT TO SCALE'));
  assert.ok(source.includes('NO REAL-WORLD DIMENSIONS'));
  assert.ok(!/<script/i.test(source));
  assert.ok(!/onload=|onclick=/i.test(source));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/i.test(source), 'no external resources');
  assert.ok(!/xlink:href/i.test(source));
});

test('V6.1b layer order, visibility and locks stay independent', () => {
  const doc = createSpatialDoc();
  assert.deepEqual(doc.layers.order, SPATIAL_LAYER_IDS);
  assert.equal(moveLayerOrder(doc, 'zones', 'up'), true);
  assert.deepEqual(doc.layers.order, ['background', 'flows', 'zones', 'annotations', 'legend']);
  assert.equal(moveLayerOrder(doc, 'zones', 'down'), true);
  assert.equal(moveLayerOrder(doc, 'background', 'down'), false);
  assert.equal(layerOrderTopDown(doc)[0], 'legend');

  doc.layers.locked.zones = true;
  assert.equal(isElementLocked(doc, 'zone', { locked: false }), true);
  assert.equal(isElementLocked(doc, 'flow', { locked: false }), false);
  doc.layers.visible.flows = false;
  assert.equal(isElementVisible(doc, 'flow', { visible: true }), false);
  assert.equal(isElementVisible(doc, 'zone', { visible: true }), true);
});

test('V6.1b layers and annotations are created and ordered per collection', () => {
  const doc = createSpatialDoc();
  doc.zones = [
    makeZone({ id: 'z1', name: 'A', shape: 'rect', points: rectPoints(0, 0, 10, 10) }),
    makeZone({ id: 'z2', name: 'B', shape: 'rect', points: rectPoints(20, 0, 10, 10) })
  ];
  assert.equal(moveElementOrder(doc, 'zone', 'z1', 'up'), true);
  assert.deepEqual(doc.zones.map((z) => z.id), ['z2', 'z1']);
  assert.equal(moveElementOrder(doc, 'zone', 'missing', 'up'), false);

  doc.annotations = [
    makeAnnotation({ id: 'a1', kind: 'text', text: '入口' }, doc),
    makeAnnotation({ id: 'a2', kind: 'leader', text: '主入口', x: 100, y: 100, leader: { x: 160, y: 150 } }, doc)
  ];
  assert.equal(doc.annotations.length, 2);
  assert.equal(doc.annotations[1].kind, 'leader');
  assert.deepEqual(doc.annotations[1].leader, { x: 160, y: 150 });
  assert.equal(makeAnnotation({ text: '   ' }, doc), null);
  assert.equal(makeAnnotation({ text: 'A\u0000B\nC' }, doc).text, 'AB\nC');
  assert.equal(moveElementOrder(doc, 'annotation', 'a1', 'up'), true);
  assert.deepEqual(doc.annotations.map((n) => n.id), ['a2', 'a1']);
});

test('V6.1b legend deduplicates, keeps edited labels across palette changes', () => {
  const doc = createSpatialDoc();
  doc.zones = [
    makeZone({ shape: 'rect', name: 'Focus', points: rectPoints(0, 0, 10, 10), fill: '#5b8ff9' }),
    makeZone({ shape: 'rect', name: 'Focus', points: rectPoints(20, 0, 10, 10), fill: '#61c0bf' })
  ];
  doc.flows = [
    makeFlow({ points: [[0, 0], [10, 10]], tier: 'primary' }),
    makeFlow({ points: [[0, 10], [10, 0]], tier: 'primary' })
  ];
  refreshLegend(doc);
  assert.equal(doc.legend.items.length, 2);
  assert.deepEqual(doc.legend.items.map((item) => item.type), ['zone', 'flow']);
  doc.legend.items[0].label = '学习区';
  doc.legend.items[0].custom = true;
  doc.legend.items[0].hidden = true;

  assert.equal(applySpatialPalette(doc, 'mono'), true);
  const zoneItem = doc.legend.items[0];
  assert.equal(zoneItem.label, '学习区');
  assert.equal(zoneItem.hidden, true);
  assert.equal(zoneItem.color, SPATIAL_PALETTES.mono.zones[0]);
  assert.equal(doc.zones[0].fill, SPATIAL_PALETTES.mono.zones[0]);
  assert.equal(doc.zones[1].fill, SPATIAL_PALETTES.mono.zones[1]);
  assert.equal(doc.flows[0].color, SPATIAL_PALETTES.mono.flows.primary);
});

test('V6.1b project migration fills new fields and export stays self-contained', () => {
  const doc = createSpatialDoc();
  doc.zones = [makeZone({ id: 'z1', shape: 'rect', points: rectPoints(0, 0, 10, 10), name: 'A' })];
  doc.annotations = [makeAnnotation({ id: 'n1', kind: 'text', text: 'A < B & C', x: 20, y: 30 }, doc)];
  const legacy = spatialProjectFromDoc(doc);
  legacy.version = 1;
  delete legacy.layers;
  delete legacy.annotations;
  delete legacy.legend;
  delete legacy.palette;
  delete legacy.exportBackground;
  const parsed = parseSpatialProject(JSON.stringify(legacy));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.project.version, SPATIAL_VERSION);
  assert.deepEqual(parsed.project.annotations, []);
  assert.equal(parsed.project.layers.order.length, SPATIAL_LAYER_IDS.length);
  assert.equal(parsed.project.legend.items.length, 1);
  assert.equal(parsed.project.exportBackground, 'white');

  parsed.project.annotations = [makeAnnotation({ id: 'n1', kind: 'text', text: 'A < B & C', x: 20, y: 30 }, parsed.project)];
  const svg = spatialToSVG(parsed.project, { background: 'transparent' });
  assert.ok(svg.includes('data-legend="1"'));
  assert.ok(svg.includes('A &lt; B &amp; C'));
  assert.ok(!svg.includes('<rect width="1600" height="1000" fill="#ffffff"/>'));
  assert.equal(svg.match(/<script/g), null);
});

test('V6.1b hidden layers are excluded from SVG and PNG dimensions keep 4K aspect', () => {
  const doc = createSpatialDoc();
  doc.zones = [makeZone({ id: 'z1', shape: 'rect', points: rectPoints(0, 0, 10, 10) })];
  doc.annotations = [makeAnnotation({ id: 'n1', kind: 'text', text: '标注' }, doc)];
  const full = spatialToSVG(doc);
  assert.ok(full.includes('<polygon '));
  assert.ok(full.includes('data-annotation="text"'));
  doc.layers.visible.zones = false;
  doc.layers.visible.annotations = false;
  const hidden = spatialToSVG(doc);
  assert.equal(hidden.match(/<polygon /g), null);
  assert.ok(!hidden.includes('data-annotation='));
  assert.deepEqual(
    { width: spatialPngSize({ width: 1600, height: 1000 }, 3840).width, height: spatialPngSize({ width: 1600, height: 1000 }, 3840).height },
    { width: 3840, height: 2400 }
  );
  assert.deepEqual(
    { width: spatialPngSize({ width: 1000, height: 1600 }, 3840).width, height: spatialPngSize({ width: 1000, height: 1600 }, 3840).height },
    { width: 2400, height: 3840 }
  );
});
