// The playoff odds behind the What if picker and the paths sheet, per forecast: its seasons drawn once
// (src/engine/seasonBank), every scenario played from them on the shared queue and remembered by its picks. A newer forecast
// aborts the older one's work, so stale jobs neither run ahead of current picks nor hold the old arrays.

import type { Forecast, SimInput } from './forecast'
import { seasonRead } from './seasonRead'
import { pathsSteps, type Paths } from './playoffPaths'
import { bankSteps, drawSteps, leverSteps, newBank, reachSteps, type Bank, type BankRun, type Lever, type ReachRun } from './seasonBank'
import { hurry, runSteps, type Task } from './simRunner'

/** Priorities among urgent work: the drawing everything needs, then the odds someone is watching. */
const P = { bank: 3, scenario: 2, levers: 1, paths: 0 }

/** Work several callers may wait on: shared, and aborted once the last of them stops waiting. */
type Shared<T> = { promise: Promise<T | null>; ctl: AbortController; users: number }

type Entry = {
  bank: Bank
  ctl: AbortController
  ready: Promise<Bank | null>
  task: Task
  runs: Map<string, BankRun>
  levers: Map<string, Lever[]>
  leversLive: Map<string, Shared<Lever[]>>
  paths: Map<number, Paths>
  pathsLive: Map<number, Shared<Paths>>
  reachLive: Map<number, Shared<ReachRun>>
}

const entries = new WeakMap<SimInput, Entry>()
let latest: Entry | null = null

const remember = <V>(m: Map<string, V>, k: string, v: V, max = 48) => {
  m.delete(k)
  m.set(k, v)
  while (m.size > max) m.delete(m.keys().next().value as string)
  return v
}

const either = (a: AbortSignal, b?: AbortSignal): AbortSignal => {
  if (!b) return a
  const ctl = new AbortController()
  for (const s of [a, b]) {
    if (s.aborted) ctl.abort()
    else s.addEventListener('abort', () => ctl.abort(), { once: true })
  }
  return ctl.signal
}

/** Join (or start) shared work under `key`; the caller's `signal` withdraws only its own interest. */
const share = <K, T>(live: Map<K, Shared<T>>, key: K, entry: Entry, start: (signal: AbortSignal) => Promise<T | null>, signal?: AbortSignal) => {
  let job = live.get(key)
  if (!job) {
    const ctl = new AbortController()
    const started: Shared<T> = { ctl, users: 0, promise: Promise.resolve(null) }
    started.promise = start(either(entry.ctl.signal, ctl.signal)).finally(() => live.get(key) === started && live.delete(key))
    live.set(key, (job = started))
  }
  const j = job
  j.users++
  signal?.addEventListener(
    'abort',
    () => {
      if (--j.users > 0) return
      j.ctl.abort()
      if (live.get(key) === j) live.delete(key)
    },
    { once: true },
  )
  return j.promise
}

/** The forecast's bank, drawn in idle time unless `urgent`. A new forecast's bank aborts the last one's work. */
export const bankFor = (f: Forecast, urgent = false): Entry => {
  let e = entries.get(f.simInput)
  if (!e) {
    latest?.ctl.abort()
    const bank = newBank(f.simInput)
    const ctl = new AbortController()
    const { done, task } = runSteps(drawSteps(bank), { urgent, priority: P.bank, signal: ctl.signal })
    e = { bank, ctl, ready: done, task, runs: new Map(), levers: new Map(), leversLive: new Map(), paths: new Map(), pathsLive: new Map(), reachLive: new Map() }
    entries.set(f.simInput, e)
    latest = e
  } else if (urgent && !bankReady(e)) hurry(e.task, P.bank)
  return e
}
export const bankReady = (e: Entry) => e.bank.drawn >= e.bank.sims

export const cachedRun = (f: Forecast, key: string) => entries.get(f.simInput)?.runs.get(key)

/** Play a scenario (the forecast's run with its picks and luck); `ms` is the run's own compute, not its queue wait. */
export const playScenario = async (f: Forecast, input: SimInput, key: string, me: number | null, signal?: AbortSignal): Promise<{ run: BankRun; ms: number } | null> => {
  const e = bankFor(f, true)
  const hit = e.runs.get(key)
  if (hit) return { run: hit, ms: 0 }
  if (!(await e.ready) || signal?.aborted) return null
  // Someone is watching: one turn of up to 40 ms (a run is 10–25 ms on a laptop) rather than several with frames between.
  const job = runSteps(bankSteps(e.bank, input, me, 500), { signal: either(e.ctl.signal, signal), budget: 40, priority: P.scenario })
  const r = await job.done
  return r && { run: remember(e.runs, key, r), ms: job.task.spent }
}

/** Every open game priced for `me` under a scenario; `sims` below the bank's makes a quick pass. */
export const playLevers = (f: Forecast, input: SimInput, key: string, me: number, sims: number, signal?: AbortSignal): Promise<Lever[] | null> => {
  const e = bankFor(f, true)
  const k = `${key}#${me}#${sims}`
  const hit = e.levers.get(k)
  if (hit) return Promise.resolve(hit)
  return share(
    e.leversLive,
    k,
    e,
    async (sig) => {
      if (!(await e.ready) || sig.aborted) return null
      const r = await runSteps(leverSteps(e.bank, input, me, sims), { signal: sig, priority: P.levers }).done
      return r && remember(e.levers, k, r)
    },
    signal,
  )
}
export const cachedLevers = (f: Forecast, key: string, me: number, sims: number) => entries.get(f.simInput)?.levers.get(`${key}#${me}#${sims}`)

/** Your paths into the playoffs, worked out once per forecast; `signal` withdraws this caller's interest. */
export const playPaths = (f: Forecast, me: number, signal?: AbortSignal): Promise<Paths | null> => {
  const e = bankFor(f, true)
  const hit = e.paths.get(me)
  if (hit) return Promise.resolve(hit)
  return share(
    e.pathsLive,
    me,
    e,
    async (sig) => {
      const b = await e.ready
      if (!b || sig.aborted) return null
      const p = await runSteps(pathsSteps(b, f, me), { signal: sig, priority: P.paths }).done
      if (p) e.paths.set(me, p)
      return p
    },
    signal,
  )
}

const reaches = new WeakMap<SimInput, ReachRun>()

/** Every team's odds to play in and win each playoff round, from the forecast's seasons; worked out once per forecast. */
export const playReach = async (f: Forecast, signal?: AbortSignal): Promise<ReachRun | null> => {
  const known = cachedReach(f) ?? (await seasonRead(f))?.reach
  if (known) {
    reaches.set(f.simInput, known)
    return known
  }
  if (signal?.aborted) return null
  const e = bankFor(f, true)
  return share(
    e.reachLive,
    0,
    e,
    async (sig) => {
      const b = await e.ready
      if (!b || sig.aborted) return null
      const r = await runSteps(reachSteps(b, f.simInput), { signal: sig, priority: P.paths }).done
      if (r) reaches.set(f.simInput, r)
      return r
    },
    signal,
  )
}
export const cachedReach = (f: Forecast) => reaches.get(f.simInput) ?? null
