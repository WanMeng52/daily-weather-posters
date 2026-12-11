/**
 * HJ-POSTER STUDIO · renderers
 *
 * Two projections of the same scene:
 *   paintScene()  → Canvas 2D (screen preview and PNG export)
 *   sceneToSVG()  → standalone SVG string (vector export)
 *
 * Both are pure: they never read layout, never mutate the scene.
 * Scene coordinates are art units (height = 1, width = aspect), so a single
 * scene renders consistently at any pixel size.
 *
 * Stroke widths are stored in "pixels at a 1000 px reference height" so the
 * same path keeps the same optical weight on screen, in PNG export and in SVG.
 */

export const STROKE_REFERENCE = 1000;

/** Convert a scene stroke width to device pixels for a given render height. */
export function strokeWidthFor(width, pixelHeight) {
  return Math.max(0.1, width * (pixelHeight / STROKE_REFERENCE));
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

const SVG_HEIGHT = STROKE_REFERENCE;

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function paintScene(ctx, scene, width, height) {
  if (!ctx || !scene || !scene.paths) return;

  const scale = height;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = scene.colors.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let p = 0; p < scene.paths.length; p++) {
    const path = scene.paths[p];
    const lines = path.lines;
    if (!lines || !lines.length) continue;

    ctx.beginPath();
    for (let l = 0; l < lines.length; l++) {
      const line = lines[l];
      if (!line.length) continue;
      ctx.moveTo(line[0][0] * scale, line[0][1] * scale);
      for (let i = 1; i < line.length; i++) {
        ctx.lineTo(line[i][0] * scale, line[i][1] * scale);
      }
      if (path.closed) ctx.closePath();
    }

    if (path.fill) {
      ctx.globalAlpha = path.alpha;
      ctx.fillStyle = scene.colors[path.fill] || scene.colors.ink;
      ctx.fill();
    }
    if (path.stroke) {
      ctx.globalAlpha = path.alpha;
      ctx.strokeStyle = scene.colors[path.stroke] || scene.colors.ink;
      ctx.lineWidth = strokeWidthFor(path.width, scale);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

export function sceneToSVG(scene) {
  if (!scene || !scene.paths) throw new Error('sceneToSVG: invalid scene');

  const H = SVG_HEIGHT;
  const W = round2(scene.aspect * SVG_HEIGHT);
  const label = 'HJ-POSTER Studio — ' + scene.nameEn + ' / seed ' + scene.seed;

  const out = [];
  out.push(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + scene.size.w +
      '" height="' + scene.size.h + '" viewBox="0 0 ' + W + ' ' + H +
      '" role="img" aria-label="' + escapeAttr(label) + '">'
  );
  out.push('<rect width="' + W + '" height="' + H + '" fill="' + scene.colors.bg + '"/>');

  for (let p = 0; p < scene.paths.length; p++) {
    const path = scene.paths[p];
    let d = '';
    for (let l = 0; l < path.lines.length; l++) {
      const line = path.lines[l];
      if (!line.length) continue;
      d += 'M' + round2(line[0][0] * H) + ' ' + round2(line[0][1] * H);
      for (let i = 1; i < line.length; i++) {
        d += 'L' + round2(line[i][0] * H) + ' ' + round2(line[i][1] * H);
      }
      if (path.closed) d += 'Z';
    }
    if (!d) continue;

    const fill = path.fill ? scene.colors[path.fill] : 'none';
    const stroke = path.stroke ? scene.colors[path.stroke] : 'none';
    const attrs = [
      'd="' + d + '"',
      'fill="' + fill + '"',
      'stroke="' + stroke + '"',
      'stroke-width="' + round2(strokeWidthFor(path.width, H)) + '"',
      'stroke-linecap="round"',
      'stroke-linejoin="round"',
      'opacity="' + round2(path.alpha * 1000) / 1000 + '"'
    ];
    out.push('<path ' + attrs.join(' ') + '/>');
  }

  out.push('</svg>');
  return out.join('\n');
}
