// The cuts made to Sleeper's heavy payloads, shared by the app (src/data/sleeper.ts, src/data/scoring.ts, src/data/lines.ts) and the
// snapshot producer (scripts/snapshot/build.mts), so the two cannot drift. Each cut keeps Sleeper's own shape and is
// idempotent: the app runs it again on whatever it is served, so a snapshot (/data, already cut) and a raw payload
// from Sleeper come out the same.
//
// No imports: the producer runs this file under Node as it is.

/** Bump when a cut changes what it keeps. Cuts only ever grow, so an app on this version reads a snapshot cut at this
 * version or an older one; it reads Sleeper itself for a snapshot cut ahead of it. */
export const TRIM_VERSION = 1

/** Raw weekly stat line keyed by Sleeper stat name (pass_yd, rec, pts_ppr, gp, ...). */
export type StatLine = Record<string, number>
export type WeekStats = Record<string, StatLine>

// ---------- Players ----------

/** The player dump's fields the app reads (src/data/sleeper trimPlayer); the other ~40 stay behind. */
export type RawPlayer = {
  player_id?: string
  first_name?: string
  last_name?: string
  full_name?: string
  position?: string | null
  fantasy_positions?: string[] | null
  team?: string | null
  status?: string | null
  injury_status?: string | null
  age?: number | null
  years_exp?: number | null
  depth_chart_order?: number | null
  injury_body_part?: string | null
  /** When Sleeper last attached news to the player, ms since epoch. */
  news_updated?: number | null
  /** The same player's id on ESPN, when Sleeper knows it. ESPN leagues map their rosters through it. */
  espn_id?: number | string | null
  active?: boolean
}

const PLAYER_FIELDS = [
  'player_id',
  'first_name',
  'last_name',
  'full_name',
  'position',
  'fantasy_positions',
  'team',
  'status',
  'injury_status',
  'age',
  'years_exp',
  'depth_chart_order',
  'injury_body_part',
  'news_updated',
  'espn_id',
] as const satisfies readonly (keyof RawPlayer)[]

export const KEEP_POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB'])

/** The fantasy positions the app keeps for a player: none means he is not kept. */
export const keptPositions = (p: RawPlayer): string[] => (p.fantasy_positions ?? (p.position ? [p.position] : [])).filter((x) => KEEP_POSITIONS.has(x))

/** Active players, plus anyone Sleeper still lists on a team, at a position the app keeps. */
export const playerKept = (p: RawPlayer | null | undefined): p is RawPlayer => !!p && !(p.active === false && !p.team) && keptPositions(p).length > 0

/**
 * The ~15MB player dump cut to the players the app keeps and the fields it reads, still keyed and shaped as Sleeper
 * serves it. A field that is null or absent is left out: the app reads both the same.
 */
export const trimPlayers = (raw: unknown): Record<string, RawPlayer> => {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, RawPlayer | null>
  const out: Record<string, RawPlayer> = {}
  for (const id of Object.keys(src)) {
    const p = src[id]
    if (!playerKept(p)) continue
    const line: Record<string, unknown> = { player_id: p.player_id ?? id }
    for (const k of PLAYER_FIELDS) if (p[k] != null) line[k] = p[k]
    if (p.active === false) line.active = false
    out[id] = line as RawPlayer
  }
  return out
}

// ---------- Week stats ----------

/**
 * Keys Sleeper emits for players who were merely on an active roster. They say nothing about whether the player took a
 * snap, so they cannot stand in for a counting stat. `/stats/nfl/regular/2026/1` carries 629 such metadata-only lines
 * inside the fantasy-relevant player set alone.
 */
const ROSTER_ONLY_KEYS = new Set(['gms_active', 'gp', 'gs', 'tm_def_snp', 'tm_off_snp', 'tm_st_snp'])
const ROSTER_ONLY_PREFIXES = ['pts_', 'pos_rank_', 'rank_']
const isRosterOnly = (key: string) => ROSTER_ONLY_KEYS.has(key) || ROSTER_ONLY_PREFIXES.some((p) => key.startsWith(p))

/** `test`, asked once of each key: a week has a few hundred, each on thousands of lines. */
const byKey = (test: (key: string) => boolean) => {
  const known = new Map<string, boolean>()
  return (key: string): boolean => {
    let is = known.get(key)
    if (is === undefined) known.set(key, (is = test(key)))
    return is
  }
}

/** A player "played" if Sleeper logged a game for them or they posted a counting stat. */
export const statLinePlayed = (stats: StatLine | undefined | null): boolean => {
  if (!stats) return false
  if (typeof stats.gp === 'number') return stats.gp > 0
  return Object.keys(stats).some((k) => !isRosterOnly(k) && stats[k] !== 0)
}

/**
 * Stat keys nothing here reads and no league scores: ranks, Sleeper's own point totals in its stock formats, rates
 * and longest plays (a league scores counts and yards, never a ratio or a longest), split-half yardage, snap counts
 * other than offense (usage reads offense alone), and roster bookkeeping. Every other key is kept, so whatever a
 * league's settings score reads the same number it would from the raw line.
 */
const UNREAD_STAT = /^(pos_rank_|rank_|fan_pts_allow|h1_|q1_)|_(pct|lng|ypa|ypr|ypt|ypc|per_play)$|^(pts_(ppr|std|half_ppr|idp)|pass_rtg|gms_active|gs|tm_def_snp|tm_st_snp|def_snp|st_snp)$/
const isUnreadStat = byKey((k) => UNREAD_STAT.test(k))

/**
 * A week of stats cut to what the value model reads (src/data/loadLeague pointsFromStats, currentSeasonGames, and
 * src/engine/context usageFromStats): only lines of players who played (statLinePlayed), only their non-zero values, and
 * none of the keys above. Points, games played and usage come out exactly as from the raw payload, for any league's
 * scoring. A line with no games-played count keeps every non-zero value, since whether it counts as played then rests
 * on all of them.
 */
export const trimWeekStats = (raw: WeekStats): WeekStats => {
  const out: WeekStats = {}
  for (const id of Object.keys(raw ?? {})) {
    const s = raw[id]
    if (!s || !statLinePlayed(s)) continue
    const keepAll = typeof s.gp !== 'number'
    const line: StatLine = {}
    for (const k of Object.keys(s)) {
      const v = s[k]
      if (v && (keepAll || !isUnreadStat(k))) line[k] = v
    }
    out[id] = line
  }
  return out
}

/** A whole season's stat lines cut to the games-played count, the one number the app reads from them. */
export const trimSeasonGames = (raw: WeekStats): WeekStats => {
  const out: WeekStats = {}
  for (const id of Object.keys(raw ?? {})) {
    const gp = raw[id]?.gp
    if (gp) out[id] = { gp }
  }
  return out
}

// ---------- Projections ----------

/** Keys of a projection line nothing reads: average draft position, preseason. */
const UNREAD_PROJ = /^(pos_)?adp_/
const isUnreadProj = byKey((k) => UNREAD_PROJ.test(k))

/**
 * A week of projection lines as every league reads them: players with nothing projected (most of the ~9,000 rows)
 * dropped, and the draft-position keys. Zeros are kept: deriving a line to a league's keys (src/data/scoring) and the prop
 * split (src/data/lines) read whether a key is there.
 */
export const trimProjectionLines = (raw: WeekStats): WeekStats => {
  const out: WeekStats = {}
  for (const id of Object.keys(raw ?? {})) {
    const s = raw[id]
    if (!s) continue
    let any = false
    const line: StatLine = {}
    for (const k of Object.keys(s)) {
      const v = s[k]
      if (v === undefined || isUnreadProj(k)) continue
      line[k] = v
      // A total allowed fills its bucket (src/data/scoring deriveProjectionLine) even at zero.
      if (v || ((k === 'pts_allow' || k === 'yds_allow') && v != null)) any = true
    }
    if (any) out[id] = line
  }
  return out
}

// ---------- Prop board ----------

export type RawLine = {
  sport?: string
  subject_type?: string
  subject_id?: string
  game_id?: string
  wager_type?: string
  game_status?: string
  options?: { outcome?: string; outcome_value?: number; payout_multiplier?: string | number }[]
}

/** A prop the app prices (src/data/lines reduceLines): an NFL player's, not yet under way. */
export const lineKept = (x: RawLine | null | undefined): x is RawLine & { subject_id: string; wager_type: string } =>
  !!x && x.sport === 'nfl' && x.subject_type === 'player' && !!x.subject_id && !!x.wager_type && (!x.game_status || x.game_status === 'pre_game')

/** The ~3MB prop board cut to the props the app prices and the fields it reads from them. */
const trimLines = (raw: unknown): RawLine[] => {
  const out: RawLine[] = []
  for (const x of (Array.isArray(raw) ? raw : []) as (RawLine | null)[]) {
    if (!lineKept(x)) continue
    const line: RawLine = { sport: x.sport, subject_type: x.subject_type, subject_id: x.subject_id, wager_type: x.wager_type }
    if (x.game_id != null) line.game_id = x.game_id
    if (x.game_status != null) line.game_status = x.game_status
    line.options = (x.options ?? []).map((o) => ({ outcome: o?.outcome, outcome_value: o?.outcome_value, payout_multiplier: o?.payout_multiplier }))
    out.push(line)
  }
  return out
}

// ---------- By name ----------

/** Each cut by its name, as the snapshot manifest records it. */
export const TRIMS = {
  players: trimPlayers,
  stats: (raw: unknown) => trimWeekStats((raw ?? {}) as WeekStats),
  gp: (raw: unknown) => trimSeasonGames((raw ?? {}) as WeekStats),
  proj: (raw: unknown) => trimProjectionLines((raw ?? {}) as WeekStats),
  lines: trimLines,
} satisfies Record<string, (raw: unknown) => unknown>

export type TrimName = keyof typeof TRIMS
