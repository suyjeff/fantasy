// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The real library on a phone with the Vibration API (Android): what navigator.vibrate is asked to play for each
// haptic. Its support is read as it loads, so vibrate is stubbed before the module is imported.

const vibrate = vi.fn((_: number | number[]) => true)
let haptics: typeof import('../haptics')

beforeAll(async () => {
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate })
  window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)', media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  haptics = await import('../haptics')
})

let clock = 50_000
beforeEach(() => {
  haptics.resetHaptics()
  vibrate.mockClear()
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

const tapThen = (fn: () => void) => {
  clock += 1000
  const e = new Event('touchend')
  Object.defineProperty(e, 'touches', { value: [] })
  window.dispatchEvent(e)
  fn()
}

describe('on Android', () => {
  it('vibrates each haptic for as long as it says, and builds no switch', () => {
    const { haptic } = haptics
    const played: Record<string, unknown> = {}
    for (const name of ['tick', 'toggle', 'tap', 'lift', 'drop', 'warn', 'success', 'error'] as const) {
      tapThen(() => haptic.play(name))
      played[name] = vibrate.mock.calls.at(-1)?.[0]
    }
    expect(played).toEqual({
      tick: [7],
      toggle: [9],
      tap: [11],
      lift: [10],
      drop: [14],
      // Knocks at full strength, start to start 130, 90 and 110ms apart.
      warn: [12, 118, 12],
      success: [8, 82, 14],
      error: [12, 98, 12, 98, 12],
    })
    expect(document.querySelector('label')).toBeNull()
    // Haptics play mid-gesture here, so a sheet's threshold ticks as it is crossed.
    expect(haptic.midGesture()).toBe(true)
  })

  it('stays still when nothing touched it', () => {
    clock += 5000
    haptics.haptic.tick()
    expect(vibrate).not.toHaveBeenCalled()
  })
})
