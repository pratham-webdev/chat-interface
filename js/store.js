// Minimal state container: update() mutates a shallow copy, subscribers are notified once per microtask.
export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  let queued = false;
  const flush = () => {
    queued = false;
    for (const fn of [...subs]) {
      try { fn(state); } catch (e) { console.error(e); }
    }
  };
  return {
    getState: () => state,
    update(fn) {
      const draft = { ...state };
      fn(draft);
      state = draft;
      if (!queued) { queued = true; queueMicrotask(flush); }
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}
