// What if picks: winners fixed for games left and a luck setting, what each press does to them, and what the race
// reads as under them. A set of picks belongs to one league and one forecast: made under another it reads as none, and
// a pick for a game no longer open is dropped.

import { lockKey, type Forecast, type SimTeam } from './forecast'
import { gameWinProb } from './playoffPaths'
import { byLeverage, type Lever } from './seasonBank'

export type Chaos = 'calm' | 'normal' | 'chaos'
export const CHAOS_LABEL: Record<Chaos, string> = { calm: 'calm luck', normal: '', chaos: 'chaos luck' }
export type Picks = {
  locks: Record<string, number>
  chaos: Chaos
  /** The paths sheet's path these came from, until they are changed. */
  from: string | null
}
export type StoredPicks = Picks & { league: string | null; forecast: object | null }
export type OpenGame = { week: number; a: number; b: number }

export const NO_PICKS: Picks = { locks: {}, chaos: 'normal', from: null }
/** The stored picks as they apply to this league, forecast and set of open games. */
export const scopedPicks = (s: StoredPicks, league: string, forecast: object | undefined, open: OpenGame[]): Picks => {
  if (s.league !== league || s.forecast !== (forecast ?? null)) return NO_PICKS
  const games = new Map(open.map((g) => [lockKey(g), g]))
  const locks: Record<string, number> = {}
  for (const [k, w] of Object.entries(s.locks)) {
    const g = games.get(k)
    if (g && (w === g.a || w === g.b)) locks[k] = w
  }
  return { locks, chaos: s.chaos, from: s.from }
}

/** How much each luck setting scales a week's randomness. */
export const CHAOS: Record<Chaos, number> = { calm: 0.7, normal: 1, chaos: 1.5 }
/** The picks and luck a season was played under, compared by content so undoing a pick is no change. */
export const setupKey = (locks: Record<string, number>, chaos: Chaos) =>
  `${chaos}|${Object.entries(locks)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(',')}`

type Locks = Record<string, number>

/** Pick a game's winner, or clear the pick if it was that one. */
export const togglePick = (locks: Locks, g: OpenGame, w: number): Locks => {
  const next = { ...locks }
  if (next[lockKey(g)] === w) delete next[lockKey(g)]
  else next[lockKey(g)] = w
  return next
}
/** Every game left of yours won, or lost. */
export const pickOut = (locks: Locks, schedule: OpenGame[], me: number, win: boolean): Locks => {
  const next = { ...locks }
  for (const g of schedule) if (g.a === me || g.b === me) next[lockKey(g)] = win ? me : g.a === me ? g.b : g.a
  return next
}
/** A week's games not yet picked, given to the likelier side. */
export const pickFavorites = (locks: Locks, schedule: OpenGame[], week: number, f: Forecast): Locks => {
  const next = { ...locks }
  for (const g of schedule.filter((x) => x.week === week)) if (next[lockKey(g)] === undefined) next[lockKey(g)] = gameWinProb(f, g) >= 0.5 ? g.a : g.b
  return next
}
export const clearWeek = (locks: Locks, schedule: OpenGame[], week: number): Locks => {
  const next = { ...locks }
  for (const g of schedule.filter((x) => x.week === week)) delete next[lockKey(g)]
  return next
}

const TOP = 6
/** The games that move your odds most, first: from the levers with nothing picked, so the list holds still under picks. */
export const topGames = (levers: Lever[] | null, schedule: OpenGame[]): OpenGame[] =>
  levers
    ? byLeverage(levers)
        .filter((l) => l.swing >= 0.01)
        .slice(0, TOP)
        .map((l) => schedule.find((g) => lockKey(g) === l.key))
        .filter((g): g is OpenGame => !!g)
    : []

type Sim = Record<number, SimTeam>
/** Teams as the race lists them: by playoff odds, then wins. */
export const raceOrder = (teams: number[], sim: Sim) => [...teams].sort((a, b) => (sim[b]?.playoffs ?? 0) - (sim[a]?.playoffs ?? 0) || (sim[b]?.wins ?? 0) - (sim[a]?.wins ?? 0))
/** Who leads the title race, and the team closest to even to get in. */
export const raceLeads = (rows: number[], sim: Sim) => ({
  fav: [...rows].sort((a, b) => (sim[b]?.title ?? 0) - (sim[a]?.title ?? 0))[0],
  bubble: rows.filter((id) => !sim[id]?.clinch).sort((a, b) => Math.abs((sim[a]?.playoffs ?? 0) - 0.5) - Math.abs((sim[b]?.playoffs ?? 0) - 0.5))[0],
})
/** A team's likeliest finishing seed. */
export const topSeed = (s: SimTeam) => s.seeds.indexOf(Math.max(...s.seeds.slice(1)))
