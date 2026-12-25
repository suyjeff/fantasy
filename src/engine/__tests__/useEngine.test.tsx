// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useEngine } from '../useEngine'
import { applyAdjustments, type Adjustments } from '../adjust'
import type { LeagueData } from '@/data/useLeagueData'
import { DEFAULT_MODEL } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'

// The page draws the last build while the next one is made, but only for the same league: a build of the league before
// a switch never stays on screen under the next one (whose storage the page's nudges and grades already write to).

type Args = { loaded: LeagueData; data: LeagueData; live: Adjustments }

describe('useEngine', () => {
  it('keeps the last build through a nudge, and draws nothing of another league while it builds', async () => {
    const a = fixtureData()
    const none: Adjustments = {}
    const { result, rerender } = renderHook(({ loaded, data, live }: Args) => useEngine(loaded, data, live, DEFAULT_MODEL), {
      initialProps: { loaded: a, data: a, live: none },
    })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current?.data).toBe(a), { timeout: 10000 })

    // A nudge: the build for it is on its way, and the last one stays, with the league it was built for.
    const starter = (a.rosters[0].starters ?? []).find((id) => a.horizon.some((h) => h.pts[id] > 0))!
    const nudge: Adjustments = { [starter]: { pct: -0.4, scope: 'season', week: a.horizon[0].week } }
    const nudged = applyAdjustments(a, nudge)
    rerender({ loaded: a, data: nudged, live: nudge })
    expect(result.current?.data).toBe(a)
    await waitFor(() => expect(result.current?.data).toBe(nudged), { timeout: 10000 })

    // Another league: nothing until its own build lands.
    const b = { ...fixtureData(), league: { ...a.league, league_id: 'another' } }
    rerender({ loaded: b, data: b, live: none })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current?.data).toBe(b), { timeout: 10000 })
  })
})
