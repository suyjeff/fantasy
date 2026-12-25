// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'

// The dashboard's trade search: a search that throws must end in a state the widget can show, never a skeleton that
// stays; and while a new search runs, the last answer for the league stays on screen.
const calls = vi.hoisted(() => ({ n: 0, mode: 'throw' as 'throw' | 'wait', resolve: [] as ((v: unknown) => void)[] }))
vi.mock('@/engine/search', () => ({
  searchTrades: () => undefined,
  searchTradesAsync: () => {
    calls.n++
    if (calls.mode === 'throw') return Promise.reject(new Error('search broke'))
    return new Promise((r) => calls.resolve.push(r))
  },
}))

import { useTradeSearch } from '../useTradeSearch'

const ctx = (market: object, league = 'L') => ({ data: { league: { league_id: league } }, analysis: { market } }) as unknown as FantasyCtx

describe('the dashboard trade search', () => {
  it('falls to a failed state instead of loading for ever', async () => {
    calls.mode = 'throw'
    calls.n = 0
    appStore.set({ fantasy: ctx({}) })
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result, unmount } = renderHook(() => useTradeSearch())
    expect(result.current).toMatchObject({ ideas: null, failed: false, pending: true })
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.ideas).toBeNull()
    expect(calls.n).toBe(1)
    err.mockRestore()
    // The league is the page's store, shared by every test: this hook must not run the next test's searches.
    unmount()
  })

  it('keeps the last answer while another config of the same analysis runs, but not across a new analysis', async () => {
    calls.mode = 'wait'
    calls.resolve = []
    const market = {}
    let config: { minTheirGain?: number } | undefined
    appStore.set({ fantasy: ctx(market) })
    const { result, rerender } = renderHook(() => useTradeSearch(config))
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
    act(() => appStore.set({ fantasy: ctx({}) }))
    expect(result.current).toMatchObject({ ideas: null, pending: true })
  })
})
