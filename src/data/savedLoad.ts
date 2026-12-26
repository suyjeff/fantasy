// A load answered by the league saved whole on the last visit (./savedLeague), when it still stands: the same for the page
// (./useLeagueData) and the iPhone (src/native/session).

import { weekClock } from '@/engine/context'
import { same } from './leagueMerge'
import { nextLoadId, type LeagueData, type LoadOptions } from './loadLeague'
import { pageVersion, savedLeague, type About } from './savedLeague'
import { usesHold, type CacheScope } from './sleeper'

/** What a load is keyed by: a change in any of these is a different page of data. */
export const loadKey = (o: LoadOptions) => JSON.stringify([o.provider ?? 'sleeper', 'username' in o ? o.username : null, o.leagueId ?? null, o.provider === 'espn' ? (o.teamId ?? null) : null, o.season ?? null, o.horizon ?? null, o.playoffWeight ?? null])

/** Whether time alone has moved what the models read since: a game kicked off, or a final injury report fell due. */
export const clockMoved = (d: LeagueData) => !!d.clock && !same(d.clock, weekClock(d.schedule, d.horizon[0]?.week))

/**
 * The league saved for this load, when it still stands, read as a load of it would be: `scope` says what it used and
 * whether any of it is due a check. Null when there is none to draw.
 */
export const readSaved = async (key: string, scope: CacheScope): Promise<{ data: LeagueData; about: About } | null> => {
  const v = pageVersion()
  const saved = v ? await savedLeague(key, v) : null
  const holds = saved && (await usesHold(saved.about.uses, scope.readAt))
  const body = holds && saved.body()
  // The clock moves with no response changing.
  if (!body || clockMoved(body)) return null
  for (const [k, f, ttl] of saved.about.uses) scope.uses?.set(k, { f, ttl })
  scope.usedStale = holds.stale
  scope.staleAt = holds.staleAt
  return { data: { ...body, loadId: nextLoadId() }, about: saved.about }
}

/**
 * When a league was read, for one drawn from old copies: the oldest of its own (finished weeks aside) drawn past their time,
 * or of those a check has since `failed` to read. Null when there are none.
 */
export const readAt = (leagueId: string, drawnAt: Map<string, number>, failed?: Set<string>) => {
  // An ESPN league's id is its number with a prefix (src/data/espn espnLeagueKey); its copies are keyed by the number.
  const id = leagueId.replace('espn:', '')
  const times = [...drawnAt].filter(([k]) => k.includes(id) && !k.endsWith(':final') && (!failed || failed.has(k))).map(([, t]) => t)
  return times.length ? Math.min(...times) : null
}
