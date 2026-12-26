// The audit league's week 13 with games on, made up: no recording of a live Sunday is anonymized. Thursday's games and one
// from the early window are over, the rest of the early window is in its second half, and the others are still to come. Every
// player's line is his projection times the share of his game played and a steady luck, scored by the league's own rules.

import { weekActuals } from '@/data/sleeper'
import type { LeagueData } from '@/data/loadLeague'
import type { SleeperMatchup, WeekStats } from '@/data/types'
import type { ScheduleGame } from '@/engine/context'
import type { LiveArg } from '../types'

const API = 'https://api.sleeper.app'
const read = async <T>(path: string) => (await fetch(`${API}${path}`)).json() as Promise<T>
/** A steady pseudo-random number in (0, 1) from a string. */
const steady = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return ((h >>> 0) + 0.5) / 4294967296
}

/** The replies as they would come at 3:40 PM Eastern on the week's Sunday. */
export const liveReplies = async (data: LeagueData): Promise<LiveArg> => {
  const { week, season } = data.state
  const [schedule, proj, matchups] = await Promise.all([
    read<ScheduleGame[]>(`/schedule/nfl/regular/${season}`),
    read<WeekStats>(`/v1/projections/nfl/regular/${season}/${week}`),
    read<SleeperMatchup[]>(`/v1/league/${data.league.league_id}/matchups/${week}`),
  ])
  const games = schedule.filter((g) => g.week === week)
  const sunday = games.map((g) => g.date!).sort().find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0)!
  const at = Date.parse(`${sunday}T20:40:00Z`)
  const today = games.filter((g) => g.date === sunday)
  /** Share of each game played, by team. */
  const share = new Map<string, number>()
  const events = games.map((g) => {
    const i = today.indexOf(g)
    // Sunday's first two in three at 1 PM Eastern, the rest at 4:05 and 8:20.
    const early = i >= 0 && i < (today.length * 2) / 3
    const kickoff = i < 0 ? `${g.date}T${g.date! < sunday ? '18:00' : '23:59'}:00Z` : `${sunday}T${early ? '18:00' : i === today.length - 1 ? '23:20' : '21:05'}:00Z`
    const played = g.date! < sunday || i === 0 ? 1 : early ? 0.6 + 0.35 * steady(`${g.home}:clock`) : 0
    share.set(g.home, played).set(g.away, played)
    const seconds = Math.floor(3600 * (1 - played))
    const period = 4 - Math.floor(seconds / 900)
    const left = seconds % 900
    const pts = (team: string) => String(Math.round(played * (10 + 24 * steady(`${team}:score`))))
    return {
      date: kickoff,
      competitions: [
        {
          competitors: [
            { homeAway: 'home', score: pts(g.home), team: { abbreviation: g.home } },
            { homeAway: 'away', score: pts(g.away), team: { abbreviation: g.away } },
          ],
          broadcasts: [{ names: [i < 0 ? 'NBC' : i % 2 ? 'FOX' : 'CBS'] }],
          status: {
            period: played === 1 ? 4 : played ? period : 0,
            displayClock: played === 1 || !played ? '0:00' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
            type: played === 1 ? { state: 'post', name: 'STATUS_FINAL', completed: true } : played ? { state: 'in', name: 'STATUS_IN_PROGRESS', completed: false } : { state: 'pre', name: 'STATUS_SCHEDULED', completed: false },
          },
        },
      ],
    }
  })
  const stats: WeekStats = {}
  for (const [id, line] of Object.entries(proj)) {
    const played = share.get(data.players[id]?.team ?? '') ?? 0
    if (!played || !line) continue
    const luck = 0.35 + 1.3 * steady(`${id}:luck`)
    // Whole yards and catches, as a box score has them.
    const got = Object.entries(line).flatMap(([k, v]) => (typeof v !== 'number' || /^(pts|adp|rank|pos|gp|gs)/.test(k) ? [] : [[k, Math.round(v * played * luck)] as const])).filter(([, v]) => v)
    if (got.length) stats[id] = { ...Object.fromEntries(got), gp: 1 }
  }
  const { pts: points } = weekActuals(stats, data.league.scoring_settings ?? {})
  return {
    league: data.league.league_id,
    week,
    at,
    board: { events },
    schedule: schedule.map((g) => {
      const played = g.week === week ? share.get(g.home)! : null
      return played == null ? g : { ...g, status: played === 1 ? 'complete' : played ? 'in_game' : 'pre_game' }
    }),
    stats,
    matchups: matchups.map((m) => {
      const pts = Object.fromEntries((m.players ?? []).map((id) => [id, points[id] ?? 0]))
      const starters = (m.starters ?? []).map((id) => pts[id] ?? 0)
      return { ...m, players_points: pts, starters_points: starters, points: Math.round(starters.reduce((a, x) => a + x, 0) * 100) / 100 }
    }),
  }
}
