// Ctrl/⌘+K: jump to a chat, or start one with someone you haven't messaged yet.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { openDialog } from './dialogs.js';
import { ME } from '../repo.js';
import { convDisplay } from './model.js';
import { toastError } from './toast.js';

const MAX = 8;

export function openSwitcher(app) {
  const { store, actions } = app;
  const s = store.getState();
  const chats = s.conversations.map((c) => ({ ...convDisplay(c, s.people), note: c.archivedAt ? 'Archived' : '', archived: !!c.archivedAt, run: () => actions.openConversation(c.id), current: c.id === s.activeId }));
  const known = new Set(s.conversations.filter((c) => c.type === 'direct').map((c) => c.memberIds.find((id) => id !== ME)));
  const others = [...s.people.values()].filter((p) => p.id !== ME && !p.deletedAt && !known.has(p.id))
    .map((p) => ({ name: p.name, color: p.color, note: 'New chat', run: () => actions.startDirect(p.id) }));

  let api;
  let found = [];
  let active = 0;
  const list = h('div', { class: 'pick-list', role: 'listbox', id: 'switch-list', 'aria-label': 'Chats' });
  const input = h('input', { type: 'text', placeholder: 'Jump to a chat', autocomplete: 'off', spellcheck: 'false', role: 'combobox', 'aria-label': 'Jump to a chat', 'aria-expanded': 'true', 'aria-controls': 'switch-list' });

  const go = async (item) => {
    if (!item) return;
    api.close(true);
    try { await item.run(); } catch (e) { toastError(e); }
  };
  const mark = () => {
    [...list.children].forEach((el, i) => {
      el.classList.toggle('on', i === active);
      el.setAttribute('aria-selected', String(i === active));
      if (i === active) el.scrollIntoView({ block: 'nearest' });
    });
    if (found.length) input.setAttribute('aria-activedescendant', `sw-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };
  const render = () => {
    const q = input.value.trim().toLocaleLowerCase();
    const rank = (x) => { const n = x.name.toLocaleLowerCase(); return n.startsWith(q) ? 0 : n.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : 3; };
    found = q
      ? [...chats, ...others].map((x) => [rank(x), x]).filter(([r]) => r < 3).sort((a, b) => a[0] - b[0]).map(([, x]) => x)
      : chats.filter((c) => !c.current && !c.archived); // most recent first
    found = found.slice(0, MAX);
    active = 0;
    mount(list, found.length
      ? found.map((x, i) => h('button', { class: 'pick', type: 'button', role: 'option', id: `sw-${i}`, tabindex: '-1', onclick: () => go(x) },
        avatarEl(x, 's'), h('span', { class: 'pick-n' }, x.name, x.deleted ? h('span', { class: 'muted' }, ' (deleted)') : null), x.note ? h('span', { class: 'muted' }, x.note) : null))
      : h('p', { class: 'empty-note' }, q ? 'No one matches.' : 'No other chats yet.'));
    if (found.length) mark();
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && found.length) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length;
      mark();
    } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(found[active]); }
  });
  render();
  return openDialog({
    title: 'Jump to a chat',
    body: (a) => { api = a; return [h('label', { class: 'sb-search switch-q' }, icon('search', 16), input), list]; },
  });
}

/** The shortcut works anywhere except on top of another dialog or the full-page overlay. */
export function initSwitcher(app) {
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    if (document.querySelector('dialog[open]') || !document.getElementById('overlay').hidden) return;
    e.preventDefault();
    openSwitcher(app);
  });
}
