/* ==========================================================================
   作品集导航入口回归测试（P0 恢复）
   覆盖：六个页面均暴露「作品集」导航项、位置在 LAB 与 ARCHIVE 之间、
        i18n 字典与 site-nav 高亮映射仍在、作品数据链路未被破坏
   运行：node --test tests/nav_projects.test.mjs
   ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const PAGES = ['index.html', 'archive.html', 'detail.html', 'project.html', 'projects.html', 'resources.html'];

test('every main page exposes PROJECTS wherever LAB is offered', () => {
  for (const page of PAGES) {
    const html = read(page);
    const anchors = html.match(/<a[^>]*data-nav="projects"[^>]*>[\s\S]*?<\/a>/g) || [];
    const labs = html.match(/<a[^>]*data-nav="lab"/g) || [];
    assert.equal(anchors.length, labs.length, `${page} has one projects entry per nav block`);
    assert.ok(anchors.length >= 1, `${page} exposes at least one projects link`);
    for (const anchor of anchors) {
      assert.match(anchor, /href="projects\.html"/, `${page} projects link points at projects.html`);
      assert.match(anchor, /data-i18n="nav_projects"/, `${page} projects link is translated`);
    }
  }
});

test('projects nav entry sits between LAB and ARCHIVE in every nav block', () => {
  for (const page of PAGES) {
    const blocks = read(page).match(/<nav[\s\S]*?<\/nav>/g) || [];
    const navs = blocks.filter((block) => block.includes('data-nav="lab"'));
    assert.ok(navs.length >= 1, `${page} keeps a navigation bar`);
    for (const block of navs) {
      const lab = block.indexOf('data-nav="lab"');
      const projects = block.indexOf('data-nav="projects"');
      const archive = block.indexOf('data-nav="archive"');
      assert.ok(lab >= 0 && projects > lab, `${page} nav keeps LAB → PROJECTS order`);
      if (archive >= 0) assert.ok(archive > projects, `${page} nav keeps PROJECTS → ARCHIVE order`);
    }
  }
});

test('the V6.3 hide comment is gone from every page', () => {
  for (const page of PAGES) {
    assert.ok(!read(page).includes('作品集入口'), `${page} must not keep the hidden-entry comment`);
  }
});

test('i18n dictionary still carries nav_projects in both languages', () => {
  const dict = read('scripts/i18n.js');
  assert.match(dict, /nav_projects:\s*\{\s*zh:\s*'作品集',\s*en:\s*'PROJECTS'\s*\}/);
});

test('site-nav highlights the projects entry on both project pages', () => {
  const js = read('scripts/site-nav.js');
  assert.match(js, /project\.html/);
  assert.match(js, /projects\.html/);
  assert.match(js, /['"]projects['"]/);
});

test('works portfolio data chain is intact', () => {
  const html = read('projects.html');
  assert.match(html, /id="works-grid"/);
  assert.match(html, /fetch\('projects\.json'/);
  const data = JSON.parse(read('projects.json'));
  const works = Array.isArray(data.works) ? data.works : data;
  assert.equal(works.length, 7, 'seven real cases are preserved');
});
