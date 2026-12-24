// People: list, add, edit and (soft) delete pretend contacts. Also edits your own profile.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { openDialog, confirmDialog, swatches, field } from './dialogs.js';
import { ME, LIMITS } from '../repo.js';
import { PALETTE } from '../util/avatar.js';
import { toast, toastError } from './toast.js';

/** Add or edit a person. Resolves with the saved person, or null. */
export function openPersonForm(app, person = null) {
  const isMe = person?.id === ME;
  let color = person?.color || PALETTE[Math.floor(Math.random() * PALETTE.length)];
  const name = h('input', { class: 'ip', type: 'text', value: person?.name || '', maxlength: String(LIMITS.name), autocomplete: 'off', placeholder: isMe ? 'Your name' : 'e.g. Alex Rivera' });
  const about = h('textarea', { class: 'ip', rows: '2', maxlength: String(LIMITS.about), placeholder: isMe ? 'Optional' : 'Optional: who they are, e.g. “my manager, direct and busy”' });
  about.value = person?.about || '';
  const preview = h('div', { class: 'row-between', style: { justifyContent: 'center' } });
  const paint = () => mount(preview, avatarEl({ name: name.value || '?', color }, 'xl'));
  name.addEventListener('input', () => { paint(); });
  paint();

  return openDialog({
    title: isMe ? 'Your profile' : person ? 'Edit person' : 'New person',
    body: (api) => {
      name.addEventListener('input', () => api.setDisabled(1, !name.value.trim()));
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); api.el.querySelector('.btn.primary')?.click(); } });
      return [preview, field('Name', name), h('div', { class: 'f' }, h('span', { class: 'f-label' }, 'Colour'), swatches(color, (c) => { color = c; paint(); })), field(isMe ? 'About you' : 'About them', about, isMe ? null : 'A note to remind you who you’re practising with. Shown under their name.')];
    },
    actions: [
      { label: 'Cancel' },
      { label: person ? 'Save' : 'Add person', kind: 'primary', disabled: !person?.name, disabledWhen: () => !name.value.trim(),
        run: () => app.actions.savePerson({ id: person?.id, name: name.value, color, about: about.value }) },
    ],
  });
}

export function openPeople(app) {
  const { store, actions } = app;
  const list = h('div', { class: 'plist' });
  let unsub;

  const render = (s) => {
    const people = [...s.people.values()].filter((p) => !p.deletedAt)
      .sort((a, b) => (b.isMe ? 1 : 0) - (a.isMe ? 1 : 0) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const rows = people.map((p) => h('div', { class: 'prow' },
      h('button', { class: 'prow-o', type: 'button', title: p.isMe ? 'Edit your profile' : `About ${p.name}`, onclick: () => (p.isMe ? openPersonForm(app, p) : about(p)) },
        avatarEl(p, 'm'),
        h('span', { class: 'prow-m' },
          h('span', { class: 'prow-n' }, p.name, p.isMe ? h('span', { class: 'muted' }, ' (you)') : null),
          p.about ? h('span', { class: 'prow-a' }, p.about) : null)),
      h('div', { class: 'prow-x' },
        p.isMe ? null : h('button', { class: 'icon-btn', type: 'button', title: `Message ${p.name}`, 'aria-label': `Message ${p.name}`, onclick: () => message(p) }, icon('chat', 18)),
        h('button', { class: 'icon-btn', type: 'button', title: 'Edit', 'aria-label': `Edit ${p.name}`, onclick: () => openPersonForm(app, p) }, icon('pen', 18)),
        p.isMe ? null : h('button', { class: 'icon-btn', type: 'button', title: 'Delete', 'aria-label': `Delete ${p.name}`, onclick: () => remove(p) }, icon('trash', 18)))));
    mount(list, rows.length > 1 ? rows : [rows, h('p', { class: 'empty-note' }, 'No one else yet. Add a person to start practising.')]);
  };

  let dialogApi;
  function about(p) { dialogApi?.close(); actions.openInfo({ personId: p.id }); }
  async function message(p) {
    try { await actions.startDirect(p.id); dialogApi?.close(); } catch (e) { toastError(e); }
  }
  async function remove(p) {
    const ok = await confirmDialog({
      title: `Delete ${p.name}?`,
      message: 'They’ll disappear from your people and pickers. Their past messages stay in your chats, marked “(deleted)”, and your direct chat with them becomes read-only. This can’t be undone.',
      confirm: 'Delete', danger: true,
    });
    if (!ok) return;
    try { await actions.deletePerson(p.id); toast(`${p.name} was deleted.`); } catch (e) { toastError(e); }
  }

  render(store.getState());
  unsub = store.subscribe(render);
  return openDialog({
    title: 'People',
    wide: true,
    body: (api) => {
      dialogApi = api;
      return [
        h('div', { class: 'row-between' },
          h('p', { class: 'f-help' }, 'The pretend people you practise with.'),
          h('button', { class: 'btn btn-s primary', type: 'button', onclick: () => openPersonForm(app) }, icon('plus', 16), 'Add person')),
        list,
      ];
    },
    actions: [{ label: 'Done', kind: 'primary' }],
  }).finally(() => unsub?.());
}

