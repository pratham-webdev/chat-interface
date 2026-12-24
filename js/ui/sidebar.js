// Conversation list, plus matching messages while you search.
// Chat style: title, search, filter chips, dense rows.
// Workspace style: title, search, "Pinned" (when there are any), "Groups" and "Direct messages" sections.
import { h, mount, avatarEl, refocus } from './dom.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { pushLayer } from './back.js';
import { openPopover, closePopover } from './popover.js';
import { attachPress } from './press.js';
import { toast, toastError } from './toast.js';
import { deleteChat } from './dlg-group.js';
import { toggleArchive } from './archive.js';
import { ME } from '../repo.js';
import { convDisplay, personOf, firstName, isYourTurn, MEDIA_ICON, MEDIA_LABEL } from './model.js';
import { shortTime, fullTime } from '../util/time.js';
import { snippet } from '../util/find.js';
import { plainText } from '../util/format.js';
import { openNewChat, openNewGroup } from './dlg-new.js';
import { openPeople, openPersonForm } from './dlg-people.js';
import { openSettings } from './dlg-settings.js';

const MAX_FOUND = 50;

function preview(conv, people, draft) {
  if (draft) return [h('span', { class: 'cv-draft' }, 'Draft: '), draft.split('\n').find((l) => l.trim())];
  const m = conv.lastMessage;
  if (!m) return h('em', null, conv.type === 'group' ? 'New group' : 'No messages yet');
  const text = plainText(m.text.split('\n').find((l) => l.trim()) || m.text);
  const line = m.media ? [icon(MEDIA_ICON[m.media], 15), ' ', text || MEDIA_LABEL[m.media]] : text;
  if (m.senderId === ME) return ['You: ', line];
  if (conv.type === 'group') return [h('b', null, `${firstName(personOf(people, m.senderId).name)}: `), line];
  return line;
}

const turnDot = () => h('span', { class: 'turn-dot', title: 'Your turn to reply' }, h('span', { class: 'sr-only' }, ' (your turn to reply)'));

function matches(conv, people, q) {
  if (!q) return true;
  const names = [convDisplay(conv, people).name, ...conv.memberIds.filter((id) => id !== ME).map((id) => personOf(people, id).name)];
  return names.some((n) => n.toLocaleLowerCase().includes(q));
}

export function initSidebar(app) {
  const { store, actions } = app;
  const root = document.getElementById('sidebar');
  const collapsed = new Set(['archived']);
  let releaseArchive = null; // while Chat style shows the archived chats
  let built = null;   // style the static parts were built for
  let list;           // the part that re-renders
  const status = h('div', { class: 'sr-only', role: 'status' });
  let chips;
  let prev = {};

  const newMenu = (anchor) => openPopover(anchor, [
    { label: 'New chat', icon: 'person', onSelect: () => openNewChat(app) },
    { label: 'New group', icon: 'group', onSelect: () => openNewGroup(app) },
    { label: 'New person', icon: 'plus', onSelect: () => openPersonForm(app) },
  ], { title: 'Start something' });

  const togglePin = async (conv) => {
    const pin = !conv.pinnedAt;
    try { await actions.setPinned(conv.id, pin); toast(pin ? 'Pinned to the top.' : 'Unpinned.'); } catch (e) { toastError(e); }
  };
  const convOf = (row) => store.getState().conversations.find((c) => c.id === row.dataset.id);

  /** Press and hold, or right-click, a chat. */
  function chatMenu(row, at) {
    const conv = convOf(row);
    if (!conv) return;
    const pin = !conv.pinnedAt;
    closePopover();
    openPopover(row, [
      conv.archivedAt ? null : { label: pin ? 'Pin to top' : 'Unpin', icon: pin ? 'pin' : 'unpin', onSelect: async () => {
        await togglePin(conv);
      } },
      { label: conv.archivedAt ? 'Unarchive' : 'Archive', icon: conv.archivedAt ? 'unarchive' : 'archive', onSelect: () => toggleArchive(app, conv) },
      { label: 'Chat details', icon: 'info', onSelect: () => actions.openInfo({ convId: conv.id }) },
      'sep',
      { label: conv.type === 'group' ? 'Delete group' : 'Delete chat', icon: 'trash', danger: true, onSelect: () => deleteChat(app, conv, convDisplay(conv, store.getState().people).name).catch(toastError) },
    ].filter(Boolean), { title: convDisplay(conv, store.getState().people).name, at });
  }
  attachPress(root, { find: (e) => e.target.closest?.('.cv, .it[data-id]'), open: chatMenu, swipe: {
    at: 72, max: 104,
    can: (row, dir) => dir === 'left' || !convOf(row)?.archivedAt, // archived chats have no pin
    run: (row, dir) => { const conv = convOf(row); if (conv) (dir === 'left' ? toggleArchive(app, conv) : togglePin(conv)); },
  } });
  /** What a swipe will do, shown beside the row while it moves. */
  const swipeLabels = (conv) => ({ left: conv.archivedAt ? 'Unarchive' : 'Archive', right: conv.pinnedAt ? 'Unpin' : 'Pin' });

  const search = () => h('label', { class: 'sb-search' },
    icon('search', 16),
    h('span', { class: 'sr-only' }, 'Search chats and messages'),
    h('input', {
      type: 'search', placeholder: 'Search chats and messages', value: store.getState().query, autocomplete: 'off', spellcheck: 'false',
      oninput: (e) => actions.setQuery(e.target.value),
      onkeydown: (e) => { if (e.key === 'Escape' && e.target.value) { e.preventDefault(); e.target.value = ''; actions.setQuery(''); } },
    }));

  // Phones: a round button within thumb reach replaces the one in the header.
  const fab = () => h('button', { class: 'fab', type: 'button', 'aria-label': 'New chat, group or person', 'aria-haspopup': 'menu', onclick: (e) => newMenu(e.currentTarget) }, icon('plus', 24));

  function build(style) {
    built = style;
    list = h('div', { class: 'sb-list' });
    if (style === 'workspace') {
      chips = null;
      mount(root,
        h('div', { class: 'sb-head' },
          h('h1', { class: 'sb-title' }, 'Practice'),
          h('button', { class: 'ws-new wide-only', type: 'button', title: 'New…', 'aria-label': 'New chat, group or person', 'aria-haspopup': 'menu', onclick: (e) => newMenu(e.currentTarget) }, icon('pen', 17))),
        search(), status, list, fab());
    } else {
      chips = h('div', { class: 'sb-chips', role: 'group', 'aria-label': 'Filter' },
        [['all', 'All'], ['direct', 'Direct'], ['groups', 'Groups']].map(([id, label]) =>
          h('button', { class: 'fchip', type: 'button', dataset: { f: id }, onclick: () => actions.setFilter(id) }, label)));
      mount(root,
        h('div', { class: 'sb-head' },
          h('h1', { class: 'sb-title' }, 'Chats'),
          h('button', { class: 'icon-btn wide-only', type: 'button', title: 'New…', 'aria-label': 'New chat, group or person', 'aria-haspopup': 'menu', onclick: (e) => newMenu(e.currentTarget) }, icon('pen', 20)),
          h('button', { class: 'icon-btn wide-only', type: 'button', title: 'People', 'aria-label': 'People', onclick: () => openPeople(app) }, icon('ppl', 20)),
          h('button', { class: 'icon-btn wide-only', type: 'button', title: 'Settings', 'aria-label': 'Settings', onclick: () => openSettings(app) }, icon('gear', 20))),
        search(), chips, status, list, fab());
    }
  }

  function empty(s) {
    if (s.conversations.length) {
      const where = s.filter === 'groups' ? ' in Groups' : s.filter === 'direct' ? ' in Direct' : '';
      const q = s.query.trim();
      return h('div', { class: 'sb-empty' }, art(q ? 'search' : 'chats'), h('p', null, q ? `No chats or messages${where} match “${q}”.` : `No chats${where} here.`));
    }
    return h('div', { class: 'sb-empty' },
      art('chats'),
      h('p', null, 'No chats yet. Start one with a pretend person, or make a group.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-s', type: 'button', onclick: () => openNewChat(app) }, 'New chat'),
        h('button', { class: 'btn btn-s', type: 'button', onclick: () => openNewGroup(app) }, 'New group')),
      h('button', { class: 'link', type: 'button', onclick: () => actions.startSample().catch(toastError) }, 'Try a sample conversation'));
  }

  function chatRow(conv, s) {
    const d = convDisplay(conv, s.people);
    const turn = isYourTurn(conv, s.people);
    return h('button', {
      class: `cv${conv.id === s.activeId ? ' on' : ''}${turn ? ' turn' : ''}`, type: 'button', dataset: { id: conv.id, fk: `cv-${conv.id}`, ...swipeLabels(conv) },
      'aria-current': conv.id === s.activeId ? 'true' : null, onclick: () => actions.openConversation(conv.id),
    },
    avatarEl(d, 'l'),
    h('span', { class: 'cv-m' },
      h('span', { class: 'cv-t' },
        h('span', { class: 'cv-n' }, d.name, d.deleted ? h('span', { class: 'muted' }, ' (deleted)') : null),
        searching && conv.archivedAt ? h('span', { class: 'tag' }, 'Archived') : null,
        h('span', { class: 'cv-tm' }, shortTime(conv.lastMessage?.createdAt ?? conv.updatedAt)),
        conv.pinnedAt ? h('span', { class: 'cv-pin', title: 'Pinned' }, icon('pin', 14), h('span', { class: 'sr-only' }, 'Pinned')) : null),
      h('span', { class: 'cv-b' }, h('span', { class: 'cv-p' }, preview(conv, s.people, conv.id === s.activeId && s.view === 'chat' ? '' : s.drafts.get(conv.id))), turn ? turnDot() : null)));
  }

  function wsItem(conv, s) {
    const d = convDisplay(conv, s.people);
    const active = conv.id === s.activeId;
    const turn = isYourTurn(conv, s.people);
    return h('button', {
      class: `it${active ? ' on' : ''}${turn ? ' turn' : ''}`, type: 'button', dataset: { id: conv.id, fk: `cv-${conv.id}`, ...swipeLabels(conv) },
      'aria-current': active ? 'true' : null, onclick: () => actions.openConversation(conv.id),
    },
    h('span', { class: 'it-gl' }, d.group ? icon('hash', 16) : avatarEl(d, 'xs')),
    h('span', { class: 'it-n' }, d.name), d.deleted ? h('span', { class: 'muted' }, ' (deleted)') : null,
    searching && conv.archivedAt ? h('span', { class: 'tag' }, 'Archived') : null,
    s.drafts.has(conv.id) && !(active && s.view === 'chat') ? h('span', { class: 'it-draft', title: 'Unsent draft' }, icon('pen', 13), h('span', { class: 'sr-only' }, ' (unsent draft)')) : null,
    turn ? turnDot() : null);
  }

  /** Matching messages, newest first. Choosing one opens its chat at that message. */
  function foundMessages(s, shows) {
    if (!s.found) return [];
    const byId = new Map(s.conversations.map((c) => [c.id, c]));
    return s.found.items.filter((m) => byId.has(m.conversationId) && shows(byId.get(m.conversationId)))
      .map((m) => ({ m, conv: byId.get(m.conversationId) }));
  }

  function foundSection(s, found) {
    if (!found.length) return null;
    return h('section', { class: 'mr-sec', 'aria-label': 'Messages' },
      h('h2', { class: 'mr-h' }, 'Messages'),
      found.slice(0, MAX_FOUND).map(({ m, conv }) => {
        const d = convDisplay(conv, s.people);
        const cut = snippet(plainText(m.text), s.found.query);
        const who = m.senderId === ME ? 'You: ' : conv.type === 'group' ? `${firstName(personOf(s.people, m.senderId).name)}: ` : '';
        return h('button', {
          class: 'mr', type: 'button', dataset: { fk: `mr-${m.id}` },
          onclick: () => actions.openConversation(conv.id, { jump: { id: m.id, query: s.found.query } }),
        },
        h('span', { class: 'mr-t' },
          h('span', { class: 'mr-n' }, d.name),
          h('span', { class: 'mr-tm', title: fullTime(m.createdAt) }, shortTime(m.createdAt))),
        h('span', { class: 'mr-p' }, who, cut ? [cut.before, h('mark', null, cut.match), cut.after] : m.text));
      }),
      found.length > MAX_FOUND ? h('p', { class: 'mr-more' }, `Showing the newest ${MAX_FOUND} of ${found.length}. Type more to narrow it down.`) : null);
  }

  function announce(s, chats, found) {
    const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const text = searching && s.found?.query === s.query.trim() ? `${count(chats, 'chat')}, ${count(found, 'message')} found` : '';
    if (status.textContent !== text) status.textContent = text;
  }

  let searching = false;
  function section(key, label, items, addLabel, onAdd) {
    if (searching && !items.length) return null;
    const open = !collapsed.has(key);
    return h('div', { class: `sb-sec${open ? '' : ' collapsed'}` },
      h('button', {
        class: 'sb-sec-h', type: 'button', 'aria-expanded': String(open), dataset: { fk: `sec-${key}` },
        onclick: () => { if (collapsed.has(key)) collapsed.delete(key); else collapsed.add(key); render(store.getState(), true); },
      }, icon('caret', 12), label),
      items,
      open && !searching && addLabel ? h('button', { class: 'it it-add', type: 'button', dataset: { fk: `add-${key}` }, onclick: onAdd }, h('span', { class: 'it-gl' }, icon('plus', 15)), h('span', { class: 'it-n' }, addLabel)) : null);
  }

  function render(s, force = false) {
    const style = s.settings.chatStyle;
    if (built !== style) { build(style); force = true; }
    if (!force && prev.conversations === s.conversations && prev.people === s.people && prev.activeId === s.activeId
      && prev.filter === s.filter && prev.archived === s.archived && prev.query === s.query && prev.found === s.found && prev.drafts === s.drafts && prev.view === s.view) return;
    prev = s;

    const q = s.query.trim().toLocaleLowerCase();
    searching = !!q;
    const convs = s.conversations.filter((c) => matches(c, s.people, q));
    const settled = !q || s.found?.query === s.query.trim(); // don't say "nothing found" while still looking

    if (style === 'workspace') {
      // While searching, archived chats sit with the others.
      const main = (c) => !c.pinnedAt && (searching || !c.archivedAt);
      const groups = convs.filter((c) => c.type === 'group' && main(c));
      const directs = convs.filter((c) => c.type === 'direct' && main(c));
      const archived = searching ? [] : convs.filter((c) => c.archivedAt);
      const pinned = convs.filter((c) => c.pinnedAt);
      const found = foundMessages(s, () => true);
      announce(s, convs.length, found.length);
      if (!s.conversations.length) { mount(list, empty(s)); return; }
      mount(list,
        pinned.length ? section('pinned', 'Pinned', pinned.map((c) => wsItem(c, s))) : null,
        section('groups', 'Groups', groups.map((c) => wsItem(c, s)), 'New group', () => openNewGroup(app)),
        section('direct', 'Direct messages', directs.map((c) => wsItem(c, s)), 'New chat', () => openNewChat(app)),
        archived.length ? section('archived', `Archived (${archived.length})`, archived.map((c) => wsItem(c, s))) : null,
        foundSection(s, found),
        q && settled && !convs.length && !found.length ? h('div', { class: 'sb-empty' }, art('search'), h('p', null, `No chats or messages match “${s.query.trim()}”.`)) : null);
      return;
    }

    const inArchive = s.archived && !searching;
    root.classList.toggle('in-archive', inArchive);
    if (inArchive) {
      const items = s.conversations.filter((c) => c.archivedAt);
      mount(list,
        h('div', { class: 'sb-head ar-head' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back to chats', title: 'Back to chats (Esc)', dataset: { fk: 'ar-back' }, onclick: leaveArchive }, icon('back', 20)),
          h('h1', { class: 'sb-title' }, 'Archived')),
        items.map((c) => chatRow(c, s)),
        items.length ? null : h('div', { class: 'sb-empty' }, art('archive'), h('p', null, 'No archived chats. Archive one from its menu, or swipe it left on a phone.')));
      return;
    }
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.f === s.filter));
    const inFilter = (c) => s.filter === 'all' || (s.filter === 'groups' ? c.type === 'group' : c.type === 'direct');
    const shown = convs.filter((c) => inFilter(c) && (searching || !c.archivedAt));
    const archived = searching || s.filter !== 'all' ? 0 : s.conversations.filter((c) => c.archivedAt).length;
    const found = foundMessages(s, inFilter);
    announce(s, shown.length, found.length);
    mount(list,
      shown.length && searching ? h('h2', { class: 'mr-h' }, 'Chats') : null,
      archived ? h('button', { class: 'ar-row', type: 'button', dataset: { fk: 'ar-open' }, onclick: enterArchive }, icon('archive', 19), h('span', null, 'Archived'), h('span', { class: 'ar-n' }, String(archived))) : null,
      shown.map((c) => chatRow(c, s)),
      foundSection(s, found),
      !shown.length && !found.length && settled ? empty(s) : null);
  }

  function enterArchive() {
    actions.showArchived(true);
    setTimeout(() => refocus('ar-back', root), 0);
  }
  function leaveArchive() {
    actions.showArchived(false);
    setTimeout(() => refocus('ar-open', root), 0);
  }
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && root.classList.contains('in-archive')) { e.preventDefault(); leaveArchive(); } });
  // Back leaves the archive, but a chat opened from it closes first.
  store.subscribe((s) => {
    const on = s.archived && s.settings.chatStyle === 'chat';
    if (on && !releaseArchive) releaseArchive = pushLayer(() => { releaseArchive = null; leaveArchive(); });
    else if (!on && releaseArchive) { releaseArchive(); releaseArchive = null; }
  });

  render(store.getState(), true);
  store.subscribe((s) => render(s));
}
