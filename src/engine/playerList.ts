// The Players page's list and the free-agent browser's: who is on each, in what order, and what a player would add to your
// lineup.

import type { LeagueData } from '@/data/loadLeague'
import type { PlayerMap } from '@/data/types'
import type { Analysis } from './analysis'
import { filterPlayers, sortPlayers, type Availability, type FaMetrics, type FaSort, type OwnFilter, type PosFilter } from './availability'
import { makeHorizonEval, applyTrade } from './trades'

type Status = (id: string) => Availability

/** The positions this league starts, and the ones its flex takes. */
export const startableAt = (slots: Analysis['slots']) => ({ positions: [...new Set(slots.flatMap((s) => s.eligible))], flex: slots.find((s) => s.name === 'FLEX')?.eligible ?? ['RB', 'WR', 'TE'] })

/**
 * Everyone at a position this league starts: every rostered player (injured ones included), every free agent with a
 * projection or a following, and anyone else a search names. Season to date lists those who have played.
 */
export const playerIds = (data: LeagueData, analysis: Analysis, { basis, pos, own, query, trending, status }: { basis: 'ahead' | 'todate'; pos: PosFilter; own: OwnFilter; query: string; trending: Record<string, number>; status: Status }) => {
  const { players } = data
  const { values, market } = analysis
  const perWeek = analysis.horizon.perWeek
  const { positions, flex } = startableAt(analysis.slots)
  const relevant = (id: string) => (perWeek[id] ?? 0) > 0 || values[id] != null || (trending[id] ?? 0) > 0
  const pool = basis === 'ahead' ? undefined : Object.keys(values)
  // A player released since stays on the list his numbers belong to: his season so far, or a projection.
  const keep = (id: string) => (basis === 'ahead' ? (perWeek[id] ?? 0) > 0 : values[id] != null)
  return filterPlayers({ players, pool, pos, own, query, flex, positions, relevant, keep, status }).sort((a, b) =>
    basis === 'ahead' ? (market[b] ?? -99) - (market[a] ?? -99) || (perWeek[b] ?? 0) - (perWeek[a] ?? 0) : (values[b]?.war ?? -99) - (values[a]?.war ?? -99),
  )
}

/** What he would add to your best lineup a week, the cut he forces priced in; worked out for each player asked for, once. */
export const valueToYou = (data: LeagueData, analysis: Analysis) => {
  const { players } = data
  const { myRosterId, teamById, rosteredBy } = analysis
  const perWeek = analysis.horizon.perWeek
  if (myRosterId == null || !data.horizon.length) return () => undefined
  const mine = teamById[myRosterId].players
  const ev = makeHorizonEval(analysis.slots, players, data.horizon, analysis.horizonReplacement)
  const base = ev.total(mine)
  const known = new Map<string, number>()
  return (id: string) => {
    if (rosteredBy[id] === myRosterId) return undefined
    if (!known.has(id)) known.set(id, base === 0 ? 0 : ev.total(applyTrade(mine, [], [id], analysis.capacity, perWeek)) - base)
    return known.get(id)
  }
}

/** Everyone you could add at a position this league starts. */
export const freeAgents = (players: PlayerMap, positions: string[], status: Status) => filterPlayers({ players, pos: 'ALL', own: 'available', query: '', positions, status })

/** The sorts with a best-first order of their own (sortPlayers); the rest are the table's. */
const FA_SORTS: FaSort[] = ['week', 'value', 'trend', 'gain']

/**
 * The free agents a filter leaves, best first. Players with no projection and no buzz are hundreds of practice-squad names:
 * kept out of the list, found by search.
 */
export const findFreeAgents = ({ players, pool, pos, query, flex, perWeek, metrics, sort, status }: { players: PlayerMap; pool: string[]; pos: PosFilter; query: string; flex: string[]; perWeek: Record<string, number>; metrics: FaMetrics; sort: string | undefined; status: Status }) => {
  const relevant = (id: string) => (perWeek[id] ?? 0) > 0 || (metrics.trend[id] ?? 0) > 0
  const ids = filterPlayers({ players, pool, pos, own: 'all', query, flex, relevant, status })
  return sortPlayers(ids, FA_SORTS.includes(sort as FaSort) ? (sort as FaSort) : 'value', metrics, players)
}
