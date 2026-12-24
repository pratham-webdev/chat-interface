// "Install app": browsers that support it (Chrome and Edge, on Android and desktop) hand us a prompt to show later.
let prompt = null;
const listeners = new Set();
const changed = () => { for (const fn of listeners) fn(); };

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; changed(); });
addEventListener('appinstalled', () => { prompt = null; changed(); });

export const canInstall = () => !!prompt;
export async function install() {
  const p = prompt;
  prompt = null; // a prompt works once
  try { await p?.prompt(); } finally { changed(); }
}
export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
