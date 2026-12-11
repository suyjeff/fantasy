import { useEffect, useState } from 'react'
import { whenIdle } from '../lib/idle'
import { searchTrades } from '../lib/search'
import type { TradeIdea } from '../lib/trades'
import { useFantasy } from './FantasyContext'

/**
 * The default trade search for a view that can draw without it first (the dashboard's widget): at once when it has
 * run, else in the page's next idle moment. A search that throws ends in `failed`, never in a skeleton that stays.
 */
export const useTradeSearch = () => {
  const { data, analysis } = useFantasy()
  const known = searchTrades(data, analysis, undefined, { cachedOnly: true })
  const [late, setLate] = useState<{ key: object; ideas: TradeIdea[] | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (known) return
    return whenIdle(() => {
      try {
        setLate({ key: analysis.market, ideas: searchTrades(data, analysis).ideas, failed: false })
      } catch (e) {
        console.error('Trade search failed', e)
        setLate({ key: analysis.market, ideas: null, failed: true })
      }
    }, 1000)
  }, [known, data, analysis])
  const mine = late?.key === analysis.market ? late : null
  return { ideas: known?.ideas ?? mine?.ideas ?? null, failed: !known && !!mine?.failed }
}
