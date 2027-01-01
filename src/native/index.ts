// The phone's bundle: everything the app asks of the engine (ios/CLAUDE.md). One league is open at a time (session.ts). `ask`
// answers a screen with its slice as JSON (types.ts), named as its function is; the calls before it load a league, build
// the model on it, and take in what changes. Arguments come as JSON too, and one left out takes the screen's own default.
// Anything that can't be answered throws, with a sentence saying why.

import { ACCEPT_VERSION } from '@/engine/behavior'
import { PRICING_VERSION } from '@/engine/currency'
import { setKernel } from '@/engine/kernelHost'
import { gamesNow, inSeason, pollFrom, takeReplies, type LiveReplies } from '@/engine/liveSlate'
import { POLL_MS, READ_GAP, weekOn } from '@/engine/liveWeek'
import { revealSeenKey } from '@/engine/recap'
import { teamDisplayName } from '@/engine/analysis'
import { espnTeamChoices, findEspnLeague, nflSeasons } from '@/data/espn'
import { missedText, readTitles, titlesBySeed, titlesWon, type Finalist, type Title } from '@/data/champions'
import { setHost } from '@/data/host'
import { loadLeagueData, readAhead, type LoadOptions, type OnProgress } from '@/data/loadLeague'
import { scoreboardUrl } from '@/data/nfl'
import { SaidError } from '@/data/said'
import { liveUrls } from '@/data/sleeper'
import { removeStored, writeStored } from '@/shared/lib/storage'
import { ideaKey, saveGrades, type GradeRecord } from '@/yours/grades'
import { saveAdjustments } from '@/yours/reads'
import { cancel, start, step, type JobArgs } from './jobs'
import { fig, maybeTeam } from './refs'
import { bracket, method, paths, playSeason, power, race, reveal, roundRecap, standings, team, whatIf } from './screens/league'
import { playGames, plays } from './screens/plays'
import { player, players, search, settings } from './screens/players'
import { freeAgents, lineup, roster, startSit, streamers, waiver, waivers } from './screens/team'
import { compare, deal, dealRoster, editDeal, openTrade, shareTrade, targets, tradeDeal, tradeIdeas } from './screens/trades'
import { game, matchup, pastWeek, week } from './screens/week'
import { acceptReader, build, extras, landed, load, pricer, readNews, readPlays, refresh, save, session, setGrades, setLive, setReads, type Session } from './session'
import type { ChampionsSlice, DealArg, EspnFound, Grade, GradeWhy, JobKind, LiveArg, LiveFrom, LoadArg, LoadedSlice, PollSlice, RefreshSlice, TradeArg } from './types'

// ---------- Screens ----------

type Screen = { run: (s: Session, arg: never) => unknown; arg: object }
/** A screen, and what it is asked with where the phone doesn't say. */
const screen = <A extends object>(run: (s: Session, arg: A) => unknown, arg: A): Screen => ({ run, arg })
const NO_DEAL: DealArg = { teams: [], moves: [], faab: [] }

const SCREENS = {
  week: screen(week, {}),
  pastWeek: screen(pastWeek, { week: 0 }),
  matchup: screen(matchup, { a: '', b: '', week: null }),
  game: screen(game, { key: '' }),
  plays: screen(plays, {}),
  lineup: screen(lineup, {}),
  startSit: screen(startSit, { mode: 'players', players: [], sets: [] }),
  waivers: screen(waivers, {}),
  freeAgents: screen(freeAgents, { pos: 'ALL', sort: 'gain', query: '', limit: 40 }),
  streamers: screen(streamers, { pos: 'DEF', week: null, limit: 12 }),
  waiver: screen(waiver, { id: '' }),
  roster: screen(roster, {}),
  tradeIdeas: screen(tradeIdeas, { sort: 'mine', shape: 'any', partner: null, ruledOut: false, since: null, limit: 10 }),
  targets: screen(targets, { limit: 20 }),
  deal: screen(deal, { deal: NO_DEAL }),
  editDeal: screen(editDeal, { deal: NO_DEAL, kind: 'clear', player: null, team: null, to: null, dollars: null }),
  dealRoster: screen(dealRoster, { deal: NO_DEAL, team: '' }),
  compare: screen(compare, { deals: [] }),
  openTrade: screen(openTrade, { text: '' }),
  shareTrade: screen(shareTrade, { deal: NO_DEAL, to: null, sign: true }),
  power: screen(power, {}),
  standings: screen(standings, {}),
  race: screen(race, {}),
  whatIf: screen(whatIf, { picks: [], luck: 'normal' }),
  playSeason: screen(playSeason, { seed: 0, picks: [], luck: 'normal' }),
  paths: screen(paths, { team: null }),
  bracket: screen(bracket, {}),
  roundRecap: screen(roundRecap, { round: null }),
  reveal: screen(reveal, { week: null }),
  team: screen(team, { id: '' }),
  players: screen(players, { basis: 'ahead', pos: 'ALL', own: 'all', query: '', sort: 'value', limit: 50 }),
  search: screen(search, { query: '' }),
  player: screen(player, { id: '' }),
  settings: screen(settings, {}),
  method: screen(method, {}),
} satisfies Record<string, Screen>
export type ScreenName = keyof typeof SCREENS

/** A slice as JSON: absent is null, and a number is cut at six decimals, past anything shown and short of where engines differ. */
const json = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) => (x === undefined ? null : typeof x !== 'number' ? x : Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 + 0 : null)) ?? 'null'
/** Arguments as given. Swift leaves a nil out, so what is missing or null falls to the default. */
const given = <A extends object>(arg: string | undefined, usual: A): A => {
  const a = (arg ? JSON.parse(arg) : {}) as Record<string, unknown>
  return { ...usual, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v != null)) }
}

const ask = (name: string, arg?: string): string => {
  const x = (SCREENS as Record<string, Screen>)[name]
  if (!x) throw new Error(`No screen called ${name}.`)
  return json(x.run(session(), given(arg, x.arg) as never))
}

// ---------- A league ----------

const NO_LEAGUE: LoadArg = { provider: 'sleeper', username: null, leagueId: null, teamId: null, season: null, horizon: null, playoffWeight: null }
const optionsOf = (a: LoadArg): LoadOptions => {
  const common = { season: a.season, horizon: a.horizon ?? undefined, playoffWeight: a.playoffWeight ?? undefined }
  if (a.provider === 'espn') return { ...common, provider: 'espn', leagueId: a.leagueId ?? '', teamId: a.teamId == null ? null : Number(a.teamId) }
  return { ...common, username: a.username ?? '', leagueId: a.leagueId }
}

/** Reads a league, saying what it is on as it goes. The one on screen stays until `build`. */
const open = async (arg: string, onProgress?: OnProgress) => {
  const { data: d, at, saved } = await load(optionsOf(given(arg, NO_LEAGUE)), onProgress)
  const user = new Map(d.users.map((u) => [u.user_id, u]))
  const id = d.me?.user_id
  const out: LoadedSlice = {
    leagueId: d.league.league_id,
    week: d.state.week,
    teams: d.rosters.map((r) => ({ id: String(r.roster_id), name: teamDisplayName(user.get(r.owner_id ?? ''), r.roster_id), owner: user.get(r.owner_id ?? '')?.display_name ?? 'Unowned' })),
    me: d.rosters.filter((r) => id && (r.owner_id === id || r.co_owners?.includes(id))).map((r) => String(r.roster_id))[0] ?? null,
    at,
    saved,
  }
  return json(out)
}

/** A public ESPN league by its number, and the teams to pick yours from: this season's, or last season's until it renews. */
const findEspn = async (id: string) => {
  const seasons = await nflSeasons()
  const { league, season, fallback } = await findEspnLeague(id, null, seasons)
  if (!league.teams.length) throw new SaidError(`ESPN league ${id} has no teams yet.`)
  const out: EspnFound = { id: league.id, league: league.name, season, renews: fallback ? seasons.current : null, teams: espnTeamChoices(league).map((t) => ({ ...t, id: String(t.id) })) }
  return json(out)
}

/** The league's champions, read season by season; a league with no seasons before it has at most this one's. */
const champions = async () => {
  const s = session()
  const titles: Title[] = []
  const missed: string[] = []
  for await (const t of readTitles(s.data.league, (owner) => s.analysis.teams.find((x) => x.userId === owner)?.rosterId ?? null, (what) => missed.push(what))) titles.push(t)
  const won = titlesWon(titles)
  const side = (f: Finalist) => ({ name: f.name, avatar: f.avatar, seed: f.seed, points: fig(f.points), team: maybeTeam(s, f.now) })
  const out: ChampionsSlice = {
    titles: titles.map((t) => ({ season: t.season, champion: side(t.champion), runnerUp: t.runnerUp && side(t.runnerUp), won: won.get(t.champion.owner) ?? 1 })),
    seeds: titlesBySeed(titles).map(([seed, x]) => ({ seed, ...x })),
    missed: missedText(missed),
  }
  return json(out)
}

const liveFrom = (s: Session, now: number): LiveFrom | null => {
  const { league, state, provider } = s.data
  if (!inSeason(s.data)) return null
  const week = state.week
  const { schedule, stats, matchups } = liveUrls(league.league_id, league.season, week)
  const on = weekOn(gamesNow(s.data, s.live.live), s.live.casts, now)
  return { league: league.league_id, week, board: scoreboardUrl(league.season, week), schedule: on ? schedule : null, stats: on ? stats : null, matchups: on && provider !== 'espn' ? matchups : null, every: POLL_MS, gap: READ_GAP }
}
const poll = (): PollSlice => {
  const s = session()
  const now = Date.now()
  const { poll, wake, settled } = pollFrom(s.data, s.live, now)
  // With no reply landing: kept, for good.
  if (settled && !s.live.settled) setLive({ ...s.live, settled })
  return { poll, wake, from: liveFrom(s, now), unread: false }
}
/** A reply, or null for one that failed or can't be read: it changes nothing, and the others still count. */
const reply = <T>(text: string): T | null => {
  try {
    return JSON.parse(text) as T
  } catch {
    return null
  }
}
/**
 * A round of live replies: ESPN's scoreboard, Sleeper's schedule, its week of stats and the league's matchups, each the text
 * its server sent, or empty for one that failed. Answers when to ask again. Ones asked for before another league or week was
 * opened are let go.
 */
const live = (arg: string, board: string, schedule: string, stats: string, matchups: string) => {
  const s = session()
  const { league, week, at } = JSON.parse(arg) as LiveArg
  const scores = { stats: reply<LiveReplies['stats']>(stats), matchups: reply<LiveReplies['matchups']>(matchups) }
  if (league === s.data.league.league_id && week === s.data.state.week)
    setLive(takeReplies(s.data, s.live, { board: reply(board), schedule: reply(schedule), ...scores }, at))
  return json({ ...poll(), unread: !!(stats || matchups) && !scores.stats && !scores.matchups } satisfies PollSlice)
}

// ---------- What you say ----------

/** Your read on a player (a share on or off his projection), or none. */
const setRead = (arg: string) => {
  const s = session()
  const a = given(arg, { player: '', pct: 0, scope: 'week' as 'week' | 'season' })
  const now = s.data.horizon[0]?.week
  if (now == null) return
  const all = { ...s.reads }
  if (a.pct) all[a.player] = { pct: a.pct, scope: a.scope, week: now }
  else delete all[a.player]
  saveAdjustments(s.data.league.league_id, all)
  setReads(all)
}

/**
 * Whether they would take a trade, and why not. No grade takes yours back. Measured against the odds before any grade, as
 * they stood when it was first given.
 */
const grade = (arg: string) => {
  const s = session()
  const a = given(arg, { partner: '', give: [] as string[], get: [] as string[], grade: null as Grade | null, why: null as GradeWhy | null, player: null as string | null } satisfies TradeArg & Record<string, unknown>)
  const idea = { partnerId: Number(a.partner), give: a.give, get: a.get }
  const key = ideaKey(idea)
  const all = { ...s.grades }
  if (!a.grade) delete all[key]
  else {
    const had = all[key]
    const why = a.grade === 'yes' ? {} : { why: a.why ?? undefined, player: a.why === 'untouchable' ? (a.player ?? undefined) : undefined }
    let rec: GradeRecord
    if (had?.grade === a.grade) rec = { ...had, ...why }
    else {
      const them = s.me == null ? null : pricer(s)(tradeDeal(s, a))?.sides.find((x) => x.rosterId === idea.partnerId)
      if (!them) return
      const read = acceptReader(s)({ partnerId: them.rosterId, give: them.receives, get: them.sends, theirGain: them.lineup, valueAsk: them.ask, faab: them.faab }, false)
      rec = { ...idea, grade: a.grade, x: read.logit, m: ACCEPT_VERSION, capped: read.capped || undefined, ask: read.perceivedAsk, v: PRICING_VERSION, at: 0, ...why }
    }
    all[key] = { ...rec, at: Date.now() }
  }
  saveGrades(s.data.league.league_id, all)
  setGrades(all)
}

/** A week's reveal has been watched. */
const sawReveal = (weekNo: number) => {
  const { league } = session().data
  writeStored(revealSeenKey(league.league_id, league.season, weekNo), String(Date.now()))
  landed()
}
/** Forgets your reads and grades, and which reveals you have seen, in every league. */
const forget = () => {
  removeStored((k) => k.startsWith('ff:'))
  setReads({})
  setGrades({})
}

const engine = {
  setHost,
  setKernel,
  load: open,
  findEspn,
  build,
  /** Reads what is due again: "none", "figures" (ask your screens again) or "model" (build again). */
  refresh: async () => json((await refresh()) satisfies RefreshSlice),
  /** The same for someone who asked: the league's own is read now, however lately it was. */
  refreshNow: async () => json((await refresh(true)) satisfies RefreshSlice),
  /** Keeps the league and its build for the next launch; for a quiet moment. */
  save: () => save(),
  /** The same while the app is in use: what would hold everyone up is left for `save`. Answers "later" when something was. */
  saveQuick: () => save(true),
  extras,
  /** Before a league is picked: reads what they all have in common, or all that one needs. The one on screen stays. */
  readAhead: async (league?: string) => void (await (league ? loadLeagueData(optionsOf(given(league, NO_LEAGUE))) : readAhead())),
  readNews: (ids: string) => readNews(JSON.parse(ids) as string[]),
  /** Reads the plays of the games your matchup's starters have begun, for `plays`. */
  readPlays: async () => readPlays(playGames(session())),
  champions,
  live,
  poll: () => json(poll()),
  setRead,
  grade,
  sawReveal,
  forget,
  screens: Object.keys(SCREENS),
  ask,
  start: (kind: JobKind, arg?: string) => json(start(kind, given(arg, {}) as Partial<JobArgs[JobKind]>)),
  step: (id: string, ms: number) => json(step(id, ms)),
  cancel: (id: string) => json(cancel(id)),
}
export type Engine = typeof engine
export default engine
