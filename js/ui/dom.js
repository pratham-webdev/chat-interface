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

export function mount(el, ...nodes) {
  el.replaceChildren();
  append(el, nodes);
  return el;
}

/** Avatar for a person, or for a conversation display ({ name, color, group }). */
export function avatarEl(entity, size = 'm', extra = '') {
  const cls = ['av', `av-${size}`, entity.group ? 'group' : '', entity.deletedAt || entity.deleted ? 'deleted' : '', extra].filter(Boolean).join(' ');
  return h('span', { class: cls, dataset: { c: entity.color || 'c5' }, 'aria-hidden': 'true' }, entity.initials || initials(entity.name));
}
