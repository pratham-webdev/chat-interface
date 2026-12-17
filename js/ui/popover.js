// Small anchored menu. Fixed-positioned so scrolling containers never clip it.
import { h, avatarEl } from './dom.js';
import { icon } from './icons.js';

let current = null;

export function closePopover() {
  if (!current) return;
  const { el, cleanup, anchor, onClose } = current;
  current = null;
  const hadFocus = el.contains(document.activeElement);
  cleanup();
  // Return focus before onClose, which may hide the anchor (e.g. a hover toolbar).
  if (hadFocus && anchor?.isConnected) anchor.focus?.({ preventScroll: true });
  el.remove();
  onClose?.();
}

/**
 * items: [{ label, onSelect, avatar?: entity, icon?: name, checked?, danger?, disabled? } | 'sep']
 * opts:  { title?, align?: 'start'|'end', onClose? }
 */
export function openPopover(anchor, items, opts = {}) {
  const wasSame = current?.anchor === anchor;
  closePopover();
  if (wasSame) return; // clicking the trigger again toggles it closed

  const buttons = [];
  const el = h('div', { class: 'pop', role: 'menu', 'aria-label': opts.title || 'Menu' },
    opts.title ? h('div', { class: 'pop-h' }, opts.title) : null,
    items.map((it) => {
      if (it === 'sep') return h('div', { class: 'pop-sep', role: 'separator' });
      const b = h('button', {
        class: `pop-i${it.checked ? ' on' : ''}${it.danger ? ' danger' : ''}`,
        role: 'menuitem', type: 'button', disabled: !!it.disabled,
        onclick: (e) => { e.stopPropagation(); closePopover(); it.onSelect?.(); },
      },
      it.avatar ? avatarEl(it.avatar, 'xs') : it.icon ? icon(it.icon, 17) : null,
      h('span', { class: 'pop-l' }, it.label),
      it.checked ? h('span', { class: 'ck' }, icon('check', 16)) : null);
      buttons.push(b);
      return b;
    }));
  document.body.append(el);

  // Position: below the anchor if it fits, otherwise above; clamp to the viewport.
  const r = anchor.getBoundingClientRect();
  const pw = el.offsetWidth;
  const ph = el.offsetHeight;
  const vw = innerWidth;
  const vh = innerHeight;
  let left = opts.align === 'start' ? r.left : r.right - pw;
  left = Math.min(Math.max(8, left), vw - pw - 8);
  let top = r.bottom + 6;
  if (top + ph > vh - 8 && r.top - ph - 6 >= 8) top = r.top - ph - 6;
  top = Math.min(Math.max(8, top), vh - ph - 8);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;

  const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePopover(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const enabled = buttons.filter((b) => !b.disabled);
      const i = enabled.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % enabled.length : (i - 1 + enabled.length) % enabled.length;
      enabled[next]?.focus();
    }
    if (e.key === 'Tab') closePopover();
  };
  const onWin = () => closePopover();
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', onWin);
  addEventListener('blur', onWin);

  current = {
    el, anchor, onClose: opts.onClose,
    cleanup() {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      removeEventListener('resize', onWin);
      removeEventListener('blur', onWin);
    },
  };
  (buttons.find((b) => b.classList.contains('on') && !b.disabled) || buttons.find((b) => !b.disabled))?.focus({ preventScroll: true });
  return el;
}
