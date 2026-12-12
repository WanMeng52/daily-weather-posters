/**
 * HJ-POSTER STUDIO · bounded undo / redo history (pure)
 *
 * Snapshots are plain serialisable objects, cloned on the way in and out so a
 * later mutation of the live state can never rewrite history. The studio calls
 * push() once per *finished* gesture (slider release, colour change, preset,
 * undoable action), which is what makes a continuous drag a single step.
 */

export const DEFAULT_HISTORY_LIMIT = 30;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createHistory(limit) {
  const max = Math.max(1, Math.floor(Number(limit)) || DEFAULT_HISTORY_LIMIT);
  let entries = [];
  let index = -1;

  function clear() {
    entries = [];
    index = -1;
  }

  /** Record a snapshot; identical to the current head means no new step. */
  function push(snapshot) {
    let json;
    try {
      json = JSON.stringify(snapshot);
    } catch (err) {
      return false;
    }
    if (json == null) return false;
    if (index >= 0 && JSON.stringify(entries[index]) === json) return false;
    if (index < entries.length - 1) entries = entries.slice(0, index + 1);
    entries.push(JSON.parse(json));
    if (entries.length > max) entries = entries.slice(entries.length - max);
    index = entries.length - 1;
    return true;
  }

  function undo() {
    if (index <= 0) return null;
    index -= 1;
    return clone(entries[index]);
  }

  function redo() {
    if (index >= entries.length - 1) return null;
    index += 1;
    return clone(entries[index]);
  }

  function reset(snapshot) {
    clear();
    return push(snapshot);
  }

  return {
    push,
    undo,
    redo,
    reset,
    clear,
    canUndo: () => index > 0,
    canRedo: () => index >= 0 && index < entries.length - 1,
    size: () => entries.length,
    limit: () => max
  };
}
