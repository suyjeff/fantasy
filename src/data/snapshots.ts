// The site's own snapshots of Sleeper's heavy, settled payloads: the player directory, each finished week's stats, past
// seasons' games played and the season's projections, fetched and cut every few hours by scripts/snapshot/build.mts
// and published with the site under /data/. Reading them is same-origin, already cut (src/data/sleeperTrim) and a fraction
// of the bytes; everything live (the NFL state, the week being played, matchups, rosters, the prop board, the
// schedule) is read from Sleeper as before.
//
// /data/manifest.json lists each snapshot by its Sleeper path with when it was fetched from Sleeper, whether it is
// final (a payload that no longer changes: a finished week, a past season), its cut version and a hash. It is read
// once per load (the iPhone, open for days, says when each begins). A snapshot is used only when it is fresh for the address:
//
//   final (a finished week's stats or projections, a past season)   within FINAL_TRUST (the producer re-checks
//                                                                    finals well inside it, so a bad capture heals)
//   the player directory, a season still being played                within 24 hours, and the app's own time
//   anything else (last week's stats, projections ahead)             within the app's own time for it
//
// Anything else (no manifest, no entry, too old, a cut ahead of this app, a body that does not match the manifest's
// hash, any error) reads Sleeper directly. After "Clear cache and reload" (src/data/sleeper clearFantasyCache), the next
// load reads Sleeper for everything but finals. The site's address, the hash and the clear's mark come from ./host.

import { host } from './host'
import { TRIM_VERSION } from './sleeperTrim'

export type SnapKind = 'players' | 'stats' | 'gp' | 'proj'

export type SnapEntry = {
  /** The snapshot's address on this site, e.g. /data/2026/stats/3.json. */
  file: string
  /** When it was fetched from Sleeper, epoch ms. */
  fetchedAt: number
  /** It no longer changes: a finished week, a past season. */
  final: boolean
  /** The cut it was made with and its version (src/data/sleeperTrim). */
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
/** The most a final snapshot may age: the producer re-checks finals after 7 days, so one this old is stuck. */
const FINAL_TRUST = 14 * DAY
const BYPASS_KEY = 'ff:snap-bypass'

let manifest: Promise<SnapManifest | null> | null = null
/** This load reads Sleeper for everything but finals (set by "Clear cache and reload"). */
let bypass = false

/** The next load (and the rest of this one) reads Sleeper rather than any snapshot that is not final. */
export const bypassSnapshotsOnce = () => {
  manifest = null
  bypass = true
  try {
    host.session.set(BYPASS_KEY, '1')
  } catch {
    // Storage blocked: this load still bypasses.
  }
}

/** A load or refresh begins where no page does (src/native/session): the manifest is read again for it. */
export const beginSnapshots = () => {
  manifest = null
  // A clear's mark, still in the session, holds for this one.
  bypass = false
}

const readManifest = async (): Promise<SnapManifest | null> => {
  if (host.site === null) return null
  try {
    // Read once: the load after a clear bypasses, and the one after that does not.
    if (host.session.get(BYPASS_KEY)) {
      host.session.remove(BYPASS_KEY)
      bypass = true
    }
  } catch {
    // Storage blocked: no flag to read.
  }
  try {
    // Revalidated each load (a 304 is a few hundred bytes); the files it names carry their hash in the address.
    const res = await fetch(`${host.site}${MANIFEST}`, { cache: 'no-cache' })
    if (!res.ok) return null
    const m = (await res.json()) as SnapManifest
    return m && m.v === 1 && m.files && typeof m.files === 'object' ? m : null
  } catch {
    return null
  }
}
const loadManifest = (): Promise<SnapManifest | null> => {
  if (manifest) return manifest
  const p = readManifest().then((m) => {
    // One that could not be read is asked for again by whoever needs it next.
    if (!m && manifest === p) manifest = null
    return m
  })
  return (manifest = p)
}

/**
 * The snapshot of a Sleeper URL, if there is one fresh enough for the app's `ttlMs`: its payload (already cut; `cut` when
 * by this app's own cuts, so that they would change nothing), its text, its hash, and the time to keep it with. That time is when it was fetched from Sleeper, except for a final payload, which
 * no longer changes and so is as current as Sleeper's own (kept as of now, it is not downloaded again on every load).
 */
export const snapshotFor = async (url: string, kind: SnapKind, ttlMs: number): Promise<{ raw: unknown; text: string; cut: boolean; hash: string; at: number } | null> => {
  if (!url.startsWith(`${SLEEPER}/`)) return null
  const m = await loadManifest()
  const e = m?.files[url.slice(SLEEPER.length)]
  if (!e || typeof e.file !== 'string' || !e.file.startsWith('/data/') || !(e.trimVersion <= TRIM_VERSION)) return null
  const age = Date.now() - e.fetchedAt
  const fresh = e.final ? age < FINAL_TRUST : !bypass && age >= 0 && age < Math.min(ttlMs, KIND_MAX[kind])
  if (!fresh) return null
  try {
    const res = await fetch(`${host.site}${e.file}?h=${e.hash}`)
    if (!res.ok) return null
    const text = await res.text()
    // A later deploy can have replaced the file this load's manifest describes (Pages ignores the query): the body
    // must be the one the manifest names, or the manifest is read again next time and this read goes to Sleeper.
    if ((await host.digest('SHA-1', text)) !== e.hash) {
      manifest = null
      return null
    }
    return { raw: JSON.parse(text) as unknown, text, cut: e.trimVersion === TRIM_VERSION, hash: e.hash, at: e.final ? Date.now() : e.fetchedAt }
  } catch {
    return null
  }
}
