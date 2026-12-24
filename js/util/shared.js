// What a chat holds besides plain text, newest first.
import { parseInline } from './format.js';

function linksIn(tokens, out = []) {
  for (const t of tokens) {
    if (t.type === 'link' && /^https?:/i.test(t.href)) out.push(t);
    else if (Array.isArray(t.children)) linksIn(t.children, out);
  }
  return out;
}

/** messages: oldest first. Returns { photos: messages, voices: messages, links: [{ href, text, message }] }. A link sent twice counts once. */
export function sharedIn(messages) {
  const photos = [];
  const voices = [];
  const links = new Map();
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.media?.kind === 'photo') photos.push(m);
    if (m.media?.kind === 'voice') voices.push(m);
    if (m.text) for (const l of linksIn(parseInline(m.text))) if (!links.has(l.href)) links.set(l.href, { href: l.href, text: l.text, message: m });
  }
  return { photos, voices, links: [...links.values()] };
}
