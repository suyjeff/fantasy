// One game, win or go home: how wide each player's game runs, and which way the odds lean.
//
// An underdog needs a big week, so a wider spread (more ceiling) helps him; a favourite needs only an ordinary week, so
// a narrower one (more floor) does. Between two starters who project about the same, that decides it.
//
// A player's spread is his position's at his projection. Spreads are scaled together only where a full lineup has to carry
// the league's measured weekly noise, as the slate and the season simulation do (src/engine/slate).

import { bestLineup, type Slot } from './lineup'
import type { PlayerMap } from '@/data/types'

/** z for the 10th and 90th percentile games: a player's floor and ceiling, on every page. */
export const Z90 = 1.2816

/**
 * Variance of a player's game around his projection: a base plus a slope times the projected points. Fitted on 2019–23 and
 * scored on 2024–26 (research/RESULTS.md); it beat a spread in proportion to the projection, and mixing in the player's
 * own week-to-week swings made it worse.
 */
const VARIANCE: Record<string, [number, number]> = { QB: [20.2, 1.91], RB: [4, 4.16], WR: [0.6, 4.5], TE: [2.8, 3.61], K: [13.5, 0], DEF: [13, 2.3] }
/** Near nothing projected, the spread closes to this many times the projection. */
const MAX_CV = 1.5

/** The spread of a game a player is projected for `pts` in. */
export const gameSd = (pos: string | undefined, pts: number) => {
  const [base, slope] = VARIANCE[pos ?? ''] ?? VARIANCE.WR
  return pts > 0 ? Math.min(MAX_CV * pts, Math.sqrt(base + slope * pts)) : 0
}

/** A game of mean `m` and spread `sd` from a standard normal `z`: a gamma, by the Wilson–Hilferty cube. */
export const gameFrom = (m: number, sd: number, z: number) => {
  if (!(m > 0)) return 0
  if (!(sd > 0)) return m
  const k = (m / sd) ** 2
  const c = 1 - 1 / (9 * k) + z / (3 * Math.sqrt(k))
  return c > 0 ? m * c * c * c : 0
}

/** What a lineup's starters' own spreads (`raw`, points) are scaled by, so together they carry the league's weekly σ. */
export const spreadScale = (raw: number[], sigma: number) =>
  raw.length ? Math.min(2.5, Math.max(0.8, sigma / Math.sqrt(raw.reduce((a, x) => a + x * x, 0) || 1))) : 1

type Lean = 'ceiling' | 'floor'

/** Under 45% to win, play for ceiling; over 55%, for floor. Between, the projection decides. */
export const leanOf = (p: number): Lean | null => (p < 0.45 ? 'ceiling' : p > 0.55 ? 'floor' : null)

/**
 * A team's expected score and spread with its best lineup by projection (spreads scaled as the slate's are): the
 * opponent's side when no slate reads the week.
 */
export const sideOf = (slots: Slot[], roster: string[], players: PlayerMap, proj: Record<string, number>, sigma: number) => {
  const best = bestLineup(slots, roster, players, (id) => proj[id] ?? 0)
  const on = best.assignments.filter((p): p is NonNullable<typeof p> => !!p && p.pts > 0)
  const raw = on.map((p) => gameSd(players[p.id]?.pos, p.pts))
  return { mu: best.total, sd: Math.sqrt(raw.reduce((a, x) => a + x * x, 0)) * spreadScale(raw, sigma) }
}

/** A player's 10th to 90th percentile game at a projection of `pts`. */
export const gameRange = (pos: string | undefined, pts: number) => {
  const sd = gameSd(pos, pts)
  return { low: gameFrom(pts, sd, -Z90), high: gameFrom(pts, sd, Z90) }
}
