/* ==========================================================================
   studio_entry.test.mjs — V6.1a.1 回归测试
   覆盖：Studio 入口动态 import 的路径解析、缓存版本一致性、加载失败提示、
        模式按钮契约、标题栅格与主题强调色。
   运行：node tests/studio_entry.test.mjs
   ========================================================================== */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STUDIO_VERSION = '611';

function read(rel) {
  return readFileSync(join(ROOT, rel), 'utf8');
}

const html = read('resources.html');
const pageJs = read('scripts/pages/resources-page.js');
const spatialJs = read('scripts/studio/spatial-ui.js');
const studioJs = read('scripts/studio/studio.js');
const studioCss = read('styles/studio.css');

test('resources-page.js 用可解析的绝对 URL 加载工作区模块，不再使用裸说明符', () => {
  assert.ok(
    /new URL\(path, document\.baseURI\)\.href/.test(pageJs),
    '缺少基于 document.baseURI 的 URL 解析，裸说明符会抛 Failed to resolve module specifier'
  );
  assert.ok(!/import\(\s*['"]scripts\//.test(pageJs), '仍有裸路径 import("scripts/…")');
  const imports = [...pageJs.matchAll(/\bimport\(\s*([^)]*)\)/g)].map((m) => m[1].trim());
  assert.ok(imports.length >= 2, `期望至少 2 处动态 import，实际 ${imports.length}`);
  for (const arg of imports) {
    assert.match(arg, /^versioned\(/, `动态 import 的参数必须走 versioned()：${arg}`);
    assert.match(arg, /'scripts\/studio\//, `versioned() 参数应是 scripts/studio/ 下的模块：${arg}`);
  }
});

test('入口与模块的缓存版本保持一致，且已从 610 / 6.1a 升到 611', () => {
  assert.match(html, new RegExp(`scripts/pages/resources-page\\.js\\?v=${STUDIO_VERSION}`));
  assert.match(html, new RegExp(`scripts/studio/studio\\.js\\?v=${STUDIO_VERSION}`));
  assert.match(html, new RegExp(`styles/studio\\.css\\?v=${STUDIO_VERSION}`));
  assert.match(pageJs, new RegExp(`STUDIO_VERSION = '${STUDIO_VERSION}'`));
  assert.ok(!/studio\.js\?v=610/.test(html), 'studio.js 模块标签仍是旧版 610');
  assert.ok(!/spatial-ui\.js\?v=6\.1a/.test(pageJs), 'spatial-ui 仍是旧的 6.1a 版本参数');
  // module 标签与动态 import 必须指向同一地址，才能命中同一份模块实例、避免重复初始化
  assert.ok(
    html.includes(`src="scripts/studio/studio.js?v=${STUDIO_VERSION}"`) &&
      pageJs.includes("'scripts/studio/studio.js'"),
    '海报模块的静态标签与动态 import 路径不一致'
  );
});

test('模块加载失败有显式提示，不再只写 console.error', () => {
  assert.ok(/id = 'studio-load-error'/.test(pageJs), '缺少可见的加载失败容器');
  assert.ok(/data-studio-retry/.test(pageJs), '缺少重试入口');
  assert.ok((pageJs.match(/showLoadError\(/g) || []).length >= 3, '加载失败路径没有统一调用 showLoadError');
  const studioCatch = pageJs.slice(pageJs.indexOf('[ STUDIO ] module load failed'));
  const spatialCatch = pageJs.slice(pageJs.indexOf('[ SPATIAL ] module load failed'));
  for (const [name, block] of [['studio', studioCatch], ['spatial', spatialCatch]]) {
    assert.match(block.slice(0, 260), /showLoadError\(/, `${name} 的 catch 未展示错误`);
  }
  assert.match(studioCss, /\.studio-load-error\b/, '缺少加载失败提示样式');
});

test('空间图解模式按钮契约完整（绑定、hidden、aria 状态）', () => {
  assert.match(html, /data-workspace-mode="poster"/);
  assert.match(html, /data-workspace-mode="spatial"/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(spatialJs, /querySelectorAll\('\[data-workspace-mode\]'\)/);
  assert.match(spatialJs, /addEventListener\('click',\s*\(\)\s*=>\s*setMode\(/);
  assert.match(spatialJs, /root\.hidden = /, '缺少空间工作区的 hidden 切换');
  assert.match(spatialJs, /export function unmountSpatialStudio/);
  assert.match(studioJs, /export \{ initStudio, mount as mountStudio, unmount as unmountStudio \}/);
});

test('Studio 标题不再被挤进 54px 编号列', () => {
  assert.match(
    studioCss,
    /\.rs-studio \.rs-sec-head\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\) auto;/,
    '缺少双列覆盖，v41 的三列模板会让 h2 落入 54px 首列'
  );
  assert.match(
    studioCss,
    /@media \(max-width: 720px\)[\s\S]{0,160}\.rs-studio \.rs-sec-head\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/,
    '窄屏未收成单列'
  );
});

test('Studio 强调色跟随站点主题，不再硬编码柠檬绿', () => {
  assert.match(studioCss, /--studio-accent:\s*var\(--accent-color,\s*#ccff00\)/);
  assert.ok(!/rgba\(204,\s*255,\s*0/.test(studioCss), '仍残留硬编码的柠檬绿 rgba');
  assert.ok(!/#d9ff4d/i.test(studioCss), '仍残留硬编码的悬停色 #d9ff4d');
});
