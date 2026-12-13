/* ==========================================================================
   V4 · QUALITY / PERFORMANCE GOVERNOR
   Five modes. AUTO measures real frame time and walks the tier ladder with
   hysteresis, a warm-up window and a hard device ceiling.
   ========================================================================== */

export const TIER_ORDER = ['ECO', 'BALANCED', 'HIGH', 'ULTRA'];

export const PRESETS = {
  ULTRA: {
    key: 'ULTRA', particles: 80000, maxDpr: 2, dprScale: 1,
    /* V4.6.6: the liquid body is brighter on average, so the bloom budget
       comes down again and the threshold stays above 1.0: only real glints
       glow, nothing floods. */
    dof: true, bloomOn: true, bloomMips: 2, bloom: .28, bloomThreshold: 1.04,
    chroma: .32, grain: .028,
    fog: 1, fogParticles: 36, shock: 3, label: 'ULTRA'
  },
  HIGH: {
    key: 'HIGH', particles: 32000, maxDpr: 1.6, dprScale: 1,
    dof: false, bloomOn: true, bloomMips: 1, bloom: .25, bloomThreshold: 1.10,
    chroma: .20, grain: .022,
    fog: .82, fogParticles: 26, shock: 3, label: 'HIGH'
  },
  BALANCED: {
    key: 'BALANCED', particles: 12000, maxDpr: 1.4, dprScale: 1,
    dof: false, bloomOn: true, bloomMips: 1, bloom: .22, bloomThreshold: 1.12,
    chroma: .10, grain: .014,
    fog: .66, fogParticles: 14, shock: 2, label: 'BALANCED'
  },
  ECO: {
    // The floor tier must still look sharp, so it never downscales (dprScale 1)
    // and pays for the pixels by switching the whole bloom chain and the film
    // colour work (chroma, grain, DOF) off instead.
    key: 'ECO', particles: 3000, maxDpr: 1, dprScale: 1,
    dof: false, bloomOn: false, bloomMips: 1, bloom: 0, bloomThreshold: 1.40,
    chroma: 0, grain: 0,
    fog: .46, fogParticles: 8, shock: 1, label: 'ECO'
  }
};

export function isMobileLike() {
  try {
    if (matchMedia('(pointer: coarse)').matches) return true;
  } catch (e) {}
  return Math.min(screen.width, screen.height) < 760;
}

export function deviceCapTier() {
  if (isMobileLike()) return 'BALANCED';
  const cores = (navigator.hardwareConcurrency || 8);
  if (cores <= 4) return 'HIGH';
  return 'ULTRA';
}

/** AUTO always starts here; the governor can climb afterwards. */
export function startTier() {
  return 'BALANCED';
}

export function effectiveDpr(preset, scale, devicePixelRatio) {
  const dpr = Math.min(devicePixelRatio || 1, preset.maxDpr) * preset.dprScale * scale;
  return Math.max(.65, Math.min(2, Math.round(dpr * 100) / 100));
}

const tierIndex = (t) => Math.max(0, TIER_ORDER.indexOf(t));

/**
 * Owns the resolved tier + scale, and (in AUTO) adapts from measured ms.
 * onApply({tier, preset, scale, mode, auto}) fires only on real changes.
 */
export class QualityController {
  constructor(options = {}) {
    this.onApply = options.onApply || function () {};
    this.mode = 'AUTO';
    this.auto = true;
    this.capIndex = tierIndex(options.cap || deviceCapTier());
    // AUTO remembers a tier that proved too slow, so it cannot climb back into
    // the same oscillation after one good window.
    this.ceilingIndex = this.capIndex;
    this.tier = options.start || startTier();
    if (tierIndex(this.tier) > this.capIndex) this.tier = TIER_ORDER[this.capIndex];
    this.scale = 1;
    this.ema = 16.7;
    this.samples = 0;
    this.lastEval = 0;
    this.lastChange = 0;
    this.cooldown = 0;
    this.stable = 0;
    this.over = 0;
    this.warmupUntil = performance.now() + 3000;
    this.reduced = !!options.reduced;
  }

  get preset() { return PRESETS[this.tier]; }

  get state() {
    return {
      mode: this.mode,
      auto: this.auto,
      tier: this.tier,
      index: tierIndex(this.tier),
      scale: this.scale,
      preset: this.preset,
      fps: this.ema > 0 ? 1000 / this.ema : 0,
      frameMs: this.ema
    };
  }

  apply(force) {
    if (!force) this.lastChange = performance.now();
    this.onApply({
      tier: this.tier,
      preset: this.preset,
      scale: this.scale,
      mode: this.mode,
      auto: this.auto
    });
  }

  setMode(mode) {
    const next = String(mode || 'AUTO').toUpperCase();
    if (next === 'AUTO') {
      this.mode = 'AUTO';
      this.auto = !this.reduced;
      this.ceilingIndex = this.capIndex;
      this.tier = startTier();
      if (tierIndex(this.tier) > this.capIndex) this.tier = TIER_ORDER[this.capIndex];
      this.scale = 1;
      this.ema = 16.7;
      this.stable = 0;
      this.over = 0;
      this.warmupUntil = performance.now() + 3000;
    } else if (PRESETS[next]) {
      this.mode = next;
      this.auto = false;
      this.tier = next;
      this.scale = 1;
    } else {
      return this.state;
    }
    this.apply(true);
    return this.state;
  }

  /** Called once per rendered frame with the measured frame delta in ms. */
  update(ms, now) {
    if (!Number.isFinite(ms) || ms <= 0) return;
    this.ema += (Math.min(ms, 120) - this.ema) * .075;
    if (!this.auto || this.reduced) return;
    const t = now || performance.now();
    if (t < this.warmupUntil) return;
    if (t - this.lastEval < 1000) return;
    this.lastEval = t;
    // A long cooldown avoids repeated DPR / bloom-target rebuilds while the
    // user keeps interacting. Tier changes are deliberate, not twitchy.
    if (t - this.lastChange < 6000) return;

    const idx = tierIndex(this.tier);

    // A single catastrophically slow window acts like two slow windows.
    if (this.ema > 26) this.over = 2;

    // 17.6 ms ≈ 57 fps: step down before the user feels the stutter.
    if (this.ema > 17.6) {
      this.stable = 0;
      this.over++;
      if (this.over < 2) return;   // must stay slow for two evaluation windows
      this.over = 0;
      if (idx > 0) {
        this.tier = TIER_ORDER[idx - 1];
        this.ceilingIndex = Math.min(this.ceilingIndex, tierIndex(this.tier));
        this.ema = 16;
        this.apply(false);
      } else if (this.scale > .9) {
        // Floor tier and still slow: one coarse render-scale step, never a
        // chain of tiny ones — every change rebuilds render targets.
        this.scale = Math.max(.9, this.scale - .1);
        this.ema = 16;
        this.apply(false);
      }
      return;
    }

    this.over = 0;
    if (this.ema < 13) {
      this.stable++;
      if (this.stable < 4) return;
      this.stable = 0;
      if (this.scale < 1) {
        // Reclaim sharpness first: one step back to native pixels.
        this.scale = 1;
        this.apply(false);
      } else if (idx < this.ceilingIndex) {
        this.tier = TIER_ORDER[idx + 1];
        this.ema = 14.6;
        this.apply(false);
      }
      return;
    }

    this.stable = 0;
  }

  /** Static quality snapshot for the panel. */
  snapshot(renderer, buffer, particles) {
    return {
      mode: this.mode,
      auto: this.auto,
      tier: this.tier,
      scale: this.scale,
      fps: this.ema > 0 ? 1000 / this.ema : 0,
      frameMs: this.ema,
      calls: renderer ? renderer.info.render.calls : 0,
      bufferW: buffer ? buffer.x : 0,
      bufferH: buffer ? buffer.y : 0,
      dpr: renderer ? renderer.getPixelRatio() : 0,
      particles: particles
    };
  }
}
