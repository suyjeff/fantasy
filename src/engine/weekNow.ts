// The week as it is being played, beside the week as it was expected: each player's game state, what he has
// scored, the clock where ESPN answers, and his box score from Sleeper's stats feed. Projections live in the slate;
// this is the other half, read only once a game of the week has kicked off.

import type { Broadcast } from '@/data/nfl'
import { scoreStatLine } from '@/data/scoring'
import type { WeekActuals } from '@/data/sleeper'
import type { PlayerMap, StatLine } from '@/data/types'
import { longPastByCalendar, readFeed } from './gameTime'
import type { Slate } from './slate'

/** Banked: a side's points from games already over, with more of its games still to come and none under way. */
export type PtsKind = 'proj' | 'live' | 'final' | 'banked'

/** One player's game this week as it stands: the score to show, its kind, and his projection as the yardstick. */
export type WeekState = {
  kind: 'proj' | 'live' | 'final'
  value: number
  proj: number
  /** A game under way: the quarter and clock, when ESPN answers. */
  clock?: string | null
  /** A game under way: what he has plus his projection for the time left. */
  heading?: number | null
}

/** One player's week as played so far, with what was expected of him. */
export type PlayerWeek = WeekState & {
  /** His box score, once his game has started and the feed has it. */
  line: StatLine | null
  /** His game: the opponent, where, and the score from his side when known. */
  game: { opp: string; home: boolean; us: number | null; them: number | null } | null
}

/** A scoreboard reading that is still current (src/engine/gameTime): a feed gone quiet shows no clock or score. */
const fresh = (c: Broadcast | undefined, now: number) => (c?.state && c.at != null && readFeed({ state: c.state, at: c.at }, now) ? c : undefined)

const n = (x?: number) => Math.round(x ?? 0)

/**
 * A box score as labelled parts, his main job first: Passing "18/27, 245 yd, 2 TD, 1 INT", Rushing "4 car, 22 yd".
 * Empty when he has nothing on the sheet.
 */
export const boxParts = (s: StatLine | null | undefined, pos: string): { label: string; text: string }[] => {
  if (!s) return []
  const td = (x?: number) => (x ? `, ${n(x)} TD` : '')
  if (pos === 'DEF') {
    const take = n(s.int) + n(s.fum_rec)
    const tds = n((s.def_td ?? 0) + (s.def_st_td ?? 0))
    return [
      { label: 'Allowed', text: `${n(s.pts_allow)} pts${s.yds_allow ? `, ${n(s.yds_allow)} yd` : ''}` },
      { label: 'Defense', text: [`${n(s.sack)} sk`, take && `${take} TO`, tds && `${tds} TD`, s.safe && `${n(s.safe)} safety`].filter(Boolean).join(', ') },
    ]
  }
  if (pos === 'K') {
    const out: { label: string; text: string }[] = []
    if (s.fga || s.fgm) out.push({ label: 'Field goals', text: `${n(s.fgm)}/${n(s.fga)}${s.fgm_lng ? `, long ${n(s.fgm_lng)}` : ''}` })
    if (s.xpa || s.xpm) out.push({ label: 'Extra points', text: `${n(s.xpm)}/${n(s.xpa)}` })
    return out
  }
  const pass = s.pass_att ? { label: 'Passing', text: `${n(s.pass_cmp)}/${n(s.pass_att)}, ${n(s.pass_yd)} yd${td(s.pass_td)}${s.pass_int ? `, ${n(s.pass_int)} INT` : ''}` } : null
  const rush = s.rush_att ? { label: 'Rushing', text: `${n(s.rush_att)} car, ${n(s.rush_yd)} yd${td(s.rush_td)}` } : null
  const rec = s.rec || s.rec_tgt ? { label: 'Receiving', text: `${n(s.rec)}/${n(s.rec_tgt)} rec, ${n(s.rec_yd)} yd${td(s.rec_td)}` } : null
  const idp =
    s.idp_tkl || s.idp_sack || s.idp_int
      ? { label: 'Defense', text: [s.idp_tkl && `${n(s.idp_tkl)} tkl`, s.idp_sack && `${s.idp_sack} sk`, s.idp_int && `${n(s.idp_int)} INT`].filter(Boolean).join(', ') }
      : null
  const order = pos === 'QB' ? [pass, rush, rec] : pos === 'RB' ? [rush, rec, pass] : [rec, rush, pass]
  const out = [...order, idp].filter((x): x is { label: string; text: string } => !!x)
  if (s.fum_lost) out.push({ label: 'Fumbles', text: `${n(s.fum_lost)} lost` })
  return out
}

/** Which part of a box score a scored stat belongs to, by its name in Sleeper's settings. Null for what no part says. */
const partOf = (key: string, pos: string): string | null => {
  if (pos === 'DEF') return /^(pts|yds)_allow/.test(key) ? 'Allowed' : 'Defense'
  if (pos === 'K') return key.startsWith('fg') ? 'Field goals' : key.startsWith('xp') ? 'Extra points' : null
  if (/^(bonus_)?pass_/.test(key)) return 'Passing'
  if (/^(bonus_)?rush_/.test(key)) return 'Rushing'
  if (/^(bonus_)?rec(_|$)/.test(key)) return 'Receiving'
  if (key.startsWith('idp_')) return 'Defense'
  return key === 'fum' || key === 'fum_lost' ? 'Fumbles' : null
}

/**
 * A box score with what each part of it was worth in the league's scoring. What he scored that no part says, a kick returned or a
 * fumble run in, is a part of its own without words, so they add up to his line's points.
 */
export const boxPoints = (s: StatLine | null | undefined, pos: string, scoring: Record<string, number>): { label: string; text: string; pts: number }[] => {
  const parts = boxParts(s, pos)
  const named = new Set(parts.map((p) => p.label))
  const rules: Record<string, Record<string, number>> = {}
  for (const [key, weight] of Object.entries(scoring)) {
    const label = partOf(key, pos)
    ;(rules[label && named.has(label) ? label : 'Other'] ??= {})[key] = weight
  }
  const out = parts.map((p) => ({ ...p, pts: scoreStatLine(s, rules[p.label] ?? {}) }))
  const other = scoreStatLine(s, rules.Other ?? {})
  return other ? [...out, { label: 'Other', text: '', pts: other }] : out
}

/** The same box score on one line, for a table row: "18/27, 245 yd, 2 TD · 4 car, 22 yd". */
export const boxScore = (s: StatLine | null | undefined, pos: string): string[] =>
  boxParts(s, pos).map((p) => (p.label === 'Allowed' ? `allowed ${p.text}` : p.label === 'Fumbles' ? `${p.text.replace(' lost', '')} fum lost` : pos === 'K' ? `${p.text.replace(/, long.*/, '')} ${p.label === 'Field goals' ? 'FG' : 'XP'}` : p.text))

/** Whether any game of the week has kicked off: before that every player reads as his projection. */
export const weekStarted = (slate: Slate) => slate.games.some((g) => g.final || g.live)

/** Whether the week's stats can be kept for a day: Sleeper calls every game complete, or the calendar is a day past them all. */
export const weekDone = (slate: Slate) => slate.games.length > 0 && slate.games.every((g) => g.status === 'complete' || (g.final && longPastByCalendar(g.date)))

/**
 * The week as played, for a slate already built (src/engine/slate). `of(id)` reads any player, rostered or not:
 * a starter's points are his matchup's as the league scores them, anyone else's are his stat line in the league's
 * scoring. Null for a player with no game this week.
 */
export const weekNow = ({ slate, proj, players, casts, actuals, now }: { slate: Slate; proj: Record<string, number>; players: PlayerMap; casts: Record<string, Broadcast>; actuals: WeekActuals | null; now: number }) => {
  const gameOf: Record<string, Slate['games'][number]> = {}
  for (const g of slate.games) gameOf[g.home] = gameOf[g.away] = g
  /** A game's clock while it is under way, when ESPN answers. */
  const clockOf = (g: { away: string; home: string }) => fresh(casts[`${g.away}@${g.home}`], now)?.clock ?? null
  /** The score of a game from one side: ESPN's once it has started, else Sleeper's, from each defense's points allowed. */
  const scoreOf = (team: string) => {
    const g = gameOf[team]
    if (!g || !(g.final || g.live)) return null
    const home = g.home === team
    const opp = home ? g.away : g.home
    const cast = fresh(casts[`${g.away}@${g.home}`], now)
    const espn = cast && (cast.state === 'in' || cast.state === 'post') && cast.home != null && cast.away != null
    const us = espn ? (home ? cast!.home! : cast!.away!) : (actuals?.lines[opp]?.pts_allow ?? null)
    const them = espn ? (home ? cast!.away! : cast!.home!) : (actuals?.lines[team]?.pts_allow ?? null)
    return { us, them }
  }
  const of = (id: string): PlayerWeek | null => {
    const p = players[id]
    const team = p?.team
    const g = team ? gameOf[team] : undefined
    if (!p || !team || !g) return null
    const sp = slate.byId[id]
    const expected = sp?.proj ?? proj[id] ?? 0
    const home = g.home === team
    const score = scoreOf(team)
    const game = { opp: home ? g.away : g.home, home, us: score?.us ?? null, them: score?.them ?? null }
    const state = slate.teamState[team]
    if (state !== 'final' && state !== 'live') return { kind: 'proj', value: expected, proj: expected, line: null, game }
    const line = actuals?.lines[id] ?? null
    const value = sp?.actual ?? sp?.live ?? actuals?.pts[id] ?? 0
    if (state === 'final') return { kind: 'final', value, proj: expected, line, game }
    // Where he is heading is the slate's own expectation (the same the win odds use), shown once the clock is known;
    // without it the slate assumes halftime, which is no reading worth showing.
    const elapsed = fresh(casts[`${g.away}@${g.home}`], now)?.elapsed
    const heading = elapsed != null ? (sp?.live != null ? sp.expect : value + expected * (1 - elapsed)) : null
    return { kind: 'live', value, proj: expected, clock: clockOf(g), heading, line, game }
  }
  return { started: weekStarted(slate), of, clockOf, scoreFor: scoreOf, hasLines: !!actuals }
}

export type WeekNow = ReturnType<typeof weekNow>
