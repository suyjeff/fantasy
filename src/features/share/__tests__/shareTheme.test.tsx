// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recap } from '@/engine/recap'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'
import type { Prefs } from '@/shared/store/prefs'

const drawn = vi.hoisted(() => vi.fn())
vi.mock('../shareCards', async (real) => ({
  ...(await real<typeof import('../shareCards')>()),
  renderRankCard: async (...a: unknown[]) => drawn(...a),
  renderOgCard: async () => null,
  toBlob: async () => new Blob(['x']),
}))

import { DARK, LIGHT } from '../shareCards'
import { ShareButton } from '../RevealShare'

const scheme = (scheme: 'light' | 'dark') => appStore.set({ prefs: { theme: 'zinc', scheme } as Prefs })

describe('the Power Rank picture', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is drawn again when the theme changes with the page open', async () => {
    const team = { rosterId: 1, name: 'Emillionaires', avatar: null }
    appStore.set({ fantasy: { data: { league: { name: 'L', league_id: '1', season: '2026' } }, analysis: { teamById: { 1: team }, myRosterId: 1 } } as unknown as FantasyCtx })
    scheme('light')
    render(<ShareButton recap={{ week: 3, teams: [{ rosterId: 1, rankAfter: 1, move: 0, scoreAfter: 60 }] } as unknown as Recap} />)
    expect(screen.getByRole('button')).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(drawn.mock.lastCall?.[1]).toEqual(LIGHT)
    act(() => scheme('dark'))
    await act(() => vi.advanceTimersByTimeAsync(5000))
    expect(drawn).toHaveBeenCalledTimes(2)
    expect(drawn.mock.lastCall?.[1]).toEqual(DARK)
  })
})
