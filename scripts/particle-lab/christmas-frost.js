/* Christmas 9010 — edge rime refraction.
   A 5×5 gaussian soft-ice bed plus crisp cached frost ferns. Every sample
   lives inside the small 256px edge patches; the centre is untouched.
   One cached draw per ~18fps, no per-frame objects, textures or gradients. */

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);
const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function makeIceTextures() {
  const size = 256;
  const make = () => { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; };
  const crisp = make(), soft = make(), blur = make();
  const c = crisp.getContext('2d'), s = soft.getContext('2d'), b = blur.getContext('2d');
  const rand = seeded(0x9007);
  for (let i = 0; i < 12; i += 1) {
    const cx = size * (0.12 + rand() * 0.76), cy = size * (0.12 + rand() * 0.76);
    const rad = 22 + rand() * 38, arms = 5 + (i % 2);
    const a0 = rand() * TAU;
    c.save(); c.translate(cx, cy); c.rotate(a0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (let a = 0; a < arms; a += 1) {
      const ang = a * TAU / arms, len = rad * (0.72 + rand() * 0.3), dx = Math.cos(ang), dy = Math.sin(ang);
      for (const pass of [0, 1]) {
        c.beginPath(); c.moveTo(0, 0); c.lineTo(dx * len, dy * len);
        for (let k = 1; k <= 3; k += 1) {
          const f = 0.23 + k * 0.19, px = dx * len * f, py = dy * len * f;
          for (const side of [-1, 1]) {
            const tw = len * (0.32 - k * 0.06);
            c.moveTo(px, py); c.lineTo(px + Math.cos(ang + side * 0.86) * tw, py + Math.sin(ang + side * 0.86) * tw);
          }
        }
        c.strokeStyle = pass ? 'rgba(244,251,255,.78)' : 'rgba(159,215,240,.28)';
        c.lineWidth = pass ? 1.05 : 3.6; c.stroke();
      }
    }
    c.beginPath(); c.arc(0, 0, 2.2, 0, TAU); c.fillStyle = 'rgba(255,255,255,.92)'; c.fill();
    c.restore();
  }
  const gx = crisp.getContext('2d');
  s.drawImage(crisp, 0, 0);
  /* Separable 5-tap gaussian, baked once over this 256px edge patch only. */
  const kernel = [1, 4, 6, 4, 1], pixels = gx.getImageData(0, 0, size, size).data;
  const horizontal = new Uint8ClampedArray(pixels.length), vertical = new Uint8ClampedArray(pixels.length);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const out = (y * size + x) * 4;
    for (let c = 0; c < 4; c += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) sum += pixels[(y * size + Math.min(size - 1, Math.max(0, x + k))) * 4 + c] * kernel[k + 2];
      horizontal[out + c] = Math.round(sum / 16);
    }
  }
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const out = (y * size + x) * 4;
    for (let c = 0; c < 4; c += 1) {
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) sum += horizontal[(Math.min(size - 1, Math.max(0, y + k)) * size + x) * 4 + c] * kernel[k + 2];
      vertical[out + c] = Math.round(sum / 16);
    }
  }
  const bed = b.createImageData(size, size); bed.data.set(vertical); b.putImageData(bed, 0, 0);
  s.clearRect(0, 0, size, size);
  s.globalAlpha = 0.62; s.drawImage(blur, 0, 0); s.globalAlpha = 1;
  // Tiny refraction glints on a separate cached layer.
  const glint = make(); const q = glint.getContext('2d');
  for (let i = 0; i < 28; i += 1) {
    const x = rand() * size, y = rand() * size, r = 0.7 + rand() * 1.8;
    q.fillStyle = i % 3 ? 'rgba(225,246,255,.65)' : 'rgba(255,247,224,.7)';
    q.beginPath(); q.moveTo(x, y - r * 2); q.lineTo(x + r, y); q.lineTo(x, y + r * 2); q.lineTo(x - r, y); q.closePath(); q.fill();
  }
  return { size, soft, crisp, glint, memo: { k: kernel } };
}

export function createChristmasFrost(options) {
  const opts = options || {}, canvas = opts.canvas;
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  let ctx = null;
  try { ctx = canvas.getContext('2d', { alpha: true, desynchronized: true }); } catch (err) { ctx = null; }
  if (!ctx) return null;
  const reduced = !!opts.reduced, mobile = !!opts.mobile;
  const patches = [
    [0.025, 0.12, 0.85, 0.1, 16], [0.975, 0.16, 0.9, -0.35, 17],
    [0.02, 0.56, 0.8, 0.42, 19], [0.98, 0.59, 0.78, -0.2, 15],
    [0.13, 0.9, 0.72, -0.45, 18], [0.87, 0.91, 0.78, 0.3, 17],
    [0.32, 0.035, 0.58, 0.15, 20], [0.68, 0.035, 0.56, -0.3, 21]
  ];
  let cssW = 1, cssH = 1, dpr = 1, disposed = false, draws = 0, clock = 0, acc = 1;
  let strength = clamp(Number(opts.strength) || 1, 0.35, 1.35);
  let tex = null;
  try { tex = makeIceTextures(); } catch (err) { tex = null; }
  let glowTop = null, glowBottom = null, glowLeft = null, glowRight = null;
  /* 9010 — phones get four small, sharp corner ferns and no full-width wash:
     the old five large radial patches + screen gradients veiled the sky. */
  const mobilePatches = [
    [0.035, 0.17, 0.48, 0.22, 18], [0.965, 0.16, 0.44, -0.3, 17],
    [0.045, 0.87, 0.42, 0.35, 19], [0.96, 0.86, 0.42, -0.25, 16]
  ];
  const list = mobile ? mobilePatches : patches;

  function buildGradients() {
    glowTop = ctx.createLinearGradient(0, 0, 0, cssH * 0.17);
    glowTop.addColorStop(0, 'rgba(190,226,241,.20)'); glowTop.addColorStop(0.38, 'rgba(180,218,238,.08)'); glowTop.addColorStop(1, 'rgba(180,218,238,0)');
    glowBottom = ctx.createLinearGradient(0, cssH, 0, cssH * 0.82);
    glowBottom.addColorStop(0, 'rgba(190,226,241,.22)'); glowBottom.addColorStop(0.42, 'rgba(180,218,238,.07)'); glowBottom.addColorStop(1, 'rgba(180,218,238,0)');
    glowLeft = ctx.createLinearGradient(0, 0, cssW * 0.10, 0);
    glowLeft.addColorStop(0, 'rgba(176,216,238,.15)'); glowLeft.addColorStop(1, 'rgba(176,216,238,0)');
    glowRight = ctx.createLinearGradient(cssW, 0, cssW * 0.90, 0);
    glowRight.addColorStop(0, 'rgba(176,216,238,.15)'); glowRight.addColorStop(1, 'rgba(176,216,238,0)');
  }

  function draw() {
    if (disposed) return;
    draws += 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, cssW, cssH);
    if (!tex) return;
    if (!mobile && glowTop) {
      ctx.fillStyle = glowTop; ctx.fillRect(0, 0, cssW, cssH * 0.17);
      ctx.fillStyle = glowBottom; ctx.fillRect(0, cssH * 0.82, cssW, cssH * 0.18);
      ctx.fillStyle = glowLeft; ctx.fillRect(0, 0, cssW * 0.10, cssH);
      ctx.fillStyle = glowRight; ctx.fillRect(cssW * 0.90, 0, cssW * 0.10, cssH);
    }
    const base = Math.min(cssW, cssH) * (mobile ? 0.36 : 0.40);
    ctx.globalCompositeOperation = mobile ? 'source-over' : 'screen';
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i], cyc = reduced ? 0.48 : ((clock / p[4] + i * 0.137) % 1);
      const breathe = reduced ? 0.88 : 0.86 + 0.14 * Math.sin(clock * 0.72 + i * 1.7);
      const env = smooth(cyc / 0.24) * (1 - smooth((cyc - 0.74) / 0.26)) * breathe * strength;
      if (env <= 0.01) continue;
      const s = base * p[2] * (0.94 + 0.06 * env);
      ctx.save();
      ctx.translate(cssW * p[0], cssH * p[1]);
      ctx.rotate(p[3] + (reduced ? 0 : Math.sin(clock * 0.11 + i) * 0.025));
      if (!mobile) {
        ctx.globalAlpha = env * 0.5; ctx.drawImage(tex.soft, -s / 2, -s / 2, s, s);
      }
      ctx.globalAlpha = env * (mobile ? 0.52 : 0.62); ctx.drawImage(tex.crisp, -s / 2, -s / 2, s, s);
      ctx.globalAlpha = env * (mobile ? 0.32 : 0.38); ctx.drawImage(tex.glint, -s / 2, -s / 2, s, s);
      ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function resize(w, h) {
    if (disposed) return;
    cssW = Math.max(1, Math.floor(Number(w) || (typeof window !== 'undefined' ? window.innerWidth : 1)));
    cssH = Math.max(1, Math.floor(Number(h) || (typeof window !== 'undefined' ? window.innerHeight : 1)));
    const raw = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    dpr = Math.min(raw, mobile ? 1.5 : 1.25);
    const px = cssW * cssH * dpr * dpr;
    if (px > 1600000) dpr *= Math.sqrt(1600000 / px);
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    if (!mobile) buildGradients();
    draw();
  }

  function update(dt) {
    if (disposed || reduced) return;
    const step = clamp(Number(dt) || 0, 0, 0.06);
    clock += step; acc += step;
    if (acc < (mobile ? 1 / 10 : 1 / 18)) return;
    acc = 0; draw();
  }

  function setStrength(value) {
    strength = clamp(Number(value) || 1, 0.35, 1.35);
    if (reduced || disposed) draw();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (err) { /* ignore */ }
    tex = null; glowTop = glowBottom = glowLeft = glowRight = null;
  }

  function getDebug() {
    return {
      type: 'edge-frost-refraction', texture: 'cached-ice-patches', gaussian: '5-tap gaussian bed',
      patchSize: 256, patches: list.length, active: list.length, reduced, mobile, dpr,
      strength: +strength.toFixed(2), draws, canvasWidth: canvas.width, canvasHeight: canvas.height
    };
  }

  resize(opts.width, opts.height);
  return { resize, update, dispose, draw, setStrength, getDebug };
}
