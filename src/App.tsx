import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { FantasyCtx } from '@/shared/store/fantasy'
import { appStore, backSheet, closeSettings, closeSheet, leaveSettings, openSettings, router, setPalette, setPrefs, setSettingsTab, sheetApi, useApp, type LoadState } from '@/shared/store/appStore'
import { PREFS_KEY, loadPrefs, type Prefs } from '@/shared/store/prefs'
import { TradeDockProvider, preloadTradeBuilder } from '@/features/trades/TradeDock'
import Shell, { preloadTour, sectionLabel, type SectionKey } from '@/shared/shell/Shell'
import { SITE } from '@/shared/shell/brand'
import { byKeyboard, cx, motionMs, motionToken, reducedMotion, PageTrailContext } from '@/shared/ds'
import DashboardView from '@/features/dashboard/DashboardView'
import type { OnboardResult } from '@/features/onboarding/Onboarding'
import { READOUT } from '@/features/model/modelTabs'
import type { TradeView } from '@/engine/tradeView'
import type { BracketLayout } from '@/engine/bracketView'
import { isPlayoffMode } from '@/engine/playoffMode'
import { managerTerms, type AcceptRead } from '@/engine/behavior'
import { applyLessons, ideaKey, learn, loadGrades, saveGrades, type GradeRecord, type Grades } from '@/engine/grades'
import { useSharedPrior, type SharedPrior } from '@/data/sharedGrades'
import type { TradeIdea } from '@/engine/trades'
import { applyAdjustments, liveAdjustments, loadAdjustments, saveAdjustments, type Adjustment, type Adjustments } from '@/engine/adjust'
import { withWeights } from '@/engine/analysis'
import { preloadEngine } from '@/engine/engineClient'
import { useEngine } from '@/engine/useEngine'
import type { PowerWeights } from '@/engine/power'
import { purgeStaleCache } from '@/data/sleeper'
import { shallow } from '@/shared/store/store'
import { whenIdle } from '@/shared/lib/idle'
import { LoadFailed, dynamic, fallback, retryOnce } from '@/shared/shell/lazyLoad'
import { sharePlayoffs } from '@/shared/hooks/usePlayoffs'
import { writeStored } from '@/shared/lib/storage'
import { OUTCOME_MS, haptic } from '@/shared/lib/haptics'
import { feedback } from '@/shared/lib/feedback'
import { sound } from '@/shared/lib/sound'
import { subscribeColumnEnter } from '@/shared/shell/StickyScroll'
import { patchLoads, providerName, useLeagueData, type LoadOptions } from '@/data/useLeagueData'
import { setReportScrub } from '@/shared/lib/report'
import type { ModelConfig } from '@/engine/war'
import type { Scheme } from '@/shared/lib/themes'
import { type Density } from '@/shared/ui/ThemePicker'
import { isSettingsTab } from '@/shared/shell/settingsTabs'
import { useTheme } from '@/shared/hooks/useTheme'
import { PlayoffNavFlair, SidebarCards } from '@/features/playoffs/SideCards'
import { useReveal } from '@/shared/hooks/useReveal'
import { useDeepLink } from '@/shared/hooks/useDeepLink'
import DeepLinkNote from '@/app/DeepLinkNote'
import UpdateNote, { useUpdate } from '@/shared/shell/UpdateNote'
import { preloadTradeShare } from '@/features/share/TradeShareButton'
import { AsgmProvider } from '@/features/assistant/AsgmProvider'
import { AsgmHost, AsgmRoute, preloadAsgmChat } from '@/features/assistant/AsgmHost'
import { AsgmHeaderButton, AsgmTopBarButton } from '@/features/assistant/AsgmButtons'

// The page's state lives in a store (src/shared/store/appStore) that components read by slice. This file wires it: the
// league's load and build (LeagueSync, which draws nothing), the shell, the section showing, and what opens over it
// (the sheet, Settings, the palette), each a small reader of its own slice so opening one re-renders only it.

// Every page but the dashboard is its own chunk, fetched in idle time once the league is up (preloadViews).
type Outline = { tabs?: boolean; row?: boolean }
/**
 * A page's outline while its code or the league loads, on the page's own rhythm so nothing moves when it lands: the
 * header's rows (the title row from md; `tabs`: its tab strip; `row`: a phone's action row under the tabs),
 * then four blocks. `note` is the league's load in words, set in the title row (on a phone, in the tab strip; the top
 * bar says it where a page has neither).
 */
const ViewLoading = ({ tabs = true, row = false, note }: Outline & { note?: string }) => {
  const mark = note != null && (
    <>
      <span className="ff-pulse size-1.5 shrink-0 bg-ff-warn" />
      <span className="ff-caret min-w-0 truncate">{note}</span>
    </>
  )
  return (
    <div aria-hidden>
      <div className="ff-bleed ff-gutter hidden h-11 items-center gap-2.5 border-b border-ff-line font-mono text-11.5 text-ff-muted md:flex">{mark}</div>
      {tabs && (
        <div className="ff-bleed ff-gutter flex h-11 items-center gap-2.5 font-mono text-11.5 text-ff-muted shadow-[inset_0_-1px_0_rgb(var(--ff-line))] md:h-9 md:*:hidden">{mark}</div>
      )}
      {row && <div className="h-10 md:hidden" />}
      <div className="ff-page-body ff-grid-gap grid lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="ff-breathe h-56 border border-ff-line bg-ff-panel" />
        ))}
      </div>
    </div>
  )
}
/**
 * Whether the Playoffs page is in its playoff-weeks form, whose header adds a phone row (the round and week). Known
 * once the league is in; before that, as it was last time (kept across visits), so the first frame has the right shape.
 */
const PO_LIVE_KEY = 'ff:outline:playoffs-live'
let playoffsLive = (() => {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(PO_LIVE_KEY) === '1'
  } catch {
    return false
  }
})()
/** Each page's header, for its outline: tabs unless it has none, and a phone row under them where it has one. */
const OUTLINE: Record<SectionKey, Outline> = {
  dash: { tabs: false },
  slate: { row: true },
  trades: {},
  me: {},
  waivers: {},
  startsit: {},
  teams: {},
  playoffs: {}, // and a row in playoff weeks: outlineOf
  players: { tabs: false },
  monke: {},
  model: {},
  gm: { tabs: false },
}
const outlineOf = (s: SectionKey): Outline => (s === 'playoffs' ? { row: playoffsLive } : OUTLINE[s])
const VIEW_LOADERS: (() => Promise<unknown>)[] = []
/** A page's chunk, listed for preloadViews; `outline` is its header's shape for ViewLoading. */
const lazy = <P extends object>(raw: () => Promise<{ default: React.ComponentType<P> }>, outline: Outline | (() => Outline) | null = {}) => {
  const load = retryOnce(raw)
  VIEW_LOADERS.push(load)
  // Memoized: a page re-renders for its own props and the league, not for every change on the page around it (a
  // sheet, the palette, Settings), so the props handed to it below are kept steady.
  return React.memo(dynamic(load, { loading: fallback(outline ? () => <ViewLoading {...(typeof outline === 'function' ? outline() : outline)} /> : undefined, { inline: !!outline }) }))
}
const MeView = lazy(() => import('@/features/me/MeView'))
const PlayoffsView = lazy(() => import('@/features/playoffs/PlayoffsView'), () => outlineOf('playoffs'))
const SlateView = lazy(() => import('@/features/matchups/SlateView'), OUTLINE.slate)
const PlayersView = lazy(() => import('@/features/players/PlayersView'), OUTLINE.players)
const PowerView = lazy(() => import('@/features/power/PowerView'))
const TeamsView = lazy(() => import('@/features/teams/TeamsView'))
const WaiversView = lazy(() => import('@/features/waivers/WaiversView'))
const StartSitView = lazy(() => import('@/features/startsit/StartSitView'))
const TradesView = lazy(() => import('@/features/trades/TradesView'))
const AsgmPage = lazy(() => import('@/features/assistant/AsgmPage'), OUTLINE.gm)
const loadPalette = retryOnce(() => import('@/features/palette/CommandPalette'))
const CommandPalette = lazy(loadPalette, null)
const ModelView = lazy(() => import('@/features/model/ModelView'))
const Dashboard = React.memo(DashboardView)

// What only shows on an interaction (a sheet, the trade builder, a share, the weekly reveal, Settings) or for a first
// visit (onboarding) is its own chunk, kept out of the page's first load. Each comes in during idle time once the
// league is drawn (preloadViews, first in line) and at once on the first touch, pointer or key (preloadOnIntent), so
// opening one never waits on the network. Each draws nothing while it loads: they all open over the page. A chunk
// that will not load (tried twice: retryOnce) says so, with a way to reload (src/shared/shell/lazyLoad).
const loadSheets = retryOnce(() => import('@/app/SheetHost'))
const SheetHost = dynamic(loadSheets, { loading: fallback() })
const loadSettings = retryOnce(() => import('@/features/settings/Settings'))
const Settings = dynamic(loadSettings, { loading: fallback() })
const loadReveal = retryOnce(() => import('@/features/power/PowerReveal'))
const PowerReveal = dynamic(loadReveal, { loading: fallback() })
const SharedTradeOpener = dynamic(retryOnce(() => import('@/features/trades/SharedTradeOpener')), { loading: fallback() })
// Until the form's code is in, the same blank page as before prefs are read. Preloaded too: Settings' "Switch user"
// brings it back.
const loadOnboarding = retryOnce(() => import('@/features/onboarding/Onboarding'))
const Onboarding = dynamic(loadOnboarding, { loading: ({ error }) => <div className="ff min-h-dvh bg-ff-bg pt-[30dvh]">{error && <LoadFailed inline />}</div> })
/** The interaction chunks, most used first. */
const INTERACTIONS: (() => Promise<unknown>)[] = [loadSheets, preloadTradeBuilder, loadPalette, preloadAsgmChat, preloadTradeShare, loadSettings, loadReveal, preloadTour, loadOnboarding]
let intentArmed = false
/** The first touch, pointer or key on the page fetches the sheet's chunk (and the builder's) at once, not in idle time. */
const preloadOnIntent = () => {
  if (intentArmed || typeof window === 'undefined') return
  intentArmed = true
  const go = () => {
    for (const t of ['pointerdown', 'pointerover', 'keydown', 'focusin'] as const) window.removeEventListener(t, go, true)
    void loadSheets().catch(() => {})
    void preloadTradeBuilder()
  }
  for (const t of ['pointerdown', 'pointerover', 'keydown', 'focusin'] as const) window.addEventListener(t, go, { capture: true, passive: true })
}
let viewsPreloaded = false
const preloadViews = () => {
  if (viewsPreloaded) return
  viewsPreloaded = true
  const all = [...INTERACTIONS, ...VIEW_LOADERS]
  const next = (i: number) => {
    if (i < all.length) whenIdle(() => void all[i]().catch(() => {}).finally(() => next(i + 1)), 4000)
  }
  next(0)
}

/** The same object while its contents are the same: a fetch that brings back what is already here changes nothing. */
const useSame = <T,>(x: T): T => {
  const kept = useRef<{ raw: T; x: T; key: string } | null>(null)
  const k = kept.current
  if (k && k.raw === x) return k.x
  const key = x == null ? String(x) : JSON.stringify(x)
  kept.current = { raw: x, x: k && k.key === key ? k.x : x, key }
  return kept.current.x
}

export type { Prefs } from '@/shared/store/prefs'

const TOUR_KEY = 'ff:tour:v1'
/** Per league and season, the latest power-rank week whose sidebar card was put away. */
const CARD_KEY = (league: string) => `ff:revealcard:${league}`
const readCardWeek = (league: string | null) => {
  // -1: never put away, so even a card for the season's first week (no reveal yet, one on its way) shows.
  if (!league) return -1
  try {
    const v = window.localStorage.getItem(CARD_KEY(league))
    return v == null ? -1 : Number(v) || 0
  } catch {
    return -1
  }
}
/** Palette commands that leave an open Settings dialog where it is: appearance, reload, and Settings itself. */
const KEEPS_SETTINGS = /^(?:(?:theme|scheme|density|settings):.+|reload|go:settings)$/
/** Palette commands that open another modal (the tour, a player sheet, the trade builder or a trade, the reveal). */
const OPENS_MODAL = /^(?:tour|reveal|build|player:.+|trade:.+)$/

/** `#settings` or `#settings/appearance`: a link that opens the settings dialog. */
const SETTINGS_HASH = /^#\/?settings(?:\/([a-z]+))?$/

// A load that fails after it was asked for (Reload, or a setting that loads again: another league, season or
// horizon) knocks, and one that works says so softly; the first load and the background ones, which nothing asked
// for, stay silent. src/shared/lib/feedback further keeps it to a load an input asked for.
let askedAt = -Infinity
let reloadLeague = () => {}
const reload = () => {
  askedAt = performance.now()
  reloadLeague()
}
/** Your settings. Only a change that loads the league again is a load asked for (askedAt); a theme or a view is not. */
const update = (patch: Partial<Prefs>) => {
  if (patchLoads(patch)) askedAt = performance.now()
  setPrefs(patch)
}
const go = (s: SectionKey, sub?: string | null) => router.go(s, sub ?? undefined)
const closePalette = () => setPalette(false)
const onTeamPage = (id: number | null) => router.go('teams', id == null ? null : String(id), { page: appStore.get().route.page })

/**
 * The league for the page: its load, your nudges laid on it, the model build off the main thread (useEngine), the
 * power weights, the playoffs and your trade grades, written to the store for every view to read by slice. It draws
 * nothing, so a nudge or a load's progress re-renders this and whatever reads what changed, not the page.
 */
const LeagueSync = () => {
  const prefs = useApp((s) => s.prefs)
  // Nothing loads until a username is confirmed. Once one has been this
  // session, reopening the form (switch) keeps the current data live, so
  // backing out of it costs nothing.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (prefs?.onboarded) setReady(true)
  }, [prefs?.onboarded])
  const opts = useMemo<LoadOptions | null>(() => {
    if (!prefs || !ready) return null
    const common = { season: prefs.season, horizon: prefs.horizon, playoffWeight: prefs.playoffWeight }
    return prefs.provider === 'espn' && prefs.espnLeagueId
      ? { ...common, provider: 'espn', leagueId: prefs.espnLeagueId, teamId: prefs.espnTeamId }
      : { ...common, provider: 'sleeper', username: prefs.username, leagueId: prefs.leagueId }
  }, [ready, prefs?.provider, prefs?.username, prefs?.leagueId, prefs?.espnLeagueId, prefs?.espnTeamId, prefs?.season, prefs?.horizon, prefs?.playoffWeight]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: loaded, error, loading, progress, reload: reloadData } = useLeagueData(opts)
  useLayoutEffect(() => {
    reloadLeague = reloadData
  }, [reloadData])
  // Error reports (src/shared/lib/report) leave this league's names out.
  useEffect(() => {
    if (loaded) setReportScrub([loaded.league.name, ...loaded.leagues.map((l) => l.name), ...[loaded.me, ...loaded.users].flatMap((u) => [u.username, u.display_name, u.metadata?.team_name])])
  }, [loaded])
  useEffect(() => {
    if (error && performance.now() - askedAt < OUTCOME_MS) feedback.error({ late: true })
  }, [error])
  const wasLoading = useRef(false)
  useEffect(() => {
    const done = wasLoading.current && !loading
    wasLoading.current = loading
    if (done && !error && performance.now() - askedAt < OUTCOME_MS) {
      askedAt = -Infinity
      feedback.done({ late: true })
    }
  }, [loading]) // eslint-disable-line react-hooks/exhaustive-deps
  // Your nudges for this league, applied to the data itself so every model downstream uses them.
  // Read in the same render the league arrives in, so no model is built with another league's reads.
  const leagueKey = loaded?.league.league_id ?? null
  const stored = useMemo(() => (leagueKey ? loadAdjustments(leagueKey) : {}), [leagueKey])
  const [edited, setEdited] = useState<{ key: string | null; adj: Adjustments } | null>(null)
  const adj = edited && edited.key === leagueKey ? edited.adj : stored
  const firstWeek = loaded?.horizon[0]?.week ?? null
  const live = useMemo(() => liveAdjustments(adj, firstWeek), [adj, firstWeek])
  const nudged = useMemo(() => (loaded ? applyAdjustments(loaded, live) : null), [loaded, live])
  const adjust = useMemo(
    () => ({
      all: live,
      week: firstWeek,
      set: (id: string, a: Adjustment | null) => {
        const next = { ...live }
        if (a && a.pct) next[id] = a
        else delete next[id]
        if (leagueKey) saveAdjustments(leagueKey, next)
        setEdited({ key: leagueKey, adj: next })
      },
    }),
    [live, firstWeek, leagueKey],
  )
  // Your grades of suggested trades, per league, and what they teach the trade read.
  const storedGrades = useMemo(() => (leagueKey ? loadGrades(leagueKey) : {}), [leagueKey])
  const [editedGrades, setEditedGrades] = useState<{ key: string | null; g: Grades } | null>(null)
  const gradeMap = editedGrades && editedGrades.key === leagueKey ? editedGrades.g : storedGrades
  // Everyone else's grades in this league, when sharing is set up; null otherwise.
  // Kept as the same object when a fetch brings back what is already here, so the trade read is not worked out again.
  const sharedPrior: SharedPrior | null = useSame(useSharedPrior(leagueKey))
  // Everything but the composite ranking depends on the data and the value model;
  // weights only re-rank. Models and the trade search key on the core, so moving
  // a weight slider never reruns the season simulation or the backtest.
  // Your reads change the weeks ahead only: the history-based models (Elo, the backtest, league behaviour)
  // are built once from the league as loaded and kept when a read changes.
  // The Model › Tuning sliders apply on release, and what they set is deferred: the page answers at once with the
  // forecast it has. The build itself (a fresh analysis, the history and the season simulation) runs off the main
  // thread (src/engine/engine), and until it lands the page keeps drawing the last one with the league it was built for, so
  // the league drawn (`data`) and its models always go together.
  const model = useDeferredValue(prefs?.model)
  const weights = useDeferredValue(prefs?.weights)
  const drawn = useEngine(loaded, nudged, live, model)
  const data = drawn?.data ?? null
  const core = drawn?.core ?? null
  const models = drawn?.models ?? null
  const analysis = useMemo(() => (core && weights ? withWeights(core, weights) : null), [core, weights])
  // Keyed on the core, not the weighted analysis: the playoffs read no power ranking, so a weight slider never
  // reworks the bracket's odds.
  const playoffs = useMemo(() => (data && core && models ? sharePlayoffs(data, core, models) : null), [data, core, models])
  // Your grades, learned once the league's behaviour is known (a grade from an older read is re-taken against it).
  const grades = useMemo(() => {
    const players = loaded?.players ?? {}
    const posOf = (id: string) => players[id]?.pos
    const name = (id: string) => players[id]?.name ?? id
    // Who each manager is now, for grades from an older read (src/engine/grades gradedX).
    const behavior = models?.behavior
    const lessons = learn(gradeMap, posOf, sharedPrior, behavior ? (id) => managerTerms(behavior.teams[id]) : undefined)
    return {
      all: gradeMap,
      lessons,
      set: (idea: TradeIdea, rec: Omit<GradeRecord, 'partnerId' | 'give' | 'get' | 'at'> | null) => {
        const next = { ...gradeMap }
        const k = ideaKey(idea)
        if (rec) next[k] = { ...rec, partnerId: idea.partnerId, give: idea.give, get: idea.get, at: Date.now() }
        else delete next[k]
        if (leagueKey) saveGrades(leagueKey, next)
        setEditedGrades({ key: leagueKey, g: next })
      },
      apply: (read: AcceptRead, idea: TradeIdea) => applyLessons(read, idea, lessons, name, posOf),
    }
  }, [gradeMap, leagueKey, loaded?.players, sharedPrior, models?.behavior])
  // What every league view reads. A new object for any change in it, but each reader names the parts it reads
  // (src/shared/store/fantasy), so a nudge re-renders what shows nudges, not the ~160 components that read the league.
  const fantasy = useMemo<FantasyCtx | null>(
    () => (data && analysis && core && models && playoffs ? { data, analysis, core, models, playoffs, adjust, grades, go, ...sheetApi } : null),
    [data, analysis, core, models, playoffs, adjust, grades],
  )
  // When the league last arrived, for Settings › Data.
  // Taken in the render the league arrives in, rather than in an effect after it, which re-rendered the whole page.
  const loadedAt = useMemo(() => (loaded ? new Date() : null), [loaded])
  const drawnPrefs = useMemo(() => (weights && model ? { weights, model } : null), [weights, model])
  const hasLoaded = !!nudged
  const load = useMemo<LoadState>(() => ({ loading, progress, error, loaded: hasLoaded, loadedAt, drawn: drawnPrefs }), [loading, progress, error, hasLoaded, loadedAt, drawnPrefs])
  // Into the store before the browser paints: a reader (the page included) re-renders in the same frame.
  useLayoutEffect(() => appStore.set({ fantasy, load }), [fantasy, load])
  useEffect(() => closeSheet(), [leagueKey])
  return null
}

/** The detail sheet over whatever page you are on, re-rendering as its trail changes (and nothing else with it). */
const SheetLayer = () => {
  const stack = useApp((s) => s.sheets)
  return stack.length > 0 ? <SheetHost stack={stack} onBack={backSheet} onClose={closeSheet} /> : null
}

type SettingsProps = React.ComponentProps<typeof Settings>
/** Settings, over any page, re-rendering as it opens, closes and changes category. */
const SettingsLayer = (props: Omit<SettingsProps, 'tab' | 'onTab' | 'onClose' | 'reopen' | 'leave'>) => {
  const s = useApp((st) => st.settings)
  return s.tab ? <Settings tab={s.tab} onTab={setSettingsTab} onClose={closeSettings} reopen={s.ask} leave={s.leave} {...props} /> : null
}

type PaletteProps = React.ComponentProps<typeof CommandPalette>
/** The command palette, mounted from the first time it opens; ⌘K re-renders it alone. */
const PaletteLayer = (props: Omit<PaletteProps, 'open' | 'onClose'>) => {
  const p = useApp((s) => s.palette)
  return p.used ? <CommandPalette open={p.open} onClose={closePalette} {...props} /> : null
}

/** A section's tab and the page under it, read here so a change of tab re-renders the page showing, not the shell. */
const Routed = ({ children }: { children: (r: { sub: string | null; page: string | null }) => ReactNode }) => children(useApp((s) => s.route))
const RoutedAsgm = () => {
  const r = useApp((s) => s.route)
  return <AsgmRoute section={r.section} sub={r.sub} />
}

const FantasyPage = () => {
  const prefs = useApp((s) => s.prefs)
  const section = useApp((s) => s.route.section)
  // The league the page draws, without your nudges and grades (each reader of those takes them from the store).
  const league = useApp((s) => (s.fantasy ? { data: s.fantasy.data, analysis: s.fantasy.analysis, models: s.fantasy.models } : null), shallow)
  const { loading, progress, error, loaded, loadedAt, drawn } = useApp((s) => s.load)
  const data = league?.data ?? null
  const analysis = league?.analysis ?? null
  const models = league?.models ?? null
  useTheme(prefs?.theme, prefs?.scheme ?? 'system', prefs != null)
  // Density is one attribute on the root; styles/fantasy.css scales type and rows from it.
  useEffect(() => {
    if (!prefs) return
    document.documentElement.dataset.ffDensity = prefs.density
    return () => {
      delete document.documentElement.dataset.ffDensity
    }
  }, [prefs?.density]) // eslint-disable-line react-hooks/exhaustive-deps
  // Haptics follow the setting; a side-scrolled table's columns tick as a swipe brings them in (src/shared/lib/haptics decides
  // whether a finger is on that table, or its momentum still carries it).
  useEffect(() => {
    if (prefs) haptic.setEnabled(prefs.haptics !== false)
  }, [prefs?.haptics]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (prefs) sound.setEnabled(prefs.sound !== false)
  }, [prefs?.sound]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribeColumnEnter((e) => void haptic.column(e.scroller)), [])
  // The page scrolls vertically only: styles/fantasy.css locks the sideways axis on html/body while this class is set.
  useEffect(() => {
    document.documentElement.classList.add('ff-page')
    return () => document.documentElement.classList.remove('ff-page')
  }, [])

  // Settings is a dialog over the page, not a page. `#settings` (an old bookmark, or a link) opens it over whatever
  // was showing and puts that page's address back, so Back never lands on a settings route. The route follows the
  // address from here (src/shared/store/router.ts), after the last route that was not Settings' is kept track of.
  const lastRoute = useRef(appStore.get().route)
  useEffect(() => {
    const keep = () => {
      if (!SETTINGS_HASH.test(window.location.hash)) lastRoute.current = appStore.get().route
    }
    const unsubscribe = appStore.subscribe(keep)
    const unlisten = router.listen()
    keep()
    return () => {
      unlisten()
      unsubscribe()
    }
  }, [])
  useEffect(() => {
    const read = () => {
      const m = SETTINGS_HASH.exec(window.location.hash)
      if (!m) return
      openSettings(isSettingsTab(m[1]) ? m[1] : 'account')
      const r = lastRoute.current
      router.go(r.section, r.sub, { replace: true, page: r.page })
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  // The Model page split into M.O.N.K.E. (read-only) and Tuning; its read-only tabs moved over. (Other pages that
  // moved are routed by routeAlias, in Shell.)
  const toMonke = useApp((s) => (s.route.section === 'model' && s.route.sub && READOUT.includes(s.route.sub as (typeof READOUT)[number]) ? s.route.sub : null))
  useEffect(() => {
    if (toMonke) router.go('monke', toMonke, { replace: true })
  }, [toMonke])

  useEffect(() => {
    appStore.set({ prefs: loadPrefs() })
  }, [])
  useEffect(() => {
    if (!prefs) return
    writeStored(PREFS_KEY, JSON.stringify(prefs))
  }, [prefs])

  // The Playoffs outline follows the league's phase from here on, and the next visit starts from it.
  if (data) playoffsLive = isPlayoffMode(data)
  useEffect(() => {
    if (data) writeStored(PO_LIVE_KEY, isPlayoffMode(data) ? '1' : '0')
  }, [data])
  // What Assistant GM reads, and its button for every page header (kept steady, so headers don't re-render for it).
  const asgmLeague = useMemo(() => (data && analysis && models ? { data, analysis, models } : null), [data, analysis, models])
  const goGm = useCallback(() => router.go('gm'), [])
  const asgmTrail = useMemo(() => <AsgmHeaderButton />, [])

  // Cmd/Ctrl+K opens the command palette from anywhere, fields included; again closes it.
  // Only once the app is up: on the loader or onboarding there is nothing to jump to, and a press there must not open it later.
  const appUp = !!(league && prefs)
  const canPalette = useRef(appUp)
  canPalette.current = appUp
  useEffect(() => {
    if (!appUp) setPalette(false)
  }, [appUp])

  // The sheet's and the trade builder's code come in while the league itself loads (fetched and evaluated in a moment
  // the page spends waiting on the network anyway), so a tap on the first frame of the board opens one at once. The
  // model build's worker starts then too, so the league's first build does not wait on its script.
  useEffect(() => {
    if (!prefs?.onboarded) return
    preloadEngine()
    void loadSheets().catch(() => {})
    void preloadTradeBuilder()
  }, [prefs?.onboarded])
  // Once the league is drawn: the other pages' code, and old cache entries cleared, while nothing else is going on.
  useEffect(() => {
    if (!appUp) return
    preloadOnIntent()
    preloadViews()
    return whenIdle(purgeStaleCache, 5000)
  }, [appUp])

  // The tour runs on a first visit, once a league is up to point at; after that only when asked for.
  const [tour, setTour] = useState(false)
  useEffect(() => {
    if (!appUp) return
    try {
      if (!window.localStorage.getItem(TOUR_KEY)) setTour(true)
    } catch {
      // Storage blocked: skip it rather than show it on every visit.
    }
  }, [appUp])
  // The weekly power-rank reveal. It waits while the tour has the screen, and a first visit (which gets the tour)
  // does not also get last week's reveal on top of it.
  const [toured, setToured] = useState(false)
  useEffect(() => {
    if (tour) setToured(true)
  }, [tour])
  // The tour is about to start on this render's commit when it has never been seen: hold the reveal for it too.
  let tourDue = false
  try {
    tourDue = appUp && !window.localStorage.getItem(TOUR_KEY)
  } catch {
    // Storage blocked: the tour never starts by itself either.
  }
  // A shared Power Rank link: its league is selected once the visitor is through onboarding, then the week opens.
  const selectLeague = useCallback((id: string | null, season?: string | null) => setPrefs(season !== undefined ? { leagueId: id, season } : { leagueId: id }), [])
  const deepLink = useDeepLink({ onboarded: !!prefs?.onboarded, data, loading, selectLeague, leagueId: prefs?.leagueId ?? null, season: prefs?.season ?? null })
  const deep = useMemo(() => (deepLink.ready ? { week: deepLink.ready.week, finish: deepLink.finish } : null), [deepLink.ready?.week, deepLink.finish]) // eslint-disable-line react-hooks/exhaustive-deps
  // A shared trade opens in the builder (or says why it can't), and the reveal does not open over it this visit.
  const tradeLink = deepLink.sharedTrade
  // While a link is still finding its league, the reveal that opens by itself waits.
  const reveal = useReveal({ data, analysis, models, prefs: drawn, blocked: !appUp || tour || tourDue || tradeLink || (!!deepLink.link && !deepLink.ready), quiet: toured, deep })
  // The sidebar's power-rank card can be put away until the next week drops. The reveal stays a tap away on the
  // Teams › Power Rank and in the command palette.
  const cardLeague = data ? `${data.league.league_id}:${data.league.season}` : null
  const [cardHidden, setCardHidden] = useState<{ league: string | null; week: number }>({ league: null, week: -1 })
  const hiddenWeek = cardHidden.league === cardLeague ? cardHidden.week : readCardWeek(cardLeague)
  const latestWeek = reveal.source?.recap.week ?? 0
  const showCard = !!(reveal.source || reveal.pending) && latestWeek > hiddenWeek
  const hideCard = useCallback(() => {
    if (!cardLeague) return
    writeStored(CARD_KEY(cardLeague), String(latestWeek))
    setCardHidden({ league: cardLeague, week: latestWeek })
  }, [cardLeague, latestWeek])
  const paletteReveal = useMemo(() => (latestWeek ? { week: latestWeek, open: reveal.show } : null), [latestWeek, reveal.show])
  const endTour = useCallback(() => {
    setTour(false)
    writeStored(TOUR_KEY, '1')
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (canPalette.current && (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((x) => !x)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A new section fades its content in (the header stays put), so switching by pointer never flashes. From the
  // keyboard (the number keys, the palette) it swaps at once, and tabs within a page always do: both are used far
  // too often to wait on.
  const view = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = view.current
    if (!root || reducedMotion() || byKeyboard()) return
    const fade = { duration: motionMs('quick'), easing: motionToken('ease-out') }
    for (const el of root.children) if (!el.classList.contains('ff-pagehead')) el.animate?.([{ opacity: 0 }, { opacity: 1 }], fade)
  }, [section])

  const seasonOptions = useMemo(() => {
    const current = Number(data?.state.league_season ?? data?.state.season ?? new Date().getFullYear())
    return [current, current - 1, current - 2].map(String)
  }, [data])

  // Steady, as are the handlers built on the store's actions, so the memoized pages and the palette are not
  // re-rendered for them.
  const on = useMemo(
    () => ({
      navigate: (s: SectionKey) => router.go(s),
      league: (id: string | null) => update({ leagueId: id }),
      sidebar: (open: boolean) => update({ sidebar: open }),
      search: () => setPalette(true),
      me: () => router.go('me'),
      theme: (t: string) => update({ theme: t }),
      scheme: (m: Scheme) => update({ scheme: m }),
      density: (d: Density) => update({ density: d }),
      tour: () => setTour(true),
      // Closed in the same commit, so the tour's focus-return is the control that opened Settings, not this dialog.
      settingsTour: () => {
        closeSettings()
        setTour(true)
      },
      // A command that changes what is behind Settings, or needs the page (a section, a player, a team, a trade, the
      // tour, another league, the weekly reveal), sends the dialog off first. Appearance and reload leave it open, so
      // the change shows in place, the same as setting it from inside.
      run: (id: string) => {
        if (OPENS_MODAL.test(id)) closeSettings()
        else if (!KEEPS_SETTINGS.test(id)) leaveSettings()
      },
      tradeView: (v: TradeView) => update({ tradeView: v }),
      bracketView: (v: BracketLayout | null) => update({ bracketView: v }),
      model: (m: ModelConfig) => update({ model: m }),
      weights: (w: PowerWeights) => update({ weights: w }),
      team: (id: number) => router.go('teams', String(id)),
    }),
    [],
  )

  const myTeam = analysis && analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const mySeason = myTeam ? analysis!.seasonById[myTeam.rosterId] : null
  const horizonWeeks = data?.horizon.map((h) => h.week) ?? []
  const leagueList = useMemo(() => (data?.leagues ?? []).map((l) => ({ id: l.league_id, name: l.name })), [data?.leagues])

  const me = useMemo(
    () =>
      myTeam
        ? { name: myTeam.name, avatar: myTeam.avatar, line: mySeason && mySeason.wins + mySeason.losses + mySeason.ties > 0 ? `${mySeason.wins}-${mySeason.losses}${mySeason.ties ? `-${mySeason.ties}` : ''}` : myTeam.owner && myTeam.owner !== 'Unowned' ? myTeam.owner : '', onOpen: on.me }
        : null,
    [myTeam, mySeason, on.me],
  )
  const power = useMemo(() => (showCard ? { recap: reveal.source?.recap ?? null, pending: reveal.pending, onOpen: reveal.show, onDismiss: hideCard, onPrime: reveal.prime } : null), [showCard, reveal.source, reveal.pending, reveal.show, reveal.prime, hideCard])
  // The sidebar's cards and flair read the league from the store too, though the shell sits outside the page.
  const hasLeague = !!league
  const navFooter = useMemo(() => (hasLeague ? (closeDrawer?: () => void) => <SidebarCards key={cardLeague} close={closeDrawer} power={power} /> : undefined), [hasLeague, cardLeague, power])
  const flair = useMemo(() => (hasLeague ? { playoffs: <PlayoffNavFlair /> } : undefined), [hasLeague])
  // A team's own page lives under Teams by its id (#teams/3/results); any other sub is one of the Teams tabs.
  const teamSub = useApp((s) => (s.route.section === 'teams' && s.route.sub && /^\d+$/.test(s.route.sub) ? Number(s.route.sub) : null))
  const isTeam = teamSub != null && !!analysis?.teamById[teamSub]
  const title = data ? `${sectionLabel(section) ?? SITE} · ${data.league.name}` : SITE
  // A new deploy waiting in the service worker: offered, never forced.
  const appUpdate = useUpdate()

  // Until prefs are read (first client render), draw nothing rather than flash the wrong screen.
  if (!prefs)
    return (
      <>
        <LeagueSync />
        <div className="ff min-h-dvh bg-ff-bg" />
      </>
    )
  if (!prefs.onboarded) {
    return (
      <>
        <LeagueSync />
        <Onboarding
          initial={{ provider: prefs.provider, username: prefs.username, espnLeagueId: prefs.espnLeagueId, espnTeamId: prefs.espnTeamId }}
          onDone={(r: OnboardResult) => {
            if (r.provider === 'espn') {
              const same = prefs.provider === 'espn' && r.leagueId === prefs.espnLeagueId
              update({ onboarded: true, provider: 'espn', espnLeagueId: r.leagueId, espnTeamId: r.teamId, season: same ? prefs.season : null })
              return
            }
            const same = prefs.provider !== 'espn' && r.username.toLowerCase() === prefs.username.trim().toLowerCase()
            update({ onboarded: true, provider: 'sleeper', username: r.username, leagueId: same ? prefs.leagueId : null, season: same ? prefs.season : null })
          }}
          onCancel={(prefs.provider === 'espn' ? prefs.espnLeagueId : prefs.username) ? () => update({ onboarded: true }) : undefined}
          cancelLabel={prefs.provider === 'espn' ? `keep ESPN league ${prefs.espnLeagueId}` : `keep @${prefs.username}`}
          hint={deepLink.link ? (deepLink.link.trade ? 'Someone shared a trade with you. Sign in and it opens in the trade builder.' : deepLink.link.week != null ? 'Someone shared a Power Rank with you. Sign in and it opens right up.' : 'Someone shared a league with you. Sign in and it opens right up.') : undefined}
        />
      </>
    )
  }

  return (
    <>
    <LeagueSync />
    {/* Assistant GM sits above the shell, so the shell's own buttons (the phone's top bar) and every page header can open it. */}
    <AsgmProvider league={asgmLeague} leagueId={data?.league.league_id ?? null} onPage={section === 'gm'} goPage={goGm}>
    <PageTrailContext.Provider value={asgmTrail}>
    <Shell
      assistant={<AsgmTopBarButton />}
      section={section}
      onNavigate={on.navigate}
      title={title}
      leagues={leagueList}
      leagueId={data?.league.league_id ?? null}
      onLeague={on.league}
      leagueMeta={data ? `${data.league.season} · ${data.league.total_rosters} teams${data.state.season_type === 'regular' && data.league.season === data.state.season ? ` · wk ${data.state.week}` : ''}` : undefined}
      // Your team and its record, opening My team.
      me={me}
      account={prefs.provider === 'espn' ? `ESPN ${prefs.espnLeagueId}` : `@${prefs.username}`}
      onSettings={openSettings}
      loading={loading}
      progress={progress}
      boot={league || error ? undefined : loading ? progress : 'starting'}
      onRefresh={reload}
      source={providerName(data?.provider ?? prefs.provider)}
      onSearch={data ? on.search : undefined}
      sidebar={prefs.sidebar}
      onSidebar={on.sidebar}
      tour={tour && appUp}
      tourPlayoffs={data ? isPlayoffMode(data) : false}
      onTourEnd={endTour}
      navFooter={navFooter}
      flair={flair}
    >
      {error && (
        <div className="mt-4 border border-ff-neg/40 bg-ff-neg/10 px-3 py-2.5 text-12.5 text-ff-neg">{error}</div>
      )}
      {data && data.warnings.length > 0 && (
        <div className="mt-3 space-y-0.5">
          {data.warnings.map((w) => (
            <div key={w} className="font-mono text-11 text-ff-warn">
              ! {w}
            </div>
          ))}
        </div>
      )}

      {/* Settings open over any page, whether or not a league has loaded (or failed to), so a wrong season or user can
          always be put right. Rendered here once, so a league change or data arriving never remounts them. */}
      <SettingsLayer
        prefs={prefs}
        update={update}
        leagues={leagueList}
        leagueId={data?.league.league_id ?? null}
        seasons={seasonOptions}
        horizonWeeks={horizonWeeks}
        playoffWeeks={data?.playoffWeeks ?? []}
        onTour={on.settingsTour}
        sync={{ loading, progress, loadedAt, source: providerName(data?.provider ?? prefs.provider), onReload: reload }}
      />
      {league && data && analysis ? (
        <>
        {/* The trade builder's one deal, kept here so it outlives the page that opened it. */}
        <TradeDockProvider>
        <div key={data.league.league_id} ref={view} className={cx('transition-opacity', loading && 'opacity-60')}>
          {section === 'dash' && <Dashboard />}
          {section === 'trades' && <Routed>{(r) => <TradesView data={data} analysis={analysis} sub={r.sub} onSub={router.setSub} view={prefs.tradeView} onView={on.tradeView} />}</Routed>}
          {section === 'waivers' && <Routed>{(r) => <WaiversView data={data} analysis={analysis} sub={r.sub} onSub={router.setSub} />}</Routed>}
          {section === 'startsit' && <Routed>{(r) => <StartSitView sub={r.sub} onSub={router.setSub} />}</Routed>}
          {section === 'me' && <Routed>{(r) => <MeView data={data} analysis={analysis} sub={r.sub} onSub={router.setSub} onTeam={on.team} />}</Routed>}
          {section === 'teams' &&
            (isTeam ? (
              // One team's page. Moving to another team keeps the page, so rosters can be compared.
              <Routed>{(r) => <TeamsView data={data} analysis={analysis} sub={r.sub} page={r.page} onPage={router.setPage} onTeam={onTeamPage} />}</Routed>
            ) : (
              // Every team: the Power Rank, the standings and the schedule left, each row opening that team's sheet.
              <Routed>{(r) => <PowerView data={data} analysis={analysis} sub={r.sub} onSub={router.setSub} onTeam={sheetApi.openTeam} weights={prefs.weights} recap={reveal.source?.recap ?? null} pending={reveal.pending} onReveal={reveal.show} onPrime={reveal.prime} />}</Routed>
            ))}
          {section === 'players' && <Routed>{(r) => <PlayersView data={data} analysis={analysis} sub={r.sub} onSub={router.setSub} />}</Routed>}
          {section === 'slate' && <Routed>{(r) => <SlateView data={data} analysis={analysis} sub={r.sub} onSub={router.setSub} />}</Routed>}
          {section === 'gm' && <AsgmPage />}
          {section === 'playoffs' && <Routed>{(r) => <PlayoffsView sub={r.sub} onSub={router.setSub} bracketView={prefs.bracketView} onBracketView={on.bracketView} />}</Routed>}
          {(section === 'model' || section === 'monke') && (
            <Routed key={section}>
              {(r) => (
                <ModelView
                  mode={section === 'monke' ? 'readout' : 'tuning'}
                  data={data}
                  analysis={analysis}
                  sub={r.sub}
                  onSub={router.setSub}
                  model={prefs.model}
                  setModel={on.model}
                  weights={prefs.weights}
                  setWeights={on.weights}
                  reload={reload}
                />
              )}
            </Routed>
          )}
        </div>
        <RoutedAsgm />
        <AsgmHost />
        <SheetLayer />
        {reveal.open && reveal.view && <PowerReveal source={reveal.view} run={reveal.open.run} asked={reveal.open.asked} onClose={reveal.close} />}
        {deepLink.trade && <SharedTradeOpener trade={deepLink.trade} finish={deepLink.finish} />}
        {deepLink.note && <DeepLinkNote text={deepLink.note.text} onDismiss={deepLink.dismiss} />}
        <PaletteLayer
          theme={prefs.theme}
          scheme={prefs.scheme}
          onTheme={on.theme}
          onScheme={on.scheme}
          density={prefs.density}
          onDensity={on.density}
          onReload={reload}
          source={providerName(data.provider)}
          onTour={on.tour}
          leagues={leagueList}
          onLeague={on.league}
          onSettings={openSettings}
          onRun={on.run}
          reveal={paletteReveal}
        />
        </TradeDockProvider>
        </>
      ) : (
        !error && (
          // The page's own outline from the first frame, with the load's progress in its header, so nothing moves when
          // the page's code and then the league arrive.
          <ViewLoading {...outlineOf(section)} note={loading ? progress : loaded ? 'Simulating the season' : 'starting'} />
        )
      )}
      {appUpdate.reload && <UpdateNote onReload={appUpdate.reload} onDismiss={appUpdate.dismiss} />}
    </Shell>
    </PageTrailContext.Provider>
    </AsgmProvider>
    </>
  )
}

export default FantasyPage
