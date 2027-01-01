// The playoffs, where a round, settled odds and a team that is out change what the screens may say.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { host, setHost } from '@/data/host'
import engine from '..'
import { adopt, playoffsOf, session } from '../session'
import type { DealArg, DealSlice, LineupSlice, MatchupSlice, TeamSlice, WeekSlice } from '../types'
import { ask, openLeague, run } from './openLeague'

const before = host
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'] }))
afterAll(() => {
  vi.useRealTimers()
  setHost(before)
})

/** The made-up league in its title game, you in it: you won both rounds, and everybody else scored what they scored. */
const titleGame = async () => {
  const data = await openLeague('playoffs15')
  const mine = session().me!
  for (const w of [15, 16]) data.matchupsByWeek[w] = data.matchupsByWeek[w].map((m) => ({ ...m, points: m.roster_id === mine ? 200 : 80 + m.roster_id }))
  data.state.week = 17
  data.projectionWeek = 17
  data.horizon = data.horizon.filter((h) => h.week === 17)
  adopt({ username: data.me.username ?? '', leagueId: data.league.league_id }, data)
  engine.build()
  return String(mine)
}
const swapWith = (me: string, them: string): DealArg => {
  const first = (t: string) => ask<TeamSlice>('team', { id: t }).roster[0].player.id
  return { teams: [me, them], moves: [{ player: first(me), from: me, to: them }, { player: first(them), from: them, to: me }], faab: [] }
}

describe('the lineup while its week is on', () => {
  it('counts what is scored, as Week does', async () => {
    await openLeague('live13')
    const week = ask<WeekSlice>('week').matchup!
    const lineup = ask<LineupSlice>('lineup')
    expect(lineup.rows.some((r) => r.score.kind !== 'proj')).toBe(true)
    expect(lineup.current.text).toBe(week.a.expect.text)
    expect(lineup.best.n!).toBeGreaterThanOrEqual(lineup.current.n!)
  }, 30_000)

  it('calls for no change that adds nothing', async () => {
    await openLeague('playoffs15')
    const { data } = session()
    const sit = ask<LineupSlice>('lineup').rows.filter((r) => r.swap)
    expect(sit.length).toBeGreaterThan(0)
    // Whoever should come in is worth a hundredth of a point more than the man he would replace.
    for (const r of sit) data.projections![r.swap!.player.id] = data.projections![r.player!.id] + 0.01
    session().memo.clear()
    const lineup = ask<LineupSlice>('lineup')
    expect([lineup.changes, lineup.rows.filter((r) => r.swap || r.sit).length, lineup.best.text]).toEqual([0, 0, lineup.current.text])
    expect(lineup.closest?.gap.text).not.toBe('0.0')
  }, 30_000)
})

describe('the title game', () => {
  it('is not called final before it is, and its odds are said once', async () => {
    const me = await titleGame()
    const week = ask<WeekSlice>('week')
    expect(week.matchup?.round).toBe('Title Game')
    expect(week.playoffs).toMatchObject({ heading: 'Title Game', round: 'Title Game' })
    expect(week.stakes).toBeNull()
    const page = ask<MatchupSlice>('matchup', { a: week.matchup!.a.team.id, b: week.matchup!.b.team.id })
    expect([page.matchup.round, page.stakesA, page.stakesB]).toEqual(['Title Game', null, null])
    const team = ask<TeamSlice>('team', { id: me })
    expect(team.playoffs.text).toBe('–')
    expect(team.title.text).toMatch(/^\d+%$/)
  }, 30_000)

  it('leaves out what a trade does to odds the bracket has settled', async () => {
    const me = await titleGame()
    const out = session().analysis.teams.find((t) => playoffsOf(session()).title(t.rosterId) === 0)!
    const deal = swapWith(me, String(out.rosterId))
    run('leverage', { deals: [deal] })
    const slice = ask<DealSlice>('deal', { deal })
    expect([slice.leverage, slice.leverageState]).toEqual([null, 'none'])
    // One week is left, so the verdict has no count of weeks to give.
    expect(slice.sides.map((x) => x.better)).toEqual(['', ''])
  }, 30_000)
})
