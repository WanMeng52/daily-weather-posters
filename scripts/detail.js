/* DETAIL · 详情页：读取 URL 参数填设计说明 + 缩放拖动（无依赖） */
(function () {
  'use strict';

  var I18N = window.HJ_I18N || null;
  function isEn() { return !!(I18N && I18N.lang === 'en'); }
  function T(zh, en) { return isEn() ? en : zh; }

  var CATS = {
    typo:    { en: 'TYPOGRAPHY', zh: '字体实验', color: '#CCFF00',
               rules: ['巨幅字号对比', '≥30% 留白率', '单点缀色 + 双无彩色'],
               rulesEn: ['Huge type-scale contrast', '≥30% negative space', 'One accent + two neutrals'] },
    spatial: { en: 'SPATIAL',    zh: '空间展板', color: '#ACE600',
               rules: ['轴测透视网格', '工程尺寸标注', '1px 细线描边'],
               rulesEn: ['Axonometric perspective grid', 'Engineering dimension callouts', '1px hairline outlines'] },
    ipui:    { en: 'IP & UI',    zh: '角色与界面', color: '#779E00',
               rules: ['几何人形 / 界面构件', '进度与数据可视化', '暗黑科技风'],
               rulesEn: ['Geometric figures / UI parts', 'Progress and data visualization', 'Dark tech aesthetic'] },
    arch:    { en: 'ARCHITECTURE', zh: '建筑空间', color: '#ACE600',
               rules: ['轴测 / 等距空间构成', '结构层级与光影', '工程制图式标注'],
               rulesEn: ['Axonometric / isometric volumes', 'Structural hierarchy and light', 'Engineering-drawing annotations'] },
    color:   { en: 'COLOR_EXPERIMENT', zh: '色彩实验', color: '#DDFF75',
               rules: ['高饱和对比色组', '渐变 / 霓虹光晕', '色彩面积 7:2:1'],
               rulesEn: ['High-saturation color pairs', 'Gradient / neon glow', 'Color area ratio 7:2:1'] },
    texture: { en: 'TEXTURE', zh: '材质肌理', color: '#91C200',
               rules: ['纸张 / 颗粒 / 噪点', '叠印与错版质感', '低饱和大地色'],
               rulesEn: ['Paper / grain / noise', 'Overprint and misregistration', 'Low-saturation earth tones'] }
  };

  /* ---------- 延伸阅读：按分类静态匹配的经典书目 ---------- */
  var BOOKS = {
    typo: [
      { t: '写给大家看的设计书', a: '罗宾·威廉姆斯', te: "The Non-Designer's Design Book", ae: 'Robin Williams' },
      { t: '设计中的设计', a: '原研哉', te: 'Designing Design', ae: 'Kenya Hara' },
      { t: '平面设计中的网格系统', a: '约瑟夫·米勒-布罗克曼', te: 'Grid Systems in Graphic Design', ae: 'Josef Müller-Brockmann' }
    ],
    spatial: [
      { t: '建筑：形式、空间和秩序', a: '程大锦', te: 'Architecture: Form, Space, and Order', ae: 'Francis D. K. Ching' },
      { t: '外部空间设计', a: '芦原义信', te: 'Exterior Design in Architecture', ae: 'Yoshinobu Ashihara' },
      { t: '设计中的设计', a: '原研哉', te: 'Designing Design', ae: 'Kenya Hara' }
    ],
    ipui: [
      { t: '设计心理学', a: '唐纳德·诺曼', te: 'The Design of Everyday Things', ae: 'Don Norman' },
      { t: '界面设计模式', a: 'Jenifer Tidwell', te: 'Designing Interfaces', ae: 'Jenifer Tidwell' },
      { t: '原动画基础教程', a: '理查德·威廉姆斯', te: "The Animator's Survival Kit", ae: 'Richard Williams' }
    ]
  };

  /* ---------- 今日运势：10 条极客 / 设计师格言，按日期取模 ---------- */
  var LUCK = [
    { k: '宜重构代码', ke: 'REFACTOR', d: '旧结构让位，新秩序才会浮现。', de: 'Let the old structure go — order emerges.' },
    { k: '忌过度设计', ke: 'NO OVER-DESIGN', d: '删掉最后一层装饰，作品才开始呼吸。', de: 'Remove the last layer of ornament and the work breathes.' },
    { k: '灵感爆棚', ke: 'INSPIRATION SURGE', d: '把脑内草图全部落成画布，今天不要克制。', de: 'Dump every sketch onto the canvas. Do not hold back today.' },
    { k: '宜校准网格', ke: 'CALIBRATE THE GRID', d: '先对齐基线，再谈风格。', de: 'Align the baseline before you argue about style.' },
    { k: '忌深夜改版', ke: 'NO LATE-NIGHT REDESIGN', d: '凌晨三点的配色，明早一定后悔。', de: 'The 3 a.m. palette will be regretted by morning.' },
    { k: '宜备份', ke: 'BACK IT UP', d: '版本控制是创作者唯一的护身符。', de: 'Version control is a maker’s only talisman.' },
    { k: '忌无限滚动', ke: 'STOP SCROLLING', d: '关掉信息流，去看一张真实的照片。', de: 'Close the feed and look at one real photograph.' },
    { k: '宜单点突破', ke: 'ONE BOLD MOVE', d: '只用一个强调色，把对比拉到 8:1。', de: 'One accent color, contrast pushed to 8:1.' },
    { k: '忌完美主义', ke: 'SHIP IT', d: '交付比完美更重要，先发第一版。', de: 'Shipping beats perfect — publish version one.' },
    { k: '宜观察天气', ke: 'WATCH THE SKY', d: '云的灰度，是最好的无彩色训练。', de: 'The gray of clouds is the best neutral-scale drill.' }
  ];

  function renderLuck() {
    var el = $id('luck-text');
    if (!el) return;
    var day = parseInt(String(date || '').slice(8, 10), 10);
    if (!day) day = new Date().getDate();
    var item = LUCK[((day % LUCK.length) + LUCK.length) % LUCK.length];
    el.textContent = isEn() ? item.ke + ' — ' + item.de : item.k + ' — ' + item.d;
    var dayEl = $id('luck-day');
    if (dayEl) dayEl.textContent = 'NO.' + ('0' + day).slice(-2) + ' / ' + LUCK.length;
  }

  function q(name) {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  /* ---------- 设计说明 ---------- */
  var catKey = CATS[q('cat')] ? q('cat') : 'typo';
  var cat = CATS[catKey];
  var styleName = q('style') || '—';
  var date = q('date') || '';
  var module = q('module') || '';

  document.documentElement.setAttribute('data-cat', catKey);
  document.documentElement.style.setProperty('--accent', cat.color);

  function $id(id) { return document.getElementById(id); }
  if ($id('n-category')) $id('n-category').textContent = cat.en;
  if ($id('n-style')) $id('n-style').textContent = styleName;

  /* ---------- 结构化设计笔记：STYLE / GRID / CONTRAST / NEGATIVE SPACE ---------- */
  var GRID_NAMES = {
    diagonal: { zh: '对角线网格 / DIAGONAL', en: 'DIAGONAL GRID' },
    module: { zh: '模块化网格 / MODULE', en: 'MODULAR GRID' },
    dashboard: { zh: '仪表盘网格 / DASH', en: 'DASHBOARD GRID' },
    block: { zh: '块状网格 / BLOCK', en: 'BLOCK GRID' },
    editorial: { zh: '编辑网格 / EDITORIAL', en: 'EDITORIAL GRID' },
    collage: { zh: '拼贴网格 / COLLAGE', en: 'COLLAGE GRID' }
  };
  var GRID_BY_STYLE = [
    [/construct|构成/i, 'diagonal'],
    [/brutal|粗野/i, 'block'],
    [/data|数据|tech/i, 'dashboard'],
    [/magazine|杂志|编辑/i, 'editorial'],
    [/y2k|千禧|拼贴/i, 'collage'],
    [/winter|冬|季节/i, 'module']
  ];
  function inferGrid(name) {
    for (var i = 0; i < GRID_BY_STYLE.length; i++) {
      if (GRID_BY_STYLE[i][0].test(name || '')) return GRID_BY_STYLE[i][1];
    }
    return 'module';
  }
  var lastMeta = null;
  var CONTRAST = {
    typo: ['高对比 · 巨字 / 注记 ≈ 8:1', 'HIGH CONTRAST · DISPLAY / CAPTION ≈ 8:1'],
    spatial: ['中高对比 · 细线 / 注记 ≈ 6:1', 'MID-HIGH CONTRAST · HAIRLINE / CAPTION ≈ 6:1'],
    ipui: ['暗底荧光 / 注记 ≈ 7:1', 'DARK LIME · CAPTION ≈ 7:1'],
    arch: ['中对比 · 结构灰阶 / 标注 ≈ 6:1', 'MID CONTRAST · STRUCTURAL GRAY / CAPTION ≈ 6:1'],
    color: ['极高对比 · 撞色 / 荧光 ≈ 9:1', 'EXTREME CONTRAST · CLASH / NEON ≈ 9:1'],
    texture: ['低对比 · 纸感 / 颗粒 ≈ 4.5:1', 'LOW CONTRAST · PAPER / GRAIN ≈ 4.5:1']
  };
  var SPACE = {
    typo: ['≈ 35% · 连片留白', '≈ 35% · CONTIGUOUS NEGATIVE SPACE'],
    spatial: ['≈ 30% · 边缘留白', '≈ 30% · EDGE NEGATIVE SPACE'],
    ipui: ['≈ 28% · 模块留白', '≈ 28% · MODULE NEGATIVE SPACE'],
    arch: ['≈ 32% · 轴测纵深留白', '≈ 32% · AXONOMETRIC DEPTH SPACE'],
    color: ['≈ 22% · 高密色块', '≈ 22% · DENSE COLOR FIELDS'],
    texture: ['≈ 26% · 肌理满版', '≈ 26% · FULL-BLEED TEXTURE']
  };
  function renderNotes(meta) {
    meta = meta || {};
    lastMeta = meta;
    var gridKey = String(meta.layout || '').toLowerCase() || inferGrid(styleName);
    var gridEntry = GRID_NAMES[gridKey] || GRID_NAMES.module;
    var grid = isEn() ? gridEntry.en : gridEntry.zh;
    var contrast = isEn() ? CONTRAST[catKey][1] : CONTRAST[catKey][0];
    var space = isEn() ? SPACE[catKey][1] : SPACE[catKey][0];
    var styleEl = $id('dn-style');
    if (styleEl) styleEl.textContent = styleName || '—';
    if ($id('dn-grid')) $id('dn-grid').textContent = grid;
    if ($id('dn-contrast')) $id('dn-contrast').textContent = contrast;
    if ($id('dn-space')) $id('dn-space').textContent = space;
  }
  renderNotes({});

  /* 右侧大标题：以流派名 + 日期制造强对比 */
  if ($id('doc-title')) {
    $id('doc-title').textContent = String(styleName || 'UNTITLED').toUpperCase();
  }
  function renderSummary() {
    if (!$id('n-rules')) return;
    var rules = isEn() ? (cat.rulesEn || cat.rules) : cat.rules;
    $id('n-rules').innerHTML = rules.map(function (r) {
      return '<span>' + r + '</span>';
    }).join('');
  }
  renderSummary();
  if ($id('n-system')) {
    $id('n-system').textContent = (date ? date.replace(/-/g, '.') : '—') + ' · ' + (module || 'ARCHIVE');
  }

  /* ---------- 延伸阅读：静态渲染 3 本分类书目（书名跳转豆瓣读书搜索） ---------- */
  function doubanBook(title) {
    return 'https://search.douban.com/book/subject_search?search_text=' +
      encodeURIComponent(title) + '&cat=1001';
  }
  function renderReading() {
    var list = $id('er-list');
    if (!list) return;
    var books = BOOKS[catKey] || BOOKS.typo;
    list.innerHTML = books.map(function (b) {
      var zh = '<a href="' + doubanBook(b.t) + '" target="_blank" rel="noopener noreferrer">《' + b.t + '》</a>';
      var en = '<a href="' + doubanBook(b.te) + '" target="_blank" rel="noopener noreferrer">' + b.te + '</a>';
      return isEn()
        ? '<li>&gt; ' + en + ' — ' + b.ae + '</li>'
        : '<li>&gt; ' + zh + ' - ' + b.a + '</li>';
    }).join('');
    if ($id('er-cat')) $id('er-cat').textContent = 'CURATED FOR · ' + cat.en;
  }
  renderReading();
  renderLuck();

  /* ---------- 教学信息：当天数据（温度 / 天气） ---------- */
  var COND_EN = {
    '晴': 'CLEAR', '大部晴朗': 'MOSTLY CLEAR', '多云': 'PARTLY CLOUDY', '阴': 'OVERCAST',
    '雾': 'FOG', '毛毛雨': 'DRIZZLE', '冻毛毛雨': 'FREEZING DRIZZLE', '降雨': 'RAIN',
    '冻雨': 'FREEZING RAIN', '降雪': 'SNOW', '米雪': 'SNOW GRAINS', '阵雨': 'SHOWERS',
    '阵雪': 'SNOW SHOWERS', '雷暴': 'THUNDERSTORM', '雷暴冰雹': 'THUNDERSTORM + HAIL'
  };
  var envData = null;
  function renderData() {
    var dataEl = $id('n-data');
    if (!dataEl) return;
    if (!envData) { dataEl.textContent = 'N/A'; return; }
    var env = envData;
    var parts = [];
    if (env.temp != null) parts.push(env.temp + '°C');
    if (env.cond) parts.push(isEn() ? (COND_EN[env.cond] || env.cond) : env.cond);
    if (env.hum != null) parts.push('HUM ' + env.hum + '%');
    if (env.wind != null) parts.push('WIND ' + env.wind);
    dataEl.textContent = parts.join(' · ') || 'N/A';
  }
  if ($id('n-data')) {
    var archivedFile = p ? p.replace(/^archive\//, '') : '';
    fetch('archive/manifest.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (m) {
        var hit = null;
        if (m && Array.isArray(m.entries) && archivedFile) {
          hit = m.entries.filter(function (e) { return e.file === archivedFile; })[0] || null;
        }
        if (hit) {
          var wx = hit.weather || {};
          envData = (wx.temp != null || wx.cond)
            ? { temp: wx.temp, cond: wx.cond, hum: wx.hum, wind: wx.wind }
            : null;
          return null;
        }
        /* 未登记在清单里（例如旧链接）才退回全站 environment.json */
        return fetch('environment.json', { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (env) { envData = env || null; });
      })
      .then(renderData)
      .catch(function () { envData = null; renderData(); });
  }

  /* ---------- 海报 iframe ---------- */
  /* p 来自 URL，必须白名单校验：只允许站内 archive/ 或 products/ 下的 .html，
     拒绝 javascript:、//evil、../ 穿越等注入/开放重定向用法。 */
  function safePosterPath(v) {
    if (!v) return '';
    var s = String(v).replace(/^\.\//, '');
    if (!/^(?:archive|products)\/[A-Za-z0-9._\-\/]+\.html$/i.test(s)) return '';
    if (/(^|\/)\.\.(\/|$)/.test(s)) return '';
    return s;
  }
  var p = safePosterPath(q('p'));
  var iframe = $id('poster');
  if (iframe) {
    iframe.src = p || 'about:blank';
    /* Scale the archived 560 × 995.56 canvas uniformly inside .frame instead of
       letting the poster reflow into its narrow responsive breakpoint. */
    if (window.HJPosterFrame) {
      window.HJPosterFrame.attach(iframe);
      var detailFrameBox = $id('frame');
      if (detailFrameBox) {
        window.HJPosterFrame.watch(detailFrameBox);
        window.HJPosterFrame.fit(detailFrameBox);
      }
    }
  }

  /* ---------- 统一流派解析（与画廊同一套 taxonomy） ---------- */
  var DETAIL_FILE = p ? p.replace(/^archive\//, '') : '';
  var detailEntry = null;
  var detailManifesto = null;

  function detailGenreLine() {
    var G = window.HJGallery;
    if (!G || !detailEntry) return '';
    return [
      G.genreLabel(detailEntry, detailManifesto),
      G.genreZh(detailEntry, detailManifesto),
      G.genreCode(detailEntry)
    ].filter(Boolean).join(' · ');
  }

  function paintDetailGenre() {
    var line = detailGenreLine();
    if (!line) return;
    var nStyle = $id('n-style');
    if (nStyle) nStyle.textContent = line;
    var dnStyle = $id('dn-style');
    if (dnStyle) dnStyle.textContent = line;
    var nCat = $id('n-category');
    if (nCat) nCat.textContent = line.split(' · ')[0];
    var title = $id('doc-title');
    if (title) title.textContent = line.split(' · ')[0].toUpperCase();
  }

  if (DETAIL_FILE) {
    Promise.all([
      fetch('archive/manifest.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; }),
      fetch('manifesto.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
    ]).then(function (res) {
      var manifest = res[0];
      detailManifesto = res[1] || null;
      if (manifest && Array.isArray(manifest.entries)) {
        detailEntry = manifest.entries.filter(function (e) {
          return e.file === DETAIL_FILE;
        })[0] || null;
      }
      paintDetailGenre();
      if (!detailEntry || !window.HJGallery) return;
      var profile = window.HJGallery.resolveProfile(detailEntry, detailManifesto);
      var box = $id('style-profile');
      if (box && window.HJGallery.isV5(detailEntry)) {
        box.hidden = false;
        lastProfile = {
          name: profile.title,
          zh: profile.zh,
          desc: profile.desc,
          kind: 'style',
          era: '',
          meta: profile.source
        };
        renderProfile();
      }
    });
  }

  /* ---------- 设计系统解析：色板 / 网格 / 字体 ----------
     数据来源分三层，优先级从低到高：
     0) 静态回退（分类点缀色 + 站点暗色底）
     1) 海报 HTML 中的 CSS 变量（--bg / --ink / --accent / --acc / --mute）
     2) iframe 内海报 DOM 的 computedStyle（含解析后的 rgb 与真实网格尺寸） */
  var SYS_FALLBACK = {
    bg: '#0B0B0C',
    ink: '#F5F6F4',
    accent: (CATS[catKey] && CATS[catKey].color) || '#CCFF00',
    mute: '#7E8489'
  };
  var sys = {
    bg: '', ink: '', accent: '', mute: '',
    cols: 12, baseline: 48, layout: '',
    display: '', body: '', mono: '',
    priority: 0
  };

  function hex2(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (v.charAt(0) === '#') {
      var h = v.slice(1);
      if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
      if (h.length === 8) h = h.slice(0, 6);
      return /^[0-9a-f]{6}$/i.test(h) ? '#' + h.toUpperCase() : '';
    }
    var m = /^rgba?\(([^)]+)\)$/i.exec(v);
    if (m) {
      var parts = m[1].split(',').map(function (x) { return parseFloat(x); });
      if (parts.length >= 3 && !(parts.length > 3 && parts[3] === 0)) {
        return '#' + parts.slice(0, 3).map(function (n) {
          var s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
          return s.length < 2 ? '0' + s : s;
        }).join('').toUpperCase();
      }
    }
    return '';
  }

  /* 在真实文档里给自定义属性做一次 probe，把 var() / 颜色关键字解析成 rgb */
  function cssVarColor(doc, root, name) {
    var win = doc.defaultView;
    var raw = '';
    try { raw = win.getComputedStyle(root).getPropertyValue(name).trim(); } catch (e) { return ''; }
    if (!raw) return '';
    var probe = doc.createElement('span');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;' +
      'opacity:0;pointer-events:none;background-color:' + raw;
    root.appendChild(probe);
    var out = '';
    try { out = hex2(win.getComputedStyle(probe).backgroundColor); } catch (e) { out = ''; }
    if (probe.parentNode) probe.parentNode.removeChild(probe);
    return out;
  }

  function computedColor(doc, selector) {
    var el = doc.querySelector(selector);
    if (!el) return '';
    try { return hex2(doc.defaultView.getComputedStyle(el).color); } catch (e) { return ''; }
  }

  function firstFamily(stack) {
    var s = String(stack || '').split(',')[0] || '';
    return s.replace(/["']/g, '').trim();
  }

  function fontKind(stack) {
    var s = String(stack || '').toLowerCase();
    if (!s) return 'SYSTEM';
    if (/mono|menlo|consolas|courier|code/.test(s)) return 'MONOSPACE';
    if (/sans|helvetica|arial|inter|pingfang|futura|gothic|grotesk/.test(s)) return 'SANS-SERIF';
    if (/serif|georgia|times|songti|宋|ming|mincho/.test(s)) return 'SERIF';
    return 'DISPLAY';
  }

  /* 从海报 HTML 文本里抽 CSS 变量（兜底，不依赖 iframe 加载成功） */
  function grabVar(txt, names) {
    for (var i = 0; i < names.length; i++) {
      var re = new RegExp('--' + names[i] + '\\s*:\\s*([^;{}]+)', 'i');
      var m = re.exec(txt);
      if (!m) continue;
      var v = m[1].trim().replace(/^["']|["']$/g, '');
      if (/^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\(/i.test(v)) return v;
    }
    return '';
  }
  function grabFont(txt, name) {
    var m = new RegExp('--' + name + '\\s*:\\s*([^;{}]+)', 'i').exec(txt);
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  }
  function systemFromText(txt) {
    if (!txt) return null;
    var d = {
      bg: grabVar(txt, ['bg']),
      ink: grabVar(txt, ['ink']),
      accent: grabVar(txt, ['accent', 'acc']),
      mute: grabVar(txt, ['mute']),
      display: grabFont(txt, 'display'),
      body: grabFont(txt, 'body'),
      mono: grabFont(txt, 'mono')
    };
    var ml = /data-layout="([\w-]+)"/i.exec(txt);
    if (ml) d.layout = ml[1];
    var gm = /calc\(\s*100%\s*\/\s*(\d+)\s*\)/i.exec(txt);
    if (gm) d.cols = parseInt(gm[1], 10);
    var bm = /100%\s+(\d+)px\s*\}/i.exec(txt);
    if (bm) d.baseline = parseInt(bm[1], 10);
    return d;
  }

  /* 从 iframe 内海报 DOM 的 computedStyle 抽取（最准确） */
  function systemFromDoc(doc) {
    var root = doc.querySelector('.p') || doc.querySelector('.frame') ||
      doc.querySelector('article.frame') || doc.querySelector('body > .frame');
    if (!root) return null;
    var win = doc.defaultView;
    var cs = win.getComputedStyle(root);
    var d = {
      bg: hex2(cs.backgroundColor),
      ink: hex2(cs.color),
      accent: cssVarColor(doc, root, '--accent') || cssVarColor(doc, root, '--acc') ||
        computedColor(doc, '.sp, .zh, .tag, .accent'),
      mute: cssVarColor(doc, root, '--mute') ||
        computedColor(doc, '.kicker, .k, .sub, .foot'),
      body: cs.fontFamily || '',
      layout: doc.documentElement.getAttribute('data-layout') || ''
    };
    var title = doc.querySelector('.title') || doc.querySelector('h1');
    if (title) d.display = win.getComputedStyle(title).fontFamily || '';
    var monoEl = doc.querySelector('.kicker, .k, .foot, .sp, dt');
    if (monoEl) d.mono = win.getComputedStyle(monoEl).fontFamily || '';

    var grid = doc.querySelector('.rules-grid') || doc.querySelector('.grid-bg');
    if (grid) {
      var bs = win.getComputedStyle(grid).backgroundSize;
      var m = /([\d.]+)px\s+100%\s*,\s*100%\s+([\d.]+)px/i.exec(bs);
      var w = root.getBoundingClientRect().width;
      if (m && w > 0) {
        var cols = Math.round(w / parseFloat(m[1]));
        if (cols >= 2 && cols <= 24) d.cols = cols;
        d.baseline = Math.round(parseFloat(m[2])) || d.baseline;
      }
    }
    return d;
  }

  function mergeSystem(data, priority) {
    if (!data || priority < sys.priority) return;
    ['bg', 'ink', 'accent', 'mute', 'display', 'body', 'mono', 'layout'].forEach(function (k) {
      if (data[k]) sys[k] = data[k];
    });
    if (data.cols) sys.cols = data.cols;
    if (data.baseline) sys.baseline = data.baseline;
    sys.priority = priority;
    renderSystem();
  }

  function renderSystem() {
    var box = $id('design-system');
    if (!box) return;

    var palette = [
      { k: 'BG', v: sys.bg || SYS_FALLBACK.bg },
      { k: 'INK', v: sys.ink || SYS_FALLBACK.ink },
      { k: 'ACCENT', v: sys.accent || SYS_FALLBACK.accent },
      { k: 'MUTE', v: sys.mute || SYS_FALLBACK.mute }
    ];
    var wrap = $id('sys-swatches');
    if (wrap) {
      wrap.innerHTML = '';
      palette.forEach(function (item) {
        var row = document.createElement('div');
        row.className = 'sw';
        var chip = document.createElement('i');
        chip.style.backgroundColor = item.v;
        chip.setAttribute('aria-hidden', 'true');
        var txt = document.createElement('span');
        txt.className = 'sw-txt';
        var b = document.createElement('b');
        b.textContent = item.k;
        var em = document.createElement('em');
        em.textContent = item.v;
        txt.appendChild(b);
        txt.appendChild(em);
        row.appendChild(chip);
        row.appendChild(txt);
        wrap.appendChild(row);
      });
    }

    if ($id('sys-grid')) {
      $id('sys-grid').textContent = (sys.cols || 12) + '-COLUMN GRID / 8PT BASE';
    }
    if ($id('sys-grid-sub')) {
      $id('sys-grid-sub').textContent = 'BASELINE ' + (sys.baseline || 48) + 'PX · RULE 1PX' +
        (sys.layout ? ' · LAYOUT ' + String(sys.layout).toUpperCase() : '');
    }
    if ($id('sys-type')) {
      var dk = fontKind(sys.display || sys.body);
      var bk = fontKind(sys.body || sys.display);
      $id('sys-type').textContent = dk + ' / ' + bk;
    }
    if ($id('sys-type-sub')) {
      var fams = [];
      if (firstFamily(sys.display)) fams.push(firstFamily(sys.display));
      if (firstFamily(sys.body) && firstFamily(sys.body) !== fams[0]) fams.push(firstFamily(sys.body));
      $id('sys-type-sub').textContent = fams.length ? fams.join(' / ').toUpperCase() : 'SYSTEM FONT STACK';
    }
    if ($id('sys-no')) {
      $id('sys-no').textContent = (date ? date.replace(/-/g, '.') : '—') + ' · ' +
        String(module || cat.en).toUpperCase();
    }
    if ($id('sys-foot')) {
      $id('sys-foot').textContent = sys.priority >= 2
        ? T('源自海报 DOM 实时计算', 'EXTRACTED FROM POSTER CSSOM')
        : sys.priority === 1
          ? T('源自海报 CSS 变量', 'PARSED FROM POSTER CSS VARS')
          : T('静态回退色板', 'STATIC FALLBACK PALETTE');
    }
  }

  function bootSystemPanel() {
    renderSystem();
    if (!iframe) return;
    function fromDoc() {
      var doc;
      try { doc = iframe.contentDocument; } catch (e) { doc = null; }
      if (!doc || doc.readyState !== 'complete') return;
      mergeSystem(systemFromDoc(doc), 2);
    }
    iframe.addEventListener('load', fromDoc, { once: false });
    fromDoc();
  }
  bootSystemPanel();

  /* ---------- 一键下载：把人眼看到的海报截成不可编辑的 PNG ----------
     海报本身在 iframe 里（同源），所以把 html2canvas 注入 iframe 文档，
     直接截取 iframe 内的根容器；Unsplash 外链底图走 useCORS 避免白屏。 */
  var H2C_CDN = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
  var pngBtn = $id('btn-png');
  var pngBtnHTML = pngBtn ? pngBtn.innerHTML : '';
  var pngBusy = false;

  function todayKey() {
    var d = new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return '' + d.getFullYear() + (m < 10 ? '0' + m : m) + (day < 10 ? '0' + day : day);
  }
  function posterFileName() {
    var key = String(date || todayKey()).replace(/[^0-9]/g, '');
    return 'poster_' + (key || todayKey()) + '.png';
  }

  function iframeReady() {
    return new Promise(function (resolve, reject) {
      if (!iframe) { reject(new Error('海报容器不存在')); return; }
      var doc;
      try { doc = iframe.contentDocument; } catch (e) { doc = null; }
      if (!doc) { reject(new Error('无法访问海报内容')); return; }
      if (doc.readyState === 'complete') { resolve(); return; }
      iframe.addEventListener('load', function () { resolve(); }, { once: true });
    });
  }

  function loadH2C(win, doc) {
    if (win.html2canvas) return Promise.resolve(win.html2canvas);
    return new Promise(function (resolve, reject) {
      var s = doc.createElement('script');
      s.src = H2C_CDN;
      s.async = true;
      s.onload = function () {
        if (win.html2canvas) resolve(win.html2canvas);
        else reject(new Error('html2canvas 未就绪'));
      };
      s.onerror = function () { reject(new Error('html2canvas 加载失败，请检查网络')); };
      (doc.head || doc.documentElement).appendChild(s);
    });
  }

  function posterRoot(doc) {
    return doc.querySelector('.p') ||
      doc.querySelector('article.frame') ||
      doc.querySelector('body > .frame') ||
      doc.querySelector('.frame');
  }

  /* html2canvas 不认渐变里的 calc(50% - .6px)，会把它当成没有位置、把整块色标画满；
     海报在 iframe 里，html2canvas 直接解析的是 iframe 的实时文档（onclone 拿到的
     只是外层克隆），所以必须在截图前改实时文档，截完再原样还原。
     降级后发丝级斜线会收成 0 宽，视觉上等于去掉这几根 1px 装饰线。 */
  function simplifyGradientCalcs(doc) {
    var re = /calc\(\s*([\d.]+)%\s*[+-]\s*[\d.]+px\s*\)/g;
    var restores = [];
    var styles = doc.querySelectorAll('style');
    for (var i = 0; i < styles.length; i++) {
      var el = styles[i];
      if (!el || !el.textContent || el.textContent.indexOf('calc(') < 0) continue;
      var before = el.textContent;
      var after = before.replace(re, '$1%');
      if (after === before) continue;
      el.textContent = after;
      restores.push([el, before]);
    }
    return function restore() {
      for (var j = 0; j < restores.length; j++) restores[j][0].textContent = restores[j][1];
    };
  }

  /* html2canvas 不支持 CSS filter（灰度/对比度等会被直接忽略），而多数海报的
     照片层都靠 filter + mix-blend-mode 压色。截图前把照片按同一组 filter 预烤成
     位图替换掉背景图，截完还原，避免“下载下来照片变彩色”的色差。 */
  function bakeImageFilters(doc) {
    var win = doc.defaultView;
    var all = doc.querySelectorAll('*');
    var restores = [];
    var jobs = [];
    for (var i = 0; i < all.length; i++) {
      let el = all[i];
      var cs;
      try { cs = win.getComputedStyle(el); } catch (e) { continue; }
      var filter = cs.filter;
      if (!filter || filter === 'none' || filter.indexOf('url(') >= 0) continue;
      var rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) continue;

      var url = '';
      let isImg = el.tagName === 'IMG';
      if (isImg) {
        url = el.currentSrc || el.src;
      } else {
        var m = /^url\(["']?([^"')]+)["']?\)$/.exec(cs.backgroundImage);
        if (!m) continue;
        url = m[1];
      }
      /* Base64 内联底图同样允许预烤滤镜（fetch(data:) 可用）；
         仅跳过空地址与体积异常的 data URI，避免重复解码超大字符串。 */
      if (!url) continue;
      if (/^data:/.test(url) && url.length > 12 * 1024 * 1024) continue;

      var entry = { el: el, style: el.getAttribute('style'), src: isImg ? el.getAttribute('src') : null };
      restores.push(entry);
      jobs.push(bakeOne(url, filter, rect.width, rect.height).then(function (data) {
        if (!data) return;
        if (isImg) el.src = data;
        else {
          el.style.backgroundImage = 'url("' + data + '")';
          el.style.backgroundSize = '100% 100%';
          el.style.backgroundPosition = '0 0';
          el.style.backgroundRepeat = 'no-repeat';
        }
        el.style.filter = 'none';
      }, function () { /* 单张失败就保留原样 */ }));
    }
    return {
      ready: Promise.all(jobs),
      restore: function () {
        for (var j = 0; j < restores.length; j++) {
          var entry = restores[j], el = entry.el;
          if (entry.style === null) el.removeAttribute('style');
          else el.setAttribute('style', entry.style);
          if (entry.src !== null) el.setAttribute('src', entry.src);
        }
      }
    };
  }

  function bakeOne(url, filter, w, h) {
    var scale = 2;
    return fetch(url, { mode: 'cors', credentials: 'omit' })
      .then(function (res) { return res.blob(); })
      .then(function (blob) { return loadBitmap(blob); })
      .then(function (bmp) {
        var cw = Math.max(1, Math.round(w * scale));
        var ch = Math.max(1, Math.round(h * scale));
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d');
        if (!ctx.filter) return '';
        ctx.filter = filter;
        var iw = bmp.width, ih = bmp.height;
        var s = Math.max(cw / iw, ch / ih);
        var dw = iw * s, dh = ih * s;
        ctx.drawImage(bmp, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
        if (bmp.close) bmp.close();
        return c.toDataURL('image/png');
      });
  }

  function loadBitmap(blob) {
    if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var objectUrl = URL.createObjectURL(blob);
      img.onload = function () { URL.revokeObjectURL(objectUrl); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(objectUrl); reject(new Error('图片解码失败')); };
      img.src = objectUrl;
    });
  }

  /* 统一输出为 1080×1920（9:16），同时把图 flatten 成位图 */
  function normalizeCanvas(src) {
    var w = 1080, h = 1920;
    var out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    var ctx = out.getContext('2d');
    ctx.fillStyle = '#0B0B0C';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    return out;
  }

  /* 导出前确保海报内的照片底图（含内联 Base64）全部 onload / 解码完成，
     否则 html2canvas 克隆文档时拿到的可能还是一张没画出来的空图。
     同时去掉 loading="lazy"：懒加载在克隆文档里不会触发，是底图缺失的主因。 */
  function waitForPosterImages(doc) {
    var imgs = doc.images ? Array.prototype.slice.call(doc.images) : [];
    var jobs = imgs.map(function (img) {
      try { img.removeAttribute('loading'); } catch (e) {}
      function decoded() {
        return img.decode ? img.decode().catch(function () { }) : Promise.resolve();
      }
      if (img.complete && img.naturalWidth) return Promise.resolve(decoded());
      return new Promise(function (resolve) {
        var settled = false;
        function finish() {
          if (settled) return;
          settled = true;
          img.removeEventListener('load', finish);
          img.removeEventListener('error', finish);
          resolve(decoded());
        }
        img.addEventListener('load', finish);
        img.addEventListener('error', finish);
        try { img.loading = 'eager'; } catch (e) {}
        setTimeout(finish, 8000);   /* 单张超时不再阻塞整张海报 */
      });
    });
    return Promise.all(jobs);
  }

  function capturePoster() {
    return iframeReady().then(function () {
      var doc = iframe.contentDocument;
      var win = iframe.contentWindow;
      var root = posterRoot(doc);
      if (!root) throw new Error('未找到海报结构');
      var rect = root.getBoundingClientRect();
      if (!rect.width || !rect.height) throw new Error('海报尺寸异常');
      /* 输出统一为 1080 宽（9:16 ≈ 1080×1920） */
      var scale = Math.min(4, Math.max(2, 1080 / rect.width));

      return loadH2C(win, doc).then(function () {
        /* 截图表：冻结动效，保证每次导出的静态画面一致 */
        var freeze = doc.createElement('style');
        freeze.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
        (doc.head || doc.documentElement).appendChild(freeze);
        var restoreGradients = null;
        var baked = null;

        function unfreeze() {
          if (freeze.parentNode) freeze.parentNode.removeChild(freeze);
          if (restoreGradients) restoreGradients();
          if (baked) baked.restore();
        }

        var fonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
        return fonts
          .then(function () { return waitForPosterImages(doc); })   /* ① 底图全部 onload */
          .then(function () {
            restoreGradients = simplifyGradientCalcs(doc);
            baked = bakeImageFilters(doc);
            return baked.ready;
          })
          .then(function () { return waitForPosterImages(doc); })   /* ② 预烤位图再解码 */
          .then(function () {
            return win.html2canvas(root, {
              useCORS: true,          /* 外链图跨域也能画进画布 */
              allowTaint: false,
              backgroundColor: '#0B0B0C',  /* 底图转换失败时的深色纯色兜底 */
              scale: scale,
              logging: false,
              imageTimeout: 20000
            });
          })
          .then(function (canvas) { unfreeze(); return normalizeCanvas(canvas); },
            function (err) { unfreeze(); throw err; });
      });
    });
  }

  function saveCanvas(canvas, name) {
    return new Promise(function (resolve, reject) {
      function viaDataURL() {
        try {
          var a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          resolve();
        } catch (e) { reject(new Error('图片编码失败（可能存在跨域图片）')); }
      }
      if (!canvas.toBlob) { viaDataURL(); return; }
      try {
        canvas.toBlob(function (blob) {
          if (!blob) { viaDataURL(); return; }
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
          resolve();
        }, 'image/png');
      } catch (e) {
        reject(new Error('图片导出失败（可能存在跨域图片）'));
      }
    });
  }

  if (pngBtn) {
    pngBtn.addEventListener('click', function () {
      if (pngBusy) return;
      pngBusy = true;
      pngBtn.disabled = true;
      pngBtn.classList.add('is-busy');
      var label = pngBtn.querySelector('b');
      if (label) label.textContent = T('⏳ 正在生成图片…', '⏳ GENERATING…');

      var restore = function () {
        pngBusy = false;
        pngBtn.disabled = false;
        pngBtn.classList.remove('is-busy');
        if (pngBtnHTML) pngBtn.innerHTML = pngBtnHTML;
        if (I18N) I18N.apply(pngBtn);
      };

      var fileName = posterFileName();
      capturePoster()
        .then(function (canvas) { return saveCanvas(canvas, fileName); })
        .then(function () { showToast(T('已开始下载 · ', 'DOWNLOAD STARTED · ') + fileName); })
        .catch(function (err) {
          console.error('[poster-download]', err);
          var msg = err && err.message ? err.message : '请稍后重试';
          showToast(isEn() ? 'FAILED: ' + msg : '生成失败：' + msg);
        })
        .then(restore, restore);
    });
  }

  /* ---------- 风格档案：manifesto.json → STYLE PROFILE ---------- */
  var lastProfile = null;
  function renderProfile() {
    var box = $id('style-profile');
    if (!box || !lastProfile) return;
    var hit = lastProfile;
    var nameEl = $id('sp-name'), descEl = $id('sp-desc'), metaEl = $id('sp-meta');
    if (nameEl) {
      nameEl.innerHTML = '';
      nameEl.appendChild(document.createTextNode(hit.name || hit.id));
      if (hit.zh && !isEn()) {
        var em = document.createElement('i');
        em.textContent = hit.zh;
        nameEl.appendChild(em);
      }
    }
    if (descEl) descEl.textContent = hit.desc || '';
    if (metaEl) {
      metaEl.textContent = hit.meta || ((hit.kind === 'module' ? 'MODULE PROFILE' : 'STYLE PROFILE')
        + (hit.era ? ' · ' + hit.era : ''));
    }
  }
  (function loadStyleProfile() {
    var box = $id('style-profile');
    if (!box) return;
    var nameEl = $id('sp-name'), descEl = $id('sp-desc'), metaEl = $id('sp-meta');

    function norm(s) {
      return String(s || '').toLowerCase().replace(/[\s·・|_\-—／/]+/g, '');
    }
    function idFromFile(v) {
      if (!v) return '';
      var m = /poster_\d{8}-([a-z0-9]+)\.html/i.exec(v) || /poster_([a-z0-9]+)\.html/i.exec(v);
      return m ? m[1].toLowerCase() : '';
    }
    function kindOf(x) { return x.kind || 'style'; }

    var fileId = idFromFile(p);

    var posterStyle = p
      ? fetch(p, { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (t) {
            var ms = /data-style="([\w-]+)"/i.exec(t || '');
            var ml = /data-layout="([\w-]+)"/i.exec(t || '');
            mergeSystem(systemFromText(t), 1);
            return {
              style: ms ? ms[1].toLowerCase() : '',
              layout: ml ? ml[1].toLowerCase() : ''
            };
          })
          .catch(function () { return { style: '', layout: '' }; })
      : Promise.resolve({ style: '', layout: '' });

    Promise.all([
      fetch('manifesto.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; }),
      posterStyle
    ]).then(function (res) {
      var doc = res[0], meta = res[1] || {};
      var styleAttr = meta.style;
      renderNotes(meta);
      /* V5 works describe themselves through design parameters; never replace
         that profile with a legacy manifesto style match. */
      if (detailEntry && window.HJGallery && window.HJGallery.isV5(detailEntry)) {
        paintDetailGenre();
        return;
      }
      if (!doc) { box.hidden = true; return; }
      var list = []
        .concat((doc.styles || []).map(function (x) { x.kind = 'style'; return x; }))
        .concat((doc.modules || []).map(function (x) { x.kind = 'module'; return x; }));
      if (!list.length) { box.hidden = true; return; }

      var hit = null;
      if (styleAttr) hit = list.filter(function (x) { return x.id === styleAttr; })[0];
      if (!hit && fileId) hit = list.filter(function (x) { return x.id === fileId; })[0];
      if (!hit && styleName) {
        var ns = norm(styleName);
        hit = list.filter(function (x) {
          var nn = norm(x.name), nz = norm(x.zh);
          return (nn && (ns.indexOf(nn) >= 0 || nn.indexOf(ns) >= 0)) || (nz && ns.indexOf(nz) >= 0);
        })[0];
      }
      if (!hit && module) hit = list.filter(function (x) { return x.id === module.toLowerCase(); })[0];
      if (!hit) { box.hidden = true; return; }

      box.hidden = false;
      lastProfile = hit;
      renderProfile();
    }).catch(function () { box.hidden = true; });
  })();

  /* ---------- 缩放 + 拖动 ---------- */
  var stage = $id('stage');
  var frame = $id('frame');
  var z = false, sx = 1.5, tx = 0, ty = 0;
  var dragging = false, moved = false, lx = 0, ly = 0, dragRaf = 0;

  function apply() {
    if (!frame) return;
    frame.style.transform = z
      ? 'scale(' + sx + ') translate(' + Math.round(tx) + 'px,' + Math.round(ty) + 'px)'
      : '';
  }
  /* 拖动：pointermove 只累加变量，DOM 写入合并到 rAF，一帧最多一次 */
  function paintDrag() {
    dragRaf = 0;
    apply();
  }
  function flushDrag() {
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    apply();
  }
  function setZoom(on) {
    z = on; tx = 0; ty = 0;
    if (stage) stage.classList.toggle('zoomed', z);
    apply();
  }

  if (stage) {
    stage.addEventListener('click', function () {
      if (moved) { moved = false; return; }
      setZoom(!z);
    });

    stage.addEventListener('pointerdown', function (e) {
      if (!z) return;
      dragging = true; moved = false;
      lx = e.clientX; ly = e.clientY;
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', function (e) {
      if (!dragging || !z) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      tx += dx; ty += dy;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (!dragRaf) dragRaf = requestAnimationFrame(paintDrag);
    }, { passive: true });
    stage.addEventListener('pointerup', function () {
      dragging = false;
      flushDrag();
    });
    stage.addEventListener('pointercancel', function () {
      dragging = false;
      flushDrag();
    });
  }

  /* ---------- 分享 ---------- */
  var shareBtn = $id('share-btn');
  var toast = $id('toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2200);
  }
  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      var url = location.href;
      var done = function () { showToast(T('链接已复制，快去分享吧', 'Link copied — go share it')); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
      } else {
        fallbackCopy(url); done();
      }
    });
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ---------- 点赞（localStorage） ---------- */
  var likeBtn = $id('like-btn');
  var likeCount = $id('like-count');
  var LKEY = 'hjLike:' + (p || 'poster');
  var LFLAG = 'hjLiked:' + (p || 'poster');
  function renderLike() {
    if (!likeCount) return;
    likeCount.textContent = String(parseInt(localStorage.getItem(LKEY) || '0', 10));
    var on = localStorage.getItem(LFLAG) === '1';
    if (likeBtn) {
      likeBtn.classList.toggle('on', on);
      likeBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  if (likeBtn) {
    likeBtn.addEventListener('click', function () {
      var liked = localStorage.getItem(LFLAG) === '1';
      var n = parseInt(localStorage.getItem(LKEY) || '0', 10);
      if (liked) { n = Math.max(0, n - 1); localStorage.setItem(LFLAG, '0'); }
      else { n = n + 1; localStorage.setItem(LFLAG, '1'); }
      localStorage.setItem(LKEY, String(n));
      renderLike();
    });
  }
  renderLike();

  /* ---------- 键盘 ←/→ 切换上一张 / 下一张海报 ---------- */
  var LIST = [];
  var curP = q('p'), curCat = q('cat') || 'typo';
  function parseHref(href) {
    if (!href) return null;
    var a = document.createElement('a');
    a.href = href;
    var sp = new URLSearchParams(a.search);
    if (!sp.get('p')) return null;
    return {
      p: sp.get('p'), cat: sp.get('cat') || 'typo', style: sp.get('style') || '',
      date: sp.get('date') || '', module: sp.get('module') || ''
    };
  }
  function bootKeyboard() {
    function idxOf() {
      var i;
      for (i = 0; i < LIST.length; i++)
        if (LIST[i].p === curP && LIST[i].cat === curCat) return i;
      for (i = 0; i < LIST.length; i++) if (LIST[i].p === curP) return i;
      return -1;
    }
    function go(step) {
      if (!LIST.length) return;
      var i = idxOf();
      if (i < 0) return;
      var o = LIST[(i + step + LIST.length) % LIST.length];
      location.search = '?p=' + encodeURIComponent(o.p) +
        '&cat=' + encodeURIComponent(o.cat) +
        '&style=' + encodeURIComponent(o.style) +
        '&date=' + encodeURIComponent(o.date) +
        '&module=' + encodeURIComponent(o.module);
    }
    document.addEventListener('keydown', function (e) {
      var el = e.target;
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      if (e.key === 'Escape') {           // ESC = 左上角返回
        if (document.body.classList.contains('page-leaving')) return;
        if (history.length > 1) { history.back(); }
        else { location.href = 'index.html'; }
      }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    });
  }
  fetch('index.html', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (txt) {
      if (!txt) return;
      var doc = new DOMParser().parseFromString(txt, 'text/html');
      doc.querySelectorAll('.card').forEach(function (a) {
        var o = parseHref(a.getAttribute('href'));
        if (o) LIST.push(o);
      });
      bootKeyboard();
    })
    .catch(function () { /* file:// 环境无法 fetch，静默降级 */ });

  /* 语言切换：重绘所有由 JS 生成的动态文案 */
  window.addEventListener('hj:langchange', function () {
    renderSummary();
    renderNotes(lastMeta);
    renderReading();
    renderLuck();
    renderData();
    renderProfile();
    renderSystem();
  });
})();
