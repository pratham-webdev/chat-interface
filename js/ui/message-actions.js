// Edit, change sender and delete for a message. One delegated listener per message list.
import { h } from './dom.js';
import { openPopover } from './popover.js';
import { ME } from '../repo.js';
import { activeMembers, isReadOnly } from './model.js';
import { focusMessage, setTabStop } from './messages.js';
import { confirmDialog } from './dialogs.js';
import { toastError } from './toast.js';

export function attachMessageActions(app, list, repaint) {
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

  function startEdit(node) {
    const m = msgOf(node.dataset.id);
    if (!m || node.classList.contains('editing')) return;
    const tx = node.querySelector('.tx');
    const ta = h('textarea', { class: 'ip edit-ta', rows: '2', 'aria-label': 'Edit message' });
    ta.value = m.text;
    const cancel = () => { repaint(); restoreFocus(m.id); };
    const save = async () => {
      const value = ta.value;
      if (!value.trim()) {
        if (await confirmDialog({ title: 'Delete this message?', message: 'You cleared the text. Delete the message instead? This can’t be undone.', confirm: 'Delete', danger: true })) {
          const i = indexOf(m.id);
          try { await actions.deleteMessage(m.id); restoreFocus(m.id, i); } catch (e) { toastError(e); }
        } else ta.focus();
        return;
      }
      if (value === m.text) { cancel(); return; }
      try { await actions.editMessage(m.id, value); restoreFocus(m.id); } catch (e) { toastError(e); }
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
    tx.replaceWith(editor);
    grow();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function chooseSender(node, anchor) {
    const m = msgOf(node.dataset.id);
    const conv = convOf();
    if (!m || !conv) return;
    const s = store.getState();
    if (isReadOnly(conv, s.people)) { toastError({ code: 'READ_ONLY' }); return; }
    markOpen(node, true);
    openPopover(anchor, activeMembers(conv, s.people).map((p) => ({
      label: p.id === ME ? `${p.name} (you)` : p.name,
      avatar: p,
      checked: p.id === m.senderId,
      onSelect: async () => { try { await actions.changeSender(m.id, p.id); restoreFocus(m.id); } catch (e) { toastError(e); } },
    })), { title: 'Change sender to', onClose: () => markOpen(node, false) });
  }

  async function remove(node) {
    const m = msgOf(node.dataset.id);
    if (!m) return;
    const preview = m.text.length > 120 ? `${m.text.slice(0, 120)}…` : m.text;
    const ok = await confirmDialog({ title: 'Delete message?', message: [h('q', { class: 'quote' }, preview), h('br'), 'This can’t be undone.'], confirm: 'Delete', danger: true });
    if (!ok) { focusMessage(list, byId(m.id)); return; }
    const i = indexOf(m.id);
    try { await actions.deleteMessage(m.id); restoreFocus(m.id, i); } catch (e) { toastError(e); }
  }

  function menu(node, anchor) {
    const s = store.getState();
    const ro = isReadOnly(convOf(), s.people);
    markOpen(node, true);
    openPopover(anchor, [
      { label: 'Edit', icon: 'pen', onSelect: () => startEdit(node) },
      ro ? null : { label: 'Change sender…', icon: 'swap', onSelect: () => chooseSender(node, anchor) },
      'sep',
      { label: 'Delete', icon: 'trash', danger: true, onSelect: () => remove(node) },
    ].filter(Boolean), { title: 'Message', onClose: () => markOpen(node, false) });
  }

  const touch = matchMedia('(hover: none)');
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    const node = e.target.closest('.msg');
    if (!node || !list.contains(node) || node.classList.contains('editing')) return;
    if (e.target.closest('.tx a')) return; // a link opens; it isn't a tap on the message
    if (!btn) {
      // On touch screens there's no hover, so a tap on a message opens its actions (unless text is being selected).
      if (touch.matches && !String(getSelection()).length) menu(node, node.querySelector('.b') || node);
      return;
    }
    e.stopPropagation();
    const act = btn.dataset.act;
    if (act === 'menu') menu(node, btn);
    else if (act === 'edit') startEdit(node);
    else if (act === 'swap') chooseSender(node, btn);
    else if (act === 'delete') remove(node);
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
    } else if (onRow && (e.key === 'e' || e.key === 'E')) {
      e.preventDefault();
      startEdit(node);
    }
  });
}
