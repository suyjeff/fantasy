// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { haptic } from '../haptics'

// Rendered on the server (the static export's build): the module loads and every call is a quiet no-op.

describe('haptics without a browser', () => {
  it('loads, reports no touch screen, and plays nothing', () => {
    expect(typeof window).toBe('undefined')
    expect(haptic.available()).toBe(false)
    expect(haptic.tick()).toBe(false)
    expect(haptic.success({ late: true })).toBe(false)
    expect(haptic.column(null)).toBe(false)
    haptic.setEnabled(false)
    expect(haptic.enabled).toBe(false)
  })
})
