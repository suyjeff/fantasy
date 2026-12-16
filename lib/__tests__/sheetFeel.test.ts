import { beforeEach, describe, expect, it, vi } from 'vitest'

// A sheet's swipe and the tick at its line (half shown): mid-gesture on Android, on the lift on iOS, and only for the
// finger's own moves.

const h = vi.hoisted(() => ({ mid: true, ticks: 0 }))
vi.mock('../../lib/haptics', () => ({ haptic: { midGesture: () => h.mid, tick: () => (h.ticks++, true) } }))

import { opensOnRelease, sheetFeel, trailSpeed } from '../../components/ds/sheetFeel'

// A sheet 600px tall: `pos` px toward open, shown = pos / 600.
const H = 600
const at = (f: ReturnType<typeof sheetFeel>, shown: number, t: number, byScroll = true) => f.moved(shown, shown * H, t, byScroll)

beforeEach(() => {
  h.ticks = 0
})

describe('mid-gesture (Android)', () => {
  beforeEach(() => (h.mid = true))

  it('ticks each time the finger carries the sheet across half, and not on the lift', () => {
    const f = sheetFeel()
    f.grab(1)
    at(f, 0.8, 0)
    at(f, 0.45, 50)
    at(f, 0.3, 100)
    at(f, 0.6, 150)
    expect(h.ticks).toBe(2)
    f.lift(0.6, 200)
    expect(h.ticks).toBe(2)
  })

  it('stays silent when a resize moves the line under a resting finger', () => {
    const f = sheetFeel()
    f.grab(0.55)
    // The sheet's content grew (or the phone turned): what shows drops past half with no scroll.
    f.moved(0.45, 0.55 * H, 50, false)
    expect(h.ticks).toBe(0)
    // The finger then carries it back across: that one is felt.
    at(f, 0.6, 100)
    expect(h.ticks).toBe(1)
  })

  it('stays silent for the springs and momentum, with no finger down', () => {
    const f = sheetFeel()
    at(f, 0.1, 0)
    at(f, 0.9, 100)
    f.grab(0.9)
    f.lift(0.9, 120)
    at(f, 0.2, 300)
    expect(h.ticks).toBe(0)
  })

  it('ticks a drawer dragged from outside as it crosses', () => {
    const f = sheetFeel()
    f.tracked(0.1)
    f.tracked(0.6)
    f.tracked(0.4)
    expect(h.ticks).toBe(2)
    expect(f.released(true)).toBe(false)
  })
})

describe('on the lift (iOS)', () => {
  beforeEach(() => (h.mid = false))

  it('plays nothing mid-drag and ticks a slow let-go past half', () => {
    const f = sheetFeel()
    f.grab(1)
    for (let i = 0; i <= 10; i++) at(f, 1 - i * 0.06, i * 30)
    expect(h.ticks).toBe(0)
    // Held still at 40% for a beat, then let go: it closes.
    at(f, 0.4, 600)
    expect(f.lift(0.4, 800)).toBe(true)
  })

  it('stays silent for a flick back up from 40%, which reopens it', () => {
    const f = sheetFeel()
    f.grab(1)
    at(f, 0.3, 0)
    at(f, 0.33, 40)
    at(f, 0.4, 80)
    expect(trailSpeed([{ x: 0.3 * H, t: 0 }, { x: 0.4 * H, t: 80 }], 80)).toBeGreaterThan(400)
    expect(f.lift(0.4, 90)).toBe(false)
  })

  it('ticks a hard flick down from 70%, which closes it', () => {
    const f = sheetFeel()
    f.grab(1)
    at(f, 0.9, 0)
    at(f, 0.8, 30)
    at(f, 0.7, 60)
    expect(f.lift(0.7, 70)).toBe(true)
  })

  it('ticks a drawer let go open, not one let go shut', () => {
    const f = sheetFeel()
    expect(f.released(false)).toBe(false)
    expect(f.released(true)).toBe(true)
  })

  it('ignores a lift with no finger on the sheet', () => {
    const f = sheetFeel()
    expect(f.lift(0.2, 0)).toBe(false)
  })
})

describe('opensOnRelease', () => {
  it('decides as SwipeSheet release does', () => {
    expect(opensOnRelease(0, 0.6)).toBe(true)
    expect(opensOnRelease(0, 0.4)).toBe(false)
    expect(opensOnRelease(500, 0.2)).toBe(true)
    expect(opensOnRelease(-500, 0.8)).toBe(false)
  })
})
