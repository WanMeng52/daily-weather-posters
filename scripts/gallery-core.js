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

  function genreKey(entry) {
    return String((entry && (entry.style || entry.styleName)) || 'untitled').toLowerCase();
  }

  function genreLabel(entry) {
    return String((entry && (entry.styleName || entry.style)) || 'UNTITLED');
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

  function genres(list) {
    var seen = Object.create(null);
    (list || []).forEach(function (e) {
      var key = genreKey(e);
      if (!seen[key]) {
        seen[key] = {
          key: key,
          label: genreLabel(e),
          zh: String((e && e.styleZh) || ''),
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
    var hay = [
      entry && entry.styleName, entry && entry.styleZh, entry && entry.style,
      entry && entry.date, entry && entry.module, entry && entry.idx,
      entry && entry.festival, entry && entry.term,
      entry && entry.cond,
      entry && entry.weather && entry.weather.cond,
      entry && entry.design && entry.design.schoolZh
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
    var styleName = (entry && (entry.styleName || entry.style)) || '';
    return 'detail.html?p=' + encodeURIComponent('archive/' + (entry && entry.file)) +
      '&cat=' + cat +
      '&style=' + encodeURIComponent(styleName + (entry && entry.styleZh ? ' · ' + entry.styleZh : '')) +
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

  var STYLE_ALIAS = {
    glitch: 'glitch-art',
    deconstruct: 'deconstructivism',
    'decon': 'deconstructivism',
    minimalnature: 'minimalism',
    'bauhaus-min': 'bauhaus',
    'swiss-intl': 'swiss',
    'vaporwave-vhs': 'vaporwave',
    'y2k-chrome': 'y2k',
    'memphis-max': 'memphis',
    'acid-pop': 'maximalism',
    'ru-construct': 'constructivism',
    'neo-chinese': 'minimalism',
    isometric: 'isometric'
  };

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
   * Order: style profile (manifesto) → module profile → structural facts.
   * Nothing here invents content: every branch reads manifest / manifesto data.
   */
  function resolveProfile(entry, manifesto) {
    var styles = (manifesto && manifesto.styles) || [];
    var modules = (manifesto && manifesto.modules) || [];
    var slug = String((entry && entry.style) || '').toLowerCase();

    var hit = findById(styles, slug);
    if (!hit && STYLE_ALIAS[slug]) hit = findById(styles, STYLE_ALIAS[slug]);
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

    var design = (entry && entry.design) || {};
    var facts = [];
    if (design.schoolZh) facts.push('流派 ' + design.schoolZh);
    if (entry && entry.composition) facts.push('构图 ' + entry.composition);
    if (entry && entry.layout) facts.push('版式 ' + entry.layout);
    if (entry && entry.motif) facts.push('母题 ' + entry.motif);
    if (entry && entry.palette) facts.push('调色 ' + entry.palette);
    return {
      title: genreLabel(entry),
      zh: (entry && entry.styleZh) || '',
      desc: facts.join(' · ') || '',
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
    parseDate: parseDate,
    dateKey: dateKey,
    dayNumber: dayNumber,
    formatDate: formatDate,
    weekdayZh: weekdayZh,
    latestDate: latestDate,
    sortEntries: sortEntries,
    genreKey: genreKey,
    genreLabel: genreLabel,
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
