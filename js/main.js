// Boot sequence and app actions. Views read state from the store and call actions; actions call the repo.
import { openDB } from './db.js';
import { createRepo, ME, MAX_BACKUP_BYTES, byListOrder } from './repo.js';
import { createStore } from './store.js';
import { loadSettings, saveSettings, clearSettings, applySettings } from './settings.js';
import { acquireTab } from './tabguard.js';
import { h, mount } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { activeMembers } from './ui/model.js';
import { initRail } from './ui/rail.js';
import { initSidebar } from './ui/sidebar.js';
import { initChat } from './ui/chat.js';
import { placeToasts } from './ui/toast.js';
import { workOffline } from './offline.js';
import { initInfo } from './ui/info.js';
import { initThread } from './ui/thread.js';
import { trackViewport } from './ui/viewport.js';
import { dropUndo } from './ui/undo.js';
import { stopVoice } from './ui/voice.js';
import { initMedia, forgetMedia, download } from './ui/media.js';
import { trackChatView } from './ui/back.js';
import { initSwitcher } from './ui/dlg-switch.js';
import './ui/install.js'; // listens for the install prompt from the start
import { allDrafts, setDraft, dropDrafts, clearDrafts } from './drafts.js';
import { setPlace, clearPlaces } from './places.js';

const WIDE = '(min-width: 720px)';

function sortConvs(list) {
  return [...list].sort(byListOrder);
}
function replaceConv(list, conv) {
  return sortConvs([...list.filter((c) => c.id !== conv.id), conv]);
}

function overlay({ title, text, button, onClick, iconName = 'chat' }) {
  const el = document.getElementById('overlay');
  mount(el, h('div', { class: 'ov-card', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'ov-title' },
    h('div', { class: 'ov-icon' }, icon(iconName, 28)),
    h('h2', { id: 'ov-title' }, title),
    h('p', null, text),
    button ? h('button', { class: 'btn primary', onclick: onClick }, button) : null,
  ));
  el.hidden = false;
  document.getElementById('app').inert = true; // nothing behind the overlay is reachable, even by keyboard
  el.querySelector('button')?.focus();
}

function createActions(repo, store) {
  const get = () => store.getState();
  const set = (fn) => store.update(fn);
  let openSeq = 0; // the latest openConversation wins; deletes cancel in-flight opens
  let searchSeq = 0;
  let searchTimer = 0;

  async function runSearch() {
    const query = get().query.trim();
    const seq = ++searchSeq;
    if (!query) {
      if (get().found) set((s) => { s.found = null; });
      return;
    }
    const items = await repo.searchMessages(query);
    if (seq === searchSeq) set((s) => { s.found = { query, items }; });
  }
  function queueSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch().catch(console.error), get().query.trim() ? 120 : 0);
  }

  const threadOf = (messages, id) => messages.find((m) => m.id === id)?.threadId ?? null;

  const actions = {
    async refreshPeople() {
      const people = await repo.listPeople();
      set((s) => { s.people = new Map(people.map((p) => [p.id, p])); });
    },
    async refreshConversations() {
      const conversations = await repo.listConversations();
      set((s) => { s.conversations = conversations; });
    },

    /** jump: { id, query } scrolls to that message and highlights the query in it. */
    async openConversation(id, { jump = null } = {}) {
      const seq = ++openSeq;
      if (!id) {
        set((s) => { s.activeId = null; s.messages = []; s.view = 'list'; s.senderId = ME; s.senderLocked = false; s.drafts = allDrafts(); s.jump = null; s.replyTo = null; s.threadId = null; s.info = null; });
        return;
      }
      const conv = await repo.markOpened(id);
      if (seq !== openSeq) return;
      if (!conv) { await actions.openConversation(null); return; }
      const messages = await repo.listMessages(id);
      if (seq !== openSeq) return;
      set((s) => {
        s.activeId = id;
        s.messages = messages;
        s.conversations = s.conversations.some((c) => c.id === id) ? replaceConv(s.conversations, conv) : [...s.conversations, conv];
        s.senderId = ME;
        s.senderLocked = false;
        s.drafts = allDrafts();
        s.view = 'chat';
        s.jump = jump;
        s.replyTo = null;
        s.threadId = jump ? threadOf(messages, jump.id) : null;
        s.info = null;
      });
      actions.setSettings({ lastConversationId: id });
    },
    back() {
      set((s) => { s.view = 'list'; s.drafts = allDrafts(); s.threadId = null; });
    },
    /** Typing saves the draft at once; the chat list picks it up when you leave the chat. */
    saveDraft(id, text) {
      setDraft(id, text);
      if (!text.trim() && get().drafts.has(id)) set((s) => { s.drafts = allDrafts(); });
    },

    /**
     * threadId: send into that message's thread instead of the chat.
     * media: photos from preparePhoto(), or a recording. Each becomes a message; the text goes with the first.
     */
    async send(text, { threadId, media = [] } = {}) {
      const { activeId, senderId } = get();
      const replyTo = threadId ? undefined : get().replyTo;
      const items = media.length ? media.map((m, i) => ({ media: m, text: i ? '' : text })) : [{ text }];
      const { messages, conversation } = await repo.sendMessages(activeId, senderId, items, { replyTo, threadId });
      set((s) => {
        if (s.activeId === conversation.id) s.messages = [...s.messages, ...messages];
        // Writing in an archived chat brought it back, so leave the archive too.
        if (s.conversations.find((c) => c.id === conversation.id)?.archivedAt) s.archived = false;
        s.conversations = replaceConv(s.conversations, conversation);
        // Back to you after every message, unless you chose to stay as this person.
        if (!s.senderLocked && s.activeId === conversation.id) s.senderId = ME;
        if (!threadId && s.replyTo === replyTo) s.replyTo = null;
      });
      return messages[messages.length - 1];
    },
    /** Answer a message: the next one you send quotes it. Null cancels. */
    setReply(id) {
      set((s) => { s.replyTo = id; });
    },
    /**
     * Scroll to a message in the open chat. top: put its day at the top rather than the message in the middle.
     * query: highlight it in the message. quiet: leave the focus alone, and close a thread the message isn't in.
     */
    showMessage(id, { query = '', top = false, quiet = false } = {}) {
      set((s) => {
        s.jump = { id, query, top, quiet };
        s.threadId = threadOf(s.messages, id) ?? (quiet ? null : s.threadId);
        if (s.threadId && s.settings.chatStyle === 'workspace') s.info = null; // they share a place
      });
    },
    /** The page about a chat ({ convId }) or a person ({ personId }). from: the page to go back to. */
    openInfo(info) { set((s) => { s.info = info; s.threadId = null; }); },
    /** One step back, or with all, close it. */
    closeInfo({ all = false } = {}) { if (get().info) set((s) => { s.info = (!all && s.info.from) || null; }); },
    clearJump() { if (get().jump) set((s) => { s.jump = null; }); },
    /** Open the thread a message starts or belongs to (Workspace style). Null closes it. */
    openThread(id) {
      set((s) => { s.threadId = id && (threadOf(s.messages, id) ?? id); if (id) s.info = null; });
    },
    /** React as whoever you're writing as. Chat style keeps one reaction each; Workspace style allows several. */
    async react(id, emoji) {
      const { senderId, settings } = get();
      const { message } = await repo.toggleReaction(id, senderId, emoji, { single: settings.chatStyle === 'chat' });
      set((s) => { s.messages = s.messages.map((m) => (m.id === id ? message : m)); });
    },
    /** pinnedAt: also puts back the pin that archiving removed. */
    async setArchived(id, archived, opts) {
      const conv = await repo.setArchived(id, archived, opts);
      set((s) => { s.conversations = replaceConv(s.conversations, conv); });
      if (!archived) return;
      if (get().activeId === id) await actions.openConversation(null);
      if (loadSettings().lastConversationId === id) actions.setSettings({ lastConversationId: null });
    },
    async setBackground(id, background) {
      const conv = await repo.setBackground(id, background);
      set((s) => { s.conversations = replaceConv(s.conversations, conv); });
    },
    /** Show the archived chats in place of the chat list (Chat style). */
    showArchived(on) { set((s) => { s.archived = on; }); },
    async startSample() {
      const { person, conversation } = await repo.createSample();
      set((s) => {
        s.people = new Map(s.people).set(person.id, person);
        s.conversations = replaceConv(s.conversations, conversation);
      });
      await actions.openConversation(conversation.id);
    },
    async setPinned(id, pinned) {
      const conv = await repo.setPinned(id, pinned);
      set((s) => { s.conversations = replaceConv(s.conversations, conv); });
    },
    setSender(id) {
      set((s) => { s.senderId = id; if (id === ME) s.senderLocked = false; });
    },
    lockSender(on) {
      set((s) => { s.senderLocked = on && s.senderId !== ME; });
    },
    cycleSender(dir) {
      const s = get();
      const conv = s.conversations.find((c) => c.id === s.activeId);
      if (!conv) return;
      const ids = activeMembers(conv, s.people).map((p) => p.id);
      if (ids.length < 2) return;
      const i = Math.max(0, ids.indexOf(s.senderId));
      actions.setSender(ids[(i + dir + ids.length) % ids.length]);
    },

    async editMessage(id, text) {
      const { message, conversation } = await repo.editMessage(id, text);
      set((s) => {
        s.messages = s.messages.map((m) => (m.id === id ? message : m));
        s.conversations = replaceConv(s.conversations, conversation);
      });
    },
    async changeSender(id, senderId) {
      const { message, conversation } = await repo.changeSender(id, senderId);
      set((s) => {
        s.messages = s.messages.map((m) => (m.id === id ? message : m));
        s.conversations = replaceConv(s.conversations, conversation);
      });
    },
    /** Resolves with what restoreMessage needs to undo it. */
    async deleteMessage(id) {
      const { message, media, conversation } = await repo.deleteMessage(id);
      set((s) => {
        s.messages = s.messages.filter((m) => m.id !== id);
        if (s.replyTo === id) s.replyTo = null;
        s.conversations = replaceConv(s.conversations, conversation);
      });
      return { message, media };
    },
    async restoreMessage(deleted) {
      const { message, conversation } = await repo.restoreMessage(deleted.message, deleted.media);
      set((s) => {
        if (s.activeId === conversation.id) {
          s.messages = [...s.messages.filter((m) => m.id !== message.id), message]
            .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
        }
        s.conversations = replaceConv(s.conversations, conversation);
      });
    },

    async startDirect(personId) {
      const conv = await repo.openDirect(personId);
      set((s) => { s.conversations = replaceConv(s.conversations, conv); });
      await actions.openConversation(conv.id);
      return conv;
    },
    async createGroup(data) {
      const conv = await repo.createGroup(data);
      set((s) => { s.conversations = replaceConv(s.conversations, conv); });
      await actions.openConversation(conv.id);
      return conv;
    },
    async updateGroup(id, patch) {
      const conv = await repo.updateGroup(id, patch);
      set((s) => {
        s.conversations = replaceConv(s.conversations, conv);
        if (s.activeId === id && !conv.memberIds.includes(s.senderId)) { s.senderId = ME; s.senderLocked = false; }
      });
      return conv;
    },
    async deleteConversation(id) {
      openSeq++; // cancel any open of this chat that is still in flight
      await repo.deleteConversation(id);
      dropDrafts(id);
      setPlace(id, null);
      set((s) => { s.conversations = s.conversations.filter((c) => c.id !== id); });
      if (get().activeId === id) await actions.openConversation(null);
      if (loadSettings().lastConversationId === id) actions.setSettings({ lastConversationId: null });
    },

    async savePerson({ id, name, color, about }) {
      const person = id ? await repo.updatePerson(id, { name, color, about }) : await repo.createPerson({ name, color, about });
      set((s) => { s.people = new Map(s.people).set(person.id, person); });
      return person;
    },
    async deletePerson(id) {
      const person = await repo.softDeletePerson(id);
      set((s) => {
        s.people = new Map(s.people).set(person.id, person);
        if (s.senderId === id) { s.senderId = ME; s.senderLocked = false; }
      });
    },

    setSettings(patch) {
      const next = saveSettings(patch);
      applySettings(next);
      set((s) => { s.settings = next; });
      return next;
    },

    async exportData() {
      const data = await repo.exportAll();
      const blob = new Blob([JSON.stringify(data, null, data.media ? 0 : 2)], { type: 'application/json' });
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      download(blob, `practice-chat-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`);
      return { people: data.people.length, conversations: data.conversations.length, messages: data.messages.length };
    },
    async importData(file) {
      if (file.size > MAX_BACKUP_BYTES) throw Object.assign(new Error('Too large'), { code: 'IMPORT_TOO_BIG' });
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw Object.assign(new Error('Not JSON'), { code: 'INVALID_IMPORT' }); }
      const counts = await repo.importAll(data);
      dropUndo();
      forgetMedia();
      stopVoice();
      await repo.ensureMe();
      const [people, conversations] = await Promise.all([repo.listPeople(), repo.listConversations()]);
      openSeq++;
      clearDrafts();
      // Apply everything in one update so no render sees new people with old chats.
      set((s) => {
        s.people = new Map(people.map((p) => [p.id, p]));
        s.conversations = conversations;
        s.archived = false; s.activeId = null; s.messages = []; s.view = 'list'; s.senderId = ME; s.senderLocked = false; s.drafts = allDrafts(); s.jump = null; s.replyTo = null; s.threadId = null; s.info = null;
      });
      clearPlaces(); // after the open chat has closed, which notes its place
      actions.setSettings({ lastConversationId: null });
      return counts;
    },
    async wipeAll() {
      await repo.wipe();
      await actions.openConversation(null);
      clearSettings();
      clearDrafts();
      clearPlaces();
      location.reload();
    },

    setFilter(filter) { set((s) => { s.filter = filter; }); },
    setQuery(query) {
      set((s) => {
        s.query = query;
        if (!query.trim()) s.jump = null; // also clears the highlight in the open chat
      });
      queueSearch();
    },
  };

  // Every send, edit, delete or import replaces the conversation list, so an open search stays current.
  let lastConvs = get().conversations;
  store.subscribe((s) => {
    if (s.conversations === lastConvs) return;
    lastConvs = s.conversations;
    if (s.query.trim()) queueSearch();
  });
  return actions;
}

function storageUnavailable(e) {
  console.error(e);
  overlay({
    iconName: 'x',
    title: 'Storage is unavailable',
    text: "Practice Chat keeps your chats in this browser's storage (IndexedDB), and it's turned off or blocked here. Try a normal (non-private) window, or allow site data for this page.",
  });
}

async function boot() {
  trackViewport();
  const settings = loadSettings();
  applySettings(settings);

  addEventListener('practice-chat:stale', () => overlay({
    title: 'Please reload',
    text: 'Your data was changed in another tab. Reload to see the latest version.',
    button: 'Reload',
    onClick: () => location.reload(),
  }));
  addEventListener('practice-chat:blocked', () => overlay({
    iconName: 'lock',
    title: 'Close other tabs',
    text: 'Practice Chat is updating its storage, but another tab still has it open. Close other Practice Chat tabs and this one will continue.',
  }));

  // One tab at a time, decided before anything is written.
  const lockedOut = (take) => overlay({
    iconName: 'lock',
    title: 'Open in another tab',
    text: 'Practice Chat is already open in another tab. Use it there, or switch to this tab instead.',
    button: 'Use here',
    onClick: async () => { await take(); location.reload(); },
  });
  const tab = await acquireTab((take) => lockedOut(take));
  if (!tab.ok) { lockedOut(tab.take); return; }

  try {
    const db = await openDB();
    document.getElementById('overlay').hidden = true;
    document.getElementById('app').inert = false;
    const repo = createRepo(db);
    await repo.ensureMe();
    initMedia(repo);
    navigator.storage?.persist?.().catch(() => {});

    const store = createStore({
      people: new Map(), conversations: [], activeId: null, messages: [], senderId: ME, senderLocked: false, drafts: allDrafts(),
      filter: 'all', archived: false, query: '', found: null, jump: null, replyTo: null, threadId: null, info: null, view: 'list', settings,
    });
    const actions = createActions(repo, store);
    const app = { repo, store, actions };
    window.__practiceChat = app; // handy for debugging in devtools

    await actions.refreshPeople();
    await actions.refreshConversations();

    const appEl = document.getElementById('app');
    store.subscribe((s) => { appEl.dataset.view = s.view; });
    initRail(app);
    initSidebar(app);
    initInfo(app); // before the chat, so a message can take the focus as this closes
    initChat(app);
    trackChatView(store, actions);
    initThread(app); // after trackChatView, so Back closes the thread before the chat
    initSwitcher(app);
    let place = '';
    store.subscribe((s) => { if (place !== (place = `${s.view} ${!!s.threadId}`)) placeToasts(); });

    const last = settings.lastConversationId;
    if (last && matchMedia(WIDE).matches && store.getState().conversations.some((c) => c.id === last)) {
      await actions.openConversation(last);
    }
    workOffline();
  } catch (e) {
    storageUnavailable(e);
  }
}

boot();
