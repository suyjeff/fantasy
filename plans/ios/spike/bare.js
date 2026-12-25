// The phone's side of the engine: load a league, build it, and answer the first question the app asks of it.
import { loadLeagueData } from '@/data/useLeagueData'
import { buildEngine } from '@/engine/engine'
import { seasonSteps } from '@/engine/seasonBank'
import { DEFAULT_MODEL } from '@/engine/war'

globalThis.go = async (username, leagueId) => {
  const data = await loadLeagueData({ username, leagueId })
  const { forecast } = buildEngine(data, DEFAULT_MODEL).models
  const steps = seasonSteps(forecast)
  let s = steps.next()
  while (!s.done) s = steps.next()
  return { week: data.currentWeek, warnings: data.warnings.length, teams: Object.keys(forecast.sim).length, gamesWithStakes: Object.keys(s.value.stakes).length }
}
