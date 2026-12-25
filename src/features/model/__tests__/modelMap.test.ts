import { describe, expect, it } from 'vitest'
import { COLS, NODES, YOURS, mapEdges, type NodeId } from '../modelMap'
import { READOUT, METHOD } from '../modelTabs'

const ids = new Set<NodeId>(NODES.map((n) => n.id))

describe('the model map', () => {
  it('has one box an id, each in a column, opening a real Model tab if any', () => {
    expect(ids.size).toBe(NODES.length)
    for (const n of NODES) {
      expect(COLS[n.col]).toBeDefined()
      if ('tab' in n) expect([...READOUT, ...METHOD]).toContain(n.tab)
    }
  })

  for (const set of [false, true])
    it(`joins real boxes and leaves none loose ${set ? 'once the bracket is set' : 'before the bracket'}`, () => {
      const edges = mapEdges(set)
      const col = Object.fromEntries(NODES.map((n) => [n.id, n.col]))
      expect(new Set(edges.map(String)).size).toBe(edges.length)
      for (const [a, b] of edges) {
        expect(ids).toContain(a)
        expect(ids).toContain(b)
        expect(col[a], `${a} feeds ${b}`).toBeLessThanOrEqual(col[b])
      }
      for (const n of NODES) {
        const input = n.col === 0 || YOURS.has(n.id)
        expect(edges.some(([, b]) => b === n.id), `${n.id} is fed`).toBe(!input)
        if (n.col < 4) expect(edges.some(([a]) => a === n.id), `${n.id} feeds something`).toBe(true)
      }
    })

  it("feeds a user's own ratings to what is shown to them, never to a part of the model", () => {
    const fed = mapEdges(false).filter(([a]) => YOURS.has(a)).map(String).sort()
    expect(fed).toEqual(['grades,yes', 'nudges,cards', 'nudges,startsit'])
  })
})
