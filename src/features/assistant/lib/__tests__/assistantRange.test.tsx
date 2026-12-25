// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterAll, expect, it, vi } from 'vitest'
import { useStartSitRead } from '@/features/startsit/useStartSit'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'
import { fixtureLeague, fixtureNow } from '@/__tests__/assistantFixture'
import { rangeOf } from '../tools'

afterAll(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it("a player's range is the one Start/Sit shows him, to the noise of its draws", () => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  const lg = fixtureLeague()
  vi.useFakeTimers({ now: fixtureNow() })
  appStore.set({ fantasy: { data: lg.data, analysis: lg.analysis, core: lg.analysis, models: lg.models, adjust: { all: {} } } as FantasyCtx })
  const ids = lg.analysis.teams.flatMap((t) => t.players).filter((id) => lg.data.players[id])
  let questionable = 0
  for (let i = 0; i < ids.length; i += 4) {
    const { result, unmount } = renderHook(() => useStartSitRead('players', ids.slice(i, i + 4), []))
    for (const [id, p] of Object.entries(result.current.players)) {
      // One chance in ten to play puts his 90th percentile right at the edge of his zeros, where the draws fall either way.
      if (p.outlook.play === 0.1) continue
      const { low, high } = rangeOf(lg, id, result.current.week)
      expect(Math.abs(low - p.sum.p10), `${p.player.name} low ${low} vs ${p.sum.p10}`).toBeLessThan(0.5 + 0.05 * low)
      expect(Math.abs(high - p.sum.p90), `${p.player.name} high ${high} vs ${p.sum.p90}`).toBeLessThan(0.5 + 0.05 * high)
      if (p.outlook.play > 0 && p.outlook.play < 0.9) questionable++
    }
    expect(result.current.week).toBe(11)
    unmount()
  }
  expect(questionable).toBeGreaterThan(0)
})
