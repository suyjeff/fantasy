import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import Head from 'next/head'
import { MONKE } from './brand'
import dynamic from 'next/dynamic'
import { TOUR } from './tourSteps'
import { fallback, retryOnce } from './lazyLoad'
import { ChevronIcon, CloseIcon, GearIcon, PanelIcon, ReloadIcon, Sparkle } from './icons'
import SwipeSheet, { type SwipeSheetHandle } from './SwipeSheet'
import { lockScroll, scrollPage } from './scrollLock'
import { Avatar, Dropdown, PhoneBarActionsContext, PhoneBarContext, byKeyboard, cx, motionMs, motionToken, reducedMotion, shortcutLabel, usePhone, type PhoneBarSlot } from './ui'

/** The tour runs on a first visit and when asked for: its own chunk, with its diagrams, fetched in idle time once
 *  the league is up (preloadTour, pages/index). */
const loadTour = retryOnce(() => import('./Tour'))
export const preloadTour = () => loadTour().catch(() => {})
const Tour = dynamic(loadTour, { loading: fallback() })

export const SECTION_KEYS = ['dash', 'slate', 'trades', 'me', 'waivers', 'teams', 'playoffs', 'players', 'monke', 'model', 'gm'] as const
export type SectionKey = (typeof SECTION_KEYS)[number]

type Group = 'Overview' | 'Your team' | 'League' | 'Engine'
type Section = { key: SectionKey; label: string; short: string; group: Group }

/** Order is the register: an entry's place is also its keyboard shortcut (1–9, then 0 for the tenth). */
export const SECTIONS: Section[] = [
  { key: 'dash', label: 'Dashboard', short: 'Dash', group: 'Overview' },
  { key: 'slate', label: 'Gameday', short: 'Gameday', group: 'Overview' },
  { key: 'trades', label: 'Trades', short: 'Trades', group: 'Your team' },
  { key: 'me', label: 'My team', short: 'Team', group: 'Your team' },
  { key: 'waivers', label: 'Waivers', short: 'Waivers', group: 'Your team' },
  { key: 'teams', label: 'Teams', short: 'Teams', group: 'League' },
  { key: 'playoffs', label: 'Playoffs', short: 'Playoffs', group: 'League' },
  { key: 'players', label: 'Players', short: 'Players', group: 'League' },
  { key: 'monke', label: 'M.O.N.K.E.', short: 'MONKE', group: 'Engine' },
  { key: 'model', label: 'Tuning', short: 'Tuning', group: 'Engine' },
  // Last in the register, so it takes no number; its key is G. It is listed with your team.
  { key: 'gm', label: 'Assistant GM', short: 'GM', group: 'Your team' },
]
const GROUPS: Group[] = ['Overview', 'Your team', 'League', 'Engine']

/**
 * Old addresses of pages that moved, to where they went: Matchups became a Gameday tab, and Power Rank and the
 * teams list became the Teams page (its first tab is the Power Rank). `?reveal=N#power` share links land through
 * this too. Returns the new path, or null for one that has not moved.
 */
export const routeAlias = ([head, sub, ...rest]: string[]): string | null => {
  if (head === 'matchup') return 'slate/week'
  if (head === 'matchups') return 'slate/matchups'
  if (head === 'power') return sub === 'odds' ? 'playoffs' : sub ? ['teams', sub, ...rest].join('/') : 'teams'
  // Waivers moved out of My team into their own section.
  if (head === 'me' && sub === 'waivers') return 'waivers/available'
  return null
}

/**
 * Where a link given as a path ("teams/standings", from an Assistant GM answer) opens: its section and tab, through
 * routeAlias for a page that has moved since the link was made. Null for a path to no page.
 */
export const gotoTarget = (view: string): { section: SectionKey; sub: string | null } | null => {
  const [section, sub] = (routeAlias(view.split('/')) ?? view).split('/')
  return (SECTION_KEYS as readonly string[]).includes(section) ? { section: section as SectionKey, sub: sub || null } : null
}

/** A section's name. */
export const sectionLabel = (key: SectionKey) => SECTIONS.find((s) => s.key === key)?.label

export { MONKE }

/** A section's keyboard shortcut: 1–9 for the first nine, 0 for the tenth, G for Assistant GM; null past the tenth. */
export const sectionCode = (key: SectionKey): string | null => {
  if (key === 'gm') return 'G'
  const i = SECTIONS.findIndex((s) => s.key === key) + 1
  return i <= 9 ? String(i) : i === 10 ? '0' : null
}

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
export const Brand = () => <span className="text-[14px] font-semibold tracking-[-0.01em] text-ff-text">Fantasy</span>

/** One button that never moves: the sidebar slides under it, and the icon only shades or clears its sidebar side. */
const SidebarToggle = ({ open, onClick, className }: { open: boolean; onClick: () => void; className?: string }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={open ? 'Hide sidebar' : 'Show sidebar'}
    aria-keyshortcuts="["
    title={`${open ? 'Hide' : 'Show'} sidebar ([)`}
    className={cx('flex size-ctl-sm items-center justify-center text-ff-muted/60 transition-colors hover:bg-ff-raised hover:text-ff-text2', className)}
  >
    <PanelIcon open={open} />
  </button>
)

/** Document head for every fantasy screen. */
export const FantasyHead = ({ title }: { title: string }) => (
  <Head>
    <title>{title}</title>
    <meta name="viewport" content="initial-scale=1.0, width=device-width, viewport-fit=cover, interactive-widget=resizes-content" />
    <meta name="robots" content="noindex" />
    {/* The default theme's top bar, until the chosen theme is known (useTheme then sets its own tag). */}
    <meta key="theme-dark" name="theme-color" content="#111114" media="(prefers-color-scheme: dark)" />
    <meta key="theme-light" name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
    {/* The football mark: SVG where the browser takes it, a 32px PNG where not, and a 180px one for a home screen. */}
    <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png" />
    <link rel="icon" href="/favicon.svg" sizes="any" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    {/* A plain link to the app unfurls to the weekly Power Rank card; a shared ranking's own link has its own (workers/grades). */}
    <meta key="og:type" property="og:type" content="website" />
    <meta key="og:site_name" property="og:site_name" content="sujeff.com / Fantasy" />
    <meta key="og:title" property="og:title" content="Weekly Power Rank" />
    <meta key="og:description" property="og:description" content="Your fantasy league, ranked and explained. A new Power Rank every Tuesday at 6 AM ET." />
    <meta key="og:url" property="og:url" content="https://ff.sujeff.com" />
    <meta key="og:image" property="og:image" content="https://ff.sujeff.com/og.png" />
    <meta key="og:image:type" property="og:image:type" content="image/png" />
    <meta key="og:image:width" property="og:image:width" content="1200" />
    <meta key="og:image:height" property="og:image:height" content="630" />
    <meta key="og:image:alt" property="og:image:alt" content="Weekly Power Rank: your league, ranked and explained. New ranking every Tuesday, 6 AM ET." />
    <meta key="twitter:card" name="twitter:card" content="summary_large_image" />
    <meta key="twitter:title" name="twitter:title" content="Weekly Power Rank" />
    <meta key="twitter:description" name="twitter:description" content="Your fantasy league, ranked and explained. A new Power Rank every Tuesday at 6 AM ET." />
    <meta key="twitter:image" name="twitter:image" content="https://ff.sujeff.com/og.png" />
  </Head>
)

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
    <div className={cx('flex h-11 shrink-0 items-center justify-between border-b border-ff-line pr-2', clearToggle ? 'pl-11' : 'pl-3')}>
      <Brand />
      <span className="flex items-center gap-1">
        {/* A reload in flight shows here; at rest the header stays clear (the last sync is in Settings › Data). Seen
            only: the shell's one status region says it to screen readers. */}
        {loading && (
          <span aria-hidden title={progress} className="flex items-center gap-1.5 px-1 font-mono text-[10px] uppercase tracking-[0.1em] text-ff-muted">
            <span aria-hidden className="ff-pulse h-1.5 w-1.5 bg-ff-warn" />
            Syncing
          </span>
        )}
        {onClose && (
          // A cross, not "ESC": the drawer opens on phones, which have no Escape key. The key is in the tooltip.
          <button onClick={onClose} className="-mr-1 flex size-ctl-lg items-center justify-center text-ff-muted hover:bg-ff-raised hover:text-ff-text md:mr-0" aria-label="Close menu" title="Close (Esc)">
            <CloseIcon size={14} />
          </button>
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
        menuClassName="!left-2 !right-2 !min-w-0"
        buttonClassName="block hover:bg-ff-raised"
        renderButton={(cur, open) => (
          <span className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span className="min-w-0">
              <span className="ff-label block">League</span>
              <span className="mt-0.5 block truncate text-[13px] font-medium text-ff-text">{cur?.label ?? '—'}</span>
              {/* Held while the league loads, so the rows below never move when it lands. */}
              <span className="block truncate font-mono text-[10.5px] text-ff-muted">{leagueMeta ?? '\u00a0'}</span>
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
          'flex h-11 w-full items-center gap-2 border bg-ff-sunken px-2 text-left md:h-7 text-[12px] text-ff-muted hover:border-ff-line2 hover:text-ff-text2',
          !onSearch && 'invisible',
          tourKey === 'finish' ? 'border-ff-accent text-ff-text2' : 'border-ff-line',
        )}
        aria-keyshortcuts="Meta+K Control+K"
      >
        <ChevronIcon dir="right" size={10} className="text-ff-accent" />
        <span className="flex-1">Jump to…</span>
        <kbd className="font-mono text-[10px] max-md:hidden">{shortcutLabel()}</kbd>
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
                  'group flex h-11 w-full items-center gap-3 px-3 text-left text-[14px] transition-colors md:h-7 md:text-[13px]',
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
                  <kbd className="hidden h-[18px] min-w-[18px] items-center justify-center border border-ff-line px-1 font-mono text-[10px] text-ff-muted md:inline-flex md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100">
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
          title="Open your team's page"
          className="group/me flex min-w-0 flex-1 items-center gap-2.5 pl-3 pr-2 text-left transition-colors hover:bg-ff-raised focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent"
        >
          <FootWho me={me} />
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-3 pr-2">
          {me ? <FootWho me={me} /> : <span className="min-w-0 truncate font-mono text-[11px] text-ff-muted">{account}</span>}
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
          className="flex w-14 shrink-0 items-center justify-center border-l border-ff-line text-ff-text2 transition-colors hover:bg-ff-raised hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent disabled:text-ff-muted"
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
        className="flex w-14 shrink-0 items-center justify-center text-ff-text2 transition-colors hover:bg-ff-raised hover:text-ff-text focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ff-accent md:w-12"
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
      <span className="block truncate text-[13px] font-medium text-ff-text">{me.name}</span>
      {me.line && <span className="num block truncate font-mono text-[10.5px] text-ff-muted">{me.line}</span>}
    </span>
  </>
)

/** A drag on the phone's top bar, from first touch: undecided, then the drawer's (`dx` shown so far), then let go. */
type Pull = { x0: number; y0: number; state: 'wait' | 'drag' | 'let-go'; dx: number; v: number; trail: { x: number; t: number }[]; opened: boolean }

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

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  // An open dropdown takes letters and digits for type-ahead.
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable || t.getAttribute('aria-expanded') === 'true')
}

const Shell = (props: ShellProps) => {
  const { section, onNavigate, children, title, loading, onRefresh, leagues, leagueId, onSidebar } = props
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
  // The same function every render, for the drawer's cards (memoized, components/playoffs/SideCards).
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
    <div ref={shell} className="ff group/shell min-h-dvh bg-ff-bg text-ff-text antialiased" data-sidebar={sidebarOpen ? 'open' : 'closed'}>
      <FantasyHead title={title} />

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
        <div className="fixed left-0 top-0 z-40 hidden h-11 items-center pl-[calc(8px+env(safe-area-inset-left))] md:flex">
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
      <header ref={topBar} data-ff-pin="" className="fixed inset-x-0 top-0 z-30 flex touch-pan-y touch-pinch-zoom select-none h-[var(--ff-top)] items-center border-b border-ff-line bg-ff-panel/95 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <button
          onClick={() => {
            setHeld(false)
            setDrawer(true)
          }}
          className="flex h-full min-w-11 items-center justify-center border-r border-ff-line px-3 text-ff-text2" aria-label="Open menu">
          <PanelIcon />
        </button>
        <div className="min-w-0 flex-1 px-3 leading-tight">
          <div className="truncate text-[15px] font-medium">{bar ? bar.title : sectionLabel(section)}</div>
          {/* A load in flight takes the second line for as long as it runs; Reload itself is in the drawer, by Settings.
              Seen only: the shell's one status region below says it to screen readers. */}
          {props.boot != null || loading ? (
            <div aria-hidden title={props.progress} className="flex min-w-0 items-center gap-1.5 font-mono text-[10.5px] text-ff-muted">
              <span aria-hidden className="ff-pulse h-1.5 w-1.5 shrink-0 bg-ff-warn" />
              <span className="min-w-0 truncate">{props.boot ?? 'Syncing'}</span>
            </div>
          ) : (
            // Always two lines, so the title never re-centres when the league's name (or a sync) fills the second.
            <div className="truncate font-mono text-[10.5px] text-ff-muted">{(bar ? bar.sub : leagueName) || ' '}</div>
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

      <main className={cx('max-w-full overflow-x-clip pt-[var(--ff-top)] md:pt-0', sidebarOpen && 'md:pl-[calc(220px+env(safe-area-inset-left))]')}>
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
