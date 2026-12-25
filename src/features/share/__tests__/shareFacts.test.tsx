// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { fixtureLeague } from '@/__tests__/assistantFixture'
import { dealFromIdea } from '@/engine/deal'
import { tradeBase } from '@/engine/tradeBase'
import { findTrades } from '@/engine/trades'
import { appStore } from '@/shared/store/appStore'
import { useTradeRead, type FantasyCtx } from '@/shared/store/fantasy'
import { useShareFacts } from '../TradeShare'

describe('the consensus value on a shared card', () => {
  it('is what the trade card says they come out with, form and FAAB counted', () => {
    const { data, analysis, models } = fixtureLeague()
    const me = analysis.myRosterId!
    const grades = { apply: (base: unknown) => base }
    appStore.set({ fantasy: { data: { ...data, tradeFaab: true }, analysis, models: { ...models, forecast: null }, grades } as unknown as FantasyCtx })
    const idea = findTrades({ ...tradeBase(data, analysis, me)!, others: analysis.teams.filter((t) => t.rosterId !== me) }).find((i) => [...i.give, ...i.get].some((id) => analysis.form[id]))!
    const read = renderHook(() => useTradeRead()).result.current
    const consensus = (dollars: number) => {
      const deal = { ...dealFromIdea(me, idea.partnerId, idea.give, idea.get), faab: dollars ? [{ from: me, to: idea.partnerId, dollars }] : [] }
      return renderHook(() => useShareFacts(deal, { kind: 'pitch', to: idea.partnerId })).result.current!.consensus!
    }
    expect(consensus(0)).toBeCloseTo(-read(idea).perceivedAsk!, 10)
    expect(consensus(20)).toBeGreaterThan(consensus(0))
  })
})
