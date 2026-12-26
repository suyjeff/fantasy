import { describe, expect, it } from 'vitest'
import { plain, plainSoon, unplain } from '../plain'

describe('a value as text', () => {
  it('comes back whole, with what it shared still shared', () => {
    const team = { id: 1, names: ['a', 'b'] }
    const seen = new Set(['x', 'y'])
    const v = { teams: [team, { id: 2 }], byId: { 1: team }, names: team.names, seen, also: { seen }, zero: -0, none: undefined, nil: null, off: false, deep: [[[-0, 1.5]]] }
    const back = unplain(plain(v)) as typeof v
    expect(back).toEqual(v)
    expect(back.byId[1]).toBe(back.teams[0])
    expect(back.names).toBe(back.byId[1].names)
    expect(back.also.seen).toBe(back.seen)
    expect(Object.is(back.zero, -0) && Object.is(back.deep[0][0][0], -0)).toBe(true)
    // Nothing of what was given is changed.
    expect(v.byId[1]).toBe(team)
  })

  it('may hold itself', () => {
    const v: { self?: object; list: object[] } = { list: [] }
    v.self = v
    v.list.push(v.list)
    const back = unplain(plain(v)) as typeof v
    expect(back.self).toBe(back)
    expect(back.list[0]).toBe(back.list)
  })

  it('is refused when text would hold less than it does', () => {
    for (const x of [NaN, Infinity, () => {}, new Map([[1, 2]]), new Date(0), new Float64Array(2), new Set([{}]), [undefined]])
      expect(() => plain({ x }), String(x)).toThrow('plain:')
  })

  it('takes turns when it is long', async () => {
    const v = Array.from({ length: 60_000 }, (_, i) => ({ i, up: { i } }))
    expect(unplain(await plainSoon(v))).toEqual(v)
  })
})
