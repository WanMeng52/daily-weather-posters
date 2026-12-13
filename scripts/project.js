/* ==========================================================================
   HJ.FORM · project.js —— 数据驱动作品案例模板
   - 读取 projects/<slug>.json，渲染元数据、章节、角色、海报、过程
   - 原生 video：preload=none，点击封面才播放
   - 与环境音 HJ_AMBIENCE 互斥（播放影片暂停音乐，反之亦然）
   - 文案全部来自 i18n 字典；语言切换后仅同步标题与 JSON 内的双语字段
   ========================================================================== */
(function () {
  'use strict';

  var root = document.getElementById('case-root');
  if (!root) return;

  var video = document.getElementById('seed-video');
  var player = document.getElementById('player');
  var cover = document.getElementById('player-cover');
  var statusEl = document.getElementById('player-status');
  var jumpbar = document.getElementById('case-jumpbar');
  var chapterList = document.getElementById('case-chapters');
  var factList = document.getElementById('case-facts');
  var charGrid = document.getElementById('case-chars');
  var paletteEl = document.getElementById('case-palette');
  var posterGrid = document.getElementById('case-posters');
  var processEl = document.getElementById('case-process');
  var toolsEl = document.getElementById('case-tools');
  var imageWrap = document.getElementById('case-image');
  var imageSections = document.getElementById('case-image-sections');
  var imageTitleText = document.getElementById('case-image-title-text');
  var imageTitleEn = document.getElementById('case-image-title-en');
  var imageLead = document.getElementById('case-image-lead');
  var imageFacts = document.getElementById('case-facts-image');
  var imageNote = document.getElementById('case-work-note');
  var heroImage = document.getElementById('hero-image');
  var heroKicker = document.getElementById('hero-kicker');
  var heroTitle = document.getElementById('hero-title');
  var heroEn = document.getElementById('hero-en');
  var heroTagline = document.getElementById('hero-tagline');
  var heroCode = document.getElementById('hero-code');
  var heroYear = document.getElementById('hero-year');
  var heroStatus = document.getElementById('hero-status');
  var heroScroll = document.getElementById('hero-scroll');

  var slug = 'the-last-seed';
  try {
    var q = new URLSearchParams(location.search);
    var wanted = q.get('slug');
    if (wanted && /^[a-z0-9-]+$/.test(wanted)) slug = wanted;
  } catch (err) { /* 老浏览器无 URLSearchParams 时用默认作品 */ }
  root.setAttribute('data-project', slug);

  function lang() {
    try { return (window.HJ_I18N && window.HJ_I18N.lang) || 'zh'; } catch (err) { return 'zh'; }
  }

  function T(key, fallback) {
    try {
      if (window.HJ_I18N && window.HJ_I18N.t) {
        var v = window.HJ_I18N.t(key);
        if (v && v !== key) return v;
      }
    } catch (err) { /* noop */ }
    return fallback || '';
  }

  function pick(value) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    return value[lang()] || value.zh || value.en || '';
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  }

  function i18nNode(tag, key, cls) {
    var node = el(tag, cls);
    node.setAttribute('data-i18n', key);
    node.textContent = T(key);
    return node;
  }

  function setText(id, value) {
    var node = document.getElementById(id);
    if (!node) return;
    node.removeAttribute('data-i18n');
    node.textContent = value == null ? '' : pick(value);
  }

  function setImage(id, src, alt) {
    var node = document.getElementById(id);
    if (!node || !src) return;
    node.src = src;
    if (alt != null) node.alt = pick(alt);
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text || '';
  }

  var data = null;
  var chapterButtons = [];
  var activeChapter = -1;
  var isImage = false;
  var lightboxBound = false;

  /* ------------------------------------------------------------ render */

  function renderFacts(d) {
    if (isImage && Array.isArray(d.facts)) {
      if (!imageFacts) return;
      imageFacts.innerHTML = '';
      d.facts.forEach(function (fact) {
        var wrap = document.createElement('div');
        wrap.appendChild(el('dt', null, pick(fact.label)));
        wrap.appendChild(el('dd', null, pick(fact.value)));
        imageFacts.appendChild(wrap);
      });
      return;
    }
    if (!factList) return;
    factList.innerHTML = '';
    var items = [
      ['seed_f_category', pick(d.category)],
      ['seed_f_code', d.code],
      ['seed_f_duration', d.duration],
      ['seed_f_year', d.year],
      ['seed_f_format', d.format],
      ['seed_f_status', pick(d.status)]
    ];
    items.forEach(function (item) {
      var wrap = document.createElement('div');
      wrap.appendChild(i18nNode('dt', item[0]));
      var dd = el('dd');
      dd.setAttribute('data-fact', item[0]);
      dd.textContent = item[1] || '—';
      wrap.appendChild(dd);
      factList.appendChild(wrap);
    });
  }

  function renderPalette(d) {
    if (!paletteEl || !Array.isArray(d.palette)) return;
    paletteEl.innerHTML = '';
    d.palette.forEach(function (swatch) {
      var box = el('div', 'case-swatch');
      var chip = el('i');
      chip.style.background = swatch.hex;
      chip.setAttribute('aria-hidden', 'true');
      box.appendChild(chip);
      if (swatch.name) {
        box.appendChild(el('span', null, pick(swatch.name)));
      } else {
        box.appendChild(i18nNode('span', swatch.nameKey));
      }
      box.appendChild(el('b', null, swatch.hex));
      paletteEl.appendChild(box);
    });
  }

  function jumpButton(time, label, cls) {
    var btn = el('button', cls || 'case-jump');
    btn.type = 'button';
    btn.setAttribute('data-time', String(time));
    btn.setAttribute('data-i18n-aria', 'seed_jump_aria');
    btn.setAttribute('aria-label', T('seed_jump_aria', '跳转到影片对应片段') + ' ' + label);
    btn.textContent = label + ' ↗';
    btn.addEventListener('click', function () {
      seekTo(time);
    });
    return btn;
  }

  function renderChapters(d) {
    if (!chapterList || !Array.isArray(d.chapters)) return;
    chapterList.innerHTML = '';
    if (jumpbar) jumpbar.innerHTML = '';
    chapterButtons = [];

    d.chapters.forEach(function (ch, index) {
      var article = el('article', 'case-chapter');
      article.id = 'ch-' + ch.no;

      var media = el('div', 'case-chapter__media');
      var img = document.createElement('img');
      img.src = ch.image;
      img.alt = (ch.alt ? pick(ch.alt) : T(ch.titleKey, ch.en || '')) + ' — ' + T('seed_still_alt', '影片截帧');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.width = ch.width || 1600;
      img.height = ch.height || 900;
      media.appendChild(img);

      var body = el('div', 'case-chapter__body');
      var meta = el('div', 'case-chapter__meta case-mono');
      meta.appendChild(el('b', null, ch.no));
      meta.appendChild(el('span', null, ch.start + ' — ' + ch.end));
      body.appendChild(meta);

      body.appendChild(ch.title ? el('h3', null, pick(ch.title)) : i18nNode('h3', ch.titleKey));
      body.appendChild(el('span', 'case-chapter__en', 'CHAPTER ' + ch.no));
      body.appendChild(ch.body ? el('p', null, pick(ch.body)) : i18nNode('p', ch.bodyKey));

      body.appendChild(jumpButton(ch.time, ch.start, 'case-jump case-jump--inline'));

      article.appendChild(media);
      article.appendChild(body);
      chapterList.appendChild(article);

      if (jumpbar) {
        var b = jumpButton(ch.time, ch.no + ' · ' + ch.start);
        b.setAttribute('aria-current', 'false');
        b.setAttribute('data-chapter', ch.no);
        jumpbar.appendChild(b);
        chapterButtons.push({ btn: b, time: ch.time });
      }
    });
  }

  function renderCharacters(d) {
    if (!charGrid || !Array.isArray(d.characters)) return;
    charGrid.innerHTML = '';
    d.characters.forEach(function (person) {
      var card = el('article', 'case-char' + (person.shape === 'tall' ? ' tall' : ''));
      var media = el('div', 'case-char__media');
      var img = document.createElement('img');
      img.src = person.image;
      img.alt = (person.name ? pick(person.name) : T(person.nameKey)) + ' — ' + (person.role ? pick(person.role) : T(person.roleKey));
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);

      var body = el('div', 'case-char__body');
      body.appendChild(person.name ? el('h3', null, pick(person.name)) : i18nNode('h3', person.nameKey));
      body.appendChild(person.role ? el('em', null, pick(person.role)) : i18nNode('em', person.roleKey));
      body.appendChild(person.meta ? el('p', null, pick(person.meta)) : i18nNode('p', person.metaKey));
      card.appendChild(media);
      card.appendChild(body);
      charGrid.appendChild(card);
    });
  }

  function renderPosters(d) {
    if (!posterGrid || !Array.isArray(d.posters)) return;
    posterGrid.innerHTML = '';
    d.posters.forEach(function (poster) {
      var fig = document.createElement('figure');
      fig.className = 'case-poster';
      var img = document.createElement('img');
      img.src = poster.image;
      img.alt = poster.alt ? pick(poster.alt) : T(poster.altKey);
      img.loading = 'lazy';
      img.decoding = 'async';
      fig.appendChild(img);
      if (poster.caption) {
        fig.appendChild(el('figcaption', null, pick(poster.caption)));
      } else {
        fig.appendChild(i18nNode('figcaption', poster.captionKey));
      }
      posterGrid.appendChild(fig);
    });
  }

  function renderProcess(d) {
    if (!processEl) return;
    processEl.innerHTML = '';
    (d.process || []).forEach(function (step) {
      var box = el('div', 'case-step');
      box.appendChild(el('b', null, step.no));
      box.appendChild(step.title ? el('h3', null, pick(step.title)) : i18nNode('h3', step.titleKey));
      box.appendChild(step.body ? el('p', null, pick(step.body)) : i18nNode('p', step.bodyKey));
      processEl.appendChild(box);
    });

    if (toolsEl) {
      toolsEl.innerHTML = '';
      var tools = Array.isArray(d.tools) ? d.tools : ['豆包', '通义千问', 'DeepSeek', '即梦', '快乐马', '剪映'];
      toolsEl.hidden = tools.length === 0;
      tools.forEach(function (tool) {
        toolsEl.appendChild(el('span', null, tool));
      });
    }

    var storyboardEl = document.getElementById('case-storyboard');
    if (storyboardEl) {
      storyboardEl.innerHTML = '';
      (d.storyboard || []).forEach(function (frame) {
        storyboardEl.appendChild(figureFor(frame, 'case-storyboard__item'));
      });
      storyboardEl.hidden = !(d.storyboard && d.storyboard.length);
    }
  }

  function renderBoard(d) {
    var legacyBoard = document.getElementById('case-board');
    if (!d.board) {
      if (legacyBoard) legacyBoard.hidden = true;
      return;
    }
    if (legacyBoard) legacyBoard.hidden = false;
    var link = document.getElementById('case-board-link');
    var img = document.getElementById('case-board-img');
    if (link) link.href = d.board.full;
    if (img) {
      img.src = d.board.thumb;
      img.alt = T('seed_board_img_alt');
    }
    var open = document.querySelector('.case-board__link');
    if (open) open.href = d.board.full;
  }

  /* --------------------------------------------------------- film work */

  function renderFilmHero(d) {
    var hero = d.hero;
    var heroSrc = typeof hero === 'string' ? hero : (hero && hero.image);
    var heroAlt = hero && typeof hero === 'object' ? hero.alt : d.heroAlt;
    if (heroImage && heroSrc) {
      heroImage.src = heroSrc;
      if (heroAlt) heroImage.alt = pick(heroAlt);
      heroImage.style.objectPosition = (hero && hero.position) || '50% 38%';
      if (hero && hero.width) heroImage.width = hero.width;
      if (hero && hero.height) heroImage.height = hero.height;
    }
    if (d.kicker) {
      stripI18n(heroKicker);
      if (heroKicker) heroKicker.textContent = pick(d.kicker);
    }
    if (d.title) {
      stripI18n(heroTitle);
      if (heroTitle) heroTitle.textContent = pick(d.title);
    }
    if (d.heroEn) {
      stripI18n(heroEn);
      if (heroEn) heroEn.textContent = pick(d.heroEn);
    }
    if (d.lead) {
      stripI18n(heroTagline);
      if (heroTagline) heroTagline.textContent = pick(d.lead);
    }
    if (d.code) {
      stripI18n(heroCode);
      if (heroCode) heroCode.textContent = d.code;
    }
    if (d.year) {
      stripI18n(heroYear);
      if (heroYear) heroYear.textContent = [d.year, pick(d.format)].filter(Boolean).join(' · ');
    }
    if (d.status) {
      stripI18n(heroStatus);
      if (heroStatus) {
        heroStatus.hidden = false;
        heroStatus.textContent = pick(d.status);
      }
    }

    var desc = document.querySelector('meta[name="description"]');
    if (desc && d.lead) desc.setAttribute('content', pick(d.lead));
    var og = document.querySelector('meta[property="og:title"]');
    if (og && d.title) og.setAttribute('content', pick(d.title) + ' — HJ.FORM');
    var ogImage = document.querySelector('meta[property="og:image"]');
    if (ogImage && (d.cover || heroSrc)) ogImage.setAttribute('content', d.cover || heroSrc);
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc && d.lead) ogDesc.setAttribute('content', pick(d.lead));
  }

  function renderFilmMedia(d) {
    if (!d.video) return;
    if (video) {
      if (d.video.poster) video.setAttribute('poster', d.video.poster);
      if (d.video.width) video.setAttribute('width', String(d.video.width));
      if (d.video.height) video.setAttribute('height', String(d.video.height));
      var source = video.querySelector('source');
      if (source && d.video.src) {
        source.src = d.video.src;
        video.load();
      }
      if (d.title) {
        video.setAttribute('aria-label', pick(d.title) + ' / ' + (d.title.en || '') + ' — full film');
      }
    }
    if (cover) {
      var coverImg = cover.querySelector('img');
      if (coverImg && d.video.poster) coverImg.src = d.video.poster;
    }
  }

  function renderFilmCopy(d) {
    var c = d.copy;
    if (!c) return;

    setText('screen-sub', c.screenSub);

    if (c.world) {
      setText('world-nav', c.world.nav);
      setText('world-title-text', c.world.title);
      var worldEn = document.getElementById('world-title-en');
      if (worldEn && c.world.en) { worldEn.textContent = c.world.en; }
      setText('world-lead', c.world.lead);
      var body = c.world.body || [];
      for (var i = 0; i < 3; i += 1) setText('world-p' + (i + 1), body[i]);
      setText('world-quote', c.world.quote);
      setImage('world-image', c.world.image, c.world.alt);
      var worldImg = document.getElementById('world-image');
      if (worldImg && c.world.width) worldImg.width = c.world.width;
      if (worldImg && c.world.height) worldImg.height = c.world.height;
      setText('world-fig', c.world.fig);
      setText('world-scene', c.world.scene);
    }

    if (c.story) {
      setText('story-nav', c.story.nav);
      setText('story-title-text', c.story.title);
      var storyEn = document.getElementById('story-title-en');
      if (storyEn && c.story.en) storyEn.textContent = c.story.en;
      setText('story-lead', c.story.lead);
    }

    if (c.characters) {
      setText('characters-nav', c.characters.nav);
      setText('characters-title-text', c.characters.title);
      var charsEn = document.getElementById('characters-title-en');
      if (charsEn && c.characters.en) charsEn.textContent = c.characters.en;
      setText('characters-lead', c.characters.lead);
    }

    if (c.posters) {
      setText('posters-nav', c.posters.nav);
      setText('posters-title-text', c.posters.title);
      var postersEn = document.getElementById('posters-title-en');
      if (postersEn && c.posters.en) postersEn.textContent = c.posters.en;
      setText('posters-lead', c.posters.lead);
    }

    if (c.process) {
      setText('process-nav', c.process.nav);
      setText('process-title-text', c.process.title);
      var processEn = document.getElementById('process-title-en');
      if (processEn && c.process.en) processEn.textContent = c.process.en;
      setText('process-lead', c.process.lead);
    }

    setText('credit-a', c.creditA);
    setText('credit-b', c.creditB);
  }

  function refreshFilm() {
    if (!data) return;
    renderFilmHero(data);
    renderFilmCopy(data);
    renderFacts(data);
    renderPalette(data);
    renderChapters(data);
    renderCharacters(data);
    renderPosters(data);
    renderProcess(data);
    renderBoard(data);
  }

  /* -------------------------------------------------------- image work */

  function isImageProject(d) {
    return !!d && d.kind === 'image';
  }

  function stripI18n(node) {
    if (node) node.removeAttribute('data-i18n');
  }

  function figureFor(image, extraClass) {
    var fig = el('figure', 'case-work__figure' + (extraClass ? ' ' + extraClass : ''));
    var btn = el('button', 'case-zoom');
    btn.type = 'button';
    btn.setAttribute('data-zoom', image.src);
    btn.setAttribute('data-caption', image.caption ? pick(image.caption) : '');
    btn.setAttribute('aria-label', T('work_zoom', '点击放大'));
    var img = document.createElement('img');
    img.src = image.src;
    img.alt = image.alt ? pick(image.alt) : '';
    img.loading = 'lazy';
    img.decoding = 'async';
    btn.appendChild(img);
    fig.appendChild(btn);
    if (image.caption) {
      var cap = document.createElement('figcaption');
      cap.appendChild(el('span', null, pick(image.caption)));
      fig.appendChild(cap);
    }
    return fig;
  }

  function proseFor(body) {
    var prose = el('div', 'case-prose');
    (body || []).forEach(function (paragraph) {
      prose.appendChild(el('p', null, pick(paragraph)));
    });
    return prose;
  }

  function renderHeroImage(d) {
    isImage = true;
    root.classList.add('is-image');
    document.body.classList.add('is-image-work');

    if (heroImage) {
      heroImage.src = d.hero.image;
      heroImage.alt = pick(d.hero.alt);
      heroImage.style.objectPosition = d.hero.position || '50% 50%';
    }
    [heroKicker, heroTitle, heroEn, heroTagline, heroCode, heroYear, heroStatus].forEach(stripI18n);

    if (heroKicker) heroKicker.textContent = pick(d.kicker);
    if (heroTitle) heroTitle.textContent = pick(d.title);
    if (heroEn) heroEn.textContent = lang() === 'zh' ? (d.title.en || '') : (d.subtitle.en || '');
    if (heroTagline) heroTagline.textContent = pick(d.lead);
    if (heroCode) heroCode.textContent = d.code || '—';
    if (heroYear) heroYear.textContent = [d.year, pick(d.format)].filter(Boolean).join(' · ');
    if (heroStatus) {
      heroStatus.hidden = false;
      heroStatus.textContent = pick(d.status);
    }
    if (heroScroll) {
      heroScroll.setAttribute('href', '#case-image');
      var scrollLabel = heroScroll.querySelector('span');
      if (scrollLabel) {
        scrollLabel.removeAttribute('data-i18n');
        scrollLabel.textContent = T('work_scroll', '向下浏览');
      }
    }

    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', pick(d.lead));
    var og = document.querySelector('meta[property="og:title"]');
    if (og) og.setAttribute('content', pick(d.title) + ' — HJ.FORM');
    var ogImage = document.querySelector('meta[property="og:image"]');
    if (ogImage) ogImage.setAttribute('content', d.cover || d.hero.image);
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', pick(d.lead));
  }

  function renderImageSections(d) {
    if (!imageSections) return;
    imageSections.innerHTML = '';
    var sections = Array.isArray(d.sections) ? d.sections : [];

    sections.forEach(function (sec, index) {
      var number = String(index + 2).padStart(2, '0');
      var section = el('section', 'case-sec case-work');
      if (sec.id) section.id = 'sec-' + sec.id;
      section.setAttribute('aria-labelledby', 'work-title-' + index);

      var wrap = el('div', 'case-wrap');
      var grid = el('div', 'case-sec__grid');
      var no = el('div', 'case-sec__no case-mono');
      no.appendChild(el('span', null, number));
      no.appendChild(el('span', null, pick(sec.nav)));
      grid.appendChild(no);

      var content = el('div');
      var head = el('div', 'case-sec__head');
      var title = document.createElement('h2');
      title.id = 'work-title-' + index;
      title.appendChild(el('span', null, pick(sec.title)));
      title.appendChild(el('em', null, sec.en || ''));
      head.appendChild(title);
      if (sec.lead) head.appendChild(el('p', 'case-sec__lead', pick(sec.lead)));
      content.appendChild(head);

      if (sec.type === 'split' && sec.image) {
        var split = el('div', 'case-work__split' + (sec.reverse ? ' case-work__split--reverse' : ''));
        split.appendChild(figureFor(sec.image));
        var prose = proseFor(sec.body);
        if (sec.quote) {
          var quote = document.createElement('blockquote');
          quote.className = 'case-quote';
          quote.textContent = pick(sec.quote);
          prose.appendChild(quote);
        }
        split.appendChild(prose);
        content.appendChild(split);
      } else if (sec.type === 'drawings' && Array.isArray(sec.items)) {
        var items = el('div', 'case-work__grid');
        sec.items.forEach(function (item) {
          var itemFig = figureFor(item, 'case-work__item span-' + (item.span || 6));
          items.appendChild(itemFig);
        });
        content.appendChild(items);
        if (sec.body) content.appendChild(proseFor(sec.body));
      } else if (sec.type === 'full' && sec.image) {
        content.appendChild(figureFor(sec.image, 'case-work__full'));
        if (sec.body) content.appendChild(proseFor(sec.body));
      } else {
        content.appendChild(proseFor(sec.body));
        if (sec.quote) {
          var loneQuote = document.createElement('blockquote');
          loneQuote.className = 'case-quote';
          loneQuote.textContent = pick(sec.quote);
          content.appendChild(loneQuote);
        }
      }

      grid.appendChild(content);
      wrap.appendChild(grid);
      section.appendChild(wrap);
      imageSections.appendChild(section);
    });
  }

  function renderImageBoard(d) {
    if (!d.board) return;
    var section = document.getElementById('case-board-sec');
    var link = document.getElementById('case-board-work-link');
    var img = document.getElementById('case-board-work-img');
    var open = document.getElementById('case-board-work-open');
    var cap = document.getElementById('case-board-work-cap');
    var no = document.getElementById('case-board-no');
    if (section) section.hidden = false;
    if (link) link.href = d.board.full;
    if (open) open.href = d.board.full;
    if (img) {
      img.src = d.board.thumb;
      img.alt = d.board.caption ? pick(d.board.caption) : T('work_board_img_alt', '原始设计展板');
      if (d.board.width) img.width = d.board.width;
      if (d.board.height) img.height = d.board.height;
    }
    if (cap) cap.textContent = d.board.caption ? pick(d.board.caption) : T('work_board_cap', '原始设计展板。');
    if (cap) cap.removeAttribute('data-i18n');
    if (no) no.textContent = String((d.sections ? d.sections.length : 0) + 2).padStart(2, '0');
  }

  function renderImage(d) {
    renderHeroImage(d);
    if (imageWrap) imageWrap.hidden = false;
    if (imageTitleText) imageTitleText.textContent = T('work_overview_title', '项目概览');
    if (imageTitleEn) imageTitleEn.textContent = d.subtitle ? (d.subtitle.en || '') : '';
    if (imageLead) imageLead.textContent = pick(d.lead);
    if (imageNote) {
      if (d.note) {
        imageNote.hidden = false;
        imageNote.textContent = pick(d.note);
      } else {
        imageNote.hidden = true;
        imageNote.textContent = '';
      }
    }
    var footNote = document.querySelector('.case-foot [data-i18n="seed_footer_note"]');
    if (footNote) {
      footNote.removeAttribute('data-i18n');
      footNote.textContent = 'WORK ' + (d.code || '—');
    }
    renderFacts(d);
    renderImageSections(d);
    renderImageBoard(d);
    applyI18n();
    bindReveal();
  }

  function hideSeedSections() {
    ['screening', 'world', 'story', 'characters', 'posters', 'process'].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) node.hidden = true;
    });
    var kickerLabel = document.querySelector('.case-hero__side > .case-mono');
    if (kickerLabel) {
      kickerLabel.removeAttribute('data-i18n');
      kickerLabel.textContent = T('work_code', '作品编号');
    }
  }

  function openLightbox(src, alt, caption) {
    var box = document.getElementById('case-lightbox');
    var img = document.getElementById('case-lightbox-img');
    var cap = document.getElementById('case-lightbox-cap');
    if (!box || !img) return;
    img.src = src;
    img.alt = alt || '';
    if (cap) cap.textContent = caption || '';
    box.hidden = false;
    document.body.classList.add('has-lightbox');
    var close = document.getElementById('case-lightbox-close');
    if (close) close.focus();
  }

  function closeLightbox() {
    var box = document.getElementById('case-lightbox');
    if (!box || box.hidden) return;
    box.hidden = true;
    document.body.classList.remove('has-lightbox');
  }

  function bindLightbox() {
    if (lightboxBound) return;
    lightboxBound = true;
    document.addEventListener('click', function (event) {
      var trigger = event.target.closest ? event.target.closest('[data-zoom]') : null;
      if (trigger) {
        event.preventDefault();
        var img = trigger.querySelector('img');
        openLightbox(trigger.getAttribute('data-zoom'), img ? img.alt : '', trigger.getAttribute('data-caption'));
        return;
      }
      if (event.target === document.getElementById('case-lightbox') || (event.target.closest && event.target.closest('#case-lightbox-close'))) {
        closeLightbox();
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeLightbox();
    });
  }

  /* ------------------------------------------------------------- video */

  function seekTo(seconds) {
    if (!video) return;
    var target = Math.max(0, Number(seconds) || 0);
    function applySeek() {
      try { video.currentTime = target; } catch (err) { /* noop */ }
    }
    /* preload=none 时首帧尚未加载，等 metadata 到达后再定位，避免跳转落到 0 */
    if (video.readyState >= 1) applySeek();
    else video.addEventListener('loadedmetadata', applySeek, { once: true });
    if (cover) cover.hidden = true;
    if (player) player.classList.add('is-playing');
    var p = video.play();
    if (p && p.catch) p.catch(function () {});
    if (player && player.scrollIntoView) {
      try { player.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (err) { player.scrollIntoView(); }
    }
  }

  function bindVideo() {
    if (!video || !cover) return;

    cover.addEventListener('click', function () {
      if (cover) cover.hidden = true;
      if (player) player.classList.add('is-playing');
      var p = video.play();
      if (p && p.catch) {
        p.catch(function () {
          if (player) player.classList.remove('is-playing');
          if (cover) cover.hidden = false;
          setStatus(T('seed_video_blocked', '浏览器阻止了自动播放，请再次点击播放。'));
        });
      }
    });

    video.addEventListener('play', function () {
      if (player) player.classList.add('is-playing');
      if (cover) cover.hidden = true;
      setStatus(T('seed_video_playing', '正在播放影片。'));
      if (window.HJ_AMBIENCE && window.HJ_AMBIENCE.playing) {
        try { window.HJ_AMBIENCE.pause(); } catch (err) { /* noop */ }
      }
    });

    video.addEventListener('pause', function () {
      setStatus(T('seed_video_paused', '影片已暂停。'));
    });

    video.addEventListener('ended', function () {
      setStatus(T('seed_video_ended', '影片播放结束。'));
      markActiveChapter(-1);
    });

    video.addEventListener('timeupdate', function () {
      var t = video.currentTime || 0;
      var idx = -1;
      for (var i = 0; i < chapterButtons.length; i += 1) {
        if (t >= chapterButtons[i].time) idx = i;
      }
      if (idx !== activeChapter) markActiveChapter(idx);
    });

    /* 页面离开 / 切后台时停止影片，避免声音在壳内继续 */
    window.addEventListener('pagehide', function () {
      try { if (!video.paused) video.pause(); } catch (err) { /* noop */ }
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        try { if (!video.paused) video.pause(); } catch (err) { /* noop */ }
      }
    });

    /* 当本站页面被壳层放进 iframe 覆盖时，暂停影片，避免声音在后台继续 */
    document.addEventListener('hj:shell', function (event) {
      if (event && event.detail && event.detail.hidden) {
        try { if (!video.paused) video.pause(); } catch (err) { /* noop */ }
      }
    });

    /* 与环境音互斥：用户主动开音乐时暂停影片；影片播放时暂停音乐 */
    if (window.HJ_AMBIENCE) {
      if (typeof window.HJ_AMBIENCE.subscribe === 'function') {
        window.HJ_AMBIENCE.subscribe(function (state) {
          if (state && state.playing && video && !video.paused) video.pause();
        });
      }
    }
  }

  function markActiveChapter(idx) {
    activeChapter = idx;
    for (var i = 0; i < chapterButtons.length; i += 1) {
      var active = i === idx;
      chapterButtons[i].btn.classList.toggle('is-active', active);
      chapterButtons[i].btn.setAttribute('aria-current', active ? 'true' : 'false');
    }
  }

  /* ------------------------------------------------------------- reveal */

  function bindReveal() {
    if (!('IntersectionObserver' in window)) return;
    var reduced = false;
    try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
    if (reduced) return;

    var targets = document.querySelectorAll('.case-chapter, .case-char, .case-figure, .case-step, .case-board, .case-poster, .case-work__figure');
    if (!targets.length) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    for (var i = 0; i < targets.length; i += 1) {
      targets[i].classList.add('reveal');
      io.observe(targets[i]);
    }
  }

  /* --------------------------------------------------------------- i18n */

  function syncTitle() {
    var value = data ? (pick(data.title) + ' — HJ.FORM') : T('title_project', '最后一颗种子 — HJ.FORM');
    if (value && value !== 'title_project') document.title = value;
  }

  function syncDynamicText() {
    if (!data) return;
    if (isImage) {
      renderHeroImage(data);
      renderImage(data);
      return;
    }
    refreshFilm();
  }

  function bindLang() {
    window.addEventListener('hj:langchange', function () {
      syncTitle();
      syncDynamicText();
    });
    syncTitle();
  }

  /* ---------------------------------------------------------------- boot */

  function applyI18n() {
    try {
      if (window.HJ_I18N && window.HJ_I18N.apply) window.HJ_I18N.apply(document);
    } catch (err) { /* noop */ }
  }

  function renderAll(d) {
    data = d;
    if (isImageProject(d)) {
      isImage = true;
      hideSeedSections();
      renderImage(d);
      bindLightbox();
      bindLang();
      return;
    }
    renderFilmHero(d);
    renderFilmCopy(d);
    renderFilmMedia(d);
    renderFacts(d);
    renderPalette(d);
    renderChapters(d);
    renderCharacters(d);
    renderPosters(d);
    renderProcess(d);
    renderBoard(d);
    applyI18n();
    bindVideo();
    bindLightbox();
    bindReveal();
    bindLang();
  }

  function fail(message) {
    if (chapterList) {
      chapterList.innerHTML = '';
      var box = el('p', 'case-load-note', message);
      box.setAttribute('role', 'status');
      chapterList.appendChild(box);
    }
    setStatus(message);
  }

  if (!window.fetch) {
    fail(T('seed_load_failed', '无法读取作品数据，请通过本地静态服务器预览。'));
    return;
  }

  fetch('projects/' + slug + '.json', { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (d) {
      if (!d || typeof d !== 'object') throw new Error('invalid data');
      renderAll(d);
    })
    .catch(function () {
      fail(T('seed_load_failed', '无法读取作品数据，请通过本地静态服务器预览。'));
    });
})();
