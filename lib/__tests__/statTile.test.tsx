import { cleanup, render } from '@testing-library/react'
import React from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Stat, isStatPlaceholder } from '../../components/ui'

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
})
