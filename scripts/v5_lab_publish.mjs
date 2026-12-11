/**
 * V5.1.2 — 把实验海报发布到站点内 lab/ 目录。
 *
 * 读取 scripts/v5_material_preview.mjs 产出的 preview/materials/summary.json，
 * 固定 4 个文件复制到 lab/posters/ 并写 lab/index.json。每次发布先清空
 * lab/posters/，旧的实验文件不会累积；正式 archive/、manifest.json、
 * 首页日更与塔罗数据完全不参与。
 *
 * 用法：node scripts/v5_lab_publish.mjs
 * 前置：node scripts/v5_material_preview.mjs（离线、确定性）
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'preview', 'materials');
const OUT = join(ROOT, 'lab');
const POSTERS = join(OUT, 'posters');

const VERSION = '5.1.2';
const ORDER = ['risograph', 'constructivism', 'editorial', 'glitch-art'];
const NOTES = {
  risograph: '孔版印刷 × 摄影叠印：网点与双色遮罩保留素材明暗层次。',
  constructivism: '构成主义 × 海报化处理：几何轴线切分摄影主体。',
  editorial: '杂志编辑 × 建筑天际线：大图压版，信息层级让位于影像。',
  'glitch-art': '故障艺术 × RGB 位移：满版素材参与画面结构而非装饰。',
};

function fail(message) {
  console.error('[LAB] ' + message);
  process.exit(1);
}

if (!existsSync(join(SRC, 'summary.json'))) {
  fail('缺少 preview/materials/summary.json，请先运行 node scripts/v5_material_preview.mjs');
}

const summary = JSON.parse(readFileSync(join(SRC, 'summary.json'), 'utf8'));
const byStyle = new Map((summary.styles || []).map((s) => [s.style, s]));

const manifesto = JSON.parse(readFileSync(join(ROOT, 'manifesto.json'), 'utf8'));
const styleMeta = new Map((manifesto.styles || []).map((s) => [s.id, s]));

rmSync(POSTERS, { recursive: true, force: true });
mkdirSync(POSTERS, { recursive: true });

const items = [];
const missing = [];

ORDER.forEach((style, i) => {
  const row = byStyle.get(style);
  if (!row || !existsSync(join(SRC, row.file))) {
    missing.push(style);
    return;
  }
  const file = `material_20261211-${style}.html`;
  copyFileSync(join(SRC, row.file), join(POSTERS, file));
  const meta = styleMeta.get(style) || {};
  items.push({
    file,
    src: 'lab/posters/' + file,
    date: summary.date,
    idx: 'L' + String(i + 1).padStart(2, '0'),
    slot: i + 1,
    dailyCount: ORDER.length,
    style,
    styleName: meta.name || style,
    styleZh: meta.zh || '',
    module: 'WEATHER',
    lab: true,
    simulatedWeather: true,
    composition: row.composition || '',
    art: row.art || '',
    material: row.material ? row.material.id : null,
    materialTreatment: row.material ? row.material.treatment : null,
    materialSource: row.material ? row.material.attribution?.source : null,
    htmlBytes: row.htmlBytes || 0,
    note: NOTES[style] || '',
  });
});

if (missing.length) fail('素材实验缺失流派：' + missing.join(', ') + '（请重新生成预览）');

const doc = {
  version: VERSION,
  date: summary.date,
  simulatedWeather: true,
  note: '实验作品：仅用于素材系统视觉评审，不属于每日归档，不计入作品总数。天气为模拟数据。',
  replacementPolicy: '重新运行 scripts/v5_material_preview.mjs 与 scripts/v5_lab_publish.mjs 即可整组替换，旧文件不累积。',
  items,
};

writeFileSync(join(OUT, 'index.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8');
console.log('[LAB] ' + items.length + ' 件 → lab/posters/ + lab/index.json (v' + VERSION + ')');
