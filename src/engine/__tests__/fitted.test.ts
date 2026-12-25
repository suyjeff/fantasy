// The tuned constants, pinned to the evidence that set them (research/results/fitted.json, research/RESULTS.md). A
// change here without a new holdout result is a change nobody measured.
import { describe, expect, it } from 'vitest'
import fitted from '../../../research/results/fitted.json'
import { clampOdds, ELO, LINEUP_PRIOR_GAMES, SIM, lineupGaps, teamRatings, type ForecastInput } from '../forecast'
import { DEFAULT_POWER_WEIGHTS, RESULTS_PRIOR_GAMES, TALENT_SHARE } from '../power'
import type { TeamWeek } from '../power'

describe('fitted constants', () => {
  it('match research/results/fitted.json', () => {
    expect(LINEUP_PRIOR_GAMES).toBe(fitted.LINEUP_PRIOR_GAMES.value)
    expect(SIM.tauShare).toBe(fitted['SIM.tauShare'].value)
    expect(SIM.persistence).toBe(fitted['SIM.persistence'].value)
    expect(SIM.sims).toBe(fitted['SIM.sims'].value)
    expect(RESULTS_PRIOR_GAMES).toBe(fitted.RESULTS_PRIOR_GAMES.value)
    expect(TALENT_SHARE).toBe(fitted.TALENT_SHARE.value)
    expect({ ...ELO, regress: Math.round(ELO.regress * 1e4) / 1e4 }).toMatchObject(fitted.ELO.value)
    expect([clampOdds(0), clampOdds(1)]).toEqual(fitted.clampOdds.value)
    expect(DEFAULT_POWER_WEIGHTS).toEqual(fitted.DEFAULT_POWER_WEIGHTS.value)
  })
})

const tw = (week: number, rosterId: number, points: number, starters: string[]): TeamWeek => ({
  week,
  rosterId,
  points,
  opponentId: null,
  opponentPoints: null,
  result: null,
  optimalPoints: points,
  starters,
  players: ['a', 'b', 'c', 'd'],
  playersPoints: {},
})

describe('lineup habit', () => {
  // Two teams with the same roster projection; team 2 leaves a slot empty every week.
  const past = { 1: { 1: 30, 2: 30 }, 2: { 1: 30, 2: 30 } }
  const started = { 1: { 1: 30, 2: 20 }, 2: { 1: 30, 2: 20 } }
  const teamWeeks = { 1: [tw(1, 1, 31, ['a', 'b']), tw(1, 2, 19, ['a'])], 2: [tw(2, 1, 29, ['a', 'b']), tw(2, 2, 21, ['a'])] }

  it('is shrunk toward the league by LINEUP_PRIOR_GAMES', () => {
    const { gap, league } = lineupGaps([1, 2], teamWeeks, past, started)
    expect(league).toBe(-5)
    const k = LINEUP_PRIOR_GAMES
    expect(gap[1]).toBeCloseTo((0 + k * -5) / (2 + k), 9)
    expect(gap[2]).toBeCloseTo((-20 + k * -5) / (2 + k), 9)
  })

  it('is added to the projected best lineup in the rating', () => {
    const players = { a: { id: 'a', name: 'a', pos: 'RB', fpos: ['RB'], team: 'X' }, b: { id: 'b', name: 'b', pos: 'RB', fpos: ['RB'], team: 'X' } } as unknown as ForecastInput['players']
    const input: ForecastInput = {
      slots: [{ name: 'RB', eligible: ['RB'] }, { name: 'RB', eligible: ['RB'] }],
      players,
      horizon: [{ week: 3, pts: { a: 15, b: 15 } }],
      floor: {},
      teams: [
        { rosterId: 1, players: ['a', 'b'] },
        { rosterId: 2, players: ['a', 'b'] },
      ],
      teamWeeks: { 1: [{ ...teamWeeks[1][0], players: ['a', 'b'] }, { ...teamWeeks[1][1], players: ['a', 'b'] }], 2: [{ ...teamWeeks[2][0], players: ['a', 'b'] }, { ...teamWeeks[2][1], players: ['a', 'b'] }] },
      playedWeeks: [1, 2],
      pastProjections: { 1: { a: 15, b: 15 }, 2: { a: 15, b: 15 } },
      schedule: [],
      record: {},
      playoffWeeks: [],
      playoffTeams: 0,
      sigmaFallback: 20,
    }
    const { ratings } = teamRatings(input)
    const r = Object.fromEntries(ratings.map((x) => [x.rosterId, x]))
    expect(r[1].rating).toBeCloseTo(30 + r[1].lineupGap, 2)
    expect(r[2].rating).toBeCloseTo(30 + r[2].lineupGap, 2)
    expect(r[2].lineupGap).toBeLessThan(r[1].lineupGap)

    // Once X has kicked off, what each manager set is what he gets this week, gap and all.
    const locked = (started: string[], starters: Record<number, string[]>) => teamRatings({ ...input, lineups: { started, starters } }).ratings.map((x) => x.byWeek[3])
    expect(locked(['X'], { 1: ['a', 'b'], 2: ['a', '0'] })).toEqual([30, 15 + 0 + r[2].lineupGap / 2])
    // Nothing started, or a lineup that does not fit the slots: the usual expectation.
    expect(locked([], { 1: ['a', '0'], 2: ['a', '0'] })).toEqual([r[1].byWeek[3], r[2].byWeek[3]])
    expect(locked(['X'], { 1: ['a'], 2: ['a'] })).toEqual([r[1].byWeek[3], r[2].byWeek[3]])
  })

  it('gives slots still open the best player left, and never one whose game has started', () => {
    const P = (id: string, team: string) => ({ id, name: id, pos: 'RB', fpos: ['RB'], team })
    const input = {
      slots: [{ name: 'RB', eligible: ['RB'] }, { name: 'RB', eligible: ['RB'] }],
      players: { a: P('a', 'X'), b: P('b', 'X'), c: P('c', 'Y'), d: P('d', 'Y') },
      horizon: [{ week: 3, pts: { a: 8, b: 20, c: 5, d: 11 } }],
      floor: {},
      teams: [{ rosterId: 1, players: ['a', 'b', 'c', 'd'] }],
      teamWeeks: {},
      playedWeeks: [],
      pastProjections: {},
      schedule: [],
      record: {},
      playoffWeeks: [],
      playoffTeams: 0,
      sigmaFallback: 20,
      lineups: { started: ['X'], starters: { 1: ['a', 'c'] } },
    } as unknown as ForecastInput
    // a is locked in at 8, b sat and is gone, and d takes the open slot from c.
    expect(teamRatings(input).ratings[0].byWeek[3]).toBeCloseTo(19)
    // With every game under way, an empty slot is empty: no pickup, no better player.
    const over = { ...input, floor: { RB: 6 }, lineups: { started: ['X', 'Y'], over: true, starters: { 1: ['a', '0'] } } } as ForecastInput
    expect(teamRatings(over).ratings[0].byWeek[3]).toBe(8)
  })
})
