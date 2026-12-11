// One trade search per analysis and config, shared by every view that wants it.
// The search takes a few hundred milliseconds; the dashboard widget and the
// Trades page asking for the same thing should pay for it once.

import type { Analysis } from './analysis'
import { DEFAULT_TRADE_CONFIG, findTargets, findTrades, SUGGESTED_TRADE_CONFIG, type TradeConfig, type TradeIdea, type TradeTarget } from './trades'
import { targetPackages } from './tradeFor'
import { formFactors } from './momentum'
import { roomPrices } from './consensus'
import type { LeagueData } from './useLeagueData'

// Keyed on the market-value table, which keeps its identity across composite
// weight changes (see withWeights) but is rebuilt whenever prices can move.
const cache = new WeakMap<Record<string, number>, Map<string, Searched>>()

export const tradeBase = (data: LeagueData, analysis: Analysis, rosterId: number | null = analysis.myRosterId) => {
  const me = rosterId != null ? analysis.teamById[rosterId] : null
  if (!me) return null
  return {
    slots: analysis.slots,
    players: data.players,
    horizon: data.horizon,
    pts: analysis.horizon.perWeek,
    me: { rosterId: me.rosterId, players: me.players },
    capacity: analysis.capacity,
    /** The model's own value: what waiver and target lists show. */
    market: analysis.market,
    /** What players fetch in a trade: the market blended with reputation (see currency.ts). Deals are priced on this. */
    tradeMarket: analysis.tradeMarket,
    currency: analysis.currency,
    floor: analysis.horizonReplacement,
    /** Recent form's move in a player's price: buy-lows and sell-highs climb the suggestions (see momentum.ts). */
    form: formFactors(analysis.form),
    /** The room's prices, as the trade read has them: no suggestion reads as hopeless on them (see trades.ts). */
    perceived: data.consensus ? roomPrices(data.consensus, analysis.market) : null,
  }
}

type Searched = { ideas: TradeIdea[]; ms: number }

/** The full effective config and its key, so callers that spell out a default share the entry. */
const configKey = (config: Partial<TradeConfig>) => {
  const full: TradeConfig = { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG, ...config }
  return { full, key: JSON.stringify(full) }
}
const DEFAULT_KEY = configKey({})

/**
 * The trade search for this analysis and config, run once and shared. `cachedOnly` answers only from what has been
 * run already (undefined when it has not), so a view can tell whether it must wait.
 */
export function searchTrades(data: LeagueData, analysis: Analysis, config: Partial<TradeConfig> | undefined, opts: { cachedOnly: true }): Searched | undefined
export function searchTrades(data: LeagueData, analysis: Analysis, config?: Partial<TradeConfig>, opts?: { cachedOnly?: false }): Searched
export function searchTrades(data: LeagueData, analysis: Analysis, config: Partial<TradeConfig> = {}, opts: { cachedOnly?: boolean } = {}): Searched | undefined {
  const { full, key } = Object.keys(config).length ? configKey(config) : DEFAULT_KEY
  let byConfig = cache.get(analysis.market)
  if (!byConfig) cache.set(analysis.market, (byConfig = new Map()))
  const hit = byConfig.get(key)
  if (hit || opts.cachedOnly) return hit
  const base = tradeBase(data, analysis)
  if (!base) return { ideas: [] as TradeIdea[], ms: 0 }
  const others = analysis.teams.filter((t) => t.rosterId !== analysis.myRosterId).map((t) => ({ rosterId: t.rosterId, players: t.players }))
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const ideas = findTrades({ ...base, others, config: full })
  const out = { ideas, ms: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0 }
  byConfig.set(key, out)
  return out
}

// Deals for one player, per analysis: the sheet that offers them can be opened, closed and opened again for free.
const forCache = new WeakMap<Record<string, number>, Map<string, TradeIdea[]>>()

/**
 * Every deal priced for one player on another roster (lib/tradeFor targetPackages): the trade search's deals that land
 * him, and the one- and two-player packages from your roster built around him. `cachedOnly` answers only from what
 * has been worked out already (undefined when it has not), so a view can tell whether it must wait.
 */
export function tradeForIdeas(data: LeagueData, analysis: Analysis, target: string, opts: { cachedOnly: true }): TradeIdea[] | undefined
export function tradeForIdeas(data: LeagueData, analysis: Analysis, target: string, opts?: { cachedOnly?: false }): TradeIdea[]
export function tradeForIdeas(data: LeagueData, analysis: Analysis, target: string, opts: { cachedOnly?: boolean } = {}): TradeIdea[] | undefined {
  const owner = analysis.rosteredBy[target]
  const key = `${target}:${owner ?? ''}`
  let byTarget = forCache.get(analysis.market)
  if (!byTarget) forCache.set(analysis.market, (byTarget = new Map()))
  const hit = byTarget.get(key)
  if (hit || opts.cachedOnly) return hit
  const base = tradeBase(data, analysis)
  const partner = owner != null ? analysis.teamById[owner] : null
  const ideas =
    !base || !partner || owner === analysis.myRosterId
      ? []
      : targetPackages({ ...base, partner: { rosterId: partner.rosterId, players: partner.players }, target, searched: searchTrades(data, analysis).ideas })
  byTarget.set(key, ideas)
  return ideas
}

/**
 * Free agents who would start for you (or for `rosterId`), best first, with the cut the add
 * forces already priced in. Only the top of the pool by expected points is
 * solved, which is where every useful add lives.
 */
export const waiverTargets = (data: LeagueData, analysis: Analysis, opts: { pool?: number; limit?: number; weeks?: number[]; rosterId?: number } = {}): TradeTarget[] => {
  const rid = opts.rosterId ?? analysis.myRosterId
  if (rid == null || !data.horizon.length) return []
  // Only the weeks asked for (in the playoffs, the ones you still play): a pickup is worth what he adds to those.
  const horizon = opts.weeks ? data.horizon.filter((h) => opts.weeks!.includes(h.week)) : data.horizon
  if (!horizon.length) return []
  const perWeek = opts.weeks ? meanPts(horizon) : analysis.horizon.perWeek
  const fa = Object.keys(perWeek)
    .filter((id) => data.players[id] && analysis.rosteredBy[id] == null)
    .sort((a, b) => perWeek[b] - perWeek[a])
    .slice(0, opts.pool ?? 150)
  const base = tradeBase(data, analysis, rid)
  return base ? findTargets({ ...base, horizon, pts: perWeek, others: [], rosteredBy: analysis.rosteredBy, freeAgents: fa, limit: opts.limit ?? 40 }) : []
}

/** Each player's mean points over some weeks (a week he has no projection counts as zero). */
const meanPts = (horizon: LeagueData['horizon']) => {
  const out: Record<string, number> = {}
  for (const h of horizon) for (const [id, p] of Object.entries(h.pts)) out[id] = (out[id] ?? 0) + p / horizon.length
  return out
}
