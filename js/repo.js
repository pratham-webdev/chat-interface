// Domain operations over IndexedDB: people, conversations and messages.
// Every multi-record change happens inside one transaction, so the data is never half-written.
import { tx, req, STORES } from './db.js';
import { PALETTE, defaultColor } from './util/avatar.js';

export const ME = 'me';
export const LIMITS = { name: 80, about: 500, text: 20000 };

const err = (code, message) => Object.assign(new Error(message || code), { code });
const uid = () => crypto.randomUUID();
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string';

function cleanName(name) {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!s) throw err('NAME_REQUIRED', 'A name is required');
  return [...s].slice(0, LIMITS.name).join('');
}
function cleanAbout(about) {
  const s = String(about ?? '').trim();
  return s ? [...s].slice(0, LIMITS.about).join('') : undefined;
}
function cleanText(text) {
  const s = String(text ?? '').replace(/^\s*\n|\s+$/g, ''); // keep leading indentation of the first line, drop blank edges
  if (!s.trim()) throw err('EMPTY_MESSAGE', 'Message is empty');
  if (s.length > LIMITS.text) throw err('TOO_LONG', 'Message is too long');
  return s;
}
const cleanColor = (c, id) => (PALETTE.includes(c) ? c : defaultColor(id));
const byConvRange = (convId) => IDBKeyRange.bound([convId, -Infinity], [convId, Infinity]);

/** Newest message of a conversation, or null. Must run inside a transaction that includes 'messages'. */
async function latestMessage(t, convId) {
  const cursor = await req(t.objectStore('messages').index('byConv').openCursor(byConvRange(convId), 'prev'));
  return cursor ? cursor.value : null;
}
const summary = (m) => (m ? { id: m.id, text: m.text, senderId: m.senderId, createdAt: m.createdAt } : undefined);

async function refreshLast(t, conv) {
  const last = await latestMessage(t, conv.id);
  if (last) conv.lastMessage = summary(last);
  else delete conv.lastMessage;
  await req(t.objectStore('conversations').put(conv));
  return conv;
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
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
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
      if ('memberIds' in patch) c.memberIds = await validateMembers(t, patch.memberIds, { allowDeleted: new Set(c.memberIds) });
      await req(s.put(c));
      return c;
    });
  }

  function deleteConversation(id) {
    return tx(db, ['conversations', 'messages'], 'readwrite', async (t) => {
      await req(t.objectStore('conversations').delete(id));
      const store = t.objectStore('messages');
      const keys = await req(store.index('byConv').getAllKeys(byConvRange(id)));
      for (const k of keys) store.delete(k);
    });
  }

  function markOpened(id) {
    return tx(db, ['conversations'], 'readwrite', async (t) => {
      const s = t.objectStore('conversations');
      const c = await req(s.get(id));
      if (!c) return null;
      c.lastOpenedAt = Date.now();
      await req(s.put(c));
      return c;
    });
  }

  /* ---------------- Messages ---------------- */

  function listMessages(convId) {
    return tx(db, ['messages'], 'readonly', (t) => req(t.objectStore('messages').index('byConv').getAll(byConvRange(convId))));
  }

  function sendMessage(convId, senderId, text) {
    let clean;
    try { clean = cleanText(text); } catch (e) { return Promise.reject(e); }
    return tx(db, ['people', 'conversations', 'messages'], 'readwrite', async (t) => {
      const convs = t.objectStore('conversations');
      const c = await mustGet(convs, convId);
      await activeSender(t, c, senderId);
      // Strictly increasing timestamps keep the order stable even for two sends in the same millisecond.
      const createdAt = Math.max(Date.now(), (c.lastMessage?.createdAt ?? 0) + 1);
      const m = { id: uid(), conversationId: convId, senderId, text: clean, createdAt };
      await req(t.objectStore('messages').add(m));
      c.lastMessage = summary(m);
      c.updatedAt = createdAt;
      c.lastOpenedAt = createdAt; // you're in the chat when you send, so it isn't "new activity"
      await req(convs.put(c));
      return { message: m, conversation: c };
    });
  }

  function editMessage(id, text) {
    let clean;
    try { clean = cleanText(text); } catch (e) { return Promise.reject(e); }
    return tx(db, ['conversations', 'messages'], 'readwrite', async (t) => {
      const msgs = t.objectStore('messages');
      const m = await mustGet(msgs, id);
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
        await activeSender(t, c, senderId);
        m.senderId = senderId; // not an "edit": the content didn't change
        await req(msgs.put(m));
      }
      return { message: m, conversation: await refreshLast(t, c) };
    });
  }

  function deleteMessage(id) {
    return tx(db, ['conversations', 'messages'], 'readwrite', async (t) => {
      const msgs = t.objectStore('messages');
      const m = await mustGet(msgs, id);
      await req(msgs.delete(id));
      const c = await mustGet(t.objectStore('conversations'), m.conversationId);
      return { conversation: await refreshLast(t, c) };
    });
  }

  /* ---------------- Backup ---------------- */

  function exportAll() {
    return tx(db, STORES, 'readonly', async (t) => ({
      app: 'practice-chat',
      version: 1,
      exportedAt: Date.now(),
      people: await req(t.objectStore('people').getAll()),
      conversations: await req(t.objectStore('conversations').getAll()),
      messages: await req(t.objectStore('messages').getAll()),
    }));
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
    listConversations, openDirect, createGroup, updateGroup, deleteConversation, markOpened,
    listMessages, sendMessage, editMessage, changeSender, deleteMessage,
    exportAll, importAll, wipe,
  };
}

/** Validate and normalise a backup. Throws INVALID_IMPORT before anything is written. */
export function validateImport(data) {
  const bad = (why) => err('INVALID_IMPORT', `Not a Practice Chat backup: ${why}`);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad('not an object');
  if (data.app !== 'practice-chat') throw bad('wrong app');
  if (!isNum(data.version) || data.version < 1) throw bad('missing version');
  if (data.version > 1) throw bad('made by a newer version of the app');
  for (const k of STORES) if (!Array.isArray(data[k])) throw bad(`missing ${k}`);

  const now = Date.now();
  const people = new Map();
  for (const p of data.people) {
    if (!p || !isStr(p.id) || !p.id || !isStr(p.name) || !p.name.trim()) throw bad('bad person');
    if (people.has(p.id)) throw bad('duplicate person');
    const rec = {
      id: p.id, name: cleanName(p.name), color: cleanColor(p.color, p.id), isMe: p.id === ME,
      createdAt: isNum(p.createdAt) ? p.createdAt : now,
    };
    const about = isStr(p.about) ? cleanAbout(p.about) : undefined;
    if (about) rec.about = about;
    if (isNum(p.deletedAt) && p.id !== ME) rec.deletedAt = p.deletedAt;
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
    const createdAt = isNum(c.createdAt) ? c.createdAt : now;
    const rec = { id: c.id, type: c.type, memberIds: [ME, ...others], createdAt, updatedAt: isNum(c.updatedAt) ? c.updatedAt : createdAt };
    if (c.type === 'group') { rec.name = cleanName(c.name); rec.color = cleanColor(c.color, c.id); }
    if (isNum(c.lastOpenedAt)) rec.lastOpenedAt = c.lastOpenedAt;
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
  for (const m of data.messages) {
    if (!m || !isStr(m.id) || !m.id || ids.has(m.id)) throw bad('bad message');
    if (!convs.has(m.conversationId) || !people.has(m.senderId)) throw bad('message refers to a missing chat or person');
    if (!isStr(m.text) || !m.text.trim() || !isNum(m.createdAt)) throw bad('bad message');
    ids.add(m.id);
    const rec = { id: m.id, conversationId: m.conversationId, senderId: m.senderId, text: m.text, createdAt: m.createdAt };
    if (isNum(m.editedAt)) rec.editedAt = m.editedAt;
    messages.push(rec);
  }
  // Recompute each chat's preview from its messages rather than trusting the file.
  for (const m of messages) {
    const c = convs.get(m.conversationId);
    if (!c.lastMessage || m.createdAt > c.lastMessage.createdAt) c.lastMessage = summary(m);
  }
  for (const c of convs.values()) if (c.lastMessage && c.lastMessage.createdAt > c.updatedAt) c.updatedAt = c.lastMessage.createdAt;

  return { people: [...people.values()], conversations: [...convs.values()], messages };
}
