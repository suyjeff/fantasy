// Sleeper's projections, corrected where they have been reliably off. Everything here was fitted on 2020–26 and scored on
// seasons it had not seen (research/RESULTS.md, "Against Sleeper, December 2026").
//
//   The coming week. A team's players are projected one by one, and often add up to more or less than the points the team
//   is expected to score. Each player moves toward what his team's total supports, and toward where the experts rank him.
//
//   The weeks after. Sleeper is slow on age: young players finish ahead of its later weeks, old ones behind. He moves by
//   age and by the experts' rest-of-season rank.
//
// Both are worked out in half PPR points, where they were fitted, and applied as a factor on the league's own points.
// Kickers and defenses keep Sleeper's number: nothing tried beat it.

import type { Consensus } from './consensus'
import type { Schedule } from './context'
import type { Horizon } from './trades'
import { scoreProjectionLine } from '@/data/scoring'
import type { PlayerMap, WeekStats } from '@/data/types'
import { mean, median, round2 } from '@/shared/lib/num'

type Pos = 'QB' | 'RB' | 'WR' | 'TE'

const HALF_PPR = { pass_yd: 0.04, pass_td: 4, pass_int: -1, rush_yd: 0.1, rush_td: 6, rec: 0.5, rec_yd: 0.1, rec_td: 6, fum_lost: -2 }

/**
 * Points to add in the coming week: a constant, then per projected point, per projected point times how far his team's
 * players run over its expected points (see TEAM_RATIO), and per point projected for his position on his team.
 */
const WEEK: Record<Pos, readonly [number, number, number, number]> = {
  QB: [1.5478, -0.0382, -0.1051, -0.0478],
  RB: [1.2522, 0.033, -0.1737, -0.0648],
  WR: [0.4702, -0.0045, -0.0887, -0.021],
  TE: [0.5972, -0.0046, -0.2048, -0.0406],
}
/** The same where the experts have ranked him for the week, with the log of that rank last. */
const WEEK_RANKED: Record<Pos, readonly [number, number, number, number, number]> = {
  QB: [7.6547, -0.1384, -0.0635, -0.1153, -1.2119],
  RB: [4.8432, -0.0832, -0.161, -0.0657, -0.7522],
  WR: [7.1636, -0.2733, -0.0609, -0.0097, -1.293],
  TE: [4.955, -0.2286, -0.1772, -0.0329, -1.0032],
}
/** Points to add in each later week: a constant, then per projected point and per year of age. */
const REST: Record<Pos, readonly [number, number, number]> = {
  QB: [5.6625, -0.2084, -0.0832],
  RB: [6.3749, -0.1075, -0.2006],
  WR: [5.1946, -0.0074, -0.2095],
  TE: [2.3904, -0.091, -0.0661],
}
/** The same where he has a rest-of-season rank, with the log of that rank last. */
const REST_RANKED: Record<Pos, readonly [number, number, number, number]> = {
  QB: [9.137, -0.3239, -0.0746, -0.5994],
  RB: [13.3944, -0.4099, -0.1367, -1.6887],
  WR: [10.2161, -0.2464, -0.1758, -1.0126],
  TE: [4.2997, -0.2253, -0.0487, -0.4953],
}
/** Fantasy points a team's players are projected for, per point it is expected to score, when the two agree. */
const TEAM_RATIO = 3
/** The later weeks were fitted against a stand-in for what Sleeper said that far ahead, so only this much is applied. */
const REST_TRUST = 0.8
/** Sleeper gives age in whole years; the fit had it to the day. */
const HALF_YEAR = 0.5
const AGES = [21, 34] as const
/** No correction moves a player further than this. */
const FACTORS = [0.7, 1.35] as const
/** Days from the week's first game within which a weekly ranking is about that week, and a rest-of-season one current. */
const WEEK_RANK_DAYS = [-2, 5] as const
const REST_RANK_DAYS = [-10, 10] as const

const clamp = (x: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, x))
const logRank = (rank: number) => Math.log(rank + 2)
/** A projection moved by `points`. Fitted on players projected for 3 or more, and faded out below that. */
const faded = (points: number, projected: number) => points * clamp(projected - 2, [0, 1])

/** Whether rankings scraped on `date` fall within `days` of the first game of the week. */
const fresh = (date: string | null | undefined, firstGame: string | null, [from, to]: readonly [number, number]) => {
  if (!date || !firstGame) return false
  const days = (Date.parse(date) - Date.parse(firstGame)) / 864e5
  return days >= from && days <= to
}

type CorrectInput = {
  /** Sleeper's projections, league scored, the coming week first. */
  horizon: Horizon
  players: PlayerMap
  schedule: Schedule | null
  /** The coming week's stat lines, defenses included. */
  statLines: WeekStats | null
  consensus: Consensus | null
}

/** The horizon with every quarterback, back, receiver and tight end corrected. A zero stays a zero. */
export const correctHorizon = ({ horizon, players, schedule, statLines, consensus }: CorrectInput): Horizon => {
  if (!horizon.length || !statLines) return horizon
  const [first, ...later] = horizon
  const posOf = (id: string) => (players[id]?.pos in WEEK ? (players[id].pos as Pos) : null)
  const firstGame = (schedule?.games ?? []).reduce<string | null>((a, g) => (g.week === first.week && g.date && (!a || g.date < a) ? g.date : a), null)
  const weekRanks = fresh(consensus?.date, firstGame, WEEK_RANK_DAYS)
  const restRanks = fresh(consensus?.date, firstGame, REST_RANK_DAYS)

  const half: Record<string, number> = {}
  const byTeam: Record<string, number> = {}
  const byGroup: Record<string, number> = {}
  for (const id of Object.keys(statLines)) {
    const pos = posOf(id)
    const team = players[id]?.team
    if (!pos || !team) continue
    const pts = scoreProjectionLine(statLines[id], HALF_PPR)
    if (!(pts > 0)) continue
    half[id] = pts
    byTeam[team] = (byTeam[team] ?? 0) + pts
    byGroup[`${team}:${pos}`] = (byGroup[`${team}:${pos}`] ?? 0) + pts
  }

  const week: Record<string, number> = {}
  for (const id of Object.keys(half)) {
    const pos = posOf(id)!
    const team = players[id].team!
    const expected = statLines[schedule?.opp[team]?.[first.week] ?? '']?.pts_allow
    if (!(expected! > 0)) continue
    const x = half[id]
    const over = x * (byTeam[team] / expected! - TEAM_RATIO)
    const group = byGroup[`${team}:${pos}`]
    const rank = weekRanks ? consensus!.byId[id]?.weekRank : null
    const [c, perPoint, perOver, perGroup, perRank] = rank ? WEEK_RANKED[pos] : [...WEEK[pos], 0]
    week[id] = clamp(1 + faded(c + perPoint * x + perOver * over + perGroup * group + (rank ? perRank * logRank(rank) : 0), x) / x, FACTORS)
  }

  // Later weeks come scored for the league only; the coming week's line says what a league point is in half PPR.
  const ratios: Record<string, number> = {}
  const seen: Partial<Record<Pos, number[]>> = {}
  for (const id of Object.keys(half)) {
    if (!(half[id] >= 5 && first.pts[id] > 0)) continue
    ratios[id] = half[id] / first.pts[id]
    ;(seen[posOf(id)!] ??= []).push(ratios[id])
  }
  const usual = Object.fromEntries(Object.entries(seen).map(([pos, xs]) => [pos, median(xs) ?? 1]))
  /** Each player's usual later week and what to add to it, in league points. */
  const rest: Record<string, { usual: number; add: number }> = {}
  for (const id of new Set(later.flatMap((h) => Object.keys(h.pts)))) {
    const pos = posOf(id)
    const age = players[id]?.age
    const weeks = later.map((h) => h.pts[id]).filter((x) => x > 0)
    if (!pos || age == null || !weeks.length) continue
    const ratio = ratios[id] ?? usual[pos] ?? 1
    const x = mean(weeks) * ratio
    const rank = restRanks ? consensus!.byId[id]?.posRank : null
    const [c, perPoint, perYear, perRank] = rank ? REST_RANKED[pos] : [...REST[pos], 0]
    rest[id] = { usual: mean(weeks), add: (REST_TRUST * faded(c + perPoint * x + perYear * clamp(age + HALF_YEAR, AGES) + (rank ? perRank * logRank(rank) : 0), x)) / ratio }
  }

  const each = (pts: Record<string, number>, f: (id: string, x: number) => number) => Object.fromEntries(Object.entries(pts).map(([id, x]) => [id, x > 0 ? round2(x * f(id, x)) : x]))
  return [
    { ...first, pts: each(first.pts, (id) => week[id] ?? 1) },
    // A share of a usual week, so a hard matchup moves less; in a week far above his usual, no more than the points themselves.
    ...later.map((h) => ({ ...h, pts: each(h.pts, (id, x) => (rest[id] ? clamp(1 + rest[id].add / Math.max(rest[id].usual, x), FACTORS) : 1)) })),
  ]
}
