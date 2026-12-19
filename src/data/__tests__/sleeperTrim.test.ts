import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { reduceLines } from '../lines'
import { trimPlayer } from '../sleeper'
import { playerKept, type RawPlayer, TRIMS, trimPlayers, trimSeasonGames, trimWeekStats } from '../sleeperTrim'
import type { WeekStats } from '../types'

// The shared cuts (src/data/sleeperTrim): the app reads a snapshot (already cut) exactly as Sleeper's raw payload, because
// every cut is idempotent and keeps what the app's own transforms read.

const sample = JSON.parse(gunzipSync(readFileSync(join(__dirname, '..', '..', '__tests__', 'fixtures', 'sleeper-lines-sample.json.gz'))).toString()) as { stats: WeekStats; projections: WeekStats }
const players: Record<string, RawPlayer & Record<string, unknown>> = {
  '4034': { player_id: '4034', full_name: 'Christian McCaffrey', position: 'RB', fantasy_positions: ['RB'], team: 'SF', status: 'Active', age: 30, years_exp: 9, depth_chart_order: 1, news_updated: 1765000000000, espn_id: 3117251, active: true, college: 'Stanford' },
  '9999': { player_id: '9999', full_name: 'Retired Guy', position: 'QB', fantasy_positions: ['QB'], team: null, active: false },
  OL1: { player_id: 'OL1', full_name: 'Big Lineman', position: 'OT', fantasy_positions: ['OL'], team: 'KC', active: true },
  KC: { player_id: 'KC', first_name: 'Kansas City', last_name: 'Chiefs', position: 'DEF', fantasy_positions: ['DEF'], team: 'KC', active: true },
  '8000': { first_name: 'No', last_name: 'Id', position: 'WR', fantasy_positions: ['WR', 'KR'], team: null, active: true, injury_status: 'Questionable', injury_body_part: 'Knee' },
}
/** src/data/sleeper getPlayers' transform. */
const read = (src: Record<string, RawPlayer>) => {
  const out: Record<string, unknown> = {}
  for (const id of Object.keys(src)) {
    const p = src[id]
    if (playerKept(p)) out[id] = trimPlayer({ ...p, player_id: p.player_id ?? id })
  }
  return JSON.stringify(out)
}

describe('the shared cuts', () => {
  it('cut the player directory to the players and fields the app reads, which it reads the same', () => {
    const cut = trimPlayers(players)
    expect(Object.keys(cut).sort()).toEqual(['4034', '8000', 'KC'])
    expect(cut['4034']).not.toHaveProperty('college')
    expect(read(cut)).toBe(read(players))
  })

  it('are idempotent: cutting a cut changes nothing', () => {
    for (const [name, fn] of Object.entries(TRIMS)) {
      const src = name === 'players' ? players : name === 'proj' ? sample.projections : name === 'lines' ? [] : sample.stats
      const once = fn(src as never)
      expect(JSON.stringify(fn(JSON.parse(JSON.stringify(once)) as never))).toBe(JSON.stringify(once))
    }
    expect(trimSeasonGames({ a: { gp: 3, rec: 9 }, b: { rec: 1 }, c: { gp: 0 } })).toEqual({ a: { gp: 3 } })
  })

  const HAR = join(__dirname, '..', '..', '..', '.audit', 'league.har')
  it.skipIf(!existsSync(HAR))('read a recorded league the same through every cut (local HAR only)', () => {
    const har = JSON.parse(readFileSync(HAR, 'utf8')) as { log: { entries: { request: { url: string }; response: { content: { text?: string } } }[] } }
    const body = (re: RegExp) => JSON.parse(har.log.entries.find((e) => re.test(e.request.url))?.response.content.text ?? 'null') as never
    const dump = body(/\/v1\/players\/nfl$/) as Record<string, RawPlayer>
    expect(read(trimPlayers(dump))).toBe(read(dump))
    const week = body(/\/v1\/stats\/nfl\/regular\/\d{4}\/\d+$/)
    expect(trimWeekStats(trimWeekStats(week))).toEqual(trimWeekStats(week))
    const lines = body(/lines\/available/)
    expect(reduceLines(TRIMS.lines(lines))).toEqual(reduceLines(lines))
  })
})
