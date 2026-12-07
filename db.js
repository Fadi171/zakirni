const DB = (() => {
  const NAME = 'zakirni';
  const VERSION = 1;
  const STORE = 'notes';
  let dbPromise;
  let dbRef = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(NAME, VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) {
            const store = db.createObjectStore(STORE, { keyPath: 'id' });
            store.createIndex('updated', 'updated');
          }
        };
        req.onsuccess = () => {
          dbRef = req.result;
          resolve(dbRef);
        };
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function run(mode, fn) {
    const db = dbRef || await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function make() {
    const now = Date.now();
    return {
      id: newId(),
      html: '',
      created: now,
      updated: now,
      pinned: false,
      reminder: null
    };
  }

  return {
    all: () => run('readonly', s => s.getAll()),
    get: id => run('readonly', s => s.get(id)),
    put: note => run('readwrite', s => s.put(note)),
    del: id => run('readwrite', s => s.delete(id)),
    make
  };
})();
