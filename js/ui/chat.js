// The chat pane: empty state, header, message list and composer.
import { h, mount, avatarEl, refocus } from './dom.js';
import { icon } from './icons.js';
import { art } from './art.js';
import { toastError } from './toast.js';
import { ME } from '../repo.js';
import { convDisplay, memberNames, personOf } from './model.js';
import { renderMessages, chatMessages, highlightText, flash } from './messages.js';
import { createComposer } from './composer.js';
import { acceptDrops } from './attach.js';
import { attachMessageActions } from './message-actions.js';
import { openNewChat, openNewGroup } from './dlg-new.js';
import { openChatDetails } from './dlg-group.js';

const NEAR_BOTTOM = 120;
const SHOW_JUMP = 320; // px above the newest message before the jump button appears

export function initChat(app) {
  const { store, actions } = app;
  const root = document.getElementById('chat');
  let built = null;
  let refs = null;
  let prev = {};

  function emptyState() {
    const s = store.getState();
    const hasChats = s.conversations.length > 0;
    return h('div', { class: 'chat-empty' },
      art('chats'),
      h('h2', null, hasChats ? 'Pick a chat' : 'Practise a conversation'),
      h('p', null, hasChats
        ? 'Choose a chat on the left, or start a new one.'
        : 'Create a pretend person or a group, then write the conversation. Most of the time you type as yourself; switch to write their replies too.'),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => openNewChat(app) }, icon('person', 18), 'New chat'),
        h('button', { class: 'btn', type: 'button', onclick: () => openNewGroup(app) }, icon('group', 18), 'New group')),
      hasChats ? null : h('button', { class: 'link', type: 'button', onclick: () => actions.startSample().catch(toastError) }, 'Try a sample conversation'));
  }

  function header(conv, s) {
    const d = convDisplay(conv, s.people);
    const ws = s.settings.chatStyle === 'workspace';
    const others = conv.memberIds.filter((id) => id !== ME).map((id) => personOf(s.people, id));
    const sub = conv.type === 'group'
      ? memberNames(conv, s.people).join(', ')
      : d.deleted ? 'This person was deleted' : (d.other.about || 'Direct chat');
    const details = () => openChatDetails(app, conv.id);
    return [
      h('button', { class: 'icon-btn back', type: 'button', 'aria-label': 'Back to chats', dataset: { fk: 'ch-back' }, onclick: () => {
        actions.back();
        setTimeout(() => refocus(`cv-${conv.id}`), 0); // land on the chat you just left
      } }, icon('back', 20)),
      ws && d.group ? h('span', { class: 'ch-av', 'aria-hidden': 'true' }, icon('hash', 18)) : avatarEl(d, ws ? 's' : 'm'),
      h('button', { class: 'ch-who', type: 'button', onclick: details, title: 'Chat details', dataset: { fk: 'ch-who' } },
        h('span', { class: 'ch-name' }, d.name, d.deleted ? h('span', { class: 'muted' }, ' (deleted)') : null),
        h('span', { class: 'ch-sub' }, sub)),
      d.group ? h('button', { class: 'ch-stack', type: 'button', onclick: details, dataset: { fk: 'ch-stack' }, 'aria-label': `${conv.memberIds.length} members` },
        others.slice(0, 3).map((p) => avatarEl(p, 'xs')), h('span', { class: 'n' }, String(conv.memberIds.length))) : null,
      h('button', { class: 'icon-btn ch-more', type: 'button', 'aria-label': 'Chat details', title: 'Chat details', dataset: { fk: 'ch-more' }, onclick: details }, icon('dots', 20)),
    ];
  }

  function build(s) {
    const head = h('header', { class: 'ch' });
    const inner = h('div', { class: 'msgs-inner' });
    const msgs = h('div', { class: 'msgs', role: 'log', 'aria-label': 'Messages', tabindex: '-1' }, inner);
    const composer = createComposer(app, {
      convId: s.activeId,
      onEditLast: () => messageActions.editLast(store.getState().senderId, () => composer.focus()),
    });
    const jump = h('button', { class: 'jump', type: 'button', hidden: true, 'aria-label': 'Jump to the newest message', title: 'Newest message', onclick: () => {
      msgs.scrollTo({ top: msgs.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    } }, icon('down', 22));
    composer.el.append(jump);
    mount(root, head, msgs, composer.el);
    refs?.ro?.disconnect();
    // When the composer grows (long draft, "Writing as" strip) or the window resizes,
    // stay pinned to the newest message if you were already at the bottom.
    msgs.addEventListener('scroll', () => {
      const below = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight;
      refs.pinned = below < NEAR_BOTTOM;
      jump.hidden = below < SHOW_JUMP;
    }, { passive: true });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (refs?.pinned) msgs.scrollTop = msgs.scrollHeight; }) : null;
    ro?.observe(msgs);
    ro?.observe(inner);
    ro?.observe(composer.el);
    refs = { convId: s.activeId, head, msgs, inner, composer, count: -1, ro, pinned: true };
    const messageActions = attachMessageActions(app, msgs, () => paint(store.getState(), true), { onReply: () => refs?.composer.focus() });
    prev = {};
  }

  function paint(s, keepScroll = false) {
    const conv = s.conversations.find((c) => c.id === s.activeId);
    if (!conv) return;
    const el = refs.msgs;
    const fresh = refs.count < 0;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM;
    // Only a new message at the end scrolls down; a restored one further up doesn't.
    const messages = chatMessages(s.messages, s.settings.chatStyle);
    const lastId = messages[messages.length - 1]?.id;
    const grew = !fresh && messages.length > refs.count && lastId !== refs.lastId;
    const top = el.scrollTop;
    renderMessages(refs.inner, { messages, all: s.messages, people: s.people, conv, style: s.settings.chatStyle });
    if (grew && messages.length === refs.count + 1) refs.inner.lastElementChild?.classList.add('arrive');
    refs.count = messages.length;
    refs.lastId = lastId;
    if (!keepScroll && (fresh || grew || nearBottom)) el.scrollTop = el.scrollHeight;
    else el.scrollTop = top;
    markFound(s);
  }

  const messageNode = (id) => refs.inner.querySelector(`.msg[data-id="${CSS.escape(id)}"]`);

  /** Highlight the searched words in the message you jumped to (again after each repaint). */
  function markFound(s) {
    const node = s.jump && messageNode(s.jump.id);
    if (node || !s.jump) highlightText(node, s.jump?.query); // otherwise it's in the thread pane
  }

  function jumpTo(id) {
    const node = messageNode(id);
    if (!node) return;
    refs.pinned = false;
    flash(refs.inner, node);
  }

  /** A chat's own background; without one it follows the setting for all chats. */
  function dress(conv) {
    for (const el of [root, document.getElementById('thread')]) {
      if (conv?.background) {
        el.dataset.bg = conv.background.preset;
        el.dataset.wall = conv.background.pattern ? 'on' : 'plain';
      } else { delete el.dataset.bg; delete el.dataset.wall; }
    }
  }

  function render(s) {
    if (!s.activeId) {
      dress(null);
      if (built !== 'empty' || prev.hasChats !== s.conversations.length > 0) {
        built = 'empty';
        refs?.ro?.disconnect();
        refs = null;
        prev = { hasChats: s.conversations.length > 0 };
        mount(root, emptyState());
      }
      return;
    }
    const conv = s.conversations.find((c) => c.id === s.activeId);
    if (!conv) return;
    dress(conv);
    const key = `${s.activeId}|${s.settings.chatStyle}`;
    const isNew = built !== key;
    if (isNew) { build(s); built = key; }

    if (isNew || prev.conv !== conv || prev.people !== s.people) mount(refs.head, header(conv, s));
    if (isNew || prev.messages !== s.messages || prev.people !== s.people || prev.memberIds !== conv.memberIds) paint(s);
    refs.composer.update(s, conv);
    if (s.jump && s.jump !== prev.jump) { markFound(s); jumpTo(s.jump.id); }
    else if (prev.jump && !s.jump) markFound(s);
    if (isNew && !s.jump && matchMedia('(min-width: 720px)').matches) refs.composer.focus();
    prev = { jump: s.jump, conv, people: s.people, messages: s.messages, memberIds: conv.memberIds };
  }

  acceptDrops(root, () => refs?.composer);
  render(store.getState());
  store.subscribe(render);
}
