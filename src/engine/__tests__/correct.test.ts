import { describe, expect, it } from 'vitest'
import type { PlayerMap, WeekStats } from '@/data/types'
import type { Consensus } from '../consensus'
import { adjustHorizon, buildSchedule } from '../context'
import { correctHorizon } from '../correct'

const P = (id: string, pos: string, team: string, age: number | null = 26): PlayerMap[string] => ({ id, name: id, pos, fpos: [pos], team, status: null, injury: null, age, exp: 4, depth: null })
const players: PlayerMap = Object.fromEntries(
  [P('qb', 'QB', 'KC'), P('rb', 'RB', 'KC'), P('wr1', 'WR', 'KC'), P('wr2', 'WR', 'KC'), P('te', 'TE', 'KC'), P('k', 'K', 'KC'), P('old', 'WR', 'LV', 33), P('young', 'WR', 'LV', 22), P('KC', 'DEF', 'KC', null), P('LV', 'DEF', 'LV', null)].map((p) => [p.id, p]),
)
const schedule = buildSchedule([
  { week: 9, home: 'KC', away: 'LV', date: '2026-11-05' },
  { week: 10, home: 'LV', away: 'KC', date: '2026-11-12' },
])
/** Half PPR points as receiving yards, so a line scores what it says in any league. */
const line = (pts: number) => ({ rec_yd: pts * 10 })
const pts = { qb: 20, rb: 14, wr1: 14, wr2: 10, te: 8, k: 8, old: 10, young: 10, KC: 7 }
const lines = (allowed: number): WeekStats => ({ ...Object.fromEntries(Object.entries(pts).map(([id, x]) => [id, line(x)])), KC: { pts_allow: 20, sack: 2 }, LV: { pts_allow: allowed, sack: 2 } })
const horizon = [
  { week: 9, pts: { ...pts }, weight: 1 },
  { week: 10, pts: { ...pts, wr2: 0 }, weight: 2 },
]
const ranks = (date: string, byId: Record<string, { weekRank?: number; posRank?: number }>): Consensus => ({
  date,
  matched: 1,
  byId: Object.fromEntries(Object.entries(byId).map(([id, r]) => [id, { rank: null, posRank: null, sd: null, best: null, worst: null, weekRank: null, ...r }])),
})
const run = (over: Partial<Parameters<typeof correctHorizon>[0]> = {}) => correctHorizon({ horizon, players, schedule, statLines: lines(22), consensus: null, ...over })

describe('correctHorizon', () => {
  it('pays a team’s players less when they add up to more than it is expected to score', () => {
    const high = run({ statLines: lines(28) })[0].pts
    const low = run({ statLines: lines(16) })[0].pts
    for (const id of ['qb', 'rb', 'wr1', 'wr2', 'te']) expect(low[id]).toBeLessThan(high[id])
  })

  it('leaves kickers, defenses, zeros and week weights alone', () => {
    const out = run()
    expect(out[0].pts.k).toBe(8)
    expect(out[0].pts.KC).toBe(7)
    expect(out[1].pts.wr2).toBe(0)
    expect(out.map((h) => h.weight)).toEqual([1, 2])
  })

  it('moves a player toward his rank, for the week it is about', () => {
    const at = (date: string, weekRank: number) => run({ consensus: ranks(date, { wr1: { weekRank } }) })[0].pts.wr1
    expect(at('2026-11-06', 3)).toBeGreaterThan(at('2026-11-06', 40))
    // Last Friday's list was about last week.
    expect(at('2026-10-30', 3)).toBe(at('2026-10-30', 40))
  })

  it('moves later weeks by age and rest-of-season rank', () => {
    const later = run()[1].pts
    expect(later.young).toBeGreaterThan(later.old)
    const at = (posRank: number) => run({ consensus: ranks('2026-10-30', { young: { posRank } }) })[1].pts.young
    expect(at(5)).toBeGreaterThan(at(60))
  })

  it('works in any scoring: a league that pays double moves by the same share', () => {
    const twice = horizon.map((h) => ({ ...h, pts: Object.fromEntries(Object.entries(h.pts).map(([id, x]) => [id, 2 * x])) }))
    const one = run()
    const two = run({ horizon: twice })
    for (const w of [0, 1]) for (const id of ['qb', 'rb', 'wr1', 'te', 'old']) expect(two[w].pts[id] / 2).toBeCloseTo(one[w].pts[id], 1)
  })

  it('adds no more to a spot start than to his usual week', () => {
    const spot = [horizon[0], ...[12, 3, 3].map((x, i) => ({ week: 10 + i, pts: { qb: x } }))]
    const out = run({ horizon: spot })
    expect(out[1].pts.qb - 12).toBeLessThan(2.5)
  })

  it('gives Sleeper’s numbers back without the stat lines, and week one as is without a schedule', () => {
    expect(run({ statLines: null })).toBe(horizon)
    expect(run({ schedule: null })[0].pts).toEqual(horizon[0].pts)
  })
})

describe('adjustHorizon on corrected weeks', () => {
  const sleeper = [15, 16, 17].map((week) => ({ week, pts: { wr1: 10 } }))
  const corrected = [7.8, 10, 10].map((x, i) => ({ week: 15 + i, pts: { wr1: x } }))
  const read = (injury: string | null) =>
    adjustHorizon({ horizon: corrected, sleeper, players: { wr1: { ...players.wr1, injury } }, availability: {}, schedule: null, playoffStart: 15 })

  it('still counts an injury tag when our correction, not Sleeper, took the week down', () => {
    const { horizon: out, context } = read('Questionable')
    expect(out[0].pts.wr1).toBeCloseTo(7.8 * 0.76, 1)
    expect(context.wr1.notes.some((n) => n.kind === 'status')).toBe(true)
  })

  it('does not call a playoff schedule tough because of our correction', () => {
    expect(read(null).context.wr1.notes.some((n) => n.kind === 'playoffs')).toBe(false)
  })
})
