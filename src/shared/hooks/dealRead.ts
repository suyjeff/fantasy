import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { AcceptRead } from '@/engine/behavior'
import { dealActive, readDeal, rostersOf, type Deal, type DealRead, type DealSide } from '@/engine/deal'
import type { TradeIdea } from '@/engine/trades'
import { useFantasy, useTradeRead } from '@/shared/store/fantasy'

// Pricing a deal for every side, apart from the trade builder (src/features/trades/TradeBuilder) so what only shows a deal's
// figure (a minimized trade, a share button, Assistant GM's trade card) does not load the builder with it.

export type DealUpdate = (fn: (d: Deal) => Deal) => void

export type DealPricing = {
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

/** Prices already worked out, per deal, for the league data they were priced on: reopening a trade, or a minimized
 * one showing its figure, never prices the same deal twice. */
const priced = new WeakMap<Deal, { on: object; faab: object | null; read: DealRead | null }>()

/** Your side's figure, read first everywhere: lineup plus FAAB when FAAB moves, else the lineup alone. */
export const headline = (side: DealSide | undefined) => (side ? (side.faab ? side.net.mid : side.lineup) : null)

/**
 * A pricer for deals, steady for the league data it prices on: each deal priced once and kept (the `priced` cache),
 * however many places show it.
 */
export const useDealReader = () => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  const { slots, horizonReplacement: floor, capacity, horizon, tradeMarket, currency, teams } = analysis
  const rosters = useMemo(() => rostersOf({ teams }), [teams])
  // Only where trades can carry FAAB (not ESPN): otherwise the money is never priced.
  const faab = data.tradeFaab ? models.faab : null
  return useMemo(() => {
    const read = (deal: Deal): DealRead | null => {
      if (!data.horizon.length || !dealActive(deal)) return null
      // Kept against the trade-value table, as the trade search is (src/engine/search): built with everything a deal is
      // priced on, so new with new league data, but kept across power-weight changes (withWeights), which move no
      // price. The FAAB read is its own model.
      const hit = priced.get(deal)
      if (hit && hit.on === tradeMarket && hit.faab === faab) return hit.read
      const out = readDeal(deal, { slots, players: data.players, horizon: data.horizon, floor, capacity, pts: horizon.perWeek, tradeMarket, rosters, currency, faab })
      priced.set(deal, { on: tradeMarket, faab, read: out })
      return out
    }
    return { read }
  }, [data.horizon, data.players, slots, floor, capacity, horizon, tradeMarket, rosters, currency, faab])
}

/** A deal priced for every side, or null when there is nothing to price (no weeks left, nothing moving). */
export const useDealRead = (deal: Deal, on = true): DealRead | null => {
  const { read } = useDealReader()
  return useMemo(() => (on ? read(deal) : null), [on, deal, read])
}

/**
 * Each other manager's read of their side, from the same read the suggested trades use, and the odds that every one
 * of them says yes (taken as independent). Shared by the builder and the comparison, so both quote the same odds.
 * With your grades applied, as the trade cards show it: the bare read is only what a new grade is measured against,
 * and grades are given on the cards, not here.
 */
export const acceptOf = (read: DealRead | null, me: number, tradeRead: (idea: TradeIdea, graded?: boolean) => AcceptRead) => {
  const accept: Record<number, AcceptRead> = {}
  if (!read) return { accept, odds: null }
  const mine = read.sides.find((s) => s.rosterId === me)
  for (const s of read.sides) {
    if (s.rosterId === me || (!s.receives.length && !s.sends.length && !s.faab)) continue
    const idea: TradeIdea = {
      partnerId: s.rosterId,
      give: s.receives,
      get: s.sends,
      shape: s.sends.length === s.receives.length ? 'swap' : s.sends.length > s.receives.length ? 'depth' : 'consolidate',
      myGain: mine?.lineup ?? 0,
      // Lineup alone: the read counts the FAAB once, in what the deal is worth to them (idea.faab), the way it counts
      // a suggestion's sweetener, so a deal reads the same here as on its card.
      theirGain: s.lineup,
      myCost: 0,
      valueAsk: -s.value,
      weeksBetter: s.weeksBetter,
      weeks: s.perWeek.length,
      fills: null,
      myCuts: [],
      theirCuts: s.cuts,
      mutual: Math.min(mine?.lineup ?? 0, s.lineup),
      perWeek: [],
      faab: s.faab,
    }
    accept[s.rosterId] = tradeRead(idea, true)
  }
  const reads = Object.values(accept)
  return { accept, odds: reads.length ? reads.reduce((a, r) => a * (r.index / 100), 1) : null }
}

/** How long the figures may trail an edit before they are marked as catching up. */
const LAG_MS = 250

/**
 * Price a deal for every side. The pricing trails the deal (a deferred value), so a tap shows at once and the
 * numbers catch up a beat later rather than holding the tap back. They are marked stale only when that beat runs
 * long: marking every edit dimmed the figures for a frame or two and brought them straight back, a flicker on each tap.
 */
export const useDealPricing = (deal: Deal, on: boolean): DealPricing => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const tradeRead = useTradeRead()
  const deferred = useDeferredValue(deal)
  const me = analysis.myRosterId ?? -1
  // Nothing priced yet (the first player in): price this deal now rather than show "Pricing…" for a frame first.
  const read = useDealRead(dealActive(deferred) ? deferred : deal, on)
  const behind = dealActive(deferred) && deferred !== deal
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!behind) return setSlow(false)
    const t = window.setTimeout(() => setSlow(true), LAG_MS)
    return () => window.clearTimeout(t)
  }, [behind])
  const { accept, odds } = useMemo(() => acceptOf(read, me, tradeRead), [read, me, tradeRead])
  return { read, accept, odds, stale: behind && slow, unpriced: !data.horizon.length }
}

