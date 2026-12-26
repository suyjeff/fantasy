// What the player and team sheets work out for themselves.

import type { LeagueData } from '@/data/loadLeague'
import { mean } from '@/shared/lib/num'
import type { Analysis } from './analysis'
import type { Availability } from './availability'
import type { Models } from './models'

/** A player week by week: scored against projected, then the weeks ahead. `final` is his score this week once his game is over. */
export const playerWeeks = (data: LeagueData, id: string, now: { week: number; final: number | null }) => {
  const own = !data.pointsSource.startsWith('proxy')
  const past = own ? data.valueWeeks : []
  const ahead = data.horizonSource === 'projections' ? data.horizon.map((h) => h.week).filter((w) => !past.includes(w)) : []
  const weeks = [...past, ...ahead]
  return {
    weeks,
    // This week's column fills in once his game is final, before the week itself closes.
    actual: weeks.map((w) => (past.includes(w) ? (data.weekPoints[w]?.[id] ?? null) : w === now.week ? now.final : null)),
    // Ahead, the number "projected" means everywhere; for weeks played, what Sleeper said before the game.
    projected: weeks.map((w) => (past.includes(w) ? (data.pastProjections[w]?.[id] ?? null) : (data.projectionsByWeek[w]?.[id] ?? null))),
    // His current team's opponent each week, for the readout; a traded player's old games read against his new team's.
    labels: weeks.map((w) => {
      const opp = data.schedule?.opp[data.players[id]?.team ?? '']?.[w]
      return opp ? `vs ${opp}` : null
    }),
  }
}

/**
 * The decision a player's sheet raises, if any: keep one of yours on the edge of the roster (little value over a free agent,
 * or hurt without much), or claim a free agent worth it. Not for a stud or another team's player.
 */
export const playerCall = (standing: Availability, market: number | undefined, out: boolean): 'keep' | 'claim' | null =>
  standing.kind === 'mine' && ((market ?? 0) < 2.5 || (out && (market ?? 0) < 5)) ? 'keep' : (standing.kind === 'fa' || standing.kind === 'waivers') && (market ?? 0) > 0.5 ? 'claim' : null

/** The league's average best lineup, points a week. */
export const leagueLineup = (analysis: Analysis) => mean(analysis.teams.map((t) => analysis.needs[t.rosterId]?.lineup ?? 0).filter((x) => x > 0))

/** A team's game in the forecast's next week, with its own chance to win. */
export const nextGameOf = (models: Models, rosterId: number) => {
  const g = models.forecast?.nextWeek.find((x) => x.a === rosterId || x.b === rosterId)
  return g ? { ...g, opp: g.a === rosterId ? g.b : g.a, p: g.a === rosterId ? g.pA : 1 - g.pA } : null
}
