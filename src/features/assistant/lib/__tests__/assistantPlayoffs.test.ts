import { describe, expect, it } from 'vitest'
import { buildAsgmLeague } from '../league'
import { leagueBrief, planPreRuns, playoffBrief } from '../pack'
import { opponentIn } from '../resolve'
import { suggestions } from '../suggest'
import { oneGameFor, runTool, weekPts } from '../tools'
import { optimalLineup } from '@/engine/lineup'
import { isPlayoffMode, myPlayoffs, playoffView } from '@/engine/playoffMode'
import { waiverTargets } from '@/engine/search'
import type { SleeperBracketGame } from '@/data/types'
import type { LeagueData } from '@/data/useLeagueData'
import { fixtureData } from '@/__tests__/assistantFixture'

// The fixture league (week 11, asking as roster 2) moved into its playoffs: weeks 11–13 are the bracket, and roster 2
// meets roster 9 in round one (their week 11 pairing), with 1 and 4 on byes.
const g = (x: Partial<SleeperBracketGame> & Pick<SleeperBracketGame, 'r' | 'm'>): SleeperBracketGame => ({ t1: null, t2: null, w: null, l: null, ...x })
const bracket = (over: Partial<Record<number, Partial<SleeperBracketGame>>> = {}): SleeperBracketGame[] =>
  [
    g({ r: 1, m: 1, t1: 2, t2: 9 }),
    g({ r: 1, m: 2, t1: 3, t2: 5 }),
    g({ r: 2, m: 3, t1: 1, t2_from: { w: 1 } }),
    g({ r: 2, m: 4, t1: 4, t2_from: { w: 2 } }),
    g({ r: 3, m: 6, p: 1, t1_from: { w: 3 }, t2_from: { w: 4 } }),
  ].map((x) => ({ ...x, ...over[x.m] }))

const playoffData = (b: SleeperBracketGame[]): LeagueData => {
  const d = fixtureData()
  d.playoffRounds = [[11], [12], [13]]
  d.playoffWeeks = [11, 12, 13]
  d.league.settings = { ...d.league.settings, playoff_week_start: 11, playoff_teams: 6 }
  d.brackets = { winners: b, losers: [] }
  return d
}

describe('playoff mode for the decision tools', () => {
  it('switches on with the playoff weeks and reads your place in the bracket', () => {
    expect(isPlayoffMode(fixtureData())).toBe(false)
    const d = playoffData(bracket())
    expect(isPlayoffMode(d)).toBe(true)
    expect(myPlayoffs(d, 2)).toMatchObject({ on: true, alive: true, bye: false, opponent: 9, weeks: [11, 12, 13], finalWeek: 13 })
    expect(myPlayoffs(d, 1)).toMatchObject({ alive: true, bye: true, opponent: null, weeks: [12, 13] })
    expect(myPlayoffs(d, 7)).toMatchObject({ alive: false, weeks: [] })
    // Round two, after losing in round one: out.
    const lost = playoffData(bracket({ 1: { w: 9, l: 2 } }))
    lost.state = { ...lost.state, week: 12, display_week: 12 }
    lost.projectionWeek = 12
    expect(myPlayoffs(lost, 2)).toMatchObject({ alive: false })
    // The final (Sleeper marks it p = 1) is a title game; the third-place game is not.
    const final = playoffData(bracket({ 1: { w: 2, l: 9 }, 2: { w: 3, l: 5 }, 3: { t2: 2, w: 2, l: 1 }, 4: { t2: 3, w: 4, l: 3 }, 6: { t1: 2, t2: 4 } }).concat([g({ r: 3, m: 7, p: 3, t1: 1, t2: 3 })]))
    final.state = { ...final.state, week: 13, display_week: 13 }
    final.projectionWeek = 13
    expect(myPlayoffs(final, 2)).toMatchObject({ alive: true, opponent: 4, weeks: [13] })
    expect(myPlayoffs(final, 1)).toMatchObject({ alive: false })
  })

  it('briefs the GM on the game, the weeks left and FAAB', () => {
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    const brief = leagueBrief(lg)
    expect(brief).toMatch(/^Playoffs: week 11 is the quarterfinals; the final is week 13\. Win or go home vs /m)
    expect(brief).toContain('weeks you can still play: 11, 12, 13')
    expect(brief).toContain('FAAB')
    expect(opponentIn(lg, 2, 11)).toBe(9)
    const bye = buildAsgmLeague(playoffData(bracket()), 1)
    expect(leagueBrief(bye)).toMatch(/bye this week and play again in week 12/)
    expect(opponentIn(bye, 1, 11)).toBeNull()
  })

  it('asks playoff questions first', () => {
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    const qs = suggestions(undefined, lg)
    expect(qs[0]).toMatch(/^How do I beat .* in the quarterfinals\?$/)
    expect(qs).toContain('Which of my starters has the most ceiling this week?')
    expect(suggestions({ view: 'waivers/moves', label: 'Waivers' }, lg)[0]).toBe('Who should I pick up for week 11?')
    // Before the playoffs, the usual ones.
    expect(suggestions(undefined, buildAsgmLeague(fixtureData(), 2))[0]).toBe('Who should I start this week?')
  })

  it('previews this week’s game when asked about the playoffs', () => {
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    expect(planPreRuns(lg, 'Can I make a title run?', undefined).map((p) => p.tool)).toEqual(['matchup', 'playoff_odds'])
  })

  it('sets the lineup for one game: the lean and its changes are the call', async () => {
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    const one = oneGameFor(lg, 2, 11)!
    expect(one).not.toBeNull()
    expect(one.opponent).toBe(9)
    const out = await runTool('lineup', {}, lg)
    expect(out.text).toMatch(/^Playoff game, win or go home: \d+% to win vs /m)
    // Every change the one-game read makes is in the call the answer is checked against.
    const call = out.facts!.calls[0]
    expect(call.kind).toBe('start')
    for (const c of one.calls) if (call.kind === 'start') expect(call.start).toContain(c.start)
    // Not in the playoffs: no playoff line.
    expect((await runTool('lineup', {}, buildAsgmLeague(fixtureData(), 2))).text).not.toContain('Playoff game')
  })

  it('prints one range per player in a start/sit read', async () => {
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    const text = (await runTool('start_sit', { players: ['Chuba Hubbard', 'Kyle Monangai'] }, lg)).text
    expect(text).toContain('Playoff game, win or go home')
    for (const name of ['Chuba Hubbard', 'Kyle Monangai']) {
      const ranges = text.split('\n').filter((l) => l.startsWith(`- ${name}`)).flatMap((l) => l.match(/range [\d.]+–[\d.]+/g) ?? [])
      expect(ranges, name).toHaveLength(1)
    }
  })

  it('ranks pickups on the weeks you still play and spends FAAB', async () => {
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    const out = await runTool('waivers', {}, lg)
    expect(out.text).toContain('Playoffs: gains count only the weeks you still play (11–13); FAAB is worth nothing after the final.')
    const outLg = buildAsgmLeague(playoffData(bracket()), 7)
    expect((await runTool('waivers', {}, outLg)).text).toContain('you are out of the title race')
  })

  it('closes the season after the final: champion and runner-up are done, not out', async () => {
    const decided = bracket({ 1: { w: 2, l: 9 }, 2: { w: 3, l: 5 }, 3: { t2: 2, w: 2, l: 1 }, 4: { t2: 3, w: 4, l: 3 }, 6: { t1: 2, t2: 4, w: 2, l: 4 } })
    const past = playoffData(decided)
    past.state = { ...past.state, week: 14, display_week: 14 }
    past.projectionWeek = 14
    expect(myPlayoffs(past, 2)).toMatchObject({ on: true, over: true, champion: true, alive: false, weeks: [] })
    expect(myPlayoffs(past, 4)).toMatchObject({ over: true, champion: false })
    // A complete league is over in its final week too.
    const done = playoffData(decided)
    done.league = { ...done.league, status: 'complete' }
    done.state = { ...done.state, week: 13, display_week: 13 }
    done.projectionWeek = 13
    expect(myPlayoffs(done, 2)).toMatchObject({ over: true, champion: true })
    const champ = buildAsgmLeague(past, 2)
    expect(playoffBrief(champ, 2, 14)).toBe('Playoffs: the season is over (the final was week 13). You won the title. Lineup and waiver moves no longer count.')
    const second = buildAsgmLeague(past, 4)
    expect(playoffBrief(second, 4, 14)).not.toMatch(/out of the title race|win or go home/i)
    const w = (await runTool('waivers', {}, second)).text
    expect(w).toContain('Playoffs: the season is over, so no pickup counts.')
    expect(w).not.toContain('out of the title race')
  })

  it('without a Sleeper bracket, reads who is alive from the seeds and the results so far', () => {
    // Standings: 5, 7, 8, 3, 6, 2 make it (6 teams); 5 and 7 have byes, 8 meets 2 and 3 meets 6.
    const d = playoffData([])
    d.brackets = null
    expect(myPlayoffs(d, 2)).toMatchObject({ alive: true, bye: false, opponent: 8, weeks: [11, 12, 13] })
    expect(myPlayoffs(d, 5)).toMatchObject({ alive: true, bye: true, opponent: null, weeks: [12, 13] })
    // Missed the playoffs: a consolation game is no title game.
    expect(myPlayoffs(d, 9)).toMatchObject({ alive: false, weeks: [] })
    expect(myPlayoffs(d, 4)).toMatchObject({ alive: false })
    const lg = buildAsgmLeague(d, 9)
    expect(leagueBrief(lg)).toContain('You are out of the title race')
    expect(oneGameFor(lg, 9, 11)).toBeNull()
    // Round two, after 2 lost to 8 in round one: out; 8 goes on.
    const r2 = playoffData([])
    r2.brackets = null
    for (const m of r2.matchupsByWeek[11]) m.points = m.roster_id === 8 ? 120 : m.roster_id === 2 ? 100 : 90 + m.roster_id
    r2.state = { ...r2.state, week: 12, display_week: 12 }
    r2.projectionWeek = 12
    expect(myPlayoffs(r2, 2)).toMatchObject({ alive: false })
    expect(myPlayoffs(r2, 8)).toMatchObject({ alive: true, weeks: [12, 13] })
  })

  it('with nothing to seed from, says nothing it cannot know', () => {
    // No bracket and no rosters to seed: the schedule's opponent, alive unknown.
    const d = playoffData([])
    d.brackets = null
    d.rosters = []
    expect(myPlayoffs(d, 2)).toMatchObject({ on: true, alive: null, opponent: 8 })
    const lg = buildAsgmLeague(playoffData(bracket()), 2)
    lg.data.brackets = null
    lg.data.rosters = []
    lg.memo.clear()
    const brief = playoffBrief(lg, 2, 11)
    expect(brief).not.toMatch(/win or go home/i)
    expect(brief).toContain('unknown')
    expect(oneGameFor(lg, 2, 11)).toBeNull()
  })

  it('never states a close call with a negative margin', async () => {
    // Roster 6, an underdog in round one (no bracket): a boom-or-bust bench back set just under a steady starter, so
    // the odds start him over the projection.
    const d = playoffData([])
    d.brackets = null
    const lg0 = buildAsgmLeague(d, 6)
    const pts = weekPts(lg0, 11)
    const team = lg0.analysis.teamById[6]
    const top = optimalLineup(lg0.analysis.slots, team.players.filter((id) => d.players[id]).map((id) => ({ id, fpos: d.players[id].fpos, pts: pts(id) }))).assignments.map((x) => x?.id)
    const s = top.filter((id): id is string => !!id && d.players[id].pos === 'RB').sort((x, y) => pts(x) - pts(y))[0]
    const b = team.players.find((id) => !top.includes(id) && d.players[id]?.pos === 'RB' && pts(id) > 0)!
    d.projections = { ...d.projections, [b]: pts(s) - 0.08 }
    const values = { ...lg0.analysis.values, [b]: { ...lg0.analysis.values[b], games: 300, ppg: 10, sd: 14 }, [s]: { ...lg0.analysis.values[s], games: 300, ppg: 10, sd: 2 } }
    const lg = buildAsgmLeague({ data: d, analysis: { ...lg0.analysis, values }, models: lg0.models }, 6)
    expect(oneGameFor(lg, 6, 11)?.calls.some((c) => c.start === b && c.sit === s)).toBe(true)
    const text = (await runTool('lineup', {}, lg)).text
    expect(text).toContain('Playoff game')
    expect(text).not.toMatch(/ by -\d|[+−] -\d/)
  })

  it('prices pickups for the team asked about, not the signed-in one', () => {
    const d = playoffData(bracket())
    const lg = buildAsgmLeague(d, 2)
    const mine = waiverTargets(d, lg.analysis, { weeks: [11, 12, 13] })
    expect(waiverTargets(d, lg.analysis, { weeks: [11, 12, 13], rosterId: lg.analysis.myRosterId! })).toEqual(mine)
    const theirs = waiverTargets(d, lg.analysis, { weeks: [11, 12, 13], rosterId: 9 })
    expect(theirs).not.toEqual(mine)
  })
})

describe('the GM brief once you are out', () => {
  it('says a placement game still counts, and that a team with no game has nothing left', () => {
    const lost = playoffData(bracket({ 1: { w: 9, l: 2 }, 2: { w: 3, l: 5 } }))
    lost.state = { ...lost.state, week: 12, display_week: 12 }
    lost.projectionWeek = 12
    const wk = (lost.matchupsByWeek[12] ?? []).map((m) => ({ ...m, matchup_id: m.roster_id === 2 || m.roster_id === 5 ? 1 : null }))
    lost.matchupsByWeek = { ...lost.matchupsByWeek, 12: wk }
    expect(playoffBrief(buildAsgmLeague(lost, 2), 2, 12)).toMatch(/out of the title race, but this week vs .+ still counts: it decides your final place/)
    lost.matchupsByWeek = { ...lost.matchupsByWeek, 12: wk.map((m) => ({ ...m, matchup_id: null })) }
    expect(playoffBrief(buildAsgmLeague(lost, 2), 2, 12)).toMatch(/out of the title race: lineup and waiver moves no longer change your season/)
  })
})

describe('the GM brief in the losers’ bracket', () => {
  // The fixture's four teams outside the title bracket in a bowl: byes to its best two (a consolation, which plays up) or
  // its worst two (a toilet bowl, which plays down); round one is week 11.
  const bowlBrief = (toilet: boolean) => {
    const d = playoffData(bracket())
    const lg0 = buildAsgmLeague(d)
    const order = playoffView(d, lg0.analysis, lg0.models).order
    // The teams the fixture's bracket leaves out, best seed first.
    const titled = new Set(d.brackets!.winners.flatMap((x) => [x.t1, x.t2]))
    const f = order.filter((t) => !titled.has(t))
    const [byeA, byeB, x, y] = toilet ? [f[3], f[2], f[0], f[1]] : [f[0], f[1], f[2], f[3]]
    d.brackets = {
      winners: d.brackets!.winners,
      losers: [g({ r: 1, m: 1, t1: x, t2: y }), g({ r: 2, m: 2, t1: byeA, t2_from: { w: 1 } }), g({ r: 2, m: 3, t1: byeB, t2: null })],
    }
    d.matchupsByWeek = { ...d.matchupsByWeek, 11: (d.matchupsByWeek[11] ?? []).map((m) => ({ ...m, matchup_id: m.roster_id === x || m.roster_id === y ? 1 : null })) }
    return playoffBrief(buildAsgmLeague(d, x), x, 11)
  }
  it('says the loser goes on in a toilet bowl, and the winner in a consolation', () => {
    expect(bowlBrief(true)).toMatch(/a toilet bowl game, where the loser goes on toward last place/)
    expect(bowlBrief(false)).toMatch(/a consolation game, where the winner goes on toward the best place left/)
    expect(bowlBrief(false)).not.toMatch(/last place/)
  })
})
