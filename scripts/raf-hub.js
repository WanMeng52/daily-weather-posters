/* HJ.FORM — one native rAF rail per document.
   All animation consumers share the same frame and pause together while the
   tab is hidden, the page-shell iframe is open, or the host is covered. */
(function () {
  if (window.HJ_RAF) return;

  var nativeRaf = typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame.bind(window)
    : function (fn) { return window.setTimeout(function () { fn(Date.now()); }, 16); };
  var nativeCancel = typeof window.cancelAnimationFrame === 'function'
    ? window.cancelAnimationFrame.bind(window)
    : function (id) { window.clearTimeout(id); };
  var queue = new Map();
  var nativeId = 0;
  var nextId = 0;
  var parked = false;

  function blocked() {
    var root = document.documentElement;
    return document.hidden || window.HJ_SHELL_HIDDEN === true ||
      !!(root && root.classList && root.classList.contains('hj-frame-open'));
  }

  function schedule() {
    if (nativeId || parked || !queue.size || blocked()) return;
    nativeId = nativeRaf(pump);
  }

  function pump(timestamp) {
    nativeId = 0;
    if (blocked()) { parked = true; return; }
    var batch = queue;
    queue = new Map();
    batch.forEach(function (fn) {
      try { fn(timestamp); } catch (err) {
        /* One failing consumer must not starve the others. */
        window.setTimeout(function () { throw err; }, 0);
      }
    });
    schedule();
  }

  function request(fn) {
    if (typeof fn !== 'function') throw new TypeError('rAF callback must be a function');
    var id = ++nextId;
    queue.set(id, fn);
    schedule();
    return id;
  }

  function cancel(id) {
    queue.delete(id);
  }

  function park() {
    if (nativeId) nativeCancel(nativeId);
    nativeId = 0;
    parked = true;
  }

  function sync() {
    if (blocked()) { park(); return; }
    parked = false;
    schedule();
  }

  window.requestAnimationFrame = request;
  window.cancelAnimationFrame = cancel;
  window.HJ_RAF = {
    request: request,
    cancel: cancel,
    pendingCount: function () { return queue.size; },
    isPaused: blocked
  };

  document.addEventListener('visibilitychange', sync);
  document.addEventListener('hj:shell', sync);
  window.addEventListener('pageshow', sync);
  window.addEventListener('pagehide', park);
  sync();
})();
