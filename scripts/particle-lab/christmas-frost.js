/* Christmas 9005 — edge frost garden.
   A small Canvas2D strata: every fern-crystal cluster owns a seeded six-fold
   arm layout, then fades in, grows, rests, melts and respawns elsewhere on
   the frame edges. No timers, no rAF, no per-frame object or gradient churn;
   the host engine calls update(dt) from its one render loop. */

const TAU = Math.PI * 2;
const ARMS = 6;
const SEGMENT_STRIDE = 4;
const SEGMENTS_PER_ARM = 7;

function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function smooth(v) { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); }
function easeOut(t) { const u = 1 - clamp(t, 0, 1); return 1 - u * u * u; }

export function createChristmasFrost(options) {
  const opts = options || {};
  const canvas = opts.canvas;
  if (!canvas || typeof canvas.getContext !== 'function') return null;
  let ctx = null;
  try { ctx = canvas.getContext('2d', { alpha: true, desynchronized: true }); } catch (err) { ctx = null; }
  if (!ctx) return null;

  const reduced = !!opts.reduced;
  const mobile = !!opts.mobile;
  const count = reduced ? 3 : (mobile ? 4 : 6);
  const anchors = [
    [0.070, 0.245], [0.930, 0.245], [0.060, 0.755],
    [0.940, 0.755], [0.028, 0.500], [0.972, 0.500]
  ];
  let cssW = 1;
  let cssH = 1;
  let dpr = 1;
  let acc = 0;
  let disposed = false;
  let draws = 0;
  let clock = 0;
  let layoutCursor = 0;

  const clusters = [];
  for (let i = 0; i < count; i += 1) {
    clusters.push({
      x: 0, y: 0, radius: 60, age: 0, life: 10, delay: 0,
      rotation: 0, spin: 0.01, seed: 0.5, alpha: 0.34,
      segments: new Float32Array(ARMS * SEGMENTS_PER_ARM * SEGMENT_STRIDE),
      dots: new Float32Array(6 * 3),
      active: false
    });
  }

  function buildCluster(c, initialIndex) {
    const minSide = Math.min(cssW, cssH);
    const a = anchors[initialIndex % anchors.length];
    c.x = cssW * (a[0] + (Math.random() - 0.5) * 0.055);
    c.y = cssH * (a[1] + (Math.random() - 0.5) * 0.105);
    c.radius = Math.max(28, minSide * (mobile ? 0.070 + Math.random() * 0.042 : 0.060 + Math.random() * 0.074));
    c.life = 8.5 + Math.random() * 6.5;
    c.delay = initialIndex === 0 ? 0.05 : Math.random() * 0.9;
    c.age = -c.delay;
    c.rotation = Math.random() * TAU;
    c.spin = (Math.random() < 0.5 ? -1 : 1) * (0.006 + Math.random() * 0.013);
    c.seed = Math.random();
    c.alpha = 0.27 + c.seed * 0.16;
    c.active = false;

    const seg = c.segments;
    let k = 0;
    const phase = c.rotation;
    for (let arm = 0; arm < ARMS; arm += 1) {
      const angle = phase + arm * (TAU / ARMS) + (Math.random() - 0.5) * 0.16;
      const len = 0.80 + Math.random() * 0.22;
      const tx = Math.cos(angle) * len;
      const ty = Math.sin(angle) * len;
      seg[k++] = 0; seg[k++] = 0; seg[k++] = tx; seg[k++] = ty;
      for (let b = 1; b <= 3; b += 1) {
        for (let side = -1; side <= 1; side += 2) {
          const frac = 0.23 + b * 0.19 + Math.random() * 0.05;
          const bx = tx * frac;
          const by = ty * frac;
          const twig = len * (0.36 - b * 0.065) * (0.78 + Math.random() * 0.35);
          const ba = angle + side * (0.88 + Math.random() * 0.24);
          seg[k++] = bx; seg[k++] = by;
          seg[k++] = bx + Math.cos(ba) * twig; seg[k++] = by + Math.sin(ba) * twig;
        }
      }
    }
    for (let d = 0; d < 6; d += 1) {
      const da = Math.random() * TAU;
      const dr = Math.sqrt(Math.random()) * 0.25;
      c.dots[d * 3] = Math.cos(da) * dr;
      c.dots[d * 3 + 1] = Math.sin(da) * dr;
      c.dots[d * 3 + 2] = 0.6 + Math.random() * 1.5;
    }
    c.active = true;
  }

  function draw() {
    if (disposed) return;
    draws += 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let ci = 0; ci < clusters.length; ci += 1) {
      const c = clusters[ci];
      if (!c.active || c.age < 0) continue;
      const p = clamp(c.age / c.life, 0, 1);
      const fin = smooth(c.age / 1.0);
      const fout = 1 - smooth((p - 0.70) / 0.30);
      const env = fin * fout;
      if (env <= 0.004) continue;
      const grow = easeOut(c.age / (c.life * 0.34));
      const melt = smooth((p - 0.72) / 0.24);
      const scale = (0.22 + 0.78 * grow) * (1 - 0.085 * melt);
      const R = c.radius * scale;
      const alpha = env * c.alpha;

      /* Soft refraction halo — three flat discs, no gradient allocation. */
      ctx.fillStyle = '#b8e4ff';
      for (let h = 0; h < 3; h += 1) {
        ctx.globalAlpha = alpha * (0.028 - h * 0.006);
        ctx.beginPath();
        ctx.arc(c.x, c.y, R * (1.08 - h * 0.22), 0, TAU);
        ctx.fill();
      }

      /* All arms in one path; three strokes give rime rim, core and a
         slightly offset highlight that reads as ice thickness. */
      const seg = c.segments;
      ctx.beginPath();
      for (let k = 0; k < seg.length; k += SEGMENT_STRIDE) {
        ctx.moveTo(c.x + seg[k] * R, c.y + seg[k + 1] * R);
        ctx.lineTo(c.x + seg[k + 2] * R, c.y + seg[k + 3] * R);
      }
      ctx.strokeStyle = '#b9e3ff';
      ctx.lineWidth = Math.max(2.4, R * 0.048);
      ctx.globalAlpha = alpha * 0.22;
      ctx.stroke();
      ctx.strokeStyle = '#f1f9ff';
      ctx.lineWidth = Math.max(0.7, R * 0.012);
      ctx.globalAlpha = alpha * 0.96;
      ctx.stroke();
      ctx.save();
      ctx.translate(-Math.max(0.5, R * 0.010), -Math.max(0.5, R * 0.010));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(0.55, R * 0.007);
      ctx.globalAlpha = alpha * 0.45;
      ctx.stroke();
      ctx.restore();

      /* Ice seeds near the heart. */
      ctx.fillStyle = '#eefaff';
      for (let d = 0; d < 6; d += 1) {
        ctx.globalAlpha = alpha * 0.75;
        ctx.beginPath();
        ctx.arc(c.x + c.dots[d * 3] * R, c.y + c.dots[d * 3 + 1] * R,
          Math.max(0.55, c.dots[d * 3 + 2] * R * 0.018), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function resize(w, h) {
    if (disposed) return;
    const width = Math.max(1, Math.floor(Number(w) || (typeof window !== 'undefined' ? window.innerWidth : 1)));
    const height = Math.max(1, Math.floor(Number(h) || (typeof window !== 'undefined' ? window.innerHeight : 1)));
    cssW = width; cssH = height;
    const rawDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    dpr = Math.min(rawDpr, mobile ? 1 : 1.25);
    const pixels = width * height * dpr * dpr;
    if (pixels > 1800000) dpr *= Math.sqrt(1800000 / pixels);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    if (reduced) {
      for (let i = 0; i < clusters.length; i += 1) {
        buildCluster(clusters[i], i);
        clusters[i].age = clusters[i].life * 0.46;
      }
      draw();
    } else {
      /* Reposition on real breakpoint changes only; ordinary tiny mobile
         address-bar resizes must not teleport living frost. */
      for (let i = 0; i < clusters.length; i += 1) {
        const c = clusters[i];
        if (!c.active || Math.abs(c.x - width * 0.5) > width * 0.6 || Math.abs(c.y - height * 0.5) > height * 0.7) {
          buildCluster(c, layoutCursor++);
        }
      }
    }
  }

  function update(dt) {
    if (disposed || reduced) return;
    const step = clamp(Number(dt) || 0, 0, 0.06);
    clock += step;
    for (let i = 0; i < clusters.length; i += 1) {
      const c = clusters[i];
      c.age += step;
      c.rotation += c.spin * step;
      if (c.age >= c.life) buildCluster(c, layoutCursor++);
    }
    acc += step;
    if (acc < 1 / 22) return;
    acc = 0;
    draw();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (err) { /* ignore */ }
    clusters.length = 0;
  }

  function getDebug() {
    let alive = 0;
    for (let i = 0; i < clusters.length; i += 1) if (clusters[i].active && clusters[i].age >= 0) alive += 1;
    return {
      type: 'canvas2d-frost-garden',
      clusters: clusters.length, alive, reduced, mobile, dpr,
      canvasWidth: canvas.width, canvasHeight: canvas.height, draws,
      phases: clusters.map((c) => +(clamp(c.age / c.life, 0, 1)).toFixed(2))
    };
  }

  resize(opts.width, opts.height);
  return { resize, update, dispose, getDebug, draw };
}
