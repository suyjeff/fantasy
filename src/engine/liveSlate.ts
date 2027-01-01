// From the live readers' replies to the week as every screen shows it: the raw answers read into a LiveWeek, laid over
// the league as loaded (pairs, points, statuses), then the slate. src/engine/liveWeek holds the rules it goes by.

import { parseScoreboard, type Broadcast } from '@/data/nfl'
import type { LeagueData } from '@/data/loadLeague'
import { asRuled, weekActuals } from '@/data/sleeper'
import type { SleeperMatchup, WeekStats } from '@/data/types'
import type { Analysis } from './analysis'
import type { ScheduleGame } from './context'
import type { Stakes } from './forecast'
import { calendarSig, endsFrom, feedFrom, freshGames, freshMatchups, mergeEnds, mergeLive, nextWindow, NO_LIVE_WEEK, pendingSettle, settlesAt, shouldPoll, stampCasts, weekGames, weekOn, weekSettled, type LiveWeek } from './liveWeek'
import type { Models } from './models'
import { pairWeek } from './playoffMode'
import { leagueSlate, type Slate } from './slate'
import { impliedTotals } from './waivers'

/** Whether the league's week is one that can be played now: the regular season of the year it belongs to. */
export const inSeason = (data: Pick<LeagueData, 'state' | 'league'>) => data.state.season_type === 'regular' && data.league.season === data.state.season

/** The week's games, a fresher read's statuses laid over the league's own copy. */
export const gamesNow = (data: Pick<LeagueData, 'schedule' | 'state'>, live: LiveWeek | null) => freshGames(weekGames(data.schedule?.games, data.state.week), live?.games?.games ?? null)

/**
 * The live matchups in the bracket's pairs. A live read comes in Sleeper's, which lag the bracket's until a playoff week
 * is processed and keep placeholder pairs past the final: paired by the same rule as the league's copy (playoffMode pairWeek).
 */
export const matchupsNow = (data: Pick<LeagueData, 'state' | 'brackets' | 'playoffRounds'>, live: LiveWeek | null) => {
  const ms = live?.matchups
  if (!ms) return null
  const paired = pairWeek(ms.matchups, data.state.week, data.brackets, data.playoffRounds)
  return paired === ms.matchups ? ms : { ...ms, matchups: paired }
}

/** What the live readers say of the week at `now`, and what to do next: keep polling, or wake at a kickoff window. */
export const readWeek = (
  data: Pick<LeagueData, 'state' | 'league' | 'matchupsByWeek'>,
  { games, matchups, live, casts, now }: { games: ScheduleGame[]; matchups: LiveWeek['matchups']; live: LiveWeek | null; casts: Record<string, Broadcast>; now: number },
) => {
  const on = inSeason(data) && weekOn(games, {}, now)
  // The league's own copy of the matchups may be minutes old from its cache: it counts as read before any end, so a
  // game over settles on a live read.
  const points = freshMatchups(data.matchupsByWeek[data.state.week] ?? [], matchups, 0)
  const actuals = live?.actuals ? { pts: live.actuals.data.pts, at: live.actuals.at } : null
  const pointsAt = Math.max(points.at, actuals?.at ?? 0)
  return {
    games,
    points,
    actuals,
    clock: feedFrom(casts, now),
    cal: calendarSig(games, now),
    // Polling follows the games: under way by ESPN or Sleeper, in a kickoff window, or over with points read before the end.
    poll: on && (shouldPoll(games, casts, now) || pendingSettle(casts, pointsAt, now)),
    wake: on ? nextWindow(games, casts, now) : null,
  }
}
export type WeekRead = ReturnType<typeof readWeek>

/** The slate as the week stands, and each NFL team's expected points. */
export const slateFrom = (
  data: LeagueData,
  analysis: Pick<Analysis, 'teams' | 'needs'>,
  models: Models,
  read: Pick<WeekRead, 'games' | 'points' | 'actuals' | 'clock'>,
  { statLines, stakes, now }: { statLines: WeekStats | null; stakes: Record<number, Stakes> | null; now: number },
) => {
  const totals = impliedTotals({ week: data.state.week, schedule: data.schedule, statLines, market: data.market, players: data.players })
  const slate = leagueSlate(data, analysis, models, {
    games: read.games,
    matchups: read.points.matchups,
    totals,
    stakes,
    elapsed: read.clock.elapsed,
    feed: read.clock.feed,
    pointsAt: read.points.at,
    actuals: read.actuals,
    now,
  })
  return { slate, totals }
}

/** What a caller keeps between rounds of replies: the last answers, and each game's first sighting over. Save `ends` and `settled`. */
export type LiveMemo = { live: LiveWeek; casts: Record<string, Broadcast>; firstPost: Map<string, number>; ends: Record<string, number>; settled: boolean }
export const newMemo = (kept?: { ends?: Record<string, number>; settled?: boolean }): LiveMemo => ({ live: NO_LIVE_WEEK, casts: {}, firstPost: new Map(), ends: kept?.ends ?? {}, settled: kept?.settled ?? false })

/** The replies as they came: ESPN's scoreboard, Sleeper's schedule and week of stats, and the league's matchups. Null for one that failed. */
export type LiveReplies = { board: unknown; schedule: ScheduleGame[] | null; stats: WeekStats | null; matchups?: SleeperMatchup[] | null }

/** One round of replies, fetched at `at`, taken into the memo. */
export const takeReplies = (data: LeagueData, prev: LiveMemo, r: LiveReplies, at: number): LiveMemo => {
  const week = data.state.week
  const live = mergeLive(prev.live, { matchups: r.matchups ? asRuled(r.matchups) : null, games: r.schedule, actuals: r.stats ? weekActuals(r.stats, data.league.scoring_settings ?? {}) : null }, week, at)
  const casts = r.board ? stampCasts(String(week), parseScoreboard(r.board), at, prev.firstPost) : prev.casts
  // With no points to go with them, clocks that ran on would have everyone scoreless since: a game under way stays where it was.
  if (!r.stats && !r.matchups?.length)
    for (const [k, c] of Object.entries(casts)) {
      const was = prev.casts[k]
      if (c !== was && c.state === 'in' && was) casts[k] = { ...c, elapsed: was.state === 'in' ? was.elapsed : 0 }
    }
  const ends = mergeEnds(prev.ends, endsFrom(casts))
  return { live, casts, firstPost: prev.firstPost, ends, settled: prev.settled || weekSettled(gamesNow(data, live), ends, at) }
}

/** Whether the week has settled by `now`, and what to do next: keep polling, or wake, for a kickoff window or for it to settle. */
export const pollFrom = (data: LeagueData, memo: LiveMemo, now: number) => {
  const games = gamesNow(data, memo.live)
  const read = readWeek(data, { games, matchups: matchupsNow(data, memo.live), live: memo.live, casts: memo.casts, now })
  const settled = memo.settled || weekSettled(games, memo.ends, now)
  const next = [read.wake, settled || !inSeason(data) ? null : settlesAt(games, memo.ends)].filter((t) => t != null)
  return { read, poll: read.poll, wake: next.length ? Math.min(...next) : null, settled }
}

/** The week at `now` from what the memo holds: the slate, and whether to keep polling. */
export const weekFrom = (data: LeagueData, analysis: Pick<Analysis, 'teams' | 'needs'>, models: Models, memo: LiveMemo, x: { statLines?: WeekStats | null; stakes?: Record<number, Stakes> | null; now: number }) => {
  const { read, ...next } = pollFrom(data, memo, x.now)
  const built: { slate: Slate; totals: ReturnType<typeof impliedTotals> } = slateFrom(data, analysis, models, read, { statLines: x.statLines ?? null, stakes: x.stakes ?? null, now: x.now })
  return { ...built, ...next, matchups: read.points.matchups }
}
