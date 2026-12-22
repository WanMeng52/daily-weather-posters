/* ==========================================================================
   HJ.FORM V8.3.6 路 page controller
   Terrain mode is the default; the original V4.9b atmospheric field stays
   selectable in the same page (and on the homepage via cover.js).
   Owns the DOM, city-aware artistic terrain variant, live weather + 7-day
   forecast, and telemetry.
   ========================================================================== */

import { ParticleEngine, THREE_VERSION } from './engine.js?v=8821';
import { EarthIntro } from './earth-transition.js?v=8819';
import {
  GestureFeedback,
  nextGestureView,
  normalizeGestureView,
  resolveGestureAction,
  viewLabel
} from './gesture-feedback.js?v=8819';
import {
  normalizeWeather,
  wxOf,
  qualityLabel
} from './field.js?v=8819';
import { localVoice, researchButton } from './scene-source.js?v=8819';
import { mountFreshCanvas } from './canvas-lifecycle.js?v=8819';
import {
  DEFAULT_MODEL_ID,
  modelFor,
  modelIdForMode,
  modelGroup,
  modelsInGroup,
  nextTopModelId,
  nextGroupModelId,
  resolveModelId
} from './model-registry.js?v=8819';
import { parseSpatialVoiceCommand } from './voice-commands.js?v=8819';
import { createChristmasSky } from './christmas-sky.js?v=8819';

const $ = (id) => document.getElementById(id);
let reduceMotion = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;

const english = () => window.HJ_I18N?.lang === 'en';
const WEATHER_TEXT = {
  clear: '鏅?/ CLEAR',
  clouds: '闃?/ OVERCAST',
  rain: '闆?/ RAIN',
  snow: '闆?/ SNOW',
  storm: '澶ч / WIND',
  fog: '闆?/ FOG'
};

const WX_GLYPH = { clear: '鏅?, clouds: '闃?, rain: '闆?, snow: '闆?, storm: '椋?, fog: '闆? };

const MODE_TEXT = {
  FLOW: 'FLOW 路 鑷劧娴佸姩',
  DISTURB: 'DISTURB 路 灞€閮ㄦ壈鍔?,
  ORBIT: 'ORBIT 路 鎷栧姩瑙傚療',
  DISSOLVE: 'DISSOLVE 路 瑙ｆ瀯鎵╂暎',
  GATHER: 'GATHER 路 閲嶆柊鑱氬悎',
  RAISE: 'RAISE 路 寤虹瓚澧為珮',
  LOWER: 'LOWER 路 寤虹瓚闄嶄綆',
  EXPAND: 'EXPAND 路 鑼冨洿鎵╁紶',
  CONTRACT: 'CONTRACT 路 鏀剁缉瀵嗙粐',
  DECOMPOSE: 'DECOMPOSE 路 鏋勪欢鍒嗚В',
  RECOMPOSE: 'RECOMPOSE 路 鎭㈠瑁呴厤',
  BURST: 'BURST 路 鏄熼洩鐖嗗彂',
  REPEL: 'REPEL 路 鎺掓枼绮掑瓙',
  ATTRACT: 'ATTRACT 路 鍚稿紩绮掑瓙'
};

const MODE_COPY = {
  pavilion: {
    docTitle: 'PAVILION FIELD 路 HJ.FORM V1.2',
    eyebrow: ['PAVILION FIELD', 'CURVED CANOPY / PORTAL FRAMES / 276K POINTS', 'SURFACE 鈫?PARTS 鈫?FLOW'],
    title: ['PAVILION', 'FIELD'],
    lede: '杩炵画鏇茬嚎鎶樻澘闆ㄦ銆佸洓姒€闂ㄥ紡鍒氭灦銆佺珫鍚戞牸鏍呬笌鍦嗗舰灞曢檲鍙版瀯鎴愪竴搴у缓绛戝睍浜€傚紶鎺岃繛缁垎瑙ｏ紝鎻℃嫵骞虫粦閲嶇粍锛涘紑鍚?EXPLODE 鍚庝互鍙屾墜寮€鍚堟帶鍒跺悓涓€鍒嗚В閲忋€?,
    ledeEn: 'A continuous curved canopy, four portal frames, vertical screens and a circular exhibition core form one architectural pavilion. Open palm to decompose, make a fist to reassemble; enable EXPLODE to drive the same amount with two hands.',
    note: '鍘熷垱绋嬪簭鍖栧缓绛戝睍浜?路 鏋勪欢浣嶇Щ浠呯敤浜庣矑瀛愬垎瑙ｈ鍥?路 涓嶆敼鍙樺睍鍘呭伐绋嬪嚑浣曚笌瀵煎嚭 路 寮犳帉鍒嗚В / 鎻℃嫵閲嶇粍 / EXPLODE 鍙屾墜妯″紡',
    noteEn: 'Original procedural architectural pavilion 路 Part displacement is a display-only particle view 路 Not structural calculation'
  },
  mobius: {
    docTitle: 'M脰BIUS FIELD 路 HJ.FORM V8.4.0',
    eyebrow: ['M脰BIUS FIELD', 'SEMI-TWISTED PARTICLE BAND', 'OPEN-METEO 路 ART MAPPING'],
    title: ['M脰BIUS', 'FIELD'],
    lede: '绮掑瓙娌夸竴鏉″崐鎵浆鐨勯棴鍚堝甫娴佸姩锛屽闈㈢炕鍏ョ獎鑴婏紝鍙堝悜鏅繁涓庡唴缂樺洖鍗枫€俈 褰㈡墜鍔挎粦杩囷紝妯″瀷鍦ㄦ墜涓疆鎹紱椋庨洦鍙敼鍙樻祦閫熴€佸瘑搴︿笌杈呭姪鑹诧紝涓嶆媶鏁ｅ甫鐨勭粨鏋勩€?,
    ledeEn: 'Particles stream along a single half-twisted closed band: a wide veil folds into a narrow ridge, then turns through depth and back to its inner edge. Swipe a V-sign to change model; wind and rain alter velocity, density and accent only, never the band itself.',
    note: '鍘熷垱鍙傛暟鍖栨嫇鎵?路 闈炵湡瀹炴潗鏂欐垨鐗╃悊妯℃嫙 路 姘旇薄涓鸿壓鏈寲鏁版嵁鏄犲皠 路 V 褰㈡墜鍔匡細淇濇寔鍚庡乏/涓婃粦涓嬩竴妯″瀷锛屽彸/涓嬫粦涓婁竴妯″瀷',
    noteEn: 'Original parametric topology 路 Not a material or physics simulation 路 Art-mapped weather 路 V-sign: hold then swipe left/up for next, right/down for previous'
  },
  urban: {
    docTitle: 'URBAN FIELD / CHANGSHA 路 HJ.FORM V8.4.0',
    eyebrow: ['CHANGSHA 路 CITY EDIT', 'URBAN FIELD / 80K', 'PROCEDURAL 路 NOT SURVEY DATA'],
    title: ['URBAN', 'FIELD'],
    lede: '宀抽簱灞辫剨涓庢箻姹熸床宀涢摵寮€鏆楀満銆傚崟鎵嬩笂鎶垨涓嬪帇缂栬緫妤肩兢楂樺害锛屽弻鎵嬪睍寮€鎴栧悎鎷㈠欢灞曞煄甯傝倢鐞嗭紱寮犳帉瑙ｆ瀯涓烘祦锛屾彙鎷抽噸寤虹紪杈戝悗鐨勯暱娌欍€?,
    ledeEn: 'Yuelu ridges and the Xiang River frame a procedural city of light. Lift or press one hand to edit building height; spread or close both hands to change urban span. Open palm dissolves the city into flow; a fist rebuilds your edited Changsha.',
    note: '鍘熷垱绋嬪簭鍖栬壓鏈娊璞?路 闈炴祴缁樻垚鏋?路 闈炵湡瀹炲湴鐞嗚竟鐣?路 鏈娇鐢ㄦ湭缁忔巿鏉冨湴鐞嗘暟鎹?路 寤虹瓚閿氬畾涓ゅ哺锛屼繚鎶ゆ箻姹熴€佹瀛愭床涓庢ˉ杞?,
    noteEn: 'Original procedural artwork 路 Not a survey or geographic boundary 路 No unauthorised geodata used 路 Buildings stay on both banks; water, the island and bridge axes are protected'
  },
  terrain: {
  docTitle: 'TERRAIN FIELD 路 HJ.FORM V8.3.4',
    eyebrow: ['EARTH 鈫?TERRAIN', '85% CONTOUR 路 10% BODY 路 5% FLOW', 'OPEN-METEO'],
    title: ['TERRAIN', 'FIELD'],
    lede: '绛夐珮绾跨矑瀛愬眰鍙犳垚灞辫剨銆佽胺鍦颁笌楂樺樊銆傚紶寮€鎵嬫帉锛屽湴褰㈣В鏋勪负娴侊紱鎻＄揣鍙屾嫵锛屽畠鍥炲埌鍘熸潵鐨勫舰鐘躲€?,
    note: '鍘熷垱鎶借薄鍦板舰 路 闈炴祴缁樻暟鎹?路 闈炴爣鍑嗗湴鍥?路 鍩庡競浠呮敼鍙樿壓鏈寲鍦板舰鍙傛暟 路 浣庢。浣嶅悜绛夐珮绾垮€炬枩'
  },
  atmosphere: {
  docTitle: 'ATMOSPHERIC FIELD 路 HJ.FORM V8.3.4',
    eyebrow: ['ATMOSPHERE', 'GPU VERTEX FIELD', 'OPEN-METEO'],
    title: ['ATMOSPHERIC', 'FIELD'],
    lede: '涓夎偂鏃跺彉娴佷綋琚媶鎴愭暟涓囨灇鍏夌偣锛屽啀娌垮悓涓€閲囨牱鍩熻繛缁彉褰€傛櫞鏃ヨ垝灞曪紝闃翠簯鑱氬悎锛岄洦涓嬫矇鍒嗘祦锛岄涓庨浘鏀瑰彉绌洪棿缁撴瀯锛岄洩鎮诞鎴愭櫠浣撱€?,
    note: '褰㈡€佹ā寮?
  },
  christmas: {
    docTitle: 'CHRISTMAS TREE FIELD 路 HJ.FORM V8.4.1',
    eyebrow: ['CHRISTMAS TREE FIELD', '5 TREE MODES 路 1 PARTICLE SYSTEM', 'HJ.FORM 路 NO脣L'],
    title: ['CHRISTMAS', 'FIELD'],
    lede: '浜旀５鐢卞悓涓€绮掑瓙鍦洪噸缁勭殑鍦ｈ癁鏍戯細铻烘棆鍏夊甫銆佹澗閽堥湝闆€佸僵鐏剦鍐层€佹槦椤剁ぜ鐗╀笌鏋佸厜闆銆傝交鐐圭垎鍙戞槦鏄熶笌闆姳锛屾寚閽堝惛寮曘€侀暱鎸夋帓鏂ワ紱鑺傛棩鑹插彧浣滀綆楗卞拰鐐圭紑锛岃崸鍏夌豢浠嶆槸涓昏壊銆?,
    ledeEn: 'Five Christmas trees rebuilt from one particle field: spiral garlands, frosted cedar, pulsing lights, a star with gifts and an aurora night. Tap to scatter stars and snow, move to attract, hold to repel. Festival hues stay muted; lime remains the lead.',
    note: '鎵嬪娍锛氬乏鍙虫粦鍔ㄥ垏鎹㈡爲褰紝鎻℃嫵鐖嗗彂鏄熸槦涓庨洩鑺?路 閿洏 1鈥? 鍒囨崲锛孉 寮€鍏宠嚜鍔ㄥ贰娓?路 鎵€鏈変氦浜掑彧鏀瑰彉绮掑瓙鏄剧ず',
    noteEn: 'Gesture: swipe left/right to change tree, fist to burst stars and snow 路 Keys 1鈥? select, A toggles auto tour 路 Display only, geometry is untouched'
  }
};

/* V1.2 third-party pavilion preview. The procedural PAVILION above remains
   the default; this copy is used only by the independent Timber preview. */
const TIMBER_COPY = {
  docTitle: 'TIMBER PAVILION 路 HJ.FORM 脳 INNERSCENE',
  eyebrow: ['TIMBER PAVILION', 'CC0 IFC 路 27 BODIES 路 276K PARTICLES', 'SURFACE 鈫?PARTS 鈫?STRUCTURE'],
  title: ['TIMBER', 'PAVILION'],
    lede: '鍗佹牴鏈ㄦ煴銆佷節鏍规そ鏉′笌涓ら亾杈规鎵樿捣涓€鍧楃嫭绔嬪眿闈㈡澘锛屼笁姝ヨ笍姝ヤ笌鍚庝晶鏍忔澘鏋勬垚瀹屾暣鍏ュ彛銆傜矑瀛愰噰鑷湡瀹?IFC 鏋勪欢鐨勮〃闈笌杈圭嚎锛涘紶鎺屽垎瑙ｏ紝鎻℃嫵閲嶇粍锛屽紑鍚?EXPLODE 鍚庝互鍙屾墜寮€鍚堟帶鍒跺悓涓€鍒嗚В閲忋€?,
    ledeEn: 'Ten timber posts, nine rafters and two edge beams carry a separate roof, with three steps and a rear rail completing the entrance. Particles are sampled from real IFC surfaces and edges. Open palm to decompose, make a fist to reassemble; enable EXPLODE to drive separation with two hands.',
  note: '绗笁鏂瑰缓绛戞ā鍨嬶細Innerscene銆奣imber Pavilion銆嬄?CC0 1.0 路 闈?HJ.FORM 鍘熷垱寤虹瓚銆侶J.FORM 鍘熷垱璐＄尞涓?IFC 鍧愭爣杞崲銆佽〃闈笌杈圭紭绮掑瓙閲囨牱銆佺潃鑹蹭笌浜や簰璁捐锛涙瀯浠朵綅绉讳粎涓虹矑瀛愬睍绀猴紝闈炵粨鏋勮绠椼€?,
  noteEn: 'Third-party architecture: Innerscene Timber Pavilion, CC0 1.0 鈥?not an HJ.FORM original building. HJ.FORM authorship covers IFC coordinate conversion, surface/edge particle sampling, shading and interaction. Part displacement is a display view, not structural analysis.'
};

const SCENE_COPY = {
  EARTH: {
    title: ['EARTH', 'FIELD'],
    lede: '瀹屾暣鍐风櫧绮掑瓙鐞冨３鐜粫鎶借薄鐞冧綋锛屼綆浜捣娲嬩笌鍏嬪埗杈圭紭鍏夋媺寮€鍓嶅悗灞傛銆傛嫋鍔ㄦ棆杞紝鍙屾墜鎷夊紑杩涘叆鍦板舰锛屽悎鎷㈣繑鍥炪€?
  }
};

function sceneTransitionLabel(state) {
  if (!state) return '';
  if (state.target === 'EARTH') return '杩斿洖鍦扮悆';
  if (state.target === 'TERRAIN') return '杩涘叆鍦板舰';
  return '杩囨浮涓?;
}

const SCENE_ORDER = ['EARTH', 'REGION', 'TERRAIN'];

function initialModel() {
  try {
    const q = new URLSearchParams(window.location.search);
    const explicit = q.get('model');
    const explicitForm = q.get('form');
    const requestedMode = q.get('mode');
    /* Explicit model parameters win on the root top-cover entry too, so
       ?model=helix&mode=atmosphere&form=helix / ?model=christmas / ?mode=urban
       open that mode directly. A bare index.html still defaults to TERRAIN. */
    if (explicit && resolveModelId(explicit) === 'christmas') return 'christmas';
    if (explicitForm && resolveModelId(explicitForm) === 'christmas') return 'christmas';
    if (requestedMode && resolveModelId(requestedMode) === 'christmas') return 'christmas';
    if (window.HJ_PAVILION_VARIANT === 'timber') return 'pavilion';
    if (explicit) return resolveModelId(explicit) || DEFAULT_MODEL_ID;
    if (q.get('pavilion') === 'timber') return 'pavilion';
    if (requestedMode === 'atmosphere') return resolveModelId(explicitForm) || 'helix';
    if (requestedMode) return resolveModelId(requestedMode) || DEFAULT_MODEL_ID;
    if (COVER) return 'terrain';
  } catch (err) { /* ignore */ }
  return DEFAULT_MODEL_ID;
}

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const PAVILION_VARIANT = window.HJ_PAVILION_VARIANT === 'timber' || query.get('pavilion') === 'timber' ? 'timber' : 'procedural';
const previewWx = ['clear','clouds','rain','snow','storm','fog'].find(key => key === query.get('weather'));
/* V8.3.8 SINGLE FIELD: index.html embeds this exact lab at the top level.
   particle-lab.html?cover=1 remains a legacy direct-cover entry. */
const TOP_COVER = window.parent === window && window.HJ_TOP_COVER === true && window.HJ_TOP_HOME !== true;
const COVER = query.get('cover') === '1' || TOP_COVER;
const standaloneLab = !COVER && document.documentElement.id === 'particle-lab';
const INITIAL_MODEL_ID = initialModel();
const INITIAL_MODEL = modelFor(INITIAL_MODEL_ID) || modelFor(DEFAULT_MODEL_ID);
const app = {
  focused: false,
  form: INITIAL_MODEL.form || 'helix',
  model: INITIAL_MODEL.id,
  engine: null,
  active: 'live',
  live: false,
  ready: false,
  liveSeq: 0,
  mode: INITIAL_MODEL.mode,
  switching: false,
  lastEnv: null,
  lastCount: null,
  forecast: [],
  forecastDay: -1,
  city: null,
  gesture: null,
  gestureLoading: null,
  gestureToken: 0,
  gestureBusy: false,
  gestureResumePending: false,
  gestureUiRaf: 0,
  feedback: null,
  gestureUiLabel: '',
  gestureUiCount: -1,
  gestureFeedbackAt: 0,
  gestureVisualExpired: false,
  gestureDiagAt: -Infinity,
  gestureView: 'particles',
  gestureZoomDirection: '',
  gestureExplode: false,
  xmasBurstAt: 0,
  xmasFistLatch: false,
  xmasBlessingTimer: 0,
  xmasBoardOpen: false,
  xmasMessages: null,
  xmasImmersive: false,
  scene: COVER ? 'EARTH' : 'TERRAIN',
  cover: COVER,
  dayMode: false,
  xmasDarkStage: false,
  xmasSavedSkin: null,
  entering: false,
  sceneTransitioning: false,
  gesturePausedByScene: false,
  gestureSceneLabel: '',
  voice: null,
  voiceLoading: null,
  voiceToken: 0,
  voiceCommand: null,
  voiceUi: { phase: 'idle', consent: '', message: '' },
  voicePreview: '',
  voiceActionAt: -Infinity,
  voicePausedGesture: false,
  spatialInfo: null,
  spatialPending: null,
  urbanPanelOpen: false,
  intro: null,
  introPlaying: false,
  lastFps: 0,
  lifecycle: new AbortController(),
  disposed: false
};

function setText(id, value) {
  const node = $(id);
  if (node) node.textContent = value;
}

/* Long single-word titles (ATMOSPHERIC / CHRISTMAS / PAVILION) must fit the
   328px intro column. Mark them so the CSS steps the type size down instead
   of clipping the word at the column edge. */
function fitFieldTitle() {
  const title = $('field-title');
  const first = $('title-a');
  if (!title || !first) return;
  title.classList.toggle('is-long-word', (first.textContent || '').trim().length > 7);
}

function fmt(n, digits) {
  if (!Number.isFinite(n)) return '鈥?;
  return n.toFixed(digits == null ? 0 : digits);
}

function countText(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '鈥?;
}

function currentCity() {
  const loc = window.HJ_WEATHER;
  if (loc) {
    if (typeof loc.resolveCity === 'function') {
      const saved = loc.resolveCity();
      if (saved) return saved;
    }
    if (loc.DEFAULT_CITY) return loc.DEFAULT_CITY;
  }
  return { id: 'changsha', zh: '闀挎矙', name: '闀挎矙', lat: 28.1941, lon: 112.9823, tz: 'Asia/Shanghai' };
}

function cityLabel(city) {
  if (!city) return '闀挎矙';
  if (english()) return city.en || city.id || 'Changsha';
  return city.zh || city.name || '闀挎矙';
}

function onCityChange(event) {
  const detail = event && event.detail ? event.detail : {};
  if (app.intro && app.intro.playing) skipIntro();
  const city = detail.city || currentCity();
  app.city = city;
  app.forecastDay = -1;
  app.lastLiveEnv = null;
  app.live = false;
  app.lastEnv = null;
  paintWeather({}, 'SYNC 路 Open-Meteo');
  setText('forecast-place', cityLabel(city));
  if (app.engine && typeof app.engine.setCity === 'function') {
    app.engine.setCity(city);
  }
  renderSceneUi();
  /* Old forecast belongs to the old city: clear it, then fetch fresh data. */
  if (app.forecast.length) renderForecast([]);
  loadLive(true);
}

function applyModeCopy(mode) {
  const copy = mode === 'pavilion' && PAVILION_VARIANT === 'timber' ? TIMBER_COPY : (MODE_COPY[mode] || MODE_COPY.terrain);
  if (mode !== 'urban') app.urbanPanelOpen = false;
  const sameModeModel = app.model && modelFor(app.model)?.mode === mode ? app.model : null;
  app.model = mode === 'atmosphere'
    ? modelIdForMode('atmosphere', app.form)
    : (sameModeModel || modelIdForMode(mode, app.form));
  const group = modelGroup(app.model);
  document.title = copy.docTitle;
  setText('eyebrow-a', copy.eyebrow[0]);
  setText('eyebrow-b', copy.eyebrow[1]);
  setText('eyebrow-c', copy.eyebrow[2]);
  setText('title-a', copy.title[0]);
  setText('title-b', copy.title[1]);
  fitFieldTitle();
  setText('lede', english()
    ? (copy.ledeEn || (mode === 'atmosphere' ? 'Weather shapes three flowing particle streams.' : copy.lede))
    : copy.lede);
  renderForms();
  setText('terrain-note', english()
    ? (copy.noteEn || (mode === 'terrain' ? 'Procedural terrain 路 No survey data' : 'Atmospheric field'))
    : copy.note);
  document.documentElement.setAttribute('data-lab-mode', mode);
  document.documentElement.setAttribute('data-lab-model', app.model);
  document.documentElement.setAttribute('data-lab-group', group.id);
  setText('hud-mode', (english() ? group.label : group.name) + ' / ' + app.model.toUpperCase());
  renderSceneUi();
  renderUrbanHud();
  renderChristmasHud();
  if (!app.focused) setDockOpen(mode === 'christmas');
  if (standaloneLab) $('focus-toggle').hidden = mode === 'christmas';
  if (mode !== 'christmas' && (app.xmasImmersive || document.documentElement.hasAttribute('data-xmas-immersive'))) {
    setXmasImmersive(false);
  }
  if (mode !== 'christmas') stopChristmasMusic();
}

function renderForms() {
  const group = modelGroup(app.model);
  for (const b of document.querySelectorAll('button[data-mode-group]')) {
    const on = b.dataset.modeGroup === group.id;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  for (const b of document.querySelectorAll('button[data-submodel]')) {
    const on = resolveModelId(b.dataset.submodel) === app.model;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  for (const el of document.querySelectorAll('[data-subgroup]')) {
    /* V8810: sibling forms are reached by morph gestures/keys, not a button row. */
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
  }
  if (group.id === 'fluid' && app.form !== 'legacy') {
    setText('lede', english() ? 'Weather bends a spiral ribbon into a liquid shell. Hold to scatter, release to gather.'
      : '姘旇薄椹卞姩铻烘棆娴佷綋涓庢恫鎬佹洸闈€傞暱鎸夎В鏋勶紝鏉惧紑鑱氬悎銆?);
  }
}

function setModeButtons() {
  renderForms();
}

function renderChristmasHud() {
  ensureChristmasSocialUi();
  const panel = $('christmas-panel');
  const isChristmas = app.mode === 'christmas';
  if (panel) panel.hidden = !isChristmas;
  if (!isChristmas) {
    renderChristmasFallbackBadge();
    closeChristmasBoard(false);
    dismissChristmasBlessing();
    return null;
  }
  const engine = app.engine;
  const snap = engine && typeof engine.christmasSnapshot === 'function' ? engine.christmasSnapshot() : null;
  if (snap) app.autoTour = !!snap.auto;
  const treeButtons = document.querySelectorAll('[data-tree-mode]');
  for (let i = 0; i < treeButtons.length; i += 1) {
    const btn = treeButtons[i];
    const on = !!snap && Number(btn.getAttribute('data-tree-mode')) === snap.treeMode;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.disabled = !snap || app.switching;
  }
  const autoBtn = $('christmas-auto');
  if (autoBtn) {
    const on = !!snap && snap.auto && !snap.reduced;
    autoBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    autoBtn.textContent = snap && snap.reduced ? '鑷姩宸℃父 路 浣庡姩鎬佸叧闂? : ('鑷姩宸℃父 路 ' + (on ? 'ON' : 'OFF'));
    autoBtn.disabled = !snap || app.switching || snap.reduced;
  }
  const burstBtn = $('christmas-burst');
  if (burstBtn) burstBtn.disabled = !snap || app.switching;
  const introBtn = $('christmas-intro');
  if (introBtn) introBtn.disabled = !snap || app.switching;
  const themeBtn = $('christmas-theme');
  if (themeBtn) {
    themeBtn.disabled = !snap || app.switching;
    themeBtn.textContent = snap
      ? ((english() ? (snap.themeLabelEn || 'Theme') : (snap.themeLabel || '涓婚')) + ' 路 ' + ((snap.theme || 0) + 1) + '/3')
      : '涓婚 路 1/3';
    themeBtn.title = '鍒囨崲鏋佸厜涓庢寕楗颁富棰橈紙T锛?;
  }
  updateChristmasMusicUi();
  const immersiveBtn = $('christmas-immersive');
  if (immersiveBtn) {
    immersiveBtn.disabled = !snap || app.switching;
    immersiveBtn.setAttribute('aria-pressed', app.xmasImmersive ? 'true' : 'false');
    immersiveBtn.textContent = app.xmasImmersive ? '娌夋蹈瑙傝祻 路 ON' : '娌夋蹈瑙傝祻';
  }
  const boardToggle = $('christmas-board-toggle');
  if (boardToggle) {
    boardToggle.disabled = !snap || app.switching;
    boardToggle.setAttribute('aria-expanded', app.xmasBoardOpen ? 'true' : 'false');
  }
  renderChristmasFallbackBadge();
  if (!snap) return null;
  setText('christmas-state', (snap.labelEn || 'TREE') + ' 路 ' + (snap.treeMode + 1) + '/5 路 ' + (snap.themeLabelEn || 'THEME').toUpperCase());
  const mode = engine._mode || 'FLOW';
  const interaction = mode === 'BURST' ? '鏄熼洩鐖嗗彂'
    : mode === 'REPEL' ? '闀挎寜 路 鎺掓枼绮掑瓙'
      : (mode === 'DISTURB' || mode === 'ATTRACT') ? '鎸囬拡 路 鍚稿紩绮掑瓙'
        : mode === 'ORBIT' ? '鎷栨嫿 路 鏃嬭浆瑙傚療' : '寰呮満 路 鍐呴儴娴佸姩';
  setText('christmas-hud', '妯″紡 ' + (snap.treeMode + 1) + '/5 路 ' + snap.label + ' 路 ' + (snap.themeLabel || '鏋佸厜') + ' 路 ' + interaction);
  return snap;
}

function onChristmasTreeMode() {
  renderChristmasHud();
}

function renderChristmasFallbackBadge(info) {
  const badge = $('christmas-fallback-badge');
  if (!badge) return;
  const engine = app.engine;
  const fallback = !!(info && info.reason) || !!(engine && engine._christmasFallback);
  if (!fallback || app.mode !== 'christmas') {
    badge.hidden = true;
    badge.textContent = '';
    return;
  }
  const raw = String((info && info.reason) || (engine && engine._shaderError) || '楂樼骇鍦ｈ癁鐫€鑹插櫒涓嶅彲鐢?);
  const reason = raw.replace(/^CHRISTMAS_/, '').replace(/_/g, ' ').slice(0, 96);
  badge.textContent = '鍩虹绮掑瓙鏍戝洖閫€ 路 ' + reason;
  badge.hidden = false;
}

const CHRISTMAS_WISH_SEED = [
  { nick: '鏋楅箍', text: '鎰挎瘡涓€棰楄繜鍒扮殑鏄燂紝閮藉垰濂借惤鍦ㄤ綘鍥炲鐨勮矾涓娿€? },
  { nick: 'NOVA', text: '鎶婁粖骞寸殑蹇欑鎸傚湪鏍戜笂锛屼寒涓€浜氨濂姐€? },
  { nick: '灏忔弧', text: '鍐寰堥暱锛屾効鐏竴鐩翠寒锛屾効浣犳兂瑙佺殑浜哄氨鍦ㄨ韩鏃併€? },
  { nick: 'MOSS', text: 'Merry Christmas. May your code compile on the first try.' }
];
const CHRISTMAS_GREETINGS = [
  '鐏凡缁忎寒浜嗭紝鎰夸綘鐨勬効鏈涙鍦ㄨ刀鏉ャ€?,
  '绀肩墿鐩掓墦寮€鐨勪竴鍒伙紝鎶婂ソ杩愪篃涓€骞堕€佺粰浣犮€?,
  '鍐鏈夐洩锛屾爲椤舵湁鏄燂紝鏂扮殑涓€骞存湁鐩煎ご銆?,
  '鎰挎墍鏈夊井灏忕殑鍏夛紝閮藉湪浠婂ぉ鎵惧埌浣犮€?
];

function xmasNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/* ------------------------------------------- Christmas background music
   One independent Web Audio channel (AudioContext 鈫?GainNode 鈫?destination)
   that is created/resumed only from a real click. The local MP3 comes from
   archive.org (see assets/audio/christmas-bgm.LICENSE.txt). Fade in 1.8 s to
   0.22, fade out 1.0 s to near zero and then stop + suspend. Chimes and the
   sleigh bells live on the engine's AudioContext with higher gain, so the
   bed never replaces or masks them. If decoding fails we stay silent and
   put the button back to off 鈥?the scene is never blocked. */
const xmasBgm = {
  ctx: null, master: null, buffer: null, loadPromise: null, source: null,
  on: false, target: 0.22, fadeInSec: 1.8, fadeOutSec: 1.0, fadeTimer: 0, error: ''
};

function ensureChristmasMusicContext() {
  if (xmasBgm.ctx) return xmasBgm.ctx;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  try {
    const ctx = new AudioCtor();
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    master.connect(ctx.destination);
    xmasBgm.ctx = ctx;
    xmasBgm.master = master;
  } catch (err) { xmasBgm.error = 'context'; return null; }
  return xmasBgm.ctx;
}

function decodeChristmasAudio(ctx, data) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const ok = (buf) => { if (!settled) { settled = true; resolve(buf); } };
    const no = (err) => { if (!settled) { settled = true; reject(err); } };
    try {
      const p = ctx.decodeAudioData(data, ok, no);
      if (p && typeof p.then === 'function') p.then(ok, no);
    } catch (err) { no(err); }
  });
}

function loadChristmasMusicBuffer() {
  if (xmasBgm.buffer) return Promise.resolve(xmasBgm.buffer);
  if (xmasBgm.loadPromise) return xmasBgm.loadPromise;
  if (!xmasBgm.ctx) return Promise.resolve(null);
  xmasBgm.loadPromise = fetch(new URL('../../assets/audio/christmas-bgm.mp3', import.meta.url).href, { cache: 'force-cache' })
    .then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.arrayBuffer(); })
    .then((data) => decodeChristmasAudio(xmasBgm.ctx, data))
    .then((buffer) => { xmasBgm.buffer = buffer || null; xmasBgm.loadPromise = null; return xmasBgm.buffer; })
    .catch(() => { xmasBgm.loadPromise = null; xmasBgm.error = 'load'; return null; });
  return xmasBgm.loadPromise;
}

function updateChristmasMusicUi() {
  const btn = $('christmas-music');
  if (!btn) return;
  const on = !!xmasBgm.on;
  btn.textContent = '闊充箰 路 ' + (on ? '寮€' : '鍏?);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.classList.toggle('is-active', on);
  btn.title = on
    ? '鍦ｈ癁鑳屾櫙闊充箰寮€鍚?路 鐐瑰嚮鍏抽棴锛堢害 1 绉掓贰鍑猴級'
    : (xmasBgm.error === 'load' ? '鑳屾櫙闊充箰涓嶅彲鐢紙宸查潤榛樺洖閫€锛壜?鐐瑰嚮閲嶈瘯'
      : xmasBgm.error ? '鑳屾櫙闊充箰鏆備笉鍙敤 路 鐐瑰嚮閲嶈瘯'
        : '鍦ｈ癁鑳屾櫙闊充箰 路 鐐瑰嚮寮€鍚紙绾?1.8 绉掓贰鍏ワ級');
  btn.disabled = !!app.switching;
}

async function startChristmasMusic() {
  if (app.mode !== 'christmas' || app.switching) return;
  const ctx = ensureChristmasMusicContext();
  if (!ctx) { xmasBgm.on = false; updateChristmasMusicUi(); return; }
  if (xmasBgm.fadeTimer) { clearTimeout(xmasBgm.fadeTimer); xmasBgm.fadeTimer = 0; }
  xmasBgm.on = true;
  xmasBgm.error = '';
  updateChristmasMusicUi();
  /* Do not hold the fade hostage to resume(): right after an engine swap Chrome
     can settle a resumed context a couple of seconds later. The gain ramp is
     scheduled on the context clock, so it still fades in from 0 once running. */
  if (ctx.state === 'suspended') {
    try {
      const resuming = ctx.resume();
      if (resuming && typeof resuming.catch === 'function') resuming.catch(() => {});
    } catch (err) { /* a later click retries the resume */ }
  }
  const buffer = await loadChristmasMusicBuffer();
  if (!xmasBgm.on || app.mode !== 'christmas') return;
  if (!buffer) { xmasBgm.on = false; updateChristmasMusicUi(); return; }
  try {
    if (!xmasBgm.source) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(xmasBgm.master);
      source.onended = () => {
        if (xmasBgm.source === source) xmasBgm.source = null;
        try { source.disconnect(); } catch (err) { /* already torn down */ }
      };
      xmasBgm.source = source;
      const startAt = ctx.currentTime;
      xmasBgm.master.gain.cancelScheduledValues(startAt);
      xmasBgm.master.gain.setValueAtTime(0.0001, startAt);
      source.start(startAt);
    }
    const gain = xmasBgm.master.gain;
    const now = ctx.currentTime;
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
    else { gain.cancelScheduledValues(now); gain.setValueAtTime(Math.max(0.0001, gain.value), now); }
    gain.linearRampToValueAtTime(xmasBgm.target, now + xmasBgm.fadeInSec);
    updateChristmasMusicUi();
  } catch (err) {
    xmasBgm.error = 'play';
    xmasBgm.on = false;
    updateChristmasMusicUi();
  }
}

function stopChristmasMusic(immediate) {
  xmasBgm.on = false;
  const ctx = xmasBgm.ctx;
  const gain = xmasBgm.master && xmasBgm.master.gain;
  if (!xmasBgm.source && !xmasBgm.fadeTimer) { updateChristmasMusicUi(); return; }
  if (xmasBgm.fadeTimer) { clearTimeout(xmasBgm.fadeTimer); xmasBgm.fadeTimer = 0; }
  const finish = () => {
    xmasBgm.fadeTimer = 0;
    if (xmasBgm.source) {
      const source = xmasBgm.source;
      xmasBgm.source = null;
      try { source.onended = null; source.stop(); source.disconnect(); } catch (err) { /* already stopped */ }
    }
    if (ctx && gain) {
      try {
        gain.cancelScheduledValues(ctx.currentTime);
        gain.setValueAtTime(0.0001, ctx.currentTime);
      } catch (err) { /* best effort */ }
    }
    if (ctx && ctx.state === 'running') {
      try {
        const p = ctx.suspend();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (err) { /* best effort */ }
    }
    updateChristmasMusicUi();
  };
  if (immediate || !ctx || !gain) { finish(); return; }
  const now = ctx.currentTime;
  try {
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
    else { gain.cancelScheduledValues(now); gain.setValueAtTime(Math.max(0.0001, gain.value), now); }
    gain.linearRampToValueAtTime(0.0001, now + xmasBgm.fadeOutSec);
  } catch (err) { finish(); return; }
  xmasBgm.fadeTimer = setTimeout(finish, Math.round(xmasBgm.fadeOutSec * 1000) + 80);
  updateChristmasMusicUi();
}

/* One DOM source for both index.html and particle-lab.html. Message bodies are
   written with textContent only; nothing from the local preview is parsed as HTML. */
function ensureChristmasSocialUi() {
  const actions = $('christmas-panel')?.querySelector('.pl-xmas-actions');
  if (actions && !$('christmas-intro')) {
    const intro = xmasNode('button', 'pl-ghost pl-xmas-btn', '鐐逛寒鍦ｈ癁鏍?);
    intro.id = 'christmas-intro';
    intro.type = 'button';
    intro.title = '浠庡ご閲嶆挱鐐逛寒寮€鍦猴紙I锛?;
    intro.setAttribute('data-needs-engine', '');
    intro.disabled = !app.engine;
    actions.insertBefore(intro, actions.firstChild);
  }
  if (actions && !$('christmas-theme')) {
    const theme = xmasNode('button', 'pl-ghost pl-xmas-btn', '涓婚 路 1/3');
    theme.id = 'christmas-theme';
    theme.type = 'button';
    theme.title = '鍒囨崲鏋佸厜涓庢寕楗颁富棰橈紙T锛?;
    theme.setAttribute('data-needs-engine', '');
    theme.disabled = !app.engine;
    const intro = $('christmas-intro');
    actions.insertBefore(theme, intro && intro.nextSibling ? intro.nextSibling : actions.firstChild);
  }
  if (actions && !$('christmas-music')) {
    const music = xmasNode('button', 'pl-ghost pl-xmas-btn', '闊充箰 路 鍏?);
    music.id = 'christmas-music';
    music.type = 'button';
    music.setAttribute('aria-pressed', 'false');
    music.title = '鍦ｈ癁鑳屾櫙闊充箰 路 鐐瑰嚮寮€鍚紙绾?1.8 绉掓贰鍏ワ級';
    const theme = $('christmas-theme');
    actions.insertBefore(music, theme && theme.nextSibling ? theme.nextSibling : actions.firstChild);
  }
  if (actions && !$('christmas-board-toggle')) {
    const toggle = xmasNode('button', 'pl-ghost pl-xmas-btn', '鐣欒█鏉?);
    toggle.id = 'christmas-board-toggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', 'christmas-board');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('data-needs-engine', '');
    toggle.disabled = !app.engine;
    actions.appendChild(toggle);
  }
  if (!$('christmas-board')) {
    const board = xmasNode('section', 'pl-xmas-board');
    board.id = 'christmas-board';
    board.hidden = true;
    board.setAttribute('role', 'dialog');
    board.setAttribute('aria-labelledby', 'christmas-board-title');
    const head = xmasNode('div', 'pl-xmas-board-head');
    const titles = xmasNode('div', 'pl-xmas-board-titles');
    titles.appendChild(xmasNode('span', 'pl-xmas-board-kicker', 'POSTCARDS / 鍐棩鏄庝俊鐗?));
    const title = xmasNode('h2', 'pl-xmas-board-title', '鍐欎竴寮犲湥璇炴槑淇＄墖');
    title.id = 'christmas-board-title';
    titles.appendChild(title);
    const close = xmasNode('button', 'pl-xmas-icon-btn', '脳');
    close.id = 'christmas-board-close';
    close.type = 'button';
    close.setAttribute('aria-label', '鍏抽棴鐣欒█鏉?);
    head.append(titles, close);
    board.appendChild(head);
    board.appendChild(xmasNode('p', 'pl-xmas-board-note', '绀肩墿绛惧紡鏈湴棰勮 路 浠呬繚瀛樺湪杩欏彴璁惧锛屼笉浼氫笂浼狅紱宸查鐣欑暀瑷€鏉垮悗绔帴鍙ｃ€?));
    const form = xmasNode('form', 'pl-xmas-wish-form');
    form.id = 'christmas-wish-form';
    form.setAttribute('novalidate', '');
    const nickLabel = xmasNode('label', 'pl-xmas-field');
    nickLabel.appendChild(xmasNode('span', null, '鏄电О 路 20 瀛楀唴'));
    const nick = xmasNode('input', 'pl-xmas-input');
    nick.id = 'christmas-wish-nick';
    nick.name = 'nick';
    nick.type = 'text';
    nick.maxLength = 20;
    nick.autocomplete = 'off';
    nick.placeholder = '鎬庝箞绉板懠浣?;
    nickLabel.appendChild(nick);
    const textLabel = xmasNode('label', 'pl-xmas-field');
    textLabel.appendChild(xmasNode('span', null, '鐣欒█ 路 140 瀛楀唴'));
    const text = xmasNode('textarea', 'pl-xmas-input pl-xmas-textarea');
    text.id = 'christmas-wish-text';
    text.name = 'text';
    text.rows = 3;
    text.maxLength = 140;
    text.placeholder = '鍐欎笅涓€鍙ョ绂忔垨鎰挎湜鈥?;
    textLabel.appendChild(text);
    const foot = xmasNode('div', 'pl-xmas-wish-foot');
    const count = xmasNode('span', 'pl-xmas-wish-count', '');
    count.id = 'christmas-wish-count';
    count.setAttribute('role', 'status');
    const submit = xmasNode('button', 'pl-xmas-submit', '鎸備笂鍦ｈ癁鏍?);
    submit.type = 'submit';
    foot.append(count, submit);
    form.append(nickLabel, textLabel, foot);
    board.appendChild(form);
    const list = xmasNode('ul', 'pl-xmas-wish-list');
    list.id = 'christmas-wish-list';
    board.appendChild(list);
    document.body.appendChild(board);
  }
  if (!$('christmas-blessing')) {
    const blessing = xmasNode('aside', 'pl-xmas-blessing');
    blessing.id = 'christmas-blessing';
    blessing.hidden = true;
    blessing.setAttribute('role', 'status');
    blessing.setAttribute('aria-live', 'polite');
    blessing.appendChild(xmasNode('span', 'pl-xmas-blessing-kicker', 'MERRY CHRISTMAS'));
    const msg = xmasNode('strong', 'pl-xmas-blessing-text', '');
    msg.id = 'christmas-blessing-text';
    blessing.appendChild(msg);
    blessing.appendChild(xmasNode('span', 'pl-xmas-blessing-note', '绀肩墿鐩掑凡鎵撳紑 路 绁濈宸查€佽揪'));
    const close = xmasNode('button', 'pl-xmas-icon-btn pl-xmas-blessing-close', '脳');
    close.id = 'christmas-blessing-close';
    close.type = 'button';
    close.setAttribute('aria-label', '鍏抽棴绁濈鍗＄墖');
    blessing.appendChild(close);
    document.body.appendChild(blessing);
  }
  if (!$('christmas-story')) {
    const story = xmasNode('div', 'pl-christmas-story');
    story.id = 'christmas-story';
    story.setAttribute('aria-label', 'Christmas Limited opening');
    const kicker = xmasNode('span', 'pl-christmas-kicker', 'CHRISTMAS LIMITED 路 WINTER SOLSTICE');
    kicker.setAttribute('aria-hidden', 'true');
    const merry = xmasNode('span', 'pl-christmas-merry', 'Merry Christmas');
    merry.id = 'christmas-merry';
    merry.lang = 'en';
    merry.setAttribute('aria-hidden', 'true');
    const sub = xmasNode('span', 'pl-christmas-sub', 'A quiet promise, written in light.');
    sub.setAttribute('aria-hidden', 'true');
    const phase = xmasNode('span', 'pl-christmas-phase', '01 路 鏋佸厜鑻忛啋');
    phase.id = 'christmas-phase';
    phase.setAttribute('role', 'status');
    phase.setAttribute('aria-live', 'polite');
    story.append(kicker, merry, sub, phase);
    document.body.appendChild(story);
  }
}

function christmasMessages() {
  if (Array.isArray(app.xmasMessages)) return app.xmasMessages;
  let saved = null;
  try { saved = JSON.parse(window.localStorage.getItem('hj-xmas-wishes-v1') || 'null'); } catch (err) { saved = null; }
  if (Array.isArray(saved)) {
    const clean = saved.filter((item) => item && typeof item.nick === 'string' && typeof item.text === 'string')
      .slice(0, 12)
      .map((item) => ({ nick: Array.from(item.nick).slice(0, 20).join(''), text: Array.from(item.text).slice(0, 140).join('') }))
      .filter((item) => item.nick.trim() && item.text.trim());
    if (clean.length >= 3) app.xmasMessages = clean;
  }
  if (!Array.isArray(app.xmasMessages)) app.xmasMessages = CHRISTMAS_WISH_SEED.map((item) => ({ nick: item.nick, text: item.text }));
  return app.xmasMessages;
}

function renderChristmasMessages(message) {
  const list = $('christmas-wish-list');
  const count = $('christmas-wish-count');
  if (!list) return;
  const wishes = christmasMessages();
  list.replaceChildren();
  for (const wish of wishes) {
    const item = xmasNode('li', 'pl-xmas-wish');
    item.appendChild(xmasNode('strong', 'pl-xmas-wish-nick', wish.nick));
    item.appendChild(xmasNode('p', 'pl-xmas-wish-text', wish.text));
    list.appendChild(item);
  }
  if (count) count.textContent = message || (wishes.length + ' 鏉＄暀瑷€ 路 LOCAL PREVIEW');
}

function openChristmasBoard() {
  ensureChristmasSocialUi();
  const board = $('christmas-board');
  if (!board || app.disposed) return;
  app.xmasBoardOpen = true;
  board.hidden = false;
  $('christmas-board-toggle')?.setAttribute('aria-expanded', 'true');
  document.documentElement.setAttribute('data-xmas-board', 'open');
  renderChristmasMessages();
  const nick = $('christmas-wish-nick');
  if (nick) nick.focus({ preventScroll: true });
}

function closeChristmasBoard(restoreFocus) {
  const board = $('christmas-board');
  if (board) board.hidden = true;
  const wasOpen = app.xmasBoardOpen;
  app.xmasBoardOpen = false;
  $('christmas-board-toggle')?.setAttribute('aria-expanded', 'false');
  document.documentElement.removeAttribute('data-xmas-board');
  if (restoreFocus && wasOpen) $('christmas-board-toggle')?.focus({ preventScroll: true });
}

function dismissChristmasBlessing() {
  if (app.xmasBlessingTimer) clearTimeout(app.xmasBlessingTimer);
  app.xmasBlessingTimer = 0;
  const card = $('christmas-blessing');
  if (card) {
    card.hidden = true;
    card.classList.remove('is-showing');
  }
  document.documentElement.removeAttribute('data-xmas-blessing');
}

function showChristmasBlessing(info) {
  ensureChristmasSocialUi();
  const card = $('christmas-blessing');
  if (!card || app.disposed) return;
  const index = info && Number.isFinite(Number(info.index)) ? Math.max(0, Number(info.index)) : 0;
  const label = info && info.label ? String(info.label) : 'GIFT ' + String(index + 1).padStart(2, '0');
  setText('christmas-blessing-kicker', label + ' 路 MERRY CHRISTMAS');
  setText('christmas-blessing-text', CHRISTMAS_GREETINGS[index % CHRISTMAS_GREETINGS.length]);
  card.hidden = false;
  card.classList.remove('is-showing');
  void card.offsetWidth;
  card.classList.add('is-showing');
  document.documentElement.setAttribute('data-xmas-blessing', 'open');
  if (app.xmasBlessingTimer) clearTimeout(app.xmasBlessingTimer);
  app.xmasBlessingTimer = setTimeout(() => {
    if (app.disposed) return;
    dismissChristmasBlessing();
  }, reduceMotion ? 7000 : 5200);
}

function bindChristmasSocialUi() {
  ensureChristmasSocialUi();
  /* Browsers only allow audible playback inside a user gesture. Unlock the
     local sleigh bell once here; before that the opening is silent and the
     synthesized ornament/gift chimes remain available after this same unlock. */
  const unlockChristmasAudio = () => {
    if (app.disposed || app.mode !== 'christmas' || !app.engine) return;
    if (typeof app.engine.unlockChristmasAudio === 'function') app.engine.unlockChristmasAudio();
  };
  document.addEventListener('pointerdown', unlockChristmasAudio, {
    capture: true, passive: true, signal: app.lifecycle.signal
  });
  document.addEventListener('keydown', unlockChristmasAudio, {
    capture: true, signal: app.lifecycle.signal
  });
  const introBtn = $('christmas-intro');
  if (introBtn) {
    introBtn.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'christmas' || app.switching) return;
      app.engine.replayChristmasIntro?.();
      setText('tier-note', 'CHRISTMAS 路 鐐逛寒寮€鍦?);
      renderChristmasHud();
    }, { signal: app.lifecycle.signal });
  }
  const themeBtn = $('christmas-theme');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'christmas' || app.switching) return;
      app.engine.cycleChristmasTheme(1);
      renderChristmasHud();
    }, { signal: app.lifecycle.signal });
  }
  const musicBtn = $('christmas-music');
  if (musicBtn) {
    musicBtn.addEventListener('click', () => {
      if (app.mode !== 'christmas' || app.switching) return;
      if (xmasBgm.on) stopChristmasMusic();
      else startChristmasMusic();
    }, { signal: app.lifecycle.signal });
  }
  /* Hidden tabs fade the bed out instead of leaving it looping forever. The
     button stays off after returning; music only resumes on a fresh click. */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopChristmasMusic();
  }, { signal: app.lifecycle.signal });
  const toggle = $('christmas-board-toggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      if (app.mode !== 'christmas' || app.switching) return;
      if (app.xmasBoardOpen) closeChristmasBoard(true);
      else openChristmasBoard();
    }, { signal: app.lifecycle.signal });
  }
  const close = $('christmas-board-close');
  if (close) close.addEventListener('click', () => closeChristmasBoard(true), { signal: app.lifecycle.signal });
  const BlessingClose = $('christmas-blessing-close');
  if (BlessingClose) BlessingClose.addEventListener('click', dismissChristmasBlessing, { signal: app.lifecycle.signal });
  const form = $('christmas-wish-form');
  const nickInput = $('christmas-wish-nick');
  const textInput = $('christmas-wish-text');
  const updateWishCounter = () => {
    const count = $('christmas-wish-count');
    if (!count) return;
    const nickLen = Array.from(String(nickInput && nickInput.value || '').trim()).slice(0, 20).length;
    const textLen = Array.from(String(textInput && textInput.value || '').trim()).slice(0, 140).length;
    count.textContent = '鏄电О ' + nickLen + '/20 路 鐣欒█ ' + textLen + '/140';
  };
  nickInput?.addEventListener('input', updateWishCounter, { signal: app.lifecycle.signal });
  textInput?.addEventListener('input', updateWishCounter, { signal: app.lifecycle.signal });
  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (app.disposed) return;
      const clean = (value) => String(value || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFC');
      const nick = Array.from(clean(nickInput && nickInput.value)).slice(0, 20).join('');
      const text = Array.from(clean(textInput && textInput.value)).slice(0, 140).join('');
      if (!nick || !text) {
        renderChristmasMessages('璇峰～鍐欐樀绉板拰鐣欒█锛堝悇闄?20 / 140 瀛楋級銆?);
        (nick ? textInput : nickInput)?.focus();
        return;
      }
      const next = [{ nick, text }, ...christmasMessages()].slice(0, 12);
      app.xmasMessages = next;
      try { window.localStorage.setItem('hj-xmas-wishes-v1', JSON.stringify(next)); } catch (err) { /* preview only */ }
      /* Optional host-owned backend adapter. Never ships a URL or a key and never
         blocks the local preview when the adapter is absent or rejects. */
      const wishApi = window.HJChristmasWishApi;
      if (wishApi && typeof wishApi.publish === 'function') {
        try { Promise.resolve(wishApi.publish({ nick, text })).catch(() => {}); } catch (err) { /* local preview stays usable */ }
      }
      if (nickInput) nickInput.value = '';
      if (textInput) textInput.value = '';
      renderChristmasMessages('宸叉寕涓婃爲 路 ' + next.length + ' 鏉℃湰鍦伴瑙堢暀瑷€');
      if (textInput) textInput.focus();
    }, { signal: app.lifecycle.signal });
  }
}

function renderUrbanHud() {
  const isUrban = app.mode === 'urban';
  const panel = $('urban-panel');
  const editor = $('urban-edit-toggle');
  if (panel) panel.hidden = !isUrban || !app.urbanPanelOpen;
  if (editor) {
    editor.hidden = !isUrban;
    editor.setAttribute('aria-expanded', app.urbanPanelOpen ? 'true' : 'false');
  }
  document.documentElement.setAttribute('data-urban-open', isUrban && app.urbanPanelOpen ? 'on' : 'off');
  if (!isUrban || !app.engine || typeof app.engine.urbanSnapshot !== 'function') return null;
  const snap = app.engine.urbanSnapshot();
  if (!snap) return null;
  const flow = Math.max(Number(snap.deconstructTarget) || 0, Number(snap.deconstruct) || 0);
  const op = snap.operation || 'idle';
  const recent = snap.operationAge < 1.8;
  const MAP = {
    idle: ['寰呯紪杈?路 鍩庡競缁撴瀯绋冲畾', 'CITY READY'],
    raise: ['涓婃姮 路 寤虹瓚澧為珮', 'RAISE / HEIGHT +'],
    lower: ['涓嬪帇 路 寤虹瓚闄嶄綆', 'PRESS / HEIGHT 鈭?],
    expand: ['鍙屾墜灞曞紑 路 鍩庡競鑼冨洿鎵╁紶', 'SPREAD / SPAN +'],
    contract: ['鍙屾墜鍚堟嫝 路 鑼冨洿鏀剁缉涓庡瘑缁?, 'CLOSE / SPAN 鈭?],
    dissolve: ['寮犳帉 路 瑙ｆ瀯涓烘祦鍔ㄧ矑瀛?, 'OPEN PALM / DISSOLVE'],
    gather: ['鎻℃嫵 路 閲嶇粍骞朵繚鐣欑紪杈?, 'FIST / REASSEMBLE'],
    'slider-height': ['鎵嬪姩 路 寤虹瓚楂樺害缂栬緫', 'MANUAL / HEIGHT'],
    'slider-range': ['鎵嬪姩 路 鑼冨洿涓庡瘑搴︾紪杈?, 'MANUAL / SPAN']
  };
  let cn;
  let en;
  if ((Number(snap.deconstructTarget) || 0) > 0.015) {
    const pct = Math.round(snap.deconstructTarget * 100);
    cn = '瑙ｆ瀯涓?路 娴佸姩绮掑瓙 ' + pct + '%';
    en = 'DISSOLVING 路 FLOW ' + pct + '%';
  } else if ((Number(snap.deconstruct) || 0) > 0.015) {
    const pct = Math.round(snap.deconstruct * 100);
    cn = '閲嶇粍涓?路 绮掑瓙鍥炴祦 ' + pct + '%';
    en = 'REASSEMBLING 路 ' + pct + '%';
  } else {
    const v = MAP[op] || MAP.idle;
    if (recent) {
      cn = v[0];
      en = v[1];
    } else if (op === 'idle') {
      cn = v[0];
      en = v[1];
    } else {
      cn = '淇濇寔 路 宸蹭繚鐣? + v[0] + '鍚庣殑缂栬緫褰㈡€?;
      en = 'EDITS HELD 路 ' + v[1];
    }
  }
  setText('urban-op', english() ? en : cn);
  setText('state', 'CITY EDIT 路 ' + (english() ? en : cn));
  setText('morph', flow > 0.02
    ? ((Number(snap.deconstructTarget) || 0) > 0.015 ? 'FLOW ' + Math.round(flow * 100) + '%' : 'GATHER ' + Math.round(flow * 100) + '%')
    : 'FORM HELD');
  setText('urban-span', 'SPAN ' + fmt(snap.span, 2) + ' 路 DENSITY ' + Math.round(snap.density * 100) + '%');
  setText('urban-height-value', fmt(snap.height, 2) + '脳');
  setText('urban-range-value', Math.round(snap.range * 100) + '%');
  const hIn = $('urban-height');
  if (hIn) {
    hIn.value = fmt(snap.height, 2);
    hIn.style.setProperty('--v', (((snap.height - 0.60) / (1.68 - 0.60)) * 100).toFixed(1) + '%');
  }
  const rIn = $('urban-range');
  if (rIn) {
    rIn.value = fmt(snap.range, 3);
    rIn.style.setProperty('--v', (snap.range * 100).toFixed(1) + '%');
  }
  return snap;
}

function syncTierButtons(count) {
  const buttons = document.querySelectorAll('[data-count]');
  for (let i = 0; i < buttons.length; i += 1) {
    const on = Number(buttons[i].getAttribute('data-count')) === Math.round(count);
    buttons[i].classList.toggle('is-active', on);
    buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  if (Number.isFinite(count)) setText('tier-note', 'TIER 路 ' + tierText(count));
}

function tierText(count) {
  const n = Number(count) || 0;
  const role = n >= 80000 ? '鏍囧噯' : n >= 48000 ? '鍧囪　' : '绉诲姩';
  return countText(n) + ' 路 ' + role;
}

function setActiveWeather(key) {
  app.active = key;
  const buttons = document.querySelectorAll('[data-weather]');
  for (let i = 0; i < buttons.length; i += 1) {
    const b = buttons[i];
    const on = b.getAttribute('data-weather') === key;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function paintWeather(env, sourceLabel) {
  const w = normalizeWeather(env);
  setText('wx-name', w.temp == null ? '鈥? : (WEATHER_TEXT[w.wx] || '闃?/ OVERCAST').split(' / ')[english() ? 1 : 0]);
  setText('wx-temp', w.temp == null ? '鈥? : fmt(w.temp, 1) + '掳');
  setText('wx-hum', w.hum == null ? '鈥? : fmt(w.hum, 0) + '%');
  setText('wx-wind', w.wind == null ? '鈥? : fmt(w.wind, 1) + ' km/h');
  setText('wx-city', cityLabel(app.city || currentCity()));
  setText('wx-source', english() ? sourceLabel.split(' 路 ')[0] : sourceLabel);
  setText('hud-wx-temp', w.temp == null ? '鈥? : fmt(w.temp, 1) + '掳');
  setText('hud-wx-hum', w.hum == null ? '鈥? : fmt(w.hum, 0) + '%');
  setText('hud-wx-wind', w.wind == null ? '鈥? : fmt(w.wind, 1) + ' km/h');
  setText('hud-wx-city', cityLabel(app.city || currentCity()));
  setText('hud-wx-name', w.temp == null ? '鈥? : (WEATHER_TEXT[w.wx] || '闃?/ OVERCAST').split(' / ')[english() ? 1 : 0]);
}

function enableControls(on) {
  const nodes = document.querySelectorAll('[data-needs-engine]');
  for (let i = 0; i < nodes.length; i += 1) nodes[i].disabled = !on;
}

function showFallback(message) {
  if (app.focused) setLabFocus(false);
  document.documentElement.setAttribute('data-ready', 'error');
  const loader = $('pl-loader');
  if (loader) loader.classList.add('is-done');
  const fallback = $('pl-fallback');
  if (fallback) fallback.hidden = false;
  setText('fallback-msg', message || '褰撳墠璁惧鏃犳硶寤虹珛 WebGL2 绮掑瓙鍦恒€?);
  const canvas = $('field-canvas');
  if (canvas) canvas.style.opacity = '0';
}

function onReady(info) {
  app.ready = true;
  document.documentElement.setAttribute('data-ready', 'true');
  const loader = $('pl-loader');
  if (loader) {
    loader.classList.add('is-done');
    setTimeout(() => { loader.hidden = true; }, 900);
  }
  setText('three-version', 'THREE ' + (info.three || THREE_VERSION) + ' 路 MIT');
  setText('particles', countText(info.count));
  enableControls(true);
  if (app.engine) syncTierButtons(app.engine.state.count);
  setModeButtons();
  renderUrbanHud();
  renderDecomposeUi();
  renderChristmasHud();
}

function onStats(s) {
  app.lastFps = s.fps;
  setText('fps', fmt(s.fps, 0));
  setText('frame', fmt(s.frameMs, 1));
  setText('particles', countText(s.active) + ' / ' + countText(s.count));
  setText('dpr', fmt(s.dpr, 2));
  setText('gov', qualityLabel(s.quality));
  setText('state', MODE_TEXT[s.mode] || s.mode);
  setText('morph', s.morph > 0.015 ? 'TRANSITION ' + Math.round(s.morph * 100) + '%' : 'STABLE');
  if (app.mode === 'urban') renderUrbanHud();
  setText('fps-mini', fmt(s.fps, 0));
  const canvas = $('field-canvas');
  if (canvas) setText('res', canvas.width + '脳' + canvas.height);
  if (app.mode === 'christmas' && app.engine && typeof app.engine.christmasSnapshot === 'function') {
    const cs = app.engine.christmasSnapshot();
    const state = $('christmas-state');
    if (state) state.textContent = (cs.labelEn || 'TREE') + ' 路 ' + (cs.treeMode + 1) + '/5 路 '
      + (cs.morphing ? 'MORPH ' + Math.round(cs.morphProgress * 100) + '%' : 'STABLE');
  }
  updateGestureDiag();
}

function onMode(mode) {
  setText('state', MODE_TEXT[mode] || mode);
  if (app.mode === 'urban') renderUrbanHud();
  if (app.mode === 'pavilion') renderDecomposeUi();
  if (app.mode === 'christmas') renderChristmasHud();
}

function onWeather(target) {
  const w = target.weather;
  app.lastEnv = w;
  if (w.temp == null) {
    paintWeather({}, w.source === 'offline' ? 'OFFLINE 路 瀹炴椂鏁版嵁涓嶅彲鐢? : 'SYNC 路 Open-Meteo');
    return;
  }
  const isLive = w.source === 'Open-Meteo';
  const isForecast = w.source === 'Open-Meteo-forecast';
  paintWeather(w, isLive
    ? 'LIVE 路 褰撳墠瀹炴椂 路 Open-Meteo'
    : (isForecast ? 'FORECAST 路 鏈潵棰勬姤 路 闈炲疄鏃? : 'SIMULATED 路 鐢ㄦ埛閫夋嫨鐨勬ā鎷熷ぉ姘?));
  if (app.forecastDay >= 0 && app.forecast[app.forecastDay]) {
    setText('wx-time', 'FORECAST 路 ' + app.forecast[app.forecastDay].date);
  } else if (w.hasData) {
    setText('wx-time', 'UPDATED ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }));
  }
}

function setPreset(key, userInitiated) {
  if (!app.engine) return;
  app.liveSeq += 1;
  const env = app.engine.setPreset(key);
  app.live = false;
  app.forecastDay = -1;
  paintWeather(env, 'SIMULATED 路 鐢ㄦ埛閫夋嫨鐨勬ā鎷熷ぉ姘?);
  setActiveWeather(key);
  paintForecastActive();
  if (userInitiated) setText('wx-time', 'LOCAL PREVIEW');
}

function weekdayLabel(dateStr, index) {
  if (index === 0) return english() ? 'Today' : '浠婂ぉ';
  const d = new Date(dateStr + 'T00:00:00');
  if (!Number.isFinite(d.getTime())) return 'D' + (index + 1);
  if (english()) return d.toLocaleDateString('en', { weekday: 'short' });
  return ['鍛ㄦ棩', '鍛ㄤ竴', '鍛ㄤ簩', '鍛ㄤ笁', '鍛ㄥ洓', '鍛ㄤ簲', '鍛ㄥ叚'][d.getDay()];
}

function paintForecastActive() {
  const buttons = document.querySelectorAll('[data-forecast-index]');
  for (let i = 0; i < buttons.length; i += 1) {
    const on = Number(buttons[i].getAttribute('data-forecast-index')) === app.forecastDay;
    buttons[i].classList.toggle('is-active', on);
    buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}

function renderForecast(days) {
  const wrap = $('forecast-days');
  if (!wrap) return;
  wrap.textContent = '';
  app.forecast = days;
  if (!days.length) {
    const span = document.createElement('span');
    span.className = 'pl-forecast-empty';
    span.textContent = '鏆傛棤棰勬姤鏁版嵁';
    wrap.appendChild(span);
    return;
  }
  for (let i = 0; i < days.length; i += 1) {
    const d = days[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pl-fc';
    btn.setAttribute('data-forecast-index', String(i));
    btn.setAttribute('data-forecast-wx', d.wx || 'clouds');
    btn.setAttribute('aria-pressed', 'false');
    btn.title = d.date + ' 路 ' + (WEATHER_TEXT[d.wx] || '') + ' 路 ' + fmt(d.lo, 1) + '掳~' + fmt(d.hi, 1) + '掳';
    const day = document.createElement('span');
    day.className = 'pl-fc-day';
    day.textContent = weekdayLabel(d.date, i);
    const wx = document.createElement('span');
    wx.className = 'pl-fc-wx';
    wx.textContent = WX_GLYPH[d.wx] || '闃?;
    const temp = document.createElement('span');
    temp.className = 'pl-fc-temp';
    temp.textContent = fmt(d.hi, 1) + '掳 / ' + fmt(d.lo, 1) + '掳';
    btn.appendChild(day);
    btn.appendChild(wx);
    btn.appendChild(temp);
    const idx = i;
    btn.addEventListener('click', () => selectForecastDay(idx));
    wrap.appendChild(btn);
  }
  paintForecastActive();
}

function buildForecastEnv(day) {
  const base = app.lastLiveEnv || {};
  const mean = Number.isFinite(day.hi) && Number.isFinite(day.lo)
    ? (day.hi + day.lo) / 2
    : base.temp;
  return {
    temp: mean,
    hum: base.hum == null ? 60 : base.hum,
    wind: day.wind == null ? base.wind : day.wind,
    dir: base.dir == null ? 0 : base.dir,
    cloud: base.cloud == null ? null : base.cloud,
    /* daily precipitation_probability_max is NOT a rainfall amount: keep it
       as a probability and never pass it off as measured precipitation. */
    precip: null,
    precipProb: day.precipProb == null ? null : day.precipProb,
    snow: day.snow == null ? null : day.snow,
    gust: day.gust == null ? base.gust : day.gust,
    vis: null,
    wx: day.wx,
    code: day.code,
      city: (base.city || cityLabel(currentCity())),
    source: 'Open-Meteo-forecast'
  };
}

function selectForecastDay(index) {
  if (!app.engine || app.forecastDay === index) return;
  const day = app.forecast[index];
  if (!day) return;
  app.liveSeq += 1;
  app.live = false;
  app.forecastDay = index;
  const env = buildForecastEnv(day);
  app.engine.setWeather(env);
  paintWeather(env, 'FORECAST 路 鏈潵棰勬姤 路 闈炲疄鏃?);
  setText('wx-time', 'FORECAST 路 ' + day.date);
  setActiveWeather('');
  paintForecastActive();
}

async function loadLive(userInitiated) {
  const seq = ++app.liveSeq;

  if (userInitiated) {
    setActiveWeather('live');
    paintWeather({}, 'SYNC 路 Open-Meteo');
    setText('wx-time', '鈥?);
  }
  const loc = window.HJ_WEATHER;
  const city = app.city || currentCity();
  try {
    const {json, time} = await loc.snapshot(city);
    const c = json.current;
    if (seq !== app.liveSeq || app.disposed) return;

    const days = loc && typeof loc.mapDailyForecast === 'function'
      ? loc.mapDailyForecast(json)
      : [];
    const env = {
      temp: Number(c.temperature_2m),
      hum: c.relative_humidity_2m ?? null,
      wind: c.wind_speed_10m ?? null,
      dir: c.wind_direction_10m ?? null,
      cloud: c.cloud_cover ?? null,
      precip: Number(c.precipitation == null ? 0 : c.precipitation),
      snow: c.snowfall == null ? null : Number(c.snowfall),
      gust: c.wind_gusts_10m == null ? null : Number(c.wind_gusts_10m),
      vis: c.visibility == null ? null : Number(c.visibility),
      wx: wxOf(c.weather_code),
      code: c.weather_code,
      city: cityLabel(city),
      source: 'Open-Meteo'
    };
    app.lastLiveEnv = env;
    app.lastEnv = env;
    app.forecastDay = -1;
    app.engine?.setWeather(env);
    app.live = true;
    paintWeather(env, 'LIVE 路 褰撳墠瀹炴椂 路 Open-Meteo');
    setActiveWeather('live');
    renderForecast(days);
    setText('forecast-place', cityLabel(city));
    setText('wx-time', 'UPDATED ' + new Date(time).toLocaleTimeString('zh-CN', { hour12: false }));
  } catch (err) {
    if (seq !== app.liveSeq || app.disposed) return;
    app.live = false;
    app.lastEnv = null;
    app.lastLiveEnv = null;
    app.forecastDay = -1;
    renderForecast([]);
    setActiveWeather('live');
    app.engine?.setWeather({source:'offline'});
    paintWeather({}, 'OFFLINE 路 瀹炴椂鏁版嵁涓嶅彲鐢?);
    setText('wx-time', '鈥?);
    if (window.console && console.warn) {
      console.warn('[particle-lab] live weather unavailable:', err && err.message);
    }
  }
}

function engineOptions(overrides) {
  return {
    pureView: app.focused,
    stageInsets: standaloneLab && app.mode !== 'christmas' ? () => labInsets : null,
    reduced: reduceMotion,
    /* XMAS owns a dark stage: never let the site's light cover leak into shader 0. */
    dayMode: app.mode === 'christmas' ? false : currentSkinMode() === 'light',
    forceChristmasFallback: !!(overrides && overrides.forceChristmasFallback),
    form: app.form,
    mode: app.mode,
    treeMode: Number(query.get('tree')) || 0,
    pavilionModel: PAVILION_VARIANT,
    scene: app.scene,
    city: app.city || currentCity(),
    weather: app.lastEnv || {source:'pending'},
    onStatus: (s) => {
      if (s.state === 'ready') onReady(s);
      if (s.state === 'lost') {
        disposeVoice();
        disposeGesture();
        enableControls(false);
      }
      if (s.state === 'lost') showFallback('WebGL 涓婁笅鏂囧凡涓㈠け銆傚埛鏂伴〉闈㈤噸寤虹矑瀛愬満銆?);
    },
    onStats,
    onMode,
    onWeather,
    onFallback: (info) => {
      if (!info || !info.reason) return;
      if (typeof console !== 'undefined' && console.warn) console.warn('[particle-lab] visual fallback:', info);
      setText('tier-note', 'CHRISTMAS 路 鍩虹绮掑瓙鏍戝洖閫€ 路 ' + String(info.reason).slice(0, 64));
      renderChristmasFallbackBadge(info);
    },
    onSceneChange: (state) => onSceneChangeForPage(state),
    onModelStep: (direction) => switchModel(nextTopModelId(app.model, direction), true),
    onTier: (t) => setText('tier-note', 'TIER 路 ' + tierText(t.count)),
    onDecompose: (info) => renderDecomposeUi(info),
    onTreeMode: () => onChristmasTreeMode(),
    onRenderFrame: (dt) => renderChristmasSkyFrame(dt),
    onAutoChristmasTree: (dir) => {
      if (!app.switching && !xmasFxBusy && !app.introPlaying && app.mode === 'christmas') {
        switchChristmasTreeFx(null, dir, 'auto');
      }
    },
    onIntro: () => renderChristmasHud(),
    onGift: (info) => showChristmasBlessing(info),
    onOrnament: (info) => {
      const kind = info && (info.kind === 'light' || info.kind === 11) ? 'LIGHT'
        : info && (info.kind === 'star' || info.kind === 12) ? 'STAR' : 'BELL';
      setText('tier-note', 'ORNAMENT 路 ' + kind + ' 路 ' + String(info && info.label ? info.label : '').slice(0, 24));
      renderChristmasHud();
    }
  };
}

/* ---------------------------------------------------- earth intro (V8.0bc) */

function sessionStore() {
  try { return window.sessionStorage; } catch (err) { return null; }
}

function setIntroUi(playing, canReplay) {
  document.documentElement.setAttribute('data-intro', playing ? 'on' : 'off');
  const skip = $('intro-skip');
  const replay = $('intro-replay');
  if (skip) skip.hidden = !playing;
  if (replay) replay.hidden = !canReplay || playing;
}

function settleIntro() {
  app.introPlaying = false;
  if (app.engine) {
    try { app.engine.endEarthIntro(); } catch (err) { /* best effort */ }
  }
  setIntroUi(false, app.mode === 'terrain' && !reduceMotion);
  renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
  renderSceneUi();
}

/* ------------------------------------------ spatial scene control (V8.0bc) */

function renderSceneUi() {
  const st = app.engine && app.engine.sceneState ? app.engine.sceneState : null;
  const scene = st ? st.scene : app.scene;
  const transitioning = st ? !!st.transitioning : false;
  const target = st ? st.target : scene;
  const shown = transitioning ? target : scene;
  if (standaloneLab && app.mode !== 'christmas') {
    const model = app.mode === 'terrain' ? shown : app.model.toUpperCase();
    setText('hud-mode', model === 'MOBIUS' ? 'M脰BIUS' : model);
  }
  app.scene = scene;
  app.sceneTransitioning = transitioning;
  const root = $('scene-switch');
  if (root) {
    root.setAttribute('data-scene', scene);
    root.setAttribute('data-target', target);
    root.setAttribute('data-pending', transitioning ? 'on' : 'off');
    root.setAttribute('aria-busy', transitioning ? 'true' : 'false');
  }
  document.documentElement.setAttribute('data-scene', scene);
  const buttons = document.querySelectorAll('[data-scene-target]');
  for (let i = 0; i < buttons.length; i += 1) {
    const btn = buttons[i];
    const btnTarget = btn.getAttribute('data-scene-target');
    if (btnTarget === 'REGION') btn.hidden = !app.engine?.hasRegion;
    btn.setAttribute('aria-pressed', btnTarget === shown ? 'true' : 'false');
    btn.disabled = !app.engine || app.mode !== 'terrain' || app.introPlaying || app.switching;
  }
  if (app.mode === 'terrain' && !app.introPlaying) {
    const copy = MODE_COPY.terrain;
    const city = cityLabel(app.city || currentCity());
    if (transitioning) {
      setText('eyebrow-a', scene + ' 鈫?' + target);
    } else {
      setText('eyebrow-a', city);
    }
    if (shown === 'REGION') {
      setText('title-a', shown);
      setText('title-b', 'FIELD');
      setText('lede', app.engine.state.region.subtitle + ' 路 ' + app.engine.state.region.disclaimer);
    } else if (SCENE_COPY[shown]) {
      setText('title-a', SCENE_COPY[shown].title[0]);
      setText('title-b', SCENE_COPY[shown].title[1]);
      setText('lede', SCENE_COPY[shown].lede);
    } else {
      setText('title-a', copy.title[0]);
      setText('title-b', copy.title[1]);
      setText('lede', copy.lede);
    }
    fitFieldTitle();
  }
  if (english() && app.mode === 'terrain') {
    setText('lede', shown === 'REGION' ? 'Local study 路 Unreviewed boundary' : shown === 'EARTH'
      ? 'Drag to rotate. Spread or pinch both hands to move between scenes.'
      : 'Contours reveal ridges and valleys. Open your palm to scatter the field and close your fist to gather it.');
  }
  const cityNote = $('scene-city');
  if (cityNote) {
    if (shown === 'EARTH') {
      cityNote.textContent = cityLabel(app.city || currentCity()) + (english() ? ' 路 Artistic globe' : ' 路 鑹烘湳鍖栧湴鐞冿紝闈炴祴缁樺畾浣?);
    } else {
      cityNote.textContent = '';
    }
  }
}

async function setScene(scene, opts) {
  if (!app.engine || app.mode !== 'terrain' || app.introPlaying || app.switching) return false;
  if (typeof app.engine.command !== 'function') return false;
  if (!SCENE_ORDER.includes(scene)) return false;
  /* v8.11 鈥?EARTH 鈫?TERRAIN is a model switch too: the old field spins out
     into the nebula before the camera/scene command runs, then the new globe
     or relief gathers back in. Reduced motion takes the short path. */
  app.switching = true;
  setTransitionPhase('out');
  let ok = false;
  try {
    await playEngineFx(app.engine, 'out');
    if (app.engine) ok = !!app.engine.command('scene', { ...opts, scene });
  } catch (err) {
    ok = false;
  }
  setTransitionPhase('in');
  try { await playEngineFx(app.engine, 'in'); } catch (err) { /* best effort */ }
  app.switching = false;
  setTransitionPhase('idle');
  renderSceneUi();
  if (ok && app.gestureResumePending) void resumeGestureOnce();
  return ok;
}

function onSceneChangeForPage(state) {
  renderSceneUi();
  if (state && state.transitioning) {
    if (app.gesture && app.gesture.active && typeof app.gesture.pause === 'function') {
      if (app.gesture.pause()) {
        app.gesturePausedByScene = true;
        app.gestureSceneLabel = sceneTransitionLabel(state);
      }
    }
  } else if (app.gesturePausedByScene) {
    app.gesturePausedByScene = false;
    app.gestureSceneLabel = '';
    if (app.gesture && app.gesture.active && typeof app.gesture.resume === 'function') {
      app.gesture.resume();
    }
    app.gestureZoomDirection = '';
  }
}

function ensureIntro() {
  if (app.intro && !app.intro.state.disposed) return app.intro;
  app.intro = new EarthIntro({
    storage: sessionStore(),
    reduced: reduceMotion,
    onStart: () => {
      if (!app.engine || app.mode !== 'terrain' ||
          typeof app.engine.startEarthIntro !== 'function') return false;
      if (!app.engine.startEarthIntro(app.city || currentCity())) return false;
      app.introPlaying = true;
      setIntroUi(true, false);
      renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
      return true;
    },
    onFrame: (progress) => {
      if (!app.engine) throw new Error('ENGINE_GONE');
      app.engine.setEarthIntro(progress);
    },
    onDone: () => settleIntro()
  });
  return app.intro;
}

function playIntro(force) {
  if (app.mode !== 'terrain' || !app.engine || reduceMotion || app.switching) return false;
  const intro = ensureIntro();
  if (intro.playing) return false;
  return force ? intro.replay() : intro.start();
}

function skipIntro() {
  if (!app.intro || !app.intro.playing) return false;
  const ok = app.intro.skip();
  if (!ok) settleIntro();
  return ok;
}

/* ------------------------------------------------------------ gestures */

function gestureIdleInfo() {
  return {
    state: 'idle',
    stage: 'off',
    stageIndex: 1,
    stageLabel: '鎽勫儚澶村叧闂?,
    backend: '',
    hz: 24,
    hands: 0,
    detected: 0,
    confidence: 0,
    inferMs: 0,
    holding: false,
    delegate: '',
    pose: 'none',
    mode: 'idle',
    active: false,
    busy: false,
    hasStream: false,
    pending: false,
    message: ''
  };
}

function gestureErrorStatus(info, en) {
  const code = String(info.message || '').toUpperCase();
  if (info.state === 'denied') {
    return en
      ? 'Camera permission denied 路 Allow camera in the address bar and retry, or keep using mouse / touch / keyboard'
      : '鎽勫儚澶存湭鎺堟潈 路 璇峰湪鍦板潃鏍忓厑璁告憚鍍忓ご鍚庨噸璇曪紝浠嶅彲鐢ㄩ紶鏍?/ 瑙﹀睆 / 閿洏';
  }
  if (info.state === 'no-camera') {
    return code === 'CAMERA_TRACK_ENDED'
      ? (en ? 'Camera disconnected 路 Reconnect it and retry' : '鎽勫儚澶磋繛鎺ュ凡涓柇 路 璇烽噸鏂拌繛鎺ュ悗閲嶈瘯锛岄紶鏍?/ 瑙﹀睆 / 閿洏浠嶅彲鐢?)
      : (en ? 'No camera found 路 Connect a camera or keep using mouse / touch / keyboard'
        : '鏈娴嬪埌鎽勫儚澶?路 璇疯繛鎺ユ憚鍍忓ご鍚庨噸璇曪紝浠嶅彲鐢ㄩ紶鏍?/ 瑙﹀睆 / 閿洏');
  }
  if (info.state === 'unsupported') {
    return code === 'INSECURE_CONTEXT'
      ? (en ? 'Camera needs HTTPS or localhost 路 Mouse / touch / keyboard still work'
        : '鎽勫儚澶撮渶 HTTPS 鎴?localhost 路 褰撳墠浠嶅彲鐢ㄩ紶鏍?/ 瑙﹀睆 / 閿洏')
      : (en ? 'Gesture camera is not supported here 路 Mouse / touch / keyboard still work'
        : '褰撳墠娴忚鍣ㄤ笉鏀寔鎽勫儚澶存墜鍔?路 浠嶅彲鐢ㄩ紶鏍?/ 瑙﹀睆 / 閿洏');
  }
  if (code.indexOf('PLAY') >= 0 || code.indexOf('AUTOPLAY') >= 0) {
    return en ? 'Camera preview could not start 路 Check permission or whether another app is using it'
      : '鎽勫儚澶撮瑙堟棤娉曞惎鍔?路 璇锋鏌ユ潈闄愭垨鏄惁琚叾浠栫▼搴忓崰鐢?;
  }
  if (code.indexOf('WORKER') >= 0 || code.indexOf('MODEL') >= 0 || code.indexOf('GESTURE_INIT') >= 0) {
    return en ? 'Local gesture model failed to load 路 Check local model files and retry'
      : '鏈湴鎵嬪娍妯″瀷鍔犺浇澶辫触 路 璇锋鏌ユā鍨嬫枃浠跺悗閲嶈瘯锛屼粛鍙敤榧犳爣 / 瑙﹀睆 / 閿洏';
  }
  return en ? 'Gesture recognition failed 路 Mouse / touch / keyboard still work'
    : '鎵嬪娍璇嗗埆澶辫触 路 浠嶅彲鐢ㄩ紶鏍?/ 瑙﹀睆 / 閿洏';
}

function gestureStatusText(info, en) {
  const poseText = { open: '寮犲紑', fist: '鎻℃嫵', two: '鍙屾墜', v: 'V 褰?, transition: '鈥?, none: '鈥? };
  const stage = info.stage || 'off';
  const prefix = (info.stageIndex || 1) + '/7 路 ';
  if (stage === 'error') return prefix + gestureErrorStatus(info, !!en);
  if (en) {
    if (stage === 'permission') return prefix + 'Waiting for camera permission鈥?;
    if (stage === 'loading') return prefix + 'Loading local gesture model鈥?;
    if (stage === 'waiting') return prefix + 'No hands detected 路 Show your hand';
    if (stage === 'detecting') return prefix + 'Hand detected 路 Stabilizing';
    if (stage === 'tracking') {
      if (info.holding) return prefix + 'Tracking 路 Hands briefly lost, holding';
      return prefix + 'Tracking 路 ' + (info.hands || 0) + ' hand 路 ' + (POSE_DIAG_EN[info.pose] || 'pose');
    }
    return prefix + 'Camera off 路 On device only';
  }
  switch (stage) {
    case 'permission': return prefix + '绛夊緟鎽勫儚澶存巿鏉冣€?;
    case 'loading': return prefix + '鍔犺浇鏈湴鎵嬪娍妯″瀷鈥?;
    case 'waiting': return prefix + '鏈娴嬪埌鎵嬮儴 路 璇峰皢鎵嬫帉缃簬鐢婚潰';
    case 'detecting': return prefix + '妫€娴嬪埌鎵嬮儴 路 绛夊緟绋冲畾璇嗗埆';
    case 'tracking':
      if (info.holding) return prefix + '璇嗗埆淇濇寔 路 鎵嬮儴鐭殏涓㈠け';
      return prefix + '璇嗗埆涓?路 ' + (info.hands || 0) + ' 鎵?路 ' + (poseText[info.pose] || '鈥?);
    default: return prefix + '鎽勫儚澶村叧闂?路 浠呮湰鍦拌瘑鍒?;
  }
}

const POSE_DIAG = { open: '寮犲紑', fist: '鎻℃嫵', two: '鍙屾墜', v: 'V 褰?, transition: '杩囨浮', none: '鏈瘑鍒? };
const POSE_DIAG_EN = { open: 'open', fist: 'fist', two: 'two hands', v: 'V pose', transition: 'transition', none: 'no pose' };
const GESTURE_MODE_DIAG = {
  idle: '寰呭懡',
  rotate: '鏃嬭浆 / 璋冭妭',
  zoom: '鍙屾墜缂╂斁',
  scatter: '寮犳帉瑙ｆ瀯',
  gather: '鎻℃嫵閲嶇粍',
  vHold: 'V 褰㈠緟纭',
  vArmed: 'V 褰㈠凡纭',
  vNext: 'V 路 涓嬩竴妯″瀷',
  vPrev: 'V 路 涓婁竴妯″瀷',
  paused: '杩囨浮鏆傚仠'
};
const GESTURE_MODE_DIAG_EN = {
  idle: 'standby',
  rotate: 'rotate / tune',
  zoom: 'two-hand zoom',
  scatter: 'scatter',
  gather: 'gather',
  vHold: 'V confirm',
  vArmed: 'V armed',
  vNext: 'V next',
  vPrev: 'V prev',
  paused: 'paused'
};

function gestureModeDiagText(info, en) {
  if (!info || !info.active) return en ? 'Not enabled' : '鏈惎鐢?;
  if (info.holding) return en ? 'dropout hold' : '涓㈠抚淇濇寔';
  if (info.detected === 0) return en ? 'No hands detected' : '鏈娴嬪埌鎵嬮儴';
  if (info.hands === 0) return en ? 'stabilizing' : '绛夊緟绋冲畾';
  const table = en ? GESTURE_MODE_DIAG_EN : GESTURE_MODE_DIAG;
  return table[info.mode] || (en ? POSE_DIAG_EN[info.pose] : POSE_DIAG[info.pose]) || info.mode || (en ? 'tracking' : '璇嗗埆涓?);
}

function gestureDiagText(info, en) {
  const hz = Math.round(info.hz || 0);
  const infer = info.inferMs > 0 ? info.inferMs.toFixed(1) + 'ms' : '鈥?;
  const conf = info.confidence > 0 ? info.confidence.toFixed(2) : '鈥?;
  const pose = (en ? POSE_DIAG_EN[info.pose] : POSE_DIAG[info.pose]) || info.pose || (en ? 'none' : '鏈瘑鍒?);
  const detected = info.detected || 0;
  const lost = info.holding
    ? (en ? 'dropout hold' : '涓㈠抚淇濇寔')
    : detected === 0
      ? (en ? 'no hands' : '鏈瘑鍒?)
      : info.hands === 0
        ? (en ? 'filtered' : '缃俊杩囨护')
        : (en ? 'tracking' : '杩炵画');
  const fps = Math.round(app.lastFps || 0);
  return en
    ? 'TRACK ' + hz + 'Hz 路 INFER ' + infer + ' 路 CONF ' + conf + ' 路 POSE ' + pose
      + ' 路 HANDS ' + detected + ' 路 ' + lost + ' 路 FPS ' + fps
    : '璇嗗埆 ' + hz + 'Hz 路 鎺ㄧ悊 ' + infer + ' 路 缃俊 ' + conf + ' 路 鎵嬪娍 ' + pose
      + ' 路 鎵嬫暟 ' + detected + ' 路 ' + lost + ' 路 娓叉煋 ' + fps + 'FPS';
}

/* Low-frequency diagnostics reuse the existing HUD block and console. DOM is
   touched at most once per second, never per recognition/render frame. Only
   readings that actually exist are shown; unavailable fields stay as dashes. */
function updateGestureDiag(force) {
  const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  if (!force && now - app.gestureDiagAt < 1000) return;
  app.gestureDiagAt = now;
  const info = app.gesture ? app.gesture.getState() : gestureIdleInfo();
  const en = english();
  const active = !!info.active;
  /* The preview timer can expire while inference is stalled, before the
     controller has another result to publish. Do not let the HUD keep showing
     the last detected hand as if it were live. */
  const expired = active && app.gestureVisualExpired;
  const shown = expired
    ? { ...info, holding: false, detected: 0, hands: 0, pose: 'none', mode: 'idle' }
    : info;
  const root = $('gesture-diag');
  if (root) {
    root.setAttribute('data-active', active ? 'true' : 'false');
    setText('gesture-diag-state', active ? (info.state === 'active' ? 'LIVE' : String(info.state || 'ON').toUpperCase()) : 'OFF');
    setText('gesture-diag-hz', active ? Math.round(info.hz || 0) + ' Hz' : '鈥?Hz');
    setText('gesture-diag-infer', active && info.inferMs > 0 ? info.inferMs.toFixed(1) + ' ms' : '鈥?ms');
    setText('gesture-diag-hands', active ? String(shown.detected || 0) : '0');
    setText('gesture-diag-pose', gestureModeDiagText(shown, en));
  }
  if (window.console && typeof console.debug === 'function') {
    if (active) console.debug('[HJ.FORM gesture] ' + gestureDiagText(shown, en));
  }
}

function renderGestureUi(info) {
  const root = $('pl-gesture');
  const btn = $('gesture-btn');
  const status = $('gesture-status');
  const preview = $('gesture-preview');
  const toggle = $('gesture-preview-toggle');
  const explode = $('gesture-explode');
  if (!root) return;
  root.setAttribute('data-state', info.state);
  root.setAttribute('data-stage', info.stage || 'off');
  root.setAttribute('data-stage-index', String(info.stageIndex || 1));
  if (btn) {
    const busy = !!info.busy;
    const voiceActive = !!(app.voice && (app.voice.active || app.voice.state.starting));
    btn.disabled = !app.engine || busy || app.introPlaying || voiceActive || app.switching;
    btn.setAttribute('aria-pressed', info.active ? 'true' : 'false');
    btn.textContent = voiceActive ? '璇煶鑱嗗惉涓? : info.active ? '鍏抽棴鎵嬪娍' : busy ? '鍚姩涓€? : '鍚敤鎵嬪娍';
  }
  const en = english();
  const statusText = gestureStatusText(info, en);
  if (status) status.textContent = statusText;
  setText('hud-gesture', statusText);
  if (en && btn) {
    btn.textContent = info.active ? 'Stop gestures' : 'Enable gestures';
  }
  const askedView = normalizeGestureView(app.gestureView);
  /* v8.12 鈥?the preview never reveals the camera image. The stream is used
     only for landmarks; this canvas draws points, links and status on black. */
  const view = askedView === 'camera' ? 'particles' : askedView;
  if (preview) {
    preview.hidden = !(info.hasStream && view !== 'hidden');
    preview.setAttribute('data-view', view);
  }
  if (app.feedback) {
    app.feedback.setMode(view);
    app.feedback.setVisible(info.active && info.hasStream && view !== 'hidden');
  }
  if (toggle) {
    toggle.hidden = !info.hasStream;
    toggle.textContent = '瑙嗗浘 路 ' + (view === 'particles' ? '鎹曟崏鐐? : '闅愯棌');
    toggle.setAttribute('aria-pressed', view !== 'hidden' ? 'true' : 'false');
    toggle.title = '鍒囨崲鎹曟崏鐐?/ 闅愯棌锛堜笉鏄剧ず鎽勫儚澶村疄鎷嶏級';
  }
  if (explode) {
    const available = !!(app.engine && app.mode === 'pavilion');
    explode.hidden = !available;
    explode.disabled = !available || app.introPlaying;
    explode.setAttribute('aria-pressed', app.gestureExplode ? 'true' : 'false');
    explode.textContent = app.gestureExplode ? 'EXPLODE 路 宸插紑鍚? : 'EXPLODE 路 瑙ｆ瀯妯″紡';
    explode.title = '鐙珛瑙ｆ瀯妯″紡锛氫粎鍙屾墜鎷夊紑 / 鍚堟嫝璋冩暣鍒嗚В锛涘叧闂悗鎭㈠鍘熸湁鎵嬪娍';
  }
  setText('gesture-view-note', view === 'particles' ? '鎹曟崏鐐硅鍥? : viewLabel(view));
  if (!info.active || !info.hasStream) {
    setText('gesture-action', '绛夊緟璇嗗埆');
    setText('gesture-hands', '0 鎵嬭拷韪?);
    app.gestureUiLabel = '';
    app.gestureUiCount = -1;
    app.gestureFeedbackAt = 0;
  }
}

function ensureFeedback() {
  if (app.feedback) return app.feedback;
  app.feedback = new GestureFeedback({
    canvas: $('gesture-canvas'),
    video: $('gesture-video'),
    mode: app.gestureView,
    onExpire: () => handleGestureLandmarksExpired()
  });
  return app.feedback;
}

/* Channel 2 (skeleton preview) receives raw keypoints before classification.
   It owns only the preview canvas and hand-count readout, never commands. */
function handleGestureLandmarks(hands, meta) {
  const feedback = ensureFeedback();
  const list = Array.isArray(hands) ? hands : [];
  const count = list.length;
  const video = $('gesture-video');
  const metaAspect = meta && Number.isFinite(meta.aspect) && meta.aspect > 0 ? meta.aspect : 0;
  const aspect = metaAspect || (video && video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 4 / 3);
  const wasExpired = app.gestureVisualExpired;
  if (count > 0) app.gestureVisualExpired = false;
  if (app.gestureUiCount !== count) {
    app.gestureUiCount = count;
    setText('gesture-hands', count + ' 鎵嬭拷韪?);
  }
  feedback.present(list, { aspect });
  if (count > 0 && wasExpired) {
    setText('gesture-status', gestureStatusText({ ...app.gesture.getState(), stage: 'detecting', stageIndex: 5 }, english()));
  }
}

/* Fired by the feedback timer after 320 ms without a fresh keypoint result,
   even if the next inference result never arrives. */
function handleGestureLandmarksExpired() {
  if (!app.gesture || !app.gesture.active) return;
  const label = english() ? 'No hands detected' : '鏈娴嬪埌鎵嬮儴';
  app.gestureVisualExpired = true;
  app.gestureUiLabel = label;
  app.gestureUiCount = 0;
  const action = $('gesture-action');
  if (action) {
    action.textContent = label;
    action.setAttribute('data-action', label);
  }
  if (app.feedback) app.feedback.setAction(label);
  setText('gesture-hands', '0 鎵嬭拷韪?);
  setText('gesture-status', gestureStatusText({
    ...app.gesture.getState(), stage: 'waiting', stageIndex: 4, detected: 0, hands: 0
  }, english()));
  updateGestureDiag(true);
}

function handleGestureHands(hands, result) {
  /* v8.11 鈥?no burst / slide / model command while a nebula switch is out. */
  if (app.switching) return;
  const feedback = ensureFeedback();
  const urbanEditing = app.mode === 'urban' && app.engine && app.engine.mode === 'urban';
  const vLabels = {
    vHold: 'V 褰?路 淇濇寔鍚庢粦鍔?,
    vArmed: 'V 褰?路 宸?涓婁笅涓€妯″瀷 路 鍙?涓嬩笂涓€妯″瀷',
    vNext: 'V 褰?路 涓嬩竴妯″瀷',
    vPrev: 'V 褰?路 涓婁竴妯″瀷'
  };
  const vMode = result && Object.prototype.hasOwnProperty.call(vLabels, result.mode) ? result.mode : '';
  const explodeMode = app.mode === 'pavilion' && app.gestureExplode === true;
  const christmasMode = app.mode === 'christmas' && app.engine && app.engine.mode === 'christmas';
  const gestureSlide = result && !result.paused
    ? (result.mode === 'sceneNext' || result.mode === 'vNext' || result.mode === 'modelNext' ? 1
      : (result.mode === 'scenePrev' || result.mode === 'vPrev' || result.mode === 'modelPrev' ? -1 : 0))
    : 0;
  if (gestureSlide) {
    if (app.gestureMorphLatch !== gestureSlide) {
      app.gestureMorphLatch = gestureSlide;
      const slideGroup = modelGroup(app.model);
      if (christmasMode || (slideGroup.modelIds.length > 1 && app.mode !== 'terrain')) {
        cycleGroupModel(gestureSlide, 'gesture');
      }
    }
  } else {
    app.gestureMorphLatch = 0;
  }
  let resolved;
  if (christmasMode) {
    const r = result || {};
    let label = '鍦ｈ癁鏍?路 寰呭懡';
    if (r.pose === 'fist') {
      label = '鎻℃嫵 路 鏄熼洩鐖嗗彂';
      if (!r.paused && !app.xmasFistLatch) {
        app.xmasFistLatch = true;
        app.xmasBurstAt = performance.now();
        app.engine.christmasBurst();
      }
    } else {
      app.xmasFistLatch = false;
      if (r.mode === 'sceneNext' || r.mode === 'vNext' || r.mode === 'modelNext') label = '灞曞紑 / 婊戝悜 路 涓嬩竴鏍戝舰';
      else if (r.mode === 'scenePrev' || r.mode === 'vPrev' || r.mode === 'modelPrev') label = '鍚堟嫝 / 婊戝悜 路 涓婁竴鏍戝舰';
      else if (r.mode === 'scatter') label = '寮犳帉 路 瑙傚療锛堜笉鏀瑰彉鍑犱綍锛?;
      else if (r.mode === 'rotate') label = '鎵嬫帉绉诲姩 路 鏃嬭浆瑙傚療';
      else if (r.mode === 'zoom') label = '鍙屾墜闂磋窛 路 缂╂斁瑙傚療';
    }
    resolved = { label, zoomDirection: '' };
  } else if (vMode) {
    resolved = { label: vLabels[vMode], zoomDirection: '' };
  } else if (explodeMode) {
    let label = 'EXPLODE 路 绛夊緟鍙屾墜';
    if (result && result.holding) label = 'EXPLODE 路 鎵嬮儴鏆傚け 路 淇濇寔鍒嗚В';
    else if (result && result.mode === 'explodeTwo') label = 'EXPLODE 路 鍙屾墜鎷夊紑鍒嗚В / 鍚堟嫝閲嶇粍';
    resolved = { label, zoomDirection: '' };
  } else if (urbanEditing) {
    const r = result || {};
    const cmds = Array.isArray(r.commands) ? r.commands : [];
    let direction = app.gestureZoomDirection || '';
    let rotateDy = null;
    for (let i = 0; i < cmds.length; i += 1) {
      const cmd = cmds[i];
      if (!cmd) continue;
      if (cmd.action === 'zoom') {
        const delta = Number(cmd.payload && cmd.payload.delta) || 0;
        if (delta > 0) direction = 'in';
        else if (delta < 0) direction = 'out';
      }
      if (cmd.action === 'rotate') rotateDy = Number(cmd.payload && cmd.payload.dy) || 0;
    }
    let label = '鍩庡競缂栬緫 路 寰呭懡';
    if (r.mode === 'scatter') label = '寮犳帉 路 瑙ｆ瀯 / 娴佸姩绮掑瓙';
    else if (r.mode === 'gather') label = '鎻℃嫵 路 閲嶇粍 / 淇濈暀缂栬緫';
    else if (r.mode === 'zoom') label = direction === 'in' ? '鍙屾墜灞曞紑 路 鍩庡競鎵╁紶' : direction === 'out' ? '鍙屾墜鍚堟嫝 路 鏀剁缉瀵嗙粐' : '鍙屾墜 路 淇濇寔闂磋窛';
    else if (r.mode === 'rotate' && rotateDy != null) label = rotateDy < 0 ? '涓婃姮 路 寤虹瓚澧為珮' : '涓嬪帇 路 寤虹瓚闄嶄綆';
    else if (r.mode === 'sceneNext') label = '鍙屾墜灞曞紑 路 鍩庡競鎵╁紶 / 浜叉按杈圭晫鍙椾繚鎶?;
    else if (r.mode === 'scenePrev') label = '鍙屾墜鍚堟嫝 路 鏀剁缉瀵嗙粐 / 浜叉按杈圭晫鍙椾繚鎶?;
    else if (r.pose === 'open') label = '寮犳帉 路 瑙ｆ瀯淇濇寔';
    else if (r.pose === 'fist') label = '鎻℃嫵 路 閲嶇粍淇濇寔';
    else if (r.pose === 'transition') label = '鎵嬪娍绋冲畾涓€?;
    resolved = { label, zoomDirection: direction };
  } else {
    resolved = resolveGestureAction(result, app.gestureZoomDirection, app.scene, app.engine?.hasRegion);
  }
  app.gestureZoomDirection = !christmasMode && !vMode && !urbanEditing && result && result.mode === 'zoom'
    ? resolved.zoomDirection
    : (urbanEditing && !vMode ? resolved.zoomDirection : '');
  const lost = !result?.paused && (!Array.isArray(hands) || hands.length === 0) && !(result && result.holding);
  let label = result && result.paused ? (app.gestureSceneLabel || '杩囨浮涓?) : resolved.label;
  if (lost) label = english() ? 'No hands detected' : '鏈娴嬪埌鎵嬮儴';
  if (app.gestureUiLabel !== label) {
    app.gestureUiLabel = label;
    const action = $('gesture-action');
    if (action) {
      action.textContent = label;
      action.setAttribute('data-action', label);
    }
    feedback.setAction(label);
  }
  if (urbanEditing) renderUrbanHud();
  if (christmasMode) renderChristmasHud();
  updateGestureDiag();
}

/* The controller can publish a state at recognition cadence (up to ~30 Hz).
   Coalesce the DOM-heavy render into the next shared animation frame. The
   latest controller snapshot is authoritative, so no intermediate frame is
   lost or queued twice. */
function queueGestureUi() {
  if (app.gestureUiRaf || app.disposed) return;
  app.gestureUiRaf = requestAnimationFrame(() => {
    app.gestureUiRaf = 0;
    if (app.disposed || !app.gesture) return;
    renderGestureUi(app.gesture.getState());
    updateGestureDiag();
  });
}

function cancelGestureUiFrame() {
  if (!app.gestureUiRaf) return;
  cancelAnimationFrame(app.gestureUiRaf);
  app.gestureUiRaf = 0;
}

let gestureModulePromise = null;

function loadGestureModule() {
  if (!gestureModulePromise) {
    gestureModulePromise = import('./gesture-controller.js?v=8819').catch((err) => {
      gestureModulePromise = null;
      throw err;
    });
  }
  return gestureModulePromise;
}

/* V8.3.8 鈥?the camera / MediaPipe module is loaded only on the first gesture
   request, never on page boot. A pending load is cancelled by incrementing the
   token in disposeGesture(), so a pagehide during loading cannot attach a
   camera controller afterwards. */
function ensureGesture() {
  if (app.gesture) return Promise.resolve(app.gesture);
  if (app.gestureLoading) return app.gestureLoading;
  const token = app.gestureToken;
  const loading = (async () => {
    try {
      ensureFeedback();
      const { GestureController } = await loadGestureModule();
      if (app.gestureToken !== token) return null;
      if (app.gesture) return app.gesture;
      const controller = new GestureController({
        getEngine: () => app.engine,
        video: $('gesture-video'),
        onLandmarks: (hands, meta) => handleGestureLandmarks(hands, meta),
        onHands: (hands, result) => handleGestureHands(hands, result),
        onState: () => queueGestureUi()
      });
      controller.setExplodeMode(!!app.gestureExplode);
      app.gesture = controller;
      return controller;
    } catch (err) {
      if (app.gestureToken !== token) return null;
      renderGestureUi({
        ...gestureIdleInfo(),
        state: 'error',
        stage: 'error',
        stageIndex: 7,
        stageLabel: '鎵嬪娍涓嶅彲鐢?,
        message: 'MODULE_LOAD_FAILED'
      });
      if (window.console && console.error) console.error('[particle-lab] gesture', err);
      return null;
    }
  })().finally(() => {
    if (app.gestureLoading === loading) app.gestureLoading = null;
  });
  app.gestureLoading = loading;
  return loading;
}

function disableGesture() {
  app.gestureResumePending = false;
  if (app.gesture) app.gesture.disable();
  cancelGestureUiFrame();
  app.gestureVisualExpired = false;
  app.gestureZoomDirection = '';
  app.gesturePausedByScene = false;
  app.gestureSceneLabel = '';
  app.voicePausedGesture = false;
  if (app.feedback) app.feedback.clear();
  renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
  updateGestureDiag(true);
}

function disposeGesture() {
  app.gestureToken += 1;
  if (app.gesture) app.gesture.dispose();
  app.gesture = null;
  cancelGestureUiFrame();
  if (app.feedback) app.feedback.destroy();
  app.feedback = null;
  app.gestureVisualExpired = false;
  app.gestureZoomDirection = '';
  app.gesturePausedByScene = false;
  app.gestureSceneLabel = '';
  app.voicePausedGesture = false;
  renderGestureUi(gestureIdleInfo());
  updateGestureDiag(true);
}

/* ------------------------------------------------------------- voice (V8.3.3) */

function voiceErrorMessage(code, mode) {
  switch (String(code || '')) {
    case 'not-allowed':
      return '楹﹀厠椋庢湭鎺堟潈 路 鍙户缁娇鐢ㄦ寜閽?/ 鎵嬪娍';
    case 'service-not-allowed':
      return mode === 'local'
        ? '璁惧绔腑鏂囪闊冲寘鏈氨缁垨鏈巿鏉?路 鍙噸璇曞湪绾挎ā寮?
        : '娴忚鍣ㄥ湪绾胯闊虫湇鍔′笉鍙敤鎴栨湭鎺堟潈';
    case 'language-not-supported':
      return '褰撳墠娴忚鍣ㄤ笉鏀寔涓枃璇煶璇嗗埆';
    case 'network':
      return '鍦ㄧ嚎璇煶璇嗗埆缃戠粶涓嶅彲鐢?路 鍙户缁娇鐢ㄦ寜閽?/ 鎵嬪娍';
    case 'no-speech':
      return '鏈娴嬪埌璇煶 路 楹﹀厠椋庡凡鍏抽棴';
    case 'audio-capture':
      return '鏈娴嬪埌鍙敤楹﹀厠椋?;
    case 'aborted':
      return '宸插仠姝㈣闊?路 涓嶄繚瀛樺綍闊?;
    case 'local-unsupported':
      return '褰撳墠娴忚鍣ㄦ湭鑳藉惎鐢ㄨ澶囩璇嗗埆';
    case 'start-failed':
      return '璇煶鍚姩澶辫触 路 楹﹀厠椋庡彲鑳借鍗犵敤';
    case 'unavailable':
      return '褰撳墠娴忚鍣ㄤ笉鏀寔璇煶璇嗗埆 路 鎸夐挳 / 鎵嬪娍浠嶅彲鐢?;
    default:
      return '璇煶璇嗗埆涓嶅彲鐢?路 鍙户缁娇鐢ㄦ寜閽?/ 鎵嬪娍';
  }
}

function renderVoiceUi() {
  const btn = $('voice-btn');
  const status = $('voice-status');
  const panel = $('voice-consent');
  const ui = app.voiceUi;
  const ctrl = app.voice;
  const state = ctrl ? ctrl.state : null;
  const srCtor = typeof window !== 'undefined'
    ? (window.SpeechRecognition || window.webkitSpeechRecognition)
    : null;
  const busyPhase = ui.phase === 'probing' || ui.phase === 'installing' || ui.phase === 'consent';
  if (btn) {
    const supported = ctrl ? ctrl.supported : !!srCtor;
    btn.disabled = !supported || busyPhase || !app.engine;
    btn.setAttribute('aria-pressed', state && state.active ? 'true' : 'false');
    btn.textContent = state && state.active
      ? '鍋滄璇煶'
      : state && state.starting
        ? '鍙栨秷璇锋眰鈥?
      : ui.phase === 'installing'
        ? '涓嬭浇璇煶鍖呪€?
        : ui.phase === 'probing'
          ? '妫€鏌ヤ腑鈥?
          : '鍚敤璇煶';
  }
  if (standaloneLab && panel?.hidden && ui.phase === 'consent') {
    if (app.focused) setLabFocus(false);
    if (document.documentElement.dataset.dock !== 'open') setDockOpen(true);
    panel.hidden = false;
    panel.scrollIntoView({ block: 'nearest' });
  } else if (panel) panel.hidden = ui.phase !== 'consent';
  if (english() && btn && status) {
    btn.textContent = state?.active ? 'Stop listening' : state?.starting ? 'Cancel' : 'Enable voice';
    status.textContent = !srCtor ? 'Speech recognition unavailable' : state?.active ? 'Listening for one Chinese command'
      : state?.starting ? 'Requesting microphone access鈥? : ui.phase === 'probing' ? 'Checking local recognition鈥?
      : ui.phase === 'installing' ? 'Downloading speech pack鈥? : state?.error ? 'Speech unavailable 路 ' + state.error
      : 'Microphone off 路 One command per request';
    return;
  }
  if (status) {
    if (!ctrl) {
      status.textContent = srCtor
        ? '楹﹀厠椋庡叧闂?路 璇煶榛樿涓嶅惎鐢紝涓诲姩寮€鍚悗浠呰瘑鍒崟鍙?
        : '褰撳墠娴忚鍣ㄤ笉鏀寔璇煶 路 榧犳爣 / 鎸夐挳 / 鎵嬪娍浠嶅彲鐢?;
    } else if (ui.phase === 'probing') {
      status.textContent = '姝ｅ湪妫€鏌ヨ澶囩涓枃璇煶鍖呪€?;
    } else if (ui.phase === 'installing') {
      status.textContent = '姝ｅ湪涓嬭浇娴忚鍣ㄤ腑鏂囪闊冲寘鈥?;
    } else if (ui.phase === 'consent') {
      status.textContent = ui.consent === 'local'
        ? '绛夊緟纭涓嬭浇璁惧绔闊冲寘鈥?
        : '绛夊緟纭鍦ㄧ嚎璇煶璇嗗埆鈥?;
    } else if (!state.supported) {
      status.textContent = '褰撳墠娴忚鍣ㄤ笉鏀寔璇煶 路 榧犳爣 / 鎸夐挳 / 鎵嬪娍浠嶅彲鐢?;
    } else if (state.starting) {
      status.textContent = '姝ｅ湪璇锋眰楹﹀厠椋庢潈闄愨€?;
    } else if (state.active) {
      const mode = state.mode === 'local' ? '璁惧绔瘑鍒腑' : '鍦ㄧ嚎璇嗗埆涓?;
      status.textContent = mode + (app.voicePreview ? ' 路 ' + app.voicePreview : ' 路 璇疯鎸囦护');
    } else if (ui.message) {
      status.textContent = ui.message;
    } else if (state.error) {
      status.textContent = voiceErrorMessage(state.error, state.mode);
    } else {
      status.textContent = '楹﹀厠椋庡叧闂?路 涓诲姩鍚敤鍚庝粎璇嗗埆鍗曞彞锛屼笉鍚庡彴鐩戝惉銆佷笉淇濆瓨褰曢煶';
    }
  }
}

function showVoiceConsent(kind, localStatus) {
  const ui = app.voiceUi;
  ui.phase = 'consent';
  ui.consent = kind;
  ui.message = '';
  const title = $('voice-consent-title');
  const text = $('voice-consent-text');
  const ok = $('voice-consent-ok');
  if (english()) {
    const local = kind === 'local';
    title.textContent = local ? 'Enable Chinese speech on this device?' : 'Allow online recognition once?';
    text.textContent = local ? 'Your browser will download the Chinese speech pack and request microphone access. Audio stays on your device.'
      : 'Your browser may send audio to its speech service. The site saves no audio or transcripts.';
    ok.textContent = local ? 'Download and enable' : 'Allow once';
    return;
  }
  if (kind === 'local') {
    const downloading = localStatus === 'downloading';
    if (title) title.textContent = downloading ? '绛夊緟璁惧绔腑鏂囪闊冲寘' : '鍚敤璁惧绔腑鏂囪瘑鍒?;
    if (text) {
      text.textContent = downloading
        ? '娴忚鍣ㄥ凡寮€濮嬩笅杞戒腑鏂囪闊冲寘銆傜户缁皢绛夊緟涓嬭浇瀹屾垚骞惰姹傞害鍏嬮鏉冮檺锛涜瘑鍒湪璁惧绔畬鎴愶紝鏈珯涓嶄笂浼犮€佷笉褰曞埗銆佷笉淇濆瓨闊抽銆?
        : '娴忚鍣ㄦ敮鎸佽澶囩涓枃璇嗗埆锛屼絾涓枃璇煶鍖呭皻鏈氨缁€傜户缁皢鐢辨祻瑙堝櫒涓嬭浇璇ヨ闊冲寘锛堝ぇ灏忕敱娴忚鍣ㄥ喅瀹氾紝鍙兘闇€瑕佺綉缁滐級骞惰姹傞害鍏嬮鏉冮檺銆傝瘑鍒湪璁惧绔畬鎴愶紝鏈珯涓嶄笂浼犮€佷笉褰曞埗銆佷笉淇濆瓨闊抽銆?;
    }
    if (ok) ok.textContent = downloading ? '绛夊緟骞跺惎鐢ㄦ湰鍦拌瘑鍒? : '涓嬭浇骞跺惎鐢ㄦ湰鍦拌瘑鍒?;
  } else {
    if (title) title.textContent = '鍏佽娴忚鍣ㄥ湪绾胯闊宠瘑鍒紵';
    if (text) {
      const unknown = localStatus === 'unknown';
      text.textContent = (unknown
        ? '鏈兘纭褰撳墠娴忚鍣ㄦ槸鍚︽湁鍙敤鐨勮澶囩涓枃璇煶鍖呫€?
        : '褰撳墠娴忚鍣ㄦ病鏈夊彲鐢ㄧ殑璁惧绔腑鏂囪闊冲寘銆?)
        + '缁х画灏嗚皟鐢ㄦ祻瑙堝櫒 Web Speech API 鐨勫湪绾胯瘑鍒湇鍔★紝闊抽鍙兘鍙戦€佽嚦娴忚鍣ㄦ湇鍔℃彁渚涙柟鐨勬湇鍔″櫒锛堝 Google 鎴?Microsoft锛夎繘琛岃瘑鍒€傛湰绔欎笉褰曞埗銆佷笉淇濆瓨闊抽锛岄害鍏嬮浠呭湪鏈璇磋瘽鏈熼棿寮€鍚€?;
    }
    if (ok) ok.textContent = '鍏佽鍦ㄧ嚎璇嗗埆';
  }
}

let voiceModulePromise = null;

function loadVoiceModule() {
  if (!voiceModulePromise) {
    voiceModulePromise = import('./voice-controller.js?v=8819').catch((err) => {
      voiceModulePromise = null;
      throw err;
    });
  }
  return voiceModulePromise;
}

/* V8.3.8 鈥?speech recognition code is loaded on the first voice request. */
function ensureVoice() {
  if (app.voice) return Promise.resolve(app.voice);
  if (app.voiceLoading) return app.voiceLoading;
  const token = app.voiceToken;
  const loading = (async () => {
    try {
      const mod = await loadVoiceModule();
      if (app.voiceToken !== token) return null;
      if (app.voice) return app.voice;
      app.voiceCommand = mod.parseVoiceCommand || null;
      app.voice = new mod.VoiceController({
        onState: (state, detail) => {
          if (detail && (detail.ended || detail.stopped)) {
            app.voicePreview = '';
            resumeGestureAfterVoice();
          }
          renderVoiceUi();
        },
        onInterim: (text) => {
          app.voicePreview = String(text || '').slice(0, 32);
          const bar = $('command-input');
          if (bar && !app.spatialPending) bar.value = app.voicePreview;
          renderVoiceUi();
        },
        onFinal: (text) => handleVoiceTranscript(text),
        onError: (code) => {
          app.voicePreview = '';
          app.voiceUi.message = voiceErrorMessage(code, app.voice ? app.voice.mode : '');
          resumeGestureAfterVoice();
          renderVoiceUi();
        }
      });
      return app.voice;
    } catch (err) {
      if (app.voiceToken !== token) return null;
      app.voiceUi.message = '璇煶妯″潡鍔犺浇澶辫触 路 鍙噸璇曟垨浣跨敤鎸夐挳 / 鎵嬪娍';
      renderVoiceUi();
      if (window.console && console.error) console.error('[particle-lab] voice', err);
      return null;
    }
  })().finally(() => {
    if (app.voiceLoading === loading) app.voiceLoading = null;
  });
  app.voiceLoading = loading;
  return loading;
}

function resumeGestureAfterVoice() {
  if (!app.voicePausedGesture) return;
  app.voicePausedGesture = false;
  if (app.gesturePausedByScene) return;
  if (app.gesture && app.gesture.active && typeof app.gesture.resume === 'function') {
    app.gesture.resume();
    renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
  }
}

async function beginVoiceListening(local) {
  const ctrl = await ensureVoice();
  if (!ctrl || app.voice !== ctrl || document.hidden) return;
  app.voiceUi.phase = 'idle';
  app.voiceUi.consent = '';
  app.voiceUi.message = '';
  app.voicePreview = '';
  if (app.gesture && app.gesture.active && !app.gesturePausedByScene &&
      typeof app.gesture.pause === 'function') {
    if (app.gesture.pause()) {
      app.voicePausedGesture = true;
      renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
    }
  }
  const ok = ctrl.start({ local: !!local });
  if (!ok) {
    resumeGestureAfterVoice();
    app.voiceUi.message = voiceErrorMessage(ctrl.state.error || 'start-failed', ctrl.mode);
  }
  renderVoiceUi();
}

async function onVoiceButton() {
  if (app.switching) return;
  if (app.voiceUi.phase === 'probing' || app.voiceUi.phase === 'installing') return;
  if (!app.voice && app.voiceLoading) return;
  const ctrl = await ensureVoice();
  if (!ctrl || document.hidden) return;
  if (!ctrl.supported) {
    app.voiceUi.message = voiceErrorMessage('unavailable', '');
    renderVoiceUi();
    return;
  }
  if (ctrl.active || ctrl.state.starting) {
    app.voiceUi.message = '宸插仠姝㈣闊?路 涓嶄繚瀛樺綍闊?;
    ctrl.stop();
    return;
  }
  if (app.voiceUi.phase === 'probing' || app.voiceUi.phase === 'installing') return;
  app.voiceUi.message = '';
  app.voiceUi.consent = '';
  app.voicePreview = '';
  app.voiceUi.phase = 'probing';
  renderVoiceUi();
  const status = await ctrl.probeLocal();
  if (app.voice !== ctrl || document.hidden) return;
  app.voiceUi.phase = 'idle';
  if (status === 'available') {
    await beginVoiceListening(true);
    return;
  }
  showVoiceConsent(status === 'downloadable' || status === 'downloading' ? 'local' : 'online', status);
  renderVoiceUi();
}

function cancelVoiceConsent() {
  const wasConsent = app.voiceUi.phase === 'consent';
  app.voiceUi.phase = 'idle';
  app.voiceUi.consent = '';
  if (wasConsent) app.voiceUi.message = '宸插彇娑?路 楹﹀厠椋庡叧闂?;
  renderVoiceUi();
}

async function confirmVoiceConsent() {
  const ctrl = await ensureVoice();
  if (!ctrl) return;
  const kind = app.voiceUi.consent;
  if (app.voiceUi.phase !== 'consent' || !kind) return;
  app.voiceUi.consent = '';
  const panel = $('voice-consent');
  if (panel) panel.hidden = true;
  if (kind === 'local') {
    app.voiceUi.phase = 'installing';
    app.voiceUi.message = '';
    renderVoiceUi();
    const ok = await ctrl.installLocal();
    if (app.voice !== ctrl || document.hidden) return;
    if (!ok) {
      app.voiceUi.phase = 'idle';
      app.voiceUi.message = '璇煶鍖呬笅杞芥湭瀹屾垚 路 鍙噸璇曟垨缁х画浣跨敤鎸夐挳 / 鎵嬪娍';
      renderVoiceUi();
      return;
    }
    app.voiceUi.phase = 'probing';
    renderVoiceUi();
    const status = await ctrl.probeLocal();
    if (app.voice !== ctrl || document.hidden) return;
    app.voiceUi.phase = 'idle';
    if (status !== 'available') {
      app.voiceUi.message = '鏈湴璇煶鍖呭皻鏈氨缁?路 鍙啀娆″惎鐢ㄦ垨浣跨敤鎸夐挳 / 鎵嬪娍';
      renderVoiceUi();
      return;
    }
    await beginVoiceListening(true);
    return;
  }
  await beginVoiceListening(false);
}

function disposeVoice() {
  app.voiceToken += 1;
  if (app.voice) app.voice.dispose();
  app.voice = null;
  app.voicePreview = '';
  app.voicePausedGesture = false;
  app.voiceUi = { phase: 'idle', consent: '', message: '' };
  const panel = $('voice-consent');
  if (panel) panel.hidden = true;
  renderVoiceUi();
}

function voiceNextCity() {
  const api = window.HJ_CITY;
  const list = api && typeof api.list === 'function'
    ? api.list()
    : (window.HJ_WEATHER && Array.isArray(window.HJ_WEATHER.CITIES) ? window.HJ_WEATHER.CITIES : []);
  if (!list.length) return null;
  const cur = app.city || currentCity();
  const curId = cur && cur.id ? String(cur.id).toLowerCase() : '';
  const idx = list.findIndex((c) => c && String(c.id).toLowerCase() === curId);
  const next = list[(idx + 1) % list.length];
  if (!next) return null;
  if (api && typeof api.select === 'function') api.select(next, 'voice');
  else if (window.HJ_WEATHER && typeof window.HJ_WEATHER.saveCity === 'function') {
    window.HJ_WEATHER.saveCity(next);
    window.dispatchEvent(new CustomEvent('hj:citychange', { detail: { city: next, reason: 'voice' } }));
  }
  return next;
}

function voiceBlocked() {
  const st = app.engine && app.engine.sceneState ? app.engine.sceneState : null;
  if (app.introPlaying) return '鍔ㄧ敾鎾斁涓紝宸插拷鐣?;
  if (app.switching) return '椤甸潰鍒囨崲涓紝宸插拷鐣?;
  if (st && st.transitioning) return '鍦烘櫙杩囨浮涓紝宸插拷鐣?;
  return '';
}

/* V1.2 鈥?decomposition controls and the local command bar. The bar is always
   available for text, while the part row appears only for pipelines that
   expose named parts (PAVILION / URBAN / TERRAIN / EARTH / REGION). */
function commandDefaultText() {
  return english()
    ? 'Text backup ready 路 Spoken commands wait for confirmation'
    : '鏂囧瓧鍛戒护澶囩敤涓?路 璇煶璇嗗埆缁撴灉鏄剧ず浜庢锛岀‘璁ゅ悗鎵嶆墽琛?;
}

function setCommandStatus(message, state) {
  const node = $('command-status');
  if (!node) return;
  node.textContent = message;
  if (state) node.setAttribute('data-state', state);
  else node.removeAttribute('data-state');
}

function syncCommandButtons() {
  const pending = !!app.spatialPending;
  const run = $('command-run');
  const confirm = $('command-confirm');
  const cancel = $('command-cancel');
  if (run) run.hidden = pending;
  if (confirm) confirm.hidden = !pending;
  if (cancel) cancel.hidden = !pending;
}

function clearSpatialPending(message) {
  if (!app.spatialPending) return;
  app.spatialPending = null;
  syncCommandButtons();
  if (message) setCommandStatus(message);
}

function renderDecomposeUi(info) {
  const dock = $('spatial-dock');
  if (!dock) return;
  const engine = app.engine;
  if (!engine || typeof engine.decomposeInfo !== 'function') {
    dock.hidden = true;
    return;
  }
  const d = info && Object.prototype.hasOwnProperty.call(info, 'profile') ? info : engine.decomposeInfo();
  if (!d) {
    dock.hidden = true;
    return;
  }
  const previous = app.spatialInfo;
  app.spatialInfo = d;
  dock.hidden = false;
  const controls = $('part-controls');
  const hasParts = d.profile !== 'none' && d.limit > 0 && Array.isArray(d.labels) && d.labels.length > 0;
  if (controls) controls.hidden = !hasParts;
  if (previous && previous.profile !== d.profile) {
    if (app.spatialPending) clearSpatialPending();
    setCommandStatus(commandDefaultText());
  }
  if (!hasParts) return;

  const pct = Math.round(Math.max(0, Math.min(1, Number(d.amount) || 0)) * 100);
  const range = $('decomp-range');
  const value = $('decomp-value');
  const state = $('decomp-state');
  if (range && document.activeElement !== range) range.value = String(pct);
  if (value) value.textContent = pct + '%';
  if (state) {
    if (d.focus >= 0 && d.labels[d.focus]) {
      state.textContent = d.labels[d.focus] + ' 路 ' + (d.isolate ? '鐙樉' : '楂樹寒') + ' 路 ' + pct + '%';
    } else {
      state.textContent = (pct > 1 ? '宸插垎瑙? : '瀹屾暣瑁呴厤') + ' 路 ' + pct + '%';
    }
  }
  const parts = $('decomp-parts');
  if (parts) {
    const sig = d.profile + '|' + d.labels.join('|');
    if (parts.dataset.sig !== sig) {
      parts.dataset.sig = sig;
      parts.textContent = '';
      for (let i = 0; i < d.labels.length; i += 1) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pl-part-btn';
        btn.dataset.part = String(i);
        btn.textContent = d.labels[i];
        btn.setAttribute('aria-pressed', 'false');
        parts.appendChild(btn);
      }
    }
    const buttons = parts.querySelectorAll('.pl-part-btn');
    for (let i = 0; i < buttons.length; i += 1) {
      const on = Number(buttons[i].dataset.part) === d.focus;
      buttons[i].classList.toggle('is-active', on);
      buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  const isolate = $('decomp-isolate');
  if (isolate) {
    isolate.checked = !!d.isolate;
    isolate.disabled = d.focus < 0;
  }
}

function dispatchSpatialCommand(command) {
  const engine = app.engine;
  if (!engine) return { ok: false, message: '绮掑瓙鍦哄皻鏈氨缁? };
  const action = command && command.action;
  if (action === 'error') return { ok: false, message: (command && command.message) || '鏃犳硶璇嗗埆璇ュ懡浠? };
  let ok = false;
  if (action === 'explode') {
    const amount = Number.isFinite(Number(command.amount)) ? Math.max(0, Math.min(1, Number(command.amount))) : 1;
    ok = engine.setDecompose({ amount });
  }
  else if (action === 'assemble') ok = engine.setDecompose({ amount: 0, focus: -1, isolate: false });
  else if (action === 'focus') ok = engine.setDecompose({ focus: command.part, isolate: false });
  else if (action === 'isolate') ok = engine.setDecompose({ focus: command.part, isolate: true });
  else if (action === 'isolateOff') ok = engine.setDecompose({ isolate: false });
  else if (action === 'clear') ok = engine.clearDecomposeSelection();
  else if (action === 'reset') ok = engine.interact('resetDecompose');
  if (ok) renderDecomposeUi();
  return { ok, message: ok ? command.message : '褰撳墠妯″瀷涓嶆敮鎸佽鏋勪欢鍒嗚В鎿嶄綔' };
}

function executeSpatialCommand(command) {
  clearSpatialPending();
  const result = dispatchSpatialCommand(command);
  setCommandStatus(result.message, result.ok ? '' : 'error');
  return result;
}

function setSpatialPending(raw, command) {
  app.spatialPending = { raw, command };
  const input = $('command-input');
  if (input) input.value = raw;
  syncCommandButtons();
  setCommandStatus('璇煶璇嗗埆锛? + raw + ' 路 ' + command.message + ' 路 璇风‘璁ゆ垨鍙栨秷', 'pending');
}

function confirmSpatialPending() {
  const pending = app.spatialPending;
  if (!pending) return false;
  const result = executeSpatialCommand(pending.command);
  app.voiceUi.message = (result.ok ? '纭锛? : '鏈墽琛岋細') + pending.command.message;
  renderVoiceUi();
  return result.ok;
}

function cancelSpatialPending() {
  const pending = app.spatialPending;
  if (!pending) return false;
  clearSpatialPending('宸插彇娑?路 鏈墽琛?);
  const input = $('command-input');
  if (input) input.value = '';
  app.voiceUi.message = '宸插彇娑?路 璇煶鍛戒护鏈墽琛?;
  renderVoiceUi();
  return true;
}

function runCommandText(text) {
  const raw = String(text == null ? '' : text).trim();
  const input = $('command-input');
  if (input) input.value = raw;
  if (!raw) {
    setCommandStatus('璇疯緭鍏ユ瀯浠跺悕绉版垨鍒嗚В鍛戒护', 'error');
    return false;
  }
  if (app.spatialPending) clearSpatialPending();
  syncCommandButtons();
  const info = app.engine && typeof app.engine.decomposeInfo === 'function' ? app.engine.decomposeInfo() : null;
  const spatial = parseSpatialVoiceCommand(raw, info);
  if (spatial) return executeSpatialCommand(spatial).ok;
  const command = (app.voiceCommand ? app.voiceCommand(raw) : null) || localVoice(raw);
  if (command) {
    const result = dispatchVoiceCommand(command);
    setCommandStatus((result.ok ? '鍛戒护锛? : '鏈墽琛岋細') + raw + ' 路 ' + result.message, result.ok ? '' : 'error');
    return result.ok;
  }
  setCommandStatus('鏈瘑鍒鍛戒护 路 绀轰緥锛氬垎瑙ｆā鍨?/ 鐙樉妗嗘灦 / 鍙栨秷鐙樉 / 閲嶇粍妯″瀷', 'error');
  return false;
}

function dispatchVoiceCommand(command) {
  const id = command.id;
  if (id === 'stopVoice') {
    app.voiceUi.message = '璇嗗埆锛氬仠姝㈣闊?路 宸插仠姝?;
    if (app.voice) app.voice.stop();
    return { ok: true, message: '宸插仠姝? };
  }
  if (!app.engine) return { ok: false, message: '绮掑瓙鍦哄皻鏈氨缁? };
  const now = window.performance && typeof window.performance.now === 'function'
    ? window.performance.now()
    : Date.now();
  if (now - app.voiceActionAt < 450) return { ok: false, message: '鎸囦护杩囧揩锛屽凡蹇界暐' };
  app.voiceActionAt = now;

  if (id === 'replayIntro') {
    if (app.introPlaying) return { ok: false, message: '鍔ㄧ敾鎾斁涓? };
    if (reduceMotion) return { ok: false, message: '鍑忓皯鍔ㄦ晥宸插紑鍚紝涓嶉噸鎾? };
    const ok = playIntro(true);
    return { ok, message: ok ? '閲嶆挱寮€鍦? : '褰撳墠鏃犳硶閲嶆挱' };
  }
  if (id === 'viewWeather') {
    loadLive(true);
    return { ok: true, message: '姝ｅ湪鍚屾瀹炴椂澶╂皵' };
  }
  if (id === 'switchCity') {
    const next = voiceNextCity();
    if (!next) return { ok: false, message: '娌℃湁鍙垏鎹㈢殑鍩庡競' };
    return { ok: true, message: '宸插垏鎹㈣嚦 ' + cityLabel(next) };
  }

  if (id === 'viewRegion') {
    const ok = setScene('REGION');
    return { ok, message: ok ? '杩涘叆鍖哄煙' : '褰撳墠鍩庡競娌℃湁鍖哄煙鐮旂┒鏁版嵁' };
  }
  const sceneCommand = id === 'returnEarth' || id === 'viewTerrain';
  if (sceneCommand && app.mode !== 'terrain') {
    return { ok: false, message: '澶ф皵鍦烘ā寮忎笉鏀寔鍦烘櫙鍒囨崲' };
  }
  const blocked = voiceBlocked();
  if (blocked) return { ok: false, message: blocked };

  if (id === 'returnEarth' || id === 'viewTerrain') {
    const ok = setScene(id === 'returnEarth' ? 'EARTH' : 'TERRAIN');
    return { ok, message: ok ? (id === 'returnEarth' ? '宸茶繑鍥炲湴鐞? : '宸茶繘鍏ュ湴褰?) : '褰撳墠鏃犳硶鍒囨崲鍦烘櫙' };
  }
  if (id === 'zoomIn' || id === 'zoomOut') {
    const ok = app.engine.command('zoom', { delta: id === 'zoomIn' ? 1 : -1 });
    return { ok, message: ok ? (id === 'zoomIn' ? '宸叉斁澶? : '宸茬缉灏?) : '褰撳墠鏃犳硶缂╂斁' };
  }
  if (id === 'rotateLeft' || id === 'rotateRight') {
    const ok = app.engine.command('rotate', { dx: id === 'rotateLeft' ? 0.35 : -0.35, dy: 0 });
    return { ok, message: ok ? (id === 'rotateLeft' ? '宸插悜宸︽棆杞? : '宸插悜鍙虫棆杞?) : '褰撳墠鏃犳硶鏃嬭浆' };
  }
  if (id === 'scatter' || id === 'gather') {
    const ok = id === 'scatter'
      ? app.engine.command('scatter', { amount: 1 })
      : app.engine.command('gather');
    return { ok, message: ok ? (id === 'scatter' ? '宸茶В鏋勭矑瀛? : '宸查噸鑱氱矑瀛?) : '褰撳墠鏃犳硶鎿嶄綔绮掑瓙' };
  }
  return { ok: false, message: '鏆備笉鏀寔璇ユ寚浠? };
}

function handleVoiceTranscript(text) {
  app.voicePreview = '';
  const spoken = String(text || '').slice(0, 24);
  const info = app.engine && typeof app.engine.decomposeInfo === 'function' ? app.engine.decomposeInfo() : null;
  const spatial = parseSpatialVoiceCommand(text, info);
  if (spatial) {
    if (spatial.action === 'error') {
      clearSpatialPending();
      const failed = executeSpatialCommand(spatial);
      app.voiceUi.message = '璇嗗埆锛? + spoken + ' 路 ' + failed.message;
      renderVoiceUi();
      return false;
    }
    setSpatialPending(String(text || '').trim(), spatial);
    app.voiceUi.message = '璇嗗埆锛? + spoken + ' 路 ' + spatial.message + ' 路 绛夊緟纭';
    renderVoiceUi();
    return true;
  }
  clearSpatialPending();
  const command = (app.voiceCommand ? app.voiceCommand(text) : null) || localVoice(text);
  if (!command) {
    app.voiceUi.message = '璇嗗埆锛? + spoken + ' 路 鏆備笉鏀寔锛屾湭鎵ц';
    setCommandStatus('璇煶璇嗗埆锛? + spoken + ' 路 鏆備笉鏀寔锛屾湭鎵ц', 'error');
    renderVoiceUi();
    return false;
  }
  const result = dispatchVoiceCommand(command);
  app.voiceUi.message = '璇嗗埆锛? + spoken + ' 路 ' + result.message;
  setCommandStatus('璇煶璇嗗埆锛? + spoken + ' 路 ' + result.message, result.ok ? '' : 'error');
  renderVoiceUi();
  return result.ok;
}

function createApi() {
  const get = () => app.engine;
  return {
    version: '8.4.1',
    /* live getters: switching model or city swaps / mutates app state, so the
       API must never pin a disposed engine or a stale city snapshot. */
    get mode() { return app.mode; },
    get model() { return app.model; },
    get city() { return app.city; },
    get engine() { return app.engine; },
    setWeather: (env) => get() && get().setWeather(env),
    setPreset: (key) => setPreset(key, true),
    setMode: (mode) => switchModel(mode, false),
    setModel: (model) => switchModel(model, false),
    nextModel: () => switchModel(nextTopModelId(app.model, 1), false),
    prevModel: () => switchModel(nextTopModelId(app.model, -1), false),
    setCity: (city) => {
      if (!city) return false;
      if (typeof city === 'string' && window.HJ_CITY && typeof window.HJ_CITY.select === 'function') {
        window.HJ_CITY.select(city, 'user');
        return true;
      }
      app.city = city;
      if (get() && typeof get().setCity === 'function') get().setCity(city);
      setText('forecast-place', cityLabel(city));
      app.forecastDay = -1;
      loadLive(true);
      return true;
    },
    interact: (action, payload) => get() ? get().interact(action, payload) : false,
    command: (name, payload) => get() && typeof get().command === 'function' ? get().command(name, payload) : false,
    urban: () => (get() && typeof get().urbanSnapshot === 'function' ? get().urbanSnapshot() : null),
    urbanEdit: (patch) => (get() && typeof get().setUrbanEdit === 'function' ? get().setUrbanEdit(patch) : false),
    urbanReset: () => (get() && typeof get().resetUrbanEdit === 'function' ? get().resetUrbanEdit() : false),
    christmas: () => (get() && typeof get().christmasSnapshot === 'function' ? get().christmasSnapshot() : null),
    setChristmasTree: (value) => (get() && typeof get().setTreeMode === 'function' ? get().setTreeMode(value) : false),
  christmasBurst: (x, y) => (get() && typeof get().christmasBurst === 'function' ? get().christmasBurst(x, y) : false),
  christmasAuto: (on) => (get() && typeof get().setChristmasAuto === 'function' ? get().setChristmasAuto(on) : false),
  christmasMusic: () => ({
    on: xmasBgm.on,
    context: xmasBgm.ctx ? xmasBgm.ctx.state : 'idle',
    source: !!xmasBgm.source,
    gain: xmasBgm.master ? Number(xmasBgm.master.gain.value.toFixed(4)) : 0,
    bufferSec: xmasBgm.buffer ? Number(xmasBgm.buffer.duration.toFixed(2)) : 0,
    error: xmasBgm.error
  }),
  enterTerrain: () => setScene('TERRAIN'),
    returnEarth: () => setScene('EARTH'),
    toggleScene: () => get()?.command('toggleScene'),
    /* Reserved voice bridge: transcript-level commands only, no microphone. */
    voice: (name, payload) => get() && typeof get().command === 'function' ? get().command('voice', { command: name, payload }) : false,
    voiceCommand: (text) => handleVoiceTranscript(text),
    voiceState: () => (app.voice ? app.voice.state : null),
    voiceEnable: () => onVoiceButton(),
    voiceDisable: () => { if (app.voice) app.voice.stop(); },
    voiceDispose: () => disposeVoice(),
    /* V1.2 鈥?display-only decomposition surface, safe for voice, gesture and
       future spatial-control modules. Engineering geometry is never changed. */
    decompose: () => (get() && typeof get().decomposeInfo === 'function' ? get().decomposeInfo() : null),
    setDecompose: (patch) => (get() && typeof get().setDecompose === 'function' ? get().setDecompose(patch) : false),
    explode: (delta) => (get() && typeof get().explodeBy === 'function' ? get().explodeBy(delta == null ? 1 : delta) : false),
    focusPart: (part, isolate) => (get() && typeof get().setDecompose === 'function'
      ? get().setDecompose({ focus: part, isolate: isolate === true }) : false),
    clearParts: () => (get() && typeof get().clearDecomposeSelection === 'function' ? get().clearDecomposeSelection() : false),
    commandText: (text) => runCommandText(text),
    commandPending: () => (app.spatialPending ? { text: app.spatialPending.raw, message: app.spatialPending.command.message } : null),
    commandConfirm: () => confirmSpatialPending(),
    commandCancel: () => cancelSpatialPending(),
    scene: () => app.scene,
    sceneState: () => (get() && get().sceneState ? get().sceneState : null),
    cancelSceneTransition: () => (get() && typeof get().cancelSceneTransition === 'function' ? get().cancelSceneTransition() : false),
    skipSceneTransition: () => (get() && typeof get().skipSceneTransition === 'function' ? get().skipSceneTransition() : false),
    rotate: (dx, dy) => get() && get().rotate(dx, dy),
    zoom: (delta) => get() && get().zoom(delta),
    disturb: (x, y, strength) => get() && get().disturb(x, y, strength),
    scatter: (amount) => get() && get().scatter(amount),
    gather: () => get() && get().gather(),
    gesture: (active) => get() ? get().setGestureActive(active) : false,
    gestureEnable: () => ensureGesture().then((controller) => (controller ? controller.enable() : false)),
    gestureDisable: () => disableGesture(),
    gestureState: () => (app.gesture ? app.gesture.getState() : null),
    gestureView: () => app.gestureView,
    setGestureView: (view) => setGestureView(view),
    replayIntro: () => playIntro(true),
    skipIntro: () => skipIntro(),
    introState: () => (app.intro ? app.intro.state : { playing: false, progress: 0, reason: '', seen: false }),
    enterCover: () => enterCover(),
    theme: () => currentSkinMode(),
    exit: () => disposeLab(),
    dispose: () => disposeLab()
  };
}

function setGestureView(view) {
  app.gestureView = normalizeGestureView(view);
  if (app.gestureView === 'camera') app.gestureView = 'particles';
  if (app.feedback) app.feedback.setMode(app.gestureView);
  renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
  return app.gestureView;
}

function setHudOpen(open) {
  if (app.focused) return;
  const on = !!open;
  if (on && app.urbanPanelOpen) {
    app.urbanPanelOpen = false;
    renderUrbanHud();
  }
  document.documentElement.setAttribute('data-hud', on ? 'on' : 'off');
  const hud = $('pl-hud');
  if (hud) hud.hidden = !on;
  const toggle = $('hud-toggle');
  if (toggle) {
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    toggle.setAttribute('aria-label', on ? '鍏抽棴閬ユ祴涓庤缃? : '鎵撳紑閬ユ祴涓庤缃?);
  }
  setText('hud-label', on ? 'HUD ON' : 'HUD');
  if (standaloneLab) scheduleDockMetrics();
  else if (app.engine && typeof app.engine._resize === 'function') app.engine._resize();
}

function setDockOpen(open) {
  const on = !!open;
  document.documentElement.setAttribute('data-dock', on ? 'open' : 'closed');
  if (standaloneLab) {
    const dock = $('mode-dock');
    dock.scrollTop = 0;
    if (!on) {
      for (const detail of dock.querySelectorAll('details[open]')) detail.open = false;
      if (app.voiceUi.phase === 'consent') cancelVoiceConsent();
    }
  }
  const toggle = $('dock-toggle');
  if (toggle) {
    toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
    toggle.setAttribute('aria-label', on ? '鏀惰捣搴曢儴鎺у埗鏍? : '灞曞紑搴曢儴鎺у埗鏍?);
    toggle.classList.toggle('is-open', on);
  }
  /* v8.11 鈥?expanded FIELD CONTROLS always reveals the decompose/command
     card so the user never has to hunt for a second toggle. */
  const spatialBody = $('spatial-body');
  if (spatialBody) spatialBody.hidden = !on;
  const spatialToggle = $('spatial-toggle');
  if (spatialToggle) {
    spatialToggle.setAttribute('aria-expanded', on ? 'true' : 'false');
    spatialToggle.textContent = on ? '鏀惰捣' : '灞曞紑宸ュ叿';
  }
  if (!standaloneLab && app.engine && typeof app.engine._resize === 'function') app.engine._resize();
  scheduleDockMetrics();
}

/* ------------------------------------------------- v8.11 switches + dock */
const MODEL_SWITCH_FX = { out: 780, in: 980, reducedOut: 80, reducedIn: 110 };
const AUTO_TOUR_MS = 30000;

function transitionReduced() {
  return !!reduceMotion || (typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* One phase attribute drives the nebula overlay, page-turn keyframes and the
   interaction lock: idle 鈫?out 鈫?hold 鈫?in 鈫?idle. */
function setTransitionPhase(phase) {
  const p = phase === 'out' || phase === 'hold' || phase === 'in' ? phase : 'idle';
  const root = document.documentElement;
  if (root.getAttribute('data-model-transition') === p) return p;
  root.setAttribute('data-model-transition', p);
  const shell = document.querySelector('.pl-shell');
  if (shell) {
    shell.setAttribute('data-model-transition', p);
    shell.setAttribute('aria-busy', p === 'idle' ? 'false' : 'true');
  }
  const overlay = $('model-transition');
  if (overlay) overlay.setAttribute('data-phase', p);
  return p;
}

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function playEngineFx(engine, mode) {
  const reduced = transitionReduced();
  const ms = mode === 'in'
    ? (reduced ? MODEL_SWITCH_FX.reducedIn : MODEL_SWITCH_FX.in)
    : (reduced ? MODEL_SWITCH_FX.reducedOut : MODEL_SWITCH_FX.out);
  if (engine && typeof engine.playTransitionFx === 'function') {
    try { await engine.playTransitionFx(mode, ms); return; } catch (err) { /* fall through */ }
  }
  if (!reduced) await waitMs(ms);
}

/* Measure in canvas coordinates. The canvas can start below both headers
   and extend past the viewport, so adding their heights would count twice. */
const stagePanels = '.site-nav, .pl-head, .pl-intro, #pl-hud, #urban-panel, .pl-canvas-layer';
let labInsets = null;
function measureLabInsets(dockRect) {
  const canvas = document.querySelector('.pl-canvas-layer').getBoundingClientRect();
  const edge = (selector, side, fallback) => {
    const node = document.querySelector(selector);
    if (!node || node.hidden) return fallback;
    const rect = node.getBoundingClientRect();
    return rect.width && rect.height ? rect[side] : fallback;
  };
  const desktop = window.innerWidth >= 960;
  const top = Math.max(0, edge('.site-nav', 'bottom', 0), edge('.pl-head', 'bottom', 0),
    desktop ? 0 : Math.max(edge('.pl-intro', 'bottom', 0), edge('#pl-hud', 'bottom', 0),
      edge('#urban-panel', 'bottom', 0)));
  const right = desktop ? Math.min(edge('#pl-hud', 'left', canvas.right),
    edge('#urban-panel', 'left', canvas.right)) : canvas.right;
  return {
    width: canvas.width, height: canvas.height, canvasTop: canvas.top,
    left: desktop ? Math.max(0, edge('.pl-intro', 'right', canvas.left) - canvas.left) : 0,
    right: Math.max(0, canvas.right - right),
    top: Math.max(0, top - canvas.top),
    bottom: Math.max(0, canvas.bottom - Math.min(window.innerHeight, dockRect.height ? dockRect.top : Infinity))
  };
}
let dockMetricRaf = 0;
let dockMetricLast = -1;
function syncDockMetricsNow() {
  if (dockMetricRaf) cancelAnimationFrame(dockMetricRaf);
  dockMetricRaf = 0;
  if (app.disposed) return;
  const dock = $('mode-dock');
  if (!dock) return;
  const rect = dock.getBoundingClientRect();
  const h = Math.max(0, Math.round(rect.height));
  const previousTop = labInsets?.canvasTop;
  if (standaloneLab) labInsets = measureLabInsets(rect);
  const key = standaloneLab ? [h, app.model, app.focused, ...Object.values(labInsets)].join(':') : h;
  if (key === dockMetricLast) return;
  dockMetricLast = key;
  if (!app.focused) {
    document.documentElement.style.setProperty('--pl-dock-h', h + 'px');
    document.querySelector('.pl-shell')?.style.setProperty('--pl-dock-real-h', h + 'px');
  }
  if (standaloneLab && app.mode !== 'christmas' && app.engine && app.engine._pureView !== app.focused) {
    app.engine.setPureView(app.focused, labInsets.canvasTop - (previousTop ?? labInsets.canvasTop));
  } else if (app.engine && typeof app.engine._resize === 'function') app.engine._resize();
  if (standaloneLab && app.engine?._initialized && app.engine.reduced) app.engine._requestRender();
}
function scheduleDockMetrics() {
  if (app.disposed || dockMetricRaf) return;
  dockMetricRaf = requestAnimationFrame(syncDockMetricsNow);
}
function initDockMetrics() {
  const dock = $('mode-dock');
  if (!dock) return;
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(scheduleDockMetrics);
    ro.observe(dock);
    if (standaloneLab) document.querySelectorAll(stagePanels).forEach(node => ro.observe(node));
    app.lifecycle.signal.addEventListener('abort', () => { try { ro.disconnect(); } catch (err) { /* best effort */ } }, { once: true });
  }
  window.addEventListener('resize', scheduleDockMetrics, { signal: app.lifecycle.signal });
  if (!standaloneLab) dock.addEventListener('transitionend', scheduleDockMetrics, { signal: app.lifecycle.signal });
  app.lifecycle.signal.addEventListener('abort', () => {
    if (dockMetricRaf) cancelAnimationFrame(dockMetricRaf);
    dockMetricRaf = 0;
    dockMetricLast = -1;
  }, { once: true });
  syncDockMetricsNow();
}

/* Gesture preview lifecycle across engine swaps and page visibility. The
   camera stream is stopped while away and resumed at most once. */
function rememberGestureForReturn() {
  if (app.gesture && app.gesture.active && !app.disposed) app.gestureResumePending = true;
}
async function restoreGestureAfterSwitch(wasActive) {
  if (!wasActive) return;
  if (app.disposed || app.switching || app.introPlaying) return;
  if (document.hidden) { app.gestureResumePending = true; return; }
  if (!app.gesture) { app.gestureResumePending = true; void resumeGestureOnce(); return; }
  if (app.gesture.active || app.gestureBusy) return;
  app.gestureBusy = true;
  try {
    const ok = await app.gesture.enable();
    if (ok && app.engine && app.gesture && app.gesture.active) {
      if (typeof app.engine.setGestureActive === 'function') app.engine.setGestureActive(true);
      if (document.documentElement.getAttribute('data-hud') !== 'on') setHudOpen(true);
    }
  } catch (err) {
    if (window.console && console.warn) console.warn('[particle-lab] gesture restore skipped:', err && err.message ? err.message : err);
  } finally {
    app.gestureBusy = false;
  }
  if (!app.disposed) renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
}
function continueGestureAfterSwitch(wasActive) {
  if (!wasActive) return;
  if (document.hidden) { app.gestureResumePending = true; return; }
  if (app.gesture && app.gesture.active) return;
  void restoreGestureAfterSwitch(true);
}
async function resumeGestureOnce() {
  if (!app.gestureResumePending || app.disposed || document.hidden) return;
  if (app.switching || app.introPlaying || app.gestureBusy || !app.engine) return;
  app.gestureResumePending = false;
  app.gestureBusy = true;
  try {
    const controller = await ensureGesture();
    if (!controller || app.disposed || document.hidden || app.switching || !app.engine) {
      if (controller && !app.disposed && !document.hidden) app.gestureResumePending = true;
      return;
    }
    const ok = await controller.enable();
    if (ok && app.engine && app.gesture && app.gesture.active) {
      if (typeof app.engine.setGestureActive === 'function') app.engine.setGestureActive(true);
      if (document.documentElement.getAttribute('data-hud') !== 'on') setHudOpen(true);
    }
  } catch (err) {
    /* Remain off; the user can explicitly enable again. */
  } finally {
    app.gestureBusy = false;
    if (!app.disposed) renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
  }
}

// Hide the chrome without closing drawers, clearing controls or pausing input.
let focusIdleTimer;
function revealFocusExit(event) {
  if (!app.focused) return;
  const exit = $('focus-exit');
  exit.classList.remove('is-idle');
  clearTimeout(focusIdleTimer);
  if (event?.pointerType !== 'touch') {
    focusIdleTimer = setTimeout(() => exit.classList.add('is-idle'), 2500);
  }
}

function setLabFocus(on) {
  if (!standaloneLab || app.focused === on || app.mode === 'christmas') return;
  if (on && (!app.ready || app.switching || !app.engine || app.voiceUi.phase === 'consent' ||
      document.querySelector('#city-panel:not([hidden])'))) return;
  app.focused = on;
  document.documentElement.toggleAttribute('data-lab-focus', on);
  $('focus-toggle').setAttribute('aria-pressed', String(on));
  $('focus-exit').hidden = !on;
  if (on) revealFocusExit();
  else {
    clearTimeout(focusIdleTimer);
    $('focus-toggle').focus({ preventScroll: true });
  }
  syncDockMetricsNow();
}

function setXmasImmersive(on) {
  const next = !!on && app.mode === 'christmas';
  app.xmasImmersive = next;
  if (next) document.documentElement.setAttribute('data-xmas-immersive', 'on');
  else document.documentElement.removeAttribute('data-xmas-immersive');
  const btn = $('christmas-immersive');
  if (btn) {
    btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    btn.textContent = next ? '娌夋蹈瑙傝祻 路 ON' : '娌夋蹈瑙傝祻';
  }
  const exit = $('christmas-immersive-exit');
  if (exit) exit.hidden = !next;
  if (app.engine && typeof app.engine.setPureView === 'function') app.engine.setPureView(next);
  if (app.engine && typeof app.engine._resize === 'function') app.engine._resize();
}

/* ------------------------------------------ light/dark cover (V8.3.6) */

function currentSkinMode() {
  const body = document.body;
  if (body && body.getAttribute('data-mode') === 'light') return 'light';
  if (window.HJ_SKIN && window.HJ_SKIN.mode === 'light') return 'light';
  return 'dark';
}

function forceChristmasDomTheme() {
  const root = document.documentElement;
  const body = document.body;
  if (!app.xmasSavedSkin) {
    app.xmasSavedSkin = {
      htmlTheme: root.getAttribute('data-theme'),
      htmlMode: root.getAttribute('data-mode'),
      bodyTheme: body ? body.getAttribute('data-theme') : null,
      bodyMode: body ? body.getAttribute('data-mode') : null
    };
  }
  app.xmasDarkStage = true;
  root.classList.remove('light-mode', 'theme-light', 'is-light');
  root.setAttribute('data-theme', 'default');
  root.setAttribute('data-mode', 'dark');
  root.setAttribute('data-lab-skin', 'dark');
  if (body) {
    body.classList.remove('light-mode', 'theme-light', 'is-light');
    body.setAttribute('data-theme', 'default');
    body.setAttribute('data-mode', 'dark');
  }
}

function restoreChristmasDomTheme() {
  const saved = app.xmasSavedSkin;
  app.xmasSavedSkin = null;
  app.xmasDarkStage = false;
  if (!saved) return;
  const root = document.documentElement;
  const body = document.body;
  const put = (node, name, value) => {
    if (!node) return;
    if (value == null) node.removeAttribute(name);
    else node.setAttribute(name, value);
  };
  put(root, 'data-theme', saved.htmlTheme);
  put(root, 'data-mode', saved.htmlMode);
  put(body, 'data-theme', saved.bodyTheme);
  put(body, 'data-mode', saved.bodyMode);
}

function syncSkinMode(forceDark) {
  const darkStage = forceDark == null ? app.mode === 'christmas' : !!forceDark;
  if (darkStage) forceChristmasDomTheme();
  else restoreChristmasDomTheme();
  const mode = darkStage ? 'dark' : currentSkinMode();
  app.dayMode = mode === 'light';
  document.documentElement.setAttribute('data-lab-skin', mode);
  const glyph = $('lab-theme-glyph');
  if (glyph) glyph.textContent = mode === 'light' ? '鈽€' : '鈽?;
  const btn = $('lab-theme-toggle');
  if (btn) btn.setAttribute('aria-pressed', mode === 'light' ? 'true' : 'false');
  if (app.engine && typeof app.engine.setDayMode === 'function') app.engine.setDayMode(app.dayMode);
}

function toggleLabTheme() {
  const next = currentSkinMode() === 'light' ? 'default' : 'light';
  /* A deliberate theme change during the fixed-dark XMAS stage becomes the
     preference restored when the user later leaves Christmas. */
  if (app.xmasDarkStage) app.xmasSavedSkin = null;
  if (window.HJ_SKIN && typeof window.HJ_SKIN.set === 'function') {
    window.HJ_SKIN.set(next);
  } else {
    document.body.setAttribute('data-mode', next === 'light' ? 'light' : 'dark');
    document.documentElement.setAttribute('data-mode', next === 'light' ? 'light' : 'dark');
  }
  syncSkinMode();
}

/* ------------------------------------------ official cover (V8.3.6) */

/* V8.3.8: one owner for every resource the lab creates. Called when the
   top-level cover is dismissed; listeners are detached through the same
   AbortController, pending weather responses are invalidated by liveSeq. */
function disposeLab() {
  if (app.disposed) return;
  app.disposed = true;
  app.liveSeq += 1;
  app.entering = false;
  stopChristmasMusic();
  closeChristmasBoard(false);
  dismissChristmasBlessing();
  if (app.intro) {
    try { if (app.intro.playing) app.intro.skip(); } catch (err) { /* best effort */ }
    try { app.intro.dispose(); } catch (err) { /* best effort */ }
    app.intro = null;
  }
  app.introPlaying = false;
  disposeGesture();
  disposeVoice();
  try { app.lifecycle.abort(); } catch (err) { /* best effort */ }
  if (app.engine) {
    try { app.engine.dispose(); } catch (err) { /* best effort */ }
    app.engine = null;
  }
  app.forecast = [];
}
window.HJ_EMBED_DETACH = disposeLab;

async function enterCover() {
  if (!app.cover || app.entering || app.disposed) return false;
  app.entering = true;
  try {
    if (window.parent !== window && typeof window.parent.__hjCoverEnterStart === 'function') {
      window.parent.__hjCoverEnterStart();
    } else if (typeof window.__hjCoverEnterStart === 'function') {
      window.__hjCoverEnterStart();
    }
  } catch (err) { /* ambience is optional */ }
  const btn = $('cover-enter');
  if (btn) {
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
  }
  const leave = () => {
    document.documentElement.classList.add('is-exiting');
    if (window.parent === window) {
      if (typeof window.__hjTopCoverFinish === 'function') {
        window.__hjTopCoverFinish();
        return;
      }
      disposeLab();
      window.location.href = 'index.html?home=1';
      return;
    }
    try { window.parent.postMessage({ type: 'hj-cover-enter' }, location.origin); } catch (err) {
      window.location.href = 'index.html';
    }
  };
  try {
    if (app.engine && !reduceMotion && typeof app.engine.startExitTransition === 'function') {
      const result = await app.engine.startExitTransition({ durationMs: 1500 });
      if (result && result.ok) {
        leave();
        return;
      }
    }
  } catch (err) { /* fall through to a direct hand-off */ }
  leave();
  return true;
}

function updateModelUrl(model) {
  if (!model || !window.history || typeof window.history.replaceState !== 'function') return;
  try {
    const u = new URL(window.location.href);
    u.searchParams.set('model', model.id);
    u.searchParams.set('mode', model.mode);
    if (model.mode === 'atmosphere') u.searchParams.set('form', model.form);
    else u.searchParams.delete('form');
    window.history.replaceState(window.history.state, '', u);
  } catch (err) { /* URL sync is best-effort only */ }
}

function switchTopGroup(groupId) {
  const group = modelGroup(groupId);
  if (!group || group.id !== groupId) return false;
  const members = modelsInGroup(group.id);
  const sameGroup = modelGroup(app.model).id === group.id;
  const target = sameGroup && members.length > 1
    ? nextGroupModelId(app.model, 1)
    : members[0].id;
  return switchModel(target, true);
}

async function switchModel(value, updateUrl) {
  return switchMode(value, updateUrl);
}

let groupCycleLock = 0;
let xmasFxBusy = false;
/* v8.12 鈥?tree variants use the engine's in-place vertex morph (aMorphTarget +
   uMorph): old needles twist into the new silhouette. No overlay, no rebuild. */
async function switchChristmasTreeFx(index, direction, source) {
  if (!app.engine || app.mode !== 'christmas' || app.switching || app.introPlaying || xmasFxBusy) return false;
  xmasFxBusy = true;
  app.switching = true;
  restartAutoTourClock();
  setTransitionPhase('out');
  renderChristmasHud();
  let ok = false;
  try {
    if (typeof index === 'number') {
      if (typeof app.engine.setTreeMode === 'function') ok = app.engine.setTreeMode(index) !== false;
    } else if (typeof app.engine.cycleChristmasTree === 'function') {
      ok = app.engine.cycleChristmasTree(direction < 0 ? -1 : 1) !== false;
    }
    if (ok && source) {
      const state = $('christmas-state');
      if (state) state.setAttribute('data-cycle-source', source);
    }
    renderChristmasHud();
    if (ok) {
      const reduced = transitionReduced();
      const secs = Number(app.engine && app.engine.christmas && app.engine.christmas.morphDuration);
      const settle = reduced ? MODEL_SWITCH_FX.reducedOut : Math.min(1800, Math.max(250, (Number.isFinite(secs) ? secs : 0.92) * 1000 + 60));
      await waitMs(settle);
    }
  } catch (err) {
    ok = false;
  }
  setTransitionPhase('in');
  if (ok && !transitionReduced()) await waitMs(120);
  app.switching = false;
  setTransitionPhase('idle');
  renderChristmasHud();
  if (ok) renderSceneUi();
  if (app.gestureResumePending) void resumeGestureOnce();
  xmasFxBusy = false;
  return ok;
}
async function switchChristmasThemeFx() {
  if (!app.engine || app.mode !== 'christmas' || app.switching || app.introPlaying || xmasFxBusy) return false;
  if (typeof app.engine.cycleChristmasTheme !== 'function') return false;
  xmasFxBusy = true;
  app.switching = true;
  setTransitionPhase('out');
  await playEngineFx(app.engine, 'out');
  let ok = false;
  try { ok = app.engine.cycleChristmasTheme(1) !== false; } catch (err) { ok = false; }
  renderChristmasHud();
  setTransitionPhase('in');
  try { await playEngineFx(app.engine, 'in'); } catch (err) { /* best effort */ }
  app.switching = false;
  setTransitionPhase('idle');
  renderChristmasHud();
  xmasFxBusy = false;
  return ok;
}
/* v8.12 鈥?every manual source restarts the 30s patrol clock (and the XMAS
   engine's own 30s clock). Auto itself also restarts it when it advances. */
function restartAutoTourClock() {
  if (app.autoTourTimer) {
    clearInterval(app.autoTourTimer);
    app.autoTourTimer = null;
  }
  if (app.disposed) return;
  if (app.engine && app.engine.christmas) app.engine.christmas.autoAge = 0;
  app.autoTourTimer = setInterval(() => {
    if (!app.autoTour || app.disposed || document.hidden || app.switching || app.mode === 'christmas') return;
    cycleGroupModel(1, 'auto');
  }, AUTO_TOUR_MS);
}

/* v8.12 鈥?the sky shares the engine's rAF and stops when the page is hidden.
   It is created lazily only when the Christmas engine actually renders. */
function resetChristmasSkyLayer() {
  if (app.christmasSky) {
    try { app.christmasSky.dispose(); } catch (err) { /* best effort */ }
    app.christmasSky = null;
  }
  const host = $('christmas-sky');
  if (host) host.removeAttribute('data-christmas-sky-fallback');
  const oldCanvas = $('christmas-sky-gl');
  if (oldCanvas && oldCanvas.parentNode) {
    /* A disposed WebGL context cannot be reused on the same canvas. */
    const fresh = document.createElement('canvas');
    fresh.id = 'christmas-sky-gl';
    fresh.setAttribute('aria-hidden', 'true');
    oldCanvas.replaceWith(fresh);
  }
}

function renderChristmasSkyFrame(dt) {
  if (app.mode !== 'christmas' || document.hidden || !app.engine) return;
  renderChristmasStoryFrame();
  if (!app.christmasSky) {
    const canvas = document.getElementById('christmas-sky-gl');
    if (canvas) app.christmasSky = createChristmasSky(canvas);
  }
  if (app.christmasSky) app.christmasSky.render(dt);
}

/* v8.13 鈥?the DOM echo of the same `christmasTimeline()` clock that drives the
   particle growth, gifts, ornaments, sky and WebGL aurora. No CSS keyframe
   timeline runs the opening; this function only writes the eased values. */
function renderChristmasStoryFrame() {
  if (app.mode !== 'christmas' || !app.engine) return;
  const tl = typeof app.engine.christmasTimeline === 'function' ? app.engine.christmasTimeline() : null;
  const story = $('christmas-story');
  const sky = $('christmas-sky');
  if (sky && tl) sky.style.opacity = (Math.max(0, Math.min(1, tl.night || 0)) * 0.9).toFixed(3);
  if (!story || !tl) return;
  const title = Math.max(0, Math.min(1, tl.title || 0));
  const theme = Math.max(0, Math.min(1, tl.theme || 0));
  story.style.setProperty('--xmas-reveal', (Math.max(0, Math.min(1, tl.skyReveal || 0))).toFixed(3));
  story.style.setProperty('--xmas-theme', theme.toFixed(3));
  story.style.setProperty('--xmas-title', title.toFixed(3));
  document.documentElement.style.setProperty('--xmas-theme', theme.toFixed(3));
  story.classList.toggle('is-ready', !!tl.ready);
  let phase = '06 路 鍦ｈ癁鏍戝凡鐐逛寒 路 鍙氦浜?;
  if (!tl.ready) {
    if (tl.age < 0.45) phase = '01 路 鏋佸厜鑻忛啋';
    else if (tl.age < 2.75) phase = '02 路 闆﹪妯秺鍐';
    else if (tl.age < 3.82) phase = '03 路 鏄熺鍧犺惤';
    else if (tl.age < 6.45) phase = '04 路 绮掑瓙铻烘棆鐢熼暱';
    else if (tl.age < (tl.duration || 10.8) - 0.75) phase = '05 路 鐐逛寒鏍戜笌鏄熷厜';
    else phase = '06 路 鎶婃効鏈涙寕涓婃爲姊?;
  }
  const phaseNode = $('christmas-phase');
  if (phaseNode && phaseNode.textContent !== phase) phaseNode.textContent = phase;
}

/* One gesture/wheel/drag entry for every sibling form. XMAS and FLUID morph in
   place; EARTH moves its camera; top-level groups stay separate. */
function cycleGroupModel(direction = 1, source = 'input') {
  if (!app.engine || app.switching || app.introPlaying) return false;
  const now = performance.now();
  if (now - groupCycleLock < 520) return false;
  const group = modelGroup(app.model);
  const dir = direction < 0 ? -1 : 1;
  if (app.mode === 'christmas') {
    if (typeof app.engine.cycleChristmasTree !== 'function') return false;
    groupCycleLock = now;
    void switchChristmasTreeFx(null, dir, source);
    return true;
  }
  if (!group || group.modelIds.length < 2) return false;
  groupCycleLock = now;
  switchModel(nextGroupModelId(app.model, dir), true);
  return true;
}

function toggleAutoTour() {
  if (!app.engine || app.switching) return false;
  if (app.mode === 'christmas' && typeof app.engine.toggleChristmasAuto === 'function') {
    app.autoTour = !!app.engine.toggleChristmasAuto();
    if (app.autoTour && app.engine.christmas) app.engine.christmas.autoAge = 0;
    renderChristmasHud();
    return app.autoTour;
  }
  app.autoTour = !app.autoTour;
  if (app.autoTour) restartAutoTourClock();
  const note = $('tier-note');
  if (note) note.textContent = 'AUTO TOUR 路 ' + (app.autoTour ? 'ON' : 'OFF');
  return app.autoTour;
}

/* Unified catalogue switch. Accepts a model id (or any legacy mode/form value),
   maps it through model-registry.js and either swaps the shared atmospheric
   shader form in place or rebuilds the single WebGL canvas for another pipeline. */
async function switchMode(value, updateUrl) {
  /* The independent third-party preview is deliberately single-scene. */
  if (PAVILION_VARIANT === 'timber' && value !== 'pavilion') return false;
  const wanted = resolveModelId(value);
  const target = wanted ? modelFor(wanted) : null;
  if (!app.engine || app.switching || !target) return false;
  if (app.focused && target.mode === 'christmas') setLabFocus(false);
  if (target.id !== app.model || target.mode !== app.mode) restartAutoTourClock();
  /* Re-sync before the swap so a theme change can never leave app.dayMode
     stale while a fresh XMAS renderer is being created. */
  syncSkinMode(target.mode === 'christmas');
  if (app.spatialPending) {
    clearSpatialPending(commandDefaultText());
    const commandInput = $('command-input');
    if (commandInput) commandInput.value = '';
  }

  /* HELIX / LIQUID / V4.9 are catalogue entries backed by one pipeline: switch
     them without disposing the renderer, rebuilding buffers or restarting video. */
  if (app.mode === 'atmosphere' && target.mode === 'atmosphere') {
    if (app.form === target.form) return true;
    /* v8.11 鈥?HELIX / LIQUID / V4.9 etc. spin out as particle dust, swap the
       shader form at the hidden mid-point, then gather back from the nebula. */
    app.switching = true;
    setTransitionPhase('out');
    let ok = false;
    try {
      await playEngineFx(app.engine, 'out');
      if (app.engine && typeof app.engine.setAtmosForm === 'function') {
        ok = !!app.engine.setAtmosForm(target.form);
      }
      if (ok) {
        app.form = target.form;
        app.model = target.id;
        applyModeCopy('atmosphere');
        setModeButtons();
        app.gestureZoomDirection = '';
      }
    } catch (err) {
      ok = false;
    }
    setTransitionPhase('in');
    try { await playEngineFx(app.engine, 'in'); } catch (err) { /* best effort */ }
    app.switching = false;
    setTransitionPhase('idle');
    if (ok) {
      if (app.gesture && app.gesture.active) {
        app.gesture.pause();
        app.gesture.resume();
        renderGestureUi(app.gesture.getState());
      }
      if (updateUrl) updateModelUrl(target);
      renderSceneUi();
      renderUrbanHud();
    }
    if (app.gestureResumePending) void resumeGestureOnce();
    return ok;
  }
  /* Earth globe / terrain relief share one pipeline. Move the camera target in
     place instead of tearing down the canvas or rebuilding its buffers. */
  if (app.mode === 'terrain' && target.mode === 'terrain') {
    if (target.id === app.model) return true;
    const sceneOk = await setScene(target.id === 'earth' ? 'EARTH' : 'TERRAIN');
    if (!sceneOk) return false;
    app.model = target.id;
    applyModeCopy('terrain');
    setModeButtons();
    if (updateUrl) updateModelUrl(target);
    return true;
  }

  if (target.id === app.model && target.mode === app.mode) {
    if (updateUrl) updateModelUrl(target);
    return true;
  }
  app.switching = true;
  setTransitionPhase('out');
  disposeVoice();
  enableControls(false);
  if (app.intro) {
    if (app.intro.playing) skipIntro();
    app.intro.dispose();
    app.intro = null;
  }
  app.introPlaying = false;
  setIntroUi(false, false);
  /* v8.11 鈥?leaving a mode stops the preview and the camera stream. The same
     session is re-enabled at most once after the new model has gathered in. */
  const gestureWasActive = !!(app.gesture && app.gesture.active);
  if (gestureWasActive && app.gesture) {
    disableGesture();
    app.gesturePausedByScene = false;
    app.gestureSceneLabel = '';
  }
  const count = app.engine.state.count;
  const old = app.engine;
  const oldMode = app.mode;
  const oldModel = app.model;
  const oldForm = app.form;
  const oldCanvas = $('field-canvas');
  let mount = null;
  let next = null;
  try {
    /* Keep the old engine/canvas alive until the replacement is ready. The
       disposed engine's WebGL context is force-lost and can never be reused. */
    await playEngineFx(old, 'out');
    if (typeof old.pause === 'function') old.pause();
    setTransitionPhase('hold');
    const makeFresh = () => {
      const fresh = document.createElement('canvas');
      fresh.className = oldCanvas.className;
      const aria = oldCanvas.getAttribute('aria-label');
      if (aria) fresh.setAttribute('aria-label', aria);
      return fresh;
    };
    let fresh = makeFresh();
    mount = mountFreshCanvas(oldCanvas, fresh, { keepOldVisible: true });
    app.mode = target.mode;
    app.model = target.id;
    if (target.form) app.form = target.form;
    app.engine = null;
    applyModeCopy(target.mode);
    setModeButtons();
    try {
      await startEngine(count, fresh, { startMix: 1 });
    } catch (initError) {
      if (target.mode !== 'christmas') throw initError;
      if (typeof console !== 'undefined' && console.error) {
        console.error('[particle-lab] Christmas init failed; retrying with base particles only:', initError && initError.stack ? initError.stack : initError);
      }
      if (app.engine) {
        try { app.engine.dispose(); } catch (disposeError) { /* best effort */ }
        app.engine = null;
      }
      if (mount) { mount.restore(); mount = null; }
      fresh = makeFresh();
      mount = mountFreshCanvas(oldCanvas, fresh, { keepOldVisible: true });
      app.mode = 'christmas';
      app.model = target.id;
      if (target.form) app.form = target.form;
      await startEngine(count, fresh, { forceChristmasFallback: true, startMix: 1 });
    }
    next = app.engine;
    if (app.lastLiveEnv && app.live) next?.setWeather(app.lastLiveEnv);
    if (!next) throw new Error('ENGINE_NOT_READY');
    mount.commit();
    mount = null;
    try { old.dispose(); } catch (err) { /* best effort */ }
    if (updateUrl) updateModelUrl(target);
    /* New particles start fully dispersed (startMix:1) and gather home. */
    setTransitionPhase('in');
    await playEngineFx(next, 'in');
  } catch (err) {
    if (target.mode === 'christmas') {
      /* Never restore TERRAIN (or any old model) after the user chose XMAS.
         If even the forced PointsMaterial retry fails, keep the XMAS shell and
         expose the real error instead of silently showing another model. */
      if (next) {
        try { next.dispose(); } catch (disposeError) { /* best effort */ }
      } else if (app.engine && app.engine !== old) {
        try { app.engine.dispose(); } catch (disposeError) { /* best effort */ }
      }
      if (mount) { mount.restore(); mount = null; }
      try { old.dispose(); } catch (disposeError) { /* best effort */ }
      app.engine = null;
      app.mode = 'christmas';
      app.model = target.id;
      if (target.form) app.form = target.form;
      applyModeCopy('christmas');
      setModeButtons();
      if (updateUrl) updateModelUrl(target);
      const detail = err && err.message ? err.message : 'unknown';
      setText('tier-note', 'XMAS 娓叉煋澶辫触 路 ' + detail + ' 路 宸蹭繚鎸?XMAS 妯″紡');
      if (window.console && console.error) {
        console.error('[particle-lab] Christmas switch failed; keeping XMAS active:', err && err.stack ? err.stack : err);
      }
    } else {
      if (next) {
        try { next.dispose(); } catch (disposeError) { /* best effort */ }
      }
      if (mount) mount.restore();
      app.engine = old;
      app.mode = oldMode;
      app.model = oldModel;
      app.form = oldForm;
      applyModeCopy(oldMode);
      setModeButtons();
      if (typeof old.resume === 'function') {
        try { old.resume(); } catch (resumeError) { /* best effort */ }
      }
      try { if (typeof old.setTransitionMix === 'function') old.setTransitionMix(0); } catch (mixError) { /* best effort */ }
      const detail = err && err.message ? err.message : 'unknown';
      const oldName = modelFor(oldModel)?.label || oldMode.toUpperCase();
      setText('tier-note', '鍒囨崲澶辫触锛屽凡鎭㈠ ' + oldName + ' 路 ' + detail);
      if (window.console && console.error) console.error('[particle-lab] model switch failed:', err);
    }
  } finally {
    app.switching = false;
    setTransitionPhase('idle');
    if (app.mode !== 'pavilion') {
      app.gestureExplode = false;
      if (app.gesture && typeof app.gesture.setExplodeMode === 'function') app.gesture.setExplodeMode(false);
    }
    if (app.gesture) renderGestureUi(app.gesture.getState());
    if (app.mode === 'terrain' && !reduceMotion) setIntroUi(false, true);
    renderSceneUi();
    renderUrbanHud();
    renderDecomposeUi();
    /* Mode controls live in the bottom dock; the HUD stays a small telemetry drawer. */
    if (app.engine) enableControls(true);
    renderChristmasHud();
    /* Resume the stopped stream once, against the freshly active engine. */
    continueGestureAfterSwitch(gestureWasActive);
    if (app.gestureResumePending) void resumeGestureOnce();
  }
  return true;
}

async function startEngine(count, canvas, overrides) {
  canvas = canvas || $('field-canvas');
  const liveDayMode = app.mode === 'christmas' ? false : currentSkinMode() === 'light';
  app.dayMode = liveDayMode;
  if (app.mode === 'christmas') {
    forceChristmasDomTheme();
    resetChristmasSkyLayer();
  }
  if (standaloneLab && dockMetricRaf) syncDockMetricsNow();
  const engine = new ParticleEngine(canvas, engineOptions(overrides));
  app.engine = engine;
  try {
    /* v8.11 鈥?a replacement model is initialised in its dispersed state so its
       very first visible frame begins the gather-in, never a hard cut. */
    if (overrides && overrides.startMix != null && typeof engine.setTransitionMix === 'function') {
      engine.setTransitionMix(overrides.startMix);
    }
    await engine.init();
    if (typeof engine.setDayMode === 'function') engine.setDayMode(liveDayMode);
    if (app.mode === 'christmas' && typeof engine._resetChristmasRenderState === 'function') {
      engine._resetChristmasRenderState('engine-ready');
    }
    if (app.mode === 'terrain') {
      const wantedScene = app.model === 'earth' ? 'EARTH' : (app.scene || 'TERRAIN');
      if (wantedScene !== app.scene && typeof engine.command === 'function') engine.command('scene', { scene: wantedScene, instant: true });
    }
    if (app.mode === 'christmas' && typeof engine.setPureView === 'function') {
      engine.setPureView(!!app.xmasImmersive);
    }
    if (count && engine.state.count !== count) engine.setCount(count);
    app.lastCount = engine.state.count;
    renderUrbanHud();
    renderDecomposeUi();
    renderChristmasHud();
    window.__particleLab = createApi();
    if (app.ready) enableControls(true);
    syncTierButtons(engine.state.count);
    renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
    renderVoiceUi();
  } catch (err) {
    /* A failed replacement must not leave a half-built engine or its detached
       canvas behind; the caller restores the previous engine/canvas. */
    if (typeof console !== 'undefined' && console.error) console.error('[particle-lab] engine init failed:', err);
    setText('tier-note', '鍒濆鍖栧け璐?路 ' + (err && err.message ? err.message : 'unknown'));
    try { engine.dispose(); } catch (disposeError) { /* best effort */ }
    if (app.engine === engine) app.engine = null;
    throw err;
  }
}

function bindControls() {
  if (standaloneLab) {
    const { signal } = app.lifecycle;
    $('focus-toggle').addEventListener('click', () => setLabFocus(true), { signal });
    $('focus-exit').addEventListener('click', () => setLabFocus(false), { signal });
    window.addEventListener('pointermove', revealFocusExit, { passive: true, signal });
    signal.addEventListener('abort', () => clearTimeout(focusIdleTimer), { once: true });
  }
  bindChristmasSocialUi();
  const immersiveBtn = $('christmas-immersive');
  if (immersiveBtn) {
    immersiveBtn.addEventListener('click', () => {
      if (app.mode !== 'christmas' || app.switching) return;
      setXmasImmersive(!app.xmasImmersive);
      renderChristmasHud();
    }, { signal: app.lifecycle.signal });
  }
  const immersiveExit = $('christmas-immersive-exit');
  if (immersiveExit) {
    immersiveExit.addEventListener('click', () => {
      setXmasImmersive(false);
      renderChristmasHud();
    }, { signal: app.lifecycle.signal });
  }
  const weatherButtons = document.querySelectorAll('[data-weather]');
  for (let i = 0; i < weatherButtons.length; i += 1) {
    weatherButtons[i].addEventListener('click', () => {
      const key = weatherButtons[i].getAttribute('data-weather');
      if (key === 'live') loadLive(true);
      else setPreset(key, true);
    });
  }

  const tierButtons = document.querySelectorAll('[data-count]');
  for (let i = 0; i < tierButtons.length; i += 1) {
    tierButtons[i].addEventListener('click', () => {
      if (!app.engine) return;
      const n = Number(tierButtons[i].getAttribute('data-count'));
      app.engine.setCount(n);
      app.lastCount = n;
      for (let j = 0; j < tierButtons.length; j += 1) {
        tierButtons[j].classList.toggle('is-active', tierButtons[j] === tierButtons[i]);
        tierButtons[j].setAttribute('aria-pressed', tierButtons[j] === tierButtons[i] ? 'true' : 'false');
      }
      setText('particles', countText(n) + ' / ' + countText(n));
      setText('tier-note', 'TIER 路 ' + tierText(n));
    });
  }

  const modeButtons = document.querySelectorAll('button[data-mode-group]');
  for (let i = 0; i < modeButtons.length; i += 1) {
    modeButtons[i].addEventListener('click', () => {
      switchTopGroup(modeButtons[i].getAttribute('data-mode-group'));
    });
  }
  const subButtons = document.querySelectorAll('button[data-submodel]');
  for (let i = 0; i < subButtons.length; i += 1) {
    subButtons[i].addEventListener('click', () => {
      switchModel(subButtons[i].getAttribute('data-submodel'), true);
    });
  }

  const treeButtons = document.querySelectorAll('[data-tree-mode]');
  for (let i = 0; i < treeButtons.length; i += 1) {
    treeButtons[i].addEventListener('click', () => {
      if (!app.engine || app.mode !== 'christmas' || app.switching) return;
      switchChristmasTreeFx(Number(treeButtons[i].getAttribute('data-tree-mode')));
    });
  }
  const christmasAuto = $('christmas-auto');
  if (christmasAuto) {
    christmasAuto.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'christmas' || app.switching) return;
      app.engine.toggleChristmasAuto();
      renderChristmasHud();
    });
  }
  const christmasBurst = $('christmas-burst');
  if (christmasBurst) {
    christmasBurst.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'christmas' || app.switching) return;
      app.xmasBurstAt = performance.now();
      app.engine.christmasBurst();
      renderChristmasHud();
    });
  }
  /* V8810: sub-forms are particle morph targets, not a button row. */
  for (const rowId of ['city-forms', 'fluid-forms', 'christmas-modes']) {
    const row = $(rowId);
    if (row) {
      row.hidden = true;
      row.setAttribute('aria-hidden', 'true');
    }
  }
  const morphCanvas = $('field-canvas');
  if (morphCanvas) {
    morphCanvas.addEventListener('wheel', (e) => {
      if (!app.engine || app.switching) return;
      const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(raw) < 16) return;
      e.preventDefault();
      cycleGroupModel(raw > 0 ? 1 : -1, 'wheel');
    }, { passive: false, signal: app.lifecycle.signal });
    let morphDrag = null;
    morphCanvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      morphDrag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    }, { signal: app.lifecycle.signal });
    morphCanvas.addEventListener('pointerup', (e) => {
      if (!morphDrag || morphDrag.id !== e.pointerId) return;
      const dx = e.clientX - morphDrag.x;
      const dy = e.clientY - morphDrag.y;
      morphDrag = null;
      if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.25) cycleGroupModel(dx < 0 ? 1 : -1, 'drag');
    }, { signal: app.lifecycle.signal });
    morphCanvas.addEventListener('pointercancel', () => { morphDrag = null; }, { signal: app.lifecycle.signal });
  }
  restartAutoTourClock();
  app.lifecycle.signal.addEventListener('abort', () => {
    if (app.autoTourTimer) clearInterval(app.autoTourTimer);
    app.autoTourTimer = null;
    if (app.christmasSky) {
      app.christmasSky.dispose();
      app.christmasSky = null;
    }
  }, { once: true });
  const hold = $('hold-btn');
  if (hold) {
    const stop = (e) => {
      if (e) e.preventDefault();
      hold.classList.remove('is-holding');
      if (app.engine) app.engine.holdEnd();
    };
    hold.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!app.engine) return;
      try { hold.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      hold.classList.add('is-holding');
      app.engine.holdStart();
    });
    hold.addEventListener('pointerup', stop);
    hold.addEventListener('pointercancel', stop);
    hold.addEventListener('lostpointercapture', stop);
    hold.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      if (e.repeat) return;
      hold.classList.add('is-holding');
      if (app.engine) app.engine.holdStart();
    });
    hold.addEventListener('keyup', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      e.preventDefault();
      stop(e);
    });
  }

  const urbanHeight = $('urban-height');
  if (urbanHeight) {
    urbanHeight.addEventListener('input', () => {
      if (!app.engine || app.mode !== 'urban') return;
      app.engine.setUrbanEdit({ height: Number(urbanHeight.value), operation: 'slider-height' });
      renderUrbanHud();
    });
  }
  const urbanRange = $('urban-range');
  if (urbanRange) {
    urbanRange.addEventListener('input', () => {
      if (!app.engine || app.mode !== 'urban') return;
      app.engine.setUrbanEdit({ range: Number(urbanRange.value), operation: 'slider-range' });
      renderUrbanHud();
    });
  }
  const urbanReset = $('urban-reset');
  if (urbanReset) {
    urbanReset.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'urban') return;
      app.engine.resetUrbanEdit();
      renderUrbanHud();
    });
  }
  const urbanGather = $('urban-gather');
  if (urbanGather) {
    urbanGather.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'urban') return;
      app.engine.interact('gather');
      renderUrbanHud();
    });
  }

  const hudToggle = $('hud-toggle');
  if (hudToggle) {
    hudToggle.addEventListener('click', () => {
      setHudOpen(document.documentElement.getAttribute('data-hud') === 'off');
    });
  }
  const hudClose = $('hud-close');
  if (hudClose) hudClose.addEventListener('click', () => setHudOpen(false));
  setHudOpen(window.innerWidth >= 1180);

  const dockToggle = $('dock-toggle');
  if (dockToggle) {
    dockToggle.addEventListener('click', () => {
      setDockOpen(document.documentElement.getAttribute('data-dock') !== 'open');
    }, { signal: app.lifecycle.signal });
  }

  const urbanEditToggle = $('urban-edit-toggle');
  if (urbanEditToggle) {
    urbanEditToggle.addEventListener('click', () => {
      if (app.mode !== 'urban') return;
      const next = !app.urbanPanelOpen;
      if (next) setHudOpen(false);
      app.urbanPanelOpen = next;
      renderUrbanHud();
      if (standaloneLab) scheduleDockMetrics();
      else if (app.engine && typeof app.engine._resize === 'function') app.engine._resize();
    }, { signal: app.lifecycle.signal });
  }

  const navToggle = $('pl-nav-toggle');
  const head = document.querySelector('.pl-head');
  const topnav = $('pl-topnav');
  if (navToggle && head) {
    const setNavOpen = (open) => {
      head.classList.toggle('nav-open', open);
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      navToggle.setAttribute('aria-label', open ? '鍏抽棴瀵艰埅鑿滃崟' : '鎵撳紑瀵艰埅鑿滃崟');
      navToggle.textContent = open ? '脳' : '鈽?;
    };
    navToggle.addEventListener('click', () => setNavOpen(!head.classList.contains('nav-open')), { signal: app.lifecycle.signal });
    if (topnav) {
      for (const link of topnav.querySelectorAll('a')) {
        link.addEventListener('click', () => setNavOpen(false), { signal: app.lifecycle.signal });
      }
    }
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') setNavOpen(false);
    }, { signal: app.lifecycle.signal });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 760) setNavOpen(false);
    }, { signal: app.lifecycle.signal });
  }

  const spatialToggle = $('spatial-toggle');
  const spatialBody = $('spatial-body');
  if (spatialToggle && spatialBody) {
    spatialToggle.addEventListener('click', () => {
      const open = spatialBody.hidden;
      spatialBody.hidden = !open;
      spatialToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      spatialToggle.textContent = open ? '鏀惰捣' : '灞曞紑宸ュ叿';
      scheduleDockMetrics();
    }, { signal: app.lifecycle.signal });
  }

  const gestureBtn = $('gesture-btn');
  const previewToggle = $('gesture-preview-toggle');
  const voiceBtn = $('voice-btn');
  const voiceConsentOk = $('voice-consent-ok');
  const voiceConsentCancel = $('voice-consent-cancel');
  const introSkip = $('intro-skip');
  const introReplay = $('intro-replay');
  const sceneButtons = document.querySelectorAll('[data-scene-target]');
  for (let i = 0; i < sceneButtons.length; i += 1) {
    sceneButtons[i].addEventListener('click', () => {
      setScene(sceneButtons[i].getAttribute('data-scene-target'));
    });
  }
  if (introSkip) introSkip.addEventListener('click', () => skipIntro());
  if (introReplay) introReplay.addEventListener('click', () => playIntro(true));
  if (gestureBtn) {
    gestureBtn.addEventListener('click', async () => {
      if (!app.engine || app.introPlaying || app.gestureBusy || app.switching) return;
      app.gestureResumePending = false;
      app.gestureBusy = true;
      gestureBtn.setAttribute('aria-busy', 'true');
      try {
        const controller = await ensureGesture();
        if (!controller || !app.engine) return;
        if (controller.active || controller.busy) {
          disableGesture();
          return;
        }
        const ok = await controller.enable();
        if (!ok && app.engine) renderGestureUi(controller.getState());
        if (ok && controller.active) {
          /* The preview lives under LIVE TELEMETRY: make sure that column is
             open so enabling gesture always brings the window into view. */
          if (document.documentElement.getAttribute('data-hud') !== 'on') setHudOpen(true);
          renderGestureUi(controller.getState());
        }
      } catch (err) {
        renderGestureUi(gestureIdleInfo());
        setText('gesture-status', '鎵嬪娍妯″潡鍔犺浇澶辫触 路 鍙噸璇曟垨浣跨敤鎸夐挳 / 璇煶');
        if (window.console && console.error) console.error('[particle-lab] gesture', err);
      } finally {
        app.gestureBusy = false;
        gestureBtn.removeAttribute('aria-busy');
      }
    });
  }
  if (previewToggle) {
    previewToggle.addEventListener('click', () => {
      setGestureView(app.gestureView === 'hidden' ? 'particles' : 'hidden');
    });
  }
  const explodeToggle = $('gesture-explode');
  if (explodeToggle) {
    explodeToggle.addEventListener('click', () => {
      if (!app.engine || app.mode !== 'pavilion' || app.introPlaying) return;
      app.gestureExplode = !app.gestureExplode;
      if (app.gesture && typeof app.gesture.setExplodeMode === 'function') {
        app.gesture.setExplodeMode(app.gestureExplode);
      }
      const latest = app.gesture ? app.gesture.getState() : gestureIdleInfo();
      renderGestureUi(latest);
      if (app.engine && typeof app.engine.setDecompose === 'function') {
        app.gestureZoomDirection = '';
        renderDecomposeUi();
      }
      setCommandStatus(app.gestureExplode
        ? 'EXPLODE 瑙ｆ瀯妯″紡宸插紑鍚?路 浠呭弻鎵嬫媺寮€鍒嗚В / 鍚堟嫝閲嶇粍锛涘叧闂悗鎭㈠鍘熸湁鎵嬪娍'
        : 'EXPLODE 瑙ｆ瀯妯″紡宸插叧闂?路 宸叉仮澶嶅師鏈夋墜鍔匡紝鍒嗚В鐘舵€佷繚鎸佷笉鍙?);
    });
  }
  if (voiceBtn) voiceBtn.addEventListener('click', () => { onVoiceButton(); });
  if (voiceConsentOk) voiceConsentOk.addEventListener('click', () => { confirmVoiceConsent(); });
  if (voiceConsentCancel) voiceConsentCancel.addEventListener('click', cancelVoiceConsent);
  const themeBtn = $('lab-theme-toggle');
  if (themeBtn) themeBtn.addEventListener('click', toggleLabTheme);
  const coverEnter = $('cover-enter');
  if (coverEnter) coverEnter.addEventListener('click', () => { enterCover(); });
  if (app.cover) {
    document.querySelectorAll('.pl-brand, .pl-nav a').forEach((link) => {
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href') || '';
        let url;
        try { url = new URL(href, location.href); } catch (err) { return; }
        if (url.origin !== location.origin) return;
        if (/(^|\/)index\.html$/i.test(url.pathname) || /\/$/.test(url.pathname)) {
          event.preventDefault();
          if (link.closest && link.closest('.pl-nav')) enterCover();
          return;
        }
        try {
          if (window.parent !== window && window.parent.HJ_SHELL &&
              typeof window.parent.HJ_SHELL.open === 'function') {
            event.preventDefault();
            window.parent.HJ_SHELL.open(url.pathname + url.search + url.hash);
          }
        } catch (err) { /* fall back to target="_top" */ }
      });
    });
  }
  document.addEventListener('hj:skinchange', syncSkinMode, { signal: app.lifecycle.signal });
  /* page-shell 鍦ㄩ椤典笂鏂规墦寮€绔欏唴 iframe 鏃讹紝瀹夸富鏂囨。浠嶆槸 visible锛?     璁╁敮涓€鐨勭矑瀛愬満闅忓３鍐呴〉闈㈡殏鍋?鎭㈠锛岄伩鍏嶅悗鍙版寔缁覆鏌撱€?*/
  function pauseEmbeddedMedia() {
    if (app.engine && typeof app.engine.pause === 'function') app.engine.pause();
    /* A covered tab must not keep the camera, microphone, worker or model
       alive. Remember an active camera so re-entry restores it once. */
    rememberGestureForReturn();
    disposeGesture();
    disposeVoice();
  }
  document.addEventListener('hj:shell', (event) => {
    const hidden = !!(event.detail && event.detail.hidden);
    if (hidden) {
      pauseEmbeddedMedia();
    } else if (typeof app.engine.resume === 'function') {
      app.engine.resume();
      void resumeGestureOnce();
    }
  }, { signal: app.lifecycle.signal });
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.origin !== location.origin || !event.data) return;
    if (event.data.type === 'hj-shell') {
      if (event.data.hidden) {
        pauseEmbeddedMedia();
      } else if (app.engine && typeof app.engine.resume === 'function') {
        app.engine.resume();
        void resumeGestureOnce();
      }
    }
  }, { signal: app.lifecycle.signal });
  /* V1.2 鈥?decomposition controls + command bar. All listeners live on the
     page lifecycle signal and vanish when the particle lab unmounts. */
  const partControls = $('part-controls');
  if (partControls) {
    partControls.addEventListener('click', (event) => {
      if (!app.engine) return;
      const target = event.target instanceof Element ? event.target.closest('button[data-part]') : null;
      if (!target) return;
      const part = Number(target.dataset.part);
      const info = app.engine.decomposeInfo();
      if (Number(info.focus) === part) app.engine.clearDecomposeSelection();
      else app.engine.setDecompose({ focus: part, isolate: info.isolate });
      renderDecomposeUi();
    }, { signal: app.lifecycle.signal });
  }
  const decompRange = $('decomp-range');
  if (decompRange) {
    decompRange.addEventListener('input', () => {
      if (!app.engine) return;
      app.engine.setDecompose({ amount: Number(decompRange.value) / 100 });
      setText('decomp-value', Math.round(Number(decompRange.value)) + '%');
      renderDecomposeUi();
    }, { signal: app.lifecycle.signal });
  }
  const decompIsolate = $('decomp-isolate');
  if (decompIsolate) {
    decompIsolate.addEventListener('change', () => {
      if (!app.engine) return;
      app.engine.setDecompose({ isolate: decompIsolate.checked });
      renderDecomposeUi();
    }, { signal: app.lifecycle.signal });
  }
  const decompReset = $('decomp-reset');
  if (decompReset) {
    decompReset.addEventListener('click', () => {
      if (!app.engine) return;
      app.engine.interact('resetDecompose');
      renderDecomposeUi();
    }, { signal: app.lifecycle.signal });
  }
  const commandForm = $('command-form');
  const commandInput = $('command-input');
  if (commandForm && commandInput) {
    commandForm.addEventListener('submit', (event) => {
      event.preventDefault();
      runCommandText(commandInput.value);
    }, { signal: app.lifecycle.signal });
    commandInput.addEventListener('input', () => {
      if (app.spatialPending) clearSpatialPending();
      syncCommandButtons();
    }, { signal: app.lifecycle.signal });
  }
  const commandConfirm = $('command-confirm');
  if (commandConfirm) {
    commandConfirm.addEventListener('click', () => confirmSpatialPending(), { signal: app.lifecycle.signal });
  }
  const commandCancel = $('command-cancel');
  if (commandCancel) {
    commandCancel.addEventListener('click', () => cancelSpatialPending(), { signal: app.lifecycle.signal });
  }
  setCommandStatus(commandDefaultText());
  syncCommandButtons();

  renderGestureUi(app.gesture ? app.gesture.getState() : gestureIdleInfo());
  renderVoiceUi();
  initDockMetrics();

  /* Leaving the page / tab (or switching page) must never leave the camera
     track or the inference worker alive. */
  window.addEventListener('pagehide', disposeGesture, { signal: app.lifecycle.signal });
  window.addEventListener('pagehide', disposeVoice, { signal: app.lifecycle.signal });
  window.addEventListener('pagehide', (event) => {
    app.intro?.pageHide(event.persisted);
    if (!event.persisted) app.intro = null;
  }, { signal: app.lifecycle.signal });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      setIntroUi(false, app.mode === 'terrain' && !reduceMotion);
      renderSceneUi();
    }
  }, { signal: app.lifecycle.signal });
  document.addEventListener('visibilitychange', () => {
    if (app.disposed) return;
    if (document.hidden) {
      rememberGestureForReturn();
      disposeGesture();
      disposeVoice();
    } else {
      void resumeGestureOnce();
    }
  }, { signal: app.lifecycle.signal });
  if (window.matchMedia) {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = (event) => {
      reduceMotion = event.matches;
      if (reduceMotion && app.intro?.playing) skipIntro();
      setIntroUi(false, app.mode === 'terrain' && !reduceMotion);
      renderChristmasHud();
    };
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', onMotion, { signal: app.lifecycle.signal });
    }
  }

  // The city picker owns Escape. Check it before its input closes on bubbling.
  if (standaloneLab) {
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229 || app.disposed || app.mode === 'christmas') return;
      if (e.repeat) {
        e.stopPropagation();
        return;
      }
      const dock = $('mode-dock');
      const expanded = document.documentElement.dataset.dock === 'open';
      const detail = dock.querySelector('details[open]:focus-within') || dock.querySelector('details[open]');
      const sideFocused = document.activeElement?.closest('#pl-hud, #hud-toggle, #urban-panel, #urban-edit-toggle');
      if (document.querySelector('#city-panel:not([hidden])')) {
        document.querySelector('#city-panel .city-panel__close')?.click();
        $('loc-switch').focus();
      } else if (app.focused) {
        setLabFocus(false);
      } else if (head?.classList.contains('nav-open')) {
        navToggle?.click();
      } else if (app.introPlaying) {
        return;
      } else if (expanded && !$('voice-consent').hidden) {
        cancelVoiceConsent();
        $('voice-btn').focus();
      } else if (app.urbanPanelOpen && (!expanded || sideFocused)) {
        urbanEditToggle.click();
        urbanEditToggle.focus();
      } else if (!$('pl-hud').hidden && (!expanded || sideFocused)) {
        const telemetry = $('hud-details');
        if (telemetry.open) {
          telemetry.open = false;
          telemetry.querySelector('summary').focus();
        } else {
          setHudOpen(false);
          hudToggle.focus();
        }
      } else if (expanded && detail) {
        detail.open = false;
        detail.querySelector('summary')?.focus();
      } else if (expanded) {
        setDockOpen(false);
        dockToggle.focus();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true, signal: app.lifecycle.signal });
  }
  const onKey = (e) => {
    if (app.disposed || !app.engine) return;
    if (app.switching) return;
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (standaloneLab && app.mode !== 'christmas') {
      if (e.isComposing || e.keyCode === 229 || e.target?.isContentEditable || e.defaultPrevented) return;
      if (e.code === 'KeyF') {
        e.preventDefault();
        if (!e.repeat) setLabFocus(!app.focused);
        return;
      }
      if (tag === 'summary' && e.code === 'Space') return;
    }
    if (app.introPlaying) {
      if (e.code === 'Escape') skipIntro();
      return;
    }
    if (!e.repeat && ['KeyQ', 'KeyE', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
      cycleGroupModel(e.code === 'KeyQ' || e.code === 'ArrowLeft' ? -1 : 1, 'keyboard');
      return;
    }
    if (!e.repeat && e.code === 'KeyA') {
      e.preventDefault();
      toggleAutoTour();
      return;
    }
    if (app.mode === 'terrain' && !e.repeat && ['KeyR', 'KeyT'].includes(e.code)) {
      setScene(e.code === 'KeyR' ? 'REGION' : 'TERRAIN');
      return;
    }
    if (app.mode === 'terrain' && !e.repeat && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
      e.preventDefault();
      app.engine?.interact(e.code === 'ArrowUp' ? 'sceneNext' : 'scenePrev');
      return;
    }
    if (app.mode === 'christmas') {
      if (!e.repeat && e.code === 'Escape') {
        if (app.xmasBoardOpen) {
          e.preventDefault();
          closeChristmasBoard(true);
          return;
        }
        const blessing = $('christmas-blessing');
        if (blessing && !blessing.hidden) {
          e.preventDefault();
          dismissChristmasBlessing();
          return;
        }
        if (app.xmasImmersive) {
          e.preventDefault();
          setXmasImmersive(false);
          renderChristmasHud();
          return;
        }
      }
      if (!e.repeat && e.code === 'KeyI') {
        e.preventDefault();
        app.engine.replayChristmasIntro?.();
        setText('tier-note', 'CHRISTMAS 路 鐐逛寒寮€鍦?);
        renderChristmasHud();
        return;
      }
      if (!e.repeat && /^Digit[1-5]$/.test(e.code)) {
        e.preventDefault();
        void switchChristmasTreeFx(Number(e.code.slice(5)) - 1);
        return;
      }
      if (!e.repeat && e.code === 'KeyT') {
        e.preventDefault();
        void switchChristmasThemeFx();
        return;
      }
      if (!e.repeat && (e.code === 'KeyF' || e.code === 'KeyX')) {
        e.preventDefault();
        app.xmasBurstAt = performance.now();
        app.engine.christmasBurst();
        renderChristmasHud();
        return;
      }
    }
    if (e.code === 'Digit1') setPreset('clear', true);
    else if (e.code === 'Digit2') setPreset('clouds', true);
    else if (e.code === 'Digit3') setPreset('rain', true);
    else if (e.code === 'Digit4') setPreset('snow', true);
    else if (e.code === 'Digit5') setPreset('storm', true);
    else if (e.code === 'Digit6') setPreset('fog', true);
    else if (e.code === 'KeyL') loadLive(true);
    else if (e.code === 'KeyM' && !e.repeat) switchModel(nextTopModelId(app.model, 1), true);
    else if (e.code === 'KeyU' && !e.repeat) switchModel('urban', true);
    else if (e.code === 'KeyD') {
      setHudOpen(document.documentElement.getAttribute('data-hud') === 'off');
    }
    else if (e.code === 'Escape' && app.engine) app.engine.holdEnd();
    else if (e.code === 'Space' && e.target !== hold && !e.repeat && app.engine) {
      if (tag !== 'button' && tag !== 'a') {
        e.preventDefault();
        app.engine.holdStart();
      }
    }
  };
  const onKeyUp = (e) => {
    if (app.disposed) return;
    if (e.code === 'Space' && app.engine && e.target !== hold) {
      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag !== 'button' && tag !== 'a') {
        e.preventDefault();
        app.engine.holdEnd();
      }
    }
  };
  document.addEventListener('keydown', onKey, { signal: app.lifecycle.signal });
  document.addEventListener('keyup', onKeyUp, { signal: app.lifecycle.signal });
}

async function boot() {
  const canvas = $('field-canvas');
  const initial = {};
  document.documentElement.setAttribute('data-cover', app.cover ? '1' : '0');
  const coverEnter = $('cover-enter');
  if (coverEnter) coverEnter.hidden = !app.cover;
  app.city = currentCity();
  syncSkinMode();
  applyModeCopy(app.mode);
  setModeButtons();
  if (query.has('model') || query.has('mode') || query.has('form')) {
    /* app.model is the registry id (string); updateModelUrl expects the model
       record. Passing the string wrote ?model=undefined&mode=undefined. */
    const activeModel = modelFor(app.model);
    if (activeModel) updateModelUrl(activeModel);
  }
  paintWeather(initial, 'SYNC 路 Open-Meteo');
  setActiveWeather('live');
  setText('forecast-place', cityLabel(app.city));
  document.addEventListener('hj:citychange', onCityChange, { signal: app.lifecycle.signal });
  window.addEventListener('storage', e => {
    if (app.disposed) return;
    if (e.key === 'hj-theme-v2' || e.key === null) syncSkinMode();
    if (e.key === window.HJ_WEATHER?.STORE_KEY) onCityChange();
    else if (e.key === window.HJ_WEATHER?.snapshotKey && app.active === 'live') loadLive(false);
  }, { signal: app.lifecycle.signal });
  window.addEventListener('hj:langchange', () => {
    if (app.disposed) return;
    applyModeCopy(app.mode);
    paintWeather(app.lastEnv || initial, $('wx-source').textContent);
    setText('forecast-place', cityLabel(app.city));
    renderGestureUi(app.gesture?.getState() || gestureIdleInfo());
    renderVoiceUi();
    if (app.voiceUi.phase === 'consent') showVoiceConsent(app.voiceUi.consent, app.voice?.state.localStatus);
    if (app.forecast.length) renderForecast(app.forecast);
  }, { signal: app.lifecycle.signal });

  /* V8.3.8 鈥?install every control listener before the WebGL engine starts.
     A slow CDN, a pending init or a context failure can no longer leave the
     header, theme, language, city, gesture and voice entries without handlers. */
  bindControls();
  renderUrbanHud();

  if (!window.WebGL2RenderingContext) {
    showFallback('姝ゆ祻瑙堝櫒娌℃湁 WebGL2銆傜矑瀛愰洉濉戦渶瑕佺‖浠?WebGL2 鐢诲竷銆?);
    return;
  }

  try {
    researchButton($('scene-switch'), false);
    await startEngine(null);
    renderSceneUi();
    syncSkinMode();
    if (app.mode === 'terrain' && !reduceMotion && !app.cover) {
      /* Let the loader fade first so the first act is not hidden behind it. */
      const owner = app.engine;
      setTimeout(() => {
        if (app.disposed || document.hidden || owner !== app.engine || app.introPlaying || app.sceneTransitioning || app.scene !== 'TERRAIN') return;
        if (!playIntro(false)) setIntroUi(false, !!app.engine && !reduceMotion);
      }, 700);
    } else {
      setIntroUi(false, false);
    }

    /* Live weather is a quiet enrichment: the preview shape is already
       complete, so a blocked network never leaves the piece blank. */
    if (previewWx) setPreset(previewWx, true);
    else setTimeout(() => { if (!app.disposed && !app.liveSeq) loadLive(false); }, 450);
  } catch (err) {
    if (app.engine) {
      try { app.engine.dispose(); } catch (disposeError) { /* best effort */ }
      app.engine = null;
    }
    const message = err && err.message === 'WEBGL2_UNAVAILABLE'
      ? '鏃犳硶鍒涘缓 WebGL2 鐢诲竷銆傝妫€鏌ユ祻瑙堝櫒纭欢鍔犻€熻缃€?
      : '绮掑瓙寮曟搸鏈兘鍚姩锛? + (err && err.message ? err.message : 'unknown') + '锛夈€?;
    showFallback(message);
    if (window.console && console.error) console.error('[particle-lab]', err);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
