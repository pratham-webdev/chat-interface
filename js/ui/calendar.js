// "Jump to a date": a month at a time, with the days that have messages.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { openDialog } from './dialogs.js';
import { chatMessages } from './messages.js';
import { dayKey, keyOf, firstByDay, monthWeeks, firstWeekday } from '../util/days.js';

const name = (opts, d) => new Intl.DateTimeFormat(undefined, opts).format(d);

/** at: a time on the day to start from; the newest message's day otherwise. */
export function openCalendar({ store, actions }, at) {
  const s = store.getState();
  const messages = chatMessages(s.messages, s.settings.chatStyle).filter((m) => !m.gone);
  if (!messages.length) return Promise.resolve(null);
  const days = firstByDay(messages);
  const oldest = new Date(messages[0].createdAt);
  const newest = new Date(messages[messages.length - 1].createdAt);
  const lo = new Date(oldest.getFullYear(), oldest.getMonth(), 1);
  const hi = new Date(newest.getFullYear(), newest.getMonth() + 1, 0);
  const clamp = (d) => (d < lo ? new Date(lo) : d > hi ? new Date(hi) : d);
  const start = new Date(at ?? newest);
  let cur = clamp(new Date(start.getFullYear(), start.getMonth(), start.getDate())); // the day the arrow keys are on
  const today = dayKey(Date.now());
  const first = firstWeekday();
  let api;

  const title = h('h3', { class: 'cal-m', 'aria-live': 'polite' });
  const go = (n) => { cur = clamp(addMonths(cur, n)); paint(); };
  const older = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Earlier month', onclick: () => go(-1) }, icon('back', 18));
  const newer = h('button', { class: 'icon-btn cal-next', type: 'button', 'aria-label': 'Later month', onclick: () => go(1) }, icon('back', 18));
  const grid = h('div', { class: 'cal', role: 'grid', 'aria-label': 'Days with messages' });
  // 1 January 2024 was a Monday.
  const heads = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, first + i));

  function paint(focus = false) {
    const y = cur.getFullYear();
    const m = cur.getMonth();
    title.textContent = name({ month: 'long', year: 'numeric' }, cur);
    older.disabled = new Date(y, m, 1) <= lo;
    newer.disabled = new Date(y, m + 1, 0) >= hi;
    mount(grid,
      h('div', { class: 'cal-w', role: 'row' }, heads.map((d) => h('span', { class: 'cal-h', role: 'columnheader', 'aria-label': name({ weekday: 'long' }, d) }, name({ weekday: 'narrow' }, d)))),
      monthWeeks(y, m, first).map((week) => h('div', { class: 'cal-w', role: 'row' }, week.map((d) => {
        if (!d) return h('span', { role: 'gridcell' });
        const k = keyOf(y, m, d);
        const has = days.has(k);
        return h('span', { role: 'gridcell' }, h('button', {
          class: `cal-d${k === today ? ' today' : ''}`, type: 'button', dataset: { day: d }, tabindex: d === cur.getDate() ? '0' : '-1',
          'aria-disabled': has ? null : 'true', 'aria-current': k === today ? 'date' : null,
          'aria-label': `${name({ dateStyle: 'full' }, new Date(y, m, d))}${has ? '' : ', no messages'}`,
          onclick: has ? () => { api.close(); actions.showMessage(days.get(k), { top: true }); } : null,
        }, String(d)));
      }))));
    if (focus) focusDay();
  }
  const focusDay = () => grid.querySelector(`[data-day="${cur.getDate()}"]`)?.focus();

  grid.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (by) cur = clamp(new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + by));
    else if (e.key === 'PageUp' || e.key === 'PageDown') cur = clamp(addMonths(cur, e.key === 'PageUp' ? -1 : 1));
    else return;
    e.preventDefault();
    paint(true);
  });
  paint();
  return openDialog({
    title: 'Jump to a date',
    body: (a) => { api = a; return [h('div', { class: 'cal-top' }, older, title, newer), grid]; },
    onOpen: focusDay,
  });
}

/** The same day n months away, or that month's last day. */
function addMonths(d, n) {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
}
