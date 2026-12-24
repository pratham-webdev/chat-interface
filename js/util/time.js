// Locale-aware time labels.
const DAY = 86_400_000;
const fmtCache = new Map();
const fmt = (opts) => {
  const key = JSON.stringify(opts);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat(undefined, opts));
  return fmtCache.get(key);
};
const startOfDay = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Whole calendar days between ts and today (0 = today). Rounding absorbs DST shifts. */
export const daysAgo = (ts, now = Date.now()) => Math.round((startOfDay(now) - startOfDay(ts)) / DAY);
export const sameDay = (a, b) => startOfDay(a) === startOfDay(b);
const valid = (ts) => Number.isFinite(ts) && !Number.isNaN(new Date(ts).getTime());
const sameYear = (ts) => new Date(ts).getFullYear() === new Date().getFullYear();

export function clock(ts) {
  if (!valid(ts)) return '';
  return fmt({ hour: 'numeric', minute: '2-digit' }).format(ts);
}

/** Sidebar timestamps: 10:42 · Yesterday · Tue · Dec 9 · Dec 9, 2025 */
/** 75000 → "1:15" */
export function duration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function shortTime(ts) {
  if (!valid(ts)) return '';
  const d = daysAgo(ts);
  if (d <= 0) return clock(ts);
  if (d === 1) return 'Yesterday';
  if (d < 7) return fmt({ weekday: 'short' }).format(ts);
  return fmt(sameYear(ts) ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }).format(ts);
}

/** Day separators: Today · Yesterday · Monday, December 15 */
export function dayLabel(ts) {
  if (!valid(ts)) return '';
  const d = daysAgo(ts);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  return fmt(sameYear(ts) ? { weekday: 'long', month: 'long', day: 'numeric' } : { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(ts);
}

export function fullTime(ts) {
  if (!valid(ts)) return '';
  return fmt({ dateStyle: 'full', timeStyle: 'short' }).format(ts);
}
