// One tab at a time. Uses the Web Locks API (no race when two tabs open at once);
// falls back to a BroadcastChannel handshake in browsers without it.
const NAME = 'practice-chat';
const hold = () => new Promise(() => {}); // keep the lock until the page goes away

/**
 * Resolves { ok: true } when this tab owns the app, or { ok: false, take } when another tab does.
 * onLost(take) fires later if another tab takes over ("Use here"); take() grabs it back.
 * take() steals the lock and resolves once this tab owns it.
 */
export function acquireTab(onLost) {
  if (navigator.locks?.request) {
    const steal = () => new Promise((granted) => { navigator.locks.request(NAME, { steal: true }, () => { granted(); return hold(); }); });
    return new Promise((resolve) => {
      navigator.locks.request(NAME, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve({ ok: false, take: steal });
          return undefined;
        }
        resolve({ ok: true });
        return hold();
      }).catch((e) => { if (e?.name === 'AbortError') onLost(steal); });
    });
  }
  return broadcastFallback(onLost);
}

function broadcastFallback(onLost) {
  if (typeof BroadcastChannel === 'undefined') return Promise.resolve({ ok: true });
  const ch = new BroadcastChannel(NAME);
  const born = performance.timeOrigin + performance.now();
  let owner = false;
  return new Promise((resolve) => {
    let decided = false;
    const decide = (ok) => {
      if (decided) return;
      decided = true;
      owner = ok;
      resolve(ok ? { ok } : { ok, take: () => { ch.postMessage({ type: 'take' }); return Promise.resolve(); } });
    };
    ch.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'hello' && (owner || (!decided && m.born > born))) ch.postMessage({ type: 'here' });
      else if (m.type === 'here' && !decided) decide(false);
      else if (m.type === 'take' && owner) { owner = false; onLost(() => { ch.postMessage({ type: 'take' }); return Promise.resolve(); }); }
    };
    ch.postMessage({ type: 'hello', born });
    setTimeout(() => decide(true), 150);
  });
}
