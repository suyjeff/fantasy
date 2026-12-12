import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The real library on an iPhone (no Vibration API: it clicks a hidden switch, and each toggle is one tick), run on a
// frame clock: a pattern's later ticks are clicked from requestAnimationFrame, so each must land at 120, 60 and 30fps
// (Low Power Mode) alike, once per pulse.

let frames: FrameRequestCallback[] = []
let clock = 0
let haptics: typeof import('../haptics')

beforeAll(async () => {
  expect('vibrate' in navigator).toBe(false)
  window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)', media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  haptics = await import('../haptics')
})

beforeEach(() => {
  haptics.resetHaptics()
  frames = []
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

/** Plays `name` after a tap at a frame boundary, runs frames every `period` ms, and returns when the switch toggled. */
const run = (name: Parameters<typeof haptics.haptic.play>[0], period: number, offset = 0) => {
  clock += 5000
  const e = new Event('touchend')
  Object.defineProperty(e, 'touches', { value: [] })
  window.dispatchEvent(e)
  const start = clock
  const toggles: number[] = []
  // The switch the library builds on the first haptic: count its toggles from then on.
  let input: HTMLInputElement | null = document.querySelector('label[for^="web-haptics"] input')
  const watch = () => input?.addEventListener('change', () => toggles.push(Math.round(clock - start)))
  watch()
  expect(haptics.haptic.play(name)).toBe(true)
  if (!input) {
    input = document.querySelector('label[for^="web-haptics"] input')
    // The first, synchronous tick happened before the switch could be watched.
    toggles.push(0)
    watch()
  }
  for (let t = offset; t < 600; t += period) {
    clock = start + t
    const due = frames
    frames = []
    for (const f of due) f(clock)
  }
  return toggles
}

describe('on iOS', () => {
  it('builds no switch until a haptic plays, and keeps a gesture for the lift', () => {
    expect(haptics.haptic.midGesture()).toBe(false)
    expect(document.querySelector('label[for^="web-haptics"]')).toBeNull()
  })

  for (const fps of [120, 60, 30]) {
    for (const offset of [0, 7, 15]) {
      it(`ticks once per pulse at ${fps}fps (first frame ${offset}ms after the tap)`, () => {
        const period = 1000 / fps
        const at = (n: 'tick' | 'warn' | 'success' | 'error') => run(n, period, Math.min(offset, period - 1))
        expect(at('tick')).toHaveLength(1)
        expect(at('warn')).toHaveLength(2)
        expect(at('success')).toHaveLength(2)
        expect(at('error')).toHaveLength(3)
      })
    }
  }
})
