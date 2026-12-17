// Interface settings, kept in localStorage. Chat data lives in IndexedDB (see db.js).
const KEY = 'practice-chat:settings';

export const DEFAULTS = Object.freeze({
  theme: 'system',        // 'system' | 'light' | 'dark'
  chatStyle: 'chat',      // 'chat' | 'workspace'
  enterToSend: true,
  lastConversationId: null,
});

function sanitize(s) {
  return {
    theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : DEFAULTS.theme,
    chatStyle: s.chatStyle === 'workspace' ? 'workspace' : 'chat',
    enterToSend: s.enterToSend !== false,
    lastConversationId: typeof s.lastConversationId === 'string' ? s.lastConversationId : null,
  };
}

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return sanitize({ ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) });
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch) {
  const next = sanitize({ ...loadSettings(), ...patch });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: keep in memory */ }
  return next;
}

export function clearSettings() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

export function applySettings(s) {
  const root = document.documentElement;
  if (s.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = s.theme;
  root.dataset.style = s.chatStyle;
}
