import { useMemo } from 'react'
import { oneGame, playerCV, type OneGame } from '@/engine/oneGame'
import { myPlayoffs } from '@/engine/playoffMode'
import { positionCV } from '@/engine/slate'
import { useFantasy } from '@/shared/store/fantasy'
import { useSlate } from './useSlate'

/**
 * Your elimination game this week, played for the win: the lineup likeliest to beat this opponent (src/engine/oneGame).
 * Only in playoff mode, while you are alive and not on a bye, for the week on the slate; null otherwise.
 */
export const useOneGame = (): (OneGame & { opponent: number; week: number; shown: number }) | null => {
  const { data, analysis, core, models } = useFantasy('data', 'analysis', 'core', 'models')
  const { slate, proj } = useSlate(data, core)
  const me = analysis.myRosterId
  return useMemo(() => {
    if (me == null) return null
    const pm = myPlayoffs(data, me)
    if (!pm.on || pm.alive !== true || pm.bye || pm.week !== slate.week) return null
    const match = slate.matchups.find((m) => m.a.rosterId === me || m.b.rosterId === me)
    if (match?.pA == null) return null
    const opp = match.a.rosterId === me ? match.b : match.a
    const team = analysis.teamById[me]
    if (!team) return null
    const cv = playerCV(analysis.values, data.players, positionCV(data.weekPoints, data.valueWeeks, data.players))
    const locked = new Set(team.players.filter((id) => slate.teamState[data.players[id]?.team ?? ''] && slate.teamState[data.players[id]!.team!] !== 'pre'))
    const g = oneGame({
      slots: analysis.slots,
      roster: team.players,
      players: data.players,
      proj,
      cv,
      opp: { mu: opp.mu, sd: opp.sd },
      sigma: models.forecast?.sigma ?? models.forecastInput.sigmaFallback,
      locked,
      // The odds shown are the slate's, as everywhere else: the lean and the changes are read from them.
      p: match.a.rosterId === me ? match.pA : 1 - match.pA,
    })
    const shown = match.a.rosterId === me ? match.pA : 1 - match.pA
    return g ? { ...g, opponent: opp.rosterId, week: slate.week, shown } : null
  }, [me, data, analysis, models, slate, proj])
}
