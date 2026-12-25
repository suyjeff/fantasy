// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { showFixture } from '@/__tests__/fixturePage'
import { usePlayoffs } from '@/shared/hooks/usePlayoffs'
import PlayoffsView from '../PlayoffsView'
import { RoundGames } from '../Road'

afterEach(cleanup)

it('offers Champions only where past seasons can be read', () => {
  showFixture()
  const { queryAllByRole, unmount } = render(<PlayoffsView sub="race" onSub={() => {}} />)
  expect(queryAllByRole('tab', { name: 'Champions' })).toHaveLength(1)
  unmount()
  showFixture(({ data }) => ({ data: { ...data, provider: 'espn' } }))
  const espn = render(<PlayoffsView sub="history" onSub={() => {}} />)
  expect(espn.queryAllByRole('tab', { name: 'Champions' })).toHaveLength(0)
  expect(espn.getByRole('tab', { selected: true }).textContent).toBe('The race')
})

it('survives its bracket going away', () => {
  showFixture()
  const Round = ({ drawn }: { drawn: boolean }) => {
    const p = usePlayoffs()
    return <RoundGames p={{ ...p, round: 0, winners: drawn ? p.winners : null }} />
  }
  const { rerender, container } = render(<Round drawn />)
  rerender(<Round drawn={false} />)
  expect(container.textContent).toBe('')
})
