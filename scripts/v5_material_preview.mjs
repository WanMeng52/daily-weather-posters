/**
 * V5.1 素材系统离线预览：为 4 个接入流派各生成 1 张同日海报（不写 archive）。
 * 用法：node scripts/v5_material_preview.mjs
 * 输出：preview/materials/*.html + index.html + summary.json（preview/ 已 gitignore）
 */
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planV5Slot } from './v5/engine.mjs';
import { materialPlan } from './v5/materials.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'preview', 'materials');
const DATE = process.env.PREVIEW_DATE || '2026-12-11';
const WX = {
  temp: 24, hum: 62, wind: 12, feels: 25, max: 28, min: 19,
  code: 3, cond: '多云',
};
const STYLES = ['risograph', 'constructivism', 'editorial', 'glitch-art'];

// 预览保持离线：不触发任何网络请求。外部素材分支与「抓取失败回落」
// 由 scripts/v5/materials_test.mjs 覆盖；真实外部素材只在每日生成时按需启用。
const REMOTE = null;

mkdirSync(OUT, { recursive: true });
const summary = [];

for (const styleId of STYLES) {
  const plan = materialPlan(styleId);
  const r = planV5Slot({
    ctx: { dateStr: DATE, slot: 1, idx: '001', day: DATE.slice(-2), city: '深圳' },
    style: { id: styleId, name: styleId, zh: styleId },
    dateStr: DATE,
    entries: [],
    used: {},
    wx: WX,
    weatherSource: 'offline-preview',
    maxCandidates: 4,
    remoteMaterial: REMOTE,
  });
  const chosen = r.chosen;
  if (!chosen) {
    console.error(`[V5.1] ${styleId} 无候选：${r.reason}`);
    continue;
  }
  const bestMat = r.candidates
    .filter((c) => c.material)
    .sort((a, b) => b.score.total - a.score.total)[0] || null;
  // 人工预览优先展示「带素材的候选」；若当日择优结果是纯排版，也照实标出。
  const shown = chosen.material ? chosen : (bestMat || chosen);
  const file = `material_${DATE.replace(/-/g, '')}-${styleId}.html`;
  writeFileSync(join(OUT, file), shown.html, 'utf8');
  const withMat = r.candidates.filter((c) => c.material);
  summary.push({
    style: styleId,
    file: `materials/${file}`,
    plan: plan && plan.id,
    chosen: `${chosen.composition}/${chosen.art.kind}`,
    shown: `${shown.composition}/${shown.art.kind}`,
    chosenHasMaterial: Boolean(chosen.material),
    composition: shown.composition,
    art: shown.art.kind,
    score: shown.score.total,
    material: shown.material ? {
      id: shown.material.id,
      role: shown.material.role,
      category: shown.material.category,
      treatment: shown.material.treatment,
      source: shown.material.attribution?.source,
      safe: shown.report.material?.safe,
      coverage: shown.report.material?.coverage,
      attribution: shown.material.attribution,
    } : null,
    candidateMaterials: withMat.map((c) => ({
      id: c.material.id, role: c.material.role, treatment: c.material.treatment, score: c.score.total,
    })),
    htmlBytes: shown.html.length,
    remote: Boolean(REMOTE),
  });
  console.log(`[PREVIEW] ${file} · 择优 ${chosen.composition}/${chosen.art.kind}${chosen.material ? '' : '（无图）'} · 展示 ${shown.composition}/${shown.art.kind} · material=${shown.material ? shown.material.id : 'none'} · ${shown.html.length}B`);
}

writeFileSync(join(OUT, 'summary.json'), JSON.stringify({ date: DATE, remote: Boolean(REMOTE), styles: summary }, null, 2), 'utf8');

const links = summary.map((s) => `<li><a href="${s.file}">${s.style}</a> — ${s.composition} / ${s.art} — material: ${s.material ? `${s.material.id} (${s.material.role}, ${s.material.treatment}, ${s.material.source})` : 'none'} — score ${s.score}</li>`).join('\n');
writeFileSync(join(OUT, 'index.html'), `<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8">
<title>V5.1 素材系统离线预览 · ${DATE}</title>
<body style="background:#0b0b0c;color:#eee;font:14px/1.7 system-ui;padding:32px;max-width:900px;margin:0 auto">
<h1 style="font-size:20px">V5.1 素材系统 · ${DATE} 离线预览</h1>
<p style="color:#999">外部素材分支：${REMOTE ? `启用（${REMOTE.path}，来源 Unsplash）` : '未启用'}；文件仅用于人工查看，不写入 archive。</p>
<ol>${links}</ol>
</body></html>`, 'utf8');

console.log(`[DONE] ${summary.length} 张 → preview/materials/index.html`);
