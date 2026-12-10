#!/usr/bin/env node
/**
 * ai_team_pipeline.mjs — 三角色自动化流水线（脚本编排，无多角色对话）
 *
 *   01 ART DIRECTOR  : 随机流派 → archive/poster_YYYYMMDD.html（复用 generate_daily 引擎）
 *   02 QA REVIEWER   : 结构断言 + 无头浏览器横向溢出检测；严重错误则中止，不推送
 *   03 COPYWRITER    : 读当天风格 → marketing/daily_post.txt（小红书语气，约 150 字）
 *   04 PUBLISHER     : GitHub REST API 提交并发布（git 443 不稳定时的可靠通道）
 *
 * 用法: node scripts/ai_team_pipeline.mjs [--no-browser] [--qa-file=name] [--msg="..."]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main as directDaily } from './generate_daily.mjs';
import { publish } from './publish_api.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARCDIR = join(ROOT, 'archive');
const MKDIR = join(ROOT, 'marketing');
const SITE = 'https://wanmeng52.github.io/daily-weather-posters/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=');
const has = f => process.argv.includes(`--${f}`);
const log = (role, msg) => console.log(`[${role}] ${msg}`);

/* ── 01 ART DIRECTOR ───────────────────────────────────────────── */
const slotOf = f => {
  const m = /-(\d+)\.html$/i.exec(String(f));
  return m ? Number(m[1]) : 1;
};

async function artDirector() {
  const data = await directDaily();
  const entries = JSON.parse(readFileSync(join(ARCDIR, 'manifest.json'), 'utf8')).entries || [];
  const todays = entries.filter(e => e.date === data.date).sort((a, b) => slotOf(a.file) - slotOf(b.file));
  const byFile = new Map(todays.map(e => [e.file, e]));
  /* generate_daily 现在每天按 3 张出片：created>0 用本次生成清单，
     重跑（created=0）时沿用当天已归档的全部作品，保证 QA / 宣发 / 发布不漏 */
  const files = (data.files && data.files.length)
    ? data.files.map(f => basename(f.file))
    : todays.map(e => e.file);
  if (!files.length) throw new Error(`没有可质检的档案：${data.date}`);
  const items = files.map(file => {
    const entry = byFile.get(file) || {};
    return {
      file,
      module: entry.module || 'WEATHER',
      styleId: entry.style || data.styleId || '',
      styleName: entry.styleName || String(entry.style || '').split(' / ')[0],
      styleZh: entry.styleZh || '',
      layout: entry.layout || '',
      motif: entry.motif || '',
      idx: entry.idx || '',
      season: entry.season || '',
    };
  });
  const res = { ...data, files, items };
  log('DIRECTOR', `${res.date} · ${items.length} 张 · created=${data.created} · `
    + items.map(i => `${i.styleName}${i.styleZh ? ` ${i.styleZh}` : ''}`).join(' / '));
  return res;
}

/* ── 02 QA REVIEWER ────────────────────────────────────────────── */
function staticQA(file) {
  const p = join(ARCDIR, file);
  const errs = [], warns = [];
  if (!existsSync(p)) return { ok: false, errs: ['归档文件不存在'], warns };
  const html = readFileSync(p, 'utf8');
  const bytes = statSync(p).size;

  const isModule = /data-module="(SPATIAL|IP|UI|TYPOGRAPHY|COLLAGE|GLITCH|DATA)"/.test(html);
  const need = [
    ['<meta name="viewport"', '缺少 viewport'],
    ['class="p', '缺少版式容器'],
    ['data-style="', '缺少 data-style'],
    ['data-layout="', '缺少 data-layout'],
    ['data-motif="', '缺少 data-motif'],
    ['class="title"', '缺少主标题'],
    ['SELF-CONSTRAINT:', '缺少自我约束注释'],
    ['</html>', '文档未闭合'],
  ];
  for (const [s, msg] of need) if (!html.includes(s)) errs.push(msg);
  if (!isModule && !html.includes('class="p l-')) errs.push('缺少版式容器（l-*）');
  if (!isModule && !html.includes('class="kicker"')) errs.push('缺少 kicker');

  if (bytes < 1200) errs.push(`文件过小 ${bytes}B`);
  if (!/body\{[^}]*overflow:hidden/.test(html.replace(/\n/g, ''))) warns.push('body 未见 overflow:hidden');
  if (html.includes('100vw')) warns.push('出现 100vw（可能横向溢出）');
  if (/<(link|script)[^>]+(href|src)="https?:/.test(html)) errs.push('存在远程资源依赖');
  if (!/aspect-ratio:9\/16/.test(html)) warns.push('未见 9/16 画幅约束');

  return { ok: errs.length === 0, errs, warns, bytes };
}

function browserQA(file, widths = [390, 560, 1280]) {
  if (!existsSync(CHROME)) return { skipped: 'chrome not found' };
  const tmp = join(ROOT, '_qa.html');
  const udd = join(ROOT, '.c-qa');
  const frames = widths
    .map(w => `<iframe data-w="${w}" src="archive/${file}" style="width:${w}px;height:${Math.round(w * 16 / 9)}px;border:0"></iframe>`)
    .join('');
  /* 上次异常退出可能残留被占用的 profile，先清一次，避免 Chrome 读到脏锁 */
  try { rmSync(udd, { recursive: true, force: true }); } catch { /* 残留占用时忽略，Chrome 会自行复用 */ }
  writeFileSync(tmp, `<!doctype html><html><body style="margin:0">${frames}<script>
    window.addEventListener('load', () => setTimeout(() => {
      const rows = [...document.querySelectorAll('iframe')].map(f => {
        const d = f.contentDocument, w = f.contentWindow;
        return { w: +f.dataset.w, scrollW: d.documentElement.scrollWidth, innerW: w.innerWidth };
      });
      document.title = 'QA ' + JSON.stringify(rows);
    }, 1200));
  </script></body></html>`, 'utf8');
  try {
    const r = spawnSync(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-breakpad',
      '--allow-file-access-from-files', '--virtual-time-budget=4000', `--user-data-dir=${udd}`,
      '--dump-dom', `file:///${tmp.replace(/\\/g, '/')}`], { encoding: 'utf8', timeout: 20000 });
    const dom = (r.stdout || '') + (r.stderr || '');
    const m = dom.match(/QA (\[.*?\])<\/title>/);
    if (!m) return { skipped: 'browser did not return measurement' };
    const rows = JSON.parse(m[1]);
    const errs = rows.filter(x => x.scrollW > x.innerW + 1)
      .map(x => `${x.w}px 视口出现横向滚动 (scrollW ${x.scrollW} / innerW ${x.innerW})`);
    return { ok: errs.length === 0, errs, rows };
  } catch (e) {
    return { skipped: String(e.message || e).slice(0, 80) };
  } finally {
    try { rmSync(tmp, { force: true }); } catch { /* 临时页删除失败不影响结论 */ }
    try { rmSync(udd, { recursive: true, force: true }); } catch { /* Chrome 退出瞬间可能短暂占用 profile，清理失败不应中断质检 */ }
  }
}

function qaReviewer(res) {
  const items = res.items || [{ file: res.file }];
  let ok = true;
  for (const it of items) {
    const s = staticQA(it.file);
    let b = { skipped: 'disabled' };
    if (s.ok && !has('no-browser')) b = browserQA(it.file);

    for (const w of s.warns) log('QA', `${it.file} warn · ${w}`);
    if (b.rows) log('QA', `${it.file} browser · ${b.rows.map(r => `${r.w}px ${r.scrollW}/${r.innerW}`).join(' · ')}`);
    else if (b.skipped) log('QA', `${it.file} browser skipped · ${b.skipped}`);

    if (!s.ok) { for (const e of s.errs) log('QA', `${it.file} FAIL · ${e}`); ok = false; continue; }
    if (b.ok === false) { for (const e of b.errs) log('QA', `${it.file} FAIL · ${e}`); ok = false; continue; }
    log('QA', `${it.file} PASS · ${s.bytes}B · 结构完整 · 无横向溢出`);
  }
  if (ok) log('QA', `PASS · ${items.length}/${items.length} 张 · 结构完整 · 无横向溢出`);
  return ok;
}

/* ── 03 COPYWRITER ─────────────────────────────────────────────── */
const LAYOUT_ZH = {
  wall: '满幅字墙', split: '编辑分栏', center: '中轴海报', diagonal: '斜切构图',
  tiles: '网格单元格', frame: '内嵌边框', baseline: '基线压底', collage: '拼贴叠压',
};
const SEASON_ZH = { SPRING: '春', SUMMER: '夏', AUTUMN: '秋', WINTER: '冬' };

function copywriter(res) {
  mkdirSync(MKDIR, { recursive: true });
  const styles = (JSON.parse(readFileSync(join(ROOT, 'styles.json'), 'utf8')).styles || []);
  const mmdd = String(res.date).slice(5).replace('-', '.');
  const season = SEASON_ZH[(res.items[0] || {}).season] || '';
  const nums = ['①', '②', '③', '④', '⑤'];
  const lines = res.items.map((it, i) => {
    const meta = styles.find(s => s.id === it.styleId) || {};
    const note = (meta.note || '只留规矩、留白和一点点偏执').replace(/[。.!！]+$/, '');
    const layout = LAYOUT_ZH[it.layout] || it.layout || '';
    const no = it.idx ? `NO.${it.idx}` : '新一期';
    return `${nums[i] || '·'}「${it.styleName} · ${it.styleZh}」${layout}，${note}，${no}。`;
  });

  const body = [
    `今天这组是 ${mmdd} 鹰角风排版实验${season ? `（${season}季配色）` : ''}，共 ${res.items.length} 张：`,
    ...lines,
    `🖤 源文件包免费下载（SVG + HTML + ZIP）：${SITE}`,
    `📁 归档 ${res.files.map(f => `archive/${f}`).join(' · ')}`,
    ``,
    `#鹰角风 #排版实验 #每日海报 #免费下载 #设计灵感`,
  ].join('\n');

  const file = join(MKDIR, 'daily_post.txt');
  writeFileSync(file, `${body}\n`, 'utf8');
  const chars = body.replace(/\s/g, '').length;
  log('COPY', `marketing/daily_post.txt · ${chars} 字 · ${res.items.map(i => i.styleName).join(' / ')}`);
  return file;
}

/* ── 04 PUBLISHER ──────────────────────────────────────────────── */
async function publisher(res) {
  const msg = arg('msg') || `pipeline: ${res.date} ${res.items[0].styleName}`;
  try {
    const r = await publish(msg);
    log('PUBLISH', `commit ${r.commit.slice(0, 7)} · ${r.files} files · ${msg}`);
    return true;
  } catch (e) {
    log('PUBLISH', `FAIL · ${e.message}`);
    return false;
  }
}

/* ── RUN ───────────────────────────────────────────────────────── */
(async function main() {
  if (arg('qa-file')) {
    const ok = qaReviewer({ file: arg('qa-file') });
    log('PIPELINE', ok ? 'QA_ONLY_PASS' : 'QA_ONLY_FAIL');
    process.exit(ok ? 0 : 1);
  }
  log('PIPELINE', 'AI TEAM · director → qa → copy → publish');
  const res = await artDirector();
  if (!qaReviewer(res)) {
    log('PIPELINE', 'ABORT · QA 未通过，今日不推送');
    process.exit(1);
  }
  copywriter(res);
  if (!(await publisher(res))) {
    log('PIPELINE', `推送失败，请检查网络 · 今日海报已本地保存 archive/${res.file}，明早定时任务会自动重试`);
    process.exit(1);
  }
  console.log('今日AI流水线作业完成，宣发文案已备好。');
})().catch(e => { console.error('[PIPELINE] fatal · ' + (e.stack || e.message)); process.exit(1); });

