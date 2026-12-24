// Search inside the open chat: a bar under the header that steps through the matches, newest first.
import { h } from './dom.js';
import { icon } from './icons.js';
import { pushLayer } from './back.js';
import { matcher } from '../util/find.js';
import { plainText } from '../util/format.js';
import { focusMessage, highlightAll } from './messages.js';

/** Ids of the messages containing the query, in the order given. */
export function findMatches(messages, query) {
  const re = matcher(query);
  return re ? messages.filter((m) => re.test(plainText(m.text))).map((m) => m.id) : [];
}

export function createFindBar({ store, actions }, { onClose }) {
  const appEl = document.getElementById('app');
  const input = h('input', { type: 'search', placeholder: 'Search in this chat', 'aria-label': 'Search in this chat', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const count = h('span', { class: 'fb-n', role: 'status' });
  const btn = (label, ic, run, cls = '') => h('button', { class: `icon-btn ${cls}`, type: 'button', 'aria-label': label, title: label, onclick: run }, icon(ic, 20));
  const older = btn('Older match', 'down', () => step(-1), 'fb-up');
  const newer = btn('Newer match', 'down', () => step(1));
  const el = h('div', { class: 'findbar', role: 'search', hidden: true }, h('span', { class: 'fb-i', 'aria-hidden': 'true' }, icon('search', 18)), input, count, older, newer, btn('Close search', 'x', () => close()));
  let release = null; // while open
  let ids = [];
  let at = -1;
  let messages = null;
  let queued = 0;

  const show = () => { if (at >= 0) actions.showMessage(ids[at], { query: input.value, quiet: true }); };
  function step(by) {
    if (!ids.length) return;
    at = (at + by + ids.length) % ids.length;
    paint();
    show();
  }
  function paint() {
    const q = input.value.trim();
    count.textContent = !q ? '' : ids.length ? `${at + 1} of ${ids.length}` : 'No matches';
    older.disabled = newer.disabled = ids.length < 2;
  }
  function search() {
    ids = findMatches(store.getState().messages, input.value);
    at = ids.length - 1;
    paint();
    if (at >= 0) show();
    else actions.clearJump();
    mark();
  }
  /** Mark every match, once the panes have finished drawing. */
  function mark() {
    if (queued) return;
    queued = requestAnimationFrame(() => { queued = 0; if (release) highlightAll(ids, input.value); });
  }
  function open() {
    if (!release) {
      release = pushLayer(() => close());
      el.hidden = false;
      appEl.dataset.finding = '';
      appEl.style.setProperty('--find-h', `${el.offsetHeight}px`);
      messages = store.getState().messages;
      paint();
    }
    input.focus();
    input.select();
  }
  function close({ silent = false } = {}) {
    if (!release) return;
    release();
    release = null;
    el.hidden = true;
    delete appEl.dataset.finding;
    highlightAll([], '');
    const id = ids[at];
    input.value = '';
    ids = [];
    at = -1;
    if (silent) return; // the chat itself is going
    actions.clearJump();
    const node = id && [...document.querySelectorAll(`.msgs .msg[data-id="${CSS.escape(id)}"]`)].findLast((n) => n.checkVisibility?.({ visibilityProperty: true }) ?? true);
    if (node) focusMessage(node.closest('.msgs-inner'), node);
    else onClose();
  }
  /** After any change: keep the matches right as messages come and go. */
  function update(s) {
    if (!release) return;
    if (s.messages !== messages) {
      messages = s.messages;
      const id = ids[at];
      const was = at;
      ids = findMatches(messages, input.value);
      at = ids.includes(id) ? ids.indexOf(id) : Math.min(was, ids.length - 1);
      if (at < 0 && ids.length) at = ids.length - 1;
      paint();
    }
    mark();
  }
  input.addEventListener('input', search);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.target === input && !e.isComposing && (e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      step(e.key === 'ArrowDown' || (e.key === 'Enter' && e.shiftKey) ? 1 : -1);
    }
  });
  return { el, open, close, update };
}
