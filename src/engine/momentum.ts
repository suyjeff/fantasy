// What the last week or two does to a trade conversation, which a season-long model deliberately ignores.
//
// Two habits, both about how people react to recent results rather than what the results mean:
//
//   Form. A good player with a bad game is priced off that game for a week or so: his manager is
//   frustrated with him and the room reads the box score. A spike does the reverse. When the player's
//   outlook has not moved (healthy, same role, the model still expects what it expected), that gap is a
//   price to buy at or sell into.
//
//   Urgency. A team on a losing streak, especially one sliding toward the playoff line, is the one
//   looking to shake things up; a team that keeps winning has little reason to touch its roster.
//
// Both are small, bounded nudges to the trade read (src/engine/behavior) and to which suggestions surface
// (src/engine/trades), never a reason on their own.

import type { PlayerContext, Usage } from './context'
import { ROLE_SWING } from './context'
import { lastName } from '@/shared/lib/names'
import { streakOf, type TeamSeason } from './power'
import type { PlayerMap } from '@/data/types'
import type { WeekPoints } from './war'
import { round, round2 } from '@/shared/lib/num'

export type FormKind = 'buy-low' | 'sell-high'

export type PlayerForm = {
  kind: FormKind
  /** Last name, for a short reason. */
  name: string
  /** Points in his latest game, and what was expected of him going in (pre-game projection). */
  actual: number
  expected: number
  /** The gap in the position's weekly standard deviations. */
  z: number
  /** What the room's price for him moves by: below 1 for a buy-low, above 1 for a sell-high. */
  factor: number
}

/**
 * The gap must clear `zBuy` (or `zSell`) standard deviations of the position's weekly miss around a projection.
 * Spikes take the higher bar because weekly scoring is skewed upward: big games are commoner than equally bad ones.
 */
export const FORM = {
  zBuy: 1.25,
  zSell: 1.5,
  /** Projection a player must have carried into the game: a "down week" for a bench body is just a week. */
  minExpected: 6,
  /** The outlook holds: the model's rest-of-season expectation is at least this share of the pre-game one. */
  holdLow: 0.8,
  /** A spike the model has followed up (expectation now this much higher) reads as a new role, not luck. */
  holdHigh: 1.25,
  /** How far the room's price moves: judgement, small enough that a deal still has to be fair on its own. */
  move: 0.08,
}

/**
 * How far a player's week typically lands from his projection, points, by position: the noise a gap has
 * to clear. A fallback for leagues too young to measure their own (see `residualSd`).
 */
export const DEFAULT_RESIDUAL_SD: Record<string, number> = { QB: 7.5, RB: 7, WR: 7, TE: 5.5 }
const PRIOR_SAMPLES = 40

/**
 * Each position's weekly miss around the pre-game projection, measured on this league's completed weeks
 * among players projected for something (5+), shrunk toward the default by a 40-game prior so a thin
 * early-season sample does not swing the bar.
 */
export const residualSd = (
  weeks: number[],
  weekPoints: WeekPoints,
  projections: Record<number, Record<string, number>>,
  players: PlayerMap,
): Record<string, number> => {
  const sums: Record<string, { n: number; ss: number }> = {}
  for (const w of weeks) {
    const proj = projections[w]
    const pts = weekPoints[w]
    if (!proj || !pts) continue
    for (const id of Object.keys(proj)) {
      const pos = players[id]?.pos
      if (!pos || DEFAULT_RESIDUAL_SD[pos] == null || proj[id] < 5 || !(pts[id] > 0)) continue
      const s = (sums[pos] ??= { n: 0, ss: 0 })
      s.n++
      s.ss += (pts[id] - proj[id]) ** 2
    }
  }
  const out: Record<string, number> = {}
  for (const pos of Object.keys(DEFAULT_RESIDUAL_SD)) {
    const d = DEFAULT_RESIDUAL_SD[pos]
    const s = sums[pos] ?? { n: 0, ss: 0 }
    out[pos] = round2(Math.sqrt((s.ss + PRIOR_SAMPLES * d * d) / (s.n + PRIOR_SAMPLES)))
  }
  return out
}

export type FormInput = {
  name: string
  /** His latest game: points scored and the pre-game projection. */
  last: { week: number; actual: number; expected: number }
  /** The model's expectation per game he plays, over the weeks ahead (horizon perActive). */
  forward: number | null | undefined
  injury?: string | null
  /** Chance he plays in a given week ahead (src/engine/context). */
  play?: number | null
  usage?: Usage | null
  /** The position's weekly miss around a projection. */
  sd: number
}

/**
 * Is this player a buy-low or a sell-high right now? Only on clear evidence: a gap well past the position's
 * noise, a player who was expected to matter, healthy now, the model's outlook for him unmoved, and no sign
 * in his usage that the role changed (fewer touches in a dud, more in a spike).
 */
export const classifyForm = (input: FormInput): PlayerForm | null => {
  const { last, sd } = input
  if (sd <= 0 || last.expected < FORM.minExpected) return null
  // Any injury tag at all makes a down week a health story rather than a price.
  if (input.injury?.trim() || (input.play != null && input.play < 0.8)) return null
  const z = (last.actual - last.expected) / sd
  let kind: FormKind
  if (z <= -FORM.zBuy) kind = 'buy-low'
  else if (z >= FORM.zSell) kind = 'sell-high'
  else return null

  // The outlook holds. A model that has marked him down after a dud saw something (an injury, a demotion); one
  // that has marked him up after a spike has seen a new role. Neither is a market mistake.
  const forward = input.forward ?? null
  if (forward == null) return null
  if (kind === 'buy-low' && forward < FORM.holdLow * last.expected) return null
  if (kind === 'sell-high' && forward > FORM.holdHigh * last.expected) return null

  // His usage in that game, where the stats have it: a dud on far fewer touches is a role (or an in-game
  // injury), a spike on far more is one too.
  const u = input.usage
  if (u && u.lastWeek === last.week && u.games >= 3) {
    const swing = u.lastOpps - u.priorOpps
    if (kind === 'buy-low' && swing <= -ROLE_SWING && u.lastOpps < (2 / 3) * u.priorOpps) return null
    if (kind === 'sell-high' && swing >= ROLE_SWING && u.lastOpps > 1.5 * u.priorOpps) return null
  }

  return {
    kind,
    name: input.name,
    actual: round(last.actual, 1),
    expected: round(last.expected, 1),
    z: round2(Math.abs(z)),
    factor: kind === 'buy-low' ? 1 - FORM.move : 1 + FORM.move,
  }
}

/** "down week: 4.2 vs 14.0 projected". */
export const formText = (f: PlayerForm) => `${f.kind === 'buy-low' ? 'down' : 'big'} week: ${f.actual.toFixed(1)} vs ${f.expected.toFixed(1)} projected`

/**
 * Every player's form read from the league's completed weeks. Nothing when the points are a proxy (last
 * season's) or there are no pre-game projections to measure a week against.
 */
export const playerForms = (input: {
  players: PlayerMap
  weeks: number[]
  weekPoints: WeekPoints
  projections: Record<number, Record<string, number>>
  forward: Record<string, number>
  context?: Record<string, PlayerContext>
  usage?: Record<string, Usage>
  /** False when `weekPoints` are not this season's games. */
  current: boolean
}): Record<string, PlayerForm> => {
  const out: Record<string, PlayerForm> = {}
  const weeks = [...input.weeks].sort((a, b) => a - b)
  if (!input.current || !weeks.length) return out
  const sd = residualSd(weeks, input.weekPoints, input.projections, input.players)
  // His latest game, if it was one of the last two weeks: any older and the moment has passed.
  const window = weeks.slice(-2).reverse()
  for (const id of new Set(window.flatMap((w) => Object.keys(input.projections[w] ?? {})))) {
    const p = input.players[id]
    if (!p || sd[p.pos] == null) continue
    // A bye, or a game he sat out (no line, or a flat zero), says nothing about how he played.
    const last = window.map((week) => ({ week, expected: input.projections[week]?.[id] ?? 0, actual: input.weekPoints[week]?.[id] ?? 0 })).find((g) => g.expected > 0 && g.actual > 0)
    if (!last) continue
    const f = classifyForm({
      name: lastName(p.name),
      last,
      forward: input.forward[id],
      injury: p.injury,
      play: input.context?.[id]?.play,
      usage: input.usage?.[id],
      sd: sd[p.pos],
    })
    if (f) out[id] = f
  }
  return out
}

// ---------- Team urgency ----------

export type TeamMood = {
  streak: number
  /**
   * How much the manager wants to make a move: up to 1 for a long losing run on the playoff line, down to
   * about −0.6 for a long winning run with the playoffs in hand. Zero is business as usual.
   */
  urgency: number
  text: string | null
}

/** Playoff odds that count as on the bubble: the season still turns on the next few weeks. */
export const BUBBLE = { low: 0.15, high: 0.85 }

/**
 * A manager's appetite for a deal from the run they are on. Losing two straight starts it, four or more
 * maxes it; it bites hardest on the bubble, less for a team safely in, and less again for one already out
 * of it (a lost season makes some managers active and most of them absent). Winning three straight
 * starts complacency, which is stronger for a team whose spot is safe. Only while there are regular-season
 * games left to save.
 */
export const teamMood = (streak: number, playoffs: number | null, weeksLeft: number, clinch?: 'in' | 'out' | null): TeamMood => {
  const bubble = playoffs != null && clinch == null && playoffs >= BUBBLE.low && playoffs <= BUBBLE.high
  let urgency = 0
  if (weeksLeft > 0 && streak <= -2) {
    const run = Math.min(1, (-streak - 1) / 3)
    const stakes = clinch === 'out' || (playoffs != null && playoffs < 0.03) ? 0.4 : playoffs == null ? 0.8 : bubble ? 1 : playoffs > BUBBLE.high ? 0.6 : 0.8
    urgency = run * stakes
  } else if (weeksLeft > 0 && streak >= 3) {
    const run = Math.min(1, (streak - 2) / 2)
    const safe = clinch === 'in' || (playoffs != null && playoffs > BUBBLE.high)
    urgency = -0.6 * run * (safe ? 1 : 0.6)
  }
  urgency = round2(urgency)
  let text: string | null = null
  if (urgency > 0) {
    const lost = `lost ${-streak} straight`
    text = urgency >= 0.5 ? `${lost}${bubble ? ' on the bubble' : ''}, looking to shake things up` : `${lost}${bubble ? ' on the bubble' : ''}, may be open to a move`
  } else if (urgency < 0) text = `won ${streak} straight, little reason to change`
  return { streak, urgency, text }
}

/** Every team's mood, from the season so far and the forecast's playoff odds when there is one. */
export const teamMoods = (
  seasons: TeamSeason[],
  odds: Record<number, { playoffs: number; clinch?: 'in' | 'out' | null }> | null | undefined,
  weeksLeft: number,
): Record<number, TeamMood> => {
  const out: Record<number, TeamMood> = {}
  for (const s of seasons) {
    const o = odds?.[s.rosterId]
    out[s.rosterId] = teamMood(streakOf(s.weeks.map((w) => w.result)), o ? o.playoffs : null, weeksLeft, o?.clinch ?? null)
  }
  return out
}

/** What the trade read and the search take from all this. */
export type Momentum = {
  form: Record<string, PlayerForm>
  teams: Record<number, TeamMood>
  /** The trade price the form factors scale when there is no consensus to read (analysis.tradeMarket). */
  market: Record<string, number>
}

/** Price factors by player, for the search. */
export const formFactors = (form: Record<string, PlayerForm>): Record<string, number> =>
  Object.fromEntries(Object.entries(form).map(([id, f]) => [id, f.factor]))
