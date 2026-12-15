import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const silent = { log() {}, warn() {}, error() {} };

function shellContext(pathname) {
  const docHandlers = {};
  const winHandlers = {};
  const htmlClasses = [];
  const calls = { push: [], replace: [] };
  const body = {
    style: {},
    appendChild() {}
  };
  const html = {
    classList: {
      add(name) { htmlClasses.push(name); },
      remove(name) { const i = htmlClasses.lastIndexOf(name); if (i >= 0) htmlClasses.splice(i, 1); },
      contains(name) { return htmlClasses.includes(name); }
    },
    style: {},
    setAttribute() {},
    getAttribute() { return null; }
  };
  const document = {
    title: 'HJ.FORM',
    readyState: 'complete',
    body,
    documentElement: html,
    head: { querySelectorAll: () => [] },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement(tag) {
      return {
        style: {},
        setAttribute() {},
        getAttribute() { return null; },
        addEventListener() {},
        contentWindow: { location: { replace(url) { this._url = url; } } }
      };
    },
    addEventListener(type, fn) { (docHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    dispatchEvent() {}
  };
  const location = {
    protocol: 'https:',
    origin: 'https://example.github.io',
    host: 'example.github.io',
    pathname,
    search: '',
    hash: '',
    href: 'https://example.github.io' + pathname
  };
  const ctx = {
    console: silent,
    document,
    location,
    URL,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    history: {
      pushState(state, title, url) { calls.push.push({ state, url }); },
      replaceState(state, title, url) { calls.replace.push({ state, url }); }
    },
    matchMedia: () => ({ matches: false }),
    setTimeout: () => 1,
    clearTimeout() {},
    requestAnimationFrame: () => 1,
    addEventListener(type, fn) { (winHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    __docHandlers: docHandlers,
    __calls: calls,
    __htmlClasses: htmlClasses
  };
  ctx.window = ctx;
  ctx.top = ctx;
  vm.createContext(ctx);
  return ctx;
}

function run(ctx, file) {
  vm.runInContext(read(file), ctx, { filename: file });
}

function click(ctx, href) {
  const handler = ctx.__docHandlers.click[0];
  const anchor = {
    href,
    getAttribute(name) { return name === 'href' ? href : null; },
    hasAttribute() { return false; }
  };
  const event = {
    defaultPrevented: false,
    button: 0,
    metaKey: false, ctrlKey: false, shiftKey: false, altKey: false,
    target: { closest: () => anchor },
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; }
  };
  handler(event);
  return event;
}

test('homepage cover navigation still exposes four working destinations', () => {
  const html = read('index.html');
  const nav = html.match(/<nav class="v4-nav__links"[\s\S]*?<\/nav>/);
  assert.ok(nav, 'cover nav exists');
  for (const [file, key] of [['index.html', 'lab'], ['projects.html', 'projects'], ['archive.html', 'archive'], ['resources.html', 'studio']]) {
    const re = new RegExp('href="' + file.replace('.', '\\.') + '"[^>]*data-nav="' + key + '"');
    assert.match(nav[0], re, `${file} entry present`);
  }
});

test('same-page LAB on index enters the cover content instead of being swallowed', () => {
  const ctx = shellContext('/index.html');
  let entered = 0;
  ctx.__hjEnterSite = () => { entered += 1; };
  run(ctx, 'scripts/page-shell.js');
  const before = ctx.__calls.push.length;
  const event = click(ctx, 'https://example.github.io/index.html');
  assert.equal(event.defaultPrevented, true);
  assert.equal(entered, 1);
  assert.equal(ctx.__calls.push.length, before, 'same-page click must not push duplicate history');
  assert.equal(ctx.HJ_SHELL_HIDDEN, undefined, 'host is not left paused');
});

test('LAB falls back to native navigation when cover controller is missing', () => {
  const ctx = shellContext('/index.html');
  run(ctx, 'scripts/page-shell.js');
  const event = click(ctx, 'https://example.github.io/index.html');
  assert.equal(event.defaultPrevented, false, 'browser navigation must remain available');
});

test('cover is hidden while the soft-navigation iframe is open', () => {
  const css = read('styles/cover.css');
  assert.match(css, /html\.hj-frame-open #boot-screen\s*\{[^}]*visibility:\s*hidden[^}]*pointer-events:\s*none/s);
  const shell = read('scripts/page-shell.js');
  assert.match(shell, /classList\.add\('hj-frame-open'\)/);
  assert.match(shell, /classList\.remove\('hj-frame-open'\)/);
});

test('boot exposes a homepage-enter hook and keeps scroll fallback', () => {
  const boot = read('scripts/boot.js');
  assert.match(boot, /window\.__hjEnterSite\s*=\s*function/);
  assert.match(boot, /window\.__hjOpenCover\s*=\s*function/);
  assert.match(boot, /window\.scrollTo\(\{\s*top:\s*0/);
});

test('skin syncs external theme storage changes without writing back', () => {
  const winHandlers = {};
  const docHandlers = {};
  const store = new Map();
  const writes = [];
  const attrs = { html: {}, body: {} };
  const makeEl = (bucket) => ({
    setAttribute(k, v) { bucket[k] = String(v); },
    getAttribute(k) { return bucket[k] ?? null; }
  });
  const document = {
    readyState: 'complete',
    body: makeEl(attrs.body),
    documentElement: makeEl(attrs.html),
    hidden: false,
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener(type, fn) { (docHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    dispatchEvent() {}
  };
  const ctx = {
    console: silent,
    document,
    location: { search: '' },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { writes.push(k); store.set(k, String(v)); }
    },
    matchMedia: () => ({ matches: false }),
    addEventListener(type, fn) { (winHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    setTimeout: () => 1,
    clearTimeout() {}
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  run(ctx, 'scripts/skin.js');
  assert.equal(attrs.body['data-mode'], 'light', 'initial system-light boot');
  store.set('hj-theme-v2', 'cyber');
  const storageHandler = (winHandlers.storage || [])[0];
  assert.ok(storageHandler, 'storage handler registered');
  storageHandler({ key: 'hj-theme-v2' });
  assert.equal(attrs.html['data-theme'], 'cyber');
  assert.equal(attrs.html['data-mode'], 'dark');
  assert.equal(attrs.body['data-theme'], 'cyber');
  assert.equal(writes.length, 0, 'external sync must not write localStorage back');
  assert.equal(ctx.HJ_SKIN.state, 'cyber');
});

test('cache versions are bumped consistently for changed navigation and skin assets', () => {
  const pages = ['index.html', 'archive.html', 'detail.html', 'project.html', 'projects.html', 'resources.html', 'about.html'];
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /scripts\/skin\.js\?v=602/, `${page} loads versioned skin.js`);
    assert.doesNotMatch(html, /scripts\/skin\.js"/, `${page} has no unversioned skin.js`);
    if (page !== 'about.html') assert.match(html, /scripts\/page-shell\.js\?v=602/, `${page} loads shell v602`);
    assert.doesNotMatch(html, /page-shell\.js\?v=601/, `${page} has no stale shell version`);
  }
  assert.match(read('index.html'), /styles\/cover\.css\?v=606/);
  assert.match(read('index.html'), /scripts\/boot\.js\?v=606/);
});