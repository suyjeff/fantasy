// Who on the wire would start for you. Apart from src/engine/search, which runs the trade searches through the engine's
// worker, so the moves and the phone can read this without it.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import { tradeBase } from './tradeBase'
import { findTargets, type TradeTarget } from './trades'

/**
 * Free agents who would start for you (or for `rosterId`), best first, with the cut the add
 * forces already priced in. Only the top of the pool by expected points is
 * solved, which is where every useful add lives.
 */
export const waiverTargets = (data: LeagueData, analysis: Analysis, opts: { pool?: number; limit?: number; weeks?: number[]; rosterId?: number } = {}): TradeTarget[] => {
  const rid = opts.rosterId ?? analysis.myRosterId
  if (rid == null || !data.horizon.length) return []
  // Only the weeks asked for (in the playoffs, the ones you still play): a pickup is worth what he adds to those.
  const horizon = opts.weeks ? data.horizon.filter((h) => opts.weeks!.includes(h.week)) : data.horizon
  if (!horizon.length) return []
  const perWeek = opts.weeks ? meanPts(horizon) : analysis.horizon.perWeek
  const fa = Object.keys(perWeek)
    .filter((id) => data.players[id] && analysis.rosteredBy[id] == null)
    .sort((a, b) => perWeek[b] - perWeek[a])
    .slice(0, opts.pool ?? 150)
  const base = tradeBase(data, analysis, rid)
  return base ? findTargets({ ...base, horizon, pts: perWeek, others: [], rosteredBy: analysis.rosteredBy, freeAgents: fa, limit: opts.limit ?? 40 }) : []
}

/** Each player's mean points over some weeks (a week he has no projection counts as zero). */
const meanPts = (horizon: LeagueData['horizon']) => {
  const out: Record<string, number> = {}
  for (const h of horizon) for (const [id, p] of Object.entries(h.pts)) out[id] = (out[id] ?? 0) + p / horizon.length
  return out
}
