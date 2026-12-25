// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INTENT_MS, OUTCOME_MS } from '../haptics'

// Sounds through the feedback layer: which event plays which cue, and when nothing plays. Each test loads the modules
// afresh, so no press, throttle or setting carries over.

type Sound = typeof import('../sound')
type Feedback = typeof import('../feedback')
let FEEDBACK: Feedback['FEEDBACK'], feedback: Feedback['feedback']
let sound: Sound['sound'], watchSounds: Sound['watchSounds'], aquaSound: Sound['aquaSound'], GAP_MS: number, THEME: string, VOLUME: number

let clock = 10_000
let heard: string[] = []
const press = (target: EventTarget = document.body) => target.dispatchEvent(new Event('pointerdown', { bubbles: true }))
const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))

beforeEach(async () => {
  vi.resetModules()
  ;({ FEEDBACK, feedback } = await import('../feedback'))
  ;({ sound, watchSounds, aquaSound, GAP_MS, THEME, VOLUME } = await import('../sound'))
  heard = []
  watchSounds((cue, o) => heard.push([cue, o.emphasis, o.direction, o.theme, o.duration].filter(Boolean).join(' ')))
  clock = 10_000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  watchSounds(null)
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('the mapping', () => {
  it('sounds the moments that matter', () => {
    const cue = (n: keyof typeof FEEDBACK) => {
      const s = FEEDBACK[n].sound
      return s ? [s.cue, s.emphasis, s.direction].filter(Boolean).join(' ') : null
    }
    expect(cue('toggle')).toBe('toggle subtle')
    expect(cue('warn')).toBe('close strong')
    expect(cue('lift')).toBe('select')
    expect(cue('drop')).toBe('tap strong')
    expect(cue('cancel')).toBe('close subtle')
    expect(cue('undo')).toBe('navigate subtle back')
    expect(cue('count')).toBe('count subtle')
    expect(cue('ready')).toBe('ready subtle')
    expect(cue('success')).toBe('success subtle')
    // Sound-only events have no haptic; the rest keep theirs.
    for (const n of ['select', 'open', 'close', 'cancel', 'count', 'ready', 'done'] as const) expect(FEEDBACK[n].haptic).toBeUndefined()
    for (const n of ['toggle', 'tap', 'warn', 'success', 'error', 'lift', 'drop', 'undo'] as const) expect(FEEDBACK[n].haptic).toBeTruthy()
  })

  it('is calm: the mech material, below full volume, Aqua alone on press', () => {
    expect(THEME).toBe('mech')
    expect(VOLUME).toBeGreaterThanOrEqual(0.5)
    expect(VOLUME).toBeLessThanOrEqual(0.9)
    expect(aquaSound).toEqual({ 'data-cuelume-tap': '', 'data-cuelume-theme': 'press' })
  })

  it('passes a count its duration', () => {
    press()
    feedback.count({ duration: 900 })
    expect(heard).toEqual(['count subtle 900'])
  })
})

describe('gating', () => {
  it('plays nothing with sound off', () => {
    sound.setEnabled(false)
    press()
    expect(feedback.toggle()).toBe(false)
    expect(heard).toEqual([])
    sound.setEnabled(true)
    press()
    feedback.toggle()
    expect(heard).toEqual(['toggle subtle'])
  })

  it('plays nothing nobody asked for: a load, data arriving, a timer', () => {
    feedback.ready()
    feedback.count()
    feedback.open()
    expect(heard).toEqual([])
    press()
    clock += INTENT_MS + 1
    feedback.open()
    expect(heard).toEqual([])
  })

  it('lets an outcome that took a while answer the press that asked', () => {
    press()
    clock += 5000
    feedback.ready()
    expect(heard).toEqual([])
    feedback.ready({ late: true })
    expect(heard).toEqual(['ready subtle'])
    clock += OUTCOME_MS
    feedback.error({ late: true })
    expect(heard).toEqual(['ready subtle'])
  })

  it('answers the keyboard too', () => {
    key()
    feedback.tap()
    expect(heard).toEqual(['tap subtle'])
  })
})

describe('one cue per action', () => {
  it('plays one per press, or a heavier one after it, never two', () => {
    press()
    feedback.toggle()
    // The panel the same press opens, as light as the toggle or lighter: once.
    feedback.select()
    feedback.toggle()
    expect(heard).toEqual(['toggle subtle'])
    // Heavier: it follows.
    feedback.warn()
    expect(heard).toEqual(['toggle subtle', 'close strong'])
    // The next press is a new action.
    clock += 200
    press()
    feedback.toggle()
    expect(heard).toEqual(['toggle subtle', 'close strong', 'toggle subtle'])
  })

  it('keeps the drag’s lift, drop and let-go on one held press', () => {
    press()
    feedback.lift()
    clock += 3000
    window.dispatchEvent(new Event('dragover'))
    feedback.drop()
    expect(heard).toEqual(['select', 'tap strong'])
  })

  it('lets an Aqua button’s own press be that action’s cue', async () => {
    sound.preload()
    await import('cuelume')
    await new Promise((r) => setTimeout(r, 20))
    const b = document.createElement('button')
    Object.entries(aquaSound).forEach(([k, v]) => b.setAttribute(k, v))
    b.addEventListener('click', () => feedback.open())
    document.body.append(b)
    press(b)
    b.click()
    // The press theme's tap, from cuelume's binding; the panel it opens says nothing more.
    expect(heard).toEqual(['tap press'])
  })

  it('plays two outcomes landing together once', () => {
    press()
    feedback.ready({ late: true })
    clock += GAP_MS - 1
    feedback.ready({ late: true })
    expect(heard).toEqual(['ready subtle'])
  })
})

describe('turning sound on', () => {
  it('plays its preview even from off, on the click that turns it on', async () => {
    sound.setEnabled(false)
    press()
    sound.turnOn({ cue: 'toggle', emphasis: 'subtle' })
    expect(sound.enabled).toBe(true)
    await new Promise((r) => setTimeout(r, 20))
    expect(heard).toEqual(['toggle subtle'])
  })
})
