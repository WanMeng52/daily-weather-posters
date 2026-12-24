import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import {
  createThreeLoader,
  THREE_LOAD_BUDGET_MS,
  THREE_LOAD_HEARTBEAT_MS
} from '../scripts/particle-lab/three-loader.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

const MODULE = { WebGLRenderer: function WebGLRenderer() {}, Scene: function Scene() {} };
const LOCAL = 'https://example.test/daily-weather-posters/vendor/three/three.module.js?v=8818';

/* Deterministic scheduler: `wait` parks until the test advances one heartbeat,
   so a 60 s budget is exercised without real seconds passing. */
function makeHarness(importModule) {
  let clock = 0;
  let resume = null;
  const progress = [];
  const loader = createThreeLoader({
    localUrl: LOCAL,
    importModule,
    now: () => clock,
    wait: (ms) => {
      clock += ms;
      return new Promise((resolve) => { resume = resolve; });
    }
  });
  async function tick() {
    const fn = resume;
    resume = null;
    assert.equal(typeof fn, 'function', 'loader should be waiting for a heartbeat');
    fn();
    await Promise.resolve();
    await Promise.resolve();
  }
  async function drain(promise) {
    for (let i = 0; i < 64 && resume; i += 1) await tick();
    return promise;
  }
  return { loader, progress, tick, drain, clock: () => clock };
}

function deferred() {
  let resolveFn;
  let rejectFn;
  const promise = new Promise((resolve, reject) => { resolveFn = resolve; rejectFn = reject; });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

test('defaults leave a slow GitHub Pages connection enough time', () => {
  assert.equal(THREE_LOAD_BUDGET_MS, 60000);
  assert.equal(THREE_LOAD_HEARTBEAT_MS, 4000);
});

test('an import that takes 36 s still resolves, with progress and no duplicate download', async () => {
  const request = deferred();
  const calls = [];
  const h = makeHarness((url) => { calls.push(url); return request.promise; });
  const reports = [];
  const pending = h.loader.loadThree((info) => reports.push(info));

  assert.deepEqual(calls, [LOCAL], 'first attempt uses the exact preloadable URL');
  assert.equal(reports[0].elapsedMs, 0);

  /* The old 9 s race failed here. Eight heartbeats put the clock at 36 s. */
  for (let i = 0; i < 8; i += 1) {
    assert.equal(h.clock(), (i + 1) * 4000);
    await h.tick();
  }
  assert.equal(h.clock(), 36000);
  assert.equal(calls.length, 1, 'a slow import must never start a second request');

  request.resolve(MODULE);
  const mod = await pending;
  assert.equal(mod, MODULE);
  assert.equal(calls.length, 1);

  const elapsed = reports.map((r) => r.elapsedMs);
  assert.deepEqual(elapsed, [0, 4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000]);
  assert.ok(reports.every((r) => r.attempt === 1 && typeof r.totalMs === 'number'));
});

test('an import that never settles times out once after the full 60 s budget', async () => {
  const calls = [];
  const h = makeHarness((url) => { calls.push(url); return new Promise(() => {}); });
  const reports = [];
  const pending = h.loader.loadThree((info) => reports.push(info));
  const error = await h.drain(pending.then(() => null, (err) => err));

  assert.ok(error instanceof Error);
  assert.equal(error.message, 'THREE_LOCAL_LOAD_FAILED: THREE_LOAD_TIMEOUT');
  assert.equal(h.clock(), 60000);
  assert.deepEqual(calls, [LOCAL], 'a timeout keeps waiting on the same request rather than retrying');
  assert.equal(reports.length, 15, 'progress every 4 s: 0 … 56 s');
  assert.equal(reports[reports.length - 1].elapsedMs, 56000);
});

test('a transient rejection retries once with a fresh query and shares the budget', async () => {
  const calls = [];
  let attempts = 0;
  const h = makeHarness((url) => {
    calls.push(url);
    attempts += 1;
    if (attempts === 1) return Promise.reject(new Error('Failed to fetch dynamically imported module'));
    return Promise.resolve(MODULE);
  });
  const reports = [];
  const mod = await h.loader.loadThree((info) => reports.push(info));

  assert.equal(mod, MODULE);
  assert.equal(calls.length, 2);
  assert.equal(calls[0], LOCAL);
  const retry = new URL(calls[1]);
  assert.equal(retry.origin + retry.pathname, new URL(LOCAL).origin + new URL(LOCAL).pathname);
  assert.equal(retry.searchParams.get('v'), '8818');
  assert.equal(retry.searchParams.get('threeRetry'), '2-4000');
  assert.ok(reports.some((r) => r.attempt === 2));
});

test('two rejected attempts surface the real cause and are not cached forever', async () => {
  let calls = 0;
  let healthy = false;
  const h = makeHarness(() => {
    calls += 1;
    return healthy ? Promise.resolve(MODULE) : Promise.reject(new Error('net::ERR_CONNECTION_RESET'));
  });
  const first = await h.loader.loadThree().then(() => null, (err) => err);
  assert.equal(first.message, 'THREE_LOCAL_LOAD_FAILED: net::ERR_CONNECTION_RESET');
  assert.equal(calls, 2, 'a rejected attempt is retried once');

  healthy = true;
  const second = await h.loader.loadThree();
  assert.equal(second, MODULE, 'a later call may try again after the failure');
  assert.equal(calls, 3);
});

test('an incomplete module is rejected as such without retrying', async () => {
  let calls = 0;
  const h = makeHarness(() => { calls += 1; return Promise.resolve({}); });
  const error = await h.loader.loadThree().then(() => null, (err) => err);
  assert.equal(error.message, 'THREE_LOCAL_LOAD_FAILED: THREE_MODULE_INCOMPLETE');
  assert.equal(calls, 1);
});

test('concurrent callers share one request and a thrown progress callback is harmless', async () => {
  const request = deferred();
  let calls = 0;
  const h = makeHarness(() => { calls += 1; return request.promise; });
  const a = h.loader.loadThree(() => { throw new Error('UI callback failed'); });
  const b = h.loader.loadThree(() => {});
  assert.equal(calls, 1);
  request.resolve(MODULE);
  assert.equal(await a, MODULE);
  assert.equal(await b, MODULE);
  assert.equal(calls, 1);
});

test('christmas page wiring keeps a generous loader, honest progress and preload', () => {
  const engine = read('scripts/particle-lab/engine.js');
  const page = read('scripts/particle-lab/christmas-page.js');
  const html = read('christmas.html');

  assert.doesNotMatch(engine, /timeout\(9000\)/);
  assert.match(engine, /const \{ loadThree \} = createThreeLoader\(\{ localUrl: THREE_LOCAL \}\);/);
  assert.match(engine, /phase:\s*'three'/);
  assert.match(engine, /import \{ createThreeLoader \} from '\.\/three-loader\.js\?v=9012';/);

  assert.match(html, /<link rel="modulepreload" href="vendor\/three\/three\.module\.js\?v=8818">/);
  const moduleSrc = html.match(/scripts\/particle-lab\/christmas-page\.js\?v=(\d+)/)[1];
  assert.match(page, new RegExp(`^import \\{ ParticleEngine \\} from '\\./engine\\.js\\?v=${moduleSrc}';`, 'm'));

  assert.match(page, /status\.state === 'loading' && status\.phase === 'three'/);
  assert.match(page, /loadingEngine:/);
  assert.match(page, /loadingSlow:/);

  /* The lazy sleigh loader must reuse the very same Three.js module instance
     as the engine, otherwise a second 1.27 MB copy is downloaded and warns. */
  const gltf = read('vendor/three/GLTFLoader.js');
  const geometryUtils = read('vendor/three/BufferGeometryUtils.js');
  assert.match(engine, /import\('\.\.\/\.\.\/vendor\/three\/GLTFLoader\.js\?v=9012'\)/);
  assert.match(gltf, /from '\.\/three\.module\.js\?v=8818';/);
  assert.match(gltf, /from '\.\/BufferGeometryUtils\.js\?v=9012';/);
  assert.match(geometryUtils, /from '\.\/three\.module\.js\?v=8818';/);
  assert.doesNotMatch(gltf, /from '\.\/three\.module\.js';/, 'GLTFLoader must not import an unversioned second Three');
  assert.doesNotMatch(geometryUtils, /from '\.\/three\.module\.js';/, 'BufferGeometryUtils must not import an unversioned second Three');
});
