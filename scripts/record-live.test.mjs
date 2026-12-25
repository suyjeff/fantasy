// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { check, gamesNear, record, untilNear, weekToRecord } from './record-live.mjs'

const game = (week, date, status) => ({ week, date, status, game_id: `${week}-${date}`, home: 'CHI', away: 'GB' })
const board = (state, date) => ({ events: [{ date, status: { type: { state } } }] })
const at = (s) => Date.parse(s)

describe('gamesNear', () => {
  const kickoff = '2026-12-27T18:00Z'
  const pre = [game(16, '2026-12-27', 'pre_game')]
  it('follows either feed once a game is on, but not a status stuck for days', () => {
    expect(gamesNear([game(16, '2026-12-27', 'in_game')], null, at('2026-12-27T19:00Z'))).toBe(true)
    expect(gamesNear(pre, board('in', kickoff), at('2026-12-28T01:00Z'))).toBe(true)
    expect(gamesNear([game(16, '2026-12-24', 'in_game')], board('post', '2026-12-25T01:15Z'), at('2026-12-27T19:00Z'))).toBe(false)
  })
  it('covers the hour before a kickoff to a while after the game', () => {
    expect(gamesNear(pre, board('pre', kickoff), at('2026-12-27T16:55Z'))).toBe(false)
    expect(gamesNear(pre, board('pre', kickoff), at('2026-12-27T17:05Z'))).toBe(true)
    expect(gamesNear(pre, board('post', kickoff), at('2026-12-27T21:45Z'))).toBe(true)
    expect(gamesNear(pre, board('post', kickoff), at('2026-12-27T23:00Z'))).toBe(false)
  })
  it('goes by the Eastern date without ESPN', () => {
    expect(gamesNear(pre, null, at('2026-12-28T04:00Z'))).toBe(true)
    expect(gamesNear(pre, null, at('2026-12-28T06:00Z'))).toBe(false)
  })
})

it('untilNear is the wait for the next kickoff still ahead', () => {
  const events = [...board('post', '2026-12-25T01:15Z').events, ...board('pre', '2026-12-25T18:00Z').events, ...board('pre', '2026-12-25T21:30Z').events]
  expect(untilNear({ events }, at('2026-12-25T12:00Z'))).toBe(5 * 3600_000)
  expect(untilNear({ events }, at('2026-12-26T12:00Z'))).toBe(null)
  expect(untilNear(null, at('2026-12-25T12:00Z'))).toBe(null)
})

describe('weekToRecord', () => {
  const next = game(17, '2027-01-03', 'pre_game')
  const monday = (status) => [game(16, '2026-12-28', status), next]
  it('stays on a week whose Monday game is unfinished after Sleeper turns the week', () => {
    expect(weekToRecord(monday('in_game'), 17, at('2026-12-29T04:00Z'))).toBe(16)
  })
  it('stays while that game settles, then moves on', () => {
    expect(weekToRecord(monday('complete'), 16, at('2026-12-29T05:30Z'))).toBe(16)
    expect(weekToRecord(monday('complete'), 16, at('2026-12-30T12:00Z'))).toBe(17)
  })
  it('is none once the season is played', () => {
    expect(weekToRecord([game(18, '2027-01-10', 'complete')], 18, at('2027-01-13T12:00Z'))).toBe(null)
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
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.now())
    vi.stubGlobal('fetch', async (url) => {
      const u = String(url)
      if (u.includes('espn')) throw new TypeError('blocked')
      const body = u.includes('/schedule/')
        ? [game(16, today, status), game(17, '2099-01-03', 'pre_game')]
        : u.includes('/state/nfl')
          ? { season_type: 'regular', season: '2026', week: 16 }
          : u.includes('/stats/')
            ? { 1: { pts_ppr: points } }
            : {}
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))

  it('saves each version of a live game across two runs, and stops when it is over', async () => {
    const first = record(path.join(root, 'a'), { minutes: 0.005, every: 20 })
    await wait(100)
    status = 'in_game'
    await wait(100)
    points = 6
    expect(await first).toBe(16)
    const second = record(path.join(root, 'b'), { minutes: 5, every: 20, daily: false })
    await wait(100)
    points = 9
    await wait(100)
    status = 'complete'
    expect(await second).toBe(16)

    const held = check(root)
    expect(held).toMatchObject({ versions: 3, bad: 0, games: [{ game: 'GB at CHI', state: 'start to finish' }] })
    expect(held.failed).toBeGreaterThan(0)
    const urls = (d) => fs.readFileSync(path.join(root, d, 'log.jsonl'), 'utf8')
    expect(urls('a')).toMatch('/v1/players/nfl"')
    expect(urls('b')).not.toMatch('/v1/players/nfl"')

    fs.writeFileSync(path.join(root, 'a', 'bodies', fs.readdirSync(path.join(root, 'a', 'bodies'))[0]), 'cut')
    expect(check(root).bad).toBe(1)
  })

  it('writes nothing when no game is near', async () => {
    status = 'complete'
    expect(await record(path.join(root, 'a'), { every: 20 })).toBe(null)
    expect(fs.readdirSync(root)).toEqual([])
  })
})
