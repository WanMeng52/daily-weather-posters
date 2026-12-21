/* HJ.FORM V1.2 — shared PAVILION model catalogue.
 * Both entries feed the same PAVILION vertex program and particle renderer.
 * `procedural` is the original HJ.FORM pavilion; `timber` is the third-party
 * Innerscene CC0 sample, kept separate so its authorship stays explicit.
 */
import { PAVILION_PARTS as PROCEDURAL_PARTS, samplePavilionParticles as sampleProcedural } from './pavilion.js?v=8500';
import { TIMBER_PARTS, TIMBER_META, sampleTimberPavilionParticles } from './timber-pavilion.js?v=8600';

export const PAVILION_MODELS = Object.freeze({
  procedural: Object.freeze({
    id: 'procedural',
    parts: PROCEDURAL_PARTS,
    meta: null,
    sample: sampleProcedural,
    // Linear-light RGB: the exact original PAVILION uniform values.
    siteColor: Object.freeze([0.25, 0.36, 0.44]),
    colors: Object.freeze([
      Object.freeze([0.63, 0.78, 0.98]), Object.freeze([0.37, 0.52, 0.69]),
      Object.freeze([0.49, 0.61, 0.72]), Object.freeze([0.23, 0.34, 0.45]),
      Object.freeze([0.82, 0.70, 0.53]), Object.freeze([0.36, 0.74, 0.82])
    ])
  }),
  timber: Object.freeze({
    id: 'timber',
    parts: TIMBER_PARTS,
    meta: TIMBER_META,
    sample: sampleTimberPavilionParticles,
    // Linear-light palette tuned for a clear, paper-white timber drawing.
    siteColor: Object.freeze([0.16, 0.23, 0.30]),
    colors: Object.freeze([
      Object.freeze([0.74, 0.82, 0.90]), Object.freeze([0.66, 0.57, 0.44]),
      Object.freeze([0.48, 0.61, 0.73]), Object.freeze([0.72, 0.61, 0.45]),
      Object.freeze([0.42, 0.39, 0.35]), Object.freeze([0.50, 0.67, 0.69])
    ])
  })
});

export function pavilionModelFor(value) {
  return value === 'timber' ? PAVILION_MODELS.timber : PAVILION_MODELS.procedural;
}

export { TIMBER_META, TIMBER_PARTS };
