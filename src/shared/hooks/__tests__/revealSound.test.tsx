// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { revealCue, useReveal } from '../useReveal'
import type { LeagueData } from '@/data/useLeagueData'

// The reveal is heard only when someone opened it: one that opens by itself after a load stays silent, however recently
// the page was touched (a Reload, onboarding, a scroll while the league loaded).

describe('the reveal’s sounds', () => {
  it('play a count as the ranks roll and one ready as the week lands, for a reveal someone opened', () => {
    expect(revealCue('model', null, true)).toBeNull()
    expect(revealCue('rank', 'model', true)).toBe('count')
    expect(revealCue('done', 'rank', true)).toBe('ready')
    // Skipped to the end, or opened straight onto it (reduced motion): still lands once.
    expect(revealCue('done', 'model', true)).toBe('ready')
    expect(revealCue('done', null, true)).toBe('ready')
    expect(revealCue('done', 'done', true)).toBeNull()
  })

  it('stay silent for a reveal that opened by itself', () => {
    for (const [a, was] of [
      ['model', null],
      ['rank', 'model'],
      ['done', 'rank'],
      ['done', null],
    ] as const)
      expect(revealCue(a, was, false)).toBeNull()
  })

  it('mark a reveal opened by a press as asked', () => {
    const data = {
      regularWeeks: [1],
      matchupsByWeek: {},
      state: { week: 1, season: '2026', season_type: 'regular' },
      league: { league_id: 'L', season: '2026', settings: { playoff_week_start: 15 } },
    } as unknown as LeagueData
    const { result } = renderHook(() => useReveal({ data, analysis: null, models: null, prefs: null, blocked: true }))
    expect(result.current.open).toBeNull()
    act(() => result.current.show())
    expect(result.current.open).toEqual({ run: 1, asked: true })
  })
})
