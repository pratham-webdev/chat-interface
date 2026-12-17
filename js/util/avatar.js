// Avatar helpers: initials and the fixed colour palette (see css/theme.css [data-c]).
export const PALETTE = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];

export function defaultColor(id) {
  if (id === 'me') return 'c5';
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function initials(name) {
  const words = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1 && [...words[0]].length <= 2) return words[0].toUpperCase(); // "Me" → "ME"
  const first = (w) => [...w.replace(/^[^\p{L}\p{N}]+/u, '')][0] || [...w][0] || '';
  const a = first(words[0]);
  const b = words.length > 1 ? first(words[words.length - 1]) : '';
  return (a + b).toUpperCase();
}
