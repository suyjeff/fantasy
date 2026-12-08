import { describe, expect, it } from 'vitest'
import { lockKey, simulateSeason, type Forecast, type SimInput } from '../forecast'
import { combos, likeliestWins, pathsSteps, recordsToShow } from '../playoffPaths'
import { drawSteps, newBank } from '../seasonBank'

const drain = <T,>(g: Generator<unknown, T>): T => {
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}

// Eight teams, three weeks left, four make it. Team 4 sits on the bubble; team 1 has clinched.
const teams = [1, 2, 3, 4, 5, 6, 7, 8]
const schedule = [
  [1, 8], [2, 7], [3, 6], [4, 5],
  [1, 7], [2, 4], [3, 8], [5, 6],
  [1, 4], [2, 3], [5, 8], [6, 7],
].map(([a, b], i) => ({ week: 12 + Math.floor(i / 4), a, b }))
const input: SimInput = {
  teams,
  record: Object.fromEntries(teams.map((t) => [t, { wins: 10 - t, losses: t + 1, ties: 0, pf: 1300 - t * 15 }])),
  schedule,
  playoffWeeks: [15, 16],
  playoffTeams: 4,
  mean: (t) => 125 - t * 2.5,
  sigma: 22,
  tau: 6,
  weeksLeft: 3,
  sims: 1200,
  seed: 5,
}
const forecastOf = (i: SimInput) => ({ simInput: i, sim: simulateSeason(i), nextWeek: [], mean: i.mean, sigma: i.sigma }) as unknown as Forecast
const forecast = forecastOf(input)
const paths = (i: SimInput, f: Forecast, me: number) => drain(pathsSteps(drain(drawSteps(newBank(i))), f, me))
const odds4 = (locks: Record<string, number>) => simulateSeason({ ...input, locks })[4].playoffs

describe('records to show', () => {
  it('shows every record with few games left, else the ends and the likeliest', () => {
    expect(recordsToShow(3, 1)).toEqual([3, 2, 1, 0])
    expect(recordsToShow(8, 5)).toEqual([8, 6, 5, 4, 0])
    expect(recordsToShow(6, 6)).toEqual([6, 5, 0])
  })

  it('takes the games you are likeliest to win first', () => {
    const mine = schedule.filter((g) => g.a === 4 || g.b === 4)
    expect([...likeliestWins(forecast, mine, 4, 1)]).toEqual([lockKey({ week: 12, a: 4, b: 5 })])
  })

  it('lists every way to pick k of n', () => {
    expect(combos(3, 2)).toEqual([[0, 1], [0, 2], [1, 2]])
  })
})

describe('your paths', () => {
  const p = paths(input, forecast, 4)

  it('prices each record exactly as a run with those results locked', () => {
    expect(p.odds.playoffs).toBe(forecast.sim[4].playoffs)
    expect(p.rows.map((r) => [r.wins, r.losses, r.odds.playoffs])).toEqual([[3, 0, 1], [2, 1, 1], [1, 2, 0.788], [0, 3, 0.058]])
    for (const r of p.rows) expect(r.odds.playoffs).toBe(odds4(r.locks))
    expect(p.rows.reduce((a, r) => a + r.chance, 0)).toBeCloseTo(1, 6)
  })

  it('shows the same record another way, and the result that helps a path in doubt', () => {
    expect(p.rows[1].alt).toMatchObject({ lostTo: [5], odds: 0.894 })
    expect(p.rows[2].need).toEqual({ week: 14, winner: 8, loser: 5, odds: odds4({ ...p.rows[2].locks, '14:5:8': 8 }) })
    expect(p.rows[2].need!.odds).toBe(0.947)
  })

  it('lists the key games by swing, each a pair of real runs', () => {
    expect(p.keyGames.map((g) => g.key)).toEqual(['12:4:5', '13:2:4', '14:1:4', '14:5:8', '13:5:6', '14:6:7'])
    const top = p.keyGames[0]
    expect([top.ifA, top.ifB]).toEqual([odds4({ [top.key]: top.a }), odds4({ [top.key]: top.b })])
  })

  it('gives the wins that clinch, and the bracket from the same seasons', () => {
    expect(p.clinch).toEqual({ wins: 3, exact: true })
    expect(p.first).toMatchObject({ seed: 4, oppSeed: 1, opp: { id: 1 } })
    expect(p.rounds.map((r) => r.name)).toEqual(['Semifinals', 'Final'])
    expect(p.rounds[0].reach).toBeCloseTo(p.odds.playoffs, 3)
  })

  it('has nothing left to win for a clinched team', () => {
    const top = paths(input, forecast, 1)
    expect(top.odds.clinch).toBe('in')
    expect(top.clinch).toEqual({ wins: 0, exact: true })
    expect(top.keyGames).toEqual([])
  })

  it('skips counts with too many ways to check, so winning out is still tried', () => {
    // Four teams, ten games left each: winning 4–6 has more than 128 ways and is skipped.
    const weeks = [[[1, 2], [3, 4]], [[1, 3], [2, 4]], [[1, 4], [2, 3]]]
    const long: SimInput = {
      ...input,
      teams: [1, 2, 3, 4],
      playoffTeams: 2,
      weeksLeft: 10,
      record: { 1: { wins: 6, losses: 4, ties: 0, pf: 1000 }, 2: { wins: 5, losses: 5, ties: 0, pf: 990 }, 3: { wins: 5, losses: 5, ties: 0, pf: 980 }, 4: { wins: 4, losses: 6, ties: 0, pf: 970 } },
      schedule: Array.from({ length: 10 }, (_, w) => weeks[w % 3].map(([a, b]) => ({ week: 5 + w, a, b }))).flat(),
      sims: 300,
    }
    expect(paths(long, forecastOf(long), 1).clinch).toEqual({ wins: 8, exact: false })
  })
})
