// A league read again in the background, laid over the one on screen so that only what moved gets a new identity.
//
// Everything costly downstream (the analysis, Elo and the backtest, the season simulation, the slate, the trade search,
// the reveal's odds) is built from the league data and memoized on it. A background check that finds new copies of the
// feeds used to swap in a whole new LeagueData, so all of it ran again even when what moved was only a feed nothing
// models: the trending adds, or the points of a week being played (the live poll reads those on its own). Here such a
// change becomes a patch: a new top-level object (so whatever reads the patched fields draws them) that names the league
// it was patched from as its model basis (modelKey). The model builders (analyze, buildHistory, buildModels,
// applyAdjustments) and the hooks that memoize on the league (useSlate, useReveal) key on that basis, so a patch costs
// them nothing. A change to anything a model reads is a rebuild: a new basis, with every unchanged part keeping its
// identity, so memos keyed on a part (the players, the schedule) still hold.

import type { SleeperMatchup } from './types'
import type { LeagueData } from './useLeagueData'

const bases = new WeakMap<object, LeagueData>()

/**
 * The league whose model inputs `d` shares: `d` itself unless it is a patch (patchLeague), then the league it was
 * patched from. Two leagues with one model key build the same analysis, history, models and slate.
 */
export const modelKey = (d: LeagueData): LeagueData => bases.get(d) ?? d

/** Whether `d` is a patch of a league built earlier (so a model memoized on its key can be reused for it). */
export const isPatch = (d: LeagueData) => bases.has(d)

/** `d` with `patch` laid over it: a new object, the same model key. Only for fields no model reads (see mergeLeague). */
export const patchLeague = (d: LeagueData, patch: Partial<LeagueData>): LeagueData => {
  const out = { ...d, ...patch }
  bases.set(out, modelKey(d))
  return out
}

/**
 * Remember, for something derived from a league (applyAdjustments' copy), the league it was derived from: `derived` then
 * reads as a patch of `basis`.
 */
export const deriveLeague = (derived: LeagueData, basis: LeagueData) => {
  if (derived !== basis) bases.set(derived, modelKey(basis))
  return derived
}

/** Structural equality of JSON-shaped data (what the loader builds: objects, arrays, numbers, strings, null). */
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b)
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(b)) return false
  if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false
    if (!same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false
  }
  return true
}

/** A matchup's fields that move with each play: what the live poll reads again, and no model reads. */
const POINTS = new Set(['points', 'players_points', 'starters_points', 'custom_points'])
const withoutPoints = (ms: SleeperMatchup[] | undefined) =>
  (ms ?? []).map((m) => Object.fromEntries(Object.entries(m).filter(([k]) => !POINTS.has(k))))

/** Fields no model reads: a change in them alone is patched in. */
const VOLATILE = new Set<keyof LeagueData>(['trending', 'warnings'])
/** Never compared: a new load always has a new one. */
const IGNORED = new Set<keyof LeagueData>(['loadId'])

/** Whether two copies of a week's matchups differ only in points. */
export const pointsOnly = (a: SleeperMatchup[] | undefined, b: SleeperMatchup[] | undefined) => same(withoutPoints(a), withoutPoints(b))

export type Merged = { data: LeagueData; kind: 'none' | 'patch' | 'rebuild'; /** The fields that moved, for a test or a log. */ fields: string[] }

/**
 * `fresh` (the league loaded again) laid over `drawn` (the one on screen). Every part equal to the drawn one keeps the
 * drawn object, down to each week of the per-week tables. Then:
 *   none     nothing moved: `drawn` itself, nothing to redraw;
 *   patch    only fields no model reads moved (trending, warnings, the games' status in the schedule, points in the
 *            weeks still being played): a patch of `drawn`, same model key;
 *   rebuild  a model input moved: a new league, its own model key.
 */
export const mergeLeague = (drawn: LeagueData, fresh: LeagueData): Merged => {
  const out = { ...fresh } as Record<string, unknown>
  const d = drawn as unknown as Record<string, unknown>
  const f = fresh as unknown as Record<string, unknown>
  const fields: string[] = []
  let model = false
  const mark = (k: string, isModel: boolean) => {
    fields.push(k)
    if (isModel) model = true
  }
  // Weeks from here on are still being played (or not yet): their points are the live poll's.
  const live = drawn.currentWeek != null && drawn.currentWeek === fresh.currentWeek ? drawn.currentWeek : Infinity
  for (const k of new Set([...Object.keys(d), ...Object.keys(f)])) {
    if (IGNORED.has(k as keyof LeagueData)) continue
    const a = d[k]
    const b = f[k]
    if (a === b || same(a, b)) {
      out[k] = a
      continue
    }
    if (k === 'matchupsByWeek' && a && b) {
      const am = a as Record<number, SleeperMatchup[]>
      const bm = b as Record<number, SleeperMatchup[]>
      const merged: Record<number, SleeperMatchup[]> = {}
      let isModel = !same(Object.keys(am), Object.keys(bm))
      for (const w of Object.keys(bm).map(Number)) {
        if (same(am[w], bm[w])) merged[w] = am[w]
        else {
          merged[w] = bm[w]
          if (!(w >= live && pointsOnly(am[w], bm[w]))) isModel = true
        }
      }
      out[k] = merged
      mark(k, isModel)
    } else if (k === 'schedule' && a && b) {
      const as = a as NonNullable<LeagueData['schedule']>
      const bs = b as NonNullable<LeagueData['schedule']>
      const isModel = !(same(as.opp, bs.opp) && same(as.byes, bs.byes) && same(as.home, bs.home) && same(as.weeks, bs.weeks))
      // A status or kickoff moving is the live poll's: the parts the models read keep their identity.
      out[k] = isModel ? bs : { ...as, games: bs.games }
      mark(k, isModel)
    } else if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && ['weekPoints', 'projectionsByWeek', 'pastProjections', 'availability', 'usage', 'context'].includes(k)) {
      // Tables by week or by player: each unchanged entry keeps its identity.
      const ao = a as Record<string, unknown>
      const bo = b as Record<string, unknown>
      out[k] = Object.fromEntries(Object.keys(bo).map((x) => [x, same(ao[x], bo[x]) ? ao[x] : bo[x]]))
      mark(k, true)
    } else {
      out[k] = b
      mark(k, !VOLATILE.has(k as keyof LeagueData))
    }
  }
  if (!fields.length) return { data: drawn, kind: 'none', fields }
  if (!model) {
    // Same model: the drawn load's id, so nothing keyed on it (the live poll's forced read) runs again.
    out.loadId = drawn.loadId
    const data = out as unknown as LeagueData
    bases.set(data, modelKey(drawn))
    return { data, kind: 'patch', fields }
  }
  return { data: out as unknown as LeagueData, kind: 'rebuild', fields }
}
