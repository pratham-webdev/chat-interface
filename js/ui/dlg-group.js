// Edit a group (name, colour, members), and delete a chat. The page about a chat is in info.js.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { openDialog, confirmDialog, swatches, field } from './dialogs.js';
import { openPersonForm } from './dlg-people.js';
import { ME, LIMITS } from '../repo.js';
import { personOf } from './model.js';
import { toast } from './toast.js';

export async function deleteChat(app, conv, name) {
  const ok = await confirmDialog({
    title: `Delete “${name}”?`,
    message: 'This deletes the chat and all of its messages. People stay in your people list. This can’t be undone.',
    confirm: 'Delete chat', danger: true,
  });
  if (!ok) return;
  await app.actions.deleteConversation(conv.id);
  toast('Chat deleted.');
}

const store = (app) => app.store.getState();

export function openGroupEditor(app, conv) {
  let color = conv.color || 'c3';
  const members = new Set(conv.memberIds.filter((id) => id !== ME));
  const name = h('input', { class: 'ip', type: 'text', value: conv.name, maxlength: String(LIMITS.name), autocomplete: 'off' });
  const memberList = h('div', { class: 'plist' });
  const addList = h('div', { class: 'pick-list' });
  const note = h('p', { class: 'f-help' });
  let api;

  const original = [...members].sort().join();
  // Only people who still exist count towards the 2-person minimum; deleted members can always be removed.
  const activeCount = () => [...members].filter((id) => !personOf(store(app).people, id).deletedAt).length;
  const changed = () => [...members].sort().join() !== original;
  const valid = () => !!name.value.trim() && (!changed() || activeCount() >= 2);
  const sync = () => {
    const people = store(app).people;
    const n = activeCount();
    const canRemoveActive = n > 2;
    mount(note, n < 2
      ? 'A group needs at least 2 other people. Add someone to save member changes.'
      : canRemoveActive ? '' : 'A group needs at least 2 other people, so you can’t remove anyone right now.');
    const me = people.get(ME);
    mount(memberList,
      h('div', { class: 'prow' }, avatarEl(me, 's'), h('div', { class: 'prow-m' }, h('div', { class: 'prow-n' }, me.name, h('span', { class: 'muted' }, ' (you)')))),
      [...members].map((id) => personOf(people, id)).map((p) => { const canRemove = !!p.deletedAt || canRemoveActive; return h('div', { class: 'prow' },
        avatarEl(p, 's'),
        h('div', { class: 'prow-m' }, h('div', { class: 'prow-n' }, p.name, p.deletedAt ? h('span', { class: 'muted' }, ' (deleted)') : null)),
        h('button', { class: 'icon-btn', type: 'button', disabled: !canRemove, title: canRemove ? `Remove ${p.name}` : 'A group needs at least 2 other people', 'aria-label': `Remove ${p.name}`, onclick: () => { members.delete(p.id); sync(); } }, icon('x', 17))); }));
    const addable = [...people.values()].filter((p) => p.id !== ME && !p.deletedAt && !members.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    mount(addList, addable.length
      ? addable.map((p) => h('button', { class: 'pick', type: 'button', onclick: () => { members.add(p.id); sync(); } },
        avatarEl(p, 's'), h('span', { class: 'pick-n' }, p.name), h('span', { class: 'link' }, icon('plus', 16))))
      : h('p', { class: 'f-help' }, 'Everyone is already in this group.'));
    api?.setDisabled(1, !valid());
  };
  name.addEventListener('input', () => api?.setDisabled(1, !valid()));
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); api?.submit(); } });
  sync();

  return openDialog({
    title: 'Edit group',
    wide: true,
    body: (a) => {
      api = a;
      return [
        field('Name', name),
        h('div', { class: 'f' }, h('span', { class: 'f-label' }, 'Colour'), swatches(color, (c) => { color = c; })),
        h('div', { class: 'dlg-section' }, h('h3', null, 'Members'), memberList, note),
        h('div', { class: 'dlg-section' },
          h('h3', null, 'Add people'),
          addList,
          h('button', { class: 'link', type: 'button', style: { alignSelf: 'flex-start' }, onclick: async () => {
            const p = await openPersonForm(app);
            if (p) { members.add(p.id); sync(); }
          } }, '+ New person')),
      ];
    },
    actions: [
      { label: 'Cancel' },
      { label: 'Save', kind: 'primary', disabledWhen: () => !valid(),
        run: () => app.actions.updateGroup(conv.id, { name: name.value, color, memberIds: [...members] }) },
    ],
  });
}
