/* ==========================================================================
   HJ-POSTER · tarot.js —— DAILY CYBER TAROT / 每日赛博塔罗
   1) 三张赛博塔罗文案写死在前端，运行时渲染成 200×300 的 3D 卡牌
   2) 纯 CSS 负责 perspective / rotateY 翻转，本文件只切换 is-flipped
   3) localStorage('taro_date') 记录当天是否已抽；抽中后整组锁定
   4) 卡牌 A 的天气读取站点 environment.json，失败时退化为 --°C
   ========================================================================== */
(function () {
  'use strict';

  var DATE_KEY = 'taro_date';
  var PICK_KEY = 'taro_pick';
  var stage = document.getElementById('tarot-stage');
  var statusEl = document.getElementById('tarot-status');
  if (!stage) return;

  /* 文案写死在前端 JS 中；A 的天气在渲染后由 environment.json 补真实气温 */
  var CARDS = [
    {
      code: '[ DATA_SUN ]',
      label: '今日数据运势：',
      text: '宜重构代码，忌过度设计。',
      weather: true
    },
    {
      code: '[ SYS_MOON ]',
      label: '今日灵感运势：',
      text: '直觉敏锐，适合探索暗黑美学。'
    },
    {
      code: '[ GRID_FOOL ]',
      label: '今日行动运势：',
      text: '大胆突破网格束缚，尝试新排版。'
    }
  ];

  var cards = [];
  var drawn = false;
  var today = todayKey();

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /* 本地日期 YYYY-MM-DD，避免 toISOString() 的 UTC 跨日偏差 */
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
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
    } catch (e) { /* 隐私模式忽略，本次会话内仍由 drawn 兜底 */ }
  }

  function remove(key) {
    try {
      if (window.localStorage) window.localStorage.removeItem(key);
    } catch (e) { /* 忽略 */ }
  }

  function setStatus(text, state) {
    if (!statusEl) return;
    statusEl.textContent = text ? '[ ' + text + ' ]' : '';
    if (state) statusEl.setAttribute('data-state', state);
    else statusEl.removeAttribute('data-state');
  }

  function buildCard(data, i) {
    var card = document.createElement('button');
    card.type = 'button';
    card.className = 'tarot-card';
    card.setAttribute('aria-label', '翻开第 ' + (i + 1) + ' 张赛博塔罗 · ' + data.label);
    card.setAttribute('aria-pressed', 'false');
    card.setAttribute('data-index', String(i));

    card.innerHTML =
      '<span class="tarot-inner">' +
        '<span class="tarot-face tarot-back" aria-hidden="true">' +
          '<span class="tarot-back-k">HJ—TAROT / ' + pad2(i + 1) + '</span>' +
          '<span class="tarot-sigil"><i></i></span>' +
          '<span class="tarot-back-n">ARCANA ' + pad2(i + 1) + ' / 03</span>' +
        '</span>' +
        '<span class="tarot-face tarot-front" aria-hidden="true">' +
          '<span class="tarot-front-top">' +
            '<b class="tarot-code">' + data.code + '</b>' +
            '<span class="tarot-idx">NO.' + pad2(i + 1) + '</span>' +
          '</span>' +
          '<span class="tarot-divider"></span>' +
          '<span class="tarot-copy">' +
            '<span class="tarot-label">' + data.label + '</span>' +
            '<span class="tarot-text">' + data.text + '</span>' +
            (data.weather ? '<span class="tarot-wx" data-tarot-wx>天气：--°C</span>' : '') +
          '</span>' +
          '<span class="tarot-foot">DAILY DRAW · 00:00 RESET</span>' +
        '</span>' +
      '</span>';

    card.addEventListener('click', function () {
      if (drawn) return;
      drawn = true;
      reveal(i);
      write(DATE_KEY, today);
      write(PICK_KEY, String(i));
    });

    return card;
  }

  function setFaceAccessibility(card, flipped) {
    var back = card.querySelector('.tarot-back');
    var front = card.querySelector('.tarot-front');
    if (back) back.setAttribute('aria-hidden', flipped ? 'true' : 'false');
    if (front) front.setAttribute('aria-hidden', flipped ? 'false' : 'true');
  }

  function reveal(i) {
    var card = cards[i];
    if (!card) return;

    drawn = true;
    card.classList.add('is-flipped');
    setFaceAccessibility(card, true);

    cards.forEach(function (c, idx) {
      c.classList.add('is-locked');
      c.disabled = true;
      c.setAttribute('aria-pressed', idx === i ? 'true' : 'false');
    });
    stage.classList.add('is-locked');

    setStatus('TODAY LOCKED · 明日 00:00 重置', 'locked');
  }

  function restore(i) {
    var idx = (i >= 0 && i < cards.length) ? i : 0;
    drawn = true;
    cards[idx].classList.add('is-flipped');
    setFaceAccessibility(cards[idx], true);
    cards.forEach(function (c, n) {
      c.classList.add('is-locked');
      c.disabled = true;
      c.setAttribute('aria-pressed', n === idx ? 'true' : 'false');
    });
    stage.classList.add('is-locked');
    setStatus("TODAY'S READING ALREADY DRAWN · 明日再来", 'locked');
  }

  function bootWeather() {
    var el = stage.querySelector('[data-tarot-wx]');
    if (!el || typeof window.fetch !== 'function') return;

    fetch(new URL('environment.json', document.baseURI).href, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (env) {
        if (!env || env.temp == null || isNaN(Number(env.temp))) return;
        var temp = Math.round(Number(env.temp) * 10) / 10;
        var cond = env.cond ? String(env.cond) : '';
        el.textContent = '天气：' + (cond ? cond + ' ' : '') + temp + '°C';
      })
      .catch(function () { /* 保留 --°C 占位，不影响占卜 */ });
  }

  function boot() {
    stage.innerHTML = '';
    cards = CARDS.map(buildCard);
    cards.forEach(function (c) { stage.appendChild(c); });
    stage.setAttribute('aria-busy', 'false');

    var savedDate = read(DATE_KEY);
    var savedPick = parseInt(read(PICK_KEY), 10);
    var already = savedDate === today;

    if (already) {
      restore(savedPick);
    } else {
      if (savedDate) remove(PICK_KEY);
      setStatus('AWAITING DRAW · 选择一张牌', '');
    }

    bootWeather();
  }

  boot();
})();
