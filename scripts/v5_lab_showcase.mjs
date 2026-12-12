/**
 * V5.3 实验入口：在 V5.2 的 6 张实验作品之上，追加 9 张覆盖四类新视觉语言的
 * 作品（参数化曲面 / 气象流场 / 空间地貌 / 摄影拼贴），供用户在正式网站
 * Gallery 的「实验作品」区直接验收。只写 lab/，不碰 archive/manifest/统计。
 * 固定模拟天气；lab/index.json 明确标记 simulatedWeather。
 * 用法：node scripts/v5_lab_showcase.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planV5Slot } from './v5/engine.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'lab', 'posters');
const INDEX = join(ROOT, 'lab', 'index.json');

/* 追加序列：每条都带真实风向/降水/云量，让形态而不只是颜色随天气变化。 */
const PLAN = [
  {
    date: '2026-12-01', style: 'parametric', zh: '参数化生成艺术', art: 'param-shell',
    comp: 'graphic-sculpture', direction: '参数化曲面',
    wx: { temp: 20, hum: 88, wind: 26, windDeg: 210, precip: 0, cloudCover: 88, feels: 19, max: 22, min: 17, code: 3, cond: '阴' },
    note: '高湿 + 强风：壳体截面加密、扭转角拉大，底部基底椭圆被风压得扁平。',
  },
  {
    date: '2026-12-02', style: 'parametric', zh: '参数化生成艺术', art: 'param-ribbon',
    comp: 'graphic-sculpture', direction: '参数化曲面',
    wx: { temp: 4, hum: 32, wind: 14, windDeg: 300, precip: 0, cloudCover: 10, feels: 1, max: 7, min: 1, code: 1, cond: '晴' },
    note: '干冷晴朗：低湿度收窄带宽、减少卷曲，丝带以更陡的俯角穿过画面。',
  },
  {
    date: '2026-12-03', style: 'parametric', zh: '参数化生成艺术', art: 'param-flow',
    comp: 'graphic-sculpture', direction: '气象流场',
    wx: { temp: 16, hum: 92, wind: 22, windDeg: 140, precip: 1.2, cloudCover: 94, feels: 15, max: 18, min: 13, code: 61, cond: '小雨' },
    note: '暖湿 + 东南风：流线密度最高，涡旋被风场拖成斜向，汇点偏移到画面下三分之一。',
  },
  {
    date: '2026-12-04', style: 'parametric', zh: '参数化生成艺术', art: 'param-flow',
    comp: 'minimal-void', direction: '气象流场',
    wx: { temp: -2, hum: 40, wind: 4, windDeg: 20, precip: 0, cloudCover: 45, feels: -5, max: 1, min: -6, code: 2, cond: '晴间多云' },
    note: '干冷静风：流线稀疏而克制，方向场几乎笔直，靠局部汇聚而非噪点制造张力。',
  },
  {
    date: '2026-12-05', style: 'parametric', zh: '参数化生成艺术', art: 'param-terrain',
    comp: 'graphic-sculpture', direction: '空间地貌',
    wx: { temp: 8, hum: 96, wind: 18, windDeg: 160, precip: 5.6, cloudCover: 100, feels: 6, max: 10, min: 7, code: 63, cond: '雨' },
    note: '高湿强降水：地形起伏被抬高，等高线层级加密，剖切面露出湿润的深色岩层。',
  },
  {
    date: '2026-12-06', style: 'parametric', zh: '参数化生成艺术', art: 'param-strata',
    comp: 'minimal-void', direction: '空间地貌',
    wx: { temp: -4, hum: 52, wind: 9, windDeg: 340, precip: 0.4, cloudCover: 70, feels: -8, max: -2, min: -7, code: 71, cond: '小雪' },
    note: '低温小雪：层积更薄更密，风向把层缘推向一侧，温度压低整块地层的振幅。',
  },
  {
    date: '2026-12-07', style: 'risograph', zh: '孔版印刷', art: 'photo-collage',
    comp: 'modular-collage', direction: '摄影拼贴',
    wx: { temp: 18, hum: 60, wind: 8, windDeg: 90, precip: 0, cloudCover: 25, feels: 18, max: 21, min: 15, code: 1, cond: '晴' },
    note: '晴朗低云量：两块裁切面板，暖橙双色调压在高对比建筑照片上，半调网点只落在前景。',
  },
  {
    date: '2026-12-08', style: 'risograph', zh: '孔版印刷', art: 'photo-collage',
    comp: 'editorial-grid', direction: '摄影拼贴',
    wx: { temp: 11, hum: 84, wind: 21, windDeg: 190, precip: 3.4, cloudCover: 92, feels: 9, max: 13, min: 9, code: 61, cond: '小雨' },
    note: '湿雨 + 南风：四块面板错位旋转，冷青与暖橙双色套印偏位，边缘留出实验裁切缺口。',
  },
  {
    date: '2026-12-09', style: 'risograph', zh: '孔版印刷', art: 'photo-collage',
    comp: 'minimal-void', direction: '摄影拼贴',
    wx: { temp: 6, hum: 74, wind: 12, windDeg: 260, precip: 0, cloudCover: 65, feels: 4, max: 9, min: 4, code: 3, cond: '多云' },
    note: '阴天漫射光：三块面板垂直错落，素材保持可辨识的城市结构，网点作为印刷层而非滤镜。',
  },
];

mkdirSync(OUT, { recursive: true });

/* 保留历史实验作品：只追加，不删除旧文件，不覆盖正式归档。 */
let old = [];
if (existsSync(INDEX)) {
  try {
    const prev = JSON.parse(readFileSync(INDEX, 'utf8'));
    old = (prev.items || []).filter((it) => it && it.file && existsSync(join(OUT, it.file)));
  } catch (err) {
    console.error(`[LAB] 旧 index.json 无法读取，按空历史继续：${err.message}`);
  }
}

const fresh = [];
let n = old.length;
for (const spec of PLAN) {
  n += 1;
  const idx = 'L' + String(n).padStart(2, '0');
  const style = { id: spec.style, name: spec.zh, zh: spec.zh };
  const ctx = {
    dateStr: spec.date, date: new Date(`${spec.date}T00:00:00Z`), day: spec.date.slice(8),
    idx, foot: `LAB ${idx}`, sponsor: '',
    slot: 1, season: 'winter', term: '大雪', node: '大雪', festival: '',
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
  fresh.push({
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
    direction: spec.direction,
    composition: chosen.composition,
    art: chosen.art.kind,
    material: chosen.material ? chosen.material.id : null,
    design: chosen.design,
    htmlBytes: chosen.html.length,
    note: `模拟天气 · ${spec.note}`,
  });
  console.log(`[LAB] ${file} · ${chosen.design.school}/${chosen.composition}/${chosen.art.kind} · ${chosen.material ? chosen.material.id : 'no-material'} · score ${chosen.score.total}`);
}

if (fresh.length !== PLAN.length) {
  console.error(`[LAB] 期望新增 ${PLAN.length} 张，实际 ${fresh.length} 张，未写入 index.json`);
  process.exit(1);
}

const items = [...old, ...fresh];
writeFileSync(INDEX, JSON.stringify({
  version: '5.3.0',
  date: PLAN[PLAN.length - 1].date,
  simulatedWeather: true,
  note: '实验作品：V5.2 六张基础实验 + V5.3 九张四方向深化（曲率/流场/地貌/摄影拼贴），仅用于视觉评审，不属于每日归档，不计入作品总数。天气为模拟数据。',
  replacementPolicy: '重新运行 scripts/v5_lab_showcase.mjs 只追加本次 9 张并保留既有历史；不删除旧实验作品。',
  directions: ['参数化曲面', '气象流场', '空间地貌', '摄影拼贴'],
  items,
}, null, 1) + '\n', 'utf8');
console.log(`[LAB] lab/index.json · 历史 ${old.length} + 新增 ${fresh.length} = ${items.length} 张（模拟天气，未写入 archive/manifest）`);
