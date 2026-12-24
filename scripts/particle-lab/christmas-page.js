/* christmas-page.js — standalone Christmas Limited experience controller (v=9016).
Owns ONLY the standalone page: the particle engine keeps the single rAF,
the sky layer is drawn from its onRenderFrame hook, and no root cover,
weather pipeline or theme controller is imported. */

/* v9016 — the HD WebGL engine is imported on demand inside boot(), after the
   CSS horizon/sky and controls have painted. Only the tiny page graph is
   preloaded; the engine's heavy dependency graph is never fetched ahead of
   that first paint. */
import { CHRISTMAS_TREES, CHRISTMAS_GIFTS } from './christmas.js?v=9016';
import { createChristmasSky } from './christmas-sky.js?v=9016';

const VERSION = '9016';
const COMFORT_PREFS_KEY = 'hform.christmas.comfort.v1';
const FROST_LEVELS = [1, 1.35, 0.55];
const FROST_TITLE_KEYS = ['frostOn', 'frostStrong', 'frostLight'];
const editionYear = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: 'Asia/Shanghai' }).format(new Date());
const BGM_SRC = new URL('../../assets/audio/christmas-bgm.mp3', import.meta.url).href;
const BGM_LEVEL = 0.22;
const BGM_FADE_IN = 1800;
const BGM_FADE_OUT = 1000;
const REPLAY_DELAY_BURST = 300;
const MEMORY_DB_NAME = 'hform-christmas-local';
const MEMORY_DB_STORE = 'memories';
const MEMORY_LS_KEY = 'hform.christmas.memories.v1';
const MEMORY_MAX_EDGE = 1024;
const MEMORY_JPEG_QUALITY = 0.8;
const MEMORY_MAX_FILE = 24 * 1024 * 1024;

const TEXT = {
  zh: {
    edition: '圣诞限定', hudHint: '显示或隐藏 HUD', treeToggle: '树形', treeHint: '打开五树与主题面板',
    musicHint: '开启背景音乐', music: '音乐', merrySub: '圣诞限定 · ' + editionYear, liveEdition: '限定现场',
    lede: '让每一粒光，都落在愿望上。', opening: '开场', treeNow: '当前树形', particles: '星火粒子', autoNext: '自动巡游',
    atlasTitle: '五棵圣诞树',
    tree0: '经典螺旋树', tree0en: 'CLASSIC SPIRAL', tree1: '松针雪松', tree1en: 'SNOW CEDAR',
    tree2: '彩灯脉冲树', tree2en: 'PULSE LIGHTS', tree3: '星顶礼物树', tree3en: 'STAR & GIFTS', tree4: '极光雪夜树', tree4en: 'AURORA NIGHT',
    themesLabel: '极光配色', themeBorealis: '极光青', themeEmber: '鎏金星河', themeRose: '冰玫极夜',
    autoOn: '30 秒自动巡游 · 开启', autoOff: '30 秒自动巡游 · 关闭', autoReduced: '减少动态 · 自动巡游已停用',
    atlasHint: 'Q / E、方向键、滚轮或拖拽切换树形；自动巡游默认关闭，开启后 30 秒巡游，手动切换后重新计时。',
    interactHint: '拖拽环绕 · 点击金盒 · 轻触金饰 · 轻叩木屋',
    replay: '点亮圣诞树', replayAlt: '/ 重播', skipIntro: '跳过开场', introSkipped: '已跳过开场，进入雪夜。', burst: '星雪爆发', wishes: '留言板', gesture: '手势',
    blessingTitle: '礼物已打开', blessingSign: '圣诞限定 · ' + editionYear,
    wishTitle: '把愿望留在雪夜里', wishHint: '写下愿望，它会被挂上圣诞树，并只保存在这台设备。', nickLabel: '昵称（可选）',
    nickPlaceholder: '留下称呼（可选）', wishLabel: '愿望', wishPlaceholder: '写下一句温暖的愿望…', wishSubmit: '点亮愿望',
    mirrorHint: '食指伸直移动光标 · 弯曲食指点击 · 其他三指收拢；张掌展开 / 握拳聚合 / 挥手换树 / 双手缩放', gestureOn: '手势已开启', gestureOff: '手势', musicOn: '关闭背景音乐', musicOff: '开启背景音乐',
    frostShort: '霜冻', snowShort: '雪量', shakeShort: '摇树', muteShort: '静音',
    frostOn: '霜冻强度：通透（点击加浓）', frostStrong: '霜冻强度：浓霜（点击减淡）', frostLight: '霜冻强度：轻霜（点击恢复）',
    snowOn: '雪量：丰雪（点击减弱）', snowOff: '雪量：轻雪（点击恢复）', muteOff: '静音提示音效', muteOn: '提示音效已静音（点击恢复）',
    shake: '轻摇圣诞树：落雪、铃音和玫瑰', shakeDone: '雪落下来了，许个愿吧。',
    introPlaying: '开场进行中，稍候即可切换树形。', treeChanged: '树形已切换。', themeChanged: '极光配色已切换。',
    autoChanged: '自动巡游状态已更新。', burstDone: '星雪已绽放。', introReplayed: '圣诞开场已重新点亮。',
    gestureRequest: '正在请求摄像头…', gestureLoading: '正在加载手势识别…', gestureActive: '手势已开启',
    gestureWaiting: '手势已开启 · 请把手放入画面', gestureUnsupported: '此环境不支持摄像头手势', gestureDenied: '摄像头未授权，手势不可用',
    gestureError: '手势不可用 · 可再次点击重试', gestureStopped: '手势已关闭', gestureNoHand: '未检测到手',
    poseOpen: '张开手掌 · 星系展开', poseFist: '握拳聚合 · 快速轻弹', poseV: 'V 手势 · 切换树形', poseTwo: '双手捏合 · 缩放视角', poseRotate: '移动 · 旋转', posePoint: '食指瞄准 · 弯指点击', poseGone: '等待识别',
    pointerMove: '食指移动 · 对准物品', pointerClick: '弯曲食指 · 点击', pointerDwell: '保持弯指 · 松开取消', pointerRelease: '松开食指 · 可再次点击',
    pointerGift: '弯指 · 打开礼盒', pointerOrnament: '弯指 · 轻触金饰', pointerMemory: '弯指 · 查看回忆', pointerWish: '弯指 · 读愿望星',
    pointerCabin: '弯指 · 进入木屋', pointerCabinDoor: '弯指 · 开关木门', pointerCabinWindow: '弯指 · 切换窗景',
    pointerSnowman: '弯指 · 轻碰雪人', pointerLantern: '弯指 · 点亮或熄灭路灯', pointerBarrel: '弯指 · 点燃礼花桶',
    pointerFence: '弯指 · 拨响雪栅', pointerApple: '弯指 · 转动平安果',
    cabin: '林间木屋', cabinClose: '关上门，回到雪夜', cabinEyebrow: 'THE FOREST KEEP', cabinTitle: '推门，坐近炉火',
    cabinLede: '雪落在屋顶，窗内留着一盏为你亮起的灯。', cabinWishHint: '小屋替你保管今夜的愿望。', cabinWish: '把愿望留在壁炉边',
    cabinFire: '炉火正暖', cabinTree: '一棵小小的树', cabinOpen: '轻叩木屋，门后藏着炉火。',
    idleFist: '等待识别 · 0 手',
    wishNeedNick: '请先写下昵称。', wishNeedText: '请写下一句愿望。', wishTooLong: '昵称最多 12 字，愿望最多 80 字。', wishAdded: '愿望已点亮，正飞向树梢。',
    wishEmpty: '还没有愿望。点亮第一颗，让它成为今夜的星。', wishAnonymous: '匿名旅人', wishMine: '我的愿望',
    wishLocalNote: '仅保存在此设备', wishDelete: '擦去这颗星', wishDeleteAgain: '再点一次，确认擦去', wishDeleted: '已擦去这颗星。',
    wishNeedWait: '上一颗星还在飞向树梢…', wishCode: 'WISH',
    topicLove: '爱与陪伴', topicDream: '梦想与勇气', topicLuck: '好运与重逢', topicWarmth: '炉火与暖意', topicFriendship: '相逢与知己', topicCourage: '勇气与新生', topicWonder: '童心与奇遇', topicHome: '归途与团圆', giftOpened: '已收到这份祝福', giftAgain: '再拆一次 · 换一句祝福',
    poster: '生成贺卡', posterClose: '关闭贺卡面板', posterTitle: '把极夜，寄给想念的人',
    posterIntro: '此刻的圣诞树、灯火与一句祝福，将留在你的私藏贺卡里。',
    posterName: '署名', posterOptional: '选填', posterNamePlaceholder: '你的名字 / Your name', posterMessage: '祝福',
    posterMessagePlaceholder: '写一句留给这个冬夜的话…', posterStyle: '版式', posterVertical: '竖版', posterSquare: '方形',
    posterMake: '留住这一刻', posterMaking: '正在留住这一刻…', posterSave: '保存 PNG', posterShare: '分享', posterCopy: '复制链接',
    posterCopied: '链接已复制。', posterCopyFailed: '链接未能复制，请手动复制地址栏地址。', posterUnsupported: '此浏览器不支持下载，请长按图片保存。',
    posterShared: '已交给系统分享。', posterShareCancel: '已取消分享。', posterShareFailed: '分享未能完成，可保存图片后再分享。',
    posterEmpty: '贺卡画面还没有准备好，请稍候再试。', posterFailed: '没能留住这一刻，请重试。', posterReady: '贺卡已生成。', posterSaved: '贺卡已保存。',
    posterAlt: 'HJ.FORM AURORA NOËL 圣诞贺卡', posterNoShare: '长按图片可保存或分享。', posterDefaultName: 'HJ.FORM',
    posterDefaultMsg: '愿你被冬夜的灯火温柔以待。', posterEdition: 'AURORA NOËL · 圣诞限定', posterLine: '极光之下，万物静候圣诞。',
    wishSample1: '愿所念之人，平安喜乐。', wishSample2: '希望明年的今天，我们还在彼此身旁。', wishSample3: '冬天很冷，但这里的光很暖。',
    sampleNick1: '雪夜旅人', sampleNick2: '一颗小星星', sampleNick3: '北极来信',
    memoryTitle: '留住这一刻', memoryIntro: '轻点星系里的拍立得，把它换成你的照片与一句话。照片只在这台设备上处理。',
    memoryCaptionLabel: '写下这张照片的故事', memoryCaptionPlaceholder: '给这段回忆写一句话…',
    memoryUpload: '上传 / 更换照片', memorySave: '保存回忆', memoryDelete: '删除照片', memoryReset: '恢复默认',
    memoryNote: '纯本地保存 · 自动压缩至最长边 1024px 的 JPEG · 不上传服务器', memoryImageAlt: '本地记忆照片',
    memoryEmptyHint: '还没有照片 · 上传一张，或先写下这一刻。', memoryCompress: '正在压缩照片…',
    memoryReady: '照片已就绪，点击“保存回忆”让它留在拍立得上。', memorySaving: '正在保存到本机…',
    memorySaved: '回忆已保存在这台设备。', memorySaveFailed: '保存失败，请检查浏览器本地存储空间后重试。',
    memoryBadType: '请选择图片文件（JPG / PNG / WebP 等）。', memoryTooLarge: '这个文件太大，请选择 24MB 以内的图片。',
    memoryDecodeFailed: '无法读取这张图片，请换一张再试。', memoryPhotoRemoved: '照片已移除；恢复默认可清除整张记忆卡。',
    memoryRemoveFailed: '移除失败，请稍后重试。', memoryResetDone: '已恢复默认拍立得。',
    memoryStoredLocal: '浏览器数据库不可用，已改用本地降级存储。',
    memoryFallback1: '愿冬夜的灯火，照亮每一个归途。', memoryFallback2: '愿所有想念，都在今夜有回音。',
    memoryFallback3: '把这一刻的星光，留给明年的自己。', memoryFallback4: '雪落无声，愿心里常有暖灯。',
    memoryFallback5: '愿远方的你，也被温柔以待。', memoryFallback6: '愿新的一年，仍有星光为伴。',
    now: '刚刚', loadingEngine: '正在加载星夜渲染引擎…', loadingSlow: '网络有点慢，仍在加载星夜渲染引擎，请稍候…',
    loadedError: '圣诞舞台暂时无法点亮，请刷新页面重试。', lost: '渲染上下文已丢失，请刷新页面重建粒子场。'
  },
  en: {
    mirrorHint: 'Point with a straight index finger to move · curl it to click · keep other three folded. Open / fist / sweep / two hands still work.',
    edition: 'Christmas Limited', hudHint: 'Show or hide the HUD', treeToggle: 'Trees', treeHint: 'Open the five trees and palettes panel',
    musicHint: 'Play background music', music: 'Music', merrySub: 'Christmas Limited · ' + editionYear, liveEdition: 'Limited event',
    frostShort: 'Frost', snowShort: 'Snow', shakeShort: 'Shake', muteShort: 'Mute',
    frostOn: 'Frost: clear (click for more)', frostStrong: 'Frost: heavy (click to lighten)', frostLight: 'Frost: light (click to restore)',
    snowOn: 'Snowfall: full (click to lighten)', snowOff: 'Snowfall: light (click to restore)', muteOff: 'Mute sound effects', muteOn: 'Sound effects muted (click to restore)',
    shake: 'Shake the tree — snow, chimes and roses', shakeDone: 'Snow is falling. Make a wish.',
    lede: 'Let every spark of light land on a wish.', opening: 'Opening', treeNow: 'Current tree', particles: 'Particles', autoNext: 'Auto tour',
    atlasTitle: 'Five Christmas Trees',
    tree0: 'Classic Spiral', tree0en: 'CLASSIC SPIRAL', tree1: 'Snow Cedar', tree1en: 'SNOW CEDAR',
    tree2: 'Pulse Lights', tree2en: 'PULSE LIGHTS', tree3: 'Star & Gifts', tree3en: 'STAR & GIFTS', tree4: 'Aurora Night', tree4en: 'AURORA NIGHT',
    themesLabel: 'Aurora palette', themeBorealis: 'Borealis', themeEmber: 'Golden Embers', themeRose: 'Rose Polar',
    autoOn: '30s auto tour · on', autoOff: '30s auto tour · off', autoReduced: 'Reduced motion · auto tour off',
    atlasHint: 'Press Q / E, arrow keys, scroll or use gestures to switch trees. Auto tour is off by default; when enabled it advances every 30s and restarts on a manual switch.',
    interactHint: 'Drag to orbit · Click a gift · Tap a charm · Knock on the cabin',
    replay: 'Light the tree', replayAlt: '/ Replay', skipIntro: 'Skip intro', introSkipped: 'Opening skipped — welcome to the winter night.', burst: 'Starlight burst', wishes: 'Wishes', gesture: 'Gesture',
    blessingTitle: 'A gift is open', blessingSign: 'Christmas Limited · ' + editionYear,
    wishTitle: 'Leave a wish in the snow', wishHint: 'Write a wish and it will join the tree. It is saved only on this device.', nickLabel: 'Name (optional)',
    nickPlaceholder: 'How should we call you? (optional)', wishLabel: 'Wish', wishPlaceholder: 'Write one warm wish…', wishSubmit: 'Light the wish',
    gestureOn: 'Gesture is on', gestureOff: 'Gesture', musicOn: 'Turn background music off', musicOff: 'Play background music',
    introPlaying: 'Opening in progress — trees unlock when it finishes.', treeChanged: 'Tree changed.', themeChanged: 'Palette changed.',
    autoChanged: 'Auto tour updated.', burstDone: 'A starlight burst.', introReplayed: 'The Christmas opening is replaying.',
    gestureRequest: 'Requesting camera…', gestureLoading: 'Loading hand tracking…', gestureActive: 'Gesture is on',
    gestureWaiting: 'Gesture is on · place your hand in view', gestureUnsupported: 'Camera gestures are not supported here', gestureDenied: 'Camera permission denied · gesture unavailable',
    gestureError: 'Gesture unavailable · tap again to retry', gestureStopped: 'Gesture off', gestureNoHand: 'No hand detected',
    poseOpen: 'Open palm · galaxy unfolds', poseFist: 'Fist gathers · quick flick bursts', poseV: 'V sign · switch tree', poseTwo: 'Two-hand pinch · zoom view', poseRotate: 'Move · rotate', posePoint: 'Index aims · curl to click', poseGone: 'Waiting',
    pointerMove: 'Move index finger · aim at an object', pointerClick: 'Curl index finger · click', pointerDwell: 'Hold the curl · release to cancel', pointerRelease: 'Straighten index finger · click again',
    pointerGift: 'Curl to open the gift', pointerOrnament: 'Curl to ring the charm', pointerMemory: 'Curl to view the memory', pointerWish: 'Curl to read a wish star',
    pointerCabin: 'Curl to enter the cabin', pointerCabinDoor: 'Curl to open or close the door', pointerCabinWindow: 'Curl to change the window glow',
    pointerSnowman: 'Curl to nudge the snowman', pointerLantern: 'Curl to switch the lantern', pointerBarrel: 'Curl to spark the firework barrel',
    pointerFence: 'Curl to sweep the snow fence', pointerApple: 'Curl to spin the ruby apple',
    cabin: 'The forest keep', cabinClose: 'Close the door and return to the snow', cabinEyebrow: 'THE FOREST KEEP', cabinTitle: 'Step in, draw near the fire',
    cabinLede: 'Snow on the roof, a lamp left burning for you behind the glass.', cabinWishHint: 'The cabin keeps tonight’s wish for you.', cabinWish: 'Leave a wish by the hearth',
    cabinFire: 'The hearth is warm', cabinTree: 'A little tree within', cabinOpen: 'Knock on the cabin — a fire waits inside.',
    idleFist: 'Waiting · 0 hands',
    wishNeedNick: 'Please add a name first.', wishNeedText: 'Please write a wish.', wishTooLong: 'Name up to 12 characters; wish up to 80.', wishAdded: 'Your wish is lit — it is rising to the treetop.',
    wishEmpty: 'No wishes yet. Light the first star in the snow.', wishAnonymous: 'Anonymous traveller', wishMine: 'My wish',
    wishLocalNote: 'Saved only on this device', wishDelete: 'Erase this star', wishDeleteAgain: 'Tap again to erase', wishDeleted: 'The star has been erased.',
    wishNeedWait: 'The last star is still rising…', wishCode: 'WISH',
    topicLove: 'Love & belonging', topicDream: 'Dreams & courage', topicLuck: 'Luck & reunion', topicWarmth: 'Firelight & warmth', topicFriendship: 'Together & kindred', topicCourage: 'Courage & renewal', topicWonder: 'Wonder & play', topicHome: 'Homecoming & reunion', giftOpened: 'Blessing received', giftAgain: 'Unwrap again · another blessing',
    poster: 'Make a card', posterClose: 'Close card maker', posterTitle: 'Send the polar night to someone you miss',
    posterIntro: 'The tree, the lights and one blessing from this moment, kept in your own Christmas card.',
    posterName: 'Signature', posterOptional: 'optional', posterNamePlaceholder: 'Your name', posterMessage: 'Blessing',
    posterMessagePlaceholder: 'Leave a line for this winter night…', posterStyle: 'Format', posterVertical: 'Portrait', posterSquare: 'Square',
    posterMake: 'Keep this moment', posterMaking: 'Keeping this moment…', posterSave: 'Save PNG', posterShare: 'Share', posterCopy: 'Copy link',
    posterCopied: 'Link copied.', posterCopyFailed: 'Could not copy the link — copy the address bar URL manually.', posterUnsupported: 'Download is unavailable here; press and hold the image to save it.',
    posterShared: 'Handed to the system share sheet.', posterShareCancel: 'Sharing cancelled.', posterShareFailed: 'Sharing did not finish — save the card and share the image instead.',
    posterEmpty: 'The card is not ready yet. Please try again in a moment.', posterFailed: 'Could not capture this moment. Please try again.', posterReady: 'Your card is ready.', posterSaved: 'Your card has been saved.',
    posterAlt: 'HJ.FORM AURORA NOËL Christmas card', posterNoShare: 'Press and hold the image to save or share.', posterDefaultName: 'HJ.FORM',
    posterDefaultMsg: 'May the lights of the winter night be gentle with you.', posterEdition: 'AURORA NOËL · CHRISTMAS LIMITED', posterLine: 'Under the aurora, all things wait for Christmas.',
    wishSample1: 'May everyone you love be safe and joyful.', wishSample2: 'Hope we are still beside each other this time next year.', wishSample3: 'Winter is cold, but the light here is warm.',
    sampleNick1: 'Snowbound', sampleNick2: 'A little star', sampleNick3: 'Post from the North',
    memoryTitle: 'Keep this moment', memoryIntro: 'Tap a polaroid in the galaxy and make it yours with a photo and a few words. Photos are handled only on this device.',
    memoryCaptionLabel: 'Write the story behind this photo', memoryCaptionPlaceholder: 'Leave a line for this memory…',
    memoryUpload: 'Upload / replace photo', memorySave: 'Save memory', memoryDelete: 'Remove photo', memoryReset: 'Restore default',
    memoryNote: 'Local only · resized to a 1024px JPEG · never uploaded to a server', memoryImageAlt: 'Local memory photo',
    memoryEmptyHint: 'No photo yet · upload one, or write a few words first.', memoryCompress: 'Resizing your photo…',
    memoryReady: 'Photo ready. Choose “Save memory” to place it on the polaroid.', memorySaving: 'Saving on this device…',
    memorySaved: 'Your memory is saved on this device.', memorySaveFailed: 'Could not save. Check the browser’s local storage space and try again.',
    memoryBadType: 'Please choose an image file (JPG, PNG, WebP and similar).', memoryTooLarge: 'This file is too large. Please choose an image under 24MB.',
    memoryDecodeFailed: 'This image could not be read. Please try another one.', memoryPhotoRemoved: 'Photo removed. Restore default to clear the whole memory card.',
    memoryRemoveFailed: 'Could not remove the photo. Please try again.', memoryResetDone: 'Default polaroid restored.',
    memoryStoredLocal: 'Browser database unavailable — using local fallback storage.',
    memoryFallback1: 'May the winter lights find every road home.', memoryFallback2: 'May every quiet longing hear an answer tonight.',
    memoryFallback3: 'Keep this starlight for next year’s self.', memoryFallback4: 'Snow falls softly; may a warm lamp stay in your heart.',
    memoryFallback5: 'May you, wherever you are, be held gently.', memoryFallback6: 'May the new year still come with a sky full of stars.',
    now: 'just now', loadingEngine: 'Loading the starry-night renderer…', loadingSlow: 'The network is slow — still loading the starry-night renderer, please wait…',
    loadedError: 'The Christmas stage could not be lit. Please refresh and try again.', lost: 'The rendering context was lost. Refresh to rebuild the particle field.'
  }
};

const PHASES = {
  zh: ['极夜初醒', '星夜雪橇', '星种落地', '松林生长', '灯火苏醒', '星夜盛放', 'Merry Christmas'],
  en: ['Polar night wakes', 'Sleigh in the stars', 'A seed of light', 'Pines awaken', 'Lights awake', 'Starlit bloom', 'Merry Christmas']
};
/* Eight interactive gifts, ten original blessings each. A repeated opening
   stays with the same box and moves to the next blessing in its own pool. */
const GIFT_TOPICS = ['love', 'dream', 'luck', 'warmth', 'friendship', 'courage', 'wonder', 'home'];
const GIFT_CARDS = {
  zh: {
    love: [
      ['细雪有声', '愿你所念之人，都在赶来的路上；愿你的等待，被温柔回应。'],
      ['灯火可亲', '愿今夜的每一盏灯，都替你照见心里那个名字。'],
      ['爱有归处', '愿有人懂你的沉默，也陪你数尽每一颗星。'],
      ['长夜相守', '雪落无声，爱却有回声。愿你们在漫长岁月里，始终并肩。'],
      ['掌心余温', '愿有人为你拂去肩上的雪，把余下的冬天都捂暖。'],
      ['炉火与信', '愿写下的挂念都有回音，愿尚未说出口的爱，被听见。'],
      ['不远万里', '愿所有想念都有归期，所有奔赴，都不被辜负。'],
      ['岁岁常安', '愿所爱之人平安，愿相守之人长久。'],
      ['雪夜有灯', '愿风雪敲门时，你知道有一盏灯，始终为你留着。'],
      ['此刻即永远', '愿这个冬天，有人与你共看极光，也有人等你回家。']
    ],
    dream: [
      ['把梦种进雪里', '愿你的梦有星辰引路，有长夜可渡，也有清晨可归。'],
      ['慢慢发光', '不必追赶别人的光，你自有你的时节。'],
      ['向极光许愿', '把心里的那束光留住，慢一点也没关系，你终将抵达。'],
      ['迈出一步', '愿你每一次笨拙的坚持，都在悄悄靠近想去的地方。'],
      ['拥有旷野', '愿你既有奔赴远方的勇气，也有停下来看雪的余裕。'],
      ['未完成也很好', '愿望不必立刻实现，种子发芽之前，也在认真生长。'],
      ['为你点灯', '愿你在犹疑时，总能遇见一盏恰好亮起的灯。'],
      ['热爱可抵岁月', '愿你心里永远有一件想做的事，一个人，或一个远方。'],
      ['做自己的北极星', '愿你在迷雾里仍认得自己的方向。'],
      ['明天会来', '愿所有没说完的话、没走完的路，都在新的一年继续。']
    ],
    luck: [
      ['初雪带来好消息', '愿新年的第一缕光，先落在你的肩上。'],
      ['万事顺遂', '愿你所行皆坦途，所求皆有回应，所失皆成过往。'],
      ['不期而遇', '愿某一个寻常的转角，有你等了很久的好消息。'],
      ['平安是福', '愿日子清简安稳，家人闲坐，灯火可亲。'],
      ['小确幸', '愿热汤刚好，雪落恰好，想念的人也在想你。'],
      ['时来运转', '愿所有低谷都有回转，所有用心都被认真看见。'],
      ['佳期将至', '愿重逢不迟，归途不冷，想见的人就在下一场雪之前。'],
      ['多喜乐长安宁', '愿你三餐有味，四季有光，平凡的日子里也藏着糖。'],
      ['五谷丰登', '愿你来年的每一份付出，都结出沉甸甸的果实。'],
      ['终得所愿', '愿这一年的遗憾，成为下一年惊喜的序章。']
    ],
    warmth: [
      ['围炉夜话', '愿有一炉暖火、一壶热茶，和愿意听你慢慢说话的人。'],
      ['一碗热汤', '愿风雪归来的夜晚，总有一碗热汤，先暖你的手，再暖你的心。'],
      ['掌心灯火', '愿你在疲惫的时候，仍记得为自己留一点温柔的光。'],
      ['慢煮时光', '愿匆忙的日子偶尔慢下来，让你尝到平凡生活里的甜。'],
      ['冬夜有灯', '愿每一扇亮着灯的窗，都盛得下一句“你回来啦”。'],
      ['一杯相逢', '愿旧友如约，热茶未凉，说不完的话都有时间说完。'],
      ['披雪而去', '愿有人懂你一路的辛苦，也愿意把围巾分你一半。'],
      ['炉火不熄', '愿心里的那团火，熬得过寒冬，也照亮身边的人。'],
      ['人间烟火', '愿三餐有序，灯火可亲，平常日子也有回甘。'],
      ['拥抱此刻', '愿这个冬天，所有冷意都被一个拥抱轻轻接住。']
    ],
    friendship: [
      ['雪中同行', '愿有一人与你并肩看雪，也愿意陪你走过泥泞。'],
      ['旧友如故', '愿久别的人再相逢，仍能一眼认出彼此眼里的光。'],
      ['不必多言', '愿有人懂你的言外之意，也接纳你的欲言又止。'],
      ['同一片星', '愿相隔很远的人，抬头时都能看见同一颗星。'],
      ['雪夜来访', '愿有人踏雪而来，只为陪你说一会儿不紧要的话。'],
      ['分享围巾', '愿你和朋友之间，有可分享的暖，也有可托付的真心。'],
      ['毕业以后', '愿走出校园的我们，仍有约可赴，有话可聊。'],
      ['一杯邀约', '愿总有人记得问你一句：最近还好吗？'],
      ['微光相照', '愿你在朋友失落时递出一盏灯，也有人在你需要时为你提灯。'],
      ['不说再见', '愿真正的知己，不因山海与岁月走散。']
    ],
    courage: [
      ['破雪而行', '愿你在犹疑里仍然迈步，脚印会把前路一一点亮。'],
      ['新雪初霁', '愿每一次重新开始，都像雪后的清晨，干净而明亮。'],
      ['做一束光', '不必等谁允许，愿你也能成为自己的那束光。'],
      ['直面未知', '愿你不怕走远路，因为每一步都算数。'],
      ['允许失败', '愿你有再试一次的勇气，也有原谅自己的温柔。'],
      ['翻过山丘', '愿你翻过眼前的山，看见更辽阔的天。'],
      ['逆风生长', '愿你在不被看好的日子里，依然认真地长大。'],
      ['重新出发', '愿旧年的遗憾，都成为新年启程时脚下的云。'],
      ['坚持一点', '愿那些看似微小的坚持，在某个春天悄悄开成花。'],
      ['你若向前', '愿你身处低谷仍记得：星星总在最深的夜色里发亮。']
    ],
    wonder: [
      ['极光之约', '愿你还相信童话，也愿意为一束极光守候一整夜。'],
      ['藏在袜子里的童心', '愿你仍会为一只小礼盒心动，为一场初雪雀跃。'],
      ['雪人的愿望', '愿堆雪的午后，你能暂时放下长大，只管开心。'],
      ['星星的名字', '愿你保留对世界的好奇，愿意为每一颗星取名字。'],
      ['迷路的小鹿', '愿你偶尔绕一点远路，原来是为了遇见意想不到的风景。'],
      ['驯鹿的铃声', '愿雪橇经过你的梦，留下一路清脆的铃响。'],
      ['姜饼人晚安', '愿香甜的梦陪你入睡，也陪你醒来。'],
      ['会发光的种子', '愿你相信，看不见的地方也在悄悄发生奇迹。'],
      ['糖果色的雪', '愿你的冬天有糖霜般的甜，也有雪一样的轻。'],
      ['十二次钟声', '愿钟声敲响的时候，你心里还住着一个纯粹的孩子。']
    ],
    home: [
      ['雪落归途', '愿归家的路不冷，门前那盏灯为你亮到很晚。'],
      ['灯火等你', '愿有人为你留着热饭，也为你留着一扇不锁的门。'],
      ['故乡的雪', '愿记忆里的雪，落在熟悉的小巷，也落在你温暖的窗台。'],
      ['一桌团圆', '愿围桌而坐的人，来年依然一个不少。'],
      ['妈妈的毛线', '愿远方的叮咛穿过山海，仍然刚好落在你心口。'],
      ['院子里的松', '愿无论走多远，你仍记得院子里那棵树和童年的光。'],
      ['晚归的灯', '愿加班归来的夜有路灯相伴，回家的脚步因此轻一些。'],
      ['新桃旧福', '愿门的这一边，是对新年的期盼；门的那一边，是有人等你。'],
      ['年少的雪人', '愿岁月带走许多，却带不走你想到家时嘴角的笑。'],
      ['回家过年', '愿每一通“我到了”的电话，都能让电话那头安心。']
    ]
  },
  en: {
    love: [
      ['Snow speaks softly', 'May everyone you hold dear be on their way to you, and every waiting be answered gently.'],
      ['A light for a name', 'May every lamp tonight illuminate the name you keep closest to your heart.'],
      ['A home for love', 'May someone understand your silence, and stay to count every star with you.'],
      ['Through the long night', 'Snow falls without a sound, but love echoes. May you walk side by side through all the years.'],
      ['Warmth that stays', 'May someone brush the snow from your shoulders, and warm every winter that follows.'],
      ['Fire and letters', 'May every unspoken care find its way back, and every unsent love be heard.'],
      ['However far', 'May every longing find its homecoming, and no journey be in vain.'],
      ['Safe, year after year', 'May those you love be safe, and those who stay be yours for a long, long time.'],
      ['A lamp in the snow', 'When the wind knocks at the door, may you know one light is always left on for you.'],
      ['This moment, forever', 'May this winter bring someone to watch the aurora with you, and someone to come home to.']
    ],
    dream: [
      ['Plant a dream in the snow', 'May your dreams have stars to guide them, a long night to cross, and a morning to return to.'],
      ['Shine in your own time', 'You do not have to chase another light. You have your own season.'],
      ['Wish upon the aurora', 'Keep the light inside you. It is all right to go slowly; you will still arrive.'],
      ['One step', 'May every clumsy, faithful attempt carry you quietly closer to where you want to be.'],
      ['Room to roam', 'May you have the courage to leave for far places, and the grace to stop and watch the snow.'],
      ['Unfinished is still growing', 'A wish need not come true at once. Before a seed breaks ground, it is already growing.'],
      ['A light for the hesitant', 'May a lamp light up just in time, each time you doubt the road ahead.'],
      ['Love outlasts the years', 'May your heart keep one thing it longs to do, one person, or one faraway place.'],
      ['Be your own north star', 'May you still know your direction when the mist comes in.'],
      ['Tomorrow will come', 'May every unfinished sentence and half-walked road continue into the new year.']
    ],
    luck: [
      ['First snow, good news', 'May the first light of the new year rest on your shoulder first.'],
      ['All things in grace', 'May your roads be kind, your hopes be answered, and what is gone become only the past.'],
      ['An ordinary turning', 'May a long-awaited piece of good news find you at an ordinary corner.'],
      ['Peace is the blessing', 'May your days be quiet and sure, your family gathered close, and your lamps warm.'],
      ['Small, certain joys', 'May the soup be just hot enough, the snow fall just right, and the one you miss be missing you too.'],
      ['The tide will turn', 'May every low place turn upward, and every care be truly seen.'],
      ['A good time, soon', 'May the reunion not be late, the road home not be cold, and the one you long to see arrive before the next snow.'],
      ['Small joys, long peace', 'May every meal have flavour, every season have light, and ordinary days hide their own sweetness.'],
      ['A full harvest', 'May every effort of the coming year ripen into something you can hold.'],
      ['A wish, fulfilled', 'May this year’s regret become the opening line of next year’s surprise.']
    ],
    warmth: [
      ['By the fire', 'May you have a fire to sit by, hot tea in hand, and someone who loves to listen at your own pace.'],
      ['A bowl of warmth', 'When you come in from the snow, may a warm bowl reach your hands first, then your heart.'],
      ['A light in your palm', 'When you are tired, may you still remember to keep a small gentle light for yourself.'],
      ['Letting time simmer', 'May busy days occasionally slow, so you can taste the sweetness hidden in ordinary life.'],
      ['A lit winter window', 'May every glowing window have room for the words “You’re home.”'],
      ['Tea with an old friend', 'May old friends keep their promises, the tea stay warm, and all your stories have time to be told.'],
      ['Through the snow', 'May someone understand the road behind you, and offer to share half their scarf.'],
      ['An ember that stays', 'May the fire inside you outlast the cold, and light the way for those beside you.'],
      ['The warmth of ordinary days', 'May your meals be steady, your lamps be kind, and simple days leave a sweet aftertaste.'],
      ['Held in this moment', 'May every chill this winter be caught gently in a warm embrace.']
    ],
    friendship: [
      ['Side by side in the snow', 'May someone watch the snowfall beside you, and walk the muddy roads with you too.'],
      ['Old friends, same light', 'May long-parted friends meet again and still recognize the light in each other’s eyes.'],
      ['No words needed', 'May someone hear what you leave unsaid, and accept the things you cannot yet say.'],
      ['Under the same stars', 'May those far apart look up and find the same star shining for them.'],
      ['A knock in the snow', 'May someone come through the snow just to spend a little while talking about nothing much.'],
      ['A shared scarf', 'May your friendships hold warmth you can share and a sincerity you can trust.'],
      ['After graduation', 'May we who left the classroom still have plans to keep and stories to tell.'],
      ['An invitation over tea', 'May someone always remember to ask: “How have you been lately?”'],
      ['Small lights for each other', 'May you carry a lamp to a friend who is low, and someone carry one for you when you need it.'],
      ['Never goodbye', 'May true friends never drift apart, however many miles and years pass.']
    ],
    courage: [
      ['A path through snow', 'May you take a step even in doubt; your footprints will light the road one by one.'],
      ['Fresh after snow', 'May every new start feel like a clear, bright morning after snowfall.'],
      ['Be a light', 'No one needs to give you permission; may you become your own light.'],
      ['Facing the unknown', 'May you not fear the long road, for every step counts.'],
      ['Permission to fail', 'May you have the courage to try again, and the tenderness to forgive yourself.'],
      ['Over the hill', 'May you cross the hill before you and discover a wider sky.'],
      ['Growing against the wind', 'On days when no one cheers you on, may you still grow with care.'],
      ['Starting again', 'May last year’s regrets become the clouds beneath your feet as you set out anew.'],
      ['One small persistence', 'May tiny faithful efforts quietly turn into flowers in some spring.'],
      ['If you keep going', 'In the lowest valley, remember: stars shine brightest in the deepest dark.']
    ],
    wonder: [
      ['Aurora promise', 'May you still believe in fairy tales, and stay up all night for a ribbon of aurora.'],
      ['Childhood in a stocking', 'May a small gift still make your heart skip, and first snow still make you cheer.'],
      ['A snowman’s wish', 'On a snow-day afternoon, may you forget about growing up for a while and simply be happy.'],
      ['Names for stars', 'May you keep your curiosity about the world and name every star you love.'],
      ['The lost little deer', 'May a longer path sometimes lead you to a view you never expected.'],
      ['Sleigh bells', 'May a sleigh cross your dreams and leave a trail of bright, clear bells.'],
      ['Goodnight, gingerbread', 'May sweet dreams stay with you as you fall asleep, and greet you when you wake.'],
      ['The seed that glows', 'May you trust that miracles are quietly taking root in unseen places.'],
      ['Candy-coloured snow', 'May your winter taste like sugared sweetness and feel light as falling snow.'],
      ['Twelve chimes', 'When the bells ring out, may a pure child still live somewhere in your heart.']
    ],
    home: [
      ['Snowfall homeward', 'May the road home not be cold, and the lamp at the door burn late for you.'],
      ['A light that waits', 'May someone keep a hot meal and leave a door unlocked for you.'],
      ['Snow of home', 'May the snow in your memory fall on familiar lanes and on your warm windowsill.'],
      ['A table of reunion', 'May everyone around your table be there again next year.'],
      ['Mother’s wool', 'May a faraway word of care cross mountains and seas and land right on your heart.'],
      ['The pine in the yard', 'Wherever you roam, may you remember that tree and the light of childhood.'],
      ['A late light', 'May the street lamps accompany you on late nights and make the walk home lighter.'],
      ['Old blessings, new hopes', 'Inside the door, hopes for the year ahead; outside it, someone waiting for you.'],
      ['The snowman of your youth', 'May the years take much but never the smile you wear when you think of home.'],
      ['Coming home', 'May every “I’m here” call set a worried heart at ease on the other end.']
    ]
  }
};
const WISH_MAX = 80;
const WISH_NICK_MAX = 12;
const WISH_TEXT_MAX = 80;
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
let wishBusy = false;
let wishDetailIndex = -1;
let blessingTopic = 'love';
let blessingVariant = 0;
const giftOpenCounts = GIFT_TOPICS.map(() => 0);
const giftOpened = GIFT_TOPICS.map(() => false);
let lastBlessingAt = 0;
let frostLevel = 0;
let snowAmountOn = true;
let sfxMuted = false;
let posterOpen = false;
let posterStyle = 'portrait';
let posterBusy = false;
let posterUrl = '';
let posterBlob = null;
let cabinOpen = false;
let memoryModalIndex = -1;
let memorySaving = false;
let memoryIdbUnavailable = false;
let memoryDBPromise = null;
let memoryDraftBlob = null;
let memoryDraftDataUrl = null;
let memoryPreviewUrl = '';
let memoryPlaceholderCache = null;
const memoryLoadSeq = [0, 0, 0, 0, 0, 0];
const memoryState = Array.from({ length: 6 }, () => ({ blob: null, dataUrl: null, caption: '', storage: '', updatedAt: 0 }));

/* Wishes are ONLY ever rendered with textContent — never innerHTML. */
let wishes = [];
let noticeTimer = 0;
let giftHoverTimer = 0;
let giftHoverIndex = -1;

function $(id) { return document.getElementById(id); }
function t(key) { return (TEXT[lang] && TEXT[lang][key]) || TEXT.zh[key] || key; }
function clamp(v, a, b) { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : a; }
function pad2(n) { return String(n).padStart(2, '0'); }
function charLength(value) { return Array.from(String(value == null ? '' : value)).length; }
function sliceChars(value, max) { return Array.from(String(value == null ? '' : value)).slice(0, max).join(''); }
function setText(id, value) { if (els[id]) els[id].textContent = value; }

function cacheElements() {
  const ids = [
    'christmas-app', 'christmas-sky', 'christmas-sky-gl', 'christmas-stage', 'xmas-merry',
    'xmas-phase-label', 'xmas-phase-label-2', 'xmas-phase-fill', 'xmas-tree-name', 'xmas-count',
    'xmas-auto-count', 'xmas-tree-list', 'xmas-theme-list', 'xmas-theme-name', 'xmas-auto', 'xmas-auto-label', 'xmas-gift-progress',
    'xmas-explorer', 'explorer-close', 'tree-toggle', 'hud-toggle', 'lang-toggle', 'music-toggle', 'frost-toggle', 'snow-toggle', 'shake-btn', 'mute-toggle', 'replay-btn',
    'burst-btn', 'poster-btn', 'wish-btn', 'wish-btn-label', 'wish-count-badge', 'gesture-btn', 'gesture-label', 'gesture-preview', 'gesture-status',
    'gesture-readout', 'gesture-canvas', 'gesture-video', 'xmas-blessing', 'blessing-close', 'blessing-gift',
    'blessing-title', 'blessing-text', 'wish-backdrop', 'wish-drawer', 'wish-close', 'wish-list', 'wish-form',
    'wish-nick', 'wish-text', 'wish-count-live', 'wish-error', 'wish-submit', 'wish-detail-backdrop', 'wish-detail',
    'wish-detail-close', 'wish-detail-title', 'wish-detail-nick', 'wish-detail-text', 'wish-detail-delete',
    'wish-detail-delete-label', 'poster-backdrop', 'poster-dialog', 'poster-close', 'poster-preview', 'poster-form',
    'poster-name', 'poster-message', 'poster-make', 'poster-status', 'poster-save', 'poster-share', 'poster-copy',
    'xmas-status', 'xmas-sr-status', 'xmas-skip-intro', 'xmas-gift-hint',
    'cabin-backdrop', 'cabin-dialog', 'cabin-close', 'cabin-wish',
    'memory-backdrop', 'memory-dialog', 'memory-close', 'memory-image', 'memory-eyebrow',
    'memory-caption', 'memory-upload', 'memory-file', 'memory-save', 'memory-delete',
    'memory-reset', 'memory-status', 'memory-note'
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
  updateComfortUI();
  applyTreeUI(); applyThemeUI(); applyAutoUI(); applyPhaseLabel(); renderWishes(); syncBlessingLanguage(); syncWishDetailLanguage(); syncPosterLanguage(); syncMemoryLanguage(); syncGiftProgress(); updateCount(true);
  updateGestureLanguage();
  setGiftHover(null);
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
    if (els['poster-btn']) els['poster-btn'].disabled = !tl.ready;
    if (els.app) {
      const busy = wishDrawerOpen || gesturePanelOpen || blessingVisible || posterOpen || cabinOpen || wishDetailIndex >= 0 || memoryModalIndex >= 0 || document.hidden;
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
  giftOpenCounts.fill(0);
  giftOpened.fill(false);
  lastBlessingAt = 0;
  syncGiftProgress();
  if (els.app) delete els.app.dataset.lastGift;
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

/* Compact stage controls persisted per device. These only tune the optional
   scene layers; audio BGM, gestures and every original interaction stay intact. */
function loadComfortPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(COMFORT_PREFS_KEY) || 'null');
    if (!saved) return;
    if (Number.isInteger(saved.frostLevel) && saved.frostLevel >= 0 && saved.frostLevel < FROST_LEVELS.length) frostLevel = saved.frostLevel;
    if (typeof saved.snowAmountOn === 'boolean') snowAmountOn = saved.snowAmountOn;
    if (typeof saved.sfxMuted === 'boolean') sfxMuted = saved.sfxMuted;
  } catch (err) { /* private mode or old browser: keep defaults */ }
}
function saveComfortPrefs() {
  try { localStorage.setItem(COMFORT_PREFS_KEY, JSON.stringify({ frostLevel, snowAmountOn, sfxMuted })); } catch (err) { /* optional */ }
}
function updateComfortUI() {
  const frost = els['frost-toggle'];
  if (frost) {
    frost.dataset.level = String(frostLevel);
    frost.title = t(FROST_TITLE_KEYS[frostLevel]);
    frost.setAttribute('aria-label', frost.title);
  }
  const frostLayer = document.querySelector('.xmas-frost');
  if (frostLayer) frostLayer.dataset.strength = ['normal', 'strong', 'light'][frostLevel] || 'normal';
  const snow = els['snow-toggle'];
  if (snow) {
    snow.setAttribute('aria-pressed', String(snowAmountOn));
    snow.title = t(snowAmountOn ? 'snowOn' : 'snowOff');
    snow.setAttribute('aria-label', snow.title);
  }
  const mute = els['mute-toggle'];
  if (mute) {
    mute.setAttribute('aria-pressed', String(sfxMuted));
    mute.title = t(sfxMuted ? 'muteOn' : 'muteOff');
    mute.setAttribute('aria-label', mute.title);
  }
  const shake = els['shake-btn'];
  if (shake) { shake.title = t('shake'); shake.setAttribute('aria-label', t('shake')); }
}
function applyComfortEffects() {
  if (!engine) return;
  try { if (engine.setChristmasFrostStrength) engine.setChristmasFrostStrength(FROST_LEVELS[frostLevel]); } catch (err) { /* optional */ }
  try { if (engine.setChristmasSnowAmount) engine.setChristmasSnowAmount(snowAmountOn); } catch (err) { /* optional */ }
  try { if (engine.setChristmasMuted) engine.setChristmasMuted(sfxMuted); } catch (err) { /* optional */ }
}
function cycleChristmasFrost() {
  frostLevel = (frostLevel + 1) % FROST_LEVELS.length;
  updateComfortUI();
  applyComfortEffects();
  saveComfortPrefs();
  announce(t(FROST_TITLE_KEYS[frostLevel]));
}
function toggleChristmasSnow() {
  snowAmountOn = !snowAmountOn;
  updateComfortUI();
  applyComfortEffects();
  saveComfortPrefs();
  announce(t(snowAmountOn ? 'snowOn' : 'snowOff'));
}
function toggleChristmasMute() {
  sfxMuted = !sfxMuted;
  updateComfortUI();
  applyComfortEffects();
  saveComfortPrefs();
  announce(t(sfxMuted ? 'muteOn' : 'muteOff'));
}
function shakeChristmasScene() {
  if (!engine || !engine.shakeChristmasTree) return;
  try { if (engine.shakeChristmasTree()) announce(t('shakeDone')); } catch (err) { /* optional */ }
}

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
function renderBlessingCopy() {
  const cards = (GIFT_CARDS[lang] && GIFT_CARDS[lang][blessingTopic]) || GIFT_CARDS.zh.love;
  const copy = cards[blessingVariant % cards.length] || cards[0];
  const topicKey = 'topic' + blessingTopic.charAt(0).toUpperCase() + blessingTopic.slice(1);
  setText('blessing-gift', 'GIFT ' + pad2(currentGiftIndex + 1) + ' · ' + t(topicKey));
  setText('blessing-title', copy[0]);
  setText('blessing-text', copy[1]);
  return copy;
}
function showBlessing(info) {
  const index = clamp(Number(info && info.index) | 0, 0, Math.min(GIFT_TOPICS.length - 1, Math.max(0, CHRISTMAS_GIFTS.length - 1)));
  const now = performance.now();
  if (now - lastBlessingAt < 420) return;
  lastBlessingAt = now;
  setGiftHover(null);
  currentGiftIndex = index;
  blessingTopic = GIFT_TOPICS[index] || 'love';
  const decorRound = Math.max(0, Number(info && info.decorRound) | 0);
  blessingVariant = (giftOpenCounts[index]++ + decorRound) % 10;
  if (!giftOpened[index]) {
    giftOpened[index] = true;
    syncGiftProgress();
  }
  const copy = renderBlessingCopy();
  if (els['xmas-blessing']) els['xmas-blessing'].hidden = false;
  blessingVisible = true;
  if (els.app) els.app.dataset.lastGift = String(index);
  announce(copy[0] + ' ' + copy[1]);
}
function syncGiftProgress() {
  const opened = giftOpened.reduce((sum, value) => sum + (value ? 1 : 0), 0);
  if (els.app) els.app.dataset.giftsOpened = String(opened);
  if (els['xmas-gift-progress']) {
    els['xmas-gift-progress'].textContent = lang === 'en'
      ? 'Gifts opened ' + opened + ' / ' + giftOpened.length
      : '已拆礼盒 ' + opened + ' / ' + giftOpened.length;
  }
}
function hideBlessing() {
  if (els['xmas-blessing']) els['xmas-blessing'].hidden = true;
  blessingVisible = false;
}
function openCabin() {
  if (cabinOpen) return;
  if (!introReady()) { announce(t('introPlaying')); return; }
  if (wishDrawerOpen) closeWishDrawer(false);
  if (wishDetailIndex >= 0) closeWishDetail(false);
  if (posterOpen) closePoster();
  hideBlessing();
  cabinOpen = true;
  if (els['cabin-backdrop']) els['cabin-backdrop'].hidden = false;
  if (els['cabin-dialog']) {
    els['cabin-dialog'].hidden = false;
    els['cabin-dialog'].setAttribute('aria-hidden', 'false');
  }
  if (els.app) els.app.dataset.cabin = 'open';
  announce(t('cabinOpen'));
  if (els['cabin-close']) { try { els['cabin-close'].focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
}
function closeCabin(refocus) {
  if (!cabinOpen) return;
  cabinOpen = false;
  if (els['cabin-dialog']) {
    els['cabin-dialog'].hidden = true;
    els['cabin-dialog'].setAttribute('aria-hidden', 'true');
  }
  if (els['cabin-backdrop']) els['cabin-backdrop'].hidden = true;
  if (els.app) els.app.dataset.cabin = 'closed';
  if (refocus && els['christmas-stage'] && typeof els['christmas-stage'].focus === 'function') {
    try { els['christmas-stage'].focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }
}
function setGiftHover(info) {
  const hint = els && els['xmas-gift-hint'];
  if (!hint) return;
  const index = info && Number.isInteger(info.index) ? info.index : -1;
  if (index === giftHoverIndex) return;
  giftHoverIndex = index;
  if (giftHoverTimer) { clearTimeout(giftHoverTimer); giftHoverTimer = 0; }
  if (index < 0) { hint.hidden = true; return; }
  hint.textContent = lang === 'en' ? 'Click to open this gift' : '轻点礼盒，拆开一份圣诞祝福';
  hint.hidden = false;
  giftHoverTimer = setTimeout(() => { giftHoverTimer = 0; hint.hidden = true; }, 4200);
}
function syncBlessingLanguage() {
  if (!blessingVisible) return;
  renderBlessingCopy();
}
function closeBlessing() { hideBlessing(); if (els['replay-btn']) els['replay-btn'].focus(); }

/* --------------------------------------------------------------- wishes */
function cleanWishField(value) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
}

function safeReadWishes() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((w) => w && typeof w === 'object')
      .map((w) => ({
        /* Migration is lossless: older entries may exceed the new input
           limits, and we keep every stored character visible. */
        nick: cleanWishField(w.nick),
        text: cleanWishField(w.text),
        ts: Number(w.ts) || Date.now()
      }))
      .filter((w) => w.text)
      .slice(0, WISH_MAX);
  } catch (err) { return []; }
}

function saveWishes() {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wishes.slice(0, WISH_MAX))); return true; } catch (err) { return false; }
}

function appendWishNode(w, index) {
  const item = document.createElement('article');
  item.className = 'xmas-wish';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'xmas-wish__open';
  open.dataset.wishIndex = String(index);
  const head = document.createElement('header');
  head.className = 'xmas-wish__head';
  const name = document.createElement('b');
  name.className = 'xmas-wish__nick';
  name.textContent = w.nick || t('wishAnonymous');
  const idx = document.createElement('span');
  idx.className = 'xmas-wish__idx';
  idx.textContent = 'WISH ' + pad2(index + 1);
  const time = document.createElement('time');
  time.textContent = t('now');
  head.appendChild(name); head.appendChild(time); head.appendChild(idx);
  const body = document.createElement('p');
  body.className = 'xmas-wish__text';
  body.textContent = w.text;
  open.appendChild(head); open.appendChild(body);
  item.appendChild(open);
  els['wish-list'].appendChild(item);
}

function renderWishes() {
  const list = els['wish-list'];
  if (!list) return;
  list.replaceChildren();
  const stored = safeReadWishes();
  wishes = stored;
  if (!stored.length) {
    const empty = document.createElement('p');
    empty.className = 'xmas-wish-empty';
    empty.textContent = t('wishEmpty');
    list.appendChild(empty);
  } else {
    stored.forEach((w, i) => appendWishNode(w, i));
  }
  if (els['wish-count-badge']) {
    els['wish-count-badge'].textContent = String(stored.length);
    els['wish-count-badge'].hidden = stored.length === 0;
  }
  if (els['wish-btn-label']) {
    const key = stored.length ? 'wishMine' : 'wishes';
    els['wish-btn-label'].dataset.i18n = key;
    els['wish-btn-label'].textContent = t(key);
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
  if (els['wish-text']) setTimeout(() => { try { els['wish-text'].focus(); } catch (err) { /* ignore */ } }, 30);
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
  const len = els['wish-text'] ? charLength(els['wish-text'].value) : 0;
  if (els['wish-count-live']) els['wish-count-live'].textContent = len + ' / ' + WISH_TEXT_MAX;
}
function submitWish(event) {
  if (event) event.preventDefault();
  if (!els['wish-nick'] || !els['wish-text']) return;
  if (wishBusy) { announce(t('wishNeedWait')); return; }
  const nick = cleanWishField(els['wish-nick'].value);
  const text = cleanWishField(els['wish-text'].value);
  let problem = '';
  if (!text) problem = t('wishNeedText');
  else if (charLength(nick) > WISH_NICK_MAX || charLength(text) > WISH_TEXT_MAX) problem = t('wishTooLong');
  if (els['wish-error']) els['wish-error'].textContent = problem;
  if (problem) { announce(problem); return; }
  const stored = safeReadWishes();
  stored.unshift({ nick: sliceChars(nick, WISH_NICK_MAX), text: sliceChars(text, WISH_TEXT_MAX), ts: Date.now() });
  wishes = stored.slice(0, WISH_MAX);
  saveWishes();
  els['wish-nick'].value = ''; els['wish-text'].value = '';
  updateWishCounter();
  renderWishes();
  if (els['wish-error']) els['wish-error'].textContent = '';
  let animated = false;
  if (engine && engine.setChristmasWishes) {
    try { animated = !!engine.setChristmasWishes(wishes.length, true, wishes); } catch (err) { animated = false; }
  }
  if (engine && engine.playChristmasHint) {
    try { engine.playChristmasHint('wish'); } catch (err) { /* optional */ }
  }
  wishBusy = true;
  setTimeout(() => { wishBusy = false; }, animated ? 1780 : 360);
  closeWishDrawer(false);
  if (els['christmas-stage']) { try { els['christmas-stage'].focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  announce(t('wishAdded'));
}

let wishDeleteArmed = false;
let wishDeleteTimer = 0;
function resetWishDeleteState() {
  wishDeleteArmed = false;
  if (wishDeleteTimer) { clearTimeout(wishDeleteTimer); wishDeleteTimer = 0; }
  setText('wish-detail-delete-label', t('wishDelete'));
}
function openWishDetail(index) {
  const stored = safeReadWishes();
  const w = stored[index];
  if (!w || !els['wish-detail']) return;
  if (wishDrawerOpen) closeWishDrawer(false);
  wishDetailIndex = index;
  resetWishDeleteState();
  setText('wish-detail-nick', w.nick || t('wishAnonymous'));
  setText('wish-detail-text', w.text);
  if (els['wish-detail-backdrop']) els['wish-detail-backdrop'].hidden = false;
  els['wish-detail'].hidden = false;
  els['wish-detail'].setAttribute('aria-hidden', 'false');
  if (els['wish-detail-close']) setTimeout(() => { try { els['wish-detail-close'].focus(); } catch (err) { /* ignore */ } }, 30);
}
function closeWishDetail(refocus) {
  if (wishDetailIndex < 0 && !els['wish-detail']) return;
  wishDetailIndex = -1;
  resetWishDeleteState();
  if (els['wish-detail']) { els['wish-detail'].hidden = true; els['wish-detail'].setAttribute('aria-hidden', 'true'); }
  if (els['wish-detail-backdrop']) els['wish-detail-backdrop'].hidden = true;
  if (refocus && els['wish-btn']) { try { els['wish-btn'].focus(); } catch (err) { /* ignore */ } }
}
function syncWishDetailLanguage() {
  if (wishDetailIndex < 0) return;
  const w = safeReadWishes()[wishDetailIndex];
  if (!w) { closeWishDetail(false); return; }
  setText('wish-detail-nick', w.nick || t('wishAnonymous'));
  setText('wish-detail-text', w.text);
  setText('wish-detail-delete-label', wishDeleteArmed ? t('wishDeleteAgain') : t('wishDelete'));
}
function requestDeleteWish() {
  if (wishDetailIndex < 0) return;
  if (!wishDeleteArmed) {
    wishDeleteArmed = true;
    setText('wish-detail-delete-label', t('wishDeleteAgain'));
    if (wishDeleteTimer) clearTimeout(wishDeleteTimer);
    wishDeleteTimer = setTimeout(() => {
      wishDeleteTimer = 0;
      wishDeleteArmed = false;
      if (wishDetailIndex >= 0) setText('wish-detail-delete-label', t('wishDelete'));
    }, 3600);
    return;
  }
  const stored = safeReadWishes();
  if (!stored[wishDetailIndex]) { closeWishDetail(false); return; }
  stored.splice(wishDetailIndex, 1);
  wishes = stored.slice(0, WISH_MAX);
  saveWishes();
  if (engine && engine.setChristmasWishes) {
    try { engine.setChristmasWishes(wishes.length, false, wishes); } catch (err) { /* ignore */ }
  }
  closeWishDetail(false);
  renderWishes();
  if (els['wish-btn']) { try { els['wish-btn'].focus(); } catch (err) { /* ignore */ } }
  announce(t('wishDeleted'));
}

/* ------------------------------------------------ galaxy polaroids: local-only memories */
function memoryFallback(index) { return t('memoryFallback' + ((index % 6) + 1)); }
function setMemoryStatus(message, isError) {
  const node = els['memory-status'];
  if (!node) return;
  node.textContent = message || '';
  node.classList.toggle('is-error', !!isError);
}
function memoryHasPhoto() { return !!(memoryDraftBlob || memoryDraftDataUrl); }
function releaseMemoryPreview() {
  if (memoryPreviewUrl) {
    try { URL.revokeObjectURL(memoryPreviewUrl); } catch (err) { /* ignore */ }
    memoryPreviewUrl = '';
  }
}
function memoryPlaceholderData(index) {
  if (!Array.isArray(memoryPlaceholderCache)) memoryPlaceholderCache = new Array(6).fill('');
  if (memoryPlaceholderCache[index]) return memoryPlaceholderCache[index];
  const canvas = document.createElement('canvas');
  canvas.width = 800; canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const night = ctx.createLinearGradient(0, 0, 0, canvas.height);
  night.addColorStop(0, '#061426'); night.addColorStop(0.52, '#0d3042'); night.addColorStop(1, '#17434c');
  ctx.fillStyle = night; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const glows = [['#67e5c1', 0.22, 0.26, 280], ['#f4c580', 0.22, 0.20, 170], ['#729cff', 0.25, 0.15, 230]];
  for (let k = 0; k < glows.length; k += 1) {
    const g = ctx.createRadialGradient(canvas.width * (0.25 + k * 0.2), 240 + k * 95, 10, canvas.width * (0.25 + k * 0.2), 240 + k * 95, glows[k][3]);
    g.addColorStop(0, glows[k][0] + '55'); g.addColorStop(1, glows[k][0] + '00');
    ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, 550);
  }
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k += 1) {
    ctx.beginPath();
    const y = 170 + k * 57;
    ctx.moveTo(-30, y + 42);
    ctx.bezierCurveTo(170, y - 64 - k * 9, 430, y + 78 + k * 12, 840, y - 30);
    ctx.strokeStyle = (k % 2 ? 'rgba(255,216,155,' : 'rgba(121,236,205,') + (0.15 + k * 0.025) + ')';
    ctx.lineWidth = 28 - k * 4; ctx.stroke();
  }
  for (let k = 0; k < 92; k += 1) {
    const sx = ((Math.sin(k * 127.1 + index * 31.7) * 43758.5) % 1 + 1) % 1 * canvas.width;
    const sy = ((Math.sin(k * 311.7 + index * 17.3) * 24634.6) % 1 + 1) % 1 * 560;
    const sr = 0.7 + ((k * 7) % 5) * 0.32;
    ctx.fillStyle = 'rgba(255,246,221,' + (0.26 + ((k * 13) % 7) * 0.075).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(220,241,237,0.14)';
  ctx.beginPath(); ctx.moveTo(0, 760); ctx.quadraticCurveTo(190, 665, 384, 742); ctx.quadraticCurveTo(610, 640, 800, 720); ctx.lineTo(800, 1000); ctx.lineTo(0, 1000); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(4,17,28,0.82)';
  for (let k = 0; k < 13; k += 1) {
    const bx = 28 + k * 63 + Math.sin(k * 5.2 + index) * 17;
    const by = 960 + (k % 3) * 18;
    const bh = 150 + ((k * 37 + index * 19) % 120);
    for (let layer = 0; layer < 3; layer += 1) {
      const lw = (bh - layer * 30) * 0.26;
      const ty = by - bh + layer * 35;
      ctx.beginPath(); ctx.moveTo(bx, ty); ctx.lineTo(bx + lw, ty + (bh - layer * 30) * 0.74); ctx.lineTo(bx - lw, ty + (bh - layer * 30) * 0.74); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(224,243,239,0.27)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(bx - lw * 0.62, ty + (bh - layer * 30) * 0.54); ctx.lineTo(bx + lw * 0.10, ty + (bh - layer * 30) * 0.24); ctx.stroke();
    }
  }
  const warm = ctx.createRadialGradient(615, 718, 2, 615, 718, 130);
  warm.addColorStop(0, 'rgba(255,197,111,0.38)'); warm.addColorStop(1, 'rgba(255,197,111,0)');
  ctx.fillStyle = warm; ctx.fillRect(450, 560, 330, 330);
  ctx.fillStyle = '#f9d995'; ctx.fillRect(601, 734, 12, 16); ctx.fillRect(620, 734, 12, 16);
  ctx.fillStyle = 'rgba(244,236,219,0.8)'; ctx.font = '600 22px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText('A LITTLE MAGIC · A LOT OF MEMORIES', 46, 946);
  ctx.fillStyle = 'rgba(241,211,154,0.82)'; ctx.font = '500 21px Consolas, monospace';
  ctx.fillText('LOCAL MEMORY / 0' + (index + 1), 46, 904);
  ctx.strokeStyle = 'rgba(241,211,154,0.48)'; ctx.lineWidth = 2;
  ctx.strokeRect(25, 25, 750, 950);
  let out = '';
  try { out = canvas.toDataURL('image/jpeg', 0.86); } catch (err) { out = ''; }
  memoryPlaceholderCache[index] = out;
  return out;
}
function applyMemoryPreview() {
  const img = els['memory-image'];
  if (!img || memoryModalIndex < 0) return;
  releaseMemoryPreview();
  let src = '';
  if (memoryDraftBlob) {
    try { memoryPreviewUrl = URL.createObjectURL(memoryDraftBlob); src = memoryPreviewUrl; } catch (err) { src = ''; }
  } else if (memoryDraftDataUrl) {
    src = memoryDraftDataUrl;
  }
  if (!src) src = memoryPlaceholderData(memoryModalIndex);
  if (src) img.src = src;
  else img.removeAttribute('src');
  img.alt = t('memoryImageAlt') + ' ' + pad2(memoryModalIndex + 1);
}
function updateMemoryButtons() {
  const busy = memorySaving;
  if (els['memory-upload']) els['memory-upload'].disabled = busy;
  if (els['memory-file']) els['memory-file'].disabled = busy;
  if (els['memory-save']) els['memory-save'].disabled = busy;
  if (els['memory-delete']) els['memory-delete'].disabled = busy || !memoryHasPhoto();
  if (els['memory-reset']) els['memory-reset'].disabled = busy;
}
function openMemory(index) {
  if (!els['memory-dialog'] || memoryModalIndex >= 0) return;
  const i = clamp(Number(index) | 0, 0, 5) | 0;
  if (wishDrawerOpen) closeWishDrawer(false);
  if (wishDetailIndex >= 0) closeWishDetail(false);
  if (cabinOpen) closeCabin(false);
  if (gesturePanelOpen) closeGesturePanel();
  memoryModalIndex = i;
  const item = memoryState[i];
  memoryDraftBlob = item.blob || null;
  memoryDraftDataUrl = item.dataUrl || null;
  setText('memory-eyebrow', 'MEMORY ' + pad2(i + 1) + ' / 06');
  if (els['memory-caption']) els['memory-caption'].value = item.caption || memoryFallback(i);
  applyMemoryPreview();
  setMemoryStatus(memoryHasPhoto() ? '' : t('memoryEmptyHint'));
  updateMemoryButtons();
  if (els['memory-backdrop']) els['memory-backdrop'].hidden = false;
  els['memory-dialog'].hidden = false;
  els['memory-dialog'].setAttribute('aria-hidden', 'false');
  setTimeout(() => { try { if (memoryModalIndex >= 0) els['memory-close']?.focus(); } catch (err) { /* ignore */ } }, 30);
}
function closeMemory(refocus) {
  if (memoryModalIndex < 0 && (!els['memory-dialog'] || els['memory-dialog'].hidden)) return;
  memoryModalIndex = -1;
  memorySaving = false;
  memoryDraftBlob = null;
  memoryDraftDataUrl = null;
  releaseMemoryPreview();
  if (els['memory-dialog']) { els['memory-dialog'].hidden = true; els['memory-dialog'].setAttribute('aria-hidden', 'true'); }
  if (els['memory-backdrop']) els['memory-backdrop'].hidden = true;
  if (refocus && els['christmas-stage']) { try { els['christmas-stage'].focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
}
function syncMemoryLanguage() {
  if (memoryModalIndex < 0) return;
  const img = els['memory-image'];
  if (img) img.alt = t('memoryImageAlt') + ' ' + pad2(memoryModalIndex + 1);
  if (els['memory-caption']) {
    const key = 'memoryFallback' + ((memoryModalIndex % 6) + 1);
    const value = els['memory-caption'].value;
    const isDefault = value === TEXT.zh[key] || value === TEXT.en[key];
    if (isDefault) els['memory-caption'].value = memoryFallback(memoryModalIndex);
  }
}

/* IndexedDB first, with a deliberately small localStorage fallback. Only six
   fixed slots exist, so neither backend can exceed the six-photo budget. */
function memoryIdbOpen() {
  if (memoryIdbUnavailable || typeof indexedDB === 'undefined') return Promise.reject(new Error('IDB_UNAVAILABLE'));
  if (memoryDBPromise) return memoryDBPromise;
  memoryDBPromise = new Promise((resolve, reject) => {
    let request;
    try { request = indexedDB.open(MEMORY_DB_NAME, 1); } catch (err) { reject(err); return; }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MEMORY_DB_STORE)) db.createObjectStore(MEMORY_DB_STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IDB_OPEN'));
    request.onblocked = () => reject(new Error('IDB_BLOCKED'));
  });
  memoryDBPromise.catch(() => { memoryDBPromise = null; });
  return memoryDBPromise;
}
function memoryIdbRun(mode, work) {
  return memoryIdbOpen().then((db) => new Promise((resolve, reject) => {
    let tx;
    try { tx = db.transaction(MEMORY_DB_STORE, mode); } catch (err) { reject(err); return; }
    let request, result;
    try { request = work(tx.objectStore(MEMORY_DB_STORE)); } catch (err) { reject(err); return; }
    if (request) request.onsuccess = () => { result = request.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || (request && request.error) || new Error('IDB_TX'));
    tx.onabort = () => reject(tx.error || new Error('IDB_ABORT'));
  }));
}
async function memoryIdbGetAll() { return (await memoryIdbRun('readonly', (store) => store.getAll())) || []; }
async function memoryIdbPut(record) { await memoryIdbRun('readwrite', (store) => store.put(record)); }
async function memoryIdbDelete(id) { await memoryIdbRun('readwrite', (store) => store.delete(id)); }
function memoryReadLocal() {
  try {
    const raw = localStorage.getItem(MEMORY_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((row) => row && Number.isInteger(row.id) && row.id >= 0 && row.id < 6) : [];
  } catch (err) { return []; }
}
function memoryWriteLocal(list) {
  try { localStorage.setItem(MEMORY_LS_KEY, JSON.stringify(list.slice(0, 6))); return true; } catch (err) { return false; }
}
function memoryUpsertLocal(record) {
  const list = memoryReadLocal().filter((row) => row.id !== record.id);
  list.push(record);
  return memoryWriteLocal(list);
}
function memoryRemoveLocal(id) {
  const list = memoryReadLocal().filter((row) => row.id !== id);
  try {
    if (!list.length) localStorage.removeItem(MEMORY_LS_KEY);
    else memoryWriteLocal(list);
  } catch (err) { /* ignore */ }
}
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}
async function hydrateMemories() {
  let rows = [];
  if (!memoryIdbUnavailable) {
    try { rows = await memoryIdbGetAll(); }
    catch (err) { memoryIdbUnavailable = true; memoryDBPromise = null; rows = []; }
  }
  for (const row of memoryReadLocal()) {
    const i = Number(row.id);
    if (!Number.isInteger(i) || i < 0 || i >= 6) continue;
    const current = rows.find((entry) => entry && entry.id === i);
    if (!current || Number(row.updatedAt || 0) > Number(current.updatedAt || 0)) {
      rows = rows.filter((entry) => !entry || entry.id !== i);
      rows.push(row);
    }
  }
  for (const row of rows) {
    const i = Number(row.id);
    if (!Number.isInteger(i) || i < 0 || i >= 6) continue;
    const item = memoryState[i];
    item.blob = (typeof Blob !== 'undefined' && row.blob instanceof Blob) ? row.blob : null;
    item.dataUrl = typeof row.dataUrl === 'string' && /^data:image\//.test(row.dataUrl) ? row.dataUrl : null;
    item.caption = sliceChars(typeof row.caption === 'string' ? row.caption.replace(/\s+/g, ' ').trim() : '', 80);
    item.updatedAt = Number(row.updatedAt) || 0;
    item.storage = item.blob ? 'idb' : item.dataUrl ? 'local' : '';
  }
  refreshAllMemoryCards();
  if (memoryModalIndex >= 0) {
    const item = memoryState[memoryModalIndex];
    memoryDraftBlob = item.blob || null;
    memoryDraftDataUrl = item.dataUrl || null;
    applyMemoryPreview();
    updateMemoryButtons();
  }
}
function refreshAllMemoryCards() {
  for (let i = 0; i < memoryState.length; i += 1) refreshMemoryCard(i);
}
async function refreshMemoryCard(index) {
  const item = memoryState[index];
  if (!item) return;
  const seq = ++memoryLoadSeq[index];
  if (!engine || !engine._auroraNoel || typeof engine._auroraNoel.setMemoryCard !== 'function') return;
  let image = null;
  let src = '';
  if (item.blob) {
    try { src = URL.createObjectURL(item.blob); } catch (err) { src = ''; }
  } else if (item.dataUrl) src = item.dataUrl;
  if (src) {
    try {
      image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('IMAGE_DECODE'));
        img.src = src;
      });
    } catch (err) { image = null; }
    finally { if (item.blob) { try { URL.revokeObjectURL(src); } catch (err) { /* ignore */ } } }
  }
  if (seq !== memoryLoadSeq[index] || disposed) return;
  if (engine && engine._auroraNoel && typeof engine._auroraNoel.setMemoryCard === 'function') {
    engine._auroraNoel.setMemoryCard(index, { image, caption: item.caption });
  }
}
function compressMemoryPhoto(file) {
  return new Promise((resolve, reject) => {
    let url = '';
    try { url = URL.createObjectURL(file); } catch (err) { reject(err); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) throw new Error('IMAGE_EMPTY');
        const scale = Math.min(1, MEMORY_MAX_EDGE / Math.max(w, h));
        const width = Math.max(1, Math.round(w * scale));
        const height = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('CANVAS_2D');
        ctx.fillStyle = '#0b1422'; ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ }
          if (blob && blob.type === 'image/jpeg') resolve(blob);
          else reject(new Error('JPEG_ENCODE'));
        }, 'image/jpeg', MEMORY_JPEG_QUALITY);
      } catch (err) {
        try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ }
        reject(err);
      }
    };
    img.onerror = () => {
      try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ }
      reject(new Error('IMAGE_DECODE'));
    };
    img.src = url;
  });
}
function chooseMemoryFile(ev) {
  const input = ev && ev.target;
  const file = input && input.files && input.files[0];
  const resetInput = () => { try { if (input) input.value = ''; } catch (err) { /* ignore */ } };
  if (!file || memoryModalIndex < 0 || memorySaving) { resetInput(); return; }
  if (!file.type || !file.type.startsWith('image/')) { setMemoryStatus(t('memoryBadType'), true); resetInput(); return; }
  if (file.size > MEMORY_MAX_FILE) { setMemoryStatus(t('memoryTooLarge'), true); resetInput(); return; }
  const startedAt = memoryModalIndex;
  memorySaving = true;
  updateMemoryButtons();
  setMemoryStatus(t('memoryCompress'));
  compressMemoryPhoto(file).then((blob) => {
    if (memoryModalIndex !== startedAt || disposed) return;
    memorySaving = false;
    memoryDraftBlob = blob;
    memoryDraftDataUrl = null;
    applyMemoryPreview();
    updateMemoryButtons();
    setMemoryStatus(t('memoryReady'));
  }).catch(() => {
    if (memoryModalIndex !== startedAt || disposed) return;
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memoryDecodeFailed'), true);
  }).finally(resetInput);
}
async function writeMemoryRecord(index, caption) {
  const record = { id: index, caption, updatedAt: Date.now() };
  if (memoryDraftBlob) record.blob = memoryDraftBlob;
  else if (memoryDraftDataUrl) record.dataUrl = memoryDraftDataUrl;
  let usedFallback = false;
  try {
    if (memoryIdbUnavailable) throw new Error('IDB_UNAVAILABLE');
    await memoryIdbPut(record);
    memoryRemoveLocal(index);
  } catch (idbError) {
    memoryIdbUnavailable = true;
    memoryDBPromise = null;
    usedFallback = true;
    const fallback = { id: index, caption, updatedAt: Date.now() };
    let dataUrl = memoryDraftDataUrl;
    if (memoryDraftBlob) dataUrl = await blobToDataUrl(memoryDraftBlob);
    if (dataUrl) fallback.dataUrl = dataUrl;
    if (!memoryUpsertLocal(fallback)) throw new Error('LOCAL_STORAGE_FULL');
    record.updatedAt = fallback.updatedAt;
  }
  const item = memoryState[index];
  item.blob = memoryDraftBlob || null;
  item.dataUrl = memoryDraftBlob ? null : (memoryDraftDataUrl || null);
  item.caption = caption;
  item.updatedAt = record.updatedAt;
  item.storage = usedFallback ? 'local' : 'idb';
  return usedFallback;
}
async function saveMemory() {
  if (memoryModalIndex < 0 || memorySaving) return;
  const i = memoryModalIndex;
  const caption = sliceChars(String(els['memory-caption'] ? els['memory-caption'].value : '').replace(/\s+/g, ' ').trim(), 80);
  memorySaving = true;
  updateMemoryButtons();
  setMemoryStatus(t('memorySaving'));
  try {
    const usedFallback = await writeMemoryRecord(i, caption);
    if (memoryModalIndex !== i || disposed) return;
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memorySaved') + (usedFallback ? ' ' + t('memoryStoredLocal') : ''));
    announce(t('memorySaved'));
    await refreshMemoryCard(i);
  } catch (err) {
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memorySaveFailed'), true);
  }
}
async function removeMemoryPhoto() {
  if (memoryModalIndex < 0 || memorySaving || !memoryHasPhoto()) return;
  const i = memoryModalIndex;
  const caption = sliceChars(String(els['memory-caption'] ? els['memory-caption'].value : '').replace(/\s+/g, ' ').trim(), 80);
  memorySaving = true;
  updateMemoryButtons();
  setMemoryStatus(t('memorySaving'));
  try {
    const record = { id: i, caption, updatedAt: Date.now() };
    let usedFallback = false;
    try {
      if (memoryIdbUnavailable) throw new Error('IDB_UNAVAILABLE');
      await memoryIdbPut(record);
      memoryRemoveLocal(i);
    } catch (idbError) {
      memoryIdbUnavailable = true;
      memoryDBPromise = null;
      usedFallback = true;
      if (!memoryUpsertLocal(record)) throw new Error('LOCAL_STORAGE_FULL');
    }
    memoryDraftBlob = null;
    memoryDraftDataUrl = null;
    const item = memoryState[i];
    item.blob = null; item.dataUrl = null; item.caption = caption; item.storage = usedFallback ? 'local' : 'idb';
    item.updatedAt = record.updatedAt;
    applyMemoryPreview();
    if (memoryModalIndex !== i || disposed) return;
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memoryPhotoRemoved'));
    await refreshMemoryCard(i);
  } catch (err) {
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memoryRemoveFailed'), true);
  }
}
async function resetMemory() {
  if (memoryModalIndex < 0 || memorySaving) return;
  const i = memoryModalIndex;
  memorySaving = true;
  updateMemoryButtons();
  try {
    if (!memoryIdbUnavailable) {
      try { await memoryIdbDelete(i); }
      catch (err) { memoryIdbUnavailable = true; memoryDBPromise = null; }
    }
    memoryRemoveLocal(i);
    memoryDraftBlob = null;
    memoryDraftDataUrl = null;
    const item = memoryState[i];
    item.blob = null; item.dataUrl = null; item.caption = ''; item.storage = ''; item.updatedAt = Date.now();
    if (els['memory-caption']) els['memory-caption'].value = memoryFallback(i);
    applyMemoryPreview();
    if (memoryModalIndex !== i || disposed) return;
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memoryResetDone'));
    announce(t('memoryResetDone'));
    await refreshMemoryCard(i);
  } catch (err) {
    memorySaving = false;
    updateMemoryButtons();
    setMemoryStatus(t('memorySaveFailed'), true);
  }
}

/* --------------------------------------------------------------- poster */
const POSTER_DISPLAY = '"Christmas Display", "Palatino Linotype", Georgia, "Times New Roman", serif';
const POSTER_SERIF = 'Georgia, "Songti SC", "STSong", "SimSun", serif';
const POSTER_SANS = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", Arial, sans-serif';
let posterGeneration = 0;

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverImage(ctx, image, dx, dy, dw, dh) {
  const iw = Number(image && image.width) || 0;
  const ih = Number(image && image.height) || 0;
  if (iw < 2 || ih < 2) return;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = Math.min(iw, dw / scale);
  const sh = Math.min(ih, dh / scale);
  const sx = Math.max(0, (iw - sw) / 2);
  const sy = Math.max(0, (ih - sh) / 2);
  ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
}

function drawContainImage(ctx, image, dx, dy, dw, dh) {
  const iw = Number(image && image.width) || 0;
  const ih = Number(image && image.height) || 0;
  if (iw < 2 || ih < 2) return;
  const scale = Math.min(dw / iw, dh / ih);
  const w = iw * scale;
  const h = ih * scale;
  ctx.drawImage(image, dx + (dw - w) / 2, dy + (dh - h) / 2, w, h);
}

function setPosterFont(ctx, text, maxWidth, weight, size, family) {
  let px = size;
  do {
    ctx.font = weight + ' ' + px + 'px ' + family;
    if (ctx.measureText(text).width <= maxWidth) break;
    px -= 2;
  } while (px > 20);
  return px;
}

function wrapPosterText(ctx, text, maxWidth, maxLines) {
  const paragraphs = String(text == null ? '' : text).replace(/\r/g, '').split('\n');
  const lines = [];
  for (const para of paragraphs) {
    let line = '';
    for (const ch of Array.from(para)) {
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line.trimEnd());
        line = ch === ' ' ? '' : ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line.trimEnd());
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  return lines;
}

function preparePosterSource() {
  if (!engine) return false;
  try {
    if (typeof engine._resize === 'function') engine._resize();
    if (typeof engine._renderFrame === 'function') engine._renderFrame(0);
  } catch (err) { return false; }
  const stage = els['christmas-stage'];
  return !!(stage && stage.width > 2 && stage.height > 2);
}

function paintPosterBackdrop(ctx, width, height) {
  const base = ctx.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, '#030914');
  base.addColorStop(0.5, '#081b32');
  base.addColorStop(1, '#050d18');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  const aurora = ctx.createRadialGradient(width * 0.28, height * 0.14, 0, width * 0.28, height * 0.14, width * 0.8);
  aurora.addColorStop(0, 'rgba(103,216,189,0.16)');
  aurora.addColorStop(0.45, 'rgba(68,115,155,0.07)');
  aurora.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aurora;
  ctx.fillRect(0, 0, width, height);
  const warm = ctx.createRadialGradient(width * 0.68, height * 0.3, 0, width * 0.68, height * 0.3, width * 0.52);
  warm.addColorStop(0, 'rgba(241,211,154,0.07)');
  warm.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, width, height);
}

function drawPosterScene(ctx, x, y, w, h, radius) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.fillStyle = '#06131d';
  ctx.fillRect(x, y, w, h);
  const skyCanvas = els['christmas-sky-gl'];
  if (skyCanvas && skyCanvas.width > 1 && skyCanvas.height > 1) {
    try { drawCoverImage(ctx, skyCanvas, x, y, w, h); } catch (err) { /* keep the midnight base */ }
  }
  const stage = els['christmas-stage'];
  if (stage && stage.width > 1 && stage.height > 1) {
    /* Never crop the tree, topper or gifts: sky fills the frame, the stage is contained. */
    try { drawContainImage(ctx, stage, x, y, w, h); } catch (err) { /* keep the sky */ }
  }
  const top = ctx.createLinearGradient(0, y, 0, y + 180);
  top.addColorStop(0, 'rgba(3,9,20,0.45)');
  top.addColorStop(1, 'rgba(3,9,20,0)');
  ctx.fillStyle = top;
  ctx.fillRect(x, y, w, 180);
  const low = ctx.createLinearGradient(0, y + h - 230, 0, y + h);
  low.addColorStop(0, 'rgba(3,9,20,0)');
  low.addColorStop(1, 'rgba(3,9,20,0.6)');
  ctx.fillStyle = low;
  ctx.fillRect(x, y + h - 230, w, 230);
  ctx.restore();
}

function buildPosterCanvas(style) {
  const square = style === 'square';
  const width = 1080;
  const height = square ? 1080 : 1920;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const snap = engine && engine.christmasSnapshot ? engine.christmasSnapshot() : null;
  const rawName = els['poster-name'] ? els['poster-name'].value : '';
  const rawMessage = els['poster-message'] ? els['poster-message'].value : '';
  const name = sliceChars(cleanWishField(rawName), 24) || t('posterDefaultName');
  const message = sliceChars(cleanWishField(rawMessage), 80) || t('posterDefaultMsg');
  const tree = snap ? (lang === 'en' ? snap.labelEn : snap.label) : '';
  const palette = snap ? (lang === 'en' ? snap.themeLabelEn : snap.themeLabel) : '';

  paintPosterBackdrop(ctx, width, height);
  if (square) {
    drawPosterScene(ctx, 0, 0, width, 790, 0);
    const shade = ctx.createLinearGradient(0, 420, 0, 1080);
    shade.addColorStop(0, 'rgba(3,9,20,0)');
    shade.addColorStop(0.42, 'rgba(3,9,20,0.24)');
    shade.addColorStop(0.72, 'rgba(3,9,20,0.86)');
    shade.addColorStop(1, 'rgba(3,9,20,0.985)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 420, 1080, 660);
    const crown = ctx.createLinearGradient(0, 0, 0, 230);
    crown.addColorStop(0, 'rgba(3,9,20,0.62)');
    crown.addColorStop(1, 'rgba(3,9,20,0)');
    ctx.fillStyle = crown;
    ctx.fillRect(0, 0, 1080, 230);
    ctx.strokeStyle = 'rgba(241,211,154,0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, 1024, 1024);

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,229,179,0.8)';
    ctx.font = '500 22px ' + POSTER_SANS;
    ctx.fillText('HJ.FORM / 04', 64, 84);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(226,238,245,0.76)';
    ctx.fillText('AURORA NOËL', 1016, 84);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff4df';
    setPosterFont(ctx, 'Merry Christmas', 948, 'italic 600', 94, POSTER_DISPLAY);
    ctx.fillText('Merry Christmas', 64, 760);
    ctx.fillStyle = 'rgba(226,238,245,0.94)';
    ctx.font = '400 32px ' + POSTER_SERIF;
    const lines = wrapPosterText(ctx, message, 920, 3);
    let y = 818;
    for (const line of lines) { ctx.fillText(line, 64, y); y += 46; }
    const sigY = Math.min(966, y + 8);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(241,211,154,0.94)';
    ctx.font = 'italic 500 32px ' + POSTER_DISPLAY;
    ctx.fillText('— ' + name, 1016, sigY);

    ctx.strokeStyle = 'rgba(241,211,154,0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(64, 994);
    ctx.lineTo(1016, 994);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(226,238,245,0.76)';
    setPosterFont(ctx, t('posterLine'), 690, '400', 22, POSTER_SERIF);
    ctx.fillText(t('posterLine'), 64, 1037);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(241,211,154,0.62)';
    ctx.font = '500 18px ' + POSTER_SANS;
    ctx.fillText('HJ.FORM', 1016, 1037);
    return canvas;
  }

  drawPosterScene(ctx, 48, 64, 984, 554, 30);
  ctx.save();
  roundRectPath(ctx, 48, 64, 984, 554, 30);
  ctx.strokeStyle = 'rgba(241,211,154,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,229,179,0.8)';
  ctx.font = '500 22px ' + POSTER_SANS;
  ctx.fillText('HJ.FORM / 04', 84, 110);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(226,238,245,0.76)';
  ctx.fillText('AURORA NOËL', 996, 110);

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(103,216,189,0.82)';
  ctx.font = '500 22px ' + POSTER_SANS;
  ctx.fillText(tree + ' · ' + palette, 88, 706);
  const rule = ctx.createLinearGradient(88, 730, 448, 730);
  rule.addColorStop(0, 'rgba(103,216,189,0.86)');
  rule.addColorStop(0.55, 'rgba(241,211,154,0.72)');
  rule.addColorStop(1, 'rgba(241,211,154,0)');
  ctx.fillStyle = rule;
  ctx.fillRect(88, 730, 360, 2);
  ctx.fillStyle = '#fff4df';
  setPosterFont(ctx, 'Merry Christmas', 904, 'italic 600', 114, POSTER_DISPLAY);
  ctx.fillText('Merry Christmas', 84, 886);
  ctx.fillStyle = 'rgba(226,238,245,0.95)';
  ctx.font = '400 40px ' + POSTER_SERIF;
  const lines = wrapPosterText(ctx, message, 900, 4);
  let y = 992;
  for (const line of lines) { ctx.fillText(line, 88, y); y += 68; }
  const sigY = Math.min(1570, y + 32);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(241,211,154,0.94)';
  ctx.font = 'italic 500 38px ' + POSTER_DISPLAY;
  ctx.fillText('— ' + name, 992, sigY);

  ctx.fillStyle = 'rgba(241,211,154,0.34)';
  ctx.fillRect(404, 1606, 112, 1);
  ctx.fillRect(564, 1606, 112, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241,211,154,0.72)';
  ctx.font = '22px ' + POSTER_SERIF;
  ctx.fillText('✦', 540, 1614);

  ctx.strokeStyle = 'rgba(241,211,154,0.23)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(88, 1750);
  ctx.lineTo(992, 1750);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(226,238,245,0.78)';
  setPosterFont(ctx, t('posterLine'), 900, '400', 30, POSTER_SERIF);
  ctx.fillText(t('posterLine'), 88, 1808);
  ctx.fillStyle = 'rgba(241,211,154,0.62)';
  ctx.font = '500 18px ' + POSTER_SANS;
  ctx.fillText(t('posterEdition'), 88, 1856);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(226,238,245,0.5)';
  ctx.fillText('HJ.FORM / 04', 992, 1856);
  return canvas;
}

function setPosterBusy(uiBusy) {
  posterBusy = !!uiBusy;
  if (els['poster-make']) els['poster-make'].disabled = posterBusy;
  if (els['poster-preview']) els['poster-preview'].classList.toggle('is-loading', posterBusy);
  document.querySelectorAll('.xmas-poster-style').forEach((btn) => { btn.disabled = posterBusy; });
}

function revokePosterBlob() {
  if (posterUrl) {
    try { URL.revokeObjectURL(posterUrl); } catch (err) { /* ignore */ }
  }
  posterUrl = '';
  posterBlob = null;
}

function posterFilename() {
  const d = new Date();
  return 'HJFORM-AURORA-NOEL-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + posterStyle + '.png';
}

function setPosterStyle(style) {
  posterStyle = style === 'square' ? 'square' : 'portrait';
  if (els['poster-preview'] && els['poster-preview'].parentElement) els['poster-preview'].parentElement.dataset.style = posterStyle;
  document.querySelectorAll('.xmas-poster-style').forEach((btn) => {
    const on = btn.dataset.posterStyle === posterStyle;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

async function generatePoster(statusKey) {
  if (!posterOpen || posterBusy) return;
  const token = ++posterGeneration;
  setPosterBusy(true);
  setText('poster-status', t('posterMaking'));
  if (els['poster-save']) els['poster-save'].disabled = true;
  try {
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    if (token !== posterGeneration || !posterOpen) return;
    if (!preparePosterSource()) throw new Error('POSTER_SOURCE_EMPTY');
    const canvas = buildPosterCanvas(posterStyle);
    if (!canvas) throw new Error('POSTER_CANVAS_EMPTY');
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((value) => { if (value) resolve(value); else reject(new Error('POSTER_BLOB_EMPTY')); }, 'image/png');
    });
    if (token !== posterGeneration || !posterOpen) return;
    revokePosterBlob();
    posterBlob = blob;
    posterUrl = URL.createObjectURL(blob);
    if (els['poster-preview']) {
      els['poster-preview'].src = posterUrl;
      els['poster-preview'].alt = t('posterAlt');
    }
    if (els['poster-save']) els['poster-save'].disabled = false;
    if (els['poster-share']) els['poster-share'].hidden = typeof navigator === 'undefined' || typeof navigator.share !== 'function';
    setText('poster-status', t(statusKey || 'posterReady'));
  } catch (err) {
    if (token === posterGeneration && posterOpen) {
      describePosterFailure(err);
    }
  } finally {
    if (token === posterGeneration && posterOpen) setPosterBusy(false);
  }
}

function describePosterFailure(err) {
  const empty = err && String(err.message || '').indexOf('EMPTY') >= 0;
  setText('poster-status', t(empty ? 'posterEmpty' : 'posterFailed'));
  announce(t(empty ? 'posterEmpty' : 'posterFailed'));
}

function openPoster() {
  if (!engine || !introReady()) { announce(t('introPlaying')); return; }
  if (wishDrawerOpen) closeWishDrawer(false);
  closeWishDetail(false);
  hideBlessing();
  if (cabinOpen) closeCabin(false);
  if (posterOpen) return;
  posterOpen = true;
  posterGeneration++;
  revokePosterBlob();
  if (els['poster-preview']) { els['poster-preview'].removeAttribute('src'); els['poster-preview'].alt = t('posterAlt'); }
  if (els['poster-save']) els['poster-save'].disabled = true;
  if (els['poster-share']) els['poster-share'].hidden = true;
  if (els['poster-backdrop']) els['poster-backdrop'].hidden = false;
  if (els['poster-dialog']) { els['poster-dialog'].hidden = false; els['poster-dialog'].setAttribute('aria-hidden', 'false'); }
  setPosterStyle(posterStyle);
  setText('poster-status', '');
  if (els.app) els.app.dataset.poster = 'open';
  generatePoster('posterReady');
  if (els['poster-name']) setTimeout(() => { try { els['poster-name'].focus(); } catch (err) { /* ignore */ } }, 80);
}

function closePoster() {
  if (!posterOpen) return;
  posterOpen = false;
  posterGeneration++;
  posterBusy = false;
  revokePosterBlob();
  if (els['poster-preview']) { els['poster-preview'].removeAttribute('src'); els['poster-preview'].alt = ''; els['poster-preview'].classList.remove('is-loading'); }
  if (els['poster-dialog']) { els['poster-dialog'].hidden = true; els['poster-dialog'].setAttribute('aria-hidden', 'true'); }
  if (els['poster-backdrop']) els['poster-backdrop'].hidden = true;
  if (els['poster-save']) els['poster-save'].disabled = true;
  if (els['poster-share']) els['poster-share'].hidden = true;
  if (els['poster-make']) els['poster-make'].disabled = false;
  document.querySelectorAll('.xmas-poster-style').forEach((btn) => { btn.disabled = false; });
  setText('poster-status', '');
  if (els.app) els.app.dataset.poster = 'closed';
  if (els['poster-btn']) { try { els['poster-btn'].focus(); } catch (err) { /* ignore */ } }
}

function syncPosterLanguage() {
  if (els['poster-preview']) els['poster-preview'].alt = posterOpen ? t('posterAlt') : '';
  if (posterOpen && !posterBusy) generatePoster('posterReady');
}

function savePosterFile() {
  if (!posterBlob || !posterUrl) { setText('poster-status', t('posterEmpty')); return; }
  const link = document.createElement('a');
  link.href = posterUrl;
  link.download = posterFilename();
  link.style.display = 'none';
  document.body.appendChild(link);
  try { link.click(); } catch (err) { /* handled below */ }
  link.remove();
  setText('poster-status', t('posterSaved'));
  announce(t('posterSaved'));
}

async function sharePosterFile() {
  if (!posterBlob) { setText('poster-status', t('posterEmpty')); return; }
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    setText('poster-status', t('posterNoShare'));
    return;
  }
  try {
    let file = null;
    if (typeof File === 'function') file = new File([posterBlob], posterFilename(), { type: 'image/png' });
    if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'AURORA NOËL', text: t('posterLine') });
    } else {
      await navigator.share({ title: 'AURORA NOËL', text: t('posterLine'), url: location.href });
    }
    setText('poster-status', t('posterShared'));
    announce(t('posterShared'));
  } catch (err) {
    const message = err && err.name === 'AbortError' ? t('posterShareCancel') : t('posterShareFailed');
    setText('poster-status', message);
    if (err && err.name !== 'AbortError') announce(message);
  }
}

function fallbackCopyText(text) {
  try {
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly', '');
    input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand && document.execCommand('copy');
    input.remove();
    return !!ok;
  } catch (err) { return false; }
}

async function copyPosterLink() {
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(location.href);
      ok = true;
    }
  } catch (err) { ok = false; }
  if (!ok) ok = fallbackCopyText(location.href);
  const message = t(ok ? 'posterCopied' : 'posterCopyFailed');
  setText('poster-status', message);
  announce(message);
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
  if (pose === 'point' || mode === 'point') return t('posePoint');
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

const POINTER_LABELS = {
  gift: 'pointerGift', ornament: 'pointerOrnament', memory: 'pointerMemory', wish: 'pointerWish',
  cabin: 'pointerCabin', 'cabin-door': 'pointerCabinDoor', 'cabin-window': 'pointerCabinWindow',
  snowman: 'pointerSnowman', lantern: 'pointerLantern', barrel: 'pointerBarrel',
  fence: 'pointerFence', apple: 'pointerApple'
};
let lastGesturePointerLabel = '';

function updateGestureReticle(aim) {
  const ret = $('gesture-reticle');
  if (!ret) return;
  const labelEl = $('gesture-reticle-label');
  const on = !!(aim && aim.active && gesturePanelOpen && !disposed);
  ret.dataset.active = on ? 'true' : 'false';
  if (!on) {
    ret.dataset.target = 'false'; ret.dataset.pressed = 'false'; ret.dataset.phase = 'idle';
    ret.dataset.labelSide = 'below';
    ret.style.removeProperty('--xmas-press-angle');
    if (labelEl && lastGesturePointerLabel) { labelEl.textContent = ''; lastGesturePointerLabel = ''; }
    return;
  }
  const phase = aim.phase || 'tracking';
  const pressed = !!aim.pressed || phase === 'bending' || phase === 'latched';
  const target = aim.target && aim.target.type ? aim.target : null;
  ret.dataset.target = target ? 'true' : 'false';
  ret.dataset.pressed = pressed ? 'true' : 'false';
  ret.dataset.phase = phase;
  ret.dataset.snapped = aim.snapped ? 'true' : 'false';
  const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
  const sx = Number.isFinite(aim.screenX) ? aim.screenX : Math.max(0, Math.min(1, aim.x)) * vw;
  const sy = Number.isFinite(aim.screenY) ? aim.screenY : Math.max(0, Math.min(1, aim.y)) * vh;
  ret.style.left = Math.round(sx * 10) / 10 + 'px';
  ret.style.top = Math.round(sy * 10) / 10 + 'px';
  /* Low gifts are the most reachable targets from a seated camera. Flip the
     hint above the reticle so the bottom action dock never hides its copy. */
  ret.dataset.labelSide = sy > vh - 220 ? 'above' : 'below';
  const press = Math.max(0, Math.min(1, Number(aim.progress) || 0));
  ret.style.setProperty('--xmas-press-angle', (press * 360).toFixed(1) + 'deg');
  /* A target name is the click affordance; while pressing, explain release. */
  let label;
  if (phase === 'latched') label = t('pointerRelease');
  else if (phase === 'bending') label = t('pointerDwell');
  else if (target) label = t(POINTER_LABELS[target.type] || 'pointerClick');
  else label = t(aim.armed ? 'pointerClick' : 'pointerMove');
  if (labelEl && label !== lastGesturePointerLabel) {
    labelEl.textContent = label;
    lastGesturePointerLabel = label;
  }
}

function handleHands(hands, result) {
  if (!result || !engine) return;
  const count = Array.isArray(hands) ? hands.length : 0;
  setGestureReadout(poseLabel(result.pose, result.mode, count), false);
  const isFist = result.pose === 'fist' || result.mode === 'gather';
  const isOpen = result.pose === 'open' || result.mode === 'scatter';
  if (isFist) {
    gestureFistLatch = false;
  } else if (isOpen && !gestureFistLatch) {
    gestureFistLatch = true;
    if (introReady()) announce(t('poseOpen'));
  } else if (!isOpen) {
    gestureFistLatch = false;
  }
  // One adapter, one classifier stream: controller still owns scatter/gather;
  // engine adds hold, quick-fist burst, wave cooldown and the gesture mouse.
  // Modals take the click target away until the user returns to the stage.
  const pointerBlocked = !!(wishDrawerOpen || blessingVisible || posterOpen || cabinOpen || wishDetailIndex >= 0 || memoryModalIndex >= 0);
  let aim = null;
  try {
    engine.interact('noelHands', { hands, result, pointerBlocked });
    aim = engine.christmasGestureAim ? engine.christmasGestureAim() : null;
    updateGestureReticle(aim);
  } catch (err) { updateGestureReticle(null); }
  if (aim && aim.active) setGestureReadout(t('posePoint'), false);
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
      const compactGesture = window.matchMedia('(max-width: 760px)').matches || window.matchMedia('(pointer: coarse)').matches;
      gesture = new controllerMod.GestureController({
        getEngine: () => engine,
        video: $('gesture-video'),
        config: {
          baseHz: compactGesture ? 15 : 18, minHz: 15, maxHz: compactGesture ? 18 : 20,
          sceneNextGapEnter: 99, scenePrevGapEnter: -1
        },
        mainThreadHz: 15,
        onLandmarks: handleLandmarks,
        onHands: handleHands,
        onState: (info) => {
          if (disposed) return;
          statusForGesture(info);
          if (!info || info.state !== 'active') {
            updateGestureReticle(null);
            if (engine) { try { engine.interact('gather', {}); } catch (err) { /* engine may be switching modes */ } }
          }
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
  updateGestureReticle(null);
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
  push(els['frost-toggle'], 'click', cycleChristmasFrost);
  push(els['snow-toggle'], 'click', toggleChristmasSnow);
  push(els['shake-btn'], 'click', shakeChristmasScene);
  push(els['mute-toggle'], 'click', toggleChristmasMute);
  push(els['wish-btn'], 'click', () => { if (wishDrawerOpen) closeWishDrawer(false); else openWishDrawer(); });
  push(els['wish-close'], 'click', () => closeWishDrawer(true));
  push(els['wish-backdrop'], 'click', () => closeWishDrawer(true));
  push(els['wish-form'], 'submit', submitWish);
  push(els['wish-text'], 'input', updateWishCounter);
  push(els['wish-list'], 'click', (ev) => {
    const btn = ev.target && ev.target.closest ? ev.target.closest('.xmas-wish__open') : null;
    if (!btn) return;
    openWishDetail(Number(btn.dataset.wishIndex));
  });
  push(els['wish-detail-close'], 'click', () => closeWishDetail(true));
  push(els['wish-detail-backdrop'], 'click', () => closeWishDetail(true));
  push(els['wish-detail-delete'], 'click', requestDeleteWish);
  push(els['memory-close'], 'click', () => closeMemory(true));
  push(els['memory-backdrop'], 'click', () => closeMemory(true));
  push(els['memory-upload'], 'click', () => {
    if (memorySaving || memoryModalIndex < 0) return;
    try { els['memory-file']?.click(); } catch (err) { /* ignore */ }
  });
  push(els['memory-file'], 'change', chooseMemoryFile);
  push(els['memory-save'], 'click', saveMemory);
  push(els['memory-delete'], 'click', removeMemoryPhoto);
  push(els['memory-reset'], 'click', resetMemory);
  push(els['cabin-close'], 'click', () => closeCabin(true));
  push(els['cabin-backdrop'], 'click', () => closeCabin(true));
  push(els['cabin-wish'], 'click', () => { closeCabin(false); openWishDrawer(); });
  push(els['poster-btn'], 'click', () => openPoster());
  push(els['poster-close'], 'click', closePoster);
  push(els['poster-backdrop'], 'click', closePoster);
  push(els['poster-form'], 'submit', (ev) => {
    ev.preventDefault();
    generatePoster('posterReady');
  });
  document.querySelectorAll('.xmas-poster-style').forEach((btn) => {
    push(btn, 'click', () => {
      const next = btn.dataset.posterStyle === 'square' ? 'square' : 'portrait';
      if (next === posterStyle) return;
      setPosterStyle(next);
      generatePoster('posterReady');
    });
  });
  push(els['poster-save'], 'click', savePosterFile);
  push(els['poster-share'], 'click', sharePosterFile);
  push(els['poster-copy'], 'click', copyPosterLink);
  push(els['blessing-close'], 'click', closeBlessing);
  push(els['gesture-btn'], 'click', toggleGesture);
  push($('gesture-close'), 'click', () => {
    closeGesturePanel();
    els['gesture-btn']?.focus();
  });

  const keydown = (ev) => {
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'Escape') {
      if (memoryModalIndex >= 0) { ev.preventDefault(); closeMemory(true); return; }
      if (posterOpen) { ev.preventDefault(); closePoster(); return; }
      if (cabinOpen) { ev.preventDefault(); closeCabin(true); return; }
      if (wishDetailIndex >= 0) { ev.preventDefault(); closeWishDetail(true); return; }
      if (wishDrawerOpen) { ev.preventDefault(); closeWishDrawer(true); return; }
      if (blessingVisible) { ev.preventDefault(); closeBlessing(); return; }
      if (gesturePanelOpen) { ev.preventDefault(); closeGesturePanel(); return; }
    }
    const target = ev.target;
    const tag = target && target.tagName ? String(target.tagName).toLowerCase() : '';
    if (posterOpen || cabinOpen || wishDetailIndex >= 0 || wishDrawerOpen || gesturePanelOpen || memoryModalIndex >= 0 || tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;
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
    if (posterOpen || cabinOpen || wishDetailIndex >= 0 || wishDrawerOpen || memoryModalIndex >= 0 || !engine) return;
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
  if (giftHoverTimer) { clearTimeout(giftHoverTimer); giftHoverTimer = 0; }
  if (wishDeleteTimer) { clearTimeout(wishDeleteTimer); wishDeleteTimer = 0; }
  releaseMemoryPreview();
  revokePosterBlob();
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
  loadComfortPrefs();
  mountSky();
  applyLanguage('zh');
  renderWishes();
  updatePhaseUI(0);
  bindEvents();
  syncGiftProgress();
  hydrateMemories().catch(() => { /* local memory is optional */ });

  const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let initialTree = 0;
  try { const q = new URLSearchParams(location.search); const tq = Number(q.get('tree')); if (Number.isInteger(tq) && tq >= 0 && tq < CHRISTMAS_TREES.length) initialTree = tq; } catch (err) { /* ignore */ }
  const isMobile = window.matchMedia('(max-width: 760px)').matches || window.matchMedia('(pointer: coarse)').matches;
  let lastUiAt = 0, skyAcc = 0, skyLowLoad = false;

  const options = {
    reduced,
    mode: 'christmas',
    treeMode: initialTree,
    transparentStage: true,
    dayMode: false,
    mobile: isMobile,
    onStatus: (status) => {
      if (!status) return;
      if (status.state === 'ready') markReady(status);
      else if (status.state === 'loading' && status.phase === 'three') {
        /* Keep the loading pill honest while the large vendor module downloads
           on a slow connection; the stage is not broken yet. */
        if (els['xmas-status']) {
          const slow = Number(status.elapsedMs) >= 6000;
          els['xmas-status'].textContent = t(slow ? 'loadingSlow' : 'loadingEngine');
        }
      }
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
          /* The polar sky is a slow backdrop, not a foreground animation.
             Accumulate its time and paint at 24 Hz on desktop / 12 Hz on
             phones. When the stage governor sees sustained slow frames,
             cadence drops to 4 / 5 Hz and sky.setBudget() lowers only this
             layer's internal resolution; the tree keeps full resolution. */
          const q = engine && engine.quality;
          if (q) {
            if (!skyLowLoad && q.ema > 24) skyLowLoad = true;
            else if (skyLowLoad && q.ema < 19) skyLowLoad = false;
          }
          if (sky && typeof sky.setBudget === 'function') sky.setBudget(skyLowLoad);
          skyAcc += Math.min(0.08, Math.max(0, Number(dt) || 0));
          const cadence = skyLowLoad ? (isMobile ? 1 / 5 : 1 / 4) : (isMobile ? 1 / 12 : 1 / 24);
          if (skyAcc >= cadence) {
            // The polar sky is the permanent home of this place, not a reveal effect.
            if (typeof sky.setStory === 'function') sky.setStory(1, 1, reduced);
            sky.render(skyAcc);
            skyAcc = 0;
          }
        } catch (err) { /* sky owns its own fail-safe */ }
      }
      /* DOM/HUD reads at 10 Hz on phones (30 Hz desktop), not per rAF. */
      const now = performance.now();
      if (now - lastUiAt >= (isMobile ? 100 : 33)) { lastUiAt = now; tick(); }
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
    onCabin: () => openCabin(),
    onGiftHover: (info) => setGiftHover(info),
    onWish: (info) => {
      if (!info || !Number.isInteger(info.index)) return;
      openWishDetail(info.index);
    },
    onMemory: (info) => {
      if (!info || !Number.isInteger(info.index)) return;
      openMemory(info.index);
    },
    onOrnament: (info) => {
      const kind = info && info.kind ? String(info.kind).toUpperCase() : 'ORNAMENT';
      announce((lang === 'en' ? 'Ornament rung: ' : '挂饰已点亮：') + kind);
      if (app) app.dataset.lastOrnament = kind;
    }
  };

try {
/* Yield one paint so the basic stage and controls are usable while the HD
   engine graph settles, then reuse the browser's preloaded module instance. */
await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
if (disposed) return;
const { ParticleEngine } = await import('./engine.js?v=9016');
if (disposed) return;
engine = new ParticleEngine(els['christmas-stage'], options);
    applyComfortEffects();
    window.__christmasLab = {
      version: VERSION,
      get engine() { return engine; },
      get sky() { return sky; },
      snapshot: pageSnapshot,
      replay: replayIntro,
      skipIntro,
      openPoster,
      closePoster,
      openCabin,
      closeCabin,
      openMemory,
      closeMemory,
      /* Deterministic gesture replay for automated checks and manual debugging.
         preview:true reveals the gesture HUD without requesting a real camera. */
      simulateHands: (hands, result, opts) => {
        if (opts && opts.preview === true) {
          gesturePanelOpen = true;
          if (els['gesture-preview']) els['gesture-preview'].hidden = false;
          if (els['gesture-btn']) els['gesture-btn'].setAttribute('aria-pressed', 'true');
        }
        handleHands(hands, result);
        return engine ? engine.christmasGestureAim() : null;
      },
      memorySnapshot: () => ({
        open: memoryModalIndex >= 0,
        index: memoryModalIndex,
        hydrated: memoryState.filter((m) => m.blob || m.dataUrl || m.caption).length,
        idbUnavailable: memoryIdbUnavailable
      }),
      switchTree: (index) => switchTree(index, 'api')
    };
    await engine.init();
    if (disposed) return;
    try { if (engine.setChristmasWishes) { const storedWishes = safeReadWishes(); engine.setChristmasWishes(storedWishes.length, false, storedWishes); } } catch (err) { /* optional glow */ }
    markReady({ count: engine.data ? engine.data.count : 0 });
    refreshAllMemoryCards();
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
    wishing: { open: wishDrawerOpen, stored: safeReadWishes().length, rendered: els['wish-list'] ? els['wish-list'].querySelectorAll('.xmas-wish').length : 0, detail: wishDetailIndex >= 0 },
    poster: { open: posterOpen, style: posterStyle, busy: posterBusy, hasBlob: !!posterBlob },
    cabin: { open: cabinOpen },
    memory: { open: memoryModalIndex >= 0, index: memoryModalIndex, stored: memoryState.filter((m) => m.blob || m.dataUrl || m.caption).length, idbUnavailable: memoryIdbUnavailable },
    lastGift: els.app ? els.app.dataset.lastGift || null : null,
    bloom: engine && engine._bloomCompositeMaterial ? { strength: engine._bloomCompositeMaterial.uniforms.uStrength.value, exposure: engine._bloomCompositeMaterial.uniforms.uExposure.value } : null
  };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
