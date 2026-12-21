import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT } from '../DashboardView'
import { pack, type Ask } from '../lib/pack'

/** Every cell of the board, down to its foot, belongs to exactly one widget. */
const tiles = (asks: Ask[], cols: number) => {
  const slots = [...pack(asks, cols).values()]
  expect(slots).toHaveLength(asks.length)
  const foot = Math.max(0, ...slots.map((s) => s.y + s.h))
  const cells = Array(foot * cols).fill(0)
  for (const s of slots) for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) cells[y * cols + x]++
  expect(slots.every((s) => s.x >= 0 && s.x + s.w <= cols)).toBe(true)
  expect(cells.every((n) => n === 1)).toBe(true)
}
const ask = (id: string, w: number, h: number, more: Partial<Ask> = {}): Ask => ({ id, w, h, ...more })
/** A small seeded generator, so a failure repeats. */
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)

describe('pack', () => {
  it('leaves no hole, whatever the sizes and the order', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const r = rng(seed)
      const asks = Array.from({ length: Math.floor(r() * 16) }, (_, i) =>
        ask(`w${i}`, 2 + Math.floor(r() * 11), 4 + Math.floor(r() * 21), { rigid: r() < 0.1, held: r() < 0.05 }),
      )
      tiles(asks, 12)
      tiles(asks.map((a) => ({ ...a, w: a.w <= 6 ? 1 : 2 })), 2)
    }
  })

  it('draws a board asking for its drawn sizes just the same, so a resize let go does not jump', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const r = rng(seed)
      const asks = Array.from({ length: Math.floor(r() * 16) }, (_, i) => ask(`w${i}`, 2 + Math.floor(r() * 11), 4 + Math.floor(r() * 21)))
      const got = pack(asks, 12)
      expect(pack(asks.map((a) => ({ id: a.id, w: got.get(a.id)!.w, h: got.get(a.id)!.h })), 12)).toEqual(got)
    }
  })

  it('leaves a board that already fits as it is', () => {
    const asks = [ask('a', 4, 15), ask('b', 5, 12), ask('c', 3, 12), ask('d', 8, 3), ask('e', 6, 7), ask('f', 6, 7)]
    const got = pack(asks, 12)
    for (const a of asks) expect(got.get(a.id)).toMatchObject({ w: a.w, h: a.h })
    expect(got.get('d')).toEqual({ x: 4, y: 12, w: 8, h: 3 })
  })

  it('keeps the size of the widget being sized by hand, and moves its neighbour', () => {
    const got = pack([ask('a', 4, 9, { held: true }), ask('b', 6, 9)], 12)
    expect(got.get('a')).toMatchObject({ w: 4, h: 9 })
    expect(got.get('b')).toMatchObject({ x: 4, w: 8, h: 9 })
  })

  it('narrows a full-width widget sized by hand even when the next one is wide', () => {
    const got = pack([ask('a', 8, 9, { held: true }), ask('b', 10, 9)], 12)
    expect(got.get('a')).toMatchObject({ w: 8, h: 9 })
    expect(got.get('b')).toMatchObject({ x: 8, w: 4, h: 9 })
  })

  it('fits the default board within a row or a column of what its widgets ask for', () => {
    for (const closed of [false, true])
      for (const cols of [12, 2]) {
        const asks = DEFAULT_LAYOUT.map((w) => {
          const notice = closed && w.kind === 'trades'
          return ask(w.kind, cols === 12 ? w.w : w.w <= 6 ? 1 : 2, notice ? 2 : w.h, { rigid: notice })
        })
        const got = pack(asks, cols)
        for (const a of asks) {
          const s = got.get(a.id)!
          expect(s.h - a.h, `${a.id} rows, ${cols} columns`).toBeLessThanOrEqual(1)
          expect(s.w - a.w, `${a.id} columns of ${cols}`).toBeGreaterThanOrEqual(cols === 12 ? -2 : 0)
        }
      }
  })

  it('keeps the closed trades notice at its two rows', () => {
    const got = pack([ask('a', 4, 15), ask('b', 5, 12), ask('c', 3, 12), ask('t', 7, 2, { rigid: true }), ask('d', 5, 9), ask('e', 4, 9), ask('f', 4, 9)], 12)
    expect(got.get('t')).toMatchObject({ h: 2 })
  })
})
