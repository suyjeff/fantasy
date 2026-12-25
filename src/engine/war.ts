// A wins-above-replacement model for a fantasy league.
//
//   1. Replacement level per position per week = the points scored by the player
//      ranked just past "everyone a team would start" plus a bench buffer. With
//      benchFactor=0 that is the worst weekly starter (classic VBD); ~0.6 puts it
//      at "best player sitting on waivers".
//   2. Points above replacement (PAR) per week = player points minus that level.
//   3. Wins: a team facing a random opponent wins with probability
//      Phi(margin / sigma_margin). Adding PAR to an average team moves it from 0.5
//      to Phi(PAR / sigma_margin). The difference is wins added that week.
//      WAR = sum over played weeks. Big weeks are capped naturally: 60 points
//      does not win you more than one game.

import { optimalLineup, startingSlots, starterDemand, type LineupPlayer, type Slot } from './lineup'
import type { PlayerMap } from '@/data/types'
import { mean, phi, quantile, round2, sampleSd } from '@/shared/lib/num'

export type WeekPoints = Record<number, Record<string, number>>

export type ModelConfig = {
  /** Bench buffer on top of starter demand when locating replacement level. */
  benchFactor: number
  /** Half-life in weeks for recency weighting. 0 disables it. */
  halfLife: number
  /** Penalty per point of weekly standard deviation for the risk-adjusted view. */
  riskAversion: number
}

export const DEFAULT_MODEL: ModelConfig = { benchFactor: 0.6, halfLife: 4, riskAversion: 0.25 }

export type ReplacementLevels = Record<number, Record<string, number>> // week -> pos -> pts

/** The mean points of the players ranked `from` up to `to` at each position the league starts, best first. */
const meanAtRanks = (
  pts: Record<string, number>,
  players: PlayerMap,
  rosterPositions: string[],
  numTeams: number,
  range: (starters: number, players: number) => [from: number, to: number],
): Record<string, number> => {
  const byPos: Record<string, number[]> = {}
  for (const id of Object.keys(pts)) {
    const pos = players[id]?.pos
    if (pos) (byPos[pos] ??= []).push(pts[id])
  }
  const out: Record<string, number> = {}
  for (const [pos, starters] of Object.entries(starterDemand(rosterPositions, numTeams))) {
    const sorted = (byPos[pos] ?? []).sort((a, b) => b - a)
    out[pos] = round2(mean(sorted.slice(...range(starters, sorted.length))))
  }
  return out
}

/**
 * Replacement level at each position: the points of the player ranked just past everyone the league starts there.
 * `benchFactor` pushes the line past the last starter and into the bench, roughly where a waiver pickup sits.
 */
export const replacementLevel = (
  pts: Record<string, number>,
  players: PlayerMap,
  rosterPositions: string[],
  numTeams: number,
  benchFactor: number,
): Record<string, number> =>
  meanAtRanks(pts, players, rosterPositions, numTeams, (starters, n) => {
    const at = Math.min(Math.max(1, Math.round(starters * (1 + benchFactor))), n) - 1
    // A three-player band, so one odd score does not move the line.
    return [Math.max(0, at - 1), at + 2]
  })

/** Replacement level in each of the weeks played. */
export const replacementLevels = (
  weekPoints: WeekPoints,
  weeks: number[],
  players: PlayerMap,
  rosterPositions: string[],
  numTeams: number,
  benchFactor: number,
): ReplacementLevels => Object.fromEntries(weeks.map((w) => [w, replacementLevel(weekPoints[w] ?? {}, players, rosterPositions, numTeams, benchFactor)]))

/** Mean points of the players who would actually start at a position league-wide. */
export const averageStarter = (pts: Record<string, number>, players: PlayerMap, rosterPositions: string[], numTeams: number): Record<string, number> =>
  meanAtRanks(pts, players, rosterPositions, numTeams, (starters) => [0, Math.max(1, Math.round(starters))])

/**
 * Roster-blind value: points per week above the position's replacement level. This is what a player is worth to
 * *someone*. Feed it points per week he plays (horizonValues `perActive`): a bye inside an arbitrary window is not a
 * reason to mark him down.
 */
export const marketValues = (pts: Record<string, number>, players: PlayerMap, replacement: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const id of Object.keys(pts)) {
    const pos = players[id]?.pos
    if (pos) out[id] = round2(pts[id] - (replacement[pos] ?? 0))
  }
  return out
}

/** Each player's rank at his position by a value, 1 the highest. */
export const rankByPos = (ids: string[], valueOf: (id: string) => number, players: PlayerMap): Record<string, number> => {
  const byPos: Record<string, string[]> = {}
  for (const id of ids) {
    const pos = players[id]?.pos
    if (pos) (byPos[pos] ??= []).push(id)
  }
  const ranks: Record<string, number> = {}
  for (const at of Object.values(byPos)) at.sort((a, b) => valueOf(b) - valueOf(a)).forEach((id, i) => (ranks[id] = i + 1))
  return ranks
}

/**
 * Standard deviation of a single team's weekly score. Prefer the league's real
 * team scores; fall back to summing positional variance over the starting slots.
 */
export const teamScoreSigma = (
  teamScores: number[],
  weekPoints: WeekPoints,
  weeks: number[],
  players: PlayerMap,
  rosterPositions: string[],
  numTeams: number,
): number => {
  if (teamScores.length >= 8) return sampleSd(teamScores)
  const demand = starterDemand(rosterPositions, numTeams)
  const slots = startingSlots(rosterPositions)
  const perPosVar: Record<string, number> = {}
  for (const pos of Object.keys(demand)) {
    // Variance of a typical starter: average within-player variance among the top N at the position.
    const seasonPts: Record<string, number[]> = {}
    for (const week of weeks) {
      const pts = weekPoints[week] ?? {}
      for (const id of Object.keys(pts)) {
        if (players[id]?.pos !== pos) continue
        ;(seasonPts[id] ??= []).push(pts[id])
      }
    }
    const ranked = Object.values(seasonPts)
      .filter((xs) => xs.length >= 3)
      .sort((a, b) => mean(b) - mean(a))
      .slice(0, Math.max(1, Math.round(demand[pos])))
    perPosVar[pos] = mean(ranked.map((xs) => sampleSd(xs) ** 2))
  }
  const total = slots.reduce((acc, slot) => {
    const vars = slot.eligible.map((p) => perPosVar[p] ?? 0)
    return acc + mean(vars)
  }, 0)
  return Math.sqrt(total) || 20
}

export type PlayerValue = {
  id: string
  games: number
  ppg: number
  sd: number
  floor: number
  ceiling: number
  riskAdjPpg: number
  parPerGame: number
  war: number
  /** Recency-weighted WAR per game: what the player is worth right now. */
  recentWarPerGame: number
  weekly: { week: number; pts: number; par: number; war: number }[]
}

export const playerValues = (
  weekPoints: WeekPoints,
  weeks: number[],
  players: PlayerMap,
  levels: ReplacementLevels,
  teamSigma: number,
  config: ModelConfig,
): Record<string, PlayerValue> => {
  const sigmaMargin = Math.max(1, teamSigma * Math.SQRT2)
  const lastWeek = weeks.length ? Math.max(...weeks) : 0
  const perPlayer: Record<string, PlayerValue['weekly']> = {}
  for (const week of weeks) {
    const pts = weekPoints[week] ?? {}
    for (const id of Object.keys(pts)) {
      const pos = players[id]?.pos
      if (!pos) continue
      const repl = levels[week]?.[pos]
      if (repl === undefined) continue
      const par = pts[id] - repl
      const war = phi(par / sigmaMargin) - 0.5
      ;(perPlayer[id] ??= []).push({ week, pts: pts[id], par, war })
    }
  }
  const out: Record<string, PlayerValue> = {}
  for (const id of Object.keys(perPlayer)) {
    const weekly = perPlayer[id].sort((a, b) => a.week - b.week)
    const scores = weekly.map((w) => w.pts)
    const sorted = [...scores].sort((a, b) => a - b)
    const ppg = mean(scores)
    const sd = sampleSd(scores)
    const par = weekly.reduce((a, w) => a + w.par, 0)
    const war = weekly.reduce((a, w) => a + w.war, 0)
    let wSum = 0
    let wWar = 0
    for (const w of weekly) {
      const weight = config.halfLife > 0 ? Math.pow(0.5, (lastWeek - w.week) / config.halfLife) : 1
      wSum += weight
      wWar += weight * w.war
    }
    out[id] = {
      id,
      games: weekly.length,
      ppg,
      sd,
      floor: quantile(sorted, 0.25),
      ceiling: quantile(sorted, 0.75),
      riskAdjPpg: ppg - config.riskAversion * sd,
      parPerGame: par / weekly.length,
      war,
      recentWarPerGame: wSum ? wWar / wSum : 0,
      weekly,
    }
  }
  return out
}

/** The bench players a roster's strength counts, and what each counts for beside a starter. */
const BENCH = { depth: 3, weight: 0.25 }

/**
 * Forward-looking roster strength: optimal lineup by recent WAR/game plus a
 * discounted bench. Used as the roster component of power rankings.
 */
export const rosterStrength = (
  slots: Slot[],
  ids: string[],
  players: PlayerMap,
  values: Record<string, PlayerValue>,
): number => {
  const lineupPlayers = ids
    .filter((id) => players[id])
    .map<LineupPlayer>((id) => ({ id, fpos: players[id].fpos, pts: values[id]?.recentWarPerGame ?? 0 }))
  const lineup = optimalLineup(slots, lineupPlayers)
  const started = new Set(lineup.assignments.filter(Boolean).map((p) => p!.id))
  const bench = lineupPlayers
    .filter((p) => !started.has(p.id) && p.pts > 0)
    .sort((a, b) => b.pts - a.pts)
    .slice(0, BENCH.depth)
  return lineup.total + BENCH.weight * bench.reduce((a, p) => a + p.pts, 0)
}
