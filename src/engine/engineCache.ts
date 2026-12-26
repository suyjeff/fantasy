// The last few model builds, kept in IndexedDB by everything they were built from (the league, the model
// settings and the engine's own code), so a visit that opens on the league it closed on draws its numbers without
// building them again. Used by the engine's worker (src/engine/engine.worker.ts). A build is a pure function of what it is
// keyed on, so a hit is the build itself, not an older guess at it. Every failure (no IndexedDB, a private window, a
// full disk) is a miss. On a host that keeps files (src/data/host), the iPhone, they are kept there instead, as text.

import { host, type KeyStore } from '@/data/host'
import { plainSoon, unplain } from '@/data/plain'
import type { Packed } from './engine'
import type { Want } from './engineClient'
import type { ModelConfig } from './war'

/**
 * Model builds and what was worked out from each (its parts, by name). It drops old builds as it likes, a build's parts
 * going with it.
 */
type BuildStore = {
  /** A build, or one of its parts; null when it is not kept. */
  get: (build: string, part?: string) => Promise<unknown>
  /** Keeps a build, or a part of one that is kept (a part of any other is ignored). */
  put: (build: string, value: unknown, part?: string) => Promise<void>
}

const DB = 'ff-engine'
const BUILDS = 'builds'
const WHEN = 'when'
/** What is kept with a build under a key of its own starts with the build's key and this. */
const PART = '|'
/** Builds kept: the last few leagues, or versions of one, that were open. */
const KEEP = 4

let opening: Promise<IDBDatabase | null> | null = null
const open = () =>
  (opening ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore(BUILDS)
        req.result.createObjectStore(WHEN)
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

/** Fields no model reads (src/data/leagueMerge VOLATILE, and the load's own id): a change in them alone is the same build. */
const UNREAD = new Set(['loadId', 'trending', 'warnings'])

/** A build's inputs besides the league, spelled out. */
export const inputsOf = (model: ModelConfig) => JSON.stringify(model)

/** A digest of `text`, or null where the host has none (an insecure origin has no SubtleCrypto). */
export const digest = async (text: string): Promise<string | null> => {
  try {
    return await host.digest('SHA-256', text)
  } catch {
    return null
  }
}

/**
 * The league's part of a build's key: everything a model could read of it. Null (no caching) for a league that JSON
 * cannot spell out exactly: a Map or Set would read as empty, so two different leagues could share a key.
 */
export const leagueDigest = async (league: object): Promise<string | null> => {
  try {
    const text = JSON.stringify(league, function (this: unknown, k: string, v: unknown) {
      if (v instanceof Map || v instanceof Set) throw new Error('engine cache: not plain data')
      return this === league && UNREAD.has(k) ? undefined : v
    })
    return digest(text)
  } catch {
    return null
  }
}

/** Builds in IndexedDB, only the KEEP most recently used. */
const idb: BuildStore = {
  get: async (build, part) => {
    const db = await open()
    if (!db) return null
    return new Promise((resolve) => {
      try {
        const whole = part === undefined
        const tx = whole ? db.transaction([BUILDS, WHEN], 'readwrite') : db.transaction(BUILDS, 'readonly')
        const q = tx.objectStore(BUILDS).get(whole ? build : `${build}${PART}${part}`)
        q.onsuccess = () => {
          if (whole && q.result) tx.objectStore(WHEN).put(Date.now(), build)
          resolve(q.result ?? null)
        }
        q.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  },
  put: async (build, value, part) => {
    const db = await open()
    if (!db) return
    // Over quota or closed throws, and `keep` drops it.
    const tx = db.transaction([BUILDS, WHEN], 'readwrite')
    const when = tx.objectStore(WHEN)
    if (part !== undefined) {
      const has = when.getKey(build)
      has.onsuccess = () => {
        if (has.result !== undefined) tx.objectStore(BUILDS).put(value, `${build}${PART}${part}`)
      }
      return
    }
    tx.objectStore(BUILDS).put(value, build)
    when.put(Date.now(), build)
    const keys = when.getAllKeys()
    const times = when.getAll()
    times.onsuccess = () => {
      const all = (keys.result ?? []).map((k, i) => [k, times.result[i] as number] as const).sort((a, b) => b[1] - a[1])
      for (const [k] of all.slice(KEEP)) {
        tx.objectStore(BUILDS).delete(k)
        tx.objectStore(BUILDS).delete(IDBKeyRange.bound(`${k}${PART}`, `${k}${PART}\uffff`))
        when.delete(k)
      }
    }
  },
}

const nameOf = (build: string, part?: string) => (part === undefined ? build : `${build}${PART}${part}`)

/** The same in files: `when`, by build, is written after a build and before an old one goes, so it names none that is missing. */
const inFiles = (store: KeyStore): BuildStore => {
  const when = () => {
    try {
      return JSON.parse(store.get(WHEN) ?? '{}') as Record<string, number>
    } catch {
      return {}
    }
  }
  return {
    get: async (build, part) => {
      const text = store.get(nameOf(build, part))
      if (text == null) return null
      if (part === undefined) store.set(WHEN, JSON.stringify({ ...when(), [build]: Date.now() }))
      return (unplain(text) as { value: unknown }).value
    },
    put: async (build, value, part) => {
      if (part !== undefined && !(build in when())) return
      const text = await plainSoon({ value })
      // One let go of while its part was being written stays gone.
      if (part !== undefined && !(build in when())) return
      store.set(nameOf(build, part), text)
      if (part !== undefined) return
      const { [build]: _, ...others } = when()
      const last = Object.entries(others).sort((a, b) => b[1] - a[1]).slice(0, KEEP - 1)
      const kept = new Set([build, ...last.map(([k]) => k)])
      store.set(WHEN, JSON.stringify({ ...Object.fromEntries(last), [build]: Date.now() }))
      for (const name of store.keys()) if (name !== WHEN && !kept.has(name.split(PART)[0])) store.remove(name)
    },
  }
}
const store = () => (host.files ? inFiles(host.files.builds) : idb)

const read = async (build: string, part?: string): Promise<unknown> => {
  try {
    return (await store().get(build, part)) ?? null
  } catch {
    return null
  }
}
const keep = async (build: string, value: unknown, part?: string) => {
  try {
    await store().put(build, value, part)
  } catch {
    // Not kept: the next visit works it out again.
  }
}

const partOf = ({ what, ...of }: Want) => `${what}${Object.keys(of).length ? `:${JSON.stringify(of)}` : ''}`

/** The build kept under `key`, if there is one. Never rejects. */
export const cachedBuild = (key: string) => read(key) as Promise<Packed | null>

/** Keeps `packed` under `key`, and only the last few used. Never rejects. */
export const keepBuild = (key: string, packed: Packed) => keep(key, packed)

/** What was worked out from the build kept under `build`, if it was. Never rejects. */
export const cachedPart = <T>(build: string, want: Want) => read(build, partOf(want)) as Promise<T | null>

/** Keeps something worked out from a build with it, for as long as the build is kept. Never rejects. */
export const keepPart = (build: string, want: Want, value: unknown) => keep(build, value, partOf(want))
