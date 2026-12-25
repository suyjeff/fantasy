import { useEffect } from 'react'
import { dealActive, type Deal } from '@/engine/deal'
import { parseTrade } from '@/engine/tradeShare'
import { useFantasy } from '@/shared/store/fantasy'
import { useTradeDock } from './TradeDock'

/**
 * A shared trade link, once its league is on screen (useDeepLink): the deal goes into the builder, at its review, for
 * whoever opened it. Players who have moved since are left out, with a note; a visitor with no team here, or a link
 * that is not a deal, gets a plain note instead.
 */
const SharedTradeOpener = ({ trade, finish }: { trade: string | null; finish: (note?: string) => void }) => {
  const { analysis } = useFantasy('analysis')
  const dock = useTradeDock()
  useEffect(() => {
    if (!trade) return
    const deal = parseTrade(trade)
    if (!deal) return finish('That trade link is incomplete, so it can’t open. Ask whoever sent it for a new one.')
    if (!dock) return finish('This account has no team in that league, so the trade can’t open in the builder. Use “Switch user” (or “Switch league or team” for ESPN) in Settings to open it as a member.')
    if (deal.teams.some((t) => !analysis.teamById[t])) return finish('A team in that trade has left the league, so it can’t open. Ask whoever sent it for a new one.')
    const moved = deal.moves.filter((m) => !analysis.teamById[m.from]?.players.includes(m.player))
    const live: Deal = { ...deal, moves: deal.moves.filter((m) => !moved.includes(m)) }
    if (!dealActive(live)) return finish('Everyone in that trade has moved since it was shared, so there is nothing left to open.')
    dock.open(live, 'review')
    finish(moved.length ? `${moved.length === 1 ? 'One player' : `${moved.length} players`} in that trade moved since it was shared, so ${moved.length === 1 ? 'he is' : 'they are'} left out.` : undefined)
  }, [trade]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default SharedTradeOpener
