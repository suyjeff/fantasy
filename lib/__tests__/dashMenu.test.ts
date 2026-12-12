import { describe, expect, it } from 'vitest'
import { menuControls } from '../../components/views/DashboardView'

// What a widget's menu offers at each layout (components/views/DashboardView.tsx): only settings that change the board.
describe('the dashboard widget menu', () => {
  it('on a phone: one column at natural height, so only the channel and the order (up and down)', () => {
    expect(menuControls('stack')).toEqual({ width: null, height: false, channel: true, order: 'vertical' })
  })
  it('from md: two columns on the row grid, so half or full width and the height', () => {
    expect(menuControls('halves')).toEqual({ width: 'halves', height: true, channel: true, order: 'horizontal' })
  })
  it('from xl: the 12-column grid, every width', () => {
    expect(menuControls('grid')).toEqual({ width: 'cols', height: true, channel: true, order: 'horizontal' })
  })
})
