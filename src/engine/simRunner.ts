// Season simulations off the critical path: a full run is 4,000 seasons (about 30 ms on a laptop, four times that on a
// slow phone) and a page can want dozens, so they run in slices with the page given a turn between them. A slice is a
// range of the run's own seasons (SimInput.from) and slices add up exactly (addCounts).
//
// One queue serves the page and at most one pump is ever pending: an idle callback while only background work waits,
// a message-port turn (no 4 ms timer clamp) once urgent work arrives, the idle callback cancelled. Urgent work goes
// ahead of idle work, higher priority first; an aborted job is dropped at its next slice.

import { addCounts, finishSim, type SimCounts, type SimInput, type SimTeam } from './forecast'
import { simulateCounts } from './seasonBank'

/** Seasons per slice, sized from the measured cost so a slice takes about SLICE_MS. */
const SLICE = { max: 500, min: 50 }
const SLICE_MS = 6
/** Work per turn before the page gets the thread back. */
const BUDGET_MS = 12
/** Measured cost of a season, ms (a slow phone's is several times a laptop's). */
let perSeason = 0.1

/** A unit of sliced work: `step` does about `ms` of it and says whether it is finished. */
export type Task = {
  step: (ms: number) => boolean
  finish: () => void
  drop: () => void
  urgent: boolean
  /** Among urgent tasks, higher goes first. */
  priority?: number
  signal?: AbortSignal
  /** Work per turn, ms, for a task someone is watching: one longer turn instead of several. */
  budget?: number
  /** Time spent in its own steps, ms: the work, not the wait in the queue. */
  spent: number
}

const jobs: Task[] = []
type Win = typeof globalThis & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void }
let pending: { kind: 'idle'; handle: number } | { kind: 'turn' } | null = null

let port: MessagePort | null = null
const turn = () => {
  if (typeof MessageChannel === 'undefined' || typeof window === 'undefined') return void setTimeout(pump, 0)
  if (!port) {
    const ch = new MessageChannel()
    ch.port1.onmessage = pump
    port = ch.port2
  }
  port.postMessage(0)
}

const schedule = () => {
  if (!jobs.length) return
  const g = globalThis as Win
  const urgent = jobs.some((j) => j.urgent) || !g.requestIdleCallback
  if (pending?.kind === 'turn' || (pending?.kind === 'idle' && !urgent)) return
  if (pending?.kind === 'idle') g.cancelIdleCallback?.(pending.handle)
  if (urgent) {
    pending = { kind: 'turn' }
    turn()
  } else pending = { kind: 'idle', handle: g.requestIdleCallback!(pump, { timeout: 400 }) }
}

/** The highest-priority urgent job, else the oldest. */
const next = () => {
  let best = -1
  jobs.forEach((j, i) => {
    if (j.urgent && (best < 0 || (j.priority ?? 0) > (jobs[best].priority ?? 0))) best = i
  })
  return Math.max(0, best)
}

const pump = () => {
  pending = null
  const t0 = performance.now()
  while (jobs.length) {
    const i = next()
    const job = jobs[i]
    if (job.signal?.aborted) {
      jobs.splice(i, 1)
      job.drop()
      continue
    }
    const budget = job.budget ?? BUDGET_MS
    const t1 = performance.now()
    const finished = job.step(Math.max(2, Math.min(job.budget ?? SLICE_MS, budget - (t1 - t0))))
    job.spent += performance.now() - t1
    if (finished) {
      jobs.splice(i, 1)
      job.finish()
    }
    if (performance.now() - t0 + 2 >= budget) break
  }
  schedule()
}

const runTask = (task: Task) => {
  if (task.signal?.aborted) return task.drop()
  jobs.push(task)
  schedule()
}

/** Make a queued task urgent: someone is now waiting on it. */
export const hurry = (task: Task, priority?: number) => {
  if (priority != null) task.priority = priority
  if (task.urgent) return
  task.urgent = true
  schedule()
}

/** Simulate `input` in slices on the queue: exactly simulateSeason(input), or null if `signal` was aborted first. */
export const runSim = (input: SimInput, opts: { urgent?: boolean; signal?: AbortSignal } = {}): Promise<Record<number, SimTeam> | null> =>
  new Promise((resolve) => {
    const from = input.from ?? 0
    const end = from + input.sims
    let at = from
    const parts: SimCounts[] = []
    runTask({
      urgent: opts.urgent ?? true,
      signal: opts.signal,
      spent: 0,
      drop: () => resolve(null),
      finish: () => resolve(finishSim(addCounts(parts))),
      step: (ms) => {
        const n = Math.min(Math.max(SLICE.min, Math.min(SLICE.max, Math.floor(ms / perSeason))), end - at)
        const t1 = performance.now()
        if (n > 0) parts.push(simulateCounts({ ...input, from: at, sims: n }))
        if (n >= SLICE.min) perSeason = 0.7 * perSeason + (0.3 * (performance.now() - t1)) / n
        at += n
        return at >= end
      },
    })
  })

/**
 * Run a generator of work on the queue, a turn taking steps until its time is up. Resolves to its return value, or
 * null if `signal` was aborted first; the task is returned so a caller can `hurry` it or read its `spent`.
 */
export const runSteps = <T>(
  gen: Generator<unknown, T>,
  opts: { urgent?: boolean; priority?: number; signal?: AbortSignal; budget?: number } = {},
): { done: Promise<T | null>; task: Task } => {
  let resolve!: (v: T | null) => void
  const done = new Promise<T | null>((r) => (resolve = r))
  let value: T | null = null
  const task: Task = {
    urgent: opts.urgent ?? true,
    priority: opts.priority,
    signal: opts.signal,
    budget: opts.budget,
    spent: 0,
    drop: () => resolve(null),
    finish: () => resolve(value),
    step: (ms) => {
      const t0 = performance.now()
      do {
        const r = gen.next()
        if (r.done) {
          value = r.value
          return true
        }
      } while (performance.now() - t0 < ms)
      return false
    },
  }
  runTask(task)
  return { done, task }
}
