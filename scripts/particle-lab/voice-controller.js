/* HJ.FORM V8.0d — multi-scale Chinese voice commands.
 *
 * DOM-independent voice layer for the particle lab. It never listens in the
 * background, never records or stores audio/transcripts, and never talks to
 * a server of its own. The Web Speech API may use an online browser service
 * when the browser has no on-device Chinese pack; the page must disclose that
 * and ask for explicit consent before calling start({ local: false }).
 */

export const VOICE_LANGUAGE = 'zh-CN';
export const VOICE_LOCAL_OPTIONS = Object.freeze({
  langs: Object.freeze([VOICE_LANGUAGE]),
  processLocally: true,
  quality: 'command'
});

/* Canonical command table shared by parser tests and the page dispatcher. */
export const VOICE_COMMANDS = Object.freeze([
  { id: 'returnEarth', label: '返回地球' },
  { id: 'viewTerrain', label: '查看地形' },
  { id: 'zoomIn', label: '放大' },
  { id: 'zoomOut', label: '缩小' },
  { id: 'rotateLeft', label: '向左旋转' },
  { id: 'rotateRight', label: '向右旋转' },
  { id: 'scatter', label: '解构粒子' },
  { id: 'gather', label: '重聚粒子' },
  { id: 'switchCity', label: '切换城市' },
  { id: 'viewWeather', label: '查看天气' },
  { id: 'replayIntro', label: '重播动画' },
  { id: 'stopVoice', label: '停止语音' }
]);

const PUNCTUATION = /[\s,，。.!！?？、;；:："“”'‘’（）()【】\[\]<>《》·—\-_/\\|]+/g;

export function normalizeVoiceText(input) {
  return String(input == null ? '' : input).replace(PUNCTUATION, '');
}

function has(text, pattern) {
  return pattern.test(text);
}

/* Parse one final transcript into a single command, or null when unsupported.
   Matching is deliberately ordered: stop commands win over everything else so
   a misheard sentence can always be cut off, and scene names are checked
   before the looser rotate/zoom verbs. */
export function parseVoiceCommand(raw) {
  const text = normalizeVoiceText(raw).replace(/^(?:请帮我|麻烦|请|帮我|我想要|我要|给我)+/, '');
  if (!text) return null;
  if (has(text, /停止语音|关闭语音|停止识别|关掉语音|停止监听/)) {
    return { id: 'stopVoice', label: '停止语音' };
  }
  if (has(text, /重播动画|重新播放|重播|再播一遍/)) {
    return { id: 'replayIntro', label: '重播动画' };
  }
  if (has(text, /查看天气|看看天气|天气怎么样|显示天气|打开天气|^天气$/)) {
    return { id: 'viewWeather', label: '查看天气' };
  }
  if (has(text, /切换城市|换一个城市|换个城市|下一个城市|切换地区/)) {
    return { id: 'switchCity', label: '切换城市' };
  }
  if (has(text, /返回地球|回到地球|回到地球|去地球|进入地球|查看地球|^地球$/)) {
    return { id: 'returnEarth', label: '返回地球' };
  }
  if (has(text, /查看地形|进入地形|返回地形|回到地形|看地形|^地形$/)) {
    return { id: 'viewTerrain', label: '查看地形' };
  }
  if (has(text, /解构粒子|解构|散开|分散/)) {
    return { id: 'scatter', label: '解构粒子' };
  }
  if (has(text, /重聚粒子|重聚|聚合|聚拢|恢复粒子|恢复/)) {
    return { id: 'gather', label: '重聚粒子' };
  }
  if (has(text, /放大|拉近|靠近一点|变近/)) {
    return { id: 'zoomIn', label: '放大' };
  }
  if (has(text, /缩小|拉远|退远|变远/)) {
    return { id: 'zoomOut', label: '缩小' };
  }
  if (has(text, /向左旋转|向左转|左转|往左转|往左旋转/)) {
    return { id: 'rotateLeft', label: '向左旋转' };
  }
  if (has(text, /向右旋转|向右转|右转|往右转|往右旋转/)) {
    return { id: 'rotateRight', label: '向右旋转' };
  }
  return null;
}

/* Browser support probes. `SpeechRecognition.available()` and `.install()`
   are the on-device speech API (Chrome/Edge). When they are absent we report
   `unknown` rather than pretending the browser default is local. */
export function onDeviceProvisioning(sr) {
  if (!sr) return false;
  return typeof sr.available === 'function' && typeof sr.install === 'function';
}

export class VoiceController {
  constructor(options) {
    const o = options || {};
    this.language = VOICE_LANGUAGE;
    this.onState = typeof o.onState === 'function' ? o.onState : null;
    this.onInterim = typeof o.onInterim === 'function' ? o.onInterim : null;
    this.onFinal = typeof o.onFinal === 'function' ? o.onFinal : null;
    this.onError = typeof o.onError === 'function' ? o.onError : null;
    this._SR = o.SpeechRecognition ||
      (typeof globalThis !== 'undefined' && (globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition)) ||
      null;
    this._rec = null;
    this._active = false;
    this._starting = false;
    this._mode = 'unknown';
    this._localStatus = 'unknown';
    this._phase = 'idle';
    this._finalHandled = false;
    this._lastError = '';
  }

  get supported() { return !!this._SR; }
  get active() { return this._active; }
  get mode() { return this._mode; }
  get state() {
    return {
      supported: this.supported,
      active: this._active,
      starting: this._starting,
      mode: this._mode,
      localStatus: this._localStatus,
      phase: this._phase,
      error: this._lastError
    };
  }

  _emit(detail) {
    if (this.onState) this.onState(this.state, detail || {});
  }

  async probeLocal() {
    const sr = this._SR;
    if (!sr || typeof sr.available !== 'function') {
      this._localStatus = 'unknown';
      this._emit({ probe: 'unknown' });
      return 'unknown';
    }
    try {
      const pending = sr.available(VOICE_LOCAL_OPTIONS);
      const result = await Promise.race([
        Promise.resolve(pending),
        new Promise((resolve) => setTimeout(() => resolve('timeout'), 2500))
      ]);
      const value = result === 'available' || result === 'downloadable' ||
        result === 'downloading' || result === 'unavailable' ? result : 'unavailable';
      this._localStatus = value;
      this._emit({ probe: value });
      return value;
    } catch (err) {
      this._localStatus = 'unavailable';
      this._emit({ probe: 'unavailable', error: err && err.message });
      return 'unavailable';
    }
  }

  async installLocal() {
    const sr = this._SR;
    if (!sr || typeof sr.install !== 'function') return false;
    this._phase = 'installing';
    this._emit({ installing: true });
    try {
      const pending = sr.install(VOICE_LOCAL_OPTIONS);
      const result = await Promise.race([
        Promise.resolve(pending),
        new Promise((resolve) => setTimeout(() => resolve(false), 120000))
      ]);
      this._phase = 'idle';
      this._emit({ installing: false, installed: result === true });
      return result === true;
    } catch (err) {
      this._phase = 'idle';
      this._emit({ installing: false, installed: false, error: err && err.message });
      return false;
    }
  }

  start(options) {
    const sr = this._SR;
    if (!sr) return false;
    if (this._disposed || this._active || this._starting) return false;
    const local = !!(options && options.local);
    let rec;
    try {
      rec = new sr();
    } catch (err) {
      this._lastError = 'unavailable';
      this._phase = 'error';
      this._emit({ error: this._lastError });
      return false;
    }
    if (local && !('processLocally' in rec)) {
      this._lastError = 'local-unsupported';
      this._phase = 'error';
      this._emit({ error: this._lastError });
      return false;
    }
    this._mode = local ? 'local' : 'online';
    this._lastError = '';
    this._finalHandled = false;
    this._rec = rec;
    this._starting = true;
    this._phase = 'starting';

    rec.lang = this.language;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (local) {
      try { rec.processLocally = true; } catch (err) { /* fail closed below */ }
      if (rec.processLocally !== true) {
        this._rec = null;
        this._starting = false;
        this._phase = 'error';
        this._lastError = 'local-unsupported';
        this._emit({ error: this._lastError });
        return false;
      }
    }

    rec.onstart = () => {
      if (this._rec !== rec) return;
      this._active = true;
      this._starting = false;
      this._phase = 'listening';
      this._emit({ started: true, local });
    };
    rec.onresult = (event) => {
      if (this._rec !== rec) return;
      let interim = '';
      let finalText = '';
      const results = event && event.results ? event.results : [];
      for (let i = 0; i < results.length; i += 1) {
        const item = results[i];
        const alt = item && item[0];
        const text = alt && alt.transcript ? String(alt.transcript) : '';
        if (!text) continue;
        if (item.isFinal) finalText += text;
        else interim += text;
      }
      if (interim) this.onInterim && this.onInterim(interim);
      if (finalText && !this._finalHandled) {
        this._finalHandled = true;
        this.onFinal && this.onFinal(finalText.trim());
        try { rec.stop(); } catch (err) { /* already ended */ }
      }
    };
    rec.onerror = (event) => {
      if (this._rec !== rec) return;
      this._lastError = event && event.error ? String(event.error) : 'unknown';
      this._active = false;
      this._starting = false;
      this._phase = 'error';
      this._emit({ error: this._lastError });
      this.onError && this.onError(this._lastError);
    };
    rec.onend = () => {
      if (this._rec !== rec) return;
      this._active = false;
      this._starting = false;
      this._phase = this._phase === 'error' ? 'error' : 'idle';
      this._rec = null;
      this._emit({ ended: true });
    };
    try {
      rec.start();
      return true;
    } catch (err) {
      this._lastError = 'start-failed';
      this._active = false;
      this._starting = false;
      this._phase = 'error';
      this._rec = null;
      this._emit({ error: this._lastError });
      return false;
    }
  }

  stop() {
    const rec = this._rec;
    this._rec = null;
    this._active = false;
    this._starting = false;
    this._phase = 'idle';
    if (rec) {
      try { rec.abort ? rec.abort() : rec.stop(); } catch (err) { /* already released */ }
    }
    this._emit({ stopped: true });
    return true;
  }

  dispose() {
    this._disposed = true;
    this.stop();
    this._rec = null;
    this.onState = null;
    this.onInterim = null;
    this.onFinal = null;
    this.onError = null;
  }
}
