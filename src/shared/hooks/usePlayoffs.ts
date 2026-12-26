// The playoffs for the views (src/engine/playoffsNow), over this week's slate.

import { useEffect, useState } from 'react'
import type { Forecast } from '@/engine/forecast'
import { playoffsNow, wantsReach, type Playoffs } from '@/engine/playoffsNow'
import { cachedSeason, seasonRead } from '@/engine/seasonRead'
import { useFantasy } from '@/shared/store/fantasy'
import { useSlate } from './useSlate'

/** Everyone's round odds from the forecast's seasons, worked out when first asked for. */
const useReach = (f: Forecast | null, on: boolean) => {
  const [, landed] = useState<Forecast | null>(null)
  useEffect(() => {
    if (!f || !on || cachedSeason(f)) return
    let current = true
    seasonRead(f).then(() => current && landed(f))
    return () => {
      current = false
    }
  }, [f, on])
  return cachedSeason(f)?.reach ?? null
}

export const usePlayoffs = (): Playoffs => {
  const { data, analysis, models, playoffs } = useFantasy('data', 'analysis', 'models', 'playoffs')
  const { slate, week } = useSlate(data, analysis)
  const at = playoffs.at(slate, week)
  const reach = useReach(models.forecast, wantsReach(at))
  return playoffsNow(at, playoffs.trail, models, analysis.myRosterId, reach)
}
