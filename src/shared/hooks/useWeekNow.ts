import { useEffect, useMemo, useState } from 'react'
import { weekDone, weekNow, weekStarted } from '@/engine/weekNow'
import type { Slate } from '@/engine/slate'
import { getWeekActuals, type WeekActuals } from '@/data/sleeper'
import { useFantasy } from '@/shared/store/fantasy'
import { useBroadcasts, useLiveTick } from './useBroadcasts'
import { liveKey, useLiveWeekSnapshot } from './useLiveWeek'

/** The week as played (src/engine/weekNow), for a slate already built. */
export const useWeekNow = (slate: Slate, proj: Record<string, number>) => {
  const { data } = useFantasy('data')
  const { league, players } = data
  const started = weekStarted(slate)
  const week = started ? slate.week : null
  // The box scores come from the week's live reads (useLiveWeek), which the slate keeps current: read each minute
  // while a game is on, again on Reload, and kept for a day once the week settles. The clock is read on the same poll.
  const fromLive = useLiveWeekSnapshot(week != null ? liveKey(league.league_id, league.season, week) : null)?.actuals?.data ?? null
  // Outside the live reads, the cached load: kept for a day once Sleeper calls every game complete (or the calendar
  // is a day past them all), else a short-lived copy.
  const settled = weekDone(slate)
  const [loaded, setLoaded] = useState<WeekActuals | null>(null)
  useEffect(() => {
    if (week == null || fromLive) return
    let current = true
    getWeekActuals(league.league_id, league.season, week, league.scoring_settings ?? {}, settled).then((x) => current && setLoaded(x), () => {})
    return () => {
      current = false
    }
  }, [league.league_id, league.season, league.scoring_settings, week, settled, !!fromLive]) // eslint-disable-line react-hooks/exhaustive-deps
  const actuals = fromLive ?? (week != null ? loaded : null)
  const tick = useLiveTick(slate.games.some((g) => g.live))
  const casts = useBroadcasts(league.season, week, tick)

  return useMemo(() => weekNow({ slate, proj, players, casts, actuals, now: Date.now() }), [slate, proj, players, casts, actuals])
}
