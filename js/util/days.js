// Calendar days in the reader's own time zone.
const pad = (n) => String(n).padStart(2, '0');
export const keyOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const dayKey = (ts) => { const d = new Date(ts); return keyOf(d.getFullYear(), d.getMonth(), d.getDate()); };

/** Map of day → the id of its first message. Expects messages oldest first. */
export function firstByDay(messages) {
  const days = new Map();
  for (const m of messages) {
    const k = dayKey(m.createdAt);
    if (!days.has(k)) days.set(k, m.id);
  }
  return days;
}

/** 1 = Monday … 7 = Sunday. Monday where the browser can't say. */
export function firstWeekday(locale = navigator.language) {
  try {
    const l = new Intl.Locale(locale);
    return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay || 1;
  } catch { return 1; }
}

/** The days of a month in weeks of seven, with null before the first and after the last. month: 0–11. */
export function monthWeeks(year, month, first = firstWeekday()) {
  const lead = (new Date(year, month, 1).getDay() - first + 7) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
