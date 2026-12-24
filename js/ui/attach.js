// Photos waiting to be sent, shown above the message box. Picked, pasted, or dropped on the chat.
import { h, mount } from './dom.js';
import { icon } from './icons.js';
import { openPopover } from './popover.js';
import { toastError } from './toast.js';
import { preparePhoto } from '../util/photo.js';

const MAX_AT_ONCE = 10;
const touch = matchMedia('(hover: none)');
const boxes = new Map(); // draft id → { items, changed }, so photos are still there after a look at another chat
const isImage = (f) => f.type.startsWith('image/');

/** Photos inside a paste or drop, ignoring anything else. */
export const imagesIn = (data) => [...(data?.files ?? [])].filter(isImage);

/** onChange runs whenever the photos change. */
export function createTray(draftId, onChange) {
  const box = boxes.get(draftId) ?? { items: [] }; // items: { photo?, url? }  no photo yet: still being prepared
  boxes.set(draftId, box);
  const el = h('div', { class: 'tray', role: 'group', 'aria-label': 'Photos to send' });
  const pick = (extra) => h('input', { type: 'file', accept: 'image/*', hidden: true, ...extra, onchange: (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    add(files);
  } });
  const library = pick({ multiple: true });
  const camera = pick({ capture: 'environment' });
  const button = h('button', { class: 'att-btn', type: 'button', 'aria-label': 'Add photos', title: 'Add photos (or paste, or drop them here)', onclick: () => {
    if (!touch.matches) { library.click(); return; }
    openPopover(button, [
      { label: 'Choose photos', icon: 'photo', onSelect: () => library.click() },
      { label: 'Take a photo', icon: 'camera', onSelect: () => camera.click() },
    ], { title: 'Add photos' });
  } }, icon('photo', 22));

  /** Tells whichever message box is showing these now, which may be a newer one than ours. */
  function set(items, focus) {
    box.items = items;
    box.changed(focus);
  }
  function paint() {
    el.hidden = !box.items.length;
    mount(el, box.items.map((it, i) => h('div', { class: 'tray-i' },
      it.url ? h('img', { src: it.url, alt: `Photo ${i + 1}` }) : h('span', { class: 'tray-w', role: 'img', 'aria-label': 'Getting the photo ready' }),
      h('button', { class: 'tray-x', type: 'button', 'aria-label': `Remove photo ${i + 1}`, title: 'Remove', onclick: () => { free(it); set(box.items.filter((x) => x !== it), true); } }, icon('x', 14)))));
  }
  const free = (it) => { if (it.url) URL.revokeObjectURL(it.url); };

  async function add(files) {
    const room = MAX_AT_ONCE - box.items.length;
    if (files.length > room) toastError({ code: 'TOO_MANY_PHOTOS' });
    const mine = files.slice(0, Math.max(0, room)).map((file) => ({ file }));
    if (!mine.length) return;
    set([...box.items, ...mine], true);
    // One at a time: phone photos are big once opened.
    for (const it of mine) {
      if (!box.items.includes(it)) continue;
      try {
        const photo = await preparePhoto(it.file);
        if (!box.items.includes(it)) continue;
        it.photo = photo;
        it.url = URL.createObjectURL(new Blob([photo.data], { type: photo.type }));
        delete it.file;
        set(box.items);
      } catch (e) {
        toastError(e);
        set(box.items.filter((x) => x !== it));
      }
    }
  }
  box.changed = (focus) => { paint(); onChange(focus); };
  paint();

  return {
    el, button, inputs: [library, camera], add,
    choose: () => library.click(),
    snap: () => camera.click(),
    get count() { return box.items.length; },
    get busy() { return box.items.some((it) => !it.photo); },
    /** The photos to send now, and done() to call once they're sent. */
    take() {
      const mine = [...box.items];
      return { photos: mine.map((it) => it.photo), done: () => { mine.forEach(free); set(box.items.filter((it) => !mine.includes(it))); } };
    },
  };
}

/** Let photos be dropped anywhere on root. target() → the composer that takes them, or null. */
export function acceptDrops(root, target) {
  const has = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  let depth = 0;
  const over = (on) => { if (!on) depth = 0; root.classList.toggle('dropping', on); };
  root.addEventListener('dragenter', (e) => { if (has(e)) { depth++; over(!!target()?.canAttach); } });
  root.addEventListener('dragleave', (e) => { if (has(e) && --depth <= 0) over(false); });
  root.addEventListener('drop', (e) => {
    over(false);
    if (!has(e) || !target()?.canAttach) return;
    const files = imagesIn(e.dataTransfer);
    if (files.length) target().addPhotos(files);
    else toastError({ code: 'BAD_PHOTO' });
  });
}
// A file that misses must not replace the app with itself.
for (const type of ['dragover', 'drop']) addEventListener(type, (e) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) e.preventDefault(); });
