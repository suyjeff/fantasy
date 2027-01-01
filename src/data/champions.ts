// The league's champions, season by season: Sleeper links each season to the one before (previous_league_id), and each
// season's bracket names its title game. Cached like every league read.

import { seedsFrom } from '@/engine/bracket'
import { divisionsOf } from '@/engine/forecast'
import { listAnd } from '@/shared/lib/format'
import { fantasyPlayoffRounds } from './loadLeague'
import { getBracket, getLeague, getLeagueUsers, getMatchups, getRosters, SleeperError } from './sleeper'
import type { SleeperLeague, SleeperRoster, SleeperUser } from './types'

export type Finalist = { name: string; owner: string; avatar: string | null; points: number | null; /** This season's team with the same manager. */ now: number | null; /** Its playoff seed that season, from the final standings. */ seed: number | null }
export type Title = { season: string; champion: Finalist; runnerUp: Finalist | null }

const MAX_SEASONS = 8

const finalist = (roster: SleeperRoster | undefined, users: SleeperUser[], points: number | null, nowOf: (owner: string | null) => number | null, seed: number | null): Finalist => {
  const u = users.find((x) => x.user_id === roster?.owner_id)
  return {
    name: u?.metadata?.team_name || u?.display_name || 'Unknown',
    owner: u?.display_name ?? '',
    avatar: u?.avatar ? `https://sleepercdn.com/avatars/thumbs/${u.avatar}` : null,
    points,
    now: nowOf(roster?.owner_id ?? null),
    seed,
  }
}

/** One finished season's title game, or null when it has none. */
const titleOf = async (league: SleeperLeague, nowOf: (owner: string | null) => number | null): Promise<Title | null> => {
  const [bracket, rosters, users] = await Promise.all([getBracket(league.league_id, 'winners', true), getRosters(league.league_id), getLeagueUsers(league.league_id)])
  const final = bracket?.find((g) => g.p === 1 && g.w != null)
  if (!final) return null
  const weeks = fantasyPlayoffRounds(league).at(-1) ?? []
  const ms = await Promise.all(weeks.map((w) => getMatchups(league.league_id, w, true).catch(() => null)))
  // Over every week of the final, or not at all: a week that couldn't be read is no nought.
  const pts = (t: number | null) => {
    const weekly = ms.map((wk) => wk?.find((m) => m.roster_id === t)?.points)
    return weekly.length && weekly.every((x) => x != null) ? weekly.reduce<number>((a, x) => a + x!, 0) : null
  }
  const r = (t: number | null) => rosters.find((x) => x.roster_id === t)
  // Seeds from that season's final standings, division winners first where the league has divisions.
  const order = rosters.every((x) => x.settings?.wins != null)
    ? seedsFrom(
        rosters.map((x) => ({ rosterId: x.roster_id, wins: x.settings!.wins ?? 0, ties: x.settings!.ties ?? 0, pf: (x.settings!.fpts ?? 0) + (x.settings!.fpts_decimal ?? 0) / 100 })),
        divisionsOf(rosters, league.settings?.divisions as number | undefined),
      )
    : []
  const seed = (t: number | null) => (t != null && order.includes(t) ? order.indexOf(t) + 1 : null)
  return {
    season: league.season,
    champion: finalist(r(final.w), users, pts(final.w), nowOf, seed(final.w)),
    runnerUp: final.l != null ? finalist(r(final.l), users, pts(final.l), nowOf, seed(final.l)) : null,
  }
}

/**
 * This season's title, once it is decided, and each season's before it, newest first: given as each one is read. `missed` is
 * told of each that couldn't be: "2025", or "seasons before 2025" where the way back to them is lost too.
 */
export async function* readTitles(from: SleeperLeague, nowOf: (owner: string | null) => number | null, missed: (what: string) => void = () => {}): AsyncGenerator<Title> {
  // ESPN has no bracket or earlier season to read here.
  if (from.league_id.startsWith('espn:')) return
  let league: SleeperLeague | null = from
  // What Sleeper has nothing for (a bracket not drawn yet, a league since deleted) didn't fail, and trying again won't bring it.
  const failed = (what: string) => (e: unknown) => {
    if (!(e instanceof SleeperError && e.status === 404)) missed(what)
    return null
  }
  for (let i = 0; league && i < MAX_SEASONS; i++) {
    const { season }: SleeperLeague = league
    const t = await titleOf(league, nowOf).catch(failed(season))
    if (t) yield t
    const prev: string | null | undefined = league.previous_league_id
    league = prev && prev !== '0' ? await getLeague(prev).catch(failed(`seasons before ${season}`)) : null
  }
}
/** "2025 didn’t load", "2025 and seasons before 2024 didn’t load"; null when all of it did. */
export const missedText = (missed: string[]) => (missed.length ? `${listAnd(missed).replace(/^s/, 'S')} didn’t load` : null)

/** How many of these each manager has won. */
export const titlesWon = (titles: Title[]) => {
  const won = new Map<string, number>()
  for (const t of titles) won.set(t.champion.owner, (won.get(t.champion.owner) ?? 0) + 1)
  return won
}

/** How each seed has done in the title game, best seed first. */
export const titlesBySeed = (titles: Title[]) => {
  const by = new Map<number, { won: number; lost: number }>()
  for (const t of titles)
    for (const [f, k] of [
      [t.champion, 'won'],
      [t.runnerUp, 'lost'],
    ] as const) {
      if (!f?.seed) continue
      const x = by.get(f.seed) ?? { won: 0, lost: 0 }
      x[k]++
      by.set(f.seed, x)
    }
  return [...by.entries()].sort((a, b) => a[0] - b[0])
}
