/* ==========================================================================
   HJ-POSTER · GALLERY (V4.2)
   --------------------------------------------------------------------------
   Curated archive wall + fullscreen viewing room.

   - Reads the real archive/manifest.json (and manifesto.json for profiles)
   - Year / month / genre / time-range filters, search, counts
   - 12 works per page, pagination, poster iframes mounted on demand only
   - Immersive viewer: prev / next, keyboard, touch swipe, ESC, deep link
   ========================================================================== */

(function () {
  'use strict';

  var CORE = window.HJGallery;
  if (!CORE) return;

  var PAGE_SIZE = Math.min(CORE.PAGE_SIZE, 12); /* 小页首屏：减少索引 DOM 与筛选重排 */
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var GENRE_LIMIT = 10;

  /* 动态文案跟随全站语言；筛选 chip 的 EN/ZH 双标签保留为画廊自身的双语标识 */
  function L(zh, en) {
    var l = '';
    try { l = (window.HJ_I18N && window.HJ_I18N.lang) || localStorage.getItem('hj-lang') || ''; } catch (e) {}
    return l === 'en' ? en : zh;
  }

  /* A dark stand-in document keeps the single viewer frame from flashing white.
     Wall cards do not use it: they release their iframe instead (see
     unmountCard) because one data: document per card still costs a live
     browsing context apiece. */
  var DARK_BLANK = 'data:text/html,' + encodeURIComponent(
    '<!doctype html><style>html,body{margin:0;height:100%;background:#07080A}</style>'
  );

  var el = {};

  function collectEls() {
    el = {
    span: document.getElementById('gal-span'),
    years: document.getElementById('gal-years'),
    months: document.getElementById('gal-months'),
    genres: document.getElementById('gal-genres'),
    range: document.getElementById('gal-range'),
    q: document.getElementById('gal-q'),
    countWorks: document.getElementById('gal-count-works'),
    countScope: document.getElementById('gal-count-scope'),
    countDays: document.getElementById('gal-count-days'),
    grid: document.getElementById('gal-grid'),
    empty: document.getElementById('gal-empty'),
    pager: document.getElementById('gal-pager'),
    summary: document.getElementById('gal-summary'),

    lab: document.getElementById('gal-lab'),
    labToggle: document.getElementById('gal-lab-toggle'),
    labBody: document.getElementById('gal-lab-body'),
    labCount: document.getElementById('gal-lab-count'),
    labGrid: document.getElementById('gal-lab-grid'),

    viewer: document.getElementById('gal-viewer'),
    stage: document.getElementById('gv-stage'),
    frameBox: document.getElementById('gv-frame'),
    frame: document.getElementById('gv-poster'),
    preload: document.getElementById('gv-preload'),
    prev: document.getElementById('gv-prev'),
    next: document.getElementById('gv-next'),
    close: document.getElementById('gv-close'),
    scroll: document.getElementById('gv-scroll'),
    count: document.getElementById('gv-count'),
    kicker: document.getElementById('gv-kicker'),
    title: document.getElementById('gv-title'),
    zh: document.getElementById('gv-zh'),
    date: document.getElementById('gv-date'),
    weather: document.getElementById('gv-weather'),
    genre: document.getElementById('gv-genre'),
    module: document.getElementById('gv-module'),
    index: document.getElementById('gv-index'),
    desc: document.getElementById('gv-desc'),
    source: document.getElementById('gv-source'),
    open: document.getElementById('gv-open'),
    footPos: document.getElementById('gv-foot-pos'),
    filterToggle: document.getElementById('gal-filter-toggle'),
    filterCount: document.getElementById('gal-filter-count'),
    index: document.getElementById('gal-index'),
    wrap: document.querySelector('.wrap')
    };
  }

  var FRAME = window.HJPosterFrame;

  var state = CORE.emptyState();
  var entries = [];
  var labEntries = [];
  var manifesto = null;
  var anchor = '';
  var filtered = [];
  var wFile = null;
  var genreExpanded = false;

  var wall = { io: null, cards: [], visible: [], mounted: [], raf: 0, max: 6 };

  var viewer = { open: false, pos: -1, lastFocus: null, timer: 0, list: [], lab: false };

  /* ------------------------- lifecycle plumbing ------------------------- */

  var mounted = false;
  var runToken = 0;
  var bound = [];
  var searchTimer = 0;

  var zoom = { on: false, x: 0, y: 0, dragging: false, moved: false, lx: 0, ly: 0 };

  function resetState() {
    state = CORE.emptyState();
    entries = [];
    labEntries = [];
    manifesto = null;
    anchor = '';
    filtered = [];
    wFile = null;
    genreExpanded = false;
    searchTimer = 0;
    wall = { io: null, cards: [], visible: [], mounted: [], raf: 0, max: 6 };
    viewer = { open: false, pos: -1, lastFocus: null, timer: 0, list: [], lab: false };
    zoom = { on: false, x: 0, y: 0, dragging: false, moved: false, lx: 0, ly: 0 };
  }

  function on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    bound.push([target, type, fn, opts]);
  }

  function mount() {
    if (mounted) return;
    if (!document.getElementById('gal-grid')) return;
    mounted = true;
    runToken += 1;
    var token = runToken;
    collectEls();
    resetState();
    bindUi();
    return boot(token);
  }

  function destroy() {
    if (!mounted) return;
    mounted = false;
    runToken += 1;

    window.clearTimeout(searchTimer);
    window.clearTimeout(viewer.timer);
    if (wall.raf) { window.cancelAnimationFrame(wall.raf); wall.raf = 0; }
    teardownWall();
    /* Lab boxes are mounted outside the wall, so they hold their own scaler
       subscriptions; drop every container this page registered. */
    if (FRAME && FRAME.reset) FRAME.reset();

    for (var i = 0; i < bound.length; i += 1) {
      bound[i][0].removeEventListener(bound[i][1], bound[i][2], bound[i][3]);
    }
    bound = [];

    viewer.open = false;
    document.body.classList.remove('gal-viewing');
    if (el.wrap && 'inert' in el.wrap) el.wrap.inert = false;
    if (el.viewer) el.viewer.classList.remove('is-open', 'is-zoomed', 'is-dragging');
    el = {};
  }

  /* ------------------------------- boot --------------------------------- */

  function boot(token) {
    /* keep the empty frame dark before the first poster arrives */
    el.frame.setAttribute('src', DARK_BLANK);

    var hash = CORE.hashToState(location.hash);
    var raw = {
      year: hash.year, month: hash.month, genre: hash.genre,
      range: hash.range, q: hash.q, page: hash.page
    };
    wFile = hash.w || null;

    return Promise.all([
      fetchJSON('archive/manifest.json'),
      fetchJSON('manifesto.json').catch(function () { return null; }),
      fetchJSON('lab/index.json?v=530').catch(function () { return null; })
    ]).then(function (res) {
      if (token !== runToken) return;
      var doc = res[0];
      manifesto = res[1];
      labEntries = (res[2] && res[2].items) || [];
      entries = CORE.sortEntries((doc && doc.entries) || []);
      anchor = CORE.latestDate(entries);

      if (!entries.length) {
        fail(L('NO RECORDS FOUND / 档案为空', 'NO RECORDS FOUND'));
        return;
      }

      state = CORE.normalizeState(raw, entries);
      renderChrome();
      renderWall();
      renderLab();
      syncHash();

      if (wFile) {
        var pos = indexOfFile(wFile);
        if (pos !== -1) openViewer(pos, { silent: true });
      }

      on(window, 'hashchange', onHashChange);
    }).catch(function () {
      if (token !== runToken) return;
      fail(L('LOAD FAILED — MANIFEST UNREACHABLE / 读取失败', 'LOAD FAILED — MANIFEST UNREACHABLE'));
    });
  }

  function fetchJSON(url) {
    return fetch(url, { cache: 'default' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }

  function fail(message) {
    el.empty.hidden = false;
    el.empty.innerHTML = '<b>' + escapeHtml(message) + '</b>';
    el.grid.innerHTML = '';
    el.pager.innerHTML = '';
  }

  function indexOfFile(file) {
    for (var i = 0; i < filtered.length; i++) {
      if (filtered[i].file === file) return i;
    }
    return -1;
  }

  /* ------------------------------ chrome -------------------------------- */

  function chip(kind, value, label, count, pressed, title) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'gal-chip';
    b.setAttribute('data-chip', kind);
    b.setAttribute('data-value', value);
    b.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    if (title) b.title = title;
    b.innerHTML = escapeHtml(label) + (count == null ? '' : '<b>' + count + '</b>');
    b.addEventListener('click', function () {
      var patch = {};
      patch[kind] = value;
      if (kind === 'year') patch.month = 'ALL';
      patch.page = 1;
      applyState(patch, { focus: kind + ':' + value });
    });
    return b;
  }

  function genreMoreButton(hidden) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'gal-chip gal-chip--more';
    b.setAttribute('data-chip', 'genre-more');
    b.setAttribute('data-value', 'toggle');
    b.setAttribute('aria-expanded', genreExpanded ? 'true' : 'false');
    b.textContent = genreExpanded
      ? L('− LESS 收起', '− LESS')
      : L('＋ ' + hidden + ' MORE 更多', '＋ ' + hidden + ' MORE');
    b.addEventListener('click', function () {
      genreExpanded = !genreExpanded;
      renderChrome();
      var again = el.genres.querySelector('[data-chip="genre-more"]');
      if (again) again.focus({ preventScroll: true });
    });
    return b;
  }

  function chipsInto(root, items) {
    root.innerHTML = '';
    items.forEach(function (node) { root.appendChild(node); });
  }

  function renderChrome() {
    var years = CORE.years(entries);
    var yearItems = [chip('year', 'ALL', '全部', entries.length, state.year === 'ALL')];
    years.forEach(function (y) {
      yearItems.push(chip('year', y.key, y.key, y.count, state.year === y.key));
    });
    chipsInto(el.years, yearItems);

    var monthItems = [chip('month', 'ALL', '全部', null, state.month === 'ALL')];
    CORE.months(entries, state.year).forEach(function (m) {
      monthItems.push(chip('month', m.key, m.label, m.count, state.month === m.key));
    });
    chipsInto(el.months, monthItems);

    var scope = CORE.filterEntries(entries, {
      year: state.year, month: state.month, page: 1
    }, { anchor: anchor });
    var genreList = CORE.genres(scope, manifesto);
    var genreItems = [chip('genre', 'ALL', '全部', scope.length, state.genre === 'ALL')];
    var shown = genreExpanded ? genreList.slice() : genreList.slice(0, GENRE_LIMIT);
    if (state.genre !== 'ALL' && !shown.some(function (g) { return g.key === state.genre; })) {
      var active = genreList.filter(function (g) { return g.key === state.genre; })[0];
      if (active) shown.push(active);
    }
    shown.forEach(function (g) {
      genreItems.push(chip('genre', g.key, g.label, g.count, state.genre === g.key,
        [g.code, g.zh].filter(Boolean).join(' · ')));
    });
    if (genreList.length > GENRE_LIMIT) {
      genreItems.push(genreMoreButton(genreList.length - GENRE_LIMIT));
    }
    chipsInto(el.genres, genreItems);

    var rangeItems = [
      chip('range', 'ALL', '全部', null, state.range === 'ALL'),
      chip('range', '30', '近 30 天', null, state.range === '30'),
      chip('range', '7', '近 7 天', null, state.range === '7')
    ];
    chipsInto(el.range, rangeItems);

    if (document.activeElement !== el.q) el.q.value = state.q;
  }

  function renderWall() {
    filtered = CORE.filterEntries(entries, state, { anchor: anchor });
    var page = CORE.paginate(filtered, state.page, PAGE_SIZE);
    state.page = page.page;

    /* count line */
    var days = CORE.summary(filtered);
    var scopeBits = [];
    if (state.year !== 'ALL') scopeBits.push(state.year);
    if (state.month !== 'ALL') scopeBits.push(monthLabel(state.month));
    if (state.genre !== 'ALL') scopeBits.push(genreLabel(state.genre));
    if (state.range !== 'ALL') scopeBits.push(state.range === '7' ? L('近 7 天', 'LAST 7 DAYS') : L('近 30 天', 'LAST 30 DAYS'));
    if (state.q) scopeBits.push('“' + state.q + '”');

    el.countWorks.textContent = String(filtered.length).padStart(2, '0');
    if (el.filterCount) el.filterCount.textContent = L(filtered.length + ' 件', filtered.length + ' WORKS');
    el.countScope.textContent = scopeBits.length ? scopeBits.join(' · ') : L('全部', 'ALL');
    el.countDays.textContent = L(days.days + ' 天 · ', days.days + ' DAYS · ') +
      (days.days ? CORE.formatDate(days.first) + ' — ' + CORE.formatDate(days.last) : '—');

    /* header span + footer summary */
    var all = CORE.summary(entries);
    el.span.textContent = CORE.formatDate(all.first) + ' — ' + CORE.formatDate(all.last) +
      L(' · ' + all.works + ' 件', ' · ' + all.works + ' WORKS');
    el.summary.textContent = all.works + L(' 件作品 · ', ' WORKS · ') + all.days + L(' 天 · ', ' DAYS · ') +
      CORE.genres(entries, manifesto).length + L(' 种流派 · 静态归档', ' GENRES · STATIC ARCHIVE');

    /* wall */
    teardownWall();
    el.grid.innerHTML = '';
    el.empty.hidden = filtered.length > 0;

    if (!filtered.length) {
      el.pager.innerHTML = '';
      return;
    }

    var frag = document.createDocumentFragment();
    page.items.forEach(function (entry) {
      frag.appendChild(card(entry));
    });
    el.grid.appendChild(frag);

    observeCards();

    renderPager(page);
  }

  function monthLabel(key) {
    var parts = String(key || '').split('-');
    if (parts.length !== 2) return String(key || '');
    var names = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    return (names[Number(parts[1]) - 1] || parts[1]) + ' ' + parts[0];
  }

  function genreLabel(key) {
    for (var i = 0; i < entries.length; i++) {
      if (CORE.genreKey(entries[i]) === key) return CORE.genreLabel(entries[i], manifesto);
    }
    return key.toUpperCase();
  }

  /* Lab works live in lab/posters/*.html and carry their own src; archive
     works resolve through CORE.posterSrc. One helper keeps both paths honest. */
  function srcOf(entry) {
    return (entry && entry.src) || CORE.posterSrc(entry);
  }

  function card(entry) {
    var label = CORE.genreLabel(entry, manifesto);
    var a = document.createElement('a');
    a.className = 'g-card' + (entry.lab ? ' g-card--lab' : '');
    a.href = entry.lab ? srcOf(entry) : CORE.posterHref(entry);
    a.setAttribute('data-file', entry.file);
    a.setAttribute('aria-label',
      CORE.formatDate(entry.date) + ' · ' + label + L(' · 查看作品', ' · VIEW WORK'));

    var media = document.createElement('div');
    media.className = 'g-card__media';
    /* The address lives on the box, not on the iframe, so a card can lose and
       rebuild its frame without losing what it points at. */
    media.setAttribute('data-src', srcOf(entry));
    media.setAttribute('data-title', label + ' · ' + entry.date);
    media.appendChild(buildFrame(a, media));

    var cap = document.createElement('div');
    cap.className = 'g-card__cap';
    var date = document.createElement('b');
    date.textContent = CORE.formatDate(entry.date);
    var style = document.createElement('span');
    style.textContent = label;
    cap.appendChild(date);
    cap.appendChild(style);
    if (entry.lab) {
      var sim = document.createElement('em');
      sim.className = 'g-card__sim';
      sim.textContent = L('实验 · 模拟天气', 'LAB · SIMULATED WEATHER');
      cap.appendChild(sim);
    }

    a.appendChild(media);
    a.appendChild(cap);
    return a;
  }

  /* A poster iframe is a full browsing context with its own compositor, so it
     exists only while its card is mounted. buildFrame is the single place that
     creates one; mountCard / unmountCard add and remove it. */
  function buildFrame(cardNode, media) {
    var frame = document.createElement('iframe');
    frame.setAttribute('title', media.getAttribute('data-title') || '');
    frame.setAttribute('data-src', media.getAttribute('data-src') || '');
    frame.setAttribute('loading', 'lazy');
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('aria-hidden', 'true');
    frame.addEventListener('load', function () {
      if (frame.getAttribute('src') === frame.getAttribute('data-src')) {
        cardNode.classList.add('is-live');
      }
    });
    return frame;
  }

  /* --------------------------- lab previews ----------------------------- */
  /* 4 experimental posters from lab/index.json. Separate list, separate
     directory: they never enter entries / manifest / counts / pagination. */
  function renderLab() {
    if (!el.lab || !el.labGrid) return;
    if (!labEntries.length) {
      el.lab.hidden = true;
      return;
    }
    el.lab.hidden = false;
    el.labCount.textContent = L(labEntries.length + ' 件', labEntries.length + ' WORKS');
    el.labGrid.innerHTML = '';
    var frag = document.createDocumentFragment();
    labEntries.forEach(function (entry) {
      entry.lab = true;
      frag.appendChild(card(entry));
    });
    el.labGrid.appendChild(frag);
    if (FRAME) {
      Array.prototype.forEach.call(el.labGrid.querySelectorAll('.g-card__media'), function (media) {
        FRAME.watch(media);
      });
    }
    /* The lab wall is tiny and always near the fold: mount its posters now,
       they are the thing being reviewed. Kept out of the archive wall's
       mounted list so its recycling never tears these down. */
    Array.prototype.forEach.call(el.labGrid.querySelectorAll('.g-card'), function (node) {
      var frame = node.querySelector('iframe');
      if (frame && frame.getAttribute('src') !== frame.getAttribute('data-src')) {
        frame.setAttribute('src', frame.getAttribute('data-src'));
      }
    });
  }

  /* ----------------------------- lazy wall ------------------------------ */

  function observeCards() {
    wall.cards = Array.prototype.slice.call(el.grid.querySelectorAll('.g-card'));
    wall.visible = [];
    wall.mounted = [];
    wall.max = window.innerWidth < 700 ? 4 : 6;

    wall.cards.forEach(function (node) {
      var media = node.querySelector('.g-card__media');
      if (media && FRAME) FRAME.watch(media);
    });

    if (!('IntersectionObserver' in window)) {
      wall.cards.forEach(mount);
      return;
    }

    wall.io = new IntersectionObserver(function (records) {
      records.forEach(function (record) {
        var node = record.target;
        var at = wall.visible.indexOf(node);
        if (record.isIntersecting) {
          if (at === -1) wall.visible.push(node);
        } else if (at !== -1) {
          wall.visible.splice(at, 1);
          unmountCard(node);
        }
      });
      schedule();
    }, { root: null, rootMargin: '520px 0px', threshold: 0.01 });

    wall.cards.forEach(function (node) { wall.io.observe(node); });
  }

  function schedule() {
    if (wall.raf) return;
    wall.raf = window.requestAnimationFrame(flush);
  }

  function flush() {
    wall.raf = 0;
    var mid = window.innerHeight / 2;
    var ranked = wall.visible.slice().sort(function (a, b) {
      return distance(a, mid) - distance(b, mid);
    });
    var keep = ranked.slice(0, wall.max);

    keep.forEach(mountCard);
    wall.mounted.slice().forEach(function (node) {
      if (keep.indexOf(node) === -1) unmountCard(node);
    });
  }

  function distance(node, mid) {
    var r = node.getBoundingClientRect();
    return Math.abs(r.top + r.height / 2 - mid);
  }

  function mountCard(node) {
    var media = node.querySelector('.g-card__media');
    if (!media) return;
    if (wall.mounted.indexOf(node) === -1) wall.mounted.push(node);
    var frame = media.querySelector('iframe');
    if (!frame) {
      frame = buildFrame(node, media);
      media.appendChild(frame);
      if (FRAME) FRAME.attach(frame);
    }
    if (media && FRAME) FRAME.watch(media);
    if (frame.getAttribute('src') !== frame.getAttribute('data-src')) {
      frame.setAttribute('src', frame.getAttribute('data-src'));
    }
  }

  /* Swapping the src for a blank document kept the frame (and its browsing
     context) alive for every card on the wall. Removing the frame releases it;
     mountCard rebuilds an identical one from the media box descriptor. */
  function unmountCard(node) {
    var media = node.querySelector('.g-card__media');
    var at = wall.mounted.indexOf(node);
    if (at !== -1) wall.mounted.splice(at, 1);
    if (!media) return;
    var frame = media.querySelector('iframe');
    if (!frame) return;
    node.classList.remove('is-live');
    frame.removeAttribute('src');
    if (frame.parentNode) frame.parentNode.removeChild(frame);
  }

  function teardownWall() {
    if (wall.io) { wall.io.disconnect(); wall.io = null; }
    wall.cards.forEach(function (node) {
      unmountCard(node);
      var media = node.querySelector('.g-card__media');
      if (media && FRAME) FRAME.unwatch(media);
    });
    wall.cards = [];
    wall.visible = [];
    wall.mounted = [];
  }

  /* ------------------------------ pager --------------------------------- */

  function renderPager(page) {
    el.pager.innerHTML = '';
    if (page.pages <= 1) {
      el.pager.hidden = true;
      return;
    }
    el.pager.hidden = false;

    function button(label, targetPage, opts) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (opts && opts.label) b.setAttribute('aria-label', opts.label);
      if (opts && opts.current) b.setAttribute('aria-current', 'page');
      if (opts && opts.disabled) b.disabled = true;
      else {
        b.addEventListener('click', function () {
          state.page = targetPage;
          renderWall();
          syncHash();
          scrollToWall();
        });
      }
      el.pager.appendChild(b);
      return b;
    }

    button('←', page.page - 1, { label: L('上一页', 'Previous page'), disabled: page.page <= 1 });

    CORE.pageItems(page.pages, page.page, 1).forEach(function (item) {
      if (item.type === 'gap') {
        var gap = document.createElement('span');
        gap.className = 'gal-gap';
        gap.textContent = '…';
        el.pager.appendChild(gap);
      } else {
        button(String(item.n).padStart(2, '0'), item.n, { current: item.n === page.page });
      }
    });

    button('→', page.page + 1, { label: L('下一页', 'Next page'), disabled: page.page >= page.pages });
  }

  function scrollToWall() {
    var top = el.grid.getBoundingClientRect().top + window.pageYOffset - 120;
    window.scrollTo({ top: top, behavior: REDUCED && REDUCED.matches ? 'auto' : 'smooth' });
  }

  /* ------------------------------ viewer -------------------------------- */

  function openViewer(pos, opts) {
    var list = (opts && opts.list) || filtered;
    if (pos < 0 || pos >= list.length) return;
    viewer.list = list;
    viewer.open = true;
    viewer.lastFocus = document.activeElement;
    el.viewer.hidden = false;
    document.body.classList.add('gal-viewing');
    if (el.wrap && 'inert' in el.wrap) el.wrap.inert = true;

    showAt(pos, opts);

    if (opts && opts.silent) {
      el.viewer.classList.add('is-open');
    } else {
      window.requestAnimationFrame(function () {
        el.viewer.classList.add('is-open');
      });
    }
    if (!opts || !opts.silent) el.close.focus({ preventScroll: true });
  }

  function closeViewer() {
    if (!viewer.open) return;
    viewer.open = false;
    viewer.pos = -1;
    wFile = null;
    resetZoom();
    el.viewer.classList.remove('is-open');
    document.body.classList.remove('gal-viewing');
    if (el.wrap && 'inert' in el.wrap) el.wrap.inert = false;

    var delay = REDUCED && REDUCED.matches ? 0 : 240;
    window.clearTimeout(viewer.timer);
    viewer.timer = window.setTimeout(function () {
      if (viewer.open) return;
      el.viewer.hidden = true;
      el.preload.innerHTML = '';
      el.frame.setAttribute('src', DARK_BLANK);
      viewer.lab = false;
      viewer.list = filtered;
    }, delay);

    if (viewer.lastFocus && viewer.lastFocus.focus) {
      try { viewer.lastFocus.focus({ preventScroll: true }); } catch (e) { /* noop */ }
    }
    syncHash();
  }

  /* --------------------------- zoom / pan ------------------------------- */
  /* Click the artwork to inspect it at 1.62×; drag to pan; ESC steps back out. */

  function paintZoom() {
    if (!el.viewer) return;
    el.viewer.style.setProperty('--gv-zx', Math.round(zoom.x) + 'px');
    el.viewer.style.setProperty('--gv-zy', Math.round(zoom.y) + 'px');
  }

  function resetZoom() {
    zoom.on = false;
    zoom.x = 0;
    zoom.y = 0;
    zoom.dragging = false;
    zoom.moved = false;
    if (el.viewer) {
      el.viewer.classList.remove('is-zoomed', 'is-dragging');
      el.viewer.style.removeProperty('--gv-zx');
      el.viewer.style.removeProperty('--gv-zy');
    }
  }

  function toggleZoom() {
    if (!el.viewer) return;
    zoom.on = !zoom.on;
    zoom.x = 0;
    zoom.y = 0;
    el.viewer.classList.toggle('is-zoomed', zoom.on);
    paintZoom();
  }

  function showAt(pos, opts) {
    var entry = viewer.list[pos];
    if (!entry) return;
    viewer.pos = pos;
    viewer.lab = !!entry.lab;
    wFile = entry.lab ? null : entry.file;
    resetZoom();

    var profile = entry.lab
      ? {
          title: String(CORE.genreLabel(entry, manifesto) || entry.styleName || entry.style || 'PREVIEW').toUpperCase(),
          zh: CORE.genreZh(entry, manifesto) || entry.styleZh || '',
          desc: entry.note || '实验作品：素材系统视觉评审。',
          source: 'LAB PREVIEW / 实验作品 · 模拟天气'
        }
      : CORE.resolveProfile(entry, manifesto);
    var weather = entry.lab ? 'SIMULATED / 模拟数据 · 仅用于视觉评审' : CORE.weatherLine(entry);
    var label = CORE.genreLabel(entry, manifesto);
    var zh = CORE.genreZh(entry, manifesto);
    var code = CORE.genreCode(entry);
    var dateLine = CORE.formatDate(entry.date);
    if (CORE.weekdayZh(entry.date)) dateLine += ' · ' + CORE.weekdayZh(entry.date);
    if (entry.term) dateLine += ' · ' + entry.term;
    if (entry.festival) dateLine += ' · ' + entry.festival;

    el.kicker.textContent = (entry.idx ? '#' + entry.idx + ' · ' : '') + label +
      (entry.lab ? ' · LAB PREVIEW' : ' · SLOT ' + (entry.slot || 1) + '/' + (entry.dailyCount || 1));
    el.title.textContent = profile.title || label;
    el.zh.textContent = profile.zh || '';
    el.date.textContent = dateLine;
    el.weather.textContent = weather || '—';
    el.genre.textContent = [label, zh, code].filter(Boolean).join(' · ');
    el.module.textContent = entry.module || '—';
    el.index.textContent = (entry.idx ? '#' + entry.idx : '—') +
      (entry.slot ? ' · SLOT ' + entry.slot : '');
    el.desc.textContent = profile.desc || L('该作品暂无文字记录。', 'No written record for this work yet.');
    el.source.textContent = profile.source;

    var href = entry.lab ? srcOf(entry) : CORE.posterHref(entry);
    el.open.setAttribute('href', href);
    el.open.textContent = entry.lab
      ? 'RAW ARTIFACT / 原始文件 →'
      : 'DETAIL PAGE / 独立详情页 →';

    el.count.textContent = String(pos + 1).padStart(2, '0') + ' / ' + String(viewer.list.length).padStart(2, '0');
    el.footPos.textContent = dateLine.split(' · ')[0] +
      (entry.lab ? ' · LAB PREVIEW' : (state.page ? ' · PAGE ' + state.page : ''));
    el.scroll.scrollTop = 0;

    el.prev.disabled = pos <= 0;
    el.next.disabled = pos >= viewer.list.length - 1;

    el.frame.setAttribute('title', label + ' · ' + entry.date);
    if (el.frame.getAttribute('src') !== srcOf(entry)) {
      el.frame.setAttribute('src', srcOf(entry));
    }
    if (FRAME && el.frameBox) FRAME.watch(el.frameBox);

    preloadNeighbours(pos);
    if (!viewer.lab) syncHash();
  }

  function preloadNeighbours(pos) {
    el.preload.innerHTML = '';
    [pos - 1, pos + 1].forEach(function (i) {
      var entry = viewer.list[i];
      if (!entry) return;
      var f = document.createElement('iframe');
      f.setAttribute('src', srcOf(entry));
      f.setAttribute('aria-hidden', 'true');
      f.setAttribute('tabindex', '-1');
      f.setAttribute('scrolling', 'no');
      el.preload.appendChild(f);
    });
  }

  function step(delta) {
    var next = viewer.pos + delta;
    if (next < 0 || next >= viewer.list.length) return;
    if (!viewer.lab) {
      var targetPage = Math.floor(next / PAGE_SIZE) + 1;
      if (targetPage !== state.page) {
        state.page = targetPage;
        renderWall();
      }
    }
    showAt(next);
  }

  function onHashChange() {
    var hash = CORE.hashToState(location.hash);
    if (viewer.lab) {
      if (!hash.w) closeViewer();
      return;
    }
    if (!hash.w) {
      if (viewer.open) closeViewer();
      return;
    }
    var next = CORE.normalizeState(hash, entries);
    var changed = ['year', 'month', 'genre', 'range', 'q', 'page'].some(function (k) {
      return String(next[k]) !== String(state[k]);
    });
    if (changed) {
      state = next;
      renderChrome();
      renderWall();
    }
    var pos = indexOfFile(hash.w);
    if (pos !== -1 && (!viewer.open || filtered[viewer.pos] !== filtered[pos])) {
      openViewer(pos, { silent: viewer.open });
    }
  }

  /* ------------------------------ state --------------------------------- */

  function applyState(patch, opts) {
    var next = {};
    Object.keys(state).forEach(function (k) { next[k] = state[k]; });
    Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
    state = CORE.normalizeState(next, entries);
    renderChrome();
    renderWall();
    syncHash();
    if (opts && opts.focus) {
      var focusKey = opts.focus;
      var node = document.querySelector('[data-chip="' + focusKey.split(':')[0] +
        '"][data-value="' + focusKey.split(':').slice(1).join(':') + '"]');
      if (node) node.focus({ preventScroll: true });
    }
  }

  function syncHash() {
    var hashState = {
      year: state.year, month: state.month, genre: state.genre,
      range: state.range, q: state.q, page: state.page, w: wFile
    };
    var hash = CORE.stateToHash(hashState);
    var url = location.pathname + location.search + (hash ? '#' + hash : '');
    try {
      /* 保留 Swup 写入的 history.state（source/index），只同步 URL，避免破坏前进后退 */
      var current = history.state;
      var nextState = current && typeof current === 'object'
        ? Object.assign({}, current, { url: location.origin + url })
        : current;
      history.replaceState(nextState || null, '', url);
    } catch (e) { /* file:// */ }
  }

  /* ----------------------------- listeners ------------------------------ */

  function bindUi() {

  el.grid.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var cardNode = event.target.closest ? event.target.closest('.g-card') : null;
    if (!cardNode) return;
    event.preventDefault();
    var file = cardNode.getAttribute('data-file');
    var pos = indexOfFile(file);
    if (pos !== -1) openViewer(pos);
  });

  if (el.labToggle && el.labBody) {
    el.labToggle.addEventListener('click', function () {
      var open = el.labBody.hidden;
      el.labBody.hidden = !open;
      el.labToggle.setAttribute('aria-expanded', String(open));
      if (el.lab) el.lab.classList.toggle('is-open', open);
    });
  }

  if (el.labGrid) {
    el.labGrid.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      var cardNode = event.target.closest ? event.target.closest('.g-card') : null;
      if (!cardNode) return;
      event.preventDefault();
      var file = cardNode.getAttribute('data-file');
      for (var i = 0; i < labEntries.length; i++) {
        if (labEntries[i].file === file) { openViewer(i, { list: labEntries }); return; }
      }
    });
  }

  el.close.addEventListener('click', closeViewer);
  el.prev.addEventListener('click', function () { step(-1); });
  el.next.addEventListener('click', function () { step(1); });

  el.viewer.addEventListener('mousedown', function (event) {
    if (event.target === el.stage && !zoom.dragging) closeViewer();
  });

  /* the hit layer makes the whole artwork clickable and, while zoomed,
     draggable — the iframe itself stays pointer-events:none in that state */
  if (el.frameBox) {
    var hit = document.createElement('div');
    hit.className = 'gv-hit';
    hit.setAttribute('aria-hidden', 'true');
    el.frameBox.appendChild(hit);
    hit.addEventListener('click', function (event) {
      event.preventDefault();
      if (zoom.moved) { zoom.moved = false; return; }
      toggleZoom();
    });
  }

  el.stage.addEventListener('pointerdown', function (event) {
    if (!zoom.on || event.button !== 0) return;
    zoom.dragging = true;
    zoom.moved = false;
    zoom.lx = event.clientX;
    zoom.ly = event.clientY;
    el.viewer.classList.add('is-dragging');
  });

  el.stage.addEventListener('pointermove', function (event) {
    if (!zoom.dragging) return;
    var dx = event.clientX - zoom.lx;
    var dy = event.clientY - zoom.ly;
    zoom.lx = event.clientX;
    zoom.ly = event.clientY;
    zoom.x += dx;
    zoom.y += dy;
    if (Math.abs(dx) + Math.abs(dy) > 2) zoom.moved = true;
    paintZoom();
  });

  function endDrag() {
    zoom.dragging = false;
    el.viewer.classList.remove('is-dragging');
  }
  el.stage.addEventListener('pointerup', endDrag);
  el.stage.addEventListener('pointercancel', endDrag);
  el.stage.addEventListener('pointerleave', endDrag);

  on(document, 'keydown', function (event) {
    if (!viewer.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (zoom.on) resetZoom();
      else closeViewer();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'Tab') {
      trapFocus(event);
    }
  });

  function trapFocus(event) {
    var items = [el.close, el.prev, el.next, el.open].filter(function (node) {
      return node && !node.disabled && node.offsetParent !== null;
    });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* touch swipe on the stage */
  var touch = { x: 0, y: 0, active: false };
  el.stage.addEventListener('touchstart', function (event) {
    if (zoom.on) return;
    if (event.touches.length !== 1) return;
    if (event.target.closest && event.target.closest('button, a, input')) return;
    touch.active = true;
    touch.x = event.touches[0].clientX;
    touch.y = event.touches[0].clientY;
  }, { passive: true });

  el.stage.addEventListener('touchend', function (event) {
    if (!touch.active || zoom.on) return;
    touch.active = false;
    var t = event.changedTouches[0];
    if (!t) return;
    var dx = t.clientX - touch.x;
    var dy = t.clientY - touch.y;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    step(dx < 0 ? 1 : -1);
  }, { passive: true });

  /* mobile filter drawer */
  function setFilterOpen(open) {
    if (!el.index || !el.filterToggle) return;
    el.index.classList.toggle('is-open', open);
    el.filterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  if (el.filterToggle && el.index) {
    el.filterToggle.addEventListener('click', function () {
      setFilterOpen(!el.index.classList.contains('is-open'));
    });
    el.index.addEventListener('click', function (event) {
      var chipNode = event.target.closest ? event.target.closest('.gal-chip') : null;
      if (chipNode && window.innerWidth <= 860) setFilterOpen(false);
    });
  }

  /* search */
  el.q.addEventListener('input', function () {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () {
      applyState({ q: el.q.value, page: 1 });
    }, 200);
  });

  el.q.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      window.clearTimeout(searchTimer);
      applyState({ q: el.q.value, page: 1 });
    } else if (event.key === 'Escape') {
      el.q.value = '';
      applyState({ q: '', page: 1 });
    }
  });

  on(window, 'resize', function () {
    wall.max = window.innerWidth < 700 ? 4 : 6;
    schedule();
  }, { passive: true });

  on(window, 'orientationchange', schedule, { passive: true });
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  window.HJGalleryPage = {
    mount: mount,
    destroy: destroy,
    get active() { return mounted; }
  };

  function autoMount() {
    if (!document.getElementById('gal-grid')) return;
    mount();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoMount, { once: true });
  } else {
    autoMount();
  }
})();
