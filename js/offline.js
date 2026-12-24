// Registers sw.js, which keeps a copy of the app's files for when there's no connection.
export async function workOffline() {
  sessionStorage.removeItem('practice-chat:retried'); // see index.html
  if (!('serviceWorker' in navigator) || /^(localhost|127\.|\[::1\])/.test(location.hostname)) return;
  try {
    const registered = navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    registered.catch(() => {}); // offline, for one
    // Registering can wait a long time behind a stuck check for a newer sw.js; a worker that's already there needn't.
    const worker = navigator.serviceWorker.controller ?? (await registered, await navigator.serviceWorker.ready).active;
    const home = new URL('./', location.href).href;
    const files = performance.getEntriesByType('resource').map((r) => r.name)
      .filter((f) => f.startsWith(home) && /\.(js|css|woff2|png|svg|webmanifest)$/.test(f) && !f.endsWith('/sw.js'));
    worker.postMessage({ type: 'ready', files });
  } catch (e) { console.warn('Offline use is unavailable:', e); }
}
