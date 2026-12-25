// One game, win or go home: how wide each player's game runs, and which way the odds lean.
//
// An underdog needs a big week, so a wider spread (more ceiling) helps him; a favourite needs only an ordinary week, so
// a narrower one (more floor) does. Between two starters who project about the same, that decides it.
//
// Each player's spread is his own: his week-to-week variation this season (sd over ppg), shrunk toward his position's
// while his sample is short, times his projection. Spreads are scaled together so a full lineup carries the league's
// measured weekly noise, as the slate and the season simulation do (src/engine/slate).

import { optimalLineup, type Slot } from './lineup'
import type { PlayerMap } from '@/data/types'
import type { PlayerValue } from './war'

/** z for the 20th and 80th percentile games. */
const Z80 = 0.8416
/** Games of a player's own record that weigh as much as his position's spread. */
const CV_PRIOR = 6

/** What a lineup's starters' own spreads (`raw`, points) are scaled by, so together they carry the league's weekly σ. */
export const spreadScale = (raw: number[], sigma: number) =>
  raw.length ? Math.min(2.5, Math.max(0.8, sigma / Math.sqrt(raw.reduce((a, x) => a + x * x, 0) || 1))) : 1

/** Each player's week-to-week spread as a share of his projection: his own season, shrunk toward his position's. */
export const playerCV = (values: Record<string, PlayerValue>, players: PlayerMap, posCV: Record<string, number>) => {
  const cache = new Map<string, number>()
  return (id: string) => {
    const hit = cache.get(id)
    if (hit != null) return hit
    const pos = posCV[players[id]?.pos ?? ''] ?? 0.65
    const v = values[id]
    // Under four points a game, the ratio is noise around zero.
    const own = v && v.games >= 3 && v.ppg >= 4 ? Math.min(1.4, Math.max(0.2, v.sd / v.ppg)) : null
    const cv = own == null ? pos : (v!.games * own + CV_PRIOR * pos) / (v!.games + CV_PRIOR)
    cache.set(id, cv)
    return cv
  }
}

export type Lean = 'ceiling' | 'floor'

/** Under 45% to win, play for ceiling; over 55%, for floor. Between, the projection decides. */
export const leanOf = (p: number): Lean | null => (p < 0.45 ? 'ceiling' : p > 0.55 ? 'floor' : null)

/**
 * A team's expected score and spread with its best lineup by projection (spreads scaled as the slate's are): the
 * opponent's side when no slate reads the week.
 */
export const sideOf = (slots: Slot[], roster: string[], players: PlayerMap, proj: Record<string, number>, cv: (id: string) => number, sigma: number) => {
  const ids = roster.filter((id) => players[id])
  const best = optimalLineup(
    slots,
    ids.map((id) => ({ id, fpos: players[id].fpos, pts: proj[id] ?? 0 })),
  )
  const on = best.assignments.filter((p): p is NonNullable<typeof p> => !!p && p.pts > 0)
  const raw = on.map((p) => cv(p.id) * Math.max(1, p.pts))
  return { mu: best.total, sd: Math.sqrt(raw.reduce((a, x) => a + x * x, 0)) * spreadScale(raw, sigma) }
}

/**
 * Each player's 20th to 80th percentile game. One scale for the week: the lineup that projects the most carries the
 * league's weekly spread.
 */
export const gameRanges = (slots: Slot[], roster: string[], players: PlayerMap, proj: Record<string, number>, cv: (id: string) => number, sigma: number) => {
  const raw = (id: string) => cv(id) * Math.max(1, proj[id] ?? 0)
  const { assignments } = optimalLineup(
    slots,
    roster.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: proj[id] ?? 0 })),
  )
  const k = spreadScale(assignments.flatMap((p) => (p && p.pts > 0 ? [raw(p.id)] : [])), sigma)
  return (id: string) => {
    const m = proj[id] ?? 0
    const s = m > 0 ? raw(id) * k : 0
    return { low: Math.max(0, m - Z80 * s), high: m + Z80 * s }
  }
}
