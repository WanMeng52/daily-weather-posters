/* ==========================================================================
   HJ-POSTER · tarot.js —— DAILY CYBER TAROT / 三重奏赛博塔罗 (V4.3)
   --------------------------------------------------------------------------
   1) Data: the three newest entries of manifest.json, rendered through a
      same-origin iframe at the poster's fixed 560px canvas, then scaled to the
      card. The poster keeps its original 9:16 composition, no crop.
   2) Cards: LOVE / CAREER / WEALTH, one reveal per card per local day.
   3) State: explicit back → flipping → front machine per card. A flip locks
      the card until the animation settles, so rapid clicks cannot duplicate
      a reveal, overwrite the day key or desynchronise the poster mapping.
   4) Physics: pointer position drives tilt, specular highlight and holo turn;
      damped interpolation returns every card to rest. One RAF loop, only
      while there is motion, and paused offscreen / in background tabs.
   5) Degrades to a plain CSS flip for reduced motion, touch and low-end
      devices. Missing posters produce an explicit empty state — never fake
      today's work.
   ========================================================================== */
(function () {
  'use strict';

  /* 双语：可访问性文本跟随 HJ_I18N / localStorage 语言，不改变卡面自身内容 */
  function TL(zh, en) {
    var l = '';
    try { l = (window.HJ_I18N && window.HJ_I18N.lang) || localStorage.getItem('hj-lang') || ''; } catch (e) {}
    return l === 'en' ? en : zh;
  }

  var stage = document.getElementById('tarot-stage');
  var statusEl = document.getElementById('tarot-status');
  var freshEl = document.getElementById('tarot-fresh');
  var section = document.getElementById('tarot-sec');
  var core = window.HJTarot;
  if (!stage || !section || !core) return;

  var today = core.dateKey();
  var cards = [];
  var physics = [];
  var currentPosters = [];
  var settled = false;
  var fallbackTimer = 0;
  var midnightTimer = 0;
  var rafId = 0;
  var live = true;
  var visible = !document.hidden;
  var shellHidden = false;
  var artObserver = null;

  var motionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  var reduced = !!(motionQuery && motionQuery.matches);
  var lite = core.isLiteDevice({
    reduced: reduced,
    deviceMemory: navigator.deviceMemory,
    hardwareConcurrency: navigator.hardwareConcurrency
  });

  if (lite) section.classList.add('tarot-lite');

  /* ------------------------------- helpers ------------------------------ */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function read(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function write(key, value) {
    try {
      if (window.localStorage) window.localStorage.setItem(key, value);
    } catch (e) { /* private mode: DOM state still covers this session */ }
  }

  function setStatus(text, state) {
    if (!statusEl) return;
    statusEl.textContent = text ? '[ ' + text + ' ]' : '';
    if (state) statusEl.setAttribute('data-state', state);
    else statusEl.removeAttribute('data-state');
  }

  function setFresh(issue) {
    if (!freshEl) return;
    var text = issue && issue.text ? issue.text : '';
    freshEl.textContent = text ? '[ ' + text + ' ]' : '';
    if (issue && issue.state) freshEl.setAttribute('data-state', issue.state);
    else freshEl.removeAttribute('data-state');
  }

  /* 动态状态文案本文件负责双语；index.html 不再给 #tarot-fresh / #tarot-status 挂
     data-i18n，否则 HJ_I18N.apply(document) 会在语言切换或退出粒子封面时把它们
     重置回“正在读取今日牌面 / 正在读取今日海报…”。 */
  function statusCopy(revealed) {
    var total = core.CARD_COUNT;
    if (TL('zh', 'en') !== 'en') return core.statusText(revealed, total);
    if (revealed >= total) return 'ALL DATA REVEALED / Today\'s data fully decoded';
    if (!revealed) return 'AWAITING DRAW · LOVE / CAREER / WEALTH — one draw each';
    return 'DATA ' + String(revealed).padStart(2, '0') + ' / ' + String(total).padStart(2, '0')
      + ' REVEALED · continue flipping the remaining cards';
  }

  function freshnessCopy(posters) {
    var issue = core.freshness(posters, today);
    if (TL('zh', 'en') !== 'en') return issue;
    var md = issue.latest ? String(issue.latest).slice(5).replace('-', '.') : '';
    var text = issue.text;
    if (issue.state === 'today') text = 'ISSUE ' + md + ' · Today\'s works synced';
    else if (issue.state === 'stale') text = 'LATEST ISSUE ' + md + ' · Today\'s posters are not out yet — showing the latest issue';
    else if (issue.state === 'empty') text = 'NO POSTER DATA · Today\'s works are missing; the reading remains available';
    return { state: issue.state, latest: issue.latest, text: text };
  }

  function updateStatus() {
    var states = cards.map(function (card) {
      return card.getAttribute('data-state') || 'back';
    });
    var revealed = core.revealCount(states);
    setStatus(statusCopy(revealed), revealed >= core.CARD_COUNT ? 'done' : (revealed ? 'partial' : ''));
  }

  /* ---------------------------- parametric art -------------------------- */

  /**
   * Original geometric sigils — one per reading, never a shared stock glyph.
   * LOVE: two interlocking orbits around a vertical axis.
   * CAREER: a stepped monolith / ziggurat cross-section.
   * WEALTH: nested diamonds with four fixed nodes.
   * Drawn in the same silver hairline language as the astrolabe.
   */
  function sigilSvg(index, scale, opacity, width) {
    var g = 'tarot-silver-' + index;
    var out = ['<g transform="translate(150 350) scale(' + scale + ')" opacity="' + opacity +
      '" fill="none" stroke="url(#' + g + ')" stroke-width="' + width +
      '" stroke-linecap="round" stroke-linejoin="round">'];

    if (index === 0) {
      out.push('<circle cx="-8" cy="0" r="13" opacity=".7"/>');
      out.push('<circle cx="8" cy="0" r="13" opacity=".7"/>');
      out.push('<path d="M 0 -20 V 20" opacity=".34"/>');
      out.push('<path d="M 0 -4.5 L 4.5 0 L 0 4.5 L -4.5 0 Z" fill="url(#' + g + ')" stroke="none" opacity=".9"/>');
      out.push('<circle cx="0" cy="-20" r="1.4" fill="url(#' + g + ')" stroke="none"/>');
      out.push('<circle cx="0" cy="20" r="1.4" fill="url(#' + g + ')" stroke="none"/>');
    } else if (index === 1) {
      out.push('<circle r="23" opacity=".26" stroke-dasharray="1 4"/>');
      out.push('<path d="M 0 -18 L 11 -12 L 11 -3 L 18 1 L 18 9 L 11 9 L 11 17 L 0 21 L -11 17 L -11 9 L -18 9 L -18 1 L -11 -3 L -11 -12 Z" opacity=".72"/>');
      out.push('<path d="M 0 -18 V 21 M -11 9 H 11" opacity=".32"/>');
      out.push('<path d="M -6 -9 L 0 -13 L 6 -9" opacity=".55"/>');
      out.push('<circle cx="0" cy="0" r="1.7" fill="url(#' + g + ')" stroke="none" opacity=".9"/>');
    } else {
      out.push('<path d="M 0 -20 L 20 0 L 0 20 L -20 0 Z" opacity=".7"/>');
      out.push('<path d="M 0 -11 L 11 0 L 0 11 L -11 0 Z" opacity=".46"/>');
      out.push('<path d="M 0 -20 V 20 M -20 0 H 20" opacity=".16"/>');
      out.push('<circle cx="0" cy="-20" r="2" fill="url(#' + g + ')" stroke="none" opacity=".9"/>');
      out.push('<circle cx="20" cy="0" r="2" fill="url(#' + g + ')" stroke="none" opacity=".9"/>');
      out.push('<circle cx="0" cy="20" r="2" fill="url(#' + g + ')" stroke="none" opacity=".9"/>');
      out.push('<circle cx="-20" cy="0" r="2" fill="url(#' + g + ')" stroke="none" opacity=".9"/>');
    }

    out.push('</g>');
    return out.join('');
  }

  /**
   * Silver engraved astrolabe, generated from per-card parameters: ring radii,
   * tick density, spoke count and ruler cadence differ, while the shared
   * geometry (vertical axis, concentric rings, calibration edges) stays the
   * same design language.
   */
  function geometrySvg(index) {
    var cx = 150;
    var cy = 350;
    var rings = [104, 83, 61, 39];
    var out = [];

    out.push('<svg class="tarot-geo-svg" viewBox="0 0 300 700" aria-hidden="true" focusable="false">');
    out.push('<defs><linearGradient id="tarot-silver-' + index + '" x1="0" y1="0" x2="0.32" y2="1">' +
      '<stop offset="0" stop-color="#FBFCFE"/>' +
      '<stop offset=".36" stop-color="#C9D0D9"/>' +
      '<stop offset=".54" stop-color="#7C838D"/>' +
      '<stop offset=".72" stop-color="#EDF1F6"/>' +
      '<stop offset="1" stop-color="#8B929C"/>' +
      '</linearGradient></defs>');
    out.push('<g fill="none" stroke="url(#tarot-silver-' + index + ')" stroke-width="0.8" stroke-linecap="round">');

    /* central axes */
    out.push('<path d="M 150 48 V 652" opacity=".16" stroke-dasharray="1 7"/>');
    out.push('<path d="M 32 350 H 268" opacity=".12" stroke-dasharray="1 9"/>');

    /* concentric rings */
    for (var r = 0; r < rings.length; r += 1) {
      var radius = rings[r] - (r === 0 ? 0 : index * 2);
      var opacity = r === 0 ? '.55' : (r === 1 ? '.3' : (r === 2 ? '.4' : '.62'));
      var dash = r === 1 ? ' stroke-dasharray="1 5"' : (r === 3 ? ' stroke-dasharray="2 4"' : '');
      out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + radius.toFixed(2) + '" opacity="' + opacity + '"' + dash + '/>');
    }

    /* micro-guilloché: hair-fine dashed rings read as lathe engraving, not UI */
    var micro = [
      [89.6, '.20', '0.55 2.1'],
      [87.7, '.13', '1.1 2.6'],
      [66.4, '.17', '0.5 1.8'],
      [64.5, '.11', '1.4 3.2']
    ];
    for (var m = 0; m < micro.length; m += 1) {
      out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + micro[m][0] +
        '" stroke-width="0.45" stroke-dasharray="' + micro[m][2] +
        '" opacity="' + micro[m][1] + '"/>');
    }

    /* outer tick ring: thinner ticks every 5°, longer every 30° */
    var ticks = 72;
    for (var i = 0; i < ticks; i += 1) {
      var angle = (i * (360 / ticks) + index * 1.5) * Math.PI / 180;
      var major = i % 6 === 0;
      var inner = major ? 91 : 97;
      var x1 = cx + Math.cos(angle) * rings[0];
      var y1 = cy + Math.sin(angle) * rings[0];
      var x2 = cx + Math.cos(angle) * inner;
      var y2 = cy + Math.sin(angle) * inner;
      out.push('<path d="M ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
        ' L ' + x2.toFixed(2) + ' ' + y2.toFixed(2) + '" opacity="' + (major ? '.5' : '.21') + '"/>');
    }

    /* radial spokes */
    var spokes = 3 + index;
    for (var s = 0; s < spokes; s += 1) {
      var a = (-90 + s * (360 / spokes) + index * 7) * Math.PI / 180;
      out.push('<path d="M ' + (cx + Math.cos(a) * rings[3]).toFixed(2) + ' ' + (cy + Math.sin(a) * rings[3]).toFixed(2) +
        ' L ' + (cx + Math.cos(a) * rings[0]).toFixed(2) + ' ' + (cy + Math.sin(a) * rings[0]).toFixed(2) + '" opacity=".17"/>');
    }

    /* core: a ghost sigil for depth, then the engraved reading glyph */
    out.push(sigilSvg(index, 2.45, .075, .55));
    out.push('<circle cx="' + cx + '" cy="' + cy + '" r="27" opacity=".2"/>');
    out.push(sigilSvg(index, 1, .86, .9));

    /* four diamond markers on the diagonal */
    var diag = Math.PI / 4;
    for (var d = 0; d < 4; d += 1) {
      var da = diag + d * Math.PI / 2;
      var mx = cx + Math.cos(da) * rings[1];
      var my = cy + Math.sin(da) * rings[1];
      out.push('<path d="M ' + mx.toFixed(2) + ' ' + (my - 3).toFixed(2) +
        ' L ' + (mx + 3).toFixed(2) + ' ' + my.toFixed(2) +
        ' L ' + mx.toFixed(2) + ' ' + (my + 3).toFixed(2) +
        ' L ' + (mx - 3).toFixed(2) + ' ' + my.toFixed(2) + ' Z" opacity=".6"/>');
    }

    /* side rulers */
    var step = 24 + index * 2;
    out.push('<path d="M 20 86 V 614" opacity=".24"/>');
    out.push('<path d="M 280 86 V 614" opacity=".24"/>');
    var tickIndex = 0;
    for (var y = 98; y <= 602; y += step) {
      var long = tickIndex % 3 === 0;
      out.push('<path d="M 20 ' + y + ' H ' + (long ? 31 : 26) + '" opacity="' + (long ? '.42' : '.2') + '"/>');
      out.push('<path d="M 280 ' + y + ' H ' + (long ? 269 : 274) + '" opacity="' + (long ? '.42' : '.2') + '"/>');
      tickIndex += 1;
    }

    /* top / bottom calibration rules */
    out.push('<path d="M 46 38 H 254" opacity=".2"/>');
    out.push('<path d="M 46 662 H 254" opacity=".2"/>');
    for (var x = 60; x <= 240; x += 30) {
      out.push('<path d="M ' + x + ' 34 V 42" opacity=".26"/>');
      out.push('<path d="M ' + x + ' 658 V 666" opacity=".26"/>');
    }

    out.push('</g></svg>');
    return out.join('');
  }

  /* ------------------------------- render ------------------------------- */

  function buildCard(def, index, poster) {
    var card = document.createElement('div');
    card.className = 'tarot-card';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-pressed', 'false');
    card.setAttribute('aria-label', def.zh + ' / ' + def.en + TL(' 赛博塔罗，点击翻开', ' cyber tarot, activate to flip'));
    card.setAttribute('data-id', def.id);
    card.setAttribute('data-state', 'back');
    card.__def = def;
    card.__poster = poster || null;

    var genre = poster && window.HJGallery ? window.HJGallery.genreLabel(poster) : '';
    var styleName = genre || (poster ? (poster.styleName || poster.style || 'UNKNOWN') : '');
    var styleText = styleName ? String(styleName).toUpperCase() : 'NO SIGNAL';
    var label = '[ ' + def.en + ' / ' + def.zh + ' ]';
    var copyText = core.pickCopy(def.copies, today, def.id);
    var metaDate = poster && poster.date ? String(poster.date).replace(/-/g, '.') : 'NO DATE';
    var wx = core.weatherLine(poster);

    card.innerHTML =
      '<span class="tarot-tilt">' +
        '<span class="tarot-float">' +
          '<span class="tarot-inner">' +
            '<span class="tarot-face tarot-back" aria-hidden="false">' +
              '<span class="tarot-back-frame"></span>' +
              '<span class="tarot-geo">' + geometrySvg(index) + '</span>' +
              '<span class="tarot-holo"></span>' +
              '<span class="tarot-glare"></span>' +
              '<span class="tarot-back-row tarot-back-top"><b>HJ—TAROT</b><i>NO. ' + core.pad2(index + 1) + '</i></span>' +
              '<span class="tarot-back-row tarot-back-bot"><b>' + esc(label) + '</b><i>LATENT / ' + core.pad2(index + 1) + '·03</i></span>' +
            '</span>' +
            '<span class="tarot-face tarot-front" aria-hidden="true">' +
              '<span class="tarot-art"></span>' +
              '<span class="tarot-info">' +
                '<span class="tarot-info-top">' +
                  '<b class="tarot-code">' + esc(label) + '</b>' +
                  '<span class="tarot-card-no">' + core.pad2(index + 1) + ' / 03</span>' +
                '</span>' +
                '<span class="tarot-meta">' +
                  '<span class="tarot-date">' + esc(metaDate) + '</span>' +
                  (wx ? '<span class="tarot-wx">' + esc(wx) + '</span>' : '<span class="tarot-wx is-empty">WEATHER / N/A</span>') +
                '</span>' +
                '<span class="tarot-text">' + esc(copyText) + '</span>' +
                '<span class="tarot-style">STYLE / ' + esc(styleText) + '</span>' +
              '</span>' +
            '</span>' +
          '</span>' +
        '</span>' +
      '</span>';

    card.__tilt = card.querySelector('.tarot-tilt');
    card.__art = card.querySelector('.tarot-art');
    card.__front = card.querySelector('.tarot-front');
    card.__back = card.querySelector('.tarot-back');

    bindCard(card, def);
    return card;
  }

  function bindCard(card, def) {
    card.addEventListener('pointerdown', function (event) {
      card.__downX = event.clientX;
      card.__downY = event.clientY;
    });

    card.addEventListener('click', function (event) {
      if (event.detail !== 0 && card.__downX != null) {
        var dx = event.clientX - card.__downX;
        var dy = event.clientY - card.__downY;
        card.__downX = null;
        if (Math.abs(dx) > 14 || Math.abs(dy) > 14) return;
      }
      card.__downX = null;
      flipCard(card, def, true);
    });

    card.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        flipCard(card, def, true);
      }
    });
  }

  function setFaceAccessibility(card, flipped) {
    if (card.__back) card.__back.setAttribute('aria-hidden', flipped ? 'true' : 'false');
    if (card.__front) card.__front.setAttribute('aria-hidden', flipped ? 'false' : 'true');
  }

  /* ------------------------------ poster -------------------------------- */

  function scaleArt(art) {
    if (!art) return;
    var width = art.clientWidth;
    if (width > 0) art.style.setProperty('--tarot-scale', (width / core.POSTER_CANVAS_WIDTH).toFixed(4));
  }

  function ensurePoster(card) {
    var art = card.__art;
    var poster = card.__poster;
    if (!art) return;

    if (!poster) {
      if (!art.querySelector('.tarot-art-empty')) {
        var empty = document.createElement('span');
        empty.className = 'tarot-art-empty';
        empty.textContent = 'NO POSTER SIGNAL · 今日作品未生成';
        art.appendChild(empty);
      }
      return;
    }

    if (art.querySelector('iframe')) return;

    var pending = document.createElement('span');
    pending.className = 'tarot-art-pending';
    pending.textContent = 'DECODING POSTER /*';
    art.appendChild(pending);

    var frame = document.createElement('iframe');
    frame.setAttribute('src', core.posterHref(poster));
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('sandbox', '');
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('loading', 'eager');
    var frameGenre = poster && window.HJGallery ? window.HJGallery.genreLabel(poster) : '';
    frame.setAttribute('title', TL('今日海报 · ', 'Today’s poster · ') + String(frameGenre || poster.styleName || poster.style || 'POSTER').toUpperCase());
    frame.addEventListener('load', function () {
      art.classList.add('is-ready');
    });
    frame.addEventListener('error', function () {
      art.classList.add('is-error');
    });
    art.appendChild(frame);
    scaleArt(art);
  }

  /* ------------------------------- state -------------------------------- */

  function flipCard(card, def, persist) {
    if (!card) return;
    var next = core.flipNext(card.getAttribute('data-state'), reduced);
    if (next === null) return;

    card.setAttribute('data-state', next);
    card.classList.add('is-flipped');
    if (next === 'flipping') card.classList.add('is-drawing');
    card.setAttribute('aria-pressed', 'true');
    card.setAttribute('aria-label', def.zh + ' / ' + def.en + TL(' 赛博塔罗，已翻开', ' cyber tarot, revealed'));
    setFaceAccessibility(card, true);
    ensurePoster(card);

    if (persist) write(def.key, today);
    updateStatus();

    if (next === 'flipping') {
      if (card.__settleTimer) window.clearTimeout(card.__settleTimer);
      card.__settleTimer = window.setTimeout(function () {
        card.__settleTimer = 0;
        if (card.getAttribute('data-state') === 'flipping') {
          card.setAttribute('data-state', 'front');
          card.classList.add('is-settled');
        }
        card.classList.remove('is-drawing');
      }, 920);
    } else {
      card.classList.add('is-settled');
      card.classList.remove('is-drawing');
    }
  }

  /** Restore an already-revealed card without replaying the 3D animation. */
  function restoreCard(card, def) {
    card.classList.remove('is-drawing');
    card.classList.add('no-anim', 'is-flipped', 'is-settled');
    card.setAttribute('data-state', 'front');
    card.setAttribute('aria-pressed', 'true');
    card.setAttribute('aria-label', def.zh + ' / ' + def.en + TL(' 赛博塔罗，已翻开', ' cyber tarot, revealed'));
    setFaceAccessibility(card, true);
    ensurePoster(card);
    window.setTimeout(function () {
      card.classList.remove('no-anim');
    }, 80);
  }

  /* ------------------------------ physics ------------------------------- */

  function setupPhysics(card) {
    if (!card.__tilt) return;
    physics.push({
      card: card,
      el: card.__tilt,
      rx: 0, ry: 0, gx: 50, gy: 50, turn: 0,
      trx: 0, try_: 0, tgx: 50, tgy: 50, tturn: 0
    });
  }

  function applyTilt(p) {
    p.el.style.transform = 'rotateX(' + p.rx.toFixed(2) + 'deg) rotateY(' + p.ry.toFixed(2) + 'deg)';
    p.el.style.setProperty('--gx', p.gx.toFixed(2) + '%');
    p.el.style.setProperty('--gy', p.gy.toFixed(2) + '%');
    p.el.style.setProperty('--holo-turn', p.turn.toFixed(2) + 'deg');
    p.el.style.setProperty('--geo-x', ((p.gx - 50) / 50 * 3).toFixed(2) + 'px');
    p.el.style.setProperty('--geo-y', ((p.gy - 50) / 50 * -2).toFixed(2) + 'px');
  }

  function frame() {
    rafId = 0;
    var moving = false;

    physics.forEach(function (p) {
      var k = 0.16;
      p.rx += (p.trx - p.rx) * k;
      p.ry += (p.try_ - p.ry) * k;
      p.gx += (p.tgx - p.gx) * k;
      p.gy += (p.tgy - p.gy) * k;
      p.turn += (p.tturn - p.turn) * k;

      if (Math.abs(p.trx - p.rx) > 0.02 || Math.abs(p.try_ - p.ry) > 0.02 ||
          Math.abs(p.tgx - p.gx) > 0.12 || Math.abs(p.tgy - p.gy) > 0.12 ||
          Math.abs(p.tturn - p.turn) > 0.12) {
        moving = true;
      }

      applyTilt(p);
    });

    if (moving) {
      rafId = window.requestAnimationFrame(frame);
    } else {
      physics.forEach(function (p) { p.card.classList.remove('is-tilting'); });
    }
  }

  function startRaf() {
    if (rafId) return;
    rafId = window.requestAnimationFrame(frame);
  }

  function stopRaf(immediate) {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (!immediate) return;
    physics.forEach(function (p) {
      p.rx = 0; p.ry = 0; p.gx = 50; p.gy = 50; p.turn = 0;
      p.trx = 0; p.try_ = 0; p.tgx = 50; p.tgy = 50; p.tturn = 0;
      p.el.style.transform = '';
      p.el.style.removeProperty('--gx');
      p.el.style.removeProperty('--gy');
      p.el.style.removeProperty('--holo-turn');
      p.el.style.removeProperty('--geo-x');
      p.el.style.removeProperty('--geo-y');
      p.card.classList.remove('is-tilting');
    });
  }

  function resetTilt() {
    physics.forEach(function (p) {
      p.trx = 0;
      p.try_ = 0;
      p.tgx = 50;
      p.tgy = 50;
      p.tturn = 0;
    });
    startRaf();
  }

  function onPointerMove(event) {
    if (lite || reduced || !live || !visible || event.pointerType === 'touch') return;

    var any = false;
    physics.forEach(function (p) {
      var rect = p.card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var dx = (event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
      var dy = (event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
      var target = core.tiltTarget(dx, dy, p.card.classList.contains('is-flipped'));
      p.trx = target.rx;
      p.try_ = target.ry;
      p.tgx = target.gx;
      p.tgy = target.gy;
      p.tturn = target.turn;
      p.card.classList.add('is-tilting');
      any = true;
    });

    if (any) startRaf();
  }

  /* --------------------------- visibility / day ------------------------- */

  function applyPause() {
    var paused = !live || !visible || lite || shellHidden;
    section.classList.toggle('is-paused', paused);
    if (paused) stopRaf(true);
  }

  function resetCards() {
    cards.forEach(function (card) {
      if (card.__settleTimer) window.clearTimeout(card.__settleTimer);
    });
    cards = [];
    physics = [];
    stopRaf(true);
  }

  function scheduleMidnight() {
    window.clearTimeout(midnightTimer);
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 4);
    var delay = Math.min(Math.max(next.getTime() - now.getTime(), 1000), 2147480000);
    midnightTimer = window.setTimeout(function () {
      if (core.dateKey() !== today) refreshDay();
      else scheduleMidnight();
    }, delay);
  }

  function refreshDay() {
    today = core.dateKey();
    resetCards();
    settled = false;
    boot();
    scheduleMidnight();
  }

  function checkDay() {
    if (core.dateKey() !== today) refreshDay();
  }

  /* ------------------------------- boot --------------------------------- */

  function render(posters) {
    currentPosters = posters || [];
    stage.innerHTML = '';
    resetCards();

    var saved = {};
    core.CARD_DEFS.forEach(function (def) {
      saved[def.id] = read(def.key);
    });
    var states = core.initialStates(saved, today);

    core.CARD_DEFS.forEach(function (def, index) {
      var card = buildCard(def, index, currentPosters[index] || null);
      stage.appendChild(card);
      cards.push(card);
      setupPhysics(card);
      scaleArt(card.__art);
      if (states[index] === 'front') restoreCard(card, def);
    });

    if (artObserver) artObserver.disconnect();
    if (typeof ResizeObserver === 'function') {
      artObserver = new ResizeObserver(function () {
        cards.forEach(function (card) { scaleArt(card.__art); });
      });
      cards.forEach(function (card) { artObserver.observe(card.__art); });
    }

    stage.setAttribute('aria-busy', 'false');
    setFresh(freshnessCopy(currentPosters));
    updateStatus();
    applyPause();
  }

  function settle(posters) {
    if (settled) return;
    settled = true;
    if (fallbackTimer) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = 0;
    }
    render(posters);
  }

  function boot() {
    stage.innerHTML = '<span class="tarot-loading">SYNCING MANIFEST /*/</span>';
    stage.setAttribute('aria-busy', 'true');
    setStatus(TL('SYNCING MANIFEST · 读取今日海报', 'SYNCING MANIFEST · LOADING TODAY’S POSTERS'), '');
    setFresh({ state: 'sync', text: 'SYNCING /*' });

    fallbackTimer = window.setTimeout(function () { settle([]); }, 6000);

    if (typeof window.fetch !== 'function') {
      settle([]);
      return;
    }

    window.fetch(new URL('manifest.json', document.baseURI).href, { cache: 'no-store' })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (manifest) {
        settle(core.pickPosters(manifest));
      })
      .catch(function () {
        settle([]);
      });
  }

  /* ------------------------------- wiring ------------------------------- */

  stage.addEventListener('pointermove', onPointerMove, { passive: true });
  stage.addEventListener('pointerleave', resetTilt);
  stage.addEventListener('pointercancel', resetTilt);

  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(function (entries) {
      live = !!(entries[0] && entries[0].isIntersecting);
      applyPause();
    }, { threshold: 0.04 }).observe(section);
  }

  document.addEventListener('visibilitychange', function () {
    visible = !document.hidden;
    if (visible) checkDay();
    applyPause();
  });

  /* page-shell 用 iframe 覆盖首页时，文档仍 visible：显式暂停卡牌物理 */
  document.addEventListener('hj:shell', function (event) {
    shellHidden = !!(event.detail && event.detail.hidden);
    applyPause();
    if (!shellHidden) startRaf();
  });

  window.addEventListener('focus', checkDay);
  /* 导航语言切换（含退出粒子封面后的 apply）只刷新动态状态，绝不回退到加载占位。 */
  window.addEventListener('hj:langchange', function () {
    if (!settled) {
      setStatus(TL('SYNCING MANIFEST · 读取今日海报', 'SYNCING MANIFEST · LOADING TODAY’S POSTERS'), '');
      setFresh({ state: 'sync', text: 'SYNCING /*' });
      return;
    }
    setFresh(freshnessCopy(currentPosters));
    updateStatus();
  });
  window.addEventListener('resize', function () {
    cards.forEach(function (card) { scaleArt(card.__art); });
  }, { passive: true });

  if (motionQuery && typeof motionQuery.addEventListener === 'function') {
    motionQuery.addEventListener('change', function () {
      reduced = !!motionQuery.matches;
      stopRaf(true);
      applyPause();
    });
  }

  boot();
  scheduleMidnight();
  applyPause();
})();
