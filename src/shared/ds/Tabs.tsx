import { type ReactNode, useEffect, useRef } from 'react'
import { haptic } from '@/shared/lib/haptics'
import { HapticSwitch } from './HapticSwitch'
import { pageScrollY, scrollPage } from './scrollLock'
import { FadeStrip } from './FadeStrip'
import { cx } from './cx'
import { useIsoLayoutEffect } from './hooks'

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
    {t.count != null && <span className="num ms-1.5 text-10.5 text-ff-muted">{t.count === 'pending' ? <PendingCount /> : t.count}</span>}
    {t.mark && <span className="ms-1.5 bg-ff-accent/10 px-1 py-px align-[1px] font-mono text-9.5 text-ff-accent">{t.mark}</span>}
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
            className={cx('relative h-ctl-lg shrink-0 px-3 text-13 transition-colors first:ps-0.5', active ? 'text-ff-text' : 'text-ff-muted hover:text-ff-text')}
          >
            {tabLabel(t)}
            {active && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-ff-text" />}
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
