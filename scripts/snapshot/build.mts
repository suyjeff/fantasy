// Snapshots of Sleeper's heavy, settled payloads for the site to publish under /data/ (read by src/data/snapshots.ts): the
// player directory, each finished week's stats, past seasons' games played, and the season's projections, each cut
// with the app's own cut (src/data/sleeperTrim) and listed in /data/manifest.json with when it was fetched from Sleeper.
// The deploy workflow runs it before the build, every few hours (.github/workflows/deploy.yml); nothing it writes is
// committed.
//
//   node --experimental-strip-types scripts/snapshot/build.mts [--out public/data] [--previous https://ff.sujeff.com]
//
// Polite to Sleeper: one request at a time with a pause between, a user agent, the player directory pulled at most
// every PLAYERS_EVERY, and a final payload (a finished week, a past season) carried over from the deployed site
// rather than fetched again, except the oldest few past REVERIFY_AFTER each run. A fetch that fails, or a payload that fails its shape (too few players or lines, or far
// smaller than the copy it would replace), keeps the deployed copy, so a Sleeper blip never publishes junk; with no
// deployed copy, the address is left out and the app reads Sleeper for it.

import { createHash } from 'node:crypto'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { TRIM_VERSION, TRIMS, type TrimName } from '../../src/data/sleeperTrim.ts'

export type Entry = { file: string; fetchedAt: number; final: boolean; trim: string; trimVersion: number; bytes: number; hash: string }
export type Manifest = { v: 1; builtAt: number; files: Record<string, Entry> }
export type NflState = { season?: string; week?: number | string; season_type?: string }

/** One snapshot to make: Sleeper's path, the file on the site, its cut, whether it is final, and its least size. */
export type Job = { path: string; file: string; trim: TrimName; final: boolean; min: number; reuseFor?: number }

const HOUR = 60 * 60_000
/** The player directory is pulled at most this often (Sleeper asks for about daily); between pulls the last is kept. */
export const PLAYERS_EVERY = 12 * HOUR
/** Final payloads older than this are fetched again (a few a run), and replace the old only if they pass. */
export const REVERIFY_AFTER = 7 * 24 * HOUR
export const REVERIFY_PER_RUN = 4
/** A payload under this share of the copy it would replace has collapsed, not shrunk. */
export const SHRINK = 0.25
const UA = 'ff-snapshot (+https://ff.sujeff.com)'

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')
const size = (v: unknown) => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : -1)

/**
 * What to snapshot for the NFL's state: settled weeks final, the weeks ahead's projections not. Only a state that says
 * which weeks are settled (the regular season, the playoffs, the preseason) marks anything final; in the off-season
 * (or an unknown type) `season` may name either year, so only the directory and past seasons' games are snapshotted,
 * none of it final.
 */
export const plan = (state: NflState): Job[] => {
  const season = Number(state.season)
  const week = Number(state.week)
  if (!Number.isFinite(season) || season < 2000) return []
  const type = state.season_type ?? ''
  const jobs: Job[] = [{ path: '/v1/players/nfl', file: '/data/players.json', trim: 'players', final: false, min: 1000, reuseFor: PLAYERS_EVERY }]
  const gp = (final: boolean) => {
    for (const s of [season - 1, season - 2]) jobs.push({ path: `/v1/stats/nfl/regular/${s}`, file: `/data/${s}/gp.json`, trim: 'gp', final, min: 100 })
  }
  if (type !== 'regular' && type !== 'post' && type !== 'pre') {
    gp(false)
    return jobs
  }
  // Weeks of this season played to the end: all of them in the playoffs, none before the season.
  const played = type === 'regular' ? Math.max(0, Math.min(18, week - 1)) : type === 'pre' ? 0 : 18
  // Last week's stats can still move with stat corrections; earlier weeks are final.
  for (let w = 1; w <= played; w++) jobs.push({ path: `/v1/stats/nfl/regular/${season}/${w}`, file: `/data/${season}/stats/${w}.json`, trim: 'stats', final: w < played || type !== 'regular', min: 50 })
  // Projections: a played week's are frozen; the weeks ahead move with every report. Far weeks may be thin.
  for (let w = 1; w <= 18; w++) {
    if (w > played && type !== 'regular' && type !== 'pre') break
    jobs.push({ path: `/v1/projections/nfl/regular/${season}/${w}`, file: `/data/${season}/proj/${w}.json`, trim: 'proj', final: w <= played, min: w <= Math.max(played, week) + 2 ? 50 : 0 })
  }
  gp(true)
  // Before the season the app reads last season's weeks as a proxy for player value.
  if (played === 0) for (let w = 1; w <= 18; w++) jobs.push({ path: `/v1/stats/nfl/regular/${season - 1}/${w}`, file: `/data/${season - 1}/stats/${w}.json`, trim: 'stats', final: true, min: 50 })
  return jobs
}

/** A cut payload worth publishing: its shape, and no collapse against the deployed copy. */
export const keeps = (job: Job, cut: unknown, body: string, prev?: Entry) => {
  const n = size(cut)
  if (n < job.min || n < 0) return false
  if (prev && prev.trim === job.trim && body.length < SHRINK * prev.bytes) return false
  return true
}

export type BuildOpts = {
  outDir: string
  /** Sleeper's API. */
  origin?: string
  /** The deployed site, whose /data/ holds the previous snapshots; null for none. */
  previous?: string | null
  now?: () => number
  /** Milliseconds between two requests to Sleeper. */
  pauseMs?: number
  log?: (line: string) => void
}

export const build = async (o: BuildOpts): Promise<Manifest> => {
  const origin = o.origin ?? 'https://api.sleeper.app'
  const now = o.now ?? Date.now
  const log = o.log ?? (() => {})
  const pause = () => new Promise((r) => setTimeout(r, o.pauseMs ?? 250))
  const getText = async (url: string) => {
    const res = await fetch(url, { headers: { accept: 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`${res.status} for ${url}`)
    return res.text()
  }
  const sleeper = async (path: string) => {
    const text = await getText(origin + path)
    await pause()
    return JSON.parse(text) as unknown
  }

  // The deployed snapshots: what a failure falls back to, and what a final payload is carried over from.
  let prev: Manifest | null = null
  if (o.previous) {
    try {
      const m = JSON.parse(await getText(`${o.previous}/data/manifest.json`)) as Manifest
      if (m?.v === 1 && m.files) prev = m
    } catch (e) {
      log(`no previous manifest: ${(e as Error).message}`)
    }
  }
  /** The deployed copy of `path`, if it is there and reads as it says (its hash). */
  const deployed = async (path: string): Promise<{ entry: Entry; body: string } | null> => {
    const entry = prev?.files[path]
    if (!entry || !o.previous || entry.trimVersion > TRIM_VERSION) return null
    try {
      const body = await getText(`${o.previous}${entry.file}?h=${entry.hash}`)
      return sha1(body) === entry.hash ? { entry, body } : null
    } catch {
      return null
    }
  }

  let state: NflState | null = null
  try {
    state = (await sleeper('/v1/state/nfl')) as NflState
  } catch (e) {
    log(`no NFL state: ${(e as Error).message}`)
  }
  // Without the state, the deployed snapshots are carried over as they are.
  const jobs: Job[] = state ? plan(state) : Object.entries(prev?.files ?? {}).map(([path, e]) => ({ path, file: e.file, trim: e.trim as TrimName, final: e.final, min: 0, reuseFor: Infinity }))

  await rm(o.outDir, { recursive: true, force: true })
  const files: Record<string, Entry> = {}
  const write = async (job: Job, body: string, entry: Omit<Entry, 'file' | 'bytes' | 'hash' | 'trim' | 'trimVersion'> & { trimVersion?: number }) => {
    const out = join(o.outDir, job.file.replace(/^\/data\//, ''))
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, body)
    files[job.path] = { file: job.file, trim: job.trim, trimVersion: entry.trimVersion ?? TRIM_VERSION, fetchedAt: entry.fetchedAt, final: entry.final, bytes: body.length, hash: sha1(body) }
  }

  // Finals are carried over, but the oldest few are fetched again each run, so a bad capture does not last.
  const recheck = new Set(
    jobs
      .filter((j) => j.final && prev?.files[j.path]?.final && now() - (prev.files[j.path]?.fetchedAt ?? 0) > REVERIFY_AFTER)
      .sort((a, b) => (prev?.files[a.path]?.fetchedAt ?? 0) - (prev?.files[b.path]?.fetchedAt ?? 0))
      .slice(0, REVERIFY_PER_RUN)
      .map((j) => j.path),
  )
  for (const job of jobs) {
    const before = prev?.files[job.path]
    // A final copy is carried over only while this plan still calls the payload final; the directory while it is young.
    const young = before && before.trimVersion === TRIM_VERSION && ((before.final && job.final && !recheck.has(job.path)) || (job.reuseFor !== undefined && now() - before.fetchedAt < job.reuseFor))
    if (young) {
      const kept = await deployed(job.path)
      if (kept) {
        await write(job, kept.body, { fetchedAt: kept.entry.fetchedAt, final: kept.entry.final && job.final, trimVersion: kept.entry.trimVersion })
        continue
      }
    }
    let why = ''
    try {
      const fetchedAt = now()
      const cut = TRIMS[job.trim]((await sleeper(job.path)) as never)
      const body = JSON.stringify(cut)
      if (keeps(job, cut, body, before)) {
        await write(job, body, { fetchedAt, final: job.final })
        log(`fetched ${job.path} (${body.length} bytes)`)
        continue
      }
      why = `failed its shape (${size(cut)} entries, ${body.length} bytes)`
    } catch (e) {
      why = (e as Error).message
    }
    // Sleeper failed or sent junk: the deployed copy, as old as it is (the app ignores it once too old).
    const kept = await deployed(job.path)
    if (kept) await write(job, kept.body, { fetchedAt: kept.entry.fetchedAt, final: kept.entry.final && job.final, trimVersion: kept.entry.trimVersion })
    log(`${job.path}: ${why}; ${kept ? 'kept the deployed copy' : 'left out'}`)
  }

  const manifest: Manifest = { v: 1, builtAt: now(), files }
  // Written last: a run that dies halfway publishes no manifest, and the app reads Sleeper for everything.
  await mkdir(o.outDir, { recursive: true })
  await writeFile(join(o.outDir, 'manifest.json'), JSON.stringify(manifest))
  return manifest
}

const arg = (name: string, fallback: string | null) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous = arg('previous', 'https://ff.sujeff.com')
  build({ outDir: arg('out', 'public/data') ?? 'public/data', origin: arg('origin', null) ?? undefined, previous: previous === 'none' ? null : previous, log: (l) => console.log(l) })
    .then((m) => console.log(`snapshot: ${Object.keys(m.files).length} files`))
    .catch((e) => {
      // Never fail the deploy over data: the site ships without snapshots and the app reads Sleeper.
      console.error(`snapshot failed: ${(e as Error).message}`)
    })
}
