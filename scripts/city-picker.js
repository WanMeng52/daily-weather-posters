/* ==========================================================================
   HJ-POSTER V5.2.1 · city-picker.js
   首页地点条的「城市切换」交互：内置城市、地名搜索、浏览器授权定位。
   默认长沙；选择写入 localStorage（weather-location.js），授权失败回退长沙。
   纯 Vanilla，无依赖，无后端；视觉使用站点单色机能风。
   ========================================================================== */
(function () {
  'use strict';

  var W = window.HJ_WEATHER;
  var doc = document;
  /* V8.3.8 SINGLE FIELD: 首页顶层封面与主页各有一个城市触发器。
     两者共用同一个面板与状态；进入主页后实验室 DOM 移除，主页触发器仍可独立工作。 */
  var btns = Array.prototype.slice.call(doc.querySelectorAll('.loc-switch'));
  if (!W || !btns.length) return;
  var activeBtn = null;
  var body = doc.body;
  var panel = null;
  var input = null;
  var list = null;
  var note = null;
  var busy = false;
  var searchTimer = 0;

  function isEn() {
    return window.HJ_I18N && window.HJ_I18N.lang === 'en';
  }
  function T(zh, en) { return isEn() ? en : zh; }

  function injectStyle() {
    if (doc.getElementById('hj-city-style')) return;
    var style = doc.createElement('style');
    style.id = 'hj-city-style';
    style.textContent = [
      '.loc-switch{margin-left:6px;padding:2px 7px;border:1px solid rgba(245,246,244,.22);',
      'background:transparent;color:var(--dim,#8a8f88);font-family:var(--v4-mono,monospace);',
      'font-size:9px;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;',
      'transition:border-color .2s,color .2s}',
      '.loc-switch:hover,.loc-switch:focus-visible{border-color:#CCFF00;color:#F5F6F4;outline:none}',
      '.city-panel{position:fixed;z-index:12000;top:var(--city-top,64px);left:50%;transform:translateX(-50%);',
      'width:min(420px,calc(100vw - 28px));background:rgba(10,11,12,.96);border:1px solid rgba(245,246,244,.2);',
      'box-shadow:0 22px 70px -30px rgba(0,0,0,.9);backdrop-filter:blur(14px);',
      'padding:14px 14px 12px;color:#F5F6F4;font-family:var(--v4-mono,monospace)}',
      '.city-panel[hidden]{display:none}',
      '.city-panel__hd{display:flex;justify-content:space-between;align-items:center;gap:10px;',
      'font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#b9bdb6}',
      '.city-panel__close{border:0;background:transparent;color:#b9bdb6;cursor:pointer;font-size:16px;line-height:1}',
      '.city-panel__close:hover{color:#CCFF00}',
      '.city-panel__search{display:flex;gap:6px;margin:10px 0 8px}',
      '.city-panel__search input{flex:1;min-width:0;background:rgba(245,246,244,.06);',
      'border:1px solid rgba(245,246,244,.18);color:#F5F6F4;font:inherit;font-size:12px;padding:8px 9px;outline:none}',
      '.city-panel__search input:focus{border-color:#CCFF00}',
      '.city-panel__locate{border:1px solid rgba(245,246,244,.24);background:transparent;color:#F5F6F4;',
      'font:inherit;font-size:10px;letter-spacing:.1em;padding:0 10px;cursor:pointer;white-space:nowrap}',
      '.city-panel__locate:hover{border-color:#CCFF00;color:#CCFF00}',
      '.city-panel__list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;',
      'max-height:min(46vh,320px);overflow:auto;margin:0;padding:0;list-style:none}',
      '.city-panel__list button{width:100%;display:flex;justify-content:space-between;gap:6px;',
      'border:1px solid rgba(245,246,244,.12);background:rgba(245,246,244,.03);color:#e7e9e4;',
      'font:inherit;font-size:11px;padding:7px 8px;cursor:pointer;text-align:left}',
      '.city-panel__list button:hover{border-color:#CCFF00;color:#CCFF00}',
      '.city-panel__list button small{color:#7f857c;font-size:9px}',
      '.city-panel__note{margin:9px 0 0;font-size:10px;line-height:1.5;color:#8a9087;min-height:15px}',
      '.city-panel__note.is-err{color:#ff9a8a}',
      '@media(max-width:520px){.city-panel__list{grid-template-columns:repeat(2,minmax(0,1fr))}}'
    ].join('');
    doc.head.appendChild(style);
  }

  function currentCity() { return W.resolveCity(); }

  function liveTrigger() {
    for (var i = 0; i < btns.length; i += 1) {
      if (btns[i].isConnected && btns[i].getClientRects().length) return btns[i];
    }
    return btns[0];
  }

  function syncLabel(city) {
    var c = city || currentCity();
    var ens = doc.querySelectorAll('.loc .en');
    var cns = doc.querySelectorAll('.loc .cn');
    var i;
    for (i = 0; i < ens.length; i += 1) {
      ens[i].textContent = isEn() ? W.tabName(c) : W.displayName(c);
    }
    for (i = 0; i < cns.length; i += 1) {
      cns[i].textContent = isEn() ? 'LIVE WEATHER /' : '实时天气 /';
    }
    var label = T('切换实时天气城市，当前 ' + W.displayName(c),
      'Change live-weather city, current ' + W.tabName(c));
    for (i = 0; i < btns.length; i += 1) {
      btns[i].setAttribute('aria-label', label);
    }
  }

  function setNote(text, isErr) {
    if (!note) return;
    note.textContent = text || '';
    note.classList.toggle('is-err', !!isErr);
  }

  function renderList(items, emptyText) {
    if (!list) return;
    list.innerHTML = '';
    if (!items.length) {
      setNote(emptyText || T('没有匹配的城市，换个关键词试试。', 'No matching city — try another name.'), true);
      return;
    }
    items.forEach(function (c) {
      var li = doc.createElement('li');
      var b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('data-city-id', c.id);
      var label = doc.createElement('span');
      label.textContent = c.zh || c.en;
      var meta = doc.createElement('small');
      meta.textContent = c.region ? c.region.split(' · ')[0] : (c.en || '');
      b.appendChild(label);
      b.appendChild(meta);
      b.addEventListener('click', function () { select(c); });
      li.appendChild(b);
      list.appendChild(li);
    });
  }

  /* 选择城市：写记忆 → 通知天气层刷新。 */
  function dispatchCity(city, reason) {
    var ev;
    var detail = { city: city, reason: reason || 'user' };
    try { ev = new CustomEvent('hj:citychange', { detail: detail }); } catch (e) {
      ev = doc.createEvent('CustomEvent');
      ev.initCustomEvent('hj:citychange', true, true, detail);
    }
    doc.dispatchEvent(ev);
  }

  function select(city, reason) {
    var n = W.saveCity(city) || W.defaultCity();
    syncLabel(n);
    setNote(T('已切换：' + W.displayName(n), 'Selected: ' + W.tabName(n)), false);
    close();
    dispatchCity(n, reason);
    return n;
  }

  /* 定位失败：回长沙，但保持面板打开并给出可见反馈。 */
  function fallbackToChangsha(reason) {
    var n = W.saveCity(W.defaultCity()) || W.defaultCity();
    syncLabel(n);
    if (panel) {
      panel.hidden = false;
      if (activeBtn) activeBtn.setAttribute('aria-expanded', 'true');
    }
    setNote(T('定位失败，已回到长沙。', 'Location unavailable — back to Changsha.'), true);
    dispatchCity(n, 'fallback');
    return n;
  }

  function requestLocation() {
    if (busy) return;
    if (!navigator.geolocation) { fallbackToChangsha('unsupported'); return; }
    busy = true;
    setNote(T('等待浏览器定位授权…', 'Waiting for location permission…'), false);
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude;
      var lon = pos.coords.longitude;
      fetch(W.reverseUrl(lat, lon), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (json) {
          var c = W.mapReverse(json, lat, lon) || W.nearestCity(lat, lon);
          busy = false;
          if (!c) { fallbackToChangsha('no-city'); return; }
          select(c, 'geolocation');
        })
        .catch(function () {
          busy = false;
          var c = W.nearestCity(lat, lon);
          if (c) select(c, 'geolocation');
          else fallbackToChangsha('reverse-failed');
        });
    }, function () {
      busy = false;
      fallbackToChangsha('denied');
    }, { enableHighAccuracy: false, timeout: 9000, maximumAge: 300000 });
  }

  function search(q) {
    var query = String(q || '').trim();
    if (query.length < 1) { renderList(W.CITIES.slice(0, 12)); setNote(T('内置城市，可直接点选。', 'Built-in cities — tap to choose.'), false); return; }
    setNote(T('检索中…', 'Searching…'), false);
    fetch(W.searchUrl(query), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        var items = W.mapSearch(json);
        if (items.length) {
          renderList(items);
          setNote(T('找到 ' + items.length + ' 个结果。', items.length + ' result(s).'), false);
        } else {
          renderList([], T('没有匹配的城市，换个关键词试试。', 'No matching city — try another name.'));
        }
      })
      .catch(function () {
        renderList([], T('地名检索不可用，请从内置城市选择。', 'City search unavailable — pick a built-in city.'));
      });
  }

  function buildPanel() {
    if (panel) return;
    injectStyle();
    panel = doc.createElement('section');
    panel.className = 'city-panel';
    panel.id = 'city-panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'false');
    panel.setAttribute('aria-labelledby', 'city-panel-title');
    panel.innerHTML = [
      '<div class="city-panel__hd"><span id="city-panel-title">城市 · 实时天气</span>',
      '<button class="city-panel__close" type="button" aria-label="关闭">×</button></div>',
      '<div class="city-panel__search">',
      '<input id="city-q" type="search" autocomplete="off" spellcheck="false"',
      ' placeholder="搜索城市" aria-label="搜索城市">',
      '<button class="city-panel__locate" id="city-locate" type="button">定位</button>',
      '</div>',
      '<ul class="city-panel__list" id="city-list" aria-label="城市列表"></ul>',
      '<p class="city-panel__note" id="city-note" role="status" aria-live="polite"></p>'
    ].join('');
    /* V8.3.8: 顶层封面的 .pl-shell 是高层级堆叠上下文；
       面板放进同一容器才能盖在实验室 header 之上，并在首屏销毁时一并清理。 */
    (doc.querySelector('.pl-shell') || body).appendChild(panel);
    input = panel.querySelector('#city-q');
    list = panel.querySelector('#city-list');
    note = panel.querySelector('#city-note');
    panel.querySelector('.city-panel__close').addEventListener('click', close);
    panel.querySelector('#city-locate').addEventListener('click', requestLocation);
    input.addEventListener('input', function () {
      clearTimeout(searchTimer);
      var v = input.value;
      searchTimer = setTimeout(function () { search(v); }, 320);
    });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); search(input.value); }
      if (ev.key === 'Escape') close();
    });
    doc.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && panel && !panel.hidden) close();
    });
    doc.addEventListener('click', function (ev) {
      if (!panel || panel.hidden) return;
      if (panel.contains(ev.target)) return;
      for (var i = 0; i < btns.length; i += 1) {
        if (btns[i].contains(ev.target)) return;
      }
      close();
    });
  }

  function positionPanel() {
    if (!panel) return;
    var anchor = activeBtn && activeBtn.isConnected ? activeBtn : liveTrigger();
    var r = anchor.getBoundingClientRect();
    var top = Math.round(r.bottom + 10);
    panel.style.setProperty('--city-top', top + 'px');
  }

  function open(trigger) {
    activeBtn = trigger || (activeBtn && activeBtn.isConnected ? activeBtn : liveTrigger());
    if (panel && !panel.isConnected) {
      panel = null;
      input = null;
      list = null;
      note = null;
    }
    buildPanel();
    positionPanel();
    panel.hidden = false;
    for (var i = 0; i < btns.length; i += 1) {
      btns[i].setAttribute('aria-expanded', btns[i] === activeBtn ? 'true' : 'false');
    }
    renderList(W.CITIES.slice(0, 12));
    setNote(T('默认长沙。切换只影响三维装置的实时天气，每日海报始终取景长沙。', 'Default: Changsha. Switching affects the live installation only; the daily posters always use Changsha.'), false);
    input.value = '';
    if (input) setTimeout(function () { input.focus({ preventScroll: true }); }, 0);
  }

  function close() {
    if (!panel) return;
    panel.hidden = true;
    for (var i = 0; i < btns.length; i += 1) {
      btns[i].setAttribute('aria-expanded', 'false');
    }
  }

  btns.forEach(function (trigger) {
    trigger.addEventListener('click', function () {
      if (!panel || panel.hidden) open(trigger); else close();
    });
  });
  window.addEventListener('resize', positionPanel);

  window.HJ_CITY = {
    current: currentCity,
    select: select,
    reset: function () { return select(W.defaultCity(), 'reset'); },
    locate: requestLocation,
    list: function () { return W.CITIES.slice(); },
    open: open,
    close: close
  };

  syncLabel();
  doc.addEventListener('hj:langchange', function () { syncLabel(); });
})();
