// FlowCraft Core: Async IndexedDB Persistence with localStorage fallback
// Avoids blocking the main thread on JSON.stringify and removes the ~5 MB localStorage ceiling.

const DB_NAME = 'flowcraft-db';
const DB_VERSION = 1;
const STORE_BOARDS = 'boards';
const STORE_META = 'meta';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_BOARDS)) {
          db.createObjectStore(STORE_BOARDS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function saveToIDB(boards, active) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_BOARDS, STORE_META], 'readwrite');
      const bStore = tx.objectStore(STORE_BOARDS);
      const mStore = tx.objectStore(STORE_META);
      const order = [];
      for (const b of boards) {
        bStore.put(b);
        order.push(b.id);
      }
      // Remove stale boards no longer in state
      const live = new Set(order);
      const keysReq = bStore.getAllKeys();
      keysReq.onsuccess = () => {
        for (const k of keysReq.result || []) {
          if (!live.has(k)) bStore.delete(k);
        }
      };
      mStore.put({ key: 'workspace', order, active, updatedAt: Date.now() });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch (e) {
      resolve(false);
    }
  });
}

export async function loadFromIDB() {
  const db = await openDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_BOARDS, STORE_META], 'readonly');
      const bStore = tx.objectStore(STORE_BOARDS);
      const mStore = tx.objectStore(STORE_META);
      let meta = null;
      let all = [];
      mStore.get('workspace').onsuccess = (e) => { meta = e.target.result || null; };
      bStore.getAll().onsuccess = (e) => { all = e.target.result || []; };
      tx.oncomplete = () => {
        if (!all.length) return resolve(null);
        const byId = new Map(all.map((b) => [b.id, b]));
        const order = Array.isArray(meta?.order) ? meta.order : all.map((b) => b.id);
        const boards = [];
        for (const id of order) {
          const b = byId.get(id);
          if (b) boards.push(b);
        }
        for (const b of all) {
          if (!order.includes(b.id)) boards.push(b);
        }
        resolve({ boards, active: Number(meta?.active) || 0 });
      };
      tx.onerror = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}
