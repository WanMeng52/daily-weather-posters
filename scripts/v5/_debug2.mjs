import { planV5Slot } from './engine.mjs';

const style = { id: 'constructivism' };
const wx = { temp: 6.4, feels: 5.1, hum: 78, wind: 9, max: 8.2, min: 4.1, code: 3, cond: '阴' };
const p = planV5Slot({ ctx: { dateStr: '2026-12-10', style, slot: 2 }, style, dateStr: '2026-12-10', wx, weatherSource: 'fixture' });
for (const c of [...p.candidates, ...p.rejected]) {
  console.log('---', c.variant, c.composition, c.art?.kind, c.hard, 'typo', c.typography?.size, c.typography?.lines);
  for (const b of (c.built?.boxes || [])) console.log('box', b.x, b.y, b.w, b.h, b.tag || '');
  console.log('overlap', c.built?.textOverlap, 'count', c.built?.overlapCount, 'prot', c.built?.protection?.masks?.length, 'score', c.score?.total);
}
