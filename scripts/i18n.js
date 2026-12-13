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
    brand_field: { zh: '环境设计 / 计算艺术 / AIGC影像', en: 'Environmental Design / Computational Art / AIGC Film' },
    brand_sub: { zh: '计算艺术与空间设计', en: 'COMPUTATIONAL ART' },
    /* ---------- About / 品牌页 ---------- */
    about_kicker: { zh: '关于 / ABOUT', en: 'ABOUT' },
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
      zh: '生成式排版、空间图形与界面设计的项目索引。数据来自同目录的 projects.json，纯静态读取。',
      en: 'An index of generative typography, spatial graphics and interface studies, read statically from projects.json.'
    },
    projects_empty: { zh: '作品列表需要启用 JavaScript 才能读取。', en: 'JavaScript is required to read the works index.' },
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
      zh: 'HJ.FORM 是一个以空间设计、计算艺术与影像创作为核心的个人实践。每日天气海报保留为旗下独立艺术项目。',
      en: 'HJ.FORM is an independent practice in spatial design, computational art and moving image. Daily Weather Posters continues as a separate project under the name.'
    },
    projects_practice_title: { zh: '创作方向 / PRACTICE AREAS', en: 'PRACTICE AREAS' },
    projects_list_aria: { zh: '作品列表 / Works', en: 'Works list' },
    practice_spatial: { zh: '空间设计 / SPATIAL DESIGN', en: 'SPATIAL DESIGN' },
    practice_spatial_desc: { zh: '环境设计与空间构成，含毕业设计方向的作品档案位。', en: 'Environmental design and spatial composition, including an archive slot for degree work.' },
    practice_moving: { zh: '影像 / MOVING IMAGE', en: 'MOVING IMAGE' },
    practice_moving_desc: { zh: 'AIGC 影像与动态视觉，含《最后一颗种子》等项目位。', en: 'AIGC film and moving image, including works such as The Last Seed.' },
    practice_computational: { zh: '计算艺术 / COMPUTATIONAL ART', en: 'COMPUTATIONAL ART' },
    practice_computational_desc: { zh: '生成艺术、数据驱动的形态研究与数字实验。', en: 'Generative art, data-driven form studies and digital experiments.' },
    /* ---------- 独立首屏（boot screen） ---------- */
    cover_title: { zh: '每日气象', en: 'DAILY WEATHER' },
    cover_sub: { zh: '设计实验室 / 2026', en: 'DESIGN LAB / 2026' },
    cover_enter: { zh: '进入实验室', en: 'ENTER LAB' },
    cover_projects: { zh: '作品', en: 'PROJECTS' },
    cover_archive: { zh: '归档', en: 'ARCHIVE' },
    cover_about: { zh: '关于', en: 'ABOUT' },
    cover_studio: { zh: '工作室', en: 'STUDIO' },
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
    v4_perf: { zh: '画质', en: 'QUALITY' },
    v4_gov_note: { zh: '根据实际帧率自动调节', en: 'Adjusted automatically from measured frame time' },
    /* ---------- 站点导航 ---------- */
    nav_lab: { zh: '实验室', en: 'LAB' },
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
      zh: '每日气象<br>与排版实验',
      en: 'DAILY WEATHER<br><em>POSTERS</em>'
    },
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
    enter_archive: { zh: '/ 进入归档', en: '' },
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
    hint: { zh: 'CLICK TO ZOOM · 点击放大', en: 'CLICK TO ZOOM' },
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
    luck_aria: { zh: '今日运势', en: 'Luck forecast' }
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
