// Start or sit: who to play this week, from the model's week and a simulation of it.
//
// Each player is his week as the model sees it (data.horizon: Sleeper's projection with prop lines, injury odds and
// roles folded in), a chance he suits up, and a spread: his own week-to-week variation shrunk toward his position's
// (src/engine/oneGame playerCV), scaled so a lineup carries the league's measured weekly noise. A week is drawn from that
// thousands of times. A game he plays is right-skewed and never below zero (a gamma, drawn through the normal by the
// Wilson–Hilferty cube); a game he misses is a zero. Teammates move together where they share a game: a quarterback
// with his pass catchers, a defense against the offense it faces. That matters most for combos, where a stack raises
// the ceiling and lowers the floor at once.
//
// The call is the one with more expected points, unless your matchup's odds say otherwise: an underdog wins more
// often with the higher ceiling, a favourite with the higher floor (the same rule as src/engine/oneGame). How sure it is comes
// from the draws themselves: how often the pick outscores the next best. Under 60% is close, and a close call says why
// and what would move it, rather than pretending to be sure.

import { phi, phiInv } from '@/engine/forecast'
import { optimalLineup, type Slot } from '@/engine/lineup'
import { pronouns, type Pronouns } from '@/shared/lib/pronoun'
import type { PlayerMap } from '@/data/types'

/** The most players in one comparison, and in each set of a combo. */
export const MAX_PICKS = 4
export const SET_SIZE = 2
/** Draws per comparison: enough that a share is good to about a point, cheap enough to run on every change. */
export const DRAWS = 4000

// ---------- One week, as numbers ----------

export type Outlook = {
  id: string
  pos: string
  /** NFL team, and the team it plays this week: for who moves with whom. */
  team: string | null
  opp: string | null
  /** Expected points, a missed game counted as zero: the model's week. */
  mean: number
  /** Chance he plays at all (0 on a bye or ruled out). */
  play: number
  /** Spread of a game he plays. */
  sd: number
}

/**
 * A game already over: what he scored, with nothing left to chance. A final game with no points posted is a game he
 * did not play (the stats feed lists only players who played), so it counts as a zero, not as his projection.
 */
export const finalGame = (scored: number | null | undefined) => ({ mean: scored ?? 0, play: 1, sd: 0 })

/** Points in a game he plays: the expectation with the chance of a zero taken back out. */
export const ifPlays = (o: Pick<Outlook, 'mean' | 'play'>) => (o.play > 0 ? o.mean / o.play : 0)

/** Mean and variance of a week that is a zero with chance 1 − play, else a game of `m` ± `sd`. */
export const momentsOf = (o: Pick<Outlook, 'mean' | 'play' | 'sd'>) => {
  const q = Math.max(0, Math.min(1, o.play))
  const m = ifPlays(o)
  return { mean: q * m, variance: q * o.sd ** 2 + q * (1 - q) * m ** 2 }
}

const PASS = new Set(['WR', 'TE'])

/**
 * How two players' games move together. A quarterback and his receivers rise and fall on the same throws (about
 * 0.35 measured across the league's weekly scoring, less for a back); a defense scores off the offense it faces.
 * Everyone else is taken as independent: two receivers on one team split targets as often as they share a big day.
 */
export const pairCorrelation = (a: Pick<Outlook, 'pos' | 'team' | 'opp'>, b: Pick<Outlook, 'pos' | 'team' | 'opp'>) => {
  if (!a.team || !b.team) return 0
  if (a.team === b.team) {
    const pair = [a.pos, b.pos].sort().join('-')
    if (pair === 'QB-WR' || pair === 'QB-TE') return 0.35
    if (pair === 'QB-RB') return 0.15
    if (pair === 'K-QB') return 0.2
    return 0
  }
  if (a.pos === 'DEF' && a.team === b.opp) return b.pos === 'QB' ? -0.35 : PASS.has(b.pos) || b.pos === 'RB' ? -0.15 : 0
  if (b.pos === 'DEF' && b.team === a.opp) return a.pos === 'QB' ? -0.35 : PASS.has(a.pos) || a.pos === 'RB' ? -0.15 : 0
  return 0
}

// ---------- The simulation ----------

/** A small fast seeded generator (mulberry32): the same comparison draws the same weeks, so its numbers hold still. */
export const rng = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A seed from the players in a comparison, so the same set always draws the same weeks. */
export const seedOf = (ids: string[]) => {
  let h = 2166136261
  for (const ch of [...ids].sort().join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}

/** Lower-triangular L with L·Lᵀ = m, or null when m is not positive definite. */
const cholesky = (m: number[][]): number[][] | null => {
  const n = m.length
  const L = m.map(() => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = m[i][j]
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
      if (i === j) {
        if (s <= 1e-9) return null
        L[i][i] = Math.sqrt(s)
      } else L[i][j] = s / L[j][j]
    }
  return L
}

/**
 * A game of mean `m` and spread `sd` from a standard normal `z`: a gamma (right-skewed, never negative) through the
 * Wilson–Hilferty cube, which keeps the mean and spread to within a percent or two over the spreads players have.
 */
export const gameFrom = (m: number, sd: number, z: number) => {
  if (!(m > 0)) return 0
  if (!(sd > 0)) return m
  const k = (m / sd) ** 2
  const c = 1 - 1 / (9 * k) + z / (3 * Math.sqrt(k))
  return c > 0 ? m * c * c * c : 0
}

export type Draws = Record<string, Float64Array>

/** `n` weeks for each player, drawn together so teammates and opponents move as they do. */
export const simulate = (outlooks: Outlook[], n = DRAWS, seed = seedOf(outlooks.map((o) => o.id))): Draws => {
  // In id order, so the same players draw the same weeks whichever order they were picked in.
  const list = outlooks.filter((o, i) => outlooks.findIndex((x) => x.id === o.id) === i).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const k = list.length
  const out: Draws = {}
  for (const o of list) out[o.id] = new Float64Array(n)
  if (!k) return out
  const corr = list.map((a, i) => list.map((b, j) => (i === j ? 1 : pairCorrelation(a, b))))
  // A set of pairings that does not fit together (rare, with three or more teammates) falls back to independence.
  const L = cholesky(corr) ?? list.map((_, i) => list.map((__, j) => (i === j ? 1 : 0)))
  const r = rng(seed)
  const z = new Array<number>(k)
  const e = new Array<number>(k)
  const m = list.map((o) => ifPlays(o))
  let spare: number | null = null
  const gauss = () => {
    if (spare != null) {
      const s = spare
      spare = null
      return s
    }
    const u = Math.max(1e-12, r())
    const v = r()
    const rad = Math.sqrt(-2 * Math.log(u))
    spare = rad * Math.sin(2 * Math.PI * v)
    return rad * Math.cos(2 * Math.PI * v)
  }
  for (let d = 0; d < n; d++) {
    for (let i = 0; i < k; i++) e[i] = gauss()
    for (let i = 0; i < k; i++) {
      let s = 0
      for (let j = 0; j <= i; j++) s += L[i][j] * e[j]
      z[i] = s
    }
    for (let i = 0; i < k; i++) {
      const o = list[i]
      out[o.id][d] = r() < o.play ? gameFrom(m[i], o.sd, z[i]) : 0
    }
  }
  return out
}

/** Element-wise sum of several players' weeks: a combo's week. */
export const sumDraws = (arrs: Float64Array[]): Float64Array => {
  const n = arrs[0]?.length ?? 0
  const out = new Float64Array(n)
  for (const a of arrs) for (let i = 0; i < n; i++) out[i] += a[i]
  return out
}

// ---------- Reading the draws ----------

export type Lines = { boom: number; bust: number }

export type Summary = {
  mean: number
  sd: number
  /** 10th, 25th, 50th, 75th and 90th percentile weeks: the floor is the 10th, the ceiling the 90th. */
  p10: number
  p25: number
  p50: number
  p75: number
  p90: number
  /** Chance of a week at or above the boom line, and under the bust line. */
  boom: number
  bust: number
  /** Chance of a zero (a missed game, mostly). */
  zero: number
}

const quantile = (sorted: Float64Array, q: number) => {
  if (!sorted.length) return 0
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.min(sorted.length - 1, lo + 1)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

export const summarize = (draws: Float64Array, lines: Lines): Summary => {
  const n = draws.length
  if (!n) return { mean: 0, sd: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, boom: 0, bust: 0, zero: 0 }
  let s = 0
  let ss = 0
  let boom = 0
  let bust = 0
  let zero = 0
  for (let i = 0; i < n; i++) {
    const x = draws[i]
    s += x
    ss += x * x
    if (x >= lines.boom) boom++
    if (x < lines.bust) bust++
    if (x <= 0) zero++
  }
  const mean = s / n
  const sorted = Float64Array.from(draws).sort()
  return {
    mean,
    sd: Math.sqrt(Math.max(0, ss / n - mean * mean)),
    p10: quantile(sorted, 0.1),
    p25: quantile(sorted, 0.25),
    p50: quantile(sorted, 0.5),
    p75: quantile(sorted, 0.75),
    p90: quantile(sorted, 0.9),
    boom: boom / n,
    bust: bust / n,
    zero: zero / n,
  }
}

/** How often `a` outscores `b` in the same weeks; a tie (two zeros, mostly) counts half. */
export const beats = (a: Float64Array, b: Float64Array) => {
  const n = Math.min(a.length, b.length)
  if (!n) return 0.5
  let w = 0
  for (let i = 0; i < n; i++) w += a[i] > b[i] ? 1 : a[i] === b[i] ? 0.5 : 0
  return w / n
}

/** Each one's share of weeks as the top scorer of the group; a tie for the top is split. Sums to 1. */
export const topShare = (arrs: Float64Array[]): number[] => {
  const k = arrs.length
  const n = k ? Math.min(...arrs.map((a) => a.length)) : 0
  const out = new Array<number>(k).fill(0)
  if (!n) return out.map(() => (k ? 1 / k : 0))
  for (let i = 0; i < n; i++) {
    let best = -Infinity
    for (let j = 0; j < k; j++) best = Math.max(best, arrs[j][i])
    let ties = 0
    for (let j = 0; j < k; j++) if (arrs[j][i] === best) ties++
    for (let j = 0; j < k; j++) if (arrs[j][i] === best) out[j] += 1 / ties
  }
  return out.map((x) => x / n)
}

/** A histogram over shared bins, as shares of the draws, for drawing several players on one axis. */
export const histogram = (draws: Float64Array, max: number, bins = 24): number[] => {
  const out = new Array<number>(bins).fill(0)
  const n = draws.length
  if (!n || !(max > 0)) return out
  // Weeks past the axis are left off rather than piled into its last bin, which would draw a spike that is not there.
  for (let i = 0; i < n; i++) {
    const b = Math.floor((draws[i] / max) * bins)
    if (b < bins) out[Math.max(0, b)]++
  }
  return out.map((c) => c / n)
}

/**
 * The boom and bust lines at a position: a week half again what an average starter there scores, and one under
 * half of it. Read off this league's own starters (analysis.horizonStarter), with a floor so a thin position still
 * has lines a week can clear.
 */
export const linesFor = (starter: number | undefined, pos: string): Lines => {
  const fallback: Record<string, number> = { QB: 18, RB: 12, WR: 12, TE: 9, K: 8, DEF: 7 }
  const s = starter && starter > 1 ? starter : (fallback[pos] ?? 10)
  return { boom: Math.round(s * 1.5), bust: Math.max(1, Math.round(s * 0.5)) }
}

// ---------- Your matchup ----------

export type Side = { mu: number; sd: number }

/** P(your score beats theirs), both read as normals. */
export const winOdds = (mu: number, variance: number, opp: Side) => {
  const t = variance + opp.sd ** 2
  return t > 1e-9 ? phi((mu - opp.mu) / Math.sqrt(t)) : mu > opp.mu ? 1 : mu < opp.mu ? 0 : 0.5
}

/**
 * The opponent's mean set so that `mu` ± √`variance` against him reads exactly `p`: the odds the app shows for this
 * game (the slate's), so every number on the page agrees with the one on the scoreboard.
 */
export const calibrate = (mu: number, variance: number, opp: Side, p: number | null | undefined): Side =>
  p != null && p > 0.001 && p < 0.999 ? { ...opp, mu: mu - phiInv(p) * Math.sqrt(variance + opp.sd ** 2) } : opp

// ---------- The lineup around them ----------

export type Seat = {
  /** The lineup with him (or the set) in it, from your roster without the others being compared. */
  total: number
  variance: number
  /** The slot he takes, by name ("FLEX"), or null when the best lineup leaves him out. */
  slot: string | null
  /** Starters in your current best lineup who sit to make room. */
  displaces: string[]
  /** Every starter in that lineup, in slot order. */
  starters: (string | null)[]
}

export type LineupInput = {
  slots: Slot[]
  /** Your roster. */
  roster: string[]
  players: PlayerMap
  /** Expected points and variance for anyone who might start. */
  moments: (id: string) => { mean: number; variance: number }
}

/** Your best lineup by expected points from `pool`. */
const best = (input: LineupInput, pool: string[]) => {
  const ids = [...new Set(pool)].filter((id) => input.players[id])
  const lineup = optimalLineup(
    input.slots,
    ids.map((id) => ({ id, fpos: input.players[id].fpos, pts: input.moments(id).mean })),
  )
  const starters = lineup.assignments.map((a) => a?.id ?? null)
  let total = 0
  let variance = 0
  for (const id of starters)
    if (id) {
      const m = input.moments(id)
      total += m.mean
      variance += m.variance
    }
  return { starters, total, variance }
}

/**
 * An option's week as your lineup feels it: his draws when the lineup starts him, plus the rest of that lineup's
 * expected points. Two options for one slot differ only by the players (the rest is the same lineup); a player the
 * lineup would not start adds nothing, and one who pushes a better player out of another slot adds only the gap.
 */
export const lineupDraws = (draws: Float64Array, seat: Pick<Seat, 'total' | 'starters'>, ids: string[], mean: (id: string) => number, own: (id: string) => Float64Array | undefined): Float64Array => {
  const on = ids.filter((id) => seat.starters.includes(id))
  const offset = seat.total - on.reduce((s, id) => s + mean(id), 0)
  const parts = on.map((id) => own(id)).filter((a): a is Float64Array => !!a)
  const out = parts.length ? sumDraws(parts) : new Float64Array(draws.length)
  for (let i = 0; i < out.length; i++) out[i] += offset
  return out
}

/**
 * Whether your lineup decides between these options: at least one would start for you, and they do not all leave the
 * same lineup. When none would (free agents, other teams' players, a reserve behind your starters), every option is
 * the same lineup and the call goes to the players head to head.
 */
export const lineupDecides = (seats: (Pick<Seat, 'total' | 'starters'> | null)[], options: string[][]) => {
  if (seats.length < 2 || seats.some((s) => !s)) return false
  const first = seats[0]!
  const same = seats.every((s) => Math.abs(s!.total - first.total) < 1e-9 && s!.starters.join() === first.starters.join())
  return !same && seats.some((s, i) => options[i]?.some((id) => s!.starters.includes(id)))
}

/**
 * Each option in your lineup: your roster without any of the players being compared, plus that option, set as well
 * as it can be. `options` are single ids or sets of ids. What it displaces is read against your best lineup today
 * (the whole roster, the compared players you own included).
 */
export const seatsFor = (input: LineupInput, compared: string[], options: string[][]): Seat[] => {
  const rest = input.roster.filter((id) => !compared.includes(id))
  const now = new Set(best(input, input.roster).starters.filter((x): x is string => !!x))
  return options.map((opt) => {
    const b = best(input, [...rest, ...opt])
    const on = new Set(b.starters.filter((x): x is string => !!x))
    const i = b.starters.findIndex((id) => id != null && opt.includes(id))
    return {
      total: b.total,
      variance: b.variance,
      slot: i >= 0 ? input.slots[i].name : null,
      // Nobody makes room for a player the lineup leaves out.
      displaces: i >= 0 ? [...now].filter((id) => !on.has(id) && !opt.includes(id)) : [],
      starters: b.starters,
    }
  })
}

/** The slots a player can fill, by name, once each ("WR", "FLEX"). */
export const eligibleSlots = (slots: Slot[], fpos: string[]) => [...new Set(slots.filter((s) => fpos.some((f) => s.eligible.includes(f))).map((s) => s.name))]

// ---------- The call ----------

export type Strength = 'toss-up' | 'lean' | 'start' | 'easy'

/** How sure a call is, from how often the pick outscores the next best: a coin flip, a lean, a start, an easy one. */
export const strengthOf = (pBeat: number): Strength => (pBeat < 0.55 ? 'toss-up' : pBeat < CLOSE_P ? 'lean' : pBeat < EASY_P ? 'start' : 'easy')

/** Under this share of weeks won head to head, the call is close; from this one up, an easy one. About a point and a
 *  half, two and a half, and five and a half between two receivers. */
export const CLOSE_P = 0.6
export const EASY_P = 0.68
/** A change of win odds under this (a percentage point) barely moves your week. */
export const FLAT_WIN = 0.01

/**
 * Close: the pick outscores the next best in under 60% of weeks; or he does so under 65% and it moves your win odds
 * by less than a point either way, so neither choice changes your week.
 */
export const isClose = (pBeat: number, dWin: number | null) => pBeat < CLOSE_P || (dWin != null && Math.abs(dWin) < FLAT_WIN && pBeat < 0.65)

export type Option = {
  /** A player id, or a set's key. */
  key: string
  draws: Float64Array
  mean: number
  /** Your win odds with this option in the lineup; null with no game to win. */
  win: number | null
}

export type Verdict = {
  pick: string
  /** The best of the rest: what the pick is weighed against. */
  next: string
  /** How often the pick outscores `next`. */
  pBeat: number
  /** Expected points over `next`. */
  dMean: number
  /** Win odds over `next`, or null with no game. */
  dWin: number | null
  strength: Strength
  close: boolean
  /** What decided it: the points, or (when they disagree) your win odds. */
  basis: 'points' | 'odds'
  /** The odds pick plays for a ceiling (you are the underdog) or a floor (the favourite). */
  lean: 'ceiling' | 'floor' | null
}

/** Win odds a change must add before it overrides the points: half a point, as src/engine/oneGame's lineup changes do. */
const ODDS_EDGE = 0.005

/**
 * The call among `options`. `pNow`, your odds this week, says which way a call made on the odds leans: an underdog
 * plays for the ceiling, a favourite for the floor.
 */
export const decide = (options: Option[], pNow: number | null = null): Verdict | null => {
  if (options.length < 2) return null
  // Ties go by key, so the same players make the same call whatever order they were picked in.
  const byKey = (a: Option, b: Option) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  const byMean = [...options].sort((a, b) => b.mean - a.mean || byKey(a, b))
  let pick = byMean[0]
  let basis: Verdict['basis'] = 'points'
  const withOdds = options.every((o) => o.win != null)
  if (withOdds) {
    const byWin = [...options].sort((a, b) => (b.win ?? 0) - (a.win ?? 0) || b.mean - a.mean || byKey(a, b))
    if (byWin[0].key !== pick.key && (byWin[0].win ?? 0) - (pick.win ?? 0) >= ODDS_EDGE) {
      pick = byWin[0]
      basis = 'odds'
    }
  }
  const rest = options.filter((o) => o.key !== pick.key)
  // The next best by the same measure that made the pick.
  const next = [...rest].sort((a, b) => (basis === 'odds' ? (b.win ?? 0) - (a.win ?? 0) : 0) || b.mean - a.mean || byKey(a, b))[0]
  const pBeat = beats(pick.draws, next.draws)
  const dWin = withOdds ? (pick.win ?? 0) - (next.win ?? 0) : null
  const lean: Verdict['lean'] = basis === 'odds' ? ((pNow ?? pick.win ?? 0.5) < 0.5 ? 'ceiling' : 'floor') : null
  return {
    pick: pick.key,
    next: next.key,
    pBeat,
    dMean: pick.mean - next.mean,
    dWin,
    strength: strengthOf(pBeat),
    close: isClose(pBeat, dWin),
    basis,
    lean,
  }
}

// ---------- Combos ----------

/** A set's key: its players, sorted, so the same two read as one set whichever way they were picked. */
export const setKey = (ids: string[]) => [...ids].sort().join('+')

/**
 * Whether two sets make a comparison: each full (two players), not the same two, and each one a lineup could start
 * together (no slot left without a player). Returns why not, or null when they do.
 */
export const comboProblem = (sets: string[][], slots: Slot[], players: PlayerMap): string | null => {
  if (sets.length !== 2 || sets.some((s) => s.length !== SET_SIZE)) return 'Fill both sets'
  if (setKey(sets[0]) === setKey(sets[1])) return 'The two sets are the same players'
  for (const s of sets) {
    if (new Set(s).size !== s.length) return 'A set has the same player twice'
    const fits = optimalLineup(
      slots,
      s.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: 1 })),
    )
    if (fits.assignments.filter(Boolean).length < s.length) return `${s.map((id) => players[id]?.name ?? id).join(' and ')} can’t both start`
  }
  return null
}

/** The players a set has that the other does not: what the combo actually decides. */
export const comboDiff = (a: string[], b: string[]) => ({ onlyA: a.filter((id) => !b.includes(id)), onlyB: b.filter((id) => !a.includes(id)), shared: a.filter((id) => b.includes(id)) })

// ---------- Why, and what would change it ----------

export type Facts = {
  id: string
  /** Short name for prose: his last name. */
  name: string
  pos: string
  team: string | null
  /** His designation ("Questionable") and the model's chance he plays. */
  status: string | null
  play: number
  /** Teammates at his position (receivers count together) with a designation this week. */
  teammates: { name: string; status: string }[]
  /** Players whose absence the model already counts in his week (his role is bigger while they are out). */
  coveringFor: string[]
  /** Snap share: season and last two games. */
  snaps: { season: number; recent: number } | null
  /** The defense he faces, by points allowed to his position. */
  matchup: 'favorable' | 'neutral' | 'unfavorable' | null
  /** Implied points for his team and its opponent, from the betting lines when there are some. */
  teamTotal: number | null
  oppTotal: number | null
  /** The game's day ("Mon") and its order in the week, earliest first; null without a schedule. */
  day: string | null
  dayOrder: number | null
  /** Played outdoors, in a month that brings wind and snow. */
  exposed: boolean
}

export type Scenario = { toward: string; kind: 'injury' | 'teammate' | 'script' | 'usage' | 'weather'; text: string }

const PASSING = new Set(['QB', 'WR', 'TE', 'K'])
const designation = (s: string) => s.toLowerCase()

/**
 * What would push a close call one way or the other, for each side: `sides` are the options (a player, or a set)
 * with the players that set it apart. Grounded in what the page knows this week: designations, teammates, the
 * betting lines' game script, snap trends, and outdoor games in winter. At most three a side, the likeliest first.
 */
export const scenarios = (sides: { key: string; players: Facts[] }[]): Scenario[] => {
  const out: Scenario[] = []
  const others = (key: string) => sides.filter((s) => s.key !== key)
  for (const side of sides) {
    const rival = others(side.key)[0]
    if (!rival) continue
    for (const f of side.players) {
      if (f.status && f.play < 1 && f.play > 0) {
        out.push({ toward: side.key, kind: 'injury', text: `${f.name} is active (${designation(f.status)}, ${Math.round(f.play * 100)}% to play)` })
        out.push({ toward: rival.key, kind: 'injury', text: `${f.name} sits or is limited` })
      }
      for (const t of f.teammates.slice(0, 1)) out.push({ toward: side.key, kind: 'teammate', text: `${t.name} (${designation(t.status)}) sits: more work for ${f.name}` })
      if (f.coveringFor.length) out.push({ toward: rival.key, kind: 'teammate', text: `${f.coveringFor[0]} returns and takes back work from ${f.name}` })
      if (f.teamTotal != null && f.oppTotal != null) {
        const margin = f.teamTotal - f.oppTotal
        const total = f.teamTotal + f.oppTotal
        if (f.pos === 'RB' && margin >= 3) out.push({ toward: side.key, kind: 'script', text: `${f.team ?? 'The offense'} leads early and runs out the clock` })
        else if (f.pos === 'RB' && margin <= -3) out.push({ toward: rival.key, kind: 'script', text: `${f.team ?? 'The offense'} falls behind and abandons the run` })
        else if (PASSING.has(f.pos) && f.pos !== 'K' && margin <= -3) out.push({ toward: side.key, kind: 'script', text: `${f.team ?? 'The offense'} trails and has to throw` })
        else if (PASSING.has(f.pos) && total >= 48) out.push({ toward: side.key, kind: 'script', text: `A shootout (${Math.round(total)} points expected)` })
        else if ((f.pos === 'RB' || f.pos === 'DEF') && total <= 40) out.push({ toward: side.key, kind: 'script', text: `A low-scoring grind (${Math.round(total)} expected)` })
      }
      if (f.snaps && f.snaps.season > 0) {
        const d = f.snaps.recent - f.snaps.season
        if (d >= 0.08) out.push({ toward: side.key, kind: 'usage', text: `His ${Math.round(f.snaps.recent * 100)}% snap share of the last two games holds` })
        else if (d <= -0.08) out.push({ toward: rival.key, kind: 'usage', text: `${f.name}’s snaps keep sliding (${Math.round(f.snaps.recent * 100)}% lately)` })
      }
      if (f.exposed && PASSING.has(f.pos) && !rival.players.every((r) => r.exposed && PASSING.has(r.pos)))
        out.push({ toward: rival.key, kind: 'weather', text: `Wind or snow at ${f.name}’s game` })
    }
  }
  const order: Scenario['kind'][] = ['injury', 'teammate', 'script', 'usage', 'weather']
  const kept: Scenario[] = []
  for (const s of out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)))
    if (kept.filter((k) => k.toward === s.toward).length < 3 && !kept.some((k) => k.text === s.text)) kept.push(s)
  return kept
}

/**
 * A late-swap tip, when the two decide on different days: the later one keeps the choice open longer. Only for a
 * player who can sit in a flex slot, which is where a late swap lives.
 */
export const lateTip = (a: Facts, b: Facts, flexOk: (f: Facts) => boolean): string | null => {
  if (a.dayOrder == null || b.dayOrder == null || a.dayOrder === b.dayOrder) return null
  const [early, late] = a.dayOrder < b.dayOrder ? [a, b] : [b, a]
  if (!flexOk(late)) return null
  return `${late.name} plays ${late.day}, after ${early.name}: put ${pronouns(late.pos).him} in your flex to keep a late swap open.`
}

const r0 = (x: number) => Math.round(x)

/**
 * Why a call is close, in a sentence: the edge the pick has, and the one the other side has back.
 * `name` reads an option's key as words.
 */
/** What a set is called in a sentence: they, them, their. */
export const THEY: Pronouns = { he: 'they', him: 'them', his: 'their', He: 'They', His: 'Their' }

export const whyClose = (v: Verdict, sum: Record<string, Summary>, name: (key: string) => string, matchup: (key: string) => Facts['matchup'], pron: (key: string) => Pronouns = () => pronouns(null)): string => {
  const a = sum[v.pick]
  const b = sum[v.next]
  if (!a || !b) return ''
  const A = name(v.pick)
  const B = name(v.next)
  const wins = `${A} wins ${Math.round(v.pBeat * 100)}% of simulated weeks.`
  if (v.basis === 'odds') {
    const what = v.lean === 'ceiling' ? `the higher ceiling (${r0(a.p90)} vs ${r0(b.p90)})` : `the safer floor (${r0(a.p10)} vs ${r0(b.p10)})`
    // With three or more options the next best by odds may project less than the pick: the wording follows the sign.
    return v.dMean < -0.05
      ? `${B} projects ${Math.abs(v.dMean).toFixed(1)} more, but ${A} has ${what}, which is what your matchup needs. ${wins}`
      : `${A} has ${what}, which is what your matchup needs. ${wins}`
  }
  const edge = Math.abs(v.dMean) < 0.05 ? `${A} and ${B} project the same` : `${A} projects ${v.dMean.toFixed(1)} more`
  // More points on average yet fewer weeks won: his average leans on a few big games.
  const pa = pron(v.pick)
  if (v.pBeat < 0.5 && v.dMean >= 0.05) return `${edge}, but ${B} outscores ${pa.him} in ${Math.round((1 - v.pBeat) * 100)}% of simulated weeks: ${A}’s average leans on ${pa.his} big games.`
  const back =
    b.p90 - a.p90 >= 1
      ? `${B} has the higher ceiling (${r0(b.p90)} vs ${r0(a.p90)})`
      : b.p10 - a.p10 >= 1
        ? `${B} has the safer floor (${r0(b.p10)} vs ${r0(a.p10)})`
        : matchup(v.next) === 'favorable' && matchup(v.pick) !== 'favorable'
          ? `${B} has the softer matchup`
          : a.zero - b.zero >= 0.05
            ? `${A} is likelier to miss the game`
            : null
  return `${edge}${back ? `, but ${back}` : ''}. ${wins}`
}
