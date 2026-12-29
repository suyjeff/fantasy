// What a bracket's games say, whoever draws it: the order they stand in, what a placement game is for, where an
// undecided side comes from, and what this week's game is worth to a team.

import { ordinal, odds } from '@/shared/lib/format'
import type { BGame, Bracket, BracketOdds, Side } from './bracket'
import type { LiveNow, Playoffs } from './playoffsNow'

/** Main games in the order they meet: depth-first from the title game, so each round lines up with the next. */
export const boardOrder = (b: Bracket) => {
  const byId = new Map(b.rounds.flatMap((r) => r.games).map((g) => [g.id, g]))
  const seen: number[] = []
  const walk = (g: BGame | undefined) => {
    if (!g || seen.includes(g.id)) return
    for (const s of [g.a, g.b]) if (s.from?.take === 'w') walk(byId.get(s.from.game))
    seen.push(g.id)
  }
  const last = b.rounds[b.rounds.length - 1]
  walk(last?.games.find((g) => g.place === 1) ?? last?.games.find((g) => g.place == null))
  // Anything the walk missed (an odd layout) keeps the league's order after it.
  const rank = (g: BGame) => {
    const i = seen.indexOf(g.id)
    return i < 0 ? 1000 + g.id : i
  }
  const main = (r: number) => b.rounds[r].games.filter((g) => g.place == null || g.place === 1).sort((x, y) => rank(x) - rank(y))
  return { main, extra: b.rounds.flatMap((r) => r.games.filter((g) => g.place != null && g.place !== 1)) }
}

/** A column of the mapped bracket's first round: its games, and where a later game has a side that skipped it, that
 *  side's bye, in the order the next round meets them, so each feeds the game beside it. */
export type Col0 = { kind: 'game'; g: BGame } | { kind: 'bye'; s: Side; into: string }
export const firstColumn = (b: Bracket, main: (r: number) => BGame[]): Col0[] => {
  const first = main(0)
  if (b.rounds.length < 2) return first.map((g) => ({ kind: 'game', g }))
  const used = new Set<number>()
  const out: Col0[] = []
  for (const g of main(1))
    for (const which of ['a', 'b'] as const) {
      const s = g[which]
      if (s.from?.take === 'w') {
        const src = first.find((x) => x.id === s.from!.game)
        if (src && !used.has(src.id)) {
          used.add(src.id)
          out.push({ kind: 'game', g: src })
        }
      } else if (!s.from && (s.team != null || s.seed != null)) out.push({ kind: 'bye', s, into: `${g.id}${which}` })
    }
  for (const g of first) if (!used.has(g.id)) out.push({ kind: 'game', g })
  return out
}

/**
 * What a placement game is for, the better of its two places: third and fifth in the title bracket; in a consolation
 * bowl, counted on from the last playoff seed; in a toilet bowl, counted up from last.
 */
export const placeName = (b: Bracket, place: number) => {
  const seeds = Object.values(b.seeds)
  if (b.kind === 'winners') return `${ordinal(place)} place`
  if (!b.toilet) return `${ordinal(Math.min(...seeds) - 1 + place)} place`
  return place === 1 ? 'Last place' : `${ordinal(Math.max(...seeds) - place)} place`
}

/** Where an undecided side comes from: "#4–#5 winner". */
export const sourceText = (b: Bracket, s: Side) => {
  if (!s.from) return 'To be decided'
  const g = b.rounds.flatMap((r) => r.games).find((x) => x.id === s.from!.game)
  const seeds = g ? [g.a.seed, g.b.seed].filter((x) => x != null) : []
  const who = seeds.length === 2 ? `#${seeds[0]}–#${seeds[1]}` : 'game ' + s.from.game
  return `${who} ${s.from.take === 'w' ? (b.toilet ? 'loser' : 'winner') : b.toilet ? 'winner' : 'loser'}`
}

/** One side of a game as it stands: its chance, its points (or projection), and who it most likely is while undecided. */
export const sideRead = (g: BGame, which: 'a' | 'b', o: BracketOdds | null, live: Record<number, LiveNow>) => {
  const s = g[which]
  const odd = o?.games[g.id]
  const p = odd?.pA == null ? null : which === 'a' ? odd.pA : 1 - odd.pA
  const pts = which === 'a' ? (g.state === 'final' || g.state === 'live' ? g.pa : odd?.muA) : g.state === 'final' || g.state === 'live' ? g.pb : odd?.muB
  const at = s.team != null ? live[s.team] : undefined
  const kind: 'proj' | 'live' | 'final' | 'banked' = g.state === 'final' ? 'final' : g.state === 'live' ? (at && at.left === 0 && !at.sd ? 'banked' : 'live') : 'proj'
  const likely = s.team == null && odd?.likely ? (which === 'a' ? odd.likely.a : odd.likely.b) : null
  return { p, pts, kind, likely }
}

export type GameStakes = { kind: 'title' | 'bye' | 'place' | 'last'; label: string; value: string; sub: string; /** The title odds riding on the game, for sorting. */ gap: number }

/**
 * What a team's game this week is for, once the bracket is set: alive, the title odds a win carries (a loss ends it);
 * on a bye, its title odds; out, the place its placement game decides; in a toilet bowl, its odds of finishing last.
 * Null with no game and nothing to say.
 */
export const gameStakes = (p: Playoffs, t: number, name: (t: number) => string): GameStakes | null => {
  const s = p.status(t)
  if (!s || s.kind === 'champion' || p.winners?.champion != null) return null
  if (s.kind === 'bye') return { kind: 'bye', label: 'Title odds', value: odds(s.title), sub: 'bye this week', gap: 0 }
  if (s.kind === 'alive' && s.win != null && s.win > 0) {
    const ifWin = Math.min(1, s.title / s.win)
    return { kind: 'title', label: 'Title with a win', value: odds(ifWin), sub: `${odds(s.title)} now · a loss ends it`, gap: ifWin }
  }
  const g = s.game
  if (!g || g.state === 'final') return null
  if (s.kind === 'out' && g.place != null && p.winners) return { kind: 'place', label: 'Playing for', value: placeName(p.winners, g.place), sub: s.opp != null ? `vs ${name(s.opp)}` : '', gap: 0 }
  if (s.kind === 'bowl' && p.losers?.toilet) {
    const last = p.bowl?.title[t] ?? 0
    return { kind: 'last', label: 'Last place odds', value: odds(last), sub: 'a win keeps you out of it', gap: 0 }
  }
  return null
}
