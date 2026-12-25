// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import MatchupsView from '../MatchupsView'

const player = (name: string) => ({ name, pos: 'RB', team: 'JAX' })
const fantasy = {
  data: { provider: 'sleeper', players: { a: player('Travis Etienne Jr.'), b: player('Kenneth Walker III') } },
  analysis: { myRosterId: 1, teamById: { 1: { name: 'One' }, 2: { name: 'Two' } } },
  openMatchup: () => {},
}
vi.mock('@/shared/store/fantasy', () => ({ useFantasy: () => fantasy, useFantasyMaybe: () => null }))
vi.mock('@/shared/ui/TeamName', () => ({ default: () => null }))
vi.mock('@/shared/ui/matchup', async (original) => ({
  ...(await original<typeof import('@/shared/ui/matchup')>()),
  useMatchups: () => ({
    live: true,
    week: 5,
    slate: { matchups: [{ a: { rosterId: 1 }, b: { rosterId: 2 }, pA: 0.5 }] },
    read: () => ({
      a: { rosterId: 1, mu: 100 },
      b: { rosterId: 2, mu: 99 },
      p: 0.5,
      started: false,
      close: false,
      deciders: [{ id: 'a', owner: 1 }, { id: 'b', owner: 2 }],
    }),
  }),
}))
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
afterEach(cleanup)

it('names players by surname, not by a generational suffix', () => {
  const { container } = render(<MatchupsView />)
  expect(container.textContent).toContain('Etienne and Walker')
  expect(container.textContent).not.toMatch(/Jr\.|III/)
})
