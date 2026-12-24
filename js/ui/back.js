// The phone's Back button (or gesture) closes the topmost thing that is open: a menu, a dialog,
// the emoji picker, then the chat itself. Only from the chat list does Back leave the app.
//
// Each open layer owns one browser history entry. Layers open and close freely, and the history
// is brought in line a moment later, so a menu that opens a dialog reuses one entry.
const NARROW = '(max-width: 719.98px)';
const uses = matchMedia(`${NARROW}, (pointer: coarse)`);

const layers = [];
let depth = Number(history.state?.pcDepth) || 0; // how many of our entries are behind us
let travelling = false;
let queued = false;

/** Register something Back should close. Returns release(), to call when it closes some other way. */
export function pushLayer(close) {
  if (!uses.matches) return () => {};
  const layer = { close };
  layers.push(layer);
  queue();
  return () => {
    const i = layers.indexOf(layer);
    if (i < 0) return;
    layers.splice(i, 1);
    queue();
  };
}

function queue() {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; sync(); }, 0);
}

function sync() {
  if (travelling) return; // popstate will call back
  if (depth > layers.length) {
    travelling = true;
    history.go(layers.length - depth);
  } else {
    while (depth < layers.length) history.pushState({ pcDepth: ++depth }, '');
  }
}

addEventListener('popstate', (e) => {
  depth = Number(e.state?.pcDepth) || 0;
  if (travelling) travelling = false; // our own clean-up, nothing to close
  else {
    while (layers.length > depth) {
      const { close } = layers.pop();
      try { close(); } catch (err) { console.error(err); }
    }
  }
  queue();
});

/** Keep one layer open while the phone layout is showing a chat. */
export function trackChatView(store, actions) {
  const narrow = matchMedia(NARROW);
  let release = null;
  const update = () => {
    const open = narrow.matches && store.getState().view === 'chat';
    if (open && !release) release = pushLayer(() => { release = null; actions.back(); });
    else if (!open && release) { release(); release = null; }
  };
  narrow.addEventListener('change', update);
  store.subscribe(update);
  update();
}
