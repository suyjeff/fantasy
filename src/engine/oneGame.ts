// One game, win or go home: the lineup that is likeliest to win this week, not the one that projects the most.
//
// A lineup's score is a sum of starters, each a projection with a spread. Against one opponent the chance to win is
// P(you − them > 0) = Φ((μ − μo) / √(σ² + σo²)). Points still count most, but the spread matters as well: an
// underdog needs a big week, so a wider spread (more ceiling) raises his odds; a favourite needs only an ordinary week,
// so a narrower one (more floor) does. Between two starters who project about the same, that decides it.
//
// Each player's spread is his own: his week-to-week variation this season (sd over ppg), shrunk toward his position's
// while his sample is short, times his projection. Spreads are scaled together so a full lineup carries the league's
// measured weekly noise, as the slate and the season simulation do (src/engine/slate).

import { phi, phiInv } from './forecast'
import { optimalLineup, type Slot } from './lineup'
import type { PlayerMap } from '@/data/types'
import type { PlayerValue } from './war'

/** z for the 20th and 80th percentile games. */
const Z80 = 0.8416
/** Games of a player's own record that weigh as much as his position's spread. */
const CV_PRIOR = 6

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

export type OneGameCall = {
  slot: number
  /** Who starts for the odds. */
  start: string
  /** Who the projection had there. */
  sit: string
  kind: Lean
  /** start's projection minus sit's: what the odds give up in points (usually a little). */
  dProj: number
  /** Win odds gained, 0–1. */
  dWin: number
}

export type OneGame = {
  /** Win odds with the lineup that projects the most. */
  p: number
  /** Win odds with the lineup likeliest to win. */
  pBest: number
  /** Which way the odds lean: an underdog plays for ceiling, a favourite for floor; null near a coin flip. */
  lean: Lean | null
  /** Starters that change from the projected lineup for the odds, biggest gain first. */
  calls: OneGameCall[]
  /** Each slot's starter in the lineup likeliest to win. */
  lineup: (string | null)[]
  /** A player's 20th to 80th percentile game. */
  range: (id: string) => { low: number; high: number }
  /** Win odds with `id` in slot `slot` of the lineup likeliest to win (everyone else as is). */
  pWith: (slot: number, id: string) => number
}

export type OneGameInput = {
  slots: Slot[]
  roster: string[]
  players: PlayerMap
  proj: Record<string, number>
  cv: (id: string) => number
  /** The opponent's expected score and spread. */
  opp: { mu: number; sd: number }
  /** The league's weekly team-score noise. */
  sigma: number
  /** Players whose games have started: they stay where they are. */
  locked?: Set<string>
  /**
   * The win odds the app shows for this game (the slate's, or the season model's). When given, the opponent's mean is
   * set so the projected lineup reads exactly these odds, and the lean and the changes are read from the same number.
   */
  p?: number
}

/** The changes worth showing: each one's own gain in win odds is above zero (a change that only helps alongside another is not). */
export const shownCalls = (calls: OneGameCall[]) => calls.filter((c) => c.dWin > 0)

/** A change's gain in win odds: "+3%", or "+<1%" under half a point; never rounded up to look bigger. */
export const winGain = (dWin: number) => (dWin < 0.005 ? '+<1%' : `+${Math.round(dWin * 100)}%`)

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
  const v = raw.reduce((a, b) => a + b * b, 0)
  const k = Math.min(2.5, Math.max(0.8, sigma / Math.sqrt(v || 1)))
  return { mu: best.total, sd: Math.sqrt(v) * k }
}

/** Smallest gain in win odds worth a change: under it, the projection's lineup stands. */
const MIN_GAIN = 0.004

export const oneGame = (input: OneGameInput): OneGame | null => {
  const { slots, players, proj, cv, sigma } = input
  let opp = input.opp
  const roster = input.roster.filter((id) => players[id])
  if (!slots.length || !roster.length) return null
  const best = optimalLineup(
    slots,
    roster.map((id) => ({ id, fpos: players[id].fpos, pts: proj[id] ?? 0 })),
  )
  const base = best.assignments.map((p) => p?.id ?? null)
  const raw = (id: string) => cv(id) * Math.max(1, proj[id] ?? 0)
  const starters = base.filter((x): x is string => !!x && (proj[x] ?? 0) > 0)
  // One scale for the week: the projected lineup carries the league's weekly spread, and a change moves it from there.
  const k = Math.min(2.5, Math.max(0.8, sigma / Math.sqrt(starters.reduce((a, id) => a + raw(id) ** 2, 0) || 1)))
  const sd = (id: string) => ((proj[id] ?? 0) > 0 ? raw(id) * k : 0)
  const winOf = (mu: number, v: number) => {
    const t = v + opp.sd ** 2
    return t > 1e-9 ? phi((mu - opp.mu) / Math.sqrt(t)) : mu > opp.mu ? 1 : mu < opp.mu ? 0 : 0.5
  }
  const total = (ids: (string | null)[]) => {
    let mu = 0
    let v = 0
    for (const id of ids) if (id) (mu += proj[id] ?? 0), (v += sd(id) ** 2)
    return { mu, v }
  }
  const t0 = total(base)
  if (input.p != null && input.p > 0.001 && input.p < 0.999) opp = { ...opp, mu: t0.mu - phiInv(input.p) * Math.sqrt(t0.v + opp.sd ** 2) }
  const p = winOf(t0.mu, t0.v)
  const range = (id: string) => {
    const m = proj[id] ?? 0
    const s = sd(id)
    return { low: Math.max(0, m - Z80 * s), high: m + Z80 * s }
  }

  // Single swaps from the bench, the best one at a time, while one raises the odds. Started games stay put.
  const locked = input.locked ?? new Set<string>()
  const lineup = [...base]
  let cur = t0
  for (let round = 0; round < 6; round++) {
    const inLineup = new Set(lineup.filter(Boolean) as string[])
    const pNow = winOf(cur.mu, cur.v)
    let pick: { i: number; id: string; t: { mu: number; v: number }; p: number } | null = null
    lineup.forEach((out, i) => {
      if (out && locked.has(out)) return
      for (const id of roster) {
        if (inLineup.has(id) || locked.has(id) || !((proj[id] ?? 0) > 0)) continue
        if (!players[id].fpos.some((f) => slots[i].eligible.includes(f))) continue
        const t = { mu: cur.mu - (out ? (proj[out] ?? 0) : 0) + (proj[id] ?? 0), v: cur.v - (out ? sd(out) ** 2 : 0) + sd(id) ** 2 }
        const q = winOf(t.mu, t.v)
        if (q - pNow > MIN_GAIN && (!pick || q > pick.p)) pick = { i, id, t, p: q }
      }
    })
    if (!pick) break
    const { i, id, t } = pick as { i: number; id: string; t: { mu: number; v: number } }
    lineup[i] = id
    cur = t
  }
  const pBest = winOf(cur.mu, cur.v)

  const calls: OneGameCall[] = []
  lineup.forEach((id, i) => {
    const was = base[i]
    if (!id || !was || id === was) return
    // Its own gain: the projected lineup with this one change.
    const t = { mu: t0.mu - (proj[was] ?? 0) + (proj[id] ?? 0), v: t0.v - sd(was) ** 2 + sd(id) ** 2 }
    calls.push({ slot: i, start: id, sit: was, kind: sd(id) > sd(was) ? 'ceiling' : 'floor', dProj: (proj[id] ?? 0) - (proj[was] ?? 0), dWin: winOf(t.mu, t.v) - p })
  })
  calls.sort((a, b) => b.dWin - a.dWin)

  const pWith = (slot: number, id: string) => {
    const out = lineup[slot]
    if (out === id) return pBest
    const at = lineup.indexOf(id)
    // Already starting elsewhere: the two trade places, which changes nothing in total.
    if (at >= 0) return pBest
    return winOf(cur.mu - (out ? (proj[out] ?? 0) : 0) + (proj[id] ?? 0), cur.v - (out ? sd(out) ** 2 : 0) + sd(id) ** 2)
  }

  return { p, pBest, lean: leanOf(p), calls, lineup, range, pWith }
}
