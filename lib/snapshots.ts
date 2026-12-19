// The site's own snapshots of Sleeper's heavy, settled payloads: the player directory, each finished week's stats, past
// seasons' games played and the season's projections, fetched and cut every few hours by scripts/snapshot/build.mts
// and published with the site under /data/. Reading them is same-origin, already cut (lib/sleeperTrim) and a fraction
// of the bytes; everything live (the NFL state, the week being played, matchups, rosters, the prop board, the
// schedule) is read from Sleeper as before.
//
// /data/manifest.json lists each snapshot by its Sleeper path with when it was fetched from Sleeper, whether it is
// final (a payload that no longer changes: a finished week, a past season), its cut version and a hash. It is read
// once per load. A snapshot is used only when it is fresh for the address:
//
//   final (a finished week's stats or projections, a past season)   always
//   the player directory, a season still being played                within 24 hours, and the app's own time
//   anything else (last week's stats, projections ahead)             within the app's own time for it
//
// Anything else (no manifest, no entry, too old, a cut ahead of this app, any error) reads Sleeper directly.

import { TRIM_VERSION } from './sleeperTrim'

export type SnapKind = 'players' | 'stats' | 'gp' | 'proj'

export type SnapEntry = {
  /** The snapshot's address on this site, e.g. /data/2026/stats/3.json. */
  file: string
  /** When it was fetched from Sleeper, epoch ms. */
  fetchedAt: number
  /** It no longer changes: a finished week, a past season. */
  final: boolean
  /** The cut it was made with and its version (lib/sleeperTrim). */
  trim: string
  trimVersion: number
  bytes: number
  /** SHA-1 of the file, hex. */
  hash: string
}
export type SnapManifest = { v: 1; builtAt: number; files: Record<string, SnapEntry> }

const SLEEPER = 'https://api.sleeper.app'
const MANIFEST = '/data/manifest.json'
const DAY = 24 * 60 * 60_000
/** The most a non-final snapshot of each kind may age, on top of the app's own time for it. */
const KIND_MAX: Record<SnapKind, number> = { players: DAY, gp: DAY, stats: Infinity, proj: Infinity }

let manifest: Promise<SnapManifest | null> | null = null

/** For tests: forget the manifest read this load. */
export const resetSnapshots = () => {
  manifest = null
}

const loadManifest = (): Promise<SnapManifest | null> =>
  (manifest ??= (async () => {
    if (typeof window === 'undefined') return null
    try {
      // Revalidated each load (a 304 is a few hundred bytes); the files it names carry their hash in the address.
      const res = await fetch(MANIFEST, { cache: 'no-cache' })
      if (!res.ok) return null
      const m = (await res.json()) as SnapManifest
      return m && m.v === 1 && m.files && typeof m.files === 'object' ? m : null
    } catch {
      return null
    }
  })())

/**
 * The snapshot of a Sleeper URL, if there is one fresh enough for the app's `ttlMs`: its payload (already cut), its
 * hash, and the time to keep it with. That time is when it was fetched from Sleeper, except for a final payload, which
 * no longer changes and so is as current as Sleeper's own (kept as of now, it is not downloaded again on every load).
 */
export const snapshotFor = async (url: string, kind: SnapKind, ttlMs: number): Promise<{ raw: unknown; hash: string; at: number } | null> => {
  if (!url.startsWith(`${SLEEPER}/`)) return null
  const m = await loadManifest()
  const e = m?.files[url.slice(SLEEPER.length)]
  if (!e || typeof e.file !== 'string' || !e.file.startsWith('/data/') || !(e.trimVersion <= TRIM_VERSION)) return null
  const age = Date.now() - e.fetchedAt
  if (!e.final && !(age >= 0 && age < Math.min(ttlMs, KIND_MAX[kind]))) return null
  try {
    const res = await fetch(`${e.file}?h=${e.hash}`)
    if (!res.ok) return null
    return { raw: (await res.json()) as unknown, hash: e.hash, at: e.final ? Date.now() : e.fetchedAt }
  } catch {
    return null
  }
}
