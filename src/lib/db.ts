// IndexedDB on the phone. Everything Ivan logs stays here (spec 1); the backup exports it all.
//   kv:       settings and small values
//   sessions: one record per workout (keyPath "id")

const DB_NAME = 'rep-coach';
const VERSION = 2;
export const KV = 'kv';
export const SESSIONS = 'sessions';

let dbPromise: Promise<IDBDatabase> | null = null;

// An older copy of the app still open (another tab, or an old version) can block the upgrade.
// The app then says so instead of showing a blank screen.
let blocked = false;
const blockedListeners = new Set<(b: boolean) => void>();
function setBlocked(b: boolean) {
  blocked = b;
  for (const l of blockedListeners) l(b);
}
export function isStorageBlocked(): boolean {
  return blocked;
}
export function onStorageBlocked(l: (b: boolean) => void): () => void {
  blockedListeners.add(l);
  return () => blockedListeners.delete(l);
}

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
        if (!db.objectStoreNames.contains(SESSIONS)) db.createObjectStore(SESSIONS, { keyPath: 'id' });
      };
      req.onblocked = () => setBlocked(true);
      req.onsuccess = () => {
        if (blocked) setBlocked(false);
        // Another tab upgrading the database: let it, and reopen next time.
        req.result.onversionchange = () => {
          req.result.close();
          dbPromise = null;
        };
        resolve(req.result);
      };
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(KV, 'readonly').objectStore(KV).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  const db = await open();
  const tx = db.transaction(KV, 'readwrite');
  tx.objectStore(KV).put(value, key);
  return done(tx);
}

export async function getAll<T>(store: string): Promise<T[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export async function put<T>(store: string, value: T): Promise<void> {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return done(tx);
}

export async function remove(store: string, key: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return done(tx);
}

/** Replace everything (backup import) in one transaction, so a failure changes nothing. */
export async function replaceAll(kv: Record<string, unknown>, sessions: unknown[]): Promise<void> {
  const db = await open();
  const tx = db.transaction([KV, SESSIONS], 'readwrite');
  const kvStore = tx.objectStore(KV);
  const sStore = tx.objectStore(SESSIONS);
  kvStore.clear();
  sStore.clear();
  for (const [k, v] of Object.entries(kv)) kvStore.put(v, k);
  for (const s of sessions) sStore.put(s);
  return done(tx);
}
