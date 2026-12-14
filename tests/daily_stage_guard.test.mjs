/* ==========================================================================
   日更发布回归测试：提交后残留修改、白名单保护、重复执行、发布失败。
   运行：node --test tests/daily_stage_guard.test.mjs
   ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAILY_POSTER_COUNT,
  allowedAssetsForDate,
  classifyResidual,
  collectAssetRefs,
  isDatedAsset,
  validateIndexTransition,
  validateManifestTransition,
  validateStaged,
  stripGeneratedRegions,
} from '../scripts/daily_stage_guard.mjs';

const DATE = '2026-12-14';
const COMPACT = '20261214';

const hasError = (errors, fragment) => errors.some((e) => e.includes(fragment));

function manifestWith(entries) {
  return { version: 1, dailyCount: DAILY_POSTER_COUNT, entries };
}

function entry(date, file, extra = {}) {
  return { date, file, module: 'WEATHER', style: 'minimalism', ...extra };
}

/* ── 1. 提交后残留修改 ───────────────────────────────────────────── */

test('classifyResidual: 未暂存的改动一律阻断', () => {
  const res = classifyResidual({ tracked: ['manifest.json', 'index.html'] });
  assert.equal(res.ok, false);
  assert.deepEqual(res.blockingTracked, ['index.html', 'manifest.json']);
  assert.deepEqual(res.blockingUntracked, []);
});

test('classifyResidual: 临时输出可丢弃并清理', () => {
  const res = classifyResidual({
    untracked: ['_eol_probe.mjs', '.c2_err.log', 'preview/x.png', 'shop.bat'],
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.removable, ['.c2_err.log', '_eol_probe.mjs', 'preview/x.png', 'shop.bat']);
});

test('classifyResidual: 当日孤立素材可丢弃，被引用的素材不可丢弃', () => {
  const orphan = `assets/poster-photo-abc-${DATE}-daily3-1-minimalism-0.webp`;
  const used = `assets/poster-photo-def-${DATE}-daily3-2-vaporwave-0.webp`;
  const res = classifyResidual({
    untracked: [orphan, used],
    date: DATE,
    assets: [used],
  });
  assert.equal(res.ok, false);
  assert.deepEqual(res.removable, [orphan]);
  assert.deepEqual(res.blockingUntracked, [used]);
});

test('classifyResidual: 历史海报或来源文件残留必须阻断', () => {
  const res = classifyResidual({
    untracked: [`archive/poster_${COMPACT}-9.html`, 'scripts/generate_daily.mjs'],
    date: DATE,
  });
  assert.equal(res.ok, false);
  assert.equal(res.blockingUntracked.length, 2);
});

test('isDatedAsset: 只认当日 assets 素材', () => {
  assert.equal(isDatedAsset(`assets/a-${DATE}-x.webp`, DATE), true);
  assert.equal(isDatedAsset('assets/a-2026-12-13-x.webp', DATE), false);
  assert.equal(isDatedAsset(`archive/poster_${DATE}.html`, DATE), false);
  assert.equal(isDatedAsset(`assets/a-${DATE}-x.txt`, DATE), false);
});

/* ── 2. 白名单保护 ──────────────────────────────────────────────── */

test('validateStaged: 历史海报、源码、临时文件、删除、重命名全部拒绝', () => {
  const ctx = { date: DATE, baseManifest: manifestWith([]), nextManifest: manifestWith([]) };
  const errors = validateStaged([
    { status: 'A', path: 'archive/poster_20261213-4.html' },
    { status: 'M', path: 'scripts/generate_daily.mjs' },
    { status: 'M', path: 'styles/hud.css' },
    { status: 'A', path: '_debug_shot.png' },
    { status: 'D', path: 'index.html' },
    { status: 'R', path: 'products/2026-12-14/poster.html' },
    { status: 'A', path: 'assets/poster-photo-x-2026-12-13-daily3-1-a-0.webp' },
    { status: 'M', path: 'projects.json' },
  ], ctx);

  assert.ok(hasError(errors, '历史海报不得进入日更提交'));
  assert.ok(hasError(errors, '源码 / 配置不得进入日更提交'));
  assert.ok(hasError(errors, '临时文件不得进入日更提交'));
  assert.ok(hasError(errors, '禁止删除文件'));
  assert.ok(hasError(errors, '禁止重命名'));
  assert.ok(hasError(errors, '素材未被当日 manifest 引用'));
  assert.ok(hasError(errors, '非日更文件不得进入日更提交'));
});

test('validateStaged: 当日页面引用的素材即使不在 manifest 也放行', () => {
  const asset = `assets/poster-photo-abc-${DATE}-w480q52-material-1.webp`;
  const errors = validateStaged(
    [{ status: 'A', path: asset }],
    {
      date: DATE,
      baseManifest: manifestWith([]),
      nextManifest: manifestWith([]),
      allowedAssets: [asset],
    },
  );
  assert.deepEqual(errors, []);
});

test('validateStaged: 当日海报不足三张即失败', () => {
  const errors = validateStaged([
    { status: 'A', path: `archive/poster_${COMPACT}.html` },
    { status: 'A', path: `archive/poster_${COMPACT}-2.html` },
  ], { date: DATE, baseManifest: manifestWith([]), nextManifest: manifestWith([]) });
  assert.ok(hasError(errors, `当日海报必须完整 ${DAILY_POSTER_COUNT} 张`));
});

test('allowedAssetsForDate: manifest 与页面引用取并集', () => {
  const fromManifest = `assets/m-${DATE}-1.webp`;
  const fromHtml = `assets/h-${DATE}-2.webp`;
  const out = allowedAssetsForDate(
    [{ date: DATE, file: 'a.html', photo: fromManifest }],
    DATE,
    [fromHtml],
  );
  assert.deepEqual([...out].sort(), [fromManifest, fromHtml].sort());
});

test('collectAssetRefs: 只收集 assets/ 下的真实引用', () => {
  const refs = collectAssetRefs(`
    <img src="assets/poster-photo-a-${DATE}-daily3-1-x-0.webp">
    <div style="background:url('assets/poster-photo-b-${DATE}-material-2.webp')"></div>
    <link href="styles/hud.css">
  `);
  assert.deepEqual([...refs].sort(), [
    `assets/poster-photo-a-${DATE}-daily3-1-x-0.webp`,
    `assets/poster-photo-b-${DATE}-material-2.webp`,
  ]);
});

/* ── 3. 重复执行不产生重复归档 ─────────────────────────────────── */

test('validateStaged: 空暂存区视为重复执行，安全通过', () => {
  assert.deepEqual(validateStaged([], { date: DATE }), []);
});

test('validateStaged: 覆盖当日已有海报被拒绝（只允许新增）', () => {
  const errors = validateStaged(
    [{ status: 'M', path: `archive/poster_${COMPACT}.html` }],
    { date: DATE },
  );
  assert.ok(hasError(errors, '当日海报只允许新增'));
});

/* ── 4. 发布失败（manifest / index 被改坏）─────────────────────── */

test('validateManifestTransition: 删除或改写历史条目即失败', () => {
  const base = manifestWith([
    entry('2026-12-13', 'poster_20261213.html', { idx: '058' }),
    entry('2026-12-13', 'poster_20261213-2.html', { idx: '059' }),
    entry('2026-12-13', 'poster_20261213-3.html', { idx: '060' }),
  ]);
  const dropped = manifestWith(base.entries.slice(1));
  const rewritten = manifestWith([{ ...base.entries[0], idx: '999' }, ...base.entries.slice(1)]);

  assert.ok(hasError(validateManifestTransition(base, dropped, DATE), '历史条目被删除'));
  assert.ok(hasError(validateManifestTransition(base, rewritten, DATE), '历史条目被改写'));
});

test('validateManifestTransition: 新增条目数量或日期不符即失败', () => {
  const base = manifestWith([entry('2026-12-13', 'poster_20261213.html')]);
  const wrongDate = manifestWith([
    ...base.entries,
    entry('2026-12-13', `poster_${COMPACT}.html`),
    entry(DATE, `poster_${COMPACT}-2.html`),
    entry(DATE, `poster_${COMPACT}-3.html`),
  ]);
  assert.ok(hasError(validateManifestTransition(base, wrongDate, DATE), `新增条目日期不是 ${DATE}`));

  const tooFew = manifestWith([...base.entries, entry(DATE, `poster_${COMPACT}.html`)]);
  assert.ok(hasError(validateManifestTransition(base, tooFew, DATE), '本次必须恰好新增 3 条'));
});

test('validateIndexTransition: 生成区外的改动被拒绝', () => {
  const base = `<html><!-- ARCHIVE_CARDS -->old<!-- /ARCHIVE_CARDS --><!-- STATS -->1<!-- /STATS --></html>`;
  const sameRegions = `<html><!-- ARCHIVE_CARDS -->new<!-- /ARCHIVE_CARDS --><!-- STATS -->2<!-- /STATS --></html>`;
  const touchedOutside = `<html><meta name="x"><!-- ARCHIVE_CARDS -->new<!-- /ARCHIVE_CARDS --><!-- STATS -->2<!-- /STATS --></html>`;

  assert.deepEqual(validateIndexTransition(base, sameRegions), []);
  assert.ok(hasError(validateIndexTransition(base, touchedOutside), '生成区外内容被改动'));
});

test('stripGeneratedRegions: 生成区内容差异被抹平', () => {
  const a = '<!-- ARCHIVE_CARDS -->a<!-- /ARCHIVE_CARDS -->';
  const b = '<!-- ARCHIVE_CARDS -->b<!-- /ARCHIVE_CARDS -->';
  assert.equal(stripGeneratedRegions(a), stripGeneratedRegions(b));
});
