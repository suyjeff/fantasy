// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Slider } from '../Slider'

afterEach(cleanup)

it('is named by its label and read with its unit', () => {
  render(<Slider label="Least gain" value={2} min={0} max={5} step={1} onChange={() => {}} format={(v) => `+${v}/wk`} />)
  expect(screen.getByLabelText('Least gain').getAttribute('aria-valuetext')).toBe('+2/wk')
})
