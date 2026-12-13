/**
 * V5.4 摄影融合 — 离线确定性测试。
 * 覆盖：三方向差异、确定性、素材授权字段、缺图降级、跨日去重、
 *       标题安全区、天气驱动差异、体积上限。
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { planV5Slot, SLOT_DIRECTIONS } from './engine.mjs';
import { resolveMaterialSlots } from './materials.mjs';

const STYLES = { editorial: 'swiss', collage: 'risograph', computational: 'parametric' };

function plan({ direction, style = STYLES[direction], date = '2026-12-13', slot = 1, wx = wxSunny, materialMode, used = {} }) {
  return planV5Slot({
    ctx: { dateStr: date, slot, idx: '001', day: date.slice(-2), city: '长沙', style: { id: style } },
    style: { id: style, name: style, zh: style },
    dateStr: date,
    entries: [],
    used,
    wx,
    weatherSource: 'offline-fixture',
    maxCandidates: 4,
    direction,
    materialMode,
  });
}

const wxSunny = { temp: 24, feels: 26, hum: 62, wind: 12, max: 28, min: 19, code: 0, cond: '晴' };
const wxCoded = { ...wxSunny, code: 3, cond: '阴' };
const wxRain = { ...wxSunny, temp: 19, feels: 18, hum: 88, wind: 18, max: 21, min: 16, code: 63, cond: '雨' };

test('三个方向同日产出不同构图，且方向元数据一致', () => {
  const seen = new Set();
  for (const direction of Object.keys(SLOT_DIRECTIONS)) {
    const r = plan({ direction });
    assert.ok(r.chosen, `${direction}: ${r.reason}`);
    assert.equal(r.direction, direction);
    seen.add(`${r.chosen.composition}|${r.chosen.art.kind}`);
    assert.ok(r.candidates.length >= 1 && r.candidates.length <= 4);
  }
  assert.equal(seen.size, 3, '三个方向不得复用同一构图');
  assert.ok(seen.has('photo-editorial|photo-editorial'));
  assert.ok(seen.has('graphic-sculpture|zen-scroll'));
  assert.ok([...seen].some((k) => k.includes('photo-collage')));
});

test('同输入确定性：两次生成逐字节一致', () => {
  for (const direction of Object.keys(SLOT_DIRECTIONS)) {
    const a = plan({ direction });
    const b = plan({ direction });
    assert.equal(a.chosen.html, b.chosen.html, `${direction} 非确定性`);
    assert.equal(a.chosen.score.total, b.chosen.score.total);
  }
});

test('素材授权字段完整：来源 / 许可 / 素材 ID / 作者位', () => {
  const r = plan({ direction: 'editorial' });
  const mat = r.chosen.material;
  assert.ok(mat, '编辑方向必须使用摄影素材');
  assert.equal(mat.role, 'editorial-hero');
  assert.ok(mat.id && mat.file);
  assert.equal(mat.attribution.source, 'local-pool');
  assert.match(mat.attribution.license, /Unsplash License/);
  assert.ok('author' in mat.attribution && 'authorNote' in mat.attribution);
  assert.ok(mat.attribution.photoId, '应记录 Unsplash photo id');
  assert.match(r.chosen.html, /data-material-role="editorial-hero"/);
});

test('天气驱动：晴 / 阴 / 雨得到不同画面与不同素材决策', () => {
  const builds = [wxSunny, wxCoded, wxRain].map((wx) => plan({ direction: 'editorial', wx }));
  for (const r of builds) assert.ok(r.chosen, r.reason);
  const htmls = new Set(builds.map((r) => r.chosen.html));
  assert.equal(htmls.size, 3, '三种天气应产生三套不同画面');
  for (const r of builds) assert.match(r.chosen.html, /data-score="\d/);
});

test('缺图降级：素材关闭或目录不可用时不抛错、仍可发布', () => {
  for (const direction of ['editorial', 'collage']) {
    const r = plan({ direction, materialMode: 'off' });
    assert.ok(r.chosen, `${direction} 降级失败：${r.reason}`);
    assert.equal(r.direction, direction);
    assert.equal(r.directionFallback, 'material-unavailable');
    assert.ok(!/class="v5-mat"/.test(r.chosen.html));
    assert.match(r.chosen.html, /class="title"/);
  }
});

test('跨日去重：已用素材在同日候选里被排除', () => {
  const styleId = 'risograph';
  const first = resolveMaterialSlots({
    styleId, seed: '2026-12-13:risograph:1:autumn', sig: { code: 0, season: 'winter' }, count: 2, direction: 'collage',
  });
  const usedId = first.find(Boolean).id;
  const again = resolveMaterialSlots({
    styleId, seed: '2026-12-13:risograph:1:autumn', sig: { code: 0, season: 'winter' }, count: 2,
    direction: 'collage', used: new Set([usedId]),
  });
  assert.notEqual(again[0].id, usedId);
  const a = plan({ direction: 'collage', used: { materials: new Set([usedId]) } });
  assert.ok(a.chosen);
  if (a.chosen.material && a.chosen.material.role === 'collage-cutout') assert.notEqual(a.chosen.material.id, usedId);
});

test('标题安全与体积：编辑方向标题在安全区内，单文件 < 220KB', () => {
  const r = plan({ direction: 'editorial' });
  const c = r.chosen;
  assert.equal(c.report.textBoundary, true);
  assert.ok(c.typography.size >= 100, `标题过小 ${c.typography.size}px`);
  assert.ok(!c.report.hard.includes('unsafe-boundary'));
  assert.ok(!c.report.hard.includes('text-overlap'));
  assert.ok(c.report.htmlBytes < 220000, `${c.report.htmlBytes}B`);
  assert.ok(Buffer.byteLength(c.html, 'utf8') < 220000);
});
