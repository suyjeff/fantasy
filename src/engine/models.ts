// Everything built on top of the core analysis: ratings and simulation, league behaviour, and perceived value. Kept apart
// from `analyze` so the simulation does not rerun when only a display preference changes.

import type { Analysis } from './analysis'
import { leagueBehavior, type LeagueBehavior } from './behavior'
import { roomPrices } from './consensus'
import { buildForecast, divisionsOf, ELO, gamesFrom, lineupEdge, pastByWeek, preseasonElo, runElo, SIM, teamRatings, type EloRun, type Forecast, type ForecastInput } from './forecast'
import { faabState, type Faab } from './faab'
import { gameIsFinal, gameIsLive } from './gameTime'
import { teamMoods, type Momentum } from './momentum'
import { buildTeamWeeks, hasMedianGame, opponentRow } from './power'
import type { LeagueData } from '@/data/useLeagueData'
import { mean } from '@/shared/lib/num'

export type Models = {
  forecast: Forecast | null
  forecastInput: ForecastInput
  elo: EloRun
  /**
   * Elo as read today: the results-based rating plus the Elo credit for each team's projected lineup ahead, against
   * the league's average lineup (src/engine/forecast lineupEdge). What Power and the dashboard show as Elo.
   */
  eloRated: Record<number, number>
  /** Elo going into this season: last season's close, regressed, or flat. */
  eloPrior: Record<number, number>
  /** Last season's games, for showing where the prior came from. */
  lastSeasonGames: number
  behavior: LeagueBehavior
  /** Consensus rank priced on the model's value curve, pts/wk. */
  perceived: Record<string, number> | null
  /**
   * What each team was expected to score in each completed week, before it
   * kicked off: its best projected lineup from the roster it had then, plus
   * the manager's lineup habit (src/engine/forecast lineupGap). Keyed rosterId → week.
   */
  expectedPast: Record<number, Record<number, number>>
  /** The league's FAAB picture, when it bids for waivers. */
  faab: Faab | null
  /** Who is on a run and who had a week off form: what the trade read reads this week (see momentum.ts). */
  momentum: Momentum
}

/** Remaining regular-season pairings, one row per game. */
const remainingSchedule = (data: LeagueData) =>
  data.futureWeeks.flatMap((week) => {
    const ms = data.matchupsByWeek[week] ?? []
    const out: { week: number; a: number; b: number }[] = []
    for (const m of ms) {
      const o = opponentRow(ms, m)
      if (o && m.roster_id < o.roster_id) out.push({ week, a: m.roster_id, b: o.roster_id })
    }
    return out
  })

/** The parts built on results and history alone: they do not move when a projection does. */
export type HistoryModels = Pick<Models, 'elo' | 'eloPrior' | 'lastSeasonGames' | 'behavior'> & {
  /** Each team's projected optimal lineup in each completed week (see pastByWeek). */
  past: Record<number, Record<number, number>>
}

/** This week's lineups as set, with the NFL teams whose game has started. */
const lineupsFor = (data: LeagueData): ForecastInput['lineups'] => {
  const week = data.horizon[0]?.week
  const now = Date.now()
  const started = (data.schedule?.games ?? []).filter((g) => g.week === week && (gameIsLive(g, null, now) || gameIsFinal(g, null, now))).flatMap((g) => [g.home, g.away])
  return started.length ? { started, starters: Object.fromEntries((data.matchupsByWeek[week] ?? []).map((m) => [m.roster_id, m.starters ?? []])) } : undefined
}

/** Everything the rating model reads, for a given horizon. */
const forecastInputFor = (data: LeagueData, analysis: Analysis): ForecastInput => {
  const record: ForecastInput['record'] = {}
  for (const s of analysis.seasons) record[s.rosterId] = { wins: s.wins, losses: s.losses, ties: s.ties, pf: s.pf }
  return {
    slots: analysis.slots,
    players: data.players,
    horizon: data.horizon,
    floor: analysis.horizonReplacement,
    teams: analysis.teams.map((t) => ({ rosterId: t.rosterId, players: t.players })),
    teamWeeks: analysis.teamWeeks,
    playedWeeks: data.regularWeeks,
    pastProjections: data.pastProjections,
    schedule: remainingSchedule(data),
    lineups: lineupsFor(data),
    record,
    playoffWeeks: data.playoffWeeks,
    playoffRounds: data.playoffRounds,
    playoffTeams: Number(data.league.settings?.playoff_teams ?? 6),
    sigmaFallback: analysis.sigma * 0.9,
    weeksLeft: data.futureWeeks.length,
    divisions: divisionsOf(data.rosters, data.league.settings?.divisions as number | undefined),
    median: hasMedianGame(data.league) || undefined,
  }
}

/**
 * Elo and league behaviour. Neither reads the weeks ahead, so they are built from the league as loaded and kept when
 * you nudge a player's projection.
 */
export const buildHistory = (data: LeagueData, analysis: Analysis): HistoryModels => {
  const ids = analysis.teams.map((t) => t.rosterId)
  const marginSd = analysis.sigma * Math.SQRT2

  // Elo: last season's close, regressed, as the prior.
  let eloPrior: Record<number, number> = {}
  let lastSeasonGames = 0
  if (data.history?.weeks.length) {
    const prevTeamWeeks = buildTeamWeeks(data.history.matchupsByWeek, data.history.weeks, analysis.slots, data.players)
    const prevGames = gamesFrom(prevTeamWeeks, data.history.weeks, data.history.rosterMap)
    lastSeasonGames = prevGames.length
    eloPrior = preseasonElo(runElo(prevGames, ids, {}, marginSd).final)
  }
  // Each team's projected lineup in the weeks played: Elo judges every result against it.
  const past = pastByWeek(forecastInputFor(data, analysis))
  const elo = runElo(gamesFrom(analysis.teamWeeks, data.regularWeeks), ids, eloPrior, marginSd, past)

  const behavior = leagueBehavior({
    rosterIds: ids,
    season: data.league.season,
    transactions: data.transactions,
    history: data.history,
    players: data.players,
    market: analysis.tradeMarket,
    matchupsByWeek: data.matchupsByWeek,
  })
  return { elo, eloPrior, lastSeasonGames, behavior, past }
}

/** The forward-looking parts: ratings, the season simulation, past expectations and consensus prices. */
export const buildModels = (data: LeagueData, analysis: Analysis, history: HistoryModels = buildHistory(data, analysis)): Models => {
  const { past } = history
  // Elo read today: each lineup ahead credited against the league's average one. It moves with your projection
  // nudges, so it is built here, not with the history.
  const ids = analysis.teams.map((t) => t.rosterId)
  const lineups = ids.map((r) => analysis.needs[r]?.lineup ?? 0).filter((x) => x > 0)
  const avgLineup = mean(lineups)
  const eloRated = Object.fromEntries(ids.map((r) => [r, (history.elo.final[r] ?? ELO.base) + lineupEdge(analysis.needs[r]?.lineup, avgLineup, analysis.sigma)])) as Record<number, number>
  const forecastInput = forecastInputFor(data, analysis)
  const forecast = data.horizon.length && data.horizonSource === 'projections' ? buildForecast(forecastInput, SIM.sims, past) : null
  const ratings = forecast?.ratings ?? teamRatings({ ...forecastInput, horizon: [] }, past).ratings
  const expectedPast: Models['expectedPast'] = {}
  for (const r of ratings) {
    const byWeek: Record<number, number> = {}
    for (const w of Object.keys(past).map(Number)) if (past[w][r.rosterId] > 0) byWeek[w] = past[w][r.rosterId] + r.lineupGap
    expectedPast[r.rosterId] = byWeek
  }

  // A player the consensus does not rank (or the matcher missed) is read at the
  // model's own value rather than zero, so a miss never looks like a free player.
  const perceived = data.consensus ? roomPrices(data.consensus, analysis.market) : null

  const momentum: Momentum = { form: analysis.form, teams: teamMoods(analysis.seasons, forecast?.sim, data.futureWeeks.length), market: analysis.tradeMarket }

  return { ...history, eloRated, forecast, forecastInput, perceived, expectedPast, faab: faabState(data, analysis), momentum }
}
