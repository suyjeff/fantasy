// The page's side of the model build (src/engine/engine): builds run in a worker (src/engine/engine.worker.ts) so the main thread
// stays free while the season simulation runs, and on the main thread, as they always did, where a worker cannot be
// made (an old browser, a blocked script) or fails.
//
// The league goes to the worker once per model key (src/data/leagueMerge): a patch of it, or a change to your nudges or the
// model settings, sends only those. One build runs at a time and only the latest asked for waits behind it; a build
// asked for again before it starts is dropped, and one superseded while it runs is ignored when it lands.

import type { Adjustments } from './adjust'
import { build, unpack, type Built, type Packed } from './engine'
import { modelKey } from '@/data/leagueMerge'
import type { LeagueData } from '@/data/useLeagueData'
import type { ModelConfig } from './war'

export type EngineIn = { type: 'league'; key: number; data: LeagueData } | { type: 'run'; id: number; key: number; live: Adjustments; model: ModelConfig }
export type EngineOut =
  | {
      type: 'done'
      id: number
      packed: Packed
      /** The worker's time on it, ms: keying it, looking for it in the cache, building it (0 for a kept one), packing it. */
      ms: { key: number; cache: number; build: number; pack: number }
    }
  | { type: 'error'; id: number; message: string }
  | { type: 'stat'; what: string; ms: number }
  /** Still building: sent as a build starts and between its parts. */
  | { type: 'alive' }

/** A build asked for: `done` resolves to it, or to null once cancelled. */
export type EngineJob = { done: Promise<Built | null>; cancel: () => void }

type Job = {
  id: number
  loaded: LeagueData
  data: LeagueData
  live: Adjustments
  model: ModelConfig
  cancelled: boolean
  resolve: (b: Built | null) => void
  reject: (e: unknown) => void
}

/**
 * A worker that has said nothing for this long while the page is in view is taken for hung: it is replaced, and what it
 * was building is built here. It says something as each build starts and between the build's parts, each well under a
 * second on a fast machine and a few on a slow phone. Time the page spends hidden (a frozen background tab) is not
 * counted.
 */
const SILENCE_MS = 15000
/** Hangs before builds stay on the main thread for the rest of the visit. */
const MAX_STALLS = 2

const now = () => performance.now()
/** A timing for DevTools' performance panel (and the audits, which read them back). */
const note = (what: string, ms: number) => {
  try {
    performance.measure(`engine ${what}`, { start: now() - ms, duration: ms })
  } catch {
    // No user timing: nothing to note.
  }
}

let worker: Worker | null = null
/** The worker could not be made or has failed: every build runs on the main thread from here on. */
let broken = typeof Worker === 'undefined'
const keys = new WeakMap<LeagueData, number>()
let nextKey = 1
let sentKey = 0
let nextId = 1
let running: Job | null = null
let waiting: Job | null = null
let stalls = 0
let watch: ReturnType<typeof setInterval> | null = null
let silent = 0
let lastTick = 0

/** On the main thread, in a task of its own so whatever asked for it has painted first. */
const runHere = (job: Job) => {
  setTimeout(() => {
    if (job.cancelled) return job.resolve(null)
    try {
      const { core, history, models } = build(job.loaded, job.live, job.model)
      job.resolve({ core, history, models })
    } catch (e) {
      job.reject(e)
    }
  }, 0)
}

/** The worker is gone: what it had runs here. `forGood`: no worker again this visit. */
const drop = (forGood: boolean) => {
  if (forGood) broken = true
  worker?.terminate()
  worker = null
  sentKey = 0
  stopWatch()
  const jobs = [running, waiting].filter((j): j is Job => !!j)
  running = waiting = null
  jobs.forEach(runHere)
}
/** The script did not load (a deploy took it away, a policy blocked it) or a message could not be read: for good. */
const giveUp = () => drop(true)

const heard = () => {
  silent = 0
  lastTick = now()
}
const stopWatch = () => {
  if (watch) clearInterval(watch)
  watch = null
}
/** Counts the worker's silence while a build runs, in view only; a tick late by more than two seconds (the page itself
 *  was paused) counts as two. */
const startWatch = () => {
  heard()
  watch ??= setInterval(() => {
    const t = now()
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') silent += Math.min(t - lastTick, 2000)
    lastTick = t
    if (silent < SILENCE_MS) return
    stalls++
    drop(stalls >= MAX_STALLS)
  }, 1000)
}

const onMessage = (e: MessageEvent<EngineOut>) => {
  const t0 = now()
  const msg = e.data
  const read = now() - t0
  heard()
  if (msg.type === 'alive') return
  if (msg.type === 'stat') return note(msg.what, msg.ms)
  const job = running
  if (!job || job.id !== msg.id) return
  stopWatch()
  running = null
  if (msg.type === 'error') runHere(job)
  else if (job.cancelled) job.resolve(null)
  else {
    for (const k of ['key', 'cache', 'build', 'pack'] as const) if (msg.ms[k]) note(k, msg.ms[k])
    note('build in', read)
    const t1 = now()
    try {
      job.resolve(unpack(msg.packed, job.data))
      note('unpack', now() - t1)
    } catch {
      runHere(job)
    }
  }
  if (waiting) {
    const next = waiting
    waiting = null
    start(next)
  }
}

const spawn = () => {
  if (worker || broken) return worker
  try {
    worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = onMessage
    // The script did not load (a deploy took it away, a policy blocked it) or threw: build here instead.
    worker.onerror = giveUp
    worker.onmessageerror = giveUp
  } catch {
    broken = true
    worker = null
  }
  return worker
}

const start = (job: Job) => {
  const w = spawn()
  if (!w) return runHere(job)
  running = job
  const basis = modelKey(job.loaded)
  let key = keys.get(basis)
  if (key === undefined) keys.set(basis, (key = nextKey++))
  try {
    if (key !== sentKey) {
      const t0 = now()
      w.postMessage({ type: 'league', key, data: job.loaded } satisfies EngineIn)
      note('league out', now() - t0)
      sentKey = key
    }
    w.postMessage({ type: 'run', id: job.id, key, live: job.live, model: job.model } satisfies EngineIn)
  } catch {
    // Something in the league that cannot be copied: this build, and the rest, run here.
    sentKey = 0
    running = null
    broken = true
    return runHere(job)
  }
  startWatch()
}

/**
 * The models for `loaded` with your nudges (`live`, already laid on it as `data`) and the model settings: the same
 * build src/App made in render, off the main thread where it can be.
 */
export const runEngine = (loaded: LeagueData, data: LeagueData, live: Adjustments, model: ModelConfig): EngineJob => {
  let job!: Job
  const done = new Promise<Built | null>((resolve, reject) => {
    job = { id: nextId++, loaded, data, live, model, cancelled: false, resolve, reject }
  })
  if (broken) runHere(job)
  else if (running) {
    // Only the latest build waits: the one it replaces was never started.
    waiting?.resolve(null)
    waiting = job
  } else start(job)
  const cancel = () => {
    job.cancelled = true
    if (waiting === job) {
      waiting = null
      job.resolve(null)
    }
  }
  return { done, cancel }
}

/** Starts the worker (its script and the model code in it) while the league loads, so the first build does not wait for it. */
export const preloadEngine = () => void spawn()
