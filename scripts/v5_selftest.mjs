#!/usr/bin/env node
/**
 * V5 结构自测：离线、有限次数、不写 archive/products/manifest/environment/index。
 *
 *   node scripts/v5_selftest.mjs
 *
 * 只验证可判定的结构事实：确定性、同日/跨日去重、资源路径、历史文件哈希、
 * 规则约束、manifest / index 兼容标记、排他写入源码约束。
 * 这不是视觉验收；静态评分不等于实机视觉质检。
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { V5_VERSION, buildArt, measureTitleLine, planV5Slot, weatherSignature } from './v5/engine.mjs';
import { signatureFromEntry, similarity, SIGNATURE_THRESHOLDS } from './v5/signature.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARCDIR = join(ROOT, 'archive');
const PREVIEW = join(ROOT, 'preview');
const DATE = '2026-12-10';
const FIXTURE = {
  temp: 6.4, feels: 5.1, hum: 78, wind: 9,
  max: 8.2, min: 4.1, code: 3, cond: '阴',
};
const STYLE_IDS = ['swiss', 'constructivism', 'oriental-min'];
const failures = [];
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failures.push({ name, message: String((err && err.message) || err) });
    console.error(`[FAIL] ${name}: ${(err && err.message) || err}`);
  }
}

function ctxFor(slot, styleId, dateStr = DATE) {
  const idx = String(slot).padStart(3, '0');
  return {
    dateStr,
    date: dateStr.replace(/-/g, '.'),
    day: dateStr.slice(-2),
    idx,
    foot: `NO.TEST-${idx} · THU · DECEMBER`,
    sponsor: 'https://afdian.com/a/HJ-9',
    style: { id: styleId },
    layout: 'editorial',
    motif: 'dots',
    slot,
    season: 'winter',
    term: '大雪 T+3',
    node: '大雪 · T+3',
    festival: null,
    photo: null,
  };
}

function planOne({ dateStr = DATE, styleId = 'swiss', slot = 1, used = {}, entries = [] } = {}) {
  return planV5Slot({
    ctx: ctxFor(slot, styleId, dateStr),
    style: { id: styleId },
    dateStr,
    entries,
    used,
    wx: FIXTURE,
    weatherSource: 'offline-fixture',
    count: 4,
    maxCandidates: 4,
  });
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function snapshotArchive() {
  const out = {};
  for (const f of readdirSync(ARCDIR).sort()) {
    if (!/\.(html|json)$/i.test(f)) continue;
    out[f] = sha256File(join(ARCDIR, f));
  }
  return out;
}

function localResources(html) {
  return [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((u) => !/^(https?:|data:|#)/i.test(u));
}

/* 1. 引擎版本与预期 */
test('engine version is 5.3.0', () => {
  assert.equal(V5_VERSION, '5.3.0');
});

/* 2. 同参数两次生成完全一致（无随机数冒充审美） */
test('same seed is deterministic', () => {
  const a = planOne();
  const b = planOne();
  assert.ok(a.chosen && b.chosen, 'must produce a qualified candidate');
  assert.equal(a.chosen.html, b.chosen.html);
  assert.deepEqual(a.chosen.score, b.chosen.score);
  assert.equal(a.chosen.design.generator, V5_VERSION);
});

/* 3. 同日三张：构图 / 艺术类型 / 版式互异，且都合格 */
test('three same-day posters are structurally distinct', () => {
  const used = { compositions: new Set(), arts: new Set(), palettes: new Set() };
  const choices = [];
  for (let i = 0; i < STYLE_IDS.length; i++) {
    const p = planOne({ styleId: STYLE_IDS[i], slot: i + 1, used });
    assert.ok(p.chosen, `slot ${i + 1} no qualified candidate: ${p.reason}`);
    choices.push(p.chosen);
    used.compositions.add(p.chosen.composition);
    used.arts.add(p.chosen.art.kind);
    used.palettes.add(p.chosen.palette.id);
  }
  assert.equal(new Set(choices.map((c) => c.composition)).size, 3);
  assert.equal(new Set(choices.map((c) => c.art.kind)).size, 3);
  assert.equal(new Set(choices.map((c) => c.typography.size)).size >= 1, true);
});

/* 4. 跨日历史：不把昨天的构图 + 艺术组合原样搬来 */
test('cross-day history avoids yesterday combination', () => {
  const d1 = planOne({ dateStr: '2026-12-10', styleId: 'swiss' });
  assert.ok(d1.chosen);
  const entries = [{
    date: '2026-12-10',
    style: 'swiss',
    layout: d1.chosen.composition,
    motif: d1.chosen.art.kind,
    palette: d1.chosen.palette.id,
  }];
  const d2 = planOne({ dateStr: '2026-12-11', styleId: 'swiss', entries });
  assert.ok(d2.chosen, `next day no qualified candidate: ${d2.reason}`);
  const sameCombo = d2.chosen.composition === d1.chosen.composition
    && d2.chosen.art.kind === d1.chosen.art.kind;
  assert.equal(sameCombo, false, 'must not repeat yesterday composition + art');
});

/* 5. 硬约束：字号、note、重叠、溢出、accents、文字测量 */
test('hard structural constraints hold', () => {
  const choices = STYLE_IDS.map((id, i) => {
    const p = planOne({ styleId: id, slot: i + 1 });
    assert.ok(p.chosen);
    return p.chosen;
  });
  for (const c of choices) {
    assert.ok(c.typography.size >= 80 && c.typography.size <= 200, 'title px 80..200');
    assert.ok(c.typography.fits, 'title must fit its box');
    assert.equal(c.built.textOverlap, false, 'no text box overlap');
    assert.equal(c.built.overflowEstimate, 0, 'no estimated note overflow');
    assert.ok(c.built.accentArea <= 0.12 + 1e-9, 'accent area <= 0.12');
    assert.ok(c.score.completeness >= 99, 'completeness score');
    assert.ok(c.html.includes('data-note-px="11"'), 'note 11px marker');
    assert.ok(c.html.includes('data-engine="5.3.0"'), 'engine marker');
    assert.ok(c.html.includes('data-composition='), 'composition marker');
    for (const line of c.typography.lines) {
      assert.ok(
        measureTitleLine(line, c.typography.size, c.typography.family, c.typography.tracking, c.typography.bias) <= c.typography.boxW + 1,
        `title line overflows: ${line}`,
      );
    }
  }
});

/* 6. 自包含资源：不出现本地相对资源路径 / 外链脚本 / 无意义重复斜纹 */
test('poster is self-contained and pattern-clean', () => {
  for (const styleId of STYLE_IDS) {
    const p = planOne({ styleId });
    assert.ok(p.chosen);
    const html = p.chosen.html;
    assert.deepEqual(localResources(html), [], `${styleId} has local resource path`);
    assert.equal(/<script\s+src=/i.test(html), false, 'no external script');
    assert.equal(/repeating-linear-gradient/i.test(html), false, 'no cheap repeating stripes');
    assert.equal(/url\(["']?\.\.?\//i.test(html), false, 'no relative CSS asset');
  }
});

/* 7. 归档只读：完整规划前后 archive/*.html|json 哈希不变 */
test('archive files are not modified by planning', () => {
  const before = snapshotArchive();
  for (const styleId of STYLE_IDS) {
    const p = planOne({ styleId });
    assert.ok(p.chosen);
  }
  const after = snapshotArchive();
  assert.deepEqual(after, before);
  assert.ok(Object.keys(before).length > 0, 'archive sample must exist');
});

/* 8. 历史预览：3 张固定种子预览存在，且只来自 preview/ */
test('offline preview contains exactly three HTML files', () => {
  assert.ok(existsSync(PREVIEW), 'preview dir missing');
  const files = readdirSync(PREVIEW).filter((f) => /^v502_20261210-\d\.html$/.test(f)).sort();
  assert.deepEqual(files, [
    'v502_20261210-1.html',
    'v502_20261210-2.html',
    'v502_20261210-3.html',
  ]);
  for (const f of files) {
    const html = readFileSync(join(PREVIEW, f), 'utf8');
    assert.ok(/data-engine="5\.[0-9.]+"/.test(html));
    assert.equal(/archive\//.test(html), false, `${f} must not reference archive`);
  }
  const summary = JSON.parse(readFileSync(join(PREVIEW, 'v502_20261210-summary.json'), 'utf8'));
  assert.equal(summary.source, 'offline-fixture');
  assert.equal(summary.slots.length, 3);
  assert.ok(summary.slots.every((s) => s.ok === true));
});

/* 9. manifest / index V4.1 动态区域兼容 */
test('manifest and index keep V4.1-compatible dynamic regions', () => {
  const manifest = JSON.parse(readFileSync(join(ARCDIR, 'manifest.json'), 'utf8'));
  assert.ok(Array.isArray(manifest.entries));
  assert.ok(manifest.entries.length > 0);
  for (const e of manifest.entries.slice(0, 5)) {
    assert.ok(e.file && e.date && e.module, 'legacy manifest fields present');
  }
  const index = readFileSync(join(ROOT, 'index.html'), 'utf8');
  for (const marker of [
    '<!-- ARCHIVE_CARDS -->', '<!-- /ARCHIVE_CARDS -->',
    '<!-- STATS -->', '<!-- /STATS -->',
    '<!-- COLOR_WHEEL -->', '<!-- /COLOR_WHEEL -->',
  ]) assert.ok(index.includes(marker), `index missing ${marker}`);
  const gen = readFileSync(join(ROOT, 'scripts', 'generate_daily.mjs'), 'utf8');
  const block = gen.slice(gen.indexOf('function rebuildIndex'), gen.indexOf('function seasonOfMonth'));
  for (const marker of ['ARCHIVE_CARDS', 'STATS', 'COLOR_WHEEL']) {
    assert.ok(block.includes(marker), `rebuildIndex missing ${marker}`);
  }
  assert.ok(block.includes('writeFileSync(idxPath'));
});

/* 10. 排他创建与 V5 接线源码约束 */
test('generator wires V5 and uses exclusive archive writes', () => {
  const gen = readFileSync(join(ROOT, 'scripts', 'generate_daily.mjs'), 'utf8');
  assert.ok(gen.includes('planV5Slot'));
  assert.ok(gen.includes('engine: V5_VERSION'));
  assert.ok(gen.includes('design: chosen.design'));
  assert.ok((gen.match(/flag: 'wx'/g) || []).length >= 2, 'archive + products exclusive create');
  const engine = readFileSync(join(ROOT, 'scripts', 'v5', 'engine.mjs'), 'utf8');
  assert.ok(!/Math\.random/.test(engine), 'no random in V5 scoring/art engine');
});

/* 11. preview/ 必须被 git 忽略 */
test('preview directory is gitignored', () => {
  const gi = readFileSync(join(ROOT, '.gitignore'), 'utf8');
  assert.ok(/^preview\/?$/m.test(gi), '.gitignore must contain preview/');
});

/* 12. 不新增无头浏览器依赖（站点可以没有 package.json） */
test('no headless browser dependency added', () => {
  const pkgPath = join(ROOT, 'package.json');
  if (!existsSync(pkgPath)) return;
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const deps = JSON.stringify({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
  assert.equal(/playwright|puppeteer/i.test(deps), false);
});

/* 13. 标题只在词边界换行，单词内部不切开 */
test('title lines never split inside a word', () => {
  for (const styleId of STYLE_IDS) {
    const p = planOne({ styleId });
    assert.ok(p.chosen);
    const words = p.chosen.content.title.split(/\s+/).filter(Boolean);
    for (const line of p.chosen.typography.lines) {
      assert.ok(words.includes(line), `split inside word: ${line} (${p.chosen.content.title})`);
    }
    assert.ok(p.chosen.html.includes('word-break:keep-all'), 'CSS must keep words whole');
    assert.equal(/word-break:\s*break-all/i.test(p.chosen.html), false, 'no break-all');
  }
});

/* 14. 所有文本盒在安全区内，且图形参数有效 */
test('text stays inside safe area and art params are finite', () => {
  for (const styleId of STYLE_IDS) {
    const p = planOne({ styleId });
    assert.ok(p.chosen);
    const c = p.chosen;
    assert.equal(c.report.textBoundary, true, `${styleId} text outside safe area`);
    assert.equal(c.report.graphicOk, true, `${styleId} invalid art params`);
    const safe = c.built.safeArea;
    for (const b of c.built.boxes.filter((x) => x.type !== 'decor')) {
      assert.ok(b.x >= safe.x - 0.01 && b.y >= safe.y - 0.01, `${styleId} box starts outside safe area`);
      assert.ok(b.x + b.w <= safe.x + safe.w + 0.01, `${styleId} box exceeds safe width`);
      assert.ok(b.y + b.h <= safe.y + safe.h + 0.01, `${styleId} box exceeds safe height`);
    }
    for (const v of Object.values(c.art.params)) {
      assert.ok(Number.isFinite(Number(v)), `${styleId} non-finite art param`);
    }
  }
});

/* 15. 候选全失败时走确定性安全构图，不绕过硬检查 */
test('deterministic safe fallback when all candidates conflict', () => {
  const used = {
    compositions: new Set(['swiss-grid', 'editorial-grid', 'minimal-void']),
    arts: new Set(['swiss-dots', 'dot-field']),
    palettes: new Set(),
  };
  const p = planOne({ styleId: 'swiss', used });
  assert.ok(p.chosen, `fallback missing: ${p.reason}`);
  assert.equal(p.fallback, true);
  assert.equal(p.chosen.fallback, true);
  assert.deepEqual(p.chosen.report.hard, []);
  assert.ok(p.chosen.typography.fits);
  assert.equal(p.chosen.report.textBoundary, true);
  // 兜底也必须可复现：同参数两次落点一致
  assert.equal(planOne({ styleId: 'swiss', used }).chosen.composition, p.chosen.composition);
});

/* 16. 天气读数完整：体感 / 高 / 低 不得落成占位符 */
test('weather readouts are complete, not placeholders', () => {
  for (const styleId of STYLE_IDS) {
    const p = planOne({ styleId });
    assert.ok(p.chosen);
    assert.doesNotMatch(
      p.chosen.html,
      /(?:湿度|体感|高|低)\s*--/,
      `${styleId} weather placeholder leaked into poster`,
    );
  }
});

/* 17. 连续 14 天 × 每日 3 张：跨日 / 同日视觉签名去重（固定模拟天气，离线） */
test('14-day simulated run keeps visual signatures apart', () => {
  const styles = ['swiss', 'constructivism', 'oriental-min', 'parametric', 'risograph',
    'glassmorphism', 'vaporwave', 'op-art', 'bauhaus-min', 'arch-space'];
  const weather = (day) => ({
    temp: 3 + (day % 7),
    feels: 1 + (day % 5),
    hum: 55 + ((day * 7) % 40),
    wind: 4 + ((day * 3) % 12),
    max: 6 + (day % 6),
    min: -1 + (day % 5),
    code: day % 4,
    cond: ['晴', '多云', '阴', '小雨'][day % 4],
  });
  const entries = [];
  const daySigs = [];
  for (let d = 1; d <= 14; d += 1) {
    const dateStr = `2026-12-${String(d).padStart(2, '0')}`;
    const used = { compositions: new Set(), arts: new Set(), palettes: new Set(), materials: new Set(), signatures: [] };
    const daySig = [];
    for (let slot = 1; slot <= 3; slot += 1) {
      const styleId = styles[(d * 3 + slot) % styles.length];
      const p = planV5Slot({
        ctx: ctxFor(slot, styleId, dateStr),
        style: { id: styleId },
        dateStr,
        entries,
        used,
        wx: weather(d),
        weatherSource: 'offline-fixture',
        count: 4,
        maxCandidates: 4,
      });
      assert.ok(p.chosen, `${dateStr}#${slot} (${styleId}) no candidate: ${p.reason}`);
      const c = p.chosen;
      assert.ok(c.signature, 'candidate must carry a visual signature');
      used.compositions.add(c.composition);
      used.arts.add(c.art.kind);
      used.palettes.add(c.palette.id);
      used.signatures.push(c.signature);
      daySig.push(c.signature);
      entries.push({
        date: dateStr,
        style: styleId,
        layout: c.composition,
        motif: c.art.kind,
        palette: c.palette.id,
        design: c.design,
      });
    }
    daySigs.push({ dateStr, sigs: daySig });
    for (let i = 0; i < daySig.length; i += 1) {
      for (let j = i + 1; j < daySig.length; j += 1) {
        assert.ok(similarity(daySig[i], daySig[j]) < SIGNATURE_THRESHOLDS.sameDay,
          `same-day pair too similar on ${dateStr}`);
      }
    }
  }
  for (let a = 0; a < daySigs.length; a += 1) {
    for (let b = a + 1; b < daySigs.length; b += 1) {
      for (const sa of daySigs[a].sigs) {
        for (const sb of daySigs[b].sigs) {
          const s = similarity(sa, sb);
          assert.ok(s < SIGNATURE_THRESHOLDS.crossDay,
            `${daySigs[a].dateStr} vs ${daySigs[b].dateStr} cross-day similarity ${s.toFixed(3)}`);
        }
      }
    }
  }
  // 历史条目缺少 design 时必须降级而不是抛错
  assert.ok(similarity(signatureFromEntry({ date: '2026-11-01', style: 'swiss' }), daySigs[0].sigs[0]) < 1);
});

/* 18. 流派映射与重点流派结构差异：样式 → 流派唯一，图形/构图资源存在 */
test('style taxonomy and key genres are structurally distinct', () => {
  const schools = JSON.parse(readFileSync(join(ROOT, 'scripts', 'v5', 'schools.json'), 'utf8')).schools;
  assert.equal(schools.length, 10, 'ten core schools');
  const styleOwners = new Map();
  for (const school of schools) {
    assert.ok(school.id && school.compositions.length >= 2, `${school.id} compositions`);
    for (const styleId of school.styleIds) {
      assert.equal(styleOwners.has(styleId), false, `${styleId} mapped to multiple schools`);
      styleOwners.set(styleId, school.id);
    }
  }
  const styles = [
    join(ROOT, 'styles.json'),
    join(ROOT, 'master_styles.json'),
  ].flatMap((file) => {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return data.styles || data;
  });
  const styleIds = new Set(styles.map((s) => s.id));
  for (const styleId of styleIds) assert.ok(styleOwners.has(styleId), `${styleId} not mapped to a school`);
  const engineSrc = readFileSync(join(ROOT, 'scripts', 'v5', 'engine.mjs'), 'utf8');
  for (const art of ['param-shell', 'param-ribbon', 'param-flow', 'param-terrain', 'param-strata',
    'photo-collage', 'glass-shards', 'glass-orbit', 'riso-plates', 'vapor-horizon', 'zen-scroll']) {
    assert.ok(engineSrc.includes(`'${art}': art`), `${art} art missing`);
  }
});

/* 19. 气象 → 形态：同一流派在平静/风暴数据下结构参数必须变化，而不是只换颜色 */
test('weather morphology changes structure, not only colour', () => {
  const pal = { bg: '#101014', ink: '#ece7dc', accent: '#f2603c', accent2: '#4c9ea8', mode: 'dark', accentBudget: 0.06 };
  const calm = weatherSignature({ temp: 23, hum: 38, wind: 2, windDeg: 20, precip: 0, cloudCover: 8, code: 1, cond: '晴' });
  const storm = weatherSignature({ temp: 9, hum: 93, wind: 24, windDeg: 205, precip: 6.4, cloudCover: 97, code: 63, cond: '雨' });
  assert.ok(calm.precip === 0, 'dry day precip');
  assert.ok(storm.rain > 0.5 && calm.rain === 0, 'precip maps to rain strength');
  assert.ok(storm.windRad !== null && calm.windRad !== null, 'wind direction maps to radians');
  const box = { x: 28, y: 96, w: 504, h: 260 };
  for (const kind of ['param-shell', 'param-ribbon', 'param-flow', 'param-terrain', 'param-strata']) {
    const a = buildArt(kind, calm, pal, `wx:${kind}`, { titleBox: box });
    const b = buildArt(kind, storm, pal, `wx:${kind}`, { titleBox: box });
    assert.equal(a.kind, kind);
    assert.ok(a.svg.startsWith('<svg') && a.svg.length > 700, `${kind} draws something`);
    assert.notDeepEqual(a.params, b.params, `${kind} params ignore weather`);
    for (const [k, v] of Object.entries(a.params)) assert.ok(Number.isFinite(v), `${kind}.${k} not finite`);
    for (const svg of [a.svg, b.svg]) {
      assert.ok(!/\b(NaN|undefined|Infinity)\b/.test(svg), `${kind} emits invalid numbers`);
      assert.ok(!/(?:src|href)="https?:/i.test(svg), `${kind} links external media`);
    }
  }
  // 摄影拼贴：没素材 → 退回孔版，不伪造照片；有素材 → 真正的裁切拼贴。
  const noMat = buildArt('photo-collage', calm, pal, 'wx:pc', { titleBox: box });
  assert.equal(noMat.kind, 'riso-plates', 'no material must degrade to riso, not fake a photo');
  const withMat = buildArt('photo-collage', storm, pal, 'wx:pc', {
    titleBox: box,
    material: { id: 'arch-skyline', file: 'assets/materials/architecture/arch-skyline.webp' },
  });
  assert.equal(withMat.kind, 'photo-collage');
  assert.ok(withMat.photoBoxes.length >= 2, 'collage has panels');
  assert.ok(withMat.svg.includes('preserveAspectRatio="xMidYMid slice"'), 'photo is cropped, not stretched');
  assert.ok(withMat.svg.includes('mix-blend-mode'), 'duotone lives in the print system');
});

if (failures.length) {
  console.error(`\n[FAIL] ${failures.length} failed, ${passed} passed`);
  process.exitCode = 1;
} else {
  console.log(`\n[OK] ${passed} structural checks passed (static, not visual QA)`);
}
