// One tab at a time. A newer tab finds an older one via BroadcastChannel and locks itself;
// "Use here" (take) asks the other tab to lock instead.
export function startTabGuard(onLocked) {
  if (typeof BroadcastChannel === 'undefined') return { take() {} };
  const ch = new BroadcastChannel('practice-chat');
  let locked = false;
  const lock = () => {
    if (locked) return;
    locked = true;
    onLocked();
  };
  ch.onmessage = (e) => {
    const type = e.data && e.data.type;
    if (locked) return;
    if (type === 'hello') ch.postMessage({ type: 'here' });
    else if (type === 'here' || type === 'take') lock();
  };
  ch.postMessage({ type: 'hello' });
  return { take() { ch.postMessage({ type: 'take' }); } };
}
