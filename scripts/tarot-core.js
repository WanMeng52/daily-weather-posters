/* ==========================================================================
   HJ-POSTER · TAROT CORE (V4.3)
   --------------------------------------------------------------------------
   Pure, dependency-free logic shared by the tarot module and the Node test
   suite. No DOM access, no network, no storage: every helper works on values.

   Design goals
   - Keep the existing draw contract: latest three archived works, fixed
     LOVE / CAREER / WEALTH order, one reveal per card per local day.
   - Keep copy selection stable within a day and deterministic across reloads.
   - Never invent a poster that does not exist: freshness is reported, not
     simulated.

   Exposed as:
     window.HJTarot   (browser, loaded before scripts/tarot.js)
     module.exports   (Node tests)
   ========================================================================== */

(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else if (root) {
    root.HJTarot = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CARD_DEFS = [
    {
      id: 'love',
      key: 'taro_love_date',
      en: 'LOVE',
      zh: '爱情',
      copies: [
        '宜：端口开放，双向通信。忌：防御过高，逻辑死锁。在算法的洪流中，愿你遇到同频的变量。',
        '宜：异步等待，心动加载。忌：死循环，盲目递归。今日气象微凉，宜破译一段加密的浪漫代码。',
        '宜：色彩溢出，情感渲染。忌：灰度模式，冷漠拦截。给这段关系加上一点高对比度的暖色。'
      ]
    },
    {
      id: 'career',
      key: 'taro_career_date',
      en: 'CAREER',
      zh: '事业',
      copies: [
        '宜：重构架构，突破瓶颈。忌：原地循环，自我内耗。打破常规的网格束缚，建立属于你的新坐标系。',
        '宜：多线程并发，灵感爆发。忌：单点阻塞，优柔寡断。今日算力充沛，适合处理高复杂度的逻辑节点。',
        '宜：向上兼容，跨界融合。忌：版本回退，错失良机。把每一次 Debug 都当成一次系统升级。'
      ]
    },
    {
      id: 'wealth',
      key: 'taro_wealth_date',
      en: 'WEALTH',
      zh: '财运',
      copies: [
        '宜：资源回收，长期持有。忌：盲目堆叠，高频交易。保持底层数据的平稳流动，静待周期反转。',
        '宜：精准渲染，价值变现。忌：内存泄漏，无意义消耗。留意身边微小变量带来的复利效应。',
        '宜：低吸高抛，波段操作。忌：满仓梭哈，忽略风险。今日风向东，暗示着财富流向的微小偏移。'
      ]
    }
  ];

  var CARD_IDS = ['love', 'career', 'wealth'];
  var CARD_COUNT = 3;
  var POSTER_CANVAS_WIDTH = 560;

  /* ------------------------------- dates -------------------------------- */

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** Local calendar day as YYYY-MM-DD (never UTC, so midnight stays local). */
  function dateKey(date) {
    var d = date instanceof Date ? date : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function padMonthDay(value) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!m) return String(value || '');
    return m[1] + '.' + m[2] + '.' + m[3];
  }

  /* ----------------------------- manifest ------------------------------- */

  function normalizeEntries(manifest) {
    var list = manifest && Array.isArray(manifest.entries) ? manifest.entries.slice() : [];
    return list.filter(function (entry) {
      return entry && typeof entry.file === 'string' && entry.file;
    });
  }

  /**
   * The three newest archived works. Date descending, original manifest order
   * kept for same-date entries (Array#sort is stable), which preserves the
   * existing LOVE / CAREER / WEALTH → slot 1 / 2 / 3 mapping.
   */
  function pickPosters(manifest) {
    var list = normalizeEntries(manifest);
    list.sort(function (a, b) {
      var da = a.date || '';
      var db = b.date || '';
      if (da === db) return 0;
      return da < db ? 1 : -1;
    });
    return list.slice(0, CARD_COUNT);
  }

  function posterHref(entry) {
    if (!entry || !entry.file) return '';
    return 'archive/' + entry.file;
  }

  /* ------------------------------- copy --------------------------------- */

  function hashSeed(seed) {
    var hash = 0;
    for (var i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) % 2147483647;
    }
    return hash;
  }

  /** Same list + date + salt always returns the same line; a new day reshuffles. */
  function pickCopy(list, date, salt) {
    if (!list || !list.length) return '';
    var seed = String(date || '') + '#' + String(salt || '');
    return list[hashSeed(seed) % list.length];
  }

  /* ------------------------------ weather -------------------------------- */

  function finiteNumber(value) {
    var n = Number(value);
    return isFinite(n) ? n : null;
  }

  /**
   * Compact, honest weather line for the card footer. Returns '' when the
   * entry has no weather data — the UI then renders a neutral placeholder
   * instead of fabricating a temperature.
   */
  function weatherLine(entry) {
    if (!entry || typeof entry !== 'object') return '';
    var w = entry.weather && typeof entry.weather === 'object' ? entry.weather : {};
    var parts = [];

    var cond = w.cond || entry.cond;
    if (cond) parts.push(String(cond));

    var temp = finiteNumber(w.temp);
    if (temp === null) temp = finiteNumber(entry.temp);
    if (temp !== null) parts.push((Math.round(temp * 10) / 10).toFixed(1) + '°');

    var hum = finiteNumber(w.hum);
    if (hum !== null) parts.push(Math.round(hum) + '%');

    var wind = finiteNumber(w.wind);
    if (wind !== null) parts.push('风' + Math.round(wind));

    return parts.join(' · ');
  }

  /* ---------------------------- freshness -------------------------------- */

  /**
   * Reports whether the shown works are today's, an older issue, or missing.
   * The tarot never claims today's data when the archive has not generated it.
   */
  function freshness(posters, today) {
    var list = Array.isArray(posters) ? posters : [];
    if (!list.length) {
      return {
        state: 'empty',
        latest: '',
        text: 'NO POSTER DATA · 今日作品缺失，仅保留牌面'
      };
    }

    var latest = String(list[0].date || '');
    if (latest === today) {
      return {
        state: 'today',
        latest: latest,
        text: 'ISSUE ' + padMonthDay(latest) + ' · 今日作品已同步'
      };
    }

    if (latest && latest < today) {
      return {
        state: 'stale',
        latest: latest,
        text: 'LATEST ISSUE ' + padMonthDay(latest) + ' · 今日海报尚未生成，展示最近一期'
      };
    }

    return {
      state: 'today',
      latest: latest,
      text: 'ISSUE ' + padMonthDay(latest) + ' · 作品已同步'
    };
  }

  /* ------------------------------ state ---------------------------------- */

  /**
   * Restores one state per card from saved dates. Only a saved date equal to
   * the local day counts as already revealed.
   */
  function initialStates(savedByCard, today) {
    var saved = savedByCard && typeof savedByCard === 'object' ? savedByCard : {};
    return CARD_IDS.map(function (id, index) {
      var def = CARD_DEFS[index];
      var value = saved[id] != null ? saved[id] : saved[def.key];
      return value === today ? 'front' : 'back';
    });
  }

  /** 'back' → 'flipping' (or 'front' when motion is reduced); anything else is locked. */
  function flipNext(state, reducedMotion) {
    if (state !== 'back') return null;
    return reducedMotion ? 'front' : 'flipping';
  }

  function settleState(state) {
    return state === 'flipping' ? 'front' : state;
  }

  function isFlipping(state) {
    return state === 'flipping';
  }

  function canFlip(state) {
    return state === 'back';
  }

  function revealCount(states) {
    var total = 0;
    (states || []).forEach(function (state) {
      if (state === 'front' || state === 'flipping') total += 1;
    });
    return total;
  }

  function statusText(revealed, total) {
    var count = total == null ? CARD_COUNT : total;
    if (revealed >= count) return 'ALL DATA REVEALED / 今日数据已全部解析';
    if (revealed === 0) return 'AWAITING DRAW · 爱情 / 事业 / 财运 各一次';
    return 'DATA ' + pad2(revealed) + ' / ' + pad2(count) + ' REVEALED · 继续翻开剩余卡牌';
  }

  /* ---------------------------- interaction ------------------------------ */

  function clamp(value, min, max) {
    var n = Number(value);
    if (!isFinite(n)) return 0;
    return n < min ? min : (n > max ? max : n);
  }

  /**
   * Pointer → tilt targets. Flipped cards keep a much smaller amplitude so a
   * revealed poster stays stable while still feeling physically connected.
   */
  function tiltTarget(dx, dy, flipped) {
    var nx = clamp(dx, -1, 1);
    var ny = clamp(dy, -1, 1);
    var ampX = flipped ? 3.0 : 6.5;
    var ampY = flipped ? 4.0 : 8.5;
    return {
      rx: ny === 0 ? 0 : -ny * ampX,
      ry: nx === 0 ? 0 : nx * ampY,
      gx: 50 + nx * 50,
      gy: 50 + ny * 50,
      turn: nx * 12
    };
  }

  /** Reduced motion, very low memory or a small core count turns physics off. */
  function isLiteDevice(env) {
    var e = env || {};
    if (e.reduced) return true;
    var memory = finiteNumber(e.deviceMemory);
    if (memory !== null && memory <= 2) return true;
    var cores = finiteNumber(e.hardwareConcurrency);
    if (cores !== null && cores <= 2) return true;
    return false;
  }

  return {
    CARD_DEFS: CARD_DEFS,
    CARD_IDS: CARD_IDS,
    CARD_COUNT: CARD_COUNT,
    POSTER_CANVAS_WIDTH: POSTER_CANVAS_WIDTH,
    pad2: pad2,
    dateKey: dateKey,
    padMonthDay: padMonthDay,
    normalizeEntries: normalizeEntries,
    pickPosters: pickPosters,
    posterHref: posterHref,
    hashSeed: hashSeed,
    pickCopy: pickCopy,
    weatherLine: weatherLine,
    freshness: freshness,
    initialStates: initialStates,
    flipNext: flipNext,
    settleState: settleState,
    isFlipping: isFlipping,
    canFlip: canFlip,
    revealCount: revealCount,
    statusText: statusText,
    clamp: clamp,
    tiltTarget: tiltTarget,
    isLiteDevice: isLiteDevice
  };
});
