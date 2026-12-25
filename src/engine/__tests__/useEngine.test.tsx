// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useEngine } from '../useEngine'
import type { LeagueData } from '@/data/useLeagueData'
import { DEFAULT_MODEL, type ModelConfig } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'

// The page draws the last build while the next one is made, but only for the same league: a build of the league before
// a switch never stays on screen under the next one (whose storage the page's reads and grades already write to).

type Args = { loaded: LeagueData; model: ModelConfig }

describe('useEngine', () => {
  it('keeps the last build through a new setting, and draws nothing of another league while it builds', async () => {
    const a = fixtureData()
    const { result, rerender } = renderHook(({ loaded, model }: Args) => useEngine(loaded, model), { initialProps: { loaded: a, model: DEFAULT_MODEL } })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current?.data).toBe(a), { timeout: 10000 })

    // A setting moves: the build for it is on its way, and the last one stays.
    const first = result.current!.core
    const tuned = { ...DEFAULT_MODEL, halfLife: 6 }
    rerender({ loaded: a, model: tuned })
    expect(result.current?.core).toBe(first)
    await waitFor(() => expect(result.current?.core).not.toBe(first), { timeout: 10000 })

    // Another league: nothing until its own build lands.
    const b = { ...fixtureData(), league: { ...a.league, league_id: 'another' } }
    rerender({ loaded: b, model: tuned })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current?.data).toBe(b), { timeout: 10000 })
  })
})
