// The week while it is being played: what the live readers (ESPN's scoreboard, and Sleeper's matchups, schedule and
// stats, read again each minute) tell the slate, and when to keep asking. Pure, so the hooks stay thin and the rules
// can be tested against a clock.

import type { ScheduleGame } from './context'
import { etDay, gameIsFinal, gameIsLive, longPastByCalendar, pastByCalendar, readFeed, type FeedReading } from './gameTime'
import type { Broadcast } from '@/data/nfl'
import type { WeekActuals } from '@/data/sleeper'
import type { SleeperMatchup } from '@/data/types'

const MIN = 60_000
const HOUR = 60 * MIN

/** How long after kickoff a game can still be running, as a bound when no reading saw it end. */
export const GAME_SPAN = 5 * HOUR

/** How often the live week is read while it is polled. */
export const POLL_MS = 60_000
/** How long a scoreboard reading is reused: shorter than the poll, so a score or clock mid-game is never far behind. */
export const BOARD_TTL = 45_000
/** At most one read of the week's matchups, schedule and stats per this gap, whoever asks. */
export const READ_GAP = 30_000

/** The live reads of a week, each with when it was fetched. */
export type LiveWeek = {
  matchups: { matchups: SleeperMatchup[]; at: number } | null
  games: { games: ScheduleGame[]; at: number } | null
  actuals: { data: WeekActuals; at: number } | null
}
export const NO_LIVE_WEEK: LiveWeek = { matchups: null, games: null, actuals: null }

/** A round of replies laid over the last: a source that failed or sent nothing (null) keeps its last answer. */
export const mergeLive = (
  prev: LiveWeek,
  got: { matchups: SleeperMatchup[] | null; games: ScheduleGame[] | null; actuals: WeekActuals | null },
  week: number,
  at: number,
): LiveWeek => ({
  matchups: Array.isArray(got.matchups) && got.matchups.length ? { matchups: got.matchups, at } : prev.matchups,
  games: Array.isArray(got.games) ? { games: got.games.filter((g) => g.week === week), at } : prev.games,
  actuals: got.actuals ? { data: got.actuals, at } : prev.actuals,
})

const keyOf = (g: { away: string; home: string }) => `${g.away}@${g.home}`

/** The week's games, canceled ones aside. */
export const weekGames = (games: ScheduleGame[] | null | undefined, week: number) => (games ?? []).filter((g) => g.week === week && g.status !== 'canceled')

/**
 * From ESPN's scoreboard: each game's reading for the slate, and the share of regulation played in each game under way.
 * Lapsed readings are dropped here as well as in the slate (a completed game's never lapses). The key changes only
 * when what the slate reads does.
 */
export const feedFrom = (casts: Record<string, Broadcast>, now: number) => {
  const feed: Record<string, FeedReading> = {}
  const elapsed: Record<string, number> = {}
  for (const [k, c] of Object.entries(casts)) {
    if (!c.state || c.at == null || !readFeed({ state: c.state, at: c.at }, now)) continue
    feed[k] = { state: c.state, at: c.at }
    if (c.state === 'in' && c.elapsed != null) elapsed[k] = c.elapsed
  }
  const sig = Object.keys(feed)
    .sort()
    .map((k) => `${k}:${feed[k].state}${elapsed[k] != null ? `:${elapsed[k].toFixed(3)}` : ''}`)
    .join('|')
  return { feed, elapsed, sig }
}

/**
 * Each game's reading stamped with when it was fetched, and the latest it can have ended. `firstPost` holds when a
 * reading first saw each game over, by week (`key`) and game, and is added to: the slate settles a game only on points
 * read after.
 */
export const stampCasts = (key: string, parsed: Record<string, Broadcast>, at: number, firstPost: Map<string, number>) => {
  const out: Record<string, Broadcast> = {}
  for (const [k, b] of Object.entries(parsed)) {
    let ended: number | undefined
    let seen: number | undefined
    if (b.state === 'post') {
      seen = firstPost.get(`${key}:${k}`) ?? at
      firstPost.set(`${key}:${k}`, seen)
      ended = b.start != null ? Math.min(seen, b.start + GAME_SPAN) : seen
    }
    out[k] = { ...b, at, ...(ended != null ? { ended, seen } : {}) }
  }
  return out
}

/** Each game's recorded end with newly seen ones added, the earliest sighting kept; the same object when none is new. */
export const mergeEnds = (kept: Record<string, number>, seen: Record<string, number>) => {
  let changed = false
  const ends = { ...kept }
  for (const [k, t] of Object.entries(seen))
    if (ends[k] == null || t < ends[k]) {
      ends[k] = t
      changed = true
    }
  return changed ? ends : kept
}

/** When each game ESPN calls over ended (as first seen, or kickoff plus five hours), by "AWAY@HOME". */
export const endsFrom = (casts: Record<string, Broadcast>) => {
  const out: Record<string, number> = {}
  for (const [k, c] of Object.entries(casts)) if (c.state === 'post' && c.ended != null) out[k] = c.ended
  return out
}

/** A scoreboard entry as a feed reading, when it has a state and a fetch time. */
const toReading = (c: Broadcast | undefined): FeedReading | undefined => (c?.state && c.at != null ? { state: c.state, at: c.at } : undefined)

/** Each game as the calendar alone reads it now: a key for caches, so the 4 AM close lands without a feed change. */
export const calendarSig = (games: ScheduleGame[], now: number) =>
  games.map((g) => (longPastByCalendar(g.date, now) ? 'L' : pastByCalendar(g.date, now) ? 'P' : g.date === etDay(now) ? 'T' : '-')).join('')

/**
 * Whether the week is on at all: a game today (Eastern), or one under way or over. Then the live readers are asked
 * once (a finished week still needs its box scores), and the poll decides whether to keep asking.
 */
export const weekOn = (games: ScheduleGame[], casts: Record<string, Broadcast>, now: number) => {
  const today = etDay(now)
  return games.some((g) => g.date === today || gameIsLive(g, toReading(casts[keyOf(g)]), now) || gameIsFinal(g, toReading(casts[keyOf(g)]), now))
}

/**
 * Whether to keep polling: some game under way by a fresh feed or Sleeper's status, or one in its kickoff window. The
 * window is ESPN's kickoff when it has one (fifteen minutes before, to five hours after, unless it reads over), else
 * Sleeper's date being today in Eastern time with the game not yet over. It stops once every game of the day is over.
 */
export const shouldPoll = (games: ScheduleGame[], casts: Record<string, Broadcast>, now: number) => {
  const today = etDay(now)
  return games.some((g) => {
    const c = casts[keyOf(g)]
    const f = readFeed(toReading(c), now)
    if (gameIsLive(g, toReading(c), now)) return true
    if (f === 'post' || g.status === 'complete') return false
    if (c?.start != null) return now >= c.start - 15 * MIN && now <= c.start + GAME_SPAN
    return g.date === today
  })
}

/**
 * When the next game's kickoff window opens (fifteen minutes before ESPN's kickoff), for a game not yet started or
 * over: a timer set to it resumes polling exactly then, between the afternoon games and the night one, say. Null if
 * none is coming.
 */
export const nextWindow = (games: ScheduleGame[], casts: Record<string, Broadcast>, now: number) => {
  let next: number | null = null
  for (const g of games) {
    const c = casts[keyOf(g)]
    if (c?.start == null || c.state === 'post' || g.status === 'complete') continue
    const open = c.start - 15 * MIN
    if (open > now && (next == null || open < next)) next = open
  }
  return next
}

/** When the week settles by its games' recorded ends (weekSettled); null while one has none. */
export const settlesAt = (games: ScheduleGame[], ends: Record<string, number>) => {
  const at = games.map((g) => ends[keyOf(g)])
  return at.length && at.every((e) => e != null) ? Math.max(...at) + 2 * HOUR : null
}

/**
 * Whether the week's results can be kept as final: Sleeper's schedule says every game is complete, or two hours have
 * passed since the last game's recorded end (`ends`, kept as each game is first seen over), so Sleeper's stats have
 * caught up before the week is cached for a day. The store keeps it once true.
 */
export const weekSettled = (games: ScheduleGame[], ends: Record<string, number>, now: number) => {
  if (!games.length) return false
  if (games.every((g) => g.status === 'complete')) return true
  const at = settlesAt(games, ends)
  return at != null && now >= at
}

/**
 * Whether a game ESPN calls over has its points from before it ended: then the live reader reads once more, until a
 * copy newer than the end lands. It gives up two hours after this page first saw the game over, so a source that never
 * answers cannot poll on.
 */
export const pendingSettle = (casts: Record<string, Broadcast>, pointsAt: number, now: number) =>
  Object.values(casts).some((c) => c.state === 'post' && c.ended != null && pointsAt < c.ended && now - (c.seen ?? c.ended) < 2 * HOUR)

/**
 * The fresher of two copies of a week's matchups: the one loaded with the page, or one read since. Only the newer
 * read's points and lineups count, so a game can never settle on what was posted before it started.
 */
export const freshMatchups = (base: SleeperMatchup[], live: { matchups: SleeperMatchup[]; at: number } | null, baseAt: number) =>
  live && live.at > baseAt && live.matchups.length ? { matchups: live.matchups, at: live.at } : { matchups: base, at: baseAt }

/** The week's schedule rows, with the statuses of a fresher read laid over the page's copy. */
export const freshGames = (base: ScheduleGame[], live: ScheduleGame[] | null) => {
  if (!live?.length) return base
  const byKey = new Map(live.map((g) => [`${g.week}:${keyOf(g)}`, g]))
  return base.map((g) => {
    const l = byKey.get(`${g.week}:${keyOf(g)}`)
    return l ? { ...g, status: l.status ?? g.status, date: l.date ?? g.date } : g
  })
}
