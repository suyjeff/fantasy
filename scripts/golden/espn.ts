// The audit league as a public ESPN league: the same twelve teams, players, lineups and scores in the shapes src/data/espn.ts
// reads. ESPN's shapes are as that file's tests have them, not captured from a live league.

import type { EspnRawLeague } from '../../src/data/espn'
import { RECORDINGS, type Recording } from './recordings'

type Json = any // eslint-disable-line @typescript-eslint/no-explicit-any

export const ESPN_LEAGUE = '1234567'

const SLOTS: Record<string, number> = { QB: 0, RB: 2, WR: 4, TE: 6, FLEX: 23, K: 17, DEF: 16, BN: 20, IR: 21 }
const POSITIONS: Record<string, number> = { QB: 1, RB: 2, WR: 3, TE: 4, K: 5 }
/** ESPN's number for each team, by Sleeper's name for it. */
const NFL = ['', 'ATL', 'BUF', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'TEN', 'IND', 'KC', 'LV', 'LAR', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'ARI', 'PIT', 'LAC', 'SF', 'SEA', 'TB', 'WAS', 'CAR', 'JAX', '', '', 'BAL', 'HOU']
/** ESPN's rule for each of Sleeper's that the league scores by. */
const RULES: Record<string, number> = {
  pass_yd: 3, pass_td: 4, pass_int: 20, pass_2pt: 19, rush_yd: 24, rush_td: 25, rush_2pt: 26, rec: 53, rec_yd: 42, rec_td: 43, rec_2pt: 44, fum_lost: 72, fum_rec_td: 63,
  fgm_50_59: 198, fgm_60p: 201, fgm_40_49: 77, fgm_30_39: 80, fgmiss: 85, xpm: 86, xpmiss: 88,
  sack: 99, int: 95, fum_rec: 96, safe: 98, blk_kick: 97, def_td: 103, def_st_td: 101,
  pts_allow_0: 89, pts_allow_1_6: 90, pts_allow_7_13: 91, pts_allow_14_20: 92, pts_allow_21_27: 122, pts_allow_28_34: 123, pts_allow_35p: 124,
} // prettier-ignore

/** Week 13 of it: what ESPN and Sleeper answer, and what to open. No ESPN league by any other number, and one that is private. */
export const espnRecording = async (): Promise<Recording & { leagueId: string; team: string }> => {
  const from = RECORDINGS.wk13.read()
  const get = async (path: string): Promise<Json> => (await from.reply(`https://api.sleeper.app/v1${path}`)).json()
  const base = `/league/${from.leagueId}`
  const [league, users, rosters, players, state] = await Promise.all([get(base), get(`${base}/users`), get(`${base}/rosters`), get('/players/nfl'), get('/state/nfl')])
  const weeks: Json[][] = await Promise.all(Array.from({ length: league.settings.playoff_week_start - 1 }, (_, i) => get(`${base}/matchups/${i + 1}`)))
  const starting: string[] = league.roster_positions.filter((p: string) => p !== 'BN')

  const entry = (id: string, slot: number, pts?: number) => {
    const p = players[id]
    const team = NFL.indexOf(p.team)
    // Sleeper's own number, moved out of ESPN's way: these are found by name.
    const pid = p.position === 'DEF' ? -16000 - NFL.indexOf(id) : 90_000_000 + Number(id)
    return { playerId: pid, lineupSlotId: slot, playerPoolEntry: { ...(pts == null ? {} : { appliedStatTotal: pts }), player: { id: pid, fullName: `${p.first_name} ${p.last_name}`, defaultPositionId: POSITIONS[p.position] ?? 16, proTeamId: Math.max(team, 0) } } }
  }
  const entries = (x: Json, reserve: string[], pts?: Record<string, number>) =>
    x.players.map((id: string) => {
      const at = x.starters.indexOf(id)
      return entry(id, at >= 0 ? SLOTS[starting[at]] : reserve.includes(id) ? SLOTS.IR : SLOTS.BN, pts?.[id])
    })
  const games = (w: number, side: (m: Json) => object) => {
    const pairs = new Map<number, Json[]>()
    for (const m of weeks[w - 1]) pairs.set(m.matchup_id, [...(pairs.get(m.matchup_id) ?? []), m])
    return [...pairs].map(([id, [home, away]]) => ({ id: w * 100 + id, matchupPeriodId: w, home: side(home), away: side(away) })) as EspnRawLeague['schedule'] & object
  }
  const totals = (m: Json) => ({ teamId: m.roster_id, totalPoints: m.points ?? 0 })
  const counts: Record<string, number> = { [SLOTS.IR]: league.settings.reserve_slots }
  for (const p of league.roster_positions) counts[SLOTS[p]] = (counts[SLOTS[p]] ?? 0) + 1

  const whole: EspnRawLeague = {
    id: Number(ESPN_LEAGUE),
    seasonId: Number(league.season),
    scoringPeriodId: state.week,
    status: { currentMatchupPeriod: state.week, latestScoringPeriod: state.week, finalScoringPeriod: 17, firstScoringPeriod: 1, isActive: true, previousSeasons: [] },
    settings: {
      name: 'Public League',
      size: rosters.length,
      rosterSettings: { lineupSlotCounts: counts },
      scoringSettings: { scoringType: 'H2H_POINTS', scoringItems: Object.entries(RULES).map(([key, statId]) => ({ statId, points: league.scoring_settings[key] ?? 0 })) },
      scheduleSettings: { matchupPeriodCount: weeks.length, playoffTeamCount: league.settings.playoff_teams, playoffMatchupPeriodLength: 1, matchupPeriods: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [i + 1, [i + 1]])) },
      acquisitionSettings: { isUsingAcquisitionBudget: true, acquisitionBudget: league.settings.waiver_budget, minimumBid: 1 },
      draftSettings: { type: 'SNAKE', keeperCount: 0 },
    },
    members: users.map((u: Json) => ({ id: `{${u.user_id}}`, displayName: u.display_name })),
    teams: rosters.map((r: Json) => {
      const { wins, losses, ties, fpts, fpts_decimal, fpts_against, fpts_against_decimal, waiver_budget_used, division } = r.settings
      const owner = users.find((u: Json) => u.user_id === r.owner_id)
      return {
        id: r.roster_id,
        name: owner.metadata.team_name ?? owner.display_name,
        owners: [`{${r.owner_id}}`],
        primaryOwner: `{${r.owner_id}}`,
        divisionId: division,
        record: { overall: { wins, losses, ties, pointsFor: fpts + fpts_decimal / 100, pointsAgainst: fpts_against + fpts_against_decimal / 100 } },
        transactionCounter: { acquisitionBudgetSpent: waiver_budget_used },
        roster: { entries: entries(r, r.reserve ?? []) },
      }
    }),
    schedule: weeks.flatMap((_, i) => games(i + 1, totals)),
    draftDetail: { drafted: true, picks: [] },
  }
  const week = (w: number): EspnRawLeague => ({ id: whole.id, seasonId: whole.seasonId, schedule: games(w, (m) => ({ ...totals(m), rosterForCurrentScoringPeriod: { entries: entries(m, [], m.players_points ?? undefined) } })), transactions: [] })

  const answer = (status: number, body: Json = null) => {
    const text = JSON.stringify(body)
    return { ok: status === 200, status, statusText: '', headers: { get: () => 'application/json' }, text: async () => text, json: async () => JSON.parse(text) }
  }
  const me = rosters.find((r: Json) => users.find((u: Json) => u.user_id === r.owner_id)?.display_name.replace(/\W/g, '').toLowerCase() === from.username)
  return {
    username: '',
    leagueId: ESPN_LEAGUE,
    team: String(me?.roster_id ?? 1),
    at: from.at,
    reply: (url) => {
      const asked = /fantasy\.espn\.com\/.*\/seasons\/(\d+)\/segments\/0\/leagues\/(\d+)\?(.*)$/.exec(url)
      if (!asked) return from.reply(url)
      const [, season, id, query] = asked
      if (id === '7654321') return answer(401)
      if (id !== ESPN_LEAGUE || season !== league.season) return answer(404)
      const w = /scoringPeriodId=(\d+)/.exec(query)?.[1]
      return answer(200, w ? week(Number(w)) : whole)
    },
  }
}
