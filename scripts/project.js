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

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text || '';
  }

  var data = null;
  var chapterButtons = [];
  var activeChapter = -1;

  /* ------------------------------------------------------------ render */

  function renderFacts(d) {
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
      box.appendChild(i18nNode('span', swatch.nameKey));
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
      img.alt = T(ch.titleKey, ch.en || '') + ' — ' + T('seed_still_alt', '影片截帧');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.width = 1600;
      img.height = 900;
      media.appendChild(img);

      var body = el('div', 'case-chapter__body');
      var meta = el('div', 'case-chapter__meta case-mono');
      meta.appendChild(el('b', null, ch.no));
      meta.appendChild(el('span', null, ch.start + ' — ' + ch.end));
      body.appendChild(meta);

      body.appendChild(i18nNode('h3', ch.titleKey));
      body.appendChild(el('span', 'case-chapter__en', 'CHAPTER ' + ch.no));
      body.appendChild(i18nNode('p', ch.bodyKey));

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
      img.alt = T(person.nameKey) + ' — ' + T(person.roleKey);
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);

      var body = el('div', 'case-char__body');
      body.appendChild(i18nNode('h3', person.nameKey));
      body.appendChild(i18nNode('em', person.roleKey));
      body.appendChild(i18nNode('p', person.metaKey));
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
      img.alt = T(poster.altKey);
      img.loading = 'lazy';
      img.decoding = 'async';
      fig.appendChild(img);
      fig.appendChild(i18nNode('figcaption', poster.captionKey));
      posterGrid.appendChild(fig);
    });
  }

  function renderProcess(d) {
    if (!processEl) return;
    processEl.innerHTML = '';
    (d.process || []).forEach(function (step) {
      var box = el('div', 'case-step');
      box.appendChild(el('b', null, step.no));
      box.appendChild(i18nNode('h3', step.titleKey));
      box.appendChild(i18nNode('p', step.bodyKey));
      processEl.appendChild(box);
    });

    if (toolsEl) {
      toolsEl.innerHTML = '';
      ['豆包', '通义千问', 'DeepSeek', '即梦', '快乐马', '剪映'].forEach(function (tool) {
        toolsEl.appendChild(el('span', null, tool));
      });
    }
  }

  function renderBoard(d) {
    if (!d.board) return;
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

    var targets = document.querySelectorAll('.case-chapter, .case-char, .case-figure, .case-step, .case-board, .case-poster');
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
    var value = T('title_project', '最后一颗种子 — HJ.FORM');
    if (value && value !== 'title_project') document.title = value;
  }

  function syncDynamicText() {
    if (!data) return;
    var facts = factList ? factList.querySelectorAll('[data-fact]') : [];
    var values = {
      'seed_f_category': pick(data.category),
      'seed_f_code': data.code,
      'seed_f_duration': data.duration,
      'seed_f_year': data.year,
      'seed_f_format': data.format,
      'seed_f_status': pick(data.status)
    };
    for (var i = 0; i < facts.length; i += 1) {
      var key = facts[i].getAttribute('data-fact');
      if (values[key] != null) facts[i].textContent = values[key];
    }
    var posters = posterGrid ? posterGrid.querySelectorAll('img') : [];
    (data.posters || []).forEach(function (poster, index) {
      if (posters[index]) posters[index].alt = T(poster.altKey);
    });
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
    renderFacts(d);
    renderPalette(d);
    renderChapters(d);
    renderCharacters(d);
    renderPosters(d);
    renderProcess(d);
    renderBoard(d);
    applyI18n();
    bindVideo();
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
