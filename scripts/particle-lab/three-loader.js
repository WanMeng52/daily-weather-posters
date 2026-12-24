/* ==========================================================================
   three-loader.js — patient, single-flight loader for the vendored Three.js
   --------------------------------------------------------------------------
   v9012 — Three.js is the heaviest download on the Christmas stage (~1.27 MB
   raw from GitHub Pages). The old 9 s Promise.race rejected slow but healthy
   connections, and because a pending dynamic import cannot be cancelled the
   page stayed failed even after the module arrived.

   Here the SAME import is awaited for a generous budget while progress is
   reported, so a slow network keeps the stage loading instead of failing.
   Only a real rejection (offline, HTTP/DNS failure) starts a second request,
   with a fresh query because a failed module-map entry is sticky per document.
   ========================================================================== */

export const THREE_LOAD_BUDGET_MS = 60000;
export const THREE_LOAD_HEARTBEAT_MS = 4000;
export const THREE_LOAD_ATTEMPTS = 2;

function defaultWait(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

function defaultImport(url) {
  return import(url);
}

export function createThreeLoader(options = {}) {
  if (!options.localUrl) throw new Error('THREE_LOCAL_URL_REQUIRED');
  const localUrl = String(options.localUrl);
  const budgetMs = options.budgetMs > 0 ? options.budgetMs : THREE_LOAD_BUDGET_MS;
  const heartbeatMs = options.heartbeatMs > 0 ? options.heartbeatMs : THREE_LOAD_HEARTBEAT_MS;
  const attempts = Math.max(1, Math.floor(options.attempts || THREE_LOAD_ATTEMPTS));
  const now = options.now || (() => Date.now());
  const wait = options.wait || defaultWait;
  const importModule = options.importModule || defaultImport;

  let pending = null;

  /* One dynamic import. A pending import cannot be aborted, so never start a
     duplicate download just to reset a timer: keep awaiting this request and
     only leave early on a real rejection or when the shared budget is spent. */
  async function importWithin(url, limitMs, onProgress) {
    const startedAt = now();
    let outcome = null;
    const imported = Promise.resolve(importModule(url));
    imported.then(
      (mod) => { outcome = { mod }; },
      (error) => { outcome = { error }; }
    );
    while (!outcome) {
      const elapsed = now() - startedAt;
      const remaining = limitMs - elapsed;
      if (remaining <= 0) throw new Error('THREE_LOAD_TIMEOUT');
      if (typeof onProgress === 'function') {
        try { onProgress(elapsed); } catch (err) { /* progress is optional */ }
      }
      const slice = Math.min(remaining, heartbeatMs);
      await Promise.race([imported.then(() => undefined, () => undefined), wait(slice)]);
    }
    if (outcome.error) throw outcome.error;
    return outcome.mod;
  }

  async function run(onProgress) {
    const startedAt = now();
    let lastError = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const remaining = budgetMs - (now() - startedAt);
      if (remaining <= 0) break;
      let url = localUrl;
      if (attempt > 1) {
        /* The first attempt keeps the exact preloaded URL. A retry gets a
           fresh query; a failed module-map entry is sticky per document. */
        const retryUrl = new URL(localUrl);
        retryUrl.searchParams.set('threeRetry', attempt + '-' + now());
        url = retryUrl.href;
      }
      try {
        const mod = await importWithin(url, remaining, (elapsedMs) => {
          if (typeof onProgress !== 'function') return;
          try { onProgress({ attempt, elapsedMs, totalMs: now() - startedAt }); } catch (err) { /* optional */ }
        });
        if (mod && mod.WebGLRenderer && mod.Scene) return mod;
        lastError = new Error('THREE_MODULE_INCOMPLETE');
        break;
      } catch (err) {
        lastError = err;
        /* A timeout already consumed the whole budget; a rejected fetch gets
           a fresh attempt to recover from a transient network failure. */
        if (err && err.message === 'THREE_LOAD_TIMEOUT') break;
      }
    }
    throw new Error('THREE_LOCAL_LOAD_FAILED: ' + (lastError && lastError.message ? lastError.message : lastError || 'UNKNOWN'));
  }

  /* Single flight: concurrent callers (e.g. the stage and a later retry) share
     one request. A final failure is never cached, so a later call may try again. */
  function loadThree(onProgress) {
    if (!pending) {
      const current = run(onProgress);
      pending = current;
      current.catch(() => { if (pending === current) pending = null; });
    }
    return pending;
  }

  return { loadThree };
}
