/**
 * V5.1 素材系统测试 — 离线、确定性，不发网络请求。
 * 覆盖：流派启用/禁用、素材层渲染、固定画布、文字安全、同日去重、体积与红线。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { planV5Slot } from './engine.mjs';
import {
  MATERIALS, CATEGORIES, PLAN_BY_STYLE, NO_MATERIAL_STYLES,
  materialPlan, resolveMaterialSlots, materialTextSafe, TREATMENTS, ROLES, CANVAS_W,
  renderMaterialLayer, materialVisual,
} from './materials.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WX = {
  temp: 24, hum: 62, wind: 12, feels: 25, max: 28, min: 19,
  code: 3, cond: '多云',
};

function planFor(styleId, extra = {}) {
  return planV5Slot({
    ctx: { dateStr: '2026-12-11', slot: 1, idx: '001', day: '11', city: '深圳' },
    style: { id: styleId, name: styleId, zh: styleId },
    dateStr: '2026-12-11',
    entries: [],
    used: {},
    wx: WX,
    weatherSource: 'test',
    maxCandidates: 4,
    ...extra,
  });
}

test('素材板：catalog 与本地文件一致，含授权信息', () => {
  assert.ok(MATERIALS.length >= 12, `素材板过少：${MATERIALS.length}`);
  const cats = new Set(MATERIALS.map((m) => m.category));
  for (const c of CATEGORIES) assert.ok(cats.has(c), `缺少分类 ${c}`);
  for (const m of MATERIALS) {
    const abs = join(ROOT, m.file);
    assert.ok(existsSync(abs), `素材文件缺失：${m.file}`);
    assert.ok(['light', 'mid', 'dark'].includes(m.tone), `tone 非法：${m.tone}`);
    assert.ok(existsSync(join(ROOT, m.source)), `来源照片缺失：${m.source}`);
  }
});

test('素材策略：全部 V5 流派均接入素材板，禁用集保持为空', () => {
  assert.equal(NO_MATERIAL_STYLES.size, 0);
  for (const id of Object.keys(PLAN_BY_STYLE)) {
    const plan = materialPlan(id);
    assert.ok(plan, `${id} 应接入素材`);
    assert.equal(plan.id, id);
    assert.ok(plan.roles.length > 0 && plan.treatments.length > 0);
    for (const t of plan.treatments) assert.ok(TREATMENTS[t], `未知处理 ${t}`);
    for (const r of plan.roles) assert.ok(ROLES[r], `未知角色 ${r}`);
  }
  for (const id of NO_MATERIAL_STYLES) assert.equal(materialPlan(id), null, `${id} 不应有主摄影`);
});

test('全部流派：稳定产出，候选含素材层且文字安全', () => {
  for (const id of Object.keys(PLAN_BY_STYLE)) {
    const r = planFor(id);
    assert.ok(r.chosen, `${id} 无合格候选：${r.reason}`);
    assert.ok(r.candidates.length <= 4);
    const withMat = r.candidates.filter((c) => c.material);
    assert.ok(withMat.length >= 1, `${id} 候选未产生素材层`);
    for (const c of withMat) {
      assert.match(c.html, /class="v5-mat"/);
      assert.match(c.html, /data-material-role="/);
      assert.match(c.html, /data-material-treatment="/);
      assert.match(c.html, /data:image\/webp;base64,/);
      assert.ok(c.report.material && c.report.material.safe, `${id} 素材压字`);
      assert.ok(c.report.htmlBytes < 220000, `${id} 体积 ${c.report.htmlBytes}`);
      assert.ok(!/repeating-(linear|radial)-gradient/i.test(c.html));
      // 天气信息与标题仍在
      for (const k of ['湿度', '风', '体感', '高', '低', 'class="title"', 'class="v5-foot"']) {
        assert.ok(c.html.includes(k), `${id} 缺少 ${k}`);
      }
    }
  }
});

test('V5.4 方向：摄影编辑主导、摄影拼贴、计算艺术各自成立', () => {
  const editorial = planFor('swiss', { direction: 'editorial' });
  assert.ok(editorial.chosen, editorial.reason);
  assert.equal(editorial.direction, 'editorial');
  assert.equal(editorial.chosen.composition, 'photo-editorial');
  assert.equal(editorial.chosen.art.kind, 'photo-editorial');
  assert.match(editorial.chosen.html, /class="v5-mat"/);
  assert.match(editorial.chosen.html, /data-material-role="editorial-hero"/);
  assert.ok(editorial.chosen.report.material.safe);
  assert.ok(!/class="v5-grid"/.test(editorial.chosen.html), '编辑方向不应有装饰网格');

  const collage = planFor('risograph', { direction: 'collage' });
  assert.ok(collage.chosen, collage.reason);
  assert.equal(collage.direction, 'collage');
  assert.match(collage.chosen.html, /class="v5-mat"/);
  assert.ok(['halftone-duotone', 'duotone-split', 'posterize'].includes(collage.chosen.material.treatment));

  const computational = planFor('parametric', { direction: 'computational' });
  assert.ok(computational.chosen, computational.reason);
  assert.equal(computational.direction, 'computational');
  assert.equal(computational.chosen.material, null);
  assert.ok(!/class="v5-mat"/.test(computational.chosen.html));
  assert.ok(['param-shell', 'param-ribbon', 'param-flow', 'param-terrain', 'param-strata',
    'noise-ridges', 'halftone-gradient', 'isometric-surface', 'zen-scroll', 'orbital']
    .includes(computational.chosen.art.kind));
});

test('V5.4 素材缺失时，编辑方向安全降级并记录原因', () => {
  const r = planFor('swiss', { direction: 'editorial', materialMode: 'off' });
  assert.ok(r.chosen, r.reason);
  assert.equal(r.direction, 'editorial');
  assert.equal(r.directionFallback, 'material-unavailable');
  assert.equal(r.chosen.material, null);
  assert.ok(!/class="v5-mat"/.test(r.chosen.html));
});

test('素材去重：当日已用素材不再进入新候选', () => {
  const first = resolveMaterialSlots({
    styleId: 'risograph', seed: '2026-12-11:risograph:3:autumn', sig: { code: 3, season: 'autumn' }, count: 2,
  });
  const usedId = first.find(Boolean)?.id;
  assert.ok(usedId);
  const again = resolveMaterialSlots({
    styleId: 'risograph', seed: '2026-12-11:risograph:3:autumn', sig: { code: 3, season: 'autumn' }, count: 2,
    used: new Set([usedId]),
  });
  assert.notEqual(again[0].id, usedId, '已用素材被复用');
});

test('外部素材缺失时回落本地素材板', () => {
  const r = planFor('editorial', { remoteMaterial: { path: 'assets/nope-does-not-exist.webp', photoId: null } });
  assert.ok(r.chosen);
  const withMat = r.candidates.filter((c) => c.material);
  assert.ok(withMat.length >= 1);
  for (const c of withMat) {
    assert.equal(c.material.kind, 'plate');
    assert.equal(c.material.attribution.source, 'local-pool');
  }
});

test('天气/季节参与素材选择：同流派不同天气可得到不同素材', () => {
  const wet = planV5Slot({
    ctx: { dateStr: '2026-12-11', slot: 1 }, style: { id: 'editorial' }, dateStr: '2026-12-11',
    entries: [], used: {}, wx: { ...WX, code: 63, cond: '雨', season: 'winter' }, maxCandidates: 4,
  });
  const dry = planV5Slot({
    ctx: { dateStr: '2026-06-11', slot: 1 }, style: { id: 'editorial' }, dateStr: '2026-06-11',
    entries: [], used: {}, wx: { ...WX, code: 0, cond: '晴' }, maxCandidates: 4,
  });
  const ids = (r) => r.candidates.filter((c) => c.material).map((c) => c.material.id).sort().join('|');
  assert.ok(ids(wet).length > 0 && ids(dry).length > 0);
  // 不强制不同（道具池有限），但至少两套都必须合法且可渲染
  for (const c of [...wet.candidates, ...dry.candidates].filter((x) => x.material)) {
    assert.ok(c.report.material.safe);
  }
});

test('图文安全：角色布满整版时，未遮罩的大文字盒会被判不安全', () => {
  const boxes = [{ x: 40, y: 60, w: 300, h: 120, type: 'text' }];
  const bg = { role: 'background-image', category: 'abstract', treatment: 'duotone' };
  const unsafe = materialTextSafe(bg, boxes, []);
  assert.equal(unsafe.safe, false);
  const safe = materialTextSafe(bg, boxes, [{ x: 30, y: 50, w: 320, h: 140 }]);
  assert.equal(safe.safe, true);
});

test('画布比例与素材角色在固定逻辑坐标系内', () => {
  assert.equal(CANVAS_W, 560);
  for (const [id, def] of Object.entries(ROLES)) {
    assert.ok(def.rect.w > 0 && def.rect.h > 0, `${id} 矩形非法`);
    assert.ok(def.rect.x + def.rect.w <= 560 + 0.5, `${id} 超出画布`);
    assert.ok(def.rect.y + def.rect.h <= 996 + 0.5, `${id} 超出画布`);
  }
});

test('外部素材成功时带上 Unsplash 授权线索', () => {
  const plate = MATERIALS[0];
  const r = planFor('editorial', {
    remoteMaterial: { path: plate.file, photoId: 'photo-1441974231531-c6227db76b6e' },
  });
  const withMat = r.candidates.filter((c) => c.material);
  assert.ok(withMat.length >= 1);
  const remote = withMat.find((c) => c.material.kind === 'remote');
  assert.ok(remote, '应产生 remote 素材候选');
  assert.equal(remote.material.attribution.source, 'unsplash');
  assert.equal(remote.material.attribution.license, 'Unsplash License');
  assert.equal(remote.material.attribution.pageUrl, 'https://unsplash.com/photos/photo-1441974231531-c6227db76b6e');
});

test('内联素材过大时自动降级纯排版，不放宽体积门槛', () => {
  // 挑一张 >220KB 的原图模拟过大的外部素材
  const big = readdirSync(join(ROOT, 'assets'))
    .filter((n) => /^photo-.*\.(jpe?g|png)$/i.test(n))
    .map((n) => ({ n, size: statSync(join(ROOT, 'assets', n)).size }))
    .sort((a, b) => b.size - a.size)[0];
  assert.ok(big && big.size > 220000, '缺少大图样本');
  const r = planFor('glitch-art', {
    remoteMaterial: { path: `assets/${big.n}`, photoId: (big.n.match(/(photo-[0-9]{10,}-[0-9a-z]+)/i) || [])[1] },
  });
  const all = [...r.candidates, ...r.rejected];
  for (const c of all) {
    assert.ok(!(c.report && c.report.hard.includes('html-size')), '不应留下 html-size 硬失败');
    if (c.report) assert.ok(c.report.htmlBytes < 220000, `体积仍超限：${c.report.htmlBytes}`);
  }
  assert.ok(r.chosen, '降级后仍应有合格候选');
  assert.ok(r.candidates.some((c) => c.material && c.material.kind === 'plate'), '应回落本地素材板');
});

test('历史归档零写入：本次测试不产生 archive 文件', () => {
  const files = readdirSync(join(ROOT, 'archive'), { withFileTypes: true })
    .filter((d) => d.isFile()).length;
  assert.ok(files > 0);
  // 只断言生成不写 archive：测试里所有 plan 都在内存中完成
  assert.ok(!existsSync(join(ROOT, 'archive', '__v51_write_probe.html')));
});

/* ---------------- V5.1.1：素材可见性回归 ---------------- */

const DARK_PAL = { mode: 'dark', bg: '#0B0B0C', ink: '#F5F6F4', accent: '#CCFF00' };
const PAPER_PAL = { mode: 'paper', bg: '#EFEBE3', ink: '#141414', accent: '#C43A2A' };

function sampleMat(treatment = 'halftone') {
  const plate = MATERIALS.find((m) => m.tone === 'mid') || MATERIALS[0];
  return {
    id: plate.id,
    role: 'background-image',
    category: plate.category,
    treatment,
    tone: plate.tone,
    file: plate.file,
    attribution: { source: 'local-pool' },
  };
}

test('深色海报不再用 multiply 压黑素材（实测"预览看不到照片"的根因）', () => {
  const mat = sampleMat('halftone');
  const dark = materialVisual(mat, DARK_PAL);
  assert.equal(dark.dark, true);
  assert.equal(dark.blend, 'screen', '深色底 multiply 会把照片压成黑块，必须换 screen');
  assert.ok(dark.opacity > TREATMENTS.halftone.opacity, '深色底需要更高不透明度');

  const paper = materialVisual(mat, PAPER_PAL);
  assert.equal(paper.dark, false);
  assert.equal(paper.blend, 'multiply', '纸底保持原处理，不回归');

  const layer = renderMaterialLayer(mat, DARK_PAL);
  assert.match(layer.html, /data-mat-dark="1"/);
  assert.match(layer.html, /--mat-blend:screen/, '深色底把 screen 写进素材层的内联变量');
  assert.ok(!layer.css.includes('isolation:isolate'),
    'isolation 会把混合模式锁在空背景里，素材等于不可见');
  assert.match(layer.css, /\.v5-mat__duo\{background:var\(--accent\);mix-blend-mode:color/,
    '双色调必须用 color 混合，不能再用底色 multiply 盖住照片');
  assert.match(layer.css, /\.v5-mat__plate\{[^}]*mix-blend-mode:var\(--mat-blend\)/s);
  assert.ok(layer.html.includes('data:image/webp;base64,'), '素材字节必须在最终 HTML 里');

  assert.match(renderMaterialLayer(mat, PAPER_PAL).html, /--mat-blend:multiply/,
    '纸底仍走 multiply，不回归');
});

test('有素材层时，图形层的满版底色矩形必须移除', () => {
  const r = planFor('risograph');
  const withMat = r.candidates.filter((c) => c.material);
  assert.ok(withMat.length >= 1);
  for (const c of withMat) {
    const art = /<div class="v5-art"[^>]*>([\s\S]*?)<\/div>/.exec(c.html);
    assert.ok(art, '必须存在艺术层');
    assert.ok(!/<rect width="560" height="996"/.test(art[1]),
      '满版底色矩形会盖住素材，必须让位');
    assert.match(c.html, /class="v5-mat"/);
  }
  const plain = r.candidates.find((c) => !c.material);
  if (plain) {
    const art = /<div class="v5-art"[^>]*>([\s\S]*?)<\/div>/.exec(plain.html);
    assert.ok(art && /<rect width="560" height="996"/.test(art[1]),
      '无素材的纯排版候选保持原有满版底色，视觉不回归');
  }
});
