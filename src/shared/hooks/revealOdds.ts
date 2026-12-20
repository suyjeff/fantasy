import { useEffect, useState } from 'react'
import type { Analysis } from '@/engine/analysis'
import type { Models } from '@/engine/models'
import { joinOdds, mergeSims, RECAP_SLICE, recapOddsRuns, type Odds, type Recap } from '@/engine/recap'
import type { SimCounts } from '@/engine/forecast'
import { hurry, runSteps, type Task } from '@/engine/simRunner'
import type { LeagueData } from '@/data/useLeagueData'
import type { RevealSource } from './useReveal'

// The reveal's playoff odds, before and after the week: thousands of simulated seasons, run a slice at a time on the
// page's shared work queue (src/engine/simRunner) so they never hold up a frame. They start ahead of time only when the reveal
// is about to open by itself (useReveal), or when something showing it asks (prime); otherwise when it opens. One entry
// per recap serves every caller. A run nobody waits for any more stops at its next slice, keeping the slices it has
// done, and picks up from there if asked for again.

type Run = { done: Promise<Record<number, Odds> | null>; task: Task; stop: AbortController; holders: number }
type Entry = {
  value: Record<number, Odds> | null
  /** The slices simulated so far: before the week, and after it (unless the forecast's own seasons stand for after). */
  before: SimCounts[]
  after: SimCounts[]
  steps: () => Generator<void, Record<number, Odds>>
  run: Run | null
}
const cache = new WeakMap<Recap, Entry>()

/** Priority among urgent work while a reveal is open and waiting on its odds: ahead of the background simulations. */
const OPEN_PRIORITY = 2

const entryFor = (source: RevealSource, data: LeagueData, analysis: Analysis, models: Models): Entry | null => {
  const f = models.forecast
  if (!f) return null
  const hit = cache.get(source.recap)
  if (hit) return hit
  const rosterIds = analysis.teams.map((t) => t.rosterId)
  const runs = recapOddsRuns({
    recap: source.recap,
    priorWeeks: source.priorWeeks,
    matchupsByWeek: source.matchupsByWeek,
    slots: analysis.slots,
    players: data.players,
    rosterIds,
    forecast: f,
    schedule: models.forecastInput.schedule,
    weeksLeft: data.futureWeeks.filter((w) => w > source.recap.week).length,
  })
  // After the latest settled week is now: the forecast's own odds, not a second run of the same seasons. (A week whose
  // games are all final before Sleeper settles it is revealed with its results counted; the rest of the app counts it
  // once it is settled, on these same seasons.)
  const settled = data.regularWeeks.length ? Math.max(...data.regularWeeks) : null
  const now = settled === source.recap.week ? f.sim : null
  const slices = Math.ceil(f.sims / RECAP_SLICE)
  const entry: Entry = {
    value: null,
    before: [],
    after: [],
    run: null,
    // A slice per step, before and after in turn.
    *steps() {
      const { before, after } = entry
      while (before.length < slices || (!now && after.length < slices)) {
        const k = before.length
        if (now || after.length === k) before.push(runs.before(k, RECAP_SLICE))
        else after.push(runs.after(before.length - 1, RECAP_SLICE))
        yield
      }
      return joinOdds(rosterIds, mergeSims(before), now ?? mergeSims(after))
    },
  }
  cache.set(source.recap, entry)
  return entry
}

/**
 * Start (or join) the odds for a recap: `done` resolves to them, or to null if `signal` aborts first. While anyone
 * holds it the run goes on; once every holder has aborted it stops. `urgent` when the reveal is open and waiting.
 * Null when the league has no season model to simulate with.
 */
export const revealOdds = (
  source: RevealSource,
  data: LeagueData,
  analysis: Analysis,
  models: Models,
  opts: { urgent?: boolean; signal?: AbortSignal } = {},
): { value: Record<number, Odds> | null; done: Promise<Record<number, Odds> | null> } | null => {
  const e = entryFor(source, data, analysis, models)
  if (!e) return null
  if (e.value) return { value: e.value, done: Promise.resolve(e.value) }
  if (opts.signal?.aborted) return { value: null, done: Promise.resolve(null) }
  if (!e.run || e.run.stop.signal.aborted) {
    const stop = new AbortController()
    const { done, task } = runSteps(e.steps(), { urgent: !!opts.urgent, priority: opts.urgent ? OPEN_PRIORITY : undefined, signal: stop.signal })
    const run: Run = { done: done.then((v) => (v ? (e.value = v) : null)), task, stop, holders: 0 }
    e.run = run
    void run.done.then(() => {
      if (e.run === run) e.run = null
    })
  } else if (opts.urgent) hurry(e.run.task, OPEN_PRIORITY)
  const run = e.run
  run.holders++
  let held = true
  const release = () => {
    if (!held) return
    held = false
    if (--run.holders <= 0 && !e.value) run.stop.abort()
  }
  void run.done.then(release)
  const done = opts.signal
    ? new Promise<Record<number, Odds> | null>((resolve) => {
        opts.signal!.addEventListener('abort', () => {
          release()
          resolve(null)
        })
        run.done.then(resolve)
      })
    : run.done
  return { value: null, done }
}

/** The odds for the reveal on screen: null until they land. */
export const useRevealOdds = (source: RevealSource, data: LeagueData, analysis: Analysis, models: Models) => {
  const [odds, setOdds] = useState<Record<number, Odds> | null>(() => cache.get(source.recap)?.value ?? null)
  useEffect(() => {
    const stop = new AbortController()
    const e = revealOdds(source, data, analysis, models, { urgent: true, signal: stop.signal })
    if (!e) return
    if (e.value) {
      setOdds(e.value)
      return
    }
    e.done.then((v) => v && !stop.signal.aborted && setOdds(v))
    return () => stop.abort()
  }, [source, data, analysis, models])
  return odds
}
