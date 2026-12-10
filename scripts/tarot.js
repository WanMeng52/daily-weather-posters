/* ==========================================================================
   HJ-POSTER · tarot.js —— DAILY CYBER TAROT / 三重奏赛博塔罗
   1) 数据源：manifest.json 中日期最新的 3 张海报（不足 3 张则取最近 3 张）
      —— 每张海报的 HTML 以同源 iframe 静态渲染，作为对应牌面背景
   2) 三张牌固定对应 爱情 / 事业 / 财运，取消“一天只翻一张”的限制，
      但每张牌各自每天只能翻一次
   3) localStorage 独立记录：taro_love_date / taro_career_date / taro_wealth_date
   4) 三张全部翻开后，底部提示切换为 ALL DATA REVEALED
   ========================================================================== */
(function () {
  'use strict';

  var stage = document.getElementById('tarot-stage');
  var statusEl = document.getElementById('tarot-status');
  if (!stage) return;

  /* ---------- 三张牌的固定设定（文案写死在前端，每日按日期随机抽一条） ---------- */
  var CARDS = [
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

  var cards = [];
  var today = todayKey();
  var settled = false;
  var fallbackTimer = 0;

  /* ---------- 基础工具 ---------- */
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
    } catch (e) { /* 隐私模式忽略，本次会话内仍由 DOM 状态兜底 */ }
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setStatus(text, state) {
    if (!statusEl) return;
    statusEl.textContent = text ? '[ ' + text + ' ]' : '';
    if (state) statusEl.setAttribute('data-state', state);
    else statusEl.removeAttribute('data-state');
  }

  /* ---------- manifest.json → 最近 3 张海报 ---------- */
  function posterUrlOf(entry) {
    try {
      return new URL('archive/' + entry.file, document.baseURI).href;
    } catch (e) {
      return 'archive/' + entry.file;
    }
  }

  function pickPosters(manifest) {
    var list = manifest && Array.isArray(manifest.entries) ? manifest.entries.slice() : [];

    list = list.filter(function (entry) {
      return entry && typeof entry.file === 'string' && entry.file;
    });

    /* 日期倒序；同日期保持 manifest 原始顺序（Array#sort 稳定） */
    list.sort(function (a, b) {
      var da = a.date || '';
      var db = b.date || '';
      if (da === db) return 0;
      return da < db ? 1 : -1;
    });

    return list.slice(0, 3);
  }

  /* ---------- 每日随机抽一条文案（同一日期结果稳定，跨天自动切换） ---------- */
  function pickCopy(list, salt) {
    if (!list || !list.length) return '';
    var seed = today + '#' + salt;
    var hash = 0;
    for (var i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) % 2147483647;
    }
    return list[hash % list.length];
  }

  /* ---------- 渲染 ---------- */
  function buildCard(def, index, poster) {
    var card = document.createElement('div');
    card.className = 'tarot-card';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('aria-pressed', 'false');
    card.setAttribute('aria-label', def.zh + ' / ' + def.en + ' 赛博塔罗，点击翻开');
    card.setAttribute('data-id', def.id);

    var styleName = poster ? (poster.styleName || poster.style || 'UNKNOWN') : 'NO DATA';
    var styleText = String(styleName).toUpperCase();
    var posterUrl = poster ? posterUrlOf(poster) : '';
    var label = '[ ' + def.en + ' / ' + def.zh + ' ]';
    var copyText = pickCopy(def.copies, def.id);

    card.innerHTML =
      '<span class="tarot-inner">' +
        '<span class="tarot-face tarot-back" aria-hidden="true">' +
          '<span class="tarot-back-k">HJ—TAROT / ' + pad2(index + 1) + '</span>' +
          '<span class="tarot-sigil"><i></i></span>' +
          '<span class="tarot-back-n">' + esc(label) + '</span>' +
        '</span>' +
        '<span class="tarot-face tarot-front" aria-hidden="true">' +
          '<span class="tarot-art">' +
            (posterUrl
              ? '<iframe src="' + esc(posterUrl) + '" scrolling="no" sandbox="" tabindex="-1" title="今日海报 · ' + esc(styleText) + '"></iframe>'
              : '<span class="tarot-art-empty">NO POSTER SIGNAL /*/</span>') +
          '</span>' +
          '<span class="tarot-info">' +
            '<span class="tarot-info-head">' +
              '<b class="tarot-code">' + esc(label) + '</b>' +
              '<span class="tarot-style">STYLE: ' + esc(styleText) + '</span>' +
            '</span>' +
            '<span class="tarot-text">' + esc(copyText) + '</span>' +
          '</span>' +
        '</span>' +
      '</span>';

    card.addEventListener('click', function () {
      flipCard(card, def, true);
    });

    card.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        event.preventDefault();
        card.click();
      }
    });

    return card;
  }

  function setFaceAccessibility(card, flipped) {
    var back = card.querySelector('.tarot-back');
    var front = card.querySelector('.tarot-front');
    if (back) back.setAttribute('aria-hidden', flipped ? 'true' : 'false');
    if (front) front.setAttribute('aria-hidden', flipped ? 'false' : 'true');
  }

  function flipCard(card, def, persist) {
    if (!card || card.classList.contains('is-flipped')) return;

    card.classList.add('is-flipped');
    card.setAttribute('aria-pressed', 'true');
    card.setAttribute('aria-label', def.zh + ' / ' + def.en + ' 赛博塔罗，已翻开');
    setFaceAccessibility(card, true);

    if (persist) write(def.key, today);
    updateStatus();
  }

  function updateStatus() {
    var revealed = 0;
    cards.forEach(function (card) {
      if (card.classList.contains('is-flipped')) revealed += 1;
    });

    if (revealed >= 3) {
      setStatus('ALL DATA REVEALED / 今日数据已全部解析', 'done');
    } else if (revealed === 0) {
      setStatus('AWAITING DRAW · 爱情 / 事业 / 财运 各一次', '');
    } else {
      setStatus('DATA ' + pad2(revealed) + ' / 03 REVEALED · 继续翻开剩余卡牌', 'partial');
    }
  }

  function restoreSaved() {
    cards.forEach(function (card, index) {
      var def = CARDS[index];
      if (!def) return;
      if (read(def.key) === today) flipCard(card, def, false);
    });
    updateStatus();
  }

  function render(posters) {
    stage.innerHTML = '';
    cards = CARDS.map(function (def, index) {
      return buildCard(def, index, posters[index] || null);
    });
    cards.forEach(function (card) { stage.appendChild(card); });
    stage.setAttribute('aria-busy', 'false');
    restoreSaved();
  }

  /* ---------- 启动：先渲染骨架，再同步 manifest ---------- */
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
    setStatus('SYNCING MANIFEST · 读取今日海报', '');

    /* 网络异常或长时间无响应时，仍允许用空牌面完成占卜 */
    fallbackTimer = window.setTimeout(function () { settle([]); }, 6000);

    if (typeof window.fetch !== 'function') {
      settle([]);
      return;
    }

    fetch(new URL('manifest.json', document.baseURI).href, { cache: 'no-store' })
      .then(function (response) {
        return response.ok ? response.json() : null;
      })
      .then(function (manifest) {
        settle(pickPosters(manifest));
      })
      .catch(function () {
        settle([]);
      });
  }

  boot();
})();
