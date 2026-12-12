import { describe, expect, it } from 'vitest'
import { LOAD_PREFS, patchLoads } from '../useLeagueData'

// Which settings changes load the league again: those count as a load asked for (a failure then knocks, pages/index).

describe('patchLoads', () => {
  it('is true for each setting a load is built from', () => {
    for (const k of LOAD_PREFS) expect(patchLoads({ [k]: null })).toBe(true)
    expect(patchLoads({ season: '2025', leagueId: null })).toBe(true)
  })

  it('is false for settings that only redraw', () => {
    for (const p of [{ theme: 'zinc' }, { density: 'comfortable' }, { sidebar: false }, { haptics: false }, { tradeView: 'row' }, { bracketView: 'map' }, { scheme: 'dark' }, {}]) expect(patchLoads(p)).toBe(false)
  })
})
