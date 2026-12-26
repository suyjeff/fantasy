// The league the phone has open: as loaded, as built, and what has come in since (live scores, news, stat lines, the
// season played out, a trade search). One at a time: a load replaces it once the new one is whole, so a screen never reads
// half of each. Screens read it and change nothing; index.ts is what changes it.

import { modelKey } from '@/data/leagueMerge'
import { isLines, loadLeagueData, refreshLeague, type LeagueData, type LoadOptions } from '@/data/loadLeague'
import { loadNews, type NewsItem } from '@/data/news'
import { getWeekStatLines } from '@/data/sleeper'
import type { WeekStats } from '@/data/types'
import type { Analysis } from '@/engine/analysis'
import { availabilityReader, type Availability } from '@/engine/availability'
import { managerTerms, type AcceptRead } from '@/engine/behavior'
import type { DealRead, Deal } from '@/engine/deal'
import { dealEnv, dealReader } from '@/engine/dealRead'
import { buildEngine, type Built } from '@/engine/engine'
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
 * since with the league not yet redrawn for them (new lines while its own stand, a refresh that failed).
 */
type Loaded = { opts: LoadOptions; data: LeagueData; readAt: Map<string, number>; missed: Set<string> }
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

/**
 * Reads a league into memory, from the cache as it stands where it can. The one on screen stays until `build`. One that
 * ends after a newer load has begun is let go.
 */
export const load = async (opts: LoadOptions, onProgress: (msg: string) => void = () => {}) => {
  const id = ++loads
  const readAt = new Map<string, number>()
  const data = await loadLeagueData(opts, onProgress, { stale: true, usedStale: false, changed: false, readAt })
  if (id === loads) loaded = { opts, data, readAt, missed: new Set() }
  return data
}
/** For a league that did not come from `load` (a test's, a saved one). */
export const adopt = (opts: LoadOptions, data: LeagueData) => void (loads++, (loaded = { opts, data, readAt: new Map(), missed: new Set() }))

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
    reads: liveAdjustments(loadAdjustments(id), data.horizon[0]?.week ?? null),
    lessons: lessonsOf(data, models, grades),
    worked: before && before.built === built ? before.worked : nothingWorked(),
  }
}

/** Builds the model on the league last loaded and puts it on screen. The slow part; nothing else here is. */
export const build = () => {
  if (!loaded) throw new Error('Nothing is loaded.')
  const { opts, data } = loaded
  const built = buildEngine(data, DEFAULT_MODEL)
  const strength = latestStrength(data, built.core, DEFAULT_MODEL)
  if (strength) keepStrength(built.core.teams, strength)
  open(opts, data, built)
}

/**
 * Reads what is due again. A change no model reads is on screen when this returns; one a model does read waits for
 * `build`, with the old league still on screen until then.
 */
export const refresh = async (): Promise<'none' | 'figures' | 'model'> => {
  const s = session()
  const from = loaded
  // Something newer than the screen waits for `build`: this league read again, or another one.
  if (!from || modelKey(from.data) !== modelKey(s.data)) return from?.data.league.league_id === s.data.league.league_id ? 'model' : 'none'
  const at = loads
  const changedKeys = new Set(from.missed)
  const readAt = new Map<string, number>()
  // The cache has these now, so the next refresh won't find them changed.
  const missed = () => {
    if (loaded && modelKey(loaded.data) === modelKey(s.data)) for (const k of changedKeys) loaded.missed.add(k)
  }
  let r: Awaited<ReturnType<typeof refreshLeague>>
  try {
    r = await refreshLeague(s.opts, s.data, { usedStale: false, changed: changedKeys.size > 0, changedKeys, readAt }, from.readAt)
  } catch (e) {
    missed()
    throw e
  }
  // Another league was asked for, or this one built again, while it was being read.
  if (current !== s || loaded !== from || loads !== at) {
    missed()
    return 'none'
  }
  from.missed = new Set(r.behind ? [...changedKeys].filter(isLines) : [])
  if (!r.data) return 'none'
  const rebuilt = modelKey(r.data) !== modelKey(s.data)
  loaded = { opts: s.opts, data: r.data, readAt: rebuilt ? readAt : from.readAt, missed: from.missed }
  if (rebuilt) return 'model'
  open(s.opts, r.data, s.built)
  return 'figures'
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
    const read = matchupReader({ data, analysis, slate: w.slate, week: data.state.week, proj, now: played })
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
