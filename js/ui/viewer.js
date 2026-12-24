// A photo on the whole screen. Arrow keys, the side buttons or a sideways swipe move through the chat's photos.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { pushLayer } from './back.js';
import { mediaUrl, saveMedia } from './media.js';
import { toastError } from './toast.js';
import { fullTime } from '../util/time.js';
import { plainText } from '../util/format.js';

const SWIPE = 50;

/** photos: messages with a photo, oldest first. nameOf(message) → who sent it. onClose(id of the photo last shown). */
export function openViewer({ photos, id, nameOf, onClose }) {
  let i = photos.findIndex((m) => m.id === id);
  if (i < 0) return;
  const who = h('div', { class: 'vw-who' });
  const stage = h('div', { class: 'vw-stage' });
  const caption = h('p', { class: 'vw-cap' });
  const btn = (cls, ic, label, onclick) => h('button', { class: `vw-btn ${cls}`, type: 'button', 'aria-label': label, title: label, onclick }, icon(ic, 24));
  const prev = btn('vw-prev', 'back', 'Previous photo', () => go(-1));
  const next = btn('vw-next', 'next', 'Next photo', () => go(1));
  const dlg = h('dialog', { class: 'viewer', 'aria-label': 'Photo' },
    h('header', { class: 'vw-head' }, who,
      btn('', 'download', 'Save photo', () => saveMedia(photos[i]).catch(toastError)),
      btn('', 'x', 'Close', () => close())),
    stage, prev, next, caption);
  let release = () => {};
  let open = true;

  function close() {
    if (!open) return;
    open = false;
    release();
    dlg.close();
    dlg.remove();
    onClose?.(photos[i].id);
  }
  function go(step) {
    if (!photos[i + step]) return;
    i += step;
    show();
  }
  async function show() {
    const m = photos[i];
    const name = nameOf(m);
    mount(who, h('b', null, name), h('span', null, fullTime(m.createdAt)));
    caption.textContent = plainText(m.text);
    caption.hidden = !m.text;
    prev.disabled = i === 0;
    next.disabled = i === photos.length - 1;
    let url = null;
    try { url = await mediaUrl(m.id); } catch (e) { console.error(e); }
    if (photos[i] !== m) return; // moved on meanwhile
    mount(stage, url ? h('img', { src: url, alt: `Photo from ${name}`, draggable: 'false' }) : h('p', null, 'This photo is missing.'));
  }

  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('close', () => close()); // the browser may close it without asking
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); go(e.key === 'ArrowLeft' ? -1 : 1); }
  });
  stage.addEventListener('click', (e) => { if (e.target === stage) close(); });
  // One finger sideways, unless the page is pinched in.
  let from = null;
  stage.addEventListener('touchstart', (e) => { from = e.touches.length === 1 && (visualViewport?.scale ?? 1) < 1.05 ? e.touches[0] : null; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    const to = e.changedTouches[0];
    if (from && Math.abs(to.clientX - from.clientX) > SWIPE && Math.abs(to.clientX - from.clientX) > 1.5 * Math.abs(to.clientY - from.clientY)) go(to.clientX < from.clientX ? 1 : -1);
    from = null;
  });

  document.body.append(dlg);
  dlg.showModal();
  dlg.querySelector('[aria-label="Close"]').focus();
  release = pushLayer(close);
  show();
}
