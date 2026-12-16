import { createPortal } from 'react-dom'
import React, { Children, createContext, isValidElement, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Availability } from '../lib/availability'
import { availabilityText, injuryOut } from '../lib/labels'
import type { TrimmedPlayer } from '../lib/types'
import { chance, share } from '../lib/format'
import { oddsLabel, oddsTitle, type OddsTone } from '../lib/behavior'
import { ShowMore } from './views/ShowMore'
import { ChevronIcon, CloverIcon } from './icons'
import { pageScrollY, scrollPage } from './scrollLock'
import { haptic, type PressHaptic } from '../lib/haptics'
import { HapticSwitch } from './HapticSwitch'
import { aquaSound } from '../lib/sound'

// ---------- Formatting ----------

export const fmt = (n: number | null | undefined, digits = 1) => (n === null || n === undefined || Number.isNaN(n) ? '–' : n.toFixed(digits))

export const fmtSigned = (n: number | null | undefined, digits = 1) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '–'
  // Anything that rounds to zero at the shown precision is zero: no "-0.0".
  if (Math.abs(n) < 0.5 * 10 ** -digits) return (0).toFixed(digits)
  return `${n > 0 ? '+' : '−'}${Math.abs(n).toFixed(digits)}`
}

/** A share as a whole percent; only an exact 1 or 0 reads 100% or 0% (see lib/format). */
export const pct = share

/**
 * One of a simulated team's odds, settled by its clinch status: playoffs read
 * it directly; bye, final and title are only ever settled at zero, by elimination.
 */
export const simOdds = (s: { playoffs: number; bye: number; final: number; title: number; clinch: 'in' | 'out' | null } | null | undefined, key: 'playoffs' | 'bye' | 'final' | 'title') =>
  s ? odds(s[key], key === 'playoffs' ? s.clinch : s.clinch === 'out' ? 'out' : null) : '–'

/** A read on a player as a signed percent: −25%, +10%. */
export const signedPct = (p: number) => `${fmtSigned(p * 100, 0)}%`

/** A simulated probability as a whole percent, 100% or 0% only when `settled` says it is decided (see lib/format). */
export const odds = chance

/** How long ago a timestamp (ms) was, compactly: "40m", "5h", "3d". */
export const ago = (ms: number, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - ms) / 60_000))
  return m < 60 ? `${m}m` : m < 60 * 24 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`
}

/** 128255 -> 128k, for counts where only the order of magnitude matters. */
export const compact = (n: number) => (n >= 9950 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ')

// ---------- Text ----------

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx('text-ff-muted', className)}>{children}</span>

/** A number set in the mono face, optionally signed and colored by direction. */
export const Num = ({
  value,
  digits = 1,
  signed = false,
  tone,
  suffix,
  className,
}: {
  value: number | null | undefined
  digits?: number
  signed?: boolean
  /** auto: green up, red down. none: ink. */
  tone?: 'auto' | 'none'
  suffix?: ReactNode
  className?: string
}) => {
  const shown = value == null || Number.isNaN(value) ? null : Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value
  const color = (tone ?? (signed ? 'auto' : 'none')) === 'auto' && shown ? (shown > 0 ? 'text-ff-pos' : 'text-ff-neg') : shown === 0 && signed ? 'text-ff-muted' : ''
  return (
    <span className={cx('num', color, className)}>
      {signed ? fmtSigned(value, digits) : fmt(value, digits)}
      {suffix != null && shown != null && <span className="text-ff-muted">{suffix}</span>}
    </span>
  )
}

export const Label = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx('ff-label', className)}>{children}</span>

// ---------- Containers ----------

/** The unit of every page: a hairline box, its title a mono label, with what acts on it at the right. */
export const Panel = ({
  title,
  actions,
  children,
  className,
  bodyClassName,
  pad = true,
  id,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  pad?: boolean
  id?: string
}) => (
  <section id={id} className={cx('min-w-0 border border-ff-line bg-ff-panel', className)}>
    {(title || actions) && (
      <header className="flex h-8 items-center justify-between gap-3 border-b border-ff-line px-3 max-md:h-auto max-md:min-h-8 max-md:flex-wrap max-md:gap-y-1 max-md:py-1">
        <span className="flex min-w-0 items-baseline gap-2">{title ? <Label className="truncate text-ff-text2">{title}</Label> : null}</span>
        {actions && <div className="ff-panel-actions flex min-w-0 shrink-0 items-center gap-2 font-mono text-[10.5px] text-ff-muted">{actions}</div>}
      </header>
    )}
    <div className={cx(pad && 'p-3', bodyClassName)}>{children}</div>
  </section>
)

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
            {meta && !inBar ? <span className="min-w-0 flex-1 font-mono text-[10.5px] text-ff-muted">{meta}</span> : <span />}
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
            'ff-gutter items-center justify-between gap-3 md:flex md:h-11 md:border-b md:border-ff-line md:group-data-[sidebar=closed]/shell:pl-12 ff-fold-x motion-safe:md:transition-[padding] motion-safe:md:duration-ff-panel motion-safe:md:ease-ff-drawer',
            actions || meta || mobileTitle ? 'flex py-2 md:py-0' : 'hidden',
          )}
        >
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="hidden min-w-0 truncate text-[15px] font-medium leading-tight tracking-[-0.01em] text-ff-text md:block">{title}</h1>
            {meta && <span className="min-w-0 truncate font-mono text-[10.5px] text-ff-muted">{meta}</span>}
          </div>
          {(actions || trail) && (
            <div className="flex shrink-0 items-center gap-2">
              {actions}
              {trail && (
                <>
                  {actions && <span aria-hidden className="mx-0.5 h-4 w-px bg-ff-line" />}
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

/** Picks a page; `replace` swaps the history entry instead of adding one. */
export type PageChange<K extends string = string> = (k: K, opts?: { replace?: boolean }) => void

export type TabItem<K extends string> = {
  key: K
  label: string
  /** 'pending': a count on its way, held at two digits' width so the strip does not move when it lands. */
  count?: number | 'pending' | null
  /** A small tag after the label for a state worth seeing from the tab strip, e.g. "2 swaps". */ mark?: string
}

/** A count still being worked out: two digits' room, blinking, so the number that replaces it moves nothing. */
export const PendingCount = () => (
  <span aria-hidden className="relative inline-block">
    <span className="invisible">00</span>
    <span className="ff-pulse absolute inset-0 text-center">··</span>
  </span>
)

const tabLabel = (t: TabItem<string>) => (
  <>
    {t.label}
    {t.count != null && <span className="num ml-1.5 text-[10.5px] text-ff-muted">{t.count === 'pending' ? <PendingCount /> : t.count}</span>}
    {t.mark && <span className="ml-1.5 bg-ff-accent/10 px-1 py-px align-[1px] font-mono text-[9.5px] text-ff-accent">{t.mark}</span>}
  </>
)

/** Where each page was scrolled to when it was left, by its place in the URL, so Back lands where the reader was. */
const pageScroll = new Map<string, number>()
/** The route a page belongs to (`trades`, `teams/3`): the hash without the page itself, so each team keeps its own. */
const routeOf = (page: string) => {
  const h = window.location.hash.replace(/^#/, '')
  return h.endsWith(`/${page}`) ? h.slice(0, -page.length - 1) : h
}

/**
 * A page's sub-views, as a strip of tabs. On phones (`stacked`) each tab is a page of its own: a fresh pick starts
 * at the top, Back returns to where the last page was left, and a page the URL asks for that does not exist falls
 * back to the first. The strip scrolls sideways when it is longer than the screen, with the picked tab kept in view.
 */
export const Tabs = <K extends string>({ items, value, onChange, stacked, requested }: { items: TabItem<K>[]; value: K; onChange: PageChange<K>; stacked?: boolean; requested?: string | null }) => {
  const keys = items.map((t) => t.key).join()
  const latest = useRef({ onChange, items })
  latest.current = { onChange, items }

  // If the URL asks for a page that is not in the list (a stale link, or a page that only exists with data, like your
  // lineup), it is rewritten to the first page in place, not as a step to go Back to.
  useEffect(() => {
    if (!stacked) return
    const { items, onChange } = latest.current
    const known = (k: string) => items.some((t) => t.key === k)
    const first = items[0]?.key
    if (first != null && ((requested != null && !known(requested)) || !known(value))) onChange(first, { replace: true })
  }, [stacked, requested, value, keys])

  // A page is a screen of its own: a fresh pick starts at its top, with no scroll animation. Back and Forward
  // (popstate comes just ahead of the hashchange that moves the page) return to where that page was left.
  const shown = useRef(value)
  const at = useRef(0)
  const popped = useRef(0)
  useEffect(() => {
    if (!stacked) return
    // While a sheet freezes the page the document sits at 0: the page's own offset is the held one.
    const onScroll = () => (at.current = pageScrollY())
    const onPop = () => (popped.current = Date.now())
    at.current = pageScrollY()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('popstate', onPop)
    }
  }, [stacked])
  useIsoLayoutEffect(() => {
    if (shown.current === value) return
    const left = shown.current
    shown.current = value
    if (!stacked) return
    // The scroll offset the leaving page had, read from the listener: by now the new page has already shortened or lengthened the document.
    const route = routeOf(value)
    pageScroll.set(`${route}/${left}`, at.current)
    const back = Date.now() - popped.current < 600
    const top = back ? (pageScroll.get(`${route}/${value}`) ?? 0) : 0
    at.current = top
    scrollPage(top)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the picked tab in view in a strip that scrolls: centred when it can be, and with no travel on the first paint.
  const activeTab = useRef<HTMLButtonElement | null>(null)
  const painted = useRef(false)
  useIsoLayoutEffect(() => {
    const tab = activeTab.current
    const strip = tab?.parentElement
    if (!stacked || !tab || !strip || strip.scrollWidth <= strip.clientWidth) return
    const calm = !painted.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    painted.current = true
    // Measured against the strip itself, so the page gutter around it never shifts the target.
    const from = strip.scrollLeft + tab.getBoundingClientRect().left - strip.getBoundingClientRect().left
    strip.scrollTo({ left: from - (strip.clientWidth - tab.offsetWidth) / 2, behavior: calm ? 'instant' : 'smooth' } as ScrollToOptions)
  }, [stacked, value, keys])

  return (
    <FadeStrip role="tablist" className="no-scrollbar flex overflow-x-auto shadow-[inset_0_-1px_0_rgb(var(--ff-line))]">
      {items.map((t) => {
        const active = t.key === value
        return (
          <button
            key={t.key}
            ref={active ? activeTab : undefined}
            role="tab"
            aria-selected={active}
            onClick={() => {
              onChange(t.key)
              if (!active) haptic.tick()
            }}
            // The large control step: 36px, and the 44px a thumb needs on a phone (the strip sits under the top bar, so
            // the taller row costs a little page).
            className={cx('relative h-ctl-lg shrink-0 px-3 text-[13px] transition-colors first:pl-0.5', active ? 'text-ff-text' : 'text-ff-muted hover:text-ff-text')}
          >
            {tabLabel(t)}
            {active && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-ff-text" />}
            <HapticSwitch when={!active} />
          </button>
        )
      })}
    </FadeStrip>
  )
}

/**
 * One tab's content: only the picked tab renders, on phones as on wide screens.
 */
export const TabSection = ({
  active,
  children,
}: {
  /** Names the tab at the call site; the content itself needs nothing from it. */
  id: string
  active: boolean
  children: ReactNode
}) => {
  if (!active) return null
  // Swapped at once, with no fade: a page's tabs are picked too often for one to read as anything but delay.
  return <>{children}</>
}

export type SegOption<K extends string> = {
  key: K
  label: ReactNode
  title?: string
  /** Replaces the default selected look (bg-ff-text text-ff-panel), for options that carry a tone. */
  activeClassName?: string
  /** Segmented: picking this option is felt whatever the Haptics setting says (true: the setting's own On) or never
   *  (false: its Off). */
  feel?: boolean
}

/** A RichSegmented option: a figure at the end of the label's line, and a detail line under it. */
export type RichSegOption<K extends string> = SegOption<K> & { aside?: ReactNode; detail?: ReactNode; /** Full text for a detail that may be cut off. */ detailTitle?: string }

/** Radio-group keys for a segmented control: arrows move the choice along (or only focus, `manual`) and take focus with it. */
const segKeys =
  <K extends string>(options: SegOption<K>[], value: K, onChange: (k: K) => void, manual: boolean | undefined, i: number) =>
  (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'Home' || e.key === 'End' ? 0 : null
    if (step === null) return
    e.preventDefault()
    // From the focused option (with nothing picked, the first or last for the direction).
    const at = manual ? i : options.findIndex((x) => x.key === value)
    const next = step === 0 ? (e.key === 'Home' ? 0 : options.length - 1) : at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length
    if (!manual) onChange(options[next].key)
    ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
  }

/** Segmented with two-line options (label and figure, then a detail), sharing hairlines; under 7.5rem each, they wrap to more rows. */
export const RichSegmented = <K extends string>({ options, value, onChange, label, manual, disabled }: { options: RichSegOption<NoInfer<K>>[]; value: K; onChange: (k: NoInfer<K>) => void; label?: string; manual?: boolean; disabled?: boolean }) => (
  <div
    role="radiogroup"
    aria-label={label}
    aria-disabled={disabled || undefined}
    className={cx('grid min-w-0 grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-px p-px', disabled && 'pointer-events-none opacity-50')}
  >
    {options.map((o, i) => {
      const active = o.key === value
      return (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={active}
          disabled={disabled}
          tabIndex={active || (i === 0 && !options.some((x) => x.key === value)) ? 0 : -1}
          title={o.title}
          onClick={() => {
            onChange(o.key)
            if (!active) haptic.tick()
          }}
          onKeyDown={segKeys(options, value, onChange, manual, i)}
          className={cx(
            // The ring draws each option's hairline into the 1px gap, so neighbours share one and a short last row leaves no stub.
            'grid min-h-10 min-w-0 grid-cols-[minmax(0,1fr)_auto] content-center items-baseline gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-left shadow-[0_0_0_1px_rgb(var(--ff-line))] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent max-md:min-h-11',
            active ? (o.activeClassName ?? 'bg-ff-text text-ff-panel') : 'bg-ff-panel text-ff-text2 hover:bg-ff-raised hover:text-ff-text',
          )}
        >
          <span className="truncate text-[12px] font-medium">{o.label}</span>
          {o.aside != null ? <span className={cx('num whitespace-nowrap font-mono text-[10.5px]', !active && 'text-ff-text')}>{o.aside}</span> : <span />}
          {o.detail != null && (
            <span title={o.detailTitle} className={cx('col-span-2 min-w-0 truncate text-[11px]', active ? 'text-ff-panel/75' : 'text-ff-muted')}>
              {o.detail}
            </span>
          )}
          <HapticSwitch disabled={disabled} when={!active} />
        </button>
      )
    })}
  </div>
)

/** A horizontally scrolling strip that fades its right edge on phones while more sits beyond it. `trailingOnly` keeps
 *  the leading edge crisp, for a table whose first column sticks there. */
export const FadeStrip = ({
  className,
  children,
  trailingOnly,
  scrollRef,
  ...rest
}: React.HTMLAttributes<HTMLDivElement> & { trailingOnly?: boolean; /** The strip itself, for a caller that watches its scroll too. */ scrollRef?: React.MutableRefObject<HTMLDivElement | null> }) => {
  const own = useRef<HTMLDivElement>(null)
  const ref = scrollRef ?? own
  const [more, setMore] = useState(false)
  const [before, setBefore] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      setMore(el.scrollWidth - el.scrollLeft - el.clientWidth > 2)
      setBefore(el.scrollLeft > 2)
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', measure)
      ro.disconnect()
    }
  }, [])
  return (
    <div
      ref={ref}
      {...rest}
      // Each edge fades only while something sits beyond it, so a strip at rest shows no fade and one mid-scroll hints both ways.
      className={cx(
        'ff-scroll-x',
        className,
        more && before && !trailingOnly && 'max-md:[mask-image:linear-gradient(to_right,transparent,black_10%,black_88%,transparent)]',
        more && (!before || trailingOnly) && 'max-md:[mask-image:linear-gradient(to_right,black_88%,transparent)]',
        !more && before && !trailingOnly && 'max-md:[mask-image:linear-gradient(to_right,transparent,black_10%)]',
      )}
    >
      {children}
    </div>
  )
}

/** A control's step on the shared height scale (styles/fantasy.css, "Control heights"): 28, 32 or 36px on a wide
 *  screen, 40, 40 or 44px on a phone. Controls that sit side by side take the same one. */
export type ControlSize = 'sm' | 'md' | 'lg'
/** The outer height, frame included, of a control of each step. */
export const CTL_H: Record<ControlSize, string> = { sm: 'h-ctl-sm', md: 'h-ctl-md', lg: 'h-ctl-lg' }
/** A square of each step, for an icon-only control. */
export const CTL_SQ: Record<ControlSize, string> = { sm: 'h-ctl-sm w-ctl-sm', md: 'h-ctl-md w-ctl-md', lg: 'h-ctl-lg w-ctl-lg' }

/** Same data, a different cut of it. */
export const Segmented = <K extends string>({
  options,
  value,
  onChange,
  size = 'md',
  label,
  block,
  manual,
  disabled,
  feel = 'tick',
  again,
}: {
  options: SegOption<NoInfer<K>>[]
  value: K
  onChange: (k: NoInfer<K>) => void
  /** Its step on the control-height scale; the frame is inside it, so it lines up with a Button of the same size. */
  size?: ControlSize
  label?: string
  /** Fill the row, splitting it evenly between the options. */
  block?: boolean
  /** Arrows move focus only; Enter or Space picks. For choices that save something (a grade), not a view switch. */
  manual?: boolean
  /** Shown, with the option in effect still marked, but locked. */
  disabled?: boolean
  /** The haptic a new pick plays on a touch screen (lib/haptics): a tick for a view switch, a tap for a choice that is
   *  saved (a grade); none where the caller plays its own. */
  feel?: 'tick' | 'tap' | null
  /** A tap on the option already picked plays a haptic too, the caller's own (a grade taken back). */
  again?: boolean
}) => (
  <FadeStrip role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} className={cx('no-scrollbar max-w-full shrink-0 overflow-x-auto border border-ff-line bg-ff-panel', CTL_H[size], block ? 'flex w-full [&>button]:flex-1' : 'inline-flex', disabled && 'pointer-events-none opacity-50 [&>button]:cursor-default')}>
    {options.map((o, i) => {
      const active = o.key === value
      return (
        <button
          key={o.key}
          role="radio"
          aria-checked={active}
          disabled={disabled}
          tabIndex={active || (i === 0 && !options.some((x) => x.key === value)) ? 0 : -1}
          title={o.title}
          onClick={() => {
            onChange(o.key)
            // After the change, so a choice that turns haptics on (Settings) is felt.
            if (!active && feel) haptic[feel]()
          }}
          onKeyDown={segKeys(options, value, onChange, manual, i)}
          className={cx(
            // The options fill the frame, so the whole control is one step tall, frame included.
            'h-full min-w-6 shrink-0 whitespace-nowrap border-r border-ff-line transition-colors last:border-r-0',
            size === 'sm' ? 'px-2 text-[11px]' : size === 'md' ? 'px-2.5 text-[12px]' : 'px-3 text-[12.5px]',
            active ? (o.activeClassName ?? 'bg-ff-text text-ff-panel') : 'text-ff-text2 hover:bg-ff-raised hover:text-ff-text',
          )}
        >
          {o.label}
          <HapticSwitch disabled={disabled} when={(active ? !!again : !!feel) && o.feel !== false} always={o.feel} />
        </button>
      )
    })}
  </FadeStrip>
)

/** The command palette's shortcut as this platform writes it. */
export const shortcutLabel = () => (typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K')

/**
 * Whether the page is at xl as the `xl:` classes read it: 1280px of page, so a 1680px window while Assistant GM is
 * docked beside it (tailwind.config.js). For a choice made in script that has to agree with what an xl: class shows.
 */
export const useXl = () => {
  const read = () =>
    typeof window !== 'undefined' && window.matchMedia(document.documentElement.hasAttribute('data-asgm-dock') ? '(min-width: 1680px)' : '(min-width: 1280px)').matches
  // Starts false on the server and on the first client render alike, then reads the page in the effect: no hydration mismatch.
  const [xl, setXl] = useState(false)
  useEffect(() => {
    const update = () => setXl(read())
    const a = window.matchMedia('(min-width: 1280px)')
    const b = window.matchMedia('(min-width: 1680px)')
    a.addEventListener('change', update)
    b.addEventListener('change', update)
    const mo = new MutationObserver(update)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-asgm-dock'] })
    update()
    return () => {
      a.removeEventListener('change', update)
      b.removeEventListener('change', update)
      mo.disconnect()
    }
  }, [])
  return xl
}

/** Whether a media query matches, kept live across rotation and resizing. */
export const useMedia = (query: string) => {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

/** Whether the viewport is phone-width (below md). */
export const usePhone = () => useMedia('(max-width: 767px)')

/** Whether motion should be kept to a minimum, read at the moment it is asked. */
export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Mirrors the tokens at the top of the `.ff` block in styles/fantasy.css, for when they do not resolve (stylesheet not
// applied yet, no `.ff` ancestor, jsdom): `el.animate({ easing: '' })` throws and a 0ms leave timer cuts the exit short.
const MOTION_FALLBACK: Record<string, string> = {
  'dur-press': '100ms',
  'dur-quick': '120ms',
  'dur-reveal': '160ms',
  'dur-panel': '200ms',
  'dur-travel': '240ms',
  'ease-out': 'cubic-bezier(0.23, 1, 0.32, 1)',
  'ease-in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
  'ease-drawer': 'cubic-bezier(0.32, 0.72, 0, 1)',
}
/** A motion token from styles/fantasy.css ("Motion"), for motion driven from script (WAAPI, leave timers). */
export const motionToken = (name: string) => {
  const fallback = MOTION_FALLBACK[name] ?? ''
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.querySelector('.ff') ?? document.documentElement).getPropertyValue(`--ff-${name}`).trim() || fallback
}
/** A duration token in ms: `motionMs('panel')`. Read in either unit: a CSS minifier may write 160ms as .16s. */
export const motionMs = (name: 'press' | 'quick' | 'reveal' | 'panel' | 'travel') => {
  const t = motionToken(`dur-${name}`)
  const ms = parseFloat(t) * (t.endsWith('s') && !t.endsWith('ms') ? 1000 : 1)
  return ms || parseFloat(MOTION_FALLBACK[`dur-${name}`])
}

// How the last action came in. A panel opened or closed from the keyboard (a shortcut, Enter on a focused control,
// Escape) appears and goes at once: keys are pressed far more often than panels are clicked, and motion after a key
// press only reads as lag. A modifier alone does not count; the next pointer press switches back.
// Only a recent key counts: a panel that opens long after the last key (the weekly reveal, a `#settings` link, back/forward)
// was not opened by it.
const KEY_RECENT_MS = 400
let lastInput: 'key' | 'pointer' = 'pointer'
let lastKeyAt = 0
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) && ((lastInput = 'key'), (lastKeyAt = performance.now())), true)
  window.addEventListener('pointerdown', () => (lastInput = 'pointer'), true)
}
/** Whether the action being handled came from the keyboard (the last input was a key, pressed just now). */
export const byKeyboard = () => lastInput === 'key' && performance.now() - lastKeyAt < KEY_RECENT_MS

const PRESSABLE = 'button, a[href], [role="button"], input, select, textarea, summary'
/**
 * Phone hit areas for small controls set inside text (a player's name in a sentence, "+Player" in a line of moves):
 * each `.ff-hit-spread` under `root` reaches out toward 44x44 (its ::before, styles/fantasy.css) without changing a
 * pixel of the layout, as far as it can go before it would meet another control's target. Where two of them face
 * each other (names on consecutive lines), they split the space between them, so the one above reaches up and the
 * one below reaches down. Measured after layout and again whenever the box resizes, its contents change or something inside it scrolls; wide screens keep the control's
 * own size.
 */
export const useHitSpread = (root: React.RefObject<HTMLElement | null>) => {
  const phone = usePhone()
  // Marks the root (in a layout effect, so every instance is marked before any passive effect looks for a marked
  // ancestor): a list inside a grid that already spreads its targets leaves the work to the grid.
  useIsoLayoutEffect(() => {
    const box = root.current
    if (!phone || !box || box.parentElement?.closest('[data-hit-root]')) return
    box.setAttribute('data-hit-root', '')
    return () => box.removeAttribute('data-hit-root')
  }, [phone]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const box = root.current
    if (!phone || !box || box.parentElement?.closest('[data-hit-root]')) return
    let raf = 0
    const measure = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const targets = [...box.querySelectorAll<HTMLElement>('.ff-hit-spread')]
        const near = box.getBoundingClientRect()
        // Every pressable thing in the box near its targets, the targets included.
        const others = [...box.querySelectorAll<HTMLElement>(PRESSABLE)]
          .map((el) => ({ el, r: el.getBoundingClientRect(), spread: el.classList.contains('ff-hit-spread') }))
          .filter(({ r }) => r.width && r.bottom > near.top - 60 && r.top < near.bottom + 60)
        for (const el of targets) {
          const r = el.getBoundingClientRect()
          // First the room on each side (up to the whole shortfall), then the shortfall shared out: half each way
          // where both sides have room, the rest from the side that has it where one does not.
          const tall = Math.max(0, 44 - r.height)
          const wide = Math.max(0, 44 - r.width)
          let up = tall
          let down = tall
          let left = wide
          let right = wide
          for (const o of others) {
            if (o.el === el || el.contains(o.el) || o.el.contains(el)) continue
            const q = o.r
            const share = o.spread ? 0.5 : 1
            // Only what the reach would actually meet: a box overlapping the reached-out rectangle (another spreading
            // control counted at its own full reach, since it reaches toward this one as this one reaches toward it).
            const qy = o.spread ? Math.max(0, 44 - q.height) : 0
            const qx = o.spread ? Math.max(0, 44 - q.width) : 0
            if (q.right + qx <= r.left - left || q.left - qx >= r.right + right || q.bottom + qy <= r.top - up || q.top - qy >= r.bottom + down) continue
            const sameColumn = q.right > r.left && q.left < r.right
            const sameLine = q.bottom > r.top && q.top < r.bottom
            const above = q.top + q.bottom < r.top + r.bottom
            const before = q.left + q.right < r.left + r.right
            // In the same column, or diagonal: give way vertically (where the shortfall is). On the same line: sideways.
            if (sameColumn || !sameLine) {
              if (above) up = Math.min(up, Math.max(0, r.top - q.bottom) * share)
              else down = Math.min(down, Math.max(0, q.top - r.bottom) * share)
            } else if (before) left = Math.min(left, Math.max(0, r.left - q.right) * share)
            else right = Math.min(right, Math.max(0, q.left - r.right) * share)
          }
          const share = (need: number, a: number, b: number) => {
            const x = Math.min(a, Math.max(need / 2, need - b))
            return [x, Math.min(b, need - x)]
          }
          ;[up, down] = share(tall, up, down)
          ;[left, right] = share(wide, left, right)
          el.style.setProperty('--hit-t', `${Math.floor(up)}px`)
          el.style.setProperty('--hit-b', `${Math.floor(down)}px`)
          el.style.setProperty('--hit-l', `${Math.floor(left)}px`)
          el.style.setProperty('--hit-r', `${Math.floor(right)}px`)
        }
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    // Rows that re-render, and a widget body that scrolls without the box resizing, move the neighbours too.
    const mo = new MutationObserver(measure)
    mo.observe(box, { childList: true, subtree: true })
    box.addEventListener('scroll', measure, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mo.disconnect()
      box.removeEventListener('scroll', measure, { capture: true })
    }
  }, [phone]) // eslint-disable-line react-hooks/exhaustive-deps
}

// Server render has no layout; the effect only matters in the browser.
export const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * Content that changes with a picker: the new content fades in over a quick beat, so a switch never flashes. The box
 * takes its new height at once: a picker is flipped back and forth far too often for the page to ease around after
 * it, and easing a height lays the page out on every frame. From the keyboard (arrows along the picker) and under
 * reduced motion it swaps with no fade at all.
 */
export const Swap = ({ k, children, className }: { k: string; children: ReactNode; className?: string }) => {
  const inner = useRef<HTMLDivElement>(null)
  const prev = useRef(k)
  useIsoLayoutEffect(() => {
    if (prev.current === k) return
    prev.current = k
    if (reducedMotion() || byKeyboard()) return
    // Children stay mounted (their sort and paging survive); the fade is replayed on the same node.
    inner.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: motionMs('quick'), easing: motionToken('ease-out') })
  }, [k])
  return (
    <div className={className}>
      <div ref={inner}>{children}</div>
    </div>
  )
}

export type DropdownOption = { value: string; label: ReactNode; sub?: ReactNode; disabled?: boolean; /** A heading shown above the first option of each group. */ group?: string; /** Plain text for type-ahead when the label is not a string. */ text?: string; /** A shorter face for the closed button. */ face?: ReactNode }

/**
 * A listbox in the app's own skin: square, hairline, mono caret, a check on
 * the current choice. Keyboard as a native select: arrows move, Enter or Space
 * picks, Escape and Tab close, a letter jumps. Opens upward when there is no
 * room below.
 */
export const Dropdown = ({
  value,
  options,
  onChange,
  label,
  className,
  buttonClassName,
  renderButton,
  menuClassName,
  size = 'md',
}: {
  value: string
  options: DropdownOption[]
  onChange: (v: string) => void
  label: string
  className?: string
  buttonClassName?: string
  /** The trigger's step on the control-height scale (the default face; a custom face sets its own). */
  size?: ControlSize
  /** Custom face for the trigger; gets the current option and whether the list is open. */
  renderButton?: (current: DropdownOption | undefined, open: boolean) => ReactNode
  menuClassName?: string
}) => {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [active, setActive] = useState(0)
  // Whether the active row was last moved by the keyboard. Then it is always lit; a pointer-set one is lit only where hover exists.
  const [kbd, setKbd] = useState(false)
  // Opened from the keyboard, the menu appears at once; by pointer it grows out of the trigger.
  const [instant, setInstant] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])
  // The menu grows from its trigger: the trigger's centre, at the edge the menu hangs from. Set before the first paint,
  // so the entrance starts there (a menu wider than its button, or aligned to its right edge, still points back at it).
  useIsoLayoutEffect(() => {
    const menu = list.current
    const r = root.current?.getBoundingClientRect()
    if (!open || !menu || !r) return
    const m = menu.getBoundingClientRect()
    const x = Math.max(0, Math.min(m.width, r.left + r.width / 2 - m.left))
    menu.style.transformOrigin = `${Math.round(x)}px ${up ? '100%' : '0'}`
  }, [open, up])
  // Keep the highlighted option in view as the arrows move it.
  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const show = (byKey = false) => {
    setKbd(byKey)
    setInstant(byKey)
    const r = root.current?.getBoundingClientRect()
    if (r) setUp(window.innerHeight - r.bottom < 260 && r.top > window.innerHeight - r.bottom)
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const pick = (i: number) => {
    const o = options[i]
    if (!o || o.disabled) return
    setOpen(false)
    // A tap on an option would otherwise leave focus on a node that is about to unmount (and so on the page).
    trigger.current?.focus({ preventScroll: true })
    if (o.value !== value) {
      onChange(o.value)
      haptic.tick()
    }
  }
  const step = (d: number) => {
    let i = active
    for (let n = 0; n < options.length; n++) {
      i = (i + d + options.length) % options.length
      if (!options[i].disabled) break
    }
    setKbd(true)
    setActive(i)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        show(true)
      }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      step(e.key === 'ArrowDown' ? 1 : -1)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      setKbd(true)
      setActive(e.key === 'Home' ? 0 : options.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick(active)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
    } else if (e.key === 'Tab') setOpen(false)
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase()
      const text = (o: DropdownOption) => (o.text ?? (typeof o.label === 'string' ? o.label : o.value)).toLowerCase()
      const from = options.findIndex((o, i) => i > active && text(o).startsWith(k))
      const i = from >= 0 ? from : options.findIndex((o) => text(o).startsWith(k))
      if (i >= 0) {
        setKbd(true)
        setActive(i)
      }
    }
  }

  return (
    <div ref={root} className={cx('relative min-w-0', className)}>
      <button
        ref={trigger}
        type="button"
        // A select-only combobox (APG): focus stays here while the arrows move through the list.
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={label}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        className={cx(
          'w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ff-accent/40',
          // A caller's own type size (buttonClassName) wins over the default rather than racing it on order.
          renderButton ? null : cx('flex items-center border border-ff-line bg-ff-panel text-ff-text hover:border-ff-line2', CTL_H[size], !/(^|\s)text-\[\d/.test(buttonClassName ?? '') && 'text-[12.5px]'),
          buttonClassName,
        )}
      >
        {renderButton ? (
          renderButton(current, open)
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate pl-2.5 pr-2">{current?.face ?? current?.label ?? '—'}</span>
            <span aria-hidden className="flex h-full w-7 shrink-0 items-center justify-center border-l border-ff-line text-ff-muted">
              <ChevronIcon open={open} />
            </span>
          </>
        )}
      </button>
      {open && (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          data-instant={instant || undefined}
          className={cx(
            'ff-pop ff-scroll absolute left-0 z-50 max-h-[260px] min-w-full overflow-y-auto overscroll-contain border border-ff-line2 bg-ff-panel py-1 shadow-[0_10px_28px_rgba(0,0,0,0.22)]',
            up ? 'ff-pop-up bottom-full mb-1' : 'top-full mt-1',
            menuClassName,
          )}
        >
          {options.map((o, i) => {
            const selected = o.value === value
            const heading = o.group && o.group !== options[i - 1]?.group ? o.group : null
            return (
              <React.Fragment key={o.value}>
              {heading && (
                <div role="presentation" className="ff-label px-3 pb-1 pt-2 first:pt-1">
                  {heading}
                </div>
              )}
              <div
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={selected}
                aria-disabled={o.disabled || undefined}
                // Touch has no hover: a finger resting on a row would light it up, and the tick already marks the current page.
                onPointerEnter={() => {
                  setKbd(false)
                  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) setActive(i)
                }}
                onClick={() => pick(i)}
                className={cx(
                  'flex min-h-8 cursor-pointer items-center gap-2 py-1 pl-2 pr-3 text-[12.5px]',
                  i === active && (kbd ? 'bg-ff-raised' : '[@media(hover:hover)_and_(pointer:fine)]:bg-ff-raised'),
                  o.disabled ? 'cursor-default text-ff-muted' : selected ? 'text-ff-text' : 'text-ff-text2',
                )}
              >
                <span aria-hidden className={cx('w-3 shrink-0 font-mono text-[11px] text-ff-accent', !selected && 'invisible')}>
                  ✓
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className={cx('block whitespace-nowrap', selected && 'font-medium')}>{o.label}</span>
                  {o.sub && <span className="block whitespace-nowrap font-mono text-[10.5px] text-ff-muted">{o.sub}</span>}
                </span>
                <HapticSwitch disabled={o.disabled} when={!selected} />
              </div>
              </React.Fragment>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The app's dropdown, fed with <option> children like a native select. */
export const Select = ({
  value,
  onChange,
  children,
  className,
  label,
  size,
}: {
  value: string | number
  onChange: (v: string) => void
  children: ReactNode
  className?: string
  label: string
  size?: ControlSize
}) => {
  const options: DropdownOption[] = Children.toArray(children)
    .filter(isValidElement)
    .map((el) => {
      const p = el.props as { value?: string | number; children?: ReactNode; disabled?: boolean }
      return { value: String(p.value ?? ''), label: p.children, disabled: p.disabled }
    })
  return <Dropdown value={String(value)} options={options} onChange={onChange} label={label} size={size} className={cx('inline-block', className)} />
}

export const Button = ({
  children,
  onClick,
  variant = 'outline',
  size = 'md',
  className,
  title,
  type = 'button',
  disabled,
  haptic: feel,
  hapticSwitch,
  ...rest
}: {
  children: ReactNode
  onClick?: () => void
  /** aqua: the one action a view exists for (build a trade); primary: a confirming action; soft: an accent action
   *  repeated down a list (Open in builder), tinted so the aqua one stays the loudest on the page. */
  variant?: 'outline' | 'ghost' | 'primary' | 'aqua' | 'soft'
  /** Its step on the control-height scale: a Button lines up with a Segmented, Dropdown or field of the same size. */
  size?: ControlSize
  className?: string
  title?: string
  type?: 'button' | 'submit'
  disabled?: boolean
  /** A haptic the press plays on a touch screen (lib/haptics), for a button whose press commits something (an undo, a
   *  bulk pick). Off by default: most buttons open or move, and the screen's change says enough. */
  haptic?: PressHaptic
  /** The press plays a haptic of its own (its onClick calls lib/haptics): carry the switch an iPhone needs for it. */
  hapticSwitch?: boolean
} & React.AriaAttributes & { [K in `data-${string}`]?: string | number | boolean | undefined }) => (
  <button
    {...rest}
    {...(variant === 'aqua' ? aquaSound : {})}
    type={type}
    title={title}
    disabled={disabled}
    onClick={
      feel && onClick
        ? () => {
            onClick()
            haptic.play(feel)
          }
        : onClick
    }
    className={cx(
      'transition-colors inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ff-accent/40',
      // The shared height scale: dense on a wide screen, the touch target on a phone. Aqua's capsule sets its own height
      // in CSS, so it takes the step with weight.
      variant === 'aqua' ? { sm: '!h-ctl-sm', md: '!h-ctl-md', lg: '!h-ctl-lg' }[size] : CTL_H[size],
      // A caller that sets its own type size (a form's one big button) owns it; two arbitrary sizes would race on order.
      !/(^|\s)text-\[\d/.test(className ?? '') && (size === 'sm' ? 'text-[11.5px]' : size === 'md' ? 'text-[12.5px]' : 'text-[13px]'),
      size === 'sm' ? 'px-2' : size === 'md' ? 'px-3' : 'px-3.5',
      variant === 'primary' && 'bg-ff-text text-ff-panel hover:bg-ff-text/85',
      variant === 'aqua' && 'ff-aqua',
      // The label is the accent taken a fifth of the way to the text colour: at least 5:1 on its tint, hover included,
      // in every theme (an editor theme's bright accent alone sits near the 4.5:1 floor there).
      variant === 'soft' && 'border border-ff-accent/40 bg-ff-accent/[0.09] font-medium text-[color-mix(in_srgb,rgb(var(--ff-accent))_80%,rgb(var(--ff-text)))] hover:border-ff-accent/60 hover:bg-ff-accent/[0.15]',
      variant === 'outline' && 'border border-ff-line bg-ff-panel text-ff-text hover:border-ff-line2 hover:bg-ff-raised',
      variant === 'ghost' && 'text-ff-muted hover:bg-ff-raised hover:text-ff-text',
      className,
    )}
  >
    {children}
    <HapticSwitch disabled={disabled} when={(!!feel || !!hapticSwitch) && !!onClick} />
  </button>
)

/**
 * Fills the last row of a hairline grid (cells on a `gap-px` line-coloured background, two columns
 * from `sm`, three from `wide`), so the rules never end in a block of line colour.
 */
export const GridFill = ({ n, wide }: { n: number; wide: 'xl' | '2xl' }) => (
  <>
    {n % 2 === 1 && <div aria-hidden className={cx('hidden bg-ff-panel sm:block', wide === 'xl' ? 'xl:hidden' : '2xl:hidden')} />}
    {n % 3 !== 0 && (
      <div aria-hidden className={cx('hidden bg-ff-panel', wide === 'xl' ? 'xl:block' : '2xl:block', n % 3 === 1 && (wide === 'xl' ? 'xl:col-span-2' : '2xl:col-span-2'))} />
    )}
  </>
)

/**
 * A floating action button for phones, clear of the screen's foot: the one action a page exists for, kept in
 * reach without taking a row of the page. `hidden` fades it out (when its target is already on screen).
 */
export const Fab = ({ children, onClick, hidden, label }: { children: ReactNode; onClick: () => void; hidden?: boolean; label?: string }) => (
  <div
    className={cx(
      'ff-frozen-out pointer-events-none fixed right-[max(12px,env(safe-area-inset-right))] z-30 md:hidden',
      'bottom-[calc(env(safe-area-inset-bottom)+14px)]',
      // In over a panel's 200ms, out over a quick 120ms: the state being entered sets the duration. Reduced motion
      // keeps the fade and drops the 8px travel.
      'transition-[opacity,transform] ease-ff-out',
      hidden ? 'opacity-0 duration-ff-quick motion-safe:translate-y-2' : 'opacity-100 duration-ff-panel',
    )}
  >
    <button type="button" onClick={onClick} aria-label={label} tabIndex={hidden ? -1 : undefined} aria-hidden={hidden || undefined} {...aquaSound} className={cx('ff-aqua ff-aqua-fab', !hidden && 'pointer-events-auto')}>
      {children}
    </button>
  </div>
)

/** Banked: a side's points from games already over, with more of its games still to come and none under way. */
export type PtsKind = 'proj' | 'live' | 'final' | 'banked'

const PTS_TITLE: Record<PtsKind, string> = { proj: 'Projected', live: 'Live: game under way', final: 'Final', banked: 'Scored so far, more games to play' }

/**
 * A fantasy score, marked by what it is, the same way everywhere: a final score in solid ink; a live one with a
 * small square that pulses; a projection lighter, with a dotted underline (an estimate, not a result). Screen
 * readers hear the kind as a word.
 */
export const Pts = ({
  value,
  kind,
  digits = 1,
  quiet,
  className,
}: {
  value: number | null | undefined
  kind: PtsKind
  digits?: number
  /** A ScoreState beside it already says final or live: leave the word to it, so it is heard once. */
  quiet?: boolean
  className?: string
}) => (
  <span className={cx('num whitespace-nowrap', kind === 'proj' ? 'ff-proj' : 'text-ff-text', className)} title={PTS_TITLE[kind]}>
    {kind === 'live' && <span aria-hidden className="ff-live-dot" />}
    {fmt(value, digits)}
    {!(quiet && (kind === 'live' || kind === 'final')) && (
      <span className="sr-only">{kind === 'proj' ? ' projected' : kind === 'live' || kind === 'banked' ? ' so far' : ' final'}</span>
    )}
  </span>
)

/** One player's game this week as it stands: the score to show, its kind, and his projection as the yardstick. */
export type WeekState = {
  kind: 'proj' | 'live' | 'final'
  value: number
  proj: number
  /** A game under way: the quarter and clock, when ESPN answers. */
  clock?: string | null
  /** A game under way: what he has plus his projection for the time left. */
  heading?: number | null
}

/** A game's state as a small square tag: FINAL, or LIVE (the clock when known). Nothing before kickoff. */
export const ScoreState = ({ kind, clock, className }: { kind: PtsKind; clock?: string | null; className?: string }) =>
  kind !== 'live' && kind !== 'final' ? null : (
    <span
      className={cx(
        'inline-flex shrink-0 items-center whitespace-nowrap px-[3px] font-mono text-[9px] font-semibold uppercase leading-[13px] tracking-[0.04em]',
        kind === 'live' ? 'bg-ff-pos/12 text-ff-pos' : 'bg-ff-text/[0.07] text-ff-text2',
        className,
      )}
    >
      {/* A clock alone does not say live to a screen reader. */}
      {kind === 'live' && clock && <span className="sr-only">live, </span>}
      {kind === 'live' ? clock || 'live' : 'final'}
    </span>
  )

/** How far a final score landed from its projection: green over, red under, muted when level. One tone everywhere. */
export const ScoreDelta = ({ d, title, className }: { d: number; title?: string; className?: string }) => (
  <span className={cx('num', Math.abs(d) < 0.05 ? 'text-ff-muted' : d > 0 ? 'text-ff-pos' : 'text-ff-neg', className)} title={title}>
    {fmtSigned(d)}
  </span>
)

/** The box-score line under a player's name once his game is on: one size and tone wherever it appears. */
export const BOX_LINE = 'font-mono text-[10.5px] leading-[1.35] text-ff-text2'

/**
 * A player's score this week, read the same way in every table and scorecard. Before kickoff it is his projection,
 * with `pre` under it (his range, say). Once his game starts it is what he has scored, in solid ink, over a line that
 * says where it stands: LIVE with the clock and where he is heading, or FINAL with how far he beat or missed his
 * projection. The projection stays beside it, muted, as the yardstick; `short` drops it where room is tight, and
 * `state={false}` drops the LIVE/FINAL mark in a list that shares one game and says its state once above it.
 */
export const WeekScore = ({ s, pre, align = 'right', short, state = true, className }: { s: WeekState; pre?: ReactNode; align?: 'left' | 'right'; short?: boolean; state?: boolean; className?: string }) => {
  const d = s.value - s.proj
  return (
    <span className={cx('inline-flex flex-col leading-tight', align === 'right' ? 'items-end' : 'items-start', className)}>
      <Pts value={s.value} kind={s.kind} quiet className={s.kind === 'proj' ? undefined : 'font-medium'} />
      {s.kind === 'proj' ? (
        pre != null ? <span className="mt-0.5 font-mono text-[10px] text-ff-muted">{pre}</span> : null
      ) : !state && s.kind === 'live' && s.heading == null && short ? (
        // Nothing to say on this line, but it keeps its height, so the row matches its neighbours.
        <span className="mt-0.5 font-mono text-[10px]">{'\u00a0'}</span>
      ) : (
        <span className="mt-0.5 inline-flex items-center gap-1 whitespace-nowrap font-mono text-[10px] text-ff-muted">
          {state && <ScoreState kind={s.kind} clock={s.clock} />}
          {s.kind === 'final' ? (
            <ScoreDelta d={d} title={`Against a projection of ${fmt(s.proj)}`} />
          ) : s.heading != null ? (
            <span className="ff-proj num text-ff-text2" title="On pace for: what he has plus his projection for the time left">
              →{fmt(s.heading)}
            </span>
          ) : null}
          {!short && (
            <span className="ff-proj ff-ws-of num" title={`Projected ${fmt(s.proj)} before kickoff`}>
              {s.kind === 'final' ? 'proj' : 'of'} {fmt(s.proj)}
            </span>
          )}
        </span>
      )}
    </span>
  )
}

/** The key to Pts, for a page that mixes the three. */
export const PtsKey = ({ className }: { className?: string }) => (
  <span className={cx('inline-flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-ff-muted', className)}>
    <span className="inline-flex items-center gap-1 text-ff-text">
      12.4 <ScoreState kind="final" />
    </span>
    <span className="inline-flex items-center gap-1 text-ff-text">
      <span>
        <span aria-hidden className="ff-live-dot is-key" />
        8.0
      </span>
      <ScoreState kind="live" />
    </span>
    <span className="ff-proj">14.1 projected</span>
  </span>
)

// ---------- Figures ----------

/** A signed change as a small tinted chip: green up, red down, grey at zero. */
export const DeltaChip = ({ value, digits = 1, suffix, title }: { value: number; digits?: number; suffix?: ReactNode; title?: string }) => {
  const zero = Math.abs(value) < 0.5 * 10 ** -digits
  const tone: Tone = zero ? 'neutral' : value > 0 ? 'pos' : 'neg'
  return (
    <span title={title} className={cx('num inline-flex items-center border px-1 py-px text-[11px] leading-none', TONE_CHIP[tone])}>
      {fmtSigned(value, digits)}
      {suffix}
    </span>
  )
}

/** 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st. */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** A place in the league as a stat tile's badge: "4th of 12", green in the top third, red in the bottom third. */
export const rankFlag = (rank: number, of: number): StatFlag => ({
  text: `${ordinal(rank)} of ${of}`,
  tone: rank <= Math.ceil(of / 3) ? 'pos' : rank > of - Math.ceil(of / 3) ? 'neg' : 'muted',
})

/** A tile value that stands for no value: null, or a dash or ellipsis alone (also "#–"). */
export const isStatPlaceholder = (v: ReactNode) => v == null || v === false || (typeof v === 'string' && /^#?[\s–—\-…]*$/.test(v))

/** A change against a named reference, the two always together: "+3.2 vs avg". The reference's own value goes in `title`. */
export type StatVs = { d: number; ref: ReactNode; digits?: number; suffix?: string; /** The reference's own value, for whoever wants it. */ title?: string }
/** A state worth a glance, as a small tinted badge: "6th of 12", "1 swap". An icon may lead it (luck's clover). */
export type StatFlag = { text: ReactNode; tone: Tone | 'muted'; title?: string; icon?: ReactNode }

/** The signed number takes the direction's colour, its reference stays muted beside it. */
export const Vs = ({ d, digits = 1, suffix, children, title }: { d: number; digits?: number; suffix?: string; children: ReactNode; title?: string }) => {
  const zero = Math.abs(d) < 0.5 * 10 ** -digits
  return (
    // The number holds to the first word of its reference (a no-break space); the rest may wrap in a narrow tile.
    <span title={title} className={cx(title && 'cursor-help')}>
      <span className={cx('num whitespace-nowrap', zero ? 'text-ff-text2' : d > 0 ? 'text-ff-pos' : 'text-ff-neg')}>
        {zero ? (0).toFixed(digits) : fmtSigned(d, digits)}
        {suffix}
      </span>
      {'\u00a0'}
      <span className="text-ff-muted">{children}</span>
    </span>
  )
}

/** A stat tile's badge: a hairline chip in the tone's colour. A muted flag carries no signal, so it is plain words. */
export const StatBadge = ({ flag }: { flag: StatFlag }) =>
  flag.tone === 'muted' ? (
    <span title={flag.title} className={cx('inline-flex min-w-0 items-center gap-1 text-ff-muted', flag.title && 'cursor-help')}>
      {flag.icon}
      <span className="truncate">{flag.text}</span>
    </span>
  ) : (
    <span title={flag.title} className={cx('num inline-flex h-[18px] max-w-full items-center gap-1 whitespace-nowrap border px-1 text-[11px] leading-none', TONE_CHIP[flag.tone], flag.title && 'cursor-help')}>
      {flag.icon}
      <span className="truncate">{flag.text}</span>
    </span>
  )

/**
 * Luck as a tile's note. Lucky (a record ahead of what the scoring earned) is a clover badge; unlucky has no clover and
 * no badge, only the words. `withNumber` puts the wins in the note, for a tile whose value is something else.
 */
export const luckNote = (luck: number, withNumber = false): { flag?: StatFlag; vs?: StatVs; sub?: ReactNode } =>
  luck >= 0.5
    ? {
        flag: {
          tone: 'pos',
          icon: <CloverIcon size={12} />,
          text: withNumber ? (
            <>
              {fmtSigned(luck, 1)} W<span className="sr-only"> lucky</span>
            </>
          ) : (
            'lucky'
          ),
        },
      }
    : luck <= -0.5
      ? withNumber
        ? { vs: { d: luck, suffix: ' W', ref: 'unlucky' } }
        : { sub: 'unlucky' }
      : {}

/**
 * A headline figure as a tile: the thing measured, its value with the unit, and at most one note under it. No
 * captions that explain: what a tile means goes in `hint`, a tooltip on the tile (and read out with its label).
 *   LABEL          the thing measured, a mono caption
 *   106.5 pts/wk   the value with its unit beside it on one baseline
 *   [6th of 12]    one note: a comparison (vs), or a badge (flag), or a short plain fact (sub), whichever is given
 *                  first. One line, never wrapped, so the tiles in a row keep one height.
 * A share can carry a meter: a short bar on the note's line, after the note, so it costs no height of its own.
 */
export const Stat = ({
  label,
  value,
  unit,
  vs,
  flag,
  sub,
  hint,
  meter,
  tone,
  inset,
  className,
}: {
  label: ReactNode
  value: ReactNode
  /** Small and muted after the value, on its baseline: "pts/wk", "%", "W". */
  unit?: ReactNode
  /** A comparison: "+2.2 vs avg". */
  vs?: StatVs
  /** A badge, for a real signal only: a rank, a count of swaps to make. */
  flag?: StatFlag
  /** A short plain fact, when there is no comparison or badge: a player's name, "no swaps". */
  sub?: ReactNode
  /** What the tile means, as a tooltip: explanations live here, not on the tile. */
  hint?: string
  /** 0–1: a short bar on the note's line, for odds and shares. */
  meter?: number
  tone?: Tone
  /** In a sheet's hairline grid: borderless, on the sheet's 16px inset. */
  inset?: 'sheet'
  className?: string
}) => {
  // A missing value ("–", "…", nothing) has no unit and nothing to compare: "– pts/wk" or "+0.0 vs avg" would read as data.
  const blank = isStatPlaceholder(value)
  const shownUnit = blank ? undefined : unit
  const shownVs = blank ? undefined : vs
  const note = shownVs ? (
    <Vs d={shownVs.d} digits={shownVs.digits} suffix={shownVs.suffix} title={shownVs.title}>
      {shownVs.ref}
    </Vs>
  ) : flag ? (
    <StatBadge flag={flag} />
  ) : sub != null && sub !== '' && sub !== false ? (
    <span className="min-w-0 truncate text-ff-muted" title={typeof sub === 'string' ? sub : undefined}>
      {sub}
    </span>
  ) : null
  return (
    <div title={hint} className={cx('flex min-w-0 flex-col bg-ff-panel py-2 sm:py-2.5', inset === 'sheet' ? 'px-4' : 'border border-ff-line px-2.5 sm:px-3', hint && 'cursor-help', className)}>
      <div className="ff-label">
        {label}
        {hint && <span className="sr-only">: {hint}</span>}
      </div>
      <div className="mt-1.5 flex min-w-0 items-baseline gap-1">
        <span className={cx('num min-w-0 text-[18px] font-medium leading-none tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-[21px]', tone && tone !== 'neutral' ? TONE_TEXT[tone] : 'text-ff-text')}>{value}</span>
        {shownUnit != null && <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] leading-none text-ff-muted">{shownUnit}</span>}
      </div>
      {(note || meter != null) && (
        <div className="mt-1.5 flex h-[18px] min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[11px] leading-[15px] [&>span:first-child]:min-w-0 [&>span:first-child]:truncate">
          {note}
          {meter != null && (
            <span aria-hidden className={cx('block h-[3px] min-w-[32px] flex-1 bg-ff-line', note ? 'max-w-[72px]' : 'max-w-[120px]')}>
              <span className="block h-full bg-ff-accent" style={{ width: `${Math.max(0, Math.min(1, meter)) * 100}%` }} />
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * KPI row: two across on phones so labels wrap rather than cut off, and a
 * column count that divides the tiles at every width, so the hairline grid
 * never shows an empty cell. An odd tile out on phones spans the row. Every row
 * takes the tallest row's height, so the tiles share one height and their feet line up.
 */
export const StatGrid = ({ children, className }: { children: ReactNode; className?: string }) => {
  const n = Children.toArray(children).filter(Boolean).length
  const cols = n === 2 ? null : n % 3 === 0 ? (n >= 6 ? 'sm:grid-cols-3 xl:grid-cols-6' : 'sm:grid-cols-3') : n === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : n === 5 ? 'sm:grid-cols-3 xl:grid-cols-5' : 'sm:grid-cols-3'
  // No empty cells: a short last row's final tile stretches to the edge.
  const fill = n === 5 ? 'sm:max-xl:[&>*:last-child]:col-span-2' : n % 3 === 2 && n !== 2 ? 'sm:[&>*:last-child]:col-span-2' : n % 3 === 1 && n !== 4 ? 'sm:[&>*:last-child]:col-span-3' : null
  return <div data-stat-grid="" className={cx('grid auto-rows-fr grid-cols-2 gap-px border border-ff-line bg-ff-line [&>*]:border-0', n % 2 === 1 && 'max-sm:[&>*:last-child]:col-span-2', cols, fill, className)}>{children}</div>
}

type Tone = 'neutral' | 'pos' | 'neg' | 'warn' | 'accent'
/** Text colour per tone, for figures; a chip adds a hairline and a wash of the same colour. */
const TONE_TEXT: Record<Tone | 'muted', string> = {
  neutral: 'text-ff-text',
  pos: 'text-ff-pos',
  neg: 'text-ff-neg',
  warn: 'text-ff-warn',
  accent: 'text-ff-accent',
  muted: 'text-ff-muted',
}
const TONE_CHIP: Record<Tone, string> = {
  neutral: 'border-ff-line bg-ff-sunken text-ff-text2',
  pos: 'border-ff-pos/25 bg-ff-pos/[0.08] text-ff-pos',
  neg: 'border-ff-neg/25 bg-ff-neg/[0.08] text-ff-neg',
  warn: 'border-ff-warn/30 bg-ff-warn/10 text-ff-warn',
  accent: 'border-ff-accent/25 bg-ff-accent/[0.08] text-ff-accent',
}

const TONE: Record<Tone, string> = {
  neutral: 'bg-ff-sunken text-ff-text2',
  pos: 'bg-ff-pos/10 text-ff-pos',
  neg: 'bg-ff-neg/10 text-ff-neg',
  warn: 'bg-ff-warn/15 text-ff-warn',
  accent: 'bg-ff-accent/10 text-ff-accent',
}

/**
 * A number that matters, sized by how much. Three steps, used sparingly:
 *   hero  the one figure a card or view is about (one per view, ideally)
 *   lg    the figures that decide something
 *   md    supporting figures
 * Everything else is plain body text, not a Figure. The unit sits small and
 * muted beside the value so the eye lands on the number.
 */
export const Figure = ({
  label,
  value,
  unit,
  sub,
  size = 'md',
  tone,
  title,
  className,
}: {
  label?: ReactNode
  value: ReactNode
  unit?: ReactNode
  sub?: ReactNode
  size?: 'hero' | 'lg' | 'md'
  tone?: 'pos' | 'neg' | 'warn' | 'accent' | 'muted'
  title?: string
  className?: string
}) => (
  <div className={cx('min-w-0', title && 'cursor-help', className)} title={title}>
    {label && <div className="ff-label truncate">{label}</div>}
    <div className={cx('flex items-baseline gap-1', label && (size === 'hero' ? 'mt-1' : 'mt-0.5'))}>
      <span
        className={cx(
          'num leading-none',
          size === 'hero' ? 'text-[26px] font-medium tracking-[-0.03em]' : size === 'lg' ? 'text-[18px] font-medium tracking-[-0.02em]' : 'text-[14px]',
          tone ? TONE_TEXT[tone] : 'text-ff-text',
        )}
      >
        {value}
      </span>
      {unit && <span className="font-mono text-[10px] text-ff-muted">{unit}</span>}
    </div>
    {sub && <div className="mt-1 truncate text-[11px] leading-snug text-ff-muted">{sub}</div>}
  </div>
)

/** Text colour and meter fill for a chance's band (lib/behavior oddsLabel): the word and its bar always share the band's colour. */
export const ODDS_TEXT: Record<OddsTone, string> = { pos: 'text-ff-pos', mid: 'text-ff-mid', warn: 'text-ff-warn', neg: 'text-ff-neg' }
export const ODDS_BAR: Record<OddsTone, string> = { pos: 'bg-ff-pos', mid: 'bg-ff-mid', warn: 'bg-ff-warn', neg: 'bg-ff-neg' }

/**
 * A chance that a manager says yes, as its band's word in the band's colour (lib/behavior oddsLabel): "Long shot",
 * "Likely". The word carries it, so it reads without colour; the index behind it is in the tooltip, for whoever wants it.
 */
export const OddsWord = ({ index, label, title, className }: { index: number; label?: ReactNode; /** null when a parent carries the tooltip. */ title?: string | null; className?: string }) => {
  const o = oddsLabel(index)
  return (
    <span className={cx(ODDS_TEXT[o.tone], o.strong ? 'font-semibold' : 'font-medium', className)} title={title === null ? undefined : (title ?? oddsTitle(index))}>
      {label ?? o.label}
    </span>
  )
}

/** The band's colour as a short bar, filled to the index: a glance at where in the band it sits. Decorative; the word says it. */
export const OddsMeter = ({ index, className }: { index: number; className?: string }) => (
  <span aria-hidden className={cx('block h-1 bg-ff-text/10', className)}>
    <span className={cx('block h-full', ODDS_BAR[oddsLabel(index).tone])} style={{ width: `${Math.max(4, Math.min(100, index))}%` }} />
  </span>
)

/** A short tagged fact: a reason for or against, a status, a small count. Tone carries the meaning; text stays readable. */
export const Chip = ({ children, tone = 'neutral', title, className }: { children: ReactNode; tone?: Tone; title?: string; className?: string }) => (
  <span
    title={title}
    className={cx('inline-flex max-w-full items-center gap-1 whitespace-nowrap border px-1.5 py-[1px] font-sans text-[11.5px] leading-[18px]', TONE_CHIP[tone], title && 'cursor-help', className)}
  >
    <span className="truncate">{children}</span>
  </span>
)

export const Badge = ({ children, tone = 'neutral', title, className }: { children: ReactNode; tone?: Tone; title?: string; className?: string }) => (
  <span title={title} className={cx('inline-flex items-center whitespace-nowrap px-1.5 font-mono text-[10.5px] leading-[18px]', TONE[tone], title && 'cursor-help', className)}>
    {children}
  </span>
)

/** Position identity. The tint carries the hue; the text stays in ink. */
const POS_TINT: Record<string, string> = {
  QB: 'bg-ff-s5/20 ring-ff-s5/40',
  RB: 'bg-ff-s3/20 ring-ff-s3/40',
  WR: 'bg-ff-s1/20 ring-ff-s1/40',
  TE: 'bg-ff-s2/20 ring-ff-s2/40',
  DEF: 'bg-ff-s4/20 ring-ff-s4/40',
}
/** A number or formula set in prose: mono, on a faint chip, so it reads as data rather than words. */
export const N = ({ children, tone }: { children: ReactNode; tone?: 'pos' | 'neg' | 'accent' }) => (
  <span className={cx('num whitespace-nowrap bg-ff-sunken px-1 py-px text-[0.92em]', tone === 'pos' ? 'text-ff-pos' : tone === 'neg' ? 'text-ff-neg' : tone === 'accent' ? 'text-ff-accent' : 'text-ff-text')}>{children}</span>
)

/** Injury statuses that mean he does not play (lib/labels' table): IR, Out, PUP, suspended, not active. */
export const isOut = injuryOut

/** Who holds a player, in the words every list uses (lib/labels availabilityText). */
export const ownerLabel = (a: Availability, teamById: Record<number, { name: string } | undefined>) => availabilityText(a, (r) => teamById[r]?.name)

export const PosTag = ({ pos, className }: { pos: string; className?: string }) => (
  <span
    className={cx(
      'inline-flex h-[18px] w-[30px] shrink-0 items-center justify-center rounded-[1px] font-mono text-[10px] font-semibold text-ff-text ring-1 ring-inset',
      POS_TINT[pos] ?? 'bg-ff-sunken ring-ff-line',
      className,
    )}
  >
    {pos}
  </span>
)

// ---------- Images ----------

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')

/**
 * A square picture that never shows the browser's broken-image mark: on a failed load, `fallback` (initials) on the
 * sunken square, or nothing at all when `bare` (a logo on the page itself). `fill` takes its parent's box instead of `size`.
 */
export const Img = ({ src, alt, size = 24, fill, bare, edge = true, className, fallback }: { src: string | null; alt: string; size?: number; fill?: boolean; bare?: boolean; /** A photo's own edge (off for transparent artwork, a team logo). */ edge?: boolean; className?: string; fallback?: string }) => {
  // Remember which src failed, so a slot reused for another image tries again.
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = failedSrc === src
  // A photo takes a neutral edge inside its own box (styles/fantasy.css, .ff-img-edge), never the theme's tinted
  // hairline, which fringes a picture in the theme's hue; initials and logos keep the slot's hairline frame.
  const photo = !bare && edge && !!src && !failed
  return (
    <span
      className={cx('relative inline-flex shrink-0 items-center justify-center overflow-hidden', !bare && 'bg-ff-sunken text-ff-muted', !bare && !photo && 'ring-1 ring-ff-line', fill && 'h-full w-full [container-type:size]', className)}
      style={fill ? undefined : { width: size, height: size }}
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailedSrc(src)} className={cx('h-full w-full', bare ? 'object-contain' : 'object-cover object-top', photo && 'ff-img-edge')} />
      ) : fallback ? (
        <span className="font-mono font-medium" style={{ fontSize: fill ? 'max(9px, 36cqi)' : Math.max(9, size * 0.36) }}>
          {fallback}
        </span>
      ) : null}
    </span>
  )
}

export const Avatar = ({ src, name, size = 24, fill }: { src: string | null; name: string; size?: number; fill?: boolean }) => (
  <Img src={src} alt="" size={size} fill={fill} className="rounded-[2px]" fallback={initials(name).slice(0, 1)} />
)

export const playerImage = (id: string, player?: TrimmedPlayer) =>
  player?.pos === 'DEF' ? `https://sleepercdn.com/images/team_logos/nfl/${id.toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`

/** Headshot, or the team logo for a defense. */
export const PlayerAvatar = ({ id, player, size = 28, fill, className }: { id: string; player?: TrimmedPlayer; size?: number; fill?: boolean; className?: string }) => (
  <Img src={playerImage(id, player)} alt="" size={size} fill={fill} edge={player?.pos !== 'DEF'} className={cx('rounded-[2px]', player?.pos === 'DEF' && 'bg-transparent', className)} fallback={initials(player?.name ?? id)} />
)

// ---------- Small charts ----------

/** Horizontal meter. The track is a lighter step of the fill's own hue. */
export const Meter = ({
  value,
  max,
  width = 64,
  tone = 'accent',
  thin,
  className,
}: {
  value: number
  max: number
  width?: number
  tone?: 'accent' | 'neg' | 'pos'
  /** 4px instead of 6px, for a bar inside a table cell. */
  thin?: boolean
  className?: string
}) => (
  <span
    aria-hidden
    className={cx('inline-block shrink-0 overflow-hidden align-middle', thin ? 'h-1' : 'h-1.5', tone === 'accent' ? 'bg-ff-accent/15' : tone === 'neg' ? 'bg-ff-neg/15' : 'bg-ff-pos/15', className)}
    style={{ width }}
  >
    {/* Scaled, not resized, so a change animates without reflowing the row. */}
    <span
      className={cx('block h-full origin-left motion-safe:transition-transform motion-safe:duration-ff-reveal motion-safe:ease-ff-out', tone === 'accent' ? 'bg-ff-accent' : tone === 'neg' ? 'bg-ff-neg' : 'bg-ff-pos')}
      style={{ transform: `scaleX(${Math.max(0, Math.min(1, max ? value / max : 0))})` }}
    />
  </span>
)

/** Two sides' chances as one bar: the first side's share in the first series colour, the rest in the second. */
export const WinBar = ({ p, height = 'h-1.5', className }: { p: number; height?: string; className?: string }) => (
  <span className={cx('flex flex-1 gap-px', height, className)} role="img" aria-label={`Win odds ${pct(p)} to ${pct(1 - p)}`}>
    <span className="h-full bg-ff-s1" style={{ flexBasis: `${p * 100}%` }} />
    <span className="h-full flex-1 bg-ff-s2" />
  </span>
)

/** The shade of a probability cell, as in the seed tables: faint at a few percent, near-solid accent at a certainty. */
export const probShade = (p: number) => (p > 0.004 ? `rgb(var(--ff-accent) / ${Math.min(0.95, 0.1 + p * 1.6).toFixed(2)})` : undefined)

/**
 * A full-size button behind a row or card's content, so the whole row is one click target while names on it stay
 * their own buttons (they sit above it). Content meant to be clickable needs `relative`.
 */
export const RowCover = ({ label, onClick, pressed }: { label: string; onClick: () => void; pressed?: boolean }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={pressed}
    onClick={onClick}
    className="absolute inset-0 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
  />
)

/** A bar that grows either way from a centre tick: for values with a natural middle, like 50%. */
export const CenterMeter = ({ value, width = 64 }: { value: number; width?: number }) => {
  const v = Math.max(-1, Math.min(1, value))
  return (
    <span className="relative inline-block h-1.5 shrink-0 bg-ff-accent/15 align-middle" style={{ width }}>
      <span className={cx('absolute top-0 h-1.5', v >= 0 ? 'left-1/2 bg-ff-accent' : 'right-1/2 bg-ff-neg/80')} style={{ width: `${Math.abs(v) * 50}%` }} />
      <span className="absolute -top-0.5 left-1/2 h-2.5 w-px -translate-x-1/2 bg-ff-muted/70" />
    </span>
  )
}

/**
 * Weekly sparkline with a hover readout, an optional baseline, and an optional
 * faded projection line underneath (same weeks, null where there was none), so
 * a week read against what was expected is one glance.
 */
export const Sparkline = ({
  points,
  projected,
  baseline,
  width = 96,
  height = 24,
  labels,
}: {
  points: number[]
  projected?: (number | null | undefined)[]
  baseline?: number
  width?: number
  height?: number
  labels?: string[]
}) => {
  const [hover, setHover] = useState<number | null>(null)
  if (!points.length) return <span className="text-ff-muted">–</span>
  const proj = projected?.some((v) => v != null) ? projected : undefined
  const all = [...points, ...(baseline !== undefined ? [baseline] : []), ...(proj ?? []).filter((v): v is number => v != null)]
  const min = Math.min(...all, 0)
  const max = Math.max(...all, 1)
  const x = (i: number) => (points.length === 1 ? width / 2 : (i / (points.length - 1)) * (width - 6) + 3)
  const y = (v: number) => height - 3 - ((v - min) / (max - min || 1)) * (height - 6)
  const d = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const pd = proj ? linePath(proj, x, y) : ''
  const ph = hover !== null ? proj?.[hover] : null
  return (
    <span className="relative inline-block align-middle" onMouseLeave={() => setHover(null)}>
      <svg
        width={width}
        height={height}
        className="block text-ff-accent"
        role="img"
        aria-label={`Weekly points: ${points.map((p, i) => p.toFixed(1) + (proj?.[i] != null ? ` (proj ${proj[i]!.toFixed(1)})` : '')).join(', ')}`}
      >
        {baseline !== undefined && <line x1={0} x2={width} y1={y(baseline)} y2={y(baseline)} className="stroke-ff-line2" strokeWidth={1} />}
        {pd && <path d={pd} fill="none" className="stroke-ff-muted" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />}
        <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(points.length - 1)} cy={y(points[points.length - 1])} r={2.5} fill="currentColor" />
        {points.map((_, i) => (
          <rect key={i} x={x(i) - width / points.length / 2} y={0} width={width / points.length} height={height} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
        {hover !== null && ph != null && <circle cx={x(hover)} cy={y(ph)} r={2.5} className="fill-ff-muted" />}
        {hover !== null && <circle cx={x(hover)} cy={y(points[hover])} r={4} fill="currentColor" className="stroke-ff-panel" strokeWidth={2} />}
      </svg>
      {hover !== null && (
        <span className="pointer-events-none absolute -top-6 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-sm bg-ff-text px-1.5 py-0.5 font-mono text-[10.5px] text-ff-panel">
          {labels?.[hover] ?? `Wk ${hover + 1}`} · {points[hover].toFixed(1)}
          {ph != null && <span className="opacity-70"> / proj {ph.toFixed(1)}</span>}
        </span>
      )}
    </span>
  )
}

/** SVG path through the non-null points, breaking the line at each gap. */
export const linePath = (vals: (number | null | undefined)[], x: (i: number) => number, y: (v: number) => number) => {
  let d = ''
  let pen = false
  vals.forEach((v, i) => {
    if (v == null) return void (pen = false)
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    pen = true
  })
  return d
}

/**
 * Per-week change as diverging columns from a zero line: up in the gain color,
 * down in the loss color, a 2px gap between weeks, and a readout on hover.
 */
export const WeekBars = ({
  weeks,
  height = 34,
  barWidth = 9,
  highlight,
}: {
  weeks: { week: number; value: number }[]
  height?: number
  barWidth?: number
  /** Weeks to mark beneath the axis — the fantasy playoffs, say. */
  highlight?: number[]
}) => {
  const [hover, setHover] = useState<number | null>(null)
  if (!weeks.length) return null
  const maxAbs = Math.max(0.5, ...weeks.map((w) => Math.abs(w.value)))
  const step = barWidth + 2
  const width = weeks.length * step
  const mid = height / 2
  const scale = (mid - 2) / maxAbs
  return (
    <span className="relative inline-block align-middle" onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height + 4} role="img" aria-label={weeks.map((w) => `week ${w.week} ${w.value.toFixed(1)}`).join(', ')} className="block">
        <line x1={0} x2={width} y1={mid} y2={mid} className="stroke-ff-line2" strokeWidth={1} />
        {weeks.map((w, i) => {
          const h = Math.max(1, Math.abs(w.value) * scale)
          const up = w.value >= 0
          return (
            <g key={w.week} onMouseEnter={() => setHover(i)}>
              <rect x={i * step} y={0} width={step} height={height + 4} fill="transparent" />
              <rect
                x={i * step + 1}
                y={up ? mid - h : mid}
                width={barWidth}
                height={h}
                rx={1.5}
                className={Math.abs(w.value) < 0.05 ? 'fill-ff-line2' : up ? 'fill-ff-pos' : 'fill-ff-neg'}
                opacity={hover === null || hover === i ? 1 : 0.45}
              />
              {highlight?.includes(w.week) && <rect x={i * step + 1} y={height + 2} width={barWidth} height={2} rx={1} className="fill-ff-accent" />}
            </g>
          )
        })}
      </svg>
      {hover !== null && (
        <span
          className="pointer-events-none absolute -top-6 z-30 whitespace-nowrap rounded-sm bg-ff-text px-1.5 py-0.5 font-mono text-[10.5px] text-ff-panel"
          style={{ left: Math.min(hover * step, width - 70) }}
        >
          Wk {weeks[hover].week} · {fmtSigned(weeks[hover].value, 1)}
        </span>
      )}
    </span>
  )
}

// ---------- Inputs ----------

export const Slider = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  hint,
  defaultValue,
}: {
  label: ReactNode
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  hint?: ReactNode
  defaultValue?: number
}) => {
  const changed = defaultValue !== undefined && Math.abs(value - defaultValue) > step / 2
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label className="text-[13px] text-ff-text">{label}</label>
        <span className="flex items-baseline gap-2">
          {changed && (
            <button
              onClick={() => {
                onChange(defaultValue!)
                haptic.tick()
              }}
              className="font-mono text-[10.5px] uppercase tracking-wider text-ff-muted hover:text-ff-accent"
              title={`Reset to ${format ? format(defaultValue!) : defaultValue}`}
            >
              reset
              <HapticSwitch />
            </button>
          )}
          <span className={cx('num text-[13px]', changed ? 'text-ff-accent' : 'text-ff-text')}>{format ? format(value) : value}</span>
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          onChange(Number(e.target.value))
          // One tick a step, as a stepped iOS slider does.
          haptic.tick()
        }}
        className="ff-range mt-1 w-full"
        style={{ ['--fill' as string]: `${((value - min) / (max - min || 1)) * 100}%` }}
      />
      {hint && <p className="mt-0.5 text-[11.5px] leading-snug text-ff-muted">{hint}</p>}
    </div>
  )
}

// ---------- Tables ----------

export type Column<T> = {
  key: string
  label: ReactNode
  align?: 'left' | 'right' | 'center'
  sort?: (row: T) => number | string
  render: (row: T) => ReactNode
  title?: string
  className?: string
  /** Keep this column pinned while the table scrolls sideways (first column on phones). */
  sticky?: boolean
  /** Hide below this breakpoint. */
  hideBelow?: 'sm' | 'md' | 'lg' | 'xl'
}

const HIDE: Record<string, string> = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell', xl: 'hidden xl:table-cell' }

/** Which column a table is sorted on, and which way. */
export type TableSort = { key?: string; desc: boolean }

/** How many rows of a long table show, and how to ask for more. Made by `usePhoneCap`; `Table` reads it. */
export type RowCap = { limit: number; step: number; more: () => void }

/**
 * A phone gets the top of a long table and asks for more; wider screens get every row. `resetKey` is whatever
 * decides which list this is (a filter, a position): when it changes the list starts over at the first batch.
 * Pass the cap to `Table`, which sorts all the rows before it cuts, so a header sort still finds the true top.
 */
export const usePhoneCap = (step: number, resetKey?: string): RowCap => {
  const phone = usePhone()
  const [extra, setExtra] = useState(0)
  const [key, setKey] = useState(resetKey)
  // Adjusting state during render (not in an effect) so the new list never paints at the old length.
  if (key !== resetKey) {
    setKey(resetKey)
    setExtra(0)
  }
  return { limit: phone ? step + extra : Infinity, step, more: () => setExtra((e) => e + step) }
}

export function Table<T>({
  rows,
  columns,
  rowKey,
  defaultSort,
  defaultDesc = true,
  sort: heldSort,
  onSort,
  rowClass,
  onRowClick,
  empty = 'Nothing here yet.',
  maxHeight,
  dense = false,
  expand,
  canExpand,
  defaultOpen,
  cap,
}: {
  rows: T[]
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  /** Show only the first `cap.limit` rows after sorting, with a "Show more" button under the table. */
  cap?: RowCap
  /**
   * The case behind a row, shown beneath it on demand: a toggle opens a full-width band under the
   * row instead of truncating the reasons into a cell. Return null for rows with nothing to add.
   */
  expand?: (row: T) => ReactNode | null
  /**
   * Whether a row has details, answered cheaply. With it, `expand` runs only for open rows; without
   * it, every row's details are built up front to find the ones that are empty.
   */
  canExpand?: (row: T) => boolean
  /** Rows to show open from the start (a prominent note). Each row is opened once; closing it sticks. */
  defaultOpen?: (row: T) => boolean
  defaultSort?: string
  defaultDesc?: boolean
  /**
   * The sort, held by the page instead: for a table whose sort is also set elsewhere (a Sort menu), so a header
   * click and the menu are one choice. With it, `onSort` hears every header click and the defaults are ignored.
   */
  sort?: TableSort
  onSort?: (s: TableSort) => void
  rowClass?: (row: T) => string
  onRowClick?: (row: T) => void
  empty?: ReactNode
  maxHeight?: number
  dense?: boolean
}) {
  const [ownSort, setOwnSort] = useState<TableSort>({ key: defaultSort, desc: defaultDesc })
  const { key: sortKey, desc } = heldSort ?? ownSort
  const setSort = (s: TableSort) => (onSort ? onSort(s) : setOwnSort(s))
  // While columns hide past the right edge, a fade says so; it clears once scrolled to the end.
  const scroller = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const [open, setOpen] = useState<Set<string | number>>(() => new Set())
  const offered = useRef(new Set<string | number>())
  // Rows already on screen at the last paint: one whose note turns prominent after that opens only if it is below the
  // fold, so a note arriving late never pushes the rows being read (or about to be tapped) down the page.
  const painted = useRef(new Set<string | number>())
  // Before paint, so a row that arrives open is drawn open.
  useLayoutEffect(() => {
    if (!defaultOpen || !expand) return
    const add: (string | number)[] = []
    for (const r of rows) {
      const k = rowKey(r)
      // Marked once it has been opened for you (or left shut because it was in view), so each row gets one turn.
      if (offered.current.has(k) || !defaultOpen(r) || (canExpand && !canExpand(r))) continue
      offered.current.add(k)
      if (painted.current.has(k)) {
        // Found by the row itself (it has no toggle until its first note). A row with no box (a hidden tab, a folded
        // panel) is not on screen and opens; one on screen or scrolled past stays shut, as opening it would push down
        // what is being read.
        const box = scroller.current?.querySelector(`tr[data-row-key="${CSS.escape(String(k))}"]`)?.getBoundingClientRect()
        if (box && box.height > 0 && box.top < window.innerHeight) continue
      }
      add.push(k)
    }
    if (add.length) setOpen((o) => new Set([...o, ...add]))
  }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  // The band under an open row spans the visible width, not the table's, so it reads without scrolling sideways.
  const [viewW, setViewW] = useState<number | null>(null)
  // Where the first column's text starts, from the scroller's left edge. The open band's text lines up under it, so the
  // note reads as belonging to the name above it, not to the arrow or the rank.
  const [textX, setTextX] = useState<number | null>(null)
  // A table wider (or taller) than its box must scroll from the keyboard too, so it joins the tab order (2.1.1).
  const [scrolls, setScrolls] = useState(false)
  const id = useId()
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    // Sizes: on mount and whenever the scroller or the table resizes, never per scroll.
    const measure = () => {
      setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4)
      setViewW(el.clientWidth)
      // From the table's own left edge, so sideways scrolling moves both ends together and changes nothing.
      const table = el.firstElementChild
      const cell = !expand ? null : (el.querySelector('tbody td[data-pin]') ?? el.querySelector('tbody tr:not([id]) > td:nth-child(2)'))
      const anchor = cell?.querySelector('.ff-pn-name') ?? cell?.firstElementChild
      setTextX(anchor && table ? Math.round(anchor.getBoundingClientRect().left - table.getBoundingClientRect().left) : null)
      setScrolls(el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
    }
    // Scrolling only moves the fade at the right edge; setting the same value again renders nothing.
    const onScroll = () => setMore(el.scrollWidth - el.clientWidth - el.scrollLeft > 4)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // The table can widen without the scroller resizing (new numbers, late fonts); watch it too.
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', onScroll)
    }
  }, [rows.length, columns.length])
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey)
    if (!col?.sort) return rows
    const s = col.sort
    return [...rows].sort((a, b) => {
      const va = s(a)
      const vb = s(b)
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return desc ? -cmp : cmp
    })
  }, [rows, columns, sortKey, desc])
  const toggle = (c: Column<T>) => {
    if (!c.sort) return
    setSort(sortKey === c.key ? { key: c.key, desc: !desc } : { key: c.key, desc: true })
  }
  const align = (c: Column<T>) => (c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left')
  // Cut after sorting: sorting a header reorders the whole list, not just the rows that happen to be showing.
  const visible = cap && sorted.length > cap.limit ? sorted.slice(0, cap.limit) : sorted
  useEffect(() => {
    painted.current = new Set(visible.map(rowKey))
  })
  const left = sorted.length - visible.length
  const details = !!expand
  const expandable = expand ? visible.filter((r) => (canExpand ? canExpand(r) : expand(r) != null)).map(rowKey) : []
  const hasDetail = new Set(expandable)
  const allOpen = expandable.length > 0 && expandable.every((k) => open.has(k))
  const flip = (k: string | number) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(k)) n.delete(k)
      else n.add(k)
      return n
    })
  // With a toggle column first, pinned columns sit just right of it.
  // The expand column is 28px, widened to 40px on phones so the arrow is a thumb's target.
  const pin = details ? 'left-7 max-md:left-10' : 'left-0'
  const span = columns.length + (details ? 1 : 0)
  return (
    <div className="relative">
      {more && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-30 w-8 bg-gradient-to-l from-ff-panel to-transparent" />}
      <div
        ref={scroller}
        tabIndex={scrolls ? 0 : undefined}
        className={cx('ff-scroll focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent', maxHeight ? 'overflow-auto' : 'ff-scroll-x')}
        style={maxHeight ? { maxHeight } : undefined}
      >
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr>
              {details && (
                <th className="sticky left-0 z-20 h-8 w-7 border-b max-md:w-10 border-ff-line bg-ff-panel p-0">
                  {expandable.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOpen(allOpen ? new Set() : new Set(expandable))}
                      aria-label={allOpen ? 'Collapse all rows' : 'Expand all rows'}
                      title={allOpen ? 'Collapse all' : 'Expand all'}
                      className="flex h-8 w-7 items-center justify-center font-mono text-ff-muted hover:text-ff-text max-md:w-10"
                    >
                      <ChevronIcon dir="right" size={10} open={allOpen} />
                    </button>
                  )}
                </th>
              )}
              {columns.map((c) => (
                <th
                  key={c.key}
                  title={c.title}
                  aria-sort={sortKey === c.key ? (desc ? 'descending' : 'ascending') : undefined}
                  className={cx(
                    'ff-label h-8 whitespace-nowrap border-b border-ff-line bg-ff-panel px-1.5 font-normal first:pl-2.5 last:pr-2.5 sm:px-2 sm:first:pl-3 sm:last:pr-3',
                    align(c),
                    c.sticky && cx('sticky z-20', pin),
                    c.hideBelow && HIDE[c.hideBelow],
                    c.className,
                  )}
                >
                  {/* A sortable header is a button, so the keyboard sorts too (2.1.1); the header cell keeps aria-sort. */}
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() => toggle(c)}
                      className="-mx-1 inline-flex h-8 select-none items-center whitespace-nowrap px-1 uppercase hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
                    >
                      {c.label}
                      {sortKey === c.key && <span aria-hidden className="ml-0.5 text-ff-text"><ChevronIcon dir={desc ? 'down' : 'up'} size={10} className="align-[-1px]" /></span>}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={span} className="px-3 py-10 text-center text-[13px] text-ff-muted">
                  {empty}
                </td>
              </tr>
            )}
            {visible.map((row) => {
              const k = rowKey(row)
              const isOpen = hasDetail.has(k) && open.has(k)
              const detail = isOpen && expand ? expand(row) : null
              return (
              <React.Fragment key={k}>
              <tr
                data-row-key={String(k)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onRowClick(row)
                        }
                      }
                    : undefined
                }
                className={cx(
                  // The rule is an inset shadow on the cells, not a border on the row: a collapsed border disappears under pinned cells.
                  'group',
                  !isOpen && '[&>td]:shadow-[inset_0_-1px_0_rgb(var(--ff-line)/0.6)] [&:last-child>td]:shadow-none',
                  onRowClick && 'cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent',
                  'hover:bg-ff-raised',
                  // An open row keeps the panel's surface and drops its rule, so the band beneath it reads as part of it.
                  rowClass?.(row),
                )}
              >
                {details && (
                  <td className="sticky left-0 z-[1] w-7 bg-ff-panel p-0 align-middle max-md:w-10 group-hover:bg-ff-raised">
                    {hasDetail.has(k) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          flip(k)
                        }}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.stopPropagation()}
                        aria-expanded={isOpen}
                        aria-controls={`${id}-${k}`}
                        aria-label={isOpen ? 'Hide details' : 'Show details'}
                        className="flex h-[38px] w-7 items-center justify-center text-ff-muted hover:text-ff-text max-md:h-11 max-md:w-10"
                      >
                        <ChevronIcon dir="right" size={12} open={isOpen} className={cx(isOpen && 'text-ff-accent')} />
                      </button>
                    )}
                  </td>
                )}
                {columns.map((c) => (
                  <td
                    key={c.key}
                    data-pin={c.sticky ? '' : undefined}
                    className={cx(
                      // 33 and 39 keep the row pitch the 1px border used to add.
                      dense ? 'h-[33px]' : 'h-[39px]',
                      // Padding only shows when a cell wraps (stacked badges), so it never touches the rules.
                      'whitespace-nowrap px-1.5 py-1 align-middle first:pl-2.5 last:pr-2.5 sm:px-2 sm:first:pl-3 sm:last:pr-3',
                      align(c),
                      c.align === 'right' && 'num',
                      c.sticky && cx('sticky z-[1] max-w-[170px] overflow-hidden bg-ff-panel group-hover:bg-ff-raised sm:max-w-[300px]', pin),
                        c.hideBelow && HIDE[c.hideBelow],
                      c.className,
                    )}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
              {isOpen && (
                // Same surface as the row above (rowClass carries the tint of rows like yours), set off from the next row by the usual rule. The rule is drawn here, not on the row: a pinned cell below would paint over a collapsed border.
                <tr id={`${id}-${k}`} className={rowClass?.(row)}>
                  <td colSpan={span} className="p-0">
                    {/* Pinned to the visible width so it wraps there instead of running under the right edge. The left
                        padding puts the 18px mark and its 12px gap just ahead of the name's text, and never closer than 12px to the edge. */}
                    <div
                      className="sticky left-0 min-w-0 max-w-[100vw] border-b border-ff-line/60 pb-1.5 [overflow-wrap:anywhere] [tr:last-child_&]:border-b-0"
                      style={{ width: viewW ?? undefined, ['--ff-reason-pl' as string]: textX != null ? `max(12px, ${textX - 30}px)` : undefined }}
                    >
                      {detail}
                    </div>
                  </td>
                </tr>
              )}
              </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      {cap && left > 0 && (
        <ShowMore className="border-t border-ff-line/60 p-2" step={cap.step} left={left} onMore={cap.more} rows="tbody > tr:not([id])" />
      )}
    </div>
  )
}

export type Reason = {
  text: ReactNode
  tone?: 'pos' | 'neg' | 'warn' | 'neutral' | 'accent'
  /** A short claim shown on its own line above the text, which then reads as the explanation. */
  label?: ReactNode
}

// A tint of the tone with the glyph in its ink and a hairline in the tone, so the square marks a line without outweighing
// the words beside it. The glyph carries the meaning as well as the colour (1.4.1). The tone inks clear 4.5:1 on the
// panel, and the glyph needs only 3:1 on its tint. The news cards on My team use the same squares.
export const REASON_MARK: Record<NonNullable<Reason['tone']>, { glyph: string; sr: string; cls: string }> = {
  pos: { glyph: '+', sr: 'Helps: ', cls: 'bg-ff-pos/12 text-ff-pos ring-1 ring-inset ring-ff-pos/30' },
  neg: { glyph: '−', sr: 'Hurts: ', cls: 'bg-ff-neg/12 text-ff-neg ring-1 ring-inset ring-ff-neg/30' },
  warn: { glyph: '!', sr: 'Caution: ', cls: 'bg-ff-warn/15 text-ff-warn ring-1 ring-inset ring-ff-warn/35' },
  accent: { glyph: '›', sr: '', cls: 'bg-ff-accent/12 text-ff-accent ring-1 ring-inset ring-ff-accent/30' },
  neutral: { glyph: 'i', sr: '', cls: 'bg-ff-sunken text-ff-muted ring-1 ring-inset ring-ff-line' },
}

/**
 * The case for something, one line per reason, each led by a square in its tone: green helps,
 * red hurts, amber is a caution. Sits in a table's expanded row or anywhere a justification goes.
 * It has no fill of its own: it takes its surface from where it sits, and hairlines between the lines
 * start at the mark, so they never reach past the text they divide. Inside a table, `--ff-reason-pl`
 * (set by the open band) lines the mark up under the name's portrait and the words under his name.
 */
export const Reasons = ({ items, title, columns = 2 }: { items: Reason[]; title?: ReactNode; columns?: 1 | 2 }) => {
  // Two columns only when there are enough lines to need them; a short list reads down one edge.
  const two = columns === 2 && items.length > 3
  return (
    <div className="min-w-0">
      {title && <div className="ff-label pb-1 pl-[var(--ff-reason-pl,0.75rem)] pr-3 pt-2.5">{title}</div>}
      <ul className={cx('grid min-w-0 pl-[var(--ff-reason-pl,0.75rem)] pr-3 text-[12.5px] leading-[1.45]', two && 'md:grid-cols-2 md:gap-x-6')}>
        {items.map((r, i) => {
          const m = REASON_MARK[r.tone ?? 'neutral']
          return (
            <li key={i} className={cx('flex min-w-0 items-start gap-3 py-2', i > (two ? 1 : 0) && 'border-t border-ff-line/60')}>
              {/* A square per tone with a glyph, so the shape carries it too, not colour alone. */}
              <span className={cx('flex h-[18px] w-[18px] shrink-0 items-center justify-center font-mono text-[12px] font-semibold leading-none', m.cls)}>
                <span aria-hidden>{m.glyph}</span>
                {m.sr && <span className="sr-only">{m.sr}</span>}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {r.label != null ? (
                  <>
                    <span className="block font-medium leading-[18px] text-ff-text">{r.label}</span>
                    <span className="mt-0.5 block text-[12px] text-ff-text2">{r.text}</span>
                  </>
                ) : (
                  <span className="text-ff-text2">{r.text}</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * A plain list of sentences, one per item, in a panel with no padding. Like Reasons, a hairline runs the full width
 * between items (none under the last) so each reads as its own line of thought; the padding sits on the items so the
 * rule reaches both edges.
 */
export const Sentences = ({ children, className }: { children: ReactNode; className?: string }) => (
  <ul className={cx('divide-y divide-ff-line text-[12.5px] leading-[1.45] text-ff-text2 [&>li]:px-3 [&>li]:py-2', className)}>{children}</ul>
)

export const Empty = ({ title, children }: { title: ReactNode; children?: ReactNode }) => (
  <div className="border border-dashed border-ff-line2 px-4 py-10 text-center">
    <div className="text-sm text-ff-text">{title}</div>
    {children && <div className="mx-auto mt-1 max-w-md text-[13px] text-ff-muted">{children}</div>}
  </div>
)

/** Small key/value grid for detail panes. */
export const KV = ({ items, cols = 2 }: { items: [ReactNode, ReactNode][]; cols?: number }) => (
  <dl className={cx('grid gap-x-4 gap-y-2', cols === 3 ? 'grid-cols-3' : cols === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
    {items.map(([k, v], i) => (
      <div key={i} className="min-w-0">
        <dt className="truncate text-[11px] text-ff-muted">{k}</dt>
        <dd className="num truncate text-[13px] text-ff-text">{v}</dd>
      </div>
    ))}
  </dl>
)
