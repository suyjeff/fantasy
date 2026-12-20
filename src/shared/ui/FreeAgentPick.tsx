import React from 'react'
import { FREE_AGENT, PICKUP } from '@/shared/lib/labels'
import { bestFreeAgent as bestFreeAgentIn } from '@/engine/moves'
import type { LeagueData } from '@/data/useLeagueData'
import { useFantasy } from '@/shared/store/fantasy'
import PlayerName from './PlayerName'

/** The best free agent eligible for a slot in a week: who a "waiver fill" actually is. */
export const bestFreeAgent = (data: LeagueData, rosteredBy: Record<string, number>, eligible: string[], week?: number | null) => {
  const h = (week != null ? data.horizon.find((x) => x.week === week) : null) ?? data.horizon[0]
  return h ? bestFreeAgentIn(data.players, rosteredBy, eligible, h.pts) : null
}

export const useFreeAgent = (eligible: string[], week?: number | null) => {
  const { data, analysis } = useFantasy('data', 'analysis')
  return bestFreeAgent(data, analysis.rosteredBy, eligible, week)
}

/**
 * A lineup slot the model fills from the waiver wire, shown as the player you would pick up: the best free agent
 * eligible for it that week, marked FA. Falls back to plain words when nobody qualifies.
 */
const FreeAgentPick = ({ eligible, week, size = 22, avatar = true }: { eligible: string[]; week?: number | null; size?: number; avatar?: boolean }) => {
  const { data } = useFantasy('data')
  const id = useFreeAgent(eligible, week)
  if (!id) return <span className="text-ff-muted">waiver pickup</span>
  return <PlayerName player={data.players[id]} id={id} size={size} avatar={avatar} sub={<span className="text-ff-pos">{FREE_AGENT}</span>} />
}

export default FreeAgentPick

/** Just the name, for a tight row: "Surname pickup" ("FA" already means no NFL team in a player's team slot). */
export const FreeAgentName = ({ eligible, week }: { eligible: string[]; week?: number | null }) => {
  const { data } = useFantasy('data')
  const id = useFreeAgent(eligible, week)
  if (!id) return <>waiver {PICKUP}</>
  return (
    <>
      {data.players[id]?.name} <span className="font-mono text-10 text-ff-pos">{PICKUP}</span>
    </>
  )
}
