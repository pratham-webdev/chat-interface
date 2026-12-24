// Turns message text into DOM nodes: links, simple formatting and lists. Only text nodes, never HTML.
import { h } from './dom.js';
import { parseBlocks, parseInline } from '../util/format.js';

const TAGS = { bold: 'strong', italic: 'em', strike: 's' };

const inline = (tokens) => tokens.map((t) => {
  if (typeof t === 'string') return t;
  if (t.type === 'code') return h('code', null, t.text);
  if (t.type === 'link') {
    // Opened only when you tap it; the site you visit isn't told where you came from.
    // Out of the Tab order until its message is the current one (see setTabStop in messages.js).
    return h('a', { href: t.href, target: '_blank', rel: 'noopener noreferrer', tabindex: '-1' }, t.text);
  }
  return h(TAGS[t.type], null, inline(t.children));
});

export function richText(text) {
  return parseBlocks(text).map((b) => {
    if (b.type === 'bullets') return h('ul', null, b.items.map((it) => h('li', null, inline(parseInline(it)))));
    if (b.type === 'numbers') return h('ol', null, b.items.map((it) => h('li', { value: it.n }, inline(parseInline(it.text)))));
    return inline(parseInline(b.text));
  });
}
