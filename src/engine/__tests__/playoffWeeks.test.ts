import { describe, expect, it } from 'vitest'
import { teamDisplayName } from '../analysis'
import { bowlName, buildBracket, currentRound, projectBracket } from '../bracket'
import { bracketsBefore, finishOf, pairAsBracket, pairWeek, pointsBefore, roundPairs, teamPlayoffs, tradeWindow, withBracketPairs, type PlayoffView } from '../playoffMode'
import type { SleeperBracketGame, SleeperMatchup, SleeperUser } from '@/data/types'
import type { LeagueData } from '@/data/useLeagueData'
import { fixtureData } from '@/__tests__/assistantFixture'
import { bracketOrder as seeded, bracketPoints as points } from '@/__tests__/builders'
import fx from '@/__tests__/fixtures/bracket2025.json'

// The 2025 season of a real 12-team league (as in bracket.test): six make it, 9 and 5 on byes, a toilet bowl below.
const rounds = [[15], [16], [17]]
const brackets = { winners: fx.winners as SleeperBracketGame[], losers: fx.losers as SleeperBracketGame[] }

const m = (roster_id: number, matchup_id: number | null): SleeperMatchup => ({ roster_id, matchup_id, points: 0, starters: [], players: [] }) as unknown as SleeperMatchup
const pairsOf = (ms: SleeperMatchup[]) => {
  const out: number[][] = []
  for (const x of ms) {
    if (x.matchup_id == null) continue
    const o = ms.find((y) => y.matchup_id === x.matchup_id && y.roster_id !== x.roster_id)
    if (o && x.roster_id < o.roster_id) out.push([x.roster_id, o.roster_id])
  }
  return out.sort((a, b) => a[0] - b[0])
}

describe('playoff weeks paired as the brackets pair them', () => {
  it('reads each round’s games from both brackets, filling sides from earlier results', () => {
    expect(roundPairs(brackets, 1).map((p) => [...p].sort((a, b) => a - b))).toEqual([
      [10, 12],
      [7, 8],
      [3, 4],
      [2, 6],
    ])
    // Round two: the byes meet round one's winners; the placement games take its losers.
    expect(roundPairs(brackets, 2).length).toBe(6)
    // Before round one is played, round two's sides fed by it are unknown: only the games with both sides set.
    expect(roundPairs(bracketsBefore(brackets, 1), 2)).toEqual([])
  })

  it('replaces Sleeper’s placeholder pairs, leaving byes without a game', () => {
    // Sleeper's week before it is processed: the regular season's pairs (12 v 1, 10 v 9, ...).
    const placeholder = [m(1, 1), m(12, 1), m(9, 2), m(10, 2), m(5, 3), m(8, 3), m(7, 4), m(2, 4), m(3, 5), m(11, 5), m(4, 6), m(6, 6)]
    const out = pairAsBracket(placeholder, roundPairs(brackets, 1))
    expect(pairsOf(out)).toEqual([
      [2, 6],
      [3, 4],
      [7, 8],
      [10, 12],
    ])
    expect(out.filter((x) => x.matchup_id == null).map((x) => x.roster_id).sort((a, b) => a - b)).toEqual([1, 5, 9, 11])
  })

  it('keeps a week Sleeper has already paired as it is', () => {
    const processed = [m(12, 1), m(10, 1), m(8, 2), m(7, 2), m(3, 3), m(4, 3), m(2, 4), m(6, 4), m(1, null), m(5, null), m(9, null), m(11, null)]
    expect(pairAsBracket(processed, roundPairs(brackets, 1))).toBe(processed)
  })

  it('touches only the playoff weeks', () => {
    const regular = [m(1, 1), m(2, 1)]
    const wk15 = [m(1, 1), m(12, 1), m(10, 2), m(9, 2)]
    const out = withBracketPairs({ 14: regular, 15: wk15 }, brackets, rounds)
    expect(out[14]).toBe(regular)
    expect(pairsOf(out[15])).toEqual([[10, 12]])
    expect(withBracketPairs({ 15: wk15 }, null, rounds)[15]).toBe(wk15)
    // The NFL's last week, after the final: no games.
    expect(pairsOf(withBracketPairs({ 18: [m(1, 1), m(2, 1)] }, brackets, rounds)[18])).toEqual([])
  })
})

describe('the playoffs as they stood', () => {
  it('undoes a round’s results and every later one', () => {
    const before = bracketsBefore(brackets, 2)
    expect(before.winners.filter((g) => g.r === 1).every((g) => g.w != null)).toBe(true)
    expect(before.winners.filter((g) => g.r >= 2).every((g) => g.w == null && g.l == null)).toBe(true)
    // The final's sides came from the semifinals: cleared.
    const final = before.winners.find((g) => g.p === 1)!
    expect([final.t1, final.t2]).toEqual([null, null])
    expect(Object.keys(pointsBefore(points, rounds, 1))).toEqual(Object.keys(points).filter((w) => Number(w) < 16))
  })
})

const view = (clockWeek: number, order = seeded): PlayoffView => {
  const clock = { week: clockWeek, started: false }
  const common = { order, nPlayoff: 6, rounds, points: Object.fromEntries(Object.entries(points).filter(([w]) => Number(w) < clockWeek)), clock }
  const winners = buildBracket({ ...common, kind: 'winners', sleeper: bracketsBefore(brackets, clockWeek - 14).winners })!
  const losers = buildBracket({ ...common, kind: 'losers', sleeper: bracketsBefore(brackets, clockWeek - 14).losers })
  return { phase: 'playoffs', start: 15, clock, weeksLeft: 0, nPlayoff: 6, order, winners, losers, round: currentRound(winners), points: common.points, rounds }
}
const odds = (v: PlayoffView) => {
  const p = { mean: () => 110, sigma: 20, liveWeek: v.clock.week, points: v.points, sims: 400 }
  return { o: projectBracket(v.winners!, p), b: v.losers ? projectBracket(v.losers, p) : null }
}

describe('every team’s place in the playoffs', () => {
  it('in round one: alive, on a bye, or in the toilet bowl', () => {
    const v = view(15)
    const { o, b } = odds(v)
    expect(teamPlayoffs(v, o, b, 12)).toMatchObject({ kind: 'alive', label: 'Quarters', seed: 4, opp: 10 })
    expect(teamPlayoffs(v, o, b, 12)!.win).toBeGreaterThan(0)
    expect(teamPlayoffs(v, o, b, 9)).toMatchObject({ kind: 'bye', label: 'Bye', game: null })
    expect(teamPlayoffs(v, o, b, 1)).toMatchObject({ kind: 'bowl', label: 'Toilet bowl', title: 0 })
  })

  it('takes the field from Sleeper’s games when its last seed is not the app’s', () => {
    // A tiebreak the app reads the other way: its sixth seed is in none of the title bracket's games.
    const swapped = [...seeded.slice(0, 5), seeded[6], seeded[5], ...seeded.slice(7)]
    const v = view(17, swapped)
    const { o, b } = odds(v)
    expect(Object.keys(v.winners!.seeds).map(Number).sort()).toEqual([...seeded.slice(0, 6)].sort())
    expect(teamPlayoffs(v, o, b, seeded[6])).toMatchObject({ kind: 'bowl', title: 0 })
  })

  it('in round two: out, with the place game it still plays', () => {
    const v = view(16)
    const { o, b } = odds(v)
    const out = teamPlayoffs(v, o, b, 10)!
    expect(out).toMatchObject({ kind: 'out', label: 'Out, quarters', title: 0 })
    expect(out.game?.place).toBe(5)
  })

  it('once it is over: the champion and everyone’s place', () => {
    const v = view(18)
    const { o, b } = odds(v)
    expect(v.winners!.champion).toBe(7)
    expect(teamPlayoffs(v, o, b, 7)).toMatchObject({ kind: 'champion', label: 'Champion', title: 1 })
    expect(teamPlayoffs(v, o, b, 12)).toMatchObject({ kind: 'out', label: '2nd' })
    expect(finishOf(v, 12)).toBe('2nd')
    expect(finishOf(v, 5)).toBe('3rd')
    // The toilet bowl's last game decides last place.
    expect(finishOf(v, 1)).toBe('12th')
  })
})

describe('trades', () => {
  const at = (week: number, settings: Record<string, unknown>): LeagueData => {
    const d = fixtureData()
    d.league = { ...d.league, settings: { ...d.league.settings, ...settings } }
    d.state = { ...d.state, week, display_week: week }
    d.projectionWeek = week
    return d
  }
  it('close after the deadline week', () => {
    expect(tradeWindow(at(13, { trade_deadline: 13 })).closed).toBe(false)
    expect(tradeWindow(at(14, { trade_deadline: 13 }))).toMatchObject({ closed: true, deadline: 13 })
    // 99 is Sleeper's "no deadline".
    expect(tradeWindow(at(14, { trade_deadline: 99 }))).toMatchObject({ closed: false, deadline: null })
    expect(tradeWindow(at(5, { disable_trades: 1 })).closed).toBe(true)
    expect(tradeWindow(at(14, { trade_deadline: 13, max_keepers: 1 })).keepers).toBe(1)
  })
})

describe('team names', () => {
  it('falls back to the manager when the team name is blank', () => {
    const u = { user_id: '1', display_name: 'jameshos', metadata: { team_name: ' ' } } as unknown as SleeperUser
    expect(teamDisplayName(u, 5)).toBe('jameshos')
  })
})

describe('one rule for a week, loaded or live', () => {
  it('pairs a playoff week by the bracket, clears weeks past the final, leaves the regular season', () => {
    const regular = [m(1, 1), m(2, 1)]
    expect(pairWeek(regular, 14, brackets, rounds)).toBe(regular)
    // A live read of week 15 still in Sleeper's placeholder pairs.
    expect(pairsOf(pairWeek([m(1, 1), m(12, 1), m(10, 2), m(9, 2)], 15, brackets, rounds))).toEqual([[10, 12]])
    // A live read of week 18, after a week-17 final: no games.
    expect(pairsOf(pairWeek([m(1, 1), m(2, 1), m(3, 2), m(4, 2)], 18, brackets, rounds))).toEqual([])
    // Without brackets (ESPN) nothing changes.
    const espn = [m(1, 1), m(2, 1)]
    expect(pairWeek(espn, 18, null, rounds)).toBe(espn)
  })
})

describe('a consolation bracket is not a toilet bowl', () => {
  it('names each kind of bowl for what it is', () => {
    const clock = { week: 15, started: false }
    const common = { order: seeded, nPlayoff: 6, rounds, points: {}, clock }
    const consolation = buildBracket({ ...common, kind: 'losers', sleeper: null, toilet: false })!
    const toilet = buildBracket({ ...common, kind: 'losers', sleeper: null, toilet: true })!
    expect(consolation.toilet).toBe(false)
    expect(bowlName(consolation)).toBe('Consolation')
    expect(bowlName(toilet)).toBe('Toilet bowl')
    expect(bowlName(null)).toBe('Toilet bowl')
    // Its last round decides the bowl's winner, not last place.
    expect(consolation.rounds[consolation.rounds.length - 1].name).toBe('Consolation final')
    const winners = buildBracket({ ...common, kind: 'winners', sleeper: null })!
    const v: PlayoffView = { phase: 'playoffs', start: 15, clock, weeksLeft: 0, nPlayoff: 6, order: seeded, winners, losers: consolation, round: 0, points: {}, rounds }
    expect(teamPlayoffs(v, null, null, seeded[11])).toMatchObject({ kind: 'bowl', label: 'Consolation' })
    expect(teamPlayoffs({ ...v, losers: toilet }, null, null, seeded[11])).toMatchObject({ kind: 'bowl', label: 'Toilet bowl' })
  })
})
