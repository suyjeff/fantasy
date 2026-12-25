// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The real library on an iPhone (no Vibration API). A switch clicked from code plays nothing there, so src/shared/lib/haptics
// never asks the library: the haptic is the switch under the finger (src/shared/ds/HapticSwitch), and the library's own
// hidden switch is never built.

let haptics: typeof import('../haptics')
let clock = 0

beforeAll(async () => {
  expect('vibrate' in navigator).toBe(false)
  window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)', media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  haptics = await import('../haptics')
})

beforeEach(() => {
  haptics.resetHaptics()
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

const tapped = () => {
  clock += 5000
  const e = new Event('touchend')
  Object.defineProperty(e, 'touches', { value: [] })
  window.dispatchEvent(e)
}

describe('on iOS', () => {
  it('takes the switch path and keeps a gesture for the lift', () => {
    expect(haptics.haptic.switchPath()).toBe(true)
    expect(haptics.haptic.midGesture()).toBe(false)
  })

  it('plays every name as the switch tap, and builds no hidden switch of its own', () => {
    for (const name of ['tick', 'toggle', 'tap', 'warn', 'success', 'error'] as const) {
      tapped()
      haptics.switchTapped()
      expect(haptics.haptic.play(name)).toBe(true)
    }
    tapped()
    expect(haptics.haptic.play('tick')).toBe(false)
    expect(document.querySelector('label[for^="web-haptics"]')).toBeNull()
  })
})
