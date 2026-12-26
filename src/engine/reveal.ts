// The weekly reveal: which week it shows and which is on its way, when it opens by itself, what the pages hold back
// until then, and the week's playoff odds before and after. The gate and the recap itself are src/engine/recap.

import type { LeagueData } from '@/data/loadLeague'
import type { SleeperMatchup } from '@/data/types'
import type { Analysis } from './analysis'
import type { Models } from './models'
import { DEFAULT_POWER_WEIGHTS, hasMedianGame } from './power'
import { buildRecap, dropsLabel, recapOddsSteps, revealGate, revealStale, revealState, weeksBefore, type Odds, type Recap } from './recap'
import { strengthBefore } from './strength'
import { DEFAULT_MODEL } from './war'

/** What the reveal reads: the recap, and the weeks it was built from (the playoff odds rerun on them). */
export type RevealSource = {
  recap: Recap
  priorWeeks: number[]
  matchupsByWeek: Record<number, SleeperMatchup[]>
}

export const playoffStartOf = (data: LeagueData) => Number(data.league.settings?.playoff_week_start ?? 15)

/** Each player's pre-game projection for a week: the one kept for a settled week, else the live one. */
const weekProjections = (data: LeagueData, week: number) =>
  data.pastProjections[week] ?? (data.projectionWeek === week ? data.projections : null) ?? data.horizon.find((h) => h.week === week)?.pts ?? null

/** The recap for a week, from the league's matchups. */
export const recapSource = (data: LeagueData, analysis: Analysis, models: Models, week: number): RevealSource => {
  const matchupsByWeek = data.matchupsByWeek
  const priorWeeks = weeksBefore(matchupsByWeek, week, playoffStartOf(data))
  const expected: Record<number, number> = {}
  for (const t of analysis.teams) {
    const e = models.expectedPast[t.rosterId]?.[week]
    if (e != null) expected[t.rosterId] = e
  }
  const recap = buildRecap({
    week,
    priorWeeks,
    matchupsByWeek,
    slots: analysis.slots,
    players: data.players,
    rosterIds: analysis.teams.map((t) => t.rosterId),
    strength: analysis.strength,
    strengthBefore: strengthBefore(data, analysis, DEFAULT_MODEL, week),
    weights: DEFAULT_POWER_WEIGHTS,
    sigma: analysis.sigma,
    proj: weekProjections(data, week),
    expected,
    median: hasMedianGame(data.league),
  })
  return { recap, priorWeeks, matchupsByWeek }
}

export type RevealState = ReturnType<typeof revealState>

/** The week whose reveal has unlocked, and the one on its way, at `now`; neither before a league is loaded. */
export const revealRead = (data: LeagueData | null, now: number): RevealState =>
  data
    ? revealState({
        regularWeeks: data.regularWeeks,
        matchupsByWeek: data.matchupsByWeek,
        games: data.schedule?.games,
        week: data.state.week,
        playoffStart: playoffStartOf(data),
        current: data.league.season === data.state.season && data.state.season_type === 'regular',
        now,
      })
    : { revealed: null, pending: null }

/** Whether the week after this one has kicked off: its reveal is old news, with only the replay left. */
export const staleNow = (data: Pick<LeagueData, 'schedule'>, week: number, now: number) => {
  const stale = revealStale(data.schedule?.games, week)
  return !!stale && now >= stale.getTime()
}

/** How often the reveal's state is read again between gates, ms. */
export const RECHECK_MS = 30 * 60_000

/** Two reads of the reveal's state say the same thing. */
export const sameReveal = (a: RevealState, b: RevealState) =>
  a.revealed === b.revealed && a.pending?.week === b.pending?.week && a.pending?.gate.getTime() === b.pending?.gate.getTime()

/** The next instant after `now` that a week's reveal unlocks: the only time revealState's answer can move by itself. */
export const nextGate = (games: Parameters<typeof revealGate>[0], now: number) => {
  let next: number | null = null
  for (const w of new Set((games ?? []).map((g) => g.week))) {
    const g = revealGate(games, w)?.getTime()
    if (g != null && g > now && (next == null || g < next)) next = g
  }
  return next
}

/**
 * Whether an unlocked week's reveal opens by itself, if it has not been seen: this season's, and not one whose
 * successor has already kicked off (no surprise for it, only the replay).
 */
export const opensItself = (data: LeagueData, week: number, now: number) => data.league.season === data.state.season && !staleNow(data, week, now)

/** Whether its odds are worth working out ahead of time: not seen yet, or still offered by the banner and card. */
export const revealDue = (data: LeagueData, week: number, seen: boolean, now: number) => data.league.season === data.state.season && (!seen || !staleNow(data, week, now))

/** What a link asking for a week's reveal gets: the week to show, or a note of why it can't be shown. */
export const revealAsked = (data: LeagueData, state: RevealState, asked: number | 'latest'): { week: number; note?: never } | { week?: never; note: string } => {
  const { revealed: week, pending } = state
  const target = asked === 'latest' ? week : asked
  if (target == null) return { note: pending ? `Week ${pending.week}'s Power Rank drops ${dropsLabel(pending.gate)}.` : 'No Power Rank has dropped in this league yet.' }
  if (week != null && weeksBefore(data.matchupsByWeek, week + 1, playoffStartOf(data)).includes(target)) return { week: target }
  if (pending && pending.week === target) return { note: `Week ${target}'s Power Rank drops ${dropsLabel(pending.gate)}. Come back then.` }
  return { note: `Week ${target}'s Power Rank is not available in this league.` }
}

/**
 * Whether the numbers on show already count a week whose reveal is still to come: the rankings, the playoff odds and
 * the standings' power column then wait for it (unless asked for).
 */
export const spoilsReveal = (data: Pick<LeagueData, 'regularWeeks'>, pending: RevealState['pending'] | undefined) => !!pending && data.regularWeeks.includes(pending.week)

/** The odds before and after a recap's week, in steps; null when the league has no season model to simulate with. */
export const revealOddsSteps = (source: RevealSource, data: LeagueData, analysis: Analysis, models: Models): Generator<void, Record<number, Odds>> | null => {
  const f = models.forecast
  if (!f) return null
  // After the latest settled week is now: the forecast's own odds, not a second run of the same seasons. (A week whose
  // games are all final before Sleeper settles it is revealed with its results counted; the rest of the app counts it
  // once it is settled, on these same seasons.)
  const settled = data.regularWeeks.length ? Math.max(...data.regularWeeks) : null
  const now = settled === source.recap.week ? f.sim : null
  return recapOddsSteps(
    {
      recap: source.recap,
      priorWeeks: source.priorWeeks,
      matchupsByWeek: source.matchupsByWeek,
      slots: analysis.slots,
      players: data.players,
      rosterIds: analysis.teams.map((t) => t.rosterId),
      forecast: f,
      schedule: models.forecastInput.schedule,
      weeksLeft: data.futureWeeks.filter((w) => w > source.recap.week).length,
    },
    now,
  )
}
