import { WebHaptics, type Vibration } from 'web-haptics'

// Haptics: a light tap under the finger as a control switches, a sheet passes the point where letting go closes it,
// a widget is picked up and set down, a link is copied. One small vocabulary, used through `haptic` below, never raw
// patterns or the library itself, so every place that buzzes speaks the same language at the same weight.
//
// The library (web-haptics) vibrates through navigator.vibrate on Android. iOS has no Vibration API: it clicks a
// hidden <input type="checkbox" switch>, and iOS 18 plays the system switch haptic for each toggle. A pattern there
// is a run of identical light ticks (one per on-segment of the pattern, below), so the vocabulary differs on iOS by
// count and rhythm, on Android also by length.
//
// Only touch counts. Nothing plays on a fine pointer (a desktop, a laptop's trackpad), nothing for the keyboard, and
// nothing that a touch did not just cause: each haptic must follow a touch within INTENT_MS (an async outcome, such
// as a copied link, within OUTCOME_MS), so data arriving, timers and programmatic changes stay silent.
//
// Which ones depend on iOS user activation. Safari very likely plays the switch haptic only while a tap is being
// handled (touchend, click) or just after. These fire from a tap and play everywhere: tick on Segmented, Tabs,
// Dropdown and the other tab strips, toggle, tap, warn, and success or error when the outcome comes back at once.
// These fire mid-gesture or later, so they may be silent on an iPhone and still play on Android: tick on a slider
// step and a resize snap (pointermove), tick as a dragged widget crosses into a new slot and lift and drop (HTML drag
// events), tick as a swiped roster lands, column as a side-scrolled table's columns come into view (scroll), and
// success or error that waits on the network (the extra pulses of any pattern, too, which follow on frames after the
// tap). A sheet's or the drawer's threshold is the one gesture that adapts (`midGesture`): where haptics play
// mid-gesture it ticks as the finger crosses it (touchmove); elsewhere the tick waits for the finger to lift
// (touchend) and plays if the sheet is going (or the drawer opening), judged by the flick's speed as a release is
// (components/sheetFeel).

export type HapticName = 'column' | 'tick' | 'toggle' | 'tap' | 'lift' | 'drop' | 'warn' | 'success' | 'error'

/** The haptics a press can play (a Button's `haptic`); the rest answer a drag or a scroll. */
export type PressHaptic = Exclude<HapticName, 'column' | 'lift' | 'drop'>

/** One pulse of `ms` on Android (full strength: the library's intensity only shortens a pulse this short), one tick on iOS. */
const pulse = (ms: number): Vibration[] => [{ duration: ms, intensity: 1 }]
/** Android: pulses of these lengths, `every` ms apart from start to start, each at full strength. */
const knocks = (every: number, ms: number[]): Vibration[] => ms.map((d, i) => ({ duration: d, intensity: 1, ...(i > 0 ? { delay: every - ms[i - 1] } : {}) }))

/** How long each on-segment of an iOS pattern lasts: longer than a frame at 30fps (Low Power Mode), so one lands in it. */
export const IOS_SEGMENT = 34
/**
 * iOS: `n` ticks, `every` ms apart from start to start. The library ticks the switch on the first frame of an
 * on-segment once 16 + (1 − intensity) × 184 ms have passed since the last tick, and again only after as long: the
 * intensity sets that spacing, which must fit inside `every` (so each segment's tick plays) and outlast a segment (so
 * none plays twice).
 */
const ticks = (n: number, every: number, intensity: number): Vibration[] =>
  Array.from({ length: n }, (_, i) => ({ duration: IOS_SEGMENT, intensity, ...(i > 0 ? { delay: every - IOS_SEGMENT } : {}) }))

/**
 * Each haptic: its pattern on Android (`pattern`) and, where it has several pulses, on iOS (`ios`), and its rank when
 * two land together (the heavier wins, see `play`). Kept light: a tick is 7ms, the heaviest single pulse 14ms; the
 * outcomes are two or three short knocks, not buzzes.
 */
export const HAPTICS: Record<HapticName, { pattern: Vibration[]; ios?: Vibration[]; rank: number; use: string }> = {
  column: { pattern: pulse(5), rank: 0, use: 'A column of a side-scrolled table comes into view.' },
  tick: { pattern: pulse(7), rank: 1, use: 'A discrete value changes: a segment, tab, step, slot, or a threshold crossed mid-drag.' },
  toggle: { pattern: pulse(9), rank: 2, use: 'Something is put in or taken out: a player into a deal, a game winner, a chip.' },
  tap: { pattern: pulse(11), rank: 3, use: 'A press that commits: a grade saved, an undo, a message sent.' },
  lift: { pattern: pulse(10), rank: 3, use: 'A widget picked up to move.' },
  drop: { pattern: pulse(14), rank: 4, use: 'A dragged widget set down in its new place.' },
  // Two even knocks, slower than success's: something went, and can come back.
  warn: { pattern: knocks(130, [12, 12]), ios: ticks(2, 130, 0.6), rank: 5, use: 'Something removed or discarded, with an undo.' },
  // Light, then firmer: done.
  success: { pattern: knocks(90, [8, 14]), ios: ticks(2, 90, 0.75), rank: 5, use: 'A real outcome: a link or image copied, an image saved.' },
  error: { pattern: knocks(110, [12, 12, 12]), ios: ticks(3, 110, 0.7), rank: 6, use: 'Something asked for failed.' },
}

/** The pattern a haptic plays here: Android's where the Vibration API is, else iOS's. */
export const patternOf = (name: HapticName) => (WebHaptics.isSupported === true ? HAPTICS[name].pattern : (HAPTICS[name].ios ?? HAPTICS[name].pattern))
/** How long a pattern runs, first pulse to last pulse's end. */
export const patternMs = (p: Vibration[]) => p.reduce((t, v) => t + (v.delay ?? 0) + v.duration, 0)

/** How soon after a touch a haptic may follow it. */
export const INTENT_MS = 1000
/** How long an async outcome (a link made and copied) may take and still answer the touch that asked for it. */
export const OUTCOME_MS = 15000
/** The least time between two haptics; within it, only a heavier one plays. */
export const GAP_MS = 40
/** The least time between two column ticks, so a fling across a table is a patter, not a buzz. */
export const COLUMN_GAP_MS = 70
/** How long momentum after a swipe still counts as the swipe. */
export const MOMENTUM_MS = 1000

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

let setting = true
let instance: WebHaptics | null = null
let coarseQuery: MediaQueryList | null | undefined
let lastAt = -Infinity
let lastRank = -1
// While a pattern plays (a warn's second knock still to come), when it ends: a lighter haptic would cut it short
// (vibrate replaces the pattern; iOS drops the ticks left), so lighter ones wait it out.
let busyUntil = -Infinity
let lastColumnAt = -Infinity
// The touch: when one last began, moved, ended or dragged; how many fingers are down; when the last lifted; where the
// last began. And when a key was last pressed, which outranks an earlier touch.
let touchAt = -Infinity
let keyAt = -Infinity
let fingers = 0
let liftAt = -Infinity
let touchTarget: EventTarget | null = null

const coarse = () => {
  if (coarseQuery === undefined) coarseQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null
  return !!coarseQuery?.matches
}

// Listened to from the window, captured and passive, so every touch is seen before any handler that plays a haptic.
const listen = () => {
  if (typeof window === 'undefined') return
  const opts = { capture: true, passive: true } as const
  const touched = () => (touchAt = now())
  window.addEventListener(
    'touchstart',
    (e) => {
      touched()
      fingers = e.touches.length
      touchTarget = e.target
    },
    opts,
  )
  window.addEventListener('touchmove', touched, opts)
  const up = (e: TouchEvent) => {
    touched()
    fingers = e.touches.length
    if (!fingers) liftAt = now()
  }
  window.addEventListener('touchend', up, opts)
  window.addEventListener('touchcancel', up, opts)
  const pointer = (e: PointerEvent) => e.pointerType !== 'mouse' && touched()
  window.addEventListener('pointerdown', pointer, opts)
  window.addEventListener('pointerup', pointer, opts)
  // A touch drag (a widget held and moved) hands the finger to the browser's drag, which ends the touch events.
  for (const t of ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend']) window.addEventListener(t, () => fingers > 0 || now() - touchAt <= INTENT_MS ? touched() : undefined, opts)
  window.addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && (keyAt = now()), opts)
}
listen()

// `?haptics=debug`: a readout of every haptic asked for and what became of it, plus buttons that bypass the app's
// gating (the library directly, a bare iOS switch, navigator.vibrate), to tell an app bug from a device that won't.
type Debug = { log: (line: string) => void; count: () => void }
let debug: Debug | null = null
const trace = (name: HapticName, what: string) => debug?.log(`${name}: ${what}`)
const debugPanel = (): Debug | null => {
  if (typeof window === 'undefined' || !/[?&]haptics=debug\b/.test(window.location.search)) return null
  const box = document.createElement('div')
  box.setAttribute('aria-hidden', 'true')
  Object.assign(box.style, {
    position: 'fixed', top: 'calc(env(safe-area-inset-top) + 64px)', right: '8px', zIndex: '2147483647', width: '240px',
    font: '11px/1.35 ui-monospace, monospace', background: 'rgba(0,0,0,.85)', color: '#fff', padding: '6px', whiteSpace: 'pre-wrap',
  })
  const head = document.createElement('div')
  const lines = document.createElement('div')
  const row = document.createElement('div')
  row.style.display = 'flex'
  row.style.gap = '4px'
  row.style.margin = '4px 0'
  let toggles = 0
  const lastLines: string[] = []
  const render = () => {
    head.textContent = [
      `coarse ${coarse()} · setting ${setting}`,
      `vibrate api ${typeof navigator.vibrate === 'function'}`,
      `switch toggles ${toggles}`,
      navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 90),
    ].join('\n')
    lines.textContent = lastLines.join('\n')
  }
  const button = (label: string, run: () => void) => {
    const b = document.createElement('button')
    b.textContent = label
    Object.assign(b.style, { flex: '1', height: '36px', background: '#333', color: '#fff', border: '1px solid #777', font: 'inherit' })
    b.addEventListener('click', () => {
      try {
        run()
        out.log(`test ${label}: ran`)
      } catch (e) {
        out.log(`test ${label}: threw ${String(e)}`)
      }
    })
    row.append(b)
  }
  const out: Debug = {
    log: (line) => {
      lastLines.unshift(`${Math.round(now())} ${line}`)
      lastLines.length = Math.min(lastLines.length, 12)
      render()
    },
    count: () => {
      toggles++
      render()
    },
  }
  button('lib', () => void haptics().trigger([{ duration: 40, intensity: 1 }]))
  button('switch', () => {
    const l = document.createElement('label')
    l.style.display = 'none'
    const i = document.createElement('input')
    i.type = 'checkbox'
    i.setAttribute('switch', '')
    i.addEventListener('change', () => out.count())
    l.append(i)
    document.body.append(l)
    l.click()
    l.remove()
  })
  button('vibrate', () => out.log(`vibrate -> ${String(navigator.vibrate?.(40))}`))
  box.append(head, row, lines)
  const mount = () => document.body.append(box)
  if (document.body) mount()
  else window.addEventListener('DOMContentLoaded', mount, { once: true })
  render()
  return out
}
debug = debugPanel()

/** The hidden switch the library clicks on iOS: kept out of the layout, focus, the accessibility tree and the page's events. */
const harden = (label: HTMLLabelElement) => {
  if (label.dataset.ffHaptics != null) return
  label.dataset.ffHaptics = ''
  // The library pins it fixed at the screen's foot (hidden); nothing here may be fixed against the bottom edge.
  Object.assign(label.style, { position: 'absolute', top: '0px', left: '0px', bottom: 'auto', display: 'none', pointerEvents: 'none' })
  label.setAttribute('aria-hidden', 'true')
  const input = label.querySelector('input')
  input?.setAttribute('tabindex', '-1')
  input?.setAttribute('aria-hidden', 'true')
  // Its clicks and the switch's change stop here, short of the document, so nothing listening there hears a phantom tap.
  const stop = (e: Event) => e.stopPropagation()
  for (const t of ['click', 'change', 'input']) label.addEventListener(t, stop)
  label.addEventListener('change', () => debug?.count())
}

const haptics = () => {
  if (instance) return instance
  const h = new WebHaptics()
  // The library builds its switch on first use: harden it the moment it exists.
  const own = h as unknown as { ensureDOM?: () => void; hapticLabel?: HTMLLabelElement | null }
  const ensure = own.ensureDOM
  if (typeof ensure === 'function')
    own.ensureDOM = () => {
      ensure.call(h)
      if (own.hapticLabel) harden(own.hapticLabel)
    }
  instance = h
  return h
}

/** Whether a touch just happened (and no key since): what a haptic must answer. */
const intended = (t: number, within: number) => t - touchAt <= within && touchAt >= keyAt

export type PlayOptions = {
  /** The outcome of something a touch asked for that took a while (a link made on the network): may come up to OUTCOME_MS after it. */
  late?: boolean
}

/** Plays a haptic if haptics are on, this is a touch screen, and a touch just caused it. True if it played. */
const play = (name: HapticName, opts?: PlayOptions) => {
  if (!setting) return trace(name, 'off'), false
  if (!coarse()) return trace(name, 'fine pointer'), false
  const t = now()
  if (!intended(t, opts?.late ? OUTCOME_MS : INTENT_MS)) return trace(name, 'no touch'), false
  const { rank } = HAPTICS[name]
  const pattern = patternOf(name)
  // A burst (a primitive and its caller both answering one tap, two changes in one frame) plays once: the first, or
  // a heavier one that follows it. Nothing lighter interrupts a pattern still playing.
  if (t - lastAt < GAP_MS && rank <= lastRank) return trace(name, 'burst'), false
  if (t < busyUntil && rank < lastRank) return trace(name, 'busy'), false
  if (name === 'column') {
    if (t - lastColumnAt < COLUMN_GAP_MS) return trace(name, 'column gap'), false
    lastColumnAt = t
  }
  lastAt = t
  lastRank = rank
  busyUntil = t + patternMs(pattern)
  try {
    void haptics()
      .trigger(pattern)
      ?.catch(() => {})
  } catch (e) {
    // A browser that refuses (no activation yet, a blocked frame): nothing to feel, nothing to report.
    return trace(name, `threw ${String(e)}`), false
  }
  trace(name, WebHaptics.isSupported === true ? 'played (vibrate)' : 'played (switch)')
  return true
}

/** Whether a finger is on the screen, or a swipe's momentum is still carrying a scroll (MOMENTUM_MS after it lifted). */
export const swiping = (within?: Element | null) => {
  const t = now()
  const active = fingers > 0 || t - liftAt <= MOMENTUM_MS
  if (!active) return false
  return !within || (touchTarget instanceof Node && within.contains(touchTarget))
}

export const haptic = {
  /** The Haptics setting (Settings › Appearance). */
  get enabled() {
    return setting
  },
  setEnabled(on: boolean) {
    setting = on
  },
  /** Whether this is a touch screen, where haptics can play at all (and the setting is worth showing). */
  available: () => coarse(),
  /**
   * Whether a haptic can play mid-gesture (touchmove, scroll, drag events): where the Vibration API is (Android).
   * Without it (iOS's switch) a gesture's feedback is given as the finger lifts, inside the tap's activation.
   */
  midGesture: () => WebHaptics.isSupported === true,
  /** A discrete value changed: a segment, a tab, a step, a slot crossed, a threshold passed mid-drag. */
  tick: (opts?: PlayOptions) => play('tick', opts),
  /** Something put in or taken out of a set: a player into a deal, a game's winner, a filter chip. */
  toggle: (opts?: PlayOptions) => play('toggle', opts),
  /** A press that commits something: a grade saved, an undo, a message sent. */
  tap: (opts?: PlayOptions) => play('tap', opts),
  /** A widget picked up to drag. */
  lift: () => play('lift'),
  /** A dragged widget set down. */
  drop: () => play('drop'),
  /** Something removed or discarded (with an undo). */
  warn: (opts?: PlayOptions) => play('warn', opts),
  /** A real outcome the reader asked for: a link copied, an image saved. */
  success: (opts?: PlayOptions) => play('success', opts),
  /** Something the reader asked for failed. */
  error: (opts?: PlayOptions) => play('error', opts),
  /**
   * A column of a side-scrolled table came into view: only while a finger is swiping that table (or its momentum
   * carries on), never for a scroll the page made itself or a layout change.
   */
  column: (scroller?: Element | null) => (swiping(scroller) ? play('column') : false),
  play,
}

/** For tests: forget every touch, throttle and setting, and the instance. */
export const resetHaptics = () => {
  setting = true
  instance?.destroy()
  instance = null
  coarseQuery = undefined
  lastAt = -Infinity
  lastRank = -1
  busyUntil = -Infinity
  lastColumnAt = -Infinity
  touchAt = -Infinity
  keyAt = -Infinity
  fingers = 0
  liftAt = -Infinity
  touchTarget = null
}
