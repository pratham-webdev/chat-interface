// What you can do with a message: react, reply, copy, edit, change sender, delete. One delegated listener per message list.
// To add an action, add an entry to ACTIONS below: it shows up in the menu, and any element inside a
// message with data-act="<its id>" runs it too (that's how the Workspace toolbar works).
import { h } from './dom.js';
import { openPopover, closePopover } from './popover.js';
import { pushLayer } from './back.js';
import { attachPress } from './press.js';
import { openDialog } from './dialogs.js';
import { createEmojiPicker } from './emoji.js';
import { openCalendar } from './calendar.js';
import { ME } from '../repo.js';
import { activeMembers, isReadOnly, personOf } from './model.js';
import { focusMessage, setTabStop } from './messages.js';
import { toast, toastError } from './toast.js';
import { offerUndo, undoNow } from './undo.js';
import { saveMedia } from './media.js';
import { toggleVoice, nextRate } from './voice.js';
import { openViewer } from './viewer.js';

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Older browsers, or a page without clipboard permission.
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' }, 'aria-hidden': 'true' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand?.('copy');
    ta.remove();
    if (!ok) throw new Error('Copy failed');
  }
}

export function attachMessageActions(app, list, repaint, { onReply, inThread = false } = {}) {
  const { store, actions } = app;
  const msgOf = (id) => store.getState().messages.find((m) => m.id === id);
  const convOf = () => { const s = store.getState(); return s.conversations.find((c) => c.id === s.activeId); };

  function markOpen(node, on) { node?.classList.toggle('menu-open', on); }
  const byId = (id) => list.querySelector(`.msg[data-id="${CSS.escape(id)}"]`);
  /** After a re-render, put focus back on the message (or a neighbour if it was deleted). */
  function restoreFocus(id, fallbackIndex) {
    setTimeout(() => {
      const node = byId(id) || [...list.querySelectorAll('.msg')][Math.max(0, fallbackIndex - 1)];
      if (node) focusMessage(list, node);
    }, 0);
  }
  const indexOf = (id) => [...list.querySelectorAll('.msg')].findIndex((n) => n.dataset.id === id);

  const canEdit = (m) => m.media?.kind !== 'voice'; // there's no text to change

  /** done: runs after the edit is saved or cancelled, instead of focusing the message. */
  function startEdit(node, done) {
    const m = msgOf(node.dataset.id);
    if (!m || !canEdit(m) || node.classList.contains('editing')) return;
    const tx = node.querySelector('.tx'); // a photo may have no caption yet
    const label = m.media ? 'Edit caption' : 'Edit message';
    const ta = h('textarea', { class: 'ip edit-ta', rows: '2', 'aria-label': label, placeholder: m.media ? 'Add a caption' : null });
    ta.value = m.text;
    let releaseBack = () => {};
    const cancel = () => { releaseBack(); repaint(); finish(); };
    const finish = () => (done ? setTimeout(done, 0) : restoreFocus(m.id));
    const save = async () => {
      const value = ta.value;
      if (!value.trim() && !m.media) {
        releaseBack();
        remove(node); // cleared text means delete; Undo brings the original back
        return;
      }
      if (value === m.text) { cancel(); return; }
      try { await actions.editMessage(m.id, value); releaseBack(); finish(); } catch (e) { toastError(e); }
    };
    const editor = h('div', { class: 'edit-box' }, ta,
      h('div', { class: 'edit-x' },
        h('span', { class: 'muted' }, store.getState().settings.enterToSend ? 'Enter to save · Esc to cancel' : 'Ctrl/⌘+Enter to save · Esc to cancel'),
        h('button', { class: 'btn btn-s', type: 'button', onclick: cancel }, 'Cancel'),
        h('button', { class: 'btn btn-s primary', type: 'button', onclick: save }, 'Save')));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
      else if (e.key === 'Enter' && !e.isComposing) {
        const enterToSend = store.getState().settings.enterToSend;
        const mod = e.ctrlKey || e.metaKey;
        if ((enterToSend && !e.shiftKey && !mod) || (!enterToSend && mod)) { e.preventDefault(); save(); }
      }
    });
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 240)}px`; };
    ta.addEventListener('input', grow);
    node.classList.add('editing');
    node.querySelector('.tm')?.setAttribute('hidden', '');
    if (tx) tx.replaceWith(editor);
    else node.querySelector('.ph').after(editor);
    grow();
    releaseBack = pushLayer(cancel);
    ta.focus();
    editor.scrollIntoView({ block: 'nearest' });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function chooseSender(node, anchor) {
    const m = msgOf(node.dataset.id);
    const conv = convOf();
    if (!m || !conv) return;
    const s = store.getState();
    if (isReadOnly(conv, s.people)) { toastError({ code: 'READ_ONLY' }); return; }
    openPopover(anchor, activeMembers(conv, s.people).map((p) => ({
      label: p.id === ME ? `${p.name} (you)` : p.name,
      avatar: p,
      checked: p.id === m.senderId,
      onSelect: async () => { try { await actions.changeSender(m.id, p.id); restoreFocus(m.id); } catch (e) { toastError(e); } },
    })), { title: 'Change sender to', onClose: () => markOpen(node, false) });
    markOpen(node, !!document.querySelector('.pop'));
  }

  async function remove(node) {
    const m = msgOf(node.dataset.id);
    if (!m) return;
    const i = indexOf(m.id);
    try {
      const deleted = await actions.deleteMessage(m.id);
      restoreFocus(m.id, i);
      offerUndo('Message deleted', async () => {
        await actions.restoreMessage(deleted);
        if (store.getState().activeId === m.conversationId) restoreFocus(m.id, i);
      }, toastError);
    } catch (e) { toastError(e); }
  }

  async function copy(node) {
    const m = msgOf(node.dataset.id);
    if (!m) return;
    try { await copyText(m.text); toast('Copied.'); } catch { toast('Couldn’t copy that. Select the text and copy it instead.', 'err'); }
  }

  async function save(node) {
    try { await saveMedia(msgOf(node.dataset.id)); } catch (e) { toastError(e); }
  }
  function openPhoto(node) {
    const s = store.getState();
    openViewer({
      photos: s.messages.filter((m) => m.media?.kind === 'photo'), // the whole chat's, threads included
      id: node.dataset.id,
      nameOf: (m) => (m.senderId === ME ? 'You' : personOf(s.people, m.senderId).name),
      onClose: (id) => focusMessage(list, byId(id) ?? byId(node.dataset.id)),
    });
  }

  const canThread = () => !inThread && store.getState().settings.chatStyle === 'workspace';
  const readOnly = () => isReadOnly(convOf(), store.getState().people);

  function reply(node) {
    if (readOnly()) { toastError({ code: 'READ_ONLY' }); return; }
    actions.setReply(node.dataset.id);
    onReply();
  }

  function openThread(node) {
    actions.openThread(node.dataset.id);
  }

  async function react(node, emoji) {
    const id = node.dataset.id;
    try { await actions.react(id, emoji); restoreFocus(id, indexOf(id)); } catch (e) { toastError(e); }
  }
  function pickReaction(node) {
    if (readOnly()) { toastError({ code: 'READ_ONLY' }); return; }
    let dialog;
    const picker = createEmojiPicker({
      onPick: (char) => { picker.close(); react(node, char); },
      onClose: () => dialog?.close(),
    });
    const s = store.getState();
    openDialog({
      title: s.senderId === ME ? 'React' : `React as ${personOf(s.people, s.senderId).name}`,
      body: (api) => { dialog = api; return picker.el; },
      onOpen: () => picker.openBrowse({ focusSearch: !matchMedia('(hover: none)').matches }),
    }).finally(() => picker.close());
  }

  /**
   * The message menu, top to bottom: { id, label (or label(context)), icon, danger?, sep? (line above), show?({ message, conv, readOnly }), run(node, anchor) }
   */
  const ACTIONS = [
    { id: 'react', label: 'React…', show: () => false, run: pickReaction }, // in the menu it's the row of emoji on top
    { id: 'reply', label: 'Reply', icon: 'reply', show: (c) => !c.readOnly && !inThread, run: reply },
    { id: 'thread', label: 'Reply in thread', icon: 'thread', show: (c) => !c.readOnly && canThread(), run: openThread },
    { id: 'copy', label: 'Copy', icon: 'copy', show: (c) => !!c.message.text, run: copy },
    { id: 'save', label: (c) => (c.message.media.kind === 'voice' ? 'Save voice message' : 'Save photo'), icon: 'download', show: (c) => !!c.message.media, run: save },
    { id: 'photo', label: 'Open photo', show: () => false, run: openPhoto }, // tap it instead
    { id: 'play', label: 'Play', show: () => false, run: (node) => toggleVoice(msgOf(node.dataset.id)) },
    { id: 'rate', label: 'Speed', show: () => false, run: nextRate },
    { id: 'edit', label: (c) => (!c.message.media ? 'Edit' : c.message.text ? 'Edit caption' : 'Add a caption'), show: (c) => canEdit(c.message), icon: 'pen', run: (node) => startEdit(node) },
    { id: 'swap', label: 'Change sender…', icon: 'swap', show: (c) => !c.readOnly, run: chooseSender },
    { id: 'delete', label: 'Delete', icon: 'trash', danger: true, sep: true, run: remove },
  ];

  /** at: open where the pointer is, instead of next to the anchor. */
  function menu(node, anchor, at) {
    const conv = convOf();
    const ctx = { message: msgOf(node.dataset.id), conv, readOnly: isReadOnly(conv, store.getState().people) };
    if (!ctx.message) return;
    const items = ACTIONS.filter((a) => !a.show || a.show(ctx)).flatMap((a) => [
      a.sep ? 'sep' : null,
      { label: typeof a.label === 'function' ? a.label(ctx) : a.label, icon: a.icon, danger: a.danger, onSelect: () => a.run(node, anchor) },
    ]).filter(Boolean);
    if (at) closePopover(); // a second right-click moves the menu rather than closing it
    const me = store.getState().senderId;
    const quick = ctx.readOnly ? null : [
      ...QUICK.map((char) => ({
        char, label: `React ${char}`, on: !!ctx.message.reactions?.find((r) => r.emoji === char)?.by.includes(me), onSelect: () => react(node, char),
      })),
      { icon: 'plus', label: 'More emoji', onSelect: () => pickReaction(node) },
    ];
    openPopover(anchor, items, { title: 'Message', quick, at, onClose: () => markOpen(node, false) });
    markOpen(node, !!document.querySelector('.pop'));
  }

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (btn?.dataset.act === 'day') { openCalendar(app, Number(btn.dataset.at)); return; }
    if (btn?.dataset.root) { actions.openThread(btn.dataset.root); return; }
    const node = e.target.closest('.msg');
    if (!btn || !node || !list.contains(node) || node.classList.contains('editing')) return;
    e.stopPropagation();
    if (btn.dataset.act === 'menu') menu(node, btn);
    else if (btn.dataset.act === 'goto') actions.showMessage(btn.dataset.to);
    else if (btn.dataset.act === 'toggle-reaction') react(node, btn.dataset.emoji);
    else ACTIONS.find((a) => a.id === btn.dataset.act)?.run(node, btn);
  });

  // Phones: press and hold a message, or swipe it right to reply. Computers: right-click it.
  attachPress(list, {
    find: (e) => {
      if (e.type === 'pointerdown' && e.target.closest?.('.vo input')) return null; // dragging through a recording isn't a swipe
      const node = e.target.closest?.('.msg');
      return node && list.contains(node) && !node.classList.contains('editing') ? node : null;
    },
    open: (node, at) => { if (at) menu(node, node.querySelector('.b') || node, at); }, // the keyboard has its own handler below
    swipe: { can: (node, dir) => dir === 'right' && !readOnly() && !inThread, run: reply },
  });

  // Keep the roving Tab stop on whichever message last had focus.
  list.addEventListener('focusin', (e) => {
    const node = e.target.closest?.('.msg');
    if (node && node.tabIndex !== 0) setTabStop(list, node);
  });

  list.addEventListener('keydown', (e) => {
    if (e.target.closest('textarea, input')) return;
    const node = e.target.closest('.msg');
    if (!node || !list.contains(node)) return;
    const onRow = e.target === node;
    if (onRow && (e.key === 'Enter' || e.key === ' ' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
      e.preventDefault();
      menu(node, node.querySelector('[data-act]') || node);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const all = [...list.querySelectorAll('.msg')];
      const next = all[all.indexOf(node) + (e.key === 'ArrowUp' ? -1 : 1)];
      if (next) focusMessage(list, next);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const all = [...list.querySelectorAll('.msg')];
      focusMessage(list, e.key === 'Home' ? all[0] : all[all.length - 1]);
    } else if (onRow && e.key === 'Delete') {
      e.preventDefault();
      remove(node);
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      if (undoNow()) e.preventDefault();
    } else if (onRow && !inThread && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'r') {
      e.preventDefault();
      reply(node);
    } else if (onRow && canThread() && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't') {
      e.preventDefault();
      openThread(node);
    } else if (onRow && (e.key === 'e' || e.key === 'E')) {
      e.preventDefault();
      startEdit(node);
    }
  });

  return {
    /** Edit the newest message from this sender (the up arrow in an empty message box). */
    editLast(senderId, done) {
      const m = store.getState().messages.findLast((x) => x.senderId === senderId && canEdit(x) && byId(x.id));
      const node = m && byId(m.id);
      if (!node) return false;
      startEdit(node, done);
      node.scrollIntoView({ block: 'nearest' });
      return true;
    },
  };
}
