import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getLeague,
  getLeagueUsers,
  getMatchups,
  getPlayers,
  getRosters,
  getConsensusCsv,
  getBracket,
  getDraftBoard,
  getLines,
  getScoredProjections,
  getSchedule,
  getSeasonGamesPlayed,
  getState,
  getTransactions,
  getTrendingAdds,
  getUser,
  getUserLeagues,
  getWeekStatLines,
  getWeekStats,
  listUses,
  usesHold,
  type CacheScope,
  type Uses,
} from './sleeper'
import { pageVersion, savedLeague } from './savedLeague'
import {
  buildEspnIndex,
  convertEspnLeague,
  EspnError,
  espnLeagueSettings,
  espnUnnamedPlayers,
  espnUserId,
  findEspnLeague,
  getEspnLeague,
  getEspnPlayerNames,
  getEspnWeek,
  nflSeasons,
  type EspnWeek,
} from './espn'
import { scoreStatLine, statLinePlayed } from './scoring'
import type { ScheduleGame } from '@/engine/context'
import type {
  DraftBoard,
  PlayerMap,
  SleeperLeague,
  SleeperBracketGame,
  SleeperMatchup,
  SleeperRoster,
  SleeperState,
  SleeperTransaction,
  SleeperUser,
  TrendingEntry,
  WeekStats,
} from './types'
import {
  adjustHorizon,
  availabilityRates,
  buildSchedule,
  usageFromStats,
  weekClock,
  type Availability,
  type PlayerContext,
  type Schedule,
  type SeasonGames,
  type Usage,
  type WeekClock,
} from '@/engine/context'
import { correctHorizon } from '@/engine/correct'
import { matchConsensus, reduceConsensusCsv, type Consensus } from '@/engine/consensus'
import { blendWeek, marketWeek, reduceLines, type LineRow, type MarketWeek } from './lines'
import type { Horizon } from '@/engine/trades'
import { playoffRoundWeeks } from '@/engine/forecast'
import type { WeekPoints } from '@/engine/war'
import { listAnd } from '@/shared/lib/format'
import { idle } from '@/shared/lib/idle'
import { mergeLeague, patchLeague, pointsOnly, same } from './leagueMerge'
import { keepLeague, openLeague, readyLeague } from '@/engine/engineClient'
import { withBracketPairs } from '@/engine/playoffMode'
import { hasScores } from '@/engine/power'

type PointsSource = 'stats' | 'matchups' | 'proxy-stats' | 'proxy-matchups' | 'none'

/** Where the forward-looking horizon came from, which changes how much to trust it. */
type HorizonSource = 'projections' | 'results' | 'none'

/**
 * How far ahead a trade is priced. Each week is one ~650KB projection request
 * the first time, then ~20KB from cache.
 *   next6    the next six regular-season weeks
 *   regular  everything left before the fantasy playoffs
 *   playoffs everything left, fantasy playoffs included
 */
export type HorizonMode = 'next6' | 'regular' | 'playoffs'
export const DEFAULT_HORIZON_MODE: HorizonMode = 'playoffs'
/** Playoff weeks count this many times a regular-season week by default. */
export const DEFAULT_PLAYOFF_WEIGHT = 1

/** Games each NFL team plays in a regular season since 2021. */
const TEAM_GAMES = 17

/** Where a league lives. Everything but the league itself comes from Sleeper either way. */
export type Provider = 'sleeper' | 'espn'

/** The platform's name, for copy that points a manager back to it ("Read it in ESPN"). */
export const providerName = (p: Provider | undefined) => (p === 'espn' ? 'ESPN' : 'Sleeper')

export type LeagueData = {
  provider: Provider
  /** Whether a trade can include FAAB: Sleeper's can, ESPN's cannot. Every trade-FAAB control and suggestion reads this. */
  tradeFaab: boolean
  state: SleeperState
  me: SleeperUser
  leagues: SleeperLeague[]
  league: SleeperLeague
  users: SleeperUser[]
  rosters: SleeperRoster[]
  players: PlayerMap
  matchupsByWeek: Record<number, SleeperMatchup[]>
  /** Completed regular-season weeks (standings, power). */
  regularWeeks: number[]
  /** Regular-season weeks still to be played (strength of schedule). */
  futureWeeks: number[]
  /** Weeks feeding the player model, in the season named by `valueSeason`. */
  valueWeeks: number[]
  valueSeason: string
  weekPoints: WeekPoints
  pointsSource: PointsSource
  /** Projected points for the upcoming week in league scoring, when available: that week of `projectionsByWeek`. */
  projections: Record<string, number> | null
  projectionWeek: number | null
  /**
   * What each player is projected for if he plays, in league scoring, for each week ahead: Sleeper's number corrected
   * (src/engine/correct). What "projected" means anywhere a week's number is shown. The horizon below is the model's
   * expectation built on it (market, injury odds, roles).
   */
  projectionsByWeek: Record<number, Record<string, number>>
  /** The same weeks as Sleeper has them, for showing its number beside ours. */
  sleeperByWeek: Record<number, Record<string, number>>
  /**
   * Per-week league-scored points for the weeks a trade made today would cover.
   * Built from live weekly projections when the season is running, so byes and
   * players ruled out already read as zero. Falls back to results already in
   * the books when there is nothing left to project.
   */
  horizon: Horizon
  horizonSource: HorizonSource
  /** The same weeks before injury and role adjustments: the projection, with the coming week blended with prop lines when there are any. */
  rawHorizon: Horizon
  /** Per-player adjustments and the reasons for them: availability, role changes, schedule. */
  context: Record<string, PlayerContext>
  availability: Record<string, Availability>
  usage: Record<string, Usage>
  schedule: Schedule | null
  /** What the time of day says about the coming week's games. A model input: when it moves, the models are built again. */
  clock?: WeekClock
  horizonMode: HorizonMode
  playoffWeight: number
  /** Fantasy playoff weeks for this league. */
  playoffWeeks: number[]
  /** The same weeks by playoff round (fantasyPlayoffRounds); a round past the NFL's last week is empty. */
  playoffRounds: number[][]
  /** Sleeper's playoff brackets as it has them (src/engine/bracket reads them); null for ESPN or when they could not be read. */
  brackets: { winners: SleeperBracketGame[]; losers: SleeperBracketGame[] } | null
  trending: TrendingEntry[]
  /** This season's transactions, every type. */
  transactions: SleeperTransaction[]
  /**
   * Last season of the same league, when Sleeper links one: results seed the
   * rating model's prior; trades lengthen the
   * behaviour record. Roster ids are remapped onto this season's by owner.
   */
  history: LeagueHistory | null
  /** Sleeper's own projection for each completed week. */
  pastProjections: Record<number, Record<string, number>>
  /** FantasyPros consensus, when the mirror could be read. */
  consensus: Consensus | null
  /** The league's draft order, when it has had a draft: where managers anchor what a player is worth. */
  draft?: DraftBoard | null
  /** Prop lines for the coming week, read as expected stats and points, when the board has them. */
  market: MarketWeek | null
  warnings: string[]
  /** The first week not yet settled (past every week once the season is over). Weeks from it on are still to be played. */
  currentWeek?: number
  /**
   * Which load this is: new for each load, kept by a patch (src/data/leagueMerge) and by your nudges (src/engine/adjust). What a
   * forced read of the live week keys on, so a reload asks again and a nudge does not.
   */
  loadId?: number
}

export type LeagueHistory = {
  season: string
  matchupsByWeek: Record<number, SleeperMatchup[]>
  /** Completed regular-season weeks. */
  weeks: number[]
  transactions: SleeperTransaction[]
  /** Last season's roster id -> this season's roster id with the same owner. */
  rosterMap: Record<number, number>
}

type CommonOptions = {
  season?: string | null
  horizon?: HorizonMode
  playoffWeight?: number
}

/** Saved settings from before ESPN support carry no provider: those are Sleeper. */
export type LoadOptions = CommonOptions &
  (
    | { provider?: 'sleeper'; username: string; leagueId?: string | null }
    | { provider: 'espn'; /** ESPN's league id, the number after leagueId= in its address bar. */ leagueId: string; teamId?: number | null }
  )

/** What the ESPN branch hands the shared pipeline besides the league itself. */
type EspnExtras = { transactions: SleeperTransaction[]; draft: DraftBoard | null; history: LeagueHistory | null }

const MAX_WEEK = 18

/** Last season as the models read it: its regular-season weeks with scores. */
const lastSeason = (league: SleeperLeague, matchups: Record<number, SleeperMatchup[] | null>, transactions: SleeperTransaction[], rosterMap: Record<number, number>): LeagueHistory => {
  const start = league.settings?.playoff_week_start ?? 15
  const weeks = Object.keys(matchups).map(Number).filter((w) => w < start && hasScores(matchups[w]))
  return { season: league.season, weeks, matchupsByWeek: Object.fromEntries(weeks.map((w) => [w, matchups[w]!])), transactions, rosterMap }
}

/** League-scored points for every player who played that week, from a raw stat dump. */
const pointsFromStats = (
  stats: WeekStats,
  players: PlayerMap,
  scoring: Record<string, number>,
): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const id of Object.keys(stats)) {
    if (!players[id]) continue
    const line = stats[id]
    if (!statLinePlayed(line)) continue
    out[id] = scoreStatLine(line, scoring)
  }
  return out
}

/** Points for rostered players straight from the league's matchup payloads. */
const pointsFromMatchups = (ms: SleeperMatchup[]): Record<string, number> => {
  const out: Record<string, number> = {}
  for (const m of ms) {
    const pp = m.players_points ?? {}
    for (const id of Object.keys(pp)) out[id] = pp[id]
  }
  return out
}

/**
 * The league's playoff rounds, each the weeks it is played over: one week unless the settings say the championship
 * (round type 1) or every round (type 2) runs two (src/engine/forecast playoffRoundWeeks, the one rule).
 */
export const fantasyPlayoffRounds = (league: SleeperLeague): number[][] => {
  const start = league.settings?.playoff_week_start
  const teams = Number(league.settings?.playoff_teams ?? 0)
  if (!start || teams < 2) return []
  return playoffRoundWeeks(start, teams, Number(league.settings?.playoff_round_type ?? 0), MAX_WEEK)
}

/** Games played this season, against the games each team has actually played. */
const currentSeasonGames = (weeks: { week: number; stats: WeekStats }[], schedule: Schedule | null) => {
  if (!weeks.length || !schedule) return null
  const gp: Record<string, number> = {}
  for (const { stats } of weeks) for (const id of Object.keys(stats)) if (stats[id]?.gp) gp[id] = (gp[id] ?? 0) + 1
  const teamGames: Record<string, number> = {}
  for (const team of Object.keys(schedule.opp)) teamGames[team] = weeks.filter(({ week }) => schedule.opp[team][week]).length
  return { gp, teamGames }
}

/** The first week not yet settled: a finished season is past every week, a preseason one starts at its first. */
const currentWeekOf = (league: SleeperLeague, state: SleeperState) => {
  const startWeek = league.settings?.start_week ?? 1
  const isCurrentSeason = league.season === state.season
  if (!isCurrentSeason || state.season_type === 'post' || league.status === 'complete') return MAX_WEEK + 1
  if (state.season_type === 'regular') {
    // `state.week` rolls over before the last games of the old week are final,
    // so a week can be "past" while its Monday night score is still moving.
    // `last_scored_leg` is the league's own answer to what is settled; take
    // whichever is earlier so a half-scored week never enters the model.
    const lastScored = league.settings?.last_scored_leg
    return typeof lastScored === 'number' && lastScored >= 0 ? Math.min(state.week, lastScored + 1) : state.week
  }
  return startWeek
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i)

/**
 * An ESPN league in the shapes the rest of the loader reads. The league, its
 * rosters and lineups come from ESPN; players are Sleeper's, matched by id.
 */
const loadEspn = async (
  opts: Extract<LoadOptions, { provider: 'espn' }>,
  state: SleeperState,
  warnings: string[],
  onProgress: (msg: string) => void,
  scope: CacheScope | null,
) => {
  const id = opts.leagueId.trim()
  onProgress(`Loading ESPN league ${id}`)
  const seasons = await nflSeasons(state)
  // Together, so a failure in either is handled (and the first one reported).
  const [found, players] = await Promise.all([findEspnLeague(id, opts.season, seasons, scope), getPlayers(scope)])
  const { league: raw, season } = found
  if (found.fallback) warnings.push(`ESPN league ${id} has not started its ${state.league_season ?? state.season} season yet; showing ${season}.`)
  if (!raw.teams.length) throw new Error(`ESPN league ${id} has no teams yet.`)

  // The league payload has every week's team scores; lineups and player points come a week at a time,
  // alongside last season's league (team scores only, for the rating model's prior).
  const settings = espnLeagueSettings(raw)
  const currentWeek = currentWeekOf(settings.league, state)
  const lineupWeeks = range(settings.league.settings?.start_week ?? 1, Math.min(currentWeek, MAX_WEEK))
  const prevSeason = Number(raw.season) - 1
  onProgress('Loading ESPN lineups and last season')
  const [weekResults, prev] = await Promise.all([
    Promise.all(lineupWeeks.map((w) => one(getEspnWeek(id, season, w, w < currentWeek, scope)))),
    raw.previousSeasons.includes(prevSeason) ? one(getEspnLeague(id, String(prevSeason), scope)) : null,
  ])
  const weeks = weekResults.filter((w): w is EspnWeek => !!w)
  if (weeks.length < lineupWeeks.length) warnings.push(`ESPN lineups missing for ${lineupWeeks.length - weeks.length} week(s); those weeks have team scores only.`)
  // Moves and draft picks name players by id alone; a player no lineup carried needs ESPN's name for him.
  const unnamed = espnUnnamedPlayers(raw, weeks)
  const names = unnamed.length ? await one(getEspnPlayerNames(season, scope)) : null
  const ix = buildEspnIndex(players)
  const conv = convertEspnLeague(raw, weeks, ix, names ?? {})
  warnings.push(...conv.warnings)

  const team = raw.teams.find((t) => t.id === opts.teamId) ?? raw.teams[0]
  if (opts.teamId != null && team.id !== opts.teamId) warnings.push(`Team ${opts.teamId} is not in this ESPN league any more; showing ${team.name}.`)
  const me = conv.users.find((u) => u.user_id === espnUserId(team.id))!

  // Last season, for the rating model's prior: team scores only.
  let history: LeagueHistory | null = null
  if (prev) {
    const pc = convertEspnLeague(prev, [], ix)
    const byOwner = new Map(raw.teams.filter((t) => t.ownerId).map((t) => [t.ownerId!, t.id]))
    const now = new Set(raw.teams.map((t) => t.id))
    const rosterMap: Record<number, number> = {}
    for (const t of prev.teams) {
      const to = (t.ownerId ? byOwner.get(t.ownerId) : undefined) ?? (now.has(t.id) ? t.id : undefined)
      if (to != null) rosterMap[t.id] = to
    }
    history = lastSeason(pc.league, pc.matchupsByWeek, [], rosterMap)
  }
  if (currentWeek > (conv.league.settings?.start_week ?? 1) && !conv.transactions.length)
    warnings.push('No ESPN transactions could be read; trade and waiver history starts empty.')

  const extras: EspnExtras = { transactions: conv.transactions, draft: conv.draft, history }
  return { me, league: conv.league, users: conv.users, rosters: conv.rosters, players, matchupsByWeek: conv.matchupsByWeek, currentWeek, extras }
}

/** "week 3", "weeks 3, 7 and 9". */
const weeksText = (ws: number[]) => `week${ws.length > 1 ? 's' : ''} ${listAnd([...ws].sort((a, b) => a - b).map(String))}`

/** A request whose failure costs only what it feeds: null instead of a throw. */
const one = <T>(p: Promise<T>): Promise<T | null> => p.then((v) => v, () => null)

/** Marks a promise someone may never await (a guess that turned out wrong) as handled; awaiting it still throws. */
const quiet = <T>(p: Promise<T>): Promise<T> => {
  p.catch(() => {})
  return p
}

/** The weeks a league's load reads, from the league and the NFL calendar alone. */
const planWeeks = (league: SleeperLeague, state: SleeperState, currentWeek: number, mode: HorizonMode) => {
  const startWeek = league.settings?.start_week ?? 1
  const playoffStart = league.settings?.playoff_week_start ?? 15
  const isCurrentSeason = league.season === state.season
  const weekList = range(startWeek, MAX_WEEK)
  const playoffRounds = fantasyPlayoffRounds(league)
  const playoffWeeks = playoffRounds.flat()
  const lastWeek = mode === 'playoffs' ? Math.max(playoffStart - 1, ...playoffWeeks) : playoffStart - 1
  const upcoming = state.season_type === 'pre' ? startWeek : Math.max(state.week, currentWeek)
  const live = isCurrentSeason && (state.season_type === 'regular' || state.season_type === 'pre')
  let horizonWeeks = live ? weekList.filter((w) => w >= upcoming && w <= lastWeek) : []
  if (mode === 'next6') horizonWeeks = horizonWeeks.filter((w) => w < playoffStart).slice(0, 6)
  // Once the regular season is over every mode plans the same weeks: the playoff weeks left, this one first.
  if (live && upcoming >= playoffStart) horizonWeeks = weekList.filter((w) => w >= upcoming && playoffWeeks.includes(w))
  return { playoffStart, isCurrentSeason, live, weekList, playoffRounds, playoffWeeks, upcoming, horizonWeeks }
}

/**
 * Every request a league's load makes that the league and the calendar already decide, started at once. Stats and old
 * projections are asked for every week before the current one (the played weeks are only known from the matchups).
 */
const startRequests = (league: SleeperLeague, state: SleeperState, currentWeek: number, mode: HorizonMode, espn: boolean, s: CacheScope | null) => {
  const plan = planWeeks(league, state, currentWeek, mode)
  const { weekList, horizonWeeks, playoffStart, isCurrentSeason } = plan
  const id = league.league_id
  const season = league.season
  const scoring = league.scoring_settings
  const before = weekList.filter((w) => w < currentWeek)
  const byWeek = <T>(weeks: number[], f: (w: number) => Promise<T>, failed?: number[]) =>
    new Map(
      weeks.map((w) => {
        const p = f(w)
        if (failed) p.catch(() => failed.push(w))
        return [w, one(p)]
      }),
    )
  /** The weeks whose games or moves could not be read. */
  const failed = { matchups: [] as number[], moves: [] as number[] }
  const prevId = !espn && league.previous_league_id && league.previous_league_id !== '0' ? league.previous_league_id : null
  const done = league.status === 'complete' || !isCurrentSeason
  return {
    plan,
    failed,
    matchups: espn ? null : byWeek(weekList, (w) => getMatchups(id, w, w < currentWeek, s), failed.matchups),
    stats: byWeek(before, (w) => getWeekStats(season, w, s)),
    projections: byWeek(horizonWeeks, (w) => getScoredProjections(id, season, w, scoring, w - plan.upcoming <= 1, s)),
    // What adjusts the horizon (and the coming week's props), when there is one.
    schedule: horizonWeeks.length ? one(getSchedule(season, s)) : null,
    gp: horizonWeeks.length ? [one(getSeasonGamesPlayed(String(Number(season) - 1), s)), one(getSeasonGamesPlayed(String(Number(season) - 2), s))] : null,
    lines: horizonWeeks.length ? one(getLines(reduceLines, s)) : null,
    /** The first horizon week's stat lines. */
    statLines: horizonWeeks.length ? one(getWeekStatLines(season, horizonWeeks[0], s)) : null,
    trending: plan.live ? one(getTrendingAdds(24, 50, s)) : null,
    transactions: espn ? null : byWeek(weekList.filter((w) => w <= Math.min(currentWeek, MAX_WEEK)), (w) => getTransactions(id, w, w < currentWeek, s), failed.moves),
    // Played weeks' projections are frozen: kept for days under their own key (src/data/sleeper getScoredProjections).
    pastProjections: byWeek(before.filter((w) => w < playoffStart), (w) => getScoredProjections(id, season, w, scoring, false, s, true)),
    consensus: isCurrentSeason ? one(getConsensusCsv(reduceConsensusCsv, s)) : null,
    // Dynasty leagues' latest draft is a rookie draft: its order says nothing about the rest of the pool.
    // Its picks are asked for alongside the list of drafts once the league is past its draft (before then there are
    // none to read early).
    draft: espn || league.settings?.type === 2 ? null : one(getDraftBoard(id, s, league.status === 'pre_draft' || league.status === 'drafting' ? null : league.draft_id)),
    brackets: espn ? null : Promise.all([one(getBracket(id, 'winners', done, s)), one(getBracket(id, 'losers', done, s))]),
    history: prevId ? startHistory(prevId, s) : null,
  }
}

type Requests = ReturnType<typeof startRequests>

/** A season's regular-season weeks when its league says nothing else: week 1 to the playoffs' usual start, 15. */
const USUAL_WEEKS = range(1, 14)

/**
 * Last season's league, rosters, regular-season matchups and moves, all at once: the moves need nothing from the league,
 * and its matchups go out for the usual weeks (USUAL_WEEKS) alongside it, the rest once the league says which weeks
 * it played (a guess that was too long costs the extra weeks' requests).
 */
const startHistory = (prevId: string, s: CacheScope | null) => {
  const head = Promise.all([one(getLeague(prevId, s)), one(getRosters(prevId, s))])
  const guessed = new Map(USUAL_WEEKS.map((w) => [w, one(getMatchups(prevId, w, true, s))]))
  const tx = Promise.all(Array.from({ length: MAX_WEEK }, (_, i) => one(getTransactions(prevId, i + 1, true, s))))
  const rest = head.then(([pl]) => {
    if (!pl) return null
    const prevStart = pl.settings?.start_week ?? 1
    const prevPlayoff = pl.settings?.playoff_week_start ?? 15
    const weeks = Array.from({ length: prevPlayoff - prevStart }, (_, i) => prevStart + i)
    return Promise.all([Promise.all(weeks.map((w) => guessed.get(w) ?? one(getMatchups(prevId, w, true, s)))).then((ms) => ({ weeks, ms })), tx])
  })
  return { head, rest }
}

/** Everything a set of requests is waiting on, settled (for a refresh, which only wants them in the cache). */
const allOf = (r: Requests) =>
  Promise.all(
    Object.values(r).flatMap((v): unknown[] =>
      v instanceof Promise ? [v] : v instanceof Map ? [...v.values()] : Array.isArray(v) ? v : v && 'rest' in v ? [v.rest] : [],
    ),
  )

/** A league's own three requests: the league, its rosters, its managers. */
const leagueCore = (id: string, s: CacheScope | null = null) => ({
  league: quiet(getLeague(id, s)),
  rosters: quiet(getRosters(id, s)),
  users: quiet(getLeagueUsers(id, s)),
})

/** Loads a league, every request in the cache `scope` (src/data/sleeper CacheScope) when one is given. */
export const loadLeagueData = async (
  opts: LoadOptions,
  onProgress: (msg: string) => void = () => {},
  scope: CacheScope | null = null,
): Promise<LeagueData> => {
  const warnings: string[] = []
  const mode: HorizonMode = opts.horizon ?? DEFAULT_HORIZON_MODE
  let state: SleeperState
  let me: SleeperUser
  let leagues: SleeperLeague[]
  let league: SleeperLeague
  let rosters: SleeperRoster[]
  let users: SleeperUser[]
  let players: PlayerMap
  let matchupsByWeek: Record<number, SleeperMatchup[]> = {}
  let currentWeek: number
  let espn: EspnExtras | null = null
  let req: Requests

  if (opts.provider === 'espn') {
    // Sleeper's NFL calendar still says what week it is.
    onProgress('Reading the NFL calendar')
    state = await getState(scope)
    const src = await loadEspn(opts, state, warnings, onProgress, scope)
    ;({ me, league, users, rosters, players, matchupsByWeek, currentWeek } = src)
    leagues = [league]
    espn = src.extras
    req = startRequests(league, state, currentWeek, mode, true, scope)
  } else {
    onProgress('Looking up user and NFL state')
    // The league picked last time is asked for alongside the user, and its requests start as soon as it and the
    // calendar are in: the list of leagues only confirms it is still one of the user's.
    const guess = opts.leagueId ?? null
    const early = { state: quiet(getState(scope)), user: quiet(getUser(opts.username.trim(), scope)), players: quiet(getPlayers(scope)), core: guess ? leagueCore(guess, scope) : null }
    // Only once the guess looks right (this user is in it, and it is the season asked for), so a stale pick after a
    // user or season change sends nothing for the wrong league.
    const guessed = early.core
      ? quiet(
          Promise.all([early.state, early.core.league, early.core.users, early.user]).then(([st, lg, us, u]) =>
            u && lg.season === (opts.season ?? st.league_season ?? st.season) && us.some((x) => x.user_id === u.user_id) ? startRequests(lg, st, currentWeekOf(lg, st), mode, false, scope) : null,
          ),
        )
      : null
    const [st, user] = await Promise.all([early.state, early.user])
    state = st
    if (!user?.user_id) throw new Error(`Sleeper user "${opts.username}" not found`)
    me = user

    const currentSeason = state.league_season ?? state.season
    const season = opts.season ?? currentSeason
    onProgress(`Loading ${season} leagues`)
    leagues = await getUserLeagues(me.user_id, season, scope)
    if ((!leagues || leagues.length === 0) && !opts.season && state.previous_season) {
      leagues = await getUserLeagues(me.user_id, state.previous_season, scope)
      if (leagues?.length) warnings.push(`No ${season} leagues yet; showing ${state.previous_season}.`)
    }
    if (!leagues?.length) throw new Error(`No NFL leagues found for ${me.display_name ?? opts.username} in ${season}`)

    const chosen = leagues.find((l) => l.league_id === opts.leagueId) ?? leagues[0]
    const started = guessed && chosen.league_id === guess ? await guessed : null
    const hit = !!started
    const core = hit ? early.core! : leagueCore(chosen.league_id, scope)

    onProgress(`Loading ${chosen.name}`)
    ;[league, rosters, users, players] = await Promise.all([core.league, core.rosters, core.users, early.players])
    currentWeek = currentWeekOf(league, state)
    req = started ?? startRequests(league, state, currentWeek, mode, false, scope)

    onProgress('Loading matchups')
    const weeks = req.plan.weekList
    const matchupResults = await Promise.all(weeks.map((w) => req.matchups!.get(w)!))
    weeks.forEach((w, i) => {
      if (matchupResults[i]) matchupsByWeek[w] = matchupResults[i]!
    })
  }

  const { playoffStart, isCurrentSeason, weekList, playoffRounds, playoffWeeks, horizonWeeks } = req.plan
  const noGames = req.failed.matchups.filter((w) => w < playoffStart || playoffWeeks.includes(w))
  if (noGames.length) warnings.push(`Matchups missing for ${weeksText(noGames)}; those games are left out.`)

  const playedWeeks = weekList.filter((w) => w < currentWeek && hasScores(matchupsByWeek[w]))
  const regularWeeks = playedWeeks.filter((w) => w < playoffStart)
  const futureWeeks = weekList.filter((w) => w >= currentWeek && w < playoffStart)

  // ---- Player points for the value model ----
  let weekPoints: WeekPoints = {}
  let valueWeeks: number[] = []
  let valueSeason = league.season
  let pointsSource: PointsSource = 'none'

  const currentStats: { week: number; stats: WeekStats }[] = []
  if (playedWeeks.length) {
    onProgress('Loading player stats')
    const statResults = await Promise.all(playedWeeks.map((w) => req.stats.get(w)!))
    playedWeeks.forEach((w, i) => {
      if (statResults[i]) currentStats.push({ week: w, stats: statResults[i]! })
    })
    let statWeeks = 0
    playedWeeks.forEach((w, i) => {
      const fromMatchups = pointsFromMatchups(matchupsByWeek[w] ?? [])
      const stats = statResults[i]
      if (stats && Object.keys(stats).length) {
        statWeeks++
        weekPoints[w] = { ...pointsFromStats(stats, players, league.scoring_settings), ...fromMatchups }
      } else {
        weekPoints[w] = fromMatchups
      }
    })
    valueWeeks = playedWeeks
    pointsSource = statWeeks ? 'stats' : 'matchups'
    if (!statWeeks) warnings.push('Sleeper stats feed unavailable; replacement level is estimated from rostered players only.')
    else if (statWeeks < playedWeeks.length) warnings.push(`Stats feed missing for ${playedWeeks.length - statWeeks} week(s); those weeks use rostered players only.`)
  } else {
    // Preseason: nothing scored yet. Use last season as a proxy for player value.
    const prevSeason = String(Number(league.season) - 1)
    onProgress(`No games played yet; loading ${prevSeason} as a proxy`)
    const proxyWeeks = Array.from({ length: 17 }, (_, i) => i + 1)
    const statResults = await Promise.all(proxyWeeks.map((w) => one(getWeekStats(prevSeason, w, scope))))
    const good = proxyWeeks.filter((_, i) => statResults[i] && Object.keys(statResults[i]!).length)
    if (good.length) {
      good.forEach((w) => {
        weekPoints[w] = pointsFromStats(statResults[w - 1]!, players, league.scoring_settings)
      })
      valueWeeks = good
      valueSeason = prevSeason
      pointsSource = 'proxy-stats'
    } else if (league.previous_league_id) {
      const prevMatchups = await Promise.all(proxyWeeks.map((w) => one(getMatchups(league.previous_league_id!, w, true, scope))))
      proxyWeeks.forEach((w, i) => {
        if (hasScores(prevMatchups[i])) weekPoints[w] = pointsFromMatchups(prevMatchups[i]!)
      })
      valueWeeks = Object.keys(weekPoints).map(Number)
      valueSeason = prevSeason
      pointsSource = valueWeeks.length ? 'proxy-matchups' : 'none'
      if (valueWeeks.length) warnings.push('Stats feed unavailable; player values use last year\'s league matchups (rostered players only).')
    }
    if (pointsSource === 'none') warnings.push('No scoring data available yet. Player values will appear after week 1.')
    else warnings.push(`Season not started: player values are based on ${prevSeason} results with this league's scoring.`)
  }

  // ---- Forward-looking horizon ----
  // Everything above looks backwards. A trade is a bet on the weeks still to
  // come, so it gets its own basis: one league-scored projection per player per
  // remaining week, then adjusted for what the projection leaves out.
  let projections: Record<string, number> | null = null
  let projectionWeek: number | null = null
  let rawHorizon: Horizon = []
  let horizon: Horizon = []
  const projectionsByWeek: Record<number, Record<string, number>> = {}
  const sleeperByWeek: Record<number, Record<string, number>> = {}
  let horizonSource: HorizonSource = 'none'
  let trending: TrendingEntry[] = []
  let context: Record<string, PlayerContext> = {}
  let availability: Record<string, Availability> = {}
  let usage: Record<string, Usage> = {}
  let schedule: Schedule | null = null
  let clock: WeekClock | undefined
  let market: MarketWeek | null = null
  let consensus: Consensus | null = null

  const playoffWeight = Math.max(0, opts.playoffWeight ?? DEFAULT_PLAYOFF_WEIGHT)

  if (horizonWeeks.length) {
    onProgress(`Projecting weeks ${horizonWeeks[0]}–${horizonWeeks[horizonWeeks.length - 1]}`)
    const projResults = await Promise.all(horizonWeeks.map((w) => req.projections.get(w)!))
    horizonWeeks.forEach((w, i) => {
      const raw = projResults[i]
      if (!raw || !Object.keys(raw).length) return
      const pts: Record<string, number> = {}
      for (const id of Object.keys(raw)) if (players[id]) pts[id] = raw[id]
      if (!Object.keys(pts).length) return
      rawHorizon.push({ week: w, pts, weight: playoffWeeks.includes(w) ? playoffWeight : 1 })
      sleeperByWeek[w] = pts
    })
    if (rawHorizon.length) {
      horizonSource = 'projections'
      projectionWeek = rawHorizon[0].week
      if (rawHorizon.length < horizonWeeks.length) {
        warnings.push(`Projections missing for ${horizonWeeks.length - rawHorizon.length} of ${horizonWeeks.length} weeks ahead.`)
      }
    }
  }

  if (rawHorizon.length) {
    // What the projections leave out: injury risk, designations they disagree
    // with, and where an absent player's work goes. None of it is essential,
    // so a failed request costs the adjustment, not the page.
    onProgress('Reading injury history and depth charts')
    const season = Number(league.season)
    const lineWeek = rawHorizon[0].week
    const [sched, gpPrev, gpPrev2, lineRows, statLines, ranks] = await Promise.all([
      req.schedule,
      req.gp![0],
      req.gp![1],
      req.lines,
      req.statLines && lineWeek === horizonWeeks[0] ? req.statLines : one(getWeekStatLines(league.season, lineWeek, scope)),
      req.consensus,
    ])
    schedule = Array.isArray(sched) && sched.length ? buildSchedule(sched as ScheduleGame[]) : null
    clock = weekClock(schedule, lineWeek)
    if (ranks?.length) consensus = matchConsensus(ranks, players)
    const sleeper = rawHorizon
    rawHorizon = correctHorizon({ horizon: sleeper, players, schedule, statLines, consensus })
    for (const h of rawHorizon) projectionsByWeek[h.week] = h.pts
    projections = rawHorizon[0].pts

    // Betting-market props for the coming week. They come as medians and
    // prices; marketWeek turns them into expected stats scored with this
    // league's settings, and the week's projection becomes an even blend of
    // that and ours. Optional like everything else here.
    const gameWeek: Record<string, number> = {}
    if (Array.isArray(sched)) for (const g of sched as (ScheduleGame & { game_id?: string })[]) if (g.game_id) gameWeek[String(g.game_id)] = g.week
    const rows = Array.isArray(lineRows) ? (lineRows as LineRow[]) : []
    // Only lines whose game the schedule places in the coming week; without a schedule there is no way to tell, so none.
    if (statLines && rows.some((r) => gameWeek[r.game] === lineWeek)) {
      market = marketWeek({ rows, gameWeek, week: lineWeek, projections: statLines, scoring: league.scoring_settings, players })
      if (!market.players) market = null
    }
    const seasons: SeasonGames[] = []
    if (gpPrev && typeof gpPrev === 'object') seasons.push({ season: season - 1, gp: gpPrev as Record<string, number>, teamGames: TEAM_GAMES })
    if (gpPrev2 && typeof gpPrev2 === 'object') seasons.push({ season: season - 2, gp: gpPrev2 as Record<string, number>, teamGames: TEAM_GAMES })
    const current = currentSeasonGames(currentStats, schedule)
    availability = availabilityRates(players, seasons, season, current ?? undefined)
    usage = usageFromStats(currentStats, players)
    // From here on the base projection is the blended one, so every later
    // comparison (injury drag, raw vs adjusted) isolates the injury and role
    // adjustments rather than picking up the lines.
    if (market) rawHorizon = rawHorizon.map((h) => (h.week === market!.week ? { ...h, pts: blendWeek(h.pts, market!) } : h))
    const priced = rawHorizon
    const adjustedResult = adjustHorizon({
      horizon: priced,
      sleeper,
      players,
      availability,
      schedule,
      clock,
      usage,
      playoffStart: playoffWeeks.length ? playoffWeeks[0] : undefined,
    })
    horizon = adjustedResult.horizon
    context = adjustedResult.context
    if (!seasons.length) warnings.push('Injury history unavailable; every player is given the league avg chance of playing.')
    if (!schedule) warnings.push('NFL schedule unavailable; byes and opponents are not shown.')
  }

  if (!horizon.length && valueWeeks.length) {
    // No projections to be had — a finished season, or the feed is down. Price
    // trades off what already happened and say so, because it is a weaker basis.
    horizon = valueWeeks.map((w) => ({ week: w, pts: weekPoints[w] ?? {} }))
    rawHorizon = horizon
    horizonSource = 'results'
    // Once the season's last week is played there are no weeks ahead to project: nothing is missing.
    const over = req.plan.live && req.plan.upcoming > Math.max(playoffStart - 1, ...playoffWeeks)
    if (!over) warnings.push(`Projections unavailable; trade values use ${valueSeason} results instead of the weeks ahead.`)
  }

  if (req.trending) {
    const trend = await req.trending
    if (Array.isArray(trend)) trending = trend
  }

  // ---- League history and outside opinion ----
  // All optional: each one sharpens a model, none of them is needed to draw the page.
  onProgress('Reading league history')
  const [txResults, projResults, consensusRows, draftResult, bracketResults] = await Promise.all([
    // An ESPN league's moves and draft came with its weekly payloads.
    espn ? Promise.resolve([espn.transactions]) : Promise.all([...req.transactions!.values()]),
    Promise.all(regularWeeks.map((w) => req.pastProjections.get(w)!)),
    req.consensus ?? Promise.resolve(null),
    espn ? Promise.resolve(league.settings?.type === 2 ? null : espn.draft) : (req.draft ?? Promise.resolve(null)),
    req.brackets ?? Promise.resolve([null, null]),
  ])
  const brackets = Array.isArray(bracketResults[0]) ? { winners: bracketResults[0], losers: Array.isArray(bracketResults[1]) ? bracketResults[1] : [] } : null
  const transactions = txResults.flatMap((r) => r ?? [])
  if (req.failed.moves.length) warnings.push(`Moves missing for ${weeksText(req.failed.moves)}; trade and waiver history is incomplete.`)
  const pastProjections: Record<number, Record<string, number>> = {}
  regularWeeks.forEach((w, i) => {
    if (projResults[i] && Object.keys(projResults[i]!).length) pastProjections[w] = projResults[i]!
  })
  if (consensusRows?.length) consensus ??= matchConsensus(consensusRows, players)
  else if (isCurrentSeason) warnings.push('FantasyPros consensus unavailable right now; consensus columns are hidden.')

  let history: LeagueHistory | null = espn?.history ?? null
  if (req.history) {
    const [[prevLeague, prevRosters], rest] = await Promise.all([req.history.head, req.history.rest])
    if (prevLeague && Array.isArray(prevRosters) && rest) {
      const [{ weeks: prevWeeks, ms: prevMatchups }, prevTx] = rest
      const byOwner = new Map(rosters.filter((r) => r.owner_id).map((r) => [r.owner_id!, r.roster_id]))
      const rosterMap: Record<number, number> = {}
      for (const r of prevRosters as SleeperRoster[]) {
        const now = r.owner_id ? byOwner.get(r.owner_id) : undefined
        if (now != null) rosterMap[r.roster_id] = now
      }
      history = lastSeason(prevLeague as SleeperLeague, Object.fromEntries(prevWeeks.map((w, i) => [w, prevMatchups[i]])), prevTx.flatMap((r) => r ?? []), rosterMap)
    }
  }

  return {
    provider: espn ? 'espn' : 'sleeper',
    tradeFaab: !espn,
    state,
    me,
    leagues,
    league,
    users,
    rosters,
    players,
    // Playoff weeks paired as the brackets pair them (Sleeper keeps placeholder pairs until it processes the week).
    matchupsByWeek: withBracketPairs(matchupsByWeek, brackets, playoffRounds),
    regularWeeks,
    futureWeeks,
    valueWeeks,
    valueSeason,
    weekPoints,
    pointsSource,
    projections,
    projectionWeek,
    projectionsByWeek,
    sleeperByWeek,
    horizon,
    horizonSource,
    rawHorizon,
    context,
    availability,
    usage,
    schedule,
    clock,
    horizonMode: mode,
    playoffWeight,
    playoffWeeks,
    playoffRounds,
    brackets,
    trending,
    transactions,
    history,
    pastProjections,
    consensus,
    // A draft that covered only a few rounds is a supplemental one, not a read on the whole pool.
    draft: draftResult && draftResult.picks >= league.total_rosters * 6 ? draftResult : null,
    market,
    warnings,
    currentWeek,
    loadId: ++loads,
  }
}

let loads = 0

/**
 * Puts what a switch to another of the user's Sleeper leagues reads first in the cache (the league, its rosters and
 * managers, this week's matchups and the next weeks' projections), one request per idle moment. Quiet: a failure
 * here is found again, and reported, by the load that needs it.
 */
const prefetchLeague = async (leagueId: string, mode: HorizonMode = DEFAULT_HORIZON_MODE) => {
  try {
    const core = leagueCore(leagueId)
    const [state, league] = await Promise.all([getState(), core.league, core.rosters, core.users])
    const currentWeek = currentWeekOf(league, state)
    const { horizonWeeks, upcoming } = planWeeks(league, state, currentWeek, mode)
    const steps: (() => Promise<unknown>)[] = horizonWeeks
      .filter((w) => w - upcoming <= 1)
      .map((w) => () => getScoredProjections(leagueId, league.season, w, league.scoring_settings, true))
    if (currentWeek <= MAX_WEEK) steps.unshift(() => getMatchups(leagueId, currentWeek, false))
    for (const step of steps) {
      await idle(3000)
      await step()
    }
  } catch {
    // ignore
  }
}

/** How old a drawn copy of the prop board may be and still stand for the visit when a newer one comes in, ms. */
const LINES_STAND = 3 * 60 * 60_000

/**
 * What a background check found: nothing to redraw, a patch of fields no model reads, or the league rebuilt. `behind`: the
 * league on screen stands though the prop board has moved on, so the next load will not draw the same one.
 */
type Refreshed = { data: LeagueData | null; behind?: boolean }
/** What the check's own reads of the cache are for: the calendar, the leagues and the list of drafts say what else to ask. */
const CHECK_READS = /\/state\/nfl$|\/league\/\d+$|^drafts:/

/**
 * Which of the responses that came back different a background check can take without loading the league again: the
 * trending adds (nothing models them), the matchups of a week still being played (patched if only points moved: the
 * live poll reads those), and the prop board when the copy on screen is recent (it stands for the visit: the next
 * load reads the new one). Anything else is a model input.
 */
const light = (key: string, drawn: LeagueData, drawnAt: Map<string, number> | undefined, now: number): 'trending' | 'lines' | number | null => {
  if (key.includes('/players/nfl/trending/add')) return 'trending'
  if (key === 'lines:nfl' || key.startsWith('proj-lines2:')) {
    const t = drawnAt?.get(key)
    return t == null || now - t < LINES_STAND ? 'lines' : null
  }
  const m = /\/league\/(\d+)\/matchups\/(\d+)$/.exec(key)
  if (m && m[1] === drawn.league.league_id && drawn.currentWeek != null && Number(m[2]) >= drawn.currentWeek) return Number(m[2])
  return null
}

/** The key of one week's games, moves or (ESPN) both, and its week. */
const WEEK_READ = /(?:\/(matchups|transactions)\/|^espn:week:\d+:\d+:)(\d+)(?::final)?$/

/**
 * The league loaded again, unless a week of games or moves the drawn one has could not be read this time (`s.failed`): then
 * the drawn one stands. Fewer weeks or moves in what was read is the league's own news (a new season, a move undone).
 */
const reload = async (opts: LoadOptions, drawn: LeagueData, s: CacheScope) => {
  s.failed ??= new Set()
  const fresh = await loadLeagueData(opts, () => {}, s)
  if (fresh.league.season !== drawn.league.season) return fresh
  const id = drawn.league.league_id.replace('espn:', '')
  const lost = [...s.failed].some((k) => {
    const m = k.includes(id) ? WEEK_READ.exec(k) : null
    const w = Number(m?.[2])
    return !!m && ((m[1] !== 'transactions' && drawn.matchupsByWeek[w]?.some((x) => x.starters?.length)) || (m[1] !== 'matchups' && drawn.transactions.some((t) => t.leg === w)))
  })
  if (lost) throw new Error('A week could not be read')
  return fresh
}

/**
 * The background check after a load drawn from old copies: every request the load makes, read by the cache's limits
 * in `s` (which collects the keys of the responses that changed). Sleeper's are known from the league as drawn; an
 * ESPN league's requests are its load. What changed then decides what the page gets (Refreshed):
 *   - nothing, or only the prop board while the drawn copy is recent: nothing;
 *   - only trending adds or points in the weeks being played: a patch of the drawn league (src/data/leagueMerge), which no
 *     model builds again;
 *   - else the league loaded again (from the cache, now fresh) and merged over the drawn one: unchanged parts keep their
 *     identity, and a load whose model inputs came out the same is still a patch, or nothing.
 * `drawnAt` is when each copy the drawn load served stale was fetched.
 */
const refreshLeague = async (opts: LoadOptions, drawn: LeagueData, s: CacheScope, drawnAt?: Map<string, number>): Promise<Refreshed> => {
  const none: Refreshed = { data: null }
  s.changedKeys ??= new Set()
  if (opts.provider === 'espn') {
    const fresh = await reload(opts, drawn, s)
    if (!s.changed) return none
    const m = mergeLeague(drawn, fresh)
    return { data: m.kind === 'none' ? null : m.data }
  }
  // Only what has aged is wanted here: the rest is left in the database.
  s.skip ??= (key) => !CHECK_READS.test(key)
  const core = leagueCore(drawn.league.league_id, s)
  const [state, league] = await Promise.all([
    getState(s),
    core.league,
    core.rosters,
    core.users,
    getUser(opts.username.trim(), s),
    getPlayers(s),
    // The season the load asks for first, and the one it settled on (last season's, until this one has leagues).
    ...[...new Set([opts.season ?? drawn.state.league_season ?? drawn.state.season, drawn.league.season])].map((season) => getUserLeagues(drawn.me.user_id, season, s)),
  ])
  await allOf(startRequests(league, state, currentWeekOf(league, state), opts.horizon ?? DEFAULT_HORIZON_MODE, false, s))
  if (!s.changed) return none
  const now = Date.now()
  const kinds = [...s.changedKeys].map((k) => light(k, drawn, drawnAt, now))
  if (kinds.every((k) => k != null)) {
    const patch: Partial<LeagueData> = {}
    if (kinds.includes('trending')) {
      const t = await one(getTrendingAdds(24, 50))
      if (Array.isArray(t)) patch.trending = t
    }
    let points = true
    const weeks = kinds.filter((k): k is number => typeof k === 'number')
    if (weeks.length) {
      const mbw = { ...drawn.matchupsByWeek }
      for (const w of weeks) {
        const ms = await one(getMatchups(drawn.league.league_id, w, false))
        if (!ms || !pointsOnly(drawn.matchupsByWeek[w], ms)) points = false
        else mbw[w] = ms
      }
      patch.matchupsByWeek = mbw
    }
    if (points) {
      const behind = kinds.includes('lines')
      if (!patch.trending && !patch.matchupsByWeek) return { data: null, behind }
      return { data: patchLeague(drawn, patch), behind }
    }
  }
  const m = mergeLeague(drawn, await reload(opts, drawn, { usedStale: false, changed: false, uses: s.uses }))
  return { data: m.kind === 'none' ? null : m.data }
}

/** The settings (src/App Prefs) a load is built from: changing any of them loads the league again. */
export const LOAD_PREFS = ['provider', 'username', 'leagueId', 'espnLeagueId', 'espnTeamId', 'season', 'horizon', 'playoffWeight'] as const
/** Whether a settings change loads the league again (rather than only redrawing it: a theme, density, a view). */
export const patchLoads = (patch: object) => LOAD_PREFS.some((k) => k in patch)

/** What a load is keyed by: a change in any of these is a different page of data. */
const loadKey = (o: LoadOptions) => JSON.stringify([o.provider ?? 'sleeper', 'username' in o ? o.username : null, o.leagueId ?? null, o.provider === 'espn' ? (o.teamId ?? null) : null, o.season ?? null, o.horizon ?? null, o.playoffWeight ?? null])

/**
 * The league saved for this load, when it still stands, read as a load of it would be: `scope` says what it used and
 * whether any of it is due a check. Null when there is none to draw.
 */
const openSaved = async (key: string, scope: CacheScope): Promise<LeagueData | null> => {
  const v = pageVersion()
  const saved = v ? await savedLeague(key, v) : null
  const holds = saved && (await usesHold(saved.about.uses))
  const body = holds && saved.body()
  // The clock moves with no response changing: a game kicks off, a final injury report falls due.
  if (!body || (body.clock && !same(body.clock, weekClock(body.schedule, body.horizon[0]?.week)))) return null
  for (const [k, f, ttl] of saved.about.uses) scope.uses?.set(k, { f, ttl })
  scope.usedStale = holds.stale
  scope.staleAt = holds.staleAt
  const data = { ...body, loadId: ++loads }
  openLeague(data, key, saved.about)
  return data
}

/**
 * When the league on screen was read, for a check that failed: the oldest of its own copies (finished weeks aside) drawn
 * past their time and not read again. Null when the check got to all of them.
 */
const readAt = (leagueId: string, drawnAt: Map<string, number>, failed?: Set<string>) => {
  // An ESPN league's id is its number with a prefix (src/data/espn espnLeagueKey); its copies are keyed by the number.
  const id = leagueId.replace('espn:', '')
  const times = [...drawnAt].filter(([k]) => k.includes(id) && !k.endsWith(':final') && (!failed || failed.has(k))).map(([, t]) => t)
  return times.length ? Math.min(...times) : null
}

/** `d` with a warning that it could not be read again, and when it was. */
const unread = (d: LeagueData, at: number) =>
  patchLeague(d, {
    warnings: [...d.warnings, `Couldn't refresh from ${providerName(d.provider)}; showing data from ${new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`],
  })

/** How long the page is left alone after a check before the next visit's league is made, ms. */
const NEXT_DELAY = 4000

/** The league as the cache now has it, put together, built and saved for the next visit. `drawn` stays on screen. */
const makeNext = async (opts: LoadOptions, key: string, drawn: LeagueData, on: () => boolean) => {
  if (!pageVersion()) return
  await new Promise((r) => setTimeout(r, NEXT_DELAY))
  await idle(3000)
  if (!on()) return
  const uses: Uses = new Map()
  const next = await loadLeagueData(opts, () => {}, { stale: true, usedStale: false, changed: false, uses })
  if (on()) readyLeague(next, key, listUses(uses), drawn)
}

export const useLeagueData = (opts: LoadOptions | null) => {
  const [data, setData] = useState<LeagueData | null>(null)
  /** When the league on screen was read from Sleeper or ESPN. */
  const [loadedAt, setLoadedAt] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [nonce, setNonce] = useState(0)
  const active = useRef(0)
  const lastUser = useRef<string | null>(null)
  const lastNonce = useRef(nonce)

  useEffect(() => {
    if (!opts) return
    const id = ++active.current
    // A different user's (or ESPN league's) data must never stay on screen under the new name, even if their load fails.
    const who = opts.provider === 'espn' ? `espn:${opts.leagueId.trim()}` : opts.username.trim().toLowerCase()
    if (lastUser.current !== null && lastUser.current !== who) setData(null)
    lastUser.current = who
    // A reload asked for reads what is due; any other load first draws from the cache as it stands, however old,
    // then checks it in the background and swaps in what changed.
    const asked = lastNonce.current !== nonce
    lastNonce.current = nonce
    const scope: CacheScope = { stale: !asked, usedStale: false, changed: false, staleAt: new Map() }
    setLoading(true)
    setError(null)
    const fail = (e: unknown) => {
      if (active.current !== id) return
      const msg = e instanceof Error ? e.message : String(e)
      // ESPN's errors already say what to do; a bare network failure here is Sleeper's.
      setError(e instanceof EspnError || !/Failed to fetch|NetworkError/i.test(msg) ? msg : `Could not reach the Sleeper API (${msg}).`)
    }
    const onProgress = (msg: string) => {
      if (active.current === id) setProgress(msg)
    }
    const key = loadKey(opts)
    const uses: Uses = new Map()
    scope.uses = uses
    // The league as last put together, when the cache still holds just what it was made from (src/data/savedLeague).
    const load = async () => (asked ? null : await openSaved(key, scope)) ?? loadLeagueData(opts, onProgress, scope)
    load()
      .then((d) => {
        if (active.current !== id) return
        const drawnAt = scope.staleAt!
        const old = readAt(d.league.league_id, drawnAt)
        setData(d)
        setLoadedAt(new Date(old ?? Date.now()))
        setLoading(false)
        keepLeague(d, key, listUses(uses))
        if (!scope.usedStale) return
        // Drawn from older copies: read again in the background. Only a change to what a model reads builds the league
        // again; a feed nothing models (trending, points in the week being played) is patched in (refreshLeague).
        const check: CacheScope = { usedStale: false, changed: false, changedKeys: new Set(), failed: new Set(), uses }
        return refreshLeague(opts, d, check, drawnAt).then(
          (r) => {
            if (active.current !== id) return
            const still = readAt(d.league.league_id, drawnAt, check.failed)
            setLoadedAt(new Date(still ?? Date.now()))
            if (still) setData(unread(r.data ?? d, still))
            else if (r.data) setData(r.data)
            if (!check.changed) return
            if (!r.behind) return keepLeague(r.data ?? d, key, listUses(uses))
            // What the next visit will draw, put together while this one is quiet.
            return makeNext(opts, key, r.data ?? d, () => active.current === id)
          },
          () => {
            if (active.current === id && old) setData(unread(d, old))
          },
        )
      }, fail)
      .finally(() => {
        if (active.current === id) setLoading(false)
      })
  }, [opts ? loadKey(opts) : null, nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  // Once the page has settled, the user's other leagues go in the cache one at a time, so switching to one is
  // a read of the cache. Not on a connection that asks to save data.
  const prefetchFor = data && data.provider === 'sleeper' && !loading ? data.league.league_id : null
  useEffect(() => {
    if (!prefetchFor || !data) return
    const conn = (typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection : undefined)
    if (conn?.saveData) return
    const others = data.leagues.map((l) => l.league_id).filter((id) => id !== prefetchFor && !prefetched.has(id)).slice(0, 3)
    if (!others.length) return
    let stop = false
    const timer = setTimeout(async () => {
      for (const id of others) {
        if (stop) return
        await idle(3000)
        if (stop) return
        prefetched.add(id)
        await prefetchLeague(id, opts?.horizon)
      }
    }, PREFETCH_DELAY)
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [prefetchFor]) // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { data, loadedAt, error, loading, progress, reload }
}

/** Leagues already put in the cache this visit. */
const prefetched = new Set<string>()
/** After a load's own requests (its pictures, its live week) have gone out; each league then waits for an idle moment. */
const PREFETCH_DELAY = 1500
