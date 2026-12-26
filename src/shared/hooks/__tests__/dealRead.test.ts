import { describe, expect, it } from 'vitest'
import { acceptRead } from '@/engine/behavior'
import { dealFromIdea, readDeal, rostersOf } from '@/engine/deal'
import { tradeBase } from '@/engine/tradeBase'
import { findTrades } from '@/engine/trades'
import { acceptOf } from '@/engine/dealRead'
import { fixtureLeague } from '@/__tests__/assistantFixture'

describe('the builder’s odds and the card’s', () => {
  const { data, analysis, models } = fixtureLeague()
  const { teams, slots, horizonReplacement: floor, capacity, tradeMarket, currency, horizon } = analysis
  const input = { slots, players: data.players, horizon: data.horizon, floor, capacity, pts: horizon.perWeek, tradeMarket, rosters: rostersOf(analysis), currency }
  const suggested = teams.flatMap((t) =>
    findTrades({ ...tradeBase(data, analysis, t.rosterId)!, others: teams.filter((o) => o !== t) }).map((idea) => ({ me: t.rosterId, idea })),
  )

  const differing = (perceived: Record<string, number> | null) =>
    suggested.filter(({ me, idea }) => {
      const read = (i: Parameters<typeof acceptRead>[0]) => acceptRead(i, me, models.behavior, perceived, currency, null, models.momentum)
      const built = acceptOf(readDeal(dealFromIdea(me, idea.partnerId, idea.give, idea.get), input), me, read)
      return built.accept[idea.partnerId].index !== read(idea).index
    })

  it('agree on every suggested trade, with expert rankings and without', () => {
    expect(suggested.length).toBeGreaterThan(100)
    expect(differing(models.perceived)).toEqual([])
    expect(differing(null)).toEqual([])
  })

  it('agree once the FAAB a card assumed is in the deal, with no more asked for', () => {
    const faab = models.faab
    let paid = 0
    for (const { me, idea } of suggested) {
      const read = (i: Parameters<typeof acceptRead>[0]) => acceptRead(i, me, models.behavior, models.perceived, currency, faab, models.momentum)
      const card = read(idea)
      if (!card.faab) continue
      paid++
      const deal = { ...dealFromIdea(me, idea.partnerId, idea.give, idea.get), faab: [{ from: me, to: idea.partnerId, dollars: card.faab }] }
      const built = acceptOf(readDeal(deal, { ...input, faab }), me, read).accept[idea.partnerId]
      expect([built.index, built.faab]).toEqual([card.index, null])
    }
    expect(paid).toBeGreaterThan(0)
  })
})
