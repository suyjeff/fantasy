// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PULL_EDGE, pullDrawer, pullHandoff } from '../pullDrawer'

// The phone drawer's swipe to open, from the top bar: what it takes, what it leaves to the browser and the buttons.

let reduce = false
vi.mock('@/shared/ds', async (orig) => ({ ...(await orig<typeof import('@/shared/ds')>()), reducedMotion: () => reduce }))

const fire = (el: HTMLElement, type: string, x: number | null, y = 20, t = 0, fingers = 1) => {
  const e = new Event(type, { bubbles: true, cancelable: true })
  const pts = x == null ? [] : Array.from({ length: fingers }, () => ({ clientX: x, clientY: y }))
  Object.defineProperty(e, 'touches', { value: pts })
  Object.defineProperty(e, 'timeStamp', { value: t })
  el.dispatchEvent(e)
  return e
}

describe('pullDrawer', () => {
  let bar: HTMLElement
  let calls: string[]
  let stop: () => void
  let pull: { current: Parameters<typeof pullHandoff>[0] }
  let flung: { current: number | null }
  beforeEach(() => {
    reduce = false
    bar = document.createElement('header')
    document.body.appendChild(bar)
    calls = []
    pull = { current: null }
    flung = { current: null }
    stop = pullDrawer(
      bar,
      pull,
      {
        open: (follow) => calls.push(`open ${follow}`),
        track: (px) => calls.push(`track ${Math.round(px)}`),
        release: (v) => calls.push(`release ${Math.round(v)}`),
      },
      flung,
    )
  })
  afterEach(() => {
    stop()
    bar.remove()
  })

  it('brings the drawer in under a rightward drag, then lets go at the finger’s speed', () => {
    fire(bar, 'touchstart', 120, 20, 0)
    const first = fire(bar, 'touchmove', 132, 21, 16)
    expect(first.defaultPrevented).toBe(true)
    fire(bar, 'touchmove', 172, 22, 32)
    fire(bar, 'touchmove', 212, 22, 48)
    const end = fire(bar, 'touchend', null, 20, 64)
    // No click on the button the drag began on.
    expect(end.defaultPrevented).toBe(true)
    expect(calls.slice(0, 3)).toEqual(['open true', 'track 40', 'track 80'])
    expect(calls[3]).toBe('release 2500')
  })

  it('leaves a touch at the screen’s left edge to Safari’s back swipe', () => {
    fire(bar, 'touchstart', PULL_EDGE - 1, 20)
    const m = fire(bar, 'touchmove', PULL_EDGE + 80, 20, 16)
    fire(bar, 'touchend', null, 20, 32)
    expect(m.defaultPrevented).toBe(false)
    expect(calls).toEqual([])
  })

  it('leaves a vertical or leftward drag, a tap and two fingers alone', () => {
    for (const [dx, dy] of [
      [6, 40],
      [-40, 2],
      [3, 2],
    ]) {
      fire(bar, 'touchstart', 120, 20)
      const m = fire(bar, 'touchmove', 120 + dx, 20 + dy, 16)
      const end = fire(bar, 'touchend', null, 20, 32)
      expect(m.defaultPrevented).toBe(false)
      expect(end.defaultPrevented).toBe(false)
    }
    fire(bar, 'touchstart', 120, 20, 0, 2)
    fire(bar, 'touchmove', 200, 20, 16, 2)
    expect(calls).toEqual([])
  })

  it('lets go when a second finger lands mid-drag', () => {
    fire(bar, 'touchstart', 120, 20, 0)
    fire(bar, 'touchmove', 140, 20, 16)
    fire(bar, 'touchmove', 180, 20, 32)
    fire(bar, 'touchstart', 180, 20, 400, 2)
    fire(bar, 'touchmove', 260, 20, 416, 2)
    expect(calls).toEqual(['open true', 'track 40', 'release 0'])
  })

  it('just opens under reduced motion, once the drag is clearly across', () => {
    reduce = true
    fire(bar, 'touchstart', 120, 20, 0)
    fire(bar, 'touchmove', 135, 20, 16)
    expect(calls).toEqual([])
    fire(bar, 'touchmove', 170, 20, 32)
    fire(bar, 'touchmove', 220, 20, 48)
    fire(bar, 'touchend', null, 20, 64)
    expect(calls).toEqual(['open false'])
  })

  it('keeps a flick for a drawer still mounting, whatever touch comes next', () => {
    fire(bar, 'touchstart', 120, 20, 0)
    fire(bar, 'touchmove', 132, 21, 16)
    fire(bar, 'touchmove', 212, 22, 48)
    fire(bar, 'touchend', null, 20, 64)
    // A new touch on the bar before the drawer has mounted and taken the flick.
    fire(bar, 'touchstart', 150, 20, 70)
    expect(pullHandoff(pull.current, flung.current)).toEqual({ release: 2500 })
    // Or a second finger landing mid-drag, which ends the pull outright.
    flung.current = null
    fire(bar, 'touchend', null, 20, 80)
    fire(bar, 'touchstart', 120, 20, 100)
    fire(bar, 'touchmove', 132, 21, 116)
    fire(bar, 'touchmove', 172, 22, 132)
    fire(bar, 'touchstart', 172, 20, 140, 2)
    expect(pull.current).toBe(null)
    expect(pullHandoff(pull.current, flung.current)).toEqual({ release: 2500 })
    // A drag still in hand is taken up where the finger is.
    fire(bar, 'touchend', null, 20, 150)
    fire(bar, 'touchstart', 120, 20, 200)
    fire(bar, 'touchmove', 132, 21, 216)
    fire(bar, 'touchmove', 162, 21, 232)
    expect(pullHandoff(pull.current, flung.current)).toEqual({ track: 30 })
  })
})
