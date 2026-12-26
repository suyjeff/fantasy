import { useEffect } from 'react'
import { openShared } from '@/engine/tradeShare'
import { useFantasy } from '@/shared/store/fantasy'
import { useTradeDock } from './TradeDock'

/**
 * A shared trade link, once its league is on screen (useDeepLink): the deal opens in the builder without the players
 * who have moved since. A note says who was left out, or why it could not open.
 */
const SharedTradeOpener = ({ trade, finish }: { trade: string | null; finish: (note?: string) => void }) => {
  const { analysis } = useFantasy('analysis')
  const dock = useTradeDock()
  useEffect(() => {
    if (!trade) return
    if (!dock) return finish('This account has no team in that league, so the trade can’t open in the builder. Use “Switch user” (or “Switch league or team” for ESPN) in Settings to open it as a member.')
    const { deal, note } = openShared(trade, analysis)
    if (deal) dock.open(deal, 'review')
    finish(note ?? undefined)
  }, [trade]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default SharedTradeOpener
