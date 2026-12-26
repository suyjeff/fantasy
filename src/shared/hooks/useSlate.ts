import { useEffect, useMemo, useState } from 'react'
import type { Analysis } from '@/engine/analysis'
import type { Stakes } from '@/engine/forecast'
import { cachedSeason, seasonRead } from '@/engine/seasonRead'
import { leagueSlate, weekProj, type Slate } from '@/engine/slate'
import type { Models } from '@/engine/models'
import type { LeagueData } from '@/data/loadLeague'
import { modelKey } from '@/data/leagueMerge'
import type { TeamTotal } from '@/engine/waivers'
import { endsFrom, weekOn, weekSettled } from '@/engine/liveWeek'
import { gamesNow, inSeason, matchupsNow, readWeek, slateFrom } from '@/engine/liveSlate'
import { useFantasy } from '@/shared/store/fantasy'
import { useBroadcasts, useHourTick, useLiveTick } from './useBroadcasts'
import { liveKey, recordEnds, stickySettled, useLiveWeekRefresh, useLiveWeekSnapshot } from './useLiveWeek'
import { useStatLines } from './useStatLines'

// Most views ask for the slate (the dashboard alone, several times over): it is built once per load and set of
// inputs, and every caller reads the same one. Keyed by the league's model key (src/data/leagueMerge), so a reload starts
// fresh and a patch of the league (new trending adds) does not; the inputs it reads are its deps.
type Built = { deps: unknown[]; slate: Slate; totals: Record<string, TeamTotal> }
const built = new WeakMap<LeagueData, Built>()
const sameDeps = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]))

/** The slate as the page last read it, live scores included; the week as loaded where no page has. */
export const slateNow = (data: LeagueData, analysis: Analysis, models: Models) => built.get(modelKey(data))?.slate ?? leagueSlate(data, analysis, models)

/**
 * This week's slate for the league (src/engine/slate), with what a win is worth simulated in the background. Of the analysis
 * it reads only the teams and each team's lineup (`needs`).
 */
export const useSlate = (data: LeagueData, analysis: Pick<Analysis, 'teams' | 'needs'>) => {
  const { models } = useFantasy('models')
  const players = data.players
  const live = inSeason(data)
  const week = data.state.week

  const proj = useMemo(() => weekProj(data), [data.projections, data.projectionWeek, data.projectionsByWeek, data.horizon, week])
  const lines = useStatLines(data.league.season, live ? [week] : [])
  const statLines = lines[week] ?? null
  // The week as it is being played. The page's copy of the matchups and schedule is read again on the live poll, with
  // ESPN's scoreboard for each game's state and clock; src/engine/liveSlate says when to ask and what to believe.
  const now = Date.now()
  const hour = useHourTick()
  const leagueId = data.league.league_id
  const key = live ? liveKey(leagueId, data.league.season, week) : null
  const snap = useLiveWeekSnapshot(key)
  const games = useMemo(() => gamesNow(data, snap), [data.schedule, week, snap?.games]) // eslint-disable-line react-hooks/exhaustive-deps -- the parts of the league and the live store it reads
  const on = live && weekOn(games, {}, now)
  // A render behind the read below, since the scoreboard it goes by is itself read on the poll; a timer wakes it for the
  // next kickoff window.
  const [playing, setPlaying] = useState(false)
  const [wakeAt, setWakeAt] = useState<number | null>(null)
  const tick = useLiveTick(playing, wakeAt)
  const casts = useBroadcasts(data.league.season, on ? week : null, tick)
  // Each game's end as first seen, kept for the week (useLiveWeek), and whether the week has settled, for good.
  const ends = recordEnds(key, endsFrom(casts))
  const settled = stickySettled(key, weekSettled(games, ends, now))
  const liveMatchups = useMemo(() => matchupsNow(data, snap), [snap?.matchups, data.playoffRounds, data.brackets, week]) // eslint-disable-line react-hooks/exhaustive-deps -- the parts of the league and the live store it reads
  const read = readWeek(data, { games, matchups: liveMatchups, live: snap, casts, now })
  const { points, actuals, poll, wake, clock, cal } = read
  useEffect(() => setPlaying(poll), [poll])
  useEffect(() => setWakeAt(wake), [wake])
  useLiveWeekRefresh(
    key ? { leagueId, season: data.league.season, week, scoring: data.league.scoring_settings ?? {}, sleeper: data.provider !== 'espn', settled } : null,
    poll,
    tick,
    // Forced once per load (a Reload), not per league object: a patch is a new object and the same load.
    data.loadId ?? modelKey(data),
  )

  // What a win is worth, simulated after the page has drawn.
  const [stakes, setStakes] = useState<Record<number, Stakes> | null>(() => cachedSeason(models.forecast)?.stakes ?? null)
  useEffect(() => {
    const f = models.forecast
    if (!f || f.nextWeek[0]?.week !== week) return setStakes(null)
    const hit = cachedSeason(f)
    if (hit) return setStakes(hit.stakes)
    setStakes(null)
    let current = true
    seasonRead(f).then((x) => current && setStakes(x.stakes))
    return () => {
      current = false
    }
  }, [models, week])

  const { teams, needs } = analysis
  const weekMatchups = data.matchupsByWeek[week]
  const { slate, totals } = useMemo(() => {
    const deps = [teams, needs, models, stakes, statLines, proj, clock.sig, cal, points.at, snap?.games?.at, actuals?.at, hour, week, weekMatchups, games, data.schedule, data.market, data.weekPoints, data.valueWeeks, data.horizon]
    const hit = built.get(modelKey(data))
    if (hit && sameDeps(hit.deps, deps)) return hit
    const { slate, totals } = slateFrom(data, analysis, models, read, { statLines, stakes, now })
    const out = { deps, slate, totals }
    built.set(modelKey(data), out)
    return out
  }, [teams, needs, models, stakes, statLines, proj, week, players, clock.sig, cal, points.at, snap?.games?.at, actuals?.at, hour, weekMatchups, games, data.schedule, data.market, data.weekPoints, data.valueWeeks, data.horizon]) // eslint-disable-line react-hooks/exhaustive-deps -- the parts of the league the slate reads, and each live reply by when it came

  return { slate, live, week, proj, totals }
}
