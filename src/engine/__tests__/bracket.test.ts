import { describe, expect, it } from 'vitest'
import { buildBracket, currentRound, isUpset, lastDoneRound, projectBracket, standingOf, type BracketInput } from '../bracket'
import { readBracketView, whoIsIn } from '../bracketView'
import { boardOrder, firstColumn } from '@/shared/ui/playoffs/BracketBoard'
import { bracketOrder as order, bracketPoints as points } from '@/__tests__/builders'
import fx from '@/__tests__/fixtures/bracket2025.json'

// The 2025 season of a real 12-team league: six make it, the top two (by division) on a bye, a toilet bowl for the rest.
const rounds = [[15], [16], [17]]
const base = (over: Partial<BracketInput> = {}): BracketInput => ({ kind: 'winners', sleeper: fx.winners, order, nPlayoff: 6, rounds, points, clock: { week: 99, started: true }, ...over })

describe('bracket', () => {
  it('seeds division winners first', () => {
    expect(order.slice(0, 6)).toEqual([9, 5, 7, 12, 10, 8])
  })

  it('reads a finished season: champion, byes, results', () => {
    const b = buildBracket(base())!
    expect(b.source).toBe('sleeper')
    expect(b.champion).toBe(7)
    expect(b.runnerUp).toBe(12)
    expect(b.byes.sort()).toEqual([5, 9])
    expect(b.rounds.map((r) => r.name)).toEqual(['Quarterfinals', 'Semifinals', 'Final'])
    const final = b.rounds[2].games.find((g) => g.place === 1)!
    expect(final.state).toBe('final')
    expect(final.pa).toBeCloseTo(86.62)
    expect(lastDoneRound(b)).toBe(2)
    expect(standingOf(b, 7, 2)).toEqual({ kind: 'won' })
    expect(standingOf(b, 9, 2)).toMatchObject({ kind: 'out', round: 1, by: 12 })
    // 6th seed over the 3rd: an upset.
    expect(b.rounds[0].games.some(isUpset)).toBe(false)
    expect(isUpset(b.rounds[1].games.find((g) => g.winner === 12)!)).toBe(true)
  })

  it('knows a toilet bowl from its byes and its results', () => {
    const b = buildBracket(base({ kind: 'losers', sleeper: fx.losers }))!
    expect(b.toilet).toBe(true)
    expect(b.champion).toBe(1)
    expect(b.rounds[2].name).toBe('Last place')
    // Before any result, from the byes alone.
    const blank = fx.losers.map((g) => ({ ...g, w: null, l: null, ...(g.r > 1 ? { t2: g.t2_from ? null : g.t2, t1: g.t1_from ? null : g.t1 } : {}) }))
    expect(buildBracket(base({ kind: 'losers', sleeper: blank, clock: { week: 14, started: false } }))!.toilet).toBe(true)
  })

  it('plays a round live and projects the rest', () => {
    // Week 15 under way: Sleeper has no results yet, the round-two sides wait on round one.
    const blank = fx.winners.map((g) => ({ ...g, w: null, l: null, t1: g.t1_from ? null : g.t1, t2: g.t2_from ? null : g.t2 }))
    const b = buildBracket(base({ sleeper: blank, clock: { week: 15, started: true } }))!
    expect(b.rounds[0].games.every((g) => g.state === 'live')).toBe(true)
    expect(b.rounds[1].games.filter((g) => g.place == null).every((g) => g.state === 'pending')).toBe(true)
    expect(currentRound(b)).toBe(0)
    const mean = (t: number) => (t === 9 ? 125 : 110)
    const o = projectBracket(b, { mean, sigma: 25, tau: 5, liveWeek: 15, points, live: { 12: { mu: 150, sd: 2 }, 10: { mu: 98, sd: 2 }, 7: { mu: 111, sd: 20 }, 8: { mu: 88, sd: 20 } }, sims: 3000 })
    const g1 = b.rounds[0].games.find((g) => g.a.team === 12)!
    expect(o.games[g1.id].pA).toBeGreaterThan(0.99)
    // Byes are certain to play round two.
    expect(o.reach[9][1]).toBe(1)
    expect(o.reach[9][0]).toBe(0)
    const titles = Object.values(o.title).reduce((a, x) => a + x, 0)
    expect(titles).toBeCloseTo(1, 2)
    expect(o.title[9]).toBeGreaterThan(o.title[5])
    // Reaching the final is winning the semifinal; winning it is the title.
    for (const t of [9, 5, 12, 7]) {
      expect(o.reach[t][2]).toBeCloseTo(o.win[t][1], 6)
      expect(o.win[t][2]).toBeCloseTo(o.title[t], 6)
    }
    expect(o.games[b.rounds[1].games[0].id].likely).not.toBeNull()
  })

  it('plays a round with no week on the calendar at even strength, not to the second side', () => {
    const b = buildBracket(base({ sleeper: null, rounds: [[17], [18], []], points: {}, clock: { week: 17, started: false } }))!
    const o = projectBracket(b, { mean: () => 110, sigma: 25, tau: 5, liveWeek: 17 })
    // Even teams: the two on a bye win it a quarter of the time each, the other four an eighth.
    for (const t of order.slice(0, 2)) expect(Math.abs(o.title[t] - 0.25)).toBeLessThan(0.04)
    for (const t of order.slice(2, 6)) expect(Math.abs(o.title[t] - 0.125)).toBeLessThan(0.04)
  })

  it('draws a bracket from seeds when Sleeper has none', () => {
    const b = buildBracket(base({ sleeper: null, clock: { week: 14, started: false } }))!
    expect(b.source).toBe('seeds')
    expect(b.byes.sort()).toEqual([5, 9])
    expect(b.rounds[0].games.map((g) => [g.a.seed, g.b.seed])).toEqual([
      [4, 5],
      [3, 6],
    ])
    expect(b.rounds[2].games.map((g) => g.place)).toEqual([1, 3])
    // And reads results off the points once the weeks are played.
    const done = buildBracket(base({ sleeper: null }))!
    expect(done.champion).toBe(7)
  })

  it('draws a toilet bowl from the bottom up, as Sleeper does', () => {
    const b = buildBracket(base({ kind: 'losers', sleeper: null, toilet: true, clock: { week: 14, started: false } }))!
    expect(b.byes.sort()).toEqual([1, 11])
    expect(b.rounds[0].games.map((g) => [g.a.team, g.b.team].sort())).toEqual(
      fx.losers.filter((g) => g.r === 1).map((g) => [g.t1, g.t2].sort()),
    )
  })

  it('reseeds: the best seed left meets the worst', () => {
    const blank = fx.winners.map((g) => ({ ...g, w: g.r === 1 ? g.w : null, l: g.r === 1 ? g.l : null, t1: g.t1_from ? null : g.t1, t2: g.t2_from ? null : g.t2 }))
    const b = buildBracket(base({ sleeper: blank, reseed: true, clock: { week: 16, started: false } }))!
    const semis = b.rounds[1].games.filter((g) => g.place == null)
    // In: 9 (1), 5 (2), 12 (4), 7 (3): 1 meets 4, 2 meets 3.
    expect(semis.map((g) => [g.a.seed, g.b.seed])).toEqual([
      [1, 4],
      [2, 3],
    ])
  })
})

describe('the mapped bracket, first column', () => {
  it('puts each bye beside the game it waits on, in the order the semifinals meet them', () => {
    const b = buildBracket(base())!
    const { main } = boardOrder(b)
    const col = firstColumn(b, main)
    // Two quarterfinals and two byes, one game or bye per semifinal side.
    expect(col.filter((x) => x.kind === 'game')).toHaveLength(2)
    const byes = col.filter((x) => x.kind === 'bye')
    expect(byes.map((x) => (x.kind === 'bye' ? x.s.team : null)).sort()).toEqual([5, 9])
    // Read down the column, each semifinal's two feeders are next to each other.
    const semis = main(1)
    const feeds = semis.map((g) =>
      (['a', 'b'] as const).map((w) => col.findIndex((x) => (x.kind === 'bye' ? x.into === `${g.id}${w}` : g[w].from?.game === x.g.id))),
    )
    for (const [i, j] of feeds) expect(Math.abs(i - j)).toBe(1)
    expect(feeds.flat().sort()).toEqual([0, 1, 2, 3])
  })

  it('is the first round alone when nothing skips it', () => {
    const b = buildBracket(base())!
    const one = { ...b, rounds: b.rounds.slice(0, 1) }
    const col = firstColumn(one, boardOrder(one).main)
    expect(col.every((x) => x.kind === 'game')).toBe(true)
  })
})

describe('readBracketView', () => {
  it('keeps a saved list or map, and leaves anything else to the width', () => {
    expect(readBracketView('list')).toBe('list')
    expect(readBracketView('map')).toBe('map')
    expect(readBracketView(undefined)).toBeNull()
    expect(readBracketView('grid')).toBeNull()
  })
})

describe('whoIsIn', () => {
  const w = { kind: 'winners' as const, seeds: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 }, byes: [1, 2] }
  const l = { kind: 'losers' as const, seeds: { 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12 }, byes: [] }
  it('says who is in, and marks a bracket drawn before the playoffs as projected', () => {
    expect(whoIsIn(w, false)).toBe('Top 6 qualify · 2 byes')
    expect(whoIsIn(w, true)).toBe('Projected · top 6 qualify · 2 byes')
    expect(whoIsIn(l, false)).toBe('Seeds 7–12')
    expect(whoIsIn(l, true)).toBe('Projected · seeds 7–12')
    expect(whoIsIn({ ...w, byes: [1] }, false)).toBe('Top 6 qualify · 1 bye')
    expect(whoIsIn({ ...w, seeds: {} }, true)).toBeNull()
  })
})
