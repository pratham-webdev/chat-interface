// Renders a conversation's messages for the current style.
// Chat style: tailed bubbles, mine on the right. Workspace style: full-width rows with name and time.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { ME } from '../repo.js';
import { personOf } from './model.js';
import { emojiCount } from '../util/emoji-only.js';
import { clock, dayLabel, sameDay, fullTime } from '../util/time.js';

const RUN_GAP = 5 * 60 * 1000;

const sameRun = (a, b) => a && b && a.senderId === b.senderId && sameDay(a.createdAt, b.createdAt) && b.createdAt - a.createdAt <= RUN_GAP;

function nameOf(p) {
  return p.deletedAt ? `${p.name} (deleted)` : p.name;
}

/** data-big: how many emoji, for messages that are nothing else. */
function big(m) {
  const n = emojiCount(m.text);
  return n ? { big: n } : {};
}

function bubble(m, p, { first, last, group, answered }) {
  const me = m.senderId === ME;
  return h('div', {
    class: `msg bm${me ? ' me' : ''}${first ? ' first' : ''}${last ? ' last' : ''}`,
    dataset: { id: m.id, c: p.color, ...big(m) }, tabindex: '-1',
  },
  h('div', { class: 'b' },
    !me && group && first ? h('div', { class: `who${p.deletedAt ? ' deleted' : ''}` }, nameOf(p)) : null,
    h('span', { class: 'tx' }, m.text),
    h('span', { class: 'tm', title: fullTime(m.createdAt) }, m.editedAt ? 'edited · ' : '', clock(m.createdAt),
      // Purely for looks: they turn coloured once someone has written back.
      me ? h('span', { class: `ticks${answered ? ' seen' : ''}`, 'aria-hidden': 'true' }, icon('ticks', 15)) : null),
    h('button', { class: 'act', type: 'button', tabindex: '-1', 'aria-label': 'Message actions', 'aria-haspopup': 'menu', dataset: { act: 'menu' } }, icon('down', 16))));
}

function row(m, p, { first }) {
  const me = m.senderId === ME;
  const tool = (act, ic, label, cls = '') => h('button', { class: cls, type: 'button', tabindex: '-1', title: label, 'aria-label': label, dataset: { act } }, icon(ic, 16));
  return h('div', {
    class: `msg rm${first ? ' first' : ''}${me ? ' me' : ''}`, dataset: { id: m.id, ...big(m) }, tabindex: '-1',
  },
  first ? avatarEl(p, 'm') : h('span', { class: 'gutter', title: fullTime(m.createdAt) }, clock(m.createdAt)),
  h('div', { class: 'rm-body' },
    first ? h('div', { class: 'rm-meta' },
      h('b', { class: p.deletedAt ? 'deleted' : null }, me ? p.name : nameOf(p)),
      me ? h('span', { class: 'you' }, 'you') : null,
      h('span', { class: 'tm', title: fullTime(m.createdAt) }, clock(m.createdAt))) : null,
    h('div', { class: 'tx' }, m.text, m.editedAt ? h('span', { class: 'ed' }, ' (edited)') : null)),
  h('div', { class: 'bar', role: 'toolbar', 'aria-label': 'Message actions' },
    tool('copy', 'copy', 'Copy'),
    tool('edit', 'pen', 'Edit'),
    tool('swap', 'swap', 'Change sender'),
    tool('delete', 'trash', 'Delete', 'del')));
}

export function renderMessages(container, { messages, people, conv, style }) {
  if (!messages.length) {
    mount(container, h('div', { class: 'msgs-empty' },
      h('b', null, 'No messages yet'),
      h('span', null, conv.type === 'group'
        ? 'Start the conversation. Tap a face above the message box to write as someone in the group.'
        : 'Say hello. Tap your picture next to the message box when you want to write their reply.')));
    return;
  }
  const group = conv.type === 'group';
  const nodes = [];
  const lastReply = messages.findLastIndex((m) => m.senderId !== ME);
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    if (!prev || !sameDay(prev.createdAt, m.createdAt)) nodes.push(h('div', { class: 'day', role: 'separator' }, h('span', null, dayLabel(m.createdAt))));
    const p = personOf(people, m.senderId);
    const first = !sameRun(prev, m);
    const last = !sameRun(m, next);
    nodes.push(style === 'workspace' ? row(m, p, { first }) : bubble(m, p, { first, last, group, answered: i < lastReply }));
  });
  mount(container, nodes);
  // Roving tabindex: the message list is one Tab stop; arrow keys move between messages.
  const msgs = container.querySelectorAll('.msg');
  if (msgs.length) msgs[msgs.length - 1].tabIndex = 0;
}

/** Make node the list's single Tab stop and focus it. */
export function focusMessage(container, node) {
  if (!node) return;
  for (const m of container.querySelectorAll('.msg[tabindex="0"]')) m.tabIndex = -1;
  node.tabIndex = 0;
  node.focus({ preventScroll: false });
}
