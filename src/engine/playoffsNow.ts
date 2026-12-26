// The playoffs as every screen reads them: src/engine/playoffMode's read of the league with this week's live slate laid
// over it, every game left projected (src/engine/bracket projectBracket), and before the playoffs everyone's odds to
// reach each round.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import { projectBracket, type BracketOdds, type LiveSide } from './bracket'
import type { Models } from './models'
import { bracketsBefore, myPlace, playoffView, pointsBefore, teamPlayoffs, type MyPlace, type PlayoffView, type TeamPlayoffs } from './playoffMode'
import type { ReachRun } from './seasonBank'
import type { Slate } from './slate'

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
  /** The bracket is set: the playoffs are on or over. */
  set: boolean
  /** A team's place in them once they are set (src/engine/playoffMode teamPlayoffs); null before. */
  status: (rosterId: number) => TeamPlayoffs | null
  /** Title odds at the start of each round so far (sharePlayoffs trail). */
  trail: () => TrailPoint[]
}

type Projected = { odds: BracketOdds | null; bowl: BracketOdds | null }
type At = { view: PlayoffView; live: Record<number, LiveNow>; project: Projected }

/** Everyone's title odds at the start of a round (or, last, once a champion is crowned). */
export type TrailPoint = { round: number; label: string; title: Record<number, number> }

/** The playoffs worked out once per league tree (src/App, via FantasyCtx), live overlay included, for every caller. */
export type PlayoffsShared = {
  at: (slate: Slate, week: number) => At
  /** Title odds at the start of each round played so far, the current one last (worked out when first asked for). */
  trail: () => TrailPoint[]
}

export const sharePlayoffs = (data: LeagueData, analysis: Analysis, models: Models): PlayoffsShared => {
  const f = models.forecast
  const mean = f ? f.mean : (t: number) => analysis.seasonById[t]?.ppg ?? 100
  const sigma = f?.sigma ?? models.forecastInput.sigmaFallback
  const tau = f?.tau ?? 0
  const project = (view: PlayoffView, live: Record<number, LiveNow>, sims = 4000): Projected => {
    const liveSides: Record<number, LiveSide> = {}
    for (const [t, x] of Object.entries(live)) liveSides[Number(t)] = { mu: x.mu, sd: x.sd }
    const p = { mean, sigma, tau, live: liveSides, liveWeek: view.clock.week, points: view.points, sims }
    // Each side is played out when something first reads it: most pages show the title side alone, or neither.
    let odds: BracketOdds | null | undefined
    let bowl: BracketOdds | null | undefined
    return {
      get odds() {
        return (odds ??= view.winners && view.phase !== 'regular' ? projectBracket(view.winners, p) : null)
      },
      get bowl() {
        return (bowl ??= view.losers && view.phase !== 'regular' ? projectBracket(view.losers, p) : null)
      },
    }
  }
  let base: PlayoffView | null = null
  let still: At | null = null
  let trail: TrailPoint[] | null = null
  // By slate: the week is the league's, fixed for the tree.
  const bySlate = new WeakMap<Slate, At>()
  return {
    trail: () => {
      base ??= playoffView(data, analysis, models)
      if (trail) return trail
      const v0 = base
      const w = v0.winners
      if (!w || (v0.phase !== 'playoffs' && v0.phase !== 'done')) return (trail = [])
      const out: TrailPoint[] = []
      const upTo = w.champion != null ? w.rounds.length - 1 : v0.round
      for (let r = 0; r <= upTo; r++) {
        const now = r === v0.round && w.champion == null
        // A round as it stood at its start: its results and every later one's undone, its weeks' points not yet in.
        const v = now
          ? v0
          : playoffView(data.brackets ? { ...data, brackets: bracketsBefore(data.brackets, r + 1) } : data, analysis, models, {
              points: pointsBefore(v0.points, v0.rounds, r),
              clock: { week: v0.rounds[r]?.[0] ?? v0.clock.week, started: false },
            })
        out.push({ round: r, label: w.rounds[r].name, title: project(v, {}, now ? 4000 : 2000).odds?.title ?? {} })
      }
      if (w.champion != null) out.push({ round: w.rounds.length, label: 'Champion', title: Object.fromEntries(Object.keys(w.seeds).map((t) => [t, Number(t) === w.champion ? 1 : 0])) })
      return (trail = out)
    },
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

/** Whether everyone's odds to reach each round are worth simulating: only before the bracket is set. */
export const wantsReach = (at: At) => at.view.phase === 'preview' || at.view.phase === 'regular'

/** The playoffs from a shared read of them (sharePlayoffs `at` and `trail`), with `reach` once it has been simulated. */
export const playoffsNow = ({ view, live, project }: At, trail: () => TrailPoint[], models: Models, me: number | null, reach: ReachRun | null): Playoffs => {
  const f = models.forecast
  const set = view.phase === 'playoffs' || view.phase === 'done'
  const title = (t: number) => (set ? (project.odds?.title[t] ?? 0) : (f?.sim[t]?.title ?? null))
  const status = (t: number) => (set ? teamPlayoffs(view, project.odds, project.bowl, t) : null)
  return {
    ...view,
    mine: myPlace(view, me),
    // Read through, not copied: a spread would play both brackets out.
    get odds() {
      return project.odds
    },
    get bowl() {
      return project.bowl
    },
    reach: set ? null : reach,
    title,
    live,
    set,
    status,
    trail,
  }
}
