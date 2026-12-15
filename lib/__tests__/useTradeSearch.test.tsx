import { act, renderHook, waitFor } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FantasyProvider, type FantasyCtx } from '../../components/FantasyContext'

// The dashboard's trade search: a search that throws must end in a state the widget can show, never a skeleton that
// stays; and while a new search runs, the last answer for the league stays on screen.
const calls = vi.hoisted(() => ({ n: 0, mode: 'throw' as 'throw' | 'wait', resolve: [] as ((v: unknown) => void)[] }))
vi.mock('../search', () => ({
  searchTrades: () => undefined,
  searchTradesAsync: () => {
    calls.n++
    if (calls.mode === 'throw') return Promise.reject(new Error('search broke'))
    return new Promise((r) => calls.resolve.push(r))
  },
}))

import { useTradeSearch } from '../../components/useTradeSearch'

const ctx = (market: object, league = 'L') => ({ data: { league: { league_id: league } }, analysis: { market } }) as unknown as FantasyCtx

describe('the dashboard trade search', () => {
  it('falls to a failed state instead of loading for ever', async () => {
    calls.mode = 'throw'
    calls.n = 0
    const value = ctx({})
    const wrapper = ({ children }: { children: React.ReactNode }) => <FantasyProvider value={value}>{children}</FantasyProvider>
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useTradeSearch(), { wrapper })
    expect(result.current).toMatchObject({ ideas: null, failed: false, pending: true })
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.ideas).toBeNull()
    expect(calls.n).toBe(1)
    err.mockRestore()
  })

  it('keeps the last answer while another config of the same analysis runs, but not across a new analysis', async () => {
    calls.mode = 'wait'
    calls.resolve = []
    const market = {}
    let config: { minTheirGain?: number } | undefined
    let value = ctx(market)
    const wrapper = ({ children }: { children: React.ReactNode }) => <FantasyProvider value={value}>{children}</FantasyProvider>
    const { result, rerender } = renderHook(() => useTradeSearch(config), { wrapper })
    const first = [{ id: 'a' }]
    await act(async () => calls.resolve[0]({ ideas: first, ms: 5 }))
    expect(result.current).toMatchObject({ ideas: first, pending: false, ms: 5 })
    // A filter moved: the old answer stands until the new one lands.
    config = { minTheirGain: 2 }
    rerender()
    expect(result.current).toMatchObject({ ideas: first, pending: true })
    const second = [{ id: 'b' }]
    await act(async () => calls.resolve[1]({ ideas: second, ms: 6 }))
    expect(result.current).toMatchObject({ ideas: second, pending: false })
    // A nudge or new rosters: a new analysis. Nothing priced on the old one is shown.
    value = ctx({})
    rerender()
    expect(result.current).toMatchObject({ ideas: null, pending: true })
  })
})
