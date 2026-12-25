// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { check, findLeague, gamesNear, liveUrls, otherUrls, record, weekToRecord } from './record-live.mjs'

const game = (week, date, status, id = `${week}-${date}`) => ({ week, date, status, game_id: id, home: 'CHI', away: 'GB' })
const board = (state, date) => ({ events: [{ date, status: { type: { state } } }] })
const at = (s) => Date.parse(s)

describe('gamesNear', () => {
  const kickoff = '2026-12-27T18:00Z'
  const pre = [game(16, '2026-12-27', 'pre_game')]
  it('follows either feed once a game is on', () => {
    expect(gamesNear([game(16, '2026-12-27', 'in_game')], null, at('2026-12-27T19:00Z'))).toBe(true)
    expect(gamesNear(pre, board('in', kickoff), at('2026-12-27T19:00Z'))).toBe(true)
  })
  it('starts shortly before a kickoff and keeps on through a delay', () => {
    expect(gamesNear(pre, board('pre', kickoff), at('2026-12-27T17:30Z'))).toBe(false)
    expect(gamesNear(pre, board('pre', kickoff), at('2026-12-27T17:45Z'))).toBe(true)
    expect(gamesNear(pre, board('pre', kickoff), at('2026-12-27T20:00Z'))).toBe(true)
  })
  it('goes by the Eastern date without ESPN', () => {
    expect(gamesNear(pre, null, at('2026-12-28T04:00Z'))).toBe(true)
    expect(gamesNear(pre, null, at('2026-12-28T06:00Z'))).toBe(false)
  })
})

describe('weekToRecord', () => {
  const next = game(17, '2027-01-03', 'pre_game')
  it('stays on a week whose Monday game is unfinished after Sleeper turns the week', () => {
    expect(weekToRecord([game(16, '2026-12-28', 'in_game'), next], 17, at('2026-12-29T04:00Z'))).toBe(16)
  })
  it('moves on once the week is over, and past a game stuck from days ago', () => {
    expect(weekToRecord([game(16, '2026-12-28', 'complete'), next], 16, at('2026-12-29T12:00Z'))).toBe(17)
    expect(weekToRecord([game(16, '2026-12-25', 'in_game'), next], 17, at('2026-12-29T12:00Z'))).toBe(17)
  })
})

describe('record', () => {
  let root
  let points
  let status
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'record-live-'))
    points = 0
    status = 'pre_game'
    vi.stubGlobal('fetch', async (url) => {
      const u = String(url)
      if (u.includes('espn')) throw new TypeError('blocked')
      const body = u.includes('/schedule/')
        ? [game(16, '2026-12-27', status)]
        : u.includes('/state/nfl')
          ? { season_type: 'regular', season: '2026', week: 16 }
          : u.endsWith('/leagues/nfl/2026')
            ? [{ league_id: '9', name: 'L', previous_league_id: '8', draft_id: '5' }]
            : u.endsWith('/league/8')
              ? { previous_league_id: '0' }
              : u.endsWith('/drafts')
                ? [{ draft_id: '5' }]
                : u.includes('/user/')
                  ? { user_id: '1' }
                  : u.includes('/stats/nfl/regular/2026/16')
                    ? { 1: { pts_ppr: points } }
                    : {}
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('saves each version of a live game, carries on after a stop, and says what it holds', async () => {
    const league = await findLeague('someone')
    expect(league).toMatchObject({ leagueId: '9', week: 16, past: ['8'], draftIds: ['5'] })

    const run = async (steps) => {
      const stop = new AbortController()
      const going = record(league, { root, signal: stop.signal, say: () => {}, fast: 20 })
      for (const step of steps) {
        step()
        await new Promise((r) => setTimeout(r, 150))
      }
      stop.abort()
      return going
    }
    const dir = await run([() => {}, () => (status = 'in_game'), () => (points = 6)])
    const once = `https://api.sleeper.app/v1/league/9/matchups/3`
    const lines = () => fs.readFileSync(path.join(dir, 'log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(lines().filter((l) => l.url === once)).toHaveLength(1)

    // A line cut short by a crash does not spoil the rest.
    fs.appendFileSync(path.join(dir, 'log.jsonl'), '{"t":1,"url')
    await run([() => (points = 9), () => (status = 'complete')])
    expect(fs.readFileSync(path.join(dir, 'log.jsonl'), 'utf8')).toMatch(/^\{"t":1,"url\n/m)
    const held = check(dir)
    expect(held).toMatchObject({ versions: 3, bad: 0, games: [{ game: 'GB at CHI', state: 'whole' }] })
    expect(held.failed).toBeGreaterThan(0)
    expect(fs.readFileSync(path.join(dir, 'log.jsonl'), 'utf8').split('\n').filter((l) => l.includes(once))).toHaveLength(1)
    expect(JSON.parse(fs.readFileSync(path.join(root, 'league.json'), 'utf8'))).toEqual({ username: 'someone', leagueId: '9' })
  })
})

it('reads nothing twice: what the live loop has is not in the rest', () => {
  const league = { username: 'a', userId: '1', leagueId: '9', season: '2026', week: 16, draftIds: ['5'], past: ['8', '7'] }
  const rest = otherUrls(league)
  for (const u of liveUrls(league)) expect(rest.has(u)).toBe(false)
})
