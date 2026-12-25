// Playoff mode: whether the league's fantasy playoffs are on, and where your team stands in them. One helper every
// playoff-aware surface reads, so they switch on together.
//
// isPlayoffMode and myPlayoffs are the decision tools' read (lineup, matchup preview, waivers, Assistant GM);
// playoffView and myPlace below are the bracket surfaces' fuller one (src/shared/hooks/usePlayoffs), on the same switch. A Sleeper winners bracket, when the data carries one, decides who is still alive and who has
// a bye; without one, the bracket is drawn from the seeds (as the bracket surfaces draw it) and the playoff weeks'
// results so far.

import type { Analysis } from './analysis'
import { bowlName, buildBracket, currentRound, gameOf, onPath, seedsFrom, standingOf, weekPoints, type BGame, type Bracket, type BracketOdds, type Standing, type WeekClock } from './bracket'
import { divisionsOf } from './forecast'
import type { Models } from './models'
import { roundName } from './playoffSim'
import { hasMedianGame, medianResults } from './power'
import type { SleeperBracketGame, SleeperMatchup } from '@/data/types'
import type { LeagueData } from '@/data/useLeagueData'

/** One game of Sleeper's winners bracket (src/data/types SleeperBracketGame). */
export type BracketRow = SleeperBracketGame

type ModeData = Pick<LeagueData, 'league' | 'state' | 'playoffWeeks' | 'playoffRounds' | 'matchupsByWeek' | 'projectionWeek'> & Partial<Pick<LeagueData, 'brackets' | 'rosters' | 'provider'>>

/** The week the app plans for: the projection week, else the NFL week (Sleeper's display week lags it by a day or two). */
const weekOf = (data: ModeData) => data.projectionWeek ?? Math.max(Number(data.state.week ?? 0), Number(data.state.display_week ?? 0))

/** On from the league's first playoff week to the end of its season (a completed season stays on: champion and history). */
export const isPlayoffMode = (data: ModeData): boolean => {
  const weeks = data.playoffWeeks
  if (!weeks.length) return false
  if (data.league.status === 'complete') return true
  if (data.state.season !== data.league.season) return false
  if (data.state.season_type === 'pre' || data.state.season_type === 'off') return false
  return weekOf(data) >= weeks[0]
}

/** The playoff round a week belongs to, by name ("Semifinals"); null outside the playoff weeks. */
export const roundNameOf = (data: Pick<LeagueData, 'playoffRounds' | 'league'>, week: number): string | null => {
  const rounds = data.playoffRounds.filter((r) => r.length)
  const i = rounds.findIndex((r) => r.includes(week))
  if (i < 0) return null
  const teams = Number(data.league.settings?.playoff_teams ?? 0)
  return roundName(2 ** Math.ceil(Math.log2(Math.max(2, teams))) / 2 ** i)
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

// ---------- Playoff weeks' pairings ----------

/**
 * Each bracket game of a round whose two sides are known, from Sleeper's brackets with the results so far: the title
 * bracket's games (placement games included) and the bowl's. Sides fed by an earlier game are filled from its result.
 */
export const roundPairs = (brackets: { winners: BracketRow[]; losers: BracketRow[] }, round: number): [number, number][] => {
  const out: [number, number][] = []
  for (const b of [brackets.winners, brackets.losers]) {
    const by = new Map(b.map((g) => [g.m, g]))
    const side = (t: number | null, f: BracketRow['t1_from']): number | null => {
      if (t != null) return t
      const src = f ? by.get((f.w ?? f.l) as number) : undefined
      return src ? ((f!.w != null ? src.w : src.l) ?? null) : null
    }
    for (const g of b) {
      if (g.r !== round) continue
      const a = side(g.t1, g.t1_from)
      const c = side(g.t2, g.t2_from)
      if (a != null && c != null && a !== c) out.push([a, c])
    }
  }
  return out
}

/**
 * A playoff week's matchups paired the way the brackets pair them. Until Sleeper processes a playoff week its matchups
 * carry the regular season's placeholder pairs (you against a team you are not playing); a team with no game that week
 * (a bye, or a round not yet set) gets none. A week Sleeper has already paired as the brackets do comes back as it is.
 */
export const pairAsBracket = (ms: SleeperMatchup[], pairs: [number, number][]): SleeperMatchup[] => {
  if (!ms.length) return ms
  const id = new Map<number, number>()
  pairs.forEach(([a, b], i) => {
    id.set(a, i + 1)
    id.set(b, i + 1)
  })
  const partner = (m: SleeperMatchup) => (m.matchup_id == null ? null : (ms.find((x) => x.matchup_id === m.matchup_id && x.roster_id !== m.roster_id)?.roster_id ?? null))
  const agrees = ms.every((m) => {
    const p = pairs.find((x) => x.includes(m.roster_id))
    return p ? partner(m) === (p[0] === m.roster_id ? p[1] : p[0]) : m.matchup_id == null
  })
  if (agrees) return ms
  return ms.map((m) => ({ ...m, matchup_id: id.get(m.roster_id) ?? null }))
}

/**
 * One week's matchups as the league plays them: a playoff week paired as the brackets pair it (pairAsBracket); a week
 * after the final with no games at all, whatever pairs Sleeper keeps for the NFL's last weeks; any other week as it is.
 * The page's copy and the live poll both go through it, so they never disagree.
 */
export const pairWeek = (
  ms: SleeperMatchup[],
  week: number,
  brackets: { winners: BracketRow[]; losers: BracketRow[] } | null | undefined,
  rounds: number[][],
): SleeperMatchup[] => {
  if (!brackets?.winners?.length || !ms.length) return ms
  const last = Math.max(0, ...rounds.flat())
  if (last && week > last) return ms.some((m) => m.matchup_id != null) ? ms.map((m) => ({ ...m, matchup_id: null })) : ms
  const ri = rounds.findIndex((r) => r.includes(week))
  return ri < 0 ? ms : pairAsBracket(ms, roundPairs(brackets, ri + 1))
}

/** Every week's matchups as the league plays them (pairWeek); the regular season untouched. */
export const withBracketPairs = (
  matchupsByWeek: Record<number, SleeperMatchup[]>,
  brackets: { winners: BracketRow[]; losers: BracketRow[] } | null,
  rounds: number[][],
): Record<number, SleeperMatchup[]> => {
  if (!brackets?.winners?.length) return matchupsByWeek
  let out = matchupsByWeek
  for (const [w, ms] of Object.entries(matchupsByWeek)) {
    const next = pairWeek(ms, Number(w), brackets, rounds)
    if (next !== ms) out = { ...out, [w]: next }
  }
  return out
}

// ---------- Every team's place, for the tables ----------

/** A round's name cut to fit a table cell. */
export const shortRound = (name: string) => name.replace('Quarterfinals', 'Quarters').replace('Semifinals', 'Semis')

const nth = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** Where a team finished, once its last placement game (title, 3rd, 5th, or the bowl's) is in: "1st", "3rd", "12th". */
export const finishOf = (v: Pick<PlayoffView, 'winners' | 'losers'>, t: number): string | null => {
  for (const b of [v.winners, v.losers]) {
    if (!b) continue
    const seeds = Object.values(b.seeds)
    for (const g of b.rounds.flatMap((r) => r.games)) {
      if (g.place == null || g.winner == null || (g.winner !== t && g.loser !== t)) continue
      const k = g.place + (g.winner === t ? 0 : 1)
      const place = b.kind === 'winners' ? k : b.toilet ? Math.max(...seeds) + 1 - k : Math.min(...seeds) - 1 + k
      return nth(place)
    }
  }
  return null
}

export type TeamPlayoffs = {
  seed: number | null
  /**
   * alive     still playing for the title this round
   * bye       through to the next round without a game
   * out       lost in the title bracket (it may still play for a place)
   * bowl      missed the playoffs: in the toilet bowl, or done
   * champion  won the title
   */
  kind: 'alive' | 'bye' | 'out' | 'bowl' | 'champion'
  /** A cell's worth: "Semis", "Bye", "Out, quarters", "Toilet bowl", "Champion", or the place once it is decided. */
  label: string
  /** Title odds; 0 once out. */
  title: number
  /** This round's game, if the team has one (a placement or bowl game included). */
  game: BGame | null
  /** The chance to win this round's game (in the bowl, to go on); null without one or once it is final. */
  win: number | null
  /** This round's opponent. */
  opp: number | null
}

/** One team's place in the playoffs as they stand: for tables, sheets and every view that marks who is still alive. */
export const teamPlayoffs = (v: PlayoffView, odds: BracketOdds | null, bowl: BracketOdds | null, t: number): TeamPlayoffs | null => {
  const w = v.winners
  if (!w) return null
  const seed = v.order.indexOf(t) + 1 || null
  const inTitle = w.seeds[t] != null
  const b = inTitle ? w : v.losers
  const o = inTitle ? odds : bowl
  const r = b ? Math.min(v.round, b.rounds.length - 1) : 0
  const game = b ? gameOf(b, t, r) : null
  const opp = game ? (game.a.team === t ? game.b.team : game.a.team) : null
  const pA = game ? o?.games[game.id]?.pA : null
  const win = game && game.state !== 'final' && pA != null ? (game.a.team === t ? pA : 1 - pA) : null
  const done = w.champion != null
  const finish = done ? finishOf(v, t) : null
  const base = { seed, title: odds?.title[t] ?? 0, game, win, opp }
  if (!inTitle) return { ...base, title: 0, kind: 'bowl', label: finish ?? (v.losers ? bowlName(v.losers) : 'Missed') }
  const st = standingOf(w, t, v.round)
  if (st.kind === 'won') return { ...base, title: 1, kind: 'champion', label: 'Champion' }
  if (st.kind === 'out') return { ...base, title: 0, kind: 'out', label: finish ?? `Out, ${shortRound(w.rounds[st.round].name).toLowerCase()}` }
  if (st.kind === 'alive' && !st.game && w.rounds[r + 1]?.games.some((g) => onPath(g) && (g.a.team === t || g.b.team === t) && !(g.a.team === t ? g.a.from : g.b.from)))
    return { ...base, kind: 'bye', label: 'Bye' }
  return { ...base, kind: 'alive', label: shortRound(w.rounds[r]?.name ?? 'Playoffs') }
}

// ---------- Trades ----------

export type TradeWindow = {
  /** No more trades this season: the deadline has passed, the league has trades off, or the season is over. */
  closed: boolean
  /** The last week trades are allowed, when the league sets one. */
  deadline: number | null
  /** Players each team keeps for next season (a keeper league), or 0. */
  keepers: number
  dynasty: boolean
}

/** Whether trades are still open (Sleeper's trade_deadline is the last week a trade goes through; 99 is none). */
export const tradeWindow = (data: ModeData): TradeWindow => {
  const s = data.league.settings ?? {}
  const d = Number(s.trade_deadline ?? 0)
  const deadline = d > 0 && d < 99 ? d : null
  const over = data.league.status === 'complete' || (isPlayoffMode(data) && myPlayoffs(data, -1).over)
  const current = data.state.season === data.league.season
  const closed = Number(s.disable_trades ?? 0) === 1 || over || (current && deadline != null && weekOf(data) > deadline)
  return { closed, deadline, keepers: Number(s.max_keepers ?? 0), dynasty: Number(s.type ?? 0) === 2 }
}

// ---------- The playoffs as they stood ----------

/**
 * Sleeper's brackets as they stood before round `round` (1-based) was played: that round's results and every later
 * round's undone, with the sides later rounds took from them cleared. For title odds as they were a week or two ago.
 */
export const bracketsBefore = (brackets: { winners: BracketRow[]; losers: BracketRow[] }, round: number) => {
  const undo = (b: BracketRow[]) =>
    b.map((g) =>
      g.r < round
        ? g
        : {
            ...g,
            w: null,
            l: null,
            t1: g.r > round && g.t1_from ? null : g.t1,
            t2: g.r > round && g.t2_from ? null : g.t2,
          },
    )
  return { winners: undo(brackets.winners), losers: undo(brackets.losers) }
}

/** The weeks before round `round` (0-based) began: the points a view at its start may read. */
export const pointsBefore = (points: Record<number, Record<number, number>>, rounds: number[][], round: number) => {
  const start = rounds[round]?.[0] ?? Infinity
  return Object.fromEntries(Object.entries(points).filter(([w]) => Number(w) < start)) as Record<number, Record<number, number>>
}
