// The page about a person or a group: who they are, what was shared, and what you can do with the chat.
// Beside the chat on wide screens, on top of it on narrower ones.
import { h, mount, avatarEl, refocus } from './dom.js';
import { icon } from './icons.js';
import { ME } from '../repo.js';
import { convDisplay, personOf } from './model.js';
import { pushLayer } from './back.js';
import { photoThumb, reuseMedia } from './media.js';
import { openViewer } from './viewer.js';
import { openBackground } from './backgrounds.js';
import { openPersonForm } from './dlg-people.js';
import { openGroupEditor, deleteChat } from './dlg-group.js';
import { toggleArchive } from './archive.js';
import { toast, toastError } from './toast.js';
import { sharedIn } from '../util/shared.js';
import { daysAgo, shortTime, dayLabel, duration } from '../util/time.js';

const FEW = { photos: 9, voices: 3, links: 4 };

export function initInfo(app) {
  const { store, actions, repo } = app;
  const appEl = document.getElementById('app');
  const root = document.getElementById('info');
  const wide = matchMedia('(min-width: 1100px)');
  const body = h('div', { class: 'inf-b' });
  const head = h('header', { class: 'ch th-head' });
  let shown = null; // the state.info on screen
  let release = null;
  let opener = null;
  let all = new Set(); // sections showing everything
  let loaded = {}; // messages of a chat that isn't the open one
  let prev = {};

  /** The person and chat a page is about. Either may be missing, not both. */
  function subject(s, info) {
    const conv = info.convId
      ? s.conversations.find((c) => c.id === info.convId)
      : s.conversations.find((c) => c.type === 'direct' && c.memberIds.includes(info.personId));
    const id = info.personId ?? (conv?.type === 'direct' ? conv.memberIds.find((x) => x !== ME) : null);
    return { conv, person: id ? personOf(s.people, id) : null };
  }

  /** Messages of the page's chat: the open one's from state, another's from storage. */
  function messagesOf(s, conv) {
    if (!conv) return [];
    if (conv.id === s.activeId) return s.messages;
    if (loaded.conv !== conv) {
      const mine = { conv, messages: loaded.conv?.id === conv.id ? loaded.messages : null };
      loaded = mine;
      repo.listMessages(conv.id).then((messages) => {
        if (loaded !== mine) return;
        mine.messages = messages;
        if (shown) paint(store.getState());
      }, console.error);
    }
    return loaded.messages;
  }

  const act = (label, ic, onclick, cls = '') => h('button', { class: `inf-a ${cls}`, type: 'button', dataset: { fk: `inf-${label.replace('Un', '').toLowerCase()}` }, onclick }, icon(ic, 20), h('span', null, label));

  async function goTo(conv, m) {
    if (store.getState().activeId !== conv.id) await actions.openConversation(conv.id, { jump: { id: m.id, query: '' } });
    else {
      if (!wide.matches) actions.closeInfo({ all: true });
      actions.showMessage(m.id);
    }
  }
  async function message(id) {
    try { await actions.startDirect(id); } catch (e) { toastError(e); }
  }
  async function search(conv) {
    if (store.getState().activeId !== conv.id || store.getState().view !== 'chat') await actions.openConversation(conv.id);
    else if (!wide.matches) actions.closeInfo({ all: true });
    setTimeout(() => app.findInChat(), 0); // once the chat is showing again
  }
  async function pin(conv) {
    try { await actions.setPinned(conv.id, !conv.pinnedAt); toast(conv.pinnedAt ? 'Unpinned.' : 'Pinned to the top.'); } catch (e) { toastError(e); }
  }

  /** A heading, the first few items and, when there are more, a button for the rest. */
  function section(key, title, items, draw, wrap = (nodes) => nodes) {
    if (!items.length) return null;
    const every = all.has(key) || items.length <= FEW[key];
    return h('section', { class: 'inf-s' },
      h('h3', null, title, ' ', h('span', { class: 'muted' }, String(items.length))),
      wrap((every ? items : items.slice(0, FEW[key])).map(draw)),
      every ? null : h('button', { class: 'link', type: 'button', onclick: () => {
        all.add(key);
        paint(store.getState());
        body.querySelector(`[data-item="${key}-${FEW[key]}"]`)?.focus(); // the first of those just added
      } }, `Show all ${items.length}`));
  }

  function shared(s, conv, messages) {
    const { photos, voices, links } = sharedIn(messages);
    const who = (m) => (m.senderId === ME ? 'You' : personOf(s.people, m.senderId).name);
    return [
      section('photos', 'Photos', photos, (m, i) => h('button', {
        class: 'inf-ph', type: 'button', dataset: { item: `photos-${i}`, fk: `ip-${m.id}` }, 'aria-label': `Photo from ${who(m)}, ${dayLabel(m.createdAt)}. Open`,
        onclick: () => openViewer({ photos: photos.toReversed(), id: m.id, nameOf: who, onClose: (id) => refocus(`ip-${id}`, body) || refocus(`ip-${m.id}`, body) }),
      }, photoThumb(m)), (nodes) => h('div', { class: 'inf-phs' }, nodes)),
      section('links', 'Links', links, (l, i) => {
        const u = new URL(l.href);
        return h('div', { class: 'inf-r' },
          h('a', { class: 'inf-m', href: l.href, target: '_blank', rel: 'noopener noreferrer', dataset: { item: `links-${i}` } },
            h('b', null, u.hostname.replace(/^www\./, '')), h('span', null, decode(u.pathname + u.search).replace(/^\/$/, '') || l.href)),
          h('button', { class: 'icon-btn', type: 'button', title: 'Show in chat', 'aria-label': `Show the message with ${u.hostname} in the chat`, onclick: () => goTo(conv, l.message) }, icon('chat', 18)));
      }),
      section('voices', 'Voice messages', voices, (m, i) => h('button', { class: 'inf-r inf-v', type: 'button', dataset: { item: `voices-${i}` }, 'aria-label': `Voice message from ${who(m)}, ${duration(m.media.duration)}. Show in chat`, onclick: () => goTo(conv, m) },
        h('span', { class: 'inf-ic' }, icon('mic', 18)),
        h('span', { class: 'inf-m' }, h('b', null, who(m)), h('span', null, `${duration(m.media.duration)} · ${shortTime(m.createdAt)}`)))),
    ];
  }

  function paint(s) {
    const { conv, person } = subject(s, shown);
    const group = conv?.type === 'group' && !shown.personId;
    const d = group ? convDisplay(conv, s.people) : person;
    const messages = messagesOf(s, conv);
    const n = messages?.length;
    const isOpen = conv && conv.id === s.activeId && s.view === 'chat';
    const top = body.scrollTop;
    mount(head,
      shown.from ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back to the group', title: 'Back to the group', dataset: { fk: 'inf-back' }, onclick: () => actions.closeInfo() }, icon('back', 20)) : null,
      h('div', { class: 'th-t' }, h('h2', { class: 'ch-name' }, group ? 'Group' : 'Person')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close details', title: 'Close (Esc)', dataset: { fk: 'inf-close' }, onclick: () => actions.closeInfo({ all: true }) }, icon('x', 20)));
    const members = group ? [ME, ...conv.memberIds.filter((id) => id !== ME)].map((id) => personOf(s.people, id)) : [];
    const groups = person ? s.conversations.filter((c) => c.type === 'group' && c.memberIds.includes(person.id)) : [];
    const nodes = [
      h('div', { class: 'inf-top' },
        avatarEl(d, 'xl', 'inf-av'),
        h('h3', { class: 'inf-n' }, d.name, d.deletedAt ? h('span', { class: 'muted' }, ' (deleted)') : null),
        !group && d.about ? h('p', { class: 'inf-about' }, d.about) : null,
        h('p', { class: 'inf-meta' }, conv ? [n == null ? '' : `${n} message${n === 1 ? '' : 's'} · `, `Started ${since(conv.createdAt)}`] : 'No chat yet')),
      h('div', { class: 'inf-as' },
        conv && !isOpen && group ? act('Open chat', 'chat', () => actions.openConversation(conv.id)) : null,
        !group && !isOpen && (conv || !d.deletedAt) ? act('Message', 'chat', () => (conv ? actions.openConversation(conv.id) : message(d.id))) : null,
        conv ? act('Search', 'search', () => search(conv)) : null,
        conv && !conv.archivedAt ? act(conv.pinnedAt ? 'Unpin' : 'Pin', conv.pinnedAt ? 'unpin' : 'pin', () => pin(conv)) : null,
        conv ? act(conv.archivedAt ? 'Unarchive' : 'Archive', conv.archivedAt ? 'unarchive' : 'archive', () => toggleArchive(app, conv)) : null,
        conv ? act('Background', 'palette', () => openBackground(app, conv.id)) : null,
        group ? act('Edit', 'pen', () => openGroupEditor(app, conv)) : d.deletedAt ? null : act('Edit', 'pen', () => openPersonForm(app, d))),
      group ? h('section', { class: 'inf-s' }, h('h3', null, 'Members ', h('span', { class: 'muted' }, String(members.length))),
        members.map((p) => h(p.isMe ? 'div' : 'button', {
          class: 'inf-r', type: p.isMe ? null : 'button', dataset: { fk: `im-${p.id}` },
          onclick: p.isMe ? null : () => actions.openInfo({ personId: p.id, from: shown }),
        }, avatarEl(p, 's'), h('span', { class: 'inf-m' }, h('b', null, p.name, p.isMe ? h('span', { class: 'muted' }, ' (you)') : p.deletedAt ? h('span', { class: 'muted' }, ' (deleted)') : null), p.about ? h('span', null, p.about) : null)))) : null,
      conv && messages ? shared(s, conv, messages) : null,
      groups.length ? h('section', { class: 'inf-s' }, h('h3', null, 'Groups ', h('span', { class: 'muted' }, String(groups.length))),
        groups.map((c) => { const g = convDisplay(c, s.people); return h('button', { class: 'inf-r', type: 'button', onclick: () => actions.openConversation(c.id) }, avatarEl(g, 's'), h('span', { class: 'inf-m' }, h('b', null, g.name))); })) : null,
      conv ? h('section', { class: 'inf-s' }, h('button', { class: 'btn danger', type: 'button', onclick: () => deleteChat(app, conv, d.name).catch(toastError) }, icon('trash', 17), group ? 'Delete group' : 'Delete chat')) : null,
    ].flat().filter(Boolean);
    const holder = h('div', null, nodes);
    reuseMedia(body, [holder]);
    mount(body, [...holder.childNodes]);
    body.scrollTop = top;
  }

  function render(s) {
    let info = s.info;
    if (info && !subject(s, info).conv && !info.personId) { actions.closeInfo({ all: true }); return; } // the chat was deleted
    const changed = info !== shown;
    if (changed) {
      const was = shown;
      const inside = root.contains(document.activeElement);
      if (!was) opener = document.activeElement?.closest?.('[data-fk]')?.dataset.fk;
      release?.();
      release = info ? pushLayer(() => { release = null; actions.closeInfo(); }) : null;
      shown = info;
      all = new Set();
      root.hidden = !info;
      if (info) appEl.dataset.info = '';
      else delete appEl.dataset.info;
      if (!info) {
        body.replaceChildren();
        loaded = {};
        if (inside && !refocus(opener ?? '')) document.querySelector('#chat .in')?.focus();
        return;
      }
      body.scrollTop = 0;
      paint(s);
      // Coming back from a member lands on that member; otherwise start at the top.
      if (!(was?.from === info && refocus(`im-${was.personId}`, body))) refocus(info.from ? 'inf-back' : 'inf-close', head);
    } else if (info && (prev.people !== s.people || prev.conversations !== s.conversations || prev.messages !== s.messages || prev.view !== s.view)) paint(s);
    prev = { people: s.people, conversations: s.conversations, messages: s.messages, view: s.view };
  }

  mount(root, head, body);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); actions.closeInfo(); }
  });
  render(store.getState());
  store.subscribe(render);
}

const since = (ts) => (daysAgo(ts) < 2 ? dayLabel(ts).toLowerCase() : dayLabel(ts));

function decode(path) {
  try { return decodeURI(path); } catch { return path; }
}
