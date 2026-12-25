// Your own read on a player: a percentage on his projection, for news the projections have not caught. It is yours alone:
// laid over the model's numbers where a call is about your lineup (Start/Sit, your side of a trade), each time beside a
// mark that says so. The model never sees it, so values, power, odds, suggestions and everyone else's numbers stand.
//
// Manual on purpose. Measured on 2024–25, about a third of a back's one-game workload swing carries into the next, and
// Sleeper's projection already moves by almost exactly that (0.35 per carry or target against 0.34 actual), so an
// automatic box-score adjustment would count it twice.

import type { Horizon } from '@/engine/trades'
import { writeStored, readJson, removeStored } from '@/shared/lib/storage'

export type Adjustment = {
  /** Multiplier minus one: −0.25 takes a quarter off. */
  pct: number
  /** One week only, or every week ahead. */
  scope: 'week' | 'season'
  /** The week it was set for; a one-week read lapses once that week is past. */
  week: number
}

export type Adjustments = Record<string, Adjustment>

const KEY = (leagueId: string) => `ff:adj:v1:${leagueId}`

export const loadAdjustments = (leagueId: string): Adjustments => {
  const raw = readJson<Adjustments>(KEY(leagueId), {})
  return typeof raw === 'object' ? raw : {}
}

export const saveAdjustments = (leagueId: string, adj: Adjustments) => {
  if (Object.keys(adj).length) writeStored(KEY(leagueId), JSON.stringify(adj))
  else removeStored((k) => k === KEY(leagueId))
}

/** Reads still in force: a one-week read for a week the horizon has moved past is dropped. */
export const liveAdjustments = (adj: Adjustments, firstWeek: number | null): Adjustments => {
  const out: Adjustments = {}
  for (const [id, a] of Object.entries(adj)) {
    if (!a || typeof a.pct !== 'number' || !a.pct) continue
    if (a.scope === 'week' && firstWeek != null && a.week < firstWeek) continue
    out[id] = a
  }
  return out
}

const appliesTo = (a: Adjustment, week: number) => (a.scope === 'season' ? week >= a.week : week === a.week)

/** What your read multiplies his points by in a week: 1 with none, or none for that week. */
export const readFactor = (adj: Adjustments, id: string, week: number) => {
  const a = adj[id]
  return a && appliesTo(a, week) ? Math.max(0, 1 + a.pct) : 1
}

/** The weeks ahead with your reads laid on them: a copy, for a call about your lineup. Never handed to the model. */
export const withReads = (horizon: Horizon, adj: Adjustments): Horizon =>
  horizon.map((h) => {
    const moved = Object.keys(adj).filter((id) => h.pts[id] > 0 && readFactor(adj, id, h.week) !== 1)
    return moved.length ? { ...h, pts: { ...h.pts, ...Object.fromEntries(moved.map((id) => [id, h.pts[id] * readFactor(adj, id, h.week)])) } } : h
  })
