// Settings: theme, chat style, Enter-to-send, profile, backup, delete everything.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { openDialog, confirmDialog } from './dialogs.js';
import { openPersonForm } from './dlg-people.js';
import { backgroundPicker } from './backgrounds.js';
import { ME } from '../repo.js';
import { canInstall, install, onInstallChange } from './install.js';
import { toast, toastError } from './toast.js';

function pressedGroup(container, attr, value) {
  for (const b of container.children) b.setAttribute('aria-pressed', String(b.dataset[attr] === value));
}

export function openSettings(app) {
  const { store, actions } = app;
  const s0 = store.getState();

  const theme = h('div', { class: 'segc', role: 'group', 'aria-label': 'Theme' },
    [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([v, label]) =>
      h('button', { type: 'button', dataset: { v }, onclick: () => { actions.setSettings({ theme: v }); pressedGroup(theme, 'v', v); } }, label)));
  pressedGroup(theme, 'v', s0.settings.theme);

  const card = (v, title, desc, preview) => h('button', { class: 'style-card', type: 'button', dataset: { v },
    onclick: () => { actions.setSettings({ chatStyle: v }); pressedGroup(styles, 'v', v); } }, preview, h('b', null, title), h('span', null, desc));
  const styles = h('div', { class: 'style-cards', role: 'group', 'aria-label': 'Chat style' },
    card('chat', 'Chat', 'Bubbles, like a personal messenger', h('div', { class: 'pv pv-chat', 'aria-hidden': 'true' }, h('i'), h('i', { class: 'me' }), h('i'))),
    card('workspace', 'Workspace', 'Rows with names, like a team tool', h('div', { class: 'pv pv-ws', 'aria-hidden': 'true' },
      h('div', null, h('em', { dataset: { c: 'c3' } }), h('i', { class: 'n' }), h('i')),
      h('div', null, h('em', { dataset: { c: 'c5' } }), h('i', { class: 'n' }), h('i')),
      h('div', null, h('em', { dataset: { c: 'c1' } }), h('i', { class: 'n' }), h('i')))));
  pressedGroup(styles, 'v', s0.settings.chatStyle);

  const textSize = h('div', { class: 'segc', role: 'group', 'aria-label': 'Text size' },
    [['small', 'Small'], ['default', 'Default'], ['large', 'Large'], ['largest', 'Largest']].map(([v, label]) =>
      h('button', { type: 'button', dataset: { v }, onclick: () => { actions.setSettings({ textSize: v }); pressedGroup(textSize, 'v', v); } }, label)));
  pressedGroup(textSize, 'v', s0.settings.textSize);

  const addButtons = h('div', { class: 'segc', role: 'group', 'aria-label': 'Emoji and photo buttons' },
    [['row', 'Quick row'], ['short', 'Shortcuts']].map(([v, label]) =>
      h('button', { type: 'button', dataset: { v }, onclick: () => { actions.setSettings({ addButtons: v }); pressedGroup(addButtons, 'v', v); } }, label)));
  pressedGroup(addButtons, 'v', s0.settings.addButtons);

  const pure = h('input', { type: 'checkbox', checked: s0.settings.pure, onchange: (e) => actions.setSettings({ pure: e.target.checked }) });

  const enter = h('input', { type: 'checkbox', checked: s0.settings.enterToSend, onchange: (e) => actions.setSettings({ enterToSend: e.target.checked }) });

  const profile = h('div', { class: 'row-between' });
  const paintProfile = (s) => {
    const me = s.people.get(ME);
    mount(profile,
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', minWidth: '0' } }, avatarEl(me, 'm'),
        h('div', { class: 'prow-m' }, h('div', { class: 'prow-n' }, me.name), h('div', { class: 'prow-a' }, 'Shown on your messages'))),
      h('button', { class: 'btn btn-s', type: 'button', onclick: () => openPersonForm(app, store.getState().people.get(ME)) }, 'Edit'));
  };
  paintProfile(s0);
  const installRow = h('div', { class: 'dlg-section' });
  const paintInstall = () => {
    installRow.hidden = !canInstall();
    mount(installRow, h('h3', null, 'App'), h('p', { class: 'f-help' }, 'Open Practice Chat from its own icon, in its own window.'),
      h('div', null, h('button', { class: 'btn btn-s', type: 'button', onclick: install }, icon('download', 16), 'Install app')));
  };
  paintInstall();
  const unsubs = [store.subscribe(paintProfile), onInstallChange(paintInstall)];

  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const ok = await confirmDialog({
      title: 'Replace everything?',
      message: `Importing “${f.name}” replaces all your current people, chats and messages with the ones in the backup. Export first if you want to keep what you have.`,
      confirm: 'Replace', danger: true,
    });
    if (!ok) return;
    try {
      const n = await actions.importData(f);
      toast(`Imported ${n.conversations} chat${n.conversations === 1 ? '' : 's'} and ${n.messages} message${n.messages === 1 ? '' : 's'}.`);
    } catch (err) { toastError(err); }
  } });

  async function exportNow() {
    try {
      const n = await actions.exportData();
      toast(`Exported ${n.conversations} chat${n.conversations === 1 ? '' : 's'}.`);
    } catch (e) { toastError(e); }
  }

  async function deleteEverything() {
    const input = h('input', { class: 'ip', type: 'text', autocomplete: 'off', placeholder: 'DELETE', 'aria-label': 'Type DELETE to confirm' });
    await openDialog({
      title: 'Delete all data?',
      body: (api) => {
        input.addEventListener('input', () => api.setDisabled(1, input.value.trim() !== 'DELETE'));
        return [h('p', { class: 'dlg-msg' }, 'This permanently deletes every person, chat and message in this browser, and resets your settings. It can’t be undone. Type DELETE to confirm.'), input];
      },
      actions: [
        { label: 'Cancel' },
        { label: 'Delete everything', kind: 'danger solid', disabled: true, disabledWhen: () => input.value.trim() !== 'DELETE', run: () => actions.wipeAll() },
      ],
    });
  }

  return openDialog({
    title: 'Settings',
    wide: true,
    body: [
      h('div', { class: 'dlg-section' }, h('h3', null, 'Theme'), theme,
        h('label', { class: 'switch' }, h('span', null, 'True black and white', h('br'), h('span', { class: 'f-help' }, 'Pure black in dark mode, pure white in light. Easier on the battery with some phone screens.')), pure)),
      h('div', { class: 'dlg-section' }, h('h3', null, 'Text size'), textSize, h('p', { class: 'f-help' }, 'Added to the text size set in your browser.')),
      h('div', { class: 'dlg-section' }, h('h3', null, 'Chat style'), styles),
      h('div', { class: 'dlg-section' }, h('h3', null, 'Background'),
        h('p', { class: 'f-help' }, 'For every chat. To give one chat its own, open its details.'),
        backgroundPicker({ value: s0.settings.wallpaper, onChange: (bg) => actions.setSettings({ wallpaper: bg }) })),
      h('div', { class: 'dlg-section' }, h('h3', null, 'Emoji and photo buttons'), h('div', null, addButtons),
        h('p', { class: 'f-help' }, 'In Chat style on a phone. The quick row sits above the keyboard with your recent emoji. Shortcuts sit in the empty message box until you type, then tuck behind a plus.')),
      h('div', { class: 'dlg-section' },
        h('h3', null, 'Messages'),
        h('label', { class: 'switch' }, h('span', null, 'Press Enter to send', h('br'), h('span', { class: 'f-help' }, 'When off, Enter adds a new line and Ctrl/⌘+Enter sends.')), enter),
        h('p', { class: 'f-help' }, 'Formatting: *bold*, _italic_, ~strikethrough~ and `code`. Start lines with “- ” or “1. ” for a list. Links work by themselves.')),
      h('div', { class: 'dlg-section' }, h('h3', null, 'You'), profile),
      installRow,
      h('div', { class: 'dlg-section' },
        h('h3', null, 'Backup'),
        h('p', { class: 'f-help' }, 'Your chats live only in this browser. Export a backup file now and then; clearing site data deletes them.'),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-s', type: 'button', onclick: exportNow }, icon('download', 16), 'Export'),
          h('button', { class: 'btn btn-s', type: 'button', onclick: () => file.click() }, icon('upload', 16), 'Import…'),
          file)),
      h('div', { class: 'dlg-section' },
        h('h3', null, 'Danger zone'),
        h('div', null, h('button', { class: 'btn btn-s danger', type: 'button', onclick: deleteEverything }, icon('trash', 16), 'Delete all data…'))),
    ],
    actions: [{ label: 'Done', kind: 'primary' }],
  }).finally(() => unsubs.forEach((fn) => fn()));
}

