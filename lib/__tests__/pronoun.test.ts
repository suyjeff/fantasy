import { describe, expect, it } from 'vitest'
import { isTeamUnit, objectOf, pronouns, tradeForLabel } from '../pronoun'

describe('pronouns', () => {
  it('calls a player he, him and his', () => {
    for (const pos of ['QB', 'RB', 'WR', 'TE', 'K', 'LB']) {
      expect(pronouns(pos)).toMatchObject({ he: 'he', him: 'him', his: 'his', His: 'His' })
      expect(tradeForLabel(pos)).toBe('Trade for him')
    }
  })
  it('calls a defense it, in any spelling of the position', () => {
    for (const pos of ['DEF', 'DST', 'D/ST', 'def']) {
      expect(isTeamUnit(pos)).toBe(true)
      expect(pronouns(pos)).toMatchObject({ he: 'it', him: 'it', his: 'its', His: 'Its' })
      expect(objectOf(pos)).toBe('this defense')
      expect(tradeForLabel(pos)).toBe('Trade for this defense')
    }
  })
  it('treats an unknown position as a player', () => {
    expect(isTeamUnit(undefined)).toBe(false)
    expect(pronouns(null).him).toBe('him')
  })
})
