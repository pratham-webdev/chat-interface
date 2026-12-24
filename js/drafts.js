// Unsent text, one draft per chat. Kept in localStorage so a half-written message survives
// switching chats, reloading and closing the app.
const KEY = 'practice-chat:drafts';

let cache = null;

function load() {
  if (cache) return cache;
  cache = new Map();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [id, text] of Object.entries(raw)) if (typeof text === 'string' && text.trim()) cache.set(id, text);
    }
  } catch { /* unreadable: start with none */ }
  return cache;
}
function persist() {
  try {
    if (cache.size) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(cache)));
    else localStorage.removeItem(KEY);
  } catch { /* storage full or blocked: drafts still work until the page closes */ }
}

/** A thread's draft is kept apart from its chat's. */
export const threadDraftId = (convId, threadId) => `${convId}/${threadId}`;

export const getDraft = (id) => load().get(id) || '';

/** A copy, safe to put in app state. */
export const allDrafts = () => new Map(load());

export function setDraft(id, text) {
  const drafts = load();
  if ((drafts.get(id) || '') === text) return;
  if (text.trim()) drafts.set(id, text);
  else if (!drafts.delete(id)) return;
  persist();
}

/** Forget a deleted chat's drafts, including its threads'. */
export function dropDrafts(convId) {
  for (const id of [...load().keys()]) if (id === convId || id.startsWith(`${convId}/`)) cache.delete(id);
  persist();
}

export function clearDrafts() {
  cache = new Map();
  persist();
}
