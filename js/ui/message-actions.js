// Edit, change sender and delete for a message. One delegated listener per message list.
import { h } from './dom.js';
import { openPopover } from './popover.js';
import { ME } from '../repo.js';
import { activeMembers } from './model.js';
import { confirmDialog } from './dialogs.js';
import { toastError } from './toast.js';

export function attachMessageActions(app, list, repaint) {
  const { store, actions } = app;
  const msgOf = (id) => store.getState().messages.find((m) => m.id === id);
  const convOf = () => { const s = store.getState(); return s.conversations.find((c) => c.id === s.activeId); };

  function markOpen(node, on) { node?.classList.toggle('menu-open', on); }

  function startEdit(node) {
    const m = msgOf(node.dataset.id);
    if (!m || node.classList.contains('editing')) return;
    const tx = node.querySelector('.tx');
    const ta = h('textarea', { class: 'ip edit-ta', rows: '2', 'aria-label': 'Edit message' });
    ta.value = m.text;
    const cancel = () => repaint();
    const save = async () => {
      const value = ta.value;
      if (!value.trim()) {
        if (await confirmDialog({ title: 'Delete this message?', message: 'You cleared the text. Delete the message instead? This can’t be undone.', confirm: 'Delete', danger: true })) {
          try { await actions.deleteMessage(m.id); } catch (e) { toastError(e); }
        } else ta.focus();
        return;
      }
      if (value === m.text) { cancel(); return; }
      try { await actions.editMessage(m.id, value); } catch (e) { toastError(e); }
    };
    const editor = h('div', { class: 'edit-box' }, ta,
      h('div', { class: 'edit-x' },
        h('span', { class: 'muted' }, 'Enter to save · Esc to cancel'),
        h('button', { class: 'btn btn-s', type: 'button', onclick: cancel }, 'Cancel'),
        h('button', { class: 'btn btn-s primary', type: 'button', onclick: save }, 'Save')));
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); save(); }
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
    markOpen(node, true);
    openPopover(anchor, activeMembers(conv, s.people).map((p) => ({
      label: p.id === ME ? `${p.name} (you)` : p.name,
      avatar: p,
      checked: p.id === m.senderId,
      onSelect: async () => { try { await actions.changeSender(m.id, p.id); } catch (e) { toastError(e); } },
    })), { title: 'Change sender to', onClose: () => markOpen(node, false) });
  }

  async function remove(node) {
    const m = msgOf(node.dataset.id);
    if (!m) return;
    const preview = m.text.length > 120 ? `${m.text.slice(0, 120)}…` : m.text;
    const ok = await confirmDialog({ title: 'Delete message?', message: [h('q', { class: 'quote' }, preview), h('br'), 'This can’t be undone.'], confirm: 'Delete', danger: true });
    if (!ok) { node.focus?.(); return; }
    try { await actions.deleteMessage(m.id); } catch (e) { toastError(e); }
  }

  function menu(node, anchor) {
    markOpen(node, true);
    openPopover(anchor, [
      { label: 'Edit', icon: 'pen', onSelect: () => startEdit(node) },
      { label: 'Change sender…', icon: 'swap', onSelect: () => chooseSender(node, anchor) },
      'sep',
      { label: 'Delete', icon: 'trash', danger: true, onSelect: () => remove(node) },
    ], { title: 'Message', onClose: () => markOpen(node, false) });
  }

  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    const node = e.target.closest('.msg');
    if (!btn || !node || !list.contains(node)) return;
    e.stopPropagation();
    const act = btn.dataset.act;
    if (act === 'menu') menu(node, btn);
    else if (act === 'edit') startEdit(node);
    else if (act === 'swap') chooseSender(node, btn);
    else if (act === 'delete') remove(node);
  });

  list.addEventListener('keydown', (e) => {
    const node = e.target.classList?.contains('msg') ? e.target : null;
    if (!node) {
      // Arrow keys move between messages when one has focus.
      return;
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      menu(node, node.querySelector('[data-act]') || node);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const all = [...list.querySelectorAll('.msg')];
      const next = all[all.indexOf(node) + (e.key === 'ArrowUp' ? -1 : 1)];
      next?.focus();
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(node);
    } else if (e.key === 'e' || e.key === 'E') {
      e.preventDefault();
      startEdit(node);
    }
  });
}
