// Renders a conversation's messages for the current style.
// Chat style: tailed bubbles, mine on the right. Workspace style: full-width rows with name and time.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { plainText } from '../util/format.js';
import { richText } from './richtext.js';
import { ME } from '../repo.js';
import { personOf, MEDIA_LABEL } from './model.js';
import { emojiCount } from '../util/emoji-only.js';
import { photoEl, photoThumb, reuseMedia } from './media.js';
import { voiceEl } from './voice.js';
import { matcher } from '../util/find.js';
import { shortTime, clock, duration, dayLabel, sameDay, fullTime } from '../util/time.js';

const RUN_GAP = 5 * 60 * 1000;

const sameRun = (a, b) => a && b && a.senderId === b.senderId && sameDay(a.createdAt, b.createdAt) && b.createdAt - a.createdAt <= RUN_GAP;

function nameOf(p) {
  return p.deletedAt ? `${p.name} (deleted)` : p.name;
}

/** The message this one answers, quoted above it. Tapping it goes there. */
function quote(m, { byId, people, style }) {
  // Chat style has no threads: a thread's replies show in the chat, quoting the message that started it.
  const id = m.replyTo || (style === 'chat' ? m.threadId : null);
  if (!id) return null;
  const o = byId.get(id);
  if (!o) return h('div', { class: 'rq gone' }, 'Original message deleted');
  const p = personOf(people, o.senderId);
  return h('button', { class: 'rq', type: 'button', tabindex: '-1', dataset: { act: 'goto', to: o.id, c: p.color }, 'aria-label': `In reply to ${o.senderId === ME ? 'you' : p.name}: ${quoteText(o)}` },
    isPhoto(o) ? photoThumb(o) : null,
    h('span', { class: 'rq-n' }, o.senderId === ME ? 'You' : nameOf(p)),
    h('span', { class: 'rq-t' }, quoteText(o)));
}
/** A message on one line. */
export const quoteText = (m) => plainText(m.text).replace(/\s+/g, ' ').trim().slice(0, 300) || (m.media ? `${MEDIA_LABEL[m.media.kind]}${m.media.duration ? ` (${duration(m.media.duration)})` : ''}` : '');
const mediaEl = (m, p) => (!m.media ? null : (m.media.kind === 'voice' ? voiceEl : photoEl)(m, whoSent(m, p)));
const isPhoto = (m) => m?.media?.kind === 'photo';
const whoSent = (m, p) => (m.senderId === ME ? 'you' : p.name);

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
  const n = m.media ? 0 : emojiCount(m.text);
  return n ? { big: n } : {};
}

function bubble(m, p, { first, last, group, answered, ctx }) {
  const me = m.senderId === ME;
  return h('div', {
    class: `msg bm${m.reactions?.length ? ' has-rx' : ''}${isPhoto(m) ? ' has-ph' : ''}${isPhoto(m) && !m.text ? ' no-cap' : ''}${me ? ' me' : ''}${first ? ' first' : ''}${last ? ' last' : ''}`,
    dataset: { id: m.id, c: p.color, ...big(m) }, tabindex: '-1',
  },
  h('div', { class: 'b' },
    !me && group && first ? h('div', { class: `who${p.deletedAt ? ' deleted' : ''}` }, nameOf(p)) : null,
    quote(m, ctx),
    mediaEl(m, p),
    m.text || !m.media ? h('span', { class: 'tx' }, richText(m.text)) : null,
    h('span', { class: 'tm', title: fullTime(m.createdAt) }, m.editedAt ? 'edited · ' : '', clock(m.createdAt),
      // Purely for looks: they turn coloured once someone has written back.
      me ? h('span', { class: `ticks${answered ? ' seen' : ''}`, 'aria-hidden': 'true' }, icon('ticks', 15)) : null),
    h('button', { class: 'act', type: 'button', tabindex: '-1', 'aria-label': 'Message actions', 'aria-haspopup': 'menu', dataset: { act: 'menu' } }, icon('down', 16)),
    reactions(m, ctx)));
}

/** "3 replies", under a message that started a thread. */
function threadLink(id, { replies, people }) {
  const list = replies.get(id);
  if (!list) return null;
  const faces = [...new Set(list.map((m) => m.senderId))].slice(0, 3).map((p) => avatarEl(personOf(people, p), 'xs'));
  const last = list[list.length - 1].createdAt;
  return h('button', { class: 'th-link', type: 'button', tabindex: '-1', dataset: { act: 'thread', root: id, fk: `th-${id}` } },
    faces, h('b', null, countReplies(list.length)), h('span', { class: 'muted' }, `Last reply ${shortTime(last)}`));
}
const countReplies = (n) => `${n} ${n === 1 ? 'reply' : 'replies'}`;

/** Stands in for a deleted message whose thread lives on. */
const goneRow = (id, ctx) => h('div', { class: 'rm gone' }, h('span', { class: 'gone-ic', 'aria-hidden': 'true' }, icon('trash', 16)),
  h('div', { class: 'rm-body' }, h('div', { class: 'gone-t' }, 'Original message deleted'), ctx.thread ? null : threadLink(id, ctx)));

/**
 * What the chat itself lists. Workspace style leaves out thread replies; a thread that lost its
 * first message gets a stand-in at the time of its first reply.
 */
export function chatMessages(messages, style) {
  if (style !== 'workspace' || !messages.some((m) => m.threadId)) return messages;
  const ids = new Set(messages.map((m) => m.id));
  const out = [];
  for (const m of messages) {
    if (!m.threadId) out.push(m);
    else if (!ids.has(m.threadId)) { ids.add(m.threadId); out.push({ gone: true, id: m.threadId, createdAt: m.createdAt }); }
  }
  return out;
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
    mediaEl(m, p),
    m.text || !m.media || m.editedAt ? h('div', { class: 'tx' }, richText(m.text), m.editedAt ? h('span', { class: 'ed' }, ' (edited)') : null) : null,
    reactions(m, ctx),
    ctx.thread ? null : threadLink(m.id, ctx)),
  h('div', { class: 'bar', role: 'toolbar', 'aria-label': 'Message actions' },
    tool('react', 'smileplus', 'Add reaction'),
    ctx.thread ? null : [tool('thread', 'thread', 'Reply in thread'), tool('reply', 'reply', 'Reply with a quote')],
    m.text ? tool('copy', 'copy', 'Copy') : null,
    m.media?.kind === 'voice' ? null : tool('edit', 'pen', m.media ? 'Edit caption' : 'Edit'),
    tool('swap', 'swap', 'Change sender'),
    tool('delete', 'trash', 'Delete', 'del')));
}

/**
 * messages: the ones to show. all: every message in the chat, for quotes and reply counts.
 * thread: the id of the thread being shown, when this is the thread pane.
 */
export function renderMessages(container, { messages, all = messages, people, conv, style, thread }) {
  if (!messages.length) {
    mount(container, h('div', { class: 'msgs-empty' },
      h('b', null, 'No messages yet'),
      h('span', null, conv.type === 'group'
        ? 'Start the conversation. Tap a face above the message box to write as someone in the group.'
        : 'Say hello. Tap your picture in the message box when you want to write their reply.')));
    return;
  }
  const group = conv.type === 'group';
  const nodes = [];
  const replies = new Map();
  for (const m of all) if (m.threadId) replies.get(m.threadId)?.push(m) ?? replies.set(m.threadId, [m]);
  const ctx = { people, style, thread, replies, byId: new Map(all.map((m) => [m.id, m])) };
  const divider = () => h('div', { class: 'th-count' }, replies.has(thread) ? countReplies(replies.get(thread).length) : 'No replies yet');
  if (thread && messages[0]?.id !== thread) nodes.push(goneRow(thread, ctx), divider());
  const lastReply = messages.findLastIndex((m) => m.senderId !== ME);
  messages.forEach((m, i) => {
    const prev = thread && messages[i - 1]?.id === thread ? null : messages[i - 1]; // the first reply always shows its name
    const next = messages[i + 1];
    if (m.gone) { nodes.push(goneRow(m.id, ctx)); return; }
    if ((!prev && !(thread && i)) || (prev && !sameDay(prev.createdAt, m.createdAt))) nodes.push(h('div', { class: 'day' }, thread ? h('span', null, dayLabel(m.createdAt))
        : h('button', { type: 'button', tabindex: '-1', title: 'Jump to a date', dataset: { act: 'day', at: m.createdAt } }, dayLabel(m.createdAt))));
    const p = personOf(people, m.senderId);
    const first = !sameRun(prev, m);
    const last = !sameRun(m, next);
    nodes.push(style === 'workspace' ? row(m, p, { first, ctx }) : bubble(m, p, { first, last, group, answered: i < lastReply, ctx }));
    if (m.id === thread) nodes.push(divider());
  });
  reuseMedia(container, nodes);
  mount(container, nodes);
  // Roving tabindex: the message list is one Tab stop; arrow keys move between messages.
  const msgs = container.querySelectorAll('.msg');
  if (msgs.length) setTabStop(container, msgs[msgs.length - 1]);
}

// Things inside a message you can Tab to, once it's the current message.
const INNER = '.tx a, .ph, .vo button, .vo input, button.rq, .rx-i, .th-link';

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

/** Bring a message into view, focus it and flash it. top and quiet: see showMessage. */
export function flash(container, node, { top = false, quiet = false } = {}) {
  if (quiet) { setTabStop(container, node); node.scrollIntoView({ block: 'center' }); return; }
  focusMessage(container, node);
  if (top) (node.previousElementSibling?.matches('.day') ? node.previousElementSibling : node).scrollIntoView({ block: 'start' });
  else node.scrollIntoView({ block: 'center' });
  node.classList.add('flash');
  setTimeout(() => node.classList.remove('flash'), 1800);
}

/** Highlight a query's matches inside a message without touching its DOM. Pass null to clear. */
export function highlightText(node, query) {
  if (!canHighlight) return; // older browsers still get the flash
  CSS.highlights.delete('found');
  const ranges = node ? rangesIn(node, matcher(query, 'giu')) : [];
  if (!ranges.length) return;
  const found = new Highlight(...ranges);
  found.priority = 1; // over the paler marks of a search in the chat
  CSS.highlights.set('found', found);
}

/** Mark a query in all of these messages, wherever they are showing. */
export function highlightAll(ids, query) {
  if (!canHighlight) return;
  CSS.highlights.delete('found-all');
  const re = matcher(query, 'giu');
  if (!re || !ids.length) return;
  const wanted = new Set(ids);
  const ranges = [...document.querySelectorAll('.msgs .msg')].filter((n) => wanted.has(n.dataset.id)).flatMap((n) => rangesIn(n, re));
  const all = new Highlight();
  for (const r of ranges) all.add(r);
  CSS.highlights.set('found-all', all);
}
const canHighlight = typeof Highlight === 'function' && !!CSS.highlights;

function rangesIn(node, re) {
  const tx = re && node.querySelector('.tx');
  if (!tx) return [];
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
  return [...text.matchAll(re)].map((m) => {
    const r = new Range();
    r.setStart(...locate(m.index, false));
    r.setEnd(...locate(m.index + m[0].length, true));
    return r;
  });
}
