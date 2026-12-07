#!/usr/bin/env node
/* ==================================================================
   build_thumbs.mjs —— 用「简化几何缩略图」替换 index.html 里的 iframe 缩略图
   · 解析每张归档海报的主色（--bg / --ink / --accent|--acc）
   · 生成纯 HTML/CSS 几何缩略图（照片压暗 + 色块 + 细线 + 编号），
     不再渲染整页文本，238px 卡片里也不会糊成噪点
   · 最新一张（今日盲盒）保留 iframe，用于 3D 翻转展示完整海报
   用法：node scripts/build_thumbs.mjs
   ================================================================== */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(ROOT, 'index.html');

function pickColor(css, names, fallback) {
  for (const n of names) {
    const re = new RegExp('--' + n + '\\s*:\\s*(#[0-9A-Fa-f]{3,8})');
    const m = re.exec(css);
    if (m) return m[1];
  }
  return fallback;
}

function posterMeta(file) {
  let css = '';
  const tries = [join(ROOT, file), join(ROOT, 'archive', file)];
  for (const t of tries) { try { css = readFileSync(t, 'utf8'); break; } catch (e) {} }
  if (!css) return null;
  const bg = pickColor(css, ['bg'], '#111214');
  const ink = pickColor(css, ['ink'], '#F5F6F4');
  const acc = pickColor(css, ['accent', 'acc', 'accent2'], '#CCFF00');
  const photo = /class="photo"[\s\S]{0,300}?<img[^>]+src="([^"]+)"/.exec(css);
  let img = photo ? photo[1] : '';
  img = img.replace(/^\.\.\//, '').replace(/^\.\//, '');
  return { bg, ink, acc, img };
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

function thumbHtml(file, cat, date) {
  const m = posterMeta(file);
  if (!m) return null;
  const img = m.img
    ? `<img class="t-img" src="${esc(m.img)}" alt="" loading="lazy" decoding="async">`
    : '';
  return `<div class="shot"><div class="thumb" data-cat="${esc(cat)}" style="--tb:${m.bg};--ti:${m.ink};--ta:${m.acc}">${img}<i class="t-wash"></i><i class="t-shape"></i><i class="t-line"></i><b class="t-code">${esc(cat.toUpperCase())}</b><span class="t-date">${esc(date.replace(/-/g, '.'))}</span></div></div>`;
}

let html = readFileSync(INDEX, 'utf8');
let changed = 0;

html = html.replace(/<div class="shot"><iframe src="((?:archive\/)?[^"]+\.html)"[^>]*><\/iframe><\/div>/g, (whole, src) => {
  const file = src.replace(/^archive\//, '');
  /* 从卡片 href 里取日期与分类：href 出现在 shot 之前 */
  const idx = html.indexOf(whole);
  const before = html.slice(Math.max(0, idx - 2000), idx);
  const dm = /[?&](?:amp;)?date=(\d{4})-(\d{2})-(\d{2})/.exec(before);
  const date = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : '';
  /* 今日盲盒（最新一张）保留真实 iframe，供 3D 翻转用 */
  if (!date || date === '2026-12-07') return whole;
  const cat = (/[?&]cat=([a-z]+)/.exec(before) || [, 'typo'])[1];
  const t = thumbHtml(file, cat, date);
  if (!t) return whole;
  changed++;
  return t;
});

writeFileSync(INDEX, html);
console.log(`[thumbs] 已替换 ${changed} 张 iframe 缩略图为几何缩略图`);
