// The Trades screen's lists: the suggestions sorted into cards with their tags, players worth asking for, what each team
// needs, and the injuries and role changes behind a buy or a sell.

import type { LeagueData } from '@/data/loadLeague'
import type { PlayerMap } from '@/data/types'
import type { Analysis } from './analysis'
import { tradeBase } from './tradeBase'
import { findTargets, type TradeIdea, type TradeShape } from './trades'
import type { Searched } from './search'

export type TradeSort = 'mine' | 'likely' | 'balanced'
export type TradeMakeup = 'any' | TradeShape

/** The tag a sort says by putting its deal first. The tag's measure is not the sort's, so it is left off only the card
 *  shown first, and only when that card carries it; anywhere else it still says something the order does not. */
export const SORT_TAG: Record<TradeSort, string> = { mine: 'Best for you', likely: 'Easiest sell', balanced: 'Most even' }

/** The suggestions in a sort's order. `chance`: how likely the other manager is to say yes, 0–100. */
export const sortTrades = (ideas: TradeIdea[], sort: TradeSort, chance: (i: TradeIdea) => number) => {
  const key: Record<TradeSort, (i: TradeIdea) => number> = {
    mine: (i) => i.myGain + 0.01 * i.theirGain,
    // How likely they are to say yes, among deals that still help you.
    likely: (i) => chance(i) + 4 * Math.min(1, i.myGain),
    balanced: (i) => i.mutual + 0.05 * (i.myGain + i.theirGain),
  }
  return [...ideas].sort((a, b) => key[sort](b) - key[sort](a))
}

/** One card per player-set from one team; other ways to pay for it become versions. */
export const tradeVersions = (sorted: TradeIdea[]) => {
  const groups = new Map<string, TradeIdea[]>()
  for (const i of sorted) {
    const k = `${i.partnerId}|${[...i.get].sort().join(',')}`
    const g = groups.get(k)
    if (g) g.push(i)
    else groups.set(k, [i])
  }
  return [...groups.values()]
}

/** How many suggestions there are of each make-up. */
export const tradeShapes = (ideas: TradeIdea[]) => {
  const c: Record<string, number> = { any: ideas.length }
  for (const i of ideas) c[i.shape] = (c[i.shape] ?? 0) + 1
  return c
}

/**
 * The tag a few suggestions carry, one each: the most points for you and the most even deal of the whole search, and
 * the likeliest yes of those `shown` (on screen, as they first read).
 */
export const tradeTags = (ideas: TradeIdea[], shown: TradeIdea[], chance: (i: TradeIdea) => number) => {
  const out = new Map<TradeIdea, string>()
  const tag = (xs: TradeIdea[], by: (a: TradeIdea, b: TradeIdea) => number, text: string) => {
    const top = [...xs].sort(by)[0]
    if (top && !out.has(top)) out.set(top, text)
  }
  tag(ideas, (a, b) => b.myGain - a.myGain, 'Best for you')
  // Between two as likely, the better for you, so the tag stays put when the sort changes.
  tag(shown, (a, b) => chance(b) - chance(a) || b.myGain - a.myGain, 'Easiest sell')
  tag(ideas, (a, b) => b.mutual - a.mutual, 'Most even')
  return out
}

/** Cards on screen, each with its key and the tag it carries. */
export const tradePage = (cards: TradeIdea[][], tags: Map<TradeIdea, string>, sort: TradeSort) =>
  cards.map((versions, i) => ({
    key: `${versions[0].partnerId}:${versions[0].get.join('+')}`,
    versions,
    tag: versions.map((x) => tags.get(x)).find((t) => t && !(i === 0 && t === SORT_TAG[sort])),
  }))

/** Players who would raise your lineup, best first: other teams' and the free agents who project most. */
export const tradeTargets = (data: LeagueData, analysis: Analysis) => {
  const base = tradeBase(data, analysis)
  if (!base) return []
  const perWeek = analysis.horizon.perWeek
  const freeAgents = Object.keys(perWeek)
    .filter((id) => data.players[id] && analysis.rosteredBy[id] === undefined)
    .sort((a, b) => perWeek[b] - perWeek[a])
    .slice(0, 120)
  const others = analysis.teams.filter((t) => t.rosterId !== analysis.myRosterId)
  return findTargets({ ...base, others, rosteredBy: analysis.rosteredBy, freeAgents, limit: 80 })
}

const POS_ORDER = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'DL', 'LB', 'DB']
/** The positions this league starts, in the usual order. */
export const needPositions = (analysis: Pick<Analysis, 'horizonStarter'>) => POS_ORDER.filter((p) => (analysis.horizonStarter[p] ?? 0) > 0)

/** The league's deepest need at a position, points a week: what the others are drawn against. */
export const topNeed = (needs: Analysis['needs']) => Math.max(0.5, ...Object.values(needs).flatMap((n) => Object.values(n.byPos)))

/** Per team, yours first: its holes, its strongest slot, and whether your bench holds what it lacks. */
export const leagueNeeds = (analysis: Analysis, players: PlayerMap, ideas: TradeIdea[]) => {
  const { needs, myRosterId } = analysis
  const maxNeed = topNeed(needs)
  const perWeek = analysis.horizon.perWeek
  const myStarters = new Set(myRosterId != null ? (needs[myRosterId]?.slots.map((x) => x.starter).filter(Boolean) as string[]) : [])
  const myBench: Record<string, { id: string; pts: number }> = {}
  for (const id of analysis.teamById[myRosterId ?? -1]?.players ?? []) {
    const pos = players[id]?.pos
    if (!pos || myStarters.has(id) || pos === 'K' || pos === 'DEF') continue
    const pts = perWeek[id] ?? 0
    if (pts >= (analysis.horizonStarter[pos] ?? Infinity) * 0.85 && pts > (myBench[pos]?.pts ?? 0)) myBench[pos] = { id, pts }
  }
  const ideasBy: Record<number, number> = {}
  for (const i of ideas) ideasBy[i.partnerId] = (ideasBy[i.partnerId] ?? 0) + 1
  return analysis.teams
    .map((team) => {
      const n = needs[team.rosterId]
      const holes = Object.entries(n?.byPos ?? {})
        .filter(([, v]) => v >= 0.5)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([pos, pts]) => ({ pos, pts, big: pts >= maxNeed * 0.66 }))
      const strong = [...(n?.slots ?? [])].sort((a, b) => b.gap - a.gap)[0]
      const mine = team.rosterId === myRosterId
      const supplyPos = mine ? undefined : holes.find((h) => myBench[h.pos])?.pos
      return {
        team,
        mine,
        lineup: n?.lineup ?? 0,
        holes,
        strong: strong && strong.gap >= 0.5 ? strong : null,
        supply: supplyPos ? { pos: supplyPos, ...myBench[supplyPos] } : null,
        ideas: ideasBy[team.rosterId] ?? 0,
        need: holes[0]?.pts ?? 0,
      }
    })
    .sort((a, b) => Number(b.mine) - Number(a.mine) || Number(!!b.supply) - Number(!!a.supply) || b.need - a.need)
}

/** Players whose news moves their value (coming back, out, or a role that changed), yours first, then the league's, then free agents. */
export const situationsOf = ({ context: ctx, players }: Pick<LeagueData, 'context' | 'players'>, analysis: Pick<Analysis, 'rosteredBy' | 'myRosterId'>) => {
  const rows = Object.keys(ctx)
    .filter((id) => players[id])
    .filter((id) => {
      const kinds = ctx[id].notes.map((n) => n.kind)
      const rostered = analysis.rosteredBy[id] !== undefined
      const bump = ctx[id].notes.find((n) => n.kind === 'bump')
      if (kinds.includes('returns') || kinds.includes('status') || kinds.includes('temporary')) return rostered || ctx[id].raw >= 4
      return !!bump && bump.kind === 'bump' && bump.pts >= (rostered ? 1 : 1.5)
    })
    .map((id) => ({ id, owner: analysis.rosteredBy[id] ?? null }))
  const rank = (r: { owner: number | null }) => (r.owner === analysis.myRosterId ? 0 : r.owner != null ? 1 : 2)
  return rows.sort((a, b) => rank(a) - rank(b) || ctx[b.id].raw - ctx[a.id].raw).slice(0, 40)
}

/** The last search to land: for which prices (`market`) and config (`key`), its answer, or that it failed. */
export type LateSearch = { market: object; key: string; searched: Searched | null; failed: boolean }

/**
 * What to show of the trade search for `key`: its own answer (`known`, already run, or the one that just landed), else
 * the last one on the same prices while the new one runs. New prices show nothing until their own answer, as deals
 * priced on the old ones would read as current.
 */
export const searchShown = (known: Searched | undefined, late: LateSearch | null, market: object, key: string) => {
  const mine = late && late.market === market && late.key === key ? late : null
  // The answer before this one: only from this analysis (the market table is rebuilt whenever prices can move).
  const before = late && late.market === market && late.searched ? late.searched : null
  const shown: Searched | null = known ?? mine?.searched ?? before
  const failed = !known && !!mine?.failed
  return {
    ideas: (shown?.ideas ?? null) as TradeIdea[] | null,
    failed,
    /** A newer answer is on its way; `ideas` is the one before it (or null before the first). */
    pending: !known && !mine,
  }
}
