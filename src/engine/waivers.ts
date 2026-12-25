// Waiver wire: who to add for the long haul, and who to stream for a week.
//
// Streaming (quarterbacks, kickers, defenses) is mostly matchup, so each
// candidate is read four ways, every one from data already on the page:
//
//   projection   Sleeper's league-scored projection for the week (blended with
//                prop lines for the coming week, like everywhere else).
//   environment  The implied team total: points the market expects the team
//                to score. From the kicker's extra-point and field-goal props
//                when the board has them (the market itself), otherwise from
//                Sleeper's projected points allowed by the opponent's defense,
//                which is built on the Vegas line.
//   matchup      Fantasy points the opponent has given up to the position per
//                game this season, as a share of the league average.
//   upside       Chance of a starter-level week: the projection read against
//                the position's measured week-to-week spread.

import type { Analysis } from './analysis'
import type { Horizon } from './trades'
import type { Schedule } from './context'
import type { MarketWeek } from '@/data/lines'
import type { PlayerMap, TrendingEntry, WeekStats } from '@/data/types'
import type { LeagueData } from '@/data/useLeagueData'
import { ordinal } from '@/shared/lib/format'
import { mean, phi } from '@/shared/lib/num'

export type StreamPos = 'QB' | 'RB' | 'WR' | 'TE' | 'K' | 'DEF'
/** Positions a whole team shares: what a defense allows to them is the sum over the room, not its best player. */
const SHARED: StreamPos[] = ['RB', 'WR', 'TE']

/** Week-to-week spread by position when there is too little to measure it (pts, typical leagues). */
const FALLBACK_SD: Record<string, number> = {
  QB: 7.5,
  K: 4.5,
  DEF: 5.5,
  RB: 7,
  WR: 7,
  TE: 5.5,
}

/** Share of extra-point tries that are made, for reading touchdowns off an extra-point line. */
const XP_RATE = 0.95

export type Allowed = {
  /** Raw points allowed per game. */
  ppg: number
  games: number
  /** Regressed ppg over the league average, 1 = average. */
  index: number
  /** 1 = gives up the most, on the regressed number. */
  rank: number
}

/**
 * Games of league-average defense mixed into every team's number. A few weeks
 * of points allowed are mostly the quarterbacks a defense happened to draw, so
 * four games in, a team's own record carries a bit over half the weight.
 */
export const ALLOWED_PRIOR_GAMES = 3

/**
 * Fantasy points each NFL team has given up to a position per game, season to
 * date. For quarterbacks and kickers that is what the opposing player scored;
 * for defenses it is read the other way round, as what an offense hands the
 * defense across from it (sacks, turnovers, points), so a high number is a
 * soft offense to stream against.
 *
 * Quarterbacks and kickers count the top scorer at the position on the team
 * that week, so a garbage-time backup does not halve the number. Running backs,
 * receivers and tight ends count the whole room, since that is what a defense
 * gives up to the position.
 *
 * Sleeper's weekly stat lines do not say which team a player played for, so a
 * player is read on his current team. A week where that team had no game (he
 * moved since) is skipped rather than charged to the wrong defense; a move
 * between two teams that both played that week cannot be caught, which is rare
 * at quarterback and kicker and impossible for a defense.
 */
export const pointsAllowed = (
  weekPoints: Record<number, Record<string, number>>,
  weeks: number[],
  players: PlayerMap,
  schedule: Schedule | null,
  pos: StreamPos,
): Record<string, Allowed> => {
  if (!schedule) return {}
  const sum: Record<string, { pts: number; games: number }> = {}
  for (const w of weeks) {
    const pts = weekPoints[w]
    if (!pts) continue
    // Each NFL team's output at the position this week: its best player, or the whole room.
    const shared = SHARED.includes(pos)
    const top: Record<string, number> = {}
    for (const [id, p] of Object.entries(pts)) {
      const pl = players[id]
      if (!pl?.team || pl.pos !== pos) continue
      top[pl.team] = shared ? (top[pl.team] ?? 0) + p : Math.max(top[pl.team] ?? -Infinity, p)
    }
    for (const [team, p] of Object.entries(top)) {
      const opp = schedule.opp[team]?.[w]
      if (!opp) continue
      // QB/K: charged to the defense they faced. DEF: credited to the offense it faced.
      const s = (sum[opp] ??= { pts: 0, games: 0 })
      s.pts += p
      s.games++
    }
  }
  const teams = Object.keys(sum).filter((t) => sum[t].games > 0)
  const avg = teams.reduce((a, t) => a + sum[t].pts / sum[t].games, 0) / (teams.length || 1)
  const shrunk = (t: string) => (sum[t].pts + ALLOWED_PRIOR_GAMES * avg) / (sum[t].games + ALLOWED_PRIOR_GAMES)
  const order = [...teams].sort((a, b) => shrunk(b) - shrunk(a))
  const out: Record<string, Allowed> = {}
  order.forEach((t, i) => {
    out[t] = {
      ppg: sum[t].pts / sum[t].games,
      games: sum[t].games,
      index: avg ? shrunk(t) / avg : 1,
      rank: i + 1,
    }
  })
  return out
}

/** Points the market expects one team to score, from its kicker's extra-point and field-goal props. */
export const kickerImpliedTotal = (xpMean: number, fgMean: number) => {
  const tds = xpMean / XP_RATE
  return 6 * tds + xpMean + 3 * fgMean
}

export type TeamTotal = { pts: number; source: 'market' | 'projection' }

/**
 * Implied points for every team playing in a week. Market first (kicker props,
 * coming week only), then Sleeper's projected points allowed by the opponent.
 */
export const impliedTotals = (input: {
  week: number
  schedule: Schedule | null
  statLines: WeekStats | null
  market: MarketWeek | null
  players: PlayerMap
}): Record<string, TeamTotal> => {
  const { week, schedule, statLines, market, players } = input
  const out: Record<string, TeamTotal> = {}
  if (!schedule) return out
  if (statLines) {
    for (const team of Object.keys(schedule.opp)) {
      const opp = schedule.opp[team][week]
      const allow = opp ? statLines[opp]?.pts_allow : undefined
      if (typeof allow === 'number' && allow > 0) out[team] = { pts: allow, source: 'projection' }
    }
  }
  if (market?.week === week) {
    for (const [id, k] of Object.entries(market.kickers ?? {})) {
      const pl = players[id]
      if (pl?.pos !== 'K' || !pl.team || !schedule.opp[pl.team]?.[week] || k.xp == null || k.fg == null) continue
      out[pl.team] = { pts: kickerImpliedTotal(k.xp, k.fg), source: 'market' }
    }
  }
  return out
}

/**
 * Week-to-week standard deviation of fantasy points at a position, pooled
 * within players who were regulars (three or more games, averaging at least
 * half the position's typical starter). Falls back to typical values early in
 * the season.
 */
export const positionSpread = (weekPoints: Record<number, Record<string, number>>, weeks: number[], players: PlayerMap, pos: string, starter: number) => {
  const by: Record<string, number[]> = {}
  for (const w of weeks) for (const [id, p] of Object.entries(weekPoints[w] ?? {})) if (players[id]?.pos === pos) (by[id] ??= []).push(p)
  let ss = 0
  let df = 0
  for (const xs of Object.values(by)) {
    if (xs.length < 3) continue
    const m = mean(xs)
    if (m < starter * 0.5) continue
    ss += xs.reduce((a, x) => a + (x - m) ** 2, 0)
    df += xs.length - 1
  }
  // Need a real sample before it beats the prior; blend toward it otherwise.
  const prior = FALLBACK_SD[pos] ?? 6
  if (!df) return prior
  const measured = Math.sqrt(ss / df)
  const k = 30
  return (df * measured + k * prior) / (df + k)
}

/** P(a week at or above `threshold`), reading the projection as the mean of a normal with spread `sd`. */
export const boomOdds = (proj: number, sd: number, threshold: number) => (proj > 0 ? 1 - phi((threshold - proj) / Math.max(1, sd)) : 0)

export type StreamRow = {
  id: string
  proj: number
  opp: string | null
  home: boolean | null
  /** Implied points for the player's team. */
  teamTotal: TeamTotal | null
  /** Implied points for the opponent: what a defense streamer is up against. */
  oppTotal: TeamTotal | null
  /** How the opponent has treated the position this season. */
  matchup: Allowed | null
  /** P(at least a league-average starter's week). */
  boom: number
  /** Projection minus the player he would replace: your weakest starter at the position this week. */
  vsMine: number | null
  /** Weeks ahead: projection and matchup, for streamers worth holding. */
  ahead: {
    week: number
    opp: string | null
    proj: number
    matchup: Allowed | null
  }[]
  trending: number
  /** Key projected stats for the reason line. */
  stats: Record<string, number>
}

/** The most free agents a stream list holds. */
const STREAM_ROWS = 25

export const streamRows = (input: {
  pos: StreamPos
  week: number
  aheadWeeks: number[]
  players: PlayerMap
  rosteredBy: Record<string, number>
  myPlayers: string[]
  horizon: Horizon
  schedule: Schedule | null
  totals: Record<string, TeamTotal>
  allowed: Record<string, Allowed>
  statLines: WeekStats | null
  starter: number
  sd: number
  trending: TrendingEntry[]
  /** Lineup slots for the position alone (no flex); defaults to one. */
  starts?: number
}): { rows: StreamRow[]; mine: { id: string; proj: number } | null } => {
  const { pos, week, players, rosteredBy, horizon, schedule, totals, allowed, statLines, starter, sd } = input
  const h = horizon.find((x) => x.week === week)
  if (!h) return { rows: [], mine: null }
  const trend: Record<string, number> = {}
  for (const t of input.trending) trend[t.player_id] = t.count
  const myAtPos = input.myPlayers.filter((id) => players[id]?.pos === pos).map((id) => ({ id, proj: h.pts[id] ?? 0 }))
  // A streamer replaces your weakest starter at the spot, not your best: RB2 when you start two.
  const ranked = myAtPos.sort((a, b) => b.proj - a.proj)
  const mine = ranked[Math.min(Math.max(1, input.starts ?? 1), ranked.length) - 1] ?? null
  const projAt = (id: string, w: number) => horizon.find((x) => x.week === w)?.pts[id] ?? 0
  const rows: StreamRow[] = []
  for (const [id, pl] of Object.entries(players)) {
    if (pl.pos !== pos || rosteredBy[id] != null || !pl.team) continue
    const proj = h.pts[id] ?? 0
    if (!(proj > 0)) continue
    const opp = schedule?.opp[pl.team]?.[week] ?? null
    const line = statLines?.[id] ?? {}
    const stats: Record<string, number> = {}
    for (const k of ['rush_yd', 'rush_att', 'rec_tgt', 'fga', 'sack', 'int', 'fum_rec'])
      if (typeof line[k] === 'number') stats[k] = line[k]
    rows.push({
      id,
      proj,
      opp,
      home: schedule?.home?.[pl.team]?.[week] ?? null,
      teamTotal: totals[pl.team] ?? null,
      oppTotal: opp ? (totals[opp] ?? null) : null,
      matchup: opp ? (allowed[opp] ?? null) : null,
      boom: boomOdds(proj, sd, starter),
      vsMine: mine ? proj - mine.proj : null,
      ahead: input.aheadWeeks.map((w) => {
        const o = schedule?.opp[pl.team!]?.[w] ?? null
        return {
          week: w,
          opp: o,
          proj: projAt(id, w),
          matchup: o ? (allowed[o] ?? null) : null,
        }
      }),
      trending: trend[id] ?? 0,
      stats,
    })
  }
  rows.sort((a, b) => b.proj - a.proj)
  return { rows: rows.slice(0, STREAM_ROWS), mine }
}

export type StreamReason = { text: string; tone: 'pos' | 'neg' | 'warn' | 'neutral' }

/**
 * The Waivers matchup cell's tooltip. For defenses the number is what the offense across gives up to defenses (good
 * for the defense facing it); for everyone else, what the defense allows to the position (good for the player).
 */
export const matchupTitle = (m: Allowed, pos: StreamPos, n: number) =>
  pos === 'DEF'
    ? `This offense gives up ${m.ppg.toFixed(1)} pts a game to defenses over ${m.games} games: ${mostWords(m.rank, n)} of ${n} (+ is good for the defense facing it)`
    : `${m.ppg.toFixed(1)} pts a game allowed to ${pos}s over ${m.games} games: ${mostWords(m.rank, n)} of ${n} (+ is softer, good for the player)`

/** A points-allowed rank in words that say which way is good: "the most", "the 3rd-most", "the 5th-fewest". */
export const mostWords = (rank: number, n: number) => {
  if (rank <= Math.ceil(n / 2)) return rank === 1 ? 'the most' : `the ${ordinal(rank)}-most`
  const k = n - rank + 1
  return k === 1 ? 'the fewest' : `the ${ordinal(k)}-fewest`
}

/**
 * Why a player is on the list: the signals that stand out (top or bottom third of the league), strongest first, each
 * an assessment with at most one number. Middling signals say nothing and are left out.
 */
export const streamReasons = (r: StreamRow, pos: StreamPos, teamCount = 32): StreamReason[] => {
  const out: StreamReason[] = []
  const third = teamCount / 3
  const pts = (t: TeamTotal) => t.pts.toFixed(1)
  if (pos === 'DEF') {
    if (r.oppTotal && r.oppTotal.pts <= 19) out.push({ text: `Weak offense across: ${r.opp} projects ${pts(r.oppTotal)}`, tone: 'pos' })
    if (r.oppTotal && r.oppTotal.pts >= 25) out.push({ text: `Strong offense across: ${r.opp} projects ${pts(r.oppTotal)}`, tone: 'neg' })
    if (r.matchup && r.matchup.rank <= third) out.push({ text: `Mistake-prone: ${r.opp} gives defenses ${mostWords(r.matchup.rank, teamCount)} points`, tone: 'pos' })
    if (r.matchup && r.matchup.rank > teamCount - third) out.push({ text: `Careful offense: ${r.opp} gives defenses ${mostWords(r.matchup.rank, teamCount)} points`, tone: 'neg' })
    if ((r.stats.sack ?? 0) >= 2.8) out.push({ text: `Sack upside (${r.stats.sack.toFixed(1)} projected)`, tone: 'pos' })
    const takeaways = (r.stats.int ?? 0) + (r.stats.fum_rec ?? 0)
    if (takeaways >= 1.3) out.push({ text: `Takeaway upside (${takeaways.toFixed(1)} projected)`, tone: 'pos' })
  } else {
    if (r.teamTotal && r.teamTotal.pts >= 26) out.push({ text: `High-scoring offense (${pts(r.teamTotal)} implied)`, tone: 'pos' })
    if (r.teamTotal && r.teamTotal.pts <= 19) out.push({ text: `Low-scoring offense (${pts(r.teamTotal)} implied)`, tone: 'neg' })
    if (r.matchup && r.matchup.rank <= third) out.push({ text: `Soft matchup: ${r.opp} allows ${mostWords(r.matchup.rank, teamCount)} ${pos} points`, tone: 'pos' })
    if (r.matchup && r.matchup.rank > teamCount - third) out.push({ text: `Tough matchup: ${r.opp} allows ${mostWords(r.matchup.rank, teamCount)} ${pos} points`, tone: 'neg' })
    if (pos === 'QB' && (r.stats.rush_yd ?? 0) >= 25) out.push({ text: `Rushing floor (${Math.round(r.stats.rush_yd)} yds projected)`, tone: 'pos' })
    if (pos === 'K' && (r.stats.fga ?? 0) >= 2.2) out.push({ text: `Plenty of kicks (${r.stats.fga.toFixed(1)} FG tries)`, tone: 'pos' })
    if (pos === 'RB' && (r.stats.rush_att ?? 0) >= 12) out.push({ text: `Real share of the backfield (${Math.round(r.stats.rush_att)} carries)`, tone: 'pos' })
    if ((pos === 'WR' || pos === 'TE' || pos === 'RB') && (r.stats.rec_tgt ?? 0) >= 5) out.push({ text: `Steady targets (${r.stats.rec_tgt.toFixed(1)} projected)`, tone: 'pos' })
  }
  if (r.trending >= 500) out.push({ text: r.trending >= 5000 ? `Hot add: ${r.trending.toLocaleString()} today` : `Picking up adds (${r.trending.toLocaleString()} today)`, tone: r.trending >= 5000 ? 'warn' : 'neutral' })
  return out
}

// ---- The waiver plan: every move worth making, grouped by what it is for ----
//
// One ranked list mixes up decisions that are made differently. A lineup upgrade is a rest-of-season call worth
// real FAAB; a stream is one week's matchup at a position you churn anyway; a stash is a bench bet on later weeks;
// a handcuff insures a starter you already have. Each group is ranked on its own number.

/** Positions streamed week to week: the matchup moves them more than the player does. */
export const WEEKLY_STREAM: StreamPos[] = ['QB', 'TE', 'K', 'DEF']
/** Injury statuses that keep a player off the field: IR, Out, PUP, suspended. */
const OUT = /^(IR|Out|PUP|Sus)/i

export type PlanTarget = { id: string; add: number; slot: string | null }
/** The least a free agent must add to your lineup, pts/wk, to count as one who would start for you. */
export const STARTS_FOR_YOU = 0.3

export type PlanUpgrade = { id: string; pos: string; gain: number; slot: string | null; drop: string | null; alts: PlanTarget[] }
export type PlanStream = {
  id: string
  pos: string
  proj: number
  gain: number
  vs: string | null
  drop: string | null
  alts: { id: string; proj: number }[]
  /** The week streamed (in the playoffs, your next game, which may not be the coming week). */
  week?: number
  /** Playoffs: his projection in each of your later playoff weeks, to hold him through them. */
  later?: { week: number; proj: number }[]
}
export type PlanStash = { id: string; pos: string; value: number; trend: number }
/** `risk`: the starter he backs up may miss this week (questionable or worse). */
export type PlanHandcuff = { id: string; starter: string; risk?: boolean }
export type WaiverPlan = { upgrades: PlanUpgrade[]; streams: PlanStream[]; stashes: PlanStash[]; handcuffs: PlanHandcuff[] }

/**
 * Who makes room for an add, past those already `taken`: a kicker or defense replaces yours, anyone else costs the next
 * bench player on the drop list.
 */
export const dropFor = (pos: string, taken: Set<string>, { players, myPlayers, perWeek, drops }: { players: PlayerMap; myPlayers: string[]; perWeek: Record<string, number>; drops: string[] }): string | null => {
  const free = (id: string) => !taken.has(id)
  const same = pos === 'K' || pos === 'DEF' ? myPlayers.filter((id) => players[id]?.pos === pos && free(id)).sort((a, b) => (perWeek[a] ?? 0) - (perWeek[b] ?? 0))[0] : undefined
  return same ?? drops.find(free) ?? null
}

export const planWaivers = (input: {
  /** Free agents with their lineup gain over the horizon, best first (search.waiverTargets). */
  targets: PlanTarget[]
  players: PlayerMap
  rosteredBy: Record<string, number>
  myPlayers: string[]
  /** Your best lineup's starters now. */
  myStarters: string[]
  /** Bench players to cut, first to go first. */
  drops: string[]
  /** This week's projections, and expected points a week over the horizon. */
  weekPts: Record<string, number>
  perWeek: Record<string, number>
  /** Points a week over replacement: rest-of-season value. */
  value: Record<string, number>
  trending: Record<string, number>
  /** Positions this league starts, and how many of each in their own slots. */
  startable: string[]
  starts: Record<string, number>
  /**
   * Playoff mode: the weeks you still play, each week's projections, and each player's chance to play this week.
   * Streams target your next game and show the later ones; every back you start gets his handcuff, the ones whose
   * starter may sit first; a stash needs a later week to be for.
   */
  playoff?: { weeks: number[]; weekPtsBy: Record<number, Record<string, number>>; play: Record<string, number> }
}): WaiverPlan => {
  const { targets, players, rosteredBy, myPlayers, perWeek, value, trending, playoff } = input
  const streamWeek = playoff?.weeks[0]
  const weekPts = playoff && streamWeek != null ? (playoff.weekPtsBy[streamWeek] ?? input.weekPts) : input.weekPts
  const lim = { upgrades: 6, perPos: 2, stashes: playoff && playoff.weeks.length < 2 ? 0 : 6, handcuffs: playoff ? 6 : 4 }
  const used = new Set<string>()
  const cut = new Set<string>()
  const posOf = (id: string) => players[id]?.pos ?? ''

  // Lineup upgrades: up to two a position, kickers and defenses left to the weekly streams.
  const upgrades: PlanUpgrade[] = []
  const perPos: Record<string, number> = {}
  const real = targets.filter((t) => t.add >= STARTS_FOR_YOU)
  for (const t of real) {
    const pos = posOf(t.id)
    if (!pos || pos === 'K' || pos === 'DEF' || (perPos[pos] ?? 0) >= lim.perPos) continue
    perPos[pos] = (perPos[pos] ?? 0) + 1
    used.add(t.id)
    const drop = dropFor(pos, cut, input)
    if (drop) cut.add(drop)
    upgrades.push({ id: t.id, pos, gain: t.add, slot: t.slot, drop, alts: [] })
    if (upgrades.length >= lim.upgrades) break
  }
  // The next ones at the same position ride along as alternatives, each under one move only.
  for (const u of upgrades) {
    u.alts = real.filter((t) => !used.has(t.id) && posOf(t.id) === u.pos).slice(0, 2)
    for (const a of u.alts) used.add(a.id)
  }

  // This week's streams: the best free agent at each streamed position, against the weakest starter you have there.
  const streams: PlanStream[] = []
  for (const pos of WEEKLY_STREAM) {
    if (!input.startable.includes(pos)) continue
    const mine = myPlayers.filter((id) => posOf(id) === pos).sort((a, b) => (weekPts[b] ?? 0) - (weekPts[a] ?? 0))
    const vs = mine[Math.min(input.starts[pos] ?? 1, mine.length) - 1] ?? null
    const base = vs ? (weekPts[vs] ?? 0) : 0
    const free = Object.keys(weekPts)
      .filter((id) => posOf(id) === pos && rosteredBy[id] == null && !used.has(id) && (weekPts[id] ?? 0) > 0)
      .sort((a, b) => weekPts[b] - weekPts[a])
    const top = free[0]
    if (!top) continue
    const gain = weekPts[top] - base
    // Worth a claim only when it beats what you would start by a real margin.
    if (gain < 0.5) continue
    used.add(top)
    // Streaming a kicker or defense swaps yours out; a quarterback or tight end stream costs a bench spot.
    const drop = dropFor(pos, cut, input)
    if (drop) cut.add(drop)
    const later = playoff ? playoff.weeks.slice(1).map((w) => ({ week: w, proj: playoff.weekPtsBy[w]?.[top] ?? 0 })) : undefined
    streams.push({ id: top, pos, proj: weekPts[top], gain, vs, drop, alts: free.slice(1, 3).map((id) => ({ id, proj: weekPts[id] })), ...(playoff ? { week: streamWeek, later } : {}) })
  }
  streams.sort((a, b) => b.gain - a.gain)

  // Handcuffs: the free backup on the same NFL team as each running back you start, the next man up on the depth chart.
  let handcuffs: PlanHandcuff[] = []
  const starterRbs = input.myStarters.filter((id) => posOf(id) === 'RB' && players[id]?.team).sort((a, b) => (perWeek[b] ?? 0) - (perWeek[a] ?? 0))
  for (const s of starterRbs) {
    const team = players[s].team
    const backup = Object.values(players)
      // A backup who is out himself insures nothing.
      .filter((p) => p.pos === 'RB' && p.team === team && p.id !== s && rosteredBy[p.id] == null && !used.has(p.id) && (perWeek[p.id] ?? 0) > 0 && !OUT.test(p.injury ?? ''))
      .sort((a, b) => (a.depth ?? 99) - (b.depth ?? 99) || (perWeek[b.id] ?? 0) - (perWeek[a.id] ?? 0))[0]
    if (!backup) continue
    used.add(backup.id)
    handcuffs.push({ id: backup.id, starter: s, ...(playoff ? { risk: (playoff.play[s] ?? 1) < 0.85 } : {}) })
  }
  // In the playoffs a starter who may sit is the one to insure first; the limit cuts after that.
  if (playoff) handcuffs.sort((a, b) => Number(!!b.risk) - Number(!!a.risk))
  for (const h of handcuffs.slice(lim.handcuffs)) used.delete(h.id)
  handcuffs = handcuffs.slice(0, lim.handcuffs)

  // Stashes: the most rest-of-season value left on the wire among players who would not start for you now, with a
  // nudge for the ones the rest of Sleeper is grabbing. One who would start, but missed the upgrades for their limits,
  // is no bench bet: he is an upgrade, and not one to be told he would not start.
  const starter = new Set(real.map((t) => t.id))
  const stashScore = (id: string) => (value[id] ?? 0) + Math.min(1, Math.log10(1 + (trending[id] ?? 0)) / 5)
  const stashes: PlanStash[] = Object.keys(value)
    .filter((id) => {
      const pos = posOf(id)
      return rosteredBy[id] == null && !used.has(id) && !starter.has(id) && !!players[id]?.team && pos !== 'K' && pos !== 'DEF' && input.startable.includes(pos)
    })
    .sort((a, b) => stashScore(b) - stashScore(a))
    .slice(0, lim.stashes)
    .map((id) => ({ id, pos: posOf(id), value: value[id] ?? 0, trend: trending[id] ?? 0 }))

  return { upgrades, streams, stashes, handcuffs }
}

/**
 * A team's waiver plan. `targets` from search.waiverTargets, `drops` from moves.dropCandidates; `playoffWeeks`, the weeks
 * the team still plays, puts the plan in playoff mode.
 */
export const waiverPlan = (data: LeagueData, analysis: Analysis, rosterId: number, { targets, drops, playoffWeeks }: { targets: PlanTarget[]; drops: string[]; playoffWeeks?: number[] | null }): WaiverPlan => {
  const starts: Record<string, number> = {}
  for (const s of analysis.slots) if (s.eligible.length === 1) starts[s.eligible[0]] = (starts[s.eligible[0]] ?? 0) + 1
  return planWaivers({
    targets,
    players: data.players,
    rosteredBy: analysis.rosteredBy,
    myPlayers: analysis.teamById[rosterId]?.players ?? [],
    myStarters: (analysis.needs[rosterId]?.slots ?? []).flatMap((s) => s.starter ?? []),
    drops,
    weekPts: data.horizon[0]?.pts ?? {},
    perWeek: analysis.horizon.perWeek,
    value: analysis.market,
    trending: Object.fromEntries(data.trending.map((t) => [t.player_id, t.count])),
    startable: [...new Set(analysis.slots.flatMap((s) => s.eligible))],
    starts,
    playoff: playoffWeeks?.length
      ? {
          weeks: playoffWeeks,
          weekPtsBy: Object.fromEntries(data.horizon.map((h) => [h.week, h.pts])),
          // This week's chance to play, from the injury report.
          play: Object.fromEntries(Object.entries(data.context).flatMap(([id, c]) => c.notes.flatMap((n) => (n.kind === 'status' ? [[id, n.play]] : [])))),
        }
      : undefined,
  })
}
