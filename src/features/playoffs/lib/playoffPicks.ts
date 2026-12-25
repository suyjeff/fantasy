// Your What if picks, kept for the visit so the paths sheet can fill them in. They belong to one league and one
// forecast: picks made under another read as none, and a pick for a game no longer open is dropped.

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { lockKey } from '@/engine/forecast'

export type Chaos = 'calm' | 'normal' | 'chaos'
export const CHAOS_LABEL: Record<Chaos, string> = { calm: 'calm luck', normal: '', chaos: 'chaos luck' }
export type Picks = {
  locks: Record<string, number>
  chaos: Chaos
  /** The paths sheet's path these came from, until they are changed. */
  from: string | null
}
type Stored = Picks & { league: string | null; forecast: object | null }
type Game = { week: number; a: number; b: number }

const NONE: Picks = { locks: {}, chaos: 'normal', from: null }
let state: Stored = { ...NONE, league: null, forecast: null }
const subs = new Set<() => void>()
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => void subs.delete(f)
}
const get = () => state

/** The stored picks as they apply to this league, forecast and set of open games. */
export const scopedPicks = (s: Stored, league: string, forecast: object | undefined, open: Game[]): Picks => {
  if (s.league !== league || s.forecast !== (forecast ?? null)) return NONE
  const games = new Map(open.map((g) => [lockKey(g), g]))
  const locks: Record<string, number> = {}
  for (const [k, w] of Object.entries(s.locks)) {
    const g = games.get(k)
    if (g && (w === g.a || w === g.b)) locks[k] = w
  }
  return { locks, chaos: s.chaos, from: s.from }
}

export const usePicks = (league: string, forecast: object | undefined, open: Game[]) => {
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
