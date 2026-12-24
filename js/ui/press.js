// Press and hold (touch), right-click (mouse) and, optionally, swipe right (touch) on rows inside a container.
const LONG_PRESS = 450;  // ms
const MOVE_LIMIT = 10;   // px a finger may drift during a long press
const SWIPE_AT = 56;     // px to the right that counts as a swipe
const SWIPE_MAX = 76;
const EDGE = 24;         // the screen edge belongs to the system's own back gesture

/**
 * find(event) → the row, or null.  open(row, { x, y } | null) → show its menu (null: opened from the keyboard).
 * swipe: { can(row), run(row) }
 */
export function attachPress(root, { find, open, swipe }) {
  let press = null;
  let used = false; // the finger already did something, so lifting it must not also click

  const settle = (node) => {
    node.classList.remove('swiping', 'swipe-ready');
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
    press = { node, ...at, dx: 0, swiping: false, timer: setTimeout(() => { end(); used = true; navigator.vibrate?.(10); open(node, at); }, LONG_PRESS) };
  });
  root.addEventListener('pointermove', (e) => {
    if (!press || !e.isPrimary) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (press.swiping) {
      press.dx = dx;
      const ready = dx >= SWIPE_AT;
      if (ready && !press.node.classList.contains('swipe-ready')) navigator.vibrate?.(8);
      press.node.classList.toggle('swipe-ready', ready);
      press.node.style.setProperty('--swipe', `${Math.min(SWIPE_MAX, Math.max(0, dx))}px`);
      return;
    }
    if (Math.hypot(dx, dy) <= MOVE_LIMIT) return;
    if (swipe && dx > 0 && dx > Math.abs(dy) * 1.5 && press.x > EDGE && swipe.can(press.node)) {
      clearTimeout(press.timer);
      press.node.classList.remove('pressing');
      press.node.classList.add('swiping');
      press.swiping = true;
      used = true;
    } else end();
  });
  root.addEventListener('pointerup', () => {
    const done = press?.swiping && press.dx >= SWIPE_AT ? press.node : null;
    end();
    if (done) swipe.run(done);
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
