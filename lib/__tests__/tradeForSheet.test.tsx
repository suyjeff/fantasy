import { act, renderHook, waitFor } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FantasyProvider, type FantasyCtx } from '../../components/FantasyContext'

// Pricing that throws must end in a state the sheet can show (with a way to try again), never a skeleton that stays.
const calls = vi.hoisted(() => ({ n: 0, fail: true }))
vi.mock('../search', () => ({
  tradeForIdeas: (_d: unknown, _a: unknown, _id: string, opts?: { cachedOnly?: boolean }) => {
    if (opts?.cachedOnly) return undefined
    calls.n++
    if (calls.fail) throw new Error('pricing broke')
    return []
  },
}))

import { useTradeForIdeas } from '../../components/TradeForSheet'

describe('trade for him: pricing that fails', () => {
  it('falls to a failed state instead of loading for ever, and tries again on request', async () => {
    const value = { data: {}, analysis: { market: {} } } as unknown as FantasyCtx
    const wrapper = ({ children }: { children: React.ReactNode }) => <FantasyProvider value={value}>{children}</FantasyProvider>
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useTradeForIdeas('p1', true), { wrapper })
    expect(result.current).toMatchObject({ ideas: null, failed: false })
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.ideas).toBeNull()
    calls.fail = false
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.ideas).toEqual([]))
    expect(result.current.failed).toBe(false)
    expect(calls.n).toBe(2)
    err.mockRestore()
  })
})
