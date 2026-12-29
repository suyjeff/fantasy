// A matchup looked at ahead of time: what round it is, where each side is thin this week, and when each side's starters
// play.

import type { LeagueData } from '@/data/loadLeague'
import { fmt, ordinal } from '@/shared/lib/format'
import type { Analysis } from './analysis'
import type { MatchupRead } from './matchupRead'
import { myPlayoffs, roundNameOf } from './playoffMode'
import { projectionsFor } from './slate'

/** "Semifinals" for a playoff game between these two this week; null outside the playoffs or for any other game. */
export const playoffRoundOf = (data: LeagueData, a: number, b: number, week: number): string | null => {
  const pm = myPlayoffs(data, a)
  if (!pm.on || pm.week !== week || pm.alive !== true || pm.opponent !== b) return null
  return roundNameOf(data, week)
}

type Weak = { slot: string; id: string; text: string }

/**
 * Where a side is thin this week: slots that score nothing, starters who may not play, and starters near the bottom of
 * everyone starting at their position this week, league-wide: past `low` of them. Weakest first, three at most.
 */
export const weakSpots = (m: MatchupRead, side: 'a' | 'b', data: LeagueData, peersAt: (pos: string) => Record<string, number>, low = 0.66): Weak[] => {
  const out: (Weak & { k: number })[] = []
  for (const r of m.rows) {
    const id = side === 'a' ? r.a : r.b
    const sc = side === 'a' ? r.sa : r.sb
    if (!id || !sc) {
      out.push({ slot: r.slot, id: '', text: 'empty slot', k: 0 })
      continue
    }
    // Only games still to come: a starter already playing is no longer a weakness to plan around.
    if (sc.kind !== 'proj') continue
    const p = data.players[id]
    const status = data.context[id]?.notes.find((n) => n.kind === 'status')
    if (!(sc.proj > 0)) {
      out.push({ slot: r.slot, id, text: 'not expected to play', k: 0 })
      continue
    }
    if (status?.kind === 'status' && status.play < 0.85) {
      out.push({ slot: r.slot, id, text: status.status.toLowerCase(), k: 1 })
      continue
    }
    // Him among them, at his projection here, whether or not his team's best lineup would start him.
    const peers = Object.values({ ...peersAt(p?.pos ?? ''), [id]: sc.proj })
    const rank = peers.filter((x) => x > sc.proj).length + 1
    if (peers.length >= 6 && rank > peers.length * low)
      out.push({ slot: r.slot, id, text: `${fmt(sc.proj)} projected, ${ordinal(rank)} of ${peers.length} starting ${p?.pos}s`, k: 2 + (peers.length - rank) / peers.length })
  }
  return out.sort((x, y) => x.k - y.k).slice(0, 3)
}

/** When each side's starters play: by kickoff day, then the ones with no game. */
export const kickoffDays = (m: MatchupRead, data: LeagueData) => {
  const days = new Map<string, { date: string | null; a: string[]; b: string[] }>()
  for (const r of m.rows)
    for (const side of ['a', 'b'] as const) {
      const id = r[side]
      if (!id) continue
      const team = data.players[id]?.team
      const g = team ? m.gameOf(team) : undefined
      const key = g ? (g.date ?? 'TBD') : 'bye'
      const e = days.get(key) ?? { date: g ? (g.date ?? null) : null, a: [], b: [] }
      e[side].push(id)
      days.set(key, e)
    }
  return [...days.entries()].sort(([x], [y]) => (x === 'bye' ? 1 : y === 'bye' ? -1 : x.localeCompare(y)))
}

/** Every team's starters at a position this week, by projection: what a starter is measured against. */
export const peersAt = (data: LeagueData, analysis: Analysis, week: number) => (pos: string) => {
  const pts = projectionsFor(data, week)
  const out: Record<string, number> = {}
  for (const t of analysis.teams)
    for (const x of analysis.needs[t.rosterId]?.slots ?? []) if (x.starter && data.players[x.starter]?.pos === pos && (pts[x.starter] ?? 0) > 0) out[x.starter] = pts[x.starter]
  return out
}

/** Your opponent's thin spots in your own game; in anyone else's, both sides'. */
export const thinSides = (m: MatchupRead, me: number | null): ('a' | 'b')[] => (me === m.a.rosterId ? ['b'] : me === m.b.rosterId ? ['a'] : ['a', 'b'])
