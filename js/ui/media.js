// Files that belong to messages. Shows photos in messages, quotes and the viewer. Bytes are read from storage only when a photo comes near the screen.
import { h } from './dom.js';
import { icon } from './icons.js';

const KEEP = 80; // object URLs to hold on to
const urls = new Map(); // message id → Promise<url | null>, most recently used last
let repo;

export function initMedia(r) { repo = r; }
export const loadMedia = (id) => repo.getMedia(id);

/** An address for a message's photo, or null when its file is missing. */
export function mediaUrl(id) {
  const had = urls.get(id);
  const p = had ?? repo.getMedia(id).then((m) => (m ? URL.createObjectURL(new Blob([m.data], { type: m.type })) : null));
  urls.delete(id);
  urls.set(id, p);
  if (!had) {
    p.then((url) => { if (!url) urls.delete(id); }, () => urls.delete(id)); // look again next time
    while (urls.size > KEEP) drop(urls.keys().next().value);
  }
  return p;
}
function drop(id) {
  const p = urls.get(id);
  urls.delete(id);
  p?.then((url) => url && URL.revokeObjectURL(url), () => {}); // pictures already on screen stay there
}
/** After an import, the same ids may have other photos. */
export function forgetMedia() { for (const id of [...urls.keys()]) drop(id); }

const waiting = new WeakMap();
const nearby = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    nearby.unobserve(e.target);
    waiting.get(e.target)?.();
  }
}, { rootMargin: '800px' });

function lazyImage(m, alt) {
  const img = h('img', { alt, draggable: 'false', decoding: 'async' });
  waiting.set(img, async () => {
    let url = null;
    try { url = await mediaUrl(m.id); } catch (e) { console.error(e); }
    if (url) img.src = url;
    else img.replaceWith(h('span', { class: 'ph-gone' }, icon('photo', 22), 'Photo missing'));
  });
  nearby.observe(img);
  return img;
}

const MAX_W = 320;
const MAX_H = 380;

/** The photo in a message. Its size is known before it loads, so nothing jumps. */
export function photoEl(m, who) {
  // Very long or wide pictures are cropped here and shown whole in the viewer.
  const ratio = Math.min(2.4, Math.max(.6, m.media.width / m.media.height));
  const width = Math.round(Math.max(120, Math.min(MAX_W, MAX_H * ratio, m.media.width)));
  return h('button', {
    class: 'ph', type: 'button', tabindex: '-1', 'aria-label': `Photo from ${who}. Open`,
    dataset: { act: 'photo', media: `ph-${m.id}` }, style: { width: `${width}px`, aspectRatio: String(ratio) },
  }, lazyImage(m, ''));
}

/** Small square version for quotes. */
export const photoThumb = (m) => h('span', { class: 'ph-t', dataset: { media: `th-${m.id}` } }, lazyImage(m, ''));

/** Swap freshly made photos for the ones already showing in container, so a re-render never makes them blink. */
export function reuseMedia(container, nodes) {
  const old = new Map();
  for (const el of container.querySelectorAll('[data-media]')) old.get(el.dataset.media)?.push(el) ?? old.set(el.dataset.media, [el]);
  if (!old.size) return;
  for (const node of nodes) {
    for (const el of node.querySelectorAll('[data-media]')) {
      const kept = old.get(el.dataset.media)?.pop();
      if (!kept) continue;
      const img = el.querySelector('img');
      if (img) nearby.unobserve(img);
      kept.tabIndex = el.tabIndex;
      const label = el.getAttribute('aria-label');
      if (label) kept.setAttribute('aria-label', label);
      el.replaceWith(kept);
    }
  }
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };

/** Download a message's photo or recording as a file. */
export async function saveMedia(m) {
  const file = await repo.getMedia(m.id);
  if (!file) throw Object.assign(new Error('Missing'), { code: 'NO_MEDIA' });
  const d = new Date(m.createdAt);
  const pad = (n) => String(n).padStart(2, '0');
  const name = `${m.media.kind}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${EXT[file.type]}`;
  download(new Blob([file.data], { type: file.type }), name);
}

export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
