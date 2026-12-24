// Domain operations over IndexedDB: people, conversations and messages.
// Every multi-record change happens inside one transaction, so the data is never half-written.
import { tx, req, STORES } from './db.js';
import { PALETTE, defaultColor } from './util/avatar.js';
import { matcher } from './util/find.js';
import { plainText } from './util/format.js';
import { cleanBackground } from './util/backgrounds.js';
import { SAMPLE } from './util/sample.js';
import { toBase64, fromBase64 } from './util/base64.js';

export const ME = 'me';
export const LIMITS = { name: 80, about: 500, text: 20000 };
/** File types a message can carry. Everything else (SVG above all, which can hold scripts) is refused. */
export const MEDIA_TYPES = { photo: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], voice: ['audio/webm', 'audio/mp4', 'audio/ogg'] };
const MAX_MEDIA_BYTES = 20 * 1024 * 1024;
/** Backups are read into memory in one piece, so there's a limit to what can be brought back. */
export const MAX_BACKUP_BYTES = 400 * 1024 * 1024;
const MAX_TS = Date.UTC(9999, 0, 1);

const err = (code, message) => Object.assign(new Error(message || code), { code });
const uid = () => crypto.randomUUID();
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string';
const isEmoji = (v) => isStr(v) && v.length > 0 && v.length <= 32 && !/[\s\p{L}<>]/u.test(v);

/** Chat list order: pinned first (latest pin on top), then by latest activity. */
export const byListOrder = (a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0) || b.updatedAt - a.updatedAt;

function cleanName(name) {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw err('NAME_REQUIRED', 'A name is required');
  return [...s].slice(0, LIMITS.name).join('');
}
function cleanAbout(about) {
  const s = String(about ?? '').trim();
  return s ? [...s].slice(0, LIMITS.about).join('') : undefined;
}
/** optional: there's a photo, so having no text is fine. */
function cleanText(text, optional = false) {
  const s = String(text ?? '').replace(/^\s*\n|\s+$/g, ''); // keep leading indentation of the first line, drop blank edges
  if (!s.trim() && optional) return '';
  if (!s.trim()) throw err('EMPTY_MESSAGE', 'Message is empty');
  if (s.length > LIMITS.text) throw err('TOO_LONG', 'Message is too long');
  return s;
}
/** What the message itself remembers about its media, or null if that's malformed. */
function mediaInfo(m) {
  if (!m || typeof m !== 'object') return null;
  const side = (v) => Number.isInteger(v) && v > 0 && v <= 20000;
  if (m.kind === 'photo' && side(m.width) && side(m.height)) return { kind: 'photo', width: m.width, height: m.height };
  const { duration, peaks } = m;
  if (m.kind === 'voice' && Number.isInteger(duration) && duration > 0 && duration <= 3_600_000
    && Array.isArray(peaks) && peaks.length > 0 && peaks.length <= 100 && peaks.every((p) => Number.isInteger(p) && p >= 0 && p <= 100)) {
    return { kind: 'voice', duration, peaks: [...peaks] };
  }
  return null;
}
/** { info, type, data } ready to store, or null when there's no media. */
function cleanMedia(m) {
  if (!m) return null;
  const info = mediaInfo(m);
  if (!info || !MEDIA_TYPES[info.kind].includes(m.type) || !(m.data instanceof ArrayBuffer) || !m.data.byteLength) throw err('BAD_MEDIA', 'Not a file this app can keep');
  if (m.data.byteLength > MAX_MEDIA_BYTES) throw err('MEDIA_TOO_BIG', 'File is too big');
  return { info, type: m.type, data: m.data };
}
const cleanColor = (c, id) => (PALETTE.includes(c) ? c : defaultColor(id));
const byConvRange = (convId) => IDBKeyRange.bound([convId, -Infinity], [convId, Infinity]);

/** Newest message of a conversation, or null. Must run inside a transaction that includes 'messages'. */
async function latestMessage(t, convId) {
  const cursor = await req(t.objectStore('messages').index('byConv').openCursor(byConvRange(convId), 'prev'));
  return cursor ? cursor.value : null;
}
function summary(m) {
  if (!m) return undefined;
  const s = { id: m.id, text: m.text, senderId: m.senderId, createdAt: m.createdAt };
  if (m.media) s.media = m.media.kind;
  return s;
}

async function refreshLast(t, conv) {
  const last = await latestMessage(t, conv.id);
  if (last) conv.lastMessage = summary(last);
  else delete conv.lastMessage;
  // Sort position follows the newest remaining message (or creation time when empty).
  conv.updatedAt = last ? Math.max(last.createdAt, conv.createdAt) : conv.createdAt;
  await req(t.objectStore('conversations').put(conv));
  return conv;
}

/** A direct chat whose other person was deleted is read-only. */
async function assertWritable(t, conv) {
  if (conv.type !== 'direct') return;
  const other = await req(t.objectStore('people').get(conv.memberIds.find((id) => id !== ME)));
  if (!other || other.deletedAt) throw err('READ_ONLY', 'This chat is read-only');
}

async function mustGet(store, id, code = 'NOT_FOUND') {
  const v = await req(store.get(id));
  if (!v) throw err(code, `${store.name} ${id} not found`);
  return v;
}

async function activeSender(t, conv, senderId) {
  if (!conv.memberIds.includes(senderId)) throw err('NOT_A_MEMBER', 'Sender is not in this chat');
  const p = await req(t.objectStore('people').get(senderId));
  if (!p || p.deletedAt) throw err('PERSON_DELETED', 'That person was deleted');
  return p;
}

async function validateMembers(t, ids, { allowDeleted = new Set() } = {}) {
  const people = t.objectStore('people');
  const others = [...new Set(ids.filter((id) => isStr(id) && id !== ME))];
  for (const id of others) {
    const p = await req(people.get(id));
    if (!p) throw err('NOT_FOUND', `Person ${id} not found`);
    if (p.deletedAt && !allowDeleted.has(id)) throw err('PERSON_DELETED', `${p.name} was deleted`);
  }
  if (others.length < 2) throw err('GROUP_TOO_SMALL', 'A group needs at least 2 other people');
  return [ME, ...others];
}

export function createRepo(db) {
  const getAll = (store) => tx(db, [store], 'readonly', (t) => req(t.objectStore(store).getAll()));

  /* ---------------- People ---------------- */

  function ensureMe() {
    return tx(db, ['people'], 'readwrite', async (t) => {
      const s = t.objectStore('people');
      const me = await req(s.get(ME));
      if (me) return me;
      const p = { id: ME, name: 'Me', color: 'c5', isMe: true, createdAt: Date.now() };
      await req(s.put(p));
      return p;
    });
  }

  async function listPeople() {
    const all = await getAll('people');
    return all.sort((a, b) => (b.isMe ? 1 : 0) - (a.isMe ? 1 : 0) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }

  async function createPerson({ name, color, about } = {}) {
    const id = uid();
    const p = { id, name: cleanName(name), color: cleanColor(color, id), isMe: false, createdAt: Date.now() };
    const a = cleanAbout(about);
    if (a) p.about = a;
    return tx(db, ['people'], 'readwrite', async (t) => { await req(t.objectStore('people').add(p)); return p; });
  }

  function updatePerson(id, patch = {}) {
    return tx(db, ['people'], 'readwrite', async (t) => {
      const s = t.objectStore('people');
      const p = await mustGet(s, id);
      if (p.deletedAt) throw err('PERSON_DELETED', 'That person was deleted');
      if ('name' in patch) p.name = cleanName(patch.name);
      if ('color' in patch) p.color = cleanColor(patch.color, id);
      if ('about' in patch) {
        const a = cleanAbout(patch.about);
        if (a) p.about = a; else delete p.about;
      }
      await req(s.put(p));
      return p;
    });
  }

  function softDeletePerson(id) {
    if (id === ME) return Promise.reject(err('CANNOT_DELETE_ME', "You can't delete yourself"));
    return tx(db, ['people'], 'readwrite', async (t) => {
      const s = t.objectStore('people');
      const p = await mustGet(s, id);
      if (!p.deletedAt) { p.deletedAt = Date.now(); await req(s.put(p)); }
      return p;
    });
  }

  /* ---------------- Conversations ---------------- */

  async function listConversations() {
    const all = await getAll('conversations');
    return all.sort(byListOrder);
  }

  function openDirect(personId) {
    if (personId === ME) return Promise.reject(err('NOT_A_MEMBER', "You can't start a chat with yourself"));
    return tx(db, ['people', 'conversations'], 'readwrite', async (t) => {
      const p = await mustGet(t.objectStore('people'), personId);
      const convs = t.objectStore('conversations');
      const existing = (await req(convs.getAll())).find((c) => c.type === 'direct' && c.memberIds.includes(personId));
      if (existing) return existing;
      if (p.deletedAt) throw err('PERSON_DELETED', 'That person was deleted');
      const now = Date.now();
      const c = { id: uid(), type: 'direct', memberIds: [ME, personId], createdAt: now, updatedAt: now, lastOpenedAt: now };
      await req(convs.add(c));
      return c;
    });
  }

  function createGroup({ name, color, memberIds = [] } = {}) {
    return tx(db, ['people', 'conversations'], 'readwrite', async (t) => {
      const id = uid();
      const now = Date.now();
      const c = {
        id, type: 'group', name: cleanName(name), color: cleanColor(color, id),
        memberIds: await validateMembers(t, memberIds), createdAt: now, updatedAt: now, lastOpenedAt: now,
      };
      await req(t.objectStore('conversations').add(c));
      return c;
    });
  }

  function updateGroup(id, patch = {}) {
    return tx(db, ['people', 'conversations'], 'readwrite', async (t) => {
      const s = t.objectStore('conversations');
      const c = await mustGet(s, id);
      if (c.type !== 'group') throw err('NOT_A_GROUP', 'Only groups can be edited');
      if ('name' in patch) c.name = cleanName(patch.name);
      if ('color' in patch) c.color = cleanColor(patch.color, id);
      // Members already in the group may stay even if they were deleted since; new ones must be active.
      if ('memberIds' in patch) {
        const next = await validateMembers(t, patch.memberIds, { allowDeleted: new Set(c.memberIds) });
        const changed = next.length !== c.memberIds.length || next.some((id) => !c.memberIds.includes(id));
        if (changed) {
          // When membership changes, at least 2 of the others must still be active.
          let active = 0;
          for (const id of next) if (id !== ME && !(await req(t.objectStore('people').get(id)))?.deletedAt) active++;
          if (active < 2) throw err('GROUP_TOO_SMALL', 'A group needs at least 2 other people who haven’t been deleted');
          c.memberIds = next;
        }
      }
      await req(s.put(c));
      return c;
    });
  }

  function deleteConversation(id) {
    return tx(db, ['conversations', 'messages', 'media'], 'readwrite', async (t) => {
      await req(t.objectStore('conversations').delete(id));
      const store = t.objectStore('messages');
      const keys = await req(store.index('byConv').getAllKeys(byConvRange(id)));
      for (const k of keys) { store.delete(k); t.objectStore('media').delete(k); }
    });
  }

  function setPinned(id, pinned) {
    return tx(db, ['conversations'], 'readwrite', async (t) => {
      const s = t.objectStore('conversations');
      const c = await mustGet(s, id);
      if (pinned) c.pinnedAt ??= Date.now();
      else delete c.pinnedAt;
      await req(s.put(c));
      return c;
    });
  }

  /** background: { preset, pattern }, or null to follow the setting for all chats. */
  function setBackground(id, background) {
    return tx(db, ['conversations'], 'readwrite', async (t) => {
      const s = t.objectStore('conversations');
      const c = await mustGet(s, id);
      const bg = cleanBackground(background);
      if (bg) c.background = bg;
      else delete c.background;
      await req(s.put(c));
      return c;
    });
  }

  /** Archived chats leave the main list and lose their pin. pinnedAt: puts the pin back when undoing that. */
  function setArchived(id, archived, { pinnedAt } = {}) {
    return tx(db, ['conversations'], 'readwrite', async (t) => {
      const s = t.objectStore('conversations');
      const c = await mustGet(s, id);
      if (archived) { c.archivedAt ??= Date.now(); delete c.pinnedAt; }
      else { delete c.archivedAt; if (isNum(pinnedAt)) c.pinnedAt = pinnedAt; }
      await req(s.put(c));
      return c;
    });
  }

  /** A pretend person with a short conversation, to look around in. All of it is created, or none. */
  function createSample() {
    return tx(db, ['people', 'conversations', 'messages'], 'readwrite', async (t) => {
      const now = Date.now();
      const first = now - SAMPLE.messages[0].ago * 60_000;
      const p = { id: uid(), ...SAMPLE.person, isMe: false, createdAt: first };
      const c = { id: uid(), type: 'direct', memberIds: [ME, p.id], createdAt: first, updatedAt: now, lastOpenedAt: now };
      const messages = [];
      for (const { from, ago, text, re, react } of SAMPLE.messages) {
        const m = { id: uid(), conversationId: c.id, senderId: from === 'me' ? ME : p.id, text, createdAt: now - ago * 60_000 };
        if (re !== undefined) m.replyTo = messages[re].id;
        if (react) m.reactions = [{ emoji: react, by: [from === 'me' ? p.id : ME] }];
        messages.push(m);
        await req(t.objectStore('messages').add(m));
      }
      c.lastMessage = summary(messages[messages.length - 1]);
      c.updatedAt = c.lastMessage.createdAt;
      await req(t.objectStore('people').add(p));
      await req(t.objectStore('conversations').add(c));
      return { person: p, conversation: c };
    });
  }

  function markOpened(id) {
    return tx(db, ['conversations'], 'readwrite', async (t) => {
      const s = t.objectStore('conversations');
      const c = await req(s.get(id));
      if (!c) return null;
      c.lastOpenedAt = Math.max(Date.now(), c.updatedAt);
      await req(s.put(c));
      return c;
    });
  }

  /* ---------------- Messages ---------------- */

  function listMessages(convId) {
    return tx(db, ['messages'], 'readonly', (t) => req(t.objectStore('messages').index('byConv').getAll(byConvRange(convId))));
  }

  /** Every message whose text (without formatting marks) contains the query, newest first. */
  async function searchMessages(query) {
    const re = matcher(query);
    if (!re) return [];
    const all = await getAll('messages');
    return all.filter((m) => re.test(plainText(m.text))).sort((a, b) => b.createdAt - a.createdAt);
  }

  /**
   * replyTo: id of the message this one answers. Dropped if that message has gone.
   * threadId: id of the message whose thread this belongs to. Threads don't nest.
   * media: { kind: 'photo', width, height, type, data: ArrayBuffer } or { kind: 'voice', duration (ms), peaks, type, data }. The text may then be empty.
   */
  async function sendMessage(convId, senderId, text, { media, ...opts } = {}) {
    const { messages, conversation } = await sendMessages(convId, senderId, [{ text, media }], opts);
    return { message: messages[0], conversation };
  }

  /** Several messages at once, e.g. one per photo: all are sent, or none. Only the first is the reply. */
  function sendMessages(convId, senderId, items, { replyTo, threadId } = {}) {
    let clean;
    try {
      clean = items.map((it) => {
        const media = cleanMedia(it.media);
        return { media, text: cleanText(it.text, !!media) };
      });
    } catch (e) { return Promise.reject(e); }
    return tx(db, ['people', 'conversations', 'messages', 'media'], 'readwrite', async (t) => {
      const convs = t.objectStore('conversations');
      const c = await mustGet(convs, convId);
      await assertWritable(t, c);
      await activeSender(t, c, senderId);
      const quoted = !!replyTo && (await req(t.objectStore('messages').get(replyTo)))?.conversationId === convId;
      let thread;
      if (threadId) {
        const root = await req(t.objectStore('messages').get(threadId));
        // The first message may have been deleted; its replies keep the thread going.
        const alive = root ? root.conversationId === convId
          : (await req(t.objectStore('messages').index('byConv').getAll(byConvRange(convId)))).some((x) => x.threadId === threadId);
        if (!alive) throw err('NOT_FOUND', 'That thread is gone');
        thread = root?.threadId ?? threadId;
      }
      const messages = [];
      for (const { text, media } of clean) {
        // Strictly increasing timestamps keep the order stable even for two sends in the same millisecond.
        const createdAt = Math.min(MAX_TS, Math.max(Date.now(), (c.lastMessage?.createdAt ?? 0) + 1));
        const m = { id: uid(), conversationId: convId, senderId, text, createdAt };
        if (quoted && !messages.length) m.replyTo = replyTo;
        if (thread) m.threadId = thread;
        if (media) {
          m.media = media.info;
          await req(t.objectStore('media').add({ id: m.id, type: media.type, data: media.data }));
        }
        await req(t.objectStore('messages').add(m));
        messages.push(m);
        c.lastMessage = summary(m);
        c.updatedAt = createdAt;
        delete c.archivedAt; // writing in an archived chat brings it back
        c.lastOpenedAt = createdAt; // you're in the chat when you send, so it isn't "new activity"
      }
      await req(convs.put(c));
      return { messages, conversation: c };
    });
  }

  /** A message's photo or recording: { type, data }, or null. */
  async function getMedia(id) {
    return (await tx(db, ['media'], 'readonly', (t) => req(t.objectStore('media').get(id)))) ?? null;
  }

  /** The text may be emptied only when there's a photo to keep. */
  function editMessage(id, text) {
    return tx(db, ['conversations', 'messages'], 'readwrite', async (t) => {
      const msgs = t.objectStore('messages');
      const m = await mustGet(msgs, id);
      const clean = cleanText(text, !!m.media);
      if (m.text !== clean) {
        m.text = clean;
        m.editedAt = Date.now();
        await req(msgs.put(m));
      }
      const c = await mustGet(t.objectStore('conversations'), m.conversationId);
      return { message: m, conversation: await refreshLast(t, c) };
    });
  }

  function changeSender(id, senderId) {
    return tx(db, ['people', 'conversations', 'messages'], 'readwrite', async (t) => {
      const msgs = t.objectStore('messages');
      const m = await mustGet(msgs, id);
      const c = await mustGet(t.objectStore('conversations'), m.conversationId);
      if (m.senderId !== senderId) {
        await assertWritable(t, c);
        await activeSender(t, c, senderId);
        m.senderId = senderId; // not an "edit": the content didn't change
        await req(msgs.put(m));
      }
      return { message: m, conversation: await refreshLast(t, c) };
    });
  }

  /** Add someone's reaction, or take it back if it's already there. single: it replaces their other reactions. */
  function toggleReaction(id, personId, emoji, { single = false } = {}) {
    if (!isEmoji(emoji)) return Promise.reject(err('BAD_REACTION', 'Not an emoji'));
    return tx(db, ['people', 'conversations', 'messages'], 'readwrite', async (t) => {
      const msgs = t.objectStore('messages');
      const m = await mustGet(msgs, id);
      const c = await mustGet(t.objectStore('conversations'), m.conversationId);
      await assertWritable(t, c);
      await activeSender(t, c, personId);
      const list = (m.reactions ?? []).map((r) => ({ emoji: r.emoji, by: [...r.by] }));
      const had = list.find((r) => r.emoji === emoji)?.by.includes(personId);
      for (const r of list) if (r.emoji === emoji || single) r.by = r.by.filter((p) => p !== personId);
      if (!had) {
        const same = list.find((r) => r.emoji === emoji);
        if (same) same.by.push(personId);
        else list.push({ emoji, by: [personId] });
      }
      const next = list.filter((r) => r.by.length);
      if (next.length) m.reactions = next;
      else delete m.reactions;
      await req(msgs.put(m));
      return { message: m };
    });
  }

  /** Resolves with everything restoreMessage needs to undo it. */
  function deleteMessage(id) {
    return tx(db, ['conversations', 'messages', 'media'], 'readwrite', async (t) => {
      const msgs = t.objectStore('messages');
      const m = await mustGet(msgs, id);
      const media = m.media ? await req(t.objectStore('media').get(id)) : undefined;
      await req(msgs.delete(id));
      await req(t.objectStore('media').delete(id));
      const c = await mustGet(t.objectStore('conversations'), m.conversationId);
      return { message: m, media, conversation: await refreshLast(t, c) };
    });
  }

  /** Put a deleted message back exactly as it was: same id, time and place in the chat. */
  function restoreMessage(message, media) {
    return tx(db, ['conversations', 'messages', 'media'], 'readwrite', async (t) => {
      const c = await mustGet(t.objectStore('conversations'), message.conversationId);
      await req(t.objectStore('messages').put(message));
      if (media) await req(t.objectStore('media').put(media));
      return { message, conversation: await refreshLast(t, c) };
    });
  }

  /* ---------------- Backup ---------------- */

  /** Version 2 adds media (as base64). Without any, it's still version 1. */
  async function exportAll() {
    const all = await tx(db, STORES, 'readonly', async (t) => {
      const out = {};
      for (const s of STORES) out[s] = await req(t.objectStore(s).getAll());
      return out;
    });
    const { media, ...rest } = all;
    if (media.reduce((n, m) => n + m.data.byteLength * 4 / 3, 0) > MAX_BACKUP_BYTES * .9) throw err('BACKUP_TOO_BIG', 'Too much media for one file');
    const data = { app: 'practice-chat', version: media.length ? 2 : 1, exportedAt: Date.now(), ...rest };
    if (media.length) data.media = await Promise.all(media.map(async (m) => ({ id: m.id, type: m.type, data: await toBase64(m.data) })));
    return data;
  }

  function importAll(data) {
    let clean;
    try { clean = validateImport(data); } catch (e) { return Promise.reject(e); }
    return tx(db, STORES, 'readwrite', async (t) => {
      for (const s of STORES) await req(t.objectStore(s).clear());
      for (const s of STORES) for (const rec of clean[s]) t.objectStore(s).put(rec);
      return { people: clean.people.length, conversations: clean.conversations.length, messages: clean.messages.length };
    });
  }

  function wipe() {
    return tx(db, STORES, 'readwrite', async (t) => {
      for (const s of STORES) await req(t.objectStore(s).clear());
    });
  }

  return {
    ensureMe, listPeople, createPerson, updatePerson, softDeletePerson,
    listConversations, openDirect, createGroup, updateGroup, deleteConversation, setPinned, setArchived, setBackground, createSample, markOpened,
    listMessages, searchMessages, sendMessage, sendMessages, getMedia, editMessage, changeSender, toggleReaction, deleteMessage, restoreMessage,
    exportAll, importAll, wipe,
  };
}

/** Validate and normalise a backup. Throws INVALID_IMPORT before anything is written. */
export function validateImport(data) {
  const bad = (why) => err('INVALID_IMPORT', `Not a Practice Chat backup: ${why}`);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad('not an object');
  if (data.app !== 'practice-chat') throw bad('wrong app');
  if (!isNum(data.version) || data.version < 1) throw bad('missing version');
  if (data.version > 2) throw bad('made by a newer version of the app');
  for (const k of STORES) if (!Array.isArray(data[k]) && !(k === 'media' && data.media === undefined)) throw bad(`missing ${k}`);
  const files = new Map((data.media ?? []).filter((f) => f && isStr(f.id)).map((f) => [f.id, f]));

  const now = Date.now();
  // Timestamps must be real dates the UI can format (Date tops out at 8.64e15 ms).
  const ts = (v, fallback, what) => {
    if (v === undefined || v === null) return fallback;
    if (!Number.isInteger(v) || v < 0 || v > MAX_TS) throw bad(`bad ${what} time`);
    return v;
  };
  const people = new Map();
  for (const p of data.people) {
    if (!p || !isStr(p.id) || !p.id || !isStr(p.name) || !p.name.trim()) throw bad('bad person');
    if (people.has(p.id)) throw bad('duplicate person');
    const rec = {
      id: p.id, name: cleanName(p.name), color: cleanColor(p.color, p.id), isMe: p.id === ME,
      createdAt: ts(p.createdAt, now, 'person'),
    };
    const about = isStr(p.about) ? cleanAbout(p.about) : undefined;
    if (about) rec.about = about;
    const deletedAt = ts(p.deletedAt, undefined, 'person');
    if (deletedAt !== undefined && p.id !== ME) rec.deletedAt = deletedAt;
    people.set(p.id, rec);
  }
  if (!people.has(ME)) people.set(ME, { id: ME, name: 'Me', color: 'c5', isMe: true, createdAt: now });

  const convs = new Map();
  for (const c of data.conversations) {
    if (!c || !isStr(c.id) || !c.id || !['direct', 'group'].includes(c.type) || !Array.isArray(c.memberIds)) throw bad('bad conversation');
    if (convs.has(c.id)) throw bad('duplicate conversation');
    const members = [...new Set(c.memberIds)];
    if (!members.every((id) => isStr(id) && people.has(id))) throw bad('conversation member not found');
    if (!members.includes(ME)) members.unshift(ME);
    const others = members.filter((id) => id !== ME);
    if (c.type === 'direct' && others.length !== 1) throw bad('direct chat must have one other person');
    if (c.type === 'group' && (!isStr(c.name) || !c.name.trim())) throw bad('group without a name');
    if (c.type === 'group' && others.length < 2) throw bad('group needs at least 2 other people');
    const createdAt = ts(c.createdAt, now, 'chat');
    const rec = { id: c.id, type: c.type, memberIds: [ME, ...others], createdAt, updatedAt: ts(c.updatedAt, createdAt, 'chat') };
    if (c.type === 'group') { rec.name = cleanName(c.name); rec.color = cleanColor(c.color, c.id); }
    const lastOpenedAt = ts(c.lastOpenedAt, undefined, 'chat');
    if (lastOpenedAt !== undefined) rec.lastOpenedAt = lastOpenedAt;
    const pinnedAt = ts(c.pinnedAt, undefined, 'chat');
    const background = cleanBackground(c.background);
    if (background) rec.background = background;
    const archivedAt = ts(c.archivedAt, undefined, 'chat');
    if (archivedAt !== undefined) rec.archivedAt = archivedAt;
    else if (pinnedAt !== undefined) rec.pinnedAt = pinnedAt;
    convs.set(c.id, rec);
  }
  const directWith = new Set();
  for (const c of convs.values()) {
    if (c.type !== 'direct') continue;
    if (directWith.has(c.memberIds[1])) throw bad('two direct chats with the same person');
    directWith.add(c.memberIds[1]);
  }

  const ids = new Set();
  const messages = [];
  const media = [];
  for (const m of data.messages) {
    if (!m || !isStr(m.id) || !m.id || ids.has(m.id)) throw bad('bad message');
    if (!convs.has(m.conversationId) || !people.has(m.senderId)) throw bad('message refers to a missing chat or person');
    const info = mediaInfo(m.media);
    if (!isStr(m.text) || (!m.text.trim() && !info) || m.text.length > LIMITS.text) throw bad('bad message text');
    const conv = convs.get(m.conversationId);
    // In a direct chat only its two members can have written; groups may hold messages from removed members.
    if (conv.type === 'direct' && !conv.memberIds.includes(m.senderId)) throw bad('message from someone outside the chat');
    ids.add(m.id);
    const rec = { id: m.id, conversationId: m.conversationId, senderId: m.senderId, text: m.text, createdAt: ts(m.createdAt, NaN, 'message') };
    if (Number.isNaN(rec.createdAt)) throw bad('message without a time');
    const editedAt = ts(m.editedAt, undefined, 'message');
    if (editedAt !== undefined) rec.editedAt = editedAt;
    if (isStr(m.replyTo) && m.replyTo && m.replyTo !== m.id) rec.replyTo = m.replyTo;
    if (isStr(m.threadId) && m.threadId && m.threadId !== m.id) rec.threadId = m.threadId;
    if (Array.isArray(m.reactions)) {
      const seen = new Set();
      const reactions = m.reactions
        .filter((r) => r && isEmoji(r.emoji) && Array.isArray(r.by) && !seen.has(r.emoji) && seen.add(r.emoji))
        .map((r) => ({ emoji: r.emoji, by: [...new Set(r.by)].filter((id) => people.has(id)) }))
        .filter((r) => r.by.length);
      if (reactions.length) rec.reactions = reactions;
    }
    if (info) {
      // A photo whose bytes are missing or unreadable leaves its message, which then says so.
      rec.media = info;
      const f = files.get(m.id);
      const bytes = f && MEDIA_TYPES[info.kind].includes(f.type) ? fromBase64(f.data) : null;
      if (bytes?.byteLength && bytes.byteLength <= MAX_MEDIA_BYTES) media.push({ id: m.id, type: f.type, data: bytes });
    }
    messages.push(rec);
  }
  // A reply may outlive its original, but it can't answer a message in another chat.
  const chatOf = new Map(messages.map((m) => [m.id, m.conversationId]));
  // The same goes for threads, which also can't sit inside another thread.
  const threaded = new Set(messages.filter((m) => m.threadId).map((m) => m.id));
  for (const m of messages) if (m.threadId && (threaded.has(m.threadId) || (chatOf.get(m.threadId) ?? m.conversationId) !== m.conversationId)) delete m.threadId;
  for (const m of messages) if (m.replyTo && (chatOf.get(m.replyTo) ?? m.conversationId) !== m.conversationId) delete m.replyTo;
  // Recompute each chat's preview from its messages rather than trusting the file.
  for (const m of messages) {
    const c = convs.get(m.conversationId);
    const last = c.lastMessage;
    // Same tie-break as the byConv index: equal times sort by id.
    if (!last || m.createdAt > last.createdAt || (m.createdAt === last.createdAt && m.id > last.id)) c.lastMessage = summary(m);
  }
  for (const c of convs.values()) if (c.lastMessage && c.lastMessage.createdAt > c.updatedAt) c.updatedAt = c.lastMessage.createdAt;

  return { people: [...people.values()], conversations: [...convs.values()], messages, media };
}
