#!/usr/bin/env node
/**
 * ai_team_pipeline.mjs — 纯 Node 自动化流水线（脚本编排，无多角色对话）
 *
 *   01 ART DIRECTOR  : 纯代码生成 archive/poster_YYYYMMDD.html 并更新 manifest（复用 generate_daily 引擎）
 *   02 COPYWRITER    : 读当天风格 → marketing/daily_post.txt（小红书语气，约 150 字）
 *   03 PUBLISHER     : 提交并发布到 GitHub（REST API 通道）
 *
 * 不依赖 Chrome / puppeteer / 无头浏览器 / 截图，不做环境检查。
 *
 * 用法: node scripts/ai_team_pipeline.mjs [--msg="..."]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main as directDaily } from './generate_daily.mjs';
import { publish } from './publish_api.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARCDIR = join(ROOT, 'archive');
const MKDIR = join(ROOT, 'marketing');
const SITE = 'https://wanmeng52.github.io/daily-weather-posters/';
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=');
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
  /* generate_daily 每天按 3 张出片：created>0 用本次生成清单，
     重跑（created=0）时沿用当天已归档的全部作品，保证宣发与发布不漏 */
  const files = (data.files && data.files.length)
    ? data.files.map(f => basename(f.file))
    : todays.map(e => e.file);
  if (!files.length) throw new Error(`没有可发布的档案：${data.date}`);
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

/* ── 02 COPYWRITER ─────────────────────────────────────────────── */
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

/* ── 03 PUBLISHER ──────────────────────────────────────────────── */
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
  log('PIPELINE', 'AI TEAM · director → copy → publish（纯 Node，无浏览器）');
  const res = await artDirector();
  copywriter(res);
  if (!(await publisher(res))) {
    log('PIPELINE', `推送失败，请检查网络 · 今日海报已本地保存 ${res.files.map(f => `archive/${f}`).join(' · ')}，下次定时任务会自动重试`);
    process.exit(1);
  }
  console.log('今日AI流水线作业完成，宣发文案已备好。');
})().catch(e => { console.error('[PIPELINE] fatal · ' + (e.stack || e.message)); process.exit(1); });
