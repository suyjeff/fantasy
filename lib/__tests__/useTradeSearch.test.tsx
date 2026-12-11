import { renderHook, waitFor } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FantasyProvider, type FantasyCtx } from '../../components/FantasyContext'

// A trade search that throws must end in a state the widget can show, never a skeleton that stays.
const calls = vi.hoisted(() => ({ n: 0 }))
vi.mock('../search', () => ({
  searchTrades: (_d: unknown, _a: unknown, _c: unknown, opts?: { cachedOnly?: boolean }) => {
    if (opts?.cachedOnly) return undefined
    calls.n++
    throw new Error('search broke')
  },
}))

import { useTradeSearch } from '../../components/useTradeSearch'

describe('the dashboard trade search', () => {
  it('falls to a failed state instead of loading for ever', async () => {
    const value = { data: {}, analysis: { market: {} } } as unknown as FantasyCtx
    const wrapper = ({ children }: { children: React.ReactNode }) => <FantasyProvider value={value}>{children}</FantasyProvider>
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result } = renderHook(() => useTradeSearch(), { wrapper })
    expect(result.current).toEqual({ ideas: null, failed: false })
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current.ideas).toBeNull()
    expect(calls.n).toBe(1)
    err.mockRestore()
  })
})
