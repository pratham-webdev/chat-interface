// Message box with the "Sending as" chip. The sender resets to Me after every send.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { openPopover } from './popover.js';
import { ME } from '../repo.js';
import { activeMembers, convDisplay, firstName, isReadOnly, personOf } from './model.js';
import { toastError } from './toast.js';
import { openChatDetails } from './dlg-group.js';
import { createEmojiPicker } from './emoji.js';

const clip = (s, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const touch = matchMedia('(hover: none)');
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function createComposer(app, { text = '' } = {}) {
  const { store, actions } = app;
  let sending = false;
  let prev = {};

  const ta = h('textarea', { class: 'in', rows: '1', 'aria-label': 'Message', enterkeyhint: 'send' });
  ta.value = text;
  const strip = h('div', { class: 'as-strip', 'aria-live': 'polite' });
  const chip = h('button', { class: 'sender-chip', type: 'button', 'aria-haspopup': 'menu' });
  const hint = h('span', { class: 'hint' });
  const send = h('button', { class: 'send', type: 'button', 'aria-label': 'Send', title: 'Send' }, icon('send', 18));
  const emo = h('button', { class: 'emo-btn', type: 'button', 'aria-label': 'Emoji', title: 'Emoji (or type : and a name)', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('smile', 22));
  const box = h('div', { class: 'box' }, strip, ta, h('div', { class: 'tb' }, chip, emo, hint, h('span', { class: 'grow' }), send));
  const readonly = h('div', { class: 'readonly', hidden: true });

  // ---- Emoji: the button opens a browsable picker; ":name" in the text opens it filtered. ----
  let colonStart = -1;   // where the ":" of the current :query is
  let dismissedAt = -1;  // Esc on a :query keeps it closed until you start another one
  const picker = createEmojiPicker({
    onPick: insertEmoji,
    onClose: () => {
      colonStart = -1;
      emo.setAttribute('aria-expanded', 'false');
      ta.removeAttribute('aria-activedescendant');
    },
  });
  function insertEmoji(char) {
    const colon = picker.mode === 'colon' && colonStart >= 0;
    const start = colon ? colonStart : ta.selectionStart;
    const end = colon ? ta.selectionStart : ta.selectionEnd;
    ta.setRangeText(char, start, end, 'end');
    autosize();
    if (colon) { picker.close(); ta.focus(); }
    else if (!touch.matches) ta.focus(); // on phones keep the picker up and the keyboard down
  }
  function checkColon() {
    if (ta.selectionStart !== ta.selectionEnd) { if (picker.mode === 'colon') picker.close(); return; }
    const before = ta.value.slice(0, ta.selectionStart);
    const m = /(^|\s):([\p{L}\p{N}_+-]{0,30})$/u.exec(before);
    if (!m) { dismissedAt = -1; if (picker.mode === 'colon') picker.close(); return; }
    const start = before.length - m[2].length - 1;
    if (start === dismissedAt) return;
    colonStart = start;
    picker.openColon(m[2]);
    syncActive();
  }
  function syncActive() {
    if (picker.mode === 'colon' && picker.activeId) ta.setAttribute('aria-activedescendant', picker.activeId);
    else ta.removeAttribute('aria-activedescendant');
  }
  ta.setAttribute('aria-autocomplete', 'list');
  ta.addEventListener('input', checkColon);
  ta.addEventListener('keyup', (e) => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) checkColon(); });
  ta.addEventListener('focus', () => { if (touch.matches && picker.mode === 'browse') picker.close(); });
  emo.addEventListener('pointerdown', keepFocusIfTyping);
  emo.addEventListener('mousedown', keepFocusIfTyping);
  emo.addEventListener('click', () => {
    if (picker.mode === 'browse') { picker.close(); if (!touch.matches) ta.focus(); return; }
    picker.close();
    picker.openBrowse({ focusSearch: !touch.matches });
    emo.setAttribute('aria-expanded', 'true');
    if (touch.matches) ta.blur(); // swap the keyboard for the picker, like phone chat apps
  });
  function keepFocusIfTyping(e) { if (document.activeElement === ta && !touch.matches) e.preventDefault(); }

  const el = h('div', { class: 'composer' }, picker.el, box);

  const autosize = () => {
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 168)}px`;
    send.disabled = !ta.value.trim() || sending;
  };

  async function submit() {
    if (sending || !ta.value.trim()) return;
    sending = true;
    send.disabled = true;
    try {
      await actions.send(ta.value);
      ta.value = '';
      dismissedAt = -1;
      if (picker.mode === 'colon') picker.close();
    } catch (e) {
      toastError(e);
    } finally {
      sending = false;
      autosize();
      if (document.activeElement !== ta && !touch.matches) ta.focus();
    }
  }

  function senderMenu() {
    const s = store.getState();
    const conv = s.conversations.find((c) => c.id === s.activeId);
    if (!conv) return;
    const members = activeMembers(conv, s.people);
    const items = members.map((p) => ({
      label: p.id === ME ? `${p.name} (you)` : p.name,
      avatar: p,
      checked: p.id === s.senderId,
      onSelect: () => { actions.setSender(p.id); ta.focus(); },
    }));
    // Everyone else in this group was deleted: offer a way forward instead of a one-item menu.
    if (members.length < 2 && conv.type === 'group') items.push('sep', { label: 'Add people…', icon: 'plus', onSelect: () => openChatDetails(app, conv.id) });
    openPopover(chip, items, { title: 'Write as', align: 'start' });
  }

  ta.addEventListener('input', autosize);
  ta.addEventListener('keydown', (e) => {
    if (picker.mode === 'colon') {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismissedAt = colonStart; picker.close(); return; }
      if (picker.hasResults && !e.isComposing && picker.keyNav(e)) { e.preventDefault(); syncActive(); return; }
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      actions.cycleSender(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    const enterToSend = store.getState().settings.enterToSend;
    const modifier = e.ctrlKey || e.metaKey;
    if ((enterToSend && !e.shiftKey && !modifier) || (!enterToSend && modifier)) {
      e.preventDefault();
      submit();
    }
  });
  // Keep focus (and the phone keyboard) in the message box when the Send button is pressed.
  const keepFocus = (e) => { if (document.activeElement === ta) e.preventDefault(); };
  send.addEventListener('pointerdown', keepFocus);
  send.addEventListener('mousedown', keepFocus);
  send.addEventListener('click', submit);
  chip.addEventListener('click', senderMenu);

  function update(s, conv) {
    if (prev.conv === conv && prev.people === s.people && prev.senderId === s.senderId && prev.enter === s.settings.enterToSend) return;
    prev = { conv, people: s.people, senderId: s.senderId, enter: s.settings.enterToSend };

    const ro = isReadOnly(conv, s.people);
    box.hidden = ro;
    readonly.hidden = !ro;
    if (ro) picker.close();
    if (ro) {
      mount(readonly, `${convDisplay(conv, s.people).name} was deleted, so this chat is read-only. You can still edit or delete its messages.`);
      if (!readonly.isConnected) el.append(readonly);
      return;
    }

    const sender = personOf(s.people, s.senderId);
    const d = convDisplay(conv, s.people);
    const other = s.senderId !== ME;
    box.classList.toggle('as', other);
    box.dataset.c = sender.color;
    mount(strip,
      avatarEl(sender, 'xs'),
      h('span', { class: 'as-note' }, 'Writing as ', h('b', null, sender.name), h('span', { class: 'muted' }, ' · switches back to you after sending')),
      h('button', { class: 'back-me', type: 'button', onclick: () => { actions.setSender(ME); ta.focus(); } }, 'Back to me'));
    mount(chip, avatarEl(sender, 'xs'), h('span', { class: 'sc-n' }, other ? sender.name : 'Me'), icon('down', 14));
    chip.setAttribute('aria-label', `Writing as ${other ? sender.name : 'you'}. Change who you're writing as`);
    chip.title = `Writing as ${other ? sender.name : 'you'} (Alt+↑/↓ to switch)`;
    ta.placeholder = other ? `Message as ${clip(firstName(sender.name), 16)}` : `Message ${d.group && s.settings.chatStyle === 'workspace' ? '#' : ''}${clip(d.name)}`;
    const sendKeys = s.settings.enterToSend ? [h('kbd', null, 'Shift'), ' ', h('kbd', null, 'Enter'), ' new line'] : [h('kbd', null, isMac ? '⌘' : 'Ctrl'), ' ', h('kbd', null, 'Enter'), ' send'];
    mount(hint, h('kbd', null, 'Alt'), ' ', h('kbd', null, '↑'), h('kbd', null, '↓'), ' switch sender · ', sendKeys);
    autosize();
  }

  return {
    el,
    update,
    focus: () => ta.focus({ preventScroll: true }),
    get text() { return ta.value; },
  };
}
