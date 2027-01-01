// The league the phone has open: as loaded, as built, and what has come in since (live scores, news, stat lines, the
// season played out, a trade search). One at a time: a load replaces it once the new one is whole, so a screen never reads
// half of each. Screens read it and change nothing; index.ts is what changes it.

import { modelKey } from '@/data/leagueMerge'
import { isLines, loadLeagueData, refreshLeague, WEEK_READ, type LeagueData, type LoadOptions, type OnProgress } from '@/data/loadLeague'
import { loadNews, type NewsItem } from '@/data/news'
import { loadPlays, type GamePlays } from '@/data/plays'
import { newBody, pageVersion, saveLeague } from '@/data/savedLeague'
import { clockMoved, loadKey, readAt as readWhen, readSaved } from '@/data/savedLoad'
import { getWeekStatLines, listUses, purgeStaleCache, type CacheScope, type Uses } from '@/data/sleeper'
import { beginSnapshots } from '@/data/snapshots'
import type { WeekStats } from '@/data/types'
import type { Analysis } from '@/engine/analysis'
import { availabilityReader, type Availability } from '@/engine/availability'
import { managerTerms, type AcceptRead } from '@/engine/behavior'
import type { DealRead, Deal } from '@/engine/deal'
import { dealEnv, dealReader } from '@/engine/dealRead'
import { buildEngine, pack, unpack, type Built } from '@/engine/engine'
import { cachedBuild, cachedPart, inputsOf, keepBuild, keepPart } from '@/engine/engineCache'
import type { Leverage, Stakes } from '@/engine/forecast'
import type { LeagueRead } from '@/engine/leagueRead'
import { inSeason, newMemo, weekFrom, type LiveMemo } from '@/engine/liveSlate'
import { matchupReader } from '@/engine/matchupRead'
import type { Models } from '@/engine/models'
import type { Paths } from '@/engine/playoffPaths'
import { sharePlayoffs, playoffsNow, type Playoffs, type PlayoffsShared } from '@/engine/playoffsNow'
import type { Odds } from '@/engine/recap'
import { revealRead, spoilsReveal } from '@/engine/reveal'
import type { Bank, BankRun, Lever, SeasonRead } from '@/engine/seasonBank'
import { releaseBank } from '@/engine/seasonBank'
import { weekProj } from '@/engine/slate'
import type { TradeIdea } from '@/engine/trades'
import { DEFAULT_MODEL } from '@/engine/war'
import { weekNow } from '@/engine/weekNow'
import { keepStrength, latestStrength } from '@/engine/strength'
import { readJson, writeStored } from '@/shared/lib/storage'
import { applyLessons, learn, loadGrades, tradeReader, type Grades, type Lessons } from '@/yours/grades'
import { liveAdjustments, loadAdjustments, type Adjustments } from '@/yours/reads'
import { yourReader } from '@/yours/tradeRead'
import type { RefreshSlice } from './types'

/** What jobs have worked out for this build; gone with it. */
export type Worked = {
  season: SeasonRead | null
  /** The forecast's seasons, drawn once for every what-if and path. */
  bank: Bank | null
  /** Those seasons being drawn, by whichever job is on; null once they are. */
  drawing: Generator<void, Bank> | null
  runs: Map<string, BankRun>
  /** `done` once every season is counted; till then, the quick first pass. */
  levers: Map<string, { list: Lever[]; done: boolean }>
  paths: Map<number, Paths>
  leverage: Map<string, Leverage | null>
  revealOdds: Map<number, Record<number, Odds>>
  /** `on` while its job is: one stopped or failed keeps what it had found. */
  trades: { ideas: TradeIdea[]; done: boolean; on: boolean } | null
}
const nothingWorked = (): Worked => ({ season: null, bank: null, drawing: null, runs: new Map(), levers: new Map(), paths: new Map(), leverage: new Map(), revealOdds: new Map(), trades: null })

export type Session = {
  opts: LoadOptions
  data: LeagueData
  built: Built
  analysis: Analysis
  models: Models
  me: number | null
  shared: PlayoffsShared
  lg: LeagueRead
  live: LiveMemo
  statLines: WeekStats | null
  news: Record<string, NewsItem[]>
  /** The plays read of the week's games, by game. */
  plays: Record<string, GamePlays>
  /** Your reads still in force, and your grades with what they teach. */
  reads: Adjustments
  grades: Grades
  lessons: Lessons
  worked: Worked
  /** What screens work out for themselves, by name. Cleared by anything that could change an answer. */
  memo: Map<string, unknown>
}

/**
 * The league `build` will build, or did: when each response it was made from was fetched, and the ones that have changed
 * since with the league not yet redrawn for them (new lines while its own stand, a refresh that failed). `uses` is every
 * response it was made from, and `kept` a build of it from the last visit, until `build` takes it. `seen` is when each
 * response was last read, changed or not, and `unread` what the last refresh said of those it couldn't read (RefreshSlice).
 * `at` is `load`'s. `ahead` is what the cache held when `save` last made the next visit's league from it.
 */
type Loaded = { opts: LoadOptions; data: LeagueData; at: number; readAt: Map<string, number>; seen: Map<string, number>; unread: number | null; missed: Set<string>; ahead?: string; uses: Uses; kept: { built: Built; season: SeasonRead | null } | null }
let loaded: Loaded | null = null
/** Counts loads: only the newest one's league is kept. */
let loads = 0
let current: Session | null = null

/** Whether what is being worked out for `w` still has a screen to land on: a new build leaves it behind. */
export const isCurrent = (w: Worked) => current?.worked === w
/** The league on screen; throws before the first build. */
export const session = (): Session => {
  if (!current) throw new Error('No league is open: load, then build.')
  return current
}

/** Worked out once until something it could rest on changes. */
export const once = <T>(s: Session, key: string, make: () => T): T => {
  if (!s.memo.has(key)) s.memo.set(key, make())
  return s.memo.get(key) as T
}

/** What is worth keeping with a build: what every visit asks for (src/engine/engine.worker). */
const SEASON = { what: 'season' } as const
/** The build saved with a league, whole again; null when it isn't there, or was made under other settings. */
const keptBuild = async (data: LeagueData, link: { inputs: string; key: string }): Promise<Loaded['kept']> => {
  if (link.inputs !== inputsOf(DEFAULT_MODEL)) return null
  const packed = await cachedBuild(link.key)
  if (!packed) return null
  try {
    return { built: unpack(packed, data), season: await cachedPart<SeasonRead>(link.key, SEASON) }
  } catch {
    return null
  }
}

/**
 * Reads a league into memory: the one saved on the last visit, with its build, while the cache still holds all it was made
 * from; else from the cache as it stands where it can. The one on screen stays until `build`. One that ends after a newer
 * load has begun is let go. `at` is when it was read: now, or when the oldest of its own copies was.
 */
export const load = async (opts: LoadOptions, onProgress: OnProgress = () => {}): Promise<{ data: LeagueData; at: number; saved: boolean }> => {
  const id = ++loads
  beginSnapshots()
  const uses: Uses = new Map()
  const readAt = new Map<string, number>()
  const scope: CacheScope = { stale: true, usedStale: false, changed: false, readAt, staleAt: new Map(), uses }
  const saved = await readSaved(loadKey(opts), scope)
  const data = saved?.data ?? (await loadLeagueData(opts, onProgress, scope))
  const kept = saved && (await keptBuild(data, saved.about.build))
  const at = readWhen(data.league.league_id, scope.staleAt!) ?? Date.now()
  if (id === loads) {
    loaded = { opts, data, at, readAt, seen: new Map(readAt), unread: null, missed: new Set(), uses, kept }
    // It was opened on what is in the files already.
    if (saved && kept) written = { data, body: saved.about.body, uses: JSON.stringify(saved.about.uses), season: !!kept.season, built: kept.built, key: saved.about.build.key }
  }
  return { data, at, saved: !!kept }
}
/** For a league that did not come from `load` (a test's). */
export const adopt = (opts: LoadOptions, data: LeagueData) => void (loads++, (loaded = { opts, data, at: Date.now(), readAt: new Map(), seen: new Map(), unread: null, missed: new Set(), uses: new Map(), kept: null }))

const lessonsOf = (data: LeagueData, models: Models, grades: Grades) =>
  learn(grades, (id) => data.players[id]?.pos, (id) => managerTerms(models.behavior.teams[id]))

const MEMO_KEY = (d: LeagueData) => `ff:v3:week-memo:${d.league.league_id}:${d.league.season}:${d.state.week}`

const sameWeek = (a: LeagueData, b: LeagueData) => a.league.league_id === b.league.league_id && a.league.season === b.league.season && a.state.week === b.state.week

const open = (opts: LoadOptions, data: LeagueData, built: Built) => {
  const { core: analysis, models } = built
  const id = data.league.league_id
  const before = current
  const same = before && sameWeek(before.data, data) ? before : null
  if (before?.worked.bank && before.built !== built) releaseBank(before.worked.bank)
  const grades = loadGrades(id)
  const memo = new Map<string, unknown>()
  current = {
    opts, data, built, analysis, models, grades, memo,
    me: analysis.myRosterId,
    shared: sharePlayoffs(data, analysis, models),
    lg: { data, analysis, models, myRosterId: analysis.myRosterId, memo: new Map() },
    // The same week keeps the scores it had until new ones land.
    live: same?.live ?? newMemo(readJson(MEMO_KEY(data), {})),
    statLines: same?.statLines ?? null,
    news: same?.news ?? {},
    plays: same?.plays ?? {},
    reads: liveAdjustments(loadAdjustments(id), data.horizon[0]?.week ?? null),
    lessons: lessonsOf(data, models, grades),
    worked: before && before.built === built ? before.worked : nothingWorked(),
  }
}

/** The build with the strengths the reveal opens on, which are worked out from it. */
const withStrength = (data: LeagueData, built: Built): Built => {
  const strength = latestStrength(data, built.core, DEFAULT_MODEL)
  if (strength) keepStrength(built.core.teams, strength)
  return { ...built, strength }
}

/** Builds the model on the league last loaded and puts it on screen, or puts up the build kept with it. The slow part; nothing else here is. */
export const build = () => {
  if (!loaded) throw new Error('Nothing is loaded.')
  const { opts, data, kept } = loaded
  loaded.kept = null
  open(opts, data, kept?.built ?? withStrength(data, buildEngine(data, DEFAULT_MODEL)))
  if (kept?.season) session().worked.season = kept.season
}

/** What `save` last wrote, or this league was opened on: nothing is written twice, the build (under `key`) included when only points have moved. */
let written: { data: LeagueData; body: string; uses: string; season: boolean; built: Built; key: string } | null = null
/**
 * Keeps the league and its build for the next visit, which then opens on them with nothing to put together. For a quiet
 * moment: it lets others have a turn, but for a league whose lines have moved on since it was drawn it builds the next one,
 * which holds everyone up. With `quick` that is left for later, and it says so.
 */
export const save = async (quick = false): Promise<'later' | undefined> => {
  const v = pageVersion()
  const s = session()
  const from = loaded
  // Something newer than the screen waits for `build`.
  if (!v || !from || modelKey(from.data) !== modelKey(s.data)) return
  const held = listUses(from.uses)
  // A week is missing: not a league to open on.
  if (!held) return
  let { data, uses } = from
  let { built } = s
  let season = s.worked.season
  if (from.missed.size) {
    if (quick) return 'later'
    // Scores save every minute: the next league is made once for what the cache holds, not each time.
    const ahead = JSON.stringify([held, [...from.missed]])
    if (from.ahead === ahead) return
    uses = new Map()
    data = await loadLeagueData(s.opts, () => {}, { stale: true, usedStale: false, changed: false, uses })
    if (current !== s || from.ahead === ahead) return
    from.ahead = ahead
    if (!listUses(uses)) return
    built = withStrength(data, buildEngine(data, DEFAULT_MODEL))
    season = null
  }
  const list = listUses(uses)
  if (!list) return
  const text = JSON.stringify(list)
  const had = written?.data === data ? written : null
  if (had?.uses === text && had.season === !!season) return
  const body = had?.body ?? newBody()
  const same = written?.built === built ? written : null
  const key = same?.key ?? body
  // The build first: the league names it.
  if (!same) await keepBuild(key, pack(built, data))
  if (season && !same?.season) await keepPart(key, SEASON, season)
  await saveLeague(loadKey(s.opts), { v, at: Date.now(), uses: list, build: { inputs: inputsOf(DEFAULT_MODEL), key }, body }, had ? body : data, null)
  written = { data, body, uses: text, season: !!season, built, key }
  purgeStaleCache()
}

/** What somebody pulling the page down wants read: the calendar, and this league's settings, rosters, managers, and games and moves this week. */
const ownOf = (d: LeagueData) => {
  const [id, w] = [d.league.league_id.replace('espn:', ''), d.state.week]
  return new RegExp(`/state/nfl$|/league/${id}(/(rosters|users|matchups/${w}))?$|^tx3:${id}:${w}$|^espn:league:${id}:|^espn:week:${id}:\\d+:${w}$`)
}
/** Those of them that change through a week. */
const MOVES = /\/rosters$|\/matchups\/|^tx3:|^espn:/
/** Read this lately, it stands for one read now: two pulls in a row, or a page pulled down as a refresh ends. */
const JUST_READ = 15_000

/**
 * Reads what is due again. A change no model reads is on screen when this returns; one a model does read waits for
 * `build`, with the old league still on screen until then. `unread` and `at` as RefreshSlice has them. With `asked` somebody is
 * waiting to see what has changed, so the league's own is due however lately it was read.
 */
export const refresh = async (asked = false): Promise<RefreshSlice> => {
  const s = session()
  const from = loaded
  // Something newer than the screen waits for `build`: this league read again, or another one.
  if (!from || modelKey(from.data) !== modelKey(s.data)) return { change: from?.data.league.league_id === s.data.league.league_id ? 'model' : 'none', unread: from?.unread ?? null, at: null }
  const load = loads
  beginSnapshots()
  const changedKeys = new Set(from.missed)
  // A game has kicked off since: the models read that, and no response says it.
  if (clockMoved(s.data)) changedKeys.add('clock')
  const readAt = new Map<string, number>()
  const own = ownOf(s.data)
  const uses: Uses = new Map(from.uses)
  const failed = new Set<string>()
  // The cache has these now, so the next refresh won't find them changed.
  const missed = () => {
    if (loaded === from) from.uses = uses
    if (loaded && modelKey(loaded.data) === modelKey(s.data)) for (const k of changedKeys) loaded.missed.add(k)
  }
  let r: Awaited<ReturnType<typeof refreshLeague>>
  try {
    r = await refreshLeague(s.opts, s.data, { usedStale: false, changed: changedKeys.size > 0, changedKeys, readAt, uses, failed, ...(asked && { within: (key: string) => (own.test(key) ? JUST_READ : Infinity) }) }, from.readAt)
  } catch (e) {
    missed()
    throw e
  }
  // Another league was asked for, or this one built again, while it was being read.
  if (current !== s || loaded !== from || loads !== load) {
    missed()
    return { change: 'none', unread: null, at: null }
  }
  for (const [k, t] of readAt) from.seen.set(k, t)
  // A week not read on opening either has been missing since then. (Other things may not be there yet, as a bracket in week 5.)
  for (const k of failed) if (WEEK_READ.test(k) && !from.seen.has(k)) from.seen.set(k, from.at)
  const unread = (from.unread = readWhen(s.data.league.league_id, from.seen, failed))
  from.missed = new Set(r.behind ? [...changedKeys].filter(isLines) : [])
  from.uses = uses
  // The calendar, the league's settings and its managers are left out: they seldom change, and are read half as often.
  const times = [...readAt].filter(([k]) => own.test(k) && MOVES.test(k)).map(([, t]) => t)
  const at = times.length ? Math.min(...times) : null
  if (!r.data) return { change: 'none', unread, at }
  const rebuilt = modelKey(r.data) !== modelKey(s.data)
  loaded = { opts: s.opts, data: r.data, at: from.at, readAt: rebuilt ? readAt : from.readAt, seen: from.seen, unread, missed: from.missed, uses, kept: null }
  if (rebuilt) return { change: 'model', unread, at }
  open(s.opts, r.data, s.built)
  return { change: 'figures', unread, at }
}

/** The league and week of `s` as they are now: a refresh may have put them on screen again since. Null once they are gone. */
const nowOf = (s: Session) => (current && sameWeek(current.data, s.data) ? current : null)

/** The coming week's projected stat lines (team totals, streamers' reasons) and news on your players. Never rejects. */
export const extras = async () => {
  const s = session()
  const mine = s.me != null ? s.analysis.teamById[s.me].players : []
  const [lines, news] = await Promise.all([inSeason(s.data) ? getWeekStatLines(s.data.league.season, s.data.state.week).catch(() => null) : null, loadNews(mine, s.data.players).catch(() => ({}))])
  const on = nowOf(s)
  if (!on) return
  on.statLines = lines ?? on.statLines
  on.news = { ...on.news, ...news }
  on.memo.clear()
}
/** News on these players, for a tray. */
export const readNews = async (ids: string[]) => {
  const s = session()
  const news = await loadNews(ids, s.data.players).catch(() => ({}))
  const on = nowOf(s)
  if (!on) return
  on.news = { ...on.news, ...news }
  on.memo.clear()
}

/** The plays of these games, for the field. One that can't be read keeps what it had. */
export const readPlays = async (games: Parameters<typeof loadPlays>[0]) => {
  const s = session()
  const plays = await loadPlays(games)
  const on = nowOf(s)
  if (!on) return
  on.plays = { ...on.plays, ...plays }
  on.memo.clear()
}

export const setLive = (live: LiveMemo) => {
  const s = session()
  if (live.ends !== s.live.ends || live.settled !== s.live.settled) writeStored(MEMO_KEY(s.data), JSON.stringify({ ends: live.ends, settled: live.settled }))
  s.live = live
  s.memo.clear()
}
export const setReads = (all: Adjustments) => {
  const s = session()
  s.reads = liveAdjustments(all, s.data.horizon[0]?.week ?? null)
  s.memo.clear()
}
export const setGrades = (grades: Grades) => {
  const s = session()
  s.grades = grades
  s.lessons = lessonsOf(s.data, s.models, grades)
  s.memo.clear()
}
/** Something screens rest on has changed: a job has more, a reveal was seen. */
export const landed = () => session().memo.clear()

// ---------- What several screens read ----------

/** This week as it stands. Worked out again a few times a minute, since a game can start or lapse with no reply landing. */
export const weekOf = (s: Session) => {
  const now = Date.now()
  return once(s, `week:${Math.floor(now / 20_000)}`, () => {
    const { data, analysis, models } = s
    const f = models.forecast
    const stakes: Record<number, Stakes> | null = f?.nextWeek[0]?.week === data.state.week ? (s.worked.season?.stakes ?? null) : null
    const w = weekFrom(data, analysis, models, s.live, { statLines: s.statLines, stakes, now })
    const proj = weekProj(data)
    const played = weekNow({ slate: w.slate, proj, players: data.players, casts: s.live.casts, actuals: s.live.live.actuals?.data ?? null, now })
    const read = matchupReader({ data: { ...data, matchupsByWeek: { ...data.matchupsByWeek, [data.state.week]: w.matchups } }, analysis, slate: w.slate, week: data.state.week, proj, now: played })
    return { ...w, week: data.state.week, on: inSeason(data), proj, now: played, read }
  })
}
/** The week projections are for: the coming one, or this week where they are missing (the horizon then holds weeks already played). */
export const aheadWeek = (s: Session) => s.data.projectionWeek ?? (s.data.horizonSource === 'projections' ? s.data.horizon[0]?.week : null) ?? weekOf(s).week
export type WeekOf = ReturnType<typeof weekOf>

export const playoffsOf = (s: Session): Playoffs =>
  once(s, 'playoffs', () => {
    const w = weekOf(s)
    return playoffsNow(s.shared.at(w.slate, w.week), s.shared.trail, s.models, s.me, s.worked.season?.reach ?? null)
  })

/** The week that is over with its ranking still to drop, while the model already counts it: rankings stay out of every slice. */
export const holdOf = (s: Session) => {
  const { pending } = revealRead(s.data, Date.now())
  return spoilsReveal(s.data, pending) ? pending : null
}

export const statusOf = (s: Session): ((id: string) => Availability) => once(s, 'status', () => availabilityReader(s.data, s.analysis, Date.now()))
export const trendingOf = (s: Session): Record<string, number> => once(s, 'trending', () => Object.fromEntries(s.data.trending.map((t) => [t.player_id, t.count])))

/** The odds a manager says yes, your grades counted unless `graded` is false. */
export const acceptReader = (s: Session): ((idea: Parameters<ReturnType<typeof tradeReader>>[0], graded?: boolean) => AcceptRead) =>
  once(s, 'accept', () => {
    const { players } = s.data
    return tradeReader(s.data, s.analysis, s.models, (read, idea) => applyLessons(read, idea, s.lessons, (id) => players[id]?.name ?? id, (id) => players[id]?.pos))
  })
export const pricer = (s: Session): ((d: Deal) => DealRead | null) => once(s, 'pricer', () => dealReader(dealEnv(s.data, s.analysis, s.models)).read)
/** Your gain from a deal with your own reads counted; null while they leave it where the model has it. */
export const yourGain = (s: Session): ((d: Deal) => number | null) => once(s, 'yours', () => yourReader(s.data, s.analysis, s.models, s.reads, pricer(s)))
