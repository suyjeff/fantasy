// Playoff mode: whether the league's fantasy playoffs are on, and where your team stands in them. One helper every
// playoff-aware surface reads, so they switch on together.
//
// isPlayoffMode and myPlayoffs are the decision tools' read (lineup, matchup preview, waivers, Assistant GM);
// playoffView and myPlace below are the bracket surfaces' fuller one (components/usePlayoffs), on the same switch. A Sleeper winners bracket, when the data carries one, decides who is still alive and who has
// a bye; without one, the bracket is drawn from the seeds (as the bracket surfaces draw it) and the playoff weeks'
// results so far.

import type { Analysis } from './analysis'
import { buildBracket, currentRound, seedsFrom, standingOf, weekPoints, type Bracket, type Standing, type WeekClock } from './bracket'
import { divisionsOf } from './forecast'
import type { Models } from './models'
import { hasMedianGame, medianResults } from './power'
import type { SleeperBracketGame } from './types'
import type { LeagueData } from './useLeagueData'

/** One game of Sleeper's winners bracket (lib/types SleeperBracketGame). */
export type BracketRow = SleeperBracketGame

type ModeData = Pick<LeagueData, 'league' | 'state' | 'playoffWeeks' | 'playoffRounds' | 'matchupsByWeek' | 'projectionWeek'> & Partial<Pick<LeagueData, 'brackets' | 'rosters' | 'provider'>>

/** The week the app plans for: the projection week, else the NFL week. */
const weekOf = (data: ModeData) => data.projectionWeek ?? data.state.display_week ?? data.state.week

/** On from the league's first playoff week to the end of its season (a completed season stays on: champion and history). */
export const isPlayoffMode = (data: ModeData): boolean => {
  const weeks = data.playoffWeeks
  if (!weeks.length) return false
  if (data.league.status === 'complete') return true
  if (data.state.season !== data.league.season) return false
  if (data.state.season_type === 'pre' || data.state.season_type === 'off') return false
  return weekOf(data) >= weeks[0]
}

export type MyPlayoffs = {
  on: boolean
  /** The week being planned. */
  week: number
  /** Still playing for the title (a bye counts). False once the season is over; null when it cannot be told. */
  alive: boolean | null
  /** The season is over: the final is played (or the league is complete). */
  over: boolean
  /** Won the title, once the season is over; null when it cannot be told. */
  champion: boolean | null
  /** Off this week on a bye. */
  bye: boolean
  /** This week's opponent in a title game; null on a bye, when out, or before the week is set. */
  opponent: number | null
  /** The playoff weeks you still play if you keep winning, this one first (empty when out). */
  weeks: number[]
  /** The championship's last week. */
  finalWeek: number | null
  /** The weeks of the round being played now. */
  roundWeeks: number[]
}

/** A game on the way to the title, or the title game itself (Sleeper marks the final p = 1; 3 and 5 are placement games). */
const title = (g: BracketRow) => !g.p || g.p === 1

const OFF: Omit<MyPlayoffs, 'week'> = { on: false, alive: null, over: false, champion: null, bye: false, opponent: null, weeks: [], finalWeek: null, roundWeeks: [] }

/**
 * Final regular-season standings, seed 1 first, as playoffView seeds them: Sleeper's records where it keeps them, else
 * the results in the schedule before the playoffs. Null without rosters to seed.
 */
const seedOrderOf = (data: ModeData): number[] | null => {
  const rosters = data.rosters ?? []
  if (!rosters.length) return null
  const official = data.provider !== 'espn' && rosters.every((r) => r.settings?.wins != null)
  const rows = official
    ? rosters.map((r) => ({ rosterId: r.roster_id, wins: r.settings!.wins ?? 0, ties: r.settings!.ties ?? 0, pf: (r.settings!.fpts ?? 0) + (r.settings!.fpts_decimal ?? 0) / 100 }))
    : (() => {
        const rec = new Map(rosters.map((r) => [r.roster_id, { rosterId: r.roster_id, wins: 0, ties: 0, pf: 0 }]))
        const add = (t: number, res: 'W' | 'L' | 'T') => {
          const x = rec.get(t)
          if (x && res !== 'L') res === 'W' ? x.wins++ : x.ties++
        }
        const start = data.playoffWeeks[0] ?? Infinity
        for (const [w, ms] of Object.entries(data.matchupsByWeek)) {
          if (Number(w) >= start || !ms.some((m) => (m.points ?? 0) > 0)) continue
          for (const m of ms) {
            const x = rec.get(m.roster_id)
            if (x) x.pf += m.points ?? 0
            const o = m.matchup_id != null ? ms.find((y) => y.matchup_id === m.matchup_id && y.roster_id !== m.roster_id) : undefined
            if (o) add(m.roster_id, (m.points ?? 0) > (o.points ?? 0) ? 'W' : (m.points ?? 0) < (o.points ?? 0) ? 'L' : 'T')
          }
          if (hasMedianGame(data.league)) for (const [t, res] of Object.entries(medianResults(ms.map((m) => ({ rosterId: m.roster_id, points: m.points ?? 0 }))))) add(Number(t), res)
        }
        return [...rec.values()]
      })()
  return seedsFrom(rows, divisionsOf(rosters, data.league.settings?.divisions as number | undefined))
}

/** The winners' bracket as it stands at `week`: Sleeper's, else drawn from the seeds. Null when neither can be had. */
const bracketAt = (data: ModeData, rounds: number[][], week: number): Bracket | null => {
  const order = seedOrderOf(data)
  const nPlayoff = Math.min(Number(data.league.settings?.playoff_teams ?? 0), order?.length ?? 0)
  const sleeper = data.brackets?.winners
  if (!sleeper?.length && nPlayoff < 2) return null
  return buildBracket({
    kind: 'winners',
    sleeper,
    order: order ?? [],
    nPlayoff,
    rounds,
    points: weekPoints(data.matchupsByWeek, rounds.flat()),
    clock: { week, started: false },
    reseed: Number(data.league.settings?.playoff_seed_type ?? 0) === 1,
  })
}

/** Your place in this week's playoffs. Off (and harmless) before the playoffs or without a team. */
export const myPlayoffs = (data: ModeData, me: number | null | undefined): MyPlayoffs => {
  const week = weekOf(data)
  if (!isPlayoffMode(data) || me == null) return { ...OFF, week }
  const rounds = data.playoffRounds.filter((r) => r.length)
  const finalWeek = rounds.length ? rounds[rounds.length - 1][rounds[rounds.length - 1].length - 1] : null
  // Past the final, or the league is complete: nobody is out, the season is done.
  if (data.league.status === 'complete' || (finalWeek != null && week > finalWeek)) {
    const champ = bracketAt(data, rounds, 99)?.champion ?? null
    return { ...OFF, on: true, week, finalWeek, alive: false, over: true, champion: champ != null ? champ === me : null }
  }
  const ri = rounds.findIndex((r) => r.includes(week))
  if (ri < 0) return { ...OFF, on: true, week, finalWeek, alive: false }
  const roundWeeks = rounds[ri]
  const bracket = data.brackets?.winners
  const opponentOf = () => {
    const ms = data.matchupsByWeek[week] ?? []
    const mine = ms.find((m) => m.roster_id === me)
    if (!mine || mine.matchup_id == null) return null
    return ms.find((m) => m.matchup_id === mine.matchup_id && m.roster_id !== me)?.roster_id ?? null
  }
  const ahead = (from: number) => rounds.slice(from).flat().filter((w) => w >= week)
  const base = { ...OFF, on: true, week, finalWeek, roundWeeks }
  if (bracket?.length) {
    const r = ri + 1
    // A title game (the final included) in this round, with you in it.
    const game = bracket.find((g) => g.r === r && title(g) && (g.t1 === me || g.t2 === me))
    const lost = bracket.some((g) => title(g) && g.l === me && g.r < r)
    if (game && !lost) {
      const opp = game.t1 === me ? game.t2 : game.t1
      return { ...base, alive: true, opponent: opp ?? opponentOf(), weeks: ahead(ri) }
    }
    // A bye: seeded straight into a later round's title game.
    const later = bracket.some((g) => g.r > r && title(g) && ((g.t1 === me && !g.t1_from) || (g.t2 === me && !g.t2_from)))
    if (later && !lost) return { ...base, alive: true, bye: true, weeks: ahead(ri + 1) }
    return { ...base, alive: false }
  }
  // No Sleeper bracket (ESPN, or it failed to load): the bracket drawn from the seeds, with the results so far.
  const b = bracketAt(data, rounds, week)
  if (!b) return { ...base, alive: null, opponent: opponentOf(), weeks: ahead(ri) }
  const st = standingOf(b, me, ri)
  if (st.kind !== 'alive') return { ...base, alive: false }
  if (st.bye) return { ...base, alive: true, bye: true, weeks: ahead(ri + 1) }
  const g = st.game
  const other = g ? (g.a.team === me ? g.b.team : g.a.team) : null
  return { ...base, alive: true, opponent: opponentOf() ?? other, weeks: ahead(ri) }
}

// ---------- The bracket surfaces' read ----------

/**
 * regular   nothing to say about the playoffs yet
 * preview   the last weeks before them: a preview advertises them
 * playoffs  under way: playoff mode
 * done      a champion is crowned
 */
export type PlayoffPhase = 'regular' | 'preview' | 'playoffs' | 'done'

/** How many regular-season weeks out the preview starts (this week included). */
export const PREVIEW_WEEKS = 4

export type PlayoffView = {
  phase: PlayoffPhase
  /** The first playoff week. */
  start: number
  clock: WeekClock
  /** Regular-season weeks left, this one included (0 once the playoffs start). */
  weeksLeft: number
  nPlayoff: number
  /** Every team in standings order, seed 1 first: final once the regular season is over, as it stands before. */
  order: number[]
  winners: Bracket | null
  /** The rest of the league's bracket: a consolation or toilet bowl, when the league has one. */
  losers: Bracket | null
  /** The round being played or next up in the winners' bracket. */
  round: number
  points: Record<number, Record<number, number>>
  /** The weeks of each round. */
  rounds: number[][]
}

const isCurrent = (data: LeagueData) => data.league.season === data.state.season && data.state.season_type === 'regular' && data.league.status !== 'complete'

/** The week being played and whether it has begun: past every week in a season that is over. */
export const clockOf = (data: LeagueData): WeekClock => {
  if (!isCurrent(data)) return { week: 99, started: true }
  const week = Number(data.state.week ?? 0)
  return { week, started: (data.matchupsByWeek[week] ?? []).some((m) => (m.points ?? 0) > 0) }
}

/** The playoffs as they stand, from the league as loaded. `points` and `clock` can be given fresher (a live read). */
export const playoffView = (
  data: LeagueData,
  analysis: Analysis,
  models: Pick<Models, 'forecastInput'>,
  fresh?: { points?: Record<number, Record<number, number>>; clock?: WeekClock },
): PlayoffView => {
  const input = models.forecastInput
  const rounds = data.playoffRounds.length ? data.playoffRounds : (input.playoffRounds ?? input.playoffWeeks.map((w) => [w]))
  const start = Number(data.league.settings?.playoff_week_start ?? rounds[0]?.[0] ?? 15)
  const nPlayoff = Math.min(input.playoffTeams || 0, analysis.teams.length)
  const clock = fresh?.clock ?? clockOf(data)
  // Sleeper's own records where it keeps them (they count commissioner-set scores, as its seeding does), else the
  // league as loaded.
  const official = data.provider !== 'espn' && data.rosters.length > 0 && data.rosters.every((r) => r.settings?.wins != null)
  const order = seedsFrom(
    official
      ? data.rosters.map((r) => ({ rosterId: r.roster_id, wins: r.settings!.wins ?? 0, ties: r.settings!.ties ?? 0, pf: (r.settings!.fpts ?? 0) + (r.settings!.fpts_decimal ?? 0) / 100 }))
      : analysis.seasons.map((s) => ({ rosterId: s.rosterId, wins: s.wins, ties: s.ties, pf: s.pf })),
    input.divisions,
  ).filter((t) => analysis.teamById[t])
  const points = fresh?.points ?? weekPoints(data.matchupsByWeek, rounds.flat())
  const reseed = Number(data.league.settings?.playoff_seed_type ?? 0) === 1
  const current = isCurrent(data)
  const common = { order, nPlayoff, rounds, points, clock, reseed }
  // Before the playoffs Sleeper's brackets are a sketch it fills in later: the field is drawn from the standings as
  // they are now, the bowl the way the league plays it (down, in a toilet bowl).
  const set = !current || clock.week >= start
  const winners = nPlayoff >= 2 ? buildBracket({ ...common, kind: 'winners', sleeper: set ? data.brackets?.winners : null }) : null
  const sketch = nPlayoff >= 2 && data.brackets?.losers?.length ? buildBracket({ ...common, kind: 'losers', sleeper: data.brackets.losers }) : null
  const losers = sketch && !set ? buildBracket({ ...common, kind: 'losers', sleeper: null, toilet: sketch.toilet }) : sketch
  const weeksLeft = current ? Math.max(0, start - clock.week) : 0
  const phase: PlayoffPhase = !nPlayoff
    ? 'regular'
    : winners?.champion != null
      ? 'done'
      : isPlayoffMode(data)
        ? 'playoffs'
        : current && weeksLeft <= PREVIEW_WEEKS && weeksLeft > 0
          ? 'preview'
          : 'regular'
  return { phase, start, clock, weeksLeft, nPlayoff, order, winners, losers, round: winners ? currentRound(winners) : 0, points, rounds }
}

/** Where you are: in the title race (and how far), out of it and in the bowl, or nowhere to say. */
export type MyPlace =
  | { kind: 'none' }
  /** In the winners' bracket. */
  | { kind: 'in'; seed: number; standing: Standing }
  /** Missed the playoffs: your place in the bowl, if the league has one. */
  | { kind: 'missed'; seed: number; standing: Standing | null }

export const myPlace = (v: PlayoffView, me: number | null): MyPlace => {
  if (me == null || !v.winners) return { kind: 'none' }
  const seed = v.order.indexOf(me) + 1
  if (v.winners.seeds[me] != null) return { kind: 'in', seed, standing: standingOf(v.winners, me, v.round) }
  return { kind: 'missed', seed, standing: v.losers ? standingOf(v.losers, me, Math.min(v.round, v.losers.rounds.length - 1)) : null }
}
