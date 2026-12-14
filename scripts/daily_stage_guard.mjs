#!/usr/bin/env node
/**
 * daily_stage_guard.mjs — 日更提交范围守卫（V5.1.3）
 *
 * 目标：日更提交只允许「当天新增海报 + 实际引用素材 + 双 manifest + 首页生成区
 *       + environment.json + 宣发文件 + 产品包」，任何源码、历史海报、临时文件
 *       或无关资源进入暂存区都立即失败，绝不自动覆盖。
 *
 * 用法:
 *   node scripts/daily_stage_guard.mjs --date=YYYY-MM-DD --stage
 *   node scripts/daily_stage_guard.mjs --date=YYYY-MM-DD --check
 *   node scripts/daily_stage_guard.mjs [--date=YYYY-MM-DD] --verify-clean
 *
 * --stage: 按白名单精确 git add，再校验暂存区（GitHub Actions 使用）。
 * --check: 只校验当前暂存区，不改动 index。
 * --verify-clean: 校验工作区是否还有残留修改（未暂存改动 / 未纳入白名单的新文件），
 *                 可丢弃的临时输出（含当日未被任何页面引用的孤立素材）就地清理。
 *                 提交前与提交后各执行一次，避免 `git pull --rebase` 因脏工作区失败。
 *
 * 纯离线：不联网、不截图、不读凭据。
 */
import { openSync, closeSync, readFileSync, readdirSync, statSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname, isAbsolute, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DAILY_POSTER_COUNT = 3;

const EXACT_FILES = [
  'manifest.json',
  'archive/manifest.json',
  'index.html',
  'environment.json',
  'marketing/daily_post.txt',
  'products/all_posters_bundle.zip',
];

const INDEX_REGIONS = [
  { open: '<!-- ARCHIVE_CARDS -->', close: '<!-- /ARCHIVE_CARDS -->' },
  { open: '<!-- STATS -->', close: '<!-- /STATS -->' },
];

const TEMP_PATH = [
  /^preview\//i,
  /^references\//i,
  /^_pv\//i,
  /^\.c-qa\//i,
  /^\.keys\//i,
  /(^|\/)_(debug|eol|tmp|shot|probe)/i,
  /\.(log|tmp|bak|bat)$/i,
  /(^|\/)_shots\//i,
];

const SOURCE_PATH = [
  /^scripts\//i,
  /^styles\//i,
  /^\.github\//i,
  /^lab\//i,
  /\.(mjs|js|css|ts|yml|yaml)$/i,
];

export function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const d = new Date(String(value) + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function compactDate(date) {
  return String(date).replace(/-/g, '');
}

export function safeRelPath(path) {
  if (typeof path !== 'string' || !path.trim()) return false;
  const p = path.replace(/\\/g, '/');
  if (isAbsolute(path) || /^[a-z]:/i.test(p) || p.startsWith('/')) return false;
  return !p.split('/').includes('..');
}

export function isTempPath(path) {
  const p = String(path).replace(/\\/g, '/');
  return TEMP_PATH.some((re) => re.test(p));
}

export function isSourcePath(path) {
  const p = String(path).replace(/\\/g, '/');
  return SOURCE_PATH.some((re) => re.test(p));
}

export function isTodayPoster(path, date) {
  const compact = compactDate(date);
  const p = String(path).replace(/\\/g, '/');
  return new RegExp(`^archive/poster_${compact}(-\\d+)?\\.html$`).test(p);
}

export function isAnyPoster(path) {
  return /^archive\/poster_[^/]+\.html$/i.test(String(path).replace(/\\/g, '/'));
}

export function assetsForDate(entries, date) {
  const out = new Set();
  for (const entry of entries || []) {
    if (!entry || entry.date !== date) continue;
    if (entry.photo && safeRelPath(entry.photo)) out.add(String(entry.photo).replace(/\\/g, '/'));
  }
  return out;
}

/** 当日命名的素材（生成器产物），如 assets/poster-photo-…-2026-12-14-….webp */
export function isDatedAsset(path, date) {
  const p = String(path || '').replace(/\\/g, '/');
  if (!isIsoDate(date) || !p.startsWith('assets/')) return false;
  if (!/\.(webp|jpe?g|png|svg|gif)$/i.test(p)) return false;
  return p.includes(date);
}

/** 从一段 HTML 中收集它真正引用到的 assets/ 文件。 */
export function collectAssetRefs(html) {
  const out = new Set();
  const re = /assets\/[A-Za-z0-9._@+-]+\.(?:webp|jpe?g|png|svg|gif)/gi;
  let m;
  while ((m = re.exec(String(html == null ? '' : html)))) out.add(m[0]);
  return out;
}

/**
 * 当日允许进入提交的素材 = manifest 引用的素材 ∪ 当日页面实际引用的素材。
 * 纯函数：referenced 由调用方读文件后传入，便于测试。
 */
export function allowedAssetsForDate(entries, date, referenced = []) {
  const out = new Set(assetsForDate(entries, date));
  for (const ref of referenced || []) {
    const p = String(ref || '').replace(/\\/g, '/');
    if (safeRelPath(p)) out.add(p);
  }
  return out;
}

/**
 * 提交前/后的残留分类（纯函数，不做任何写操作）。
 *
 * - tracked（未暂存的改动，含删除）：一律阻断 —— 说明还有变更没进白名单；
 * - untracked：
 *   - 临时路径 → 可丢弃，运行时清理；
 *   - 当日命名但未被任何页面/manifest 引用的素材 → 生成器孤立的下载残留，可丢弃；
 *   - 其余 → 阻断并逐个打印，绝不 `git add -A` 掩盖。
 */
export function classifyResidual({ tracked = [], untracked = [], date = '', assets = [] } = {}) {
  const unique = (list) => [...new Set((list || []).filter(Boolean))].sort();
  const allowed = new Set((assets || []).map((p) => String(p).replace(/\\/g, '/')));
  const blockingTracked = unique(tracked);
  const removable = [];
  const blockingUntracked = [];
  for (const path of unique(untracked)) {
    if (isTempPath(path)) removable.push(path);
    else if (isDatedAsset(path, date) && !allowed.has(path)) removable.push(path);
    else blockingUntracked.push(path);
  }
  return {
    blockingTracked,
    blockingUntracked,
    removable,
    ok: blockingTracked.length === 0 && blockingUntracked.length === 0,
  };
}

/** 去掉首页两个生成区后的内容，用于确认生成区外一字未改。 */
export function stripGeneratedRegions(html) {
  let out = String(html == null ? '' : html).replace(/\r\n/g, '\n');
  for (const region of INDEX_REGIONS) {
    const start = out.indexOf(region.open);
    const end = out.indexOf(region.close);
    if (start < 0 || end < start) return null;
    out = out.slice(0, start) + region.open + '\n[[GENERATED]]\n' + region.close
      + out.slice(end + region.close.length);
  }
  return out.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
}

export function validateIndexTransition(baseHtml, nextHtml) {
  const errors = [];
  const base = stripGeneratedRegions(baseHtml);
  const next = stripGeneratedRegions(nextHtml);
  if (base == null) errors.push('index.html: HEAD 版本缺少 ARCHIVE_CARDS / STATS 标记，拒绝自动发布');
  if (next == null) errors.push('index.html: 新版本缺少 ARCHIVE_CARDS / STATS 标记，拒绝自动发布');
  if (base != null && next != null && base !== next) {
    errors.push('index.html: 生成区外内容被改动，日更只允许更新 ARCHIVE_CARDS / STATS');
  }
  return errors;
}

function entryKey(entry) {
  return JSON.stringify(entry);
}

export function validateManifestTransition(baseManifest, nextManifest, date) {
  const errors = [];
  const base = baseManifest && Array.isArray(baseManifest.entries) ? baseManifest : null;
  const next = nextManifest && Array.isArray(nextManifest.entries) ? nextManifest : null;
  if (!base) return ['manifest: HEAD 版本不可读，拒绝自动发布'];
  if (!next) return ['manifest: 新版本不可读，拒绝自动发布'];
  if (base.version !== next.version) errors.push('manifest: version 变化不属于日更');
  if (Number(next.dailyCount) !== DAILY_POSTER_COUNT) {
    errors.push(`manifest: dailyCount 必须为 ${DAILY_POSTER_COUNT}`);
  }

  const baseByFile = new Map(base.entries.map((e) => [e.file, e]));
  const nextByFile = new Map();
  for (const entry of next.entries) {
    if (!entry || !entry.file) {
      errors.push('manifest: 存在缺少 file 的条目');
      continue;
    }
    if (nextByFile.has(entry.file)) errors.push(`manifest: 重复条目 ${entry.file}`);
    nextByFile.set(entry.file, entry);
  }

  for (const entry of base.entries) {
    if (!nextByFile.has(entry.file)) {
      errors.push(`manifest: 历史条目被删除 ${entry.file}`);
      continue;
    }
    if (entryKey(entry) !== entryKey(nextByFile.get(entry.file))) {
      errors.push(`manifest: 历史条目被改写 ${entry.file}`);
    }
  }

  const added = next.entries.filter((e) => e && !baseByFile.has(e.file));
  if (added.length !== DAILY_POSTER_COUNT) {
    errors.push(`manifest: 本次必须恰好新增 ${DAILY_POSTER_COUNT} 条，实际 ${added.length} 条`);
  }
  for (const entry of added) {
    if (entry.date !== date) errors.push(`manifest: 新增条目日期不是 ${date} · ${entry.file}`);
    if (!isTodayPoster('archive/' + entry.file, date)) {
      errors.push(`manifest: 新增条目不是当日海报 · ${entry.file}`);
    }
  }
  return errors;
}

/**
 * @param {Array<{status:string,path:string}>} changes staged changes
 * @param {{date:string, baseManifest:any, nextManifest:any, baseIndex:string, nextIndex:string}} ctx
 */
export function validateStaged(changes, ctx) {
  const errors = [];
  const date = ctx && ctx.date;
  if (!isIsoDate(date)) return ['guard: 缺少合法的 --date=YYYY-MM-DD'];
  const list = Array.isArray(changes) ? changes : [];
  if (!list.length) return [];

  const allowedAssets = Array.isArray(ctx.allowedAssets)
    ? new Set(ctx.allowedAssets.map((p) => String(p).replace(/\\/g, '/')))
    : assetsForDate((ctx.nextManifest && ctx.nextManifest.entries) || [], date);
  const productsPrefix = `products/${date}/`;
  const seen = new Set();
  let posterAdds = 0;
  let manifestTouched = false;
  let indexTouched = false;

  for (const change of list) {
    const status = String(change && change.status || '').toUpperCase();
    const path = String(change && change.path || '').replace(/\\/g, '/');
    if (!path || !safeRelPath(path)) {
      errors.push(`非法路径 ${path || '(empty)'}`);
      continue;
    }
    if (seen.has(path)) {
      errors.push(`重复暂存路径 ${path}`);
      continue;
    }
    seen.add(path);

    if (status === 'D') {
      errors.push(`禁止删除文件 ${path}`);
      continue;
    }
    if (status === 'R' || status === 'C') {
      errors.push(`禁止重命名 / 复制 ${path}`);
      continue;
    }
    if (isTempPath(path)) {
      errors.push(`临时文件不得进入日更提交 ${path}`);
      continue;
    }

    if (isTodayPoster(path, date)) {
      if (status !== 'A') errors.push(`当日海报只允许新增，拒绝覆盖 ${path}`);
      else posterAdds += 1;
      continue;
    }
    if (isAnyPoster(path)) {
      errors.push(`历史海报不得进入日更提交 ${path}`);
      continue;
    }

    if (EXACT_FILES.includes(path)) {
      if (path === 'manifest.json' || path === 'archive/manifest.json') {
        if (status !== 'M') errors.push(`${path} 只允许修改，实际 ${status}`);
        manifestTouched = true;
      } else if (path === 'index.html') {
        if (status !== 'M') errors.push('index.html 只允许修改，实际 ' + status);
        indexTouched = true;
      } else if (path === 'environment.json') {
        if (status !== 'M') errors.push('environment.json 只允许修改，实际 ' + status);
      } else if (status !== 'A' && status !== 'M') {
        errors.push(`${path} 只允许新增或修改，实际 ${status}`);
      }
      continue;
    }

    if (path.startsWith('products/')) {
      if (!path.startsWith(productsPrefix) || !/\.(html|svg)$/i.test(path)) {
        errors.push(`产品包只允许 ${productsPrefix} 下的 html/svg · ${path}`);
      } else if (status !== 'A') {
        errors.push(`产品文件只允许新增，拒绝覆盖 ${path}`);
      }
      continue;
    }

    if (path.startsWith('assets/')) {
      if (!allowedAssets.has(path)) {
        errors.push(`素材未被当日 manifest 引用 ${path}`);
      } else if (status !== 'A') {
        errors.push(`素材只允许新增，拒绝覆盖 ${path}`);
      }
      continue;
    }

    if (isSourcePath(path)) {
      errors.push(`源码 / 配置不得进入日更提交 ${path}`);
      continue;
    }

    errors.push(`非日更文件不得进入日更提交 ${path}`);
  }

  if (posterAdds > 0 && posterAdds !== DAILY_POSTER_COUNT) {
    errors.push(`当日海报必须完整 ${DAILY_POSTER_COUNT} 张，实际新增 ${posterAdds} 张`);
  }
  if (manifestTouched) {
    errors.push(...validateManifestTransition(ctx.baseManifest, ctx.nextManifest, date));
  } else if (posterAdds > 0) {
    errors.push('manifest: 新增海报但 manifest 未同步');
  }
  if (indexTouched) {
    errors.push(...validateIndexTransition(ctx.baseIndex, ctx.nextIndex));
  } else if (posterAdds > 0) {
    errors.push('index.html: 新增海报但首页未同步');
  }

  return errors;
}

/* ── CLI ───────────────────────────────────────────────────────── */

function argValue(k) {
  const hit = process.argv.find((a) => a.startsWith(`--${k}=`));
  return hit ? hit.slice(k.length + 3) : '';
}

function beijingToday() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function runGit(args) {
  const dir = mkdtempSync(join(tmpdir(), 'daily-guard-'));
  const outFile = join(dir, 'out');
  const errFile = join(dir, 'err');
  const outFd = openSync(outFile, 'w');
  const errFd = openSync(errFile, 'w');
  const res = spawnSync('git', args, { cwd: ROOT, stdio: ['ignore', outFd, errFd] });
  closeSync(outFd);
  closeSync(errFd);
  const stdout = readFileSync(outFile, 'utf8');
  const stderr = readFileSync(errFile, 'utf8');
  rmSync(dir, { recursive: true, force: true });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const err = new Error(stderr.trim() || `git ${args.join(' ')} 失败`);
    err.status = res.status;
    throw err;
  }
  return stdout;
}

function gitShow(ref) {
  try {
    return runGit(['show', ref]);
  } catch {
    return null;
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
  } catch {
    return null;
  }
}

function readText(path) {
  try {
    return readFileSync(join(ROOT, path), 'utf8');
  } catch {
    return null;
  }
}

function parseNameStatus(raw) {
  const parts = raw.split('\0').filter(Boolean);
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    out.push({ status: parts[i].slice(0, 1).toUpperCase(), path: parts[i + 1] });
  }
  return out;
}

function stagedChanges() {
  return parseNameStatus(runGit(['diff', '--cached', '--name-status', '--no-renames', '-z']));
}

function unstagedChanges() {
  return parseNameStatus(runGit(['diff', '--name-status', '--no-renames', '-z']));
}

function untrackedFiles() {
  return runGit(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
}

/** 当日页面（归档 + 产品副本）真正引用到的素材。 */
function referencedAssetsForDate(date) {
  const compact = compactDate(date);
  const files = [];
  const archiveDir = join(ROOT, 'archive');
  if (existsSync(archiveDir)) {
    const re = new RegExp(`^poster_${compact}(-\\d+)?\\.html$`);
    for (const name of readdirSync(archiveDir)) {
      if (re.test(name)) files.push(join(archiveDir, name));
    }
  }
  const productDir = join(ROOT, 'products', date);
  if (existsSync(productDir)) {
    for (const name of readdirSync(productDir)) {
      if (/\.html$/i.test(name)) files.push(join(productDir, name));
    }
  }
  const refs = new Set();
  for (const file of files) {
    let html = '';
    try {
      html = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const ref of collectAssetRefs(html)) {
      if (existsSync(join(ROOT, ref))) refs.add(ref);
    }
  }
  return [...refs];
}

/**
 * 校验并清理工作区残留。返回 true 表示可以安全提交 / 同步远端。
 * 任何无法判定为可丢弃的残留都会逐个打印并返回 false（安全失败）。
 */
function residualReport(date) {
  let tracked = [];
  let untracked = [];
  try {
    tracked = unstagedChanges().map((c) => c.path);
    untracked = untrackedFiles();
  } catch (e) {
    console.error('[guard] git 状态读取失败 · ' + e.message);
    return false;
  }

  const manifest = readJson('archive/manifest.json');
  const assets = allowedAssetsForDate(
    manifest && manifest.entries,
    date,
    referencedAssetsForDate(date),
  );
  const result = classifyResidual({ tracked, untracked, date, assets: [...assets] });

  for (const path of result.removable) {
    try {
      rmSync(join(ROOT, path), { force: true });
      console.log(`[guard] 已清理可丢弃输出 ${path}`);
    } catch (e) {
      console.error(`[guard] ✖ 无法清理 ${path} · ${e.message}`);
      return false;
    }
  }
  if (result.ok) {
    console.log('[guard] ✔ 工作区无残留修改');
    return true;
  }
  for (const path of result.blockingTracked) {
    console.error(`[guard] ✖ 未暂存的改动不在白名单内 ${path}`);
  }
  for (const path of result.blockingUntracked) {
    console.error(`[guard] ✖ 新文件未被白名单覆盖 ${path}`);
  }
  console.error('[guard] ✖ 工作区残留未经确认，已安全中止（不会 git add -A / 不会强推）');
  return false;
}

function walkFiles(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkFiles(full, acc);
    else acc.push(relative(ROOT, full).split(sep).join('/'));
  }
  return acc;
}

function stageWhitelist(date) {
  const compact = compactDate(date);
  const paths = [];

  for (const name of readdirSync(join(ROOT, 'archive'))) {
    if (new RegExp(`^poster_${compact}(-\\d+)?\\.html$`).test(name)) {
      paths.push(`archive/${name}`);
    }
  }
  for (const file of EXACT_FILES) {
    if (file === 'products/all_posters_bundle.zip') continue;
    if (existsSync(join(ROOT, file))) paths.push(file);
  }
  const manifest = readJson('archive/manifest.json');
  for (const asset of allowedAssetsForDate(manifest && manifest.entries, date, referencedAssetsForDate(date))) {
    if (existsSync(join(ROOT, asset))) paths.push(asset);
  }
  for (const file of walkFiles(join(ROOT, 'products', date))) {
    if (/\.(html|svg)$/i.test(file)) paths.push(file);
  }
  if (existsSync(join(ROOT, 'products/all_posters_bundle.zip'))) {
    paths.push('products/all_posters_bundle.zip');
  }

  const unique = [...new Set(paths)];
  if (unique.length) runGit(['add', '--', ...unique]);
  return unique;
}

function main() {
  const date = argValue('date') || beijingToday();
  const mode = process.argv.includes('--stage') ? 'stage'
    : process.argv.includes('--check') ? 'check'
      : process.argv.includes('--verify-clean') ? 'clean' : '';
  if (!mode) {
    console.error('[guard] 需要 --stage / --check / --verify-clean');
    process.exit(2);
  }
  if (!isIsoDate(date)) {
    console.error(`[guard] 非法日期 ${date}`);
    process.exit(2);
  }

  if (mode === 'clean') {
    if (!residualReport(date)) process.exit(1);
    return;
  }

  let staged = [];
  try {
    if (mode === 'stage') stageWhitelist(date);
    staged = stagedChanges();
  } catch (e) {
    console.error('[guard] git 操作失败 · ' + e.message);
    process.exit(1);
  }

  if (!staged.length) {
    if (!residualReport(date)) process.exit(1);
    console.log('[guard] 没有待提交的日更文件（重复运行或已发布），安全跳过');
    return;
  }

  const baseManifest = readJsonSafeFromGit('HEAD:manifest.json');
  const nextManifest = readJson('manifest.json');
  const baseIndex = gitShow('HEAD:index.html');
  const nextIndex = readText('index.html');
  const allowedAssets = allowedAssetsForDate(
    (nextManifest && nextManifest.entries) || [],
    date,
    referencedAssetsForDate(date),
  );
  const errors = validateStaged(staged, {
    date,
    baseManifest,
    nextManifest,
    baseIndex,
    nextIndex,
    allowedAssets: [...allowedAssets],
  });

  if (errors.length) {
    for (const err of errors) console.error('[guard] ✖ ' + err);
    console.error(`[guard] 日更提交已中止 · ${staged.length} 个暂存文件不符合白名单`);
    process.exit(1);
  }

  if (!residualReport(date)) process.exit(1);
  console.log(`[guard] ✔ 日更暂存范围通过 · ${date} · ${staged.length} 个文件`);
}

function readJsonSafeFromGit(ref) {
  const raw = gitShow(ref);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
