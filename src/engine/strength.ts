// Roster strength going into a week, for the reveal's ranking before it (src/engine/recap). It values every player again on the
// weeks before that one, so it is worked out once per build: in the engine's worker for the week the reveal opens on
// (the last one settled), and when asked for any other.

import type { Analysis } from './analysis'
import { playerValues, replacementLevels, rosterStrength, type ModelConfig } from './war'
import type { LeagueData } from '@/data/useLeagueData'

type Strength = Record<number, number> | null
/** A week's strengths, as a build carries them from the worker to the page. */
export type StrengthRead = { key: string; value: Strength }

/**
 * Each roster as it was set for that week, its players valued on the weeks before it, the same way the analysis values
 * them today. Null when the player model reads another season.
 */
const strengthGoingInto = (data: LeagueData, analysis: Analysis, model: ModelConfig, week: number): Strength => {
  if (data.valueSeason !== data.league.season) return null
  const weeks = data.valueWeeks.filter((w) => w < week)
  if (!weeks.length) return null
  const positions = data.league.roster_positions ?? []
  const levels = replacementLevels(data.weekPoints, weeks, data.players, positions, data.league.total_rosters || analysis.teams.length, model.benchFactor)
  const values = playerValues(data.weekPoints, weeks, data.players, levels, analysis.sigma, model)
  const out: Record<number, number> = {}
  for (const t of analysis.teams) {
    const set = data.matchupsByWeek[week]?.find((m) => m.roster_id === t.rosterId)?.players
    out[t.rosterId] = rosterStrength(analysis.slots, set?.length ? set : t.players, data.players, values)
  }
  return out
}

// By the build's teams: they are made with the analysis, and kept as it is ranked again under other power weights, so a
// weight slider's every tick re-ranks without revaluing anyone.
const reads = new WeakMap<Analysis['teams'], Map<string, Strength>>()
const readsOf = (teams: Analysis['teams']) => {
  let m = reads.get(teams)
  if (!m) reads.set(teams, (m = new Map()))
  return m
}
const keyOf = (model: ModelConfig, week: number) => `${week}:${model.benchFactor}:${model.halfLife}:${model.riskAversion}`

/** Strength going into `week`, worked out once per build. */
export const strengthBefore = (data: LeagueData, analysis: Analysis, model: ModelConfig, week: number): Strength => {
  const known = readsOf(analysis.teams)
  const key = keyOf(model, week)
  if (!known.has(key)) known.set(key, strengthGoingInto(data, analysis, model, week))
  return known.get(key)!
}

/** The last settled week's, for a build to carry; null before any week is. */
export const latestStrength = (data: LeagueData, analysis: Analysis, model: ModelConfig): StrengthRead | null => {
  if (!data.regularWeeks.length) return null
  const week = Math.max(...data.regularWeeks)
  return { key: keyOf(model, week), value: strengthBefore(data, analysis, model, week) }
}

/** Takes in the strengths a build came with. */
export const keepStrength = (teams: Analysis['teams'], read: StrengthRead) => void readsOf(teams).set(read.key, read.value)
