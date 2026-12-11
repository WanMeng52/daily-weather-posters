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
 * The studio style adds a width multiplier, a composition scale around the
 * frame centre and a global opacity — applied here only, so scene coordinates
 * and determinism stay untouched.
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

/** Parse #rgb/#rrggbb into [r,g,b] (falls back to black). */
export function hexToRgb(hex) {
  let value = String(hex || '').trim().replace(/^#/, '');
  if (value.length === 3) value = value.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(value)) return [0, 0, 0];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ];
}

function rgbToHex(rgb) {
  return '#' + rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('');
}

/** Blend `a` toward `b` by t (0 → a, 1 → b). */
export function mixHex(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = Math.max(0, Math.min(1, Number(t) || 0));
  return rgbToHex([ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k]);
}

function styleOf(scene) {
  const style = scene.style || {};
  return {
    strokeScale: Number.isFinite(style.strokeScale) ? style.strokeScale : 1,
    opacity: Number.isFinite(style.opacity) ? style.opacity : 1,
    frameScale: Number.isFinite(style.frameScale) ? style.frameScale : 1
  };
}

/** Frame transform in scene units, applied identically to Canvas and SVG. */
function viewRect(scene) {
  const k = styleOf(scene).frameScale;
  const cx = scene.aspect / 2;
  const cy = 0.5;
  return { k, x: cx * (1 - k), y: cy * (1 - k), w: scene.aspect * k, h: k };
}

function paintImage(ctx, scene, width, height) {
  const image = scene.image;
  if (!image || !image.el) return;
  const rect = viewRect(scene);
  const rx = rect.x * height;
  const ry = rect.y * height;
  const rw = rect.w * height;
  const rh = rect.h * height;
  const iw = image.width;
  const ih = image.height;
  if (!rw || !rh) return;
  const cover = image.fit === 'cover';
  const fit = cover ? Math.max(rw / iw, rh / ih) : Math.min(rw / iw, rh / ih);
  const w = iw * fit;
  const h = ih * fit;
  const x = rx + (rw - w) / 2;
  const y = ry + (rh - h) / 2;

  ctx.save();
  if (cover) {
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
  }
  ctx.globalAlpha = image.opacity;
  ctx.drawImage(image.el, x, y, w, h);
  ctx.restore();
}

function colorOf(scene, key, shade) {
  const base = scene.colors[key] || scene.colors.ink;
  if (shade == null || !Number.isFinite(Number(shade))) return base;
  // shade 1 = full colour, 0 = background; keeps solid faces legible on dark grounds.
  return mixHex(base, scene.colors.bg, 1 - Math.max(0, Math.min(1, Number(shade))));
}

export function paintScene(ctx, scene, width, height) {
  if (!ctx || !scene || !scene.paths) return;

  const scale = height;
  const style = styleOf(scene);
  const rect = viewRect(scene);
  const mapX = (x) => (rect.x + (x / scene.aspect) * rect.w) * scale;
  const mapY = (y) => (rect.y + y * rect.h) * scale;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = scene.colors.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (scene.image && scene.image.layer === 'back') paintImage(ctx, scene, width, height);

  for (let p = 0; p < scene.paths.length; p++) {
    const path = scene.paths[p];
    const lines = path.lines;
    if (!lines || !lines.length) continue;

    ctx.beginPath();
    for (let l = 0; l < lines.length; l++) {
      const line = lines[l];
      if (!line.length) continue;
      ctx.moveTo(mapX(line[0][0]), mapY(line[0][1]));
      for (let i = 1; i < line.length; i++) {
        ctx.lineTo(mapX(line[i][0]), mapY(line[i][1]));
      }
      if (path.closed) ctx.closePath();
    }

    const alpha = Math.max(0, Math.min(1, path.alpha * style.opacity));
    if (path.fill) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colorOf(scene, path.fill, path.fillShade);
      ctx.fill();
    }
    if (path.stroke) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = colorOf(scene, path.stroke, path.strokeShade);
      ctx.lineWidth = strokeWidthFor(path.width * style.strokeScale, scale);
      ctx.stroke();
    }
  }

  if (scene.image && scene.image.layer === 'front') paintImage(ctx, scene, width, height);

  ctx.globalAlpha = 1;
  ctx.restore();
}

function svgImage(scene, W, H) {
  const image = scene.image;
  if (!image) return null;
  const rect = viewRect(scene);
  const x = round2(rect.x * H);
  const y = round2(rect.y * H);
  const w = round2(rect.w * H);
  const h = round2(rect.h * H);
  const mode = image.fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet';
  return (
    '<image href="' + escapeAttr(image.dataUrl) + '" x="' + x + '" y="' + y +
    '" width="' + w + '" height="' + h +
    '" preserveAspectRatio="' + mode + '" opacity="' + round2(image.opacity) + '"/>'
  );
}

export function sceneToSVG(scene) {
  if (!scene || !scene.paths) throw new Error('sceneToSVG: invalid scene');

  const H = SVG_HEIGHT;
  const W = round2(scene.aspect * SVG_HEIGHT);
  const label = 'HJ-POSTER Studio — ' + scene.nameEn + ' / seed ' + scene.seed;
  const style = styleOf(scene);

  const out = [];
  out.push(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + scene.size.w +
      '" height="' + scene.size.h + '" viewBox="0 0 ' + W + ' ' + H +
      '" role="img" aria-label="' + escapeAttr(label) + '">'
  );
  out.push('<rect width="' + W + '" height="' + H + '" fill="' + scene.colors.bg + '"/>');

  const back = scene.image && scene.image.layer === 'back' ? svgImage(scene, W, H) : null;
  if (back) out.push(back);

  const rect = viewRect(scene);
  const mapX = (x) => round2((rect.x + (x / scene.aspect) * rect.w) * H);
  const mapY = (y) => round2((rect.y + y * rect.h) * H);

  for (let p = 0; p < scene.paths.length; p++) {
    const path = scene.paths[p];
    let d = '';
    for (let l = 0; l < path.lines.length; l++) {
      const line = path.lines[l];
      if (!line.length) continue;
      d += 'M' + mapX(line[0][0]) + ' ' + mapY(line[0][1]);
      for (let i = 1; i < line.length; i++) {
        d += 'L' + mapX(line[i][0]) + ' ' + mapY(line[i][1]);
      }
      if (path.closed) d += 'Z';
    }
    if (!d) continue;

    const fill = path.fill ? colorOf(scene, path.fill, path.fillShade) : 'none';
    const stroke = path.stroke ? colorOf(scene, path.stroke, path.strokeShade) : 'none';
    const attrs = [
      'd="' + d + '"',
      'fill="' + fill + '"',
      'stroke="' + stroke + '"',
      'stroke-width="' + round2(strokeWidthFor(path.width * style.strokeScale, H)) + '"',
      'stroke-linecap="round"',
      'stroke-linejoin="round"',
      'opacity="' + round2(path.alpha * style.opacity * 1000) / 1000 + '"'
    ];
    out.push('<path ' + attrs.join(' ') + '/>');
  }

  const front = scene.image && scene.image.layer === 'front' ? svgImage(scene, W, H) : null;
  if (front) out.push(front);

  out.push('</svg>');
  return out.join('\n');
}
