// localStorage for settings and marks that must stick. The API cache lives in IndexedDB (src/data/idbCache); any copies an
// older page left here are the first thing to go when storage is full.

const store = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** What is kept under a key, or null: nothing is, or storage is blocked. */
export const readStored = (key: string) => {
  try {
    return store()?.getItem(key) ?? null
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
  const s = store()
  if (!s) return
  try {
    const keys: string[] = []
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i)
      if (k && match(k)) keys.push(k)
    }
    for (const k of keys) s.removeItem(k)
  } catch {
    // ignore
  }
}

/**
 * Keeps a setting or a mark that must stick (a reveal seen, the tour done): when storage is full, cached responses
 * left by older versions make room for it. False when it could not be kept.
 */
export const writeStored = (key: string, value: string) => {
  const s = store()
  if (!s) return false
  try {
    s.setItem(key, value)
    return true
  } catch {
    removeStored((k) => STALE_LOCAL.test(k))
    try {
      s.setItem(key, value)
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
