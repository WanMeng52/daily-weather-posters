import fs from 'fs';
import path from 'path';

const SITE = 'E:/Deepseek_wrok/site';
const BASE = 'https://wanmeng52.github.io/daily-weather-posters/';

const DESC = '每日自动生成的气象数据视觉海报：长沙天气 × 节气 × 随机设计流派（30 种风格 / 4 模块），1080×1920 竖版机能风排版，免费下载源文件。';
const KEYS = '每日海报,气象海报,视觉排版,鹰角风,机能风,长沙天气,设计实验,瑞士风格,数据可视化,免费海报,Hypergryph';

function seo(title, url) {
  return [
    `<meta name="description" content="${DESC}">`,
    `<meta name="keywords" content="${KEYS}">`,
    `<meta name="author" content="HJ-POSTER">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Daily Weather Posters">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${DESC}">`,
    `<meta property="og:image" content="${BASE}og.png">`,
    `<meta property="og:url" content="${url}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:image" content="${BASE}og.png">`,
  ].join('\n');
}

function process(file, rel) {
  const full = path.join(SITE, file);
  let t = fs.readFileSync(full, 'utf8');
  const origLen = t.length;

  // 1. 标题
  const tm = t.match(/<title>([^<]*)<\/title>/);
  const title = tm ? tm[1] : 'Daily Weather Posters';
  const url = rel === 'index.html' ? BASE : BASE + rel;

  // 2. 注入 SEO（viewport 之后）
  const seoBlock = seo(title, url);
  t = t.replace(/(<meta name="viewport"[^>]*>)/, `$1\n${seoBlock}`);

  // 3. 注入 style.css（title 之后，确保在 inline <style> 之前）
  const cssPath = file.startsWith('archive/') ? '../styles/style.css' : 'styles/style.css';
  t = t.replace(/(<title>[^<]*<\/title>)/, `$1\n<link rel="stylesheet" href="${cssPath}">`);

  // 4. 脚本合并
  if (file === 'index.html') {
    t = t.replace('<script src="scripts/hud.js" defer></script>\n<script src="scripts/scrollfx.js" defer></script>', '<script src="scripts/main.js" defer></script>');
    t = t.replace('<body>', '<body data-scroll="1">');
  } else if (file === 'detail.html') {
    t = t.replace('<script src="scripts/detail.js" defer></script>', '<script src="scripts/main.js" defer></script>\n<script src="scripts/detail.js" defer></script>');
  } else if (file.startsWith('archive/')) {
    t = t.replace('<script src="../scripts/hud.js" defer></script>\n<script src="../scripts/poster-nav.js" defer></script>', '<script src="../scripts/main.js" defer></script>');
  } else {
    t = t.replace('<script src="scripts/hud.js" defer></script>\n<script src="scripts/poster-nav.js" defer></script>', '<script src="scripts/main.js" defer></script>');
  }

  // 5. 去掉与 style.css 重复的 reset
  t = t.replace(/\*\s*\{\s*box-sizing:border-box;margin:0;padding:0\s*\}/, '');
  t = t.replace(/\*\s*\{\s*margin:0;padding:0;box-sizing:border-box\s*\}/, '');

  fs.writeFileSync(full, t, 'utf8');
  const hasSeo = t.includes('og:image');
  const hasStyleCss = t.includes('style.css');
  const hasMainJs = t.includes('main.js');
  const stillDupScripts = /hud\.js|scrollfx\.js|poster-nav\.js/.test(t);
  console.log(`${file.padEnd(42)} ${(origLen - t.length + '').padStart(5)}B saved  seo=${hasSeo} style=${hasStyleCss} main=${hasMainJs} oldjs=${stillDupScripts}`);
}

const roots = ['index.html', 'detail.html', 'poster_20261206.html', 'poster_city.html', 'poster_exp1.html', 'poster_exp2.html', 'poster_exp3.html', 'poster_exp4.html', 'poster_exp5.html', 'poster_exp6.html'];
const arch = fs.readdirSync(path.join(SITE, 'archive')).filter(f => f.endsWith('.html'));

for (const f of roots) process(f, f);
for (const f of arch) process('archive/' + f, 'archive/' + f);
