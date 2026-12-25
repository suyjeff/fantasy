import { describe, expect, it } from 'vitest'
import { scopedPicks } from '../playoffPicks'

const forecast = {}
const open = [
  { week: 14, a: 1, b: 2 },
  { week: 14, a: 3, b: 4 },
]
const stored = { locks: { '14:1:2': 2, '13:1:3': 1, '14:3:4': 9 }, chaos: 'chaos' as const, from: 'Win out', league: 'L1', forecast }

describe('picks', () => {
  it('keep only locks for games still open, with a winner from that game', () => {
    expect(scopedPicks(stored, 'L1', forecast, open)).toEqual({ locks: { '14:1:2': 2 }, chaos: 'chaos', from: 'Win out' })
  })

  it('read as none in another league or under a newer forecast', () => {
    const none = { locks: {}, chaos: 'normal', from: null }
    expect(scopedPicks(stored, 'L2', forecast, open)).toEqual(none)
    expect(scopedPicks(stored, 'L1', {}, open)).toEqual(none)
  })
})
