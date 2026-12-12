import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The haptics vocabulary over a stand-in for the library: what plays, when, and what stays silent.

const lib = vi.hoisted(() => ({ triggers: [] as unknown[], made: 0 }))
vi.mock('web-haptics', () => ({
  WebHaptics: class {
    // No Vibration API: the iOS path.
    static isSupported = false
    hapticLabel: HTMLLabelElement | null = null
    constructor() {
      lib.made++
    }
    // As the library builds its iOS switch: a label pinned to the screen's foot, around a checkbox.
    ensureDOM() {
      if (this.hapticLabel) return
      const label = document.createElement('label')
      Object.assign(label.style, { position: 'fixed', bottom: '10px', left: '10px', display: 'none' })
      const input = document.createElement('input')
      input.type = 'checkbox'
      label.appendChild(input)
      document.body.appendChild(label)
      this.hapticLabel = label
    }
    trigger(pattern: unknown) {
      lib.triggers.push(pattern)
      this.ensureDOM()
      return Promise.resolve()
    }
    destroy() {
      this.hapticLabel?.remove()
      this.hapticLabel = null
    }
  },
}))

import { COLUMN_GAP_MS, GAP_MS, HAPTICS, INTENT_MS, IOS_SEGMENT, MOMENTUM_MS, OUTCOME_MS, haptic, patternMs, patternOf, resetHaptics, swiping, type HapticName } from '../haptics'

let clock = 0
let coarse = true
const touch = (type: 'touchstart' | 'touchmove' | 'touchend', fingers: number, target: EventTarget = document.body) => {
  const e = new Event(type, { bubbles: true })
  Object.defineProperty(e, 'touches', { value: Array.from({ length: fingers }, () => ({})) })
  target.dispatchEvent(e)
}
/** A tap: down and up, `ms` from now. */
const tap = (target: EventTarget = document.body) => {
  touch('touchstart', 1, target)
  touch('touchend', 0, target)
}
const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))

beforeEach(() => {
  resetHaptics()
  lib.triggers = []
  lib.made = 0
  clock = 10_000
  coarse = true
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)' && coarse, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  document.body.innerHTML = ''
})
afterEach(() => vi.restoreAllMocks())

describe('vocabulary', () => {
  it('maps each name to its own pattern', () => {
    const names = Object.keys(HAPTICS) as HapticName[]
    for (const name of names) {
      tap()
      clock += 500
      lib.triggers = []
      if (name === 'column') {
        touch('touchstart', 1)
        expect(haptic.column()).toBe(true)
      } else expect(haptic.play(name)).toBe(true)
      expect(lib.triggers).toEqual([patternOf(name)])
      clock += 500
    }
    // Every pattern is told apart from the others.
    expect(new Set(names.map((n) => JSON.stringify(HAPTICS[n].pattern))).size).toBe(names.length)
  })

  it('keeps the single pulses light and the outcomes short', () => {
    for (const n of ['column', 'tick', 'toggle', 'tap', 'lift', 'drop'] as const) {
      expect(HAPTICS[n].pattern).toHaveLength(1)
      expect(HAPTICS[n].pattern[0].duration).toBeLessThanOrEqual(14)
    }
    // Lighter to heavier, as the weight of what they answer.
    const ms = (n: HapticName) => HAPTICS[n].pattern[0].duration
    expect(ms('column')).toBeLessThan(ms('tick'))
    expect(ms('tick')).toBeLessThan(ms('toggle'))
    expect(ms('toggle')).toBeLessThan(ms('tap'))
    expect(ms('drop')).toBeGreaterThan(ms('lift'))
    for (const n of ['warn', 'success', 'error'] as const) {
      const total = HAPTICS[n].pattern.reduce((t, v) => t + v.duration + (v.delay ?? 0), 0)
      expect(total).toBeLessThanOrEqual(260)
    }
    expect(HAPTICS.success.pattern).toHaveLength(2)
    expect(HAPTICS.warn.pattern).toHaveLength(2)
    expect(HAPTICS.error.pattern).toHaveLength(3)
  })

  it('spaces multi-pulse patterns so iOS ticks once per pulse, even at 30fps', () => {
    // The library ticks iOS's switch once an on-segment begins, if 16 + (1 − intensity) × 184 ms have passed since the
    // last tick, and again only after that long: each pulse must start at least that long after the one before (with
    // room to spare for a late frame), be shorter than it, and outlast a 30fps frame so one always lands in it.
    // (hapticsIos.test.ts runs the real library on a frame clock.)
    for (const n of ['warn', 'success', 'error'] as const) {
      const p = HAPTICS[n].ios!
      expect(p.length).toBe(HAPTICS[n].pattern.length)
      for (let i = 0; i < p.length; i++) {
        const need = 16 + (1 - (p[i].intensity ?? 0.5)) * 184
        expect(p[i].duration).toBeGreaterThanOrEqual(IOS_SEGMENT)
        expect(p[i].duration).toBeGreaterThan(1000 / 30)
        expect(p[i].duration).toBeLessThan(need)
        if (i > 0) expect(p[i - 1].duration + (p[i].delay ?? 0)).toBeGreaterThanOrEqual(need + 10)
      }
      // The same rhythm as Android's knocks.
      const starts = (q: typeof p) => q.reduce<number[]>((a, v, i) => [...a, i ? a[i - 1] + q[i - 1].duration + (v.delay ?? 0) : 0], [])
      expect(starts(p)).toEqual(starts(HAPTICS[n].pattern))
    }
  })

  it('ranks outcomes over selection', () => {
    const r = (n: HapticName) => HAPTICS[n].rank
    expect(r('column')).toBeLessThan(r('tick'))
    expect(r('tick')).toBeLessThan(r('tap'))
    expect(r('tap')).toBeLessThan(r('warn'))
    expect(r('warn')).toBeLessThan(r('error'))
  })
})

describe('gating', () => {
  it('plays nothing on a fine pointer', () => {
    coarse = false
    tap()
    expect(haptic.tick()).toBe(false)
    expect(haptic.available()).toBe(false)
    expect(lib.triggers).toHaveLength(0)
  })

  it('plays nothing with the setting off, and again once it is on', () => {
    expect(haptic.enabled).toBe(true)
    haptic.setEnabled(false)
    expect(haptic.enabled).toBe(false)
    tap()
    expect(haptic.tick()).toBe(false)
    haptic.setEnabled(true)
    expect(haptic.tick()).toBe(true)
    expect(lib.triggers).toHaveLength(1)
  })

  it('answers only a touch just made', () => {
    // Nothing touched yet: data arriving, a timer, a first load.
    expect(haptic.tick()).toBe(false)
    tap()
    clock += INTENT_MS - 1
    expect(haptic.tick()).toBe(true)
    clock += GAP_MS + 2
    expect(haptic.tick()).toBe(false)
  })

  it('stays silent for the keyboard, even just after a touch', () => {
    tap()
    clock += 5
    key()
    expect(haptic.tick()).toBe(false)
    tap()
    expect(haptic.tick()).toBe(true)
  })

  it('lets an outcome that waited on the network answer the touch that asked', () => {
    tap()
    clock += 4000
    expect(haptic.success()).toBe(false)
    expect(haptic.success({ late: true })).toBe(true)
    clock += OUTCOME_MS
    expect(haptic.error({ late: true })).toBe(false)
  })

  it('counts a pen or touch pointer, never the mouse', () => {
    window.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'mouse' }))
    expect(haptic.tick()).toBe(false)
    window.dispatchEvent(Object.assign(new Event('pointerup'), { pointerType: 'touch' }))
    expect(haptic.tick()).toBe(true)
  })

  it('keeps a touch drag alive through the drag events that replace the touch', () => {
    touch('touchstart', 1)
    window.dispatchEvent(new Event('dragstart'))
    expect(haptic.lift()).toBe(true)
    // The browser's drag ends the touch; dragover keeps arriving while the widget is held.
    touch('touchend', 0)
    for (let i = 0; i < 6; i++) {
      clock += 400
      window.dispatchEvent(new Event('dragover'))
    }
    expect(haptic.drop()).toBe(true)
  })
})

describe('throttle', () => {
  it('plays a burst once', () => {
    tap()
    expect(haptic.tick()).toBe(true)
    clock += GAP_MS - 1
    expect(haptic.tick()).toBe(false)
    expect(haptic.toggle()).toBe(true)
    clock += 1
    // A primitive and its caller answering one tap: the second, no heavier, is dropped.
    expect(haptic.tick()).toBe(false)
    clock += GAP_MS
    expect(haptic.tick()).toBe(true)
    expect(lib.triggers).toEqual([HAPTICS.tick.pattern, HAPTICS.toggle.pattern, HAPTICS.tick.pattern])
  })

  it('lets nothing lighter cut a pattern short while it plays', () => {
    tap()
    expect(haptic.error()).toBe(true)
    const ends = patternMs(patternOf('error'))
    expect(ends).toBeGreaterThan(200)
    clock += GAP_MS + 10
    // A tick 50ms into three knocks would replace the rest (vibrate) or drop the ticks left (iOS).
    expect(haptic.tick()).toBe(false)
    clock += ends - GAP_MS - 20
    expect(haptic.tap()).toBe(false)
    // As heavy, it may follow once the gap has passed; once the pattern ends, anything may.
    expect(haptic.error()).toBe(true)
    clock += patternMs(patternOf('error')) + 1
    expect(haptic.tick()).toBe(true)
  })

  it('lets a heavier haptic through a lighter one, not the other way', () => {
    tap()
    expect(haptic.warn()).toBe(true)
    clock += 5
    expect(haptic.tap()).toBe(false)
    expect(haptic.error()).toBe(true)
  })

  it('spaces column ticks further apart than the rest', () => {
    const table = document.createElement('div')
    const cell = document.createElement('span')
    table.appendChild(cell)
    document.body.appendChild(table)
    touch('touchstart', 1, cell)
    expect(haptic.column(table)).toBe(true)
    clock += GAP_MS + 1
    expect(haptic.column(table)).toBe(false)
    clock += COLUMN_GAP_MS
    expect(haptic.column(table)).toBe(true)
  })
})

describe('columns', () => {
  let table: HTMLElement
  let cell: HTMLElement
  beforeEach(() => {
    table = document.createElement('div')
    cell = document.createElement('span')
    table.appendChild(cell)
    document.body.appendChild(table)
  })

  it('tick only while a finger swipes that table, or its momentum carries on', () => {
    // No finger: a layout change or a scroll the page made.
    expect(haptic.column(table)).toBe(false)
    touch('touchstart', 1, cell)
    expect(swiping(table)).toBe(true)
    expect(haptic.column(table)).toBe(true)
    touch('touchend', 0, cell)
    clock += MOMENTUM_MS - 10
    expect(haptic.column(table)).toBe(true)
    clock += 20
    expect(swiping(table)).toBe(false)
    expect(haptic.column(table)).toBe(false)
  })

  it('ignore a finger on something else', () => {
    touch('touchstart', 1, document.body)
    expect(haptic.column(table)).toBe(false)
    expect(lib.triggers).toHaveLength(0)
  })
})

describe('the library', () => {
  it('says a gesture waits for the lift where there is no Vibration API (iOS)', () => {
    expect(haptic.midGesture()).toBe(false)
  })

  it('is made once, on the first haptic that plays', () => {
    expect(lib.made).toBe(0)
    expect(haptic.tick()).toBe(false)
    expect(lib.made).toBe(0)
    tap()
    haptic.tick()
    clock += 100
    haptic.tap()
    expect(lib.made).toBe(1)
  })

  it('has its iOS switch kept out of the layout, focus, the accessibility tree and the page', () => {
    tap()
    haptic.tick()
    const label = document.querySelector('label')!
    expect(label).toBeTruthy()
    expect(label.style.position).toBe('absolute')
    expect(label.style.top).toBe('0px')
    expect(label.style.bottom).toBe('auto')
    expect(label.style.display).toBe('none')
    expect(label.style.pointerEvents).toBe('none')
    expect(label.getAttribute('aria-hidden')).toBe('true')
    const input = label.querySelector('input')!
    expect(input.tabIndex).toBe(-1)
    expect(input.getAttribute('aria-hidden')).toBe('true')
    const heard = vi.fn()
    document.addEventListener('click', heard)
    label.click()
    document.removeEventListener('click', heard)
    expect(heard).not.toHaveBeenCalled()
  })
})
