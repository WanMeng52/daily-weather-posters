/* ==========================================================================
   HJ.FORM · i18n.js —— 全站中英双语切换（原生 JS，无依赖）
   1) 语言字典（zh / en）：界面文案集中管理
   2) 按 data-i18n / data-i18n-html / data-i18n-placeholder /
      data-i18n-aria / data-i18n-title 批量替换页面文字
   3) [ZH / EN] 极简切换按钮 + localStorage 记忆
   4) 同源 iframe（page-shell / 海报）与宿主语言同步：storage 事件 + 广播
   由 index.html / detail.html 在 main.js 之前以 defer 引入。
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJ_I18N) return;

  var KEY = 'hj-lang';

  var DICT = {
    /* ---------- 首页 / 通用 ---------- */
    title_index: {
      zh: 'HJ.FORM — 计算艺术与空间设计',
      en: 'HJ.FORM — Computational Art & Spatial Design'
    },
    title_about: { zh: '关于 — HJ.FORM', en: 'About — HJ.FORM' },
    title_projects: { zh: '作品集 — HJ.FORM', en: 'Projects — HJ.FORM' },
    title_archive: { zh: '作品画廊 — HJ.FORM', en: 'Gallery — HJ.FORM' },
    title_studio: { zh: '工作室 — HJ.FORM', en: 'Studio — HJ.FORM' },
    brand_name: { zh: 'HJ.FORM', en: 'HJ.FORM' },
    brand_role: { zh: '计算艺术与空间设计', en: 'Computational Art & Spatial Design' },
    brand_tagline: { zh: '形态，持续生成。', en: 'FORM IN MOTION.' },
    brand_field: { zh: '环境设计 · 计算艺术 · AIGC 影像', en: 'Environmental Design / Computational Art / AIGC Film' },
    brand_sub: { zh: '计算艺术与空间设计', en: 'COMPUTATIONAL ART' },
    /* ---------- About / 品牌页 ---------- */
    about_kicker: { zh: '关于', en: 'ABOUT' },
    about_bio_a: {
      zh: 'HJ.FORM 是一个以空间设计、计算艺术与影像创作为核心的个人实践。',
      en: 'HJ.FORM is an independent practice centred on spatial design, computational art and moving image.'
    },
    about_bio_b: {
      zh: '每日天气海报是其中持续进行的形态研究，保留为旗下独立艺术项目，历史作品署名不变。',
      en: 'Daily Weather Posters continues as an ongoing study of form — a separate project under the name, with all past work credited as before.'
    },
    about_back: { zh: '返回首页', en: 'BACK TO COVER' },
    field_spatial: { zh: '环境设计', en: 'ENVIRONMENTAL DESIGN' },
    field_computational: { zh: '计算艺术', en: 'COMPUTATIONAL ART' },
    field_aigc: { zh: 'AIGC影像', en: 'AIGC FILM' },
    /* ---------- Projects / 作品集 ---------- */
    projects_kicker: { zh: '作品索引', en: 'INDEX' },
    projects_title_zh: { zh: '个人作品集', en: 'SELECTED WORKS' },
    projects_sub: {
      zh: '七件作品，关于光、结构与日常栖居的片段。',
      en: 'Seven works — fragments of light, structure and dwelling.'
    },
    projects_empty: { zh: '作品列表需要启用 JavaScript 才能读取。', en: 'JavaScript is required to read the works index.' },
    projects_open_aria: { zh: '打开作品', en: 'Open project' },
    projects_preview_alt: { zh: '作品预览图', en: 'Project preview' },
    projects_loading: { zh: '正在读取作品…', en: 'READING WORKS…' },
    projects_empty_list: {
      zh: '作品清单里还没有内容，可按 id / title / category / image / link / desc 字段添加。',
      en: 'No works yet — add entries with id / title / category / image / link / desc.'
    },
    projects_count_zero: { zh: '0 件作品', en: '0 WORKS' },
    projects_count_suffix: { zh: ' 件作品', en: ' WORKS' },
    projects_no_fetch: { zh: '当前浏览器不支持 fetch，无法读取作品清单。', en: 'This browser does not support fetch, so the works index cannot be read.' },
    projects_failed: { zh: '读取失败', en: 'READ FAILED' },
    projects_fetch_failed: { zh: '无法读取作品清单', en: 'Could not read the works index' },
    projects_file_hint: { zh: '若用 file:// 直接打开，请改用本地静态服务器预览。', en: 'When opening via file://, preview through a local static server instead.' },
    unknown_error: { zh: '未知错误', en: 'unknown error' },
    projects_about_kicker: { zh: '关于', en: 'ABOUT' },
    projects_about_bio: {
      zh: 'HJ.FORM 以空间设计、计算艺术与影像为方法，关注光、结构与人的停留。每日天气海报作为独立项目并行。',
      en: 'HJ.FORM works across spatial design, computational art and moving image — on light, structure and the places people pause. Daily Weather Posters runs alongside as a separate project.'
    },
    projects_practice_title: { zh: '创作方向', en: 'PRACTICE AREAS' },
    projects_list_aria: { zh: '作品列表', en: 'Works list' },
    practice_spatial: { zh: '空间设计', en: 'SPATIAL DESIGN' },
    practice_spatial_desc: { zh: '从建筑到家具，在尺度之间组织光线与停留。', en: 'From buildings to furniture, organising light and pause across scales.' },
    practice_moving: { zh: '影像', en: 'MOVING IMAGE' },
    practice_moving_desc: { zh: '以影像搭建世界，也保留一次安静的注视。', en: 'Building worlds in moving image, and holding one quiet look.' },
    practice_computational: { zh: '计算艺术', en: 'COMPUTATIONAL ART' },
    practice_computational_desc: { zh: '以代码与数据推演形态，让图形持续生长。', en: 'Form pushed through code and data, always still growing.' },
    /* ---------- 独立首屏（boot screen） ---------- */
    cover_title: { zh: '每日气象', en: 'DAILY WEATHER' },
    cover_sub: { zh: '设计实验室 / 2026', en: 'DESIGN LAB / 2026' },
    cover_enter: { zh: 'ENTER / 进入网站', en: 'ENTER' },
    cover_projects: { zh: '作品', en: 'PROJECTS' },
    cover_archive: { zh: '归档', en: 'ARCHIVE' },
    cover_about: { zh: '关于', en: 'ABOUT' },
    cover_studio: { zh: '工作室', en: 'STUDIO' },
    field_gesture: { zh: "手势", en: "Gestures" },
    field_voice: { zh: "语音", en: "Voice" },
    field_wait: { zh: "等待识别", en: "Waiting" },
    field_camera: { zh: "摄像头未启用 · 仅本地处理，不上传画面", en: "Camera off · Local processing only" },
    field_mic: { zh: "麦克风默认关闭 · 不保存录音与语音历史", en: "Microphone off · No audio or transcripts saved" },
    field_local: { zh: "设备端识别", en: "On device" },
    field_install: { zh: "下载中文语音包", en: "Download Chinese speech pack" },
    field_online: { zh: "在线识别", en: "Online" },
    field_stop: { zh: "停止语音", en: "Stop listening" },
    field_cancel: { zh: "取消", en: "Cancel" },
    field_confirm: { zh: "同意并开始", en: "Agree and start" },
    field_disclose: { zh: "在线识别会把音频发送至浏览器的在线语音服务（非本地）。是否同意本次使用？", en: "Online recognition sends audio to your browser’s speech service. Allow this once?" },
    field_gest_title: { zh: "GESTURE FIELD · 本地识别", en: "GESTURE FIELD · On device" },
    field_voice_title: { zh: "VOICE · 中文空间指令", en: "VOICE · Speak a Chinese command" },
    field_skip: { zh: "跳过动画", en: "Skip" },
    field_play: { zh: "重播序幕", en: "Replay" },
    field_city: { zh: "切换城市", en: "City" },
    field_back: { zh: "← 返回主站", en: "← Home" },
    field_help: { zh: "操作说明", en: "Controls" },
    field_humidity: { zh: "湿度", en: "Humidity" },
    field_wind: { zh: "风速", en: "Wind speed" },
    field_close: { zh: "关闭", en: "Close" },
    field_hold: { zh: "长按解构", en: "Hold to scatter" },
    field_return: { zh: "返回首页", en: "Home" },
    field_error: { zh: "无法建立粒子场", en: "Particle field unavailable" },
    field_earth: { zh: "EARTH / 地球", en: "EARTH" },
    field_terrain: { zh: "TERRAIN / 地形", en: "TERRAIN" },
    field_hud: { zh: "HUD / 遥测与设置", en: "HUD / Settings" },
    field_forecast: { zh: "等待实时数据…", en: "Waiting for live data…" },
    field_mobile: { zh: "移动", en: "Mobile" },
    field_standard: { zh: "标准", en: "Standard" },
    field_high: { zh: "高画质", en: "High" },
    field_fps: { zh: "FPS 与画质为设备实测/自适应值，不宣称固定帧率达标。", en: "Quality adjusts to frame time." },
    field_help33: { zh: "手势 张开手掌解构 · 握拳重聚 · 单手移动旋转 · 双手小幅拉开 / 合拢为放大 / 缩小 · 大幅拉开并保持在地球与地形之间切换· 大幅合拢并保持返回上一级 · 手离开画面即回稳。", en: "Open your palm to scatter, close your fist to gather. Move one hand to rotate. Spread or pinch two hands to zoom. Hold a wide or narrow gap to change scenes." },
    field_help_vsign: { zh: "V 形模型切换 单手比出 V 形（食指与中指伸直、无名指与小指收起），保持约半秒，看到“V 形 · 可滑动”后向左或向上滑＝下一模型，向右或向下滑＝上一模型。一次滑动只切换一次；收起 V 形再比出，才可再次触发。双手动作、张掌与握拳不会触发模型切换。", en: "V-sign model switch: make a V with index and middle fingers while the other two are folded. Hold about half a second until the UI reads V · ready, then swipe left/up for the next model or right/down for the previous one. One swipe fires once; lower and remake the V to re-arm. Two-hand poses, an open palm and a fist never trigger a model switch." },
    field_help_mobius: { zh: "MÖBIUS FIELD 一条持续半扭转的闭合粒子带：宽面翻入窄脊，再向景深与内缘回卷。细粒子持续沿带流动，风影响流速，湿度影响聚合层次，天气只改变辅助色；结构保持半扭转带，不宣称真实材料或物理模拟。离线参数为 3600 段，粒子密度随 30K / 80K / 150K 档位伸缩。", en: "MÖBIUS FIELD is one continuously half-twisted closed particle band: a wide veil folds into a narrow ridge, then turns through depth and back to its inner edge. Fine particles keep streaming; wind changes flow speed, humidity changes the gathered layers and weather changes accents only. The band structure never breaks with weather. This is an artwork, not a materials or physics simulation. Its offline seed uses 3,600 segments; particle density scales across 30K / 80K / 150K." },
    field_help34: { zh: "鼠标与键盘 移动扰动 · 拖动旋转 · 长按解构；↑ / ↓ 双向切换场景，空格长按解构，1–6 切换天气模拟，L 实时天气，M 依模型注册表轮换（含 MÖBIUS），U 直达 URBAN，D 开关 HUD；E 地球 / T 地形仍可用于 TERRAIN 场景切换。", en: "Drag to rotate; hold to scatter. Use ↑/↓ for adjacent scenes, Space to hold-scatter, 1–6 for weather presets, L for live weather, M to cycle the unified MODEL registry (including MÖBIUS), U for URBAN and D for HUD. E/T for Earth and Terrain still apply inside TERRAIN." },
    field_help35: { zh: "语音 启用后说“返回地球 / 查看地形 / 放大 / 缩小 / 向左旋转 / 向右旋转 / 解构粒子 / 重聚粒子 / 切换城市 / 查看天气 / 重播动画 / 停止语音”。每次主动启用只识别一句，不后台监听。", en: "Say one command in Chinese, such as “返回地球”, “查看地形”, “放大” or “重聚粒子”." },
    field_help36: { zh: "隐私 摄像头仅在你点击“启用手势”后开启，MediaPipe 本地推理，不上传、不录制、不保存画面。关闭手势或离开页面即释放摄像头与识别资源。", en: "Hand tracking runs on this device. No frames are saved or uploaded. Disable gestures to release the camera." },
    field_help37: { zh: "语音隐私 麦克风仅在你主动启用语音后开启，不保存录音或语音历史。优先使用设备端中文识别；浏览器没有本地语音包时会先征得你的单独同意，才会调用浏览器在线识别服务。", en: "Voice is off by default. We request separate consent before using online recognition. No recordings are saved." },
    field_opt_terrain: { zh: "地形", en: "TERRAIN" },
    field_opt_atmosphere: { zh: "形态", en: "ATMOSPHERE" },
    field_opt_clear: { zh: "晴", en: "CLEAR" },
    field_opt_clouds: { zh: "阴", en: "CLOUD" },
    field_opt_rain: { zh: "雨", en: "RAIN" },
    field_opt_snow: { zh: "雪", en: "SNOW" },
    field_opt_storm: { zh: "大风", en: "WIND" },
    field_opt_fog: { zh: "雾", en: "FOG" },
    field_opt_live: { zh: "实时", en: "LIVE" },
    lab_entry_kicker: { zh: '粒子互动实验室 · PARTICLE LAB', en: 'PARTICLE LAB · SPATIAL INTERACTION' },
    lab_entry_desc: { zh: '实时天气驱动的粒子场：EARTH 地球、TERRAIN 地形与液态实验。', en: 'Live-weather particle fields: EARTH, TERRAIN and liquid experiments.' },
    lab_entry_cta: { zh: '进入实验室 →', en: 'ENTER LAB →' },
    cover_eyebrow_a: { zh: 'HJ.FORM · 计算艺术与空间设计', en: 'HJ.FORM · COMPUTATIONAL ART & SPATIAL DESIGN' },
    cover_eyebrow_b: { zh: '空间 / 计算 / 影像', en: 'SPACE / COMPUTATION / IMAGE' },

    /* 首页互动与档案区（含 ARIA / 动态状态） */
    tarot_kicker: { zh: '每日互动', en: 'DAILY INTERACTION' },
    tarot_title: { zh: '今日塔罗', en: 'TODAY’S TAROT' },
    tarot_hint: { zh: '爱情 · 事业 · 财运，各抽一次', en: 'LOVE · CAREER · FORTUNE — one draw each' },
    tarot_loading: { zh: '正在读取今日牌面', en: 'READING TODAY’S CARDS' },
    tarot_poster_loading: { zh: '正在读取今日海报…', en: 'LOADING TODAY’S POSTERS…' },
    tarot_noscript: { zh: '启用 JavaScript 后即可进行今日抽牌。', en: 'Enable JavaScript to draw today’s cards.' },
    recent_days: { zh: '最近五天', en: 'LAST FIVE DAYS' },
    recent_days_hint: { zh: '点击某一天，展开当天全部海报', en: 'Select a day to expand all its posters' },
    range_label: { zh: '时间范围', en: 'TIME RANGE' },
    range_7: { zh: '近 7 天', en: 'LAST 7 DAYS' },
    range_30: { zh: '近 30 天', en: 'LAST 30 DAYS' },
    range_all: { zh: '全部', en: 'ALL' },
    view_gallery: { zh: '查看完整画廊 →', en: 'VIEW FULL GALLERY →' },
    browse_type: { zh: '按类型浏览', en: 'BROWSE BY TYPE' },
    recent_experiments: { zh: '最近的实验', en: 'RECENT EXPERIMENTS' },
    cat_all: { zh: '全部 <b>—</b>', en: 'ALL <b>—</b>' },
    cat_typo: { zh: '排版 <b>—</b>', en: 'TYPOGRAPHY <b>—</b>' },
    cat_spatial: { zh: '空间 <b>—</b>', en: 'SPATIAL <b>—</b>' },
    cat_ipui: { zh: '界面 <b>—</b>', en: 'INTERFACE <b>—</b>' },
    cat_color: { zh: '色彩 <b>—</b>', en: 'COLOR <b>—</b>' },
    cat_arch: { zh: '建筑 <b>—</b>', en: 'ARCHITECTURE <b>—</b>' },
    cat_texture: { zh: '材质 <b>—</b>', en: 'TEXTURE <b>—</b>' },
    /* ---------- V4 首屏 / 实时三维气象装置 ---------- */
    v4_lede_a: {
      zh: '关于空间设计、计算艺术与影像创作的个人实践。',
      en: 'An independent practice in spatial design, computational art and moving image.'
    },
    v4_lede_b: {
      zh: '每日天气是持续进行的形态研究之一。',
      en: 'Daily weather is an ongoing exploration of form.'
    },
    v4_rule: { zh: '形态，持续生成。', en: 'FORM IN MOTION.' },
    v4_live_default: { zh: '默认天气', en: 'DEFAULT WEATHER' },
    v4_live_live: { zh: '实时天气', en: 'LIVE WEATHER' },
    v4_live_unavailable: { zh: '无天气数据 · 艺术地形', en: 'NO WEATHER DATA · ART TERRAIN' },
    v4_scene_unavailable: { zh: '无天气数据', en: 'WEATHER UNAVAILABLE' },
    v4_i_loc: { zh: '实时天气', en: 'LIVE WEATHER' },
    v4_i_temp: { zh: '温度', en: 'TEMPERATURE' },
    v4_i_wind: { zh: '风', en: 'WIND' },
    v4_i_hum: { zh: '湿度', en: 'HUMIDITY' },
    v4_i_scene: { zh: '场景', en: 'SCENE' },
    v4_i_render: { zh: '渲染', en: 'RENDER' },
    v4_await: { zh: '正在读取', en: 'READING' },
    v4_dir_na: { zh: '方向 —', en: 'DIR —' },
    v4_fog: { zh: '雾化密度', en: 'FOG DENSITY' },
    v4_form: { zh: '天气 → 形态', en: 'WEATHER → FORM' },
    v4_thermal: { zh: '热力 → 色温', en: 'THERMAL → COLOR' },
    v4_cool: { zh: '冷', en: 'COOL' },
    v4_neutral: { zh: '中性', en: 'NEUTRAL' },
    v4_warm: { zh: '暖', en: 'WARM' },
    v4_hot: { zh: '炙热', en: 'HOT' },
    v4_scene_default: { zh: '默认 / 校准中', en: 'DEFAULT / CALIBRATING' },
    v4_stage_loading: { zh: '正在生成三维气象', en: 'GENERATING THE WEATHER FIELD' },
    v4_stage_live: { zh: '实时天气 · 已就绪', en: 'LIVE WEATHER · READY' },
    v4_stage_static: { zh: '当前设备以静态方式呈现', en: 'STATIC VIEW ON THIS DEVICE' },
    v4_stage_reduced: { zh: '已按系统设置减少动态', en: 'MOTION REDUCED BY SYSTEM SETTING' },
    v4_forecast: { zh: '七日预报', en: 'SEVEN-DAY FORECAST' },
    v4_forecast_open: { zh: '七日预报', en: '7-DAY' },
    v4_forecast_scope: { zh: '预报天气 · 点击日期驱动形态', en: 'FORECAST · PICK A DAY TO BEND THE FORM' },
    v4_forecast_note: { zh: '正式封面固定展示长沙预报；不是归档天气。', en: 'The cover forecast is fixed to Changsha, not the archive.' },
    v4_restore_live: { zh: '恢复实时天气', en: 'BACK TO LIVE' },
    v4_label_forecast: { zh: '预报天气', en: 'FORECAST WEATHER' },
    v4_label_archive: { zh: '归档天气', en: 'ARCHIVE WEATHER' },
    v4_today: { zh: '今天', en: 'TODAY' },
    v4_wx_clear: { zh: '晴', en: 'CLEAR' },
    v4_wx_clouds: { zh: '云', en: 'CLOUD' },
    v4_wx_rain: { zh: '雨', en: 'RAIN' },
    v4_wx_snow: { zh: '雪', en: 'SNOW' },
    v4_wx_storm: { zh: '风暴', en: 'STORM' },
    v4_wx_fog: { zh: '雾', en: 'FOG' },
    v4_perf: { zh: '画质', en: 'QUALITY' },
    v4_gov_note: { zh: '根据实际帧率自动调节', en: 'Adjusted automatically from measured frame time' },
    /* ---------- 站点导航 ---------- */
    nav_posters: { zh: '每日海报', en: 'DAILY POSTERS' },
    nav_lab: { zh: '粒子实验室', en: 'PARTICLE LAB' },
    nav_projects: { zh: '作品集', en: 'PROJECTS' },
    nav_archive: { zh: '归档', en: 'ARCHIVE' },
    nav_studio: { zh: '工作室', en: 'STUDIO' },
    nav_about: { zh: '关于', en: 'ABOUT' },
    sub: {
      zh: '每日三张 · 长沙当日天气 · 视觉流派轮换',
      en: 'THREE POSTERS A DAY · CHANGSHA WEATHER · ROTATING VISUAL GENRES'
    },
    /* 巨型主标题：中文两行排版，保持与英文版相近的标题块高度 */
    hero_title: {
      zh: '每日气象<br><em>与排版实验</em>',
      en: 'DAILY WEATHER<br><em>POSTERS</em>'
    },
    hero_desc: {
      zh: '每日海报、粒子场与互动实验——一个以天气、城市与计算过程为材料的独立艺术实践。',
      en: 'Daily posters, particle fields and interactive studies — an independent practice working with weather, cities and computation.'
    },
    hero_cta_today: { zh: '今日海报', en: 'TODAY’S POSTERS' },
    hero_cta_today_meta: { zh: '今日 · 03 件研究', en: 'TODAY · 03 STUDIES' },
    hero_cta_archive: { zh: '五日档案', en: 'FIVE-DAY ARCHIVE' },
    hero_cta_archive_meta: { zh: '最近五天', en: 'LAST FIVE DAYS' },
    loc_label: {
      zh: '实时天气 /',
      en: 'LIVE WEATHER /'
    },
    loc_city: {
      zh: '长沙',
      en: 'CHANGSHA'
    },
    /* 今日盲盒：画廊上方置顶的静态展示卡 */
    gacha_title: {
      zh: "[ 📅 TODAY'S DRAW / 今日盲盒 ]",
      en: "[ 📅 TODAY'S DRAW / DAILY BLIND BOX ]"
    },
    gacha_sub: {
      zh: '最新归档 · 每日更新 · 点击查看',
      en: 'LATEST ARCHIVE · DAILY UPDATE · CLICK TO OPEN'
    },
    search_ph: {
      zh: '搜索标题 / 分类 / 日期...',
      en: 'Search title / category / date...'
    },
    search_aria: {
      zh: '搜索标题、分类或日期',
      en: 'Search title, category or date'
    },
    nav_type: { zh: '类型', en: 'TYPE' },
    nav_year: { zh: '年份', en: 'YEAR' },
    nav_month: { zh: '月份', en: 'MONTH' },
    opt_all_types: { zh: '全部类型', en: 'ALL TYPES' },
    opt_all_years: { zh: '全部年份', en: 'ALL YEARS' },
    opt_all_months: { zh: '全部月份', en: 'ALL MONTHS' },
    enter_archive: { zh: '进入归档', en: 'ENTER ARCHIVE' },
    wheel_sub: {
      zh: '四时 · 十二个月 · 单一荧光绿',
      en: 'FOUR SEASONS · TWELVE MONTHS · ONE LIME ACCENT'
    },
    season_winter: { zh: '冬', en: 'WIN' },
    season_spring: { zh: '春', en: 'SPR' },
    season_summer: { zh: '夏', en: 'SUM' },
    season_autumn: { zh: '秋', en: 'AUT' },

    /* ---------- 12 月明度阶 ---------- */
    month_01: { zh: '一月 · 静默 · 冷缩', en: 'JAN · QUIET · SHRINK' },
    month_02: { zh: '二月 · 冻结 · 低功耗', en: 'FEB · FREEZE · IDLE' },
    month_03: { zh: '三月 · 初始化 · 上行', en: 'MAR · BOOT · RISING' },
    month_04: { zh: '四月 · 生长 · 分叉', en: 'APR · GROW · BRANCH' },
    month_05: { zh: '五月 · 扩散 · 同步', en: 'MAY · SPREAD · SYNC' },
    month_06: { zh: '六月 · 高能 · 充能', en: 'JUN · CHARGE · HIGH' },
    month_07: { zh: '七月 · 过载 · 峰值', en: 'JUL · OVERLOAD · PEAK' },
    month_08: { zh: '八月 · 极限 · 报警', en: 'AUG · LIMIT · ALARM' },
    month_09: { zh: '九月 · 衰减 · 卸载', en: 'SEP · DECAY · UNLOAD' },
    month_10: { zh: '十月 · 警告 · 校准', en: 'OCT · WARN · TUNE' },
    month_11: { zh: '十一月 · 余温 · 回收', en: 'NOV · EMBER · REUSE' },
    month_12: { zh: '十二月 · 冷却 · 归档', en: 'DEC · COOL · ARCHIVE' },

    /* ---------- 工具位 ---------- */
    rail_figma: {
      zh: '视觉校准与组件库。网格与字距在这里定稿。',
      en: 'Visual calibration and component libraries. Grids and kerning are finalized here.'
    },
    rail_adobe: {
      zh: '正文字体的合法来源。商用授权在此取得。',
      en: 'A legitimate source for body faces. Commercial licenses are obtained here.'
    },
    rail_cm: {
      zh: '版式参考与纹理。只取结构，不取素材。',
      en: 'Layout references and textures. Take the structure, not the assets.'
    },

    /* ---------- 页脚 ---------- */
    sponsor: { zh: '❤️ 赞助支持本站', en: '❤️ SUPPORT THIS SITE' },
    support_kicker: { zh: '支持', en: 'SUPPORT' },
    support_title: { zh: 'SUPPORT HJ.FORM', en: 'SUPPORT HJ.FORM' },
    support_body: {
      zh: 'HJ.FORM 是独立进行的计算艺术与免费设计工具实践。如果这些作品或工具对你有帮助，欢迎自愿支持后续创作与维护；支持不影响任何页面的免费访问与功能。',
      en: 'HJ.FORM is an independent computational-art and free-design-tool practice. If the work is useful to you, you are welcome to support its future making and maintenance voluntarily. Support never affects free access to any page or feature.'
    },
    support_afdian: { zh: '在爱发电支持', en: 'Support on Afdian' },
    support_note: {
      zh: '当前仅接入爱发电。微信、支付宝、GitHub Sponsors 等渠道尚未配置，因此不展示占位按钮或二维码。',
      en: 'Only Afdian is connected today. WeChat Pay, Alipay and GitHub Sponsors are not configured yet, so no placeholder buttons or QR codes are shown.'
    },
    legalnote: {
      zh: '本设计由 AI 辅助生成，经人工网格重排、字体选择与色彩校准。本站为免费学习资源库，不销售任何商品；若内容对你有用，可到爱发电请作者喝杯咖啡。摄影底图来自 <a href="https://unsplash.com" target="_blank" rel="noopener">Unsplash</a>（Unsplash License，免费可商用），仅作混合模式处理，不与原图构成再分发。',
      en: 'This design is AI-assisted, then manually re-gridded, type-set and color-calibrated. This site is a free learning archive and sells nothing; if it helps, you can buy the author a coffee on Afdian. Photography from <a href="https://unsplash.com" target="_blank" rel="noopener">Unsplash</a> (Unsplash License, free for commercial use), used only in blend modes and never redistributed as original imagery.'
    },

    /* ---------- ABOUT ----------
       品牌页只呈现 HJ.FORM 的实践陈述；姓名、学校、邮箱、微信等个人信息
       未获公开授权，不写入公开仓库，也不再保留在字典中。 */
    /* ---------- 详情页 ---------- */
    title_detail: { zh: '海报详情 — HJ.FORM', en: 'Poster Detail — HJ.FORM' },
    back_label: { zh: '返回画廊', en: 'BACK TO GALLERY' },
    hint: { zh: '点击放大', en: 'CLICK TO ZOOM' },
    notes_head: { zh: '设计说明', en: 'Design notes' },
    teach_data: { zh: '当天数据', en: 'Weather data' },
    teach_genre: { zh: '流派', en: 'Genre' },
    teach_grid: { zh: '排版法则', en: 'Grid law' },
    profile_label: { zh: '风格档案', en: 'Style profile' },
    sys_title: { zh: '设计解析', en: 'Design analysis' },
    sys_palette: { zh: '色彩', en: 'Colour' },
    sys_grid: { zh: '网格', en: 'Grid' },
    sys_type: { zh: '字体', en: 'Type' },
    reading_title: { zh: '延伸阅读', en: '' },
    reading_aria: { zh: '延伸阅读', en: 'Further reading' },
    btn_download: { zh: '免费下载图片', en: 'Free download' },
    btn_download_em: { zh: '免费 PNG · 一键下载 · 不可编辑', en: 'Free PNG · one click · not editable' },
    btn_download_note: { zh: '（仅供学习）', en: '(For study only)' },
    btn_source: { zh: '获取源文件（PSD / Figma）', en: 'Get source file (PSD / Figma)' },
    btn_source_em: { zh: '源文件 · 爱发电', en: 'Source file · Afdian' },
    btn_source_note: { zh: '（可商用授权）', en: '(Commercial licence)' },
    share_zh: { zh: '分享', en: 'SHARE' },
    kbd_hint: { zh: '← / → 切换上一张 / 下一张', en: '← / → PREV / NEXT' },
    toast_copied: { zh: '链接已复制，快去分享吧', en: 'Link copied — go share it' },
    like_aria: { zh: '点赞', en: 'Like' },
    luck_title: {
      zh: '今日运势',
      en: 'Daily fortune'
    },
    luck_aria: { zh: '今日运势', en: 'Luck forecast' },

    /* ---------- 作品案例 / 《最后一颗种子》 ---------- */
    title_project: { zh: '最后一颗种子 — HJ.FORM', en: 'The Last Seed — HJ.FORM' },
    seed_kicker: { zh: '影像 / AIGC 影片', en: 'MOVING IMAGE / AIGC FILM' },
    seed_title: { zh: '最后一颗种子', en: 'THE LAST SEED' },
    seed_tagline: {
      zh: '文明延续的秘密，不是征服宇宙，而是让生命继续生长。',
      en: 'The secret to a civilisation surviving is not conquering the cosmos — it is letting life keep growing.'
    },
    seed_code: { zh: '项目代号', en: 'PROJECT CODE' },
    seed_scroll: { zh: '向下观看', en: 'SCROLL' },
    seed_screen: { zh: '放映', en: 'SCREENING' },
    seed_screen_sub: { zh: '完整影片 · 02:56', en: 'FULL FILM · 02:56' },
    seed_no_video: { zh: '当前浏览器无法播放该视频。', en: 'This browser cannot play the film.' },
    seed_play: { zh: '播放影片', en: 'PLAY FILM' },
    seed_play_sub: { zh: '建议全屏 · 主动播放后加载', en: 'BEST IN FULLSCREEN · LOADS ON PLAY' },
    seed_f_category: { zh: '类别', en: 'CATEGORY' },
    seed_f_code: { zh: '项目代号', en: 'CODE' },
    seed_f_duration: { zh: '片长', en: 'DURATION' },
    seed_f_year: { zh: '年份', en: 'YEAR' },
    seed_f_format: { zh: '画幅', en: 'FORMAT' },
    seed_f_status: { zh: '状态', en: 'STATUS' },
    seed_jump_aria: { zh: '跳转到影片对应片段', en: 'Jump to this chapter' },
    seed_still_alt: { zh: '影片截帧', en: 'Film still' },
    seed_nav_world: { zh: '世界观', en: 'WORLD' },
    seed_world_title: { zh: '末世的另一种解法', en: 'ANOTHER ANSWER TO THE END' },
    seed_world_lead: { zh: '把宏大的文明危机，压缩成一次安静而具体的播种行为。', en: 'An apocalyptic crisis compressed into one quiet, physical act of sowing.' },
    seed_world_p1: {
      zh: '公元 2437 年，地球生态崩溃。人类启动「方舟计划」，把最后一批生态样本送入深空。最后一艘方舟 A-73 在宇宙中断裂，生态维护机器人 M0 坠落到一颗荒芜星球。',
      en: 'In 2437, the ecology of Earth collapses. Humanity launches Project Ark, sending the last ecological samples into deep space. The final ark, A-73, breaks apart in the void — and M0, an eco-maintenance robot, crashes onto a barren planet.'
    },
    seed_world_p2: {
      zh: '它只剩 7% 能源，和一具银色保险箱。箱中没有拯救文明的技术，只有一粒普通的种子。',
      en: 'It has 7% power left, and one silver case. Inside is no technology to save civilisation — only an ordinary seed.'
    },
    seed_world_p3: {
      zh: '影片把宏大的末世压缩为一次安静的播种：不依赖激烈冲突，而由机械动作、光线变化与环境声建立情感。科技在此既非救世主，也非反派，它只是把「继续生长」这件事，替人类做完。',
      en: 'The film compresses an apocalypse into a quiet sowing. Emotion is built not from conflict, but from mechanical gestures, changing light and ambient sound. Technology here is neither saviour nor villain: it simply finishes the act of growing on our behalf.'
    },
    seed_world_fig: { zh: '方舟残骸 / THE WRECK', en: 'THE WRECK / 方舟残骸' },
    seed_pal_1: { zh: '深空冷蓝', en: 'DEEP-SPACE BLUE' },
    seed_pal_2: { zh: '废土沙金', en: 'WASTELAND SAND' },
    seed_pal_3: { zh: '生命苔绿', en: 'LIVING MOSS' },
    seed_pal_4: { zh: '机械骨白', en: 'MACHINE BONE' },
    seed_nav_story: { zh: '分镜', en: 'STORY' },
    seed_story_title: { zh: '六段故事，一次播种', en: 'SIX CHAPTERS, ONE SOWING' },
    seed_storyboard_note: {
      zh: '原始规划为六个 30 秒段落；下列时间码已按真实成片校准，点击可跳转至对应片段。',
      en: 'The original plan used six 30-second blocks. The timecodes below are calibrated to the finished film — click any chapter to jump straight to it.'
    },
    seed_ch1_title: { zh: '苏醒', en: 'Awakening' },
    seed_ch1_body: {
      zh: '方舟断裂，求救信号将 M0 唤醒。它在残骸里发现银色保险箱，以及箱内极其微弱的生命信号。',
      en: 'The ark breaks apart. A distress signal wakes M0, who finds the silver case in the wreckage — and, inside it, an extremely faint signal of life.'
    },
    seed_ch2_title: { zh: '坠落', en: 'Descent' },
    seed_ch2_body: {
      zh: '逃生舱穿越大气层，坠毁在荒芜星球。M0 身受重伤，能源降至 3%。',
      en: 'The escape pod cuts through the atmosphere and crashes onto a barren planet. M0 is badly damaged; power falls to 3%.'
    },
    seed_ch3_title: { zh: '开启', en: 'The Casket' },
    seed_ch3_body: {
      zh: '撬开保险箱，里面只有一粒种子。林素的全息留言在风沙中响起：「带它去有泥土的地方，把春天带回来。」',
      en: 'The case is pried open: only a seed. Lin Su speaks through a hologram in the dust — take it somewhere with soil, and bring spring back.'
    },
    seed_ch4_title: { zh: '播种', en: 'Sowing' },
    seed_ch4_body: {
      zh: 'M0 在湿润的土壤中种下最后的希望，用机械手指轻轻拍平泥土。能源耗尽，屏幕亮起最后一个「^_^」。',
      en: 'M0 plants the last hope in wet soil and gently pats the earth with a mechanical finger. Power runs out; the screen lights up with one final ^_^.'
    },
    seed_ch5_title: { zh: '生长', en: 'Growth' },
    seed_ch5_body: {
      zh: '数百年后，种子长成遍布星球的森林。M0 的躯体成为苔藓与藤蔓的基座，小兽在它肩头跳跃。',
      en: 'Centuries later the seed has become a forest covering the planet. M0 stands as a base for moss and vines, while a small creature leaps across its shoulder.'
    },
    seed_ch6_title: { zh: '传承', en: 'Inheritance' },
    seed_ch6_body: {
      zh: '孩子从果实中找到刻着「M0」的芯片。母亲告诉他：这是春天的种子。',
      en: 'A child finds a chip engraved M0 inside a fruit. His mother tells him: this is the seed of spring.'
    },
    seed_nav_chars: { zh: '角色', en: 'CAST' },
    seed_chars_title: { zh: '机器、人类与森林', en: 'MACHINE, HUMAN, FOREST' },
    seed_chars_lead: {
      zh: '角色不做情绪表演：M0 的磨损、孩子的发光发辫、小兽的警觉，承担了全部的叙事重量。',
      en: 'No character performs emotion. The wear on M0, the child glowing braid and the wariness of the small creature carry the entire story.'
    },
    seed_char_m0: { zh: 'M0', en: 'M0' },
    seed_char_m0_role: { zh: '生态维护机器人 / ECO-MAINTENANCE UNIT', en: 'ECO-MAINTENANCE UNIT / 生态维护机器人' },
    seed_char_m0_meta: { zh: '0.5 m 双足机身 · 左臂断裂 · 左膝烧毁 · 能源 7% → 0%', en: '0.5 m biped · severed left arm · burnt left knee · power 7% to 0%' },
    seed_char_linsu: { zh: '林素', en: 'LIN SU' },
    seed_char_linsu_role: { zh: '方舟生态工程师 / ARK ECO-ENGINEER', en: 'ARK ECO-ENGINEER / 方舟生态工程师' },
    seed_char_linsu_meta: { zh: '52 岁 · 全息遗言 ·「科技……没能救我们」', en: '52 · holographic last message · technology could not save us' },
    seed_char_child: { zh: '孩子', en: 'THE CHILD' },
    seed_char_child_role: { zh: '森林原住民 / FOREST NATIVE', en: 'FOREST NATIVE / 森林原住民' },
    seed_char_child_meta: { zh: '9 岁 · 发光菌丝发辫 · 拾得 M0 芯片', en: '9 · glowing mycelium braid · finds the M0 chip' },
    seed_char_mother: { zh: '母亲', en: 'THE MOTHER' },
    seed_char_mother_role: { zh: '生态记录员 / ECO-RECORDER', en: 'ECO-RECORDER / 生态记录员' },
    seed_char_mother_meta: { zh: '32 岁 · 菌丝皮革背心 · 旧数据板', en: '32 · mycelium-leather vest · old data pad' },
    seed_char_beast: { zh: '小兽', en: 'THE BEAST' },
    seed_char_beast_role: { zh: '森林原生生物 / FOREST SPECIES', en: 'FOREST SPECIES / 森林原生生物' },
    seed_char_beast_meta: { zh: '体长 25 cm · 银灰短毛 · 三道深褐背纹 · 无外耳', en: '25 cm · silver-grey fur · three brown dorsal stripes · no outer ears' },
    seed_nav_posters: { zh: '海报', en: 'KEY ART' },
    seed_posters_title: { zh: '海报与原始设计说明', en: 'KEY ART & ORIGINAL DESIGN' },
    seed_posters_lead: {
      zh: '两张海报分别从「种子」与「遗言」两个切面进入故事；设计说明展板保留了完整的创作结构。',
      en: 'Two posters enter the story from different sides — the seed and the last message. The design board preserves the full creative structure.'
    },
    seed_poster_a_cap: { zh: '主海报 / KEY POSTER', en: 'KEY POSTER / 主海报' },
    seed_poster_a_alt: { zh: '《最后一颗种子》主海报：机器人 M0 在废土中捧起一粒种子', en: 'The Last Seed key poster: M0 holding a seed above the wasteland' },
    seed_poster_b_cap: { zh: '概念海报 / CONCEPT POSTER', en: 'CONCEPT POSTER / 概念海报' },
    seed_poster_b_alt: { zh: '《最后一颗种子》概念海报：废墟中生长的幼苗与机器人残骸', en: 'The Last Seed concept poster: a seedling growing among ruins and robot remains' },
    seed_board_open: { zh: '查看高清完整展板 ↗', en: 'VIEW FULL BOARD ↗' },
    seed_board_cap: {
      zh: '视频创意设计说明 / 含设计理念、叙事结构、角色三视图与制作流程。点击查看高清原图。',
      en: 'Video creative design statement — concept, narrative structure, character turnarounds and production process. Open the high-resolution board.'
    },
    seed_board_img_alt: { zh: '《最后一颗种子》视频创意设计说明展板', en: 'The Last Seed creative design statement board' },
    seed_nav_process: { zh: '过程', en: 'PROCESS' },
    seed_process_title: { zh: '从提示词到最后一帧', en: 'FROM PROMPT TO LAST FRAME' },
    seed_process_lead: {
      zh: 'AIGC 不是一次生成，而是一套可重复的导演方法：统一规格、拆分镜头、锁定质感，再用剪辑把情绪接起来。',
      en: 'AIGC is not a single generation but a repeatable directing method: fix the spec, split the shots, lock the texture, then edit the emotion together.'
    },
    seed_proc_a_title: { zh: '主题提炼 / THEME', en: 'THEME / 主题提炼' },
    seed_proc_a_body: { zh: '从剧本中提取「最后一粒种子、机器人牺牲、文明延续」三个核心意象，确定克制、温柔、带废土感的情绪基调。', en: 'Three core images were extracted from the script — the last seed, the robot sacrifice, the continuity of civilisation — setting a restrained, tender, wasteland tone.' },
    seed_proc_b_title: { zh: '世界构建 / WORLD', en: 'WORLD / 世界构建' },
    seed_proc_b_body: { zh: '建立方舟残骸、荒芜星球与未来森林三层空间，让环境本身承担叙事功能，并形成从死亡到新生的视觉转换。', en: 'Three spaces were built — ark wreck, barren planet, future forest — so the environment itself carries the narrative and turns death into new life.' },
    seed_proc_c_title: { zh: '镜头规划 / SHOT DESIGN', en: 'SHOT DESIGN / 镜头规划' },
    seed_proc_c_body: { zh: '优先选择特写、低机位与固定机位，通过机械手、胸口数码屏与种子入土等局部动作建立情感。', en: 'Close-ups, low angles and locked-off frames were prioritised; emotion is built through the mechanical hand, the chest display and the seed entering the soil.' },
    seed_proc_d_title: { zh: '节奏与声音 / RHYTHM', en: 'RHYTHM / 节奏与声音' },
    seed_proc_d_body: { zh: '前段使用低频机械声、无线电噪与警报；播种段抽掉低频、拉长停顿；森林段加入风声、雨声与细微生命声。', en: 'Low mechanical hum, radio noise and alarms open the film; the sowing section removes low frequencies and stretches the pauses; the forest adds wind, rain and tiny signs of life.' },
    seed_proc_e_title: { zh: '后期统一 / GRADE', en: 'GRADE / 后期统一' },
    seed_proc_e_body: { zh: '以冷蓝—灰黄—暖绿—暖紫的色彩递进统一光线与材质，同时控制转场强度，避免剪辑炫技。', en: 'A colour progression from cold blue to grey-gold to warm green and violet unifies light and material, while transitions stay quiet rather than showy.' },
    seed_credit_a: { zh: '影片、海报、角色设定与设计说明由 HJ.FORM 创作。本页图片为成片截帧与原始设计稿的网页版本，未另行生成。', en: 'The film, posters, character design and statement are by HJ.FORM. Images on this page are web versions of film stills and original artwork — nothing was regenerated for the site.' },
    seed_credit_b: { zh: '作品信息以原始设计文档与成片为准。创作规划中的 6 × 30 秒分段仅作结构参考，页面时间码按成片校准。', en: 'Details follow the original design documents and the finished film. The planned six 30-second blocks are structural reference only; timecodes are calibrated to the film.' },
    seed_back: { zh: '返回作品索引', en: 'BACK TO PROJECTS' },
    seed_footer_note: { zh: '案例 A-73 / M0', en: 'CASE A-73 / M0' },
    seed_load_failed: { zh: '无法读取作品数据，请通过本地静态服务器预览。', en: 'Could not load the project data. Please preview through a local static server.' },
    seed_video_blocked: { zh: '浏览器阻止了自动播放，请再次点击播放。', en: 'The browser blocked playback — please press play again.' },
    seed_video_playing: { zh: '正在播放影片。', en: 'Playing the film.' },
    seed_video_paused: { zh: '影片已暂停。', en: 'Film paused.' },
    seed_video_ended: { zh: '影片播放结束。', en: 'Film ended.' },
    work_code: { zh: '作品编号', en: 'WORK NO.' },
    work_scroll: { zh: '向下浏览', en: 'SCROLL' },
    work_nav_overview: { zh: '概览', en: 'OVERVIEW' },
    work_overview_title: { zh: '项目概览', en: 'PROJECT OVERVIEW' },
    work_nav_board: { zh: '展板', en: 'BOARD' },
    work_board_title: { zh: '原始设计展板', en: 'ORIGINAL DESIGN BOARD' },
    work_board_lead: { zh: '完整展板保留原始设计结构；页面图像为其中节选，点击查看高清原图。', en: 'The complete board retains its original structure; page images are excerpts. Click to view the full-resolution original.' },
    work_board_open: { zh: '查看高清完整展板 ↗', en: 'OPEN FULL-RESOLUTION BOARD ↗' },
    work_board_cap: { zh: '原始设计展板（网页发行版）。点击查看高清原图。', en: 'Original design board, web edition. Click for the full-resolution image.' },
    work_board_img_alt: { zh: '原始设计展板', en: 'Original design board' },
    work_zoom: { zh: '点击放大', en: 'CLICK TO ZOOM' },

    /* ---------- Archive / 归档画廊 ---------- */
    archive_meta: { zh: '长沙 · 每日海报档案', en: 'CHANGSHA · DAILY POSTER ARCHIVE' },
    archive_title: { zh: 'Gallery<em>/ 每日海报</em>', en: 'Gallery<em>/ DAILY POSTERS</em>' },
    archive_lede: {
      zh: '长沙每天生成 3 张海报，全部档案按年份、月份与流派归档；点击任意作品进入沉浸观展。',
      en: 'Three posters are generated in Changsha every day. The full archive is organised by year, month and genre — select any work to enter the immersive viewer.'
    },
    archive_lab_k: { zh: '实验作品', en: 'EXPERIMENTAL' },
    archive_lab_tags: { zh: '素材实验 · 模拟天气 · 不计入归档', en: 'MATERIAL STUDIES · SIMULATED WEATHER · NOT ARCHIVED' },
    archive_lab_note: {
      zh: '独立实验目录 <code>lab/</code>，天气为模拟数据，不计入作品总数。',
      en: 'A separate <code>lab/</code> directory for experiments; weather is simulated and excluded from the work count.'
    },
    archive_filter: { zh: '筛选', en: 'FILTER' },
    archive_year: { zh: '年份', en: 'YEAR' },
    archive_month: { zh: '月份', en: 'MONTH' },
    archive_genre: { zh: '流派', en: 'GENRE' },
    archive_range: { zh: '时间', en: 'TIME' },
    archive_search: { zh: '搜索', en: 'SEARCH' },
    archive_search_ph: { zh: '风格 / 中文 / 日期', en: 'STYLE / CHINESE / DATE' },
    archive_search_aria: { zh: '搜索作品', en: 'Search works' },
    archive_works_unit: { zh: '件作品', en: 'WORKS' },
    archive_all: { zh: '全部', en: 'ALL' },
    archive_empty_title: { zh: '这一范围内没有作品', en: 'NO WORKS IN THIS RANGE' },
    archive_empty_hint: { zh: '调整年份、月份或流派后再试。', en: 'Adjust the year, month or genre and try again.' },
    archive_back_home: { zh: '← 返回首页', en: '← BACK HOME' },
    archive_meta_date: { zh: '日期', en: 'DATE' },
    archive_meta_weather: { zh: '天气', en: 'WEATHER' },
    archive_meta_genre: { zh: '流派', en: 'GENRE' },
    archive_meta_module: { zh: '模块', en: 'MODULE' },
    archive_meta_index: { zh: '编号', en: 'NO.' },
    archive_viewer_switch: { zh: '切换', en: 'SWITCH' },
    archive_viewer_close: { zh: '关闭', en: 'CLOSE' },
    archive_ambience: { zh: '环境音', en: 'AMBIENCE' }
  };

  var lang = 'zh';
  try {
    if (localStorage.getItem(KEY) === 'en') lang = 'en';
  } catch (e) { /* 隐私模式下静默降级 */ }

  var rootEl = document.documentElement;
  rootEl.setAttribute('data-lang', lang);
  rootEl.setAttribute('lang', lang === 'en' ? 'en' : 'zh-CN');

  function value(key) {
    var entry = DICT[key];
    if (!entry) return null;
    if (entry[lang] !== undefined) return entry[lang];
    if (entry.zh !== undefined) return entry.zh;
    return null;
  }

  function paintToggles() {
    var list = document.querySelectorAll('.lang-toggle');
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      var zh = btn.querySelector('[data-lang-opt="zh"]');
      var en = btn.querySelector('[data-lang-opt="en"]');
      if (zh) zh.classList.toggle('on', lang === 'zh');
      if (en) en.classList.toggle('on', lang === 'en');
      btn.setAttribute('data-active-lang', lang);
      btn.setAttribute('aria-pressed', lang === 'en' ? 'true' : 'false');
      var label = lang === 'zh' ? '切换语言 / Switch language' : 'Switch language / 切换语言';
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
    }
  }

  /* 只替换文案，不动布局；root 传入子节点时可局部刷新（如下载按钮） */
  function replace(root) {
    root = root || document;
    if (!root.querySelectorAll) return;

    var i, el, v;
    var nodes = root.querySelectorAll('[data-i18n]');
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      v = value(el.getAttribute('data-i18n'));
      if (v === null) continue;
      if (el.hasAttribute('data-i18n-html')) {
        if (el.innerHTML !== v) el.innerHTML = v;
      } else if (el.textContent !== v) {
        el.textContent = v;
      }
    }

    nodes = root.querySelectorAll('[data-i18n-placeholder]');
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      v = value(el.getAttribute('data-i18n-placeholder'));
      if (v !== null) el.setAttribute('placeholder', v);
    }

    nodes = root.querySelectorAll('[data-i18n-aria]');
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      v = value(el.getAttribute('data-i18n-aria'));
      if (v !== null) el.setAttribute('aria-label', v);
    }

    nodes = root.querySelectorAll('[data-i18n-title]');
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      v = value(el.getAttribute('data-i18n-title'));
      if (v !== null) el.setAttribute('title', v);
    }

    if (root === document) paintToggles();
  }

  function dispatch() {
    try {
      window.dispatchEvent(new CustomEvent('hj:langchange', { detail: { lang: lang } }));
    } catch (e) {
      /* 老浏览器：先派发到 document，再手动转给 window */
      var ev = document.createEvent('CustomEvent');
      ev.initCustomEvent('hj:langchange', true, false, { lang: lang });
      document.dispatchEvent(ev);
    }
  }

  function setLang(next, fromStorage) {
    if (next !== 'zh' && next !== 'en') return;
    if (next === lang && !fromStorage) return;
    lang = next;
    rootEl.setAttribute('data-lang', lang);
    rootEl.setAttribute('lang', lang === 'en' ? 'en' : 'zh-CN');
    if (!fromStorage) {
      try { localStorage.setItem(KEY, lang); } catch (e) { /* 忽略 */ }
    }
    replace(document);
    dispatch();
  }

  /* 宿主与 iframe / 多标签页共用 localStorage：storage 事件只在“其他”文档触发，
     因此这里接收外部语言变更，避免重复写回造成循环。 */
  function syncFromStorage() {
    var next;
    try { next = localStorage.getItem(KEY); } catch (e) { return; }
    if ((next === 'zh' || next === 'en') && next !== lang) setLang(next, true);
  }

  function bindStorage() {
    window.addEventListener('storage', function (e) {
      if (!e || e.key === KEY || e.key === null) syncFromStorage();
    });
    /* page-shell 软导航后，如果宿主与 iframe 没有同时收到 storage，
       在重新可见时对齐一次，保证刷新 / 前进后退后的语言一致。 */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) syncFromStorage();
    });
  }

  function bind() {
    var list = document.querySelectorAll('.lang-toggle');
    for (var i = 0; i < list.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          setLang(lang === 'zh' ? 'en' : 'zh');
        });
      })(list[i]);
    }
  }

  window.HJ_I18N = {
    get lang() { return lang; },
    t: function (key) {
      var v = value(key);
      return v === null ? key : v;
    },
    apply: replace,
    setLang: setLang,
    sync: syncFromStorage,
    toggle: function () { setLang(lang === 'zh' ? 'en' : 'zh'); }
  };

  function boot() {
    replace(document);
    bind();
    bindStorage();
    syncFromStorage();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
