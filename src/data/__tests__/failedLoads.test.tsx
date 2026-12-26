// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureData } from '@/__tests__/assistantFixture'

// What the page says when Sleeper does not answer: a week that failed is named, never saved, and never replaces one
// already on screen; a check that failed leaves the page dated by when its data was read.

const d = fixtureData()
const L = d.league.league_id
const players = Object.fromEntries(Object.values(d.players).map((p) => [p.id, { player_id: p.id, full_name: p.name, position: p.pos, fantasy_positions: p.fpos, team: p.team, active: true, years_exp: p.exp }]))
const opts = { provider: 'sleeper' as const, username: 'x', leagueId: L }

let fail: RegExp | null
let rostered = d.rosters
let moves = d.transactions
const answer = (url: string): unknown => {
  if (url === '/state/nfl') return d.state
  if (url.startsWith('/user/')) return url.includes('/leagues/') ? [d.league] : d.me
  if (url === `/league/${L}`) return d.league
  if (url === `/league/${L}/rosters`) return rostered
  if (url === `/league/${L}/users`) return d.users
  if (url === '/players/nfl') return players
  const [, , id, what, week] = url.split('/')
  if (id === L && what === 'matchups') return d.matchupsByWeek[Number(week)] ?? []
  if (id === L && what === 'transactions') return moves.filter((t) => t.leg === Number(week)).map((t) => ({ ...t, status_updated: t.processed }))
}

describe('a load Sleeper only half answers', () => {
  let mod: typeof import('../useLeagueData')
  let loader: typeof import('../loadLeague')
  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-24T15:00:00Z'))
    fail = null
    rostered = d.rosters
    moves = d.transactions
    vi.stubGlobal('fetch', async (u: string) => {
      const url = u.replace('https://api.sleeper.app', '').replace('/v1', '')
      const body = fail?.test(url) ? undefined : answer(url)
      return { ok: body !== undefined, status: body === undefined ? 500 : 200, statusText: '', text: async () => JSON.stringify(body), json: async () => body }
    })
    mod = await import('../useLeagueData')
    loader = await import('../loadLeague')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('names the weeks whose games or moves it could not read, and is not saved', async () => {
    const { listUses } = await import('../sleeper')
    const load = async () => {
      const uses = new Map()
      return { data: await loader.loadLeagueData(opts, () => {}, { usedStale: false, changed: false, uses }), uses }
    }
    fail = /\/(matchups|transactions)\/[24]$/
    const bad = await load()
    expect(bad.data.warnings).toContain('Matchups missing for weeks 2 and 4; those games are left out.')
    expect(bad.data.warnings).toContain('Moves missing for weeks 2 and 4; trade and waiver history is incomplete.')
    expect(listUses(bad.uses)).toBeNull()
    fail = null
    const good = await load()
    expect(good.data.warnings.filter((w) => /^(Matchups|Moves)/.test(w))).toEqual([])
    expect(good.data.regularWeeks).toContain(2)
    expect(listUses(good.uses)).not.toBeNull()
  })

  const open = async () => {
    const first = renderHook(() => mod.useLeagueData(opts))
    await waitFor(() => expect(first.result.current.data).not.toBeNull())
    const read = first.result.current.loadedAt!
    expect(read.getTime()).toBe(Date.now())
    first.unmount()
    // Back two days later: drawn from the old copies, then checked.
    vi.setSystemTime(new Date('2026-11-26T15:00:00Z'))
    return read
  }

  it('dates the page by when its data was read, and says so, when the check behind it fails', async () => {
    const read = await open()
    fail = /./
    const { result } = renderHook(() => mod.useLeagueData(opts))
    await waitFor(() => expect(result.current.data?.warnings.some((w) => w.startsWith("Couldn't refresh from Sleeper; showing data from Nov 24"))).toBe(true))
    expect(result.current.loadedAt).toEqual(read)
    fail = null
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.loadedAt!.getTime()).toBe(Date.now()))
    expect(result.current.data!.warnings.some((w) => w.startsWith("Couldn't"))).toBe(false)
  })

  it('keeps the games it has when a week fails in a check that finds something new', async () => {
    await open()
    fail = /\/matchups\/2$/
    rostered = d.rosters.map((r, i) => (i ? r : { ...r, settings: { ...r.settings, waiver_position: 9 } }))
    const { result } = renderHook(() => mod.useLeagueData(opts))
    await waitFor(() => expect(result.current.data?.warnings.some((w) => w.startsWith("Couldn't refresh"))).toBe(true))
    expect(result.current.data!.regularWeeks).toContain(2)
  })
  it('takes a check that read everything, though Sleeper lists fewer moves than before', async () => {
    await open()
    moves = d.transactions.slice(1)
    const { result } = renderHook(() => mod.useLeagueData(opts))
    await waitFor(() => expect(result.current.loadedAt?.getTime()).toBe(Date.now()))
    expect(result.current.data!.transactions).toHaveLength(d.transactions.length - 1)
    expect(result.current.data!.warnings.some((w) => w.startsWith("Couldn't"))).toBe(false)
  })
})
