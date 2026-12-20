// The playoff odds for a set of picks, kept current as they change (src/engine/playoffOdds does the work). Where a run is slow,
// picks wait for a pause or for Update odds, so a quick run of taps is one run rather than a queue of them.

import { useCallback, useEffect, useRef, useState } from 'react'
import { bankOdds, type Lever } from '@/engine/seasonBank'
import type { Forecast, SimTeam } from '@/engine/forecast'
import { simInputFor } from '@/engine/playoffSim'
import { bankFor, bankReady, cachedLevers, cachedRun, playLevers, playPaths, playScenario } from '@/engine/playoffOdds'
import type { Paths } from '@/engine/playoffPaths'
import { usePicks, type Chaos } from './lib/playoffPicks'
import { useFantasy } from '@/shared/store/fantasy'
import { CHAOS, setupKey } from './PlayoffLab'

/** A run whose own compute takes longer than this, ms, puts picks in batches. */
const SLOW_MS = 160
const BATCH_MS = 900

/** Your What if picks for this league and forecast, games still open only (src/features/playoffs/lib/playoffPicks). */
export const usePlayoffPicks = () => {
  const { data, models } = useFantasy('data', 'models')
  return usePicks(data.league.league_id, models.forecast ?? undefined, models.forecastInput.schedule)
}

/** Whether the forecast's seasons are drawn; starts drawing them (in idle time unless `urgent`). */
const useBankReady = (f: Forecast | undefined, urgent = false) => {
  const [ready, setReady] = useState(() => (f ? bankReady(bankFor(f, urgent)) : false))
  useEffect(() => {
    if (!f) return
    const e = bankFor(f, urgent)
    if (bankReady(e)) return setReady(true)
    setReady(false)
    let live = true
    e.ready.then((b) => live && b && setReady(true))
    return () => {
      live = false
    }
  }, [f, urgent])
  return ready
}

export type Scenario = {
  /** Every team's odds under the picks (the last run's while a new one is pending). */
  sim: Record<number, SimTeam>
  pending: boolean
  /** Picks wait for a pause or for `apply`. */
  batching: boolean
  apply: () => void
}

export const useScenario = (f: Forecast | undefined, locks: Record<string, number>, chaos: Chaos, me: number | null): Scenario => {
  const key = setupKey(locks, chaos)
  const untouched = !Object.keys(locks).length && chaos === 'normal'
  const ready = useBankReady(f, !untouched)
  const [shown, setShown] = useState<{ key: string; sim: Record<number, SimTeam>; f: Forecast | undefined }>(() => ({ key: setupKey({}, 'normal'), sim: f?.sim ?? {}, f }))
  const [slow, setSlow] = useState(false)
  // The picks Update odds was pressed for: those run at once even while picks batch.
  const [applied, setApplied] = useState<string | null>(null)
  const latest = useRef({ locks, chaos })
  latest.current = { locks, chaos }

  useEffect(() => {
    if (!f) return
    if (untouched) return setShown({ key, sim: f.sim, f })
    const hit = cachedRun(f, key)
    if (hit) return setShown({ key, sim: bankOdds(hit), f })
    if (!ready) return
    const ctl = new AbortController()
    const go = () => {
      const { locks: l, chaos: c } = latest.current
      playScenario(f, simInputFor(f, { locks: l, chaos: CHAOS[c] }), key, me, ctl.signal).then((r) => {
        if (!r || ctl.signal.aborted) return
        setSlow(r.ms > SLOW_MS)
        setShown({ key, sim: bankOdds(r.run), f })
      })
    }
    const wait = slow && applied !== key ? window.setTimeout(go, BATCH_MS) : (go(), undefined)
    return () => {
      window.clearTimeout(wait)
      ctl.abort()
    }
  }, [f, key, ready, applied, me]) // eslint-disable-line react-hooks/exhaustive-deps

  const keyNow = useRef(key)
  keyNow.current = key
  const apply = useCallback(() => setApplied(keyNow.current), [])
  const current = shown.f === f
  return { sim: current ? shown.sim : f?.sim ?? {}, pending: !current || shown.key !== key, batching: slow, apply }
}

/** Every open game priced for `me` under the picks: 800 seasons first, then all; the last numbers stay up meanwhile. */
export const useLevers = (f: Forecast | undefined, locks: Record<string, number>, chaos: Chaos, me: number | null, on = true) => {
  const key = setupKey(locks, chaos)
  const ready = useBankReady(f, on)
  const [state, setState] = useState<{ key: string; levers: Lever[]; full: boolean; f: Forecast | undefined } | null>(null)
  useEffect(() => {
    if (!f || me == null || !on) return
    const full = f.simInput.sims
    const done = cachedLevers(f, key, me, full)
    if (done) return setState({ key, levers: done, full: true, f })
    if (!ready) return
    const ctl = new AbortController()
    const input = simInputFor(f, { locks, chaos: CHAOS[chaos] })
    ;(async () => {
      const quick = await playLevers(f, input, key, me, Math.min(800, full), ctl.signal)
      if (!quick || ctl.signal.aborted) return
      setState({ key, levers: quick, full: false, f })
      const all = await playLevers(f, input, key, me, full, ctl.signal)
      if (all && !ctl.signal.aborted) setState({ key, levers: all, full: true, f })
    })()
    return () => ctl.abort()
  }, [f, key, ready, me, on]) // eslint-disable-line react-hooks/exhaustive-deps
  const current = state && state.f === f ? state : null
  return { levers: current?.levers ?? null, refining: !current || !current.full || current.key !== key }
}

/** Your paths, worked out when first asked for and remembered for the forecast; closing stops the work. */
export const usePaths = (f: Forecast | undefined, me: number | null) => {
  const [state, setState] = useState<{ f: Forecast; me: number; paths: Paths | null } | null>(null)
  useEffect(() => {
    if (!f || me == null) return
    const ctl = new AbortController()
    playPaths(f, me, ctl.signal).then((paths) => !ctl.signal.aborted && setState({ f, me, paths }))
    return () => ctl.abort()
  }, [f, me])
  return state && state.f === f && state.me === me ? { paths: state.paths, loading: false } : { paths: null, loading: !!f && me != null }
}
