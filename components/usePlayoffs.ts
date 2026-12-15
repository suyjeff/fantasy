// The playoffs for the views: lib/playoffMode's read of the league with this week's live slate laid over it, every game
// left projected (lib/bracket projectBracket), and before the playoffs everyone's odds to reach each round.

import { useEffect, useState } from 'react'
import type { Analysis } from '../lib/analysis'
import { projectBracket, type BracketOdds, type LiveSide } from '../lib/bracket'
import type { Forecast } from '../lib/forecast'
import type { Models } from '../lib/models'
import { cachedReach, playReach } from '../lib/playoffOdds'
import { myPlace, playoffView, type MyPlace, type PlayoffView } from '../lib/playoffMode'
import type { ReachRun } from '../lib/seasonBank'
import type { Slate } from '../lib/slate'
import type { LeagueData } from '../lib/useLeagueData'
import { useFantasy } from './FantasyContext'
import { useSlate } from './useSlate'

/** A side of a game being played this week: points now, where it is heading, its spread, starters still to play. */
export type LiveNow = { now: number; mu: number; sd: number; left: number }

export type Playoffs = PlayoffView & {
  mine: MyPlace
  /** The winners' bracket played out from here; before the playoffs, the pairings as they stand. */
  odds: BracketOdds | null
  bowl: BracketOdds | null
  /** Before the playoffs: everyone's odds to play in and win each round, from the forecast's seasons. */
  reach: ReachRun | null
  /** Title odds as they are now: the bracket's once it is set, the forecast's before. */
  title: (rosterId: number) => number | null
  /** Each side of this week's playoff games, live. */
  live: Record<number, LiveNow>
  /** Expected points for a team in a week, for the weeks ahead. */
  mean: (rosterId: number, week: number) => number
}

/** Everyone's round odds from the forecast's seasons, worked out when first asked for. */
const useReach = (f: Forecast | null, on: boolean) => {
  const [state, setState] = useState<{ f: Forecast; r: ReachRun | null } | null>(() => (f && cachedReach(f) ? { f, r: cachedReach(f) } : null))
  useEffect(() => {
    if (!f || !on) return
    const hit = cachedReach(f)
    if (hit) return setState({ f, r: hit })
    const ctl = new AbortController()
    playReach(f, ctl.signal).then((r) => !ctl.signal.aborted && setState({ f, r }))
    return () => ctl.abort()
  }, [f, on])
  return state && state.f === f ? state.r : null
}

type Projected = { odds: BracketOdds | null; bowl: BracketOdds | null }
type At = { view: PlayoffView; live: Record<number, LiveNow>; project: Projected }

/** The playoffs worked out once per league tree (pages/index, via FantasyCtx), live overlay included, for every caller. */
export type PlayoffsShared = {
  mean: (rosterId: number, week: number) => number
  at: (slate: Slate, week: number) => At
}

export const sharePlayoffs = (data: LeagueData, analysis: Analysis, models: Models): PlayoffsShared => {
  const f = models.forecast
  const mean = f ? f.mean : (t: number) => analysis.seasonById[t]?.ppg ?? 100
  const sigma = f?.sigma ?? models.forecastInput.sigmaFallback
  const tau = f?.tau ?? 0
  const project = (view: PlayoffView, live: Record<number, LiveNow>): Projected => {
    const liveSides: Record<number, LiveSide> = {}
    for (const [t, x] of Object.entries(live)) liveSides[Number(t)] = { mu: x.mu, sd: x.sd }
    const p = { mean, sigma, tau, live: liveSides, liveWeek: view.clock.week, points: view.points, sims: 4000 }
    return {
      odds: view.winners && view.phase !== 'regular' ? projectBracket(view.winners, p) : null,
      bowl: view.losers && view.phase !== 'regular' ? projectBracket(view.losers, p) : null,
    }
  }
  let base: PlayoffView | null = null
  let still: At | null = null
  // By slate: the week is the league's, fixed for the tree.
  const bySlate = new WeakMap<Slate, At>()
  return {
    mean,
    at: (slate, week) => {
      base ??= playoffView(data, analysis, models)
      const playoffWeek = base.rounds.flat().includes(week) && (base.phase === 'playoffs' || base.phase === 'done')
      if (!playoffWeek) return (still ??= { view: base, live: {}, project: project(base, {}) })
      const hit = bySlate.get(slate)
      if (hit) return hit
      // This week's playoff games as they stand on the live slate.
      const live: Record<number, LiveNow> = {}
      for (const m of slate.matchups)
        for (const s of [m.a, m.b]) {
          const now = s.starters.reduce((a, id) => a + (slate.byId[id]?.actual ?? slate.byId[id]?.live ?? 0), 0)
          live[s.rosterId] = { now, mu: s.mu, sd: s.sd, left: s.left }
        }
      let view = base
      if (slate.games.some((g) => g.final || g.live)) {
        const points = { ...base.points, [week]: { ...(base.points[week] ?? {}) } }
        for (const [t, x] of Object.entries(live)) points[week][Number(t)] = x.now
        view = playoffView(data, analysis, models, { points, clock: { week: base.clock.week, started: true } })
      }
      const at = { view, live, project: project(view, live) }
      bySlate.set(slate, at)
      return at
    },
  }
}

export const usePlayoffs = (): Playoffs => {
  const { data, analysis, core, models, playoffs } = useFantasy()
  const f = models.forecast
  const { slate, week } = useSlate(data, core)
  const { view, live, project } = playoffs.at(slate, week)
  const reach = useReach(f, view.phase === 'preview' || view.phase === 'regular')
  const set = view.phase === 'playoffs' || view.phase === 'done'
  const title = (t: number) => (set ? (project.odds?.title[t] ?? 0) : (f?.sim[t]?.title ?? null))
  return { ...view, mine: myPlace(view, analysis.myRosterId), ...project, reach: set ? null : reach, title, live, mean: playoffs.mean }
}
