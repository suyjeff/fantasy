// The league as it was last put together, kept whole in IndexedDB, so a visit that opens on the same responses draws it
// at once: putting it together again reads some eighty cached payloads and scores every player's every week. Kept with it:
//   - `uses`: every cached response it was made from, by key and fingerprint. The copy stands only while the API cache
//     holds exactly those (src/data/sleeper usesHold), so it is never older than what the load itself would have drawn;
//   - the page's version: another build of the site may put a league together differently;
//   - the model build made from it (src/engine/engineCache), and the model settings that build was made under.
// Written by the engine's worker, which holds the league already, and read by the page (src/data/useLeagueData). Every
// failure is a miss. On a host that keeps files (./host), the iPhone, they are kept there instead, as text (./plain), and
// written and read by the engine itself (src/native/session).

import { host, type KeyStore } from './host'
import type { LeagueData } from './loadLeague'
import { plainSoon, unplain } from './plain'

const DB = 'ff-league'
const ABOUT = 'about'
const BODY = 'body'
/** Leagues kept: the one open and the last few looked at. */
const KEEP = 4

/** A cached response a league was made from: its key, its fingerprint (null: it could not be read) and its time to live. */
export type Use = [key: string, f: string | null, ttl: number]
/** The model build kept for a league: its inputs besides the league, and its key in the engine's cache. */
export type BuildLink = { inputs: string; key: string }
/** `body` names the copy of the league this describes, so one that failed to be written is never taken for another. */
export type About = { v: string; at: number; uses: Use[]; build: BuildLink; body: string }
type Body = { is: string; league: LeagueData }

/** A name for a new copy of a league. */
export const newBody = () => `${Date.now()}:${Math.random()}`

/** The page's version (scripts/sw-manifest.mjs writes it at build), or null in development, where nothing is saved; elsewhere, its host's. */
export const pageVersion = () => host.version ?? (typeof document === 'undefined' ? null : (document.querySelector<HTMLMetaElement>('meta[name="ff-version"]')?.content ?? null))

let opening: Promise<IDBDatabase | null> | null = null
const open = () =>
  (opening ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore(ABOUT)
        req.result.createObjectStore(BODY)
      }
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => {
          db.close()
          opening = null
        }
        resolve(db)
      }
      req.onerror = req.onblocked = () => {
        opening = null
        resolve(null)
      }
    } catch {
      resolve(null)
    }
  }))

/** What `ask` reads in one transaction; null on any failure. */
const read = async <T>(ask: (tx: IDBTransaction, done: (v: T | null) => void) => void): Promise<T | null> => {
  const db = await open()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([ABOUT, BODY], 'readonly')
      tx.onerror = tx.onabort = () => resolve(null)
      ask(tx, resolve)
    } catch {
      resolve(null)
    }
  })
}

type Saved = { about: About; body: () => LeagueData | null }

/** What is saved in files, by league: `about` names a body written before it, so the two never disagree. */
const abouts = (store: KeyStore) => {
  try {
    return JSON.parse(store.get(ABOUT) ?? '{}') as Record<string, About>
  } catch {
    return {}
  }
}
const bodyFile = (is: string) => `${BODY}:${is}`
const inFiles = {
  read: (store: KeyStore, id: string, v: string): Saved | null => {
    const about = abouts(store)[id]
    if (about?.v !== v) return null
    const body = () => {
      try {
        const text = store.get(bodyFile(about.body))
        return text == null ? null : (unplain(text) as LeagueData)
      } catch {
        return null
      }
    }
    return { about, body }
  },
  /** `league` null: the body `about` names is saved already. */
  save: async (store: KeyStore, id: string, about: About, league: LeagueData | null) => {
    try {
      if (league) store.set(bodyFile(about.body), await plainSoon(league))
      const { [id]: _, ...others } = abouts(store)
      const last = Object.entries(others).filter(([, a]) => a.v === about.v).sort((x, y) => y[1].at - x[1].at)
      const all: [string, About][] = [[id, about], ...last.slice(0, KEEP - 1)]
      store.set(ABOUT, JSON.stringify(Object.fromEntries(all)))
      const named = new Set([ABOUT, ...all.map(([, a]) => bodyFile(a.body))])
      for (const name of store.keys()) if (!named.has(name)) store.remove(name)
    } catch {
      // Full: the next visit puts the league together.
    }
  },
}

/**
 * The league saved under `id` by this version of the page, if there is one. `body` hands the league over: asked for with
 * the rest, but copied out of the database only when called, once its `uses` are known to hold.
 */
export const savedLeague = async (id: string, v: string): Promise<Saved | null> => {
  if (host.files) return inFiles.read(host.files.leagues, id, v)
  return read<Saved>((tx, done) => {
    const a = tx.objectStore(ABOUT).get(id)
    const b = tx.objectStore(BODY).get(id)
    b.onsuccess = () => {
      const about = a.result as About | undefined
      const body = () => {
        const got = b.result as Body | undefined
        return got?.is === about?.body ? (got?.league ?? null) : null
      }
      done(about?.v === v ? { about, body } : null)
    }
  })
}

/** The league alone, for the worker to lay a patch over. */
const savedBody = (id: string) =>
  read<Body>((tx, done) => {
    const b = tx.objectStore(BODY).get(id)
    b.onsuccess = () => done((b.result as Body | undefined) ?? null)
  })

/**
 * Saves a league under `id`, as the copy `about` names: a league whole, or the copy `from` that is saved there already, with
 * `patch` laid over it (when that copy is there), or left as it is. Never rejects.
 */
export const saveLeague = async (id: string, about: About, from: LeagueData | string, patch: Partial<LeagueData> | null) => {
  // No worker there to send a patch for: a changed league is saved whole.
  if (host.files) return inFiles.save(host.files.leagues, id, about, typeof from === 'string' ? null : patch ? { ...from, ...patch } : from)
  let base = typeof from === 'string' ? null : from
  if (patch && typeof from === 'string') {
    const body = await savedBody(id)
    if (body?.is !== from) return
    base = body.league
  }
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([ABOUT, BODY], 'readwrite')
    const abouts = tx.objectStore(ABOUT)
    if (base) tx.objectStore(BODY).put({ is: about.body, league: patch ? { ...base, ...patch } : base } satisfies Body, id)
    abouts.put(about, id)
    const keys = abouts.getAllKeys()
    const all = abouts.getAll()
    all.onsuccess = () => {
      const old = (keys.result ?? [])
        .map((k, i) => ({ k, a: all.result[i] as About }))
        .sort((x, y) => y.a.at - x.a.at)
        .filter(({ a }, i) => a.v !== about.v || i >= KEEP)
      for (const { k } of old) {
        abouts.delete(k)
        tx.objectStore(BODY).delete(k)
      }
    }
  } catch {
    // Over quota or closed: the next visit puts the league together.
  }
}

/** Removes every saved league. */
export const forgetLeagues = async () => {
  if (host.files) {
    const { leagues } = host.files
    return leagues.keys().forEach((k) => leagues.remove(k))
  }
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([ABOUT, BODY], 'readwrite')
    tx.objectStore(ABOUT).clear()
    tx.objectStore(BODY).clear()
  } catch {
    // ignore
  }
}
