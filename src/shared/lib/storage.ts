// localStorage for settings and marks that must stick. The API cache lives in IndexedDB (src/data/idbCache); any copies an
// older page left here are the first thing to go when storage is full. Off the web it is the host's store (src/data/host).

import { host } from '@/data/host'

/** What is kept under a key, or null: nothing is, or storage is blocked. */
export const readStored = (key: string) => {
  try {
    return host.kept.get(key)
  } catch {
    return null
  }
}

/** A kept JSON value, or `fallback` when there is none or it does not parse. Its shape is the caller's to check. */
export const readJson = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(readStored(key) ?? 'null') as T | null) ?? fallback
  } catch {
    return fallback
  }
}

/** Responses older versions cached here; the live week's memo (useLiveWeek, under the same prefix) stays. */
export const STALE_LOCAL = /^ff:(lines:)?v\d+:(?!week-memo:)/

/** Removes every key that matches (a whole cache version, say). */
export const removeStored = (match: (key: string) => boolean) => {
  try {
    for (const k of host.kept.keys()) if (k && match(k)) host.kept.remove(k)
  } catch {
    // ignore
  }
}

/**
 * Keeps a setting or a mark that must stick (a reveal seen, the tour done): when storage is full, cached responses
 * left by older versions make room for it. False when it could not be kept.
 */
export const writeStored = (key: string, value: string) => {
  try {
    host.kept.set(key, value)
    return true
  } catch {
    removeStored((k) => STALE_LOCAL.test(k))
    try {
      host.kept.set(key, value)
      return true
    } catch {
      return false
    }
  }
}

/** Everything the app has kept in this browser goes: settings, grades, reads, the board, and the databases of cached data. */
export const forgetAll = async () => {
  removeStored((k) => k.startsWith('ff:'))
  try {
    const kept = (await indexedDB.databases()).flatMap(({ name }) => (name?.startsWith('ff-') ? [name] : []))
    await Promise.all(
      kept.map(
        (name) =>
          new Promise<void>((done) => {
            const req = indexedDB.deleteDatabase(name)
            req.onsuccess = req.onerror = req.onblocked = () => done()
          }),
      ),
    )
  } catch {
    // No IndexedDB, or it is blocked: nothing was cached.
  }
}
