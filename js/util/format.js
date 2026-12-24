// Simple message formatting: *bold*, _italic_, ~strikethrough~, `code`, links and lists.
// Parsing only: the stored text is never changed, and rendering (ui/richtext.js) uses text nodes, never HTML.

// Markers count only at the edge of a word, so 2 * 3 * 4 and snake_case_names stay as typed.
// Runs exclude their own marker, which keeps matching linear on long text.
const pair = (name, mark, ch) => `(?<![\\p{L}\\p{N}${ch}])${mark}(?=\\S)(?<${name}>[^\\n${ch}]+)(?<=\\S)${mark}(?![\\p{L}\\p{N}${ch}])`;
const INLINE = new RegExp([
  '(?<!`)`(?<code>[^`\\n]+)`(?!`)',
  '(?<![\\p{L}\\p{N}])(?<url>(?:https?:\\/\\/|www\\.)[^\\s<>"“”]+)',
  '(?<![\\p{L}\\p{N}.+_-])(?<mail>[a-z0-9][a-z0-9.+_-]*@[a-z0-9-]+(?:\\.[a-z0-9-]+)+)',
  pair('strong', '\\*\\*', '*'),
  pair('bold', '\\*', '*'),
  pair('italic', '_', '_'),
  pair('strike', '~', '~'),
].join('|'), 'giu');

/** Punctuation after a link belongs to the sentence; a closing bracket stays only if the link opened it. */
function trimUrl(url) {
  for (;;) {
    const last = url[url.length - 1];
    if (/[.,!?;:'"’*_~\]}…]/.test(last ?? '')) url = url.slice(0, -1);
    else if (last === ')' && url.split(')').length > url.split('(').length) url = url.slice(0, -1);
    else return url;
  }
}
function safeHref(url) {
  try {
    const u = new URL(/^www\./i.test(url) ? `https://${url}` : url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname ? u.href : null;
  } catch { return null; }
}

/** Text → [string | { type: 'bold'|'italic'|'strike', children } | { type: 'code', text } | { type: 'link', text, href }] */
export function parseInline(text) {
  const out = [];
  const push = (s) => {
    if (!s) return;
    if (typeof out[out.length - 1] === 'string') out[out.length - 1] += s;
    else out.push(s);
  };
  let at = 0;
  const re = new RegExp(INLINE); // own lastIndex, because this recurses
  for (let m = re.exec(text); m; m = re.exec(text)) {
    push(text.slice(at, m.index));
    const g = m.groups;
    let end = m.index + m[0].length;
    if (g.code) out.push({ type: 'code', text: g.code });
    else if (g.mail) out.push({ type: 'link', text: g.mail, href: `mailto:${g.mail}` });
    else if (g.url) {
      const url = trimUrl(g.url);
      const href = safeHref(url);
      end = m.index + (href ? url.length : m[0].length);
      if (href) out.push({ type: 'link', text: url, href });
      else push(m[0]);
    } else {
      const type = g.italic ? 'italic' : g.strike ? 'strike' : 'bold';
      out.push({ type, children: parseInline(g.strong || g.bold || g.italic || g.strike) });
    }
    at = end;
    re.lastIndex = end;
  }
  push(text.slice(at));
  return out;
}

const BULLET = /^ {0,3}[-*•] +(\S.*)$/;
const NUMBER = /^ {0,3}(\d{1,3})[.)] +(\S.*)$/;

/** Text → blocks: { type: 'text', text } | { type: 'bullets', items: [text] } | { type: 'numbers', items: [{ n, text }] } */
export function parseBlocks(text) {
  const blocks = [];
  for (const line of String(text).split('\n')) {
    const b = BULLET.exec(line);
    const n = b ? null : NUMBER.exec(line);
    const type = b ? 'bullets' : n ? 'numbers' : 'text';
    let last = blocks[blocks.length - 1];
    if (last?.type !== type) blocks.push(last = type === 'text' ? { type, lines: [] } : { type, items: [] });
    if (type === 'text') last.lines.push(line);
    else last.items.push(b ? b[1] : { n: Number(n[1]), text: n[2] });
  }
  return blocks
    .map((b, i) => {
      if (b.type !== 'text') return b;
      // Lists bring their own spacing, so blank lines next to one are dropped.
      let s = b.lines.join('\n');
      if (i > 0) s = s.replace(/^(?:[^\S\n]*\n)+|^\s*$/, '');
      if (i < blocks.length - 1) s = s.trimEnd();
      return { type: 'text', text: s };
    })
    .filter((b) => b.type !== 'text' || b.text);
}

const flat = (tokens) => tokens.map((t) => (typeof t === 'string' ? t : t.text ?? flat(t.children))).join('');

/** The text without its formatting marks, for previews and search. */
export const plainText = (text) => flat(parseInline(String(text)));
