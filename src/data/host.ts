// What the code asks of the platform it runs on, in one place: where the site is, a digest, and storage. The browser is
// the default. The iPhone app runs the loader and the engine in a bare JavaScript context, with no window, crypto or
// storage, and gives its own with one setHost call before the first load. This file is in the page's first chunk and imports
// nothing.

/** Strings by key, read and written at once. Any of these may throw (blocked, full, none): the caller treats it as nothing kept. */
export type KeyStore = {
  get: (key: string) => string | null
  set: (key: string, value: string) => void
  remove: (key: string) => void
  keys: () => string[]
}

/** A cache's own part of the host's files. */
export type FileArea = 'replies' | 'leagues' | 'builds'

export type Host = {
  /** What the site's /data/ addresses follow: '' on the site itself, https://… elsewhere, null to read no snapshots. */
  readonly site: string | null
  /** The digest of the text's UTF-8 bytes, in lowercase hex. Rejects where there is none. */
  digest: (algorithm: 'SHA-1' | 'SHA-256', text: string) => Promise<string>
  /** `fnv1a` below, from a host where JavaScript runs uncompiled: over every response it was half of a first load there. */
  hash?: (text: string) => number
  /** Settings and marks that must stick. */
  kept: KeyStore
  /** Marks that last until the app is closed. */
  session: KeyStore
  /**
   * Where a host with no IndexedDB keeps what its caches hold, as text by key: responses (./fileCache), leagues put together
   * (./savedLeague) and model builds (src/engine/engineCache). It may lose an entry, or fail to write one and
   * keep the one before, but never gives back part of one, and it writes them in the order it was given them.
   */
  files?: Record<FileArea, KeyStore>
  /** The version of this code, which what it saves is kept under (./savedLeague); without it, the page's. */
  readonly version?: string
}

/** Storage is looked up on each call: reading `window.localStorage` itself throws where it is blocked. */
const webStore = (area: () => Storage): KeyStore => ({
  get: (key) => area().getItem(key),
  set: (key, value) => area().setItem(key, value),
  remove: (key) => area().removeItem(key),
  keys: () => {
    const s = area()
    return Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')
  },
})

/** The page's platform, and a worker's or Node's, which have no window: no snapshots there, and nothing kept. */
const browser: Host = {
  get site() {
    return typeof window === 'undefined' ? null : ''
  },
  digest: async (algorithm, text) => {
    // No SubtleCrypto on an insecure origin: this throws.
    const d = new Uint8Array(await crypto.subtle.digest(algorithm, new TextEncoder().encode(text)))
    return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('')
  },
  kept: webStore(() => window.localStorage),
  session: webStore(() => window.sessionStorage),
}

export let host = browser

/** Runs on another platform from here on. Called once, before anything loads. */
export const setHost = (h: Host) => {
  host = h
}

/** The 32-bit FNV-1a hash of the text's UTF-16 units. */
export const fnv1a = (text: string) => {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}
