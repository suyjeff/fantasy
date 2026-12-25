// The last few model builds, kept in IndexedDB by everything they were built from (the league, your nudges, the model
// settings and the engine's own code), so a visit that opens on the league it closed on draws its numbers without
// building them again. Used by the engine's worker (src/engine/engine.worker.ts). A build is a pure function of what it is
// keyed on, so a hit is the build itself, not an older guess at it. Every failure (no IndexedDB, a private window, a
// full disk) is a miss.

import type { Adjustments } from './adjust'
import type { Packed } from './engine'
import type { Want } from './engineClient'
import type { ModelConfig } from './war'

const DB = 'ff-engine'
const BUILDS = 'builds'
const WHEN = 'when'
/** What is kept with a build under a key of its own starts with the build's key and this. */
const PART = '|'
/** Builds kept: the league as loaded and a few nudged or tuned versions of it. */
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
export const inputsOf = (live: Adjustments, model: ModelConfig) => `${JSON.stringify(live)}|${JSON.stringify(model)}`

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')

/** A digest of `text`, or null where there is no SubtleCrypto (an insecure origin). */
export const digest = async (text: string): Promise<string | null> => {
  try {
    if (!globalThis.crypto?.subtle) return null
    return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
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

/** The build kept under `key`, if there is one. Never rejects. */
export const cachedBuild = async (key: string): Promise<Packed | null> => {
  const db = await open()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([BUILDS, WHEN], 'readwrite')
      const q = tx.objectStore(BUILDS).get(key)
      q.onsuccess = () => {
        const hit = (q.result as Packed | undefined) ?? null
        if (hit) tx.objectStore(WHEN).put(Date.now(), key)
        resolve(hit)
      }
      q.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** Keeps `packed` under `key`, and only the KEEP most recently used builds. Never rejects. */
export const keepBuild = async (key: string, packed: Packed) => {
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([BUILDS, WHEN], 'readwrite')
    tx.objectStore(BUILDS).put(packed, key)
    const when = tx.objectStore(WHEN)
    when.put(Date.now(), key)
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
  } catch {
    // Over quota or closed: the next visit builds again.
  }
}

const partKey = (build: string, { what, ...of }: Want) => `${build}${PART}${what}${Object.keys(of).length ? `:${JSON.stringify(of)}` : ''}`

/** What was worked out from the build kept under `build`, if it was. Never rejects. */
export const cachedPart = async <T>(build: string, want: Want): Promise<T | null> => {
  const db = await open()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const q = db.transaction(BUILDS, 'readonly').objectStore(BUILDS).get(partKey(build, want))
      q.onsuccess = () => resolve((q.result as T | undefined) ?? null)
      q.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** Keeps something worked out from a build with it, for as long as the build is kept. Never rejects. */
export const keepPart = async (build: string, want: Want, value: unknown) => {
  const db = await open()
  if (!db) return
  try {
    const tx = db.transaction([BUILDS, WHEN], 'readwrite')
    const has = tx.objectStore(WHEN).getKey(build)
    has.onsuccess = () => {
      if (has.result !== undefined) tx.objectStore(BUILDS).put(value, partKey(build, want))
    }
  } catch {
    // Over quota or closed: worked out again next visit.
  }
}
