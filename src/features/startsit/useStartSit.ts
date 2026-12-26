import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MAX_PICKS, SET_SIZE } from '@/engine/startSit'
import type { LeagueRead } from '@/engine/leagueRead'
import { useAsgmMaybe } from '@/features/assistant/AsgmProvider'
import { useAvailability } from '@/shared/hooks/useAvailability'
import { useFantasy } from '@/shared/store/fantasy'
import { startSitEnv, type Mode, type Read, startSitRead, startSitSeeds } from '@/yours/startSitRead'
import { useSlate } from '@/shared/hooks/useSlate'
import { readJson, writeStored } from '@/shared/lib/storage'

/** The league's numbers the reading needs. */
const useEnv = () => {
  const { data, analysis, models, adjust } = useFantasy('data', 'analysis', 'models', 'adjust')
  const asgm = useAsgmMaybe()
  const own = useMemo<LeagueRead>(() => ({ data, analysis, models, myRosterId: analysis.myRosterId, memo: new Map() }), [data, analysis, models])
  // The assistant's copy shares its memo (matchups, totals) when it is the same league.
  const lg = asgm?.league && asgm.league.data === data ? asgm.league : own
  const { slate, proj: slateProj, totals: slateTotals } = useSlate(data, analysis)
  const { status } = useAvailability(data, analysis)
  return useMemo(() => startSitEnv({ lg, reads: adjust.all, slate, slateProj, slateTotals, status }), [lg, adjust.all, slate, slateProj, slateTotals, status])
}

/** The comparison read (src/yours/startSitRead): `options` are player ids (head to head) or two sets of two (combos). */
export const useStartSitRead = (mode: Mode, ids: string[], sets: string[][]): Read => {
  const env = useEnv()
  return useMemo(() => startSitRead(env, mode, ids, sets), [env, mode, ids, sets])
}

// ---------- Who to compare ----------

type Saved = { players: string[]; sets: string[][] }

const KEY = (league: string) => `ff:startsit:${league}`
const load = (league: string): Saved | null => {
  const raw = readJson<Partial<Saved> | null>(KEY(league), null)
  if (!raw || !Array.isArray(raw.players) || !Array.isArray(raw.sets)) return null
  return {
    players: raw.players.filter((x): x is string => typeof x === 'string').slice(0, MAX_PICKS),
    sets: [0, 1].map((i) => (Array.isArray(raw.sets?.[i]) ? (raw.sets![i] as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, SET_SIZE) : [])),
  }
}
const save = (league: string, s: Saved) => void writeStored(KEY(league), JSON.stringify(s))

/**
 * Who is being compared, kept per league in this browser so a comparison is there when you come back. A first visit
 * opens on your roster's closest call, so the page shows a comparison from the start.
 */
export const useStartSitPicks = () => {
  const { data, analysis, adjust } = useFantasy('data', 'analysis', 'adjust')
  const league = data.league.league_id
  const seeds = useMemo(() => startSitSeeds(data, analysis, adjust.all), [data.horizon, data.players, adjust.all, analysis.slots, analysis.teamById, analysis.myRosterId]) // eslint-disable-line react-hooks/exhaustive-deps -- only what it reads: the league and its model are new objects on every refresh
  // Read at once, in the first render: the page only draws once the league is in, in the browser, so the saved
  // comparison is the first thing shown, never the closest call swapped for it a frame later.
  const initial = (): Saved => {
    const s = load(league)
    return s ? { players: s.players.filter((id) => data.players[id]), sets: s.sets.map((x) => x.filter((id) => data.players[id])) } : { players: seeds.call ?? [], sets: seeds.combo ?? [[], []] }
  }
  const [picks, setPicks] = useState<Saved>(initial)
  const shown = useRef(league)
  useEffect(() => {
    // Another league: its own comparison.
    if (shown.current === league) return
    shown.current = league
    setPicks(initial())
  }, [league]) // eslint-disable-line react-hooks/exhaustive-deps -- once per league: the saved comparison, or the closest call
  const update = useCallback(
    (f: (s: Saved) => Saved) =>
      setPicks((s) => {
        const next = f(s)
        save(league, next)
        return next
      }),
    [league],
  )
  return { picks, update, seeds }
}
