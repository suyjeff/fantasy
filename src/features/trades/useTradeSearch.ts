import { useEffect, useState } from 'react'
import { searchTrades, searchTradesAsync, type Searched } from '@/engine/search'
import type { TradeConfig, TradeIdea } from '@/engine/trades'
import { useFantasy } from '@/shared/store/fantasy'

type Late = { market: object; key: string; searched: Searched | null; failed: boolean }

/**
 * The trade search for `config` (the suggested defaults when none), run in steps on the page's shared work queue
 * (src/engine/search searchTradesAsync), so the page keeps drawing while it goes. At once when it has run. While a search
 * for another config of the same analysis runs (a filter moved), the last answer stays on screen with `pending` set
 * until the new one lands. A new analysis (a nudge, new rosters) shows nothing until its own answer: deals priced on
 * the old one would read as current. `urgent` when someone is looking at the answer (the
 * Trades page): its steps then run between frames, not only in idle moments. A search that throws ends in `failed`,
 * never in a skeleton that stays.
 */
export const useTradeSearch = (config?: Partial<TradeConfig>, opts: { urgent?: boolean } = {}) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const key = JSON.stringify(config ?? {})
  const known = searchTrades(data, analysis, config, { cachedOnly: true })
  const [late, setLate] = useState<Late | null>(null)
  const urgent = !!opts.urgent
  useEffect(() => {
    if (known) {
      // Kept as the answer to show while a later search runs.
      setLate((l) => (l?.searched === known ? l : { market: analysis.market, key, searched: known, failed: false }))
      return
    }
    const stop = new AbortController()
    const market = analysis.market
    searchTradesAsync(data, analysis, config, { urgent, signal: stop.signal }).then(
      (searched) => {
        if (searched && !stop.signal.aborted) setLate({ market, key, searched, failed: false })
      },
      (e) => {
        if (stop.signal.aborted) return
        console.error('Trade search failed', e)
        setLate({ market, key, searched: null, failed: true })
      },
    )
    return () => stop.abort()
  }, [known, data, analysis, key, urgent]) // eslint-disable-line react-hooks/exhaustive-deps
  const mine = late && late.market === analysis.market && late.key === key ? late : null
  // The answer before this one: only from this analysis (the market table is rebuilt whenever prices can move).
  const before = late && late.market === analysis.market && late.searched ? late.searched : null
  const shown: Searched | null = known ?? mine?.searched ?? before
  const failed = !known && !!mine?.failed
  return {
    ideas: (shown?.ideas ?? null) as TradeIdea[] | null,
    failed,
    /** A newer answer is on its way; `ideas` is the one before it (or null before the first). */
    pending: !known && !mine,
    /** How long the shown answer took to work out, ms (its own steps, not the wait between them). */
    ms: shown?.ms ?? null,
  }
}
