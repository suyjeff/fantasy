import { useMemo } from 'react'
import { eliminationGame } from '@/engine/elimination'
import { useFantasy } from '@/shared/store/fantasy'
import { useSlate } from './useSlate'

/** Your elimination game this week (src/engine/elimination); null when you have none. */
export const useOneGame = () => {
  const { data, analysis } = useFantasy('data', 'analysis')
  const { slate, proj } = useSlate(data, analysis)
  const me = analysis.myRosterId
  return useMemo(() => eliminationGame(data, me, slate, proj), [me, data, slate, proj])
}
