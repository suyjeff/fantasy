// The work too long for one call, a few milliseconds at a time: the phone calls `step` until it is done, between frames, and
// asks the job's screens again whenever a step says there is more to show. Results stay with the build they were worked
// out for (session.ts Worked), so nothing here answers with one; a job whose league has been built again since is cancelled.

import { leverageKey } from '@/engine/dealRead'
import { leverageSteps, type Forecast } from '@/engine/forecast'
import { pathsSteps } from '@/engine/playoffPaths'
import { CHAOS, setupKey } from '@/engine/playoffPicks'
import { simInputFor } from '@/engine/playoffSim'
import { revealOddsSteps } from '@/engine/reveal'
import { bankSteps, drawSteps, leverSteps, newBank, releaseBank, seasonSteps, type Bank } from '@/engine/seasonBank'
import { tradeSteps } from '@/engine/tradeBase'
import { DEFAULT_TRADE_CONFIG, SUGGESTED_TRADE_CONFIG } from '@/engine/trades'
import { rosterId } from './refs'
import { locksOf, revealFor, revealSource, type WhatIfArg } from './screens/league'
import { dealOf, sidesOf, targetsOf } from './screens/trades'
import { isCurrent, landed, session, type Session } from './session'
import type { DealArg, JobKind, JobSlice } from './types'

/** Yields true when there is something new to show, and nothing otherwise. */
type Steps = Generator<boolean | void, void>
type Job = { id: string; key: string; kind: JobKind; screens: string[]; steps: Steps; worked: Session['worked']; state: JobSlice['state']; error: string | null }

const jobs = new Map<string, Job>()
let count = 0

/** The forecast's seasons, drawn once for every what-if, lever and path, whichever of them comes first. */
function* bankOf(s: Session, f: Forecast): Generator<void, Bank> {
  const w = s.worked
  for (;;) {
    const bank = (w.bank ??= newBank(f.simInput))
    if (bank.drawn >= bank.sims) return bank
    try {
      if ((w.drawing ??= drawSteps(bank)).next().done) w.drawing = null
    } catch (e) {
      // The next job to need them starts again.
      releaseBank(bank)
      w.bank = w.drawing = null
      throw e
    }
    yield
  }
}

/** What each job needs, with what is left out of it filled in. */
export type JobArgs = {
  season: Record<string, never>
  trades: Record<string, never>
  whatIf: WhatIfArg
  levers: WhatIfArg
  paths: { team: string | null }
  leverage: { deals: DealArg[] }
  revealOdds: { week: number | null }
}
type Make<K extends JobKind> = { screens: string[]; arg: JobArgs[K]; steps: (s: Session, a: JobArgs[K]) => Steps }

const PLAIN: WhatIfArg = { picks: [], luck: 'normal' }
/** Seasons in the levers' first pass, shown while the rest are counted. */
const QUICK = 800

const JOBS: { [K in JobKind]: Make<K> } = {
  // The forecast's seasons played out: this week's stakes, and everyone's odds round by round.
  season: {
    screens: ['week', 'matchup', 'race', 'bracket'],
    arg: {},
    *steps(s) {
      if (!s.models.forecast || s.worked.season) return
      s.worked.season = yield* seasonSteps(s.models.forecast)
      yield true
    },
  },
  trades: {
    screens: ['tradeIdeas', 'targets'],
    arg: {},
    *steps(s) {
      if (s.worked.trades?.done) return
      s.worked.trades = { ideas: [], done: false, on: true }
      let fresh = true
      const search = tradeSteps(s.data, s.analysis, { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG }, (ideas) => {
        s.worked.trades = { ideas, done: false, on: true }
        fresh = true
      })
      try {
        for (;;) {
          const r = search.next()
          if (r.done) {
            s.worked.trades = { ideas: r.value, done: true, on: false }
            yield true
            // What the targets and a deal's rosters both list, so neither waits for it.
            targetsOf(s)
            return
          }
          yield fresh
          fresh = false
        }
      } finally {
        // Stopped or failed: nothing is looking any more.
        s.worked.trades.on = false
      }
    },
  },
  whatIf: {
    screens: ['whatIf'],
    arg: PLAIN,
    *steps(s, a) {
      const f = s.models.forecast
      const locks = locksOf(s, a.picks)
      const key = setupKey(locks, a.luck)
      if (!f || s.worked.runs.has(key)) return
      const run = yield* bankSteps(yield* bankOf(s, f), simInputFor(f, { locks, chaos: CHAOS[a.luck] }), s.me)
      s.worked.runs.set(key, run)
      yield true
    },
  },
  // How far each game left moves your odds, under these picks.
  levers: {
    screens: ['whatIf'],
    arg: PLAIN,
    *steps(s, a) {
      const f = s.models.forecast
      const locks = locksOf(s, a.picks)
      const key = setupKey(locks, a.luck)
      if (!f || s.me == null || s.worked.levers.get(key)?.done) return
      const bank = yield* bankOf(s, f)
      const input = simInputFor(f, { locks, chaos: CHAOS[a.luck] })
      try {
        // One stopped part way left its first pass.
        if (!s.worked.levers.has(key)) {
          const list = yield* leverSteps(bank, input, s.me, Math.min(QUICK, bank.sims))
          if (!s.worked.levers.has(key)) s.worked.levers.set(key, { list, done: false })
          yield true
        }
        s.worked.levers.set(key, { list: yield* leverSteps(bank, input, s.me, bank.sims), done: true })
      } catch (e) {
        if (!s.worked.levers.get(key)?.done) s.worked.levers.delete(key)
        throw e
      }
      yield true
    },
  },
  paths: {
    screens: ['paths'],
    arg: { team: null },
    *steps(s, a) {
      const f = s.models.forecast
      const id = a.team == null ? s.me : rosterId(s, a.team)
      if (!f || id == null || s.worked.paths.has(id)) return
      s.worked.paths.set(id, yield* pathsSteps(yield* bankOf(s, f), f, id))
      yield true
    },
  },
  leverage: {
    screens: ['deal', 'editDeal', 'compare', 'shareTrade'],
    arg: { deals: [] },
    *steps(s, a) {
      const f = s.models.forecast
      for (const d of a.deals) {
        const sides = sidesOf(s, dealOf(s, d))
        if (!f || !sides || s.worked.leverage.has(leverageKey(sides))) continue
        s.worked.leverage.set(leverageKey(sides), yield* leverageSteps(s.models.forecastInput, f, sides))
        yield true
      }
    },
  },
  revealOdds: {
    screens: ['reveal'],
    arg: { week: null },
    *steps(s, a) {
      const { week } = revealFor(s, a.week)
      if (week == null || s.worked.revealOdds.has(week)) return
      const steps = revealOddsSteps(revealSource(s, week), s.data, s.analysis, s.models)
      if (!steps) return
      s.worked.revealOdds.set(week, yield* steps)
      yield true
    },
  },
}

const slice = (j: Job, changed: boolean): JobSlice => ({ id: j.id, state: j.state, changed, screens: j.screens, error: j.error })
const end = (j: Job, state: JobSlice['state'], changed = false) => {
  j.state = state
  jobs.delete(j.id)
  return slice(j, changed)
}

/** Sets a job going, or joins the same one under way; nothing runs until its first step. */
export const start = <K extends JobKind>(kind: K, arg: Partial<JobArgs[K]>): JobSlice => {
  const make = JOBS[kind] as Make<K> | undefined
  if (!make) throw new Error(`No job called ${kind}.`)
  const s = session()
  const a = { ...make.arg, ...arg }
  const key = `${kind} ${JSON.stringify(a)}`
  for (const j of jobs.values()) if (j.key === key && j.worked === s.worked) return slice(j, false)
  const j: Job = { id: `${kind}-${++count}`, key, kind, screens: make.screens, steps: make.steps(s, a), worked: s.worked, state: 'running', error: null }
  jobs.set(j.id, j)
  return slice(j, false)
}

const now = () => performance.now()
/** Runs a job for about `ms`: at least one of its steps, each a few milliseconds without a JIT. */
export const step = (id: string, ms: number): JobSlice => {
  const j = jobs.get(id)
  if (!j) return { id, state: 'cancelled', changed: false, screens: [], error: null }
  if (!isCurrent(j.worked)) return cancel(id)
  const until = now() + ms
  let changed = false
  try {
    do {
      const r = j.steps.next()
      changed ||= r.value === true
      if (r.done) {
        if (changed) landed()
        return end(j, 'done', changed)
      }
    } while (now() < until)
  } catch (e) {
    j.error = e instanceof Error ? e.message : String(e)
    // What it had shown may be gone, and its screens still say it is going.
    landed()
    return end(j, 'failed', true)
  }
  if (changed) landed()
  return slice(j, changed)
}

/** Stops a job. What it had already shown stays; a trade search starts over when it is next asked for. */
export const cancel = (id: string): JobSlice => {
  const j = jobs.get(id)
  if (!j) return { id, state: 'cancelled', changed: false, screens: [], error: null }
  // Lets go of whatever it held (seasonBank's own finally).
  j.steps.return()
  if (isCurrent(j.worked)) landed()
  return end(j, 'cancelled')
}
