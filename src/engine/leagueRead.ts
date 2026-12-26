// The league's week-level numbers as the screens and Assistant GM read them: a player's projection, game, matchup and
// chance to play, and a team's opponent. Every one is a pure read of the league already loaded.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import type { Models } from './models'
import { type Allowed, pointsAllowed, type StreamPos, type TeamTotal, impliedTotals } from './waivers'
import { opponentRow } from './power'
import { type MyPlayoffs, myPlayoffs } from './playoffMode'
import { statusPlay } from './context'

export type LeagueRead = {
  data: LeagueData
  analysis: Analysis
  models: Models
  /** Your roster, or null for a league you are only browsing. */
  myRosterId: number | null
  /** Per-league memo for expensive work (simulations, trade searches), keyed by what it holds. */
  memo: Map<string, unknown>
}

/** A memo on the league for anything that costs more than a lookup. */
export const memo = <T>(lg: LeagueRead, key: string, build: () => T): T => {
  if (lg.memo.has(key)) return lg.memo.get(key) as T
  const v = build()
  lg.memo.set(key, v)
  return v
}

const SKILL = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF'])

/** The current week the app plans for: the first week of the horizon, else the NFL week. */
export const currentWeek = (lg: LeagueRead) => lg.data.horizon[0]?.week ?? lg.data.projectionWeek ?? lg.data.futureWeeks[0] ?? lg.data.state.week

/** His projection for a week if he plays, in league scoring: what "projected" means in the app. */
export const projOf = (lg: LeagueRead, id: string, week: number) => {
  const { data } = lg
  if (data.projectionWeek === week && data.projections) return data.projections[id] ?? 0
  return data.projectionsByWeek[week]?.[id] ?? 0
}

/** The model's expectation for a week: the projection with injury odds, roles and (this week) prop lines folded in. */
export const expOf = (lg: LeagueRead, id: string, week: number) => lg.data.horizon.find((h) => h.week === week)?.pts[id] ?? null

/** Fantasy points each NFL defense has allowed to a position this season, ranked (1 = softest). */
export const allowedFor = (lg: LeagueRead, pos: string): Record<string, Allowed> => {
  if (!SKILL.has(pos)) return {}
  const own = !lg.data.pointsSource.startsWith('proxy')
  return memo(lg, `allowed:${pos}`, () => (own ? pointsAllowed(lg.data.weekPoints, lg.data.valueWeeks, lg.data.players, lg.data.schedule, pos as StreamPos) : {}))
}

/** Implied team totals for a week (betting lines for the coming week; nothing further out without stat lines). */
export const totalsFor = (lg: LeagueRead, week: number): Record<string, TeamTotal> =>
  memo(lg, `totals:${week}`, () => impliedTotals({ week, schedule: lg.data.schedule, statLines: null, market: lg.data.market, players: lg.data.players }))

type Game = { opp: string | null; home: boolean | null; bye: boolean }
export const gameOf = (lg: LeagueRead, team: string | null | undefined, week: number): Game => {
  const s = lg.data.schedule
  if (!team || !s) return { opp: null, home: null, bye: false }
  const opp = s.opp[team]?.[week] ?? null
  return { opp, home: s.home?.[team]?.[week] ?? null, bye: !opp && s.weeks.includes(week) }
}

/** How a game sets up for a player: good, middling or bad for his scoring. Read off the defense's points allowed. */
export type MatchDir = 'favorable' | 'neutral' | 'unfavorable'

/**
 * A player's NFL game in a week against the defense's record vs his position: `rank` 1 allows the most points (the
 * softest), `pct` is points allowed against the league average (+ softer, − tougher), and `dir` is what that means for
 * him. Null on a bye, without a game, or without defense data.
 */
export type NflMatchup = { opp: string; home: boolean | null; pos: string; rank: number; n: number; pct: number; dir: MatchDir }

/** Top quarter of points allowed is favorable, bottom quarter unfavorable: the one rule every tool and check uses. */
const dirOfRank = (rank: number, n: number): MatchDir => (rank <= n / 4 ? 'favorable' : rank > (n * 3) / 4 ? 'unfavorable' : 'neutral')

export const nflMatchup = (lg: LeagueRead, id: string, week: number): NflMatchup | null => {
  const p = lg.data.players[id]
  if (!p) return null
  const g = gameOf(lg, p.team, week)
  if (g.bye || !g.opp) return null
  const all = allowedFor(lg, p.pos)
  const a = all[g.opp]
  if (!a) return null
  const n = Object.keys(all).length || 32
  return { opp: g.opp, home: g.home, pos: p.pos, rank: a.rank, n, pct: (a.index - 1) * 100, dir: dirOfRank(a.rank, n) }
}

/** His designation ("Questionable") and the model's chance he plays the week, when known. */
export const availability = (lg: LeagueRead, id: string, week?: number): { injury: string | null; play: number | null } => {
  const p = lg.data.players[id]
  const note = lg.data.context[id]?.notes.find((n) => n.kind === 'status' && (week == null || n.week === week))
  return { injury: p?.injury ?? null, play: note && note.kind === 'status' ? note.play : null }
}

/** This roster's fantasy opponent in a week, from the league's schedule. */
export const opponentIn = (lg: LeagueRead, rosterId: number, week: number): number | null => {
  // A title game this week is the bracket's pairing (a bye has none), whatever the weekly schedule still says.
  const po = playoffsOf(lg, rosterId)
  if (po.on && po.week === week && po.alive === true) return po.bye ? null : po.opponent
  const ms = lg.data.matchupsByWeek[week] ?? []
  return opponentRow(ms, ms.find((x) => x.roster_id === rosterId))?.roster_id ?? null
}

/** A team's place in the playoffs this week (src/engine/playoffMode), memoised per league. */
export const playoffsOf = (lg: LeagueRead, rosterId: number): MyPlayoffs => memo(lg, `po:${rosterId}`, () => myPlayoffs(lg.data, rosterId))

/** Last few games: points scored against Sleeper's pre-game projection. */
export const recentGames = (lg: LeagueRead, id: string, n = 3) => {
  const { data } = lg
  if (data.pointsSource.startsWith('proxy')) return [] as { week: number; pts: number | null; proj: number | null }[]
  return data.regularWeeks
    .slice(-n)
    .map((w) => ({ week: w, pts: data.weekPoints[w]?.[id] ?? null, proj: data.pastProjections[w]?.[id] ?? null }))
}

/** A designation that rules him out. */
export const RULED_OUT = /^(IR|Out|PUP|Sus|NA|DNR)/i

/** His chance to play the week: 0 on a bye or out, the model's odds when he has a designation, else 1. */
export const playChance = (lg: LeagueRead, id: string, week: number) => {
  const p = lg.data.players[id]
  if (!p) return 0
  if (gameOf(lg, p.team, week).bye) return 0
  const a = availability(lg, id, week)
  if (RULED_OUT.test(a.injury ?? '')) return a.play != null ? Math.min(a.play, 0.1) : 0
  if (a.play != null) return a.play
  if (/^doubtful/i.test(a.injury ?? '')) return statusPlay('Doubtful', p.pos)!
  return 1
}
