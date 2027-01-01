import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { host, setHost } from '../host'
import { missedText, readTitles, titlesBySeed, titlesWon, type Title } from '../champions'
import { memoryHost } from '@/native/__tests__/everyScreen'
import { clearFantasyCache } from '../sleeper'
import type { SleeperLeague } from '../types'

const league = (id: string, season: string, prev: string | null) =>
  ({ league_id: id, season, previous_league_id: prev, settings: { playoff_week_start: 15, playoff_teams: 4, playoff_round_type: 0 }, total_rosters: 4 }) as unknown as SleeperLeague
const roster = (id: number, owner: string, wins: number) => ({ roster_id: id, owner_id: owner, settings: { wins, ties: 0, fpts: 1000 + wins, fpts_decimal: 0 } })

const before = host
beforeEach(() => {
  setHost(memoryHost())
  clearFantasyCache()
})
afterEach(() => {
  vi.unstubAllGlobals()
  setHost(before)
})

/** Three seasons, the first of them under way; `down` are addresses that don't answer. */
const read = async (down: string[] = []) => {
  const replies: Record<string, unknown> = {
    '/league/c/winners_bracket': [{ r: 2, m: 3, p: 1, t1: 1, t2: 2, w: null, l: null }],
    '/league/b': league('b', '2025', 'a'),
    '/league/b/winners_bracket': [{ r: 2, m: 3, p: 1, t1: 1, t2: 2, w: 2, l: 1 }],
    '/league/b/matchups/16': [{ roster_id: 1, points: 100.5 }, { roster_id: 2, points: 120.25 }],
    '/league/a': league('a', '2024', null),
    '/league/a/winners_bracket': [{ r: 2, m: 3, p: 1, t1: 2, t2: 1, w: 2, l: 1 }],
    '/league/a/matchups/16': [{ roster_id: 1, points: 90 }, { roster_id: 2, points: 91 }],
  }
  vi.stubGlobal('fetch', async (url: string) => {
    const path = String(url).split('/v1')[1]
    const body = down.includes(path)
      ? null
      : path.endsWith('/rosters')
      ? [roster(1, 'x', 11), roster(2, 'y', 8), roster(3, 'z', 6), roster(4, 'w', 3)]
      : path.endsWith('/users')
        ? [{ user_id: 'x', display_name: 'ex' }, { user_id: 'y', display_name: 'why', metadata: { team_name: 'Dot Grid' } }]
        : replies[path]
    return { ok: body != null, status: down.includes(path) ? 503 : body == null ? 404 : 200, statusText: '', json: async () => body, text: async () => JSON.stringify(body) }
  })
  const titles: Title[] = []
  const missed: string[] = []
  for await (const t of readTitles(league('c', '2026', 'b'), (owner) => (owner === 'x' ? 7 : null), (what) => missed.push(what))) titles.push(t)
  return { titles, missed: missedText(missed) }
}

it('says nothing of a bracket that isn’t drawn yet, or a league that is gone', async () => {
  vi.stubGlobal('fetch', async () => ({ ok: false, status: 404, statusText: '', json: async () => null, text: async () => 'null' }))
  const missed: string[] = []
  for await (const _ of readTitles(league('c', '2026', 'b'), () => null, (what) => missed.push(what))) throw new Error('There is no title')
  expect(missed).toEqual([])
})

it('goes back season by season, past one with no final', async () => {
  const { titles, missed } = await read()
  expect(missed).toBe(null)
  expect(titles.map((t) => t.season)).toEqual(['2025', '2024'])
  expect(titles[0].champion).toMatchObject({ name: 'Dot Grid', points: 120.25, now: null, seed: 2 })
  expect(titles[0].runnerUp).toMatchObject({ name: 'ex', points: 100.5, now: 7, seed: 1 })
  expect(titlesWon(titles).get('why')).toBe(2)
  expect(titlesBySeed(titles)).toEqual([[1, { won: 0, lost: 2 }], [2, { won: 2, lost: 0 }]])
})

it('has no score for a final it could not read, and says which seasons are missing', async () => {
  const points = async (path: string) => (await read([path])).titles.map((t) => [t.champion.points, t.runnerUp?.points])
  expect(await points('/league/b/matchups/16')).toEqual([[null, null], [91, 90]])
  setHost(memoryHost())
  clearFantasyCache()
  expect(await read(['/league/b/rosters'])).toMatchObject({ titles: [{ season: '2024' }], missed: '2025 didn’t load' })
  clearFantasyCache()
  expect(await read(['/league/a'])).toMatchObject({ titles: [{ season: '2025' }], missed: 'Seasons before 2025 didn’t load' })
  clearFantasyCache()
  expect((await read(['/league/b/users', '/league/a'])).missed).toBe('2025 and seasons before 2025 didn’t load')
})

it('asks nothing of an ESPN league, which has no seasons to read', async () => {
  const missed: string[] = []
  for await (const t of readTitles(league('espn:5', '2026', null), () => null, (what) => missed.push(what))) throw new Error(t.season)
  expect(missed).toEqual([])
})
