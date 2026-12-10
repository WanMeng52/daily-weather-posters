#!/usr/bin/env node
/**
 * V5 离线预览：固定种子 + 离线天气 fixture，只写 preview/。
 *
 * 不写 archive/、products/、manifest.json、environment.json、index.html；
 * 不启动 GitHub Actions；不请求网络。输出目录必须在 .gitignore 中。
 *
 *   node scripts/v5_preview.mjs
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { planV5Slot, ROOT, V5_VERSION } from './v5/engine.mjs';

const DATE = '2026-12-10';
const PREVIEW_DIR = join(ROOT, 'preview');
const FIXTURE = {
  temp: 6.4,
  feels: 5.1,
  hum: 78,
  wind: 9,
  max: 8.2,
  min: 4.1,
  code: 3,
  cond: '阴',
};

const SLOTS = [
  { style: { id: 'swiss' }, layout: 'editorial', motif: 'dots' },
  { style: { id: 'constructivism' }, layout: 'diagonal', motif: 'opart' },
  { style: { id: 'oriental-min' }, layout: 'baseline', motif: 'rings' },
];

function ctxFor(slot, school) {
  const idx = String(slot).padStart(3, '0');
  return {
    dateStr: DATE,
    date: '2026.12.10',
    day: '10',
    idx,
    foot: `NO.PREVIEW-${idx} · THU · DECEMBER`,
    sponsor: 'https://afdian.com/a/HJ-9',
    style: SLOTS[slot - 1].style,
    layout: SLOTS[slot - 1].layout,
    motif: SLOTS[slot - 1].motif,
    slot,
    season: 'winter',
    term: '大雪 T+3',
    node: '大雪 · T+3',
    festival: null,
    photo: null,
  };
}

function main() {
  mkdirSync(PREVIEW_DIR, { recursive: true });
  const used = { compositions: new Set(), arts: new Set(), palettes: new Set() };
  const out = [];

  for (let slot = 1; slot <= SLOTS.length; slot++) {
    const style = SLOTS[slot - 1].style;
    const ctx = ctxFor(slot, style);
    const plan = planV5Slot({
      ctx,
      style,
      dateStr: DATE,
      entries: [],
      used,
      wx: FIXTURE,
      weatherSource: 'offline-fixture',
      count: 4,
      maxCandidates: 4,
    });

    if (!plan.chosen) {
      out.push({
        slot,
        style: style.id,
        school: plan.school.id,
        ok: false,
        reason: plan.reason,
        rejected: plan.rejected.map((r) => ({
          variant: r.variant,
          hard: r.hard || [r.error],
        })),
      });
      continue;
    }

    const chosen = plan.chosen;
    const file = join(PREVIEW_DIR, `v502_${DATE.replace(/-/g, '')}-${slot}.html`);
    writeFileSync(file, chosen.html, 'utf8');
    used.compositions.add(chosen.composition);
    used.arts.add(chosen.art.kind);
    used.palettes.add(chosen.palette.id);

    out.push({
      slot,
      style: style.id,
      school: chosen.school.id,
      schoolZh: chosen.school.zh,
      composition: chosen.composition,
      artKind: chosen.art.kind,
      palette: chosen.palette.id,
      variant: chosen.variant,
      titlePx: chosen.typography.size,
      titleLines: chosen.typography.lines,
      score: chosen.score,
      candidates: plan.candidates.length,
      rejected: plan.rejected.map((r) => ({
        variant: r.variant,
        hard: r.hard || [r.error],
      })),
      weather: {
        temp: plan.sig.temp,
        hum: plan.sig.hum,
        wind: plan.sig.wind,
        sky: plan.sig.sky,
        season: plan.sig.season,
        term: plan.sig.term,
      },
      bytes: chosen.html.length,
      file,
      ok: true,
    });
  }

  const summary = {
    engine: V5_VERSION,
    generatedAt: new Date().toISOString(),
    date: DATE,
    fixture: FIXTURE,
    source: 'offline-fixture',
    note: 'V5.0.2 静态结构预览；不是实机视觉验收，也未写入 archive/products/manifest/index。',
    slots: out,
  };
  writeFileSync(join(PREVIEW_DIR, `v502_${DATE.replace(/-/g, '')}-summary.json`), JSON.stringify(summary, null, 2), 'utf8');

  const ok = out.every((o) => o.ok);
  console.log(JSON.stringify(summary, null, 2));
  if (!ok) process.exitCode = 1;
}

main();
