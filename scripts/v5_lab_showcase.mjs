/**
 * V5.2 实验入口：为 6 个重点流派各生成 1 张代表性新构图，供用户在正式网站
 * Gallery 的「实验作品」区直接验收。只写 lab/，不碰 archive/manifest/统计。
 * 固定模拟天气；lab/index.json 明确标记 simulatedWeather。
 * 用法：node scripts/v5_lab_showcase.mjs
 */
import { mkdirSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planV5Slot } from './v5/engine.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'lab', 'posters');
const INDEX = join(ROOT, 'lab', 'index.json');

/* 固定序列：日期、流派、目标图形。模拟天气只影响形态，不参与归档。 */
const PLAN = [
  { date: '2026-11-20', style: 'parametric', zh: '参数化生成艺术', art: 'param-shell', comp: 'graphic-sculpture', wx: { temp: 12, hum: 58, wind: 9, feels: 11, max: 15, min: 8, code: 3, cond: '多云' }, note: '参数化 × 曲面壳体：纬度环线随湿度加密，风力拉伸壳体厚度。' },
  { date: '2026-11-21', style: 'parametric', zh: '参数化生成艺术', art: 'param-terrain', comp: 'minimal-void', wx: { temp: 6, hum: 72, wind: 18, feels: 3, max: 9, min: 2, code: 61, cond: '小雨' }, note: '参数化 × 地貌等高线：降水抬升水位线，风速偏移等高线密度。' },
  { date: '2026-11-22', style: 'risograph', zh: '孔版印刷', art: 'riso-plates', comp: 'editorial-grid', wx: { temp: 9, hum: 64, wind: 7, feels: 8, max: 12, min: 5, code: 3, cond: '多云' }, note: '孔版印刷 × 分色印版：三块印版按温湿度微错位，保留套印不匀的质感。' },
  { date: '2026-11-23', style: 'glassmorphism', zh: '玻璃拟态', art: 'glass-shards', comp: 'graphic-sculpture', wx: { temp: 15, hum: 68, wind: 6, feels: 14, max: 18, min: 11, code: 2, cond: '晴间多云' }, note: '玻璃拟态 × 折光碎片：碎片角度由云量与光照决定，透明度随湿度变化。' },
  { date: '2026-11-24', style: 'oriental-min', zh: '东方极简', art: 'zen-scroll', comp: 'oriental-void', wx: { temp: 4, hum: 55, wind: 5, feels: 2, max: 7, min: 0, code: 1, cond: '晴' }, note: '东方极简 × 立轴长卷：留白与墨色由能见度与温差控制，不下随机噪声。' },
  { date: '2026-11-25', style: 'vaporwave', zh: '蒸汽波', art: 'vapor-horizon', comp: 'editorial-grid', wx: { temp: 20, hum: 75, wind: 11, feels: 20, max: 23, min: 17, code: 3, cond: '多云' }, note: '蒸汽波 × 余晖地平线：色带高度随日落时刻与云量推移，网格随湿度衰减。' },
];

mkdirSync(OUT, { recursive: true });

/* 旧实验文件整组替换，不累积（含 V5.1 遗留的 material_* 实验页）。 */
for (const f of readdirSync(OUT)) {
  if (f.endsWith('.html')) unlinkSync(join(OUT, f));
}

const items = [];
let n = 0;
for (const spec of PLAN) {
  n += 1;
  const idx = 'L' + String(n).padStart(2, '0');
  const style = { id: spec.style, name: spec.zh, zh: spec.zh };
  const ctx = {
    dateStr: spec.date, date: new Date(`${spec.date}T00:00:00Z`), day: spec.date.slice(8),
    idx: 'L' + String(n).padStart(2, '0'), foot: `LAB ${idx}`, sponsor: '',
    slot: 1, season: 'winter', term: '立冬', node: '立冬', festival: '',
    photo: null, pal: {}, treat: '', viz: [], metrics: {},
    style, layout: '', motif: '',
  };
  const r = planV5Slot({
    ctx,
    style,
    dateStr: spec.date,
    entries: [],
    used: {},
    wx: spec.wx,
    weatherSource: 'lab-simulated',
    maxCandidates: 4,
    prefer: { composition: spec.comp, art: spec.art },
  });
  const chosen = r.chosen;
  if (!chosen || chosen.art.kind !== spec.art) {
    console.error(`[LAB] ${spec.style}/${spec.art} 未生成：${r.reason || 'art-mismatch'} (${chosen ? chosen.art.kind : 'none'})`);
    process.exitCode = 1;
    continue;
  }
  const file = `showcase_${spec.date.replace(/-/g, '')}-${spec.style}-${spec.art}.html`;
  writeFileSync(join(OUT, file), chosen.html, 'utf8');
  items.push({
    file,
    src: `lab/posters/${file}`,
    date: spec.date,
    idx,
    slot: 1,
    dailyCount: 1,
    style: spec.style,
    styleName: spec.zh,
    styleZh: spec.zh,
    module: 'WEATHER',
    lab: true,
    simulatedWeather: true,
    composition: chosen.composition,
    art: chosen.art.kind,
    material: chosen.material ? chosen.material.id : null,
    design: chosen.design,
    htmlBytes: chosen.html.length,
    note: `模拟天气 · ${spec.note}`,
  });
  console.log(`[LAB] ${file} · ${chosen.design.school}/${chosen.composition}/${chosen.art.kind} · score ${chosen.score.total}`);
}

if (items.length !== PLAN.length) {
  console.error(`[LAB] 期望 ${PLAN.length} 张，实际 ${items.length} 张，未写入 index.json`);
  process.exit(1);
}

writeFileSync(INDEX, JSON.stringify({
  version: '5.2.0',
  date: PLAN[PLAN.length - 1].date,
  simulatedWeather: true,
  note: '实验作品：仅用于 V5.2 新构图视觉评审，不属于每日归档，不计入作品总数。天气为模拟数据。',
  replacementPolicy: '重新运行 scripts/v5_lab_showcase.mjs 即可整组替换，旧文件不累积。',
  items,
}, null, 1) + '\n', 'utf8');
console.log(`[LAB] lab/index.json · ${items.length} 张（模拟天气，未写入 archive/manifest）`);
