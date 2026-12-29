// A golden league (scripts/golden/leagues.ts) open in src/native itself, for the tests here.

import { vi } from 'vitest'
import { LEAGUES } from '../../../scripts/golden/leagues'
import type { LeagueData } from '@/data/loadLeague'
import engine from '..'
import { adopt, session } from '../session'
import { asker, everyScreen, memoryHost, type League } from './everyScreen'
import { liveReplies } from './live13'
import { summaries, withSummaries } from './plays13'

/** The golden leagues, and the audit league's week with its games on. */
export const FIXTURES = [...Object.keys(LEAGUES), 'live13']
export const { ask, run } = asker(engine)

/** Opens a league and builds it; the clock is the league's own (fake timers must be on). */
export const openLeague = async (name: string): Promise<LeagueData> => {
  engine.setHost(memoryHost())
  const live = name === 'live13'
  const data = await LEAGUES[live ? 'wk13' : name].load()
  if (name === 'asgm11') vi.stubGlobal('fetch', async () => ({ ok: false, status: 404, statusText: '', text: async () => '', json: async () => null }))
  adopt({ username: data.me.username ?? '', leagueId: data.league.league_id }, data)
  engine.build()
  if (live) {
    const replies = await liveReplies(data)
    vi.setSystemTime(replies.at)
    engine.live(JSON.stringify(replies))
    vi.stubGlobal('fetch', withSummaries(summaries(data, replies), fetch as (url: string) => unknown))
  }
  await engine.extras()
  await engine.readPlays()
  return data
}

const openNow = (): League => {
  const { me, data } = session()
  return { me: me == null ? '' : String(me), teams: data.rosters.map((r) => String(r.roster_id)), week: data.state.week }
}
/** Every screen of the league open now. */
export const everyScreenNow = () => everyScreen(engine, openNow())
