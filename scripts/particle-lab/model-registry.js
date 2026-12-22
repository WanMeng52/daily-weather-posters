/* HJ.FORM V8.8.1 — one catalogue, two levels. The registry keeps every
   renderer form (nothing is removed from the engine); MODEL_GROUPS is the
   small top-level rail used by the shell, keyboard, voice and gestures. */

export const MODEL_REGISTRY = Object.freeze([
  Object.freeze({ id: 'pavilion', mode: 'pavilion', form: null, group: 'city', label: 'PAVILION', name: 'PAVILION FIELD', ordinal: '00' }),
  Object.freeze({ id: 'mobius', mode: 'mobius', form: null, group: 'fluid', label: 'MÖBIUS', name: 'MÖBIUS FIELD', ordinal: '01' }),
  Object.freeze({ id: 'urban', mode: 'urban', form: null, group: 'city', label: 'URBAN', name: 'URBAN FIELD / CHANGSHA', ordinal: '02' }),
  Object.freeze({ id: 'terrain', mode: 'terrain', form: null, group: 'earth', label: 'TERRAIN', name: 'TERRAIN RELIEF', ordinal: '03' }),
  Object.freeze({ id: 'earth', mode: 'terrain', form: null, group: 'earth', label: 'EARTH', name: 'EARTH GLOBE', ordinal: '03B' }),
  Object.freeze({ id: 'helix', mode: 'atmosphere', form: 'helix', group: 'fluid', label: 'HELIX', name: 'HELIX CURTAIN', ordinal: '04' }),
  Object.freeze({ id: 'liquid', mode: 'atmosphere', form: 'liquid', group: 'fluid', label: 'LIQUID', name: 'LIQUID FIELD', ordinal: '05' }),
  Object.freeze({ id: 'legacy', mode: 'atmosphere', form: 'legacy', group: 'fluid', label: 'V4.9', name: 'V4.9 ORIGINAL FORM', ordinal: '06' }),
  Object.freeze({ id: 'christmas', mode: 'christmas', form: null, group: 'christmas', label: 'NOËL', name: 'CHRISTMAS TREE FIELD', ordinal: '07' })
]);

export const MODEL_IDS = Object.freeze(MODEL_REGISTRY.map(model => model.id));
export const DEFAULT_MODEL_ID = 'terrain';

export const MODEL_GROUPS = Object.freeze([
  Object.freeze({ id: 'earth', label: 'EARTH', name: '地球 / 地形', modelIds: Object.freeze(['earth', 'terrain']) }),
  Object.freeze({ id: 'city', label: 'CITY', name: '建筑 / 城市', modelIds: Object.freeze(['urban', 'pavilion']) }),
  Object.freeze({ id: 'fluid', label: 'FLUID', name: '抽象流体', modelIds: Object.freeze(['helix', 'liquid', 'legacy', 'mobius']) }),
  Object.freeze({ id: 'christmas', label: 'XMAS', name: '圣诞树', modelIds: Object.freeze(['christmas']) })
]);

const MODEL_BY_ID = new Map(MODEL_REGISTRY.map(model => [model.id, model]));
const GROUP_BY_ID = new Map(MODEL_GROUPS.map(group => [group.id, group]));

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
    christmas: 'christmas', noel: 'christmas', noël: 'christmas', xmas: 'christmas', tree: 'christmas', xmastree: 'christmas',
    atmosphere: 'helix', atmospheric: 'helix', atmos: 'helix',
    earth: 'earth', city: 'urban', fluid: 'helix', experiment: 'helix', abstract: 'helix'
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

/** A top-level mode resolves to its group (never to a stale atmospheric form). */
export function modelGroup(value) {
  const key = String(value == null ? '' : value).trim().toLowerCase();
  if (GROUP_BY_ID.has(key)) return GROUP_BY_ID.get(key);
  const id = resolveModelId(value) || DEFAULT_MODEL_ID;
  return GROUP_BY_ID.get(MODEL_BY_ID.get(id).group) || GROUP_BY_ID.get('earth');
}

export function modelsInGroup(value) {
  return modelGroup(value).modelIds.map(id => MODEL_BY_ID.get(id));
}

/** Keyboard / voice / finger gestures cycle the four top-level entries. */
export function nextTopModelId(current, direction = 1) {
  const group = modelGroup(current);
  const index = MODEL_GROUPS.indexOf(group);
  const step = Number.isFinite(Number(direction)) ? Math.trunc(Number(direction)) : 1;
  const next = MODEL_GROUPS[(index + step + MODEL_GROUPS.length * 1000) % MODEL_GROUPS.length];
  return next.modelIds[0];
}

/** Internal sub-form loop for a group (HELIX → LIQUID → V4.9 → MÖBIUS). */
export function nextGroupModelId(current, direction = 1) {
  const group = modelGroup(current);
  const id = resolveModelId(current) || group.modelIds[0];
  const index = Math.max(0, group.modelIds.indexOf(id));
  const step = Number.isFinite(Number(direction)) ? Math.trunc(Number(direction)) : 1;
  return group.modelIds[(index + step + group.modelIds.length * 1000) % group.modelIds.length];
}

export function modelEngineOptions(value) {
  const model = modelFor(value) || MODEL_BY_ID.get(DEFAULT_MODEL_ID);
  return { mode: model.mode, form: model.form };
}
