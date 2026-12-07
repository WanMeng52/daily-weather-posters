#!/usr/bin/env node
/**
 * publish_api.mjs — 用 GitHub REST API 发布工作区内容。
 * 用途：github.com:443 的 git 通道在部分网络下不可用（Recv failure / curl 28），
 *       api.github.com 仍可访问时，走 blobs → trees → commits → refs 完成发布。
 * 用法: node scripts/publish_api.mjs [--msg="..."]
 * 亦可被 import: await publish('commit message')
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/* Token 优先读环境变量（CI / 本地 shell 均适用），其次读仓库外的工作区 .keys；
   不再硬编码任何绝对盘符路径。 */
const TOKEN_FILE = process.env.GH_TOKEN_FILE
  || join(ROOT, '..', '.keys', 'gh_token');
const REPO = process.env.GH_REPO || 'WanMeng52/daily-weather-posters';
const BRANCH = 'main';
const SKIP_DIRS = new Set(['.git', '_pv', 'node_modules', '.c-qa', '.c-pv']);
const SKIP_FILE = /^(measure_.*\.html|dom_.*\.txt|.*\.log|.*\.bat)$|^\.c-/;

const api = async (token, method, path, body) => {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'hj-poster-publisher',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${txt.slice(0, 240)}`);
  return txt ? JSON.parse(txt) : null;
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || SKIP_FILE.test(name)) continue;
    const full = join(dir, name);
    const rel = relative(ROOT, full).split(sep).join('/');
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(html|css|js|mjs|json|md|svg|txt|zip|ico|png|jpg|jpeg|webp|yml|yaml)$/i.test(name) && st.size < 8 * 1024 * 1024) {
      out.push({ full, rel });
    }
  }
  return out;
}

/* ── 网络容错：推送失败后等待重试，最多 3 次，仍失败则抛出明确报错 ── */
const PUSH_RETRY = 3;
const PUSH_RETRY_DELAY_MS = 30000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function publishOnce(msg, token) {
  const ref = await api(token, 'GET', `/repos/${REPO}/git/ref/heads/${BRANCH}`);
  const parent = ref.object.sha;
  const baseCommit = await api(token, 'GET', `/repos/${REPO}/git/commits/${parent}`);
  const baseTree = baseCommit.tree.sha;

  const files = walk(ROOT);
  const entries = [];
  for (const f of files) {
    const blob = await api(token, 'POST', `/repos/${REPO}/git/blobs`, {
      content: readFileSync(f.full).toString('base64'),
      encoding: 'base64',
    });
    entries.push({ path: f.rel, mode: '100644', type: 'blob', sha: blob.sha });
  }

  const tree = await api(token, 'POST', `/repos/${REPO}/git/trees`, { base_tree: baseTree, tree: entries });
  const commit = await api(token, 'POST', `/repos/${REPO}/git/commits`, {
    message: msg || `poster: ${new Date().toISOString().slice(0, 10)}`,
    tree: tree.sha,
    parents: [parent],
  });
  await api(token, 'PATCH', `/repos/${REPO}/git/refs/heads/${BRANCH}`, { sha: commit.sha, force: false });
  return { ok: true, commit: commit.sha, parent, files: entries.length, msg };
}

export async function publish(msg) {
  const token = (process.env.GH_TOKEN || '').trim()
    || readFileSync(TOKEN_FILE, 'utf8').trim();
  if (!/^gh[pousr]_[A-Za-z0-9_]{20,}$/.test(token)) {
    throw new Error('未找到有效 token：请设置 GH_TOKEN 环境变量，或在工作区 .keys/gh_token 写入 PAT');
  }

  let lastErr = null;
  for (let attempt = 1; attempt <= PUSH_RETRY; attempt++) {
    try {
      const r = await publishOnce(msg, token);
      r.attempts = attempt;
      return r;
    } catch (e) {
      lastErr = e;
      if (attempt < PUSH_RETRY) {
        console.error(`[publish_api] 第 ${attempt}/${PUSH_RETRY} 次推送失败：${e.message} — ${PUSH_RETRY_DELAY_MS / 1000}s 后重试`);
        await sleep(PUSH_RETRY_DELAY_MS);
      }
    }
  }
  throw new Error(`推送失败，请检查网络（已重试 ${PUSH_RETRY} 次）：${lastErr ? lastErr.message : 'unknown'}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const msg = (process.argv.find(a => a.startsWith('--msg=')) || '').split('=').slice(1).join('=') || undefined;
  publish(msg)
    .then(r => console.log(JSON.stringify(r)))
    .catch(e => { console.error('[publish_api] ' + e.message); process.exit(1); });
}
