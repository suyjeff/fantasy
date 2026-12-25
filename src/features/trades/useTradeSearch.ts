import { useEffect, useState } from 'react'
import { searchTrades, searchTradesAsync } from '@/engine/search'
import type { TradeConfig } from '@/engine/trades'
import { type LateSearch, searchShown } from '@/engine/tradeLists'
import { useFantasy } from '@/shared/store/fantasy'

/**
 * The trade search for `config`, in steps on the page's work queue so the page keeps drawing. A search for another
 * config of the same analysis leaves the last answer up, `pending`, until the new one lands; a new analysis shows
 * nothing until its own, as deals priced on the old one would read as current. `urgent`: someone is looking, so its
 * steps run between frames, not only in idle moments.
 */
export const useTradeSearch = (config?: Partial<TradeConfig>, opts: { urgent?: boolean } = {}) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const key = JSON.stringify(config ?? {})
  const known = searchTrades(data, analysis, config, { cachedOnly: true })
  const [late, setLate] = useState<LateSearch | null>(null)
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
  return searchShown(known, late, analysis.market, key)
}
