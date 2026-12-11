// The API cache's lasting half (lib/sleeper keeps the memory half): payloads in one IndexedDB store and their
// metadata (time, fingerprint) in another, so freshness checks and "unchanged" stamps never read or write a payload.
// Without IndexedDB every call quietly does nothing and the memory cache serves alone.

import { whenIdle } from './idle'

const DB = 'ff-cache'
const DATA = 'data'
const META = 'meta'
const BY_TIME = 't'

/** When an entry was written, and its response's fingerprint (lib/sleeper), when it has one. */
export type Meta = { t: number; f?: string }

let opening: Promise<IDBDatabase | null> | null = null

const open = (): Promise<IDBDatabase | null> =>
  (opening ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB, 2)
      // v1 kept `{ t, data }` together: a cache, so it is simply dropped.
      req.onupgradeneeded = () => {
        const db = req.result
        for (const name of Array.from(db.objectStoreNames)) db.deleteObjectStore(name)
        db.createObjectStore(DATA)
        db.createObjectStore(META).createIndex(BY_TIME, 't')
      }
      req.onsuccess = () => {
        const db = req.result
        // Another tab upgrading the database: step aside, and open again on the next call.
        db.onversionchange = () => {
          db.close()
          opening = null
        }
        resolve(db)
      }
      // Not cached as failed: a later call tries again (another tab may have let go meanwhile).
      req.onerror = () => {
        opening = null
        resolve(null)
      }
      req.onblocked = () => {
        opening = null
        resolve(null)
      }
    } catch {
      resolve(null)
    }
  }))

// Every entry's metadata, read once in one go (it is small) and kept up to date by the writes below.
let metas: Promise<Map<string, Meta>> | null = null
const allMeta = () =>
  (metas ??= open().then(
    (db) =>
      new Promise<Map<string, Meta>>((resolve) => {
        const out = new Map<string, Meta>()
        if (!db) return resolve(out)
        try {
          const store = db.transaction(META, 'readonly').objectStore(META)
          const keys = store.getAllKeys()
          const vals = store.getAll()
          vals.onsuccess = () => {
            ;(keys.result ?? []).forEach((k, i) => out.set(String(k), vals.result[i] as Meta))
            resolve(out)
          }
          vals.onerror = () => resolve(out)
        } catch {
          resolve(out)
        }
      }),
  ))

/** The metadata kept for `key`, if any. Never rejects. */
export const idbMeta = async (key: string): Promise<Meta | undefined> => (await allMeta()).get(key)

type Read = { key: string; resolve: (v: unknown) => void }
let reads: Read[] = []

const flushReads = async () => {
  const batch = reads
  reads = []
  const db = await open()
  if (!db) return batch.forEach((r) => r.resolve(undefined))
  try {
    const store = db.transaction(DATA, 'readonly').objectStore(DATA)
    for (const r of batch) {
      const q = store.get(r.key)
      q.onsuccess = () => r.resolve(q.result)
      q.onerror = () => r.resolve(undefined)
    }
  } catch {
    batch.forEach((r) => r.resolve(undefined))
  }
}

/** The payload kept under `key`, if there is one; reads asked for together share a transaction. Never rejects. */
export const idbGet = <T>(key: string): Promise<T | undefined> =>
  new Promise((resolve) => {
    reads.push({ key, resolve: resolve as Read['resolve'] })
    if (reads.length === 1) setTimeout(flushReads, 0)
  })

/** `keep`: a touch's payload, written only if the database turns out not to hold one (a write that failed). */
type Write = { meta: Meta; data?: unknown; hasData?: boolean; keep?: unknown }
const writes = new Map<string, Write>()
let cancelFlush: (() => void) | null = null

const flushWrites = async () => {
  cancelFlush = null
  if (!writes.size) return
  const batch = [...writes]
  writes.clear()
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([DATA, META], 'readwrite')
    const data = tx.objectStore(DATA)
    const meta = tx.objectStore(META)
    for (const [k, w] of batch) {
      meta.put(w.meta, k)
      if (w.hasData) data.put(w.data, k)
      else if (w.keep !== undefined) {
        const has = data.getKey(k)
        has.onsuccess = () => {
          if (has.result === undefined) data.put(w.keep, k)
        }
      }
    }
  } catch {
    // Over quota or closed: the memory copy still serves this visit.
  }
}

const queue = (key: string, w: Write) => {
  if (typeof indexedDB === 'undefined') return
  // A stamp after a payload still waiting to be written keeps the payload.
  const prev = writes.get(key)
  writes.set(key, prev?.hasData && !w.hasData ? { ...prev, meta: w.meta } : w)
  void metas?.then((m) => m.set(key, w.meta))
  // Copying a large entry into the database takes a few ms of main thread: an idle moment, or within a second.
  cancelFlush ??= whenIdle(() => void flushWrites(), 1000)
}

/** Keeps `data` under `key` with its metadata, written at the next idle moment (the latest write for a key wins). */
export const idbSet = (key: string, meta: Meta, data: unknown) => queue(key, { meta, data, hasData: true })

/** Moves an unchanged entry's metadata on (a new time) without writing its payload again. */
export const idbTouch = (key: string, meta: Meta, keep: unknown) => queue(key, { meta, keep })

/** Removes every entry. */
export const idbClear = async () => {
  writes.clear()
  metas = Promise.resolve(new Map())
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([DATA, META], 'readwrite')
    tx.objectStore(DATA).clear()
    tx.objectStore(META).clear()
  } catch {
    // ignore
  }
}

/** Removes entries written before `before` (ms), found by their metadata alone. */
export const idbPrune = async (before: number) => {
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([DATA, META], 'readwrite')
    const data = tx.objectStore(DATA)
    const meta = tx.objectStore(META)
    const q = meta.index(BY_TIME).openKeyCursor(IDBKeyRange.upperBound(before, true))
    q.onsuccess = () => {
      const c = q.result
      if (!c) return
      const key = String(c.primaryKey)
      meta.delete(key)
      data.delete(key)
      void metas?.then((m) => m.delete(key))
      c.continue()
    }
  } catch {
    // ignore
  }
}
