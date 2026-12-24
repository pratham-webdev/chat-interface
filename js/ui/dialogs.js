// Modal dialogs built on <dialog>. Resolve with a value, or null when dismissed.
import { h, mount, refocus } from './dom.js';
import { icon } from './icons.js';
import { errText } from './toast.js';
import { pushLayer } from './back.js';
import { PALETTE } from '../util/avatar.js';

let seq = 0;

/**
 * openDialog({ title, body: Node | (api) => Node, actions: [{ label, kind?, value?, run?(api) }], wide? })
 * run() may return false to keep the dialog open; throwing shows the error inside the dialog.
 */
export function openDialog({ title, body, actions = [], wide = false, onOpen }) {
  return new Promise((resolve) => {
    const id = `dlg-${++seq}`;
    const opener = document.activeElement;
    const openerKey = opener?.closest?.('[data-fk]')?.dataset.fk;
    const errEl = h('div', { class: 'dlg-err', role: 'alert' });
    let dlg;
    let done = false;
    let release = () => {};
    const buttons = [];
    const api = {
      close(value = null) {
        if (done) return;
        done = true;
        release();
        dlg.close();
        dlg.remove();
        // Put focus back where it was, or on the re-rendered element that replaced it.
        if (!document.querySelector('dialog[open]')) {
          if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
          else if (openerKey) refocus(openerKey);
        }
        resolve(value);
      },
      setError(msg) { mount(errEl, msg ? h('p', { class: 'f-error' }, msg) : null); },
      setDisabled(i, disabled) { if (buttons[i]) buttons[i].disabled = disabled; },
      get el() { return dlg; },
      submit() { buttons.find((b) => b.classList.contains('primary') && !b.disabled)?.click(); },
    };
    const content = typeof body === 'function' ? body(api) : body;
    actions.forEach((a, i) => {
      const b = h('button', {
        class: `btn ${a.kind || ''}`, type: 'button', disabled: !!a.disabled,
        onclick: async () => {
          if (!a.run) { api.close(a.value ?? null); return; }
          api.setError('');
          b.disabled = true;
          try {
            const v = await a.run(api);
            if (v === false) return;
            api.close(v === undefined ? (a.value ?? true) : v);
          } catch (e) {
            if (!e?.code) console.error(e);
            api.setError(errText(e));
          } finally {
            if (!done) b.disabled = !!a.disabledWhen?.();
          }
        },
      }, a.label);
      buttons[i] = b;
    });
    dlg = h('dialog', { class: `dlg${wide ? ' wide' : ''}`, 'aria-labelledby': id },
      h('div', { class: 'dlg-h' },
        h('h2', { id }, title),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => api.close(null) }, icon('x', 18))),
      h('div', { class: 'dlg-b' }, content),
      errEl,
      buttons.length ? h('div', { class: 'dlg-f' }, buttons) : null);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); api.close(null); });
    dlg.addEventListener('mousedown', (e) => { if (e.target === dlg) dlg.dataset.down = '1'; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg && dlg.dataset.down) api.close(null); delete dlg.dataset.down; });
    document.body.append(dlg);
    dlg.showModal();
    release = pushLayer(() => api.close(null));
    // Focus the first field, else the primary button.
    (dlg.querySelector('.dlg-b [autofocus], .dlg-b input:not([type=hidden]):not([type=file]), .dlg-b textarea') || dlg.querySelector('.btn.primary'))?.focus();
    onOpen?.(api);
  });
}

export async function confirmDialog({ title, message, confirm = 'OK', cancel = 'Cancel', danger = false }) {
  const v = await openDialog({
    title,
    body: h('p', { class: 'dlg-msg' }, message),
    actions: [
      { label: cancel, value: false },
      { label: confirm, kind: danger ? 'danger solid' : 'primary', value: true },
    ],
  });
  return v === true;
}

/** Colour swatch picker. onChange(color) fires on pick. */
export function swatches(value, onChange, label = 'Colour') {
  const wrap = h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': label });
  const set = (c) => {
    for (const b of wrap.children) {
      b.setAttribute('aria-pressed', String(b.dataset.c === c));
      b.setAttribute('aria-checked', String(b.dataset.c === c));
    }
  };
  for (const c of PALETTE) {
    wrap.append(h('button', {
      class: 'swatch', type: 'button', role: 'radio', dataset: { c }, 'aria-label': `Colour ${PALETTE.indexOf(c) + 1}`,
      onclick: () => { set(c); onChange(c); },
    }));
  }
  set(value);
  return wrap;
}

export function field(label, control, help) {
  const id = control.id || `f-${++seq}`;
  control.id = id;
  return h('div', { class: 'f' }, h('label', { for: id }, label), control, help ? h('span', { class: 'f-help' }, help) : null);
}
