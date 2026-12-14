/* ============================================================
   V4.9c · homepage cover adapter
   ParticleEngine speaks the language of the particle lab; the cover
   controller speaks a narrower, long-lived API. This file is the only
   bridge between them, so the laboratory page and the homepage share one
   renderer without sharing a second Three.js context.
   ============================================================ */

import { ParticleEngine, PARTICLE_TIERS } from './engine.js?v=605';

function tierFor(count) {
  var hit = PARTICLE_TIERS[0];
  for (var i = 0; i < PARTICLE_TIERS.length; i += 1) {
    if (PARTICLE_TIERS[i].count === count) hit = PARTICLE_TIERS[i];
  }
  return hit;
}

function countForMode(mode) {
  var m = String(mode || '').toUpperCase();
  if (m === 'ULTRA' || m === 'HIGH') return 80000;
  if (m === 'ECO' || m === 'BALANCED') return 30000;
  return 0; /* AUTO keeps the responsive initial count. */
}

export class WeatherEngine {
  constructor(canvas, options) {
    this.canvas = canvas;
    this.options = options || {};
    this._engine = new ParticleEngine(canvas, {
      reduced: !!this.options.reduced,
      framing: { zoom: 1.2, targetX: -0.14, targetY: 0.02, pointScale: 1.08 },
      onStatus: (status) => this._status(status),
      onTier: (tier) => this._tier(tier),
      onStats: (stats) => this._stats(stats),
      onWeather: (state) => { this.weather = state; }
    });
    this._ready = false;
    this._active = true;
    this._disposed = false;
    this._mode = 'AUTO';
  }

  init() {
    if (this._disposed) return Promise.reject(new Error('DISPOSED'));
    return Promise.resolve(this._engine.init()).then(() => {
      this._ready = true;
      if (!this._active) this._engine.pause();
      this._tier({ count: this._engine.state.count });
      return this;
    });
  }

  setWeather(env) {
    if (!this._disposed) this._engine.setWeather(env);
  }

  setActive(active) {
    this._active = !!active;
    if (!this._ready || this._disposed) return;
    if (this._active) this._engine.resume();
    else this._engine.pause();
  }

  start() {
    this.setActive(true);
  }

  stop() {
    if (this._ready && !this._disposed) this._engine.pause();
  }

  /* The cover is allowed to leave and be reopened; only pagehide destroys. */
  exit() {
    if (this._ready && !this._disposed) this._engine.pause();
  }

  resize() {
    if (this._ready && !this._disposed && this._engine._resize) {
      this._engine._resize();
      this._engine._requestRender();
    }
  }

  setMode(mode) {
    this._mode = String(mode || 'AUTO').toUpperCase();
    var count = countForMode(this._mode);
    if (count && this._ready) this._engine.setCount(count);
    this._tier({ count: this._engine.state.count });
  }

  setReduced(reduced) {
    if (!this._ready || this._disposed) return;
    var next = !!reduced;
    this._engine.reduced = next;
    if (next) {
      this._engine.pause();
      this._engine._requestRender();
    } else if (this._active) {
      this._engine.resume();
    }
    this._status({ state: next ? 'reduced' : 'motion' });
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._engine.dispose();
  }

  _status(status) {
    var s = status && status.state;
    var state = s === 'lost' ? 'static' : s === 'reduced' ? 'reduced' : 'live';
    this.options.onStatus && this.options.onStatus({
      state: state,
      reason: s === 'lost' ? 'CONTEXT_LOST' : ''
    });
  }

  _tier(tier) {
    var count = tier && tier.count ? tier.count : this._engine.state.count;
    var label = tierFor(count).label;
    this.options.onTier && this.options.onTier({
      auto: true,
      mode: this._mode,
      tier: label,
      scale: this._engine.state.dpr || 1,
      count: count
    });
  }

  _stats(stats) {
    if (!stats || !this.options.onStats) return;
    var canvas = this.canvas || {};
    this.options.onStats({
      fps: stats.fps,
      frameMs: stats.frameMs,
      reduced: !!this._engine.reduced,
      bufferW: canvas.width || 0,
      bufferH: canvas.height || 0,
      calls: 1,
      particles: stats.active || 0,
      dpr: stats.dpr || 0,
      auto: true,
      mode: this._mode,
      tier: tierFor(stats.count).label,
      morph: stats.morph || 0
    });
  }
}

export default WeatherEngine;
