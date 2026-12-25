// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { showFixture } from '@/__tests__/fixturePage'
import PowerView from '../PowerView'

afterEach(cleanup)

it('shows ties in the record under every ranking model', () => {
  const { data, analysis } = showFixture(({ analysis: a }) => ({
    analysis: { ...a, seasonById: Object.fromEntries(Object.entries(a.seasonById).map(([id, s]) => [id, { ...s, wins: 7, losses: 6, ties: 1 }])) },
  }))
  const { container, getByRole } = render(<PowerView data={data} analysis={analysis} sub="rankings" onSub={() => {}} onTeam={() => {}} weights={{ allPlay: 1, points: 1, recent: 1, roster: 1, efficiency: 1 }} />)
  for (const model of ['Forecast', 'Composite', 'Elo']) {
    fireEvent.click(getByRole('radio', { name: model }))
    expect(container.querySelector('table')!.textContent, model).toContain('7-6-1')
  }
})
