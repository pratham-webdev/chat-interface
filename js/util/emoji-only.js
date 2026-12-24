// Messages made only of one to three emoji are shown large.
const PART = String.raw`\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?`;
const ONE = String.raw`(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|${PART}(?:\u200D${PART})*[\u{E0020}-\u{E007F}]*)`;
const ALL = new RegExp(String.raw`^${ONE}(?:\s*${ONE}){0,2}$`, 'u');
const COUNT = new RegExp(ONE, 'gu');

/** How many emoji (1 to 3) the text is made of, or 0 if it has anything else. */
export function emojiCount(text) {
  const t = text.trim();
  if (t.length > 60 || /^[©®™]/.test(t) || !ALL.test(t)) return 0;
  return t.match(COUNT).length;
}
