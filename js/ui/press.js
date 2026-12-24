// Press and hold (touch), right-click (mouse) and, optionally, swipe sideways (touch) on rows inside a container.
const LONG_PRESS = 450;  // ms
const MOVE_LIMIT = 10;   // px a finger may drift during a long press
const SWIPE_AT = 56;     // px sideways that counts as a swipe
const SWIPE_MAX = 76;
const EDGE = 24;         // the screen edge belongs to the system's own back gesture

/**
 * find(event) → the row, or null.  open(row, { x, y } | null) → show its menu (null: opened from the keyboard).
 * swipe: { can(row, dir), run(row, dir), at?, max? }  dir: 'right' or 'left'. The row gets the classes swiping, swipe-<dir> and,
 * once far enough, swipe-ready.
 */
export function attachPress(root, { find, open, swipe }) {
  let press = null;
  let used = false; // the finger already did something, so lifting it must not also click

  const settle = (node) => {
    node.classList.remove('swiping', 'swipe-ready', 'swipe-left', 'swipe-right');
    node.style.removeProperty('--swipe');
  };
  const end = () => {
    if (!press) return;
    clearTimeout(press.timer);
    press.node.classList.remove('pressing');
    if (press.swiping) settle(press.node);
    press = null;
  };

  root.addEventListener('pointerdown', (e) => {
    end();
    used = false;
    const node = e.pointerType !== 'mouse' && e.isPrimary && find(e);
    if (!node) return;
    const at = { x: e.clientX, y: e.clientY };
    node.classList.add('pressing');
    press = { node, ...at, dx: 0, swiping: null, timer: setTimeout(() => { end(); used = true; navigator.vibrate?.(10); open(node, at); }, LONG_PRESS) };
  });
  root.addEventListener('pointermove', (e) => {
    if (!press || !e.isPrimary) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (press.swiping) {
      press.dx = press.swiping === 'left' ? -dx : dx; // how far in its own direction
      const ready = press.dx >= (swipe.at ?? SWIPE_AT);
      if (ready && !press.node.classList.contains('swipe-ready')) navigator.vibrate?.(8);
      press.node.classList.toggle('swipe-ready', ready);
      press.node.style.setProperty('--swipe', `${Math.min(swipe.max ?? SWIPE_MAX, Math.max(0, press.dx)) * (press.swiping === 'left' ? -1 : 1)}px`);
      return;
    }
    if (Math.hypot(dx, dy) <= MOVE_LIMIT) return;
    const dir = dx > 0 ? 'right' : 'left';
    const clear = press.x > EDGE && press.x < innerWidth - EDGE;
    if (swipe && Math.abs(dx) > Math.abs(dy) * 1.5 && clear && swipe.can(press.node, dir)) {
      clearTimeout(press.timer);
      press.node.classList.remove('pressing');
      press.node.classList.add('swiping', `swipe-${dir}`);
      press.swiping = dir;
      used = true;
    } else end();
  });
  root.addEventListener('pointerup', () => {
    const done = press?.swiping && press.dx >= (swipe.at ?? SWIPE_AT) ? [press.node, press.swiping] : null;
    end();
    if (done) swipe.run(...done);
    if (used) setTimeout(() => { used = false; }, 50); // the click, if any, has come by now
  });
  root.addEventListener('pointercancel', end);
  root.addEventListener('scroll', end, { passive: true, capture: true });
  root.addEventListener('click', (e) => {
    if (!used) return;
    used = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  root.addEventListener('contextmenu', (e) => {
    const node = find(e);
    if (!node || e.shiftKey || String(getSelection())) return; // Shift, or selected text: the browser's own menu
    e.preventDefault();
    if (e.pointerType && e.pointerType !== 'mouse') return; // Android's own long press; the timer above handles it
    end();
    open(node, e.button === 2 || e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : null);
  });
}
