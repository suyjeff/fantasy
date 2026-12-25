// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { DEFAULT_LAYOUT, loadLayout } from '../DashboardView'

afterEach(() => localStorage.clear())
const saved = (xs: unknown) => localStorage.setItem('ff:dash:v1', typeof xs === 'string' ? xs : JSON.stringify(xs))

it('keeps a matchup widget the height it was dragged to', () => {
  const mine = [{ id: 'w1', kind: 'matchup', w: 4, h: 12, ch: 2 }]
  saved(mine)
  expect(loadLayout()).toEqual(mine)
})

it('falls back to the default board for one it cannot read', () => {
  for (const bad of ['{', { id: 'w1' }, [{ id: 'w1', kind: 'gone', w: 4, h: 9 }]]) {
    saved(bad)
    expect(loadLayout()).toBe(DEFAULT_LAYOUT)
  }
})
