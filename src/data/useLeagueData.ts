import { useCallback, useEffect, useRef, useState } from 'react'
import { getMatchups, getScoredProjections, getState, listUses, usesHold, type CacheScope, type Uses } from './sleeper'
import { pageVersion, savedLeague } from './savedLeague'
import { EspnError } from './espn'
import { weekClock } from '@/engine/context'
import { idle } from '@/shared/lib/idle'
import { patchLeague, same } from './leagueMerge'
import { keepLeague, openLeague, readyLeague } from '@/engine/engineClient'
import {
  currentWeekOf,
  DEFAULT_HORIZON_MODE,
  leagueCore,
  loadLeagueData,
  MAX_WEEK,
  nextLoadId,
  planWeeks,
  providerName,
  refreshLeague,
  type HorizonMode,
  type LeagueData,
  type LoadOptions,
} from './loadLeague'

/**
 * Puts what a switch to another of the user's Sleeper leagues reads first in the cache (the league, its rosters and
 * managers, this week's matchups and the next weeks' projections), one request per idle moment. Quiet: a failure
 * here is found again, and reported, by the load that needs it.
 */
const prefetchLeague = async (leagueId: string, mode: HorizonMode = DEFAULT_HORIZON_MODE) => {
  try {
    const core = leagueCore(leagueId)
    const [state, league] = await Promise.all([getState(), core.league, core.rosters, core.users])
    const currentWeek = currentWeekOf(league, state)
    const { horizonWeeks, upcoming } = planWeeks(league, state, currentWeek, mode)
    const steps: (() => Promise<unknown>)[] = horizonWeeks
      .filter((w) => w - upcoming <= 1)
      .map((w) => () => getScoredProjections(leagueId, league.season, w, league.scoring_settings, true))
    if (currentWeek <= MAX_WEEK) steps.unshift(() => getMatchups(leagueId, currentWeek, false))
    for (const step of steps) {
      await idle(3000)
      await step()
    }
  } catch {
    // ignore
  }
}

/** What a load is keyed by: a change in any of these is a different page of data. */
const loadKey = (o: LoadOptions) => JSON.stringify([o.provider ?? 'sleeper', 'username' in o ? o.username : null, o.leagueId ?? null, o.provider === 'espn' ? (o.teamId ?? null) : null, o.season ?? null, o.horizon ?? null, o.playoffWeight ?? null])

/**
 * The league saved for this load, when it still stands, read as a load of it would be: `scope` says what it used and
 * whether any of it is due a check. Null when there is none to draw.
 */
const openSaved = async (key: string, scope: CacheScope): Promise<LeagueData | null> => {
  const v = pageVersion()
  const saved = v ? await savedLeague(key, v) : null
  const holds = saved && (await usesHold(saved.about.uses))
  const body = holds && saved.body()
  // The clock moves with no response changing: a game kicks off, a final injury report falls due.
  if (!body || (body.clock && !same(body.clock, weekClock(body.schedule, body.horizon[0]?.week)))) return null
  for (const [k, f, ttl] of saved.about.uses) scope.uses?.set(k, { f, ttl })
  scope.usedStale = holds.stale
  scope.staleAt = holds.staleAt
  const data = { ...body, loadId: nextLoadId() }
  openLeague(data, key, saved.about)
  return data
}

/**
 * When the league on screen was read, for a check that failed: the oldest of its own copies (finished weeks aside) drawn
 * past their time and not read again. Null when the check got to all of them.
 */
const readAt = (leagueId: string, drawnAt: Map<string, number>, failed?: Set<string>) => {
  // An ESPN league's id is its number with a prefix (src/data/espn espnLeagueKey); its copies are keyed by the number.
  const id = leagueId.replace('espn:', '')
  const times = [...drawnAt].filter(([k]) => k.includes(id) && !k.endsWith(':final') && (!failed || failed.has(k))).map(([, t]) => t)
  return times.length ? Math.min(...times) : null
}

/** `d` with a warning that it could not be read again, and when it was. */
const unread = (d: LeagueData, at: number) =>
  patchLeague(d, {
    warnings: [...d.warnings, `Couldn't refresh from ${providerName(d.provider)}; showing data from ${new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.`],
  })

/** How long the page is left alone after a check before the next visit's league is made, ms. */
const NEXT_DELAY = 4000

/** The league as the cache now has it, put together, built and saved for the next visit. `drawn` stays on screen. */
const makeNext = async (opts: LoadOptions, key: string, drawn: LeagueData, on: () => boolean) => {
  if (!pageVersion()) return
  await new Promise((r) => setTimeout(r, NEXT_DELAY))
  await idle(3000)
  if (!on()) return
  const uses: Uses = new Map()
  const next = await loadLeagueData(opts, () => {}, { stale: true, usedStale: false, changed: false, uses })
  if (on()) readyLeague(next, key, listUses(uses), drawn)
}

export const useLeagueData = (opts: LoadOptions | null) => {
  const [data, setData] = useState<LeagueData | null>(null)
  /** When the league on screen was read from Sleeper or ESPN. */
  const [loadedAt, setLoadedAt] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState('')
  const [nonce, setNonce] = useState(0)
  const active = useRef(0)
  const lastUser = useRef<string | null>(null)
  const lastNonce = useRef(nonce)

  useEffect(() => {
    if (!opts) return
    const id = ++active.current
    // A different user's (or ESPN league's) data must never stay on screen under the new name, even if their load fails.
    const who = opts.provider === 'espn' ? `espn:${opts.leagueId.trim()}` : opts.username.trim().toLowerCase()
    if (lastUser.current !== null && lastUser.current !== who) setData(null)
    lastUser.current = who
    // A reload asked for reads what is due; any other load first draws from the cache as it stands, however old,
    // then checks it in the background and swaps in what changed.
    const asked = lastNonce.current !== nonce
    lastNonce.current = nonce
    const scope: CacheScope = { stale: !asked, usedStale: false, changed: false, staleAt: new Map() }
    setLoading(true)
    setError(null)
    const fail = (e: unknown) => {
      if (active.current !== id) return
      const msg = e instanceof Error ? e.message : String(e)
      // ESPN's errors already say what to do; a bare network failure here is Sleeper's.
      setError(e instanceof EspnError || !/Failed to fetch|NetworkError/i.test(msg) ? msg : `Could not reach the Sleeper API (${msg}).`)
    }
    const onProgress = (msg: string) => {
      if (active.current === id) setProgress(msg)
    }
    const key = loadKey(opts)
    const uses: Uses = new Map()
    scope.uses = uses
    // The league as last put together, when the cache still holds just what it was made from (src/data/savedLeague).
    const load = async () => (asked ? null : await openSaved(key, scope)) ?? loadLeagueData(opts, onProgress, scope)
    load()
      .then((d) => {
        if (active.current !== id) return
        const drawnAt = scope.staleAt!
        const old = readAt(d.league.league_id, drawnAt)
        setData(d)
        setLoadedAt(new Date(old ?? Date.now()))
        setLoading(false)
        keepLeague(d, key, listUses(uses))
        if (!scope.usedStale) return
        // Drawn from older copies: read again in the background. Only a change to what a model reads builds the league
        // again; a feed nothing models (trending, points in the week being played) is patched in (refreshLeague).
        const check: CacheScope = { usedStale: false, changed: false, changedKeys: new Set(), failed: new Set(), uses }
        return refreshLeague(opts, d, check, drawnAt).then(
          (r) => {
            if (active.current !== id) return
            const still = readAt(d.league.league_id, drawnAt, check.failed)
            setLoadedAt(new Date(still ?? Date.now()))
            if (still) setData(unread(r.data ?? d, still))
            else if (r.data) setData(r.data)
            if (!check.changed) return
            if (!r.behind) return keepLeague(r.data ?? d, key, listUses(uses))
            // What the next visit will draw, put together while this one is quiet.
            return makeNext(opts, key, r.data ?? d, () => active.current === id)
          },
          () => {
            if (active.current === id && old) setData(unread(d, old))
          },
        )
      }, fail)
      .finally(() => {
        if (active.current === id) setLoading(false)
      })
  }, [opts ? loadKey(opts) : null, nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  // Once the page has settled, the user's other leagues go in the cache one at a time, so switching to one is
  // a read of the cache. Not on a connection that asks to save data.
  const prefetchFor = data && data.provider === 'sleeper' && !loading ? data.league.league_id : null
  useEffect(() => {
    if (!prefetchFor || !data) return
    const conn = (typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection : undefined)
    if (conn?.saveData) return
    const others = data.leagues.map((l) => l.league_id).filter((id) => id !== prefetchFor && !prefetched.has(id)).slice(0, 3)
    if (!others.length) return
    let stop = false
    const timer = setTimeout(async () => {
      for (const id of others) {
        if (stop) return
        await idle(3000)
        if (stop) return
        prefetched.add(id)
        await prefetchLeague(id, opts?.horizon)
      }
    }, PREFETCH_DELAY)
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [prefetchFor]) // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { data, loadedAt, error, loading, progress, reload }
}

/** Leagues already put in the cache this visit. */
const prefetched = new Set<string>()
/** After a load's own requests (its pictures, its live week) have gone out; each league then waits for an idle moment. */
const PREFETCH_DELAY = 1500
