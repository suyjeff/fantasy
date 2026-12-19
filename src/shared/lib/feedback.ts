import { haptic, type HapticName } from './haptics'
import { sound, type SoundSpec } from './sound'

// Feedback: one event, its haptic and its sound together. A call site asks for what happened (a player put in a
// deal, a trade discarded, a forecast landing) and gets the matching haptic (src/shared/lib/haptics) and sound (src/shared/lib/sound),
// each gated, throttled and switched off on its own. Most events have both; some only a haptic (a tick: tabs,
// segments, slider steps and drag slots fire far too often to sound), some only a sound (a sheet opening, numbers
// landing, an answer arriving). A control that only wants its haptic calls src/shared/lib/haptics directly.

export type FeedbackName = 'tick' | 'toggle' | 'tap' | 'warn' | 'success' | 'error' | 'lift' | 'drop' | 'undo' | 'select' | 'open' | 'close' | 'cancel' | 'count' | 'ready' | 'done'

/** Each event: its haptic, its sound, and what it is for. */
export const FEEDBACK: Record<FeedbackName, { haptic?: HapticName; sound?: SoundSpec; use: string }> = {
  tick: { haptic: 'tick', use: 'A discrete value changes: a tab, a segment, a step. Felt, never heard.' },
  toggle: { haptic: 'toggle', sound: { cue: 'toggle', emphasis: 'subtle' }, use: 'Something put in or taken out: a player in a deal, a game’s winner, a trade in compare.' },
  tap: { haptic: 'tap', sound: { cue: 'tap', emphasis: 'subtle' }, use: 'A press that commits: a message sent, a bulk pick.' },
  warn: { haptic: 'warn', sound: { cue: 'close', emphasis: 'strong' }, use: 'Something discarded or deleted, with an undo.' },
  success: { haptic: 'success', sound: { cue: 'success', emphasis: 'subtle' }, use: 'A real outcome: a link or image copied, a key that works.' },
  error: { haptic: 'error', sound: { cue: 'error' }, use: 'Something asked for failed.' },
  lift: { haptic: 'lift', sound: { cue: 'select' }, use: 'A widget picked up to move.' },
  drop: { haptic: 'drop', sound: { cue: 'tap', emphasis: 'strong' }, use: 'A dragged widget set down in a new place.' },
  undo: { haptic: 'tap', sound: { cue: 'navigate', emphasis: 'subtle', direction: 'back' }, use: 'Undo: what was discarded comes back.' },
  select: { sound: { cue: 'select', emphasis: 'subtle' }, use: 'A choice that is kept: a grade given or taken back.' },
  open: { sound: { cue: 'open', emphasis: 'subtle' }, use: 'A big panel opens: the trade builder, Settings.' },
  close: { sound: { cue: 'close', emphasis: 'subtle' }, use: 'A big panel closes or minimizes.' },
  cancel: { sound: { cue: 'close', emphasis: 'subtle' }, use: 'A drag let go where nothing moves.' },
  count: { sound: { cue: 'count', emphasis: 'subtle' }, use: 'Numbers someone asked for land: odds after a pick, the week’s ranks rolling in.' },
  ready: { sound: { cue: 'ready', emphasis: 'subtle' }, use: 'A result is there: an answer finished, the week revealed.' },
  done: { sound: { cue: 'success', emphasis: 'subtle' }, use: 'A reload someone asked for came back.' },
}

export type FeedbackOptions = {
  /** The outcome of something asked for that took a while (the network, a simulation): may come up to OUTCOME_MS after it. */
  late?: boolean
  /** How long the numbers it answers take to animate (count). */
  duration?: number
  /** Heavier or lighter than the event's own sound, for this one. */
  emphasis?: SoundSpec['emphasis']
  /** Heard only: no haptic for this one (an outcome nothing was felt for before, as an answer that failed). */
  heardOnly?: boolean
}

/** Plays an event: its haptic and its sound, each if it can. True if either played. */
const fire = (name: FeedbackName, opts?: FeedbackOptions) => {
  const { haptic: h, sound: s } = FEEDBACK[name]
  const felt = h && !opts?.heardOnly ? haptic.play(h, opts?.late ? { late: true } : undefined) : false
  const heard = s ? sound.play({ ...s, ...(opts?.duration ? { duration: opts.duration } : {}), ...(opts?.emphasis ? { emphasis: opts.emphasis } : {}) }, { late: opts?.late }) : false
  return felt || heard
}

export const feedback = {
  /** A discrete value changed (felt only). */
  tick: (o?: FeedbackOptions) => fire('tick', o),
  /** Something put in or taken out of a set. */
  toggle: (o?: FeedbackOptions) => fire('toggle', o),
  /** A press that commits. */
  tap: (o?: FeedbackOptions) => fire('tap', o),
  /** Something discarded or deleted, with an undo. */
  warn: (o?: FeedbackOptions) => fire('warn', o),
  /** A real outcome the reader asked for. */
  success: (o?: FeedbackOptions) => fire('success', o),
  /** Something asked for failed. */
  error: (o?: FeedbackOptions) => fire('error', o),
  /** A widget picked up to drag. */
  lift: () => fire('lift'),
  /** A dragged widget set down. */
  drop: () => fire('drop'),
  /** Undo: what went comes back. */
  undo: () => fire('undo'),
  /** A kept choice (heard only: its control plays the haptic). */
  select: () => fire('select'),
  /** A big panel opens or closes (heard only). */
  open: () => fire('open'),
  close: () => fire('close'),
  /** A drag let go where nothing moves (heard only). */
  cancel: () => fire('cancel'),
  /** Numbers someone asked for land, over `duration` ms (heard only). */
  count: (o?: FeedbackOptions) => fire('count', o),
  /** A result is there (heard only). */
  ready: (o?: FeedbackOptions) => fire('ready', o),
  /** A reload someone asked for came back (heard only). */
  done: (o?: FeedbackOptions) => fire('done', o),
  play: fire,
}
