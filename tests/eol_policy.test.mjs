/* ==========================================================================
   EOL 策略回归测试：index blob 与 .gitattributes 不得冲突。
   2026-12-14 日更失败的根因是「存量 CRLF blob + text eol=lf 属性」，导致每个
   全新 checkout 立刻出现 17 个假修改，git pull --rebase 直接报
   `cannot pull with rebase: You have unstaged changes.`。
   运行：node --test tests/eol_policy.test.mjs
   ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

// 用文件描述符接收 git 输出：沙箱环境禁止管道（spawn EPERM / 命名管道拒绝），
// 与 scripts/daily_stage_guard.mjs 的 runGit 保持同一策略。
function gitEolEntries() {
  const out = path.join(os.tmpdir(), `eol-${process.pid}.out`);
  const err = path.join(os.tmpdir(), `eol-${process.pid}.err`);
  let res;
  let text = '';
  try {
    const outFd = openSync(out, 'w');
    const errFd = openSync(err, 'w');
    res = spawnSync('git', ['ls-files', '--eol'], {
      cwd: ROOT,
      stdio: ['ignore', outFd, errFd],
    });
    closeSync(outFd);
    closeSync(errFd);
    text = readFileSync(out, 'utf8');
  } catch {
    return null;
  } finally {
    rmSync(out, { force: true });
    rmSync(err, { force: true });
  }
  if (!res || res.error || res.status !== 0) return null;
  return String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [meta, ...rest] = line.split('\t');
      const file = rest.join('\t');
      const tokens = String(meta || '').trim().split(/\s+/).filter(Boolean);
      const pick = (prefix) => {
        const hit = tokens.find((token) => token.startsWith(prefix));
        return hit ? hit.slice(prefix.length) : '';
      };
      const index = pick('i/');
      const worktree = pick('w/');
      return {
        index,
        worktree,
        attr: pick('attr/'),
        eol: pick('eol/'),
        file: file.trim(),
      };
    })
    .filter((e) => e && e.index)
    .filter(Boolean);
}

function git(args, cwd) {
  const out = path.join(os.tmpdir(), `eol-${process.pid}.out`);
  const err = path.join(os.tmpdir(), `eol-${process.pid}.err`);
  try {
    const outFd = openSync(out, 'w');
    const errFd = openSync(err, 'w');
    const res = spawnSync('git', args, { cwd, stdio: ['ignore', outFd, errFd] });
    closeSync(outFd);
    closeSync(errFd);
    return {
      status: res.status,
      stdout: readFileSync(out, 'utf8'),
      stderr: readFileSync(err, 'utf8'),
    };
  } catch {
    return { status: -1, stdout: '', stderr: 'spawn failed' };
  } finally {
    rmSync(out, { force: true });
    rmSync(err, { force: true });
  }
}

// 真正复现 CI 场景：从 HEAD 全新 checkout 一份工作区，看它是否一开始就脏。
// 这正是 #8 失败时 `git pull --rebase` 撞上的状态。
function freshCheckoutStatus() {
  let dir;
  try {
    dir = mkdtempSync(path.join(os.tmpdir(), 'hj-eol-checkout-'));
  } catch {
    return null;
  }
  try {
    const add = git(['worktree', 'add', '--detach', '--quiet', dir, 'HEAD'], ROOT);
    if (add.status !== 0) return null;
    const status = git(['status', '--porcelain'], dir);
    return status.status === 0
      ? status.stdout.split('\n').map((line) => line.trim()).filter(Boolean)
      : null;
  } finally {
    git(['worktree', 'remove', '--force', dir], ROOT);
    rmSync(dir, { recursive: true, force: true });
  }
}

const entries = gitEolEntries();

test('EOL 策略：全新 checkout 必须一开始就是干净的', (t) => {
  const dirty = freshCheckoutStatus();
  if (dirty === null) {
    t.skip('当前目录不是 git 工作区（或 git worktree 不可用），跳过全新 checkout 检查');
    return;
  }
  assert.deepEqual(
    dirty,
    [],
    '全新 checkout 立即出现假修改，日更流程会在 git pull --rebase 处失败：请为这些存量文件声明 -text',
  );
});

test('EOL 策略：存量按原始字节保存的入口文件保持 -text', (t) => {
  if (!entries) {
    t.skip('当前目录不是 git 工作区，跳过 EOL 策略检查');
    return;
  }
  const required = [
    'products/2026-12-06/poster-spatial.html',
    'products/2026-12-06/poster-ui.html',
    'products/2026-12-06/poster-weather.html',
    'products/2026-12-07/poster.html',
    'products/2026-12-08/poster.html',
    'products/2026-12-09/poster.html',
    'products/2026-12-09/poster-2.html',
    'products/2026-12-09/poster-3.html',
    'products/2026-12-10/poster.html',
    'products/2026-12-10/poster-2.html',
    'products/2026-12-10/poster-3.html',
    'scripts/skin.js',
    'styles/day-archive.css',
    'styles/gacha.css',
    'styles/hud.css',
    'styles/skin.css',
    'styles/ui-kit.css',
  ];
  const byFile = new Map(entries.map((e) => [e.file, e]));
  const missing = required.filter((file) => {
    const hit = byFile.get(file);
    if (!hit) return true;
    return !hit.attr.includes('-text');
  });
  assert.deepEqual(missing, [], '这些文件必须显式声明 -text，否则全新 checkout 会出现假修改');
});
