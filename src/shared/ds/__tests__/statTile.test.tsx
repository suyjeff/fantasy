// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Stat, isStatPlaceholder } from '..'

afterEach(cleanup)

describe('stat tile', () => {
  it('reads a dash, an ellipsis or nothing as no value', () => {
    for (const v of ['–', '—', '-', '…', '#–', '', null, undefined]) expect(isStatPlaceholder(v)).toBe(true)
    for (const v of ['0', '0.0', '#4', '-9.0', '−9.0', 'WR', 107.3, 0]) expect(isStatPlaceholder(v)).toBe(false)
  })

  it('keeps the unit and the comparison beside a real value', () => {
    const { container } = render(<Stat label="Lineup strength" value="107.3" unit="pts/wk" vs={{ d: 3.8, ref: 'vs avg 103.5' }} />)
    expect(container.textContent).toContain('107.3pts/wk')
    expect(container.textContent).toContain('+3.8\u00a0vs avg 103.5')
  })

  it('drops the unit and the comparison when the value is a placeholder', () => {
    for (const value of ['–', '…', null]) {
      const { container, unmount } = render(<Stat label="Lineup strength" value={value} unit="pts/wk" vs={{ d: 0, ref: 'vs avg 103.5' }} sub="thinnest at RB" />)
      expect(container.textContent).not.toContain('pts/wk')
      expect(container.textContent).not.toContain('vs avg')
      // Plain context still shows.
      expect(container.textContent).toContain('thinnest at RB')
      unmount()
    }
  })

  it('shows one note at most: the comparison, else the badge, else the plain fact', () => {
    const { container, unmount } = render(<Stat label="Lineup strength" value="107.3" unit="pts/wk" vs={{ d: 3.8, ref: 'vs avg' }} flag={{ text: '4th of 12', tone: 'pos' }} sub="thinnest at RB" />)
    expect(container.textContent).toContain('+3.8\u00a0vs avg')
    expect(container.textContent).not.toContain('4th of 12')
    expect(container.textContent).not.toContain('thinnest at RB')
    expect(container.textContent).not.toContain('·')
    unmount()
    const badge = render(<Stat label="Lineup strength" value="107.3" flag={{ text: '4th of 12', tone: 'pos' }} sub="thinnest at RB" />)
    expect(badge.container.textContent).toContain('4th of 12')
    expect(badge.container.textContent).not.toContain('thinnest at RB')
  })

  it('keeps an explanation off the tile, in a tooltip and for screen readers', () => {
    const { container } = render(<Stat label="Injury cost" value="−9.0" unit="pts/wk" hint="Points a week lost to expected missed games." />)
    const tile = container.firstElementChild as HTMLElement
    expect(tile.getAttribute('title')).toBe('Points a week lost to expected missed games.')
    expect(container.querySelector('.sr-only')?.textContent).toContain('Points a week lost')
  })
})
