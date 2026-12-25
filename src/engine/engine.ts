// The page's model build (the analysis, the history-based models and the season simulation) as one pure step, and the
// two halves of sending it between threads. src/engine/engine.worker.ts runs `build` off the main thread; src/engine/engineClient
// sends the league in and takes the result back; a page without workers runs `build` itself.
//
// What crosses the boundary is plain data. Two things in a build are not:
//   - References into the league. The build points back into the data it was given (each team's roster, the players
//     map, the schedule), which on the page are the very objects the league holds. `pack` takes each of those out and
//     notes where it came from; `unpack` puts the page's own object back. Nothing of the league is copied twice, and
//     the page sees the same identities a build on the main thread gives it.
//   - Functions. The forecast's `mean` is a closure over its ratings; `unpack` rebuilds it from them (forecastMean).

import { applyAdjustments, type Adjustments } from './adjust'
import { analyze, type Analysis } from './analysis'
import { forecastMean, persistMean } from './forecast'
import { buildHistory, buildModels, type HistoryModels, type Models } from './models'
import { DEFAULT_POWER_WEIGHTS } from './power'
import { keepStrength, type StrengthRead } from './strength'
import type { LeagueData } from '@/data/useLeagueData'
import type { ModelConfig } from './war'

/** What the page reads from a build: the analysis (before power weights), the history-based models and the rest. */
export type Built = {
  core: Analysis
  history: HistoryModels
  models: Models
  /** Roster strength going into the last settled week, when the worker made the build (src/engine/strength). */
  strength?: StrengthRead | null
}

/**
 * The build exactly as the page has always made it: your nudges laid on the league, the analysis of the league as
 * loaded (for the history, which reads results alone) and of the nudged one, then the models.
 */
export const build = (loaded: LeagueData, live: Adjustments, model: ModelConfig): Built & { data: LeagueData; coreLoaded: Analysis } => {
  const data = applyAdjustments(loaded, live)
  const coreLoaded = analyze(loaded, model, DEFAULT_POWER_WEIGHTS)
  const core = data === loaded ? coreLoaded : analyze(data, model, DEFAULT_POWER_WEIGHTS)
  const history = buildHistory(loaded, coreLoaded)
  const models = buildModels(data, core, history)
  return { data, coreLoaded, core, history, models }
}

/**
 * A build kept between runs, for a worker: the league stays put, and a run that changes only your nudges reuses the
 * analysis and history of the league as loaded (as the page's memos do).
 */
export const createBuilder = () => {
  let held: { loaded: LeagueData; model: string; coreLoaded: Analysis; history: HistoryModels } | null = null
  /** `step`: called between the build's parts, so a worker can say it is still working (src/engine/engineClient's watch). */
  return (loaded: LeagueData, live: Adjustments, model: ModelConfig, step: () => void = () => {}) => {
    const m = JSON.stringify(model)
    if (!held || held.loaded !== loaded || held.model !== m) {
      const coreLoaded = analyze(loaded, model, DEFAULT_POWER_WEIGHTS)
      step()
      held = { loaded, model: m, coreLoaded, history: buildHistory(loaded, coreLoaded) }
      step()
    }
    const data = applyAdjustments(loaded, live)
    const core = data === loaded ? held.coreLoaded : analyze(data, model, DEFAULT_POWER_WEIGHTS)
    step()
    return { data, core, history: held.history, models: buildModels(data, core, held.history) }
  }
}

type Key = string | number
type Path = Key[]

/** A build ready to post: plain data, with the league's own objects taken out (`refs`: where each goes, where from). */
export type Packed = { built: unknown; refs: [Path, Path][]; fns: Path[] }

/** How deep into the league its objects are looked for: the league's fields, their entries and those entries' parts. */
const DEPTH = 3

/** Every object in `data` down to DEPTH, by the path it is first found at. */
const index = (data: LeagueData) => {
  const at = new Map<object, Path>()
  const path: Path = []
  const visit = (v: unknown, d: number) => {
    if (v === null || typeof v !== 'object' || at.has(v)) return
    at.set(v, path.slice())
    if (d >= DEPTH || ArrayBuffer.isView(v) || v instanceof Set || v instanceof Map) return
    for (const k of Object.keys(v)) {
      path.push(Array.isArray(v) ? Number(k) : k)
      visit((v as Record<string, unknown>)[k], d + 1)
      path.pop()
    }
  }
  visit(data, 0)
  return at
}

/**
 * `built` as plain data for postMessage: a copy (shared parts stay shared) in which every object that belongs to
 * `data` is left as null and listed in `refs`, and every function is left out and listed in `fns`.
 */
export const pack = (built: Built, data: LeagueData): Packed => {
  const league = index(data)
  const copies = new Map<object, unknown>()
  const refs: [Path, Path][] = []
  const fns: Path[] = []
  const path: Path = []
  const copy = (v: unknown): unknown => {
    if (typeof v === 'function') {
      fns.push(path.slice())
      return undefined
    }
    if (v === null || typeof v !== 'object') return v
    const from = league.get(v)
    if (from) {
      refs.push([path.slice(), from])
      return null
    }
    const seen = copies.get(v)
    if (seen !== undefined) return seen
    // Sets, maps and typed arrays hold plain values here, and structured clone copies them as they are.
    if (ArrayBuffer.isView(v) || v instanceof Set || v instanceof Map || v instanceof Date) {
      copies.set(v, v)
      return v
    }
    const out = (Array.isArray(v) ? new Array(v.length) : {}) as Record<Key, unknown>
    copies.set(v, out)
    for (const k of Object.keys(v)) {
      path.push(Array.isArray(v) ? Number(k) : k)
      out[k] = copy((v as Record<string, unknown>)[k])
      path.pop()
    }
    return out
  }
  return { built: copy(built), refs, fns }
}

/** The functions a build holds, which `unpack` knows how to make again. */
const KNOWN_FNS = ['models.forecast.mean', 'models.forecast.simInput.mean']

const read = (root: unknown, path: Path) => {
  let v = root
  for (const k of path) {
    if (v === null || typeof v !== 'object') throw new Error(`engine: no ${path.join('.')} in the league`)
    v = (v as Record<Key, unknown>)[k]
  }
  if (v === undefined) throw new Error(`engine: no ${path.join('.')} in the league`)
  return v
}

/**
 * A packed build made whole on the page: each object taken out is the page's own (from `data`, the league the build
 * was asked for, nudges applied), and the forecast's functions are made again. Throws on anything it cannot place,
 * so the caller can build on the main thread instead.
 */
export const unpack = (packed: Packed, data: LeagueData): Built => {
  for (const f of packed.fns) if (!KNOWN_FNS.includes(f.join('.'))) throw new Error(`engine: cannot rebuild ${f.join('.')}`)
  const built = packed.built as Built
  for (const [to, from] of packed.refs) {
    const parent = read(built, to.slice(0, -1)) as Record<Key, unknown>
    parent[to[to.length - 1]] = read(data, from)
  }
  const f = built.models.forecast
  if (f) {
    f.mean = forecastMean(f.byId)
    f.simInput.mean = persistMean(f.mean, f.simInput.teams)
  }
  if (built.strength) keepStrength(built.core.teams, built.strength)
  return built
}
