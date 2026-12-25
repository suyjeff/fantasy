// What the page reads off a forecast's seasons as it opens (each game's stakes this week, everyone's round odds), played
// once per forecast in the engine's worker and shared by every reader.

import { askEngine } from './engineClient'
import type { Forecast } from './forecast'
import type { SeasonRead } from './seasonBank'

const reads = new WeakMap<Forecast, Promise<SeasonRead | null>>()

/** The read for `f`, or null when the page has to play the seasons itself (askEngine). */
export const seasonRead = (f: Forecast): Promise<SeasonRead | null> => {
  let read = reads.get(f)
  if (!read) reads.set(f, (read = askEngine(f, { what: 'season' }).then((a) => a?.value ?? null)))
  return read
}
