import { planV5Slot } from './engine.mjs';

const style = { id: 'swiss' };
const ctx = { dateStr: '2026-12-10', style, slot: 1 };
const wx = { temp: 6.4, feels: 5.1, hum: 78, wind: 9, max: 8.2, min: 4.1, code: 3, cond: '阴' };
const p1 = planV5Slot({ ctx, style, dateStr: '2026-12-10', entries: [], wx, weatherSource: 'fixture' });
console.log('d1', p1.chosen?.composition, p1.chosen?.art.kind, p1.chosen?.palette.id, p1.reason);
const entries = [{ date: '2026-12-10', style: 'swiss', layout: p1.chosen.composition, motif: p1.chosen.art.kind, palette: p1.chosen.palette.id }];
const p2 = planV5Slot({ ctx: { ...ctx, dateStr: '2026-12-11', slot: 1 }, style, dateStr: '2026-12-11', entries, wx, weatherSource: 'fixture' });
console.log('d2', p2.chosen?.composition, p2.chosen?.art.kind, p2.chosen?.palette.id, p2.reason, 'fallback', p2.fallback);
for (const c of p2.candidates) console.log('cand', c.variant, c.composition, c.art.kind, c.score.total, c.hard);
for (const r of p2.rejected) console.log('rej', r.variant, r.composition, r.art?.kind, r.hard || r.error);
