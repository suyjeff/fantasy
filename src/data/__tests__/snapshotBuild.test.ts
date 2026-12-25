import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SnapManifest } from '../snapshots'
import { build, PLAYERS_EVERY, plan, REVERIFY_AFTER, REVERIFY_PER_RUN } from '../../../scripts/snapshot/build.mts'
import { TRIM_VERSION, trimPlayers, trimProjectionLines, trimSeasonGames, trimWeekStats } from '../sleeperTrim'

// scripts/snapshot/build.mts against a mocked Sleeper and a mocked deployed site: what it snapshots, how it checks it,
// and that a failure keeps the deployed copy rather than publishing junk.

const NOW = Date.parse('2026-12-10T12:00:00Z')
const HOUR = 3_600_000
const SITE = 'https://site.test'
const SLEEPER = 'https://sleeper.test'
const STATE = { season: '2026', week: 4, season_type: 'regular' }

const players = Object.fromEntries(Array.from({ length: 1200 }, (_, i) => [`p${i}`, { player_id: `p${i}`, full_name: `P ${i}`, position: 'WR', fantasy_positions: ['WR'], team: 'NYJ', active: true, college: 'X' }]))
const week = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`p${i}`, { gp: 1, rec: 3, rec_yd: 40 + i, pos_rank_ppr: i }]))
const proj = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`p${i}`, { rec: 4, pts_ppr: 10 + i, adp_ppr: 3 }]))
const season = Object.fromEntries(Array.from({ length: 150 }, (_, i) => [`p${i}`, { gp: 12, rec_yd: 900 }]))

let sleeper: (path: string) => Response
let deployed: Map<string, string>
let calls: string[]
let dir: string

const json = (b: unknown, status = 200) => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status })
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')
const sleeperBody = (path: string): Response => {
  if (path === '/v1/state/nfl') return json(STATE)
  if (path === '/v1/players/nfl') return json(players)
  if (/^\/v1\/stats\/nfl\/regular\/\d{4}\/\d+$/.test(path)) return json(week)
  if (/^\/v1\/projections\//.test(path)) return json(proj)
  if (/^\/v1\/stats\/nfl\/regular\/\d{4}$/.test(path)) return json(season)
  return json(null, 404)
}
/** A deployed site holding `entries` (Sleeper path → body, fetchedAt, final). */
const deploy = (entries: Record<string, { file: string; body: unknown; fetchedAt: number; final: boolean; trim: string }>) => {
  const files: SnapManifest['files'] = {}
  for (const [path, e] of Object.entries(entries)) {
    const body = JSON.stringify(e.body)
    deployed.set(e.file, body)
    files[path] = { file: e.file, fetchedAt: e.fetchedAt, final: e.final, trim: e.trim, trimVersion: TRIM_VERSION, bytes: body.length, hash: sha1(body) }
  }
  deployed.set('/data/manifest.json', JSON.stringify({ v: 1, builtAt: NOW - HOUR, files }))
}
const run = (previous: string | null = SITE) => build({ outDir: dir, origin: SLEEPER, previous, now: () => NOW, pauseMs: 0 })
const read = async (file: string) => JSON.parse(await readFile(join(dir, file.replace(/^\/data\//, '')), 'utf8')) as unknown
const sleeperCalls = () => calls.filter((u) => u.startsWith(SLEEPER)).map((u) => u.slice(SLEEPER.length))

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'snap-'))
  deployed = new Map()
  calls = []
  sleeper = sleeperBody
  vi.stubGlobal('fetch', async (input: string) => {
    calls.push(input)
    if (input.startsWith(SLEEPER)) return sleeper(input.slice(SLEEPER.length))
    const path = input.slice(SITE.length).split('?')[0] ?? ''
    const body = deployed.get(path)
    return body === undefined ? json('not found', 404) : json(body)
  })
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(dir, { recursive: true, force: true })
})

describe('the snapshot producer', () => {
  it('plans the settled and slow payloads only: finished weeks final, last week and the weeks ahead not', () => {
    const jobs = plan({ season: '2026', week: 13, season_type: 'regular' })
    const of = (re: RegExp) => jobs.filter((j) => re.test(j.path))
    expect(of(/players/)).toHaveLength(1)
    expect(of(/\/stats\/nfl\/regular\/2026\/\d+$/).map((j) => [j.path.split('/').pop(), j.final])).toEqual(Array.from({ length: 12 }, (_, i) => [String(i + 1), i + 1 < 12]))
    // Never the week being played.
    expect(of(/\/stats\/nfl\/regular\/2026\/13$/)).toEqual([])
    expect(of(/projections/).filter((j) => j.final)).toHaveLength(12)
    expect(of(/projections/)).toHaveLength(18)
    expect(of(/\/stats\/nfl\/regular\/\d{4}$/).map((j) => j.path)).toEqual(['/v1/stats/nfl/regular/2025', '/v1/stats/nfl/regular/2024'])
    // Before the season: last season's weeks as the app's proxy.
    expect(plan({ season: '2027', week: 1, season_type: 'pre' }).filter((j) => /regular\/2026\/\d+$/.test(j.path))).toHaveLength(18)
    expect(plan({})).toEqual([])
  })

  it('writes each payload cut, and a manifest with when it was fetched, its size and hash', async () => {
    const m = await run(null)
    expect(Object.keys(m.files)).toHaveLength(1 + 3 + 18 + 2)
    expect(await read('/data/players.json')).toEqual(trimPlayers(players))
    expect(await read('/data/2026/stats/2.json')).toEqual(trimWeekStats(week))
    expect(await read('/data/2026/proj/9.json')).toEqual(trimProjectionLines(proj))
    expect(await read('/data/2025/gp.json')).toEqual(trimSeasonGames(season))
    const e = m.files['/v1/stats/nfl/regular/2026/2']
    expect(e).toMatchObject({ file: '/data/2026/stats/2.json', fetchedAt: NOW, final: true, trim: 'stats', trimVersion: TRIM_VERSION })
    const body = await readFile(join(dir, '2026/stats/2.json'), 'utf8')
    expect(e?.hash).toBe(sha1(body))
    expect(e?.bytes).toBe(body.length)
    expect(m.files['/v1/stats/nfl/regular/2026/3']?.final).toBe(false)
    expect(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))).toEqual(m)
  })

  it('keeps the deployed copy when Sleeper sends junk or fails, and leaves out what it has no copy of', async () => {
    deploy({ '/v1/players/nfl': { file: '/data/players.json', body: trimPlayers(players), fetchedAt: NOW - 13 * HOUR, final: false, trim: 'players' } })
    sleeper = (path) => (path === '/v1/players/nfl' ? json({}) : path.startsWith('/v1/projections/') ? json('down', 503) : sleeperBody(path))
    const m = await run()
    // Junk: the deployed copy, as old as it is.
    expect(m.files['/v1/players/nfl']?.fetchedAt).toBe(NOW - 13 * HOUR)
    expect(await read('/data/players.json')).toEqual(trimPlayers(players))
    // Failed with nothing deployed: left out, and the app reads Sleeper.
    expect(Object.keys(m.files).some((p) => p.startsWith('/v1/projections/'))).toBe(false)
  })

  it('refuses a payload that collapsed against the deployed copy', async () => {
    const full = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`p${i}`, { gp: 1, rec: 3, rec_yd: 40 + i, rec_td: 1, rush_yd: 5 }]))
    deploy({ '/v1/stats/nfl/regular/2026/3': { file: '/data/2026/stats/3.json', body: trimWeekStats(full), fetchedAt: NOW - 3 * HOUR, final: false, trim: 'stats' } })
    // Enough lines to pass the floor, but a fraction of last time's: half the week's box scores went missing.
    const small = Object.fromEntries(Array.from({ length: 55 }, (_, i) => [`p${i}`, { gp: 1 }]))
    sleeper = (path) => (path === '/v1/stats/nfl/regular/2026/3' ? json(small) : sleeperBody(path))
    const m = await run()
    expect(m.files['/v1/stats/nfl/regular/2026/3']?.fetchedAt).toBe(NOW - 3 * HOUR)
  })

  it('carries final payloads over from the deployed site without asking Sleeper, and pulls the directory at most twice a day', async () => {
    deploy({
      '/v1/stats/nfl/regular/2026/1': { file: '/data/2026/stats/1.json', body: trimWeekStats(week), fetchedAt: NOW - 5 * 24 * HOUR, final: true, trim: 'stats' },
      '/v1/stats/nfl/regular/2025': { file: '/data/2025/gp.json', body: trimSeasonGames(season), fetchedAt: NOW - 6 * 24 * HOUR, final: true, trim: 'gp' },
      '/v1/players/nfl': { file: '/data/players.json', body: trimPlayers(players), fetchedAt: NOW - PLAYERS_EVERY + HOUR, final: false, trim: 'players' },
    })
    const m = await run()
    expect(sleeperCalls()).not.toContain('/v1/stats/nfl/regular/2026/1')
    expect(sleeperCalls()).not.toContain('/v1/stats/nfl/regular/2025')
    expect(sleeperCalls()).not.toContain('/v1/players/nfl')
    expect(m.files['/v1/stats/nfl/regular/2026/1']?.fetchedAt).toBe(NOW - 5 * 24 * HOUR)
    // A deployed copy that does not match its hash is not carried over.
    deployed.set('/data/2025/gp.json', '{"tampered":1}')
    calls = []
    await run()
    expect(sleeperCalls()).toContain('/v1/stats/nfl/regular/2025')
  })

  it('asks Sleeper one request at a time, the directory once, with its own user agent', async () => {
    const seen: (string | null)[] = []
    let open = 0
    let most = 0
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
      calls.push(input)
      open++
      most = Math.max(most, open)
      seen.push(new Headers(init?.headers).get('user-agent'))
      await new Promise((r) => setTimeout(r, 1))
      open--
      return sleeperBody(input.slice(SLEEPER.length))
    })
    await run(null)
    expect(most).toBe(1)
    expect(sleeperCalls().filter((p) => p === '/v1/players/nfl')).toHaveLength(1)
    expect(new Set(seen)).toEqual(new Set(['ff-snapshot (+https://ff.sujeff.com)']))
  })

  it('marks nothing final in the off-season or for a state it does not know (finding 3)', () => {
    for (const season_type of ['off', 'weird', undefined]) {
      const jobs = plan({ season: '2027', week: 0, season_type })
      expect(jobs.filter((j) => j.final), String(season_type)).toEqual([])
      expect(jobs.map((j) => j.path)).toEqual(['/v1/players/nfl', '/v1/stats/nfl/regular/2026', '/v1/stats/nfl/regular/2025'])
    }
  })

  it('drops a carried-over final when this plan no longer calls the payload final', async () => {
    // A week 3 captured as final by an earlier (wrong) plan; this state says week 3 is last week, not yet final.
    deploy({ '/v1/stats/nfl/regular/2026/3': { file: '/data/2026/stats/3.json', body: trimWeekStats(week), fetchedAt: NOW - HOUR, final: true, trim: 'stats' } })
    const m = await run()
    expect(sleeperCalls()).toContain('/v1/stats/nfl/regular/2026/3')
    expect(m.files['/v1/stats/nfl/regular/2026/3']).toMatchObject({ final: false, fetchedAt: NOW })
    // And with Sleeper down it keeps the copy, no longer final.
    sleeper = (path) => (path === '/v1/stats/nfl/regular/2026/3' ? json('down', 503) : sleeperBody(path))
    const down = await run()
    expect(down.files['/v1/stats/nfl/regular/2026/3']).toMatchObject({ final: false, fetchedAt: NOW - HOUR })
  })

  it('fetches the oldest few finals again after a week, replacing them only when the new copy passes (finding 4)', async () => {
    const old = (i: number) => NOW - REVERIFY_AFTER - (i + 1) * HOUR
    deploy(
      Object.fromEntries(
        Array.from({ length: 6 }, (_, i) => [`/v1/projections/nfl/regular/2026/${i + 1}`, { file: `/data/2026/proj/${i + 1}.json`, body: trimProjectionLines(proj), fetchedAt: old(i), final: true, trim: 'proj' }]),
      ),
    )
    // Week 10: weeks 1-9 are final. The 2nd-oldest's fresh copy fails its shape: it keeps the old one.
    sleeper = (path) => (path === '/v1/state/nfl' ? json({ season: '2026', week: 10, season_type: 'regular' }) : path === '/v1/projections/nfl/regular/2026/5' ? json({}) : sleeperBody(path))
    const m = await run()
    const asked = sleeperCalls().filter((p) => /projections\/nfl\/regular\/2026\/[1-6]$/.test(p))
    expect(asked).toHaveLength(REVERIFY_PER_RUN)
    expect(asked).toEqual(['/v1/projections/nfl/regular/2026/3', '/v1/projections/nfl/regular/2026/4', '/v1/projections/nfl/regular/2026/5', '/v1/projections/nfl/regular/2026/6'])
    expect(m.files['/v1/projections/nfl/regular/2026/6']?.fetchedAt).toBe(NOW)
    expect(m.files['/v1/projections/nfl/regular/2026/5']?.fetchedAt).toBe(old(4))
    expect(m.files['/v1/projections/nfl/regular/2026/1']?.fetchedAt).toBe(old(0))
  })

  it('without the NFL state, carries the deployed snapshots over as they are', async () => {
    deploy({ '/v1/players/nfl': { file: '/data/players.json', body: trimPlayers(players), fetchedAt: NOW - 30 * HOUR, final: false, trim: 'players' } })
    sleeper = (path) => (path === '/v1/state/nfl' ? json('down', 503) : sleeperBody(path))
    const m = await run()
    expect(Object.keys(m.files)).toEqual(['/v1/players/nfl'])
    expect(m.files['/v1/players/nfl']?.fetchedAt).toBe(NOW - 30 * HOUR)
  })
})
