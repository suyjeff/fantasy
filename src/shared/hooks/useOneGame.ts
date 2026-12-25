import { useMemo } from 'react'
import { gameRanges, leanOf, playerCV } from '@/engine/oneGame'
import { myPlayoffs } from '@/engine/playoffMode'
import { positionCV } from '@/engine/slate'
import { useFantasy } from '@/shared/store/fantasy'
import { useSlate } from './useSlate'

/**
 * Your elimination game this week, played for the win: your odds, which way they lean, and each player's range
 * (src/engine/oneGame).
 * Only in playoff mode, while you are alive and not on a bye, for the week on the slate; null otherwise.
 */
export const useOneGame = () => {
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
    const p = match.a.rosterId === me ? match.pA : 1 - match.pA
    const range = gameRanges(analysis.slots, team.players, data.players, proj, cv, models.forecast?.sigma ?? models.forecastInput.sigmaFallback)
    return { p, lean: leanOf(p), range, opponent: opp.rosterId, week: slate.week }
  }, [me, data, analysis, models, slate, proj])
}
