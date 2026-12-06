/* DETAIL · 详情页：读取 URL 参数填设计说明 + 缩放拖动（无依赖） */
(function () {
  'use strict';

  var CATS = {
    typo:    { en: 'TYPOGRAPHY', zh: '字体实验', color: '#CCFF00',
               rules: ['巨幅字号对比', '≥30% 留白率', '单点缀色 + 双无彩色'] },
    spatial: { en: 'SPATIAL',    zh: '空间展板', color: '#00A3FF',
               rules: ['轴测透视网格', '工程尺寸标注', '1px 细线描边'] },
    ipui:    { en: 'IP & UI',    zh: '角色与界面', color: '#FF5500',
               rules: ['几何人形 / 界面构件', '进度与数据可视化', '暗黑科技风'] }
  };

  function q(name) {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search);
    return m ? decodeURIComponent(m[1]) : '';
  }

  /* ---------- 设计说明 ---------- */
  var cat = CATS[q('cat')] || CATS.typo;
  var styleName = q('style') || '—';
  var date = q('date') || '';
  var module = q('module') || '';

  document.documentElement.setAttribute('data-cat', q('cat') || 'typo');
  document.documentElement.style.setProperty('--accent', cat.color);

  function $id(id) { return document.getElementById(id); }
  if ($id('n-category')) $id('n-category').textContent = cat.en;
  if ($id('n-style')) $id('n-style').textContent = styleName;
  /* 右侧大标题：以流派名 + 日期制造强对比 */
  if ($id('doc-title')) {
    $id('doc-title').textContent = String(styleName || 'UNTITLED').toUpperCase();
  }
  if ($id('doc-lede')) {
    var lede = [];
    if (date) lede.push(date.replace(/-/g, '.'));
    if (module) lede.push(module);
    lede.push(cat.en);
    $id('doc-lede').textContent = lede.join(' / ');
  }
  if ($id('n-rules')) {
    $id('n-rules').innerHTML = cat.rules.map(function (r) {
      return '<span>' + r + '</span>';
    }).join('');
  }
  if ($id('n-system')) {
    $id('n-system').textContent = (date ? date.replace(/-/g, '.') : '—') + ' · ' + (module || 'ARCHIVE');
  }

  /* ---------- 教学信息：当天数据（温度 / 天气） ---------- */
  var dataEl = $id('n-data');
  if (dataEl) {
    fetch('environment.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (env) {
        if (!env) { dataEl.textContent = 'N/A'; return; }
        var parts = [];
        if (env.temp != null) parts.push(env.temp + '°C');
        if (env.cond) parts.push(env.cond);
        if (env.hum != null) parts.push('HUM ' + env.hum + '%');
        if (env.wind != null) parts.push('WIND ' + env.wind);
        dataEl.textContent = parts.join(' · ') || 'N/A';
      })
      .catch(function () { dataEl.textContent = 'N/A'; });
  }

  /* ---------- 海报 iframe ---------- */
  var p = q('p');
  var iframe = $id('poster');
  if (iframe && p) iframe.src = p;

  /* ---------- 风格档案：manifesto.json → STYLE PROFILE ---------- */
  (function loadStyleProfile() {
    var box = $id('style-profile');
    if (!box) return;
    var nameEl = $id('sp-name'), descEl = $id('sp-desc'), metaEl = $id('sp-meta');

    function norm(s) {
      return String(s || '').toLowerCase().replace(/[\s·・|_\-—／/]+/g, '');
    }
    function idFromFile(v) {
      if (!v) return '';
      var m = /poster_\d{8}-([a-z0-9]+)\.html/i.exec(v) || /poster_([a-z0-9]+)\.html/i.exec(v);
      return m ? m[1].toLowerCase() : '';
    }
    function kindOf(x) { return x.kind || 'style'; }

    var fileId = idFromFile(p);

    var posterStyle = p
      ? fetch(p, { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (t) {
            var mm = /data-style="([\w-]+)"/i.exec(t || '');
            return mm ? mm[1].toLowerCase() : '';
          })
          .catch(function () { return ''; })
      : Promise.resolve('');

    Promise.all([
      fetch('manifesto.json', { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; }),
      posterStyle
    ]).then(function (res) {
      var doc = res[0], styleAttr = res[1];
      if (!doc) { box.hidden = true; return; }
      var list = []
        .concat((doc.styles || []).map(function (x) { x.kind = 'style'; return x; }))
        .concat((doc.modules || []).map(function (x) { x.kind = 'module'; return x; }));
      if (!list.length) { box.hidden = true; return; }

      var hit = null;
      if (styleAttr) hit = list.filter(function (x) { return x.id === styleAttr; })[0];
      if (!hit && fileId) hit = list.filter(function (x) { return x.id === fileId; })[0];
      if (!hit && styleName) {
        var ns = norm(styleName);
        hit = list.filter(function (x) {
          var nn = norm(x.name), nz = norm(x.zh);
          return (nn && (ns.indexOf(nn) >= 0 || nn.indexOf(ns) >= 0)) || (nz && ns.indexOf(nz) >= 0);
        })[0];
      }
      if (!hit && module) hit = list.filter(function (x) { return x.id === module.toLowerCase(); })[0];
      if (!hit) { box.hidden = true; return; }

      box.hidden = false;
      if (nameEl) {
        nameEl.innerHTML = '';
        nameEl.appendChild(document.createTextNode(hit.name || hit.id));
        if (hit.zh) {
          var em = document.createElement('i');
          em.textContent = hit.zh;
          nameEl.appendChild(em);
        }
      }
      if (descEl) descEl.textContent = hit.desc || '';
      if (metaEl) {
        metaEl.textContent = (kindOf(hit) === 'module' ? 'MODULE PROFILE' : 'STYLE PROFILE')
          + (hit.era ? ' · ' + hit.era : '');
      }
    }).catch(function () { box.hidden = true; });
  })();

  /* ---------- 缩放 + 拖动 ---------- */
  var stage = $id('stage');
  var frame = $id('frame');
  var z = false, sx = 1.5, tx = 0, ty = 0;
  var dragging = false, moved = false, lx = 0, ly = 0;

  function apply() {
    if (!frame) return;
    frame.style.transform = z
      ? 'scale(' + sx + ') translate(' + tx + 'px,' + ty + 'px)'
      : '';
  }
  function setZoom(on) {
    z = on; tx = 0; ty = 0;
    if (stage) stage.classList.toggle('zoomed', z);
    apply();
  }

  if (stage) {
    stage.addEventListener('click', function () {
      if (moved) { moved = false; return; }
      setZoom(!z);
    });

    stage.addEventListener('pointerdown', function (e) {
      if (!z) return;
      dragging = true; moved = false;
      lx = e.clientX; ly = e.clientY;
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener('pointermove', function (e) {
      if (!dragging || !z) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      tx += dx; ty += dy;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      apply();
    });
    stage.addEventListener('pointerup', function () {
      dragging = false;
    });
    stage.addEventListener('pointercancel', function () {
      dragging = false;
    });
  }

  /* ---------- 分享 ---------- */
  var shareBtn = $id('share-btn');
  var toast = $id('toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 2200);
  }
  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      var url = location.href;
      var done = function () { showToast('链接已复制，快去分享吧'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
      } else {
        fallbackCopy(url); done();
      }
    });
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ---------- 点赞（localStorage） ---------- */
  var likeBtn = $id('like-btn');
  var likeCount = $id('like-count');
  var LKEY = 'hjLike:' + (p || 'poster');
  var LFLAG = 'hjLiked:' + (p || 'poster');
  function renderLike() {
    if (!likeCount) return;
    likeCount.textContent = String(parseInt(localStorage.getItem(LKEY) || '0', 10));
    if (likeBtn) likeBtn.classList.toggle('on', localStorage.getItem(LFLAG) === '1');
  }
  if (likeBtn) {
    likeBtn.addEventListener('click', function () {
      var liked = localStorage.getItem(LFLAG) === '1';
      var n = parseInt(localStorage.getItem(LKEY) || '0', 10);
      if (liked) { n = Math.max(0, n - 1); localStorage.setItem(LFLAG, '0'); }
      else { n = n + 1; localStorage.setItem(LFLAG, '1'); }
      localStorage.setItem(LKEY, String(n));
      renderLike();
    });
  }
  renderLike();

  /* ---------- 键盘 ←/→ 切换上一张 / 下一张海报 ---------- */
  var LIST = [];
  var curP = q('p'), curCat = q('cat') || 'typo';
  function parseHref(href) {
    if (!href) return null;
    var a = document.createElement('a');
    a.href = href;
    var sp = new URLSearchParams(a.search);
    if (!sp.get('p')) return null;
    return {
      p: sp.get('p'), cat: sp.get('cat') || 'typo', style: sp.get('style') || '',
      date: sp.get('date') || '', module: sp.get('module') || ''
    };
  }
  function bootKeyboard() {
    function idxOf() {
      var i;
      for (i = 0; i < LIST.length; i++)
        if (LIST[i].p === curP && LIST[i].cat === curCat) return i;
      for (i = 0; i < LIST.length; i++) if (LIST[i].p === curP) return i;
      return -1;
    }
    function go(step) {
      if (!LIST.length) return;
      var i = idxOf();
      if (i < 0) return;
      var o = LIST[(i + step + LIST.length) % LIST.length];
      location.search = '?p=' + encodeURIComponent(o.p) +
        '&cat=' + encodeURIComponent(o.cat) +
        '&style=' + encodeURIComponent(o.style) +
        '&date=' + encodeURIComponent(o.date) +
        '&module=' + encodeURIComponent(o.module);
    }
    document.addEventListener('keydown', function (e) {
      var el = e.target;
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    });
  }
  fetch('index.html', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (txt) {
      if (!txt) return;
      var doc = new DOMParser().parseFromString(txt, 'text/html');
      doc.querySelectorAll('.card').forEach(function (a) {
        var o = parseHref(a.getAttribute('href'));
        if (o) LIST.push(o);
      });
      bootKeyboard();
    })
    .catch(function () { /* file:// 环境无法 fetch，静默降级 */ });
})();
