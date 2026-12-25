// Haptics: a light tap under the finger as a control switches, a sheet passes the point where letting go closes it,
// a widget is picked up and set down, a link is copied. One small vocabulary, used through `haptic` below, never raw
// patterns. Where a moment also deserves a sound, the call site asks src/shared/lib/feedback instead.
//
// Android: navigator.vibrate, each haptic its own length and rhythm.
//
// iPhone: there is no Vibration API, and iOS plays its one system tick only when a real finger lands on an
// <input type="checkbox" switch>, never when code clicks one. So each tappable control that plays a haptic carries a
// transparent switch over itself (src/shared/ds/HapticSwitch), and `play` only keeps the throttle. What no switch can be
// under stays silent there: a slider step, a drag, a scroll, a threshold crossed mid-swipe (`midGesture`), a native
// <select>, and an outcome that comes back late from the network.
//
// Only touch counts: nothing on a fine pointer, nothing for the keyboard, and nothing that a touch did not just cause.
// Each haptic must follow a touch within INTENT_MS (an async outcome, such as a copied link, within OUTCOME_MS), so data
// arriving, timers and programmatic changes stay silent.

export type HapticName = 'column' | 'tick' | 'toggle' | 'tap' | 'lift' | 'drop' | 'warn' | 'success' | 'error'

/** The haptics a press can play (a Button's `haptic`); the rest answer a drag or a scroll. */
export type PressHaptic = Exclude<HapticName, 'column' | 'lift' | 'drop'>

/**
 * Each haptic: its pattern on Android (ms on, off, on...), and its rank when two land together (the heavier wins, see
 * `play`). Kept light: a tick is 7ms, the heaviest single pulse 14ms; the outcomes are two or three short knocks, not
 * buzzes.
 */
export const HAPTICS: Record<HapticName, { pattern: number[]; rank: number }> = {
  /** A column of a side-scrolled table comes into view. */
  column: { pattern: [5], rank: 0 },
  /** A discrete value changes: a segment, a tab, a step, a slot, or a threshold crossed mid-drag. */
  tick: { pattern: [7], rank: 1 },
  /** Something put in or taken out of a set: a player into a deal, a game's winner, a chip. */
  toggle: { pattern: [9], rank: 2 },
  /** A press that commits something: a grade saved, an undo, a message sent. */
  tap: { pattern: [11], rank: 3 },
  /** A widget picked up to move. */
  lift: { pattern: [10], rank: 3 },
  /** A dragged widget set down in its new place. */
  drop: { pattern: [14], rank: 4 },
  /** Something removed or discarded, with an undo: two even knocks, slower than success's. */
  warn: { pattern: [12, 118, 12], rank: 5 },
  /** A real outcome the reader asked for (a link copied, an image saved): light, then firmer. */
  success: { pattern: [8, 82, 14], rank: 5 },
  /** Something the reader asked for failed. */
  error: { pattern: [12, 98, 12, 98, 12], rank: 6 },
}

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

let setting = true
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
// When a finger last landed on a control's switch (src/shared/ds/HapticSwitch), on an iPhone.
let switchAt = -Infinity
/** How soon after a switch took a tap a haptic counts as the tick it already played. */
export const SWITCH_MS = 100

// Who wants to know when the setting or the pointer changes (each control's switch).
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((fn) => fn())

const coarse = () => {
  if (coarseQuery === undefined) {
    coarseQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null
    coarseQuery?.addEventListener?.('change', changed)
  }
  return !!coarseQuery?.matches
}

const vibrates = () => typeof navigator.vibrate === 'function'

/** Whether taps play their haptic from a switch under the finger: a touch screen with no Vibration API (an iPhone). */
const switchPath = () => coarse() && !vibrates()

// Listened to from the window, captured and passive, so every touch is seen before any handler that plays a haptic.
const listen = () => {
  if (typeof window === 'undefined') return
  const opts = { capture: true, passive: true } as const
  const touched = () => (touchAt = performance.now())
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
    if (!fingers) liftAt = performance.now()
  }
  window.addEventListener('touchend', up, opts)
  window.addEventListener('touchcancel', up, opts)
  const pointer = (e: PointerEvent) => e.pointerType !== 'mouse' && touched()
  window.addEventListener('pointerdown', pointer, opts)
  window.addEventListener('pointerup', pointer, opts)
  // A touch drag (a widget held and moved) hands the finger to the browser's drag, which ends the touch events.
  for (const t of ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend']) window.addEventListener(t, () => fingers > 0 || performance.now() - touchAt <= INTENT_MS ? touched() : undefined, opts)
  window.addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && (keyAt = performance.now()), opts)
}
listen()

/** Whether a touch just happened (and no key since): what a haptic must answer. */
const intended = (t: number, within: number) => t - touchAt <= within && touchAt >= keyAt

export type PlayOptions = {
  /** The outcome of something a touch asked for that took a while (a link made on the network): may come up to OUTCOME_MS after it. */
  late?: boolean
}

/** Plays a haptic if haptics are on, this is a touch screen, and a touch just caused it. True if it played. */
const play = (name: HapticName, opts?: PlayOptions) => {
  if (!setting || !coarse()) return false
  const t = performance.now()
  if (!intended(t, opts?.late ? OUTCOME_MS : INTENT_MS)) return false
  const { rank, pattern } = HAPTICS[name]
  // A burst (a primitive and its caller both answering one tap, two changes in one frame) plays once: the first, or
  // a heavier one that follows it. Nothing lighter interrupts a pattern still playing.
  if (t - lastAt < GAP_MS && rank <= lastRank) return false
  if (t < busyUntil && rank < lastRank) return false
  if (name === 'column') {
    if (t - lastColumnAt < COLUMN_GAP_MS) return false
    lastColumnAt = t
  }
  lastAt = t
  lastRank = rank
  // An iPhone: the switch under the finger already ticked, whatever the name, or there was none and nothing can play.
  if (switchPath()) {
    busyUntil = t
    return t - switchAt <= SWITCH_MS
  }
  busyUntil = t + pattern.reduce((a, ms) => a + ms)
  navigator.vibrate(pattern)
  return true
}

/** Whether a finger is on the screen, or a swipe's momentum is still carrying a scroll (MOMENTUM_MS after it lifted). */
export const swiping = (within?: Element | null) => {
  const t = performance.now()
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
    if (on === setting) return
    setting = on
    changed()
  },
  /** Whether this is a touch screen, where haptics can play at all (and the setting is worth showing). */
  available: () => coarse(),
  /**
   * Whether a haptic can play mid-gesture (touchmove, scroll, drag events): where the Vibration API is (Android).
   * Without it (iOS's switch) a gesture's feedback is given as the finger lifts, inside the tap's activation.
   */
  midGesture: vibrates,
  /** Whether a tap's haptic comes from a switch under the finger (an iPhone): where each control carries one. */
  switchPath,
  tick: (opts?: PlayOptions) => play('tick', opts),
  toggle: (opts?: PlayOptions) => play('toggle', opts),
  tap: (opts?: PlayOptions) => play('tap', opts),
  success: (opts?: PlayOptions) => play('success', opts),
  error: (opts?: PlayOptions) => play('error', opts),
  /**
   * A column of a side-scrolled table came into view: only while a finger is swiping that table (or its momentum
   * carries on), never for a scroll the page made itself or a layout change.
   */
  column: (scroller?: Element | null) => (swiping(scroller) ? play('column') : false),
  play,
}

/** Calls `fn` when the setting or the pointer changes: what decides whether controls carry a switch. */
export const subscribeHaptics = (fn: () => void) => {
  listeners.add(fn)
  coarse()
  return () => void listeners.delete(fn)
}

/** A finger landed on a control's switch: the haptic the control asks for next is the tick iOS plays for it. */
export const switchTapped = () => {
  switchAt = performance.now()
}
