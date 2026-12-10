import { describe, expect, it } from 'vitest'
import { SECTIONS, TAB_BAR, TAB_BAR_MAX, TAB_BAR_MIN, readTabBar } from '../../components/Shell'

describe('the phone tab bar pref', () => {
  it('defaults to Dash, Gameday, Trades and Team', () => {
    expect(TAB_BAR).toEqual(['dash', 'slate', 'trades', 'me'])
    expect(readTabBar(undefined)).toEqual(TAB_BAR)
  })

  it('keeps a valid pick in its order', () => {
    expect(readTabBar(['players', 'dash'])).toEqual(['players', 'dash'])
    expect(readTabBar(['gm', 'waivers', 'teams', 'playoffs', 'me'])).toEqual(['gm', 'waivers', 'teams', 'playoffs', 'me'])
  })

  it('takes every page', () => {
    for (const s of SECTIONS) expect(readTabBar([s.key, s.key === 'dash' ? 'me' : 'dash'])[0]).toBe(s.key)
  })

  it('drops unknown pages, repeats and non-strings', () => {
    expect(readTabBar(['dash', 'settings', 'nope', 'dash', 3, null, { k: 'me' }, 'me'])).toEqual(['dash', 'me'])
    expect(readTabBar(['__proto__', 'constructor', 'trades', 'slate'])).toEqual(['trades', 'slate'])
  })

  it('reads a page that has moved as where it went', () => {
    expect(readTabBar(['power', 'matchups'])).toEqual(['teams', 'slate'])
    // Matchups became a Gameday tab: one entry, not two.
    expect(readTabBar(['slate', 'matchup', 'dash'])).toEqual(['slate', 'dash'])
    expect(readTabBar(['dash', 'teams/standings'])).toEqual(['dash', 'teams'])
  })

  it('keeps the first five of a longer list', () => {
    const all = SECTIONS.map((s) => s.key)
    expect(readTabBar(all)).toEqual(all.slice(0, TAB_BAR_MAX))
  })

  it('falls back to the default below two', () => {
    expect(TAB_BAR_MIN).toBe(2)
    for (const v of [[], ['dash'], ['dash', 'dash'], ['dash', 'gone'], 'dash,me', 4, null, {}, { 0: 'dash', 1: 'me', length: 2 }]) expect(readTabBar(v)).toEqual(TAB_BAR)
  })

  it('never hands out the default list itself', () => {
    const a = readTabBar(undefined)
    a.push('gm')
    expect(TAB_BAR).toEqual(['dash', 'slate', 'trades', 'me'])
  })
})
