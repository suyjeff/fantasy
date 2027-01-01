import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CacheScope } from '../sleeper'

// src/data/sleeper's cache: what a stale scope serves, when a refetch counts as a change, and one request for two readers.
describe('the API cache', () => {
  let mod: typeof import('../sleeper')
  let calls: string[]
  let body: unknown
  const scope = (stale = false): CacheScope => ({ stale, usedStale: false, changed: false })
  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
    calls = []
    body = { season: '2026', week: 14 }
    vi.stubGlobal('fetch', async (url: string) => {
      // The site publishes no snapshots here (src/data/snapshots): every read is Sleeper's.
      if (url.startsWith('/data/')) return { ok: false, status: 404, json: async () => null, text: async () => '' }
      calls.push(url)
      return { ok: true, text: async () => JSON.stringify(body) }
    })
    mod = await import('../sleeper')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('serves a copy within its time, and an old one only to a stale scope', async () => {
    await mod.getState()
    await mod.getState()
    expect(calls).toHaveLength(1)
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const s = scope(true)
    await mod.getState(s)
    expect(calls).toHaveLength(1)
    expect(s.usedStale).toBe(true)
    await mod.getState()
    expect(calls).toHaveLength(2)
  })

  it.each([
    ['matchups', (past: boolean) => mod.getMatchups('L', 14, past)],
    ['transactions', (past: boolean) => mod.getTransactions('L', 14, past)],
    ['a bracket', (past: boolean) => mod.getBracket('L', 'winners', past)],
    ['an ESPN week', async (past: boolean) => (await import('../espn')).getEspnWeek('1', '2026', 14, past)],
  ])('reads %s again once the week is final, however new the mid-game copy', async (_, get) => {
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      return { ok: true, headers: new Headers({ 'content-type': 'application/json' }), text: async () => JSON.stringify(body), json: async () => body }
    })
    body = [{ roster_id: 1, matchup_id: 1, points: 61.2 }]
    await get(false)
    await get(true)
    await get(true)
    expect(calls).toHaveLength(2)
  })

  it('reads a score the commissioner set as the score, for a load and for the live week', async () => {
    body = [
      { roster_id: 1, matchup_id: 1, points: 109.02, custom_points: 98.12000274658203 },
      { roster_id: 2, matchup_id: 1, points: 80, custom_points: 0 },
      { roster_id: 3, matchup_id: 2, points: 70, custom_points: null },
    ]
    const points = async (get: Promise<{ points: number }[]>) => (await get).map((m) => m.points)
    expect(await points(mod.getMatchups('L', 14, true))).toEqual([98.12, 0, 70])
    expect(await points(mod.getLiveMatchups('L', 14))).toEqual([98.12, 0, 70])
  })

  it('serves the final score, not the points of a copy fetched mid-game', async () => {
    vi.setSystemTime(new Date('2026-12-15T02:30:00Z'))
    body = [{ roster_id: 1, matchup_id: 1, points: 61.2 }]
    expect((await mod.getMatchups('L', 14, false))[0].points).toBe(61.2)
    body = [{ roster_id: 1, matchup_id: 1, points: 118.4 }]
    vi.setSystemTime(new Date('2026-12-15T14:00:00Z'))
    expect((await mod.getMatchups('L', 14, true))[0].points).toBe(118.4)
  })

  it("flags a change on the reading scope only when a response's fingerprint moves", async () => {
    const first = scope()
    await mod.getState(first)
    expect(first.changed).toBe(true)
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const same = scope()
    await mod.getState(same)
    expect(calls).toHaveLength(2)
    expect(same.changed).toBe(false)
    vi.setSystemTime(new Date('2026-12-10T14:00:00Z'))
    body = { season: '2026', week: 15 }
    const moved = scope()
    const other = scope()
    expect((await mod.getState(moved)).week).toBe(15)
    expect(moved.changed).toBe(true)
    expect(other.changed).toBe(false)
  })

  it('flags a change for every scope waiting on the same request', async () => {
    const a = scope()
    const b = scope()
    await Promise.all([mod.getState(a), mod.getState(b)])
    expect(calls).toHaveLength(1)
    expect(a.changed && b.changed).toBe(true)
  })

  it('carries the scope through a two-step request (the draft board)', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url)
      const out = url.endsWith('/drafts') ? [{ draft_id: 'D', status: 'complete', type: 'snake', start_time: 1 }] : [{ player_id: 'p1', pick_no: 1 }]
      return { ok: true, text: async () => JSON.stringify(out) }
    })
    await mod.getDraftBoard('L')
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'))
    const s = scope(true)
    expect((await mod.getDraftBoard('L', s))?.rank).toEqual({ p1: 1 })
    expect(calls).toHaveLength(2)
    expect(s.usedStale).toBe(true)
  })

  it('makes one request for two readings of one payload at once', async () => {
    body = { p1: { pts_ppr: 10, rec: 5 } }
    const [scored, lines] = await Promise.all([mod.getScoredProjections('L', '2026', 14, { rec: 1 }), mod.getWeekStatLines('2026', 14)])
    expect(calls).toHaveLength(1)
    expect(scored).toEqual({ p1: 5 })
    expect(Object.keys(lines)).toEqual(['p1'])
  })

  it('names the keys that changed, and when each copy served stale was fetched', async () => {
    await mod.getState()
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const drawn: CacheScope = { stale: true, usedStale: false, changed: false, staleAt: new Map() }
    await mod.getState(drawn)
    expect([...drawn.staleAt!]).toEqual([['https://api.sleeper.app/v1/state/nfl', new Date('2026-12-10T12:00:00Z').getTime()]])
    body = { season: '2026', week: 15 }
    const check: CacheScope = { usedStale: false, changed: false, changedKeys: new Set() }
    await mod.getState(check)
    expect([...check.changedKeys!]).toEqual(['https://api.sleeper.app/v1/state/nfl'])
  })

  it('downloads a week of projections once for every league that scores it', async () => {
    body = { p1: { pts_ppr: 10, rec: 5, adp_dd_ppr: 40 }, p2: { adp_dd_ppr: 300 } }
    const a = await mod.getScoredProjections('A', '2026', 14, { rec: 1 })
    const b = await mod.getScoredProjections('B', '2026', 14, { rec: 0.5 })
    const lines = await mod.getWeekStatLines('2026', 14)
    expect(calls).toHaveLength(1)
    expect(a).toEqual({ p1: 5 })
    expect(b).toEqual({ p1: 2.5 })
    expect(lines).toEqual({ p1: { pts_ppr: 10, rec: 5 } })
  })

  it('keeps a played week of projections for days, and a week ahead for hours', async () => {
    body = { p1: { rec: 5 } }
    await mod.getScoredProjections('A', '2026', 10, { rec: 1 }, false, undefined, true)
    await mod.getScoredProjections('A', '2026', 15, { rec: 1 }, true)
    expect(calls).toHaveLength(2)
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'))
    await mod.getScoredProjections('A', '2026', 10, { rec: 1 }, false, undefined, true)
    expect(calls).toHaveLength(2)
    await mod.getScoredProjections('A', '2026', 15, { rec: 1 }, true)
    expect(calls).toHaveLength(3)
  })

  it("scores a played week again at once when the league's scoring changes, from the lines it already has", async () => {
    body = { p1: { rec: 5 } }
    expect(await mod.getScoredProjections('A', '2026', 10, { rec: 1 }, false, undefined, true)).toEqual({ p1: 5 })
    expect(await mod.getScoredProjections('A', '2026', 10, { rec: 0.5 }, false, undefined, true)).toEqual({ p1: 2.5 })
    expect(calls).toHaveLength(1)
  })

  it('keeps only what the value model reads of a week of stats', async () => {
    body = { p1: { gp: 1, rec: 5, rec_yd: 50, pts_ppr: 10, pos_rank_ppr: 3, rec_lng: 22, tm_off_snp: 60, off_snp: 40 }, p2: { gp: 0, tm_off_snp: 60 }, p3: { gms_active: 1 } }
    expect(await mod.getWeekStats('2026', 9)).toEqual({ p1: { gp: 1, rec: 5, rec_yd: 50, tm_off_snp: 60, off_snp: 40 } })
  })

  it('reads nothing back after a clear', async () => {
    await mod.getState()
    mod.clearFantasyCache()
    await mod.getState()
    expect(calls).toHaveLength(2)
  })
})
