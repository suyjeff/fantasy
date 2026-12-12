import type { Bracket } from './bracket'

/** How the Playoffs page draws a bracket: each round under the last, or rounds as columns joined by connectors. */
export type BracketLayout = 'list' | 'map'

/** A saved bracket view, or null (whichever fits the width) for anything else. */
export const readBracketView = (v: unknown): BracketLayout | null => (v === 'list' || v === 'map' ? v : null)

/** Who a bracket holds, in a few words: the title bracket's cut, the bowl's seeds; before the playoffs, marked as
 *  projected from the standings now. */
export const whoIsIn = (b: Pick<Bracket, 'kind' | 'seeds' | 'byes'>, projected: boolean) => {
  const seeds = Object.values(b.seeds)
  if (!seeds.length) return null
  const lead = projected ? 'Projected · ' : ''
  if (b.kind === 'winners') return `${lead}${projected ? 'top' : 'Top'} ${seeds.length} qualify${b.byes.length ? ` · ${b.byes.length} bye${b.byes.length === 1 ? '' : 's'}` : ''}`
  return `${lead}${projected ? 'seeds' : 'Seeds'} ${Math.min(...seeds)}–${Math.max(...seeds)}`
}

