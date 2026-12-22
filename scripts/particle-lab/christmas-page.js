/* christmas-page.js 鈥?standalone Christmas Limited experience controller (v=8819).
   Owns ONLY the standalone page: the particle engine keeps the single rAF,
   the sky layer is drawn from its onRenderFrame hook, and no root cover,
   weather pipeline or theme controller is imported. */

import { ParticleEngine } from './engine.js?v=8822';
import { CHRISTMAS_TREES, CHRISTMAS_GIFTS } from './christmas.js?v=8822';
import { createChristmasSky } from './christmas-sky.js?v=8819';

const VERSION = '8819';
const BGM_SRC = new URL('../../assets/audio/christmas-bgm.mp3', import.meta.url).href;
const BGM_LEVEL = 0.22;
const BGM_FADE_IN = 1800;
const BGM_FADE_OUT = 1000;
const REPLAY_DELAY_BURST = 300;

const TEXT = {
  zh: {
    edition: '鍦ｈ癁闄愬畾', hudHint: '鏄剧ず鎴栭殣钘?HUD', treeToggle: '鏍戝舰', treeHint: '鎵撳紑浜旀爲涓庝富棰橀潰鏉?,
    musicHint: '寮€鍚儗鏅煶涔?, music: '闊充箰', merrySub: '鍦ｈ癁闄愬畾 路 2026', liveEdition: '闄愬畾鐜板満',
    lede: '璁╂瘡涓€绮掑厜锛岄兘钀藉湪鎰挎湜涓娿€?, opening: '寮€鍦?, treeNow: '褰撳墠鏍戝舰', particles: '鏄熺伀绮掑瓙', autoNext: '鑷姩宸℃父',
    atlasTitle: '浜旀５鍦ｈ癁鏍?,
    tree0: '缁忓吀铻烘棆鏍?, tree0en: 'CLASSIC SPIRAL', tree1: '鏉鹃拡闆澗', tree1en: 'SNOW CEDAR',
    tree2: '褰╃伅鑴夊啿鏍?, tree2en: 'PULSE LIGHTS', tree3: '鏄熼《绀肩墿鏍?, tree3en: 'STAR & GIFTS', tree4: '鏋佸厜闆鏍?, tree4en: 'AURORA NIGHT',
    themesLabel: '鏋佸厜閰嶈壊', themeBorealis: '鏋佸厜闈?, themeEmber: '閹忛噾鏄熸渤', themeRose: '鍐扮帿鏋佸',
    autoOn: '30 绉掕嚜鍔ㄥ贰娓?路 寮€鍚?, autoOff: '30 绉掕嚜鍔ㄥ贰娓?路 宸叉殏鍋?, autoReduced: '鍑忓皯鍔ㄦ€?路 鑷姩宸℃父宸插仠鐢?,
    atlasHint: 'Q / E銆佹柟鍚戦敭銆佹粴杞垨鎷栨嫿鍒囨崲鏍戝舰锛?0 绉掕嚜鍔ㄥ贰娓革紝鎵嬪姩鍒囨崲鍚庨噸鏂拌鏃躲€?,
    replay: '鐐逛寒鍦ｈ癁鏍?, replayAlt: '/ 閲嶆挱', burst: '鏄熼洩鐖嗗彂', wishes: '鐣欒█鏉?, gesture: '鎵嬪娍',
    blessingTitle: '绀肩墿宸叉墦寮€', blessingSign: '鍦ｈ癁闄愬畾 路 2026',
    wishTitle: '鎶婃効鏈涚暀鍦ㄩ洩澶滈噷', wishHint: '绾枃鏈暀瑷€ 路 浣犵殑鎰挎湜鍙繚瀛樺湪杩欏彴璁惧銆?, nickLabel: '鏄电О',
    nickPlaceholder: '鎬庝箞绉板懠浣?, wishLabel: '鎰挎湜', wishPlaceholder: '鍐欎笅涓€鍙ユ俯鏆栫殑鎰挎湜鈥?, wishSubmit: '鎸傚湪鏍戜笂',
    gestureOn: '鎵嬪娍宸插紑鍚?, gestureOff: '鎵嬪娍', musicOn: '鍏抽棴鑳屾櫙闊充箰', musicOff: '寮€鍚儗鏅煶涔?,
    introPlaying: '寮€鍦鸿繘琛屼腑锛岀◢鍊欏嵆鍙垏鎹㈡爲褰€?, treeChanged: '鏍戝舰宸插垏鎹€?, themeChanged: '鏋佸厜閰嶈壊宸插垏鎹€?,
    autoChanged: '鑷姩宸℃父鐘舵€佸凡鏇存柊銆?, burstDone: '鏄熼洩宸茬唤鏀俱€?, introReplayed: '鍦ｈ癁寮€鍦哄凡閲嶆柊鐐逛寒銆?,
    gestureRequest: '姝ｅ湪璇锋眰鎽勫儚澶粹€?, gestureLoading: '姝ｅ湪鍔犺浇鎵嬪娍璇嗗埆鈥?, gestureActive: '鎵嬪娍宸插紑鍚?,
    gestureWaiting: '鎵嬪娍宸插紑鍚?路 璇锋妸鎵嬫斁鍏ョ敾闈?, gestureUnsupported: '姝ょ幆澧冧笉鏀寔鎽勫儚澶存墜鍔?, gestureDenied: '鎽勫儚澶存湭鎺堟潈锛屾墜鍔夸笉鍙敤',
    gestureError: '鎵嬪娍涓嶅彲鐢?路 鍙啀娆＄偣鍑婚噸璇?, gestureStopped: '鎵嬪娍宸插叧闂?, gestureNoHand: '鏈娴嬪埌鎵?,
    poseOpen: '寮犲紑鎵嬫帉', poseFist: '鎻℃嫵 路 鏄熼洩鐖嗗彂', poseV: 'V 鎵嬪娍 路 鍒囨崲鏍戝舰', poseTwo: '鍙屾墜缂╂斁 / 鍒囨崲', poseRotate: '绉诲姩 路 鏃嬭浆', poseGone: '绛夊緟璇嗗埆',
    idleFist: '绛夊緟璇嗗埆 路 0 鎵?,
    wishNeedNick: '璇峰厛鍐欎笅鏄电О銆?, wishNeedText: '璇峰啓涓嬩竴鍙ユ効鏈涖€?, wishTooLong: '鏄电О鏈€澶?20 瀛楋紝鎰挎湜鏈€澶?140 瀛椼€?, wishAdded: '鎰挎湜宸叉寕涓婂湥璇炴爲銆?,
    wishSample1: '鎰挎墍蹇典箣浜猴紝骞冲畨鍠滀箰銆?, wishSample2: '甯屾湜鏄庡勾鐨勪粖澶╋紝鎴戜滑杩樺湪褰兼韬梺銆?, wishSample3: '鍐ぉ寰堝喎锛屼絾杩欓噷鐨勫厜寰堟殩銆?,
    sampleNick1: '闆鏃呬汉', sampleNick2: '涓€棰楀皬鏄熸槦', sampleNick3: '鍖楁瀬鏉ヤ俊',
    now: '鍒氬垰', loadedError: '鍦ｈ癁鑸炲彴鏆傛椂鏃犳硶鐐逛寒锛岃鍒锋柊椤甸潰閲嶈瘯銆?, lost: '娓叉煋涓婁笅鏂囧凡涓㈠け锛岃鍒锋柊椤甸潰閲嶅缓绮掑瓙鍦恒€?
  },
  en: {
    edition: 'Christmas Limited', hudHint: 'Show or hide the HUD', treeToggle: 'Trees', treeHint: 'Open the five trees and palettes panel',
    musicHint: 'Play background music', music: 'Music', merrySub: 'Christmas Limited 路 2026', liveEdition: 'Limited event',
    lede: 'Let every spark of light land on a wish.', opening: 'Opening', treeNow: 'Current tree', particles: 'Particles', autoNext: 'Auto tour',
    atlasTitle: 'Five Christmas Trees',
    tree0: 'Classic Spiral', tree0en: 'CLASSIC SPIRAL', tree1: 'Snow Cedar', tree1en: 'SNOW CEDAR',
    tree2: 'Pulse Lights', tree2en: 'PULSE LIGHTS', tree3: 'Star & Gifts', tree3en: 'STAR & GIFTS', tree4: 'Aurora Night', tree4en: 'AURORA NIGHT',
    themesLabel: 'Aurora palette', themeBorealis: 'Borealis', themeEmber: 'Golden Embers', themeRose: 'Rose Polar',
    autoOn: '30s auto tour 路 on', autoOff: '30s auto tour 路 paused', autoReduced: 'Reduced motion 路 auto tour off',
    atlasHint: 'Press Q / E, arrow keys, scroll or use gestures to switch trees. Auto tour advances every 30s and restarts on a manual switch.',
    replay: 'Light the tree', replayAlt: '/ Replay', burst: 'Starlight burst', wishes: 'Wishes', gesture: 'Gesture',
    blessingTitle: 'A gift is open', blessingSign: 'Christmas Limited 路 2026',
    wishTitle: 'Leave a wish in the snow', wishHint: 'Plain-text wishes 路 saved only on this device.', nickLabel: 'Name',
    nickPlaceholder: 'What shall we call you?', wishLabel: 'Wish', wishPlaceholder: 'Write one warm wish鈥?, wishSubmit: 'Hang it up',
    gestureOn: 'Gesture is on', gestureOff: 'Gesture', musicOn: 'Turn background music off', musicOff: 'Play background music',
    introPlaying: 'Opening in progress 鈥?trees unlock when it finishes.', treeChanged: 'Tree changed.', themeChanged: 'Palette changed.',
    autoChanged: 'Auto tour updated.', burstDone: 'A starlight burst.', introReplayed: 'The Christmas opening is replaying.',
    gestureRequest: 'Requesting camera鈥?, gestureLoading: 'Loading hand tracking鈥?, gestureActive: 'Gesture is on',
    gestureWaiting: 'Gesture is on 路 place your hand in view', gestureUnsupported: 'Camera gestures are not supported here', gestureDenied: 'Camera permission denied 路 gesture unavailable',
    gestureError: 'Gesture unavailable 路 tap again to retry', gestureStopped: 'Gesture off', gestureNoHand: 'No hand detected',
    poseOpen: 'Open palm', poseFist: 'Fist 路 starlight burst', poseV: 'V sign 路 switch tree', poseTwo: 'Two hands 路 zoom / switch', poseRotate: 'Move 路 rotate', poseGone: 'Waiting',
    idleFist: 'Waiting 路 0 hands',
    wishNeedNick: 'Please add a name first.', wishNeedText: 'Please write a wish.', wishTooLong: 'Name up to 20 characters; wish up to 140.', wishAdded: 'Your wish is now on the tree.',
    wishSample1: 'May everyone you love be safe and joyful.', wishSample2: 'Hope we are still beside each other this time next year.', wishSample3: 'Winter is cold, but the light here is warm.',
    sampleNick1: 'Snowbound', sampleNick2: 'A little star', sampleNick3: 'Post from the North',
    now: 'just now', loadedError: 'The Christmas stage could not be lit. Please refresh and try again.', lost: 'The rendering context was lost. Refresh to rebuild the particle field.'
  }
};

const PHASES = {
  zh: ['鍐闄嶄复', '闆﹪閫佺', '鏄熺钀藉湴', '鏉鹃拡鐢熼暱', '鐐逛寒鍦ｈ癁', '娓╂殩鐩镐即', 'Merry Christmas'],
  en: ['Winter night falls', 'Sleigh of wishes', 'A seed of light', 'Pines awaken', 'Lights come alive', 'Warmth gathers', 'Merry Christmas']
};
const GIFT_TEXT = {
  zh: [
    ['绀肩墿宸叉墦寮€', '鐏凡缁忎寒浜嗭紝鎰夸綘鐨勬効鏈涙鍦ㄨ刀鏉ャ€?], ['鍐鐨勭绂?, '闆惤鏃犲０锛屾効浣犳兂蹇电殑浜哄钩瀹夊枩涔愩€?], ['鏉ヨ嚜鍦ｈ癁鐨勫厜', '鏂扮殑涓€椤靛氨瑕佺炕寮€锛屾効浣犺娓╂煍浠ュ緟銆?]
  ],
  en: [
    ['A gift is open', 'The lights are on. May your wish be on its way.'], ['A winter blessing', 'Soft snow, quiet joy to everyone you hold dear.'], ['Light from Christmas', 'A new page is turning. May you be met with kindness.']
  ]
};
const SAMPLE_KEYS = [['sampleNick1', 'wishSample1'], ['sampleNick2', 'wishSample2'], ['sampleNick3', 'wishSample3']];
const STORAGE_KEY = 'hform.christmas.wishes.v1';

let app = null;
let els = {};
let engine = null;
let sky = null;
let lang = 'zh';
let fallbackReason = '';
let readyMarked = false;
let disposed = false;
let lastPhase = -1;
let lastTree = -1;
let lastTheme = -1;
let lastAutoKey = '';
let lastAutoSeconds = '';
let lastCount = '';
let lastTitle = '';
let lastBgmShown = '';

/* Audio: one HTMLAudioElement, one dedicated AudioContext, one master gain.
   BGM bed = 0.22; the engine's sleigh / ornament chimes use a separate gain. */
let audioCtx = null;
let bgm = null;
let bgmGain = null;
let bgmSource = null;
let bgmDirect = false;
let musicOn = false;
let bgmLevel = 0;
let bgmFade = null;
let bgmStopTimer = 0;
let bgmFadeTimer = 0;

/* Gesture resources are lazy: no camera request and no model download until
   the visitor presses the gesture button. */
let gesture = null;
let feedback = null;
let gestureLoadingPromise = null;
let gestureBusy = false;
let gesturePanelOpen = false;
let gestureFistLatch = false;
let gestureVLatch = false;
let lastGestureReadout = '';
let lastGestureStatus = '';
let lastGestureState = 'idle';

/* Wishes are ONLY ever rendered with textContent 鈥?never innerHTML. */
let wishes = [];
let noticeTimer = 0;

function $(id) { return document.getElementById(id); }
function t(key) { return (TEXT[lang] && TEXT[lang][key]) || TEXT.zh[key] || key; }
function clamp(v, a, b) { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : a; }
function pad2(n) { return String(n).padStart(2, '0'); }

function cacheElements() {
  const ids = [
    'christmas-app', 'christmas-sky', 'christmas-sky-gl', 'christmas-stage', 'xmas-merry',
    'xmas-phase-label', 'xmas-phase-label-2', 'xmas-phase-fill', 'xmas-tree-name', 'xmas-count',
    'xmas-auto-count', 'xmas-tree-list', 'xmas-theme-list', 'xmas-theme-name', 'xmas-auto', 'xmas-auto-label',
    'xmas-explorer', 'explorer-close', 'tree-toggle', 'hud-toggle', 'lang-toggle', 'music-toggle', 'replay-btn',
    'burst-btn', 'wish-btn', 'wish-count-badge', 'gesture-btn', 'gesture-label', 'gesture-preview', 'gesture-status',
    'gesture-readout', 'gesture-canvas', 'gesture-video', 'xmas-blessing', 'blessing-close', 'blessing-gift',
    'blessing-title', 'blessing-text', 'wish-backdrop', 'wish-drawer', 'wish-close', 'wish-list', 'wish-form',
    'wish-nick', 'wish-text', 'wish-count-live', 'wish-error', 'wish-submit', 'xmas-status', 'xmas-sr-status'
  ];
  const out = {};
  for (const id of ids) out[id] = $(id);
  /* Friendly alias used by HUD/intro code; keep it in the cached map so
     --xmas-title-opacity, data-phase and the wheel listener actually bind. */
  out.app = out['christmas-app'];
  return out;
}

function announce(message) {
  if (els['xmas-sr-status']) els['xmas-sr-status'].textContent = message;
}

function showNotice(message, isError) {
  const status = els['xmas-status'];
  if (!status) return;
  status.textContent = message;
  if (!readyMarked) return;
  const html = document.documentElement;
  if (noticeTimer) clearTimeout(noticeTimer);
  html.dataset.xmasReady = 'error';
  noticeTimer = setTimeout(() => {
    noticeTimer = 0;
    if (!disposed) html.dataset.xmasReady = 'ready';
  }, isError ? 4200 : 2600);
}

/* ------------------------------------------------------------------ i18n */
function applyLanguage(next) {
  lang = next === 'en' ? 'en' : 'zh';
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key && Object.prototype.hasOwnProperty.call(TEXT[lang], key)) node.textContent = t(key);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    const key = node.getAttribute('data-i18n-title');
    if (key && TEXT[lang][key]) node.title = t(key);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    const key = node.getAttribute('data-i18n-placeholder');
    if (key && TEXT[lang][key]) node.placeholder = t(key);
  });
  const langBtn = els['lang-toggle'];
  if (langBtn) langBtn.setAttribute('aria-label', lang === 'en' ? 'Switch to Chinese' : 'Switch to English');
  if (els.app) els.app.dataset.lang = lang;
  const musicBtn = els['music-toggle'];
  if (musicBtn) musicBtn.title = musicOn ? t('musicOn') : t('musicOff');
  applyTreeUI(); applyThemeUI(); applyAutoUI(); applyPhaseLabel(); renderWishes(); syncBlessingLanguage(); updateCount(true);
  updateGestureLanguage();
}

/* ------------------------------------------------------------- snapshot/UI */
function applyPhaseLabel() {
  const phase = clamp(Number(els.app && els.app.dataset.phase) || 0, 0, 6) | 0;
  const text = PHASES[lang][phase] || PHASES[lang][0];
  if (els['xmas-phase-label']) els['xmas-phase-label'].textContent = text;
  if (els['xmas-phase-label-2']) els['xmas-phase-label-2'].textContent = text;
}

function applyTreeUI(snapshot) {
  const snap = snapshot || (engine && engine.christmasSnapshot && engine.christmasSnapshot()) || null;
  const mode = snap ? snap.treeMode : -1;
  if (mode < 0 || !CHRISTMAS_TREES[mode]) return;
  lastTree = mode;
  document.querySelectorAll('.xmas-tree').forEach((btn) => {
    const active = Number(btn.dataset.tree) === mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (els['xmas-tree-name']) {
    els['xmas-tree-name'].textContent = lang === 'en' ? CHRISTMAS_TREES[mode].en : CHRISTMAS_TREES[mode].label;
  }
  if (els.app) els.app.dataset.tree = CHRISTMAS_TREES[mode].id;
}

function applyThemeUI(snapshot) {
  const snap = snapshot || (engine && engine.christmasSnapshot && engine.christmasSnapshot()) || null;
  if (!snap) return;
  const index = Number.isInteger(snap.theme) ? snap.theme : 0;
  lastTheme = index;
  document.querySelectorAll('.xmas-theme').forEach((btn) => {
    const active = Number(btn.dataset.theme) === index;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (els['xmas-theme-name']) els['xmas-theme-name'].textContent = lang === 'en' ? snap.themeLabelEn : snap.themeLabel;
  if (els.app) els.app.dataset.theme = snap.themeId || ['borealis', 'ember', 'rose'][index] || 'borealis';
}

function applyAutoUI(snapshot) {
  const snap = snapshot || (engine && engine.christmasSnapshot && engine.christmasSnapshot()) || null;
  if (!snap || !els['xmas-auto']) return;
  const reduced = !!snap.reduced;
  const on = !!snap.auto && !reduced;
  const key = reduced ? 'reduced' : (on ? 'on' : 'off');
  els['xmas-auto'].disabled = reduced;
  els['xmas-auto'].setAttribute('aria-pressed', on ? 'true' : 'false');
  if (els['xmas-auto-label']) {
    els['xmas-auto-label'].textContent = reduced ? t('autoReduced') : (on ? t('autoOn') : t('autoOff'));
  }
  lastAutoKey = key;
}

function updatePhaseUI(phase) {
  if (phase === lastPhase) return;
  lastPhase = phase;
  if (els.app) els.app.dataset.phase = String(phase);
  applyPhaseLabel();
}

function updateCount(force) {
  if (!engine || !els['xmas-count']) return;
  let count = 0;
  try { count = Number(engine.state && engine.state.count) || 0; } catch (err) { count = 0; }
  if (!count && engine.data) count = Number(engine.data.count) || 0;
  const text = count ? count.toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN') : '鈥?;
  if (force || text !== lastCount) { lastCount = text; els['xmas-count'].textContent = text; }
}

function titleOpacity(title) {
  const value = clamp(title, 0, 1);
  if (els.app) {
    els.app.style.setProperty('--xmas-title-opacity', value.toFixed(3));
    els.app.style.setProperty('--xmas-title-shift', ((1 - value) * 26).toFixed(1) + 'px');
  }
}

/* The single rAF calls this after each engine frame: sky, intro, HUD, BGM meter. */
function tick() {
  if (disposed || !engine) return;
  let tl = null;
  try { tl = engine.christmasTimeline ? engine.christmasTimeline() : null; } catch (err) { tl = null; }
  if (tl) {
    updatePhaseUI(clamp(tl.phase | 0, 0, 6));
    titleOpacity(tl.title);
    const introState = tl.ready ? 'ready' : 'playing';
    if (els.app) {
      if (els.app.dataset.intro !== introState) els.app.dataset.intro = introState;
      if (tl.ready) els.app.classList.remove('is-replaying', 'is-reduced-replay');
    }
    if (els['xmas-phase-fill']) {
      const pct = (clamp(tl.progress, 0, 1) * 100).toFixed(1) + '%';
      if (els['xmas-phase-fill'].style.width !== pct) els['xmas-phase-fill'].style.width = pct;
    }
    if (els['burst-btn']) els['burst-btn'].disabled = !tl.ready;
  }
  let snap = null;
  try { snap = engine.christmasSnapshot ? engine.christmasSnapshot() : null; } catch (err) { snap = null; }
  if (snap) {
    if (snap.treeMode !== lastTree) applyTreeUI(snap);
    if (snap.theme !== lastTheme) applyThemeUI(snap);
    const key = snap.reduced ? 'reduced' : (snap.auto ? 'on' : 'off');
    if (key !== lastAutoKey) applyAutoUI(snap);
    const autoAge = engine.christmas && Number.isFinite(engine.christmas.autoAge) ? engine.christmas.autoAge : 0;
    const seconds = snap.auto ? Math.max(0, Math.ceil(30 - autoAge)) + 's' : '鈥?;
    if (seconds !== lastAutoSeconds && els['xmas-auto-count']) { lastAutoSeconds = seconds; els['xmas-auto-count'].textContent = seconds; }
  }
  const titleText = tl ? Number(tl.title).toFixed(2) : '';
  if (titleText !== lastTitle) lastTitle = titleText;
  updateCount(false);
  updateBgmMeter();
}

function bootSnapshot() {
  updateBgmMeter();
  const tl = engine && engine.christmasTimeline ? engine.christmasTimeline() : null;
  if (tl) { titleOpacity(tl.title); updatePhaseUI(clamp(tl.phase | 0, 0, 6)); }
  const snap = engine && engine.christmasSnapshot ? engine.christmasSnapshot() : null;
  if (snap) { applyTreeUI(snap); applyThemeUI(snap); applyAutoUI(snap); }
  updateCount(true);
  tick();
}

/* ------------------------------------------------------------------- sky */
function mountSky() {
  const canvas = els['christmas-sky-gl'];
  const host = els['christmas-sky'];
  if (host) host.removeAttribute('data-christmas-sky-fallback');
  if (canvas) canvas.style.visibility = '';
  try {
    sky = createChristmasSky(canvas);
    // First paint is immediate; the WebGL sky must never wait for the particles.
    sky.render(0);
  } catch (err) {
    fallbackReason = 'SKY_INIT_ERROR';
    if (host) host.setAttribute('data-christmas-sky-fallback', '1');
    if (typeof console !== 'undefined' && console.warn) console.warn('[christmas] sky init fallback:', err && err.message ? err.message : err);
  }
}

/* ------------------------------------------------------------------ trees */
function introReady() {
  if (!engine) return false;
  try { return !!engine.christmasTimeline().ready; } catch (err) { return false; }
}

function switchTree(value, source) {
  if (!engine) return false;
  if (!introReady()) {
    announce(t('introPlaying'));
    return false;
  }
  let ok = false;
  if (typeof value === 'number' && Number.isInteger(value)) {
    ok = engine.setTreeMode(value);
  } else if (value === -1 || value === 1) {
    ok = engine.cycleChristmasTree(value);
  }
  if (ok) {
    const snap = engine.christmasSnapshot();
    applyTreeUI(snap);
    applyAutoUI(snap);
    lastAutoSeconds = '';
    if (els.app) els.app.dataset.lastTreeSwitch = source || 'manual';
    announce(t('treeChanged'));
  }
  return ok;
}

function replayIntro() {
  if (!engine) return;
  hideBlessing();
  if (app) {
    app.classList.remove('is-replaying', 'is-reduced-replay');
    void app.offsetWidth;
    app.classList.add('is-replaying');
    if (engine.christmasSnapshot && engine.christmasSnapshot().reduced) app.classList.add('is-reduced-replay');
  }
  // Unlock the synthesised sleigh bells from this real user gesture; the
  // BGM stays independent and still waits for its own Music button click.
  try { engine.unlockChristmasAudio(); } catch (err) { /* optional */ }
  engine.replayChristmasIntro();
  lastPhase = -1;
  lastTitle = '';
  try { titleOpacity(0); } catch (err) { /* best effort */ }
  announce(t('introReplayed'));
  tick();
}

/* ------------------------------------------------------------------ music */
function ensureAudioContext() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!audioCtx || audioCtx.state === 'closed') audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') {
      const p = audioCtx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    return audioCtx;
  } catch (err) { return null; }
}

function makeBgm() {
  if (bgm) return bgm;
  bgm = new Audio(BGM_SRC);
  bgm.loop = true;
  bgm.preload = 'auto';
  bgm.volume = 1;
  const ctx = audioCtx;
  if (ctx) {
    try {
      bgmSource = ctx.createMediaElementSource(bgm);
      bgmGain = ctx.createGain();
      bgmGain.gain.value = 0;
      bgmSource.connect(bgmGain);
      bgmGain.connect(ctx.destination);
    } catch (err) {
      bgmGain = null; bgmSource = null; bgmDirect = true;
    }
  } else {
    bgmDirect = true;
  }
  return bgm;
}

function updateBgmMeter() {
  if (!bgmFade) return;
  const p = clamp((performance.now() - bgmFade.start) / Math.max(1, bgmFade.ms), 0, 1);
  const value = bgmFade.from + (bgmFade.to - bgmFade.from) * p;
  if (Math.abs(value - bgmLevel) > 0.0005 || p >= 1) bgmLevel = value;
  if (p >= 1) {
    bgmLevel = bgmFade.to;
    bgmFade = null;
  }
  const shown = bgmLevel.toFixed(3);
  if (shown !== lastBgmShown && els['music-toggle']) {
    lastBgmShown = shown;
    els['music-toggle'].dataset.bgmVolume = shown;
    if (els.app) els.app.dataset.bgm = shown;
  }
}

function startMusic() {
  if (musicOn) return;
  const ctx = ensureAudioContext();
  if (bgmStopTimer) { clearTimeout(bgmStopTimer); bgmStopTimer = 0; }
  makeBgm();
  musicOn = true;
  if (els['music-toggle']) {
    els['music-toggle'].setAttribute('aria-pressed', 'true');
    els['music-toggle'].title = t('musicOn');
  }
  const from = bgmLevel;
  bgmFade = { start: performance.now(), ms: BGM_FADE_IN, from, to: BGM_LEVEL };
  if (ctx && bgmGain) {
    const now = ctx.currentTime;
    try {
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(Math.max(0.0001, bgmGain.gain.value), now);
      bgmGain.gain.linearRampToValueAtTime(BGM_LEVEL, now + BGM_FADE_IN / 1000);
    } catch (err) {
      bgmDirect = true; bgm.volume = BGM_LEVEL;
    }
  } else {
    // No Web Audio: still fade the element with a small safe interval.
    if (bgmFadeTimer) clearInterval(bgmFadeTimer);
    bgmFadeTimer = setInterval(() => {
      if (!musicOn || !bgm || !bgmFade) { if (bgmFadeTimer) { clearInterval(bgmFadeTimer); bgmFadeTimer = 0; } return; }
      updateBgmMeter();
      try { bgm.volume = bgmLevel; } catch (err) { /* ignore */ }
    }, 60);
  }
  try {
    const p = bgm.play();
    if (p && typeof p.catch === 'function') p.catch((err) => {
      if (!musicOn) return;
      musicOn = false;
      if (els['music-toggle']) els['music-toggle'].setAttribute('aria-pressed', 'false');
      showNotice(lang === 'en' ? 'Music could not start. Tap Music again.' : '闊充箰鏆傛椂鏃犳硶鎾斁锛岃鍐嶇偣涓€娆♀€滈煶涔愨€濄€?, true);
      announce(String(err && err.message ? err.message : err));
    });
  } catch (err) {
    showNotice(lang === 'en' ? 'Music could not start. Tap Music again.' : '闊充箰鏆傛椂鏃犳硶鎾斁锛岃鍐嶇偣涓€娆♀€滈煶涔愨€濄€?, true);
  }
}

function stopMusic(immediate) {
  if (!bgm && !musicOn) return;
  const wasOn = musicOn;
  musicOn = false;
  if (els['music-toggle']) {
    els['music-toggle'].setAttribute('aria-pressed', 'false');
    els['music-toggle'].title = t('musicOff');
  }
  if (!bgm) return;
  const ctx = audioCtx;
  const ms = immediate ? 0 : BGM_FADE_OUT;
  if (immediate) {
    bgmLevel = 0;
    try { bgm.pause(); bgm.currentTime = 0; } catch (err) { /* ignore */ }
    if (bgmGain && ctx) { try { bgmGain.gain.cancelScheduledValues(ctx.currentTime); bgmGain.gain.value = 0; } catch (err) { /* ignore */ } }
    if (bgmStopTimer) { clearTimeout(bgmStopTimer); bgmStopTimer = 0; }
    bgmFade = null;
    updateBgmMeter();
    return;
  }
  bgmFade = { start: performance.now(), ms, from: bgmLevel, to: 0 };
  if (ctx && bgmGain) {
    try {
      const now = ctx.currentTime;
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(Math.max(0.0001, bgmGain.gain.value), now);
      bgmGain.gain.linearRampToValueAtTime(0, now + ms / 1000);
    } catch (err) { /* element stop below still runs */ }
  } else if (bgm) {
    // The fallback meter interval from startMusic keeps fading element.volume.
  }
  if (bgmStopTimer) clearTimeout(bgmStopTimer);
  bgmStopTimer = setTimeout(() => {
    bgmStopTimer = 0;
    if (musicOn) return;
    try { bgm.pause(); bgm.currentTime = 0; } catch (err) { /* ignore */ }
    bgmLevel = 0;
    updateBgmMeter();
  }, ms + 40);
  if (!wasOn && ms === 0) return;
}

function toggleMusic() { if (musicOn) stopMusic(false); else startMusic(); }

function disposeMusic() {
  if (bgmStopTimer) { clearTimeout(bgmStopTimer); bgmStopTimer = 0; }
  if (bgmFadeTimer) { clearInterval(bgmFadeTimer); bgmFadeTimer = 0; }
  if (bgm) {
    try { bgm.pause(); bgm.removeAttribute('src'); bgm.load(); } catch (err) { /* ignore */ }
    try { bgmSource && bgmSource.disconnect(); } catch (err) { /* ignore */ }
    try { bgmGain && bgmGain.disconnect(); } catch (err) { /* ignore */ }
  }
  bgm = null; bgmGain = null; bgmSource = null; musicOn = false; bgmLevel = 0; bgmFade = null;
  if (audioCtx) { try { const p = audioCtx.close(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* ignore */ } }
  audioCtx = null;
}

/* --------------------------------------------------------------- blessing */
let currentGiftIndex = 0;
let blessingVisible = false;
function showBlessing(info) {
  const index = clamp(Number(info && info.index) | 0, 0, Math.max(0, CHRISTMAS_GIFTS.length - 1));
  currentGiftIndex = index;
  const copy = GIFT_TEXT[lang][index] || GIFT_TEXT[lang][0];
  if (els['blessing-gift']) els['blessing-gift'].textContent = 'GIFT ' + pad2(index + 1);
  if (els['blessing-title']) els['blessing-title'].textContent = copy[0];
  if (els['blessing-text']) els['blessing-text'].textContent = copy[1];
  if (els['xmas-blessing']) els['xmas-blessing'].hidden = false;
  blessingVisible = true;
  if (els.app) els.app.dataset.lastGift = String(index);
  announce(copy[0] + ' ' + copy[1]);
}
function hideBlessing() {
  if (els['xmas-blessing']) els['xmas-blessing'].hidden = true;
  blessingVisible = false;
}
function syncBlessingLanguage() {
  if (!blessingVisible) return;
  const copy = GIFT_TEXT[lang][currentGiftIndex] || GIFT_TEXT[lang][0];
  if (els['blessing-title']) els['blessing-title'].textContent = copy[0];
  if (els['blessing-text']) els['blessing-text'].textContent = copy[1];
}
function closeBlessing() { hideBlessing(); if (els['replay-btn']) els['replay-btn'].focus(); }

/* --------------------------------------------------------------- wishes */
function safeReadWishes() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((w) => w && typeof w === 'object')
      .map((w) => ({
        nick: String(w.nick == null ? '' : w.nick).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 20) || '鈥?,
        text: String(w.text == null ? '' : w.text).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 140),
        ts: Number(w.ts) || Date.now()
      }))
      .filter((w) => w.text)
      .slice(0, 80);
  } catch (err) { return []; }
}

function saveWishes() {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wishes.slice(0, 80))); return true; } catch (err) { return false; }
}

function sampleWishes() {
  return SAMPLE_KEYS.map((keys, i) => ({ nick: t(keys[0]), text: t(keys[1]), ts: 0, sample: i }));
}

function appendWishNode(nick, text, isSample) {
  const item = document.createElement('article');
  item.className = 'xmas-wish' + (isSample ? ' is-sample' : '');
  const head = document.createElement('header');
  const name = document.createElement('b');
  name.textContent = nick;
  const time = document.createElement('time');
  time.textContent = isSample ? '路' : t('now');
  head.appendChild(name); head.appendChild(time);
  const body = document.createElement('p');
  body.textContent = text;
  item.appendChild(head); item.appendChild(body);
  els['wish-list'].appendChild(item);
}

function renderWishes() {
  const list = els['wish-list'];
  if (!list) return;
  list.replaceChildren();
  const stored = safeReadWishes();
  const shown = stored.length ? stored : sampleWishes();
  shown.forEach((w) => appendWishNode(w.nick, w.text, !!w.sample || !stored.length));
  if (els['wish-count-badge']) {
    const count = stored.length + (stored.length ? 0 : SAMPLE_KEYS.length);
    els['wish-count-badge'].textContent = String(count);
  }
  updateWishCounter();
}

let wishDrawerOpen = false;
function openWishDrawer() {
  wishDrawerOpen = true;
  if (els['wish-backdrop']) els['wish-backdrop'].hidden = false;
  const d = els['wish-drawer'];
  if (d) {
    d.classList.add('is-open');
    d.setAttribute('aria-hidden', 'false');
    d.removeAttribute('inert');
  }
  if (els['wish-btn']) els['wish-btn'].setAttribute('aria-expanded', 'true');
  renderWishes();
  if (els['wish-nick']) setTimeout(() => { try { els['wish-nick'].focus(); } catch (err) { /* ignore */ } }, 30);
}
function closeWishDrawer(refocus) {
  wishDrawerOpen = false;
  if (els['wish-backdrop']) els['wish-backdrop'].hidden = true;
  const d = els['wish-drawer'];
  if (d) {
    d.classList.remove('is-open');
    d.setAttribute('aria-hidden', 'true');
    d.setAttribute('inert', '');
  }
  if (els['wish-btn']) {
    els['wish-btn'].setAttribute('aria-expanded', 'false');
    if (refocus) { try { els['wish-btn'].focus(); } catch (err) { /* ignore */ } }
  }
}
function updateWishCounter() {
  const len = els['wish-text'] ? els['wish-text'].value.length : 0;
  if (els['wish-count-live']) els['wish-count-live'].textContent = len + ' / 140';
}
function submitWish(event) {
  if (event) event.preventDefault();
  if (!els['wish-nick'] || !els['wish-text']) return;
  const nick = els['wish-nick'].value.trim();
  const text = els['wish-text'].value.trim();
  let problem = '';
  if (!nick) problem = t('wishNeedNick');
  else if (!text) problem = t('wishNeedText');
  else if (nick.length > 20 || text.length > 140) problem = t('wishTooLong');
  if (els['wish-error']) els['wish-error'].textContent = problem;
  if (problem) { announce(problem); return; }
  const stored = safeReadWishes();
  stored.unshift({ nick: nick.slice(0, 20), text: text.slice(0, 140), ts: Date.now() });
  wishes = stored.slice(0, 80);
  saveWishes();
  els['wish-nick'].value = ''; els['wish-text'].value = '';
  updateWishCounter();
  renderWishes();
  if (els['wish-error']) els['wish-error'].textContent = '';
  announce(t('wishAdded'));
  if (els['wish-list'] && els['wish-list'].firstElementChild) {
    try { els['wish-list'].firstElementChild.scrollIntoView({ block: 'nearest' }); } catch (err) { /* ignore */ }
  }
}

/* -------------------------------------------------------------- gesture */
function updateGestureLanguage() {
  if (!els['gesture-btn']) return;
  if (!gesture) els['gesture-label'].textContent = t('gesture');
  if (!gesturePanelOpen) return;
  const st = gesture && gesture.getState ? gesture.getState() : null;
  if (st) {
    statusForGesture(st);
    setGestureReadout(poseLabel(st.pose, st.mode, st.hands), true);
  } else {
    if (els['gesture-status']) els['gesture-status'].textContent = t('gestureOff');
    setGestureReadout(t('idleFist'), true);
  }
}

function poseLabel(pose, mode, hands) {
  if (mode === 'vNext' || mode === 'vPrev') return t('poseV');
  if (pose === 'fist' || mode === 'gather') return t('poseFist');
  if (pose === 'open') return t('poseOpen');
  if (pose === 'two' || hands > 1) return t('poseTwo');
  if (pose === 'v') return t('poseV');
  if (mode === 'rotate') return t('poseRotate');
  if (!hands) return t('gestureNoHand');
  return t('poseRotate');
}

function setGestureReadout(text, force) {
  if (!els['gesture-readout']) return;
  if (!force && text === lastGestureReadout) return;
  lastGestureReadout = text;
  els['gesture-readout'].textContent = text;
}

function statusForGesture(info) {
  if (!info) return;
  lastGestureState = info.state || 'idle';
  let text = '';
  if (info.state === 'requesting') { gestureBusy = true; text = t('gestureRequest'); }
  else if (info.state === 'loading') { gestureBusy = true; text = t('gestureLoading'); }
  else if (info.state === 'active') {
    gestureBusy = false;
    text = info.hands > 0 ? t('gestureActive') : t('gestureWaiting');
  } else if (info.state === 'unsupported') { gestureBusy = false; text = t('gestureUnsupported'); }
  else if (info.state === 'no-camera' || info.state === 'denied' || info.state === 'not-allowed') { gestureBusy = false; text = t('gestureDenied'); }
  else if (info.state === 'error') { gestureBusy = false; text = t('gestureError'); }
  else if (info.state === 'idle') { gestureBusy = false; text = t('gestureOff'); }
  else { gestureBusy = false; text = t('gestureError'); }
  if (els['gesture-status'] && text !== lastGestureStatus) {
    lastGestureStatus = text;
    els['gesture-status'].textContent = text;
  }
  if (els['gesture-btn']) {
    const on = info.state === 'active' || info.state === 'requesting' || info.state === 'loading';
    els['gesture-btn'].setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function handleLandmarks(hands, meta) {
  if (!feedback || !gesturePanelOpen) return;
  try {
    feedback.setVisible(true);
    feedback.present(Array.isArray(hands) ? hands : [], { aspect: meta && Number.isFinite(meta.aspect) ? meta.aspect : (16 / 9) });
  } catch (err) { /* drawing must never break tracking */ }
}

function handleHands(hands, result) {
  if (!result || !engine) return;
  const count = Array.isArray(hands) ? hands.length : 0;
  setGestureReadout(poseLabel(result.pose, result.mode, count), false);
  const isFist = result.pose === 'fist' || result.mode === 'gather';
  if (isFist && !gestureFistLatch) {
    gestureFistLatch = true;
    if (introReady()) {
      engine.christmasBurst();
      announce(t('burstDone'));
    }
  } else if (!isFist) {
    gestureFistLatch = false;
  }
  const isV = result.mode === 'vNext' || result.mode === 'vPrev';
  if (isV && !gestureVLatch) {
    gestureVLatch = true;
    switchTree(result.mode === 'vPrev' ? -1 : 1, 'gesture');
  } else if (!isV) {
    gestureVLatch = false;
  }
  // sceneNext / scenePrev are already forwarded to engine.interact() by the
  // controller; forwarding them again here would skip a tree. Do not.
}

function ensureGesture() {
  if (gesture) return Promise.resolve(true);
  if (gestureLoadingPromise) return gestureLoadingPromise;
  gestureLoadingPromise = (async () => {
    try {
      const [controllerMod, feedbackMod] = await Promise.all([
        import('./gesture-controller.js?v=' + VERSION),
        import('./gesture-feedback.js?v=' + VERSION)
      ]);
      feedback = new feedbackMod.GestureFeedback({
        canvas: $('gesture-canvas'), video: $('gesture-video'), mode: 'particles',
        onExpire: () => { if (!disposed) setGestureReadout(t('idleFist'), true); }
      });
      gesture = new controllerMod.GestureController({
        getEngine: () => engine,
        video: $('gesture-video'),
        onLandmarks: handleLandmarks,
        onHands: handleHands,
        onState: (info) => {
          if (disposed) return;
          statusForGesture(info);
        }
      });
      return true;
    } catch (err) {
      if (els['gesture-status']) els['gesture-status'].textContent = t('gestureError');
      setGestureReadout(t('gestureError'), true);
      announce(String(err && err.message ? err.message : err));
      throw err;
    } finally {
      gestureLoadingPromise = null;
    }
  })();
  return gestureLoadingPromise;
}

async function enableGesture() {
  if (gestureBusy) return;
  gestureFistLatch = false; gestureVLatch = false;
  if (els['gesture-preview']) els['gesture-preview'].hidden = false;
  gesturePanelOpen = true;
  if (els['gesture-btn']) els['gesture-btn'].setAttribute('aria-pressed', 'true');
  if (els['gesture-label']) els['gesture-label'].textContent = t('gestureOn');
  if (els['gesture-status']) els['gesture-status'].textContent = t('gestureRequest');
  setGestureReadout(t('idleFist'), true);
  if (els['gesture-readout']) els['gesture-readout'].textContent = t('idleFist');
  gestureBusy = true;
  try {
    await ensureGesture();
    if (disposed) return;
    if (feedback) feedback.setVisible(true);
    const ok = await gesture.enable();
    if (disposed) return;
    const st = gesture.getState();
    statusForGesture(st);
    // Some controller builds resolve false instead of throwing on denial.
    if (st.state !== 'active' && st.state !== 'requesting' && st.state !== 'loading' && !gestureBusy) {
      if (els['gesture-btn']) els['gesture-btn'].setAttribute('aria-pressed', 'false');
    } else if (els['gesture-preview']) {
      els['gesture-preview'].hidden = false;
    }
    if (ok === false && st.state !== 'active') {
      if (els['gesture-status'] && st.state !== 'loading' && st.state !== 'requesting') {
        els['gesture-status'].textContent = t('gestureError');
      }
    }
  } catch (err) {
    gestureBusy = false;
    if (!disposed) {
      if (els['gesture-status']) els['gesture-status'].textContent = t('gestureError');
      if (els['gesture-btn']) els['gesture-btn'].setAttribute('aria-pressed', 'false');
      setGestureReadout(t('gestureError'), true);
      announce(String(err && err.message ? err.message : err));
    }
  }
}

function closeGesturePanel() {
  gesturePanelOpen = false;
  if (els['gesture-preview']) els['gesture-preview'].hidden = true;
  if (els['gesture-btn']) els['gesture-btn'].setAttribute('aria-pressed', 'false');
  if (els['gesture-label']) els['gesture-label'].textContent = t('gesture');
  gestureBusy = false;
  gestureFistLatch = false; gestureVLatch = false;
  if (feedback) { try { feedback.setVisible(false); } catch (err) { /* ignore */ } }
  if (gesture) {
    try {
      const p = gesture.disable ? gesture.disable() : null;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (err) { /* already released */ }
  }
}

function toggleGesture() {
  if (gesturePanelOpen || gestureBusy) closeGesturePanel();
  else enableGesture();
}

function disposeGesture() {
  closeGesturePanel();
  if (gesture) {
    try { gesture.dispose && gesture.dispose(); } catch (err) { /* ignore */ }
    gesture = null;
  }
  if (feedback) {
    try { feedback.destroy && feedback.destroy(); } catch (err) { /* ignore */ }
    feedback = null;
  }
  gestureLoadingPromise = null;
}

/* ------------------------------------------------------------- page state */
function bindEvents() {
  const on = (node, type, fn, opts) => { if (node) node.addEventListener(type, fn, opts); return [node, type, fn, opts]; };
  const offs = [];
  const push = (node, type, fn, opts) => { if (node) { node.addEventListener(type, fn, opts); offs.push([node, type, fn, opts]); } };
  const closeExplorer = (restoreFocus) => {
    if (els['xmas-explorer']) els['xmas-explorer'].classList.add('is-closed');
    if (els['tree-toggle']) {
      els['tree-toggle'].setAttribute('aria-expanded', 'false');
      if (restoreFocus) { try { els['tree-toggle'].focus(); } catch (err) { /* ignore */ } }
    }
  };

  push(els['lang-toggle'], 'click', () => applyLanguage(lang === 'zh' ? 'en' : 'zh'));
  push(els['hud-toggle'], 'click', () => {
    const html = document.documentElement;
    const next = html.dataset.hud === 'off' ? 'on' : 'off';
    html.dataset.hud = next;
    els['hud-toggle'].setAttribute('aria-pressed', next === 'on' ? 'true' : 'false');
  });
  push(els['tree-toggle'], 'click', () => {
    if (!els['xmas-explorer']) return;
    const open = els['xmas-explorer'].classList.toggle('is-closed') === false;
    els['tree-toggle'].setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  push(els['explorer-close'], 'click', () => closeExplorer(true));
  // On phones/tablets the atlas becomes a full-width sheet; keep it tucked away so the tree is visible first.
  const narrowTree = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 980px)') : null;
  if (narrowTree) {
    const syncExplorer = () => { if (narrowTree.matches) closeExplorer(false); };
    syncExplorer();
    push(narrowTree, 'change', syncExplorer);
  }
  if (els['xmas-tree-list']) {
    els['xmas-tree-list'].addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('.xmas-tree') : null;
      if (!btn) return;
      switchTree(Number(btn.dataset.tree), 'manual');
    });
  }
  if (els['xmas-theme-list']) {
    els['xmas-theme-list'].addEventListener('click', (ev) => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('.xmas-theme') : null;
      if (!btn || !engine) return;
      const index = Number(btn.dataset.theme);
      if (engine.setChristmasTheme(index)) {
        applyThemeUI(engine.christmasSnapshot());
        announce(t('themeChanged'));
      }
    });
  }
  push(els['xmas-auto'], 'click', () => {
    if (!engine) return;
    const snap0 = engine.christmasSnapshot();
    if (snap0.reduced) return;
    engine.toggleChristmasAuto();
    const snap = engine.christmasSnapshot();
    applyAutoUI(snap);
    lastAutoSeconds = '';
    announce(t('autoChanged'));
  });
  push(els['replay-btn'], 'click', replayIntro);
  push(els['burst-btn'], 'click', () => {
    if (!engine || !introReady()) return;
    if (engine.christmasBurst()) { announce(t('burstDone')); }
  });
  push(els['music-toggle'], 'click', toggleMusic);
  push(els['wish-btn'], 'click', () => { if (wishDrawerOpen) closeWishDrawer(false); else openWishDrawer(); });
  push(els['wish-close'], 'click', () => closeWishDrawer(true));
  push(els['wish-backdrop'], 'click', () => closeWishDrawer(true));
  push(els['wish-form'], 'submit', submitWish);
  push(els['wish-text'], 'input', updateWishCounter);
  push(els['blessing-close'], 'click', closeBlessing);
  push(els['gesture-btn'], 'click', toggleGesture);

  const keydown = (ev) => {
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      if (wishDrawerOpen) { ev.preventDefault(); closeWishDrawer(true); return; }
      if (blessingVisible) { ev.preventDefault(); closeBlessing(); return; }
      if (gesturePanelOpen) { ev.preventDefault(); closeGesturePanel(); return; }
    }
    const target = ev.target;
    const tag = target && target.tagName ? String(target.tagName).toLowerCase() : '';
    if (wishDrawerOpen || gesturePanelOpen || tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;
    const k = String(ev.key || '').toLowerCase();
    if (k === 'q' || ev.key === 'ArrowLeft') {
      ev.preventDefault();
      switchTree(-1, 'keyboard');
    } else if (k === 'e' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      switchTree(1, 'keyboard');
    }
  };
  push(window, 'keydown', keydown);

  let wheelAt = 0;
  const wheel = (ev) => {
    if (wishDrawerOpen || !engine) return;
    const target = ev.target;
    if (target && target.closest && target.closest('.xmas-explorer, .xmas-drawer, .xmas-gesture')) return;
    if (Math.abs(ev.deltaY) < 6) return;
    ev.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 520) return;
    wheelAt = now;
    switchTree(ev.deltaY > 0 ? 1 : -1, 'wheel');
  };
  push(els.app, 'wheel', wheel, { passive: false });

  const vis = () => {
    if (document.hidden) {
      // Backgrounded: fade the bed over the same ~1s window, then release camera/model resources.
      stopMusic(false);
      closeGesturePanel();
    } else if (!disposed) {
      try { tick(); } catch (err) { /* ignore */ }
    }
  };
  push(document, 'visibilitychange', vis);

  const pagehide = () => {
    stopMusic(true);
    closeGesturePanel();
    if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = 0; }
  };
  push(window, 'pagehide', pagehide);
  const pageshow = (ev) => {
    if (ev.persisted && !disposed) { try { tick(); } catch (err) { /* ignore */ } }
  };
  push(window, 'pageshow', pageshow);
  const beforeunload = () => { teardown(); };
  push(window, 'pagehide', beforeunload);

  // Gesture panel close: a second tap on the button or Escape (handled above).
  els.__offs = offs;
}

function teardown() {
  if (disposed) return;
  disposed = true;
  if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = 0; }
  disposeMusic();
  disposeGesture();
  if (els.__offs) {
    for (const [node, type, fn, opts] of els.__offs) {
      try { if (node) node.removeEventListener(type, fn, opts); } catch (err) { /* ignore */ }
    }
    els.__offs = null;
  }
  if (engine) {
    try { if (engine.dispose) engine.dispose(); } catch (err) { /* ignore */ }
    engine = null;
  }
  if (sky) { try { sky.dispose && sky.dispose(); } catch (err) { /* ignore */ } sky = null; }
}

/* ------------------------------------------------------------------ boot */
async function boot() {
  els = { ...cacheElements() };
  app = els['christmas-app'];
  if (!app || !els['christmas-stage']) return;
  mountSky();
  applyLanguage('zh');
  renderWishes();
  updatePhaseUI(0);
  bindEvents();

  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let initialTree = 0;
  try { const q = new URLSearchParams(location.search); const tq = Number(q.get('tree')); if (Number.isInteger(tq) && tq >= 0 && tq < CHRISTMAS_TREES.length) initialTree = tq; } catch (err) { /* ignore */ }

  const options = {
    reduced,
    mode: 'christmas',
    treeMode: initialTree,
    transparentStage: true,
    dayMode: false,
    mobile: window.matchMedia('(max-width: 760px)').matches || window.matchMedia('(pointer: coarse)').matches,
    onStatus: (status) => {
      if (!status) return;
      if (status.state === 'ready') markReady(status);
      else if (status.state === 'lost') {
        stopMusic(true);
        closeGesturePanel();
        document.documentElement.dataset.xmasReady = 'error';
        if (els['xmas-status']) els['xmas-status'].textContent = t('lost');
        announce(t('lost'));
      }
    },
    onFallback: (info) => {
      fallbackReason = info && info.reason ? String(info.reason).slice(0, 80) : 'CHRISTMAS_PIPELINE_FALLBACK';
      if (els['xmas-status']) els['xmas-status'].textContent = (lang === 'en' ? 'Basic particle tree fallback 路 ' : '鍩虹绮掑瓙鏍戝洖閫€ 路 ') + fallbackReason;
      if (app) app.dataset.fallback = fallbackReason;
      announce((lang === 'en' ? 'Basic particle tree fallback: ' : '鍩虹绮掑瓙鏍戝洖閫€锛?) + fallbackReason);
    },
    onRenderFrame: (dt) => {
      if (disposed) return;
      if (sky) {
        try { sky.render(dt); } catch (err) { /* sky owns its own fail-safe */ }
      }
      tick();
    },
    onTreeMode: (snap) => {
      lastTree = -1;
      applyTreeUI(snap);
      applyAutoUI(snap);
      lastAutoSeconds = '';
      if (snap && snap.morphing) { announce(t('treeChanged')); }
    },
    onTheme: (snap) => { lastTheme = -1; applyThemeUI(snap); },
    onIntro: () => {
      lastPhase = -1; lastTitle = '';
      if (app) {
        app.classList.remove('is-replaying', 'is-reduced-replay');
        void app.offsetWidth;
        app.classList.add('is-replaying');
        if (engine && engine.christmasSnapshot && engine.christmasSnapshot().reduced) app.classList.add('is-reduced-replay');
      }
      applyTreeUI(); applyAutoUI();
      lastAutoSeconds = '';
      titleOpacity(0);
      if (app) app.dataset.intro = 'playing';
    },
    onAutoChristmasTree: (dir) => {
      if (!engine || !introReady()) return;
      if (engine.cycleChristmasTree(dir || 1)) {
        if (app) app.dataset.lastTreeSwitch = 'auto';
        const snap = engine.christmasSnapshot();
        applyTreeUI(snap); applyAutoUI(snap);
        lastAutoSeconds = '';
      }
    },
    onGift: (info) => showBlessing(info),
    onOrnament: (info) => {
      const kind = info && info.kind ? String(info.kind).toUpperCase() : 'ORNAMENT';
      announce((lang === 'en' ? 'Ornament rung: ' : '鎸傞グ宸茬偣浜細') + kind);
      if (app) app.dataset.lastOrnament = kind;
    }
  };

  try {
    engine = new ParticleEngine(els['christmas-stage'], options);
    window.__christmasLab = {
      version: VERSION,
      get engine() { return engine; },
      get sky() { return sky; },
      snapshot: pageSnapshot,
      replay: replayIntro,
      switchTree: (index) => switchTree(index, 'api')
    };
    await engine.init();
    if (disposed) return;
    markReady({ count: engine.data ? engine.data.count : 0 });
    bootSnapshot();
  } catch (err) {
    document.documentElement.dataset.xmasReady = 'error';
    if (els['xmas-status']) els['xmas-status'].textContent = t('loadedError');
    if (app) app.setAttribute('aria-busy', 'false');
    announce(t('loadedError'));
    if (typeof console !== 'undefined' && console.error) console.error('[christmas] stage failed:', err && err.stack ? err.stack : err);
  }
}

let readyTimer = 0;
function markReady(status) {
  if (disposed) return;
  document.documentElement.dataset.xmasReady = 'ready';
  if (els.app) els.app.setAttribute('aria-busy', 'false');
  if (!readyMarked) {
    readyMarked = true;
    if (els['xmas-status']) els['xmas-status'].textContent = fallbackReason
      ? (lang === 'en' ? 'Basic particle tree fallback 路 ' + fallbackReason : '鍩虹绮掑瓙鏍戝洖閫€ 路 ' + fallbackReason)
      : '';
    if (status && status.count) updateCount(true);
  }
  if (els['xmas-auto'] && engine) applyAutoUI(engine.christmasSnapshot());
  if (engine) { try { tick(); } catch (err) { /* ignore */ } }
}

function pageSnapshot() {
  const tl = engine && engine.christmasTimeline ? engine.christmasTimeline() : null;
  const snap = engine && engine.christmasSnapshot ? engine.christmasSnapshot() : null;
  const skyHost = els['christmas-sky'];
  const merry = els['xmas-merry'];
  const navLinks = Array.from(document.querySelectorAll('[data-site-nav] a')).map((a) => ({ text: (a.textContent || '').trim(), href: a.getAttribute('href') || '', label: a.getAttribute('aria-label') || '' }));
  return {
    version: VERSION,
    ready: document.documentElement.dataset.xmasReady || 'loading',
    intro: tl ? { age: Number(tl.age.toFixed ? tl.age.toFixed(2) : tl.age), progress: Number(tl.progress.toFixed ? tl.progress.toFixed(3) : tl.progress), ready: !!tl.ready, phase: tl.phase, title: Number(tl.title.toFixed ? tl.title.toFixed(3) : tl.title), grow: tl.grow, night: tl.night, star: tl.star } : null,
    phase: els.app ? els.app.dataset.phase : '',
    title: {
      opacity: merry ? getComputedStyle(merry).opacity : '',
      text: merry ? (merry.textContent || '').replace(/\s+/g, ' ').trim() : '',
      lines: merry ? Array.from(merry.querySelectorAll('.xmas-merry__line')).map((n) => (n.textContent || '').trim()) : []
    },
    sky: {
      fallback: !!(skyHost && skyHost.hasAttribute('data-christmas-sky-fallback')),
      canvasWidth: els['christmas-sky-gl'] ? els['christmas-sky-gl'].width : 0,
      canvasHeight: els['christmas-sky-gl'] ? els['christmas-sky-gl'].height : 0,
      hasWebGL: !!sky && !skyHost.hasAttribute('data-christmas-sky-fallback')
    },
    tree: snap ? { index: snap.treeMode, id: snap.id, label: snap.labelEn, morphing: snap.morphing, morphProgress: snap.morphProgress, auto: snap.auto, reduced: snap.reduced } : null,
    theme: snap ? { index: snap.theme, id: snap.themeId, label: snap.themeLabelEn } : null,
    bgm: { on: musicOn, level: Number(bgmLevel.toFixed(3)), target: BGM_LEVEL, fadeInMs: BGM_FADE_IN, fadeOutMs: BGM_FADE_OUT, context: audioCtx ? audioCtx.state : 'none', loop: bgm ? !!bgm.loop : false, paused: bgm ? bgm.paused : true },
    gesture: { panelHidden: els['gesture-preview'] ? els['gesture-preview'].hidden : true, busy: gestureBusy, state: gesture ? (gesture.getState().state) : 'idle' },
    fallback: fallbackReason || null,
    nav: navLinks,
    wishing: { open: wishDrawerOpen, stored: safeReadWishes().length, rendered: els['wish-list'] ? els['wish-list'].children.length : 0 },
    lastGift: els.app ? els.app.dataset.lastGift || null : null,
    bloom: engine && engine._bloomCompositeMaterial ? { strength: engine._bloomCompositeMaterial.uniforms.uStrength.value, exposure: engine._bloomCompositeMaterial.uniforms.uExposure.value } : null
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
