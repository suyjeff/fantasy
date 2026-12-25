// A small stand-in for IndexedDB, enough for the page's caches: named stores of cloned values, requests that answer in
// a later microtask, transactions that never fail.

type Req = { result?: unknown; onsuccess?: (() => void) | null; onupgradeneeded?: (() => void) | null }
const later = (f: () => void) => void Promise.resolve().then(f)

export const fakeIdb = () => {
  const dbs = new Map<string, Map<string, Map<string, unknown>>>()
  const answer = (value: () => unknown): Req => {
    const req: Req = {}
    later(() => {
      req.result = value()
      req.onsuccess?.()
    })
    return req
  }
  const storeOf = (m: Map<string, unknown>) => {
    const sorted = () => [...m.keys()].sort()
    return {
      get: (k: string) => answer(() => structuredClone(m.get(k))),
      getKey: (k: string) => answer(() => (m.has(k) ? k : undefined)),
      getAll: () => answer(() => sorted().map((k) => structuredClone(m.get(k)))),
      getAllKeys: () => answer(sorted),
      put: (v: unknown, k: string) => void m.set(k, structuredClone(v)),
      delete: (k: string | { lo: string; hi: string }) => {
        if (typeof k === 'string') m.delete(k)
        else for (const x of sorted()) if (x >= k.lo && x <= k.hi) m.delete(x)
      },
      clear: () => m.clear(),
      createIndex() {},
    }
  }
  const open = (name: string): Req => {
    const req: Req = {}
    later(() => {
      const fresh = !dbs.has(name)
      if (fresh) dbs.set(name, new Map())
      const stores = dbs.get(name)!
      req.result = {
        objectStoreNames: [...stores.keys()],
        createObjectStore: (n: string) => (stores.set(n, new Map()), storeOf(stores.get(n)!)),
        deleteObjectStore: (n: string) => stores.delete(n),
        transaction: () => ({ objectStore: (n: string) => storeOf(stores.get(n)!) }),
        close() {},
      }
      if (fresh) req.onupgradeneeded?.()
      req.onsuccess?.()
    })
    return req
  }
  return {
    /** What `store` of database `db` holds. */
    store: (db: string, store: string) => dbs.get(db)?.get(store) ?? new Map<string, unknown>(),
    globals: { indexedDB: { open }, IDBKeyRange: { bound: (lo: string, hi: string) => ({ lo, hi }) } },
  }
}
