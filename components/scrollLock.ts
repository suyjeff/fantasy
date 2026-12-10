import { screenFitNow } from './deviceFit'

// One lock on the page's scroll, shared by everything that covers it (the phone drawer, detail sheets, the power-rank
// reveal). Each holder takes a lock and gets its release back; the page scrolls again once the last one lets go. Saving
// and restoring body.style.overflow per overlay goes wrong when they overlap: one opened from inside another saves the
// first one's "hidden" and puts it back after both have closed, leaving the page stuck.
//
// Where sheets run under Safari's toolbar to the screen's foot (deviceFit's ScreenFit.aligned), the document has to be
// unscrolled while they are up: they are placed from its origin, which is at a known place on the screen only at the
// top. There the page is frozen instead: the body is fixed where it was (top: -scrollY), so it looks the same while
// the document sits at 0, and it goes back to the same pixel, at once, when the last holder lets go.
//
// While frozen, the page's scroll is the held offset, not the document's: anything that moves the page (a navigation
// to the top of the next page, a tab coming back to where it was left) does it with scrollPage, which moves the held
// offset, and reads it with pageScrollY, so the release lands where the page was last asked to be.

type FrozenProp = 'position' | 'top' | 'left' | 'right' | 'width' | 'overflow'
type Held = { kind: 'hidden'; overflow: string } | { kind: 'frozen'; x: number; y: number; style: Record<FrozenProp, string> }
const FROZEN: FrozenProp[] = ['position', 'top', 'left', 'right', 'width', 'overflow']

let holders = 0
let held: Held | null = null

const jump = (left: number, top: number) => window.scrollTo({ left, top, behavior: 'instant' as ScrollBehavior })

/** Fix the body where it is, so the document sits at its origin and the page does not appear to move. */
const freeze = (): Held => {
  const b = document.body.style
  const x = window.scrollX
  const y = window.scrollY
  const style = Object.fromEntries(FROZEN.map((p) => [p, b[p]])) as Record<FrozenProp, string>
  b.position = 'fixed'
  b.top = `${-y}px`
  b.left = '0'
  b.right = '0'
  b.width = '100%'
  // The sheets are laid out in the body, from the document's origin down past the viewport: nothing may clip them.
  b.overflow = 'visible'
  jump(0, 0)
  return { kind: 'frozen', x, y, style }
}

const unlock = (h: Held) => {
  const b = document.body.style
  if (h.kind === 'hidden') {
    b.overflow = h.overflow
    return
  }
  for (const p of FROZEN) b[p] = h.style[p]
  // In the same task as the unfixing, so no frame shows the page at its top.
  jump(h.x, h.y)
}

/** Hold the page still. Returns the release, which is safe to call more than once. */
export const lockScroll = () => {
  if (typeof document === 'undefined') return () => {}
  if (holders++ === 0) {
    if (screenFitNow()?.aligned) held = freeze()
    else {
      held = { kind: 'hidden', overflow: document.body.style.overflow }
      document.body.style.overflow = 'hidden'
    }
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (--holders === 0 && held) {
      const h = held
      held = null
      unlock(h)
    }
  }
}

/** Whether the page is frozen at the document's origin right now. */
export const scrollFrozen = () => held?.kind === 'frozen'

/** Whether anything holds the page right now, either way. */
export const scrollHeld = () => holders > 0

/** The page's scroll offset: the held one while frozen (the document itself then sits at 0). */
export const pageScrollY = () => (held?.kind === 'frozen' ? held.y : window.scrollY)

/**
 * Scroll the page to `top`, at once. While frozen it moves the held page instead (the body's offset, and where the
 * release puts the document), so a scroll asked for under a sheet or the drawer is not undone when they close.
 */
export const scrollPage = (top: number) => {
  if (held?.kind === 'frozen') {
    held.x = 0
    held.y = Math.max(0, top)
    document.body.style.top = `${-held.y}px`
    return
  }
  jump(0, top)
}
