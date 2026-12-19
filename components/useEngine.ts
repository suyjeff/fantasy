import { useEffect, useMemo, useState } from 'react'
import type { Adjustments } from '../lib/adjust'
import type { Built } from '../lib/engine'
import { runEngine } from '../lib/engineClient'
import { modelKey } from '../lib/leagueMerge'
import type { LeagueData } from '../lib/useLeagueData'
import type { ModelConfig } from '../lib/war'

/** A finished build and the league it was built for (nudges applied): what the page draws, always as a pair. */
export type Drawn = Built & { data: LeagueData }

type Done = { key: LeagueData; live: Adjustments; model: string; data: LeagueData; built: Built }

/**
 * The page's models for `loaded` under your nudges (`live`, laid on it as `data`) and the model settings, built off the
 * main thread (lib/engineClient). Until a build lands the last one stays on screen with the league it was built for,
 * so a slider, a nudge or a refresh never blanks the page; a patch of the league (lib/leagueMerge) reads the build it
 * has. Nothing is drawn before the first build, and nothing once the league is gone (another user's never lingers).
 */
export const useEngine = (loaded: LeagueData | null, data: LeagueData | null, live: Adjustments, model: ModelConfig | undefined): Drawn | null => {
  const [done, setDone] = useState<Done | null>(null)
  const [failed, setFailed] = useState<{ error: unknown } | null>(null)
  const key = loaded ? modelKey(loaded) : null
  const sig = model ? JSON.stringify(model) : null
  const current = !!(done && done.key === key && done.live === live && done.model === sig)
  // The league was cleared (another user's is on its way): its build goes with it.
  if (!loaded && done) setDone(null)

  useEffect(() => {
    if (!loaded || !data || !model || !sig || current) return
    const job = runEngine(loaded, data, live, model)
    job.done.then(
      (built) => built && setDone({ key: modelKey(loaded), live, model: sig, data, built }),
      (error: unknown) => setFailed({ error }),
    )
    return job.cancel
  }, [key, live, sig, current]) // eslint-disable-line react-hooks/exhaustive-deps -- a new copy of the same league (a patch) needs no new build: its model key is what is built

  // A build that threw on the main thread fails the page as it did when the page built in render.
  if (failed) throw failed.error
  return useMemo(() => (loaded && data && done ? { ...done.built, data: current ? data : done.data } : null), [loaded, data, done, current])
}
