/**
 * HJ-POSTER STUDIO · project serialisation and validation (pure)
 *
 * A Studio project is a plain JSON document. It is the single on-disk format
 * shared by library saves, .json export and .json import, so the validator
 * here is the only gate: unknown fields are dropped, every numeric/colour
 * field goes through the engine normalisers, and imported text is never
 * executed. No DOM and no network — Node tests exercise this directly.
 */

import {
  ALGORITHMS,
  DEFAULT_STYLE,
  SIZE_OPTIONS,
  normalizeColors,
  normalizeImage,
  normalizeParams,
  normalizeRenderMode,
  normalizeSeed,
  normalizeStyle
} from './engine.js?v=4.8.0';

export const PROJECT_FORMAT = 'hj-poster-studio';
export const PROJECT_VERSION = 1;
export const EXPORT_EDGES = [1080, 2048, 3840];
export const MAX_PROJECT_CHARS = 12000000;
export const MAX_PROJECT_IMAGE_CHARS = 4000000;
export const MAX_TITLE_CHARS = 64;
export const MAX_LIBRARY_WORKS = 24;

const DEFAULT_TITLE = 'Untitled Composition';

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanTitle(value) {
  if (typeof value !== 'string') return DEFAULT_TITLE;
  const title = value.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_CHARS);
  return title || DEFAULT_TITLE;
}

function validSize(sizeId) {
  return SIZE_OPTIONS.some((s) => s.id === sizeId) ? sizeId : 'square';
}

/**
 * Pixel dimensions for a real high-resolution re-render.
 * The requested edge always becomes the longer side, so 16:9 output at 3840
 * is 3840×2160 rather than an upscaled screen dump.
 */
export function exportDimensions(aspect, edge) {
  const px = EXPORT_EDGES.includes(Number(edge)) ? Number(edge) : EXPORT_EDGES[0];
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  if (ratio >= 1) {
    return { w: px, h: Math.max(1, Math.round(px / ratio)), edge: px };
  }
  return { w: Math.max(1, Math.round(px * ratio)), h: px, edge: px };
}

function projectBody(state, savedAt) {
  const algo = ALGORITHMS[state.algo] ? state.algo : 'flow';
  const params = normalizeParams(algo, state.paramsByAlgo && state.paramsByAlgo[algo]);
  const colors = normalizeColors(state.colorsByAlgo && state.colorsByAlgo[algo], algo);
  const renderMode = normalizeRenderMode(algo, state.renderModeByAlgo && state.renderModeByAlgo[algo]);
  const style = normalizeStyle(state.style);
  const image = normalizeImage(state.image);
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    savedAt,
    title: cleanTitle(state.title),
    algo,
    seed: normalizeSeed(state.seed),
    size: validSize(state.size),
    params,
    colors,
    renderMode,
    style,
    image: image || null
  };
}

/** Build the canonical JSON project for the current Studio state. */
export function projectFromState(state, now) {
  const stamp = now == null ? Date.now() : Number(now);
  return projectBody(state, new Date(Number.isFinite(stamp) ? stamp : Date.now()).toISOString());
}

/**
 * Parse and normalise a project from JSON text or a stored object.
 * Returns { ok: true, project } or { ok: false, error } — never throws on
 * malformed input and never evaluates imported content.
 */
export function parseProject(source) {
  let raw = source;
  if (typeof source === 'string') {
    if (source.length > MAX_PROJECT_CHARS) {
      return { ok: false, error: '工程文件过大（上限约 12 MB）' };
    }
    try {
      raw = JSON.parse(source);
    } catch (err) {
      return { ok: false, error: '工程文件不是有效的 JSON' };
    }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: '工程文件结构无效' };
  }
  if (raw.format !== PROJECT_FORMAT) {
    return { ok: false, error: '不是 HJ-POSTER Studio 工程文件' };
  }
  if (raw.version !== PROJECT_VERSION) {
    return { ok: false, error: '工程版本不受支持（需要 v' + PROJECT_VERSION + '）' };
  }
  if (!ALGORITHMS[raw.algo]) {
    return { ok: false, error: '工程包含未知算法' };
  }

  const image = normalizeImage(raw.image);
  if (raw.image != null && !image) {
    return { ok: false, error: '工程内嵌图片无效、缺少尺寸或超过 4 MB 上限' };
  }
  if (image && image.dataUrl.length > MAX_PROJECT_IMAGE_CHARS) {
    return { ok: false, error: '工程内嵌图片过大（上限约 4 MB）' };
  }

  const project = projectBody(
    {
      algo: raw.algo,
      title: raw.title,
      seed: raw.seed,
      size: raw.size,
      paramsByAlgo: { [raw.algo]: raw.params },
      colorsByAlgo: { [raw.algo]: raw.colors },
      renderModeByAlgo: { [raw.algo]: raw.renderMode },
      style: raw.style,
      image: image || null
    },
    typeof raw.savedAt === 'string' ? raw.savedAt : new Date(0).toISOString()
  );

  if (JSON.stringify(project).length > MAX_PROJECT_CHARS) {
    return { ok: false, error: '工程数据过大（上限约 12 MB）' };
  }
  return { ok: true, project };
}

/** Canonical JSON text (pretty printed) for .json downloads and storage. */
export function serialiseProject(project) {
  return JSON.stringify(project, null, 2);
}

export function projectCharSize(project) {
  try {
    return JSON.stringify(project).length;
  } catch (err) {
    return 0;
  }
}

// Re-exported so callers can build a valid default style without importing
// the engine a second time.
export { DEFAULT_STYLE };
