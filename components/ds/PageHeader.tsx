import { createContext, isValidElement, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { usePhone } from './hooks'

/** What a page asks the phone top bar to show in place of its section name, e.g. a team's name on its own page. */
export type PhoneBarSlot = { title: ReactNode; sub?: ReactNode } | null
/** Provided by the shell; `PageHeader` uses it so a page can name itself in the top bar. */
export const PhoneBarContext = createContext<(slot: PhoneBarSlot) => void>(() => {})

/** The phone top bar's cell for a page's own control (the dashboard's layout menu), provided by the shell. */
export const PhoneBarActionsContext = createContext<HTMLElement | null>(null)
/** A page's control in the phone top bar, before Assistant GM: it lives in the page's tree, so it keeps the page's
 *  state, and shows in the bar. Nothing on a wide screen, where the shell gives no cell. */
export const PhoneBarActions = ({ children }: { children: ReactNode }) => {
  const el = useContext(PhoneBarActionsContext)
  return el ? createPortal(children, el) : null
}

/**
 * What sits at the far right of every page's title row on a wide screen, after the page's own actions: Assistant GM's
 * button (components/assistant). Provided once, above the pages.
 */
export const PageTrailContext = createContext<ReactNode>(null)

/**
 * Whether the page has scrolled under a sticky strip: a zero-height mark sits where the strip would be in the flow, and
 * once it passes above the strip's `top` there is content beneath it. The strip's bottom is published as `--ff-stick`
 * on the root, which the page's scroll-padding reads, so focus and anchors land below the pinned header.
 */
const useStuck = (watch: unknown) => {
  const mark = useRef<HTMLSpanElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  useEffect(() => {
    const m = mark.current
    const el = strip.current
    if (!m || !el) return
    const root = document.documentElement
    let io: IntersectionObserver | null = null
    let at = NaN
    const measure = () => {
      const cs = getComputedStyle(el)
      const top = cs.position === 'sticky' ? Math.round(parseFloat(cs.top) || 0) : NaN
      root.style.setProperty('--ff-stick', Number.isNaN(top) ? '0px' : `${top + el.offsetHeight}px`)
      if (top === at) return
      at = top
      io?.disconnect()
      if (Number.isNaN(top)) return setStuck(false)
      // A zero-height target still intersects on the root's edge, so the mark reads "not stuck" until it is past it.
      io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < top), { rootMargin: `-${top}px 0px 0px 0px` })
      io.observe(m)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      io?.disconnect()
      ro.disconnect()
      window.removeEventListener('resize', measure)
      root.style.removeProperty('--ff-stick')
    }
  }, [watch])
  return { mark, strip, stuck }
}

/** The text a node shows, to tell whether it changed without comparing elements that are new on every render. */
const nodeText = (n: ReactNode): string => {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(nodeText).join('')
  if (isValidElement(n)) return nodeText((n.props as { children?: ReactNode }).children)
  return ''
}

/**
 * Page title row plus the page's tabs. Sticks under the mobile top bar.
 *
 * On desktop the title row is the same 44px as the sidebar's wordmark row and
 * shares its bottom rule, so the two read as one header line across the
 * screen.
 *
 * On phones the tab strip is always the first thing under the top bar. The top
 * bar already names the section, so nothing else sits above the tabs:
 * - `mobileTitle` puts the page's own name (and `meta`) in the top bar instead;
 * - otherwise `meta` and `actions` sit in one slim row just below the tabs,
 *   which scrolls away with the page. With no tabs that row is the pinned one.
 * A page whose only action is a link elsewhere should put it in its content.
 *
 * Whichever strip pins lowest (the tabs, else the title row, or on phones the action row) is solid, and lifts onto
 * the panel with a hairline and a soft drop once the page scrolls under it (`useStuck`, `.ff-stickhead.is-stuck`).
 */
export const PageHeader = ({
  title,
  meta,
  actions,
  tabs,
  mobileTitle,
}: {
  title: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  tabs?: ReactNode
  /** On phones, name this page in the top bar (with `meta` beneath), where it otherwise only names the section. */
  mobileTitle?: boolean
}) => {
  const phone = usePhone()
  const setBar = useContext(PhoneBarContext)
  const trail = useContext(PageTrailContext)
  // The title and meta are usually fresh elements each render, so the bar follows their text, not their identity.
  const latest = useRef({ title, meta })
  latest.current = { title, meta }
  const titleText = nodeText(title)
  const metaText = nodeText(meta)
  useEffect(() => {
    if (!phone || !mobileTitle) return
    setBar({ title: latest.current.title, sub: latest.current.meta })
    return () => setBar(null)
  }, [phone, mobileTitle, titleText, metaText, setBar])

  const inBar = !!mobileTitle
  const row = !!actions || (!!meta && !inBar)
  // The strip that pins lowest carries the edge: the tabs when there are any, else the title row (the action row on a phone).
  const { mark, strip, stuck } = useStuck(`${phone}${!!tabs}${row}`)
  const edge = (on: boolean) => (on ? { ref: strip, className: cx('ff-stickhead', stuck && 'is-stuck') } : { ref: undefined, className: '' })
  const markEl = <span ref={mark} aria-hidden className="block h-0" />
  if (phone) {
    const tabEdge = edge(!!tabs)
    const rowEdge = edge(!tabs)
    return (
      <>
        {/* The top bar shows the name; this keeps the page's level-one heading for screen readers. */}
        <h1 className="sr-only">{title}</h1>
        {(tabs || row) && markEl}
        {tabs && (
          <div ref={tabEdge.ref} className={cx('ff-pagehead ff-pagetabs ff-bleed ff-gutter sticky top-[var(--ff-top)] z-20', tabEdge.className)}>
            {tabs}
          </div>
        )}
        {row && (
          // With actions: an even 6px above and below the 40px phone controls, and the page gutter at each end, so the
          // row sits on the same edges as the cards under it.
          <div
            ref={rowEdge.ref}
            className={cx('ff-pagehead ff-bleed ff-gutter flex items-center justify-between gap-3', actions ? 'min-h-[52px] py-1.5' : 'min-h-10 py-1', !tabs && cx('sticky top-[var(--ff-top)] z-20', rowEdge.className))}
          >
            {meta && !inBar ? <span className="min-w-0 flex-1 font-mono text-10.5 text-ff-muted">{meta}</span> : <span />}
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          </div>
        )}
      </>
    )
  }
  const headEdge = edge(!tabs)
  const tabEdge = edge(!!tabs)
  return (
    <>
      {!tabs && markEl}
      <div ref={headEdge.ref} className={cx('ff-pagehead ff-bleed z-20 md:sticky md:top-0', headEdge.className, tabs ? cx('ff-stickhead', stuck && 'is-lifted') : 'sticky top-[var(--ff-top)]', actions || meta || mobileTitle ? '' : 'hidden md:block')}>
        <div
          className={cx(
            'ff-gutter items-center justify-between gap-3 md:flex md:h-11 md:border-b md:border-ff-line md:group-data-[sidebar=closed]/shell:ps-12 ff-fold-x motion-safe:md:transition-[padding] motion-safe:md:duration-ff-panel motion-safe:md:ease-ff-drawer',
            actions || meta || mobileTitle ? 'flex py-2 md:py-0' : 'hidden',
          )}
        >
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="hidden min-w-0 truncate text-15 font-medium leading-tight tracking-[-0.01em] text-ff-text md:block">{title}</h1>
            {meta && <span className="min-w-0 truncate font-mono text-10.5 text-ff-muted">{meta}</span>}
          </div>
          {(actions || trail) && (
            <div className="flex shrink-0 items-center gap-2">
              {actions}
              {trail && (
                <>
                  {actions && <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-ff-line" />}
                  {trail}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {tabs && markEl}
      {tabs && (
        <div ref={tabEdge.ref} className={cx('ff-pagehead ff-pagetabs ff-bleed ff-gutter sticky top-[var(--ff-top)] z-20 md:top-11', tabEdge.className)}>
          {tabs}
        </div>
      )}
    </>
  )
}
