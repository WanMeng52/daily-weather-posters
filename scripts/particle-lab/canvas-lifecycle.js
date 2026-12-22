/* ==========================================================================
   HJ.FORM V8.2.3 · fresh WebGL canvas mounting for model switches
   --------------------------------------------------------------------------
   ParticleEngine.dispose() releases the WebGL context with forceContextLoss().
   A context that has been force-lost can never be revived, so reusing the same
   <canvas> for the next engine yields a dead context (Three.js then fails with
   "Cannot read properties of null (reading 'alpha')"). A model switch must
   therefore mount a NEW canvas, keep the old one alive until the new engine is
   ready, and only then dispose the old engine. If the new engine fails, the
   old canvas and engine are restored untouched.
   ========================================================================== */

export function mountFreshCanvas(oldCanvas, newCanvas, options) {
  if (!oldCanvas || !oldCanvas.parentNode || !newCanvas) {
    throw new Error('CANVAS_MOUNT_INVALID');
  }
  const parent = oldCanvas.parentNode;
  const previous = {
    id: oldCanvas.id,
    visibility: oldCanvas.style ? oldCanvas.style.visibility : '',
    ariaHidden: oldCanvas.getAttribute ? oldCanvas.getAttribute('aria-hidden') : null
  };
  const id = oldCanvas.id || 'field-canvas';
  oldCanvas.removeAttribute('id');
  const keepOldVisible = !!(options && options.keepOldVisible);
  if (!keepOldVisible && oldCanvas.style) oldCanvas.style.visibility = 'hidden';
  if (oldCanvas.setAttribute) oldCanvas.setAttribute('aria-hidden', 'true');
  newCanvas.id = id;
  if (newCanvas.removeAttribute) newCanvas.removeAttribute('aria-hidden');
  parent.insertBefore(newCanvas, oldCanvas);

  let state = 'mounted';
  return {
    canvas: newCanvas,
    get state() { return state; },
    commit() {
      if (state !== 'mounted') return false;
      state = 'committed';
      if (typeof oldCanvas.remove === 'function') oldCanvas.remove();
      else if (parent.removeChild) parent.removeChild(oldCanvas);
      return true;
    },
    restore() {
      if (state !== 'mounted') return false;
      state = 'restored';
      if (typeof newCanvas.remove === 'function') newCanvas.remove();
      else if (parent.removeChild) parent.removeChild(newCanvas);
      newCanvas.removeAttribute && newCanvas.removeAttribute('id');
      if (previous.id) oldCanvas.id = previous.id;
      if (oldCanvas.style) oldCanvas.style.visibility = previous.visibility;
      if (oldCanvas.setAttribute && previous.ariaHidden != null) {
        oldCanvas.setAttribute('aria-hidden', previous.ariaHidden);
      } else if (oldCanvas.removeAttribute) {
        oldCanvas.removeAttribute('aria-hidden');
      }
      return true;
    }
  };
}
