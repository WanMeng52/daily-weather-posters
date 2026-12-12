import { planV5Slot, measureLine } from './engine.mjs';

const style = { id: 'swiss' };
const wx = { temp: 6.4, feels: 5.1, hum: 78, wind: 9, max: 8.2, min: 4.1, code: 3, cond: '阴' };
const p = planV5Slot({ ctx: { dateStr: '2026-12-10', style, slot: 1 }, style, dateStr: '2026-12-10', wx, weatherSource: 'fixture' });
const c = p.chosen;
console.log(c.composition, c.typography.size, c.typography.lines, 'boxW', c.typography.boxW, 'fits', c.typography.fits, 'width', c.typography.width, 'tracking', c.typography.tracking, 'bias', c.typography.bias);
for (const l of c.typography.lines) {
  console.log(l, measureLine(l, c.typography.size, c.typography.family, c.typography.tracking, c.typography.bias));
}
