import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { dealActive, type Deal, type DealRead } from '@/engine/deal'
import { dealReader, dealEnv, type DealPricing, acceptOf } from '@/engine/dealRead'
import { useFantasy, useTradeRead } from '@/shared/store/fantasy'
import { yourReader } from '@/yours/tradeRead'

// Pricing a deal for every side, apart from the trade builder (src/features/trades/TradeBuilder) so what only shows a deal's
// figure (a minimized trade, a share button, Assistant GM's trade card) does not load the builder with it.

export type DealUpdate = (fn: (d: Deal) => Deal) => void

/** The pricer (src/engine/dealRead dealReader), steady for the league data it prices on. */
export const useDealReader = () => {
  const { data, analysis, models } = useFantasy('data', 'analysis', 'models')
  const { slots, horizonReplacement, capacity, horizon, tradeMarket, currency, teams } = analysis
  return useMemo(
    () => dealReader(dealEnv(data, analysis, models)),
    [data.horizon, data.players, data.tradeFaab, slots, horizonReplacement, capacity, horizon, tradeMarket, teams, currency, models.faab], // eslint-disable-line react-hooks/exhaustive-deps -- only what it reads: the league and its model are new objects on every refresh
  )
}

/** What a deal is worth to you with your own reads counted (src/yours/tradeRead yourReader). */
export const useYourReader = (): ((deal: Deal) => number | null) => {
  const { data, analysis, models, adjust } = useFantasy('data', 'analysis', 'models', 'adjust')
  const { read } = useDealReader()
  return useMemo(() => yourReader(data, analysis, models, adjust.all, read), [data, analysis, models.faab, adjust.all, read]) // eslint-disable-line react-hooks/exhaustive-deps -- of the models it reads FAAB alone
}

/** A deal priced for every side, or null when there is nothing to price (no weeks left, nothing moving). */
export const useDealRead = (deal: Deal, on = true): DealRead | null => {
  const { read } = useDealReader()
  return useMemo(() => (on ? read(deal) : null), [on, deal, read])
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

