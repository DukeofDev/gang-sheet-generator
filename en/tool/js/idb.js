import {t} from './i18n.js';
// Local project storage (IndexedDB). The data stays on the device, nothing is sent.

const STORES = ['project', 'sources']; // the current project: emptied by "New project"
const UNCLEARED_STORES = ['library', 'libmeta']; // versions, copies, templates: never emptied by clear()

/** Opens the database and returns {put, get, del, clear, all}, or throws if the browser refuses it. */
export function openStore(name = 'gang-sheet-generator') {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error(t('storage.unavailable')));
      return;
    }
    const req = indexedDB.open(name, 2);
    req.onupgradeneeded = () => {
      for (const s of [...STORES, ...UNCLEARED_STORES])
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
    };
    req.onerror = () => reject(req.error || new Error(t('storage.denied')));
    req.onsuccess = () => {
      const db = req.result;
      const run = (stores, mode, fn) =>
        new Promise((ok, ko) => {
          const tx = db.transaction(stores, mode),
            out = fn(tx);
          tx.oncomplete = () => ok(out && 'result' in out ? out.result : undefined);
          tx.onerror = () => ko(tx.error || new Error(t('storage.writeDenied')));
          tx.onabort = () => ko(tx.error || new Error(t('storage.writeCancelled')));
        });
      resolve({
        put: (store, key, value) =>
          run([store], 'readwrite', tx => {
            tx.objectStore(store).put(value, key);
          }),
        get: (store, key) =>
          run([store], 'readonly', tx => tx.objectStore(store).get(key)).then(v =>
            v === undefined ? null : v
          ),
        del: (store, key) =>
          run([store], 'readwrite', tx => {
            tx.objectStore(store).delete(key);
          }),
        clear: () =>
          run(STORES, 'readwrite', tx => {
            for (const s of STORES) tx.objectStore(s).clear();
          }),
        all: store => run([store], 'readonly', tx => tx.objectStore(store).getAll()).then(v => v || [])
      });
    };
  });
}
