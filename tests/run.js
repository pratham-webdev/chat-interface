// In-browser tests for the data layer. Open /tests.html on a local server.
import { openDB, deleteDB, tx, req } from '../js/db.js';
import { createRepo, ME } from '../js/repo.js';
import { preparePhoto } from '../js/util/photo.js';
import { shape, stopwatch } from '../js/util/record.js';
import { duration } from '../js/util/time.js';
import { dayKey, keyOf, firstByDay, monthWeeks, firstWeekday } from '../js/util/days.js';
import { findMatches } from '../js/ui/find-bar.js';
import { getPlace, setPlace } from '../js/places.js';
import { sharedIn } from '../js/util/shared.js';
import { BACKGROUNDS } from '../js/util/backgrounds.js';
import { PALETTE } from '../js/util/avatar.js';
import { sanitize } from '../js/settings.js';
import { SAMPLE } from '../js/util/sample.js';
import { toast } from '../js/ui/toast.js';
import { createStore } from '../js/store.js';
import { emojiCount } from '../js/util/emoji-only.js';
import { snippet } from '../js/util/find.js';
import { parseInline, parseBlocks, plainText } from '../js/util/format.js';
import { richText } from '../js/ui/richtext.js';
import { chatMessages } from '../js/ui/messages.js';

const DB = 'practice-chat-test';
const results = document.getElementById('results');
const summary = document.getElementById('summary');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function assert(cond, msg = 'assertion failed') { if (!cond) throw new Error(msg); }
function eq(a, b, msg) { assert(a === b, `${msg || 'expected equal'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); }
async function rejects(promise, code) {
  try { await promise; } catch (e) {
    assert(e.code === code, `expected ${code}, got ${e.code || e.message}`);
    return;
  }
  throw new Error(`expected rejection with ${code}`);
}

let db;
async function fresh() {
  if (db) db.close();
  await deleteDB(DB);
  db = await openDB(DB);
  const repo = createRepo(db);
  await repo.ensureMe();
  return repo;
}
async function people(repo, ...names) {
  const out = [];
  for (const name of names) out.push(await repo.createPerson({ name }));
  return out;
}
const counts = async (repo) => {
  const d = await repo.exportAll();
  return `${d.people.length}/${d.conversations.length}/${d.messages.length}`;
};

/* ---------------- People ---------------- */

test('ensureMe is idempotent', async () => {
  const r = await fresh();
  await r.ensureMe();
  const all = await r.listPeople();
  eq(all.filter((p) => p.id === ME).length, 1, 'one Me');
  eq(all.length, 1, 'only Me');
});

test('person names are trimmed and required', async () => {
  const r = await fresh();
  const p = await r.createPerson({ name: '   Sam    Lee  ' });
  eq(p.name, 'Sam Lee');
  await rejects(r.createPerson({ name: '   ' }), 'NAME_REQUIRED');
});

test('Me cannot be deleted', async () => {
  const r = await fresh();
  await rejects(r.softDeletePerson(ME), 'CANNOT_DELETE_ME');
});

/* ---------------- Conversations ---------------- */

test('openDirect returns the existing chat', async () => {
  const r = await fresh();
  const [a] = await people(r, 'Alex');
  const c1 = await r.openDirect(a.id);
  const c2 = await r.openDirect(a.id);
  eq(c1.id, c2.id, 'same chat');
  eq((await r.listConversations()).length, 1, 'one conversation');
});

test('concurrent openDirect calls still create one chat', async () => {
  const r = await fresh();
  const [a] = await people(r, 'Alex');
  const [c1, c2] = await Promise.all([r.openDirect(a.id), r.openDirect(a.id)]);
  eq(c1.id, c2.id, 'same chat');
  eq((await r.listConversations()).length, 1, 'one conversation');
});

test('createGroup requires 2 others', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  await rejects(r.createGroup({ name: 'x', memberIds: [a.id] }), 'GROUP_TOO_SMALL');
  await rejects(r.createGroup({ name: 'x', memberIds: [a.id, a.id, ME] }), 'GROUP_TOO_SMALL');
  const g = await r.createGroup({ name: 'x', memberIds: [a.id, b.id] });
  eq(g.memberIds[0], ME, 'Me included first');
  eq(g.memberIds.length, 3);
});

test('updateGroup blocks shrinking below 2', async () => {
  const r = await fresh();
  const [a, b, c] = await people(r, 'A', 'B', 'C');
  const g = await r.createGroup({ name: 'x', memberIds: [a.id, b.id, c.id] });
  await r.updateGroup(g.id, { memberIds: [a.id, b.id] });
  await rejects(r.updateGroup(g.id, { memberIds: [a.id] }), 'GROUP_TOO_SMALL');
  eq((await r.listConversations())[0].memberIds.length, 3, 'unchanged after rejected update');
});

test('deleteConversation removes its messages only', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c1 = await r.openDirect(a.id);
  const c2 = await r.openDirect(b.id);
  await r.sendMessage(c1.id, ME, 'one');
  await r.sendMessage(c2.id, ME, 'two');
  await r.deleteConversation(c1.id);
  eq((await r.listMessages(c1.id)).length, 0);
  eq((await r.listMessages(c2.id)).length, 1);
});

/* ---------------- Messages ---------------- */

test('send updates lastMessage and order', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const A = await r.openDirect(a.id);
  const B = await r.openDirect(b.id);
  await r.sendMessage(B.id, ME, 'to B');
  await new Promise((ok) => setTimeout(ok, 3)); // different chats can share a millisecond, which would be a tie
  await r.sendMessage(A.id, a.id, 'from A');
  const list = await r.listConversations();
  eq(list[0].id, A.id, 'A is newest');
  eq(list[0].lastMessage.text, 'from A');
  eq(list[0].lastMessage.senderId, a.id);
});

test('messages keep send order even within one millisecond', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  for (let i = 0; i < 20; i++) await r.sendMessage(c.id, ME, `m${i}`);
  const texts = (await r.listMessages(c.id)).map((m) => m.text);
  eq(texts.join(','), Array.from({ length: 20 }, (_, i) => `m${i}`).join(','));
});

test('empty or whitespace message rejected', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  await rejects(r.sendMessage(c.id, ME, '   \n  '), 'EMPTY_MESSAGE');
  await rejects(r.sendMessage(c.id, ME, ''), 'EMPTY_MESSAGE');
  eq((await r.listMessages(c.id)).length, 0);
});

test('sender must be a member', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  await rejects(r.sendMessage(c.id, b.id, 'hi'), 'NOT_A_MEMBER');
});

test('edit sets editedAt; changeSender does not', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { message } = await r.sendMessage(c.id, ME, 'hello');
  const e = await r.editMessage(message.id, 'hello there');
  assert(e.message.editedAt, 'editedAt set');
  eq(e.conversation.lastMessage.text, 'hello there', 'preview follows edit');
  const { message: m2 } = await r.sendMessage(c.id, ME, 'second');
  const s = await r.changeSender(m2.id, a.id);
  eq(s.message.senderId, a.id);
  assert(!s.message.editedAt, 'no editedAt on sender change');
  eq(s.conversation.lastMessage.senderId, a.id, 'preview follows sender change');
});

test('deleting latest message recomputes lastMessage', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  await r.sendMessage(c.id, ME, 'first');
  const { message } = await r.sendMessage(c.id, ME, 'second');
  let { conversation } = await r.deleteMessage(message.id);
  eq(conversation.lastMessage.text, 'first');
  const [only] = await r.listMessages(c.id);
  ({ conversation } = await r.deleteMessage(only.id));
  assert(!conversation.lastMessage, 'cleared when no messages remain');
});

test('restoring a deleted message puts it back exactly', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  for (const t of ['one', 'two', 'three']) await r.sendMessage(c.id, ME, t);
  const before = JSON.stringify(await r.listMessages(c.id));
  const [, two, three] = await r.listMessages(c.id);
  const d2 = await r.deleteMessage(two.id);
  const d3 = await r.deleteMessage(three.id);
  eq(d3.conversation.lastMessage.text, 'one');
  const { conversation } = await r.restoreMessage(d3.message);
  eq(conversation.lastMessage.text, 'three', 'preview restored');
  await r.restoreMessage(d2.message);
  eq(JSON.stringify(await r.listMessages(c.id)), before, 'same messages, same order');
  await r.deleteConversation(c.id);
  await rejects(r.restoreMessage(d2.message), 'NOT_FOUND');
});

test('soft-deleted person cannot send; old messages stay', async () => {
  const r = await fresh();
  const [a, b, x] = await people(r, 'A', 'B', 'X');
  const c = await r.createGroup({ name: 'G', memberIds: [a.id, b.id, x.id] });
  await r.sendMessage(c.id, a.id, 'before');
  await r.softDeletePerson(a.id);
  await rejects(r.sendMessage(c.id, a.id, 'after'), 'PERSON_DELETED');
  const msgs = await r.listMessages(c.id);
  eq(msgs.length, 1);
  eq(msgs[0].senderId, a.id);
  assert((await r.listPeople()).find((p) => p.id === a.id).deletedAt, 'marked deleted');
});

test('search finds message text in every chat, newest first', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c1 = await r.openDirect(a.id);
  const c2 = await r.openDirect(b.id);
  await r.sendMessage(c1.id, ME, 'Lunch at noon?');
  await new Promise((ok) => setTimeout(ok, 3));
  await r.sendMessage(c2.id, b.id, 'no LUNCH\n  today (100%)');
  const texts = async (q) => (await r.searchMessages(q)).map((m) => m.conversationId).join();
  eq(await texts('lunch'), `${c2.id},${c1.id}`, 'both, newest first');
  eq(await texts('lunch today'), c2.id, 'spaces match a line break');
  eq(await texts('(100%)'), c2.id, 'symbols are literal');
  eq(await texts('.*'), '', 'not a pattern');
  eq(await texts('  '), '', 'blank');
});

test('search snippets keep the match and the original letters', () => {
  const s = snippet('İstanbul is far away, but one day we should all go to the Grand Bazaar together', 'grand bazaar');
  eq(s.match, 'Grand Bazaar');
  assert(s.before.startsWith('…') && s.before.endsWith('to the '), s.before);
  eq(s.after, ' together');
  eq(snippet('nothing here', 'x'), null);
});

/* ---------------- Replies, reactions, pins ---------------- */

test('a reply keeps its original, only within the same chat', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const d = await r.openDirect(b.id);
  const { message: q } = await r.sendMessage(c.id, a.id, 'Coming?');
  eq((await r.sendMessage(c.id, ME, 'Yes', { replyTo: q.id })).message.replyTo, q.id);
  assert(!('replyTo' in (await r.sendMessage(d.id, ME, 'x', { replyTo: q.id })).message), 'other chat');
  assert(!('replyTo' in (await r.sendMessage(c.id, ME, 'x', { replyTo: 'gone' })).message), 'missing');
});

test('reactions toggle per person; single replaces', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const { message: m } = await r.sendMessage(c.id, ME, 'hi');
  const show = (x) => (x.message.reactions ?? []).map((q) => `${q.emoji}${q.by.length}`).join(' ');
  eq(show(await r.toggleReaction(m.id, ME, '👍')), '👍1');
  eq(show(await r.toggleReaction(m.id, a.id, '👍')), '👍2');
  eq(show(await r.toggleReaction(m.id, ME, '❤️')), '👍2 ❤️1');
  eq(show(await r.toggleReaction(m.id, ME, '😂', { single: true })), '👍1 😂1');
  eq(show(await r.toggleReaction(m.id, ME, '😂', { single: true })), '👍1');
  const last = await r.toggleReaction(m.id, a.id, '👍');
  assert(!('reactions' in last.message) && !last.message.editedAt, 'clean again, not edited');
  await rejects(r.toggleReaction(m.id, b.id, '👍'), 'NOT_A_MEMBER');
  await rejects(r.toggleReaction(m.id, ME, 'lol'), 'BAD_REACTION');
});

test('pinned chats come first and survive new messages', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const d = await r.openDirect(b.id);
  await r.setPinned(c.id, true);
  await r.sendMessage(d.id, ME, 'newer');
  await r.sendMessage(c.id, ME, 'x');
  await new Promise((ok) => setTimeout(ok, 3)); // no tie between the two chats
  await r.sendMessage(d.id, ME, 'newest');
  eq((await r.listConversations())[0].id, c.id);
  await r.setPinned(c.id, false);
  eq((await r.listConversations())[0].id, d.id);
});

test('replies, reactions and pins survive a backup; bad ones are dropped', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const d = await r.openDirect(b.id);
  const { message: q } = await r.sendMessage(c.id, a.id, 'Coming?');
  const { message: y } = await r.sendMessage(c.id, ME, 'Yes', { replyTo: q.id });
  const { message: o } = await r.sendMessage(d.id, ME, 'other');
  await r.toggleReaction(y.id, a.id, '🎉');
  await r.setPinned(c.id, true);
  const data = JSON.parse(JSON.stringify(await r.exportAll()));
  await r.importAll(data);
  const back = async (id) => (await r.exportAll()).messages.find((m) => m.id === id);
  eq(JSON.stringify(await back(y.id)), JSON.stringify(data.messages.find((m) => m.id === y.id)));
  assert((await r.listConversations())[0].pinnedAt, 'pin kept');
  const bad = data.messages.find((m) => m.id === y.id);
  bad.replyTo = o.id;
  bad.reactions = [{ emoji: '🎉', by: ['nobody', ME, ME] }, { emoji: 'words', by: [ME] }, null, { emoji: '👍', by: [] }];
  await r.importAll(data);
  const m = await back(y.id);
  assert(!('replyTo' in m), 'reply into another chat dropped');
  eq(JSON.stringify(m.reactions), JSON.stringify([{ emoji: '🎉', by: [ME] }]));
});

/* ---------------- Threads ---------------- */

test('thread replies stay flat and outlive the first message', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const d = await r.openDirect(b.id);
  const { message: root } = await r.sendMessage(c.id, ME, 'start');
  const { message: one, conversation } = await r.sendMessage(c.id, a.id, 'one', { threadId: root.id });
  eq(one.threadId, root.id);
  eq(conversation.lastMessage.text, 'one', 'counts as activity');
  eq((await r.sendMessage(c.id, ME, 'two', { threadId: one.id })).message.threadId, root.id, 'no nesting');
  await rejects(r.sendMessage(d.id, ME, 'x', { threadId: root.id }), 'NOT_FOUND');
  await rejects(r.sendMessage(c.id, ME, 'x', { threadId: 'nope' }), 'NOT_FOUND');
  await r.deleteMessage(root.id);
  eq((await r.sendMessage(c.id, ME, 'three', { threadId: root.id })).message.threadId, root.id);
});

test('Workspace lists thread replies in the thread only; Chat lists everything', () => {
  const m = (id, createdAt, threadId) => ({ id, createdAt, ...(threadId ? { threadId } : {}) });
  const all = [m('a', 1), m('a1', 2, 'a'), m('g1', 3, 'gone'), m('b', 4), m('g2', 5, 'gone')];
  eq(chatMessages(all, 'chat').length, 5);
  eq(chatMessages(all, 'workspace').map((x) => (x.gone ? `(${x.id})` : x.id)).join(), 'a,(gone),b');
});

test('threads survive a backup; impossible ones become ordinary messages', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const d = await r.openDirect(b.id);
  const { message: root } = await r.sendMessage(c.id, ME, 'start');
  await r.sendMessage(c.id, a.id, 'one', { threadId: root.id });
  await r.sendMessage(c.id, a.id, 'two', { threadId: root.id });
  const { message: other } = await r.sendMessage(d.id, ME, 'other');
  const data = JSON.parse(JSON.stringify(await r.exportAll()));
  const show = async () => (await r.listMessages(c.id)).map((m) => `${m.text}:${m.threadId ? 'thread' : ''}`).join();
  await r.importAll(data);
  eq(await show(), 'start:,one:thread,two:thread');
  const get = (t) => data.messages.find((m) => m.text === t);
  get('one').threadId = other.id;       // another chat
  get('start').threadId = get('two').id; // a loop
  await r.importAll(data);
  eq(await show(), 'start:,one:,two:');
});

/* ---------------- Formatting ---------------- */

const html = (text) => { const d = document.createElement('div'); d.append(...richText(text).flat(Infinity)); return d.innerHTML; };

test('bold, italic, strikethrough and code', () => {
  eq(html('*a* _b_ ~c~ `d*e*`'), '<strong>a</strong> <em>b</em> <s>c</s> <code>d*e*</code>');
  eq(html('**both** *_nested_*!'), '<strong>both</strong> <strong><em>nested</em></strong>!');
});

test('ordinary punctuation is left alone', () => {
  for (const s of ['2 * 3 * 4', 'snake_case_name', '*footnote', 'x * a*', '~5 or ~6', '**', '__init__', '`', '```', '5*3*2', '-5 degrees', '*one\ntwo*']) eq(html(s), s, s);
});

test('links open safely and leave the sentence its punctuation', () => {
  const link = (s) => parseInline(s).filter((t) => t.type === 'link').map((t) => `${t.text}>${t.href}`).join('|');
  eq(link('see https://a.example/x_y_z, ok'), 'https://a.example/x_y_z>https://a.example/x_y_z');
  eq(link('(www.example.com)'), 'www.example.com>https://www.example.com/');
  eq(link('https://e.example/a_(b).'), 'https://e.example/a_(b)>https://e.example/a_(b)');
  eq(link('mail me@example.com.'), 'me@example.com>mailto:me@example.com');
  eq(link('javascript:alert(1) https:// www. a@b'), '');
  eq(html('*www.example.com*'), '<strong><a href="https://www.example.com/" target="_blank" rel="noopener noreferrer" tabindex="-1">www.example.com</a></strong>');
  eq(html('<b>hi</b> <img src=x onerror=alert(1)>'), '&lt;b&gt;hi&lt;/b&gt; &lt;img src=x onerror=alert(1)&gt;');
});

test('lists keep their numbers and surrounding text', () => {
  eq(html('Bring:\n- *tent*\n- food\n\nThanks'), 'Bring:<ul><li><strong>tent</strong></li><li>food</li></ul>Thanks');
  eq(html('3. three\n4) four'), '<ol><li value="3">three</li><li value="4">four</li></ol>');
  eq(parseBlocks('a\n\nb').length, 1);
  eq(html('a\n\nb'), 'a\n\nb', 'blank lines kept without a list');
});

test('formatting stays fast on long awkward text', () => {
  const t0 = performance.now();
  for (const s of ['*a ', '**a ', '_a ', 'a', 'a@', 'a.', '`a ', 'www.', '*_~']) plainText(s.repeat(Math.floor(20000 / s.length)));
  const ms = performance.now() - t0;
  assert(ms < 1000, `${Math.round(ms)} ms`);
});

test('search looks at the text you see, not the marks', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  await r.sendMessage(c.id, ME, 'book the *night* train');
  eq((await r.searchMessages('night train')).length, 1);
});

/* ---------------- Backup ---------------- */

test('export → wipe → import round trip', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const d = await r.openDirect(a.id);
  const g = await r.createGroup({ name: 'G', memberIds: [a.id, b.id] });
  await r.sendMessage(d.id, ME, 'hi');
  await r.sendMessage(g.id, b.id, 'yo');
  const before = await r.exportAll();
  await r.wipe();
  eq(await counts(r), '0/0/0', 'wiped');
  await r.importAll(JSON.parse(JSON.stringify(before)));
  const after = await r.exportAll();
  for (const k of ['people', 'conversations', 'messages']) {
    eq(after[k].map((x) => x.id).sort().join(), before[k].map((x) => x.id).sort().join(), `${k} ids`);
  }
  eq((await r.listConversations()).find((c) => c.id === g.id).lastMessage.text, 'yo', 'preview restored');
});

test('invalid import leaves data untouched', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  await r.sendMessage(c.id, ME, 'keep me');
  const before = await counts(r);
  await rejects(r.importAll({ foo: 1 }), 'INVALID_IMPORT');
  await rejects(r.importAll(null), 'INVALID_IMPORT');
  await rejects(r.importAll({ app: 'practice-chat', version: 3, people: [], conversations: [], messages: [] }), 'INVALID_IMPORT');
  await rejects(r.importAll({ app: 'practice-chat', version: 1, people: [], conversations: [], messages: [{ id: 'x', conversationId: 'nope', senderId: ME, text: 'hi', createdAt: 1 }] }), 'INVALID_IMPORT');
  eq(await counts(r), before, 'unchanged');
});

const photo = (...bytes) => ({ kind: 'photo', width: 40, height: 30, type: 'image/png', data: new Uint8Array(bytes).buffer });
const bytesOf = async (r, id) => { const m = await r.getMedia(id); return m && `${m.type}:${[...new Uint8Array(m.data)]}`; };
const mediaCount = async () => (await tx(db, ['media'], 'readonly', (t) => req(t.objectStore('media').count())));

test('photos: sent with or without text, kept apart from the message', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { message: m, conversation } = await r.sendMessage(c.id, ME, '', { media: photo(1, 2, 255) });
  eq(JSON.stringify(m.media), '{"kind":"photo","width":40,"height":30}', 'descriptor');
  eq(conversation.lastMessage.media, 'photo', 'preview');
  eq(await bytesOf(r, m.id), 'image/png:1,2,255');
  await r.editMessage(m.id, 'caption');
  eq((await r.editMessage(m.id, '')).message.text, '', 'a caption can be removed');
  const { message: plain } = await r.sendMessage(c.id, ME, 'text');
  await rejects(r.editMessage(plain.id, ''), 'EMPTY_MESSAGE');
  await rejects(r.sendMessage(c.id, ME, '', { media: { ...photo(1), type: 'image/svg+xml' } }), 'BAD_MEDIA');
  await rejects(r.sendMessage(c.id, ME, '', { media: { ...photo(1), width: 0 } }), 'BAD_MEDIA');
});

test('several photos are sent together or not at all', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { message: q } = await r.sendMessage(c.id, ME, 'q');
  const { messages } = await r.sendMessages(c.id, a.id, [{ text: 'look', media: photo(1) }, { text: '', media: photo(2) }], { replyTo: q.id });
  eq(messages.map((m) => `${m.text}/${m.senderId === a.id}/${!!m.replyTo}`).join(), 'look/true/true,/true/false');
  assert(messages[1].createdAt > messages[0].createdAt, 'in order');
  await rejects(r.sendMessages(c.id, ME, [{ media: photo(1) }, { text: ' ' }]), 'EMPTY_MESSAGE');
  eq((await r.listMessages(c.id)).length, 3);
  eq(await mediaCount(), 2);
});

test('photos go with their message, and undo brings them back', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const c = await r.openDirect(a.id);
  const d = await r.openDirect(b.id);
  const { message: m } = await r.sendMessage(c.id, ME, '', { media: photo(7) });
  const { message: other } = await r.sendMessage(d.id, ME, '', { media: photo(8) });
  const gone = await r.deleteMessage(m.id);
  eq(await r.getMedia(m.id), null, 'deleted');
  await r.restoreMessage(gone.message, gone.media);
  eq(await bytesOf(r, m.id), 'image/png:7', 'restored');
  await r.deleteConversation(c.id);
  eq(await mediaCount(), 1, 'only that chat’s');
  eq(await bytesOf(r, other.id), 'image/png:8');
  await r.wipe();
  eq(await mediaCount(), 0, 'wiped');
});

test('backups: photos survive, and backups without any stay version 1', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  await r.sendMessage(c.id, ME, 'hi');
  const v1 = await r.exportAll();
  eq(v1.version, 1);
  assert(!('media' in v1), 'no media key');
  const { message: m } = await r.sendMessage(c.id, ME, '', { media: photo(0, 128, 255) });
  const { message: n } = await r.sendMessage(c.id, ME, 'cap', { media: photo(5) });
  const v2 = JSON.parse(JSON.stringify(await r.exportAll()));
  eq(v2.version, 2);
  await r.wipe();
  await r.importAll(v2);
  eq(await bytesOf(r, m.id), 'image/png:0,128,255');
  eq((await r.listConversations())[0].lastMessage.media, 'photo');
  // Damaged or unwelcome files: the messages stay, without them.
  v2.media[0].data = '!!not base64';
  v2.media[1].type = 'text/html';
  v2.media.push({ id: 'stray', type: 'image/png', data: 'AAAA' }, null);
  await r.importAll(v2);
  eq(await mediaCount(), 0);
  eq((await r.listMessages(c.id)).filter((x) => x.media).map((x) => x.id).join(), [m.id, n.id].join());
  await r.importAll(v1);
  eq((await r.listMessages(c.id)).length, 1, 'version 1 still imports');
});

test('a database from before photos upgrades with its chats intact', async () => {
  if (db) db.close();
  await deleteDB(DB);
  await new Promise((resolve, reject) => {
    const o = indexedDB.open(DB, 1);
    o.onupgradeneeded = () => {
      o.result.createObjectStore('people', { keyPath: 'id' }).put({ id: ME, name: 'Me', color: 'c5', isMe: true, createdAt: 1 });
      const cs = o.result.createObjectStore('conversations', { keyPath: 'id' });
      cs.createIndex('updatedAt', 'updatedAt');
      cs.put({ id: 'c', type: 'direct', memberIds: [ME, 'x'], createdAt: 1, updatedAt: 2 });
      const ms = o.result.createObjectStore('messages', { keyPath: 'id' });
      ms.createIndex('byConv', ['conversationId', 'createdAt']);
      ms.put({ id: 'm', conversationId: 'c', senderId: ME, text: 'old', createdAt: 2 });
    };
    o.onsuccess = () => { o.result.close(); resolve(); };
    o.onerror = () => reject(o.error);
  });
  db = await openDB(DB);
  const r = createRepo(db);
  eq((await r.listMessages('c'))[0].text, 'old');
  eq(await r.getMedia('m'), null);
});

test('photo preparation shrinks, straightens out types and refuses non-photos', async () => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 3200, height: 800 });
  const g = canvas.getContext('2d');
  g.fillStyle = '#28a';
  g.fillRect(0, 0, 3200, 800);
  const file = async (type) => new File([await new Promise((ok) => { canvas.toBlob(ok, type); })], 'x', { type });
  const j = await preparePhoto(await file('image/jpeg'));
  eq(`${j.kind} ${j.width}x${j.height} ${j.type}`, 'photo 1600x400 image/jpeg');
  eq((await preparePhoto(await file('image/png'))).type, 'image/png', 'small drawings stay sharp');
  await rejects(preparePhoto(new File(['nope'], 'x.jpg', { type: 'image/jpeg' })), 'BAD_PHOTO');
});

test('voice messages: stored, exported and checked', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const voice = { kind: 'voice', duration: 7400, peaks: [0, 50, 100], type: 'audio/webm', data: new Uint8Array([9, 8]).buffer };
  const { message: m, conversation } = await r.sendMessage(c.id, a.id, '', { media: voice });
  eq(conversation.lastMessage.media, 'voice');
  await rejects(r.sendMessage(c.id, ME, '', { media: { ...voice, type: 'image/png' } }), 'BAD_MEDIA');
  await rejects(r.sendMessage(c.id, ME, '', { media: { ...voice, peaks: [101] } }), 'BAD_MEDIA');
  await rejects(r.sendMessage(c.id, ME, '', { media: { ...voice, duration: 0 } }), 'BAD_MEDIA');
  const backup = JSON.parse(JSON.stringify(await r.exportAll()));
  await r.wipe();
  await r.importAll(backup);
  eq(await bytesOf(r, m.id), 'audio/webm:9,8');
  eq(JSON.stringify((await r.listMessages(c.id))[0].media), JSON.stringify(m.media));
});

test('recorded time leaves out the pauses', () => {
  let t = 1000;
  const w = stopwatch(() => t);
  t += 500; eq(w.ms, 500);
  w.pause(); t += 9000; eq(w.ms, 500); w.pause(); eq(w.running, false);
  w.resume(); w.resume(); t += 250; eq(w.ms, 750); eq(w.running, true);
  w.pause(); w.resume(); t += 1; w.pause(); t += 99; eq(w.ms, 751);
});

test('the shape of a recording', () => {
  eq(shape(new Float32Array([0, .1, -.4, .2, .8, 0]), 3).join(), '13,50,100');
  eq(shape(new Float32Array(6), 3).join(), '0,0,0', 'silence is flat');
  eq([999, 59_600, 75_000].map(duration).join(), '0:01,1:00,1:15');
});

test('archiving removes the pin, and undoing it puts the pin back', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { pinnedAt } = await r.setPinned(c.id, true);
  const gone = await r.setArchived(c.id, true);
  assert(gone.archivedAt && !('pinnedAt' in gone), 'archived, not pinned');
  const back = await r.setArchived(c.id, false, { pinnedAt });
  assert(!('archivedAt' in back), 'back');
  eq(back.pinnedAt, pinnedAt);
});

test('writing in an archived chat brings it back; reading and reacting don’t', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { message: m } = await r.sendMessage(c.id, ME, 'one');
  await r.setArchived(c.id, true);
  await r.markOpened(c.id);
  await r.toggleReaction(m.id, ME, '👍');
  await r.editMessage(m.id, 'two');
  const backup = JSON.parse(JSON.stringify(await r.exportAll()));
  assert((await r.listConversations())[0].archivedAt, 'still archived');
  assert(!(await r.sendMessage(c.id, ME, 'hi')).conversation.archivedAt, 'back');
  await r.importAll(backup);
  assert((await r.listConversations())[0].archivedAt, 'kept in backups');
  backup.conversations[0].pinnedAt = 5;
  await r.importAll(backup);
  assert(!(await r.listConversations())[0].pinnedAt, 'never both');
  backup.conversations[0].archivedAt = 'soon';
  await rejects(r.importAll(backup), 'INVALID_IMPORT');
});

test('the sample conversation is complete and survives a backup', async () => {
  const r = await fresh();
  const { conversation: c, person } = await r.createSample();
  const list = await r.listMessages(c.id);
  eq(list.length, SAMPLE.messages.length);
  eq(list.map((m) => m.text).join(), SAMPLE.messages.map((m) => m.text).join(), 'in order');
  assert(list.some((m) => list.some((o) => o.id === m.replyTo)) && list.some((m) => m.reactions), 'shows replies and reactions');
  eq((await r.listConversations())[0].lastMessage.id, list[list.length - 1].id);
  await r.importAll(JSON.parse(JSON.stringify(await r.exportAll())));
  eq((await r.listPeople()).find((p) => p.id === person.id).name, SAMPLE.person.name);
  eq((await r.listMessages(c.id)).length, list.length);
});

test('one notice at a time; Undo comes back after another notice', () => {
  const shown = () => [...document.querySelectorAll('.toast span')].map((x) => x.textContent).join();
  let undone = 0;
  const offer = toast('Deleted', '', { action: { label: 'Undo', run: () => undone++ } });
  const plain = toast('Copied.');
  eq(shown(), 'Copied.');
  plain.close();
  eq(shown(), 'Deleted', 'the offer returns');
  toast('Copied.');
  offer.update('2 deleted');
  eq(shown(), '2 deleted', 'changed wording comes to the front');
  toast('first');
  const last = toast('second');
  last.close();
  eq(shown(), '2 deleted', 'plain notices don’t');
  offer.run();
  eq(shown(), '');
  eq(undone, 1);
});

test('a chat’s own background is checked and kept in backups', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  eq(JSON.stringify((await r.setBackground(c.id, { preset: 'sage', pattern: false, x: 1 })).background), '{"preset":"sage","pattern":false}');
  const backup = JSON.parse(JSON.stringify(await r.exportAll()));
  await r.importAll(backup);
  eq((await r.listConversations())[0].background.preset, 'sage');
  backup.conversations[0].background = { preset: 'nope' };
  await r.importAll(backup);
  assert(!('background' in (await r.listConversations())[0]), 'unknown ones are dropped');
  assert(!('background' in (await r.setBackground(c.id, null))), 'removed');
});

test('settings from before backgrounds carry over', () => {
  const wall = (w) => JSON.stringify(sanitize({ wallpaper: w }).wallpaper);
  eq(wall(true), '{"preset":"default","pattern":true}');
  eq(wall(false), '{"preset":"default","pattern":false}');
  eq(wall({ preset: 'sky', pattern: false }), '{"preset":"sky","pattern":false}');
  eq(wall({ preset: 'x' }), wall(undefined));
});

test('text is readable on every background, in both styles, light, dark and pure', async () => {
  // In a frame, so the app's styles and these tests don't affect each other.
  const frame = Object.assign(document.createElement('iframe'), { style: 'position:absolute;left:-9999px;width:800px;height:600px' });
  document.body.append(frame);
  const doc = frame.contentDocument;
  await Promise.all(['theme', 'base', 'layout', 'style-chat', 'style-workspace', 'backgrounds'].map((f) => new Promise((ok, no) => {
    const l = Object.assign(doc.createElement('link'), { rel: 'stylesheet', href: new URL(`./css/${f}.css`, location.href).href, onload: ok, onerror: no });
    doc.head.append(l);
  })));
  const chat = Object.assign(doc.createElement('div'), { id: 'chat' });
  const probe = doc.createElement('i');
  doc.body.append(chat);
  chat.append(probe);
  const px = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const color = (css) => {
    probe.style.color = '';
    probe.style.color = css;
    px.clearRect(0, 0, 1, 1);
    px.fillStyle = frame.contentWindow.getComputedStyle(probe).color;
    px.fillRect(0, 0, 1, 1);
    return [...px.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const lum = (c) => c.map((v) => v / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(color(a)), lum(color(b))].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const low = [];
  const root = doc.documentElement;
  for (const style of ['chat', 'workspace']) for (const theme of ['light', 'dark']) for (const pure of [false, true]) for (const { id } of BACKGROUNDS) {
    root.dataset.style = style;
    root.dataset.theme = theme;
    if (pure) root.dataset.pure = ''; else delete root.dataset.pure;
    chat.dataset.bg = id;
    const pairs = style === 'chat'
      ? [['--ink', '--mine'], ['--ink-2', '--mine'], ['--ink-3', '--theirs'], ['--link', '--theirs'], ['--accent-ink', '--accent'], ['--ink', '--accent-soft']]
      : [['--accent-ink', '--accent'], ['--accent', '--panel'], ['--link', '--panel-2'], ['--ink', '--accent-soft'], ['--ink-3', '--panel-2']];
    const check = (name, a, b) => { const n = ratio(a, b); if (n < 4.5) low.push(`${style} ${theme}${pure ? ' pure' : ''} ${id}: ${name} ${n.toFixed(2)}`); };
    for (const [a, b] of pairs) check(`${a} on ${b}`, `var(${a})`, `var(${b})`);
    if (style === 'chat') check('link in my bubble', 'light-dark(#0a5a9c, #8fcaff)', 'var(--mine)');
    if (style === 'chat') for (const c of PALETTE) {
      probe.dataset.c = c;
      check(`name ${c}`, 'var(--c)', 'var(--theirs)');
      check(`quoted name ${c}`, 'color-mix(in srgb, var(--c) 62%, var(--ink))', 'color-mix(in srgb, var(--ink) 6%, var(--mine))');
    }
  }
  frame.remove();
  assert(!low.length, `${low.length} too faint:\n${low.join('\n')}`);
});

test('days: grouping by local day holds all year, clock changes included', () => {
  for (let i = 0; i < 366; i++) {
    const at = (...t) => new Date(2028, 0, 1 + i, ...t).getTime();
    const k = keyOf(new Date(at(12)).getFullYear(), new Date(at(12)).getMonth(), new Date(at(12)).getDate());
    eq(dayKey(at(23, 59, 59)), k);
    eq(dayKey(at(3)), k);
  }
  const m = (id, ...t) => ({ id, createdAt: new Date(...t).getTime() });
  const days = firstByDay([m('a', 2026, 2, 28, 23, 59), m('b', 2026, 2, 29, 0, 1), m('c', 2026, 2, 29, 9), m('d', 2026, 3, 2, 9)]);
  eq([...days].join('|'), '2026-03-28,a|2026-03-29,b|2026-04-02,d');
});

test('days: months lay out from either first weekday', () => {
  const shape = (y, mo, f) => monthWeeks(y, mo, f).map((w) => w.map((d) => d ?? '.').join(' ')).join('/');
  eq(shape(2026, 1, 1), '. . . . . . 1/2 3 4 5 6 7 8/9 10 11 12 13 14 15/16 17 18 19 20 21 22/23 24 25 26 27 28 .');
  eq(shape(2026, 1, 7), '1 2 3 4 5 6 7/8 9 10 11 12 13 14/15 16 17 18 19 20 21/22 23 24 25 26 27 28');
  eq(monthWeeks(2028, 1, 1).flat().filter(Boolean).length, 29, 'leap year');
  eq(firstWeekday('not a locale!'), 1);
});

test('search in a chat: matches in order, through formatting, captions included', () => {
  const list = [{ id: '1', text: 'the *night* train' }, { id: '2', text: 'nope' }, { id: '3', text: 'Night  Train!', media: { kind: 'photo' } }, { id: '4', text: '', media: { kind: 'voice' } }];
  eq(findMatches(list, 'night train').join(), '1,3');
  eq(findMatches(list, '  ').length, 0);
});

test('places: kept per chat, and forgotten at the bottom', () => {
  const KEY = 'practice-chat:places';
  const before = localStorage.getItem(KEY); // the app shares this storage
  try {
    setPlace('t1', { id: 'm', dy: -12.4 });
    eq(JSON.stringify(getPlace('t1')), '{"id":"m","dy":-12}');
    eq(JSON.parse(localStorage.getItem(KEY)).t1.id, 'm');
    setPlace('t1', null);
    eq(getPlace('t1'), null);
  } finally {
    if (before === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, before);
  }
});

test('shared: photos, voice messages and links, newest first, threads included', () => {
  const list = [
    { id: '1', text: 'see https://example.com/a and *www.example.org*' },
    { id: '2', text: 'look', media: { kind: 'photo' } },
    { id: '3', text: '', media: { kind: 'voice' }, threadId: '1' },
    { id: '4', text: 'again https://example.com/a. `https://code.example` me@example.com', threadId: '1' },
    { id: '5', text: 'https://example.com/caption', media: { kind: 'photo' } },
  ];
  const { photos, voices, links } = sharedIn(list);
  eq(photos.map((m) => m.id).join(), '5,2');
  eq(voices.map((m) => m.id).join(), '3');
  eq(links.map((l) => `${l.href}@${l.message.id}`).join(' '), 'https://example.com/caption@5 https://example.com/a@4 https://www.example.org/@1');
});

test('direct chat with a deleted person is read-only', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { message: m } = await r.sendMessage(c.id, ME, 'hello');
  await r.softDeletePerson(a.id);
  await rejects(r.sendMessage(c.id, ME, 'still there?'), 'READ_ONLY');
  await rejects(r.changeSender(m.id, a.id), 'READ_ONLY');
});

test('membership change needs 2 active others', async () => {
  const r = await fresh();
  const [a, b, c] = await people(r, 'A', 'B', 'C');
  const g = await r.createGroup({ name: 'G', memberIds: [a.id, b.id, c.id] });
  await r.softDeletePerson(c.id);
  await rejects(r.updateGroup(g.id, { memberIds: [a.id, c.id] }), 'GROUP_TOO_SMALL');
  const renamed = await r.updateGroup(g.id, { name: 'G2', memberIds: [a.id, b.id, c.id] });
  eq(renamed.name, 'G2', 'unchanged members still save');
});

test('deleting every message resets updatedAt to createdAt', async () => {
  const r = await fresh();
  const [a] = await people(r, 'A');
  const c = await r.openDirect(a.id);
  const { message: m } = await r.sendMessage(c.id, ME, 'only');
  await r.deleteMessage(m.id);
  const conv = (await r.listConversations()).find((x) => x.id === c.id);
  eq(conv.lastMessage ?? null, null, 'no preview');
  eq(conv.updatedAt, conv.createdAt, 'updatedAt');
});

test('import rejects bad timestamps, tiny groups, outsiders and huge text', async () => {
  const r = await fresh();
  const [a, b] = await people(r, 'A', 'B');
  const d = await r.openDirect(a.id);
  const g = await r.createGroup({ name: 'G', memberIds: [a.id, b.id] });
  await r.sendMessage(d.id, a.id, 'hi');
  const good = await r.exportAll();
  const before = await counts(r);
  const variant = (fn) => { const x = JSON.parse(JSON.stringify(good)); fn(x); return x; };
  await rejects(r.importAll(variant((x) => { x.messages[0].createdAt = 1e20; })), 'INVALID_IMPORT');
  await rejects(r.importAll(variant((x) => { x.messages[0].createdAt = -5; })), 'INVALID_IMPORT');
  await rejects(r.importAll(variant((x) => { x.conversations.find((c) => c.id === g.id).memberIds = [ME, a.id]; })), 'INVALID_IMPORT');
  await rejects(r.importAll(variant((x) => { x.messages[0].senderId = b.id; })), 'INVALID_IMPORT');
  await rejects(r.importAll(variant((x) => { x.messages[0].text = 'x'.repeat(20001); })), 'INVALID_IMPORT');
  eq(await counts(r), before, 'unchanged');
  await r.importAll(good); // the untouched export still imports
});

/* ---------------- Store ---------------- */

test('store notifies once per batch', async () => {
  const s = createStore({ n: 0 });
  let calls = 0;
  s.subscribe(() => { calls++; });
  s.update((d) => { d.n = 1; });
  s.update((d) => { d.n = 2; });
  await Promise.resolve();
  await Promise.resolve();
  eq(calls, 1, 'one notification');
  eq(s.getState().n, 2);
});

/* ---------------- Emoji-only messages ---------------- */

test('emojiCount finds messages of one to three emoji', async () => {
  const cases = [['👍', 1], [' 🎉🎉 ', 2], ['👨‍👩‍👧 ❤️ 👋🏽', 3], ['🇮🇳', 1], ['1️⃣', 1], ['👍👍👍👍', 0], ['ok 👍', 0], ['123', 0], ['#', 0], ['©', 0], ['hi', 0]];
  for (const [text, n] of cases) eq(emojiCount(text), n, text);
});

/* ---------------- Runner ---------------- */

(async () => {
  let passed = 0;
  for (const t of tests) {
    const li = document.createElement('li');
    li.textContent = t.name;
    results.append(li);
    try {
      await t.fn();
      passed++;
      li.append(' ✓');
    } catch (e) {
      li.className = 'fail';
      li.append(' ✗');
      const pre = document.createElement('pre');
      pre.textContent = e.stack || String(e);
      li.append(pre);
    }
  }
  if (db) db.close();
  await deleteDB(DB).catch(() => {});
  summary.textContent = `${passed}/${tests.length} passed`;
  summary.className = passed === tests.length ? '' : 'fail';
  document.title = `${passed === tests.length ? 'PASS' : 'FAIL'} ${passed}/${tests.length} · Practice Chat tests`;
  window.__testResult = { passed, total: tests.length };
})();
