// Workspace style: the thread pane. A message, its replies, and a box to add one.
// Beside the chat on wide screens, on top of it on narrower ones.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { convDisplay, personOf } from './model.js';
import { renderMessages, focusMessage, highlightText, flash } from './messages.js';
import { createComposer } from './composer.js';
import { acceptDrops } from './attach.js';
import { attachMessageActions } from './message-actions.js';
import { pushLayer } from './back.js';

const NEAR_BOTTOM = 80;

export function initThread(app) {
  const { store, actions } = app;
  const appEl = document.getElementById('app');
  const root = document.getElementById('thread');
  const touch = matchMedia('(hover: none)');
  let refs = null; // while open
  let prev = {};

  const inThread = (s, id) => s.messages.filter((m) => m.id === id || m.threadId === id);
  const nodeOf = (id) => refs.inner.querySelector(`.msg[data-id="${CSS.escape(id)}"]`);

  function build(id) {
    const head = h('header', { class: 'ch th-head' });
    const inner = h('div', { class: 'msgs-inner' });
    const list = h('div', { class: 'msgs', role: 'log', 'aria-label': 'Thread', tabindex: '-1' }, inner);
    const composer = createComposer(app, {
      convId: store.getState().activeId, threadId: id,
      onEditLast: () => messageActions.editLast(store.getState().senderId, () => composer.focus()),
    });
    mount(root, head, list, composer.el);
    refs = { id, head, list, inner, composer, pinned: true, count: 0, last: null, release: pushLayer(() => actions.openThread(null)) };
    list.addEventListener('scroll', () => { if (refs) refs.pinned = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM; }, { passive: true });
    const ro = new ResizeObserver(() => { if (refs?.pinned) list.scrollTop = list.scrollHeight; });
    ro.observe(list);
    ro.observe(inner);
    refs.ro = ro;
    const messageActions = attachMessageActions(app, list, () => paint(store.getState()), { inThread: true });
  }

  function close() {
    const { id, ro, release } = refs;
    const hadFocus = root.contains(document.activeElement);
    ro.disconnect();
    release();
    refs = null;
    prev = {};
    root.hidden = true;
    root.replaceChildren();
    delete appEl.dataset.thread;
    if (hadFocus) {
      const list = document.querySelector('#chat .msgs');
      focusMessage(list, list?.querySelector(`.msg[data-id="${CSS.escape(id)}"]`));
    }
  }

  function paint(s) {
    const conv = s.conversations.find((c) => c.id === s.activeId);
    const messages = inThread(s, refs.id);
    const top = refs.list.scrollTop;
    const last = messages[messages.length - 1]?.id;
    renderMessages(refs.inner, { messages, all: s.messages, people: s.people, conv, style: 'workspace', thread: refs.id });
    const grew = refs.count > 0 && messages.length > refs.count && last !== refs.last;
    refs.list.scrollTop = refs.pinned || grew ? refs.list.scrollHeight : top;
    refs.count = messages.length;
    refs.last = last;
    mark(s);
  }

  function mark(s) {
    const node = s.jump && nodeOf(s.jump.id);
    if (node) highlightText(node, s.jump.query);
  }

  function render(s) {
    const conv = s.conversations.find((c) => c.id === s.activeId);
    const id = conv && s.view === 'chat' && s.settings.chatStyle === 'workspace' ? s.threadId : null;
    if (refs && refs.id !== id) close();
    if (!id) return;
    const isNew = !refs;
    if (isNew) {
      build(id);
      root.hidden = false;
      appEl.dataset.thread = 'open';
    }
    if (isNew || prev.messages !== s.messages || prev.people !== s.people || prev.conv?.memberIds !== conv.memberIds) {
      const list = inThread(s, id);
      if (!list.length) { actions.openThread(null); return; } // its last message was deleted
      const starter = list.find((m) => m.id === id);
      const d = convDisplay(conv, s.people);
      mount(refs.head,
        h('div', { class: 'th-t' },
          h('h2', { class: 'ch-name' }, 'Thread'),
          h('span', { class: 'ch-sub' }, d.group ? `#${d.name}` : starter ? `Started by ${personOf(s.people, starter.senderId).name}` : d.name)),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close thread', title: 'Close thread (Esc)', dataset: { fk: 'th-close' }, onclick: () => actions.openThread(null) }, icon('x', 20)));
      paint(s);
    }
    refs.composer.update(s, conv);
    const target = s.jump && s.jump !== prev.jump ? nodeOf(s.jump.id) : null;
    if (target && s.jump.id !== id) {
      refs.pinned = false;
      mark(s);
      flash(refs.inner, target, s.jump);
    } else if (isNew && !s.jump?.quiet && !touch.matches) refs.composer.focus();
    prev = { conv, people: s.people, messages: s.messages, jump: s.jump };
  }

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); actions.openThread(null); }
  });

  acceptDrops(root, () => refs?.composer);
  render(store.getState());
  store.subscribe(render);
}
