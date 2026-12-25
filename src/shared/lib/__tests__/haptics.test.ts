// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The haptics vocabulary: what the phone is asked to play, when, and what stays silent. Each test loads the module
// afresh, so no touch, throttle or setting carries over.

type Haptics = typeof import('../haptics')
type HapticName = import('../haptics').HapticName
let haptic: Haptics['haptic'], HAPTICS: Haptics['HAPTICS'], subscribeHaptics: Haptics['subscribeHaptics'], swiping: Haptics['swiping'], switchTapped: Haptics['switchTapped']
let COLUMN_GAP_MS: number, GAP_MS: number, INTENT_MS: number, MOMENTUM_MS: number, OUTCOME_MS: number, SWITCH_MS: number
const load = async () => {
  vi.resetModules()
  ;({ haptic, HAPTICS, subscribeHaptics, swiping, switchTapped, COLUMN_GAP_MS, GAP_MS, INTENT_MS, MOMENTUM_MS, OUTCOME_MS, SWITCH_MS } = await import('../haptics'))
}

const vibrate = vi.fn((_: number[]) => true)
const played = () => vibrate.mock.calls.map((c) => c[0])
/** The Vibration API there (Android) or not (an iPhone). */
const setVibrate = (on: boolean) => Object.defineProperty(navigator, 'vibrate', { configurable: true, value: on ? vibrate : undefined })
const lasts = (n: HapticName) => HAPTICS[n].pattern.reduce((a, ms) => a + ms)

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

beforeEach(async () => {
  await load()
  vibrate.mockClear()
  setVibrate(true)
  clock = 10_000
  coarse = true
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)' && coarse, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  document.body.innerHTML = ''
})
afterEach(() => vi.restoreAllMocks())

describe('vocabulary', () => {
  it('vibrates each haptic for as long as it says', () => {
    const felt: Record<string, unknown> = {}
    for (const name of Object.keys(HAPTICS) as HapticName[]) {
      clock += 1000
      touch('touchstart', 1)
      expect(name === 'column' ? haptic.column() : haptic.play(name)).toBe(true)
      felt[name] = played().at(-1)
    }
    expect(felt).toEqual({
      column: [5],
      tick: [7],
      toggle: [9],
      tap: [11],
      lift: [10],
      drop: [14],
      // Knocks, start to start 130, 90 and 110ms apart.
      warn: [12, 118, 12],
      success: [8, 82, 14],
      error: [12, 98, 12, 98, 12],
    })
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
    expect(vibrate).not.toHaveBeenCalled()
  })

  it('plays nothing with the setting off, and again once it is on', () => {
    expect(haptic.enabled).toBe(true)
    haptic.setEnabled(false)
    expect(haptic.enabled).toBe(false)
    tap()
    expect(haptic.tick()).toBe(false)
    haptic.setEnabled(true)
    expect(haptic.tick()).toBe(true)
    expect(vibrate).toHaveBeenCalledTimes(1)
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
    expect(haptic.play('lift')).toBe(true)
    // The browser's drag ends the touch; dragover keeps arriving while the widget is held.
    touch('touchend', 0)
    for (let i = 0; i < 6; i++) {
      clock += 400
      window.dispatchEvent(new Event('dragover'))
    }
    expect(haptic.play('drop')).toBe(true)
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
    expect(played()).toEqual([HAPTICS.tick.pattern, HAPTICS.toggle.pattern, HAPTICS.tick.pattern])
  })

  it('lets nothing lighter cut a pattern short while it plays', () => {
    tap()
    expect(haptic.error()).toBe(true)
    const ends = lasts('error')
    expect(ends).toBeGreaterThan(200)
    clock += GAP_MS + 10
    // A tick 50ms into three knocks would replace the rest (vibrate) or drop the ticks left (iOS).
    expect(haptic.tick()).toBe(false)
    clock += ends - GAP_MS - 20
    expect(haptic.tap()).toBe(false)
    // As heavy, it may follow once the gap has passed; once the pattern ends, anything may.
    expect(haptic.error()).toBe(true)
    clock += lasts('error') + 1
    expect(haptic.tick()).toBe(true)
  })

  it('lets a heavier haptic through a lighter one, not the other way', () => {
    tap()
    expect(haptic.play('warn')).toBe(true)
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
    expect(vibrate).not.toHaveBeenCalled()
  })
})

describe('on an iPhone (no Vibration API)', () => {
  beforeEach(() => setVibrate(false))

  it('waits for the lift: nothing plays mid-gesture', () => {
    expect(haptic.midGesture()).toBe(false)
    setVibrate(true)
    expect(haptic.midGesture()).toBe(true)
  })

  it('takes the switch path only on a touch screen', async () => {
    expect(haptic.switchPath()).toBe(true)
    coarse = false
    await load()
    expect(haptic.switchPath()).toBe(false)
  })

  it('counts a haptic as the tick of the switch the finger landed on', () => {
    tap()
    switchTapped()
    expect(haptic.tick()).toBe(true)
    clock += 200
    tap()
    switchTapped()
    expect(haptic.play('warn')).toBe(true)
  })

  it('is silent where no switch took the tap: a drag, a late outcome', () => {
    touch('touchstart', 1)
    window.dispatchEvent(new Event('dragstart'))
    expect(haptic.play('lift')).toBe(false)
    tap()
    switchTapped()
    clock += SWITCH_MS + 1
    expect(haptic.success()).toBe(false)
    clock += 2000
    expect(haptic.error({ late: true })).toBe(false)
  })

  it('keeps the setting, the touch gate and the throttle', () => {
    haptic.setEnabled(false)
    tap()
    switchTapped()
    expect(haptic.tick()).toBe(false)
    haptic.setEnabled(true)
    clock += 5
    key()
    expect(haptic.tick()).toBe(false)
    tap()
    switchTapped()
    expect(haptic.tick()).toBe(true)
    // A primitive and its caller answering one tap: once.
    expect(haptic.tick()).toBe(false)
  })

  it('tells the switches when the setting changes', () => {
    const heard = vi.fn()
    const off = subscribeHaptics(heard)
    haptic.setEnabled(false)
    haptic.setEnabled(false)
    haptic.setEnabled(true)
    off()
    haptic.setEnabled(false)
    expect(heard).toHaveBeenCalledTimes(2)
  })
})
