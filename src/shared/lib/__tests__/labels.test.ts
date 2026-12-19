import { describe, expect, it } from 'vitest'
import { availabilityText, injuryLabel, injuryOut, injuryShort, newsAgo } from '../labels'

describe('labels', () => {
  it('spells an injury out for sheets and shortens it for tables', () => {
    expect(injuryLabel('Questionable')).toBe('Questionable')
    expect(injuryShort('Questionable')).toBe('Q')
    expect(injuryShort('Doubtful')).toBe('D')
    expect(injuryShort('Out')).toBe('OUT')
    expect(injuryLabel('IR')).toBe('Injured reserve')
    expect(injuryShort('IR')).toBe('IR')
    expect(injuryLabel('Sus')).toBe('Suspended')
    expect(injuryShort('Sus')).toBe('SUS')
  })
  it('passes an unknown designation through', () => {
    expect(injuryLabel('Probable')).toBe('Probable')
    expect(injuryShort('Probable')).toBe('PRO')
  })
  it('says when news landed in sentence case', () => {
    expect(newsAgo('5h')).toBe('News 5h ago')
  })
  it('says which designations mean he does not play', () => {
    for (const s of ['Out', 'IR', 'IR-R', 'PUP', 'Sus', 'Suspension', 'NA']) expect(injuryOut(s)).toBe(true)
    for (const s of ['Questionable', 'Doubtful', 'Probable', '', null, undefined]) expect(injuryOut(s)).toBe(false)
  })
  it('names where a player stands in one set of words', () => {
    const team = (r: number) => (r === 4 ? 'Kisma Nuts' : undefined)
    expect(availabilityText({ kind: 'fa' })).toBe('Free agent')
    expect(availabilityText({ kind: 'mine', rosterId: 1 })).toBe('Your team')
    expect(availabilityText({ kind: 'team', rosterId: 4 }, team)).toBe('Kisma Nuts')
    expect(availabilityText({ kind: 'team', rosterId: 9 }, team)).toBe('Rostered')
    expect(availabilityText({ kind: 'waivers', clears: Date.now() + 3600_000 }, team, true)).toBe('On waivers')
    expect(availabilityText({ kind: 'waivers', clears: Date.now() + 3600_000 })).toMatch(/^On waivers, clears /)
  })
})
