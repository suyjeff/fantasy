// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { fixtureLeague } from '@/__tests__/assistantFixture'
import PlayersView from '../PlayersView'

vi.mock('@/shared/store/fantasy', () => ({ useFantasy: () => ({ openPlayer: () => {}, adjust: { all: {} } }), useFantasyMaybe: () => null }))
vi.mock('@/shared/ui/PlayerName', () => ({ default: ({ id }: { id: string }) => <span className="ff-pn-name">{id}</span> }))
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
afterEach(cleanup)

it('sorts every player by a header, not only the rows showing', () => {
  const { data, analysis } = fixtureLeague()
  const season = Object.values(analysis.values)
  // A bench player far down the list by wins, given the league's highest scoring average.
  const last = [...season].filter((v) => data.players[v.id]).sort((a, b) => a.war - b.war)[0]
  const values = { ...analysis.values, [last.id]: { ...last, ppg: 99 } }
  const { container } = render(<PlayersView data={data} analysis={{ ...analysis, values }} sub="todate" onSub={() => {}} />)
  const first = () => container.querySelector('tbody .ff-pn-name')?.textContent
  expect(season.length).toBeGreaterThan(60)
  expect(first()).not.toBe(last.id)
  fireEvent.click(screen.getByRole('button', { name: 'PPG' }))
  expect(first()).toBe(last.id)
})
