import { useMemo } from 'react'
import type { Analysis } from '@/engine/analysis'
import { availabilityReader } from '@/engine/availability'
import type { LeagueData } from '@/data/loadLeague'

/** Each player's standing in this league, waivers included, read once per load of the league's transactions. */
export const useAvailability = (data: LeagueData, analysis: Analysis) => {
  const status = useMemo(
    () => availabilityReader(data, analysis, Date.now()),
    [data.transactions, data.league.settings, analysis.rosteredBy, analysis.myRosterId], // eslint-disable-line react-hooks/exhaustive-deps -- only what it reads: the league and its model are new objects on every refresh
  )
  return { status }
}
