// Read-only helpers that turn stored records into what the UI shows.
import { ME } from '../repo.js';
import { initials } from '../util/avatar.js';

const UNKNOWN = { id: '?', name: 'Unknown', color: 'c5', deletedAt: 1 };

export function personOf(people, id) {
  return people.get(id) || { ...UNKNOWN, id };
}

/** Display name, colour and initials for a conversation. */
export function convDisplay(conv, people) {
  if (conv.type === 'group') {
    return { name: conv.name, color: conv.color || 'c3', initials: initials(conv.name), group: true, other: null };
  }
  const other = personOf(people, conv.memberIds.find((id) => id !== ME));
  return { name: other.name, color: other.color, initials: initials(other.name), group: false, other, deleted: !!other.deletedAt };
}

/** Members who can currently send, Me first. */
export function activeMembers(conv, people) {
  const ids = [ME, ...conv.memberIds.filter((id) => id !== ME)];
  return ids.map((id) => people.get(id)).filter((p) => p && !p.deletedAt);
}

export function memberNames(conv, people, { youLabel = 'You' } = {}) {
  const others = conv.memberIds.filter((id) => id !== ME).map((id) => personOf(people, id));
  return [...others.map((p) => p.name + (p.deletedAt ? ' (deleted)' : '')), youLabel];
}

/** The other side wrote last, so it's your turn to reply. */
/** What to call a message without text. */
export const MEDIA_LABEL = { photo: 'Photo', voice: 'Voice message' };
export const MEDIA_ICON = { photo: 'photo', voice: 'mic' };

export function isYourTurn(conv, people) {
  return !!conv.lastMessage && conv.lastMessage.senderId !== ME && !isReadOnly(conv, people);
}

export function firstName(name) {
  return String(name).split(/\s+/)[0];
}

export function isReadOnly(conv, people) {
  if (!conv) return true;
  if (conv.type === 'direct') return !!convDisplay(conv, people).deleted;
  return false;
}
