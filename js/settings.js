// Interface settings, kept in localStorage. Chat data lives in IndexedDB (see db.js).
const KEY = 'practice-chat:settings';

export const DEFAULTS = Object.freeze({
  theme: 'system',        // 'system' | 'light' | 'dark'
  chatStyle: 'chat',      // 'chat' | 'workspace'
  // On phones and tablets the Enter key should add a line; the Send button sends.
  enterToSend: !(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches),
  lastConversationId: null,
});

function sanitize(s) {
  return {
    theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : DEFAULTS.theme,
    chatStyle: s.chatStyle === 'workspace' ? 'workspace' : 'chat',
    enterToSend: typeof s.enterToSend === 'boolean' ? s.enterToSend : DEFAULTS.enterToSend,
    lastConversationId: typeof s.lastConversationId === 'string' ? s.lastConversationId : null,
  };
}

let current = null; // last known settings, survives localStorage write failures

export function loadSettings() {
  if (current) return { ...current };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    current = sanitize({ ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) });
  } catch {
    current = { ...DEFAULTS };
  }
  return { ...current };
}

export function saveSettings(patch) {
  const next = sanitize({ ...loadSettings(), ...patch });
  current = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: keep in memory */ }
  return next;
}

export function clearSettings() {
  current = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

const THEME_COLORS = { light: '#f0f2f5', dark: '#1c262d' };

export function applySettings(s) {
  const root = document.documentElement;
  if (s.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = s.theme;
  root.dataset.style = s.chatStyle;
  // The phone's status bar follows the theme you picked, not only the system's.
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((m, i) => { m.content = THEME_COLORS[s.theme] || THEME_COLORS[i ? 'dark' : 'light']; });
}
