// Choosing a background, for every chat (in Settings) or for one.
import { h } from './dom.js';
import { icon } from './icons.js';
import { openDialog } from './dialogs.js';
import { toastError } from './toast.js';
import { convDisplay } from './model.js';
import { BACKGROUNDS } from '../util/backgrounds.js';

/** value: { preset, pattern }, or null for "same as other chats" (offered when same is set). onChange(value) applies it. */
export function backgroundPicker({ value, same = false, onChange }) {
  let now = value;
  const pattern = h('input', { type: 'checkbox', onchange: () => pick({ ...now, pattern: pattern.checked }) });
  const toggle = h('label', { class: 'switch' }, h('span', null, 'Pattern', h('br'), h('span', { class: 'f-help' }, 'Light drawings behind messages in Chat style.')), pattern);
  const card = (id, name, inner) => h('button', { class: `bg-card${id ? '' : ' same'}`, type: 'button', dataset: { id }, onclick: () => pick(id ? { preset: id, pattern: now?.pattern ?? true } : null) },
    h('span', { class: 'bg-pv', 'aria-hidden': 'true', dataset: id ? { bg: id } : {} }, inner), h('span', null, name));
  const grid = h('div', { class: 'bg-grid', role: 'group', 'aria-label': 'Background' },
    same ? card('', 'Same as others', icon('chat', 22)) : null,
    BACKGROUNDS.map((b) => card(b.id, b.name, [h('i'), h('i'), h('b')])));
  const paint = () => {
    for (const b of grid.children) b.setAttribute('aria-pressed', String(b.dataset.id === (now?.preset ?? '')));
    pattern.checked = now?.pattern ?? true;
    toggle.hidden = !now;
  };
  const pick = (next) => { now = next; paint(); onChange(next); };
  paint();
  return [grid, toggle];
}

/** The background of one chat. */
export function openBackground(app, convId) {
  const s = app.store.getState();
  const conv = s.conversations.find((c) => c.id === convId);
  if (!conv) return Promise.resolve(null);
  return openDialog({
    title: 'Background',
    wide: true,
    body: [
      h('p', { class: 'f-help' }, `Only for ${convDisplay(conv, s.people).name}. ${s.settings.chatStyle === 'workspace' ? 'Workspace style uses just its accent colour.' : 'Your bubbles and buttons take its colour.'}`),
      backgroundPicker({ value: conv.background ?? null, same: true, onChange: (bg) => app.actions.setBackground(convId, bg).catch(toastError) }),
    ],
    actions: [{ label: 'Done', kind: 'primary' }],
  });
}
