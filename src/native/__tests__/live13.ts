// The audit league's week 13 with games on, made up: no recording of a live Sunday is anonymized. Thursday's games and one
// from the early window are over, the rest of the early window is in its second half, and the others are still to come. Every
// player's line is his projection times the share of his game played and a steady luck, scored by the league's own rules.

import { weekActuals } from '@/data/sleeper'
import type { LeagueData } from '@/data/loadLeague'
import type { SleeperMatchup, WeekStats } from '@/data/types'
import type { ScheduleGame } from '@/engine/context'
import type { LiveReplies } from '@/engine/liveSlate'
import type { Engine } from '..'
import type { LiveArg } from '../types'

export type Replies = LiveArg & LiveReplies
/** Hands a round to the engine as the app does, each reply as text. */
export const sendLive = (engine: Pick<Engine, 'live'>, { board, schedule, stats, matchups, ...arg }: Replies) => {
  const text = (x: unknown) => (x == null ? '' : JSON.stringify(x))
  return engine.live(JSON.stringify(arg satisfies LiveArg), text(board), text(schedule), text(stats), text(matchups))
}

const API = 'https://api.sleeper.app'
const read = async <T>(path: string) => (await fetch(`${API}${path}`)).json() as Promise<T>
/** A steady pseudo-random number in (0, 1) from a string. */
export const steady = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return ((h >>> 0) + 0.5) / 4294967296
}

/** The week as it can be played: what it is made from, and the replies as they would come with each game a share played. */
const madeUp = async (data: LeagueData) => {
  const { week, season } = data.state
  const [schedule, proj, matchups] = await Promise.all([
    read<ScheduleGame[]>(`/schedule/nfl/regular/${season}`),
    read<WeekStats>(`/v1/projections/nfl/regular/${season}/${week}`),
    read<SleeperMatchup[]>(`/v1/league/${data.league.league_id}/matchups/${week}`),
  ])
  const games = schedule.filter((g) => g.week === week)
  const sunday = games.map((g) => g.date!).sort().find((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0)!
  const today = games.filter((g) => g.date === sunday)
  // Sunday's first two in three at 1 PM Eastern, the rest at 4:05 and 8:20.
  const isEarly = (i: number) => i >= 0 && i < (today.length * 2) / 3
  const kickoffOf = (g: ScheduleGame) => {
    const i = today.indexOf(g)
    return i < 0 ? `${g.date}T${g.date! < sunday ? '18:00' : '23:59'}:00Z` : `${sunday}T${isEarly(i) ? '18:00' : i === today.length - 1 ? '23:20' : '21:05'}:00Z`
  }
  const repliesAt = (at: number, playedOf: (g: ScheduleGame) => number, fix: (stats: WeekStats) => void = () => {}): Replies => {
    /** Share of each game played, by team. */
    const share = new Map<string, number>()
    const events = games.map((g, n) => {
      const i = today.indexOf(g)
      const kickoff = kickoffOf(g)
      const played = playedOf(g)
      share.set(g.home, played).set(g.away, played)
      const seconds = Math.floor(3600 * (1 - played))
      const period = 4 - Math.floor(seconds / 900)
      const left = seconds % 900
      const pts = (team: string) => String(Math.round(played * (10 + 24 * steady(`${team}:score`))))
      return {
        // As ESPN's: digits, and nobody else's.
        id: `4019${week}${String(n).padStart(3, '0')}`,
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
      if (!got.length) continue
      const made: Record<string, number> = Object.fromEntries(got)
      // His share of a kick from each distance rounds to none, so all he made count as from the middle of them.
      if (made.fgm) {
        const yd = (made.fgm_yds ?? 0) / made.fgm
        for (const k of Object.keys(made)) if (/^fgm_\d/.test(k)) delete made[k]
        made[yd >= 50 ? 'fgm_50_59' : yd >= 40 ? 'fgm_40_49' : yd >= 30 ? 'fgm_30_39' : 'fgm_20_29'] = made.fgm
      }
      stats[id] = { ...made, gp: 1 }
    }
    fix(stats)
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
  return { sunday, week, today, isEarly, kickoffOf, matchups, repliesAt }
}

/** The replies as they would come at 3:40 PM Eastern on the week's Sunday. */
export const liveReplies = async (data: LeagueData): Promise<Replies> => {
  const { sunday, today, isEarly, repliesAt } = await madeUp(data)
  return repliesAt(Date.parse(`${sunday}T20:40:00Z`), (g) => {
    const i = today.indexOf(g)
    return g.date! < sunday || i === 0 ? 1 : isEarly(i) ? 0.6 + 0.35 * steady(`${g.home}:clock`) : 0
  })
}

export type GameDay = {
  /** When each round of replies began to be what the servers say. */
  frames: { at: number; board: string; schedule: string; stats: string; matchups: string }[]
  /** Points taken back: from whom, and the first frame without them. */
  corrections: { player: string; frame: number }[]
}
/**
 * The week's whole Sunday, a round of replies every quarter of an hour from before the first kickoff until the last game is
 * over. Two scores are taken back: a touchdown in the middle of a game, and yards from a game that is over. Sleeper's reply
 * is cut to the league's own players.
 */
export const gameDay = async (data: LeagueData): Promise<GameDay> => {
  const { sunday, week, today, isEarly, kickoffOf, matchups, repliesAt } = await madeUp(data)
  const start = Date.parse(`${sunday}T17:30:00Z`)
  const end = Date.parse(`${sunday}T23:20:00Z`) + 3.75 * 3600_000
  const count = Math.round((end - start) / 900_000) + 1
  const rostered = new Set(matchups.flatMap((m) => m.players ?? []))
  const early = new Set(today.filter((_, i) => isEarly(i)).flatMap((g) => [g.home, g.away]))
  // Two starters of the early games, on different teams.
  const [td, yards] = matchups.flatMap((m) => (m.starters ?? []).filter((id) => early.has(data.players[id]?.team ?? '') && data.players[id].pos === 'WR').slice(0, 1))
  // 2:45, and well after the early games are over.
  const corrections = [{ player: td, frame: 6 }, { player: yards, frame: 20 }]
  const frames = Array.from({ length: count }, (_, i) => {
    const at = start + i * 900_000
    // Three hours and a bit to a game.
    const played = (g: ScheduleGame) => (g.date! < sunday ? 1 : g.date! > sunday ? 0 : Math.min(1, Math.max(0, (at - Date.parse(kickoffOf(g))) / (3.2 * 3600_000))))
    const r = repliesAt(at, played, (stats) => {
      for (const id of Object.keys(stats)) if (!rostered.has(id)) delete stats[id]
      const add = (id: string, more: Record<string, number>) => {
        const line = (stats[id] ??= { gp: 1 }) as Record<string, number>
        for (const [k, v] of Object.entries(more)) line[k] = (line[k] ?? 0) + v
      }
      if (i >= 4 && i < corrections[0].frame) add(td, { rec_td: 1, rec: 1, rec_yd: 31 })
      if (i >= 8 && i < corrections[1].frame) add(yards, { rec: 1, rec_yd: 24 })
    })
    const text = (v: unknown) => JSON.stringify(v)
    return { at, board: text(r.board), schedule: text((r.schedule as ScheduleGame[]).filter((g) => g.week === week)), stats: text(r.stats), matchups: text(r.matchups) }
  })
  return { frames, corrections }
}
