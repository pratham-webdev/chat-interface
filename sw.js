// Lets the app open without a connection. It keeps a copy of the app's own files, never of your chats.
//
// Online you always get the newest version. Without an answer in 3 seconds, the whole visit uses the saved copy.
// A copy is only used once it's complete, so old and new files never mix.
// To withdraw all this, see docs/remove-offline.js.
const PREFIX = 'practice-chat-files'; // other projects share this address, so only ever touch our own caches
const META = `${PREFIX}-meta`;
const CURRENT = new URL('./__current', self.registration.scope).href; // in META: the name of the cache to use
const HOME = self.registration.scope;
const OPEN_WAIT = 3000;
const FILE_WAIT = 8000;
const EXTRAS = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];

const visits = new Map(); // client id → 'network' | 'saved'. Lost when the browser stops this worker, which is fine.
let brokeAt = 0; // when a visit last lost its connection halfway

addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil(clients.claim()));

addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  url.hash = '';
  if (request.method !== 'GET' || !url.href.startsWith(HOME)) return;
  if (request.mode === 'navigate') {
    if (url.pathname === new URL(HOME).pathname || url.href.split('?')[0] === `${HOME}index.html`) e.respondWith(open(e));
    return;
  }
  e.respondWith(file(e, url.href));
});

addEventListener('message', (e) => {
  if (e.data?.type === 'ready' && e.source) e.waitUntil(save(e.source.id, e.data.files).catch(() => {})); // try again next visit
});

const savedCache = async () => {
  const name = await (await (await caches.open(META)).match(CURRENT))?.text();
  return name && await caches.has(name) ? caches.open(name) : null;
};
const stageName = (client) => `${PREFIX}-${client}`;

/** The newest version of a file. Throws when there's no good answer in time. */
async function fresh(url, wait) {
  const stop = new AbortController();
  const timer = wait ? setTimeout(() => stop.abort(), wait) : 0;
  try {
    const res = await fetch(url, { cache: 'no-cache', signal: stop.signal });
    // Read all of it, so a connection that dies halfway counts as no answer.
    const body = await res.blob();
    // GitHub Pages lets browsers reuse files for 10 minutes without asking. Asked every time, a visit is never part old.
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'no-cache');
    const answer = new Response(body, { status: res.status, statusText: res.statusText, headers });
    if (!res.ok || res.redirected) throw Object.assign(new Error(`${res.status}`), { res: answer });
    return answer;
  } finally { clearTimeout(timer); }
}

/** The page itself decides where the rest of the visit's files come from. */
async function open(e) {
  const saved = await savedCache();
  const page = await saved?.match(HOME);
  const id = e.resultingClientId;
  if (!page || Date.now() - brokeAt > 10_000) {
    try {
      const res = await fresh(HOME, page ? OPEN_WAIT : 0);
      visits.set(id, 'network');
      if (id) e.waitUntil(stage(id, HOME, res.clone()));
      return res;
    } catch (err) {
      if (!page) return err.res ?? Response.error();
    }
  }
  visits.set(id, 'saved');
  return page;
}

async function file(e, url) {
  const visit = visits.get(e.clientId);
  const saved = await savedCache();
  const copy = await saved?.match(url);
  if (visit === 'saved' && copy) return copy;
  try {
    const res = await fresh(url, copy ? FILE_WAIT : 0);
    if (visit === 'network') e.waitUntil(stage(e.clientId, url, res.clone()));
    return res;
  } catch (err) {
    if (visit === 'network' && copy) {
      // The page is new but this file can't be had. Fail, and index.html reloads into the saved copy.
      brokeAt = Date.now();
      return Response.error();
    }
    return copy ?? err.res ?? Response.error();
  }
}

const stage = async (client, url, res) => { await (await caches.open(stageName(client))).put(url, res); };

/** The app started. Complete this visit's copy and make it the one to use. */
async function save(client, files) {
  if (visits.get(client) === 'saved') return;
  const name = stageName(client);
  const cache = await caches.open(name);
  const wanted = new Set([...EXTRAS, ...files].map((f) => new URL(f, HOME).href).filter((f) => f.startsWith(HOME)));
  await Promise.all([...wanted].map(async (url) => {
    if (!await cache.match(url)) await cache.put(url, await fresh(url, 30_000));
  }));
  await (await caches.open(META)).put(CURRENT, new Response(name));
  for (const other of await caches.keys()) {
    if (other.startsWith(`${PREFIX}-`) && other !== name && other !== META) await caches.delete(other);
  }
}
