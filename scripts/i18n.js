/* ==========================================================================
   HJ-POSTER · i18n.js —— 全站中英双语切换（原生 JS，无依赖）
   1) 语言字典（zh / en）：界面文案集中管理
   2) 按 data-i18n / data-i18n-html / data-i18n-placeholder /
      data-i18n-aria / data-i18n-title 批量替换页面文字
   3) [ZH / EN] 极简切换按钮 + localStorage 记忆
   由 index.html / detail.html 在 main.js 之前以 defer 引入。
   ========================================================================== */
(function () {
  'use strict';

  if (window.HJ_I18N) return;

  var KEY = 'hj-lang';

  var DICT = {
    /* ---------- 首页 / 通用 ---------- */
    title_index: {
      zh: 'Daily Weather Posters — 每日气象与视觉排版研究',
      en: 'Daily Weather Posters — Daily Weather × Typography Lab'
    },
    /* ---------- 独立首屏（boot screen） ---------- */
    cover_title: { zh: '每日气象', en: 'DAILY WEATHER' },
    cover_sub: { zh: '设计实验室 / 2026', en: 'DESIGN LAB / 2026' },
    cover_enter: { zh: '进入实验室', en: 'ENTER LAB' },
    cover_projects: { zh: '作品', en: 'PROJECTS' },
    cover_archive: { zh: '归档', en: 'ARCHIVE' },
    cover_about: { zh: '关于', en: 'ABOUT' },
    cover_studio: { zh: '工作室', en: 'STUDIO' },
    /* ---------- V4 首屏 / 实时三维气象装置 ---------- */
    v4_lede_a: {
      zh: '每日一件气象作品：把温度、湿度与风，转译为排版、材质与光。',
      en: 'One weather study a day: temperature, humidity and wind translated into type, material and light.'
    },
    v4_lede_b: {
      zh: '实时天气驱动的沉浸式数字艺术实验。',
      en: 'An immersive digital-art experiment driven by live weather.'
    },
    v4_live_default: { zh: '默认视觉', en: 'DEFAULT VISUAL' },
    v4_live_live: { zh: '实时数据', en: 'LIVE DATA' },
    v4_i_loc: { zh: '位置', en: 'LOCATION' },
    v4_i_temp: { zh: '温度', en: 'TEMPERATURE' },
    v4_i_wind: { zh: '风', en: 'WIND' },
    v4_i_hum: { zh: '湿度', en: 'HUMIDITY' },
    v4_i_scene: { zh: '场景', en: 'SCENE' },
    v4_i_render: { zh: '渲染', en: 'RENDER' },
    v4_await: { zh: '等待数据', en: 'AWAITING DATA' },
    v4_dir_na: { zh: '方向 —', en: 'DIR —' },
    v4_fog: { zh: '雾化密度', en: 'FOG DENSITY' },
    v4_form: { zh: '天气 → 形态', en: 'WEATHER → FORM' },
    v4_thermal: { zh: '热力 → 色温', en: 'THERMAL → COLOR' },
    v4_cool: { zh: '冷', en: 'COOL' },
    v4_neutral: { zh: '中性', en: 'NEUTRAL' },
    v4_warm: { zh: '暖', en: 'WARM' },
    v4_hot: { zh: '炙热', en: 'HOT' },
    v4_scene_default: { zh: '默认 / 校准中', en: 'DEFAULT / CALIBRATING' },
    v4_stage_loading: { zh: '初始化三维场', en: 'INITIALISING 3D FIELD' },
    v4_stage_live: { zh: '实时场 · 已就绪', en: 'FIELD ONLINE' },
    v4_stage_static: { zh: '静态视觉 · WEBGL 不可用', en: 'STATIC VISUAL · WEBGL OFFLINE' },
    v4_stage_reduced: { zh: '静态模式 · 减少动态', en: 'STILL MODE · REDUCED MOTION' },
    v4_perf: { zh: '性能', en: 'PERFORMANCE' },
    v4_gov_note: { zh: '自适应调节：开启 · 依据真实帧耗时', en: 'Adaptive governor: ON · driven by measured frame time' },
    /* ---------- 站点导航 ---------- */
    nav_lab: { zh: '实验室', en: 'LAB' },
    nav_projects: { zh: '作品集', en: 'PROJECTS' },
    nav_archive: { zh: '归档', en: 'ARCHIVE' },
    nav_studio: { zh: '工作室', en: 'STUDIO' },
    nav_about: { zh: '关于', en: 'ABOUT' },
    sub: {
      zh: '每日视觉实验 · 30 种流派随机演化 · <b>结构强制不重复</b>',
      en: 'DAILY VISUAL EXPERIMENTS · 30 GENRES, RANDOMIZED · <b>STRUCTURE NEVER REPEATS</b>'
    },
    /* 巨型主标题：中文两行排版，保持与英文版相近的标题块高度 */
    hero_title: {
      zh: '每日气象<br>与排版实验',
      en: 'DAILY WEATHER<br><em>POSTERS</em>'
    },
    loc_label: {
      zh: '地点 /',
      en: 'LOCATION /'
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
      zh: '12 MONTHS · 4 SEASONS · SINGLE ACCENT · 单一荧光绿明度阶',
      en: '12 MONTHS · 4 SEASONS · SINGLE ACCENT · LIME LIGHTNESS SCALE'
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

    /* ---------- ABOUT 弹窗 ---------- */
    about_title: { zh: 'ABOUT / <b>关于主理人</b>', en: 'ABOUT / <b>THE AUTHOR</b>' },
    about_name: { zh: '主理人：<b>挽梦</b>', en: 'Author: <b>Wanmeng</b>' },
    about_school: { zh: '长沙学院 · 环境设计', en: 'Changsha University · Environmental Design' },
    about_focus: { zh: '专注空间与 IP 视觉设计', en: 'Focused on spatial and IP visual design' },
    about_wechat: { zh: '合作 / 定制请联系微信：<b>H-jh050706</b>', en: 'Collaboration / custom work — WeChat: <b>H-jh050706</b>' },
    about_email: { zh: '联系邮箱：', en: 'Email: ' },

    /* ---------- 详情页 ---------- */
    title_detail: { zh: 'Poster Detail — 海报详情', en: 'Poster Detail — Design Notes' },
    back_label: { zh: '返回画廊', en: 'BACK TO GALLERY' },
    hint: { zh: 'CLICK TO ZOOM · 点击放大', en: 'CLICK TO ZOOM' },
    notes_head: { zh: 'DESIGN NOTES / 设计说明', en: 'DESIGN NOTES' },
    teach_data: { zh: '当天数据 / DATA', en: 'DATA OF THE DAY' },
    teach_genre: { zh: '流派风格 / GENRE', en: 'GENRE' },
    teach_grid: { zh: '核心排版法则 / GRID LAW', en: 'GRID LAW' },
    profile_label: { zh: '风格档案 / STYLE PROFILE', en: 'STYLE PROFILE' },
    sys_title: { zh: '[ 设计解析 / DESIGN SYSTEM ]', en: '[ DESIGN SYSTEM / DESIGN ANALYSIS ]' },
    sys_palette: { zh: '[ COLOR PALETTE ]', en: '[ COLOR PALETTE ]' },
    sys_grid: { zh: '[ GRID SYSTEM ]', en: '[ GRID SYSTEM ]' },
    sys_type: { zh: '[ TYPOGRAPHY ]', en: '[ TYPOGRAPHY ]' },
    reading_title: { zh: '延伸阅读', en: '' },
    reading_aria: { zh: '延伸阅读', en: 'FURTHER READING' },
    btn_download: { zh: '免费下载图片', en: 'FREE DOWNLOAD' },
    btn_download_em: { zh: 'FREE PNG · 一键下载 · 不可编辑', en: 'FREE PNG · ONE-CLICK · NOT EDITABLE' },
    btn_download_note: { zh: '(仅供学习)', en: '(FOR STUDY ONLY)' },
    btn_source: { zh: '获取源文件 (PSD/Figma)', en: 'GET SOURCE FILE (PSD/FIGMA)' },
    btn_source_em: { zh: 'SOURCE FILE · 爱发电', en: 'SOURCE FILE · AFDIAN' },
    btn_source_note: { zh: '(可商用授权)', en: '(COMMERCIAL LICENSE)' },
    share_zh: { zh: '分享', en: 'SHARE' },
    kbd_hint: { zh: '← / → 切换上一张 / 下一张', en: '← / → PREV / NEXT' },
    toast_copied: { zh: '链接已复制，快去分享吧', en: 'Link copied — go share it' },
    like_aria: { zh: '点赞', en: 'Like' },
    luck_title: {
      zh: '[ 🎲 LUCK FORECAST / 今日运势 ]',
      en: '[ 🎲 LUCK FORECAST / DAILY FORTUNE ]'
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

  function setLang(next) {
    if (next !== 'zh' && next !== 'en') return;
    lang = next;
    rootEl.setAttribute('data-lang', lang);
    rootEl.setAttribute('lang', lang === 'en' ? 'en' : 'zh-CN');
    try { localStorage.setItem(KEY, lang); } catch (e) { /* 忽略 */ }
    replace(document);
    dispatch();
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
    toggle: function () { setLang(lang === 'zh' ? 'en' : 'zh'); }
  };

  function boot() {
    replace(document);
    bind();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
