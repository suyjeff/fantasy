// Pricing a deal for every side, and each other manager's read of theirs: what the builder, the dock, a trade card and
// the comparison all show.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import type { AcceptRead, Offer } from './behavior'
import { dealActive, readDeal, rostersOf, type Deal, type DealRead, type DealSide } from './deal'
import type { TradeSides } from './forecast'
import type { Models } from './models'
import { applyTrade } from './trades'

export type DealPricing = {
  /** The deal the figures are for: a beat behind the newest one while that is priced. */
  deal: Deal
  read: DealRead | null
  /** How each other team's manager would read their side, by roster. */
  accept: Record<number, AcceptRead>
  /** Every other team saying yes, taken as independent; null until there is something to say yes to. */
  odds: number | null
  /** The figures are for an older deal while the newest one is priced. */
  stale: boolean
  /** Nothing to price against: no weeks left to project. The deal can still be put together, just not read. */
  unpriced: boolean
}

/** What a deal is priced on. FAAB only where trades can carry it (not ESPN): otherwise the money is never priced. */
export const dealEnv = (
  data: Pick<LeagueData, 'players' | 'horizon' | 'tradeFaab'>,
  { slots, horizonReplacement: floor, capacity, horizon, tradeMarket, currency, teams }: Pick<Analysis, 'slots' | 'horizonReplacement' | 'capacity' | 'horizon' | 'tradeMarket' | 'currency' | 'teams'>,
  { faab }: Pick<Models, 'faab'>,
) => ({ slots, players: data.players, horizon: data.horizon, floor, capacity, pts: horizon.perWeek, tradeMarket, rosters: rostersOf({ teams }), currency, faab: data.tradeFaab ? faab : null })
export type DealEnv = ReturnType<typeof dealEnv>

/** Prices already worked out, per deal, for the league data they were priced on: reopening a trade, or a minimized
 * one showing its figure, never prices the same deal twice. */
const priced = new WeakMap<Deal, { on: object; faab: object | null; read: DealRead | null }>()

/** A side's figure, read first everywhere: its lineup, plus its FAAB where some moves. */
export const headline = (side: DealSide | undefined) => side?.net.mid ?? null

/** A pricer for deals on one league: each priced once and kept (the `priced` cache), however many places show it. */
export const dealReader = (env: DealEnv) => {
  const read = (deal: Deal): DealRead | null => {
    if (!env.horizon.length || !dealActive(deal)) return null
    // Kept against the trade-value table, as the trade search is (src/engine/search): built with everything a deal is
    // priced on, so new with new league data. The FAAB read is its own model.
    const hit = priced.get(deal)
    if (hit && hit.on === env.tradeMarket && hit.faab === env.faab) return hit.read
    const out = readDeal(deal, env)
    priced.set(deal, { on: env.tradeMarket, faab: env.faab, read: out })
    return out
  }
  return { read }
}
export type DealReader = ReturnType<typeof dealReader>

/**
 * Each other manager's read of their side, and the odds that every one of them says yes (taken as independent), with
 * your grades applied, as the trade cards show it.
 */
export const acceptOf = (read: DealRead | null, me: number, tradeRead: (idea: Offer, graded?: boolean) => AcceptRead) => {
  const accept: Record<number, AcceptRead> = {}
  if (!read) return { accept, odds: null }
  for (const s of read.sides) {
    if (s.rosterId === me || (!s.receives.length && !s.sends.length && !s.faab)) continue
    // Lineup alone in `theirGain`: the read counts the FAAB once, in what the deal is worth to them, the way it counts a
    // suggestion's sweetener, so a deal reads the same here as on its card.
    accept[s.rosterId] = tradeRead({ partnerId: s.rosterId, give: s.receives, get: s.sends, theirGain: s.lineup, valueAsk: s.ask, faab: s.faab }, true)
  }
  const reads = Object.values(accept)
  return { accept, odds: reads.length ? reads.reduce((a, r) => a * (r.index / 100), 1) : null }
}

/** Both rosters after a two-team trade, each side cutting its weakest if it ends up over the limit. */
export const tradeSides = (analysis: Pick<Analysis, 'myRosterId' | 'teamById' | 'horizon' | 'capacity'>, partner: number, give: string[], get: string[]): TradeSides | null => {
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const them = analysis.teamById[partner]
  if (!me || !them) return null
  const pts = analysis.horizon.perWeek
  return {
    me: me.rosterId,
    partner: them.rosterId,
    myRoster: applyTrade(me.players, give, get, analysis.capacity, pts),
    theirRoster: applyTrade(them.players, get, give, analysis.capacity, pts),
  }
}

/** What a trade's leverage (playoff odds before and after) is kept by. */
export const leverageKey = (trade: TradeSides) => `${trade.me}:${[...trade.myRoster].sort().join(',')}|${trade.partner}:${[...trade.theirRoster].sort().join(',')}`
