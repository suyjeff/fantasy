import { createStore, useStore } from './store'
import { createRouter, type Route } from '@/shared/hooks/useRoute'
import type { ModelConfig } from '@/engine/war'
import type { PowerWeights } from '@/engine/power'
import type { FantasyCtx } from './fantasy'
import type { Prefs } from './prefs'
import { sheetKey, type SheetRef } from '@/shared/shell/sheetRef'
import type { SettingsTab } from '@/shared/shell/settingsTabs'
import { SECTION_KEYS, routeAlias, type SectionKey } from '@/shared/shell/Shell'

// The page's shared state, in one store (src/shared/store/store) that components read by slice: your settings, where you are, the
// league as every view reads it (with your nudges and grades), the league's load, and what is open over the page (the
// detail sheet, the command palette, Settings). src/App writes the league in once its build lands; everything else is
// changed through the actions below. Server data stays in src/data/sleeper's caches and the live week's (useLiveWeek).

/** The league's load, as the shell and Settings › Data show it. */
export type LoadState = {
  loading: boolean
  /** What a load is doing, while it runs. */
  progress: string
  error: string | null
  /** A league has come in (its first build may still be running). */
  loaded: boolean
  /** When the league last arrived, for Settings › Data. */
  loadedAt: Date | null
  /** The model settings the drawn build was made with (deferred while a slider moves), for the weekly reveal. */
  drawn: { weights: PowerWeights; model: ModelConfig } | null
}

export type AppState = {
  /** Null until read from storage, on the first client render. */
  prefs: Prefs | null
  route: Route<SectionKey>
  /** The league, its models and your reads of it: what every league view reads (src/shared/store/fantasy). */
  fantasy: FantasyCtx | null
  load: LoadState
  /** The one detail sheet's trail: opening another from inside it swaps the content in place and keeps a way back. */
  sheets: SheetRef[]
  /** The command palette: open, and mounted from the first time it opens. */
  palette: { open: boolean; used: boolean }
  /** Settings: the category showing (null: closed); `ask` counts asks to open, `leave` asks to go as it always does. */
  settings: { tab: SettingsTab | null; ask: number; leave: number }
}

const NO_SHEETS: SheetRef[] = []

export const appStore = createStore<AppState>({
  prefs: null,
  route: { section: 'dash', sub: null, page: null },
  fantasy: null,
  load: { loading: false, progress: '', error: null, loaded: false, loadedAt: null, drawn: null },
  sheets: NO_SHEETS,
  palette: { open: false, used: false },
  settings: { tab: null, ask: 0, leave: 0 },
})

/** A slice of the page's state; see src/shared/store/store useStore. */
export const useApp = <T>(select: (s: AppState) => T, equal?: (a: T, b: T) => boolean) => useStore(appStore, select, equal)

// Where you are: the section, its tab and a page under that, in the address (src/shared/hooks/useRoute).
export const router = createRouter<SectionKey>(
  () => appStore.get().route,
  (route) => appStore.set({ route }),
  SECTION_KEYS,
  'dash',
  routeAlias,
)

/** Your settings: merged in, the functional way, so two in one handler both land. */
export const setPrefs = (patch: Partial<Prefs>) => appStore.set((s) => ({ prefs: s.prefs ? { ...s.prefs, ...patch } : s.prefs }))

// The detail sheet. The same thing twice in a row is one entry; the trail keeps the last eight.
export const openSheet = (r: SheetRef) =>
  appStore.set((s) => {
    const xs = s.sheets
    return { sheets: xs.length && sheetKey(xs[xs.length - 1]) === sheetKey(r) ? xs : [...xs.slice(-7), r] }
  })
export const closeSheet = () => appStore.set((s) => (s.sheets.length ? { sheets: NO_SHEETS } : {}))
export const backSheet = () => appStore.set((s) => ({ sheets: s.sheets.slice(0, -1) }))
/** The sheet openers every view has (FantasyCtx), steady for the life of the page. */
export const sheetApi = {
  openPlayer: (id: string) => openSheet({ kind: 'player', id }),
  openTeam: (id: number) => openSheet({ kind: 'team', id }),
  openGame: (key: string) => openSheet({ kind: 'game', key }),
  openMatchup: (week: number, a: number, b: number) => openSheet({ kind: 'matchup', week, a, b }),
  openPaths: () => openSheet({ kind: 'paths' }),
  openBracket: (side: 'winners' | 'losers', id: number) => openSheet({ kind: 'bracket', side, id }),
  openRecap: (round: number) => openSheet({ kind: 'recap', round }),
}

// The command palette. Mounted from the first time it opens (its code comes in idle time before).
export const setPalette = (open: boolean | ((open: boolean) => boolean)) =>
  appStore.set((s) => {
    const next = typeof open === 'function' ? open(s.palette.open) : open
    return next === s.palette.open ? {} : { palette: { open: next, used: s.palette.used || next } }
  })

// Settings, a dialog over the page. Reopened, it comes back to the category it was left on.
let lastTab: SettingsTab = 'account'
export const openSettings = (tab?: SettingsTab) =>
  appStore.set((s) => {
    const t = tab ?? lastTab
    lastTab = t
    return { settings: { ...s.settings, tab: t, ask: s.settings.ask + 1 } }
  })
export const setSettingsTab = (tab: SettingsTab | null) =>
  appStore.set((s) => {
    if (tab) lastTab = tab
    return { settings: { ...s.settings, tab } }
  })
export const closeSettings = () => setSettingsTab(null)
/** Asks an open Settings to go the way it always does (its leave), for something that needs the page behind it. */
export const leaveSettings = () => appStore.set((s) => ({ settings: { ...s.settings, leave: s.settings.leave + 1 } }))
