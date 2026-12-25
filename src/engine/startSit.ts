// Start or sit: who to play this week, from the model's week and a simulation of it.
//
// Each player is the model's expected points, a chance he plays and a spread (src/engine/oneGame gameSd). A game he plays is
// a gamma, one he misses a zero, and players in the same game move together. The call is the one with more expected
// points, unless your matchup's odds say otherwise.

import { beatOdds, normals, phiInv, rng } from './forecast'
import { bestLineup, type Slot } from './lineup'
import { gameFrom } from './oneGame'
import { pronouns, type Pronouns } from '@/shared/lib/pronoun'
import type { PlayerMap, TrimmedPlayer } from '@/data/types'
import { quantile } from '@/shared/lib/num'
import { pct } from '@/shared/lib/format'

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

/** A game already over. No points posted means he did not play (the stats feed lists only players who did): a zero. */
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
 * How two players' games move together. A quarterback with his receivers is measured (0.36, research/RESULTS.md); the
 * back, kicker and defense values are judgement. Everyone else is taken as independent.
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

type Draws = Record<string, Float64Array>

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
  const gauss = normals(r)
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

export const summarize = (draws: Float64Array, lines: Lines): Summary => {
  const n = draws.length
  if (!n) return { mean: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, boom: 0, bust: 0, zero: 0 }
  let s = 0
  let boom = 0
  let bust = 0
  let zero = 0
  for (let i = 0; i < n; i++) {
    const x = draws[i]
    s += x
    if (x >= lines.boom) boom++
    if (x < lines.bust) bust++
    if (x <= 0) zero++
  }
  const sorted = Float64Array.from(draws).sort()
  return {
    mean: s / n,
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

/** The boom and bust lines at a position: half again what an average starter of this league scores there, and half. */
export const linesFor = (starter: number | undefined, pos: string): Lines => {
  const fallback: Record<string, number> = { QB: 18, RB: 12, WR: 12, TE: 9, K: 8, DEF: 7 }
  const s = starter && starter > 1 ? starter : (fallback[pos] ?? 10)
  return { boom: Math.round(s * 1.5), bust: Math.max(1, Math.round(s * 0.5)) }
}

// ---------- Your matchup ----------

export type Side = { mu: number; sd: number }

/** P(your score beats theirs), both read as normals. */
export const winOdds = (mu: number, variance: number, opp: Side) => beatOdds(mu - opp.mu, variance + opp.sd ** 2)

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

type LineupInput = {
  slots: Slot[]
  /** Your roster. */
  roster: string[]
  players: PlayerMap
  /** Expected points and variance for anyone who might start. */
  moments: (id: string) => { mean: number; variance: number }
}

/** Your best lineup by expected points from `pool`. */
const best = (input: LineupInput, pool: string[]) => {
  const lineup = bestLineup(input.slots, [...new Set(pool)], input.players, (id) => input.moments(id).mean)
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

/** An option's week as your lineup feels it: his draws when the lineup starts him, plus its other starters' expected points. */
export const lineupDraws = (draws: Float64Array, seat: Pick<Seat, 'total' | 'starters'>, ids: string[], mean: (id: string) => number, own: (id: string) => Float64Array | undefined): Float64Array => {
  const on = ids.filter((id) => seat.starters.includes(id))
  const offset = seat.total - on.reduce((s, id) => s + mean(id), 0)
  const parts = on.map((id) => own(id)).filter((a): a is Float64Array => !!a)
  const out = parts.length ? sumDraws(parts) : new Float64Array(draws.length)
  for (let i = 0; i < out.length; i++) out[i] += offset
  return out
}

/** Whether your lineup decides between these options: at least one would start for you, and they do not all leave the same lineup. */
export const lineupDecides = (seats: (Pick<Seat, 'total' | 'starters'> | null)[], options: string[][]) => {
  if (seats.length < 2 || seats.some((s) => !s)) return false
  const first = seats[0]!
  const same = seats.every((s) => Math.abs(s!.total - first.total) < 1e-9 && s!.starters.join() === first.starters.join())
  return !same && seats.some((s, i) => options[i]?.some((id) => s!.starters.includes(id)))
}

/**
 * Each option in your best lineup from the roster without the compared players. What it displaces is read against
 * your best lineup today, the compared players you own included.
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

// ---------- The call ----------

export type Strength = 'toss-up' | 'lean' | 'start' | 'easy'

/** How sure a call is, from how often the pick outscores the next best; a close one is a lean at most. */
export const strengthOf = (pBeat: number, close: boolean): Strength => (pBeat < 0.55 ? 'toss-up' : close ? 'lean' : pBeat < EASY_P ? 'start' : 'easy')

/** Under this share of weeks won head to head, the call is close; from this one up, an easy one. About a point and a
 *  half, two and a half, and five and a half between two receivers. */
export const CLOSE_P = 0.6
const EASY_P = 0.68
/** A change of win odds under this (a percentage point) barely moves your week. */
const FLAT_WIN = 0.01

/**
 * Close: the pick outscores the next best in under 60% of weeks; or he does so under 65% and it moves your win odds
 * by less than a point either way, so neither choice changes your week.
 */
export const isClose = (pBeat: number, dWin: number | null) => pBeat < CLOSE_P || (dWin != null && Math.abs(dWin) < FLAT_WIN && pBeat < 0.65)

type Option = {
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

/** Win odds a change must add before it overrides the points: half a percentage point. */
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
  const close = isClose(pBeat, dWin)
  const lean: Verdict['lean'] = basis === 'odds' ? ((pNow ?? pick.win ?? 0.5) < 0.5 ? 'ceiling' : 'floor') : null
  return {
    pick: pick.key,
    next: next.key,
    pBeat,
    dMean: pick.mean - next.mean,
    dWin,
    strength: strengthOf(pBeat, close),
    close,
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
    const fits = bestLineup(slots, s, players, () => 1)
    if (fits.assignments.filter(Boolean).length < s.length) return `${s.map((id) => players[id]?.name ?? id).join(' and ')} can’t both start`
  }
  return null
}

/** The players a set has that the other does not: what the combo actually decides. */
export const comboDiff = (a: string[], b: string[]) => a.filter((id) => !b.includes(id))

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
 * What would push a close call toward each side, at most three a side, the likeliest first. `sides` are the options
 * with the players that set them apart.
 */
export const scenarios = (sides: { key: string; players: Facts[] }[]): Scenario[] => {
  const out: Scenario[] = []
  const others = (key: string) => sides.filter((s) => s.key !== key)
  for (const side of sides) {
    const rival = others(side.key)[0]
    if (!rival) continue
    for (const f of side.players) {
      if (f.status && f.play < 1 && f.play > 0) {
        out.push({ toward: side.key, kind: 'injury', text: `${f.name} is active (${designation(f.status)}, ${pct(f.play)} to play)` })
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
        if (d >= 0.08) out.push({ toward: side.key, kind: 'usage', text: `His ${pct(f.snaps.recent)} snap share of the last two games holds` })
        else if (d <= -0.08) out.push({ toward: rival.key, kind: 'usage', text: `${f.name}’s snaps keep sliding (${pct(f.snaps.recent)} lately)` })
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

/** A late-swap tip, when the two play on different days and the later one can sit in a flex slot. */
export const lateTip = (a: Facts, b: Facts, flexOk: (f: Facts) => boolean): string | null => {
  if (a.dayOrder == null || b.dayOrder == null || a.dayOrder === b.dayOrder) return null
  const [early, late] = a.dayOrder < b.dayOrder ? [a, b] : [b, a]
  if (!flexOk(late)) return null
  return `${late.name} plays ${late.day}, after ${early.name}: put ${pronouns(late.pos).him} in your flex to keep a late swap open.`
}

/** What a set is called in a sentence: they, them, their. */
export const THEY: Pronouns = { he: 'they', him: 'them', his: 'their', He: 'They', His: 'Their' }

/**
 * What the other side has back in a close call made on points, or null: the figures beside it say how close.
 * `name` reads an option's key as words.
 */
export const whyClose = (v: Verdict, sum: Record<string, Summary>, name: (key: string) => string, matchup: (key: string) => Facts['matchup'], pron: (key: string) => Pronouns = () => pronouns(null)): string | null => {
  const a = sum[v.pick]
  const b = sum[v.next]
  if (!a || !b || v.basis === 'odds') return null
  const A = name(v.pick)
  const B = name(v.next)
  const edge = Math.abs(v.dMean) < 0.05 ? `${A} and ${B} project the same` : `${A} projects more`
  // More points on average yet fewer weeks won: his average leans on a few big games.
  if (v.pBeat < 0.5 && v.dMean >= 0.05) return `${edge}, but ${B} wins more weeks: ${A}’s average leans on ${pron(v.pick).his} big games.`
  const back =
    b.p90 - a.p90 >= 1
      ? `${B} has the higher ceiling`
      : b.p10 - a.p10 >= 1
        ? `${B} has the safer floor`
        : matchup(v.next) === 'favorable' && matchup(v.pick) !== 'favorable'
          ? `${B} has the softer matchup`
          : a.zero - b.zero >= 0.05
            ? `${A} is likelier to miss the game`
            : null
  return back && `${edge}, but ${back}.`
}

// ---------- Who to compare ----------

type Closest = { slots: { name: string; eligible: string[] }[]; roster: string[]; players: Record<string, TrimmedPlayer>; pts: (id: string) => number }

/** Each starter someone on the bench could replace, with the best reserve for that slot: the smallest gap first. */
const closeCalls = ({ slots, roster, players, pts }: Closest) => {
  const lineup = bestLineup(slots, roster, players, pts)
  const starters = new Set(lineup.assignments.map((a) => a?.id))
  const bench = roster.filter((id) => players[id] && !starters.has(id) && pts(id) > 0).sort((a, b) => pts(b) - pts(a))
  return lineup.assignments
    .flatMap((a, i) => {
      const fits = a ? bench.filter((b) => players[b].fpos.some((f) => slots[i].eligible.includes(f))) : []
      return a && fits.length ? [{ id: a.id, fits, gap: pts(a.id) - pts(fits[0]) }] : []
    })
    .sort((a, b) => a.gap - b.gap)
}

/** The roster's closest call this week: the weakest starter in a slot a bench player could take, and that player. */
export const closestCall = (env: Closest): [string, string] | null => {
  const first = closeCalls(env)[0]
  return first ? [first.id, first.fits[0]] : null
}

/**
 * Two sets to start a combo from: your two weakest starters that someone on your bench could replace, against those
 * replacements, so both sets fill the same two slots. When both slots want the same reserve, the second takes the
 * next best that fits it.
 */
export const closestCombo = (env: Closest): [string[], string[]] | null => {
  const [first, ...rest] = closeCalls(env)
  if (!first) return null
  const sub = first.fits[0]
  const second = rest.find((x) => x.fits[0] !== sub) ?? rest[0]
  const other = second?.fits.find((b) => b !== sub)
  return other ? [[first.id, second.id], [sub, other]] : null
}
