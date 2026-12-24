// Thin promise wrapper over IndexedDB.
// Schema changes go in MIGRATIONS (index = version), so upgrades never wipe data.
const MIGRATIONS = [
  null,
  // v1
  (db) => {
    db.createObjectStore('people', { keyPath: 'id' });
    const conv = db.createObjectStore('conversations', { keyPath: 'id' });
    conv.createIndex('updatedAt', 'updatedAt');
    const msg = db.createObjectStore('messages', { keyPath: 'id' });
    msg.createIndex('byConv', ['conversationId', 'createdAt']);
  },
  // v2: the bytes of photos, { id: the message's id, type, data: ArrayBuffer }. Apart from the messages, so lists stay light.
  (db) => { db.createObjectStore('media', { keyPath: 'id' }); },
];
export const DB_VERSION = MIGRATIONS.length - 1;
export const STORES = ['people', 'conversations', 'messages', 'media'];

/** Promisify a single IDBRequest. */
export function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** Open (and upgrade) the database. Rejects if IndexedDB is unavailable. */
export function openDB(name = 'practice-chat') {
  return new Promise((resolve, reject) => {
    let r;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('IndexedDB is not available');
      r = indexedDB.open(name, DB_VERSION);
    } catch (e) { reject(e); return; }
    r.onupgradeneeded = (e) => {
      const db = r.result;
      for (let v = e.oldVersion + 1; v <= DB_VERSION; v++) MIGRATIONS[v](db, r.transaction);
    };
    r.onsuccess = () => {
      const db = r.result;
      // Another tab is upgrading or deleting the database: step aside and tell the app.
      db.onversionchange = () => {
        db.close();
        dispatchEvent(new Event('practice-chat:stale'));
      };
      resolve(db);
    };
    r.onerror = () => reject(r.error || new Error('Could not open the database'));
    // An older tab is holding the database open during an upgrade: tell the app (it resolves once that tab closes).
    r.onblocked = () => dispatchEvent(new Event('practice-chat:blocked'));
  });
}

/**
 * Run fn inside one transaction. Resolves with fn's return value once the transaction commits.
 * If fn throws (or its promise rejects) the transaction is aborted and nothing is written.
 */
export function tx(db, stores, mode, fn) {
  return new Promise((resolve, reject) => {
    let t;
    try { t = db.transaction(stores, mode); } catch (e) { reject(e); return; }
    let result;
    let failed = false;
    const fail = (e) => {
      if (failed) return;
      failed = true;
      try { t.abort(); } catch { /* already finished */ }
      reject(e);
    };
    t.oncomplete = () => { if (!failed) resolve(result); };
    t.onerror = () => fail(t.error || new Error('Transaction failed'));
    t.onabort = () => fail(t.error || new Error('Transaction aborted'));
    let p;
    try { p = fn(t); } catch (e) { fail(e); return; }
    Promise.resolve(p).then((v) => { result = v; }, fail);
  });
}

export function deleteDB(name) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
  });
}
