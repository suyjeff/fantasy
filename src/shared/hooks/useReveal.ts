import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Analysis } from '@/engine/analysis'
import type { Models } from '@/engine/models'
import { revealSeenKey, type Recap } from '@/engine/recap'
import { nextGate, opensItself, recapSource, RECHECK_MS, revealAsked, revealDue, revealRead, sameReveal } from '@/engine/reveal'
import { modelKey } from '@/data/leagueMerge'
import type { LeagueData } from '@/data/loadLeague'
import { revealOdds } from './revealOdds'
import { writeStored } from '@/shared/lib/storage'

/** A reveal on screen. `run` is bumped to play it again from the start; `asked` when a press opened it (a banner, the
 *  palette, Replay), not the reveal opening by itself or for a shared link. */
type RevealOpen = { run: number; asked?: boolean }

/**
 * What the reveal says aloud as its act changes: a count as the ranks start rolling, one ready as the week lands
 * (played out or skipped to). Only for a reveal someone asked for: one that opened by itself stays silent, however
 * recently the page was touched (a Reload, onboarding, a scroll while loading).
 */
export const revealCue = (act: string, was: string | null, asked: boolean): 'count' | 'ready' | null =>
  !asked || act === was ? null : act === 'rank' ? 'count' : act === 'done' && was !== 'done' ? 'ready' : null

const readSeen = (key: string) => {
  try {
    return window.localStorage.getItem(key) != null
  } catch {
    // Storage blocked: count it seen, rather than show it on every load.
    return true
  }
}
// Made room for if storage is full: a mark that fails to stick opens the reveal again on every load.
const writeSeen = (key: string) => writeStored(key, String(Date.now()))

/**
 * The time, read again every `ms` while `on` and the page is in view (and as it comes back into view): for a banner's
 * countdown, so only the banner re-renders. `align` ticks on the turn of each minute instead, so a minute countdown
 * moves with the clock.
 */
export const useNow = (ms = 30000, on = true, align = false) => {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    let id = 0
    const tick = () => {
      setNow(Date.now())
      arm()
    }
    const arm = () => {
      window.clearTimeout(id)
      if (document.visibilityState === 'hidden') return
      id = window.setTimeout(tick, align ? 60_000 - (Date.now() % 60_000) + 50 : ms)
    }
    const wake = () => (document.visibilityState === 'visible' ? tick() : window.clearTimeout(id))
    tick()
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [ms, on, align])
  return now
}

/**
 * The weekly reveal: which week it shows, which is on its way, and opening it. A week unlocks at 6:00 AM Eastern on
 * the Tuesday after its last game (src/engine/recap revealGate), for everyone at once. From then it opens by itself
 * once per league per week, on the first load, whatever page is open, unless something else (onboarding, the tour) has
 * the screen or the next week has already kicked off. Before then nothing about that week is built: the banners only
 * say when it drops. `?reveal=1` in the address replays the latest unlocked week.
 */
export const useReveal = ({
  data,
  analysis,
  models,
  blocked,
  quiet,
  deep,
}: {
  data: LeagueData | null
  analysis: Analysis | null
  models: Models | null
  blocked: boolean
  /** Count this week's reveal seen without showing it (a first visit, which has had the tour instead). */
  quiet?: boolean
  /** A shared link asking for a week (or the latest); `finish` is called once it is used, with a note if it could not be. */
  deep?: { week: number | 'latest'; finish: (note?: string) => void } | null
}) => {
  // The page's own clock: what the reveal shows moves only when a week's gate passes, so the clock is read again only
  // then (one timer, for the next gate or a half-hourly re-check) and when the tab comes back into view, and it moves (re-rendering the page) only
  // when what it reads changes. A tab return with nothing new draws nothing.
  const [clock, setClock] = useState(() => Date.now())
  const read = useCallback((now: number) => revealRead(data, now), [data])
  const state = useMemo(() => read(clock), [read, clock])
  const latest = useRef(state)
  latest.current = state
  useEffect(() => {
    if (!data) return
    let id = 0
    const check = () => {
      const t = Date.now()
      if (!sameReveal(read(t), latest.current)) setClock(t)
    }
    const arm = () => {
      window.clearTimeout(id)
      if (document.visibilityState === 'hidden') return
      // The next gate, or a coarse re-check: a week also turns final by the calendar (a game the cached schedule still
      // has in progress a day after its date, src/engine/recap weekFinal), which is no gate instant. A re-check that finds
      // nothing new sets no state.
      const gate = nextGate(data.schedule?.games, Date.now())
      const wait = Math.min(gate == null ? Infinity : gate - Date.now() + 500, RECHECK_MS)
      id = window.setTimeout(() => {
        check()
        arm()
      }, Math.max(0, wait))
    }
    const wake = () => {
      if (document.visibilityState !== 'visible') return window.clearTimeout(id)
      check()
      arm()
    }
    // A gate may have passed between the first read and now (the league took a while to load).
    check()
    arm()
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.clearTimeout(id)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [data, read])
  const week = state.revealed
  const pendingWeek = state.pending?.week ?? null
  const pendingGate = state.pending?.gate.getTime() ?? null
  const pending = useMemo(() => (pendingWeek != null && pendingGate != null ? { week: pendingWeek, gate: new Date(pendingGate) } : null), [pendingWeek, pendingGate])

  // Keyed on the league's model key: a patch (new trending adds, points in the week being played) changes nothing the
  // recap reads, so the recap, and the odds cached on it, stay.
  const mk = data ? modelKey(data) : null
  // The matchups too: a patch can move points in a week still being played, and the recap reads that week's scores.
  // A trending-only patch keeps the same matchups object.
  const mbw = data?.matchupsByWeek
  const source = useMemo(() => (data && analysis && models && week != null ? recapSource(data, analysis, models, week) : null), [mk, mbw, analysis, models, week]) // eslint-disable-line react-hooks/exhaustive-deps

  const leagueId = data?.league.league_id
  const season = data?.league.season
  // Whether this week's reveal is due to be shown: not yet seen (it opens by itself), or still within its window (the
  // banner and card offer it until the next week kicks off). Only then are its odds worked out ahead of time; an old
  // week's are worked out when it opens, or when something showing it asks (prime).
  // Read once per recap: opening it marks it seen, and that must not stop the odds it is about to show.
  const due = useMemo(
    () => !!(source && leagueId && season && week != null && data && revealDue(data, week, readSeen(revealSeenKey(leagueId, season, week)), Date.now())),
    [source], // eslint-disable-line react-hooks/exhaustive-deps
  )

  // Ahead of time, in the page's idle moments on the shared work queue, once the page has settled; stopped when the
  // week (or the league) changes.
  const [primed, setPrimed] = useState<Recap | null>(null)
  useEffect(() => {
    if (!source || !data || !analysis || !models || !(due || primed === source.recap)) return
    const stop = new AbortController()
    const id = window.setTimeout(() => revealOdds(source, data, analysis, models, { signal: stop.signal }), 1500)
    return () => {
      window.clearTimeout(id)
      stop.abort()
    }
  }, [source, due, primed]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Work the odds out ahead of time: for a banner or card that shows this week's reveal and may be opened. */
  const prime = useCallback(() => {
    if (source) setPrimed(source.recap)
  }, [source])

  const [open, setOpen] = useState<RevealOpen | null>(null)
  // An earlier week asked for by a shared link, replayed in place of the latest while it is open.
  const [replayWeek, setReplayWeek] = useState<number | null>(null)
  const show = useCallback(() => {
    setReplayWeek(null)
    setOpen((o) => ({ run: (o?.run ?? 0) + 1, asked: true }))
  }, [])
  const close = useCallback(() => {
    setOpen(null)
    setReplayWeek(null)
  }, [])
  const replaySource = useMemo(() => (data && analysis && models && replayWeek != null ? recapSource(data, analysis, models, replayWeek) : null), [mk, mbw, analysis, models, replayWeek]) // eslint-disable-line react-hooks/exhaustive-deps

  // A shared link (`?league=…&reveal=<week>`, or `?reveal=1` for the latest): replay that week once it has unlocked, and
  // say so when it has not. The league was already chosen (useDeepLink) and the tour and onboarding have had the screen.
  useEffect(() => {
    if (!deep || blocked || !data || !analysis || !models) return
    const asked = revealAsked(data, { revealed: week, pending }, deep.week)
    if (asked.note != null) return deep.finish(asked.note)
    if (!source) return deep.finish(`Week ${asked.week}'s Power Rank is not available in this league.`)
    // The latest week opened by a link is seen; an older one leaves the latest to open on its own after.
    if (asked.week === week && leagueId && season) writeSeen(revealSeenKey(leagueId, season, week))
    setReplayWeek(asked.week === week ? null : asked.week)
    setOpen((o) => ({ run: (o?.run ?? 0) + 1 }))
    deep.finish()
  }, [deep, blocked, data, analysis, models, week, pending, source, leagueId, season])

  // On its own: the first load after the gate, once per league and week. Marked seen as it opens, so a reload
  // halfway through never plays it twice. With another reveal on screen (a week a link asked for) it waits, and opens
  // when that one closes.
  // Also kept in memory: if storage will not take the mark, closing it must not open it again.
  const opened = useRef(new Set<string>())
  useEffect(() => {
    if (!source || blocked || !leagueId || !season || week == null || !data || deep || open) return
    const key = revealSeenKey(leagueId, season, week)
    if (opened.current.has(key) || readSeen(key)) return
    if (!opensItself(data, week, Date.now())) return
    opened.current.add(key)
    writeSeen(key)
    if (!quiet) setOpen((o) => o ?? { run: 1 })
  }, [source, blocked, quiet, leagueId, season, week, data, deep, open])

  // What the open reveal shows: the replayed week when a link asked for one, else the latest.
  const view = replaySource ?? source
  return { week, source, view, pending, open, show, close, prime }
}
