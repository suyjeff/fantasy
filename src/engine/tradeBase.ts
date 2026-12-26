// What the trade search is run on: an analysis and its league, as the search reads them. Apart from src/engine/search,
// which shares and schedules the searches on the page, so the engine's worker can run the same one.

import type { Analysis } from './analysis'
import { roomPrices } from './consensus'
import { formFactors } from './momentum'
import { findTradesSteps, type TradeConfig, type TradeIdea } from './trades'
import type { LeagueData } from '@/data/loadLeague'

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

/** The trade search for an analysis and a full config, in steps; no team of yours, no ideas. `found` hears of the list as it grows. */
export function* tradeSteps(data: LeagueData, analysis: Analysis, config: TradeConfig, found?: (sofar: TradeIdea[]) => void): Generator<void, TradeIdea[]> {
  const base = tradeBase(data, analysis)
  if (!base) return []
  const others = analysis.teams.filter((t) => t.rosterId !== analysis.myRosterId).map((t) => ({ rosterId: t.rosterId, players: t.players }))
  return yield* findTradesSteps({ ...base, others, config, found })
}
