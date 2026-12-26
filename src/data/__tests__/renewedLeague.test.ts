import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureData } from '@/__tests__/assistantFixture'
import type { SleeperLeague } from '../types'

// A league renewed for a new season has a new id: a saved pick from last season opens its own renewal, not the first
// league in the list.

const d = fixtureData()
const last = String(Number(d.league.season) - 1)
const players = Object.fromEntries(Object.values(d.players).map((p) => [p.id, { player_id: p.id, full_name: p.name, position: p.pos, fantasy_positions: p.fpos, team: p.team, active: true, years_exp: p.exp }]))
const league = (id: string, season: string, previous: string | null): SleeperLeague => ({ ...d.league, league_id: id, name: `League ${id}`, season, previous_league_id: previous })
const old = [league('101', last, null), league('102', last, null)]
const renewed = [league('201', d.league.season, '101'), league('202', d.league.season, '102')]

describe('a saved league that has renewed', () => {
  let mod: typeof import('../loadLeague')
  let now: SleeperLeague[]
  let state: object
  const answer = (url: string): unknown => {
    if (url === '/state/nfl') return { ...d.state, ...state }
    if (url === '/players/nfl') return players
    const [, kind, id, what, , season] = url.split('/')
    if (kind === 'user') return what === 'leagues' ? (season === last ? old : now) : d.me
    if (kind !== 'league') return
    if (!what) return [...old, ...renewed].find((l) => l.league_id === id)
    if (what === 'rosters') return d.rosters
    if (what === 'users') return d.users
    return what === 'matchups' || what === 'transactions' ? [] : undefined
  }
  const load = async (leagueId: string | null) => (await mod.loadLeagueData({ username: 'x', leagueId })).league.league_id

  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-24T15:00:00Z'))
    now = renewed
    state = { league_season: d.league.season, previous_season: last }
    vi.stubGlobal('fetch', async (u: string) => {
      const body = answer(u.replace('https://api.sleeper.app', '').replace('/v1', ''))
      return { ok: body !== undefined, status: body === undefined ? 500 : 200, statusText: '', text: async () => JSON.stringify(body), json: async () => body }
    })
    mod = await import('../loadLeague')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('opens its own renewal', async () => {
    expect(await load('101')).toBe('201')
    expect(await load('102')).toBe('202')
  })

  it('opens the league itself when it is in the list, renewal or not', async () => {
    now = [league('203', d.league.season, '202'), ...renewed]
    expect(await load('202')).toBe('202')
  })

  it('opens the season just played while nothing has renewed', async () => {
    now = []
    state = { season: last, league_season: d.league.season, previous_season: String(Number(last) - 1) }
    expect(await load(null)).toBe('101')
  })

  it('opens the first league for an id it does not know, or none', async () => {
    now = [renewed[0], league('204', d.league.season, null)]
    expect(await load('999')).toBe('201')
    expect(await load(null)).toBe('201')
  })

  it('follows it in the check behind a page drawn before it renewed', async () => {
    now = []
    const opts = { username: 'x', leagueId: '102' }
    const drawn = await mod.loadLeagueData(opts)
    expect(drawn.league.league_id).toBe('102')
    now = renewed
    vi.setSystemTime(new Date('2026-11-26T15:00:00Z'))
    const { data } = await mod.refreshLeague(opts, drawn, { usedStale: false, changed: false, uses: new Map() })
    expect(data?.league.league_id).toBe('202')
  })
})
