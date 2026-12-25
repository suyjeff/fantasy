// What the page reads off a forecast's seasons as it opens (each game's stakes this week, everyone's round odds), played
// once per forecast and shared by every reader: in the engine's worker, or here on the shared queue where there is none.

import { askEngine } from './engineClient'
import type { Forecast } from './forecast'
import { seasonSteps, type SeasonRead } from './seasonBank'
import { runSteps } from './simRunner'

const reads = new WeakMap<Forecast, Promise<SeasonRead>>()
const done = new WeakMap<Forecast, SeasonRead>()

export const cachedSeason = (f: Forecast | null) => (f && done.get(f)) ?? null

export const seasonRead = (f: Forecast): Promise<SeasonRead> => {
  let read = reads.get(f)
  if (!read) {
    read = askEngine(f, { what: 'season' }).then(async (a) => {
      const r = a?.value ?? (await runSteps(seasonSteps(f)).done)!
      done.set(f, r)
      return r
    })
    reads.set(f, read)
  }
  return read
}
