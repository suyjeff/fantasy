import { DEFAULT_TRADE_VIEW, readTradeView, type TradeView } from '@/engine/tradeView'
import { readBracketView, type BracketLayout } from '@/engine/bracketView'
import { DEFAULT_POWER_WEIGHTS, type PowerWeights } from '@/engine/power'
import { DEFAULT_HORIZON_MODE, DEFAULT_PLAYOFF_WEIGHT, LOAD_PREFS, type HorizonMode, type Provider } from '@/data/useLeagueData'
import { DEFAULT_MODEL, type ModelConfig } from '@/engine/war'
import { DEFAULT_THEME, themeById, type Scheme } from '@/shared/lib/themes'
import type { Density } from '@/shared/ui/ThemePicker'

export const PREFS_KEY = 'ff:prefs'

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
  /** Colour theme id (src/shared/lib/themes.ts) and, for themes with both, light, dark or the system's. */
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
  /** Light taps under the finger on a touch screen (src/shared/lib/haptics). */
  haptics: boolean
  /** A few interface sounds for the moments that matter (src/shared/lib/sound). */
  sound: boolean
}

// The settings a load reads (opts, in src/App) are named in src/data/useLeagueData; each must be one of these.
void (LOAD_PREFS satisfies readonly (keyof Prefs)[])

export const loadPrefs = (): Prefs => {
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
