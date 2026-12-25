// The page's side of the model build (src/engine/engine): builds run in a worker (src/engine/engine.worker.ts) so the main thread
// stays free while the season simulation runs, and on the main thread, as they always did, where a worker cannot be
// made (an old browser, a blocked script) or fails.
//
// The league goes to the worker once per model key (src/data/leagueMerge): a patch of it, or a change to your nudges or the
// model settings, sends only those. One build runs at a time and only the latest asked for waits behind it; a build
// asked for again before it starts is dropped, and one superseded while it runs is ignored when it lands.
//
// What the page works out from a build once it is drawn (what each game this week is worth, the round odds, the trade
// search, a trade's odds) runs in the worker too, on the build it already holds (askEngine). An ask is only ever a shortcut: with no
// worker, or a build made here, it answers null and the page works it out itself.

import type { Adjustments } from './adjust'
import { build, unpack, type Built, type Packed } from './engine'
import { cachedBuild, cachedPart, inputsOf } from './engineCache'
import type { Leverage, TradeSides } from './forecast'
import type { SeasonRead } from './seasonBank'
import type { TradeConfig, TradeIdea } from './trades'
import { modelKey } from '@/data/leagueMerge'
import { newBody, pageVersion, type About, type BuildLink, type Use } from '@/data/savedLeague'
import type { LeagueData } from '@/data/useLeagueData'
import { whenIdle } from '@/shared/lib/idle'
import type { ModelConfig } from './war'

/** Something worked out from a build: the forecast's seasons read for this week, a trade search, or a trade's effect on the odds. */
export type Want = { what: 'season' } | { what: 'trades'; config: TradeConfig } | { what: 'leverage'; trade: TradeSides }
type Answer<W extends Want> = W extends { what: 'season' } ? SeasonRead : W extends { what: 'trades' } ? TradeIdea[] : Leverage | null

export type EngineIn =
  | { type: 'league'; key: number; data: LeagueData }
  | { type: 'run'; id: number; key: number; live: Adjustments; model: ModelConfig }
  /** `want` from the build of league `key` under these nudges and settings. */
  | { type: 'ask'; id: number; key: number; live: Adjustments; model: ModelConfig; want: Want }
  /** Nobody waits for that ask any more. */
  | { type: 'drop'; id: number }
  /** Save a league for the next visit (src/data/savedLeague saveLeague): league `from` as the worker has it (a number), or
   *  the copy of that name already saved, with `patch` laid over it. */
  | { type: 'save'; league: string; about: About; from: number | string; patch: Partial<LeagueData> | null }
  /** Build a league nobody is drawing yet, and save it for the next visit. */
  | { type: 'ready'; league: string; v: string; uses: Use[]; data: LeagueData; live: Adjustments; model: ModelConfig }
export type EngineOut =
  | {
      type: 'done'
      id: number
      packed: Packed
      /** What the build is kept under between visits (src/engine/engineCache), when it is. */
      kept: string | null
      /** The worker's time on it, ms: keying it, looking for it in the cache, building it (0 for a kept one), packing it. */
      ms: { key: number; cache: number; build: number; pack: number }
    }
  | { type: 'error'; id: number; message: string }
  /** An ask's answer and the time it took, ms; no value when it could not be worked out there. */
  | { type: 'answer'; id: number; value: unknown; ms: number }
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
/** Asks waiting for the worker's answer, by id. */
const asks = new Map<number, (a: { value: unknown; ms: number } | null) => void>()
/** Where a build came from, by the parts of it asks are made on (its market table, its forecast). */
type Origin = { loaded: LeagueData; live: Adjustments; model: ModelConfig; kept: string | null }
const origins = new WeakMap<object, Origin>()
/** The leagues to save for the next visit (keepLeague), and the last build made of each, by model key. */
const keeping = new WeakMap<LeagueData, { league: LeagueData; id: string; uses: Use[] }>()
const links = new WeakMap<LeagueData, BuildLink & { live: Adjustments; model: ModelConfig }>()
/** The league as the worker was sent it, by model key, and the one saved under each id: what a patch is laid over. */
const sentAs = new WeakMap<LeagueData, LeagueData>()
const savedAs = new Map<string, { league: LeagueData; body: string }>()
/** The build of a league read whole from the last visit, until it is drawn, by model key. */
const opened = new WeakMap<LeagueData, { link: BuildLink; packed: Promise<Packed | null> }>()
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
  for (const answer of asks.values()) answer(null)
  asks.clear()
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

/** A packed build made whole for the job that asked for it. Throws if it cannot be. */
const land = (job: Job, packed: Packed, kept: string | null) => {
  const built = unpack(packed, job.data)
  const origin: Origin = { loaded: job.loaded, live: job.live, model: job.model, kept }
  origins.set(built.core.market, origin)
  if (built.models.forecast) origins.set(built.models.forecast, origin)
  if (kept) {
    links.set(modelKey(job.loaded), { inputs: inputsOf(job.live, job.model), key: kept, live: job.live, model: job.model })
    save(job.loaded)
  }
  job.resolve(built)
}

const onMessage = (e: MessageEvent<EngineOut>) => {
  const t0 = now()
  const msg = e.data
  const read = now() - t0
  heard()
  if (msg.type === 'alive') return
  if (msg.type === 'stat') return note(msg.what, msg.ms)
  if (msg.type === 'answer') {
    const answer = asks.get(msg.id)
    asks.delete(msg.id)
    if (!running && !asks.size) stopWatch()
    return answer?.(msg.value === undefined ? null : { value: msg.value, ms: msg.ms })
  }
  const job = running
  if (!job || job.id !== msg.id) return
  if (!asks.size) stopWatch()
  running = null
  if (msg.type === 'error') runHere(job)
  else if (job.cancelled) job.resolve(null)
  else {
    for (const k of ['key', 'cache', 'build', 'pack'] as const) if (msg.ms[k]) note(k, msg.ms[k])
    note('build in', read)
    const t1 = now()
    try {
      land(job, msg.packed, msg.kept)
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

/** A league's number in messages, sent with it if the worker does not have it. Throws if it cannot be copied. */
const sendLeague = (w: Worker, loaded: LeagueData) => {
  const basis = modelKey(loaded)
  let key = keys.get(basis)
  if (key === undefined) keys.set(basis, (key = nextKey++))
  if (key !== sentKey) {
    const t0 = now()
    w.postMessage({ type: 'league', key, data: loaded } satisfies EngineIn)
    sentAs.set(basis, loaded)
    note('league out', now() - t0)
    sentKey = key
  }
  return key
}

const start = (job: Job) => {
  const w = spawn()
  if (!w) return runHere(job)
  running = job
  try {
    const key = sendLeague(w, job.loaded)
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
  const ask = () => {
    if (broken) runHere(job)
    else if (running) {
      // Only the latest build waits: the one it replaces was never started.
      waiting?.resolve(null)
      waiting = job
    } else start(job)
  }
  // The build kept with a league read whole from the last visit is read here too, so the first draw needs no worker.
  const last = opened.get(modelKey(loaded))
  opened.delete(modelKey(loaded))
  if (last && last.link.inputs === inputsOf(live, model))
    void last.packed.then((packed) => {
      if (job.cancelled) return job.resolve(null)
      try {
        if (packed) return land(job, packed, last.link.key)
      } catch {
        // Not one this league can be laid under: built again.
      }
      ask()
    })
  else ask()
  const cancel = () => {
    job.cancelled = true
    if (waiting === job) {
      waiting = null
      job.resolve(null)
    }
  }
  return { done, cancel }
}

/**
 * `want`, worked out from the build `of` belongs to (its market table or its forecast) in the worker. Null when it has to
 * be worked out here: no worker, a build made on this thread, a league since replaced, or anything going wrong there.
 */
export const askEngine = async <W extends Want>(of: object, want: W, signal?: AbortSignal): Promise<{ value: Answer<W>; ms: number } | null> => {
  const o = origins.get(of)
  if (!o || broken) return null
  const w = spawn()
  if (!w) return null
  const id = nextId++
  // Kept with the build from another visit: read here, so the worker need not be sent the league for it.
  if (o.kept && want.what !== 'leverage' && keys.get(modelKey(o.loaded)) !== sentKey) {
    const kept = await cachedPart<Answer<W>>(o.kept, want)
    if (kept) return { value: kept, ms: 0 }
    if (signal?.aborted || broken || worker !== w) return null
  }
  // The worker holds one league: one it has since been sent another in place of is not sent back for this.
  if (sentKey && keys.get(modelKey(o.loaded)) !== sentKey) return null
  return new Promise((resolve) => {
    try {
      const key = sendLeague(w, o.loaded)
      w.postMessage({ type: 'ask', id, key, live: o.live, model: o.model, want } satisfies EngineIn)
    } catch {
      return resolve(null)
    }
    asks.set(id, (a) => resolve(a as { value: Answer<W>; ms: number } | null))
    signal?.addEventListener(
      'abort',
      () => {
        if (!asks.delete(id)) return
        if (!running && !asks.size) stopWatch()
        worker?.postMessage({ type: 'drop', id } satisfies EngineIn)
        resolve(null)
      },
      { once: true },
    )
    startWatch()
  })
}

/** The fields of `league` that are not those of `basis`, or null when it is the same. */
const patchOf = (league: LeagueData, basis: LeagueData): Partial<LeagueData> | null => {
  const moved = (Object.keys(league) as (keyof LeagueData)[]).filter((k) => k !== 'loadId' && league[k] !== basis[k])
  return moved.length ? Object.fromEntries(moved.map((k) => [k, league[k]])) : null
}

/** Saves the league of this model key as it now stands, once it is one to keep and its build is kept. */
const save = (of: LeagueData) => {
  whenIdle(() => {
    const basis = modelKey(of)
    const keep = keeping.get(basis)
    const link = links.get(basis)
    const v = pageVersion()
    if (!keep || !link || !v || broken) return
    const last = savedAs.get(keep.id)
    const saved = last && modelKey(last.league) === basis ? last : null
    const sent = keys.get(basis) === sentKey ? sentAs.get(basis) : undefined
    try {
      // The saved one is this league already, but for what a check has patched since; else the worker has it.
      const from = saved?.league ?? sent
      if (!from) return
      const patch = patchOf(keep.league, from)
      const body = saved && !patch ? saved.body : newBody()
      const about: About = { v, at: Date.now(), uses: keep.uses, build: { inputs: link.inputs, key: link.key }, body }
      spawn()?.postMessage({ type: 'save', league: keep.id, about, from: saved?.body ?? sentKey, patch } satisfies EngineIn)
      savedAs.set(keep.id, { league: keep.league, body })
    } catch {
      // Cannot be copied: not saved.
    }
  }, 2000)
}

/** `league`, loaded as `id` from the responses `uses` names, is what the next visit should open on. */
export const keepLeague = (league: LeagueData, id: string, uses: Use[] | null) => {
  const basis = modelKey(league)
  if (!uses) return void keeping.delete(basis)
  keeping.set(basis, { league, id, uses })
  save(league)
}

/** `league` is the one saved as `id`, read whole; its build, if kept, is on its way for the first draw. */
export const openLeague = (league: LeagueData, id: string, { build: link, body }: Pick<About, 'build' | 'body'>) => {
  savedAs.set(id, { league, body })
  opened.set(modelKey(league), { link, packed: cachedBuild(link.key) })
}

/** Has the worker build `next` as `drawn` was last built, and save it as `id` for the next visit. */
export const readyLeague = (next: LeagueData, id: string, uses: Use[] | null, drawn: LeagueData) => {
  const link = links.get(modelKey(drawn))
  const v = pageVersion()
  if (!link || !uses || !v || broken) return
  try {
    spawn()?.postMessage({ type: 'ready', league: id, v, uses, data: next, live: link.live, model: link.model } satisfies EngineIn)
    savedAs.delete(id)
    keeping.delete(modelKey(drawn))
  } catch {
    // Cannot be copied: the next visit puts it together.
  }
}

/** Starts the worker (its script and the model code in it) while the league loads, so the first build does not wait for it. */
export const preloadEngine = () => void spawn()
