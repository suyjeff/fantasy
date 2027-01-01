// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { showFixture } from '@/__tests__/fixturePage'
import type { Title } from '@/data/champions'
import { History } from '../History'

const read = vi.hoisted(() => ({ rounds: [] as { titles: Title[]; missed: string[] }[] }))
vi.mock('@/data/champions', async (real) => ({
  ...(await real<typeof import('@/data/champions')>()),
  async *readTitles(_: unknown, __: unknown, missed: (what: string) => void) {
    const round = read.rounds.shift()!
    round.missed.forEach(missed)
    yield* round.titles
  },
}))
afterEach(cleanup)

const title = (season: string): Title => ({ season, champion: { owner: '', now: null, name: `Won ${season}`, avatar: null, seed: null, points: null }, runnerUp: null })

it('says which seasons didn’t load, and reads them again when asked', async () => {
  read.rounds = [
    { titles: [title('2025'), title('2023')], missed: ['2024'] },
    { titles: [title('2025'), title('2024'), title('2023')], missed: [] },
  ]
  showFixture()
  const { getByRole, findByText, getAllByRole } = render(<History />)
  await findByText(/didn’t load/)
  expect(getByRole('status').textContent).toBe('2024 didn’t load.Try again')
  expect(getAllByRole('listitem')).toHaveLength(2)
  fireEvent.click(getAllByRole('button', { name: 'Try again' })[0])
  await findByText('Won 2024')
  expect(getAllByRole('listitem')).toHaveLength(3)
  expect(getByRole('status').textContent).toBe('')
})

it('doesn’t say there was never a champion when none could be read', async () => {
  read.rounds = [{ titles: [], missed: ['2025', 'seasons before 2025'] }]
  showFixture()
  const { findByText, queryByText } = render(<History />)
  await findByText(/didn’t load/)
  expect(queryByText(/No champion yet/)).toBeNull()
})
