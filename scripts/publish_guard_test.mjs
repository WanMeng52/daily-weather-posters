#!/usr/bin/env node
/**
 * publish_guard_test.mjs — V5.1.3 离线安全测试
 *
 * 覆盖：日更白名单 / 历史文件保护 / 源码污染拒绝 / 重复运行 / 异常停止。
 * 纯内存 + 读源码，不联网、不启动子进程、不读凭据。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assetsForDate,
  isIsoDate,
  stripGeneratedRegions,
  validateIndexTransition,
  validateManifestTransition,
  validateStaged,
} from './daily_stage_guard.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

const DATE = '2026-12-12';
const OLD_DATE = '2026-12-11';

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok   ' + name);
  } catch (error) {
    failures.push({ name, error });
    console.error('  FAIL ' + name);
    console.error('       ' + String(error && error.message ? error.message : error).split('\n')[0]);
  }
}

const poster = (n, idx) => ({
  date: DATE,
  file: `poster_20261212${n ? `-${n}` : ''}.html`,
  idx: String(idx),
  photo: `assets/photo-2026-12-12-${n || 1}.webp`,
});

const baseManifest = {
  version: 1,
  engine: '5.0.2',
  dailyCount: 3,
  entries: [{
    date: OLD_DATE,
    file: 'poster_20261211.html',
    idx: '054',
    photo: 'assets/photo-old.webp',
  }],
};

const newEntries = [poster(1, '055'), poster(2, '056'), poster(3, '057')];
const nextManifest = {
  ...baseManifest,
  entries: [...newEntries, ...baseManifest.entries],
};

const baseIndex = `<!doctype html>
<html><body>
<p>stable shell</p>
<!-- ARCHIVE_CARDS -->
<a>old card</a>
<!-- /ARCHIVE_CARDS -->
<!-- STATS -->
<b>54</b>
<!-- /STATS -->
<footer>stable footer</footer>
</body></html>`;

const nextIndex = baseIndex
  .replace('<a>old card</a>', '<a>new card</a>')
  .replace('<b>54</b>', '<b>57</b>');

const ctx = {
  date: DATE,
  baseManifest,
  nextManifest,
  baseIndex,
  nextIndex,
};

const change = (path, status = 'A') => ({ status, path });

function validChanges() {
  return [
    ...newEntries.map((e) => change('archive/' + e.file)),
    ...newEntries.map((e) => change(e.photo)),
    change('manifest.json', 'M'),
    change('archive/manifest.json', 'M'),
    change('index.html', 'M'),
    change('environment.json', 'M'),
    change('marketing/daily_post.txt', 'A'),
    change('products/2026-12-12/poster.html'),
    change('products/2026-12-12/poster-2.html'),
    change('products/2026-12-12/poster-3.html'),
    change('products/all_posters_bundle.zip', 'M'),
  ];
}

const has = (errors, re) => errors.some((e) => re.test(e));

await test('合法日更白名单整体通过', () => {
  assert.deepEqual(validateStaged(validChanges(), ctx), []);
  assert.equal(isIsoDate(DATE), true);
  assert.equal(assetsForDate(nextManifest.entries, DATE).size, 3);
  assert.equal(stripGeneratedRegions(baseIndex) != null, true);
});

await test('历史海报被删除或改写立即失败', () => {
  const deleted = validateStaged([change('archive/poster_20261206.html', 'D')], ctx);
  assert.ok(has(deleted, /禁止删除/), deleted.join(' | '));
  const modified = validateStaged([change('archive/poster_20261206.html', 'M')], ctx);
  assert.ok(has(modified, /历史海报/), modified.join(' | '));
});

await test('当日海报覆盖与错误日期海报均被拒绝', () => {
  const overwrite = validateStaged([change('archive/poster_20261212.html', 'M')], ctx);
  assert.ok(has(overwrite, /当日海报只允许新增/), overwrite.join(' | '));
  const wrongDate = validateStaged([change('archive/poster_20261211-9.html')], ctx);
  assert.ok(has(wrongDate, /历史海报|当日海报/), wrongDate.join(' | '));
});

await test('源码与配置污染被拒绝', () => {
  for (const p of [
    'scripts/publish_api.mjs',
    'scripts/v5/engine.mjs',
    'styles/tarot.css',
    '.github/workflows/daily.yml',
    'package.json',
  ]) {
    const errors = validateStaged([change(p, 'M')], ctx);
    assert.ok(has(errors, /源码|非日更/), p + ' -> ' + errors.join(' | '));
  }
});

await test('临时预览、引用图与调试文件被拒绝', () => {
  for (const p of [
    'preview/materials/index.html',
    'references/concept-01.png',
    'scripts/v5/_debug.mjs',
    '_eol_probe.mjs',
    'gen.log',
  ]) {
    const errors = validateStaged([change(p)], ctx);
    assert.ok(has(errors, /临时文件|源码|非日更/), p + ' -> ' + errors.join(' | '));
  }
});

await test('未引用素材与异常产品包被拒绝', () => {
  const stray = validateStaged([change('assets/photo-unused.webp')], ctx);
  assert.ok(has(stray, /未被当日 manifest 引用/), stray.join(' | '));
  const wrongProduct = validateStaged([change('products/2026-12-11/poster.html')], ctx);
  assert.ok(has(wrongProduct, /产品包只允许/), wrongProduct.join(' | '));
});

await test('重复运行（无暂存变更）安全通过', () => {
  assert.deepEqual(validateStaged([], ctx), []);
});

await test('重复运行改写当日海报仍被拒绝', () => {
  const rerun = validateStaged(
    [change('archive/poster_20261212.html', 'M'), change('manifest.json', 'M'), change('index.html', 'M')],
    ctx,
  );
  assert.ok(has(rerun, /拒绝覆盖/), rerun.join(' | '));
});

await test('manifest 删除历史条目 / 改写历史条目被拒绝', () => {
  const dropped = { ...nextManifest, entries: newEntries };
  assert.ok(has(validateManifestTransition(baseManifest, dropped, DATE), /历史条目被删除/));
  const mutated = {
    ...nextManifest,
    entries: [{ ...baseManifest.entries[0], idx: '999' }, ...newEntries],
  };
  assert.ok(has(validateManifestTransition(baseManifest, mutated, DATE), /历史条目被改写/));
});

await test('manifest 新增数量不足或日期不符被拒绝', () => {
  const short = { ...nextManifest, entries: [newEntries[0], ...baseManifest.entries] };
  assert.ok(has(validateManifestTransition(baseManifest, short, DATE), /恰好新增/));
  const wrong = {
    ...nextManifest,
    entries: [{ ...newEntries[0], date: OLD_DATE }, newEntries[1], newEntries[2], ...baseManifest.entries],
  };
  assert.ok(has(validateManifestTransition(baseManifest, wrong, DATE), /日期不是/));
});

await test('manifest 未同步或海报数量不完整被拒绝', () => {
  const noManifest = validateStaged(
    newEntries.map((e) => change('archive/' + e.file)),
    ctx,
  );
  assert.ok(has(noManifest, /manifest 未同步/), noManifest.join(' | '));

  const partial = validateStaged(
    [change('archive/poster_20261212.html'), change('manifest.json', 'M'), change('index.html', 'M')],
    ctx,
  );
  assert.ok(has(partial, /必须完整 3 张/), partial.join(' | '));
});

await test('首页生成区外改动被拒绝', () => {
  const tampered = nextIndex.replace('<p>stable shell</p>', '<p>changed shell</p>');
  assert.ok(has(validateIndexTransition(baseIndex, tampered), /生成区外内容被改动/));
  assert.ok(has(validateIndexTransition('<html></html>', nextIndex), /缺少 ARCHIVE_CARDS/));
});

await test('白名单外任意路径都被拒绝', () => {
  const errors = validateStaged([change('README.md', 'M')], ctx);
  assert.ok(has(errors, /非日更文件/), errors.join(' | '));
});

await test('daily.yml 不再使用 git add -A，并接入守卫', () => {
  const workflow = read('.github/workflows/daily.yml');
  assert.equal(/git\s+add\s+-A/.test(workflow), false, 'must not stage the whole tree');
  assert.ok(workflow.includes('daily_stage_guard.mjs'), 'workflow must run the stage guard');
});

await test('ai_team_pipeline 默认不再自动调用 REST 发布', () => {
  const source = read('scripts/ai_team_pipeline.mjs');
  assert.equal(/from\s+['"]\.\/publish_api\.mjs['"]/.test(source), false);
  assert.equal(/\bpublish\(/.test(source), false);
});

await test('publish_api 拒绝无文件清单的全目录发布', async () => {
  const { publish, normalizeFiles } = await import('./publish_api.mjs');
  await assert.rejects(() => publish('x'), /文件清单|全目录/);
  assert.throws(() => normalizeFiles([]), /文件清单|全目录/);
  assert.throws(() => normalizeFiles(['../outside.txt']), /非法路径|越界/);
});

if (failures.length) {
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`\n${passed} passed, 0 failed`);
