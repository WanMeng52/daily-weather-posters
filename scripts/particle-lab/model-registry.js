/* HJ.FORM V8.4.0 — one catalogue for the left model rail, HUD MODEL
   selector, voice/API/keyboard switches and finger gestures. The renderer
   still has four pipelines (terrain / atmosphere / urban / mobius); the
   three atmospheric forms are preserved as first-class catalogue entries so
   callers never need to know that HELIX, LIQUID and V4.9 share a shader. */

export const MODEL_REGISTRY = Object.freeze([
  Object.freeze({ id: 'pavilion', mode: 'pavilion', form: null, label: 'PAVILION', name: 'PAVILION FIELD', ordinal: '00' }),
  Object.freeze({ id: 'mobius', mode: 'mobius', form: null, label: 'MÖBIUS', name: 'MÖBIUS FIELD', ordinal: '01' }),
  Object.freeze({ id: 'urban', mode: 'urban', form: null, label: 'URBAN', name: 'URBAN FIELD / CHANGSHA', ordinal: '02' }),
  Object.freeze({ id: 'terrain', mode: 'terrain', form: null, label: 'TERRAIN', name: 'TERRAIN RELIEF', ordinal: '03' }),
  Object.freeze({ id: 'helix', mode: 'atmosphere', form: 'helix', label: 'HELIX', name: 'HELIX CURTAIN', ordinal: '04' }),
  Object.freeze({ id: 'liquid', mode: 'atmosphere', form: 'liquid', label: 'LIQUID', name: 'LIQUID FIELD', ordinal: '05' }),
  Object.freeze({ id: 'legacy', mode: 'atmosphere', form: 'legacy', label: 'V4.9', name: 'V4.9 ORIGINAL FORM', ordinal: '06' })
]);

export const MODEL_IDS = Object.freeze(MODEL_REGISTRY.map(model => model.id));
export const DEFAULT_MODEL_ID = 'terrain';

const MODEL_BY_ID = new Map(MODEL_REGISTRY.map(model => [model.id, model]));

/** Resolve a catalogue id, an old ?mode= value or an old atmospheric form. */
export function resolveModelId(value) {
  const raw = String(value == null ? '' : value).trim().toLowerCase()
    .replace(/ö/g, 'o').replace(/[^a-z0-9]/g, '');
  const aliases = {
    pavilion: 'pavilion', pavilionfield: 'pavilion', pavilionstructure: 'pavilion', jiegou: 'pavilion',
    mobius: 'mobius', mobiusfield: 'mobius',
    urban: 'urban', urbanfield: 'urban', changsha: 'urban',
    terrain: 'terrain', earthrelief: 'terrain',
    helix: 'helix', helixcurtain: 'helix',
    liquid: 'liquid', liquidfield: 'liquid',
    legacy: 'legacy', v49: 'legacy', original: 'legacy',
    atmosphere: 'helix', atmospheric: 'helix', atmos: 'helix'
  };
  return aliases[raw] || null;
}

export function modelFor(value) {
  const id = resolveModelId(value);
  return id ? MODEL_BY_ID.get(id) : null;
}

/** Backwards-compatible lookup from the renderer's mode + form pair. */
export function modelIdForMode(mode, form) {
  if (mode === 'atmosphere') return resolveModelId(form) || 'helix';
  return modelFor(mode)?.id || DEFAULT_MODEL_ID;
}

/** Registry-driven cycling. Direction may be +1/-1 (or any integer). */
export function nextModelId(current, direction = 1) {
  const id = resolveModelId(current) || DEFAULT_MODEL_ID;
  const index = MODEL_IDS.indexOf(id);
  const step = Number.isFinite(Number(direction)) ? Math.trunc(Number(direction)) : 1;
  return MODEL_IDS[(index + step + MODEL_IDS.length * 1000) % MODEL_IDS.length];
}

export function modelEngineOptions(value) {
  const model = modelFor(value) || MODEL_BY_ID.get(DEFAULT_MODEL_ID);
  return { mode: model.mode, form: model.form };
}
