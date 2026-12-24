// The way out: if offline support ever causes trouble, replace the contents of sw.js with this file
// and delete the call to workOffline() in js/main.js. Browsers pick it up on the next online visit.
// It deletes the saved files and removes itself. Chats are stored elsewhere and aren't touched.
addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('practice-chat-files')) await caches.delete(name);
  await registration.unregister();
})()));
