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
  READ_ONLY: 'This chat is read-only because the other person was deleted.',
  QuotaExceededError: 'Your browser is out of storage space for this site.',
};

export function errText(e) {
  return MESSAGES[e?.code] || MESSAGES[e?.name] || 'Something went wrong. Please try again.';
}

let host;
export function toast(message, kind = '') {
  if (!host) {
    host = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  const el = h('div', { class: `toast ${kind}` }, message);
  host.append(el);
  setTimeout(() => el.remove(), kind === 'err' ? 5000 : 3200);
}

export function toastError(e) {
  if (!e?.code) console.error(e);
  toast(errText(e), 'err');
}
