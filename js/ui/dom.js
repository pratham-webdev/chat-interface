// Tiny DOM helpers. User text only ever goes in as text nodes, never as HTML.
import { initials } from '../util/avatar.js';

const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'indeterminate', 'tabIndex']);

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === true) continue;
    el.append(c instanceof Node ? c : String(c));
  }
}

/** h('button', { class: 'x', onclick: fn, dataset: { id } }, 'Label', childNode) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

/**
 * Replace el's children. If focus was on an element with data-fk inside el,
 * focus moves to the new element with the same key, so re-renders never drop keyboard focus.
 */
export function mount(el, ...nodes) {
  const active = document.activeElement;
  const key = active && el.contains(active) ? active.closest('[data-fk]')?.dataset.fk : null;
  el.replaceChildren();
  append(el, nodes);
  if (key) refocus(key, el);
  return el;
}

export function refocus(key, root = document) {
  const target = root.querySelector(`[data-fk="${CSS.escape(key)}"]`);
  target?.focus({ preventScroll: true });
  return !!target;
}

/** Avatar for a person, or for a conversation display ({ name, color, group }). */
export function avatarEl(entity, size = 'm', extra = '') {
  const cls = ['av', `av-${size}`, entity.group ? 'group' : '', entity.deletedAt || entity.deleted ? 'deleted' : '', extra].filter(Boolean).join(' ');
  return h('span', { class: cls, dataset: { c: entity.color || 'c5' }, 'aria-hidden': 'true' }, entity.initials || initials(entity.name));
}
