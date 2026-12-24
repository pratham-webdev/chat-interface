// Short status messages and friendly error text.
import { h } from './dom.js';

const MESSAGES = {
  EMPTY_MESSAGE: 'Type something first.',
  TOO_LONG: 'That message is too long.',
  GROUP_TOO_SMALL: 'A group needs at least 2 other people.',
  NOT_A_MEMBER: "That person isn't in this chat.",
  PERSON_DELETED: 'That person was deleted.',
  INVALID_IMPORT: "That file isn't a Practice Chat backup.",
  NAME_REQUIRED: 'Please enter a name.',
  CANNOT_DELETE_ME: "You can't delete yourself.",
  NOT_FOUND: 'That no longer exists. It may have been deleted.',
  NOT_A_GROUP: 'Only groups can be edited.',
  BAD_REACTION: 'That isn’t an emoji.',
  BAD_PHOTO: 'That isn’t a photo this browser can open.',
  BAD_MEDIA: 'That file can’t be added to a message.',
  MEDIA_TOO_BIG: 'That file is too big.',
  TOO_MANY_PHOTOS: 'You can send up to 10 photos at a time.',
  NO_MEDIA: 'That file is missing.',
  MIC_BLOCKED: 'The microphone is blocked. Allow it for this site in your browser, then try again.',
  NO_MIC: 'No microphone was found.',
  MIC_FAILED: 'Couldn’t start recording. Another app may be using the microphone.',
  TOO_SHORT: 'That was too short to send.',
  CANT_PLAY: 'This browser can’t play that voice message.',
  BACKUP_TOO_BIG: 'Your photos and voice messages are too big for one backup file. Delete some you don’t need, then export again.',
  IMPORT_TOO_BIG: 'That backup file is too big to open here.',
  READ_ONLY: 'This chat is read-only because the other person was deleted.',
  QuotaExceededError: 'Your browser is out of storage space for this site.',
};

export function errText(e) {
  return MESSAGES[e?.code] || MESSAGES[e?.name] || 'Something went wrong. Please try again.';
}

let host;
/** Keep toasts clear of the message box, or of the tab bar on phones. */
function lift() {
  const below = Math.max(0, ...[...document.querySelectorAll('.composer')].map((c) => c.offsetHeight)) || document.getElementById('tabbar')?.offsetHeight || 0;
  host.style.setProperty('--lift', `${below}px`);
}

/**
 * opts: { action?: { label, run }, ms?, onClose? }
 * Returns { update(message), run(), close() }. Hovering or focusing a toast with an action keeps it open.
 */
export function toast(message, kind = '', { action, ms = kind === 'err' ? 5000 : 3200, onClose } = {}) {
  if (!host) {
    host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  lift();
  const label = h('span', null, message);
  const btn = action ? h('button', { class: 'toast-act', type: 'button', onclick: () => api.run() }, action.label) : null;
  const el = h('div', { class: `toast ${kind}${action ? ' has-act' : ''}` }, label, btn);
  let timer = 0;
  let open = true;
  const wait = () => { clearTimeout(timer); timer = setTimeout(() => api.close(), ms); };
  const api = {
    update(text) { label.textContent = text; lift(); if (!el.matches(':hover, :focus-within')) wait(); },
    run() { if (!open) return; api.close(); action.run(); },
    close() {
      if (!open) return;
      open = false;
      clearTimeout(timer);
      el.remove();
      onClose?.();
    },
  };
  if (action) {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') clearTimeout(timer); });
    el.addEventListener('pointerleave', () => { if (open) wait(); });
    el.addEventListener('focusin', () => clearTimeout(timer));
    el.addEventListener('focusout', () => { if (open) wait(); });
  }
  host.append(el);
  wait();
  return api;
}

export function toastError(e) {
  if (!e?.code) console.error(e);
  toast(errText(e), 'err');
}
