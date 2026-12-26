// Trades with what you say of them laid over: a deal's worth on your own reads, the suggestions as your grades leave
// them, and what those grades changed, in a sentence.

import type { AcceptRead } from '@/engine/behavior'
import type { Deal, DealRead } from '@/engine/deal'
import { readDeal } from '@/engine/deal'
import type { Analysis } from '@/engine/analysis'
import { dealEnv, headline } from '@/engine/dealRead'
import type { Models } from '@/engine/models'
import { sortTrades, tradeVersions, type TradeMakeup, type TradeSort } from '@/engine/tradeLists'
import { ideaKey, type TradeIdea } from '@/engine/trades'
import type { LeagueData } from '@/data/loadLeague'
import type { Grades, Lessons } from './grades'
import { withReads, type Adjustments } from './reads'

/**
 * What a deal is worth to you with your own reads counted, beside the model's figure (`read`): the same deal and the
 * same cuts, with the players' points as you see them. Null while your reads leave it where it was.
 */
export const yourReader = (data: LeagueData, analysis: Analysis, models: Models, reads: Adjustments, read: (deal: Deal) => DealRead | null): ((deal: Deal) => number | null) => {
  const me = analysis.myRosterId
  const mine = me != null ? analysis.teamById[me]?.players : null
  const ids = Object.keys(reads)
  if (!mine || !ids.length) return () => null
  const env = { ...dealEnv(data, analysis, models), horizon: withReads(data.horizon, reads) }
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
}

/**
 * The suggestions as cards: filtered, sorted, and one card per set of players from one team, other ways to pay for them
 * as its versions. Deals your grades rule out (a "no way", or a player you said they keep) step aside unless `ruledOut`
 * asks for them; one graded after `since` stays where it is until you leave, so it never vanishes under the pointer.
 */
export const tradeCards = (
  ideas: TradeIdea[],
  { sort, makeup, partner, reads, grades, ruledOut, since }: { sort: TradeSort; makeup: TradeMakeup; partner: number | 'all'; reads: Map<TradeIdea, AcceptRead>; grades: Grades; ruledOut: boolean; since: number },
) => {
  let xs = ideas
  if (!ruledOut) xs = xs.filter((i) => !reads.get(i)?.ruledOut || (grades[ideaKey(i)]?.at ?? 0) >= since)
  if (makeup !== 'any') xs = xs.filter((i) => i.shape === makeup)
  if (partner !== 'all') xs = xs.filter((i) => i.partnerId === partner)
  return tradeVersions(sortTrades(xs, sort, (i) => reads.get(i)?.index ?? 0))
}

/** The teams your grades moved the odds of, and which way. */
export const gradesMoved = (lessons: Lessons) => {
  const out = new Map<number, 'up' | 'down'>()
  for (const [id, p] of Object.entries(lessons.partner)) {
    if (p.offset >= 0.2 && !p.dormant) out.set(Number(id), 'up')
    else if (p.offset <= -0.2 || p.dormant) out.set(Number(id), 'down')
  }
  return out
}

/** What your grades changed, in a sentence that follows "Your grade" or "Your N grades": whose odds moved, and what is off the table. */
export const gradesSummary = (L: Lessons, name: (rosterId: number) => string) => {
  const moved = gradesMoved(L)
  const up = [...moved].filter(([, d]) => d === 'up').map(([id]) => name(id))
  const down = [...moved].filter(([, d]) => d === 'down').map(([id]) => name(id))
  const kept = Object.values(L.untouchable).reduce((a, xs) => a + xs.length, 0)
  // The subject is "Your grade" or "Your N grades".
  const one = L.n === 1
  const s = one ? 's' : ''
  const parts = [
    up.length ? `raise${s} the odds for ${up.join(', ')}` : '',
    down.length ? `lower${s} them for ${down.join(', ')}` : '',
    kept ? `take${s} ${kept} player${kept === 1 ? '' : 's'} off the table` : '',
    Math.abs(L.global) >= 0.15 ? `nudge${s} everyone else's odds ${L.global > 0 ? 'up' : 'down'}` : '',
  ].filter(Boolean)
  return parts.length ? `${parts.join('; ')}.` : one ? 'is saved. A few more and grades start to move the odds.' : 'are saved. A few more and they start to move the odds.'
}
