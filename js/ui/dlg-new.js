// New chat (pick a person) and New group (name, colour, members).
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { openDialog, swatches, field } from './dialogs.js';
import { openPersonForm } from './dlg-people.js';
import { LIMITS, ME } from '../repo.js';
import { PALETTE } from '../util/avatar.js';
import { toastError } from './toast.js';

const activeOthers = (s) => [...s.people.values()]
  .filter((p) => p.id !== ME && !p.deletedAt)
  .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

const searchBox = (placeholder, oninput) => h('label', { class: 'sb-search', style: { margin: '0' } },
  icon('search', 16), h('span', { class: 'sr-only' }, placeholder),
  h('input', { type: 'search', placeholder, autocomplete: 'off', oninput: (e) => oninput(e.target.value.trim().toLocaleLowerCase()) }));

export function openNewChat(app) {
  const { store, actions } = app;
  const list = h('div', { class: 'pick-list', role: 'list' });
  let q = '';
  let api;

  const start = async (id) => {
    try { await actions.startDirect(id); api.close(id); } catch (e) { toastError(e); }
  };
  const render = () => {
    const s = store.getState();
    const people = activeOthers(s).filter((p) => !q || p.name.toLocaleLowerCase().includes(q));
    const directWith = new Set(s.conversations.filter((c) => c.type === 'direct').map((c) => c.memberIds.find((id) => id !== ME)));
    mount(list, people.length
      ? people.map((p) => h('button', { class: 'pick', type: 'button', role: 'listitem', onclick: () => start(p.id) },
        avatarEl(p, 'm'),
        h('span', { class: 'pick-n' }, p.name, p.about ? h('span', { class: 'prow-a' }, p.about) : null),
        directWith.has(p.id) ? h('span', { class: 'muted', style: { fontSize: '.7813rem' } }, 'Open chat') : null))
      : h('p', { class: 'empty-note' }, activeOthers(s).length ? 'No one matches.' : 'No people yet. Add someone to chat with.'));
  };
  render();

  return openDialog({
    title: 'New chat',
    body: (a) => {
      api = a;
      return [
        activeOthers(store.getState()).length > 6 ? searchBox('Search people', (v) => { q = v; render(); }) : null,
        h('button', { class: 'pick', type: 'button', onclick: async () => {
          const p = await openPersonForm(app);
          if (p) await start(p.id);
        } }, h('span', { class: 'av av-m', style: { background: 'var(--accent-soft)', color: 'var(--accent)' } }, icon('plus', 20)), h('span', { class: 'pick-n' }, h('b', null, 'New person'))),
        list,
      ];
    },
  });
}

export function openNewGroup(app, { preselect = [] } = {}) {
  const { store, actions } = app;
  let color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
  const chosen = new Set(preselect);
  const name = h('input', { class: 'ip', type: 'text', maxlength: String(LIMITS.name), placeholder: 'e.g. Book club', autocomplete: 'off' });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); api?.submit(); } });
  const picked = h('div', { class: 'picked' });
  const list = h('div', { class: 'pick-list' });
  const count = h('span', { class: 'muted' });
  let api;

  const valid = () => !!name.value.trim() && chosen.size >= 2;
  const sync = () => {
    const s = store.getState();
    const people = activeOthers(s);
    mount(count, ` · ${chosen.size} chosen, pick at least 2`);
    mount(picked, [...chosen].map((id) => s.people.get(id)).filter(Boolean).map((p) => h('span', { class: 'pchip' },
      avatarEl(p, 'xs'), p.name,
      h('button', { type: 'button', 'aria-label': `Remove ${p.name}`, onclick: () => { chosen.delete(p.id); sync(); } }, icon('x', 14)))));
    mount(list, people.length ? people.map((p) => {
      const cb = h('input', { class: 'cbx', type: 'checkbox', checked: chosen.has(p.id), onchange: (e) => { if (e.target.checked) chosen.add(p.id); else chosen.delete(p.id); sync(); } });
      return h('label', { class: 'pick' }, avatarEl(p, 's'), h('span', { class: 'pick-n' }, p.name), cb);
    }) : h('p', { class: 'empty-note' }, 'No people yet. Add at least two.'));
    api?.setDisabled(1, !valid());
  };
  name.addEventListener('input', () => api?.setDisabled(1, !valid()));

  sync();
  return openDialog({
    title: 'New group',
    body: (a) => {
      api = a;
      return [
        field('Name', name),
        h('div', { class: 'f' }, h('span', { class: 'f-label' }, 'Colour'), swatches(color, (c) => { color = c; })),
        h('div', { class: 'f' },
          h('span', { class: 'f-label' }, 'Members', count),
          picked,
          list,
          h('button', { class: 'link', type: 'button', style: { alignSelf: 'flex-start' }, onclick: async () => {
            const p = await openPersonForm(app);
            if (p) { chosen.add(p.id); sync(); }
          } }, '+ New person')),
      ];
    },
    actions: [
      { label: 'Cancel' },
      { label: 'Create group', kind: 'primary', disabled: !valid(), disabledWhen: () => !valid(),
        run: () => actions.createGroup({ name: name.value, color, memberIds: [...chosen] }) },
    ],
  });
}
