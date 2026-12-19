import { screenFitNow } from './deviceFit'

// One lock on the page's scroll, shared by everything that covers it (the phone drawer, detail sheets, the power-rank
// reveal). Each holder takes a lock and gets its release back; the page scrolls again once the last one lets go. Saving
// and restoring body.style.overflow per overlay goes wrong when they overlap: one opened from inside another saves the
// first one's "hidden" and puts it back after both have closed, leaving the page stuck.
//
// Where sheets run under Safari's toolbar to the screen's foot (deviceFit's ScreenFit.aligned), the document has to be
// unscrolled while they are up: they are placed from its origin, which is at a known place on the screen only at the
// top. There the page is frozen instead: the app's root (#root, index.html) is taken out of the flow where it was
// (absolute, top: -scrollY), so it looks the same while the document sits at 0, and it goes back to the same pixel, at
// once, when the last holder lets go. The document is held at its origin by a scroll guard, not by overflow on the root
// element, which would clip the viewport and stop Safari painting under its toolbar.
//
// Neither body nor any ancestor of a sheet may be fixed, transformed or otherwise a containing block while it is up:
// the sheets are rendered into body (SwipeSheet's portal) and placed against the initial containing block, the only
// box Safari paints under its toolbar. A fixed layer is clipped at the layout viewport's foot, which is the toolbar's
// top edge. So the root that is frozen is absolute (not fixed: that would also be a stacking context, putting
// everything in the page under the sheets), and it is clipped to the screen's foot, so the frozen page leaves the
// document nothing to scroll.
//
// While frozen, the page's scroll is the held offset, not the document's: anything that moves the page (a navigation
// to the top of the next page, a tab coming back to where it was left) does it with scrollPage, which moves the held
// offset, and reads it with pageScrollY, so the release lands where the page was last asked to be.

type FrozenProp = 'position' | 'top' | 'left' | 'right' | 'height' | 'overflow'
type Held =
  | { kind: 'hidden'; overflow: string }
  | { kind: 'frozen'; root: HTMLElement; x: number; y: number; style: Record<FrozenProp, string>; guard: () => void; pins: [HTMLElement, string | null][] }
const FROZEN: FrozenProp[] = ['position', 'top', 'left', 'right', 'height', 'overflow']

let holders = 0
let held: Held | null = null

const jump = (left: number, top: number) => window.scrollTo({ left, top, behavior: 'instant' as ScrollBehavior })

/** The app's own root, which is what a freeze holds still: never body, which the sheets are rendered into. */
export const appRoot = (): HTMLElement | null => (typeof document === 'undefined' ? null : document.getElementById('root'))

/** Whether a freeze is possible here (an app root to hold). */
export const canFreeze = () => appRoot() !== null

// The frozen root runs from the page's top (above the screen) to the screen's foot: what shows, and what runs on
// under the toolbar, and nothing below it to scroll to.
const place = (root: HTMLElement, y: number) => {
  root.style.top = `${-y}px`
  root.style.height = `calc(${y}px + var(--ff-rd-screen-bottom, 100lvh))`
}

/** Take the app's root out of the flow where it is, so the document sits at its origin and the page does not move. */
const freeze = (root: HTMLElement): Held => {
  const r = root.style
  const x = window.scrollX
  const y = window.scrollY
  const style = Object.fromEntries(FROZEN.map((p) => [p, r[p]])) as Record<FrozenProp, string>
  r.position = 'absolute'
  r.left = '0'
  r.right = '0'
  // Clip, not hidden: hidden would make the root a scroll container, which the page's sticky headers would then stick
  // to instead of the viewport. Clip leaves them alone, and leaves the fixed bars (whose box is the viewport's) unclipped.
  r.overflow = 'clip'
  place(root, y)
  jump(0, 0)
  // The document is not locked with overflow: on the root element that clips the viewport, and Safari then paints
  // nothing below the layout viewport's foot, which is exactly the strip under its toolbar the sheets run into. The
  // sheet's own scroller contains its gestures (overscroll-behavior), so this only catches what slips past (a scroll
  // into the strip below the viewport) and puts the document back at its origin.
  const guard = () => {
    if (window.scrollX !== 0 || window.scrollY !== 0) jump(0, 0)
  }
  window.addEventListener('scroll', guard, { passive: true })
  return { kind: 'frozen', root, x, y, style, guard, pins: pin() }
}

/**
 * Safari 26 paints the strip under its toolbars in the colour of a fixed bar touching that edge, over whatever the page
 * has there. So nothing fixed touches the screen's foot on a phone (the app has no bottom bar), and while frozen the
 * bars marked `data-ff-pin` (the phone's top bar) are held where they are as absolute boxes in the page instead (no
 * longer fixed, so not sampled), and the root says so (`data-ff-frozen`, which also dims the status bar to match the
 * scrim: .ff-sbtint).
 */
const pin = (): [HTMLElement, string | null][] => {
  document.documentElement.setAttribute('data-ff-frozen', '')
  return Array.from(document.querySelectorAll<HTMLElement>('[data-ff-pin]')).map((el) => {
    const before = el.getAttribute('style')
    const r = el.getBoundingClientRect()
    el.style.position = 'absolute'
    el.style.bottom = 'auto'
    el.style.right = 'auto'
    const cb = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? { top: 0, left: 0 }
    el.style.top = `${r.top - cb.top}px`
    el.style.left = `${r.left - cb.left}px`
    el.style.width = `${r.width}px`
    return [el, before]
  })
}

const unlock = (h: Held) => {
  if (h.kind === 'hidden') {
    document.body.style.overflow = h.overflow
    return
  }
  window.removeEventListener('scroll', h.guard)
  for (const [el, before] of h.pins) {
    if (before == null) el.removeAttribute('style')
    else el.setAttribute('style', before)
  }
  document.documentElement.removeAttribute('data-ff-frozen')
  for (const p of FROZEN) h.root.style[p] = h.style[p]
  // In the same task as the unfreezing, so no frame shows the page at its top.
  jump(h.x, h.y)
}

/** Hold the page still. Returns the release, which is safe to call more than once. */
export const lockScroll = (freezeIt = false) => {
  if (typeof document === 'undefined') return () => {}
  if (holders++ === 0) {
    const root = appRoot()
    // Only a sheet that runs under Safari's toolbar needs the page frozen at its origin; anything else (the drawer, a
    // side sheet) just holds it, so opening one never moves the page or the toolbar.
    if (freezeIt && root && screenFitNow()?.aligned) held = freeze(root)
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
 * Scroll the page to `top`, at once. While frozen it moves the held page instead (the root's offset, and where the
 * release puts the document), so a scroll asked for under a sheet or the drawer is not undone when they close.
 */
export const scrollPage = (top: number) => {
  if (held?.kind === 'frozen') {
    held.x = 0
    held.y = Math.max(0, top)
    place(held.root, held.y)
    return
  }
  jump(0, top)
}
