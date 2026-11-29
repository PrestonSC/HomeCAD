/** A tiny key-value store on IndexedDB: enough for app files, recents and file handles. Injectable for tests. */
export interface KvStore {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** Keys starting with `prefix`, sorted. */
  keys(prefix?: string): Promise<string[]>;
}

const STORE = 'kv';

const request = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });

const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });

export async function openKv(factory: IDBFactory, name = 'homecad'): Promise<KvStore> {
  const open = factory.open(name, 1);
  open.onupgradeneeded = () => {
    if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
  };
  const db = await request(open);
  const tx = (mode: IDBTransactionMode) => {
    const t = db.transaction(STORE, mode);
    return { t, store: t.objectStore(STORE) };
  };
  return {
    async get<T>(key: string) {
      return (await request(tx('readonly').store.get(key))) as T | undefined;
    },
    async set(key, value) {
      const { t, store } = tx('readwrite');
      store.put(value, key);
      await done(t);
    },
    async delete(key) {
      const { t, store } = tx('readwrite');
      store.delete(key);
      await done(t);
    },
    async keys(prefix = '') {
      const all = (await request(tx('readonly').store.getAllKeys())) as IDBValidKey[];
      return all.filter((k): k is string => typeof k === 'string' && k.startsWith(prefix)).sort();
    },
  };
}
