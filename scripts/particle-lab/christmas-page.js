/* christmas-page.js — standalone Christmas Limited experience controller (v=9000).
   Owns ONLY the standalone page: the particle engine keeps the single rAF,
   the sky layer is drawn from its onRenderFrame hook, and no root cover,
   weather pipeline or theme controller is imported. */

import { ParticleEngine } from './engine.js?v=9000';
import { CHRISTMAS_TREES, CHRISTMAS_GIFTS } from './christmas.js?v=9000';
import { createChristmasSky } from './christmas-sky.js?v=9000';

const VERSION = '9000';
const editionYear = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Shanghai' }).format(new Date());
const BGM_SRC = new URL('../../assets/audio/christmas-bgm.mp3', import.meta.url).href;
const BGM_LEVEL = 0.22;
const BGM_FADE_IN = 1800;
const BGM_FADE_OUT = 1000;
const REPLAY_DELAY_BURST = 300;

const TEXT = {
  zh: {
    edition: '圣诞限定', hudHint: '显示或隐藏 HUD', treeToggle: '树形', treeHint: '打开五树与主题面板',
    musicHint: '开启背景音乐', music: '音乐', merrySub: '圣诞限定 · ' + editionYear, liveEdition: '限定现场',
    lede: '让每一粒光，都落在愿望上。', opening: '开场', treeNow: '当前树形', particles: '星火粒子', autoNext: '自动巡游',
    atlasTitle: '五棵圣诞树',
    tree0: '经典螺旋树', tree0en: 'CLASSIC SPIRAL', tree1: '松针雪松', tree1en: 'SNOW CEDAR',
    tree2: '彩灯脉冲树', tree2en: 'PULSE LIGHTS', tree3: '星顶礼物树', tree3en: 'STAR & GIFTS', tree4: '极光雪夜树', tree4en: 'AURORA NIGHT',
    themesLabel: '极光配色', themeBorealis: '极光青', themeEmber: '鎏金星河', themeRose: '冰玫极夜',
    autoOn: '30 秒自动巡游 · 开启', autoOff: '30 秒自动巡游 · 已暂停', autoReduced: '减少动态 · 自动巡游已停用',
    atlasHint: 'Q / E、方向键、滚轮或拖拽切换树形；30 秒自动巡游，手动切换后重新计时。',
    interactHint: '拖拽环绕 · 点击金盒开礼 · 轻点挂饰听铃',
    replay: '点亮圣诞树', replayAlt: '/ 重播', skipIntro: '跳过开场', introSkipped: '已跳过开场，进入雪夜。', burst: '星雪爆发', wishes: '留言板', gesture: '手势',
    blessingTitle: '礼物已打开', blessingSign: '圣诞限定 · ' + editionYear,
    wishTitle: '把愿望留在雪夜里', wishHint: '纯文本留言 · 你的愿望只保存在这台设备。', nickLabel: '昵称',
    nickPlaceholder: '怎么称呼你', wishLabel: '愿望', wishPlaceholder: '写下一句温暖的愿望…', wishSubmit: '挂在树上',
    mirrorHint: '镜像 · V 左划下一棵，右划上一棵', gestureOn: '手势已开启', gestureOff: '手势', musicOn: '关闭背景音乐', musicOff: '开启背景音乐',
    introPlaying: '开场进行中，稍候即可切换树形。', treeChanged: '树形已切换。', themeChanged: '极光配色已切换。',
    autoChanged: '自动巡游状态已更新。', burstDone: '星雪已绽放。', introReplayed: '圣诞开场已重新点亮。',
    gestureRequest: '正在请求摄像头…', gestureLoading: '正在加载手势识别…', gestureActive: '手势已开启',
    gestureWaiting: '手势已开启 · 请把手放入画面', gestureUnsupported: '此环境不支持摄像头手势', gestureDenied: '摄像头未授权，手势不可用',
    gestureError: '手势不可用 · 可再次点击重试', gestureStopped: '手势已关闭', gestureNoHand: '未检测到手',
    poseOpen: '张开手掌', poseFist: '握拳 · 星雪爆发', poseV: 'V 手势 · 切换树形', poseTwo: '双手缩放 / 切换', poseRotate: '移动 · 旋转', poseGone: '等待识别',
    idleFist: '等待识别 · 0 手',
    wishNeedNick: '请先写下昵称。', wishNeedText: '请写下一句愿望。', wishTooLong: '昵称最多 20 字，愿望最多 140 字。', wishAdded: '愿望已挂上圣诞树。',
    wishSample1: '愿所念之人，平安喜乐。', wishSample2: '希望明年的今天，我们还在彼此身旁。', wishSample3: '冬天很冷，但这里的光很暖。',
    sampleNick1: '雪夜旅人', sampleNick2: '一颗小星星', sampleNick3: '北极来信',
    now: '刚刚', loadedError: '圣诞舞台暂时无法点亮，请刷新页面重试。', lost: '渲染上下文已丢失，请刷新页面重建粒子场。'
  },
  en: {
    mirrorHint: 'Mirror · V left for next, right for previous',
    edition: 'Christmas Limited', hudHint: 'Show or hide the HUD', treeToggle: 'Trees', treeHint: 'Open the five trees and palettes panel',
    musicHint: 'Play background music', music: 'Music', merrySub: 'Christmas Limited · ' + editionYear, liveEdition: 'Limited event',
    lede: 'Let every spark of light land on a wish.', opening: 'Opening', treeNow: 'Current tree', particles: 'Particles', autoNext: 'Auto tour',
    atlasTitle: 'Five Christmas Trees',
    tree0: 'Classic Spiral', tree0en: 'CLASSIC SPIRAL', tree1: 'Snow Cedar', tree1en: 'SNOW CEDAR',
    tree2: 'Pulse Lights', tree2en: 'PULSE LIGHTS', tree3: 'Star & Gifts', tree3en: 'STAR & GIFTS', tree4: 'Aurora Night', tree4en: 'AURORA NIGHT',
    themesLabel: 'Aurora palette', themeBorealis: 'Borealis', themeEmber: 'Golden Embers', themeRose: 'Rose Polar',
    autoOn: '30s auto tour · on', autoOff: '30s auto tour · paused', autoReduced: 'Reduced motion · auto tour off',
    atlasHint: 'Press Q / E, arrow keys, scroll or use gestures to switch trees. Auto tour advances every 30s and restarts on a manual switch.',
    interactHint: 'Drag to orbit · Click a gift to open it · Tap an ornament to ring it',
    replay: 'Light the tree', replayAlt: '/ Replay', skipIntro: 'Skip intro', introSkipped: 'Opening skipped — welcome to the winter night.', burst: 'Starlight burst', wishes: 'Wishes', gesture: 'Gesture',
    blessingTitle: 'A gift is open', blessingSign: 'Christmas Limited · ' + editionYear,
    wishTitle: 'Leave a wish in the snow', wishHint: 'Plain-text wishes · saved only on this device.', nickLabel: 'Name',
    nickPlaceholder: 'What shall we call you?', wishLabel: 'Wish', wishPlaceholder: 'Write one warm wish…', wishSubmit: 'Hang it up',
    gestureOn: 'Gesture is on', gestureOff: 'Gesture', musicOn: 'Turn background music off', musicOff: 'Play background music',
    introPlaying: 'Opening in progress — trees unlock when it finishes.', treeChanged: 'Tree changed.', themeChanged: 'Palette changed.',
    autoChanged: 'Auto tour updated.', burstDone: 'A starlight burst.', introReplayed: 'The Christmas opening is replaying.',
    gestureRequest: 'Requesting camera…', gestureLoading: 'Loading hand tracking…', gestureActive: 'Gesture is on',
    gestureWaiting: 'Gesture is on · place your hand in view', gestureUnsupported: 'Camera gestures are not supported here', gestureDenied: 'Camera permission denied · gesture unavailable',
    gestureError: 'Gesture unavailable · tap again to retry', gestureStopped: 'Gesture off', gestureNoHand: 'No hand detected',
    poseOpen: 'Open palm', poseFist: 'Fist · starlight burst', poseV: 'V sign · switch tree', poseTwo: 'Two hands · zoom / switch', poseRotate: 'Move · rotate', poseGone: 'Waiting',
    idleFist: 'Waiting · 0 hands',
    wishNeedNick: 'Please add a name first.', wishNeedText: 'Please write a wish.', wishTooLong: 'Name up to 20 characters; wish up to 140.', wishAdded: 'Your wish is now on the tree.',
    wishSample1: 'May everyone you love be safe and joyful.', wishSample2: 'Hope we are still beside each other this time next year.', wishSample3: 'Winter is cold, but the light here is warm.',
    sampleNick1: 'Snowbound', sampleNick2: 'A little star', sampleNick3: 'Post from the North',
    now: 'just now', loadedError: 'The Christmas stage could not be lit. Please refresh and try again.', lost: 'The rendering context was lost. Refresh to rebuild the particle field.'
  }
};

const PHASES = {
  zh: ['极夜初醒', '星尘汇聚', '星种落地', '松林生长', '灯火苏醒', '雪橇祝福', 'Merry Christmas'],
  en: ['Polar night wakes', 'Stardust gathers', 'A seed of light', 'Pines awaken', 'Lights awake', 'Sleigh of wishes', 'Merry Christmas']
};
const GIFT_TEXT = {
  zh: [
    ['礼物已打开', '灯已经亮了，愿你的愿望正在赶来。'], ['冬夜的祝福', '雪落无声，愿你想念的人平安喜乐。'], ['来自圣诞的光', '新的一页就要翻开，愿你被温柔以待。']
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
let lastActivityAt = 0;
let idleHidden = false;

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
let lastGestureReadout = '';
let lastGestureStatus = '';
let lastGestureState = 'idle';

/* Wishes are ONLY ever rendered with textContent — never innerHTML. */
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
    'wish-nick', 'wish-text', 'wish-count-live', 'wish-error', 'wish-submit', 'xmas-status', 'xmas-sr-status',
    'xmas-skip-intro'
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
  window.HJ_SITE_NAV?.refresh();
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
  const text = count ? count.toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN') : '—';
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
    if (els.app) {
      const busy = wishDrawerOpen || gesturePanelOpen || blessingVisible || document.hidden;
      const idle = !!tl.ready && !busy && performance.now() - lastActivityAt > 9000;
      if (idle !== idleHidden) {
        idleHidden = idle;
        els.app.classList.toggle('is-idle', idle);
      }
    }
  }
  let snap = null;
  try { snap = engine.christmasSnapshot ? engine.christmasSnapshot() : null; } catch (err) { snap = null; }
  if (snap) {
    if (snap.treeMode !== lastTree) applyTreeUI(snap);
    if (snap.theme !== lastTheme) applyThemeUI(snap);
    const key = snap.reduced ? 'reduced' : (snap.auto ? 'on' : 'off');
    if (key !== lastAutoKey) applyAutoUI(snap);
    const autoAge = engine.christmas && Number.isFinite(engine.christmas.autoAge) ? engine.christmas.autoAge : 0;
    const seconds = snap.auto ? Math.max(0, Math.ceil(30 - autoAge)) + 's' : '—';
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
  // Manual buttons and the public API use absolute zero-based indices.
  if (source === 'wheel' || source === 'keyboard') {
    ok = engine.cycleChristmasTree(value);
  } else if (Number.isInteger(value)) {
    ok = engine.setTreeMode(value);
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
  lastActivityAt = performance.now();
  idleHidden = false;
  els.app?.classList.remove('is-idle');
  lastPhase = -1;
  lastTitle = '';
  try { titleOpacity(0); } catch (err) { /* best effort */ }
  announce(t('introReplayed'));
  tick();
}

function skipIntro() {
  if (!engine || introReady()) return;
  const ok = engine.skipChristmasIntro ? engine.skipChristmasIntro() : false;
  if (!ok) return;
  lastPhase = -1; lastTitle = '';
  announce(t('introSkipped'));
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
      showNotice(lang === 'en' ? 'Music could not start. Tap Music again.' : '音乐暂时无法播放，请再点一次“音乐”。', true);
      announce(String(err && err.message ? err.message : err));
    });
  } catch (err) {
    showNotice(lang === 'en' ? 'Music could not start. Tap Music again.' : '音乐暂时无法播放，请再点一次“音乐”。', true);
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
        nick: String(w.nick == null ? '' : w.nick).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 20) || '—',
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
  time.textContent = isSample ? '·' : t('now');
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
  // GestureController already dispatched modelNext/modelPrev or sceneNext/
  // scenePrev. Only the engine should advance the tree for one recognised swipe.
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
  gestureFistLatch = false;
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
    if (disposed || !gesturePanelOpen) return;
    if (feedback) feedback.setVisible(true);
    const ok = await gesture.enable();
    if (disposed || !gesturePanelOpen) return;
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
  gestureFistLatch = false;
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
  const dateMark = document.querySelector('[data-edition-year]');
  if (dateMark) dateMark.textContent = editionYear;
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
  push(els['xmas-skip-intro'], 'click', skipIntro);
  const wakeHud = () => {
    lastActivityAt = performance.now();
    if (idleHidden) { idleHidden = false; els.app?.classList.remove('is-idle'); }
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) push(window, ev, wakeHud, { passive: true });
  lastActivityAt = performance.now();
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
  push($('gesture-close'), 'click', () => {
    closeGesturePanel();
    els['gesture-btn']?.focus();
  });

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
      if (els['xmas-status']) els['xmas-status'].textContent = (lang === 'en' ? 'Basic particle tree fallback · ' : '基础粒子树回退 · ') + fallbackReason;
      if (app) app.dataset.fallback = fallbackReason;
      announce((lang === 'en' ? 'Basic particle tree fallback: ' : '基础粒子树回退：') + fallbackReason);
    },
    onRenderFrame: (dt) => {
      if (disposed) return;
      if (sky) {
        try {
          const tl = engine && engine.christmasTimeline ? engine.christmasTimeline() : null;
          if (tl && typeof sky.setStory === 'function') sky.setStory(tl.night || 0, tl.theme || 0, !!tl.reduced);
          sky.render(dt);
        } catch (err) { /* sky owns its own fail-safe */ }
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
      announce((lang === 'en' ? 'Ornament rung: ' : '挂饰已点亮：') + kind);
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
      skipIntro,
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
      ? (lang === 'en' ? 'Basic particle tree fallback · ' + fallbackReason : '基础粒子树回退 · ' + fallbackReason)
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
