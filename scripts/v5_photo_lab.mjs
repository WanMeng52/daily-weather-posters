#!/usr/bin/env node
/**
 * V5.4 摄影融合 — 独立 lab 预览（不写 archive / manifest / products）。
 * 用法：node scripts/v5_photo_lab.mjs [输出目录]
 * 输出：晴 / 阴 / 雨 × editorial / collage / computational = 9 张自包含 HTML
 *       + SUMMARY.json（含模拟天气、方向、素材授权与体积）。
 * 注意：这里的天气为离线 fixture，海报带 “LAB · 模拟天气” 角标，禁止进入正式归档。
 */
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { planV5Slot, V5_VERSION, SLOT_DIRECTIONS } from './v5/engine.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, process.argv[2] || join('preview', 'v54'));
const DATE = '2026-12-13';
const WEATHERS = {
  sunny: {
    label: '晴', wx: { temp: 24, feels: 26, hum: 62, wind: 12, max: 28, min: 19, code: 0, cond: '晴' },
    styles: ['swiss', 'risograph', 'parametric'],
    palette: '晴 · 高空通透',
  },
  cloudy: {
    label: '阴', wx: { temp: 20, feels: 20, hum: 71, wind: 9, max: 23, min: 17, code: 3, cond: '阴' },
    styles: ['arch-space', 'avant-collage', 'op-art'],
    palette: '阴 · 低反差灰',
  },
  rain: {
    label: '雨', wx: { temp: 17, feels: 16, hum: 89, wind: 19, max: 19, min: 15, code: 63, cond: '雨' },
    styles: ['oriental-min', 'constructivism', 'futurism'],
    palette: '雨 · 湿冷深调',
  },
};

const BANNER = '<div data-lab-badge="simulated" style="position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;'
  + 'padding:5px 8px;background:#111;color:#fff;font:10px/1.3 ui-monospace,monospace;letter-spacing:.12em;'
  + 'text-align:center;pointer-events:none;opacity:.86">LAB · 模拟天气（非正式归档）· __W__</div>';

function planFor(weatherKey, def, slot, styleId, used) {
  const direction = Object.keys(SLOT_DIRECTIONS)[slot - 1];
  const ctx = {
    dateStr: DATE, slot, idx: String(slot).padStart(3, '0'), day: DATE.slice(-2), city: '长沙',
    style: { id: styleId }, lab: true,
  };
  return {
    weatherKey, direction, styleId,
    result: planV5Slot({
      ctx,
      style: { id: styleId, name: styleId, zh: styleId },
      dateStr: DATE,
      entries: [],
      used,
      wx: def.wx,
      weatherSource: 'lab-simulated',
      maxCandidates: 4,
      direction,
    }),
  };
}

function materialRecord(mat) {
  if (!mat) return null;
  return {
    id: mat.id, role: mat.role, treatment: mat.treatment, kind: mat.kind, file: mat.file,
    attribution: {
      source: mat.attribution.source,
      license: mat.attribution.license,
      photoId: mat.attribution.photoId,
      author: mat.attribution.author,
      authorNote: mat.attribution.authorNote,
      pageUrl: mat.attribution.pageUrl,
    },
  };
}

function main() {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });

  const summary = {
    engine: V5_VERSION,
    lab: true,
    simulatedWeather: true,
    date: DATE,
    note: '模拟天气 fixture，仅用于视觉验收；未写入 archive / manifest / products。',
    generatedAt: new Date().toISOString(),
    posters: [],
  };

  for (const [weatherKey, def] of Object.entries(WEATHERS)) {
    const used = { compositions: new Set(), arts: new Set(), materials: new Set(), signatures: [] };
    for (let slot = 1; slot <= 3; slot += 1) {
      const styleId = def.styles[slot - 1];
      const { result } = planFor(weatherKey, def, slot, styleId, used);
      const entry = {
        weather: weatherKey, weatherLabel: def.label, paletteHint: def.palette,
        slot, direction: Object.keys(SLOT_DIRECTIONS)[slot - 1], style: styleId,
        simulatedWeather: true,
        ok: Boolean(result.chosen),
      };
      if (!result.chosen) {
        entry.error = result.reason || 'no-qualified-candidate';
        entry.directionFallback = result.directionFallback || null;
        summary.posters.push(entry);
        console.error(`[LAB-FAIL] ${weatherKey} slot${slot} ${styleId} ${entry.error}`);
        continue;
      }
      const c = result.chosen;
      used.compositions.add(c.composition);
      used.arts.add(c.art.kind);
      if (c.material) used.materials.add(c.material.id);
      if (c.signature) used.signatures.push(c.signature);

      const banner = BANNER.replace('__W__', `${def.label} · slot ${slot} · ${entry.direction}`);
      const html = c.html.replace(/<body([^>]*)>/i, (m, attrs) => `<body${attrs} data-lab-simulated="1">${banner}`);
      const file = `${weatherKey}-slot${slot}-${entry.direction}.html`;
      writeFileSync(join(OUT, file), html, 'utf8');

      entry.file = file;
      entry.bytes = Buffer.byteLength(html, 'utf8');
      entry.composition = c.composition;
      entry.art = c.art.kind;
      entry.school = c.school.id;
      entry.score = c.score.total;
      entry.directionFallback = result.directionFallback || null;
      entry.material = materialRecord(c.material);
      entry.titlePx = c.typography.size;
      entry.safe = Boolean(c.report.textBoundary);
      entry.hard = c.report.hard;
      summary.posters.push(entry);
      console.log(`[LAB] ${weatherKey.padEnd(6)} ${entry.direction.padEnd(13)} ${c.composition}/${c.art.kind} ${entry.bytes}B ${c.material ? c.material.role : 'no-material'}`);
    }
  }

  summary.count = summary.posters.filter((p) => p.ok).length;
  summary.failed = summary.posters.filter((p) => !p.ok).length;
  writeFileSync(join(OUT, 'SUMMARY.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log(`[LAB] ${summary.count}/9 posters → ${OUT}`);
  if (summary.failed) process.exitCode = 1;
}

main();
