import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { FantasyProvider } from '../components/FantasyContext'
import { sheetKey, type SheetRef } from '../components/sheetRef'
import { TradeDockProvider, preloadTradeBuilder } from '../components/TradeDock'
import Shell, { SECTION_KEYS, preloadTour, routeAlias, sectionLabel, type SectionKey } from '../components/Shell'
import { byKeyboard, cx, motionMs, motionToken, reducedMotion, PageTrailContext } from '../components/ds'
import DashboardView from '../components/views/DashboardView'
import type { OnboardResult } from '../components/Onboarding'
import { READOUT } from '../components/views/modelTabs'
import { DEFAULT_TRADE_VIEW, readTradeView, type TradeView } from '../lib/tradeView'
import { readBracketView, type BracketLayout } from '../lib/bracketView'
import { isPlayoffMode } from '../lib/playoffMode'
import { managerTerms, type AcceptRead } from '../lib/behavior'
import { applyLessons, ideaKey, learn, loadGrades, saveGrades, type GradeRecord, type Grades } from '../lib/grades'
import { useSharedPrior, type SharedPrior } from '../lib/sharedGrades'
import type { TradeIdea } from '../lib/trades'
import { applyAdjustments, liveAdjustments, loadAdjustments, saveAdjustments, type Adjustment, type Adjustments } from '../lib/adjust'
import { withWeights } from '../lib/analysis'
import { preloadEngine } from '../lib/engineClient'
import { useEngine } from '../components/useEngine'
import { DEFAULT_POWER_WEIGHTS, type PowerWeights } from '../lib/power'
import { purgeStaleCache } from '../lib/sleeper'
import { whenIdle } from '../lib/idle'
import { LoadFailed, fallback, retryOnce } from '../components/lazyLoad'
import { sharePlayoffs } from '../components/usePlayoffs'
import { writeStored } from '../lib/storage'
import { OUTCOME_MS, haptic } from '../lib/haptics'
import { feedback } from '../lib/feedback'
import { sound } from '../lib/sound'
import { subscribeColumnEnter } from '../components/StickyScroll'
import {
  DEFAULT_HORIZON_MODE,
  DEFAULT_PLAYOFF_WEIGHT,
  LOAD_PREFS,
  patchLoads,
  providerName,
  useLeagueData,
  type HorizonMode,
  type LoadOptions,
  type Provider,
} from '../lib/useLeagueData'
import { useRoute } from '../lib/useRoute'
import { setReportScrub } from '../lib/report'
import { DEFAULT_MODEL, type ModelConfig } from '../lib/war'
import { DEFAULT_THEME, themeById, type Scheme } from '../lib/themes'
import { type Density } from '../components/ThemePicker'
import { isSettingsTab, type SettingsTab } from '../components/settingsTabs'
import { useTheme } from '../lib/useTheme'
import { PlayoffNavFlair, SidebarCards } from '../components/playoffs/SideCards'
import { useReveal } from '../components/useReveal'
import { useDeepLink } from '../components/useDeepLink'
import DeepLinkNote from '../components/DeepLinkNote'
import UpdateNote, { useUpdate } from '../components/UpdateNote'
import { preloadTradeShare } from '../components/TradeShareButton'
import { AsgmProvider } from '../components/assistant/AsgmProvider'
import { AsgmHost, AsgmRoute, preloadAsgmChat } from '../components/assistant/AsgmHost'
import { AsgmHeaderButton, AsgmTopBarButton } from '../components/assistant/AsgmButtons'
import dynamic, { type Loader } from 'next/dynamic'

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
        <div className="ff-bleed ff-gutter flex h-11 items-center gap-2.5 font-mono text-11.5 text-ff-muted shadow-[inset_0_-1px_0_rgb(var(--ff-line))] md:h-9 md:[&>*]:hidden">{mark}</div>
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
const lazy = <P,>(raw: () => ReturnType<Extract<Loader<P>, () => unknown>>, outline: Outline | (() => Outline) | null = {}) => {
  const load = retryOnce(raw)
  VIEW_LOADERS.push(load)
  // Memoized: a page re-renders for its own props and the league, not for every change on the page around it (a
  // sheet, the palette, Settings), so the props handed to it below are kept steady.
  return React.memo(dynamic(load, { loading: fallback(outline ? () => <ViewLoading {...(typeof outline === 'function' ? outline() : outline)} /> : undefined, { inline: !!outline }) }))
}
const MeView = lazy(() => import('../components/views/MeView'))
const PlayoffsView = lazy(() => import('../components/views/PlayoffsView'), () => outlineOf('playoffs'))
const SlateView = lazy(() => import('../components/views/SlateView'), OUTLINE.slate)
const PlayersView = lazy(() => import('../components/views/PlayersView'), OUTLINE.players)
const PowerView = lazy(() => import('../components/views/PowerView'))
const TeamsView = lazy(() => import('../components/views/TeamsView'))
const WaiversView = lazy(() => import('../components/views/WaiversView'))
const StartSitView = lazy(() => import('../components/views/StartSitView'))
const TradesView = lazy(() => import('../components/views/TradesView'))
const AsgmPage = lazy(() => import('../components/assistant/AsgmPage'), OUTLINE.gm)
const loadPalette = retryOnce(() => import('../components/CommandPalette'))
const CommandPalette = lazy(loadPalette, null)
const ModelView = lazy(() => import('../components/views/ModelView'))
const Dashboard = React.memo(DashboardView)

// What only shows on an interaction (a sheet, the trade builder, a share, the weekly reveal, Settings) or for a first
// visit (onboarding) is its own chunk, kept out of the page's first load. Each comes in during idle time once the
// league is drawn (preloadViews, first in line) and at once on the first touch, pointer or key (preloadOnIntent), so
// opening one never waits on the network. Each draws nothing while it loads: they all open over the page. A chunk
// that will not load (tried twice: retryOnce) says so, with a way to reload (components/lazyLoad).
const loadSheets = retryOnce(() => import('../components/SheetHost'))
const SheetHost = dynamic(loadSheets, { loading: fallback() })
const loadSettings = retryOnce(() => import('../components/Settings'))
const Settings = dynamic(loadSettings, { loading: fallback() })
const loadReveal = retryOnce(() => import('../components/PowerReveal'))
const PowerReveal = dynamic(loadReveal, { loading: fallback() })
const SharedTradeOpener = dynamic(retryOnce(() => import('../components/SharedTradeOpener')), { loading: fallback() })
// Until the form's code is in, the same blank page as before prefs are read. Preloaded too: Settings' "Switch user"
// brings it back.
const loadOnboarding = retryOnce(() => import('../components/Onboarding'))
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

const PREFS_KEY = 'ff:prefs'

export type Prefs = {
  /** True once a league has been confirmed (a Sleeper username, or an ESPN league and team); until then the page shows onboarding. */
  onboarded: boolean
  /** Where the league lives. Missing in prefs saved before ESPN support, which were all Sleeper. */
  provider: Provider
  username: string
  /** The Sleeper league picked in the switcher. */
  leagueId: string | null
  /** ESPN's league id and your team in it. */
  espnLeagueId: string | null
  espnTeamId: number | null
  season: string | null
  horizon: HorizonMode
  playoffWeight: number
  model: ModelConfig
  weights: PowerWeights
  /** Colour theme id (lib/themes.ts) and, for themes with both, light, dark or the system's. */
  theme: string
  scheme: Scheme
  /** Compact (the default) or comfortable: type size and row height across the app. */
  density: Density
  /** How much each suggested trade shows on the Trades page: one row, the players, or everything. */
  tradeView: TradeView
  /** The desktop sidebar: shown, or folded away behind a show-sidebar button. */
  sidebar: boolean
  /** The Playoffs page's bracket: a list of rounds or the mapped bracket; null, whichever fits the width. */
  bracketView: BracketLayout | null
  /** Light taps under the finger on a touch screen (lib/haptics). */
  haptics: boolean
  /** A few interface sounds for the moments that matter (lib/sound). */
  sound: boolean
}

// The settings a load reads (opts, below) are named in lib/useLeagueData; each must be one of these.
void (LOAD_PREFS satisfies readonly (keyof Prefs)[])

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

const loadPrefs = (): Prefs => {
  const base: Prefs = {
    onboarded: false,
    provider: 'sleeper',
    username: '',
    leagueId: null,
    espnLeagueId: null,
    espnTeamId: null,
    season: null,
    horizon: DEFAULT_HORIZON_MODE,
    playoffWeight: DEFAULT_PLAYOFF_WEIGHT,
    model: DEFAULT_MODEL,
    weights: DEFAULT_POWER_WEIGHTS,
    theme: DEFAULT_THEME,
    scheme: 'system',
    density: 'compact',
    tradeView: DEFAULT_TRADE_VIEW,
    sidebar: true,
    bracketView: null,
    haptics: true,
    sound: true,
  }
  try {
    const raw = window.localStorage.getItem(PREFS_KEY)
    if (!raw) return base
    // `tabs` was the phone tab bar's pages, since retired (every page is in the drawer): dropped, so the next save forgets it.
    const { tabs: _tabs, ...p } = JSON.parse(raw) as Partial<Prefs> & { tabs?: unknown }
    // Prefs saved before onboarding existed carry a username but no flag: they get the (pre-filled) form once.
    const known = p.provider === 'espn' ? !!p.espnLeagueId : !!p.username
    // A saved theme that has since been retired (gray, neutral, stone) falls back to the default.
    return { ...base, ...p, theme: themeById(p.theme).id, tradeView: readTradeView(p.tradeView), bracketView: readBracketView(p.bracketView), haptics: p.haptics !== false, sound: p.sound !== false, onboarded: p.onboarded === true && known, model: { ...DEFAULT_MODEL, ...(p.model ?? {}) }, weights: { ...DEFAULT_POWER_WEIGHTS, ...(p.weights ?? {}) } }
  } catch {
    return base
  }
}

const FantasyPage = () => {
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const route = useRoute(SECTION_KEYS, 'dash', routeAlias)
  useTheme(prefs?.theme, prefs?.scheme ?? 'system', prefs != null)
  // Density is one attribute on the root; styles/fantasy.css scales type and rows from it.
  useEffect(() => {
    if (!prefs) return
    document.documentElement.dataset.ffDensity = prefs.density
    return () => {
      delete document.documentElement.dataset.ffDensity
    }
  }, [prefs?.density]) // eslint-disable-line react-hooks/exhaustive-deps
  // Haptics follow the setting; a side-scrolled table's columns tick as a swipe brings them in (lib/haptics decides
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
  // The Model page split into M.O.N.K.E. (read-only) and Tuning; its read-only tabs moved over. (Other pages that
  // moved are routed by routeAlias, in Shell.)
  useEffect(() => {
    if (route.section === 'model' && route.sub && READOUT.includes(route.sub as (typeof READOUT)[number])) route.go('monke', route.sub, { replace: true })
  }, [route.section, route.sub]) // eslint-disable-line react-hooks/exhaustive-deps

  // Settings is a dialog over the page, not a page. `#settings` (an old bookmark, or a link) opens it over whatever
  // was showing and puts that page's address back, so Back never lands on a settings route.
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null)
  const lastRoute = useRef(route)
  if (!SETTINGS_HASH.test(typeof window !== 'undefined' ? window.location.hash : '')) lastRoute.current = route
  useEffect(() => {
    const read = () => {
      const m = SETTINGS_HASH.exec(window.location.hash)
      if (!m) return
      setSettingsTab(isSettingsTab(m[1]) ? m[1] : 'account')
      setSettingsAsk((n) => n + 1)
      const r = lastRoute.current
      route.go(r.section, r.sub, { replace: true, page: r.page })
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Reopened, it comes back to the category it was left on.
  const lastTab = useRef<SettingsTab>('account')
  if (settingsTab) lastTab.current = settingsTab
  const [settingsAsk, setSettingsAsk] = useState(0)
  const openSettings = useCallback((tab?: SettingsTab) => {
    setSettingsTab(tab ?? lastTab.current)
    setSettingsAsk((n) => n + 1)
  }, [])
  const closeSettings = useCallback(() => setSettingsTab(null), [])
  // Asks an open Settings to go the way it always does (its leave), for something that needs the page behind it.
  const [settingsLeave, setSettingsLeave] = useState(0)
  const leaveSettings = useCallback(() => setSettingsLeave((n) => n + 1), [])

  useEffect(() => {
    setPrefs(loadPrefs())
  }, [])
  useEffect(() => {
    if (!prefs) return
    writeStored(PREFS_KEY, JSON.stringify(prefs))
  }, [prefs])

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
  const { data: loaded, error, loading, progress, reload: reloadLeague } = useLeagueData(opts)
  // Error reports (lib/report) leave this league's names out.
  useEffect(() => {
    if (loaded) setReportScrub([loaded.league.name, ...loaded.leagues.map((l) => l.name), ...[loaded.me, ...loaded.users].flatMap((u) => [u.username, u.display_name, u.metadata?.team_name])])
  }, [loaded])
  // A load that fails after it was asked for (Reload, or a setting that loads again: another league, season or
  // horizon) knocks, and one that works says so softly; the first load and the background ones, which nothing asked
  // for, stay silent. lib/feedback further keeps it to a load an input asked for.
  const askedAt = useRef(-Infinity)
  const reload = useCallback(() => {
    askedAt.current = performance.now()
    reloadLeague()
  }, [reloadLeague])
  useEffect(() => {
    if (error && performance.now() - askedAt.current < OUTCOME_MS) feedback.error({ late: true })
  }, [error])
  const wasLoading = useRef(false)
  useEffect(() => {
    const done = wasLoading.current && !loading
    wasLoading.current = loading
    if (done && !error && performance.now() - askedAt.current < OUTCOME_MS) {
      askedAt.current = -Infinity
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
  // thread (lib/engine), and until it lands the page keeps drawing the last one with the league it was built for, so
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
  // The Playoffs outline follows the league's phase from here on, and the next visit starts from it.
  if (data) playoffsLive = isPlayoffMode(data)
  useEffect(() => {
    if (data) writeStored(PO_LIVE_KEY, isPlayoffMode(data) ? '1' : '0')
  }, [data])
  // Your grades, learned once the league's behaviour is known (a grade from an older read is re-taken against it).
  const grades = useMemo(() => {
    const players = loaded?.players ?? {}
    const posOf = (id: string) => players[id]?.pos
    const name = (id: string) => players[id]?.name ?? id
    // Who each manager is now, for grades from an older read (lib/grades gradedX).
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
  // What Assistant GM reads, and its button for every page header (kept steady, so headers don't re-render for it).
  const asgmLeague = useMemo(() => (data && analysis && models ? { data, analysis, models } : null), [data, analysis, models])
  const goGm = useCallback(() => route.go('gm'), [route.go]) // eslint-disable-line react-hooks/exhaustive-deps
  const asgmTrail = useMemo(() => <AsgmHeaderButton />, [])

  // The one detail sheet, over whatever page you are on. Opening another from inside it swaps the content in place
  // and keeps a short trail back; the same thing twice in a row is one entry.
  const [sheets, setSheets] = useState<SheetRef[]>([])
  const openSheet = useCallback(
    (r: SheetRef) => setSheets((xs) => (xs.length && sheetKey(xs[xs.length - 1]) === sheetKey(r) ? xs : [...xs.slice(-7), r])),
    [],
  )
  const closeSheet = useCallback(() => setSheets([]), [])
  const backSheet = useCallback(() => setSheets((xs) => xs.slice(0, -1)), [])
  const sheetApi = useMemo(
    () => ({
      openPlayer: (id: string) => openSheet({ kind: 'player', id }),
      openTeam: (id: number) => openSheet({ kind: 'team', id }),
      openGame: (key: string) => openSheet({ kind: 'game', key }),
      openMatchup: (week: number, a: number, b: number) => openSheet({ kind: 'matchup', week, a, b }),
      openPaths: () => openSheet({ kind: 'paths' }),
      openBracket: (side: 'winners' | 'losers', id: number) => openSheet({ kind: 'bracket', side, id }),
      openRecap: (round: number) => openSheet({ kind: 'recap', round }),
    }),
    [openSheet],
  )
  // Cmd/Ctrl+K opens the command palette from anywhere, fields included; again closes it.
  const [palette, setPalette] = useState(false)
  const closePalette = useCallback(() => setPalette(false), [])
  // Mounted from the first time it opens (its code comes in idle time before): until then it costs the page nothing.
  const [paletteUsed, setPaletteUsed] = useState(false)
  if (palette && !paletteUsed) setPaletteUsed(true)
  // Only once the app is up: on the loader or onboarding there is nothing to jump to, and a press there must not open it later.
  const appUp = !!(data && analysis && models && prefs)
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
  const revealPrefs = useMemo(() => (weights && model ? { weights, model } : null), [weights, model])
  // A shared Power Rank link: its league is selected once the visitor is through onboarding, then the week opens.
  const selectLeague = useCallback((id: string | null, season?: string | null) => setPrefs((p) => (p ? { ...p, leagueId: id, ...(season !== undefined ? { season } : {}) } : p)), [])
  const deepLink = useDeepLink({ onboarded: !!prefs?.onboarded, data, loading, selectLeague, leagueId: prefs?.leagueId ?? null, season: prefs?.season ?? null })
  const deep = useMemo(() => (deepLink.ready ? { week: deepLink.ready.week, finish: deepLink.finish } : null), [deepLink.ready?.week, deepLink.finish]) // eslint-disable-line react-hooks/exhaustive-deps
  // A shared trade opens in the builder (or says why it can't), and the reveal does not open over it this visit.
  const tradeLink = deepLink.sharedTrade
  // While a link is still finding its league, the reveal that opens by itself waits.
  const reveal = useReveal({ data, analysis, models, prefs: revealPrefs, blocked: !appUp || tour || tourDue || tradeLink || (!!deepLink.link && !deepLink.ready), quiet: toured, deep })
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
  useEffect(() => setSheets([]), [leagueKey])

  // A new section fades its content in (the header stays put), so switching by pointer never flashes. From the
  // keyboard (the number keys, the palette) it swaps at once, and tabs within a page always do: both are used far
  // too often to wait on.
  const view = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = view.current
    if (!root || reducedMotion() || byKeyboard()) return
    const fade = { duration: motionMs('quick'), easing: motionToken('ease-out') }
    for (const el of root.children) if (!el.classList.contains('ff-pagehead')) el.animate?.([{ opacity: 0 }, { opacity: 1 }], fade)
  }, [route.section])

  // When the league last arrived, for Settings › Data.
  // Taken in the render the league arrives in, rather than in an effect after it, which re-rendered the whole page.
  const loadedAt = useMemo(() => (loaded ? new Date() : null), [loaded])

  const seasonOptions = useMemo(() => {
    const current = Number(data?.state.league_season ?? data?.state.season ?? new Date().getFullYear())
    return [current, current - 1, current - 2].map(String)
  }, [data])

  // Functional form, so two updates in one handler (Model's "Reset all") both land.
  // Steady, as are the handlers built on it below, so the memoized pages and the palette are not re-rendered for them.
  const update = useCallback((patch: Partial<Prefs>) => {
    // Only a change that loads the league again is a load asked for (askedAt, above); a theme or a view is not.
    if (patchLoads(patch)) askedAt.current = performance.now()
    setPrefs((p) => (p ? { ...p, ...patch } : p))
  }, [])
  const on = useMemo(
    () => ({
      navigate: (s: SectionKey) => route.go(s),
      league: (id: string | null) => update({ leagueId: id }),
      sidebar: (open: boolean) => update({ sidebar: open }),
      search: () => setPalette(true),
      me: () => route.go('me'),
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
      team: (id: number) => route.go('teams', String(id)),
    }),
    [route.go, update, closeSettings, leaveSettings], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const onTeamPage = useCallback((id: number | null) => route.go('teams', id == null ? null : String(id), { page: route.page }), [route.go, route.page]) // eslint-disable-line react-hooks/exhaustive-deps

  const myTeam = analysis && analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const mySeason = myTeam ? analysis!.seasonById[myTeam.rosterId] : null
  const horizonWeeks = data?.horizon.map((h) => h.week) ?? []
  const leagueList = useMemo(() => (data?.leagues ?? []).map((l) => ({ id: l.league_id, name: l.name })), [data?.leagues])

  const section = route.section as SectionKey
  // What every league view reads; the sidebar's cards and flair read it too, though the shell sits outside the page.
  // Kept as one object while none of it changes (go and the sheet openers are steady), so the ~160 components reading
  // it re-render for a new league read, not for a sheet, the palette, Settings or the tour.
  const go = useCallback((s: SectionKey, sub?: string | null) => route.go(s, sub ?? undefined), [route.go]) // eslint-disable-line react-hooks/exhaustive-deps
  const fctx = useMemo(
    () => (data && analysis && core && models && playoffs ? { data, analysis, core, models, playoffs, adjust, grades, go, ...sheetApi } : null),
    [data, analysis, core, models, playoffs, adjust, grades, go, sheetApi],
  )
  const me = useMemo(
    () =>
      myTeam
        ? { name: myTeam.name, avatar: myTeam.avatar, line: mySeason && mySeason.wins + mySeason.losses + mySeason.ties > 0 ? `${mySeason.wins}-${mySeason.losses}${mySeason.ties ? `-${mySeason.ties}` : ''}` : myTeam.owner && myTeam.owner !== 'Unowned' ? myTeam.owner : '', onOpen: on.me }
        : null,
    [myTeam, mySeason, on.me],
  )
  const power = useMemo(() => (showCard ? { recap: reveal.source?.recap ?? null, pending: reveal.pending, onOpen: reveal.show, onDismiss: hideCard, onPrime: reveal.prime } : null), [showCard, reveal.source, reveal.pending, reveal.show, reveal.prime, hideCard])
  const navFooter = useMemo(
    () =>
      fctx
        ? (closeDrawer?: () => void) => (
            <FantasyProvider value={fctx}>
              <SidebarCards key={cardLeague} close={closeDrawer} power={power} />
            </FantasyProvider>
          )
        : undefined,
    [fctx, cardLeague, power],
  )
  const flair = useMemo(() => (fctx ? { playoffs: <FantasyProvider value={fctx}><PlayoffNavFlair /></FantasyProvider> } : undefined), [fctx])
  // A team's own page lives under Teams by its id (#teams/3/results); any other sub is one of the Teams tabs.
  const isTeam = (sub: string | null) => !!sub && /^\d+$/.test(sub) && !!analysis?.teamById[Number(sub)]
  const title = data ? `${sectionLabel(section) ?? 'Fantasy'} · ${data.league.name}` : 'Fantasy'
  // A new deploy waiting in the service worker: offered, never forced.
  const appUpdate = useUpdate()

  // Until prefs are read (first client render), draw nothing rather than flash the wrong screen.
  if (!prefs) return <div className="ff min-h-dvh bg-ff-bg" />
  if (!prefs.onboarded) {
    return (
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
    )
  }

  return (
    // Assistant GM sits above the shell, so the shell's own buttons (the phone's top bar) and every page header can open it.
    <AsgmProvider league={data && analysis && models ? asgmLeague : null} leagueId={data?.league.league_id ?? null} onPage={section === 'gm'} goPage={goGm}>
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
      boot={fctx || error ? undefined : loading ? progress : 'starting'}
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
      {settingsTab && (
        <Settings
          tab={settingsTab}
          onTab={setSettingsTab}
          onClose={closeSettings}
          reopen={settingsAsk}
          leave={settingsLeave}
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
      )}
      {fctx && data && analysis ? (
        <FantasyProvider value={fctx}>
        {/* The trade builder's one deal, kept here so it outlives the page that opened it. */}
        <TradeDockProvider>
        <div key={data.league.league_id} ref={view} className={cx('transition-opacity', loading && 'opacity-60')}>
          {section === 'dash' && <Dashboard />}
          {section === 'trades' && <TradesView data={data} analysis={analysis} sub={route.sub} onSub={route.setSub} view={prefs.tradeView} onView={on.tradeView} />}
          {section === 'waivers' && <WaiversView data={data} analysis={analysis} sub={route.sub} onSub={route.setSub} />}
          {section === 'startsit' && <StartSitView sub={route.sub} onSub={route.setSub} />}
          {section === 'me' && <MeView data={data} analysis={analysis} sub={route.sub} onSub={route.setSub} onTeam={on.team} />}
          {section === 'teams' &&
            (isTeam(route.sub) ? (
              // One team's page. Moving to another team keeps the page, so rosters can be compared.
              <TeamsView data={data} analysis={analysis} sub={route.sub} page={route.page} onPage={route.setPage} onTeam={onTeamPage} />
            ) : (
              // Every team: the Power Rank, the standings and the schedule left, each row opening that team's sheet.
              <PowerView data={data} analysis={analysis} sub={route.sub} onSub={route.setSub} onTeam={sheetApi.openTeam} weights={prefs.weights} recap={reveal.source?.recap ?? null} pending={reveal.pending} onReveal={reveal.show} onPrime={reveal.prime} />
            ))}
          {section === 'players' && <PlayersView data={data} analysis={analysis} sub={route.sub} onSub={route.setSub} />}
          {section === 'slate' && <SlateView data={data} analysis={analysis} sub={route.sub} onSub={route.setSub} />}
          {section === 'gm' && <AsgmPage />}
          {section === 'playoffs' && <PlayoffsView sub={route.sub} onSub={route.setSub} bracketView={prefs.bracketView} onBracketView={on.bracketView} />}
          {(section === 'model' || section === 'monke') && (
            <ModelView
              key={section}
              mode={section === 'monke' ? 'readout' : 'tuning'}
              data={data}
              analysis={analysis}
              sub={route.sub}
              onSub={route.setSub}
              model={prefs.model}
              setModel={on.model}
              weights={prefs.weights}
              setWeights={on.weights}
              reload={reload}
            />
          )}
        </div>
        <AsgmRoute section={section} sub={route.sub} />
        <AsgmHost />
        {sheets.length > 0 && <SheetHost stack={sheets} onBack={backSheet} onClose={closeSheet} />}
        {reveal.open && reveal.view && <PowerReveal source={reveal.view} run={reveal.open.run} asked={reveal.open.asked} onClose={reveal.close} />}
        {deepLink.trade && <SharedTradeOpener trade={deepLink.trade} finish={deepLink.finish} />}
        {deepLink.note && <DeepLinkNote text={deepLink.note.text} onDismiss={deepLink.dismiss} />}
        {paletteUsed && (
        <CommandPalette
          open={palette}
          onClose={closePalette}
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
        )}
        </TradeDockProvider>
        </FantasyProvider>
      ) : (
        !error && (
          // The page's own outline from the first frame, with the load's progress in its header, so nothing moves when
          // the page's code and then the league arrive.
          <ViewLoading {...outlineOf(section)} note={loading ? progress : nudged ? 'Simulating the season' : 'starting'} />
        )
      )}
      {appUpdate.reload && <UpdateNote onReload={appUpdate.reload} onDismiss={appUpdate.dismiss} />}
    </Shell>
    </PageTrailContext.Provider>
    </AsgmProvider>
  )
}

export default FantasyPage
