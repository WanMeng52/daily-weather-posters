/* ==========================================================================
   HJ-POSTER · GALLERY CORE (V4.2)
   --------------------------------------------------------------------------
   Pure, dependency-free gallery logic shared by the archive gallery page and
   the Node test suite. No DOM access, no network: everything here is derived
   from the real archive manifest.

   Exposed as:
     window.HJGallery      (browser)
     module.exports        (Node tests)
   ========================================================================== */

(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.HJGallery = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var PAGE_SIZE = 24;
  var RANGE_DAYS = { ALL: 0, '7': 7, '30': 30 };

  /* Every archived poster is composed on this fixed logical canvas (9:16) and
     sizes its internals with container-query units. Embedding must therefore
     keep the iframe at 560 × 995.56 and scale it with a transform — shrinking
     the iframe box itself reflows the artwork (the bug this replaces). */
  var CANVAS = { width: 560, height: 560 * 16 / 9, ratio: 9 / 16 };

  /** Largest contain-scale for a poster inside an availW × availH box. */
  function fitScale(availW, availH) {
    var w = Math.max(0, Number(availW) || 0);
    var h = Math.max(0, Number(availH) || 0);
    if (!w || !h) return 0;
    return Math.min(w / CANVAS.width, h / CANVAS.height);
  }

  /* ------------------------------- dates -------------------------------- */

  function parseDate(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  }

  function dateKey(value) {
    var p = parseDate(value);
    if (!p) return '';
    return String(p.y) + '-' + pad(p.m, 2) + '-' + pad(p.d, 2);
  }

  function pad(n, len) {
    var s = String(n);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function dayNumber(value) {
    var p = parseDate(value);
    if (!p) return NaN;
    return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86400000);
  }

  function formatDate(value) {
    var p = parseDate(value);
    if (!p) return String(value || '—');
    return p.y + '.' + pad(p.m, 2) + '.' + pad(p.d, 2);
  }

  var WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function weekdayZh(value) {
    var p = parseDate(value);
    if (!p) return '';
    return WEEKDAY_ZH[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] || '';
  }

  function latestDate(list) {
    var best = '';
    (list || []).forEach(function (e) {
      var k = dateKey(e && e.date);
      if (k && k > best) best = k;
    });
    return best;
  }

  /* ------------------------------ sorting ------------------------------- */

  function idxNumber(entry) {
    var n = parseInt(entry && entry.idx, 10);
    return isNaN(n) ? -1 : n;
  }

  function sortEntries(list) {
    return (list || []).slice().sort(function (a, b) {
      var ia = idxNumber(a);
      var ib = idxNumber(b);
      if (ia !== ib) return ib - ia;
      var da = dateKey(a && a.date);
      var db = dateKey(b && b.date);
      if (da !== db) return da < db ? 1 : -1;
      return String((b && b.file) || '').localeCompare(String((a && a.file) || ''));
    });
  }

  /* ------------------------------ indexing ------------------------------ */

  /* --------------------------- genre taxonomy ---------------------------- */

  /* One classification for every work, read from real archive data:
       · V5 works       → design.school / design.schoolZh (the generation school)
       · legacy works   → their own style slug, folded into the family it
                          belongs to (GLITCH + Glitch Art = one family)
     The original styleName of a V5 work stays as the inspiration note only. */

  var SCHOOL_ALIAS = {
    riso: 'risograph',
    risograph: 'risograph',
    'risograph-school': 'risograph',
    param: 'parametric',
    parametric: 'parametric',
    'parametric-weather': 'parametric',
    zen: 'oriental-min',
    'oriental-min': 'oriental-min',
    'oriental-minimal': 'oriental-min'
  };

  var STYLE_FAMILY = {
    glitch: 'glitch',
    'glitch-art': 'glitch',
    deconstruct: 'deconstructivism',
    'bauhaus-min': 'bauhaus',
    'memphis-max': 'memphis',
    'y2k-chrome': 'y2k',
    'vaporwave-vhs': 'vaporwave',
    'swiss-intl': 'swiss',
    'ru-construct': 'constructivism',
    minimalnature: 'minimalism'
  };

  /* Families whose display name is not carried by manifesto.json. */
  var FAMILY_FALLBACK = {
    glitch: { label: 'GLITCH', zh: '' },
    popdots: { label: 'POP DOTS', zh: '' },
    weather: { label: 'WEATHER', zh: '' },
    risograph: { label: 'RISOGRAPH', zh: '孔版印刷', code: 'RISO' },
    parametric: { label: 'PARAMETRIC', zh: '参数化生成艺术', code: 'PARAM' },
    'oriental-min': { label: 'ORIENTAL MINIMAL', zh: '东方极简', code: 'ZEN' }
  };

  /* The ten generation schools are the actual genre of a V5 work. Their display
     names live here so every page (home / gallery / detail / tarot) labels the
     same work the same way, even before manifesto.json has loaded. */
  var SCHOOL_META = {
    'swiss-intl': { label: 'SWISS INTERNATIONAL', zh: '瑞士国际主义' },
    bauhaus: { label: 'BAUHAUS', zh: '包豪斯' },
    constructivism: { label: 'CONSTRUCTIVISM', zh: '构成主义' },
    'op-art': { label: 'OP ART', zh: '欧普艺术' },
    risograph: { label: 'RISOGRAPH', zh: '孔版印刷', code: 'RISO' },
    'avant-collage': { label: 'AVANT-GARDE COLLAGE', zh: '先锋拼贴' },
    futurism: { label: 'FUTURISM', zh: '未来主义' },
    'arch-space': { label: 'ARCHITECTURAL SPACE', zh: '建筑空间' },
    'oriental-min': { label: 'ORIENTAL MINIMAL', zh: '东方极简', code: 'ZEN' },
    parametric: { label: 'PARAMETRIC', zh: '参数化生成艺术', code: 'PARAM' }
  };

  function normalizeSlug(value) {
    return String(value == null ? '' : value)
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function isV5(entry) {
    return !!(entry && entry.design && (entry.design.school || entry.design.generator));
  }

  function schoolKey(entry) {
    var raw = normalizeSlug(entry && entry.design && entry.design.school);
    return SCHOOL_ALIAS[raw] || raw || 'untitled';
  }

  function genreKey(entry) {
    if (isV5(entry)) return schoolKey(entry);
    var slug = normalizeSlug(entry && (entry.style || entry.styleName));
    return STYLE_FAMILY[slug] || slug || 'untitled';
  }

  function familyMeta(key, entry, manifesto) {
    var school = SCHOOL_META[key] || null;
    var fallback = FAMILY_FALLBACK[key] || null;
    var styles = (manifesto && manifesto.styles) || [];
    var modules = (manifesto && manifesto.modules) || [];
    var hit = findById(styles, key) || findById(modules, key);
    var schoolZh = (entry && entry.design && entry.design.schoolZh) || '';
    return {
      key: key,
      label: (school && school.label) || (fallback && fallback.label) || (hit && hit.name) || String(key || '').toUpperCase(),
      zh: schoolZh || (school && school.zh) || (fallback && fallback.zh) || (hit && hit.zh) || '',
      code: (school && school.code) || (fallback && fallback.code) || ''
    };
  }

  /** "GENRE · 中文 · CODE" — the one label every page should print for a work. */
  function genreLine(entry, manifesto) {
    var meta = familyMeta(genreKey(entry), entry, manifesto);
    return [meta.label, meta.zh, meta.code].filter(Boolean).join(' · ');
  }

  function genreLabel(entry, manifesto) {
    return familyMeta(genreKey(entry), entry, manifesto).label;
  }

  function genreZh(entry, manifesto) {
    var meta = familyMeta(genreKey(entry), entry, manifesto);
    return meta.zh || String((entry && entry.styleZh) || '');
  }

  /** Short school code (RISO / PARAM / ZEN); empty for legacy styles. */
  function genreCode(entry) {
    return familyMeta(genreKey(entry), entry, null).code;
  }

  function years(list) {
    var seen = Object.create(null);
    (list || []).forEach(function (e) {
      var p = parseDate(e && e.date);
      if (!p) return;
      var k = String(p.y);
      if (!seen[k]) seen[k] = { key: k, year: k, count: 0 };
      seen[k].count += 1;
    });
    return Object.keys(seen).sort().reverse().map(function (k) { return seen[k]; });
  }

  function months(list, year) {
    var seen = Object.create(null);
    (list || []).forEach(function (e) {
      var p = parseDate(e && e.date);
      if (!p) return;
      if (year && year !== 'ALL' && String(p.y) !== String(year)) return;
      var key = String(p.y) + '-' + pad(p.m, 2);
      if (!seen[key]) seen[key] = { key: key, year: p.y, month: p.m, count: 0 };
      seen[key].count += 1;
    });
    return Object.keys(seen).sort().reverse().map(function (key) {
      var item = seen[key];
      item.label = MONTH_EN[item.month - 1] + ' ' + item.year;
      return item;
    });
  }

  var MONTH_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
    'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  function genres(list, manifesto) {
    var seen = Object.create(null);
    (list || []).forEach(function (e) {
      var key = genreKey(e);
      if (!seen[key]) {
        var meta = familyMeta(key, e, manifesto);
        seen[key] = {
          key: key,
          label: meta.label,
          zh: meta.zh,
          code: meta.code,
          count: 0
        };
      }
      seen[key].count += 1;
    });
    return Object.keys(seen).sort(function (a, b) {
      if (seen[a].count !== seen[b].count) return seen[b].count - seen[a].count;
      return seen[a].label.localeCompare(seen[b].label);
    }).map(function (k) { return seen[k]; });
  }

  /* ------------------------------ filtering ----------------------------- */

  function emptyState() {
    return { year: 'ALL', month: 'ALL', genre: 'ALL', range: 'ALL', q: '', page: 1 };
  }

  function normalizeState(state, base) {
    var out = emptyState();
    var src = state || {};
    Object.keys(out).forEach(function (k) {
      if (src[k] === undefined || src[k] === null || src[k] === '') return;
      out[k] = src[k];
    });
    out.year = String(out.year);
    out.month = String(out.month);
    out.genre = String(out.genre);
    if (out.genre !== 'ALL') out.genre = out.genre.toLowerCase();
    out.range = Object.prototype.hasOwnProperty.call(RANGE_DAYS, String(out.range))
      ? String(out.range) : 'ALL';
    out.q = String(out.q || '').trim();
    out.page = Math.max(1, parseInt(out.page, 10) || 1);
    if (base) {
      var yearList = years(base).map(function (y) { return y.key; });
      if (out.year !== 'ALL' && yearList.indexOf(out.year) === -1) out.year = 'ALL';
      var monthList = months(base, out.year).map(function (m) { return m.key; });
      if (out.month !== 'ALL' && monthList.indexOf(out.month) === -1) out.month = 'ALL';
      var genreList = genres(base).map(function (g) { return g.key; });
      if (out.genre !== 'ALL' && genreList.indexOf(out.genre) === -1) out.genre = 'ALL';
    }
    return out;
  }

  function matchesQuery(entry, needle) {
    if (!needle) return true;
    var design = (entry && entry.design) || {};
    var hay = [
      entry && entry.styleName, entry && entry.styleZh, entry && entry.style,
      entry && entry.date, entry && entry.module, entry && entry.idx,
      entry && entry.festival, entry && entry.term,
      entry && entry.cond,
      entry && entry.weather && entry.weather.cond,
      design.school, design.schoolZh, design.composition, design.artKind,
      design.palette,
      genreLabel(entry)
    ].join(' ').toLowerCase();
    return hay.indexOf(needle) !== -1;
  }

  function filterEntries(list, state, opts) {
    var s = normalizeState(state);
    var all = list || [];
    var anchor = (opts && opts.anchor) || latestDate(all);
    var anchorDay = dayNumber(anchor);
    var days = RANGE_DAYS[s.range] || 0;
    var fromDay = days ? anchorDay - (days - 1) : -Infinity;
    var needle = s.q.toLowerCase();

    return all.filter(function (e) {
      var key = dateKey(e && e.date);
      if (!key) return false;
      var p = parseDate(key);

      if (s.year !== 'ALL' && String(p.y) !== s.year) return false;
      if (s.month !== 'ALL' && key.slice(0, 7) !== s.month) return false;
      if (s.genre !== 'ALL' && genreKey(e) !== s.genre) return false;
      if (fromDay !== -Infinity) {
        var d = dayNumber(key);
        if (!(d >= fromDay && d <= anchorDay)) return false;
      }
      return matchesQuery(e, needle);
    });
  }

  /* ----------------------------- pagination ----------------------------- */

  function paginate(list, page, size) {
    var items = list || [];
    var per = Math.max(1, parseInt(size, 10) || PAGE_SIZE);
    var total = items.length;
    var pages = Math.max(1, Math.ceil(total / per));
    var current = Math.min(Math.max(1, parseInt(page, 10) || 1), pages);
    var start = (current - 1) * per;
    var slice = items.slice(start, start + per);
    return {
      page: current,
      pages: pages,
      pageSize: per,
      total: total,
      start: total ? start + 1 : 0,
      end: start + slice.length,
      items: slice
    };
  }

  /* Page buttons: 1 … 4 5 [6] 7 8 … 12 */
  function pageItems(pages, current, span) {
    var total = Math.max(1, pages || 1);
    var cur = Math.min(Math.max(1, current || 1), total);
    var wing = span == null ? 1 : Math.max(0, span);
    var out = [];
    var last = 0;
    for (var n = 1; n <= total; n++) {
      var near = Math.abs(n - cur) <= wing;
      var edge = n === 1 || n === total || n === cur;
      if (!near && !edge) continue;
      if (last && n - last > 1) out.push({ type: 'gap' });
      out.push({ type: 'page', n: n });
      last = n;
    }
    return out;
  }

  /* --------------------------- poster metadata -------------------------- */

  function posterHref(entry) {
    var catMap = { WEATHER: 'typo', SPATIAL: 'spatial', UI: 'ipui', IP: 'ipui', 'IP & UI': 'ipui' };
    var cat = catMap[String((entry && entry.module) || '').toUpperCase()] || 'typo';
    var label = genreLabel(entry);
    var zh = genreZh(entry);
    return 'detail.html?p=' + encodeURIComponent('archive/' + (entry && entry.file)) +
      '&cat=' + cat +
      '&style=' + encodeURIComponent(zh ? label + ' · ' + zh : label) +
      '&date=' + encodeURIComponent((entry && entry.date) || '') +
      '&module=' + encodeURIComponent((entry && entry.module) || '');
  }

  function posterSrc(entry) {
    return entry && entry.file ? 'archive/' + entry.file : '';
  }

  function num(value, digits) {
    var n = Number(value);
    if (!isFinite(n)) return '';
    return digits ? n.toFixed(digits).replace(/\.0+$/, '') : String(Math.round(n));
  }

  function weatherLine(entry) {
    if (!entry) return '';
    var w = entry.weather || {};
    var cond = w.cond || entry.cond || '';
    var temp = Number(w.temp != null ? w.temp : entry.temp);
    var parts = [];
    if (cond) parts.push(cond);
    if (isFinite(temp)) parts.push(num(temp, 1) + '°C');
    if (isFinite(Number(w.hum))) parts.push('湿度 ' + num(w.hum) + '%');
    if (isFinite(Number(w.wind))) parts.push('风 ' + num(w.wind) + ' km/h');
    if (isFinite(Number(w.feels))) parts.push('体感 ' + num(w.feels, 1) + '°');
    var hi = w.max != null ? w.max : entry.max;
    var lo = w.min != null ? w.min : entry.min;
    if (isFinite(Number(hi)) && isFinite(Number(lo))) {
      parts.push(num(hi, 1) + '° / ' + num(lo, 1) + '°');
    }
    return parts.join(' · ');
  }

  /* Module ids that double as a style slug in the archive */
  var STYLE_MODULE = { spatial: 'spatial', magazine: 'magazine', datatech: 'datatech', dataviz: 'datatech', ui: 'ui' };

  function findById(list, id) {
    var key = String(id || '').toLowerCase();
    for (var i = 0; i < (list || []).length; i++) {
      if (String(list[i] && list[i].id).toLowerCase() === key) return list[i];
    }
    return null;
  }

  /**
   * Resolve a real description for one work.
   * Order: V5 design params → style profile (manifesto) → module profile →
   * structural facts. Nothing here invents content: every branch reads
   * manifest / manifesto data.
   */
  /**
   * Find the manifesto style whose taxonomy family matches this entry, so a
   * legacy slug (glitch / glitch-art) still reaches the real style profile.
   */
  function styleByFamily(styles, entry) {
    var key = genreKey(entry);
    for (var i = 0; i < styles.length; i++) {
      if (genreKey({ style: styles[i].id }) === key) return styles[i];
    }
    return null;
  }

  function resolveProfile(entry, manifesto) {
    var styles = (manifesto && manifesto.styles) || [];
    var modules = (manifesto && manifesto.modules) || [];

    /* V5.0.x works describe themselves through the generation parameters. */
    if (isV5(entry)) {
      var design = entry.design || {};
      var code = genreCode(entry);
      var facts = [];
      if (design.composition) facts.push('构图 ' + design.composition);
      if (design.artKind) facts.push('图形 ' + design.artKind);
      if (design.palette) facts.push('色板 ' + design.palette);
      if (design.variant != null) facts.push('变体 V' + design.variant);
      if (design.layout) facts.push('版式 ' + design.layout);
      var score = design.score || {};
      if (isFinite(Number(score.total))) {
        facts.push('静态结构评分 ' + Number(score.total).toFixed(1) + ' / 100');
      }
      return {
        title: genreLabel(entry, manifesto),
        zh: [genreZh(entry, manifesto), entry.styleZh ? '灵感 ' + entry.styleZh : '']
          .filter(Boolean).join(' · '),
        desc: facts.join(' · '),
        era: '',
        source: 'V5 DESIGN SYSTEM / 生成参数' +
          (design.generator ? ' · ENGINE ' + design.generator : '') +
          (code ? ' · ' + code : '')
      };
    }

    var slug = normalizeSlug((entry && (entry.style || entry.styleName)) || '');
    var hit = findById(styles, slug) ||
      findById(styles, STYLE_FAMILY[slug]) ||
      findById(styles, genreKey(entry)) ||
      styleByFamily(styles, entry);
    if (hit) {
      return {
        title: hit.name || genreLabel(entry),
        zh: hit.zh || (entry && entry.styleZh) || '',
        desc: hit.desc || '',
        era: hit.era || '',
        source: 'STYLE PROFILE / 风格档案'
      };
    }

    var moduleId = STYLE_MODULE[slug] || String((entry && entry.module) || '').toLowerCase();
    var mod = findById(modules, moduleId);
    if (mod) {
      return {
        title: (entry && entry.styleName) || mod.name || '',
        zh: (entry && entry.styleZh) || mod.zh || '',
        desc: mod.desc || '',
        era: '',
        source: 'MODULE PROFILE / 模块档案'
      };
    }

    var legacyFacts = [];
    if (entry && entry.layout) legacyFacts.push('版式 ' + entry.layout);
    if (entry && entry.motif) legacyFacts.push('母题 ' + entry.motif);
    if (entry && entry.palette) legacyFacts.push('调色 ' + entry.palette);
    return {
      title: genreLabel(entry, manifesto),
      zh: (entry && entry.styleZh) || '',
      desc: legacyFacts.join(' · ') || '',
      era: '',
      source: 'STRUCTURE / 结构记录'
    };
  }

  /* ------------------------------- hash --------------------------------- */

  var HASH_KEYS = ['y', 'm', 'g', 'r', 'q', 'p', 'w'];
  var HASH_MAP = { y: 'year', m: 'month', g: 'genre', r: 'range', q: 'q', p: 'page', w: 'w' };

  function stateToHash(state) {
    var s = state || {};
    var params = [];
    var values = { y: s.year, m: s.month, g: s.genre, r: s.range, q: s.q, p: s.page, w: s.w };
    HASH_KEYS.forEach(function (k) {
      var v = values[k];
      if (v === undefined || v === null || v === '') return;
      if (k === 'p' && Number(v) <= 1) return;
      var def = { y: 'ALL', m: 'ALL', g: 'ALL', r: 'ALL' }[k];
      if (def !== undefined && String(v) === def) return;
      params.push(k + '=' + encodeURIComponent(String(v)));
    });
    return params.join('&');
  }

  function hashToState(hash) {
    var raw = String(hash || '').replace(/^#/, '');
    var out = {};
    if (!raw) return out;
    raw.split('&').forEach(function (pair) {
      if (!pair) return;
      var i = pair.indexOf('=');
      var k = i === -1 ? pair : pair.slice(0, i);
      var v = i === -1 ? '' : pair.slice(i + 1);
      if (!Object.prototype.hasOwnProperty.call(HASH_MAP, k)) return;
      try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { /* keep raw */ }
      out[HASH_MAP[k]] = v;
    });
    return out;
  }

  /* ------------------------------ summary ------------------------------- */

  function summary(list) {
    var all = list || [];
    var days = Object.create(null);
    all.forEach(function (e) {
      var k = dateKey(e && e.date);
      if (k) days[k] = 1;
    });
    var keys = Object.keys(days).sort();
    return {
      works: all.length,
      days: keys.length,
      first: keys[0] || '',
      last: keys[keys.length - 1] || ''
    };
  }

  return {
    PAGE_SIZE: PAGE_SIZE,
    CANVAS: CANVAS,
    fitScale: fitScale,
    parseDate: parseDate,
    dateKey: dateKey,
    dayNumber: dayNumber,
    formatDate: formatDate,
    weekdayZh: weekdayZh,
    latestDate: latestDate,
    sortEntries: sortEntries,
    isV5: isV5,
    genreKey: genreKey,
    genreLabel: genreLabel,
    genreZh: genreZh,
    genreLine: genreLine,
    genreCode: genreCode,
    years: years,
    months: months,
    genres: genres,
    emptyState: emptyState,
    normalizeState: normalizeState,
    filterEntries: filterEntries,
    paginate: paginate,
    pageItems: pageItems,
    posterHref: posterHref,
    posterSrc: posterSrc,
    weatherLine: weatherLine,
    resolveProfile: resolveProfile,
    stateToHash: stateToHash,
    hashToState: hashToState,
    summary: summary
  };
});
