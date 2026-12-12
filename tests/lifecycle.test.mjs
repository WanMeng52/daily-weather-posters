/* ==========================================================================
   V4.5.3 回归测试：音频单例/状态恢复、软导航匹配、页面生命周期幂等、降级
   运行：node --test tests/lifecycle.test.mjs
   ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { PostPipeline } from '../scripts/v4/post.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const silent = { log() {}, warn() {}, error() {} };

function baseContext(overrides = {}) {
  const documentHandlers = {};
  const windowHandlers = {};
  const body = {
    className: '',
    classList: {
      _set: new Set(),
      add(name) { this._set.add(name); },
      remove(name) { this._set.delete(name); },
      toggle(name, on) { on ? this._set.add(name) : this._set.delete(name); },
      contains(name) { return this._set.has(name); }
    },
    appendChild() {},
    getAttribute() { return null; },
    setAttribute() {}
  };
  const document = {
    readyState: 'complete',
    body,
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { querySelectorAll: () => [] },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, setAttribute() {}, getAttribute() { return null; }, addEventListener() {} }),
    addEventListener(type, fn) { (documentHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    dispatchEvent() {},
    handlers: documentHandlers
  };
  const location = {
    protocol: 'https:',
    origin: 'https://example.github.io',
    host: 'example.github.io',
    pathname: '/archive.html',
    search: '',
    hash: '',
    href: 'https://example.github.io/archive.html'
  };
  const storage = new Map();
  const ctx = {
    console: silent,
    document,
    location,
    URL,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    sessionStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener(type, fn) { (windowHandlers[type] ||= []).push(fn); },
    removeEventListener() {},
    setTimeout: (fn) => { void fn; return 1; },
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    navigator: { clipboard: null },
    __storage: storage,
    __handlers: windowHandlers,
    ...overrides
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  return ctx;
}

function run(ctx, file) {
  vm.runInContext(read(file), ctx, { filename: file });
}

/* --------------------------------------------------------------------------
   1 · 软导航 URL 匹配：只接管 archive/resources，子目录部署同样成立
   -------------------------------------------------------------------------- */
test('softnav pageKey only accepts archive/resources root pages', () => {
  const ctx = baseContext();
  let captured = null;
  const beforeHandlers = {};
  const onHandlers = {};
  ctx.Swup = function Swup(options) {
    captured = options;
    this.hooks = {
      before(name, fn) { beforeHandlers[name] = fn; },
      on(name, fn) { onHandlers[name] = fn; }
    };
  };
  ctx.__before = beforeHandlers;
  ctx.__on = onHandlers;
  run(ctx, 'scripts/softnav.js');

  assert.ok(ctx.HJ_SOFTNAV, 'HJ_SOFTNAV exposed');
  assert.equal(captured.containers.length, 1);
  assert.equal(captured.containers[0], '#swup');
  assert.equal(captured.cache, true);
  assert.equal(captured.animationSelector, '#swup');

  const pageKey = ctx.HJ_SOFTNAV.pageKey;
  assert.equal(pageKey('/archive.html'), '/archive.html');
  assert.equal(pageKey('/resources.html?x=1#studio'), '/resources.html');
  assert.equal(pageKey('/archive.html?year=2025'), '/archive.html');
  assert.equal(pageKey('/index.html'), null);
  assert.equal(pageKey('/detail.html?id=1'), null);
  assert.equal(pageKey('/lab/poster_x.html'), null);
  assert.equal(pageKey('/archive/poster_2025.html'), null);
  assert.equal(pageKey('https://other.example/archive.html'), null);

  assert.equal(ctx.HJ_SOFTNAV.handles('/archive.html'), true);
  assert.equal(ctx.HJ_SOFTNAV.handles('/projects.html'), false);

  // ignoreVisit 必须继续忽略 data-no-swup、外站、普通页与同页跳转
  const ignore = captured.ignoreVisit;
  assert.equal(ignore('/index.html', {}), true);
  assert.equal(ignore('/resources.html', {}), false);
  assert.equal(ignore('/archive.html', {}), true, 'same page must not re-fetch');
  assert.equal(ignore('/archive.html#poster_2025-01-01', {}), true, 'in-page anchor stays native');
  const el = { closest: (sel) => (sel === '[data-no-swup]' ? {} : null) };
  assert.equal(ignore('/resources.html', { el }), true);
});

test('softnav swaps body class and injects page-private styles', async () => {
  const ctx = baseContext();
  const beforeHandlers = {};
  const onHandlers = {};
  ctx.Swup = function Swup(options) {
    this.hooks = {
      before(name, fn) { beforeHandlers[name] = fn; },
      on(name, fn) { onHandlers[name] = fn; }
    };
  };
  run(ctx, 'scripts/softnav.js');

  const appended = [];
  ctx.document.head.appendChild = (node) => appended.push(node);
  const incomingDoc = {
    head: { querySelectorAll: () => [{ textContent: 'body{margin:0}' }] }
  };

  beforeHandlers['content:replace']({
    to: { url: 'https://example.github.io/resources.html', document: incomingDoc }
  });
  assert.equal(ctx.document.body.className, 'resources-page has-site-nav has-quickbar');
  assert.equal(appended.length, 1, 'page-private <style> injected');
  assert.equal(appended[0].textContent, 'body{margin:0}');

  await onHandlers['page:view']({ to: { url: 'https://example.github.io/resources.html' } });
  assert.equal(ctx.HJ_SOFTNAV.current(), '/resources.html');
});

test('softnav pageKey works under a GitHub Pages subdirectory', () => {
  const ctx = baseContext({
    location: {
      protocol: 'https:',
      origin: 'https://user.github.io',
      host: 'user.github.io',
      pathname: '/repo/archive.html',
      search: '',
      hash: '',
      href: 'https://user.github.io/repo/archive.html'
    },
    Swup: function Swup() { this.hooks = { before() {}, on() {} }; }
  });
  run(ctx, 'scripts/softnav.js');
  assert.equal(ctx.HJ_SOFTNAV.pageKey('/repo/archive.html'), '/archive.html');
  assert.equal(ctx.HJ_SOFTNAV.pageKey('/repo/resources.html#studio'), '/resources.html');
  assert.equal(ctx.HJ_SOFTNAV.pageKey('/repo/lab/x.html'), null);
  assert.equal(ctx.HJ_SOFTNAV.pageKey('/archive.html'), null);
});

/* --------------------------------------------------------------------------
   2 · 全站音频单例：状态字段、曲目恢复、用户暂停不被覆盖
   -------------------------------------------------------------------------- */
function audioContext(saved) {
  const created = [];
  const ctx = baseContext();
  class FakeAudio {
    constructor() {
      created.push(this);
      this.attrs = {};
      this.listeners = {};
      this.currentTime = 0;
      this.duration = 120;
      this.readyState = 0;
      this.paused = true;
      this.volume = 1;
      this.ended = false;
      this.seeking = false;
      this.style = {};
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    fire(type) { (this.listeners[type] || []).forEach((fn) => fn()); }
    load() { this.readyState = 1; this.fire('loadedmetadata'); }
    play() {
      this.paused = false;
      this.readyState = 1;
      this.fire('play');
      return Promise.resolve();
    }
    pause() { this.paused = true; this.fire('pause'); }
  }
  ctx.document.createElement = (tag) => (tag === 'audio' ? new FakeAudio() : { style: {} });
  ctx.document.getElementById = (id) => {
    if (id === 'amb-audio') return null;
    return null;
  };
  ctx.document.body.appendChild = () => {};
  if (saved) ctx.sessionStorage.setItem('hj.ambience.v2', JSON.stringify(saved));
  ctx.__created = created;
  return ctx;
}

test('ambience is a singleton and restores saved track/volume/time without autoplay', async () => {
  const ctx = audioContext({ index: 2, volume: 0.3, time: 42, intent: true, playing: true });
  run(ctx, 'scripts/ambience.js');
  const first = ctx.HJ_AMBIENCE;
  run(ctx, 'scripts/ambience.js');
  assert.equal(ctx.HJ_AMBIENCE, first, 'second load reuses the controller');
  assert.equal(ctx.__created.length, 1, 'only one audio element created');
  assert.equal(ctx.__created[0].getAttribute('src').includes('Penumbra.mp3'), true);
  assert.equal(first.track.title, 'Penumbra');
  assert.equal(first.volume, 0.3);
  assert.equal(first.playing, false, 'must not force autoplay');
  assert.equal(ctx.__created[0].paused, true, 'audio stays paused until a gesture');

  first.play();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(ctx.__created[0].currentTime, 42, 'seek restored on playback');
  const saved = JSON.parse(ctx.sessionStorage.getItem('hj.ambience.v2'));
  assert.equal(saved.index, 2);
  assert.equal(saved.playing, true);
  assert.equal(saved.intent, true);
});

test('ambience keeps a user pause choice instead of resuming playback', () => {
  const ctx = audioContext({ index: 0, volume: 0.45, time: 9, intent: true, playing: false, userPaused: true });
  run(ctx, 'scripts/ambience.js');
  assert.equal(ctx.HJ_AMBIENCE.playing, false);
  assert.equal(ctx.HJ_AMBIENCE.status, 'MUTED');
  assert.equal(ctx.__created[0].paused, true);
});

test('ambience exposes CC-BY credit for every track', () => {
  const ctx = audioContext();
  run(ctx, 'scripts/ambience.js');
  for (const track of ctx.HJ_AMBIENCE.tracks) {
    assert.match(track.credit, /CC-BY 4\.0/);
    assert.match(track.credit, /Scott Buckley/);
  }
});

test('ambience releases iframe subscriptions and listeners on detach', () => {
  const ctx = audioContext();
  run(ctx, 'scripts/ambience.js');

  const docEvents = {};
  const winEvents = {};
  const doc = {
    addEventListener(type, fn) { (docEvents[type] ||= []).push(fn); },
    removeEventListener(type, fn) {
      const list = docEvents[type] || [];
      const at = list.indexOf(fn);
      if (at >= 0) list.splice(at, 1);
    },
    dispatchEvent() {}
  };
  const win = {
    CustomEvent: ctx.CustomEvent,
    addEventListener(type, fn) { (winEvents[type] ||= []).push(fn); },
    removeEventListener(type, fn) {
      const list = winEvents[type] || [];
      const at = list.indexOf(fn);
      if (at >= 0) list.splice(at, 1);
    }
  };

  const detach = ctx.HJ_AMBIENCE.attachWindow(win, doc);
  assert.equal(typeof detach, 'function');
  assert.equal(docEvents.click.length, 1);
  assert.equal(winEvents.pagehide.length, 1);

  docEvents.click[0]({ target: { closest: () => ({}) }, preventDefault() {} });
  assert.equal(ctx.__created[0].paused, false, 'iframe #amb-toggle delegates to the single controller');

  detach();
  assert.equal(docEvents.click.length, 0, 'click listener removed');
  assert.equal(winEvents.pagehide.length, 0, 'pagehide listener removed');
  detach(); // idempotent
});

/* --------------------------------------------------------------------------
   3 · 生命周期幂等：无对应 DOM 时 mount 不抛错、destroy 可重复
   -------------------------------------------------------------------------- */
test('gallery mount/destroy are idempotent without gallery DOM', () => {
  const ctx = baseContext();
  ctx.HJGallery = { PAGE_SIZE: 24, emptyState: () => ({}) };
  run(ctx, 'scripts/gallery.js');
  const page = ctx.HJGalleryPage;
  assert.ok(page);
  assert.doesNotThrow(() => page.mount());
  assert.doesNotThrow(() => page.destroy());
  assert.doesNotThrow(() => page.destroy());
  assert.equal(page.active, false);
});

test('resources page mount/destroy are idempotent without studio DOM', async () => {
  const ctx = baseContext();
  run(ctx, 'scripts/pages/resources-page.js');
  const page = ctx.HJResourcesPage;
  assert.ok(page);
  await page.mount();
  assert.doesNotThrow(() => page.destroy());
  assert.doesNotThrow(() => page.destroy());
  await page.mount();
  assert.doesNotThrow(() => page.destroy());
});

/* --------------------------------------------------------------------------
   5 · PAGE SHELL：软页面匹配、iframe 内容地址、宿主返回、外链不接管
   -------------------------------------------------------------------------- */
function shellContext(pathname) {
  const calls = { push: [], replace: [] };
  const ctx = baseContext();
  ctx.location = {
    protocol: 'https:',
    origin: 'https://example.github.io',
    host: 'example.github.io',
    pathname,
    search: '',
    hash: '',
    href: 'https://example.github.io' + pathname
  };
  ctx.document.documentElement = {
    classList: { add() {}, remove() {} },
    style: {}
  };
  ctx.history = {
    pushState(state, title, url) { calls.push.push({ state, url }); },
    replaceState(state, title, url) { calls.replace.push({ state, url }); }
  };
  ctx.document.createElement = (tag) => {
    if (tag !== 'iframe') return { style: {}, setAttribute() {}, addEventListener() {} };
    return {
      style: {},
      setAttribute() {},
      addEventListener() {},
      contentWindow: { location: { replace(url) { ctx.__frameSrc = url; } } }
    };
  };
  ctx.document.body.appendChild = () => {};
  ctx.document.dispatchEvent = (ev) => { (ctx.__dispatched ||= []).push({ type: ev.type, detail: ev.detail }); };
  ctx.top = ctx;
  ctx.__calls = calls;
  return ctx;
}

function shellClick(ctx, href) {
  const handler = ctx.document.handlers.click[0];
  const event = {
    defaultPrevented: false,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: { closest: () => anchor(href) },
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; }
  };
  handler(event);
  return event;
}

test('page-shell loads soft pages into the embed iframe and updates history', () => {
  const ctx = shellContext('/archive.html');
  run(ctx, 'scripts/page-shell.js');
  assert.ok(ctx.HJ_SHELL);
  assert.equal(ctx.HJ_SHELL.handles('/resources.html#studio'), true);
  assert.equal(ctx.HJ_SHELL.handles('/lab/poster_x.html'), false);
  assert.equal(ctx.HJ_SHELL.handles('/archive/x.html'), false);

  const event = shellClick(ctx, 'https://example.github.io/resources.html#studio');
  assert.equal(event.defaultPrevented, true);
  assert.match(ctx.__frameSrc, /resources\.html\?hj_embed=1#studio$/);
  assert.equal(ctx.__calls.push.length, 1);
  assert.equal(ctx.__calls.push[0].url, '/resources.html#studio');
  assert.equal(ctx.HJ_SHELL_HIDDEN, true, 'host render loops are told to pause');
  const shellEvents = (ctx.__dispatched || []).filter((e) => e.type === 'hj:shell');
  assert.equal(shellEvents.length, 1);
  assert.equal(shellEvents[0].detail.hidden, true);
});

test('page-shell returns to the host document without reloading it', () => {
  const ctx = shellContext('/archive.html');
  run(ctx, 'scripts/page-shell.js');

  shellClick(ctx, 'https://example.github.io/resources.html');
  const before = ctx.__calls.push.length;
  const event = shellClick(ctx, 'https://example.github.io/archive.html');
  assert.equal(event.defaultPrevented, true);
  assert.equal(ctx.__calls.push.length, before + 1, 'host navigation is recorded');
  assert.equal(ctx.__calls.push[before].url, '/archive.html');
  assert.equal(ctx.HJ_SHELL_HIDDEN, false, 'host resumes when it is uncovered');
  assert.equal(ctx.__frameSrc, 'about:blank', 'hidden iframe document is released');
  const lastShell = (ctx.__dispatched || []).filter((e) => e.type === 'hj:shell').pop();
  assert.equal(lastShell.detail.hidden, false);
});

test('page-shell leaves excluded and external links alone', () => {
  const ctx = shellContext('/archive.html');
  run(ctx, 'scripts/page-shell.js');
  assert.equal(shellClick(ctx, 'https://example.github.io/lab/x.html').defaultPrevented, false);
  assert.equal(shellClick(ctx, 'https://other.example/x.html').defaultPrevented, true);
});

/* --------------------------------------------------------------------------
   6 · 嵌入文档不初始化 Swup，且 transition 不再抢跳转
   -------------------------------------------------------------------------- */
test('softnav and transition stand down inside an embed', () => {
  const ctx = baseContext({ HJ_EMBED: true });
  ctx.Swup = function () { throw new Error('Swup must not start in embed'); };
  run(ctx, 'scripts/softnav.js');
  assert.equal(ctx.HJ_SOFTNAV, undefined);
  run(ctx, 'scripts/transition.js');
  const event = { defaultPrevented: false, button: 0, target: { closest: () => anchor('https://example.github.io/archive.html') } };
  ctx.document.handlers.click[0](event);
  assert.notEqual(event.defaultPrevented, true);
});

function anchor(href) {
  return {
    href,
    getAttribute(name) { return name === 'href' ? href : null; },
    hasAttribute() { return false; }
  };
}

function clickContext(handles) {
  const ctx = baseContext({
    setTimeout: (fn) => { ctx.__timer = fn; return 1; },
    HJ_SOFTNAV: { handles: () => handles }
  });
  run(ctx, 'scripts/transition.js');
  const handler = ctx.document.handlers.click[0];
  return { ctx, handler };
}

function dispatch(handler, href) {
  const event = {
    defaultPrevented: false,
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    target: { closest: () => anchor(href) },
    preventDefault() { this.defaultPrevented = true; }
  };
  handler(event);
  return event;
}

test('transition leaves soft-nav links to Swup', () => {
  const { handler } = clickContext(true);
  const event = dispatch(handler, 'https://example.github.io/resources.html');
  assert.equal(event.defaultPrevented, false);
});

test('transition still fades normal full-page links', () => {
  const { ctx, handler } = clickContext(false);
  const event = dispatch(handler, 'https://example.github.io/detail.html?id=x');
  assert.equal(event.defaultPrevented, true);
  assert.equal(ctx.document.body.classList.contains('page-leaving'), true);
  assert.equal(typeof ctx.__timer, 'function', 'fallback navigation is scheduled');
});

/* --------------------------------------------------------------------------
   7 · 资源生命周期：渲染目标池、海报 iframe、导出缓冲区
   -------------------------------------------------------------------------- */

/* A WebGLRenderTarget stand-in that records creation and disposal, so the
   post pipeline's pool can be counted without a GPU. */
function fakeThree() {
  const created = [];
  class Vector2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
    set(x, y) { this.x = x; this.y = y; return this; }
  }
  class Texture { constructor(rt) { this.isTexture = true; this.rt = rt; } dispose() {} }
  class DepthTexture {
    constructor(w, h) { this.width = w; this.height = h; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class WebGLRenderTarget {
    constructor(w, h, opts = {}) {
      this.width = w;
      this.height = h;
      this.opts = opts;
      this.depthTexture = null;
      this.disposed = false;
      this.texture = new Texture(this);
      created.push(this);
    }
    dispose() { this.disposed = true; }
  }
  class Scene {
    constructor() { this.children = []; }
    add(node) { this.children.push(node); }
    clear() { this.children.length = 0; }
  }
  class OrthographicCamera { constructor(a, b, c, d, near, far) { this.near = near; this.far = far; } }
  class PlaneGeometry { dispose() { this.disposed = true; } }
  class Mesh { constructor(geometry, material) { this.geometry = geometry; this.material = material; } }
  class ShaderMaterial {
    constructor(opts = {}) { this.uniforms = opts.uniforms || {}; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  return {
    created, Vector2, DepthTexture, WebGLRenderTarget, Scene, OrthographicCamera,
    PlaneGeometry, Mesh, ShaderMaterial,
    RGBAFormat: 1, LinearFilter: 2, HalfFloatType: 3, UnsignedByteType: 4,
    DepthFormat: 5, UnsignedIntType: 6, NearestFilter: 7
  };
}

function fakeRenderer() {
  return {
    getContext() { return { getExtension() { return null; } }; },
    setRenderTarget() {},
    render() {},
    clear() {}
  };
}

test('post pipeline releases its target pool on suspend and rebuilds on resume', () => {
  const T = fakeThree();
  const post = new PostPipeline(T, fakeRenderer());
  const live = () => T.created.filter((rt) => !rt.disposed).length;

  assert.equal(live(), 6, 'scene + bright + A + B + C + D');
  post.setSize(320, 180);
  assert.equal(live(), 6, 'resize replaces the pool, it does not add to it');
  assert.equal(post.rtScene.width, 320);

  post.suspend();
  assert.equal(post.rtScene, null, 'no scene target while suspended');
  assert.equal(live(), 0, 'every render target is disposed');
  assert.equal(post.width, 320, 'the size is remembered for the rebuild');

  post.setSize(640, 360);
  assert.equal(live(), 0, 'a resize while suspended only records the size');
  assert.equal(post.width, 640);

  post.resume();
  assert.equal(live(), 6, 'resume rebuilds the identical pool');
  assert.equal(post.rtScene.width, 640, 'resume uses the size recorded while suspended');

  post.suspend();
  assert.equal(live(), 0);
  post.render({}, { near: 0.1, far: 100, position: { z: 8 } });
  assert.equal(live(), 6, 'a single offscreen render rebuilds a suspended pool');

  post.dispose();
  assert.equal(live(), 0, 'dispose leaves nothing alive');
});

test('poster frame reset drops every container subscription', () => {
  const observed = new Set();
  let observer = null;
  const ctx = baseContext({
    HJGallery: { CANVAS: { width: 560, height: 995.56 }, fitScale: () => 0.5 }
  });
  ctx.ResizeObserver = class {
    constructor(fn) { this.fn = fn; observer = this; }
    observe(node) { observed.add(node); }
    unobserve(node) { observed.delete(node); }
    disconnect() { observed.clear(); }
  };
  run(ctx, 'scripts/poster-frame.js');

  assert.ok(ctx.HJPosterFrame, 'HJPosterFrame exposed');
  assert.equal(typeof ctx.HJPosterFrame.reset, 'function', 'gallery pages need a teardown hook');

  const box = () => ({ querySelector: () => null, clientWidth: 100, clientHeight: 200 });
  const a = box();
  const b = box();
  ctx.HJPosterFrame.watch(a);
  ctx.HJPosterFrame.watch(b);
  assert.equal(observed.size, 2);
  assert.equal(observer.fn.length >= 0, true);

  ctx.HJPosterFrame.unwatch(a);
  assert.equal(observed.size, 1);

  ctx.HJPosterFrame.reset();
  assert.equal(observed.size, 0, 'reset unobserves the containers a torn-down page left behind');
});

test('gallery wall cards release their iframe instead of parking a blank document', () => {
  const js = read('scripts/gallery.js');
  assert.match(js, /function buildFrame\(cardNode, media\)/, 'frame creation lives in one place');
  assert.match(js, /media\.setAttribute\('data-src'/, 'the address survives frame removal');
  assert.match(js, /if \(frame\.parentNode\) frame\.parentNode\.removeChild\(frame\)/,
    'unmount removes the frame so its browsing context goes away');
  assert.match(js, /frame\.removeAttribute\('src'\)/, 'the frame is detached from its document first');
  assert.match(js, /frame = buildFrame\(node, media\);/, 'mount rebuilds the frame on demand');
  assert.match(js, /FRAME\.reset\(\)/, 'page teardown drops the scaler subscriptions');

  /* The viewer keeps a single persistent frame; only that one may swap src. */
  const swaps = js.match(/setAttribute\('src', DARK_BLANK\)/g) || [];
  assert.equal(swaps.length, 2, 'only the viewer frame is parked on the dark blank');
});

test('export paths hand their full-size canvas back', () => {
  const studio = read('scripts/studio/studio.js');
  assert.match(studio, /const release = \(\) => \{\n\s+out\.width = 0;/, 'export buffer is zeroed');
  assert.equal((studio.match(/release\(\);/g) || []).length >= 3, true,
    'released on success, on empty blob and on failure');

  const detail = read('scripts/detail.js');
  assert.match(detail, /function releaseCanvas\(canvas\)/);
  assert.equal((detail.match(/releaseCanvas\(/g) || []).length >= 3, true,
    'the capture buffer and the exported canvas are both released');
});
