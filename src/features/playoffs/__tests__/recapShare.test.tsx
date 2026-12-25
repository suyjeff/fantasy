// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { showFixture } from '@/__tests__/fixturePage'
import { RoundRecapSheet } from '../BracketSheets'

vi.mock('../recapCard', () => ({ shareRecap: async () => 'failed' }))
vi.mock('@/shared/hooks/usePlayoffs', async (original) => ({
  ...(await original<typeof import('@/shared/hooks/usePlayoffs')>()),
  usePlayoffs: () => ({ winners: { rounds: [{ index: 0, name: 'Quarterfinals', weeks: [15], games: [] }], seeds: {}, champion: null }, odds: null, title: () => null }),
}))
afterEach(cleanup)

it('says so when the recap picture could not be made', async () => {
  showFixture()
  const { getByRole, findByRole } = render(<RoundRecapSheet round={0} />)
  fireEvent.click(getByRole('button', { name: 'Share' }))
  await findByRole('button', { name: 'Couldn’t save' })
})
