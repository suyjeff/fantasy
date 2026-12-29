import { describe, expect, it } from 'vitest'
import type { PlayerMap } from '@/data/types'
import type { ContextNote, PlayerContext } from '../context'
import { contextReasons, weekRuns } from '../contextNotes'

const players = { a: { name: 'Ann Able', pos: 'RB' }, b: { name: 'Bo Baker', pos: 'RB' } } as unknown as PlayerMap
const read = (note: ContextNote) => contextReasons({ notes: [note] } as unknown as PlayerContext, players)[0]

describe('a note as an assessment', () => {
  it('joins weeks into runs', () => {
    expect(weekRuns([9])).toBe('week 9')
    expect(weekRuns([17, 15, 16])).toBe('weeks 15–17')
    expect(weekRuns([5, 6, 7, 8, 12, 13, 14, 15, 16, 17])).toBe('weeks 5–8 and 12–17')
    expect(weekRuns([3, 5, 6, 9])).toBe('weeks 3, 5–6 and 9')
  })

  it('counts the games missed', () => {
    expect(read({ kind: 'history', played: 8, games: 11, span: 'since-last', rate: 0.7 })).toMatchObject({ label: 'Missed 3 of 11 games', text: 'Since last season' })
  })

  it('agrees with how many he covers for', () => {
    const covering = (behind: string[]) => read({ kind: 'temporary', weeks: [5, 6, 9], behind, during: 12, after: 6 }).text
    expect(covering(['a'])).toBe('Featured while Able is out (weeks 5–6 and 9), smaller after')
    expect(covering(['a', 'b'])).toBe('Featured while Able and Baker are out (weeks 5–6 and 9), smaller after')
  })

  it('takes a spike as a caution and a bigger role as good news', () => {
    const usage = (last: number, lastSnaps: number) => read({ kind: 'usage', prior: 6, last, lastSnaps, carryover: 0.3, injury: null })
    expect(usage(13, 0.5)).toMatchObject({ label: 'A spike, likely to cool', tone: 'warn', text: '13 carries and targets last game, about twice his usual' })
    expect(usage(13, 0.8)).toMatchObject({ label: 'Role growing', tone: 'pos' })
  })

  it('says a return week once', () => {
    expect(read({ kind: 'returns', week: 9 })).toMatchObject({ label: 'Out until week 9', text: '' })
    expect(read({ kind: 'returns', week: null })).toMatchObject({ label: 'Out, no return date', text: 'Not projected in the weeks ahead' })
  })
})
