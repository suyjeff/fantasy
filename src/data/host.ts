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

/**
 * Model builds and what was worked out from each (its parts, by name). It drops old builds as it likes, a build's parts
 * going with it. Values are structured data, not JSON: a build holds a Set, which must come back as one.
 */
export type BuildStore = {
  /** A build, or one of its parts; null when it is not kept. */
  get: (build: string, part?: string) => Promise<unknown>
  /** Keeps a build, or a part of one that is kept (a part of any other is ignored). */
  put: (build: string, value: unknown, part?: string) => Promise<void>
}

/** A cache's own part of the host's files. */
export type FileArea = 'replies'

export type Host = {
  /** What the site's /data/ addresses follow: '' on the site itself, https://… elsewhere, null to read no snapshots. */
  readonly site: string | null
  /** The digest of the text's UTF-8 bytes, in lowercase hex. Rejects where there is none. */
  digest: (algorithm: 'SHA-1' | 'SHA-256', text: string) => Promise<string>
  /** Settings and marks that must stick. */
  kept: KeyStore
  /** Marks that last until the app is closed. */
  session: KeyStore
  /**
   * Where a host with no IndexedDB keeps what its caches hold, as text by key: responses (src/data/fileCache). It may lose
   * an entry, but never gives back part of one, and it writes them in the order it was given them.
   */
  files?: Record<FileArea, KeyStore>
  /** Where src/engine/engineCache keeps builds; without it, IndexedDB where there is one. */
  builds?: BuildStore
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
