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
  if ($id('n-rules')) {
    $id('n-rules').innerHTML = cat.rules.map(function (r) {
      return '<span>' + r + '</span>';
    }).join('');
  }
  if ($id('n-system')) {
    $id('n-system').textContent = (date ? date.replace(/-/g, '.') : '—') + ' · ' + (module || 'ARCHIVE');
  }

  /* ---------- 海报 iframe ---------- */
  var p = q('p');
  var iframe = $id('poster');
  if (iframe && p) iframe.src = p;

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
})();
