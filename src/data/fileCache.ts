// The API cache's lasting half where the host keeps files (./host): what ./idbCache keeps in IndexedDB, for the iPhone. One
// index holds every entry's metadata, and each payload is a file of its own, named by its key and fingerprint. The index is
// written after the payloads it names, and an old payload is removed after that, so whenever the app is stopped the index
// names what the files hold, or a file that is missing, which is a miss.

import { whenIdle } from '@/shared/lib/idle'
import { host, type KeyStore } from './host'
import type { Meta } from './idbCache'

const INDEX = 'index'
const nameOf = (key: string, { f }: Meta) => `${key} ${f ?? ''}`

/** A payload waiting to be written; `sure` when the one kept is already the same. */
type Write = { meta: Meta; data: unknown; sure: boolean }
type Files = {
  store: KeyStore
  /** Every entry, and the ones the index on file names. */
  index: Map<string, Meta>
  kept: Map<string, Meta>
  waiting: Map<string, Write>
  /** Payloads to remove once the index no longer names them. */
  old: Set<string>
  stop: (() => void) | null
}

let open: Files | null = null
const files = (): Files => {
  const store = host.files!.replies
  if (open?.store === store) return open
  let had: [string, Meta][] = []
  try {
    had = Object.entries(JSON.parse(store.get(INDEX) ?? '{}') as Record<string, Meta>)
  } catch {
    // Unreadable: nothing is kept.
  }
  return (open = { store, index: new Map(had), kept: new Map(had), waiting: new Map(), old: new Set(), stop: null })
}

export const fileMeta = (key: string) => files().index.get(key)

/** The payload kept under `key`; one whose file is gone or unreadable is forgotten. */
export const fileGet = (key: string): unknown => {
  const { store, index, kept, waiting } = files()
  const w = waiting.get(key)
  if (w) return w.data
  const m = index.get(key)
  if (!m) return undefined
  try {
    const text = store.get(nameOf(key, m))
    if (text != null) return JSON.parse(text) as unknown
  } catch {
    // Forgotten, below.
  }
  index.delete(key)
  kept.delete(key)
  return undefined
}

/** A turn's share of the thread for writing payloads out, and the rest between two, ms. */
const TURN_MS = 8
const REST_MS = 24

/** Writes a turn's worth of what is waiting, then the index of what is written. */
const flush = (at: Files) => {
  at.stop = null
  if (at !== open) return
  const { store, index, kept, waiting, old } = at
  const until = performance.now() + TURN_MS
  for (const [key, w] of waiting) {
    waiting.delete(key)
    try {
      if (!w.sure) store.set(nameOf(key, w.meta), JSON.stringify(w.data))
      old.delete(nameOf(key, w.meta))
      const was = kept.get(key)
      if (was && nameOf(key, was) !== nameOf(key, w.meta)) old.add(nameOf(key, was))
      kept.set(key, w.meta)
    } catch {
      // Full, or closed: the memory copy still serves this visit.
      index.delete(key)
      kept.delete(key)
    }
    if (performance.now() >= until) break
  }
  try {
    store.set(INDEX, JSON.stringify(Object.fromEntries(kept)))
    for (const name of old) store.remove(name)
    old.clear()
  } catch {
    // The index before it still stands.
  }
  if (!waiting.size) return
  const id = setTimeout(() => flush(at), REST_MS)
  at.stop = () => clearTimeout(id)
}
const later = (at: Files) => void (at.stop ??= whenIdle(() => flush(at), 1000))

/**
 * Keeps `data` under `key` with its metadata, written at the next idle moment (the latest write for a key wins). One with
 * the fingerprint of the copy kept moves only its metadata on: a file found missing was forgotten first (fileGet).
 */
export const fileKeep = (key: string, meta: Meta, data: unknown) => {
  const at = files()
  const was = at.kept.get(key)
  at.waiting.set(key, { meta, data, sure: !!was && nameOf(key, was) === nameOf(key, meta) })
  at.index.set(key, meta)
  later(at)
}

/** Removes every entry. */
export const fileClear = () => {
  const { store, stop } = files()
  stop?.()
  open = null
  try {
    // The index goes first, so nothing it names is ever missing.
    for (const name of new Set([INDEX, ...store.keys()])) store.remove(name)
  } catch {
    // ignore
  }
}

/** Removes entries written before `before` (ms), and payloads no entry names (the app was stopped as it wrote them). */
export const filePrune = (before: number) => {
  const at = files()
  for (const [key, m] of at.index) {
    if (m.t >= before || at.waiting.has(key)) continue
    at.index.delete(key)
    at.kept.delete(key)
  }
  const named = new Set([INDEX, ...[...at.kept].map(([key, m]) => nameOf(key, m))])
  try {
    for (const name of at.store.keys()) if (!named.has(name)) at.old.add(name)
  } catch {
    // ignore
  }
  later(at)
}
