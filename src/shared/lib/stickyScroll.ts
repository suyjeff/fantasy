// A sideways-scrolling table whose first column sticks: as the table scrolls, that column gives up its width (its
// names cut to an ellipsis) so more of the data shows beside it, and it takes it back at the start. The arithmetic
// here; the wiring in src/shared/shell/StickyScroll.tsx and the drawing in styles/fantasy.css (.ff-stick).

/** The narrowest the first column's contents get: a seed, a logo and the start of a name. */
export const STICK_MIN = 92

/** How much width the first column can give up: what its contents have beyond the minimum, none if it is narrower. */
export const stickMax = (inner: number, min = STICK_MIN) => Math.max(0, Math.round(inner - min))

/**
 * How much it has given up at a scroll position: one pixel of width for each pixel scrolled, up to `max`. The table's
 * own layout never changes (the column keeps its width and is clipped), so the scroll range cannot move under the
 * finger and the first data column stays against the column's edge the whole way.
 */
export const stickCut = (scrollLeft: number, max: number) => Math.max(0, Math.min(max, Math.round(scrollLeft)))

/**
 * Which columns have just come into view: fed each batch of visibility changes, it returns the keys that went from
 * out of view to in view. The first batch only records where things stand, so columns showing when the table first
 * draws are not reported as entering.
 */
export const columnEnters = () => {
  const shown = new Map<string, boolean>()
  let primed = false
  return (batch: { key: string; visible: boolean }[]) => {
    const entered: string[] = []
    for (const { key, visible } of batch) {
      if (primed && visible && !shown.get(key)) entered.push(key)
      shown.set(key, visible)
    }
    primed = true
    return entered
  }
}
