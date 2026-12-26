// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TRIM_VERSION, trimPlayers, trimWeekStats } from '../sleeperTrim'
import type { CacheScope } from '../sleeper'
import type { SnapEntry } from '../snapshots'

// src/data/sleeper reading the site's snapshots (src/data/snapshots, /data/manifest.json): a fresh one same-origin, anything
// else from Sleeper, and each kept with the time it was fetched from Sleeper.

const NOW = Date.parse('2026-12-10T12:00:00Z')
const HOUR = 3_600_000
const players = {
  '4034': { player_id: '4034', full_name: 'Christian McCaffrey', position: 'RB', fantasy_positions: ['RB'], team: 'SF', active: true, college: 'Stanford' },
  '9999': { player_id: '9999', full_name: 'Retired', position: 'QB', fantasy_positions: ['QB'], team: null, active: false },
}
const week = { '4034': { gp: 1, rush_yd: 101, pts_ppr: 24.1, pos_rank_ppr: 2 }, '17': { gp: 0 } }
const proj = { '4034': { rush_yd: 88, pts_ppr: 19 } }

let files: Record<string, SnapEntry>
let bodies: Record<string, unknown>
let calls: string[]
let manifestStatus = 200
let fileFails = false

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')
/** An entry whose hash is that of the body served for it (set once the bodies are). */
const entry = (file: string, fetchedAt: number, final: boolean, trim: string, over: Partial<SnapEntry> = {}): SnapEntry => ({ file, fetchedAt, final, trim, trimVersion: TRIM_VERSION, bytes: 1, hash: '', ...over })
const hashed = () => {
  for (const e of Object.values(files)) if (!e.hash) e.hash = sha1(JSON.stringify(bodies[e.file]))
}

let mod: typeof import('../sleeper')
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  calls = []
  manifestStatus = 200
  fileFails = false
  files = {
    '/v1/players/nfl': entry('/data/players.json', NOW - 2 * HOUR, false, 'players'),
    '/v1/stats/nfl/regular/2026/3': entry('/data/2026/stats/3.json', NOW - 10 * 24 * HOUR, true, 'stats'),
    '/v1/stats/nfl/regular/2026/14': entry('/data/2026/stats/14.json', NOW - HOUR, false, 'stats'),
    '/v1/projections/nfl/regular/2026/15': entry('/data/2026/proj/15.json', NOW - HOUR, false, 'proj'),
  }
  bodies = { '/data/players.json': trimPlayers(players), '/data/2026/stats/3.json': trimWeekStats(week), '/data/2026/stats/14.json': {}, '/data/2026/proj/15.json': proj }
  hashed()
  vi.stubGlobal('fetch', async (input: string) => {
    calls.push(input)
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (input === '/data/manifest.json') {
      hashed()
      return manifestStatus === 200 ? json({ v: 1, builtAt: NOW, files }) : json(null, manifestStatus)
    }
    if (input.startsWith('/data/')) {
      if (fileFails) throw new TypeError('Failed to fetch')
      return json(bodies[input.split('?')[0] ?? ''])
    }
    const p = new URL(input).pathname
    if (p === '/v1/players/nfl') return json(players)
    if (p.startsWith('/v1/stats/')) return json(week)
    if (p.startsWith('/v1/projections/')) return json(proj)
    return json(null, 404)
  })
  vi.resetModules()
  mod = await import('../sleeper')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const sleeperCalls = () => calls.filter((u) => u.startsWith('https://api.sleeper.app'))

describe('reading snapshots', () => {
  it('reads a fresh player directory from the site, not Sleeper, and the app reads it as the raw one', async () => {
    const viaSnap = await mod.getPlayers()
    expect(calls).toEqual(['/data/manifest.json', `/data/players.json?h=${files['/v1/players/nfl']?.hash}`])
    vi.resetModules()
    manifestStatus = 404
    const direct = await (await import('../sleeper')).getPlayers()
    expect(JSON.stringify(viaSnap)).toBe(JSON.stringify(direct))
  })

  it('keeps a snapshot with the time it was fetched from Sleeper, so it expires when a direct read would', async () => {
    // Fetched 2 hours ago against a 24-hour time: due again 22 hours from now, not 24.
    await mod.getPlayers()
    vi.setSystemTime(NOW + 21 * HOUR)
    calls = []
    await mod.getPlayers()
    expect(calls).toEqual([])
    vi.setSystemTime(NOW + 23 * HOUR)
    await mod.getPlayers()
    // The snapshot is now 25 hours old: Sleeper.
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/players/nfl'])
  })

  it('reads Sleeper for a snapshot older than its freshness rule', async () => {
    files['/v1/players/nfl'] = entry('/data/players.json', NOW - 25 * HOUR, false, 'players')
    files['/v1/projections/nfl/regular/2026/15'] = entry('/data/2026/proj/15.json', NOW - 4 * HOUR, false, 'proj')
    await mod.getPlayers()
    await mod.getWeekStatLines('2026', 15)
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/players/nfl', 'https://api.sleeper.app/v1/projections/nfl/regular/2026/15'])
  })

  it('uses a projection snapshot within the app’s own time for it', async () => {
    await mod.getWeekStatLines('2026', 15)
    expect(sleeperCalls()).toEqual([])
  })

  it('reads a finished week from its snapshot however old, and keeps it as current', async () => {
    const scope: CacheScope = { usedStale: false, changed: false, staleAt: new Map() }
    expect(await mod.getWeekStats('2026', 3, scope)).toEqual(trimWeekStats(week))
    expect(sleeperCalls()).toEqual([])
    expect(scope.usedStale).toBe(false)
    // Final: kept as of now, so the next load reads it from the app's own cache.
    vi.setSystemTime(NOW + 23 * HOUR)
    calls = []
    await mod.getWeekStats('2026', 3)
    expect(calls).toEqual([])
  })

  it('never reads the week being played from a snapshot, even one the manifest lists', async () => {
    await mod.getWeekActuals('1', '2026', 14, {}, false)
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/stats/nfl/regular/2026/14'])
    expect(calls.some((u) => u.startsWith('/data/2026/stats/14'))).toBe(false)
  })

  it.each([
    ['no manifest', () => (manifestStatus = 404)],
    ['a file that cannot be fetched', () => (fileFails = true)],
    ['a cut ahead of this app', () => (files['/v1/players/nfl'] = entry('/data/players.json', NOW, false, 'players', { trimVersion: TRIM_VERSION + 1 }))],
    ['no entry', () => delete files['/v1/players/nfl']],
    ['an entry outside /data', () => (files['/v1/players/nfl'] = entry('https://evil.example/p.json', NOW, false, 'players'))],
  ])('reads Sleeper on %s', async (_, set) => {
    set()
    await mod.getPlayers()
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/players/nfl'])
  })

  it('keeps scored projections and stat lines no fresher than the snapshot lines they come from (finding 2)', async () => {
    await mod.getScoredProjections('L', '2026', 15, { pts_ppr: 1 }, true)
    await mod.getWeekStatLines('2026', 15)
    expect(sleeperCalls()).toEqual([])
    // The lines were fetched an hour before: at 2.5 hours they are 3.5 hours old, past the 3-hour time.
    vi.setSystemTime(NOW + 2.5 * HOUR)
    await mod.getScoredProjections('L', '2026', 15, { pts_ppr: 1 }, true)
    await mod.getWeekStatLines('2026', 15)
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/projections/nfl/regular/2026/15'])
  })

  it('trusts a final snapshot for 14 days, then reads Sleeper (finding 4)', async () => {
    files['/v1/stats/nfl/regular/2026/3'] = entry('/data/2026/stats/3.json', NOW - 15 * 24 * HOUR, true, 'stats')
    await mod.getWeekStats('2026', 3)
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/stats/nfl/regular/2026/3'])
  })

  it('reads Sleeper when a file does not match its manifest, and reads the manifest again (finding 5)', async () => {
    bodies['/data/players.json'] = { replaced: { player_id: 'x' } }
    await mod.getPlayers()
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/players/nfl'])
    await mod.getWeekStats('2026', 3)
    expect(calls.filter((u) => u === '/data/manifest.json')).toHaveLength(2)
  })

  it('after "Clear cache and reload", the next load reads Sleeper for all but finals, and the one after uses snapshots (finding 6)', async () => {
    mod.clearFantasyCache()
    vi.resetModules()
    const next = await import('../sleeper')
    await next.getPlayers()
    await next.getWeekStats('2026', 3)
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/players/nfl'])
    vi.resetModules()
    const after = await import('../sleeper')
    calls = []
    vi.setSystemTime(NOW + 1_000)
    // A fresh module is a fresh load (no IndexedDB here): the flag was read once, so snapshots serve again.
    await after.getWeekStatLines('2026', 15)
    expect(sleeperCalls()).toEqual([])
  })

  it('asks for the manifest again after it could not be read', async () => {
    manifestStatus = 503
    await mod.getPlayers()
    manifestStatus = 200
    await mod.getWeekStats('2026', 3)
    expect(sleeperCalls()).toEqual(['https://api.sleeper.app/v1/players/nfl'])
  })

  it('reads the manifest once a load', async () => {
    await mod.getPlayers()
    await mod.getWeekStats('2026', 3)
    await mod.getWeekStatLines('2026', 15)
    expect(calls.filter((u) => u === '/data/manifest.json')).toHaveLength(1)
  })
})
