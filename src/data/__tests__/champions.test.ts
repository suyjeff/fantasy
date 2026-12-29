import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { host, setHost } from '../host'
import { readTitles, titlesBySeed, titlesWon, type Title } from '../champions'
import { memoryHost } from '@/native/__tests__/everyScreen'
import type { SleeperLeague } from '../types'

const league = (id: string, season: string, prev: string | null) =>
  ({ league_id: id, season, previous_league_id: prev, settings: { playoff_week_start: 15, playoff_teams: 4, playoff_round_type: 0 }, total_rosters: 4 }) as unknown as SleeperLeague
const roster = (id: number, owner: string, wins: number) => ({ roster_id: id, owner_id: owner, settings: { wins, ties: 0, fpts: 1000 + wins, fpts_decimal: 0 } })

const before = host
beforeEach(() => void setHost(memoryHost()))
afterEach(() => {
  vi.unstubAllGlobals()
  setHost(before)
})

it('goes back season by season, past one with no final', async () => {
  const replies: Record<string, unknown> = {
    '/league/c/winners_bracket': [{ r: 2, m: 3, p: 1, t1: 1, t2: 2, w: null, l: null }],
    '/league/b': league('b', '2025', 'a'),
    '/league/b/winners_bracket': [{ r: 2, m: 3, p: 1, t1: 1, t2: 2, w: 2, l: 1 }],
    '/league/b/matchups/16': [{ roster_id: 1, points: 100.5 }, { roster_id: 2, points: 120.25 }],
    '/league/a': league('a', '2024', null),
    '/league/a/winners_bracket': [{ r: 2, m: 3, p: 1, t1: 2, t2: 1, w: 2, l: 1 }],
    '/league/a/matchups/16': [],
  }
  vi.stubGlobal('fetch', async (url: string) => {
    const path = String(url).split('/v1')[1]
    const body = path.endsWith('/rosters')
      ? [roster(1, 'x', 11), roster(2, 'y', 8), roster(3, 'z', 6), roster(4, 'w', 3)]
      : path.endsWith('/users')
        ? [{ user_id: 'x', display_name: 'ex' }, { user_id: 'y', display_name: 'why', metadata: { team_name: 'Dot Grid' } }]
        : replies[path]
    return { ok: body != null, status: body == null ? 404 : 200, statusText: '', json: async () => body, text: async () => JSON.stringify(body) }
  })
  const titles: Title[] = []
  for await (const t of readTitles(league('c', '2026', 'b'), (owner) => (owner === 'x' ? 7 : null))) titles.push(t)
  expect(titles.map((t) => t.season)).toEqual(['2025', '2024'])
  expect(titles[0].champion).toMatchObject({ name: 'Dot Grid', points: 120.25, now: null, seed: 2 })
  expect(titles[0].runnerUp).toMatchObject({ name: 'ex', points: 100.5, now: 7, seed: 1 })
  expect(titlesWon(titles).get('why')).toBe(2)
  expect(titlesBySeed(titles)).toEqual([[1, { won: 0, lost: 2 }], [2, { won: 2, lost: 0 }]])
})
