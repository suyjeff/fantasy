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
 * Whose league, which league, which season: a build of another league is never drawn while this one builds. The page
 * writes your nudges and grades under the league it has loaded, so a board still showing the last league would file a
 * nudge made on it under this one.
 */
export const leagueIdentity = (d: LeagueData) => `${d.provider}:${d.me?.user_id ?? ''}:${d.league.league_id}:${d.league.season}`

/**
 * The page's models for `loaded` under your nudges (`live`, laid on it as `data`) and the model settings, built off the
 * main thread (lib/engineClient). Until a build lands the last one stays on screen with the league it was built for,
 * so a slider, a nudge or a refresh never blanks the page; a patch of the league (lib/leagueMerge) reads the build it
 * has. Nothing is drawn before the first build, nothing once the league is gone, and nothing of another league (a
 * switch of league, season or user): the page shows its loading outline until this league's first build lands.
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
  const same = !!(loaded && done && leagueIdentity(done.data) === leagueIdentity(loaded))
  return useMemo(() => (loaded && data && done && same ? { ...done.built, data: current ? data : done.data } : null), [loaded, data, done, current, same])
}
