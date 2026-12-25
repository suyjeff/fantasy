import { haptic, type HapticName } from './haptics'
import { sound, type SoundSpec } from './sound'

// Feedback: one event, its haptic and its sound together, each gated, throttled and switched off on its own. Most events
// have both; some only a sound (a sheet opening, numbers landing). What is felt and never heard (a tab, a segment, a
// slider step: far too often to sound) calls src/shared/lib/haptics directly.

export type FeedbackName = 'toggle' | 'tap' | 'warn' | 'success' | 'error' | 'lift' | 'drop' | 'undo' | 'select' | 'open' | 'close' | 'cancel' | 'count' | 'ready' | 'done'

/** Each event: its haptic and its sound. */
export const FEEDBACK: Record<FeedbackName, { haptic?: HapticName; sound?: SoundSpec }> = {
  /** Something put in or taken out: a player in a deal, a game’s winner, a trade in compare. */
  toggle: { haptic: 'toggle', sound: { cue: 'toggle', emphasis: 'subtle' } },
  /** A press that commits: a message sent, a bulk pick. */
  tap: { haptic: 'tap', sound: { cue: 'tap', emphasis: 'subtle' } },
  /** Something discarded or deleted, with an undo. */
  warn: { haptic: 'warn', sound: { cue: 'close', emphasis: 'strong' } },
  /** A real outcome: a link or image copied, a key that works. */
  success: { haptic: 'success', sound: { cue: 'success', emphasis: 'subtle' } },
  /** Something asked for failed. */
  error: { haptic: 'error', sound: { cue: 'error' } },
  /** A widget picked up to move. */
  lift: { haptic: 'lift', sound: { cue: 'select' } },
  /** A dragged widget set down in a new place. */
  drop: { haptic: 'drop', sound: { cue: 'tap', emphasis: 'strong' } },
  /** Undo: what was discarded comes back. */
  undo: { haptic: 'tap', sound: { cue: 'navigate', emphasis: 'subtle', direction: 'back' } },
  /** A choice that is kept: a grade given or taken back. */
  select: { sound: { cue: 'select', emphasis: 'subtle' } },
  /** A big panel opens: the trade builder, Settings. */
  open: { sound: { cue: 'open', emphasis: 'subtle' } },
  /** A big panel closes or minimizes. */
  close: { sound: { cue: 'close', emphasis: 'subtle' } },
  /** A drag let go where nothing moves. */
  cancel: { sound: { cue: 'close', emphasis: 'subtle' } },
  /** Numbers someone asked for land: odds after a pick, the week’s ranks rolling in. */
  count: { sound: { cue: 'count', emphasis: 'subtle' } },
  /** A result is there: an answer finished, the week revealed. */
  ready: { sound: { cue: 'ready', emphasis: 'subtle' } },
  /** A reload someone asked for came back. */
  done: { sound: { cue: 'success', emphasis: 'subtle' } },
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

/** One method per event: `feedback.toggle()`. */
export const feedback = Object.fromEntries(Object.keys(FEEDBACK).map((name) => [name, (o?: FeedbackOptions) => fire(name as FeedbackName, o)])) as Record<FeedbackName, (o?: FeedbackOptions) => boolean>
