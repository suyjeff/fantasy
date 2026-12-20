import { haptic } from '@/shared/lib/haptics'

// What a sheet's swipe feels like (SwipeSheet): one tick at the line where letting go changes the outcome, half the
// sheet shown. Where haptics play mid-gesture (Android) it ticks as the finger carries the sheet across the line, once
// each way. Elsewhere (iOS: src/shared/lib/haptics) the tick waits for the finger to lift, and plays if the sheet is going to the
// closed side, decided as a release decides it: a flick by its speed, else by which side of the line it is on. Only
// the finger moves count: the springs, a flick's momentum and a resize (a rotation, content arriving) cross silently.

/** Whether a sheet let go at `v` px/s (positive toward open) with `shown` of it on screen ends open: SwipeSheet's release. */
export const opensOnRelease = (v: number, shown: number) => v > 400 || (v > -400 && shown >= 0.5)

/** The speed over the last 100ms of a trail of positions, in px/s. */
export const trailSpeed = (trail: { x: number; t: number }[], now: number) => {
  const recent = trail.filter((s) => now - s.t <= 100)
  const a = recent[0]
  const b = recent[recent.length - 1]
  return a && b && b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0
}

export const sheetFeel = () => {
  // Which side of the line the sheet is on (true: past it toward closed); null until first measured.
  let closed: boolean | null = null
  // A finger on the sheet's own swipe, and where the sheet has been (scroll px toward open) while it is.
  let held = false
  let trail: { x: number; t: number }[] = []
  const side = (shown: number) => {
    const past = shown < 0.5
    const crossed = closed !== null && past !== closed
    closed = past
    return crossed
  }
  return {
    /** A finger lands on the sheet. */
    grab(shown: number) {
      held = true
      trail = []
      side(shown)
    },
    /**
     * The sheet is at `shown`, `pos` px toward open, at `t` ms. `byScroll`: its scroll moved it (a resize can also
     * move the line under it, which never ticks). True if it ticked.
     */
    moved(shown: number, pos: number, t: number, byScroll: boolean) {
      const crossed = side(shown)
      if (!held || !byScroll) return false
      trail.push({ x: pos, t })
      if (trail.length > 8) trail.shift()
      return crossed && haptic.midGesture() ? haptic.tick() : false
    },
    /** A finger outside the sheet drags it (the drawer pulled from the top bar): every move is the finger's. */
    tracked(shown: number) {
      return side(shown) && haptic.midGesture() ? haptic.tick() : false
    },
    /** The last finger lifts off the sheet. True if it ticked. */
    lift(shown: number, t: number) {
      if (!held) return false
      held = false
      const opens = opensOnRelease(trailSpeed(trail, t), shown)
      return !opens && !haptic.midGesture() ? haptic.tick() : false
    },
    /** A sheet dragged from outside is let go, and ends open or not (SwipeSheet's release). */
    released(opens: boolean) {
      return opens && !haptic.midGesture() ? haptic.tick() : false
    },
  }
}
