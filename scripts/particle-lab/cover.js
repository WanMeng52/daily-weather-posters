/* HJ.FORM V8.2.1 — 正式封面粒子引擎适配器
 *
 * 封面不再使用 V4.68 的单天气立方体。这里把计算艺术地球、TERRAIN FIELD
 * 地形母体与局部天气封装成封面生命周期：
 *   - 一个长期存活的 ParticleEngine，不与实验页共享实例；
 *   - 默认完整 EARTH，可切到次级 TERRAIN 探索；跟随已选城市；
 *   - 手势和语音是可选媒体层，关闭/离开首页立即释放摄像头与麦克风；
 *   - 所有显示回调由 boot.js 接管，适配器不直接触碰页面 DOM。
 */
import { localVoice } from './scene-source.js?v=8300';
export { researchButton } from './scene-source.js?v=8300';
import { ParticleEngine, PARTICLE_TIERS } from './engine.js?v=8304';
import { GestureController } from './gesture-controller.js?v=8300';
import { GestureFeedback, resolveGestureAction } from './gesture-feedback.js?v=8300';
import { VoiceController, parseVoiceCommand } from './voice-controller.js?v=8300';

export const COVER_ART_VERSION = '8.3.5';

function sceneStateOf(engine) {
  const s = engine && engine.sceneState;
  const scene = (s && s.scene) || (engine && engine.sceneName) || 'EARTH';
  return {
    scene,
    from: (s && s.from) || scene,
    target: (s && s.target) || scene,
    transitioning: !!(s && s.transitioning)
  };
}

export class WeatherEngine {
  constructor(canvas, options) {
    const o = options || {};
    this.options = o;
    this.canvas = canvas;
    this.reduced = !!o.reduced;
    this.tier = 'balanced';
    this.disposed = false;
    this.ready = false;
    this._city = o.city || 'changsha';
    this._scene = 'EARTH';
    this._intro = null;
    this._voice = null;
    this._voiceBusy = false;
    this._gesture = null;
    this._feedback = null;
    this._gestureZoomDirection = '';
    this._active = true;
    this._exitPromise = null;
    this.statusState = { phase: 'idle', text: '' };
    this.tierState = { requested: this.tier, active: null, count: 0 };
    this.statsState = {};

    const reduced = this.reduced;
    this.engine = new ParticleEngine(canvas, {
      reduced,
      weather: o.weather || null,
      mode: 'terrain',
      scene: 'EARTH',
      city: this._city,
      weatherLayer: false,
      adaptive: true,
      /* V8.3.3: reuse the laboratory's camera framing so the Earth has the
         same scale and breathing room as the works page. */
      framing: { zoom: 1, targetX: 0, targetY: 0.03, pointScale: 1, terrainZoom: 1 },
      onExitProgress: o.onExitProgress,
      onStatus: (state) => {
        const s = state && state.state;
        const mapped = s === 'motion' ? 'live' : s === 'ready' ? (this.reduced ? 'reduced' : 'live')
          : s === 'lost' ? 'static'
            : s === 'disposed' ? 'static'
              : s || 'loading';
        this._emitStatus(Object.assign({}, state || {}, { state: mapped }));
      },
      onTier: (tier) => this._emitTier(tier),
      onStats: (stats) => this._emitStats(stats),
      onWeather: (weather) => this._emitWeather(weather),
      onSceneChange: (state) => this._sceneChange(state)
    });
    this._liftEarth();
  }

  /* V8.3.5 — keep the laboratory engine/material/camera untouched; only lift
     the cover's dark-end response so the Earth reads with more volume. */
  _liftEarth() {
    const e = this.engine;
    if (!e) return;
    const seen = new Set();
    for (const state of [e.currentState, e.targetState]) {
      const t = state && state.terrain;
      if (!t || seen.has(t) || t.__coverLifted) continue;
      seen.add(t);
      t.brightness = (t.brightness || 1) * 1.12;
      t.opacity = Math.min(1, (t.opacity == null ? 0.82 : t.opacity) * 1.08);
      t.pointSize = (t.pointSize || 1) * 1.06;
      t.contrast = (t.contrast == null ? 0.8 : t.contrast) * 0.96;
      t.__coverLifted = true;
    }
    const u = e.uniforms;
    if (u) {
      if (u.uColorCore) u.uColorCore.value.set(0.92, 0.97, 1.0);
      if (u.uColorEdge) u.uColorEdge.value.set(0.56, 0.63, 0.70);
    }
    if (e.currentState && e.currentState.terrain) {
      e._applyTerrainUniforms(e.currentState.terrain, e.currentState.weather && e.currentState.weather.wx);
    }
    if (typeof e._requestRender === 'function') e._requestRender();
  }

  _countForTier(tier) {
    const table = PARTICLE_TIERS || {};
    const pick = table[tier] || (typeof table === 'object' ? table.balanced : null);
    return typeof pick === 'number' ? pick : (pick && pick.count) || 80000;
  }

  init() {
    if (this.ready || this.disposed) return Promise.resolve(false);
    return this._initPromise ||= Promise.resolve(this.engine.init()).then(() => {
      if (this.disposed) return false;
      this.ready = true;
      this._liftEarth();
      /* WeatherEngine owns setActive(). Calling ParticleEngine.setActive here
         threw on init (ParticleEngine exposes pause/resume), which made the
         cover fail before its first frame. */
      this.setActive(this._active);
      this._intro = null;
      this._emitIntro(false, 'earth');
      this._emitScene();
      return true;
    }).catch((err) => {
      this._emitStatus({ phase: 'error', text: (err && err.message) || '粒子引擎初始化失败' });
      throw err;
    });
  }

  _storage() {
    try {
      return typeof window !== 'undefined' ? window.sessionStorage : null;
    } catch (err) {
      return null;
    }
  }

  _emitStatus(state) {
    this.statusState = state || { state: 'loading' };
    if (typeof this.options.onStatus === 'function') this.options.onStatus(this.statusState);
  }

  _emitTier(tier) {
    const count = typeof tier === 'number' ? tier : (tier && tier.count) || this._countForTier(this.tier);
    this.tierState = { auto: true, mode: 'auto', tier: 'AUTO', scale: 1, count };
    if (typeof this.options.onTier === 'function') this.options.onTier(this.tierState);
  }

  setTier(tier) {
    this.tier = tier || 'balanced';
    return this.tier;
  }

  /* Compatibility surface for the existing cover shell. Particle quality is
     governed adaptively inside ParticleEngine; these stay as safe aliases so
     legacy HUD hooks cannot crash when they are reached. */
  setMode(mode) {
    this.requestedMode = mode || 'auto';
  }

  resize() {
    if (this.engine && typeof this.engine._resize === 'function') this.engine._resize();
  }

  repaint() {
    this.resize();
  }

  setReduced(value) {
    this.reduced = !!value;
    this._emitIntro(false, this.reduced ? 'reduced' : 'earth');
  }

  start() {
    if (this.engine && typeof this.engine.resume === 'function') this.engine.resume();
  }

  stop() {
    if (this.engine && typeof this.engine.pause === 'function') this.engine.pause();
  }

  setWeather(env) {
    if (this.disposed || !this.engine) return;
    if (typeof this.engine.setWeather === 'function') this.engine.setWeather(env);
    this._liftEarth();
  }

  _emitStats(stats) {
    this.statsState = stats || {};
    if (typeof this.options.onStats === 'function') this.options.onStats(this.statsState);
  }

  _emitWeather(weather) {
    if (typeof this.options.onWeather === 'function') this.options.onWeather(weather);
  }

  _emitIntro(playing, reason) {
    if (typeof this.options.onIntroState === 'function') {
      const state = this._intro ? this._intro.state : null;
      const progress = state && typeof state.progress === 'number' ? state.progress : 0;
      this.options.onIntroState({ playing: !!playing, progress, reason: reason || '' });
    }
  }

  _sceneChange(state) {
    this._scene = (state && (state.scene || state.target)) || this._scene;
    this._emitScene(state);
  }

  _emitScene(state) {
    const info = sceneStateOf(this.engine);
    if (state) {
      info.scene = state.scene || info.scene;
      info.target = state.target || state.scene || info.target;
      info.transitioning = !!state.transitioning;
    }
    const introPlaying = !!(this._intro && this._intro.state && this._intro.state.playing);
    this._scene = info.scene;
    if (typeof this.options.onSceneChange === 'function') {
      this.options.onSceneChange(Object.assign({}, info, {
        intro: introPlaying,
        introProgress: this._intro && this._intro.state ? this._intro.state.progress || 0 : 0
      }));
    }
  }

  setCity(city) {
    if (this.disposed || !city) return false;
    this._city = city;
    if (this.engine && typeof this.engine.setCity === 'function') this.engine.setCity(city);
    this._liftEarth();
    this._emitScene();
    return true;
  }

  setScene(scene) {
    if (this.disposed || !this.ready) return false;
    const next = String(scene || '').toUpperCase();
    if (next !== 'EARTH' && next !== 'TERRAIN' && !(next === 'REGION' && this.engine?.hasRegion)) return false;
    if (!this.engine.goToScene(next)) return false;
    this._scene = next;
    this._emitScene();
    return true;
  }

  startIntro(force) {
    if (!this.ready || this.disposed || this.reduced) return false;
    this._emitIntro(false, 'terrain-only');
    return false;
  }

  skipIntro() {
    this._intro = null;
  }

  get introState() {
    if (!this._intro) return { playing: false, progress: 0, seen: false };
    const s = this._intro.state || {};
    return { playing: !!s.playing, progress: s.progress || 0, seen: !!s.seen, reason: s.reason || '' };
  }

  command(name, payload) {
    if (this.disposed || !this.engine || typeof this.engine.command !== 'function') return false;
    return this.engine.command(name, payload || {});
  }

  /* ---------- voice ------------------------------------------------ */
  _ensureVoice() {
    if (this._voice) return this._voice;
    const SR = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition || null)
      : null;
    this._voice = new VoiceController({
      SpeechRecognition: SR,
      onState: (state, detail) => {
        this._voiceBusy = !!(state && (state.active || state.starting || state.phase === 'starting'));
        if (typeof this.options.onVoiceState === 'function') this.options.onVoiceState(state, detail || {});
      },
      onInterim: (text) => {
        if (typeof this.options.onVoiceInterim === 'function') this.options.onVoiceInterim(text);
      },
      onFinal: (text) => this.handleVoiceTranscript(text),
      onError: (code) => {
        if (typeof this.options.onVoiceMessage === 'function') {
          this.options.onVoiceMessage({ type: 'error', text: this._voiceErrorMessage(code) });
        }
      }
    });
    return this._voice;
  }

  _voiceErrorMessage(code) {
    const c = String(code || '');
    if (c === 'not-allowed' || c === 'service-not-allowed') return '麦克风权限被拒绝，可在浏览器地址栏重新允许';
    if (c === 'no-speech') return '没有识别到语音，可再试一次';
    if (c === 'audio-capture') return '未找到可用的麦克风设备';
    if (c === 'language-not-supported') return '当前浏览器不支持中文语音识别';
    if (c === 'network') return '在线语音服务连接失败，可改用设备端识别';
    return '语音识别暂不可用，请使用按钮、键盘或手势';
  }

  voiceProbeLocal() {
    const voice = this._ensureVoice();
    if (!voice.supported) {
      if (typeof this.options.onVoiceMessage === 'function') {
        this.options.onVoiceMessage({ type: 'error', text: '当前浏览器不支持语音识别，可继续使用按钮、键盘或手势' });
      }
      return Promise.resolve('unavailable');
    }
    return voice.probeLocal().then(status => this._voice === voice && this._active && !this.disposed
      ? status : 'cancelled');
  }

  voiceInstallLocal() {
    const voice = this._ensureVoice();
    if (!voice.supported) return Promise.resolve(false);
    return voice.installLocal();
  }

  voiceStart(local) {
    if (this.disposed || !this._active) return false;
    const voice = this._ensureVoice();
    if (!voice.supported) {
      if (typeof this.options.onVoiceMessage === 'function') {
        this.options.onVoiceMessage({ type: 'error', text: '当前浏览器不支持语音识别，可继续使用按钮、键盘或手势' });
      }
      return false;
    }
    return !!voice.start({ local: !!local });
  }

  voiceStop() {
    this.voiceDispose();
  }

  voiceDispose() {
    if (this._voice) {
      this._voice.dispose();
      this._voice = null;
    }
  }

  handleVoiceTranscript(text) {
    const command = parseVoiceCommand(text) || (this.engine?.hasRegion && localVoice(text));
    if (!command) {
      if (typeof this.options.onVoiceMessage === 'function') {
        this.options.onVoiceMessage({ type: 'error', text: '识别为“' + String(text || '').slice(0, 32) + '” · 暂不支持，未执行' });
      }
      return false;
    }
    if (typeof this.options.onVoiceMessage === 'function') {
      this.options.onVoiceMessage({ type: 'result', text: '识别：' + command.label });
    }
    return this.dispatchVoiceCommand(command);
  }

  dispatchVoiceCommand(command) {
    if (!command || !command.id) {
      if (typeof this.options.onVoiceMessage === 'function') {
        this.options.onVoiceMessage({ type: 'error', text: '未识别的语音指令' });
      }
      return false;
    }
    const message = (type, text) => {
      if (typeof this.options.onVoiceMessage === 'function') this.options.onVoiceMessage({ type, text });
    };
    switch (command.id) {
      case 'stopVoice':
        this.voiceStop();
        message('result', '已停止语音');
        return true;
      case 'returnEarth':
        this.voiceStop();
        this.setScene('EARTH');
        message('result', '已返回地球');
        return true;
      case 'viewRegion':
        if (!this.engine?.hasRegion) return false;
        this.voiceStop();
        return this.setScene('REGION');
      case 'viewTerrain':
        this.voiceStop();
        this.setScene('TERRAIN');
        message('result', '已进入地形');
        return true;
      case 'zoomIn':
        this.command('zoom', { delta: 1 });
        message('result', '已放大');
        return true;
      case 'zoomOut':
        this.command('zoom', { delta: -1 });
        message('result', '已缩小');
        return true;
      case 'rotateLeft':
        this.command('rotate', { dx: 0.35, dy: 0 });
        message('result', '已向左旋转');
        return true;
      case 'rotateRight':
        this.command('rotate', { dx: -0.35, dy: 0 });
        message('result', '已向右旋转');
        return true;
      case 'scatter':
        this.command('scatter', { amount: 1 });
        message('result', '正在解构粒子');
        return true;
      case 'gather':
        this.command('gather');
        message('result', '正在重聚粒子');
        return true;
      case 'switchCity': {
        message('error', '请在实验室选择城市，封面将同步更新');
        return false;
      }
      case 'viewWeather': {
        if (typeof this.options.onWeatherRequest === 'function') {
          this.options.onWeatherRequest();
          message('result', '正在刷新所选城市实时天气');
        } else {
          message('result', '所选城市天气由封面自动加载');
        }
        return true;
      }
      case 'replayIntro':
        this.voiceStop();
        this.setScene('EARTH');
        message('result', '已返回地球');
        return true;
      default:
        message('error', '暂不支持该语音指令');
        return false;
    }
  }

  /* ---------- gesture --------------------------------------------- */
  _ensureFeedback() {
    if (!this._feedback && this.options.gestureCanvas) {
      this._feedback = new GestureFeedback({
        canvas: this.options.gestureCanvas,
        video: this.options.gestureVideo || null,
        mode: 'particles'
      });
    }
    return this._feedback;
  }

  _gestureNotify(info) {
    if (typeof this.options.onGestureState === 'function') this.options.onGestureState(info || {});
  }

  enableGesture() {
    if (this.disposed || !this._active) return Promise.resolve(false);
    if (this._gesture) {
      if (typeof this._gesture.getState === 'function' && this._gesture.getState().active) return Promise.resolve(true);
      return Promise.resolve(this._gesture.enable());
    }
    const video = this.options.gestureVideo || null;
    const feedback = this._ensureFeedback();
    const controller = new GestureController({
      getEngine: () => this.engine,
      video,
      onState: (info) => {
        if (info && !info.active && info.state !== 'requesting') {
          if (feedback) {
            feedback.clear();
            feedback.visible = false;
          }
        }
        this._gestureNotify(info);
      },
      onHands: (hands, result) => {
        const action = resolveGestureAction(result, this._gestureZoomDirection, this._scene, this.engine?.hasRegion);
        if (action) {
          if (action.zoomDirection) this._gestureZoomDirection = action.zoomDirection;
          if (feedback) {
            feedback.visible = true;
            feedback.setAction(action.label);
          }
          if (typeof this.options.onGestureHands === 'function') {
            this.options.onGestureHands({ hands: hands || [], result: result || {}, action });
          }
        }
        if (feedback && feedback.visible) feedback.present(hands || [], { aspect: 1.4 });
      }
    });
    this._gesture = controller;
    if (feedback) feedback.visible = true;
    return Promise.resolve(controller.enable()).catch((err) => {
      this._gestureNotify({
        state: 'error',
        active: false,
        backend: '',
        hands: 0,
        message: (err && err.message) || 'GESTURE_FAILED'
      });
      return false;
    });
  }

  disableGesture(gather) {
    if (this._feedback) {
      this._feedback.clear();
      this._feedback.visible = false;
    }
    if (!this._gesture) return;
    if (typeof this._gesture.disable === 'function') this._gesture.disable({ gather: !!gather });
  }

  disposeGesture() {
    this.disableGesture(true);
    if (this._gesture) {
      if (typeof this._gesture.dispose === 'function') this._gesture.dispose();
      this._gesture = null;
    }
    if (this._feedback) {
      this._feedback.destroy();
      this._feedback = null;
    }
    this._gestureZoomDirection = '';
  }

  get gestureState() {
    return this._gesture && typeof this._gesture.getState === 'function'
      ? this._gesture.getState()
      : { state: 'idle', active: false, backend: '', hands: 0, message: '' };
  }

  /* ---------- lifecycle ------------------------------------------- */
  releaseMedia() {
    this.voiceDispose();
    this.disposeGesture();
    this._emitVoiceIdle();
    this._gestureNotify({ state: 'idle', active: false, backend: '', hands: 0, message: '' });
  }

  _emitVoiceIdle() {
    if (typeof this.options.onVoiceState === 'function') {
      this.options.onVoiceState({ supported: true, active: false, starting: false, mode: 'unknown', phase: 'idle', error: '' }, {});
    }
  }

  exit() {
    if (this.disposed) return;
    this._active = false;
    this.skipIntro();
    this.releaseMedia();
    if (this.engine && typeof this.engine.pause === 'function') this.engine.pause();
  }

  /* V8.2.2: push-in cover leave. The engine keeps rendering while the
     existing camera advances and the existing particles scatter/fade.
     Resolves with { ok } once finished, timed out, or unavailable. */
  exitCinematic(durationMs) {
    if (this.disposed) return Promise.resolve({ ok: false, reason: 'DISPOSED' });
    if (this._exitPromise) return this._exitPromise;
    this._active = false;
    this.skipIntro();
    this.releaseMedia();
    const engine = this.engine;
    if (!engine || !this.ready) return Promise.resolve({ ok: false, reason: 'NOT_READY' });
    let pending;
    try {
      pending = Promise.resolve(engine.startExitTransition({ durationMs }));
    } catch (err) {
      return Promise.resolve({ ok: false, reason: 'ERROR' });
    }
    this._exitPromise = pending.then(
      (result) => {
        this._exitPromise = null;
        return result && typeof result === 'object' ? result : { ok: false, reason: 'INVALID' };
      },
      () => {
        this._exitPromise = null;
        return { ok: false, reason: 'ERROR' };
      }
    );
    return this._exitPromise;
  }

  setActive(active) {
    if (this.disposed) return;
    this._active = !!active;
    if (!active) this.releaseMedia();
    if (active) {
      if (this.engine && typeof this.engine.resume === 'function') this.engine.resume();
    } else if (this.engine && typeof this.engine.pause === 'function') {
      this.engine.pause();
    }
  }

  get sceneName() { return this._scene; }
  get activeScene() { return this._scene; }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    this.releaseMedia();
    if (this._intro) {
      if (typeof this._intro.dispose === 'function') this._intro.dispose();
      this._intro = null;
    }
    this.options = {};
    if (this.engine && typeof this.engine.dispose === 'function') {
      try { this.engine.dispose(); } catch (err) { /* 释放失败不阻断导航 */ }
    }
    this.engine = null;
  }
}
