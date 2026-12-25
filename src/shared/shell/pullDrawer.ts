import { reducedMotion } from '@/shared/ds'

/** A drag on the phone's top bar, from first touch: undecided, then the drawer's (`dx` shown so far), then let go. */
export type Pull = { x0: number; y0: number; state: 'wait' | 'drag' | 'let-go'; dx: number; v: number; trail: { x: number; t: number }[]; opened: boolean }

/** Safari's back swipe starts at the screen's left edge: a touch that starts this close to it is never the drawer's. */
export const PULL_EDGE = 28
/** How far a finger moves before the drag is read as sideways or not. */
const PULL_SLOP = 10
/** Under reduced motion the drawer does not follow: a drag this far right opens it. */
const PULL_OPEN = 40

/**
 * The phone drawer's swipe to open: a rightward drag that starts on the top bar (not within PULL_EDGE of the screen's
 * left edge) and runs more across than down. The drawer mounts held just off screen and follows the finger (`track`,
 * the px dragged), then springs open or away on release at the finger's speed (`release`, px/s), as its own swipe
 * does. A drag read as down or left, or a second finger, is left to the browser; a tap is left to the buttons. Under
 * reduced motion it just opens, once the drag passes PULL_OPEN. Returns the cleanup.
 */
export const pullDrawer = (
  el: HTMLElement,
  pull: React.MutableRefObject<Pull | null>,
  to: { open: (follow: boolean) => void; track: (px: number) => void; release: (v: number) => void },
  flung: React.MutableRefObject<number | null> = { current: null },
) => {
  // Let go of a drag in hand: the speed over its last 100ms carries the drawer open or away. The speed is kept apart
  // (`flung`) for a drawer still mounting, as the next touch takes `pull` over (pullHandoff).
  const letGo = (p: Pull, now: number) => {
    const recent = p.trail.filter((s) => now - s.t <= 100)
    const a = recent[0]
    const b = recent[recent.length - 1]
    p.v = a && b && b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0
    p.state = 'let-go'
    if (p.opened) flung.current = p.v
    if (p.opened && !reducedMotion()) to.release(p.v)
  }
  const start = (e: TouchEvent) => {
    // A second finger ends a drag in hand.
    if (pull.current?.state === 'drag') letGo(pull.current, e.timeStamp)
    const t = e.touches[0]
    pull.current = e.touches.length === 1 && t.clientX >= PULL_EDGE ? { x0: t.clientX, y0: t.clientY, state: 'wait', dx: 0, v: 0, trail: [], opened: false } : null
  }
  const move = (e: TouchEvent) => {
    const p = pull.current
    if (!p || p.state === 'let-go') return
    if (e.touches.length !== 1) {
      if (p.state === 'drag') letGo(p, e.timeStamp)
      else pull.current = null
      return
    }
    const t = e.touches[0]
    if (p.state === 'wait') {
      const dx = t.clientX - p.x0
      const dy = t.clientY - p.y0
      if (Math.hypot(dx, dy) < PULL_SLOP) return
      if (dx <= 0 || Math.abs(dy) >= Math.abs(dx)) {
        pull.current = null
        return
      }
      // From here on: the drawer meets the finger where the drag was recognised, so it never jumps.
      p.state = 'drag'
      p.x0 = t.clientX
    }
    if (e.cancelable) e.preventDefault()
    p.dx = Math.max(0, t.clientX - p.x0)
    p.trail.push({ x: t.clientX, t: e.timeStamp })
    if (p.trail.length > 6) p.trail.shift()
    if (reducedMotion()) {
      if (!p.opened && t.clientX - p.x0 + PULL_SLOP >= PULL_OPEN) {
        p.opened = true
        to.open(false)
      }
      return
    }
    if (!p.opened) {
      p.opened = true
      flung.current = null
      to.open(true)
    } else to.track(p.dx)
  }
  const end = (e: TouchEvent) => {
    const p = pull.current
    if (!p || p.state !== 'drag') {
      pull.current = null
      return
    }
    // No click on the button the drag began on.
    if (e.cancelable) e.preventDefault()
    letGo(p, e.timeStamp)
  }
  el.addEventListener('touchstart', start, { passive: true })
  el.addEventListener('touchmove', move, { passive: false })
  el.addEventListener('touchend', end, { passive: false })
  el.addEventListener('touchcancel', end, { passive: false })
  return () => {
    el.removeEventListener('touchstart', start)
    el.removeEventListener('touchmove', move)
    el.removeEventListener('touchend', end)
    el.removeEventListener('touchcancel', end)
  }
}

/**
 * What the drawer, mounting a frame into the drag that opened it, takes up: the finger where it has got to, or the
 * speed it was let go at (`flung`, kept by pullDrawer), even if another touch has since replaced the pull.
 */
export const pullHandoff = (p: Pull | null, flung: number | null): { track: number } | { release: number } =>
  p?.state === 'drag' ? { track: p.dx } : { release: flung ?? 0 }
