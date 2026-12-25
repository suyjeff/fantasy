import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { AcceptRead, Offer } from '@/engine/behavior'
import { dealActive, readDeal, rostersOf, type Deal, type DealRead, type DealSide } from '@/engine/deal'
import { withReads } from '@/yours/reads'
import { useFantasy, useTradeRead } from '@/shared/store/fantasy'

// Pricing a deal for every side, apart from the trade builder (src/features/trades/TradeBuilder) so what only shows a deal's
// figure (a minimized trade, a share button, Assistant GM's trade card) does not load the builder with it.

export type DealUpdate = (fn: (d: Deal) => Deal) => void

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

/** Prices already worked out, per deal, for the league data they were priced on: reopening a trade, or a minimized
 * one showing its figure, never prices the same deal twice. */
const priced = new WeakMap<Deal, { on: object; faab: object | null; read: DealRead | null }>()

/** A side's figure, read first everywhere: its lineup, plus its FAAB where some moves. */
export const headline = (side: DealSide | undefined) => side?.net.mid ?? null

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

/**
 * What a deal is worth to you with your own reads counted (src/yours/reads), beside the model's figure: the same deal and
 * the same cuts, with the players' points as you see them. Null while your reads leave it where it was.
 */
export const useYourReader = (): ((deal: Deal) => number | null) => {
  const { data, analysis, models, adjust } = useFantasy('data', 'analysis', 'models', 'adjust')
  const { read } = useDealReader()
  return useMemo(() => {
    const me = analysis.myRosterId
    const mine = me != null ? analysis.teamById[me]?.players : null
    const ids = Object.keys(adjust.all)
    if (!mine || !ids.length) return () => null
    const env = {
      slots: analysis.slots,
      players: data.players,
      horizon: withReads(data.horizon, adjust.all),
      floor: analysis.horizonReplacement,
      capacity: analysis.capacity,
      pts: analysis.horizon.perWeek,
      tradeMarket: analysis.tradeMarket,
      rosters: rostersOf(analysis),
      currency: analysis.currency,
      faab: data.tradeFaab ? models.faab : null,
    }
    const priced = new WeakMap<Deal, number | null>()
    const work = (deal: Deal) => {
      if (!ids.some((id) => mine.includes(id) || deal.moves.some((m) => m.player === id))) return null
      const base = headline(read(deal)?.sides.find((s) => s.rosterId === me))
      const yours = base == null ? null : headline(readDeal(deal, env).sides.find((s) => s.rosterId === me))
      return base != null && yours != null && Math.abs(yours - base) >= 0.05 ? yours : null
    }
    return (deal) => {
      const hit = priced.get(deal)
      if (hit !== undefined) return hit
      const out = work(deal)
      priced.set(deal, out)
      return out
    }
  }, [data, analysis, models.faab, adjust.all, read])
}

/** A deal priced for every side, or null when there is nothing to price (no weeks left, nothing moving). */
export const useDealRead = (deal: Deal, on = true): DealRead | null => {
  const { read } = useDealReader()
  return useMemo(() => (on ? read(deal) : null), [on, deal, read])
}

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
  const shown = dealActive(deferred) ? deferred : deal
  const read = useDealRead(shown, on)
  const behind = dealActive(deferred) && deferred !== deal
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!behind) return setSlow(false)
    const t = window.setTimeout(() => setSlow(true), LAG_MS)
    return () => window.clearTimeout(t)
  }, [behind])
  const { accept, odds } = useMemo(() => acceptOf(read, me, tradeRead), [read, me, tradeRead])
  return { deal: shown, read, accept, odds, stale: behind && slow, unpriced: !data.horizon.length }
}

