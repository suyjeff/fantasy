// Gameday, for you: the few facts that decide your week, and every manager's week in order.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import type { Slate, SlateManager, SlatePlayer, SlateSide } from './slate'

/** Of these starters, the one still to play whose game swings the week most. */
export const swinger = (slate: Slate, starters: string[]) =>
  starters
    .map((id) => slate.byId[id])
    .filter((p): p is SlatePlayer => !!p && p.actual == null)
    .sort((a, b) => b.swing - a.swing)[0]

/** What to watch in your matchup. The words are each screen's own; what a game is worth is gameStakes and the slate's stakes. */
export const watchFacts = ({ data, analysis, slate, proj, mine, mySide, oppSide }: { data: LeagueData; analysis: Analysis; slate: Slate; proj: Record<string, number>; mine: SlateManager; mySide: SlateSide; oppSide: SlateSide }) => {
  const players = data.players
  const starting = new Set(mySide.starters)
  const bench = (analysis.teamById[mySide.rosterId]?.players ?? []).filter((id) => !starting.has(id) && (proj[id] ?? 0) > 0)
  const fallback = (id: string): string | undefined => bench.filter((b) => players[b]?.pos === players[id]?.pos).sort((x, y) => (proj[y] ?? 0) - (proj[x] ?? 0))[0]
  return {
    myBest: swinger(slate, mySide.starters),
    theirBest: swinger(slate, oppSide.starters),
    /** Starters projected for nothing: out, or on a bye the lineup missed. */
    empty: mySide.starters.filter((id) => !slate.byId[id] || (slate.byId[id].proj <= 0 && slate.byId[id].actual == null)),
    /** Questionable starters, each with the bench player who would take his spot. */
    doubtful: mySide.starters.filter((id) => data.context[id]?.notes.some((n) => n.kind === 'status') && slate.byId[id]?.actual == null).map((id) => ({ id, next: fallback(id) })),
    /** Games you both have starters in. */
    shared: mine.games.filter((g) => g.mine.length && g.theirs.length),
    /** Your two finished games that moved your odds most. */
    finals: mySide.starters
      .map((id) => slate.byId[id])
      .filter((p): p is SlatePlayer => !!p && p.realized != null && Math.abs(p.realized) >= 0.03)
      .sort((a, b) => Math.abs(b.realized!) - Math.abs(a.realized!))
      .slice(0, 2),
  }
}

/** You first, then whoever has most riding on the week: `gapOf` once the bracket is set, else playoff odds won or lost. */
export const managersInOrder = (slate: Slate, me: number | null, gapOf: ((rosterId: number) => number) | null) =>
  Object.values(slate.managers).sort(
    (a, b) =>
      Number(b.rosterId === me) - Number(a.rosterId === me) ||
      (gapOf
        ? gapOf(b.rosterId) - gapOf(a.rosterId)
        : (b.stakes ? b.stakes.win.playoffs - b.stakes.loss.playoffs : 0) - (a.stakes ? a.stakes.win.playoffs - a.stakes.loss.playoffs : 0)),
  )
