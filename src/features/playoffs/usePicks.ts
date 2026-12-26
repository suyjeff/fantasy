// Your What if picks (src/engine/playoffPicks), kept for the visit so the paths sheet can fill them in.

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { NO_PICKS, scopedPicks, type OpenGame, type Picks, type StoredPicks } from '@/engine/playoffPicks'

let state: StoredPicks = { ...NO_PICKS, league: null, forecast: null }
const subs = new Set<() => void>()
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
const get = () => state

export const usePicks = (league: string, forecast: object | undefined, open: OpenGame[]) => {
  const s = useSyncExternalStore(subscribe, get, get)
  const picks = useMemo(() => scopedPicks(s, league, forecast, open), [s, league, forecast, open])
  const set = useCallback(
    (next: Picks | ((p: Picks) => Picks)) => {
      const p = typeof next === 'function' ? next(scopedPicks(state, league, forecast, open)) : next
      state = { ...p, league, forecast: forecast ?? null }
      subs.forEach((f) => f())
    },
    [league, forecast, open],
  )
  return [picks, set] as const
}
