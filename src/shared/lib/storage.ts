// localStorage for settings and marks that must stick. The API cache lives in IndexedDB (src/data/idbCache); any copies an
// older page left here are the first thing to go when storage is full.

const store = (): Storage | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** Responses older versions cached here; the live week's memo (useLiveWeek, under the same prefix) stays. */
export const STALE_LOCAL = /^ff:v\d+:(?!week-memo:)/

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
