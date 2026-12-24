// Text search helpers. Matching runs on the original string, so positions are always valid for it.

/** Case-insensitive matcher for a query. Any run of whitespace matches any other. Null when the query is blank. */
export function matcher(query, flags = 'iu') {
  const words = String(query ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return new RegExp(words.map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('\\s+'), flags);
}

/** The first match with a little text around it, on one line: { before, match, after }, or null. */
export function snippet(text, query, lead = 24) {
  const m = matcher(query)?.exec(text);
  if (!m) return null;
  let start = Math.max(0, m.index - lead);
  if (start > 0) {
    // Start at a word when there is one nearby; never in the middle of an emoji.
    const space = text.slice(start, m.index).search(/\s\S/);
    if (space >= 0) start += space + 1;
    else if (/[\uDC00-\uDFFF]/.test(text[start])) start++;
  }
  const flat = (s) => s.replace(/\s+/g, ' ');
  const end = m.index + m[0].length;
  return { before: (start > 0 ? '…' : '') + flat(text.slice(start, m.index)), match: flat(m[0]), after: flat(text.slice(end, end + 160)) };
}
