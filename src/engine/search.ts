// One trade search per analysis and config, shared by every view that wants it.
// The search takes a few hundred milliseconds (several times that on a slow phone); the dashboard widget and the
// Trades page asking for the same thing should pay for it once. It runs in the engine's worker, which holds the same
// analysis (src/engine/engineClient askEngine); where there is none, in steps on the page's shared work queue
// (src/engine/simRunner), a few milliseconds a turn, so the page keeps drawing while it goes (searchTradesAsync). A caller
// that cannot wait (a sheet's deals, the assistant) runs what is left of it at once (searchTrades).

import type { Analysis } from './analysis'
import { DEFAULT_TRADE_CONFIG, findTargets, SUGGESTED_TRADE_CONFIG, type TradeConfig, type TradeIdea, type TradeTarget } from './trades'
import { askEngine } from './engineClient'
import { tradeBase, tradeSteps } from './tradeBase'
import { hurry, runSteps, type Task } from './simRunner'
import { targetPackages } from './tradeFor'
import type { LeagueData } from '@/data/useLeagueData'

// Keyed on the market-value table, which keeps its identity across composite
// weight changes (see withWeights) but is rebuilt whenever prices can move.
const cache = new WeakMap<Record<string, number>, Map<string, Searched>>()

export { tradeBase }

export type Searched = { ideas: TradeIdea[]; ms: number }

/** The full effective config and its key, so callers that spell out a default share the entry. */
const configKey = (config: Partial<TradeConfig>) => {
  const full: TradeConfig = { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG, ...config }
  return { full, key: JSON.stringify(full) }
}
const DEFAULT_KEY = configKey({})

const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * A search under way: its steps (shared by the queue and by a caller that finishes it at once), how long they have
 * taken, and its answer once there is one. An error is kept as the answer, so every reader sees it.
 */
type Running = {
  gen: Generator<void, TradeIdea[]>
  full: TradeConfig
  ms: number
  out: Searched | null
  error: unknown
  /** `task`: its place on the page's queue, when it runs there. */
  run: { done: Promise<Searched | null>; task: Task | null; urgent: boolean; stop: AbortController; waiting: number } | null
}
const running = new WeakMap<Record<string, number>, Map<string, Running>>()

/** The search for this analysis and config: already answered, under way, or newly set up (not yet started). */
const entryFor = (data: LeagueData, analysis: Analysis, config: Partial<TradeConfig>) => {
  const { full, key } = Object.keys(config).length ? configKey(config) : DEFAULT_KEY
  let byConfig = cache.get(analysis.market)
  if (!byConfig) cache.set(analysis.market, (byConfig = new Map()))
  const hit = byConfig.get(key)
  if (hit) return { hit, key, byConfig }
  let live = running.get(analysis.market)
  if (!live) running.set(analysis.market, (live = new Map()))
  let e = live.get(key)
  if (!e) {
    e = { gen: tradeSteps(data, analysis, full), full, ms: 0, out: null, error: null, run: null }
    live.set(key, e)
  }
  return { entry: e, key, byConfig, live }
}

/** Take one step of a search, or all of them (`all`); true once it has its answer (or failed). */
const advance = (e: Running, all: boolean, settle: () => void) => {
  if (e.out || e.error) return true
  const t0 = clock()
  try {
    for (;;) {
      const r = e.gen.next()
      if (r.done) {
        e.out = { ideas: r.value, ms: e.ms + clock() - t0 }
        break
      }
      if (!all) {
        e.ms += clock() - t0
        return false
      }
    }
  } catch (err) {
    e.error = err ?? new Error('Trade search failed')
  }
  settle()
  return true
}

/**
 * The trade search for this analysis and config, run once and shared. `cachedOnly` answers only from what has been
 * run already (undefined when it has not), so a view can tell whether it must wait. Without it the search is run to
 * its end at once: what a background run has done already counts. Throws what the search threw.
 */
export function searchTrades(data: LeagueData, analysis: Analysis, config: Partial<TradeConfig> | undefined, opts: { cachedOnly: true }): Searched | undefined
export function searchTrades(data: LeagueData, analysis: Analysis, config?: Partial<TradeConfig>, opts?: { cachedOnly?: false }): Searched
export function searchTrades(data: LeagueData, analysis: Analysis, config: Partial<TradeConfig> = {}, opts: { cachedOnly?: boolean } = {}): Searched | undefined {
  if (opts.cachedOnly) {
    const { key } = Object.keys(config).length ? configKey(config) : DEFAULT_KEY
    return cache.get(analysis.market)?.get(key)
  }
  const r = entryFor(data, analysis, config)
  if (r.hit) return r.hit
  const e = r.entry!
  advance(e, true, () => settle(e, r.key, r.byConfig, r.live!))
  if (e.error) throw e.error
  return e.out!
}

const settle = (e: Running, key: string, byConfig: Map<string, Searched>, live: Map<string, Running>) => {
  if (e.out) byConfig.set(key, e.out)
  if (live.get(key) === e) live.delete(key)
}

/**
 * The trade search run off the main thread (or in steps on the shared work queue, src/engine/simRunner), joined by every
 * caller that asks for the same analysis and config. `urgent` when someone is looking at the answer: steps then run between frames, not only
 * in idle moments. Resolves to the answer, or null if `signal` was aborted first; a search no caller waits for any
 * more stops at its next step (and starts again where it was if asked for again). Rejects with what the search threw.
 */
export const searchTradesAsync = (
  data: LeagueData,
  analysis: Analysis,
  config: Partial<TradeConfig> = {},
  opts: { urgent?: boolean; signal?: AbortSignal } = {},
): Promise<Searched | null> => {
  const r = entryFor(data, analysis, config)
  if (r.hit) return Promise.resolve(r.hit)
  const e = r.entry!
  if (e.error) return Promise.reject(e.error)
  if (opts.signal?.aborted) return Promise.resolve(null)
  // A run every caller has left is on its way out of the queue: a new caller starts it again from where it stopped.
  if (!e.run || e.run.stop.signal.aborted) {
    const stop = new AbortController()
    const steps = function* (): Generator<void, Searched | null> {
      while (!advance(e, false, () => settle(e, r.key, r.byConfig, r.live!))) yield
      return e.out
    }
    const local = () => {
      const { done, task } = runSteps(steps(), { urgent: run.urgent, signal: stop.signal })
      run.task = task
      return done
    }
    const run: NonNullable<Running['run']> = { done: Promise.resolve(null), task: null, urgent: !!opts.urgent, stop, waiting: 0 }
    run.done = askEngine(analysis.market, { what: 'trades', config: e.full }, stop.signal).then((got) => {
      if (stop.signal.aborted) return null
      // A caller that could not wait may have finished it here meanwhile.
      if (!got || e.out || e.error) return e.out ?? local()
      e.out = { ideas: got.value, ms: got.ms }
      settle(e, r.key, r.byConfig, r.live!)
      return e.out
    })
    e.run = run
    // Dropped (no one waiting) or over: the next ask queues it again from where it stopped.
    void run.done.then(() => {
      if (e.run === run) e.run = null
    })
  } else if (opts.urgent) {
    e.run.urgent = true
    if (e.run.task) hurry(e.run.task)
  }
  const run = e.run
  run.waiting++
  return new Promise<Searched | null>((resolve, reject) => {
    let left = false
    const leave = () => {
      if (left) return
      left = true
      if (--run.waiting <= 0 && !e.out && !e.error) run.stop.abort()
    }
    opts.signal?.addEventListener('abort', () => {
      leave()
      resolve(null)
    })
    run.done.then(() => {
      leave()
      if (e.error) reject(e.error)
      else resolve(e.out)
    })
  })
}

// Deals for one player, per analysis: the sheet that offers them can be opened, closed and opened again for free.
const forCache = new WeakMap<Record<string, number>, Map<string, TradeIdea[]>>()

/**
 * Every deal priced for one player on another roster (src/engine/tradeFor targetPackages): the trade search's deals that land
 * him, and the one- and two-player packages from your roster built around him. `cachedOnly` answers only from what
 * has been worked out already (undefined when it has not), so a view can tell whether it must wait.
 */
export function tradeForIdeas(data: LeagueData, analysis: Analysis, target: string, opts: { cachedOnly: true }): TradeIdea[] | undefined
export function tradeForIdeas(data: LeagueData, analysis: Analysis, target: string, opts?: { cachedOnly?: false }): TradeIdea[]
export function tradeForIdeas(data: LeagueData, analysis: Analysis, target: string, opts: { cachedOnly?: boolean } = {}): TradeIdea[] | undefined {
  const owner = analysis.rosteredBy[target]
  const key = `${target}:${owner ?? ''}`
  let byTarget = forCache.get(analysis.market)
  if (!byTarget) forCache.set(analysis.market, (byTarget = new Map()))
  const hit = byTarget.get(key)
  if (hit || opts.cachedOnly) return hit
  const base = tradeBase(data, analysis)
  const partner = owner != null ? analysis.teamById[owner] : null
  const ideas =
    !base || !partner || owner === analysis.myRosterId
      ? []
      : targetPackages({ ...base, partner: { rosterId: partner.rosterId, players: partner.players }, target, searched: searchTrades(data, analysis).ideas })
  byTarget.set(key, ideas)
  return ideas
}

/**
 * Free agents who would start for you (or for `rosterId`), best first, with the cut the add
 * forces already priced in. Only the top of the pool by expected points is
 * solved, which is where every useful add lives.
 */
export const waiverTargets = (data: LeagueData, analysis: Analysis, opts: { pool?: number; limit?: number; weeks?: number[]; rosterId?: number } = {}): TradeTarget[] => {
  const rid = opts.rosterId ?? analysis.myRosterId
  if (rid == null || !data.horizon.length) return []
  // Only the weeks asked for (in the playoffs, the ones you still play): a pickup is worth what he adds to those.
  const horizon = opts.weeks ? data.horizon.filter((h) => opts.weeks!.includes(h.week)) : data.horizon
  if (!horizon.length) return []
  const perWeek = opts.weeks ? meanPts(horizon) : analysis.horizon.perWeek
  const fa = Object.keys(perWeek)
    .filter((id) => data.players[id] && analysis.rosteredBy[id] == null)
    .sort((a, b) => perWeek[b] - perWeek[a])
    .slice(0, opts.pool ?? 150)
  const base = tradeBase(data, analysis, rid)
  return base ? findTargets({ ...base, horizon, pts: perWeek, others: [], rosteredBy: analysis.rosteredBy, freeAgents: fa, limit: opts.limit ?? 40 }) : []
}

/** Each player's mean points over some weeks (a week he has no projection counts as zero). */
const meanPts = (horizon: LeagueData['horizon']) => {
  const out: Record<string, number> = {}
  for (const h of horizon) for (const [id, p] of Object.entries(h.pts)) out[id] = (out[id] ?? 0) + p / horizon.length
  return out
}
