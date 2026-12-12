#!/usr/bin/env node
/**
 * publish_api.mjs — 显式文件清单的 GitHub REST 发布通道（V5.1.3）
 *
 * 安全变更：
 *  - 取消全工作区递归扫描；没有显式文件清单就拒绝发布。
 *  - 只上传调用方点名的文件，防止绕过 Git 暂存守卫发布源码 / 临时文件。
 *  - 不再被 ai_team_pipeline.mjs 自动调用；GitHub Actions 是唯一自动发布通道。
 *
 * 用法:
 *   node scripts/publish_api.mjs --files=archive/poster_20261212.html,manifest.json [--msg="..."]
 *
 * 亦可被 import: await publish('message', ['archive/x.html', 'manifest.json'])
 */
import { readFileSync, statSync } from 'node:fs';
import { join, dirname, isAbsolute, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/* Token 优先读环境变量（CI / 本地 shell 均适用），其次读仓库外的工作区 .keys；
   任何日志与报错都不会输出 token 内容。 */
const TOKEN_FILE = process.env.GH_TOKEN_FILE
  || join(ROOT, '..', '.keys', 'gh_token');
const REPO = process.env.GH_REPO || 'WanMeng52/daily-weather-posters';
const BRANCH = 'main';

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

/**
 * 校验并规范化显式文件清单。不接受空清单、绝对路径、`..` 越界或目录。
 * @param {string[]} files
 * @returns {string[]} repo-relative posix paths
 */
export function normalizeFiles(files) {
  if (!Array.isArray(files) || !files.length) {
    throw new Error('publish_api 已禁用全目录发布：必须显式提供文件清单（--files=... 或 publish(msg, files)）');
  }
  const out = [];
  const seen = new Set();
  for (const raw of files) {
    const p = String(raw || '').trim().replace(/\\/g, '/');
    if (!p) throw new Error('publish_api: 文件清单包含空路径');
    if (isAbsolute(p) || /^[a-z]:/i.test(p) || p.startsWith('/') || p.split('/').includes('..')) {
      throw new Error(`publish_api: 非法路径（越界或绝对路径）· ${p}`);
    }
    if (seen.has(p)) continue;
    seen.add(p);

    const abs = join(ROOT, p);
    const rel = relative(ROOT, abs).split('\\').join('/');
    if (!rel || rel.startsWith('..')) throw new Error(`publish_api: 路径越界 · ${p}`);
    let st;
    try {
      st = statSync(abs);
    } catch {
      throw new Error(`publish_api: 文件不存在 · ${p}`);
    }
    if (!st.isFile()) throw new Error(`publish_api: 不是普通文件 · ${p}`);
    out.push(p);
  }
  return out;
}

const PUSH_RETRY = 3;
const PUSH_RETRY_DELAY_MS = 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function publishOnce(msg, token, files) {
  const ref = await api(token, 'GET', `/repos/${REPO}/git/ref/heads/${BRANCH}`);
  const parent = ref.object.sha;
  const baseCommit = await api(token, 'GET', `/repos/${REPO}/git/commits/${parent}`);
  const baseTree = baseCommit.tree.sha;

  const entries = [];
  for (const rel of files) {
    const blob = await api(token, 'POST', `/repos/${REPO}/git/blobs`, {
      content: readFileSync(join(ROOT, rel)).toString('base64'),
      encoding: 'base64',
    });
    entries.push({ path: rel, mode: '100644', type: 'blob', sha: blob.sha });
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

export async function publish(msg, files) {
  const list = normalizeFiles(files); // 先校验清单，未授权时连 token 都不读

  const token = (process.env.GH_TOKEN || '').trim()
    || readFileSync(TOKEN_FILE, 'utf8').trim();
  if (!/^gh[pousr]_[A-Za-z0-9_]{20,}$/.test(token)) {
    throw new Error('未找到有效 token：请设置 GH_TOKEN 环境变量，或在工作区 .keys/gh_token 写入 PAT');
  }

  let lastErr = null;
  for (let attempt = 1; attempt <= PUSH_RETRY; attempt++) {
    try {
      const r = await publishOnce(msg, token, list);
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
  const msg = (process.argv.find((a) => a.startsWith('--msg=')) || '').split('=').slice(1).join('=') || undefined;
  const files = [];
  for (let i = 0; i < process.argv.length; i++) {
    const hit = /^--files=(.*)$/.exec(process.argv[i]);
    if (hit) files.push(...hit[1].split(',').map((s) => s.trim()).filter(Boolean));
    if (process.argv[i] === '--file' && process.argv[i + 1]) files.push(process.argv[++i]);
  }
  if (!files.length) {
    console.error('[publish_api] 已禁用全目录自动发布：请使用 --files=a.html,b.json 显式指定文件');
    process.exit(2);
  }
  publish(msg, files)
    .then((r) => console.log(JSON.stringify(r)))
    .catch((e) => { console.error('[publish_api] ' + e.message); process.exit(1); });
}
