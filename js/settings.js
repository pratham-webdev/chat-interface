// Interface settings, kept in localStorage. Chat data lives in IndexedDB (see db.js).
const KEY = 'practice-chat:settings';

export const TEXT_SIZES = ['small', 'default', 'large', 'largest'];

export const DEFAULTS = Object.freeze({
  theme: 'system',        // 'system' | 'light' | 'dark'
  chatStyle: 'chat',      // 'chat' | 'workspace'
  textSize: 'default',    // 'small' | 'default' | 'large' | 'largest', on top of the browser's own font size
  addButtons: 'row',      // 'row' | 'short': emoji and photos on phones in Chat style, a quick row or shortcuts until you type
  wallpaper: true,        // the line pattern behind messages in Chat style
  // On phones and tablets the Enter key should add a line; the Send button sends.
  enterToSend: !(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches),
  lastConversationId: null,
});

function sanitize(s) {
  return {
    theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : DEFAULTS.theme,
    chatStyle: s.chatStyle === 'workspace' ? 'workspace' : 'chat',
    textSize: TEXT_SIZES.includes(s.textSize) ? s.textSize : DEFAULTS.textSize,
    addButtons: s.addButtons === 'short' ? 'short' : 'row',
    wallpaper: typeof s.wallpaper === 'boolean' ? s.wallpaper : DEFAULTS.wallpaper,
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
  if (s.textSize === 'default') delete root.dataset.text;
  else root.dataset.text = s.textSize;
  root.dataset.add = s.addButtons;
  if (s.wallpaper) delete root.dataset.wall;
  else root.dataset.wall = 'plain';
  // The phone's status bar follows the theme you picked, not only the system's.
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((m, i) => { m.content = THEME_COLORS[s.theme] || THEME_COLORS[i ? 'dark' : 'light']; });
}
