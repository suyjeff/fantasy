/** Runs `fn` just after the next frame is on screen (or shortly, when the page is hidden and draws none); returns a cancel. */
export const afterPaint = (fn: () => void): (() => void) => {
  let done = false
  const run = () => {
    if (done) return
    done = true
    fn()
  }
  const raf = requestAnimationFrame(() => setTimeout(run, 0))
  const late = setTimeout(run, 300)
  return () => {
    done = true
    cancelAnimationFrame(raf)
    clearTimeout(late)
  }
}

/** The page was reloaded or come back to: the browser will want to scroll to where it was left, so it needs its full length. */
export const mayScrollBack = () => {
  const nav = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined
  return !nav || nav.type !== 'navigate' || window.scrollY > 0
}
