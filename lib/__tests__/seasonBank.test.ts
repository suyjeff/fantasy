import { describe, expect, it } from 'vitest'
import { lockKey, simulateSeason, type SimInput } from '../forecast'
import { bankOdds, bankSteps, drawSteps, leverSteps, newBank, reachSteps } from '../seasonBank'

const drain = <T>(g: Generator<unknown, T>): T => {
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}

// Six teams, three weeks left, four make the playoffs; team 1 the best, team 6 the worst.
const teams = [1, 2, 3, 4, 5, 6]
const base: SimInput = {
  teams,
  record: Object.fromEntries(teams.map((t) => [t, { wins: 7 - t, losses: t + 2, ties: 0, pf: 1000 - t * 10 }])),
  schedule: [
    [1, 6], [2, 5], [3, 4],
    [1, 5], [2, 4], [3, 6],
    [1, 4], [2, 3], [5, 6],
  ].map(([a, b], i) => ({ week: 12 + Math.floor(i / 3), a, b })),
  playoffWeeks: [15, 16, 17],
  playoffTeams: 4,
  mean: (t, w) => 130 - t * 5 + (w % 2),
  sigma: 20,
  tau: 6,
  weeksLeft: 3,
  sims: 1500,
  seed: 11,
}
const filled = (input: SimInput) => drain(drawSteps(newBank(input)))
const levers = (input: SimInput, me: number) => drain(leverSteps(filled({ ...input, locks: undefined }), input, me))

describe('the season bank', () => {
  it('replays the forecast exactly, for any locks and luck, from one set of draws', () => {
    const b = filled(base)
    const cases: Partial<SimInput>[] = [
      {},
      { locks: { [lockKey(base.schedule[0])]: 6 } },
      { locks: { [lockKey(base.schedule[0])]: 1, [lockKey(base.schedule[4])]: 4, [lockKey(base.schedule[8])]: 5 } },
      { sigma: base.sigma * 1.5, tau: base.tau * 1.5 },
      { sigma: base.sigma * 0.7, tau: base.tau * 0.7, locks: { [lockKey(base.schedule[2])]: 4 } },
    ]
    for (const c of cases) expect(bankOdds(drain(bankSteps(b, { ...base, ...c })))).toEqual(simulateSeason({ ...base, ...c }))
  })

  it('handles the median game and divisions', () => {
    for (const extra of [{ median: true }, { divisions: { 1: 1, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2 } }] as Partial<SimInput>[]) {
      const input = { ...base, ...extra }
      expect(bankOdds(drain(bankSteps(filled(input), input)))).toEqual(simulateSeason(input))
    }
  })

  it('prices every open game as a run with that lock would, median leagues included', () => {
    const locks = { [lockKey(base.schedule[0])]: 1 }
    for (const input of [{ ...base, locks }, { ...base, locks, median: true }]) {
      const ls = levers(input, 4)
      expect(ls).toHaveLength(base.schedule.length - 1)
      for (const lv of ls) {
        expect(lv.ifA).toBe(simulateSeason({ ...input, locks: { ...locks, [lv.key]: lv.a } })[4].playoffs)
        expect(lv.ifB).toBe(simulateSeason({ ...input, locks: { ...locks, [lv.key]: lv.b } })[4].playoffs)
      }
    }
  })

  it('follows one team: its records and its playoff path add up', () => {
    const r = drain(bankSteps(filled(base), base, 3))
    const odds = bankOdds(r)[3]
    const m = r.mine!
    expect(m.open).toHaveLength(3)
    expect(m.byRecord.reduce((a, x) => a + x.n, 0)).toBe(base.sims)
    expect(m.byRecord.reduce((a, x) => a + x.in, 0) / base.sims).toBeCloseTo(odds.playoffs, 3)
    expect(m.byRecord[3].in / m.byRecord[3].n).toBeGreaterThan(m.byRecord[0].in / m.byRecord[0].n)
    expect(m.rounds[0].reach / base.sims).toBeCloseTo(odds.playoffs, 3)
    expect(m.rounds[m.rounds.length - 1].win / base.sims).toBeCloseTo(odds.title, 3)
  })

  it('tallies every round for everyone, the same seasons as the odds', () => {
    const b = filled(base)
    const odds = bankOdds(drain(bankSteps(b, base)))
    const r = drain(reachSteps(b, base))
    for (const t of teams) {
      expect(r.reach[t][0]).toBeCloseTo(odds[t].playoffs, 3)
      expect(r.win[t][1]).toBeCloseTo(odds[t].title, 3)
      expect(r.reach[t][1]).toBeCloseTo(odds[t].final, 3)
    }
  })

  it('counts a first-round bye as reaching and winning that round, as the bracket play does', () => {
    // All six in: seeds 1 and 2 sit out round one.
    const six = { ...base, playoffTeams: 6 }
    const b = filled(six)
    const odds = bankOdds(drain(bankSteps(b, six)))
    const r = drain(reachSteps(b, six))
    for (const t of teams) {
      expect(r.reach[t][0]).toBeCloseTo(odds[t].playoffs, 3)
      expect(r.reach[t][2]).toBeCloseTo(odds[t].final, 3)
      expect(r.win[t][2]).toBeCloseTo(odds[t].title, 3)
      const m = drain(bankSteps(b, six, t)).mine!
      m.rounds.forEach((rd, i) => {
        expect(r.reach[t][i]).toBeCloseTo(rd.reach / six.sims, 3)
        expect(r.win[t][i]).toBeCloseTo(rd.win / six.sims, 3)
      })
    }
    // Round one: all six reach it, two games and two byes go through.
    expect(teams.reduce((a, t) => a + r.reach[t][0], 0)).toBeCloseTo(6, 6)
    expect(teams.reduce((a, t) => a + r.win[t][0], 0)).toBeCloseTo(4, 6)
  })
})
