import { describe, expect, it } from 'vitest'
import { buildBracket, seedsFrom, type BracketInput } from '../bracket'
import { readBracketView, whoIsIn } from '../bracketView'
import { boardOrder, firstColumn } from '@/shared/ui/playoffs/BracketBoard'
import fx from '@/__tests__/fixtures/bracket2025.json'

const points = Object.fromEntries(Object.entries(fx.points).map(([w, m]) => [Number(w), Object.fromEntries(Object.entries(m).map(([t, x]) => [Number(t), x as number]))]))
const div = Object.fromEntries(Object.entries(fx.div).map(([t, d]) => [Number(t), d as number]))
const order = seedsFrom(fx.rows, div)
const base = (over: Partial<BracketInput> = {}): BracketInput => ({ kind: 'winners', sleeper: fx.winners, order, nPlayoff: 6, rounds: [[15], [16], [17]], points, clock: { week: 99, started: true }, ...over })

describe('the mapped bracket, first column', () => {
  it('puts each bye beside the game it waits on, in the order the semifinals meet them', () => {
    const b = buildBracket(base())!
    const { main } = boardOrder(b)
    const col = firstColumn(b, main)
    // Two quarterfinals and two byes, one game or bye per semifinal side.
    expect(col.filter((x) => x.kind === 'game')).toHaveLength(2)
    const byes = col.filter((x) => x.kind === 'bye')
    expect(byes.map((x) => (x.kind === 'bye' ? x.s.team : null)).sort()).toEqual([5, 9])
    // Read down the column, each semifinal's two feeders are next to each other.
    const semis = main(1)
    const feeds = semis.map((g) =>
      (['a', 'b'] as const).map((w) => col.findIndex((x) => (x.kind === 'bye' ? x.into === `${g.id}${w}` : g[w].from?.game === x.g.id))),
    )
    for (const [i, j] of feeds) expect(Math.abs(i - j)).toBe(1)
    expect(feeds.flat().sort()).toEqual([0, 1, 2, 3])
  })

  it('is the first round alone when nothing skips it', () => {
    const b = buildBracket(base())!
    const one = { ...b, rounds: b.rounds.slice(0, 1) }
    const col = firstColumn(one, boardOrder(one).main)
    expect(col.every((x) => x.kind === 'game')).toBe(true)
  })
})

describe('readBracketView', () => {
  it('keeps a saved list or map, and leaves anything else to the width', () => {
    expect(readBracketView('list')).toBe('list')
    expect(readBracketView('map')).toBe('map')
    expect(readBracketView(undefined)).toBeNull()
    expect(readBracketView('grid')).toBeNull()
  })
})

describe('whoIsIn', () => {
  const w = { kind: 'winners' as const, seeds: { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 }, byes: [1, 2] }
  const l = { kind: 'losers' as const, seeds: { 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12 }, byes: [] }
  it('says who is in, and marks a bracket drawn before the playoffs as projected', () => {
    expect(whoIsIn(w, false)).toBe('Top 6 qualify · 2 byes')
    expect(whoIsIn(w, true)).toBe('Projected · top 6 qualify · 2 byes')
    expect(whoIsIn(l, false)).toBe('Seeds 7–12')
    expect(whoIsIn(l, true)).toBe('Projected · seeds 7–12')
    expect(whoIsIn({ ...w, byes: [1] }, false)).toBe('Top 6 qualify · 1 bye')
    expect(whoIsIn({ ...w, seeds: {} }, true)).toBeNull()
  })
})
