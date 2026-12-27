// Why a team is good or bad, in the few facts that explain most of it.
//
// Each fact is measured in points per week where it can be (so they rank
// against each other), and only the ones big enough to matter are kept:
//
//   Position groups  The lineup ahead, slot by slot, against the league's
//                    average lineup. A room two points a week better than
//                    average at each of two slots is a four-point strength.
//   Lineup calls     Points scored per point of the best projected lineup,
//                    against the league's rate, applied to this lineup.
//   Injuries         Points a week the expected absences cost the lineup ahead.
//   Luck             Wins against what the team's scores would earn if it
//                    played every team every week (all-play).
//   Schedule         How tough the remaining opponents are, by power score.

import type { Analysis } from './analysis'
import type { Models } from './models'
import { makeHorizonEval } from './trades'
import type { LeagueData } from '@/data/loadLeague'
import { fmtSigned, recordText } from '@/shared/lib/format'
import { lastName } from '@/shared/lib/names'

export type ScoutFact = {
  key: string
  /** Short heading: "RB room", "Luck". */
  label: string
  /** Signed size, in `unit`. */
  value: number
  unit: '/wk' | 'wins' | 'rank'
  /** One line of evidence: who, or against what. */
  detail: string
  /** Points-per-week equivalent, for ranking facts of different units together. */
  weight: number
  /** The players the fact is about, to mark where a roster is shown. Luck, schedule and lineup calls have none. */
  players?: string[]
}

export type Scouting = { strengths: ScoutFact[]; weaknesses: ScoutFact[]; summary: string | null }

/** How much each kind of fact must move the needle before it is worth a line. */
const MIN = { slot: 0.75, efficiency: 1, injury: 1.5, luck: 0.6 }
/** A win is worth roughly this many points a week over a season, for ranking luck beside points. */
const PTS_PER_WIN = 4

/**
 * Points a week a lineup gains or loses from what the adjusted horizon prices
 * in beyond Sleeper's own projection: expected absences, plus the work that
 * passes to a player when a teammate is out. Your own reads apply to both
 * sides, so they cancel.
 */
const dragCache = new WeakMap<Analysis, Map<string, number>>()
export const availabilityDrag = (data: LeagueData, analysis: Analysis, ids: string[]) => {
  if (!data.horizon.length || !data.rawHorizon.length) return 0
  // Solved once per analysis and roster: My team's headline and its scouting report read the same number.
  let byRoster = dragCache.get(analysis)
  if (!byRoster) dragCache.set(analysis, (byRoster = new Map()))
  const key = [...ids].sort().join(',')
  const hit = byRoster.get(key)
  if (hit !== undefined) return hit
  const raw = makeHorizonEval(analysis.slots, data.players, data.rawHorizon, analysis.horizonReplacement).total(ids)
  const adjusted = makeHorizonEval(analysis.slots, data.players, data.horizon, analysis.horizonReplacement).total(ids)
  byRoster.set(key, adjusted - raw)
  return adjusted - raw
}

const GROUP: Record<string, string> = { SUPER_FLEX: 'Superflex', FLEX: 'Flex', REC_FLEX: 'Flex', WRRB_FLEX: 'Flex' }
const GROUP_LABEL: Record<string, string> = { QB: 'Quarterbacks', RB: 'Running backs', WR: 'Wide receivers', TE: 'Tight ends', K: 'Kicker', DEF: 'Defense' }

export const scoutTeam = (data: LeagueData, analysis: Analysis, models: Models, rosterId: number): Scouting => {
  const facts: ScoutFact[] = []
  const players = data.players
  const name = (id: string | null) => (id ? (players[id] ? lastName(players[id].name) : id) : 'waiver fill')

  // Position groups, from the lineup ahead.
  const need = analysis.needs[rosterId]
  if (need) {
    const groups = new Map<string, { gap: number; starters: string[]; ids: string[] }>()
    for (const s of need.slots) {
      const g = GROUP[s.slot] ?? s.slot
      const cur = groups.get(g) ?? { gap: 0, starters: [], ids: [] }
      cur.gap += s.gap
      cur.starters.push(name(s.starter))
      if (s.starter) cur.ids.push(s.starter)
      groups.set(g, cur)
    }
    for (const [g, v] of groups) {
      if (Math.abs(v.gap) < MIN.slot) continue
      facts.push({
        key: `pos:${g}`,
        label: GROUP_LABEL[g] ?? g,
        value: v.gap,
        unit: '/wk',
        detail: v.starters.join(', '),
        weight: Math.abs(v.gap),
        players: v.ids,
      })
    }
  }

  // Lineup calls, against the league's own rate.
  const rating = models.forecast?.byId[rosterId]
  if (rating && models.forecast) {
    const edge = rating.lineupGap - models.forecast.leagueGap
    if (Math.abs(edge) >= MIN.efficiency) {
      facts.push({
        key: 'efficiency',
        label: 'Lineup decisions',
        value: edge,
        unit: '/wk',
        detail: `Loses ${Math.abs(rating.lineupGap).toFixed(1)} projected points a week to its lineup choices. League average ${Math.abs(models.forecast.leagueGap).toFixed(1)}.`,
        weight: Math.abs(edge),
      })
    }
  }

  // Availability ahead: expected absences, net of work passed on from injured teammates.
  const team = analysis.teamById[rosterId]
  if (team) {
    const drag = availabilityDrag(data, analysis, team.players)
    if (Math.abs(drag) >= MIN.injury) {
      const key = drag < 0 ? 'lost' : 'gained'
      const who = team.players
        .filter((id) => (data.context[id]?.[key] ?? 0) >= 0.5)
        .sort((a, b) => (data.context[b]?.[key] ?? 0) - (data.context[a]?.[key] ?? 0))
        .slice(0, 3)
      // The positions are measured after this, so it overlaps them rather than adding to them.
      facts.push({
        key: 'availability',
        label: drag < 0 ? 'Injuries' : 'Covering injuries',
        value: drag,
        unit: '/wk',
        detail: `${who.length ? who.map(name).join(', ') : drag < 0 ? 'likely absences' : 'teammates out'}`,
        weight: Math.abs(drag),
        players: who,
      })
    }
  }

  // Luck: wins against what the scores earned.
  const season = analysis.seasonById[rosterId]
  if (season && season.games >= 2 && Math.abs(season.luck) >= MIN.luck) {
    facts.push({
      key: 'luck',
      label: 'Luck',
      value: season.luck,
      unit: 'wins',
      detail: `${recordText(season)} on scores worth ${season.expectedWins.toFixed(1)} wins`,
      weight: Math.abs(season.luck) * PTS_PER_WIN,
    })
  }

  // Schedule ahead, by remaining opponents' power.
  const sos = analysis.powerById[rosterId]?.sos
  if (sos != null) {
    const ranked = analysis.teams
      .map((t) => ({ id: t.rosterId, sos: analysis.powerById[t.rosterId]?.sos }))
      .filter((t): t is { id: number; sos: number } => t.sos != null)
      .sort((a, b) => b.sos - a.sos)
    const rank = ranked.findIndex((t) => t.id === rosterId) + 1
    const n = ranked.length
    if (n >= 6 && (rank <= 2 || rank > n - 2)) {
      const hard = rank <= 2
      facts.push({
        key: 'schedule',
        label: 'Schedule ahead',
        value: hard ? -rank : n + 1 - rank,
        unit: 'rank',
        detail: `${hard ? `${rank === 1 ? 'hardest' : '2nd hardest'}` : `${rank === n ? 'easiest' : '2nd easiest'}`} of ${n}`,
        weight: 1,
      })
    }
  }

  const strengths = facts.filter((f) => f.value > 0).sort((a, b) => b.weight - a.weight)
  const weaknesses = facts.filter((f) => f.value < 0).sort((a, b) => b.weight - a.weight)
  // Mid-sentence: position rooms keep their abbreviation (RB), everything else reads as plain words.
  const phrase = (f: ScoutFact) => (f.key.startsWith('pos:') && /^[A-Z]{1,3}$/.test(f.key.slice(4)) ? f.key.slice(4) : f.label.toLowerCase())
  const lead = (f: ScoutFact | undefined) => {
    if (!f) return null
    if (f.key === 'luck') return `${f.value > 0 ? 'good' : 'bad'} luck (${fmtSigned(f.value)} wins)`
    if (f.key === 'schedule') return f.value > 0 ? 'an easy schedule ahead' : 'a hard schedule ahead'
    return `${phrase(f)} (${fmtSigned(f.value)}/wk)`
  }
  const s = lead(strengths[0])
  const w = lead(weaknesses[0])
  const summary = s && w ? `Built on ${s}; held back by ${w}.` : s ? `Built on ${s}, with no real hole.` : w ? `Held back by ${w}.` : null
  return { strengths, weaknesses, summary }
}

/** The facts the summary line is built on: the biggest help and the biggest hurt. */
const leads = (s: Scouting) => [s.strengths[0], s.weaknesses[0]].filter(Boolean)

/**
 * The players the summary line is about, to mark where a roster is shown: the starters of a room it names, or the
 * players behind its injury cost. Luck, schedule and lineup calls are about the team, not a player. The facts carry
 * their players.
 */
export const scoutPlayers = (s: Scouting) => new Set(leads(s).flatMap((f) => f.players ?? []))
