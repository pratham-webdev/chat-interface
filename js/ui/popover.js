// Small anchored menu. Fixed-positioned so scrolling containers never clip it.
import { h, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { pushLayer } from './back.js';

let current = null;

export function closePopover() {
  if (!current) return;
  const { el, cleanup, anchor, onClose, release } = current;
  current = null;
  release();
  const hadFocus = el.contains(document.activeElement);
  cleanup();
  // Return focus before onClose, which may hide the anchor (e.g. a hover toolbar).
  if (hadFocus && anchor?.isConnected) anchor.focus?.({ preventScroll: true });
  el.remove();
  onClose?.();
}

/**
 * items: [{ label, onSelect, avatar?: entity, icon?: name, checked?, danger?, disabled? } | 'sep']
 * opts:  { title?, quick?: [{ char | icon, label, on?, onSelect }] (a row of emoji on top), align?: 'start'|'end', at?: { x, y }, onClose? }  (at: open at a point, e.g. where you right-clicked)
 */
export function openPopover(anchor, items, opts = {}) {
  const wasSame = current?.anchor === anchor;
  closePopover();
  if (wasSame) return; // clicking the trigger again toggles it closed

  const buttons = [];
  const quick = (opts.quick || []).map((it) => h('button', {
    class: `pop-q${it.on ? ' on' : ''}`, role: 'menuitem', type: 'button', title: it.label, 'aria-label': it.label,
    onclick: (e) => { e.stopPropagation(); closePopover(); it.onSelect(); },
  }, it.char || icon(it.icon, 20)));
  buttons.push(...quick);
  const el = h('div', { class: 'pop', role: 'menu', 'aria-label': opts.title || 'Menu' },
    opts.title ? h('div', { class: 'pop-h' }, opts.title) : null,
    quick.length ? h('div', { class: 'pop-quick' }, quick) : null,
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
  const r = opts.at
    ? { left: opts.at.x, right: opts.at.x, top: opts.at.y, bottom: opts.at.y }
    : anchor.getBoundingClientRect();
  const pw = el.offsetWidth;
  const ph = el.offsetHeight;
  const vw = innerWidth;
  const vh = innerHeight;
  let left = opts.align === 'start' || opts.at ? r.left : r.right - pw;
  left = Math.min(Math.max(8, left), vw - pw - 8);
  let top = r.bottom + 6;
  if (top + ph > vh - 8 && r.top - ph - 6 >= 8) top = r.top - ph - 6;
  top = Math.min(Math.max(8, top), vh - ph - 8);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;

  const onDown = (e) => { if (!el.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePopover(); return; }
    const sideways = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && quick.includes(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || sideways) {
      e.preventDefault();
      const enabled = buttons.filter((b) => !b.disabled);
      const i = enabled.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' && quick.includes(document.activeElement) ? quick.length % enabled.length
        : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i + 1) % enabled.length : (i - 1 + enabled.length) % enabled.length;
      enabled[next]?.focus();
    }
    if (e.key === 'Tab') closePopover();
  };
  const onWin = () => closePopover();
  // A height change is usually the phone keyboard going away as the menu takes focus: stay open, stay on screen.
  const onResize = () => {
    if (innerWidth !== vw) { closePopover(); return; }
    el.style.top = `${Math.min(Math.max(8, top), Math.max(8, innerHeight - el.offsetHeight - 8))}px`;
  };
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  addEventListener('resize', onResize);
  addEventListener('blur', onWin);

  current = {
    el, anchor, onClose: opts.onClose, release: pushLayer(closePopover),
    cleanup() {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      removeEventListener('resize', onResize);
      removeEventListener('blur', onWin);
    },
  };
  (buttons.find((b) => b.classList.contains('on') && !b.disabled) || buttons.find((b) => !b.disabled && !quick.includes(b)))?.focus({ preventScroll: true });
  return el;
}
