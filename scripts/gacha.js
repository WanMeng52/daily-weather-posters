/* ==========================================================================
   HJ-POSTER · gacha.js —— TODAY'S DRAW / 今日盲盒
   1) 从画廊（主画廊 + 进化档案）中挑出日期最新的一张海报
   2) 将其移入画廊上方的 .daily-gacha 居中区块，包一层 3D 翻转结构
   3) 正面保留原预览与信息，背面为黑色观测数据入口，点击整卡进入详情页
   纯 Vanilla JS，无依赖；在 scripts/main.js 与筛选脚本之前按文档顺序执行。
   ========================================================================== */
(function () {
  'use strict';

  var stage = document.getElementById('gacha-stage');
  var section = document.getElementById('daily-gacha');
  if (!stage || !section) return;

  function dateOf(card) {
    var m = /[?&]date=([\d-]+)/.exec(card.getAttribute('href') || '');
    return m ? m[1] : '';
  }

  /* 取所有画廊卡片中 date 最大的一张；日期相同则保留 DOM 中靠前者 */
  var cards = [].slice.call(document.querySelectorAll('.grid .card[data-cat]'));
  var pick = null;
  var pickDate = '';

  cards.forEach(function (card) {
    var d = dateOf(card);
    if (!pick || d > pickDate) {
      pick = card;
      pickDate = d;
    }
  });

  if (!pick) {
    section.hidden = true;
    return;
  }

  var title = pick.getAttribute('data-title') || '';
  var dateText = pickDate ? pickDate.replace(/-/g, '.') : '';

  /* 复用原卡片的 <a>：href / data-* / --cat 全部保留，点击即进入详情页 */
  pick.className = 'card gacha-card';
  pick.setAttribute('aria-label', title + (dateText ? ' · ' + dateText : '') + ' — 查看详情');

  var front = document.createElement('div');
  front.className = 'gacha-face gacha-front';
  while (pick.firstChild) front.appendChild(pick.firstChild);

  /* 盲盒正面必须是完整海报：缩略图只作底衬，这里补回真实 iframe */
  (function () {
    var shot = front.querySelector('.shot');
    if (!shot || shot.querySelector('iframe')) return;
    var m = /[?&]p=([^&]+)/.exec(pick.getAttribute('href') || '');
    if (!m) return;
    var ifr = document.createElement('iframe');
    try { ifr.src = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { ifr.src = m[1]; }
    ifr.loading = 'eager';
    ifr.tabIndex = -1;
    ifr.setAttribute('scrolling', 'no');
    shot.appendChild(ifr);
  })();

  var back = document.createElement('div');
  back.className = 'gacha-face gacha-back';
  back.innerHTML = '<span class="gacha-back-k">[ OBSERVATION_DATA ]</span>'
    + '<span class="gacha-back-t" data-i18n="gacha_back">点击查看今日观测数据</span>'
    + '<span class="gacha-back-arrow">→</span>';

  var flip = document.createElement('div');
  flip.className = 'gacha-flip';
  flip.appendChild(front);
  flip.appendChild(back);

  pick.appendChild(flip);
  stage.innerHTML = '';
  stage.appendChild(pick);
  section.classList.add('has-poster');
})();
