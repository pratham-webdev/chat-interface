// Renders a conversation's messages for the current style.
// Chat style: tailed bubbles, mine on the right. Workspace style: full-width rows with name and time.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { plainText } from '../util/format.js';
import { richText } from './richtext.js';
import { ME } from '../repo.js';
import { personOf } from './model.js';
import { emojiCount } from '../util/emoji-only.js';
import { matcher } from '../util/find.js';
import { clock, dayLabel, sameDay, fullTime } from '../util/time.js';

const RUN_GAP = 5 * 60 * 1000;

const sameRun = (a, b) => a && b && a.senderId === b.senderId && sameDay(a.createdAt, b.createdAt) && b.createdAt - a.createdAt <= RUN_GAP;

function nameOf(p) {
  return p.deletedAt ? `${p.name} (deleted)` : p.name;
}

/** The message this one answers, quoted above it. Tapping it goes there. */
function quote(m, { byId, people }) {
  if (!m.replyTo) return null;
  const o = byId.get(m.replyTo);
  if (!o) return h('div', { class: 'rq gone' }, 'Original message deleted');
  const p = personOf(people, o.senderId);
  return h('button', { class: 'rq', type: 'button', tabindex: '-1', dataset: { act: 'goto', to: o.id, c: p.color }, 'aria-label': `In reply to ${o.senderId === ME ? 'you' : p.name}: ${quoteText(o)}` },
    h('span', { class: 'rq-n' }, o.senderId === ME ? 'You' : nameOf(p)),
    h('span', { class: 'rq-t' }, quoteText(o)));
}
export const quoteText = (m) => plainText(m.text).replace(/\s+/g, ' ').trim().slice(0, 300);

function reactions(m, { people, style }) {
  if (!m.reactions?.length) return null;
  return h('div', { class: 'rx', role: 'group', 'aria-label': 'Reactions' },
    m.reactions.map((r) => {
      const names = r.by.map((id) => (id === ME ? 'You' : personOf(people, id).name)).join(', ');
      return h('button', {
        class: `rx-i${r.by.includes(ME) ? ' mine' : ''}`, type: 'button', tabindex: '-1', title: names,
        'aria-label': `${r.emoji} ${names}`, dataset: { act: 'toggle-reaction', emoji: r.emoji },
      }, h('span', { class: 'rx-e' }, r.emoji), r.by.length > 1 || style === 'workspace' ? h('span', { class: 'rx-c' }, String(r.by.length)) : null);
    }));
}

/** data-big: how many emoji, for messages that are nothing else. */
function big(m) {
  const n = emojiCount(m.text);
  return n ? { big: n } : {};
}

function bubble(m, p, { first, last, group, answered, ctx }) {
  const me = m.senderId === ME;
  return h('div', {
    class: `msg bm${m.reactions?.length ? ' has-rx' : ''}${me ? ' me' : ''}${first ? ' first' : ''}${last ? ' last' : ''}`,
    dataset: { id: m.id, c: p.color, ...big(m) }, tabindex: '-1',
  },
  h('div', { class: 'b' },
    !me && group && first ? h('div', { class: `who${p.deletedAt ? ' deleted' : ''}` }, nameOf(p)) : null,
    quote(m, ctx),
    h('span', { class: 'tx' }, richText(m.text)),
    h('span', { class: 'tm', title: fullTime(m.createdAt) }, m.editedAt ? 'edited · ' : '', clock(m.createdAt),
      // Purely for looks: they turn coloured once someone has written back.
      me ? h('span', { class: `ticks${answered ? ' seen' : ''}`, 'aria-hidden': 'true' }, icon('ticks', 15)) : null),
    h('button', { class: 'act', type: 'button', tabindex: '-1', 'aria-label': 'Message actions', 'aria-haspopup': 'menu', dataset: { act: 'menu' } }, icon('down', 16)),
    reactions(m, ctx)));
}

function row(m, p, { first, ctx }) {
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
    quote(m, ctx),
    h('div', { class: 'tx' }, richText(m.text), m.editedAt ? h('span', { class: 'ed' }, ' (edited)') : null),
    reactions(m, ctx)),
  h('div', { class: 'bar', role: 'toolbar', 'aria-label': 'Message actions' },
    tool('react', 'smileplus', 'Add reaction'),
    tool('reply', 'reply', 'Reply'),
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
  const ctx = { people, style, byId: new Map(messages.map((m) => [m.id, m])) };
  const lastReply = messages.findLastIndex((m) => m.senderId !== ME);
  messages.forEach((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    if (!prev || !sameDay(prev.createdAt, m.createdAt)) nodes.push(h('div', { class: 'day', role: 'separator' }, h('span', null, dayLabel(m.createdAt))));
    const p = personOf(people, m.senderId);
    const first = !sameRun(prev, m);
    const last = !sameRun(m, next);
    nodes.push(style === 'workspace' ? row(m, p, { first, ctx }) : bubble(m, p, { first, last, group, answered: i < lastReply, ctx }));
  });
  mount(container, nodes);
  // Roving tabindex: the message list is one Tab stop; arrow keys move between messages.
  const msgs = container.querySelectorAll('.msg');
  if (msgs.length) setTabStop(container, msgs[msgs.length - 1]);
}

// Things inside a message you can Tab to, once it's the current message.
const INNER = '.tx a, button.rq, .rx-i';

/** Make node the list's single Tab stop. Tab then moves on through its links, quote and reactions. */
export function setTabStop(container, node) {
  for (const m of container.querySelectorAll('.msg[tabindex="0"]')) {
    m.tabIndex = -1;
    for (const a of m.querySelectorAll(INNER)) a.tabIndex = -1;
  }
  node.tabIndex = 0;
  for (const a of node.querySelectorAll(INNER)) a.tabIndex = 0;
}

/** Make node the list's single Tab stop and focus it. */
export function focusMessage(container, node) {
  if (!node) return;
  setTabStop(container, node);
  node.focus({ preventScroll: false });
}

/** Highlight a query's matches inside a message without touching its DOM. Pass null to clear. */
export function highlightText(node, query) {
  if (typeof Highlight !== 'function' || !CSS.highlights) return; // older browsers still get the flash
  CSS.highlights.delete('found');
  const re = node && matcher(query, 'giu');
  const tx = re && node.querySelector('.tx');
  if (!tx) return;
  const walker = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT);
  const parts = [];
  let text = '';
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (t.parentElement.closest('.ed')) continue;
    parts.push({ t, at: text.length });
    text += t.data;
  }
  const locate = (i, end) => {
    const p = parts.findLast((x) => (end ? x.at < i : x.at <= i));
    return [p.t, i - p.at];
  };
  const ranges = [...text.matchAll(re)].map((m) => {
    const r = new Range();
    r.setStart(...locate(m.index, false));
    r.setEnd(...locate(m.index + m[0].length, true));
    return r;
  });
  if (ranges.length) CSS.highlights.set('found', new Highlight(...ranges));
}
