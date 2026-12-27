// What the playoff screens say beyond the bracket itself: your road, your game and what you need, who decides a week,
// a game's card, everyone's odds by round, a round's recap, and where the season finished.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import { bowlName, isUpset, onPath, type BGame, type Bracket, type BracketOdds, lastDoneRound } from './bracket'
import { placeName } from './bracketBoard'
import type { Forecast } from './forecast'
import { bestLineup } from './lineup'
import { finishOf, shortRound, type PlayoffView } from './playoffMode'
import type { Playoffs } from './playoffsNow'
import { projectionsFor, type Slate } from './slate'

/** A side's name on a bracket: "To be decided" while no team is in it. */
export const sideName = (analysis: Pick<Analysis, 'teamById'>, t: number | null | undefined) => (t != null ? (analysis.teamById[t]?.name ?? '?') : 'To be decided')

// ---------- A week's lineups ----------

export type KeyPlayer = { id: string; pos: string; pts: number; kind: 'proj' | 'live' | 'final' }

/**
 * A team's players who decide its week, most first: on this week's slate (`slate`, when it is that week's), the starters
 * whose games swing the result most; for a later week, its best lineup's top projections.
 */
export const keyPlayers = (data: LeagueData, analysis: Analysis, slate: Slate | null, team: number | null, week: number | null, n: number): KeyPlayer[] => {
  if (team == null || week == null || n <= 0) return []
  const side = slate ? slate.matchups.flatMap((m) => [m.a, m.b]).find((s) => s.rosterId === team) : null
  if (side) {
    return side.starters
      .map((id) => slate!.byId[id])
      .filter((p): p is NonNullable<typeof p> => !!p)
      .sort((a, b) => b.swing - a.swing || b.proj - a.proj)
      .slice(0, n)
      .map((p) => ({ id: p.id, pos: p.pos, pts: p.actual ?? p.live ?? p.expect, kind: p.actual != null ? ('final' as const) : p.live != null ? ('live' as const) : ('proj' as const) }))
  }
  const proj = projectionsFor(data, week)
  const t = analysis.teamById[team]
  if (!t) return []
  return bestLineup(analysis.slots, t.players, data.players, (id) => proj[id] ?? 0)
    .assignments
    .filter((a): a is NonNullable<typeof a> => !!a)
    .sort((a, b) => b.pts - a.pts)
    .slice(0, n)
    .map((a) => ({ id: a.id, pos: data.players[a.id]?.pos ?? '', pts: a.pts, kind: 'proj' as const }))
}

/** Whether a playoff week's games have started, so its lineups are the ones played. */
export const weekPlayed = (clock: PlayoffView['clock'], week: number) => week < clock.week || (week === clock.week && clock.started)

/** A team's lineup for a week: the starters it played once the week is in, else its best by projection. */
export const bracketLineup = (data: LeagueData, analysis: Analysis, team: number | null, week: number | undefined, played: boolean) => {
  if (team == null || week == null) return null
  if (played) {
    const m = data.matchupsByWeek[week]?.find((x) => x.roster_id === team)
    if (m?.starters?.length) return m.starters.map((id, i) => ({ id: id && id !== '0' ? id : null, pts: m.starters_points?.[i] ?? m.players_points?.[id] ?? 0 }))
  }
  const proj = projectionsFor(data, week)
  const t = analysis.teamById[team]
  if (!t) return null
  return bestLineup(analysis.slots, t.players, data.players, (id) => proj[id] ?? 0).assignments.map((a) => ({ id: a?.id ?? null, pts: a?.pts ?? 0 }))
}

// ---------- Your road ----------

export type Leg = { round: number; name: string; weeks: number[]; reach: number; opp: number | null; share: number | null; mine: boolean }

/** The rounds still ahead of you: the odds you get there, and whom you would likely meet. */
export const roadOf = (p: Playoffs, me: number): Leg[] => {
  const w = p.winners
  const o = p.odds
  if (!w || !o) return []
  const all = w.rounds.flatMap((r) => r.games).filter(onPath)
  const byId = new Map(all.map((g) => [g.id, g]))
  // Every team that could come out of a game: its sides, or the games that feed them.
  const under = (id: number): number[] => {
    const g = byId.get(id)
    if (!g) return []
    return [g.a, g.b].flatMap((s) => (s.team != null ? [s.team] : s.from && s.from.take === 'w' ? under(s.from.game) : []))
  }
  // Your game in each round: the one you are in, else the one your last game feeds.
  let cur = all.find((g) => g.round === p.round && (g.a.team === me || g.b.team === me)) ?? all.find((g) => g.round === p.round + 1 && (g.a.team === me || g.b.team === me))
  const out: Leg[] = []
  for (const r of w.rounds.filter((x) => x.index > p.round)) {
    const g = cur?.round === r.index ? cur : r.games.find((x) => onPath(x) && [x.a, x.b].some((s) => (s.team === me) || (cur && s.from?.game === cur.id && s.from.take === 'w')))
    if (!g) break
    const mineA = g.a.team === me || (cur != null && g.a.from?.game === cur.id)
    const other = mineA ? g.b : g.a
    // The other side: a team already there, or the likeliest of the teams who could come out of its game.
    const pool = other.team != null ? [other.team] : other.from ? under(other.from.game) : []
    const best = [...pool].sort((x, y) => (o.reach[y]?.[r.index] ?? 0) - (o.reach[x]?.[r.index] ?? 0))[0] ?? null
    out.push({
      round: r.index,
      name: r.name,
      weeks: r.weeks,
      reach: o.reach[me]?.[r.index] ?? 0,
      opp: best,
      share: other.team != null ? 1 : best != null ? (o.reach[best]?.[r.index] ?? null) : null,
      mine: g.a.team === me || g.b.team === me,
    })
    cur = g
  }
  return out
}

// ---------- Title odds ----------

/** Every team by its title odds now, each with what they were a round before (null once it is over). */
export const titleRows = (p: Playoffs) => {
  const w = p.winners
  if (!w) return []
  const trail = p.trail()
  const prev = trail.length >= 2 && w.champion == null ? trail[trail.length - 2] : null
  return Object.keys(w.seeds)
    .map(Number)
    .map((t) => ({ t, now: w.champion != null ? (w.champion === t ? 1 : 0) : (p.title(t) ?? 0), was: prev?.title[t] ?? null }))
    .sort((a, b) => b.now - a.now || w.seeds[a.t] - w.seeds[b.t])
}

/** Title odds at the start of each round, the one being played as the rest of the page has it (live, lineups as set). */
export const trailNow = (p: Playoffs) => {
  const w = p.winners
  const raw = p.trail()
  return w && w.champion == null && raw.length ? [...raw.slice(0, -1), { ...raw[raw.length - 1], title: Object.fromEntries(Object.keys(w.seeds).map((t) => [t, p.title(Number(t)) ?? 0])) }] : raw
}

export type OddsCol = { key: string; label: string; title?: string; get: (t: number) => { p: number | null; settled?: 'in' | 'out' | null; text?: string } }

/** Everyone's odds through the bracket: once it is set, played out from here; before, from the season's simulations. */
export const oddsCols = (po: Playoffs, f: Forecast | null): OddsCol[] => {
  const b = po.winners
  if (!b) return []
  const { set } = po
  const outBy = (t: number) => {
    for (const rd of b.rounds) if (rd.games.some((g) => onPath(g) && g.loser === t)) return rd.index
    return null
  }
  const title: OddsCol = {
    key: 'title',
    label: 'title',
    get: (t) => ({
      p: po.title(t),
      settled: b.champion != null ? (b.champion === t ? 'in' : 'out') : set ? (outBy(t) != null ? 'out' : null) : f?.sim[t]?.clinch === 'out' ? 'out' : null,
    }),
  }
  if (set) {
    const reach = po.odds?.reach ?? {}
    // A round is settled for a team once it is placed in it, or once it is out before it.
    const placed = (t: number, r: number) => b.rounds[r].games.some((g) => onPath(g) && (g.a.team === t || g.b.team === t)) || (r === 0 && b.byes.includes(t))
    return [
      ...b.rounds
        // Only rounds still ahead: the one being played is settled for everyone.
        .filter((r) => r.index > po.round)
        .map<OddsCol>((r) => ({
          key: `r${r.index}`,
          label: shortRound(r.name),
          get: (t) => {
            const o = outBy(t)
            if (o != null && o < r.index) return { p: 0, settled: 'out' }
            return { p: reach[t]?.[r.index] ?? 0, settled: placed(t, r.index) ? 'in' : null }
          },
        })),
      title,
    ]
  }
  const reach = po.reach?.reach
  return [
    { key: 'in', label: 'playoffs', get: (t) => ({ p: f?.sim[t]?.playoffs ?? null, settled: f?.sim[t]?.clinch ?? null }) },
    ...(b.byes.length ? [{ key: 'bye', label: 'bye', get: (t: number) => ({ p: f?.sim[t]?.bye ?? null, settled: f?.sim[t]?.clinch === 'out' ? ('out' as const) : null }) }] : []),
    ...b.rounds
      .filter((r) => r.index > 0)
      .map<OddsCol>((r) => ({ key: `r${r.index}`, label: shortRound(r.name), get: (t) => ({ p: reach ? (reach[t]?.[r.index] ?? 0) : null, settled: f?.sim[t]?.clinch === 'out' ? 'out' : null }) })),
    title,
  ]
}

/** The teams in that table: the bracket's, once set, else everyone by title odds. */
export const oddsRows = (po: Playoffs) =>
  po.set ? po.order.filter((t) => po.winners!.seeds[t] != null) : [...po.order].sort((x, y) => (po.title(y) ?? 0) - (po.title(x) ?? 0) || po.order.indexOf(x) - po.order.indexOf(y))

// ---------- A round's games ----------

/** A round's games: its title games first, then the placement games. */
export const roundGames = (rd: Bracket['rounds'][number]) => [...rd.games].sort((a, b) => (a.place ?? 0) - (b.place ?? 0)).filter((g) => g.a.team != null || g.b.team != null)

/** A game's sides with their points (projected before it starts) and odds to go on. */
export const gameSides = (g: BGame, odd: BracketOdds['games'][number] | undefined) => [
  { s: g.a, pts: g.state === 'upcoming' || g.state === 'pending' ? odd?.muA : g.pa, p: odd?.pA ?? null },
  { s: g.b, pts: g.state === 'upcoming' || g.state === 'pending' ? odd?.muB : g.pb, p: odd?.pA == null ? null : 1 - odd.pA },
]

/** A game as its card reads: the week it is on, points, side A's odds to win it, whether an upset is on or in, and what it leads to. */
export const gameFacts = (g: BGame, b: Bracket, p: Playoffs, analysis: Pick<Analysis, 'teamById'>) => {
  const o = (b.kind === 'winners' ? p.odds : p.bowl)?.games[g.id]
  const week = g.weeks.find((w) => w >= p.clock.week) ?? g.weeks[g.weeks.length - 1] ?? null
  const kind: 'proj' | 'live' | 'final' = g.state === 'final' ? 'final' : g.state === 'live' ? 'live' : 'proj'
  const ptsA = g.state === 'upcoming' || g.state === 'pending' ? (o?.muA ?? null) : g.pa
  const ptsB = g.state === 'upcoming' || g.state === 'pending' ? (o?.muB ?? null) : g.pb
  // In a toilet bowl the side that goes on is the one that loses: the card shows each side's odds to win the game.
  const pOn = g.state !== 'final' ? (o?.pA ?? null) : null
  const pA = pOn != null && b.toilet ? 1 - pOn : pOn
  // The lower seed with a real chance: two or more seeds down and at 40% or better (in the bowl, nothing is an upset).
  const under = g.a.seed != null && g.b.seed != null ? (g.a.seed > g.b.seed ? 'a' : 'b') : null
  const pUnder = pA == null || !under ? null : under === 'a' ? pA : 1 - pA
  const watch = b.kind === 'winners' && onPath(g) && pUnder != null && pUnder >= 0.4 && Math.abs((g.a.seed ?? 0) - (g.b.seed ?? 0)) >= 2
  const upset = b.kind === 'winners' && onPath(g) && isUpset(g)
  // What the game leads to: the place it decides, the bowl's round, or whom its winner meets next.
  const next = b.rounds[g.round + 1]?.games.find((x) => onPath(x) && [x.a, x.b].some((s) => s.from?.game === g.id && s.from.take === 'w'))
  const meets = next ? [next.a, next.b].find((s) => !(s.from?.game === g.id))?.team : null
  const label =
    g.place != null && g.place !== 1
      ? placeName(b, g.place)
      : b.kind === 'losers'
        ? `${bowlName(b)} ${b.rounds[g.round].name.toLowerCase()}${b.toilet ? '. The loser goes on.' : ''}`
        : meets != null
          ? `Winner meets ${sideName(analysis, meets)}`
          : g.place === 1 || g.round === b.rounds.length - 1
            ? 'Title game'
            : next?.place === 1
              ? 'Winner to the final'
              : b.rounds[g.round].name
  return { week, kind, ptsA, ptsB, pA, watch, upset, label }
}

/** A bracket's game by id, with its bracket and that bracket's odds. */
export const findGame = (p: Playoffs, side: 'winners' | 'losers', id: number) => {
  const b = side === 'winners' ? p.winners : p.losers
  const g = b?.rounds.flatMap((r) => r.games).find((x) => x.id === id) ?? null
  return { b, g, o: side === 'winners' ? p.odds : p.bowl }
}

/** A round's results, and who is still in the title race after it, likeliest first. */
export const recapRound = (p: Playoffs, b: Bracket, rd: Bracket['rounds'][number]) => ({
  games: rd.games.filter((g) => g.state === 'final' && g.winner != null && g.a.team != null && g.b.team != null),
  left: Object.keys(b.seeds)
    .map(Number)
    .filter((t) => (p.odds?.title[t] ?? 0) > 0 || b.champion === t)
    .sort((x, y) => (p.title(y) ?? 0) - (p.title(x) ?? 0)),
})

/** Everyone in the bowl by their odds of finishing last (a toilet bowl) or winning it (a consolation), and its games on now. */
export const bowlRace = (p: Playoffs, b: Bracket) => {
  const done = b.champion != null
  const r = Math.min(p.round, b.rounds.length - 1)
  const games = b.rounds[r]?.games.filter((g) => g.a.team != null && g.b.team != null && g.state !== 'final') ?? []
  const rows = Object.keys(b.seeds)
    .map(Number)
    .map((t) => ({ t, p: done ? (b.champion === t ? 1 : 0) : (p.bowl?.title[t] ?? 0) }))
    .sort((x, y) => y.p - x.p || (b.seeds[y.t] ?? 0) - (b.seeds[x.t] ?? 0))
  return { games, rows }
}

/** Where everyone finished: the title bracket's places, then the bowl's. */
export const finalPlaces = (p: Playoffs) => {
  const place = (s: string | null) => (s ? parseInt(s, 10) : 99)
  return p.order
    .map((t) => ({ t, f: finishOf(p, t) }))
    .sort((a, b) => place(a.f) - place(b.f) || p.order.indexOf(a.t) - p.order.indexOf(b.t))
}

// ---------- Your playoffs ----------

/** Your game this round as it stands: both sides from yours, your odds to win it, and while it is on, what you need. */
export const myGame = (p: Playoffs, g: BGame, me: number, /** A toilet bowl game (its odds are the bowl's). */ bowl: boolean) => {
  const flip = g.b.team === me
  const [mine, theirs] = flip ? [g.b, g.a] : [g.a, g.b]
  // Game ids are per bracket: a bowl game reads the bowl's odds. There the side that goes on is the loser, so the bar
  // shows each side's odds to win the game.
  const odd = bowl ? p.bowl?.games[g.id] : p.odds?.games[g.id]
  const pOn = odd?.pA == null ? null : flip ? 1 - odd.pA : odd.pA
  const pMe = pOn != null && bowl && p.losers?.toilet ? 1 - pOn : pOn
  const kind: 'proj' | 'live' | 'final' = g.state === 'final' ? 'final' : g.state === 'live' ? 'live' : 'proj'
  const ptsMe = g.state === 'upcoming' ? (flip ? odd?.muB : odd?.muA) : flip ? g.pb : g.pa
  const ptsThem = g.state === 'upcoming' ? (flip ? odd?.muA : odd?.muB) : flip ? g.pa : g.pb
  const live = p.live[me]
  const opp = theirs.team != null ? p.live[theirs.team] : undefined
  // What you need: their expected finish against your points now, and what your starters still to play project.
  const need = g.state === 'live' && live && opp ? Math.max(0, opp.mu - live.now) : null
  const left = live ? Math.max(0, live.mu - live.now) : null
  const says = (need != null && live) || g.state === 'final'
  return { mine, theirs, pMe, kind, ptsMe, ptsThem, live, need, left, says }
}

/** One line for where you are when there is no game of yours to show. */
export const whereText = (p: Playoffs, mineId: number | null, name: (t: number | null) => string): string | null => {
  const m = p.mine
  if (m.kind === 'in') {
    const s = m.standing
    if (s.kind === 'won') return 'You won the title.'
    if (s.kind === 'out') return `Out in the ${p.winners!.rounds[s.round].name.toLowerCase()}${s.by != null ? `, to ${name(s.by)}` : ''}.`
    // A bye whose next game is not linked to a game this round (a drawn or reseeded bracket, or one Sleeper has not
    // filled in yet): the next round's week, and whom you likely meet there.
    if (s.kind === 'alive' && s.bye) {
      const next = p.winners!.rounds[p.round + 1]
      const g = next?.games.find((x) => onPath(x) && (x.a.team === mineId || x.b.team === mineId))
      const likely = g ? p.odds?.games[g.id]?.likely : null
      const opp = likely ? (likely.a === mineId ? likely.b : likely.b === mineId ? likely.a : null) : null
      return next ? `Next: ${next.name.toLowerCase()}, ${next.weeks.length > 1 ? 'weeks' : 'week'} ${next.weeks.join('–')}${opp != null ? `, likely against ${name(opp)}` : ''}.` : 'A bye this round.'
    }
  }
  if (m.kind === 'missed') {
    if (!p.losers) return 'You missed the playoffs.'
    const bowl = bowlName(p.losers).toLowerCase()
    return m.standing?.kind === 'alive' ? `A bye in the ${bowl} this week.` : `Your ${bowl} is over.`
  }
  return null
}

/** The game whose winner you meet next, while you rest on a bye. */
export const feederOf = (p: Playoffs, me: number): BGame | null => {
  const w = p.winners
  const next = w?.rounds[p.round + 1]?.games.find((g) => onPath(g) && (g.a.team === me || g.b.team === me))
  const from = next ? (next.a.team === me ? next.b.from : next.a.from) : null
  return from ? (w!.rounds.flatMap((r) => r.games).find((g) => g.id === from.game) ?? null) : null
}

/**
 * Your playoffs in one read, for the head of a screen: the round, your game (or where you are without one), your title
 * or last place odds, and who is favoured once you are out of the race.
 */
export const playoffHome = (p: Playoffs, me: number | null, name: (t: number | null) => string) => {
  const w = p.winners
  const round = w?.rounds[p.round]
  const m = p.mine
  const st = me != null ? p.status(me) : null
  const standing = m.kind === 'in' || m.kind === 'missed' ? m.standing : null
  const game = standing && (standing.kind === 'alive' || standing.kind === 'out') ? standing.game : null
  const inBowl = m.kind === 'missed' && !!game
  const bye = st?.kind === 'bye'
  const alive = st?.kind === 'alive' || bye
  const feeder = bye && me != null ? feederOf(p, me) : null
  // Your game's matchup sheet, while its week is the one on; the next week's key players while you rest.
  const opp = game && me != null ? (game.a.team === me ? game.b.team : game.a.team) : null
  const week = game?.weeks.find((x) => x >= p.clock.week) ?? game?.weeks[game.weeks.length - 1] ?? (bye ? (w?.rounds[p.round + 1]?.weeks[0] ?? null) : null)
  const onNow = game && me != null && opp != null && game.weeks.includes(p.clock.week)
  if (!w) return null
  const where = whereText(p, me, name)
  const title = me != null && alive ? p.title(me) : null
  const last = inBowl && me != null && p.losers?.toilet ? (p.bowl?.title[me] ?? null) : null
  const heading = inBowl || (m.kind === 'missed' && p.losers)
    ? bowlName(p.losers)
    : game && game.place != null && game.place !== 1
      ? placeName(w, game.place)
      : bye
        ? 'Bye week'
        : (round?.name ?? 'Playoffs')
  const sub = inBowl ? (p.losers?.rounds[game!.round]?.name ?? '') : bye ? `${round?.name ?? ''}` : 'Playoffs'
  const live = game?.state === 'live'
  const final = round?.index === w.rounds.length - 1 && !inBowl && (!game || game.place == null || game.place === 1)
  // Who is favoured once you are out of the title race (and not in a game of note): the top three by title odds.
  const favs = !alive && !inBowl ? Object.keys(w.seeds).map(Number).filter((t) => (p.title(t) ?? 0) > 0).sort((a, b) => (p.title(b) ?? 0) - (p.title(a) ?? 0)).slice(0, 3) : []
  // The bowl's race beside your game: for last place in a toilet bowl, for the win in a consolation.
  const lastList =
    inBowl && p.losers && p.bowl
      ? Object.keys(p.losers.seeds)
          .map(Number)
          .filter((t) => (p.bowl!.title[t] ?? 0) > 0)
          .sort((a, b) => (p.bowl!.title[b] ?? 0) - (p.bowl!.title[a] ?? 0))
          .slice(0, 4)
      : []
  return { round, game, inBowl, bye, alive, feeder, opp, week, onNow, where, title, last, heading, sub, live, final, favs, lastList }
}

/** What there is to say of the playoffs just now, and a stamp that changes when it does: the preview, the round (its recap while it is the news), or the champion. */
export const playoffNews = (p: Playoffs) => {
  const w = p.winners
  if (!w) return null
  const round = w.rounds[p.round]
  if (p.phase === 'preview') return { stamp: `pre:${p.weeksLeft}`, kind: 'preview' as const, round }
  if (p.phase === 'done') return { stamp: `done:${w.champion}`, kind: 'done' as const, round }
  if (p.phase !== 'playoffs') return null
  const r = lastDoneRound(w)
  const upNext = w.rounds[r + 1]
  // A round just in, the next not begun: its recap leads.
  const recap = r >= 0 && upNext && !upNext.games.some((g) => g.state === 'live' || g.state === 'final') ? r : null
  const g = p.mine.kind === 'in' || p.mine.kind === 'missed' ? (p.mine.standing && (p.mine.standing.kind === 'alive' || p.mine.standing.kind === 'out') ? p.mine.standing.game : null) : null
  return { stamp: `po:${p.round}:${recap ?? ''}:${g?.state ?? ''}`, kind: 'playoffs' as const, round, recap, game: g }
}
