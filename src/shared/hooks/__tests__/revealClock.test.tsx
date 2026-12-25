// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useReveal } from '../useReveal'
import type { SleeperMatchup } from '@/data/types'
import type { LeagueData } from '@/data/useLeagueData'

// The reveal's clock sits at the page root: it may re-render the page only when what the reveal shows moves (a week's
// gate passing), never on a timer's beat or on a tab return that finds nothing new.

const side = (roster_id: number, matchup_id: number, points: number): SleeperMatchup =>
  ({ roster_id, matchup_id, points, starters: [], players: [], players_points: {} }) as unknown as SleeperMatchup
const week = (p: number) => [side(1, 1, p), side(2, 1, p + 1)]
const league = {
  regularWeeks: [1, 2, 3, 4],
  matchupsByWeek: { 1: week(90), 2: week(91), 3: week(92), 4: week(93), 5: week(94) },
  schedule: {
    games: [
      { week: 5, home: 'A', away: 'B', status: 'complete', date: '2026-10-11' },
      { week: 5, home: 'C', away: 'D', status: 'complete', date: '2026-10-12' },
      { week: 6, home: 'A', away: 'C', status: 'pre_game', date: '2026-10-15' },
    ],
  },
  state: { week: 5, season: '2026', season_type: 'regular' },
  league: { league_id: 'L', season: '2026', settings: { playoff_week_start: 15 } },
} as unknown as LeagueData

describe("the reveal's clock", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // Monday night: week 5 is final, its reveal unlocks Tuesday 6 AM Eastern (10:00Z).
    vi.setSystemTime(new Date('2026-10-13T03:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('re-renders once, when the gate passes, and not on a tab return with nothing new', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders++
      return useReveal({ data: league, analysis: null, models: null, prefs: null, blocked: true })
    })
    expect(result.current.week).toBe(4)
    expect(result.current.pending?.week).toBe(5)
    const settled = renders
    // Hours pass with no gate: nothing.
    act(() => void vi.advanceTimersByTime(5 * 60 * 60_000))
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(renders).toBe(settled)
    // 6 AM Eastern: week 5 unlocks, in one render.
    act(() => void vi.advanceTimersByTime(2 * 60 * 60_000 + 1000))
    expect(result.current.week).toBe(5)
    expect(result.current.pending).toBeNull()
    expect(renders).toBe(settled + 1)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(renders).toBe(settled + 1)
  })
})
