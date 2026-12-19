import type { PlayOptions, SoundName } from 'cuelume'

// Sound: a few interface cues (cuelume, synthesized with Web Audio: no files), for the moments that matter, never
// for every tap. Asked for through src/shared/lib/feedback, which pairs each with its haptic; never called from a component.
//
// The material: cuelume's `mech` theme (dry and precise: a shutter click, a ratchet detent, a latch, struck metal),
// the calm all-day register that suits a dense, square, technical app, at a modest volume and mostly `subtle`. The
// app's gel (Aqua) buttons alone use `press`, the clicky trackpad, through cuelume's own press-and-release binding
// (`aquaSound`, below), so they land as they go down and lift as they come up.
//
// Only what someone just did: each cue must follow their own pointer, touch or key within INTENT_MS (an outcome of
// something they asked for, as a forecast landing or an answer arriving, within OUTCOME_MS), so a page load, data
// arriving and timers stay silent. One cue per action: an input (a press, a key) plays one, or a heavier one after
// it, never two; the Aqua button's own press counts as that action's cue.
//
// The library loads on the first input once sound is on (and as Settings opens, so the click that turns it on can
// start audio inside the gesture), never with the page, so it stays out of the entry chunk.

export type Cue = Exclude<SoundName, 'type' | 'loading' | 'attention'>
export type SoundSpec = { cue: Cue } & Pick<PlayOptions, 'emphasis' | 'direction' | 'duration' | 'theme' | 'volume'>

type Cuelume = typeof import('cuelume')

/** The base material and the global volume. */
export const THEME = 'mech' as const
export const VOLUME = 0.9
/** How soon after an input a cue may follow it, and how long an outcome it asked for may take. */
export const INTENT_MS = 1000
export const OUTCOME_MS = 15000
/** Two outcomes this close together are one: only a heavier one follows. */
export const GAP_MS = 120

/** When two land on one action, the heavier plays. */
const RANK: Record<Cue, number> = { select: 1, count: 1, toggle: 2, tap: 3, navigate: 3, open: 3, close: 3, ready: 4, success: 5, warning: 5, error: 6 }

/** The Aqua buttons' press and release: put on the button (cuelume's binding plays it, press theme). */
export const aquaSound = { 'data-cuelume-tap': '', 'data-cuelume-theme': 'press' } as const

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

let setting = true
let mod: Promise<Cuelume | null> | null = null
let lib: Cuelume | null = null
let inputAt = -Infinity
// Each press or key is one action; what it has already played, and how heavy.
let action = 0
let playedFor = -1
let playedRank = -1
let lastAt = -Infinity
let lastRank = -1
// For tests: what was played (cue and options), in order. A page that sets `window.__ffSoundLog` to an array (a
// browser test) gets each cue pushed to it as well.
let tap: ((cue: Cue, opts: PlayOptions) => void) | null = null
// The ?haptics=debug readout: every cue asked for and what became of it (played, or which gate held it back).
let trace: ((line: string) => void) | null = null
export const traceSounds = (fn: ((line: string) => void) | null) => (trace = fn)
const heard = (cue: string, opts: PlayOptions) => {
  tap?.(cue as Cue, opts)
  const log = (window as { __ffSoundLog?: string[] }).__ffSoundLog
  if (Array.isArray(log)) log.push([cue, opts.emphasis, opts.theme, opts.direction, opts.duration && `${opts.duration}ms`].filter(Boolean).join(' '))
}

const load = (): Promise<Cuelume | null> | null => {
  if (typeof window === 'undefined') return null
  mod ??= import('cuelume')
    .then((m) => {
      m.setTheme(THEME)
      m.setVolume(VOLUME)
      m.setEnabled(setting)
      m.bind()
      lib = m
      return m
    })
    .catch(() => {
      mod = null
      return null
    })
  return mod
}

const listen = () => {
  if (typeof window === 'undefined') return
  const opts = { capture: true, passive: true } as const
  const input = () => {
    inputAt = now()
    action++
    if (setting) void load()
  }
  window.addEventListener('pointerdown', input, opts)
  window.addEventListener('touchstart', input, opts)
  window.addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && !e.repeat && input(), opts)
  // A pointer lifting keeps a slow press current (a long press that ends in a click), and a drag keeps the press
  // that began it current for as long as it is held.
  const held = () => (inputAt = now())
  window.addEventListener('pointerup', held, opts)
  for (const t of ['dragstart', 'dragover', 'drop', 'dragend']) window.addEventListener(t, held, opts)
  // A click on an Aqua button: its own binding plays this action's cue.
  window.addEventListener(
    'click',
    (e) => {
      if (setting && lib && e.target instanceof Element && e.target.closest('[data-cuelume-tap]')) {
        const first = playedFor !== action || playedRank < RANK.tap
        playedFor = action
        playedRank = Math.max(playedRank, RANK.tap)
        if (first) heard('tap', { theme: 'press' })
      }
    },
    opts,
  )
}
listen()

export const sound = {
  get enabled() {
    return setting
  },
  /** The Sound setting (Settings › Appearance). Off is immediate: anything ringing fades. */
  setEnabled(on: boolean) {
    setting = on
    lib?.setEnabled(on)
  },
  /** Fetch the library now (Settings opening), so a later click can start audio inside its own gesture. */
  preload: () => void load(),
  /**
   * Start audio from the click that turns sound on, and play `cue` there as a preview. Inside the gesture when the
   * library is already here (preloaded); else as soon as it is, which a strict browser may still block once.
   */
  turnOn(preview: SoundSpec) {
    sound.setEnabled(true)
    const go = (m: Cuelume) => {
      void m.unlock()
      const { cue, ...opts } = preview
      m.play(cue, opts)
      heard(cue, opts)
    }
    playedFor = action
    playedRank = RANK[preview.cue]
    if (lib) go(lib)
    else void load()?.then((m) => m && go(m))
  },
  /** Plays a cue if sound is on and someone just caused it. True if it played (or will, once the library is in). */
  play(spec: SoundSpec, opts?: { late?: boolean }) {
    if (typeof window === 'undefined') return false
    const say = (what: string) => trace?.(`sound ${spec.cue}${spec.emphasis ? ` ${spec.emphasis}` : ''}: ${what}`)
    if (!setting) return say('off'), false
    const t = now()
    const late = !!opts?.late
    if (t - inputAt > (late ? OUTCOME_MS : INTENT_MS)) return say(`no input (${Math.round(t - inputAt)}ms)`), false
    const rank = RANK[spec.cue]
    if (!late && playedFor === action && rank <= playedRank) return say('this tap already played one'), false
    if (t - lastAt < GAP_MS && rank <= lastRank) return say('burst'), false
    if (!late) {
      playedFor = action
      playedRank = rank
    }
    lastAt = t
    lastRank = rank
    const { cue, ...options } = spec
    heard(cue, options)
    if (lib) {
      lib.play(cue, options)
      say('played')
    } else {
      say('loading the library first')
      void load()?.then((m) => (m ? (m.play(cue, options), say('played after load')) : say('library failed to load')))
    }
    return true
  },
}

/** For tests: listen to what plays; forget every input, throttle and the setting. */
export const watchSounds = (fn: ((cue: Cue, opts: PlayOptions) => void) | null) => (tap = fn)
export const resetSound = () => {
  setting = true
  inputAt = -Infinity
  action = 0
  playedFor = -1
  playedRank = -1
  lastAt = -Infinity
  lastRank = -1
}
