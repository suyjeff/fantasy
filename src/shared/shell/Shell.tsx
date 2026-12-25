import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { MONKE, SITE } from './brand'
import { pullDrawer, pullHandoff, type Pull } from './pullDrawer'
import { GROUPS, SECTIONS, sectionCode, sectionLabel, type SectionKey } from './sections'
import { TOUR } from './tourSteps'
import { dynamic, fallback, retryOnce } from './lazyLoad'
import {
  ChevronIcon,
  CloseIcon,
  GearIcon,
  PanelIcon,
  ReloadIcon,
  Sparkle,
  Avatar,
  Dropdown,
  PhoneBarActionsContext,
  PhoneBarContext,
  byKeyboard,
  cx,
  motionMs,
  motionToken,
  reducedMotion,
  shortcutLabel,
  usePhone,
  type PhoneBarSlot,
  IconButton,
} from '@/shared/ds'
import SwipeSheet, { type SwipeSheetHandle } from '@/shared/ds/SwipeSheet'
import { lockScroll, scrollPage } from '@/shared/ds/scrollLock'

/** The tour runs on a first visit and when asked for: its own chunk, with its diagrams, fetched in idle time once
 *  the league is up (preloadTour, src/App). */
const loadTour = retryOnce(() => import('./Tour'))
export const preloadTour = () => loadTour().catch(() => {})
const Tour = dynamic(loadTour, { loading: fallback() })

export type ShellProps = {
  section: SectionKey
  onNavigate: (s: SectionKey) => void
  children: ReactNode
  title: string
  leagues: { id: string; name: string }[]
  leagueId: string | null
  onLeague: (id: string) => void
  leagueMeta?: string
  /** Your team, at the sidebar's foot; `onOpen` makes the row a button to its page. */
  me?: { name: string; avatar: string | null; line: string; onOpen?: () => void } | null
  /** Who is signed in (@user, or the ESPN league), for the foot row before a team is known. */
  account: string
  /** Opens the settings dialog: the gear beside your team, and the comma key. */
  onSettings: () => void
  loading: boolean
  /** What a load is doing, while it runs (the sidebar's sync mark carries it as a tooltip). */
  progress: string
  /** The league's first load in words, while there is no page yet: the phone top bar's second line says it (the page's
      outline carries it on wider screens). */
  boot?: string
  onRefresh: () => void
  /** Where the league loads from (Sleeper or ESPN), for the reload button's label. */
  source?: string
  /** Opens the command palette (the sidebar's and the drawer's search, and ⌘K); without it there is no search entry. */
  onSearch?: () => void
  /** The first-visit tour, over the page; the sidebar stays clear and lights the section being explained. */
  tour?: boolean
  /** The league is in its playoffs: the tour describes the Playoffs page as the bracket, not the race. */
  tourPlayoffs?: boolean
  onTourEnd?: () => void
  /** The desktop sidebar shown (the default) or folded away; folding needs `onSidebar`. */
  sidebar?: boolean
  onSidebar?: (open: boolean) => void
  /** A card at the foot of the sections, above your team (the weekly power-rank reveal). Given the drawer's close on phones. */
  navFooter?: (close?: () => void) => ReactNode
  /** What a section's entry carries after its name (the Playoffs entry's mark and odds in playoff mode). */
  flair?: Partial<Record<SectionKey, ReactNode>>
  /** Assistant GM's button for the phone's top bar, at its right end. */
  assistant?: ReactNode
}

/** The wordmark. Shared by the shell and onboarding. */
export const Brand = () => <span className="text-14 font-semibold tracking-[-0.01em] text-ff-text">{SITE}</span>

/** One button that never moves: the sidebar slides under it, and the icon only shades or clears its sidebar side. */
const SidebarToggle = ({ open, onClick }: { open: boolean; onClick: () => void }) => (
  <IconButton
    size="sm"
    tone="faint"
    onClick={onClick}
    label={open ? 'Hide sidebar' : 'Show sidebar'}
    aria-keyshortcuts="["
    title={`${open ? 'Hide' : 'Show'} sidebar ([)`}
  >
    <PanelIcon open={open} />
  </IconButton>
)

/**
 * The tab's title for every fantasy screen. The rest of the document's head (viewport, icons, link previews, the
 * default theme colours) is static, in index.html.
 */
export const useTitle = (title: string) => {
  useEffect(() => {
    document.title = title
  }, [title])
}

const SidebarBody = ({
  section,
  onNavigate,
  leagues,
  leagueId,
  onLeague,
  leagueMeta,
  me,
  account,
  onSettings,
  loading,
  progress,
  onClose,
  onSearch,
  onRefresh,
  source,
  tourKey,
  clearToggle,
  navFooter,
  flair,
}: Omit<ShellProps, 'children' | 'title'> & { onClose?: () => void; tourKey?: string | null; /** Leave room at the left of the header for the fixed sidebar toggle. */ clearToggle?: boolean }) => (
  <div className="flex h-full flex-col" data-sidebar-body="">
    <div className={cx('flex h-11 shrink-0 items-center justify-between border-b border-ff-line pe-2', clearToggle ? 'ps-11' : 'ps-3')}>
      <Brand />
      <span className="flex items-center gap-1">
        {/* A reload in flight shows here; at rest the header stays clear (the last sync is in Settings › Data). Seen
            only: the shell's one status region says it to screen readers. */}
        {loading && (
          <span aria-hidden title={progress} className="flex items-center gap-1.5 px-1 font-mono text-10 uppercase tracking-widest text-ff-muted">
            <span aria-hidden className="ff-pulse size-1.5 bg-ff-warn" />
            Syncing
          </span>
        )}
        {onClose && (
          // A cross, not "ESC": the drawer opens on phones, which have no Escape key. The key is in the tooltip.
          <IconButton size="lg" onClick={onClose} label="Close menu" title="Close (Esc)" className="-me-1 md:me-0">
            <CloseIcon size={14} />
          </IconButton>
        )}
      </span>
    </div>

    {/* On phones the league, search and sections scroll together, so taller rows never push sections out of reach; on desktop this wrapper adds no box. */}
    <div className="ff-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-contain md:contents">
    <div className="shrink-0 border-b border-ff-line">
      <Dropdown
        label="League"
        value={leagueId ?? ''}
        onChange={onLeague}
        options={leagues.map((l) => ({ value: l.id, label: l.name }))}
        menuClassName="left-2! right-2! min-w-0!"
        buttonClassName="block hover:bg-ff-raised"
        renderButton={(cur, open) => (
          <span className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span className="min-w-0">
              <span className="ff-label block">League</span>
              <span className="mt-0.5 block truncate text-13 font-medium text-ff-text">{cur?.label ?? '—'}</span>
              {/* Held while the league loads, so the rows below never move when it lands. */}
              <span className="block truncate font-mono text-10.5 text-ff-muted">{leagueMeta ?? '\u00a0'}</span>
            </span>
            <ChevronIcon open={open} size={10} className="text-ff-muted" />
          </span>
        )}
      />
    </div>

    {/* Its row is kept while the league loads (the button waits, unseen, until there is something to jump to), so the
        sections under it are where they will stay. */}
    <div className="shrink-0 border-b border-ff-line px-3 py-2.5 md:py-2">
      <button
        type="button"
        onClick={() => {
          onClose?.()
          onSearch?.()
        }}
        data-tour-key="finish"
        className={cx(
          'flex h-11 w-full items-center gap-2 border bg-ff-sunken px-2 text-start md:h-7 text-12 text-ff-muted hover:border-ff-line2 hover:text-ff-text2',
          !onSearch && 'invisible',
          tourKey === 'finish' ? 'border-ff-accent text-ff-text2' : 'border-ff-line',
        )}
        aria-keyshortcuts="Meta+K Control+K"
      >
        <ChevronIcon dir="right" size={10} className="text-ff-accent" />
        <span className="flex-1">Jump to…</span>
        <kbd className="font-mono text-10 max-md:hidden">{shortcutLabel()}</kbd>
      </button>
    </div>

    <nav className="ff-scroll py-1.5 md:flex-1 md:overflow-y-auto md:overscroll-contain" aria-label="Sections">
      {GROUPS.map((g) => (
        <div key={g} className="pb-1.5">
          <div className="ff-label px-3 pb-1 pt-3 md:pt-2">{g}</div>
          {SECTIONS.filter((s) => s.group === g).map(({ key, label }) => {
            const code = sectionCode(key)
            const active = key === section
            return (
              <button
                key={key}
                data-tour-key={key}
                onClick={() => onNavigate(key)}
                aria-current={active ? 'page' : undefined}
                aria-keyshortcuts={code ?? undefined}
                title={key === 'monke' ? MONKE.long : undefined}
                className={cx(
                  'group flex h-11 w-full items-center gap-3 px-3 text-start text-14 transition-colors md:h-7 md:text-13',
                  tourKey === key
                    ? 'bg-ff-accent/10 text-ff-text shadow-[inset_2px_0_0_rgb(var(--ff-accent))]'
                    : active
                      ? 'bg-ff-raised text-ff-text'
                      : 'text-ff-text2 hover:bg-ff-raised/60 hover:text-ff-text',
                )}
              >
                <span className={cx('flex min-w-0 flex-1 items-center gap-1', active && 'font-medium')}>
                  {label}
                  {key === 'gm' && <Sparkle size={12} className="-mt-1" />}
                  {flair?.[key]}
                </span>
                {/* The shortcut, as a hint on hover (desktop only: phones have no number keys). */}
                {code && (
                  <kbd className="hidden h-[18px] min-w-[18px] items-center justify-center border border-ff-line px-1 font-mono text-10 text-ff-muted md:inline-flex md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100">
                    {code}
                  </kbd>
                )}
              </button>
            )
          })}
        </div>
      ))}
    </nav>
    </div>

    {navFooter?.(onClose)}

    {/* The foot: your team (to its page) and the gear (to Settings), one row, as an account sits in an app's sidebar. */}
    <div data-sidebar-foot="" className="flex h-14 shrink-0 items-stretch border-t border-ff-line md:h-12">
      {me?.onOpen ? (
        <button
          type="button"
          onClick={() => {
            onClose?.()
            me.onOpen?.()
            scrollPage(0)
          }}
          title="Open your team’s page"
          className="group/me flex min-w-0 flex-1 items-center gap-2.5 ps-3 pe-2 text-start transition-colors hover:bg-ff-raised focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
        >
          <FootWho me={me} />
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5 ps-3 pe-2">
          {me ? <FootWho me={me} /> : <span className="min-w-0 truncate font-mono text-11 text-ff-muted">{account}</span>}
        </div>
      )}
      {/* In the drawer, Reload sits beside Settings: a phone has no R key, and the top bar has no room for it. */}
      {onClose && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label={loading ? 'Syncing' : `Reload from ${source ?? 'Sleeper'}`}
          title={loading ? progress : `Reload from ${source ?? 'Sleeper'}`}
          className="flex w-14 shrink-0 items-center justify-center border-s border-ff-line text-ff-text2 transition-colors hover:bg-ff-raised hover:text-ff-text focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent disabled:text-ff-muted"
        >
          <ReloadIcon size={16} className={cx(loading && 'motion-safe:animate-spin')} />
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          onClose?.()
          onSettings()
        }}
        aria-label="Settings"
        aria-keyshortcuts=","
        title="Settings (,)"
        className="flex w-14 shrink-0 items-center justify-center text-ff-text2 transition-colors hover:bg-ff-raised hover:text-ff-text focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent md:w-12"
      >
        <GearIcon size={16} />
      </button>
    </div>
  </div>
)

/** Your team in the foot row: avatar, name, record. */
const FootWho = ({ me }: { me: NonNullable<ShellProps['me']> }) => (
  <>
    <Avatar src={me.avatar} name={me.name} size={24} />
    <span className="min-w-0 flex-1 leading-tight">
      <span className="block truncate text-13 font-medium text-ff-text">{me.name}</span>
      {me.line && <span className="num block truncate font-mono text-10.5 text-ff-muted">{me.line}</span>}
    </span>
  </>
)

/** Whether a key press belongs to a field, so no shortcut answers it. */
export const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  // An open dropdown takes letters and digits for type-ahead.
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable || t.getAttribute('aria-expanded') === 'true')
}

const Shell = (props: ShellProps) => {
  const { section, onNavigate, children, title, loading, onRefresh, leagues, leagueId, onSidebar } = props
  useTitle(title)
  const [drawer, setDrawer] = useState(false)
  // A page can name itself in the phone top bar (see PageHeader); otherwise it shows the section and league.
  const [bar, setBar] = useState<PhoneBarSlot>(null)
  // The top bar's cell for a page's own control; a page portals into it (PhoneBarActions).
  const [barActions, setBarActions] = useState<HTMLElement | null>(null)
  const phone = usePhone()
  // The tour lights entries in the sidebar, so it shows the sidebar while it runs.
  const sidebarOpen = props.sidebar !== false || !onSidebar || !!props.tour
  // The drawer is a phone control; widening the window past it simply closes it.
  useEffect(() => {
    if (!phone) setDrawer(false)
  }, [phone])
  // Faces a page may never use but the drawer and sheets do (the wordmark's weight, the mono fallbacks behind Chivo)
  // load once the page is idle. Left to first use, they land mid-slide, and the swap relays out the page under the
  // spring, a frame or more lost on every first open. Only the latin subsets: the others stay on demand.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.fonts) return
    const warm = () => {
      for (const f of document.fonts) if (f.status === 'unloaded' && /^U\+0+-0*FF\b/i.test(f.unicodeRange)) f.load().catch(() => {})
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 4000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(warm, 2500)
    return () => window.clearTimeout(id)
  }, [])
  const drawerSheet = useRef<SwipeSheetHandle>(null)
  // Closing slides the drawer away first; it unmounts once it is off screen.
  const closeDrawer = () => (drawerSheet.current ? drawerSheet.current.dismiss() : setDrawer(false))
  // The same function every render, for the drawer's cards (memoized, src/features/playoffs/SideCards).
  const closeDrawerSteady = useCallback(() => (drawerSheet.current ? drawerSheet.current.dismiss() : setDrawer(false)), [])

  // A rightward drag on the phone's top bar brings the drawer in under the finger (pullDrawer); `held` while it does.
  const topBar = useRef<HTMLElement>(null)
  const pull = useRef<Pull | null>(null)
  const flung = useRef<number | null>(null)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const el = topBar.current
    if (!el || !phone) return
    return pullDrawer(el, pull, {
      open: (follow) => {
        setHeld(follow)
        setDrawer(true)
      },
      track: (px) => drawerSheet.current?.track(px),
      release: (v) => drawerSheet.current?.release(v),
    }, flung)
  }, [phone])
  // The drawer mounts a frame into the drag: it takes up wherever the finger has got to by then (or is let go at once,
  // after a quick flick).
  useLayoutEffect(() => {
    if (!drawer || !held) return
    const h = pullHandoff(pull.current, flung.current)
    flung.current = null
    if ('track' in h) drawerSheet.current?.track(h.track)
    else drawerSheet.current?.release(h.release)
  }, [drawer, held])

  // The drawer opens with the current section in view, however far down the list it is.
  useEffect(() => {
    if (!drawer) return
    // Only the menu's own list scrolls: scrollIntoView would also move the drawer's swipe scroller, flashing it open
    // for a frame while it slides in.
    const id = requestAnimationFrame(() => {
      const item = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Menu"] nav [aria-current="page"]')
      let list = item?.parentElement ?? null
      while (list && !(list.scrollHeight > list.clientHeight && /auto|scroll/.test(getComputedStyle(list).overflowY))) list = list.parentElement
      if (!item || !list || list.getAttribute('role') === 'dialog') return
      const a = item.getBoundingClientRect()
      const b = list.getBoundingClientRect()
      list.scrollTop += a.top - b.top - (b.height - a.height) / 2
    })
    return () => cancelAnimationFrame(id)
  }, [drawer])

  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && drawerSheet.current?.dismiss()
    window.addEventListener('keydown', onKey)
    const unlock = lockScroll()
    return () => {
      window.removeEventListener('keydown', onKey)
      unlock()
    }
  }, [drawer])

  // Number keys jump between sections; R reloads.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return
      // A sheet over the page owns the keyboard.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      // 1–9 open the first nine sections and 0 the tenth, like the number row reads.
      const n = e.key === '0' ? 10 : Number(e.key)
      if (n >= 1 && n <= SECTIONS.length && /^[0-9]$/.test(e.key)) {
        e.preventDefault()
        onNavigate(SECTIONS[n - 1].key)
        scrollPage(0)
      } else if (e.key === ',') {
        e.preventDefault()
        if (drawer) closeDrawer()
        props.onSettings()
      } else if (e.key === 'r' || e.key === 'R') onRefresh()
      else if (e.key === '[' && onSidebar && !phone) onSidebar(!sidebarOpen)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNavigate, onRefresh, onSidebar, sidebarOpen, phone, drawer, props.onSettings]) // eslint-disable-line react-hooks/exhaustive-deps

  // The tour: which step it is on. A sidebar click while it runs moves the tour there instead of the page.
  // Back to the start as it ends, so a replay opens on step one rather than flashing the step it ended on.
  const [tourStep, setTourStep] = useState(0)
  const endTour = () => {
    setTourStep(0)
    props.onTourEnd?.()
  }
  const tourKey = props.tour ? TOUR[tourStep]?.key : null
  const navigate = (s: SectionKey) => {
    if (props.tour) {
      const i = TOUR.findIndex((t) => t.key === s)
      if (i >= 0) setTourStep(i)
      return
    }
    if (drawer) closeDrawer()
    onNavigate(s)
    scrollPage(0)
  }
  // Folding the sidebar moves the page at once (padding, so it lays out once, not every frame), then slides the
  // page from where it was to where it now is, on the sidebar's own curve and timing (a panel on the drawer curve),
  // so the two travel together. A fold asked for mid-way turns the page around from where it is drawn, as the
  // sidebar's own transition does. From the keyboard ([) all of it happens at once.
  const shell = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(sidebarOpen)
  const slide = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    if (wasOpen.current === sidebarOpen) return
    wasOpen.current = sidebarOpen
    const el = page.current
    const main = el?.parentElement
    if (phone || !el || !main || reducedMotion()) return
    if (byKeyboard()) {
      slide.current?.cancel()
      slide.current = null
      const root = shell.current
      root?.setAttribute('data-instant', '')
      void root?.offsetWidth
      root?.removeAttribute('data-instant')
      return
    }
    const max = parseFloat(getComputedStyle(el).maxWidth) || Infinity
    // A page narrower than the window sits centred, so it moves half the sidebar's width, not all of it.
    const left = (pad: number) => pad + Math.max(0, (main.clientWidth - pad - max) / 2)
    const dx = left(sidebarOpen ? 0 : 220) - left(sidebarOpen ? 220 : 0)
    // Where the page is drawn now, if it is still sliding from the last fold: read before that slide is cancelled.
    const prev = slide.current
    const drawn = prev && prev.playState === 'running' ? new DOMMatrix(getComputedStyle(el).transform).m41 : 0
    prev?.cancel()
    slide.current = null
    const from = dx + drawn
    if (Math.abs(from) < 0.5) return
    slide.current = el.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: motionMs('panel'), easing: motionToken('ease-drawer') })
  }, [sidebarOpen, phone])
  const leagueName = leagues.find((l) => l.id === leagueId)?.name

  return (
    // Page headers read data-sidebar to leave room for the show-sidebar button when the sidebar is folded.
    <div ref={shell} className="ff min-h-dvh bg-ff-bg text-ff-text" data-sidebar={sidebarOpen ? 'open' : 'closed'}>
      {/* Desktop sidebar. Folded, it slides off to the left and leaves the tab order. */}
      <aside
        inert={!sidebarOpen}
        className={cx(
          'fixed inset-y-0 left-0 z-30 hidden w-[calc(220px+env(safe-area-inset-left))] border-r border-ff-line bg-ff-panel pl-[env(safe-area-inset-left)] ff-fold-x motion-safe:transition-transform motion-safe:duration-ff-panel motion-safe:ease-ff-drawer md:block',
          !sidebarOpen && '-translate-x-full',
        )}
      >
        <SidebarBody {...props} onNavigate={navigate} tourKey={tourKey} clearToggle={!!onSidebar && !props.tour} />
      </aside>
      {/* The toggle is fixed over the sidebar's header row and the page's, so it stays put as the sidebar goes. */}
      {onSidebar && !props.tour && (
        <div className="fixed inset-s-0 top-0 z-40 hidden h-11 items-center pl-[calc(8px+env(safe-area-inset-left))] md:flex">
          <SidebarToggle open={sidebarOpen} onClick={() => onSidebar(!sidebarOpen)} />
        </div>
      )}
      {props.tour && props.onTourEnd && <Tour step={tourStep} setStep={setTourStep} onClose={endTour} phone={phone} playoffs={props.tourPlayoffs} />}

      {/* The sync's one live region, always in the page so a change of its text is announced: the sidebar's and the
          phone top bar's marks are for the eye. */}
      <div role="status" className="sr-only" data-sync-status="">
        {loading ? 'Syncing' : ''}
      </div>

      {/* Phone top bar */}
      {/* Shown only while a sheet holds the page under Safari's toolbar (scrollLock): Safari tints the status bar from it. */}
      <div aria-hidden className="ff-sbtint md:hidden" />
      {/* Pan-y: a sideways drag on it is the drawer's (pullDrawer), never the page's. Its words are the bar's, not text
          to copy: a press held before a drag never starts a selection. */}
      <header ref={topBar} data-ff-pin="" className="fixed inset-x-0 top-0 z-30 flex touch-pan-y touch-pinch-zoom select-none h-(--ff-top) items-center border-b border-ff-line bg-ff-panel/95 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur-sm md:hidden">
        <button
          onClick={() => {
            setHeld(false)
            setDrawer(true)
          }}
          className="flex h-full min-w-11 items-center justify-center border-e border-ff-line px-3 text-ff-text2" aria-label="Open menu">
          <PanelIcon />
        </button>
        <div className="min-w-0 flex-1 px-3 leading-tight">
          <div className="truncate text-15 font-medium">{bar ? bar.title : sectionLabel(section)}</div>
          {/* A load in flight takes the second line for as long as it runs; Reload itself is in the drawer, by Settings.
              Seen only: the shell's one status region below says it to screen readers. */}
          {props.boot != null || loading ? (
            <div aria-hidden title={props.progress} className="flex min-w-0 items-center gap-1.5 font-mono text-10.5 text-ff-muted">
              <span aria-hidden className="ff-pulse size-1.5 shrink-0 bg-ff-warn" />
              <span className="min-w-0 truncate">{props.boot ?? 'Syncing'}</span>
            </div>
          ) : (
            // Always two lines, so the title never re-centres when the league's name (or a sync) fills the second.
            <div className="truncate font-mono text-10.5 text-ff-muted">{(bar ? bar.sub : leagueName) || ' '}</div>
          )}
        </div>
        {/* A page's control here is at least 44px across for a thumb, however narrow its icon. */}
        <div ref={setBarActions} className="flex h-full empty:hidden [&_button]:min-w-11" />
        {props.assistant}
      </header>

      {/* Phone drawer: swipe it left to close, like any native sheet. */}
      {drawer && phone && (
        <div>
          <SwipeSheet
            ref={drawerSheet}
            side="left"
            held={held}
            className="z-40"
            onDismissed={() => {
              setDrawer(false)
              setHeld(false)
            }}
            backdropClassName="bg-black/60"
            panelProps={{ role: 'dialog', 'aria-label': 'Menu' }}
            // Full height from the notch to the home indicator: its brand row and its foot pad clear of both, and in
            // landscape it widens by the left inset so the rows keep their width, as the desktop sidebar does.
            panelClassName="ff-drawer h-full select-none w-[calc(86vw+env(safe-area-inset-left,0px))] max-w-[calc(320px+env(safe-area-inset-left,0px))] shrink-0 border-r border-ff-line bg-ff-panel pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)]"
          >
            <SidebarBody {...props} onNavigate={navigate} onClose={closeDrawerSteady} />
          </SwipeSheet>
        </div>
      )}

      <main className={cx('max-w-full overflow-x-clip pt-(--ff-top) md:pt-0', sidebarOpen && 'md:pl-[calc(220px+env(safe-area-inset-left))]')}>
        <PhoneBarContext.Provider value={setBar}>
          <PhoneBarActionsContext.Provider value={phone ? barActions : null}>
            {/* flow-root: a first block's top margin stays inside, so this box sits in one place whatever page (or
                outline) fills it, and a swap of page never reads as the page moving. */}
            <div ref={page} data-page="" className={cx('ff-gutter flow-root', section === 'gm' ? 'pb-[calc(env(safe-area-inset-bottom)+10px)] md:pb-2' : 'pb-[calc(env(safe-area-inset-bottom)+32px)] md:pb-12')}>{children}</div>
          </PhoneBarActionsContext.Provider>
        </PhoneBarContext.Provider>
      </main>

    </div>
  )
}

export default Shell
