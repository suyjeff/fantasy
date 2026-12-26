// Your team's page: this week's lineup against the best one, slot by slot, how strong each slot is, and the news on your
// players.

import type { LeagueData } from '@/data/loadLeague'
import type { NewsItem } from '@/data/news'
import type { PlayerMap } from '@/data/types'
import { mean } from '@/shared/lib/num'
import type { Analysis } from './analysis'
import { optimalLineup, slotName, type LineupPlayer } from './lineup'
import { availabilityDrag } from './scout'
import { pairSwaps } from './swaps'

/** This week's lineup as set, the best one by projection, and the changes between them. Null with no team or no projections. */
export const checkLineup = (data: LeagueData, analysis: Analysis) => {
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const { players } = data
  const { slots } = analysis
  if (!me || !data.projections) return null
  const proj = data.projections
  const toLP = (ids: string[]): LineupPlayer[] => ids.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: proj[id] ?? 0 }))
  const starters = (me.roster.starters ?? []).filter((s) => s && s !== '0')
  const current = starters.reduce((a, id) => a + (proj[id] ?? 0), 0)
  const best = optimalLineup(slots, toLP(me.players))
  // One list of changes feeds the Lineup badge, the Overview stat and the table, so they cannot disagree.
  const plan = pairSwaps(slots, me.roster.starters ?? [], best.assignments)
  return { current, best: best.total, plan, changes: plan.count }
}

/** When the player file was pulled: the latest flag in it. */
export const newsPulledAt = (players: PlayerMap) => Object.values(players).reduce((a, p) => Math.max(a, p.newsAt ?? 0), 0)

/** Your players with news from the last day, newest first, and the stories: Sleeper's flags (as of `newsAsOf`) and ESPN's headlines. */
export const freshNews = (players: PlayerMap, mine: string[], newsAsOf: number, espn: Record<string, NewsItem[]>, now: number) => {
  const stories: Record<string, NewsItem> = {}
  const flagCut = newsAsOf - 24 * 3600_000
  const storyCut = now - 24 * 3600_000
  // When each player's news landed: his latest story if it is from the last day, else Sleeper's flag if that is.
  const landed: Record<string, number> = {}
  for (const id of mine) {
    if (!players[id]) continue
    const story = espn[id]?.[0]
    if (story && story.at > storyCut) stories[id] = story
    const flag = newsAsOf && (players[id].newsAt ?? 0) > flagCut ? players[id].newsAt! : 0
    const at = Math.max(stories[id]?.at ?? 0, flag)
    if (at) landed[id] = at
  }
  return { fresh: Object.keys(landed).sort((a, b) => landed[b] - landed[a]), stories }
}

/** Your best lineup against the league's, what missed games cost you, and your thinnest position. */
export const teamKpis = (data: LeagueData, analysis: Analysis) => {
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const { needs } = analysis
  if (!me || !data.horizon.length) return null
  const lineups = analysis.teams.map((t) => needs[t.rosterId]?.lineup ?? 0).sort((a, b) => b - a)
  const mine = needs[me.rosterId]?.lineup ?? 0
  const avg = mean(lineups)
  const hole = needs[me.rosterId]?.worstPos
  return { mine, rank: lineups.indexOf(mine) + 1, avg, drag: -availabilityDrag(data, analysis, me.players), hole, holePts: hole ? needs[me.rosterId].byPos[hole] : 0 }
}

export type SlotStrength = { mine: number; league: number; rank: number }

/** How strong each of your slots is against the league: over the weeks ahead, or by results to date. */
export const slotStrengths = (data: LeagueData, analysis: Analysis, basis: 'ahead' | 'todate'): SlotStrength[] => {
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const { players } = data
  const { needs, slots } = analysis
  if (!me) return []
  if (basis === 'ahead') {
    return (needs[me.rosterId]?.slots ?? []).map((s) => {
      const all = analysis.teams.map((t) => needs[t.rosterId]?.slots[s.index]?.pts ?? 0).sort((a, b) => b - a)
      return { mine: s.pts, league: s.leagueAvg, rank: all.findIndex((v) => v <= s.pts) + 1 }
    })
  }
  const weeks = data.valueWeeks
  if (!weeks.length) return []
  const perTeam = analysis.teams.map((t) => {
    const sums = slots.map(() => 0)
    for (const w of weeks) {
      const pts = data.weekPoints[w] ?? {}
      optimalLineup(slots, t.players.filter((id) => players[id]).map((id) => ({ id, fpos: players[id].fpos, pts: pts[id] ?? 0 }))).assignments.forEach((p, i) => (sums[i] += p?.pts ?? 0))
    }
    return { rosterId: t.rosterId, avg: sums.map((x) => x / weeks.length) }
  })
  const mineRow = perTeam.find((t) => t.rosterId === me.rosterId)!
  return slots.map((_, i) => {
    const all = perTeam.map((t) => t.avg[i]).sort((a, b) => b - a)
    return { mine: mineRow.avg[i], league: mean(all), rank: all.findIndex((v) => v <= mineRow.avg[i]) + 1 }
  })
}

/** The lineup as set, slot by slot, each with the swap it needs and how strong the slot is. */
export const lineupRowsOf = (analysis: Analysis, check: ReturnType<typeof checkLineup>, strengths: SlotStrength[]) => {
  const me = analysis.myRosterId != null ? analysis.teamById[analysis.myRosterId] : null
  const { slots } = analysis
  if (!me) return []
  const set = me.roster.starters ?? []
  // Each slot whose starter the projected best lineup sits gets the incoming player who is eligible for that slot.
  // A change that needs players moved between slots has no single slot to sit in: it is noted on the slot the best
  // lineup seats him in, and the starter it sits is flagged, so every change still shows on a row.
  const plan = check?.plan
  const swapAt = new Map(plan?.swaps.map((w) => [w.slot, w.in]))
  const shiftAt = new Map(plan?.unplaced.map((u) => [u.slot, u.id]))
  const sitAt = new Set(plan?.stuck.map((x) => x.slot))
  return slots.map((slot, i) => {
    const id = set[i] && set[i] !== '0' ? set[i] : null
    const swap = swapAt.get(i) ?? null
    const shift = shiftAt.get(i) ?? null
    const sit = sitAt.has(i)
    return { i, slot: slotName(slot.name), eligible: slot.eligible, id, swap, shift, sit, flag: !!(swap || shift || sit), strength: strengths[i] }
  })
}

/**
 * A start the projections barely separate: the starter and the bench player who could take his slot, within a point.
 */
export const closestStart = (players: PlayerMap, roster: string[], rows: ReturnType<typeof lineupRowsOf>, proj: Record<string, number>) => {
  const set = new Set(rows.map((r) => r.id).filter(Boolean))
  const bench = roster.filter((id) => !set.has(id) && players[id] && (proj[id] ?? 0) > 0)
  let best: { start: string; bench: string; gap: number } | null = null
  for (const r of rows) {
    if (!r.id || r.swap || r.shift) continue
    for (const b of bench) {
      if (!players[b].fpos.some((f) => r.eligible.includes(f))) continue
      const gap = (proj[r.id] ?? 0) - (proj[b] ?? 0)
      if (gap >= 0 && gap < 1 && (!best || gap < best.gap)) best = { start: r.id, bench: b, gap }
    }
  }
  return best
}
