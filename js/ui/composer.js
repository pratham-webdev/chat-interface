// Message box and who you're writing as. Direct chats: tap the avatar to swap between you and them.
// Groups: a row of faces above the box. The sender goes back to Me after every send, unless you lock it.
import { h, mount, avatarEl } from './dom.js';
import { icon } from './icons.js';
import { ME } from '../repo.js';
import { activeMembers, convDisplay, firstName, isReadOnly, personOf } from './model.js';
import { getDraft, threadDraftId } from '../drafts.js';
import { toastError } from './toast.js';
import { openChatDetails } from './dlg-group.js';
import { createEmojiPicker } from './emoji.js';
import { quoteText } from './messages.js';
import { photoThumb } from './media.js';
import { createRecorder } from './voice.js';
import { createTray, imagesIn } from './attach.js';
import { pushLayer } from './back.js';

const clip = (s, n = 22) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const touch = matchMedia('(hover: none)');
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function createComposer(app, { convId, threadId, onEditLast }) {
  const draftId = threadId ? threadDraftId(convId, threadId) : convId;
  const { store, actions } = app;
  let sending = false;
  let prev = {};

  const ta = h('textarea', { class: 'in', rows: '1', 'aria-label': 'Message' });
  ta.value = getDraft(draftId);
  const strip = h('div', { class: 'as-strip', role: 'group', 'aria-label': 'Who you’re writing as' });
  const chip = h('button', { class: 'sender-chip', type: 'button' });
  const hint = h('span', { class: 'hint' });
  const send = h('button', { class: 'send', type: 'button', 'aria-label': 'Send', title: 'Send' }, icon('send', 18));
  const emo = h('button', { class: 'emo-btn', type: 'button', 'aria-label': 'Emoji', title: 'Emoji (or type : and a name)', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, icon('smile', 22), h('span', { class: 'btn-l' }, 'Emoji'));
  const plus = h('button', { class: 'plus-btn', type: 'button', 'aria-label': 'Emoji and photos', title: 'Emoji and photos', 'aria-expanded': 'false' }, icon('plus', 23));
  const tray = createTray(draftId, (focus) => { setMore(false); autosize(); if (focus && !touch.matches) ta.focus(); });
  const recorder = createRecorder(() => box, {
    onSend: (voice) => actions.send('', { threadId, media: [voice] }), // whatever is typed stays in the box
    done: () => { if (!touch.matches) ta.focus(); },
  });
  const more = h('div', { class: 'more' }, emo, tray.button);
  const box = h('div', { class: 'box' }, strip, tray.el, ta, h('div', { class: 'tb' }, chip, plus, more, tray.inputs, recorder.button, hint, h('span', { class: 'grow' }), send), recorder.el);
  box.classList.toggle('can-rec', !!recorder.button);
  const readonly = h('div', { class: 'readonly', hidden: true });

  // ---- Emoji: the button opens a browsable picker; ":name" in the text opens it filtered. ----
  let colonStart = -1;   // where the ":" of the current :query is
  let dismissedAt = -1;  // Esc on a :query keeps it closed until you start another one
  const picker = createEmojiPicker({
    onPick: insertEmoji,
    onClose: () => {
      colonStart = -1;
      emo.setAttribute('aria-expanded', 'false');
      syncPlus();
      autosize();
      ta.removeAttribute('aria-activedescendant');
    },
  });
  function insertEmoji(char) {
    const colon = picker.mode === 'colon' && colonStart >= 0;
    const start = colon ? colonStart : ta.selectionStart;
    const end = colon ? ta.selectionStart : ta.selectionEnd;
    ta.setRangeText(char, start, end, 'end');
    autosize();
    actions.saveDraft(draftId, ta.value);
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
    setMore(false);
    autosize();
    if (touch.matches) ta.blur(); // swap the keyboard for the picker, like phone chat apps
  });
  /** Keep focus (and the phone keyboard) in the message box when a button beside it is pressed. */
  function keepFocus(e) { if (document.activeElement === ta) e.preventDefault(); }
  function keepFocusIfTyping(e) { if (document.activeElement === ta && !touch.matches) e.preventDefault(); }

  // ---- Chat style keeps emoji and photos behind a plus inside the box; in Workspace style they're always in the toolbar. ----
  let releaseMore = null;
  function setMore(on) {
    if (on === !!releaseMore) return;
    if (on) {
      releaseMore = pushLayer(() => setMore(false));
      document.addEventListener('pointerdown', awayFromMore, true);
    } else {
      releaseMore();
      releaseMore = null;
      document.removeEventListener('pointerdown', awayFromMore, true);
    }
    box.classList.toggle('more-open', on);
    syncPlus();
  }
  function awayFromMore(e) { if (!el.contains(e.target) && !e.target.closest?.('.pop')) setMore(false); }
  /** The plus is a cross while there is something for it to close. */
  function syncPlus() {
    const open = !!releaseMore || picker.mode === 'browse';
    plus.setAttribute('aria-expanded', String(open));
  }
  recorder.button?.addEventListener('click', () => setMore(false));
  plus.addEventListener('pointerdown', keepFocus);
  plus.addEventListener('mousedown', keepFocus);
  plus.addEventListener('click', () => {
    if (picker.mode === 'browse') { picker.close(); if (!touch.matches) ta.focus(); return; }
    setMore(!releaseMore);
  });
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !releaseMore) return;
    e.preventDefault();
    e.stopPropagation();
    if (more.contains(document.activeElement)) plus.focus();
    setMore(false);
  }, true);

  const quoting = h('div', { class: 'rbar', hidden: true });
  const el = h('div', { class: 'composer' }, picker.el, quoting, box);

  const ready = () => (tray.count ? !tray.busy : !!ta.value.trim());
  /** Grow to about nine lines, but never past 45% of the screen you can see above the keyboard, or 30% while the emoji picker needs room too. */
  const tallest = () => {
    const c = getComputedStyle(ta);
    const line = parseFloat(c.lineHeight) || 22;
    const pad = parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) || 0;
    const seen = visualViewport ? visualViewport.height * visualViewport.scale : innerHeight;
    return Math.max(line * 2 + pad, Math.min(line * 9 + pad, seen * (picker.isOpen ? .3 : .45)));
  };
  const autosize = () => {
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, tallest())}px`;
    send.disabled = !ready() || sending;
    box.classList.toggle('ready', !!tray.count || !!ta.value.trim());
  };

  async function submit() {
    if (sending || !ready()) return;
    setMore(false);
    sending = true;
    send.disabled = true;
    const text = ta.value;
    const { photos, done } = tray.take();
    try {
      await actions.send(text, { threadId, media: photos });
      done();
      // Keep anything typed while the message was being saved.
      ta.value = ta.value.startsWith(text) ? ta.value.slice(text.length) : '';
      actions.saveDraft(draftId, ta.value);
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

  /** Direct chats: one tap goes to the other person and back. */
  function swapSender() {
    actions.cycleSender(1);
    if (!touch.matches) ta.focus();
  }
  function chooseSender(id) {
    actions.setSender(id);
    if (!touch.matches) ta.focus();
  }

  function face(p, s) {
    const on = p.id === s.senderId;
    const name = p.id === ME ? 'Me' : firstName(p.name);
    return h('button', {
      class: `face${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(on), title: p.id === ME ? 'Write as yourself' : `Write as ${p.name}`,
      'aria-label': p.id === ME ? 'Write as yourself' : `Write as ${p.name}`,
      dataset: { fk: `face-${p.id}`, c: p.color }, onclick: () => chooseSender(p.id),
    }, avatarEl(p, 'xs'), h('span', { class: 'face-n' }, name));
  }
  function lockButton(sender, s) {
    return h('button', {
      class: 'stay', type: 'button', 'aria-pressed': String(s.senderLocked), dataset: { fk: 'stay' },
      title: s.senderLocked ? `Every message is from ${sender.name} until you switch back` : `Keep writing as ${sender.name} after sending`,
      onclick: () => actions.lockSender(!store.getState().senderLocked),
    }, icon('lock', 14), 'Stay');
  }

  ta.addEventListener('input', () => { setMore(false); autosize(); actions.saveDraft(draftId, ta.value); });
  ta.addEventListener('paste', (e) => {
    const files = imagesIn(e.clipboardData);
    if (!files.length || e.clipboardData.getData('text/plain')) return; // e.g. spreadsheet cells also come as a picture
    e.preventDefault();
    tray.add(files);
  });
  ta.addEventListener('keydown', (e) => {
    if (picker.mode === 'colon') {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismissedAt = colonStart; picker.close(); return; }
      if (picker.hasResults && !e.isComposing && picker.keyNav(e)) { e.preventDefault(); syncActive(); return; }
    }
    if (e.key === 'Escape' && !threadId && store.getState().replyTo) { e.preventDefault(); actions.setReply(null); return; }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      actions.cycleSender(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    if (e.key === 'ArrowUp' && !ta.value && !e.shiftKey && !e.ctrlKey && !e.metaKey && onEditLast?.()) { e.preventDefault(); return; }
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    const enterToSend = store.getState().settings.enterToSend;
    const modifier = e.ctrlKey || e.metaKey;
    if ((enterToSend && !e.shiftKey && !modifier) || (!enterToSend && modifier)) {
      e.preventDefault();
      submit();
    }
  });
  const keepFocusOnTap = (e) => { if (e.target.closest('button')) keepFocus(e); };
  send.addEventListener('pointerdown', keepFocus);
  send.addEventListener('mousedown', keepFocus);
  send.addEventListener('click', submit);
  chip.addEventListener('pointerdown', keepFocus);
  chip.addEventListener('mousedown', keepFocus);
  chip.addEventListener('click', swapSender);
  strip.addEventListener('pointerdown', keepFocusOnTap);
  strip.addEventListener('mousedown', keepFocusOnTap);

  // The keyboard opening, turning the phone or a new text size changes how tall the box may be.
  if (typeof ResizeObserver === 'function') {
    let seen = '';
    new ResizeObserver(() => {
      const now = `${ta.clientWidth} ${innerHeight} ${getComputedStyle(ta).fontSize}`;
      if (now !== seen && ta.clientWidth) { seen = now; autosize(); }
    }).observe(ta);
  }
  const onScreen = () => { if (el.isConnected) autosize(); else visualViewport.removeEventListener('resize', onScreen); };
  window.visualViewport?.addEventListener('resize', onScreen);

  let shown = {};
  function updateQuote(s, conv) {
    const o = !threadId && !isReadOnly(conv, s.people) && s.replyTo ? s.messages.find((m) => m.id === s.replyTo) : null;
    if (shown.o === o && shown.people === s.people) return;
    shown = { o, people: s.people };
    quoting.hidden = !o;
    if (!o) { mount(quoting); return; }
    const p = personOf(s.people, o.senderId);
    quoting.dataset.c = p.color;
    mount(quoting, icon('reply', 18),
      h('div', { class: 'rbar-m' },
        h('span', { class: 'rq-n' }, `Replying to ${o.senderId === ME ? 'yourself' : p.name}`),
        h('span', { class: 'rq-t' }, quoteText(o))),
      o.media?.kind === 'photo' ? photoThumb(o) : null,
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Cancel reply', title: 'Cancel reply (Esc)', onclick: () => { actions.setReply(null); ta.focus(); } }, icon('x', 18)));
  }

  function update(s, conv) {
    updateQuote(s, conv);
    if (prev.conv === conv && prev.people === s.people && prev.senderId === s.senderId && prev.locked === s.senderLocked && prev.enter === s.settings.enterToSend) return;
    prev = { conv, people: s.people, senderId: s.senderId, locked: s.senderLocked, enter: s.settings.enterToSend };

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
    const members = activeMembers(conv, s.people);
    const other2 = members.find((p) => p.id !== ME);
    box.classList.toggle('grp', d.group);
    if (d.group) {
      const scroll = strip.querySelector('.faces')?.scrollLeft || 0;
      const faces = h('div', { class: 'faces' }, members.map((p) => face(p, s)),
        // Everyone else in this group was deleted: offer a way forward.
        members.length < 2 ? h('button', { class: 'face', type: 'button', onclick: () => openChatDetails(app, conv.id) }, icon('plus', 16), h('span', { class: 'face-n' }, 'Add people')) : null);
      mount(strip, faces, other ? lockButton(sender, s) : null);
      faces.scrollLeft = scroll;
      const on = faces.querySelector('.on');
      if (on && (on.offsetLeft < faces.scrollLeft || on.offsetLeft + on.offsetWidth > faces.scrollLeft + faces.clientWidth)) faces.scrollLeft = on.offsetLeft - 8;
    } else {
      mount(strip,
        h('span', { class: 'as-note', 'aria-live': 'polite' }, 'Writing as ', h('b', null, sender.name), h('span', { class: 'muted' }, s.senderLocked ? ' · until you switch back' : ' · one message')),
        other ? lockButton(sender, s) : null);
    }
    mount(chip, avatarEl(sender, 'xs'), h('span', { class: 'sc-n' }, other ? sender.name : 'Me'), icon('swap', 14));
    chip.hidden = d.group;
    const next = other ? 'yourself' : other2?.name;
    chip.setAttribute('aria-label', `Writing as ${other ? sender.name : 'yourself'}. Switch to ${next}`);
    chip.title = `Write as ${next} (Alt+↑/↓)`;
    ta.placeholder = threadId ? (other ? `Reply as ${clip(firstName(sender.name), 16)}` : 'Reply in thread') : other ? `Message as ${clip(firstName(sender.name), 16)}` : `Message ${d.group && s.settings.chatStyle === 'workspace' ? '#' : ''}${clip(d.name)}`;
    ta.setAttribute('enterkeyhint', s.settings.enterToSend ? 'send' : 'enter');
    const sendKeys = s.settings.enterToSend ? [h('kbd', null, 'Shift'), ' ', h('kbd', null, 'Enter'), ' new line'] : [h('kbd', null, isMac ? '⌘' : 'Ctrl'), ' ', h('kbd', null, 'Enter'), ' send'];
    mount(hint, h('kbd', null, 'Alt'), ' ', h('kbd', null, '↑'), h('kbd', null, '↓'), ' switch sender · ', sendKeys);
    autosize();
  }

  return {
    el,
    update,
    focus: () => ta.focus({ preventScroll: true }),
    addPhotos: tray.add,
    get canAttach() { return !box.hidden; },
    get text() { return ta.value; },
  };
}
