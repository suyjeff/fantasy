// When a week's first NFL game kicks off: ESPN's kickoff when its scoreboard has one, else the schedule's earliest date.

import type { ScheduleGame } from '@/engine/context'
import { zonedInstant } from '@/engine/gameTime'
import { weekGames } from '@/engine/liveWeek'

/** The Eastern time a week is taken to open on its earliest listed date, without ESPN: a night game, 8:15 PM. */
const DEFAULT_KICK = [20, 15] as const

/**
 * The first kickoff of `week`: the earliest ESPN kickoff when its scoreboard for that week has any, else 8:15 PM
 * Eastern on the earliest date Sleeper's schedule lists a game (cancelled ones left out). Null with neither.
 */
export const firstKickoff = (week: number, espn: Record<string, { start?: number }> | null | undefined, games: ScheduleGame[] | null | undefined): number | null => {
  const starts = Object.values(espn ?? {})
    .map((b) => b.start)
    .filter((s): s is number => typeof s === 'number' && Number.isFinite(s))
  if (starts.length) return Math.min(...starts)
  const first = weekGames(games, week)
    .map((g) => g.date)
    .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()[0]
  if (!first) return null
  const [y, m, d] = first.split('-').map(Number)
  return zonedInstant(y, m, d, ...DEFAULT_KICK).getTime()
}
