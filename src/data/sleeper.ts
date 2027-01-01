import type { ScheduleGame } from '@/engine/context'
import { scoreProjectionLine, scoreStatLine } from './scoring'
import type {
  DraftBoard,
  PlayerMap,
  SleeperLeague,
  SleeperBracketGame,
  SleeperMatchup,
  SleeperPlayer,
  SleeperRoster,
  SleeperState,
  SleeperTransaction,
  SleeperUser,
  TrendingEntry,
  TrimmedPlayer,
  WeekStats,
} from './types'
import { fnv1a, host } from './host'
import { idbClear, idbGet, idbMeta, idbPrune, idbSet, idbTouch, type Meta } from './idbCache'
import type { Use } from './savedLeague'
import { STALE_LOCAL, removeStored } from '@/shared/lib/storage'
import { bypassSnapshotsOnce, snapshotFor, type SnapKind } from './snapshots'
import { KEEP_POSITIONS, keptPositions, playerKept, trimProjectionLines, trimSeasonGames, trimWeekStats } from './sleeperTrim'

const BASE = 'https://api.sleeper.app/v1'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

type Entry<T = unknown> = Meta & { data: T }

const memory = new Map<string, Entry>()

/**
 * How one load reads the cache, passed to each request. `stale` serves any copy however old (`usedStale` says one
 * was); `changed` says a response came back different from the copy it replaced (or had none to replace).
 * `changedKeys`, when given, collects the cache key of each such response, and `staleAt` the time each copy served
 * stale was fetched, so a background check can say what moved and how old the drawn copy was. `readAt`, when given, has
 * that time for every response read, fresh ones too. `failed`, when given,
 * collects the keys of the requests that failed. `uses`, when given, collects every response read, for a league saved
 * whole (src/data/savedLeague). `skip` picks the keys whose payload the
 * reader does not want: a fresh copy of one is left in the database, and answered with undefined. `within` is the oldest a copy
 * may be to count as fresh, where that is less than its time.
 */
export type CacheScope = {
  stale?: boolean
  usedStale: boolean
  changed: boolean
  changedKeys?: Set<string>
  staleAt?: Map<string, number>
  readAt?: Map<string, number>
  failed?: Set<string>
  uses?: Uses
  skip?: (key: string) => boolean
  within?: (key: string) => number
}
/** Responses read, by cache key: the fingerprint (null when the request failed, undefined when it has none) and the time to live. */
export type Uses = Map<string, { f: string | null | undefined; ttl: number }>
type Scope = CacheScope | null | undefined

/**
 * Notes a response read in this scope. One that is not what the scope's `uses` already had (another reader has read it
 * again since) is a change too, though this scope never saw it land.
 */
const used = (s: Scope, key: string, m: Meta | undefined, ttl: number) => {
  if (m) s?.readAt?.set(key, m.t)
  const f = m?.f
  if (!s?.uses) return
  const was = s.uses.get(key)
  if (was && was.f !== f) {
    s.changed = true
    s.changedKeys?.add(key)
  }
  s.uses.set(key, { f, ttl })
}

/** What the cache holds for `key`: memory first, then the database's metadata (no payload read). */
const known = async (key: string): Promise<Meta | undefined> => {
  const mem = memory.get(key)
  if (mem) return mem
  const m = await idbMeta(key)
  // A write that raced the read is newer: keep it.
  return memory.get(key) ?? m
}

const readData = async <T>(key: string): Promise<T | undefined> => {
  const mem = memory.get(key)
  if (mem) return mem.data as T
  const data = await idbGet<T>(key)
  return (memory.get(key)?.data as T | undefined) ?? data
}

/** A response's fingerprint: its length and a 32-bit FNV-1a hash of its text. */
const fingerprint = (text: string) => `${text.length}:${(host.hash ?? fnv1a)(text).toString(36)}`

/** Stores a response; true when it differs from the copy it replaces. Memory-only entries always count as new. */
const writeCache = (key: string, data: unknown, f: string | undefined, persist: boolean, old: Meta | undefined, at?: number) => {
  // A snapshot (src/data/snapshots) is stored as old as it is, so it expires when a read from Sleeper then would have.
  const t = at ?? Date.now()
  const same = persist && f != null && old?.f === f
  memory.set(key, { t, f, data })
  if (persist) {
    if (same) idbTouch(key, { t, f }, data)
    else idbSet(key, { t, f }, data)
  }
  return !same
}

/**
 * Whether the cache holds exactly the responses `uses` names (one that failed must still be missing); null when it does
 * not. `stale` when any is past its time or failed, so the league made from them is due a check, and `staleAt` when each of
 * the old ones was fetched; `readAt` is given that time for every one.
 */
export const usesHold = async (uses: Use[], readAt?: Map<string, number>): Promise<{ stale: boolean; staleAt: Map<string, number> } | null> => {
  const metas = await Promise.all(uses.map(([key]) => known(key)))
  const now = Date.now()
  const staleAt = new Map<string, number>()
  let stale = false
  for (let i = 0; i < uses.length; i++) {
    const [key, f, ttl] = uses[i]
    const m = metas[i]
    if ((m?.f ?? null) !== f || (f === null && m)) return null
    if (m) readAt?.set(key, m.t)
    if (m && now - m.t < ttl) continue
    stale = true
    if (m) staleAt.set(key, m.t)
  }
  return { stale, staleAt }
}

/** A week of games or moves: without one of these a league has a hole in it, not a missing extra. */
const WEEK_KEY = /\/matchups\/\d+|^tx3:/

/**
 * Uses in the form they are saved in; null when one has no fingerprint, so a league made from it cannot be checked, or a
 * week of games or moves failed, so the league is not one to open the next visit on.
 */
export const listUses = (uses: Uses): Use[] | null => {
  const out: Use[] = []
  for (const [key, { f, ttl }] of uses) {
    if (f === undefined || (f === null && WEEK_KEY.test(key))) return null
    out.push([key, f, ttl])
  }
  return out
}

/** Forgets every response. The leagues saved whole are made from them: a page clears those too (src/data/savedLeague forgetLeagues). */
export const clearFantasyCache = () => {
  // The next load reads Sleeper rather than a snapshot that may be what the user is clearing (finished weeks aside).
  bypassSnapshotsOnce()
  memory.clear()
  void idbClear()
}

/** Frees responses kept in localStorage, and entries over a week old. */
let purged = false
export const purgeStaleCache = () => {
  if (purged) return
  purged = true
  removeStored((k) => STALE_LOCAL.test(k))
  void idbPrune(Date.now() - 8 * DAY)
}

export class SleeperError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** A response and its text, which a reader with no transform fingerprints; never kept (the player dump's is 5MB). */
type Raw<T> = { raw: T; text: string }

const fetchRaw = async <T>(url: string, csv = false): Promise<Raw<T>> => {
  const res = await fetch(url, { headers: { accept: csv ? 'text/csv,text/plain' : 'application/json' } })
  if (!res.ok) throw new SleeperError(`${res.status} ${res.statusText} for ${url}`, res.status)
  const text = await res.text()
  return { raw: (csv ? text : JSON.parse(text)) as T, text }
}

/** Requests in flight by URL: two readings of one payload (a week's projections, scored and as lines) share it. */
const inflight = new Map<string, Promise<Raw<unknown>>>()
/** Responses asked for ahead of the request that reads them (a guess at what it will ask for), each read once. */
const ahead = new Map<string, Promise<Raw<unknown>>>()
const fetchShared = <T>(url: string, text = false): Promise<Raw<T>> => {
  const k = `${text ? 't' : 'j'}:${url}`
  const early = ahead.get(k) as Promise<Raw<T>> | undefined
  if (early) {
    ahead.delete(k)
    return early
  }
  let p = inflight.get(k) as Promise<Raw<T>> | undefined
  if (!p) {
    p = fetchRaw<T>(url, text).finally(() => inflight.delete(k))
    inflight.set(k, p)
  }
  return p
}

/** A loader's result that carries its response's fingerprint (cachedGet's); any other is fingerprinted from its JSON. */
class Fetched<R> {
  constructor(
    readonly data: R,
    readonly f?: string,
    /** When a snapshot's payload was fetched from Sleeper (src/data/snapshots); a read from Sleeper is now. */
    readonly at?: number,
  ) {}
}

/** Misses in flight by cache key, so two loads at once (a league and its prefetch) make one request. */
const pending = new Map<string, Promise<{ data: unknown; changed: boolean }>>()

/**
 * Serves `key` from the cache (memory, then IndexedDB) within `ttl`, else from `load`, which is stored (in memory only
 * when `persist` is false). In a stale scope any copy serves, however old.
 */
export const cached = async <R>(key: string, ttl: number, load: () => Promise<R | Fetched<R>>, persist = true, s?: Scope): Promise<R> => {
  const meta = await known(key)
  const fresh = !!meta && Date.now() - meta.t < Math.min(ttl, s?.within?.(key) ?? ttl)
  if (fresh && s?.skip?.(key)) {
    used(s, key, meta, ttl)
    return undefined as R
  }
  if (meta && (fresh || s?.stale)) {
    const data = await readData<R>(key)
    if (data !== undefined) {
      if (!memory.has(key)) memory.set(key, { ...meta, data })
      if (!fresh) {
        s!.usedStale = true
        s!.staleAt?.set(key, meta.t)
      }
      used(s, key, meta, ttl)
      return data
    }
  }
  let p = pending.get(key)
  if (!p) {
    p = load()
      .then(async (out) => {
        const got = out instanceof Fetched ? out : new Fetched(out)
        const f = got.f ?? (persist ? fingerprint(JSON.stringify(got.data) ?? '') : undefined)
        // A snapshot older than the copy held here does not replace it.
        if (got.at !== undefined && meta && meta.t > got.at) {
          const mine = await readData<R>(key)
          if (mine !== undefined) return { data: mine as unknown, changed: false }
        }
        return { data: got.data as unknown, changed: writeCache(key, got.data, f, persist, meta, got.at) }
      })
      .finally(() => pending.delete(key))
    pending.set(key, p)
  }
  let r: Awaited<typeof p>
  try {
    r = await p
  } catch (e) {
    // A check that could not read it leaves what was drawn as it was.
    if (s?.uses && !s.uses.has(key)) s.uses.set(key, { f: null, ttl })
    s?.failed?.add(key)
    throw e
  }
  used(s, key, memory.get(key) ?? meta, ttl)
  if (r.changed && s) {
    s.changed = true
    s.changedKeys?.add(key)
  }
  return r.data as R
}

/**
 * Cached GET. `ttl` in ms. Set persist=false for payloads that change by the minute. `transform` runs before caching
 * so the stored payload is already trimmed; one that depends on league settings needs its own `key`. `snap` names a
 * payload the site publishes as a snapshot (src/data/snapshots): one fresh enough for `ttl` is read from /data instead of
 * Sleeper, already cut (the transform runs on it all the same), and kept with the time it was fetched.
 */
const cachedGet = <T, R = T>(
  path: string,
  ttl: number,
  opts: { persist?: boolean; transform?: (raw: T) => R; base?: string; key?: string; text?: boolean; scope?: Scope; snap?: SnapKind; /** The transform is the snapshot's own cut and no more. */ cut?: boolean } = {},
): Promise<R> => {
  const url = (opts.base ?? BASE) + path
  return cached<R>(
    opts.key ?? url,
    ttl,
    async () => {
      const snap = opts.snap ? await snapshotFor(url, opts.snap, ttl) : null
      // Cut already, and written as this would write it.
      if (snap?.cut && opts.cut) return new Fetched(snap.raw as R, fingerprint(snap.text), snap.at)
      if (snap) return new Fetched((opts.transform ? opts.transform(snap.raw as T) : snap.raw) as R, opts.transform ? undefined : snap.hash, snap.at)
      const { raw, text } = await fetchShared<T>(url, opts.text)
      // A transform can depend on more than the body (a league's scoring): its output is what gets fingerprinted.
      return opts.transform ? opts.transform(raw) : new Fetched(raw as unknown as R, fingerprint(text))
    },
    opts.persist ?? true,
    opts.scope,
  )
}

// ---------- Documented endpoints ----------

export const getUser = (usernameOrId: string, scope?: Scope) =>
  cachedGet<SleeperUser>(`/user/${encodeURIComponent(usernameOrId)}`, 6 * HOUR, { scope })

export const getState = (scope?: Scope) => cachedGet<SleeperState>('/state/nfl', 30 * MINUTE, { scope })

export const getUserLeagues = (userId: string, season: string, scope?: Scope) =>
  cachedGet<SleeperLeague[]>(`/user/${userId}/leagues/nfl/${season}`, 30 * MINUTE, { scope })

/** A season that is over can't change. Short of the age at which every copy goes (purgeStaleCache). */
export const PAST_SEASON = 7 * DAY

export const getLeague = (leagueId: string, scope?: Scope, ttl = 30 * MINUTE) =>
  cachedGet<SleeperLeague>(`/league/${leagueId}`, ttl, { scope })

export const getRosters = (leagueId: string, scope?: Scope, ttl = 10 * MINUTE) =>
  cachedGet<SleeperRoster[]>(`/league/${leagueId}/rosters`, ttl, { scope })

export const getLeagueUsers = (leagueId: string, scope?: Scope) =>
  cachedGet<SleeperUser[]>(`/league/${leagueId}/users`, 30 * MINUTE, { scope })

/** A finished week keeps for a day, under its own key: a copy fetched mid-game never stands in for the result. */
const finalKey = (key: string, final: boolean) => (final ? `${key}:final` : key)

/**
 * A week's matchups with `points` as the commissioner left them (`custom_points`), so that a corrected score counts in every
 * record, seed and rating, and not only where somebody remembers to look for it. Sleeper sends those with a float's tail.
 * Over the cache, which keeps what was sent: a copy from before this was here reads the same.
 */
export const asRuled = (ms: SleeperMatchup[]) => (Array.isArray(ms) && ms.some((m) => m.custom_points != null) ? ms.map((m) => (m.custom_points == null ? m : { ...m, points: Math.round(m.custom_points * 100) / 100 })) : ms)

/** Past weeks are immutable so they cache for a day; the live week refreshes often. */
export const getMatchups = (leagueId: string, week: number, isPast: boolean, scope?: Scope, ttl = isPast ? DAY : 5 * MINUTE) => {
  const path = `/league/${leagueId}/matchups/${week}`
  return cachedGet<SleeperMatchup[]>(path, ttl, { key: finalKey(BASE + path, isPast), scope }).then(asRuled)
}

/**
 * The week's matchups read again while its games are on: points move each play, so memory only, and kept for less
 * than the poll's gap, so each poll reads them new and their read time is when they were fetched.
 */
export const getLiveMatchups = (leagueId: string, week: number) =>
  cachedGet<SleeperMatchup[]>(`/league/${leagueId}/matchups/${week}`, 25_000, { key: `live-matchups:${leagueId}:${week}`, persist: false }).then(asRuled)

/**
 * The league's playoff brackets. Sleeper fills them in as the playoffs go (and lays out the field from the standings
 * before), so they are read fresh while the league plays and kept a day once it is over.
 */
export const getBracket = (leagueId: string, side: 'winners' | 'losers', done: boolean, scope?: Scope) => {
  const path = `/league/${leagueId}/${side}_bracket`
  return cachedGet<SleeperBracketGame[]>(path, done ? 24 * HOUR : 5 * MINUTE, { key: finalKey(BASE + path, done), scope })
}

export const getTrendingAdds = (lookbackHours = 24, limit = 50, scope?: Scope) =>
  cachedGet<TrendingEntry[]>(`/players/nfl/trending/add?lookback_hours=${lookbackHours}&limit=${limit}`, HOUR, { scope })

export const trimPlayer = (p: SleeperPlayer): TrimmedPlayer | null => {
  const fpos = keptPositions(p)
  if (fpos.length === 0) return null
  const pos = p.position && KEEP_POSITIONS.has(p.position) ? p.position : fpos[0]
  const name = p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' ') || p.player_id
  return {
    id: p.player_id,
    name,
    pos,
    fpos,
    team: p.team ?? null,
    status: p.status ?? null,
    injury: p.injury_status ?? null,
    age: p.age ?? null,
    exp: p.years_exp ?? null,
    depth: p.depth_chart_order ?? null,
    injuryBody: p.injury_body_part ?? null,
    newsAt: p.news_updated ?? null,
    // Only when known: most players have none, and every byte of the cached copy is read back on each visit.
    ...(p.espn_id != null ? { espnId: String(p.espn_id) } : {}),
  }
}

const PLAYERS_KEY = 'players:v2'

/**
 * The full player dump is ~5MB and Sleeper asks that it be pulled at most daily.
 * We trim it to fantasy-relevant fields before caching so the kept copy is a fraction of the size.
 */
export const getPlayers = (scope?: Scope) =>
  cachedGet<Record<string, SleeperPlayer>, PlayerMap>('/players/nfl', 24 * HOUR, {
    scope,
    key: PLAYERS_KEY,
    snap: 'players',
    transform: (raw) => {
      const out: PlayerMap = {}
      for (const id of Object.keys(raw)) {
        const p = raw[id]
        // Active players plus anyone Sleeper still lists on a team: the shared cut (src/data/sleeperTrim) keeps the same.
        if (!playerKept(p)) continue
        const t = trimPlayer({ ...p, player_id: p.player_id ?? id })
        if (t) out[t.id] = t
      }
      return out
    },
  })

// ---------- Stats & projections ----------
// These are the endpoints the Sleeper app itself uses. They are not in the public
// docs, so every caller treats them as optional and degrades to matchup data.

// The cuts of a week's stats and projections live in src/data/sleeperTrim, shared with the snapshot producer.
export { trimProjectionLines, trimWeekStats }

/**
 * A completed week's stats, trimmed (trimWeekStats): a whole week as served is ~600KB, and every played week is read
 * back on each visit.
 */
export const getWeekStats = (season: string, week: number, scope?: Scope) =>
  cachedGet<WeekStats, WeekStats>(`/stats/nfl/regular/${season}/${week}`, 24 * HOUR, {
    scope,
    key: `stats2:${season}:${week}`,
    transform: trimWeekStats,
    cut: true,
    snap: 'stats',
  })

/** A league's scoring settings in a few characters (their fingerprint), for a key that must change with them. */
const sigs = new WeakMap<Record<string, number>, string>()
const scoringSig = (scoring: Record<string, number>) => {
  let sig = sigs.get(scoring)
  if (sig == null) sigs.set(scoring, (sig = fingerprint(JSON.stringify(scoring ?? {})).split(':')[1]))
  return sig
}

/** How long a week's projections keep: a week already played is frozen, the next week or two move with each report. */
const projTtl = (final: boolean, near: boolean) => (final ? 7 * DAY : near ? 3 * HOUR : 12 * HOUR)

/**
 * A week's projection lines for every league at once (the raw payload is ~650KB, read once per season and week however
 * many leagues score it). A week already played is kept under its own key for a week and persisted, so it is never
 * downloaded again for another league; a week ahead lives in memory, since each league keeps its own small scored copy.
 */
const projLinesKey = (season: string, week: number, final: boolean) => `proj-all:${season}:${week}${final ? ':final' : ''}`
const getProjectionLines = (season: string, week: number, ttl: number, final: boolean) =>
  cachedGet<WeekStats, WeekStats>(`/projections/nfl/regular/${season}/${week}`, ttl, {
    key: projLinesKey(season, week, final),
    persist: final,
    transform: trimProjectionLines,
    cut: true,
    snap: 'proj',
  })

/** The same read ahead of the leagues that will score it: `near` and `final` as in getScoredProjections. */
export const readProjections = (season: string, week: number, near: boolean, final = false) => getProjectionLines(season, week, projTtl(final, near), final)

/**
 * When the lines a derived copy was made from were fetched from Sleeper (a snapshot's can be hours old): the derived
 * copy is kept with that time, so it is never fresher than its source.
 */
const linesTime = (season: string, week: number, final: boolean) => memory.get(projLinesKey(season, week, final))?.t

/**
 * A week of projections reduced to one league-scored number per player.
 *
 * The raw payload is ~650KB of mostly-empty rows; scored and filtered it is
 * ~20KB, which is what makes a multi-week horizon cacheable. Sleeper keeps
 * these current: a player ruled out projects 0 for that week, and a bye week
 * projects 0, so a horizon built from them prices availability automatically.
 *
 * Do not substitute `/projections/nfl/regular/{season}` (no week). That
 * endpoint is a frozen preseason full-season projection: as of week 2 of 2026
 * it still had Sam Darnold at 250 points while he was ruled out.
 */
export const getScoredProjections = (
  leagueId: string,
  season: string,
  week: number,
  scoring: Record<string, number>,
  /** The next week or two move with every injury report; later ones barely move. */
  near = true,
  scope?: Scope,
  /** The week has been played: its projections are frozen, kept for days. */
  final = false,
) => {
  const ttl = projTtl(final, near)
  // The scoring is in the key: a played week keeps for days, and a change to the league's settings must show at once.
  return cached<Record<string, number>>(
    `scored-proj3:${leagueId}:${season}:${week}:${scoringSig(scoring)}${final ? ':final' : ''}`,
    ttl,
    async () => {
      // Not in the scope: what counts as a change is this league's scored copy, not a line nobody here scores.
      const lines = await getProjectionLines(season, week, ttl, final)
      const out: Record<string, number> = {}
      for (const id of Object.keys(lines)) {
        const pts = scoreProjectionLine(lines[id], scoring)
        if (pts) out[id] = pts
      }
      return new Fetched(out, undefined, linesTime(season, week, final))
    },
    true,
    scope,
  )
}

/**
 * The NFL schedule, one row per game. Not in the documented API (and not under
 * /v1), but it is what the Sleeper app itself loads. Byes are the weeks a team
 * is missing from it.
 */
export const getSchedule = (season: string, scope?: Scope) =>
  // Short-lived: the rows carry each game's status, which Gameday reads to know what is final.
  cachedGet<ScheduleGame[]>(`/schedule/nfl/regular/${season}`, 20 * MINUTE, { base: 'https://api.sleeper.app', scope })

/** Where a week's live replies are, for a reader that fetches them itself (src/native). */
export const liveUrls = (leagueId: string, season: string, week: number) => ({
  schedule: `https://api.sleeper.app/schedule/nfl/regular/${season}`,
  stats: `${BASE}/stats/nfl/regular/${season}/${week}`,
  matchups: `${BASE}/league/${leagueId}/matchups/${week}`,
})

/** The schedule read again while games are on, for each game's status: memory only, kept for less than the poll's gap. */
export const getLiveSchedule = (season: string) =>
  cachedGet<ScheduleGame[]>(`/schedule/nfl/regular/${season}`, 25_000, { base: 'https://api.sleeper.app', key: `live-schedule:${season}`, persist: false })

/**
 * Games played per player across a whole regular season, from the season-total
 * stat line (~1.2MB) reduced to one number per player. A finished season never
 * changes, so it caches for a week.
 */
export const getSeasonGamesPlayed = (season: string, scope?: Scope) =>
  cachedGet<WeekStats, Record<string, number>>(`/stats/nfl/regular/${season}`, 7 * 24 * HOUR, {
    scope,
    key: `season-gp:${season}`,
    snap: 'gp',
    // The snapshot is the season cut to each player's games (trimSeasonGames): the same cut, then one number each.
    transform: (raw) => {
      const out: Record<string, number> = {}
      const cut = trimSeasonGames(raw)
      for (const id of Object.keys(cut)) {
        const gp = cut[id]?.gp
        if (gp) out[id] = gp
      }
      return out
    },
  })

type RawTransaction = {
  type: string
  status: string
  roster_ids?: number[] | null
  adds?: Record<string, number> | null
  drops?: Record<string, number> | null
  draft_picks?: unknown[] | null
  created?: number
  status_updated?: number
  leg?: number
  settings?: { waiver_bid?: number } | null
  waiver_budget?: { sender: number; receiver: number; amount: number }[] | null
}

/**
 * One week's transactions: trades, waiver claims, free-agent pickups. Small,
 * and a finished week never changes, so past weeks cache for a day.
 */
export const getTransactions = (leagueId: string, week: number, isPast: boolean, scope?: Scope, ttl = isPast ? DAY : 10 * MINUTE) =>
  cachedGet<RawTransaction[], SleeperTransaction[]>(`/league/${leagueId}/transactions/${week}`, ttl, {
    scope,
    key: finalKey(`tx3:${leagueId}:${week}`, isPast),
    transform: (raw) =>
      (Array.isArray(raw) ? raw : []).map((t) => ({
        type: t.type,
        status: t.status,
        roster_ids: t.roster_ids ?? [],
        adds: t.adds ?? null,
        drops: t.drops ?? null,
        picks: t.draft_picks?.length ?? 0,
        created: t.created ?? 0,
        processed: t.status_updated ?? t.created ?? 0,
        leg: t.leg ?? week,
        bid: t.settings?.waiver_bid ?? null,
        faab: t.waiver_budget?.length ? t.waiver_budget : null,
      })),
  })

/**
 * One week of projected stat lines, kept only for players with a real share
 * of the week (2+ PPR points), so the cached copy is a few dozen KB rather
 * than the raw ~650KB. Feeds the prop-line scoring, which needs the
 * categories the lines do not price (fumbles, two-pointers, bonuses).
 */
export const getWeekStatLines = (season: string, week: number, scope?: Scope) =>
  cached<WeekStats>(
    `proj-lines2:${season}:${week}`,
    3 * HOUR,
    async () => {
      const raw = await getProjectionLines(season, week, 3 * HOUR, false)
      const out: WeekStats = {}
      for (const id of Object.keys(raw)) if ((raw[id]?.pts_ppr ?? 0) >= 2 || (raw[id]?.fgm ?? 0) > 0) out[id] = raw[id]
      return new Fetched(out, undefined, linesTime(season, week, false))
    },
    true,
    scope,
  )

/** The stat keys a box-score line is written from. A line keeps what its league scores too, and the rest of Sleeper's ~150 per player stay behind. */
const BOX_KEYS = [
  'gp', 'off_snp', 'tm_off_snp',
  'pass_cmp', 'pass_att', 'pass_yd', 'pass_td', 'pass_int', 'pass_sack',
  'rush_att', 'rush_yd', 'rush_td', 'rec_tgt', 'rec', 'rec_yd', 'rec_td', 'fum_lost',
  'fgm', 'fga', 'fgm_lng', 'xpm', 'xpa',
  'pts_allow', 'yds_allow', 'sack', 'int', 'fum_rec', 'def_td', 'def_st_td', 'safe',
  'idp_tkl', 'idp_sack', 'idp_int',
]

/** Keys whose zero is a fact worth keeping: a shutout is a defense's best line, not a missing one. */
const ZERO_KEYS = new Set(['pts_allow'])

/** One week as played: each player's points in this league's scoring, and his box score. */
export type WeekActuals = { pts: Record<string, number>; lines: WeekStats }

/** A week of Sleeper's raw stats, scored with the league's settings and cut to the box-score keys and the ones that scored. */
export const weekActuals = (raw: WeekStats | null, scoring: Record<string, number>): WeekActuals => {
  const out: WeekActuals = { pts: {}, lines: {} }
  const scored = Object.keys(scoring).filter((k) => scoring[k])
  for (const id of Object.keys(raw ?? {})) {
    const s = raw![id]
    if (!s || id.startsWith('TEAM_')) continue
    const line: Record<string, number> = {}
    for (const k of BOX_KEYS) if (s[k] || (s[k] === 0 && ZERO_KEYS.has(k))) line[k] = s[k]
    const def = /^[A-Z]{2,3}$/.test(id)
    if (!def && !line.gp && Object.keys(line).length === 0) continue
    // A field goal scored by its distance, or a bonus: what each part of the line was worth is worked out from these.
    for (const k of scored) if (s[k]) line[k] = s[k]
    out.lines[id] = line
    out.pts[id] = scoreStatLine(s, scoring)
  }
  return out
}

/**
 * What each player actually did in a week, from the same stats feed the value model reads, which Sleeper fills in
 * as games are played. Scored here with the league's settings (so bench players and free agents have a number too),
 * then cut to the box-score keys and the ones that scored: a whole week's raw payload is ~600KB, this is a small fraction of it. Team
 * defenses are kept whatever they did, since their points allowed are the game's score.
 *
 * A week still being played is a snapshot: it lives under the live poll's gap, in memory only. Once the week is
 * settled (src/engine/liveWeek weekSettled) it is read again under its own key and kept for a day, so a mid-game copy
 * can never stand in for the result.
 */
export const getWeekActuals = (leagueId: string, season: string, week: number, scoring: Record<string, number>, isPast: boolean) =>
  cachedGet<WeekStats, WeekActuals>(`/stats/nfl/regular/${season}/${week}`, isPast ? 24 * HOUR : 25_000, {
    // Every player with a line has points, zero included, so a zero is a reading and not a gap.
    key: `actuals3:${leagueId}:${season}:${week}${isPast ? ':final' : ':live'}`,
    persist: isPast,
    transform: (raw) => weekActuals(raw, scoring),
  })

// ---------- Market lines ----------

/**
 * Sleeper's prop board for the NFL, reduced to two-sided player props before
 * caching. About 100KB gzipped; Sleeper's CDN caches it for 30 seconds, and
 * this page reads it at most every 20 minutes.
 */
export const getLines = <R>(transform: (raw: unknown) => R, scope?: Scope) =>
  cachedGet<unknown, R>('/lines/available?sports%5B%5D=nfl', 20 * MINUTE, { base: 'https://api.sleeper.app', key: 'lines:nfl', transform, scope })

// ---------- Outside rankings ----------

/**
 * FantasyPros expert consensus rankings (ECR), as mirrored weekly by the
 * open-source DynastyProcess data repo on GitHub. One ~900KB CSV a day, read
 * from GitHub's raw CDN (CORS-open, no key, generous limits), reduced to the
 * redraft and weekly offensive pages and cached for twelve hours. Nothing here
 * calls FantasyPros itself, so there is no scraping and nothing to get blocked.
 */
const CONSENSUS_URL = 'https://raw.githubusercontent.com/dynastyprocess/data/master/files/db_fpecr_latest.csv'
export const getConsensusCsv = <R>(transform: (csv: string) => R, scope?: Scope) =>
  cachedGet<string, R>('', 12 * HOUR, { base: CONSENSUS_URL, key: 'consensus:fpecr', text: true, transform, scope })

type RawDraft = { draft_id: string; type?: string; status?: string; start_time?: number | null }
type RawPick = { player_id?: string | null; pick_no?: number; metadata?: { amount?: string | number } | null }

/**
 * Where each player went in the league's draft, for the reputation half of a trade price: managers anchor on what
 * they paid. The latest finished draft counts; no draft (or one that failed to load) is simply no signal. A
 * completed draft never changes, so it caches for a day.
 */
export const getDraftBoard = async (leagueId: string, scope?: Scope, guess?: string | null): Promise<DraftBoard | null> => {
  // The league names its own draft, which is the latest as a rule: its picks go out alongside the list of drafts rather
  // than after it, when they are not in the cache. Read only if the list agrees; a wrong guess costs one request.
  if (guess && !(await known(`draft:${guess}`))) {
    const k = `j:${BASE}/draft/${guess}/picks`
    if (!ahead.has(k)) {
      const p = fetchRaw<unknown>(`${BASE}/draft/${guess}/picks`)
      p.catch(() => {})
      ahead.set(k, p)
      // Let go of it if nothing reads it soon.
      setTimeout(() => ahead.get(k) === p && ahead.delete(k), 60_000)
    }
  }
  const drafts = await cachedGet<RawDraft[], { id: string; type: string; at: number }[]>(`/league/${leagueId}/drafts`, 6 * HOUR, {
    scope,
    key: `drafts:${leagueId}`,
    transform: (raw) =>
      (Array.isArray(raw) ? raw : [])
        .filter((d) => d.status === 'complete')
        .map((d) => ({ id: d.draft_id, type: d.type ?? 'snake', at: d.start_time ?? 0 })),
  })
  const latest = [...drafts].sort((a, b) => b.at - a.at)[0]
  if (!latest) return null
  return cachedGet<RawPick[], DraftBoard>(`/draft/${latest.id}/picks`, 24 * HOUR, {
    key: `draft:${latest.id}`,
    transform: (raw) => draftBoard(Array.isArray(raw) ? raw : [], latest.type),
    scope,
  })
}

/** Picks to an overall order: pick number, or for an auction the price paid, dearest first. */
export const draftBoard = (picks: RawPick[], type: string): DraftBoard => {
  const made = picks.filter((p) => p.player_id)
  const price = (p: RawPick) => Number(p.metadata?.amount)
  const auction = type === 'auction' && made.length > 0 && made.every((p) => Number.isFinite(price(p)))
  const ordered = [...made].sort((a, b) => (auction ? price(b) - price(a) || (a.pick_no ?? 0) - (b.pick_no ?? 0) : (a.pick_no ?? 0) - (b.pick_no ?? 0)))
  const rank: Record<string, number> = {}
  ordered.forEach((p, i) => {
    rank[p.player_id!] ??= i + 1
  })
  return { type, rank, picks: made.length }
}
