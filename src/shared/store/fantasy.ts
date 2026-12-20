import { useCallback } from 'react'
import { shallow } from './store'
import { useApp } from './appStore'
import type { Adjustment, Adjustments } from '@/engine/adjust'
import type { Analysis } from '@/engine/analysis'
import type { Models } from '@/engine/models'
import type { LeagueData } from '@/data/useLeagueData'
import type { SectionKey } from '@/shared/shell/Shell'
import { acceptRead, type AcceptRead } from '@/engine/behavior'
import type { GradeRecord, Grades, Lessons } from '@/engine/grades'
import type { TradeIdea } from '@/engine/trades'
import type { PlayoffsShared } from '@/shared/hooks/usePlayoffs'

/** What every view reads: the raw league, the core analysis, and the models built on it, with your reads of it. */
export type FantasyCtx = {
  data: LeagueData
  analysis: Analysis
  /**
   * The analysis before the power weights: the same as `analysis` in everything but the power ranking, and kept when
   * a weight slider moves. Key work that reads no power ranking (the slate, the playoffs, the palette's player pool)
   * on this, so a weight change never redoes it.
   */
  core: Analysis
  models: Models
  /** The playoffs, worked out once for the tree (src/shared/hooks/usePlayoffs sharePlayoffs). */
  playoffs: PlayoffsShared
  /** Your nudges to player projections (see src/engine/adjust). */
  adjust: { all: Adjustments; week: number | null; set: (id: string, a: Adjustment | null) => void }
  go: (section: SectionKey, sub?: string | null) => void
  /** Open a player's detail sheet. */
  openPlayer: (id: string) => void
  /** Open a team's summary sheet. */
  openTeam: (rosterId: number) => void
  /** Open an NFL game's sheet, by its schedule key. */
  openGame: (key: string) => void
  /** Open a fantasy matchup's sheet. */
  openMatchup: (week: number, a: number, b: number) => void
  /** Open your playoff paths (src/features/playoffs/PlayoffPaths). */
  openPaths?: () => void
  /** Open a playoff bracket game (src/features/playoffs/BracketSheets). */
  openBracket?: (side: 'winners' | 'losers', id: number) => void
  /** Open a playoff round's recap. */
  openRecap?: (round: number) => void
  /** Your grades of suggested trades and what they teach the trade read (see src/engine/grades). */
  grades: {
    all: Grades
    lessons: Lessons
    set: (idea: TradeIdea, rec: Omit<GradeRecord, 'partnerId' | 'give' | 'get' | 'at'> | null) => void
    /** A read with your grades applied. */
    apply: (read: AcceptRead, idea: TradeIdea) => AcceptRead
  }
}

// The league as every view reads it lives in the page's store (src/shared/store/appStore), written by src/App. A component
// names the parts it reads, and re-renders when one of those changes: a nudge re-renders what reads `adjust`, not
// every view that reads the league.

const pick = <K extends keyof FantasyCtx>(c: FantasyCtx, keys: readonly K[]) => {
  const out = {} as Pick<FantasyCtx, K>
  for (const k of keys) out[k] = c[k]
  return out
}

/** The parts of the league named, re-rendering when one of them changes. Only inside a league view. */
export const useFantasy = <K extends keyof FantasyCtx>(...keys: K[]): Pick<FantasyCtx, K> => {
  const c = useApp((s) => (s.fantasy ? pick(s.fantasy, keys) : null), shallow)
  if (!c) throw new Error('useFantasy outside a league')
  return c
}

/**
 * What `select` reads of the league when there is one (null when there is none): for pieces like player names that
 * also render outside a league view. Re-renders when the selection changes (by `equal`, Object.is by default).
 */
export const useFantasyMaybe = <T,>(select: (c: FantasyCtx) => T, equal?: (a: T | null, b: T | null) => boolean): T | null =>
  useApp((s) => (s.fantasy ? select(s.fantasy) : null), equal)

/**
 * How a trade is likely to land for you: the trade read, with your grades applied unless `graded` is false
 * (the bare read is what a new grade is measured against).
 */
export const useTradeRead = () => {
  const { data, analysis, models, grades } = useFantasy('data', 'analysis', 'models', 'grades')
  // Where trades cannot carry FAAB (ESPN), there is no sweetener to suggest.
  const faab = data.tradeFaab ? models.faab : null
  return useCallback(
    (idea: TradeIdea, graded = true) => {
      const base = acceptRead(idea, analysis.myRosterId ?? -1, models.behavior, models.perceived, analysis.currency, faab, models.momentum)
      return graded ? grades.apply(base, idea) : base
    },
    [analysis, models, grades, faab],
  )
}
