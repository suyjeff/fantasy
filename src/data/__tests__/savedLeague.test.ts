import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CacheScope, Uses } from '../sleeper'
import type { About } from '../savedLeague'
import type { LeagueData } from '../useLeagueData'
import { fakeIdb } from '@/__tests__/fakeIdb'

// The league kept whole between visits (src/data/savedLeague), and the check that it may be drawn: only while the cache holds
// exactly the responses it was made from (src/data/sleeper usesHold).

const about = (v: string, at: number, body = 'b1'): About => ({ v, at, uses: [['a', '1:x', 1000]], build: { inputs: '{}|{}', key: 'k' }, body })
const league = (n: number) => ({ regularWeeks: [n], trending: [] }) as unknown as LeagueData
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

describe('a saved league', () => {
  let db: ReturnType<typeof fakeIdb>
  let mod: typeof import('../savedLeague')
  beforeEach(async () => {
    vi.resetModules()
    db = fakeIdb()
    for (const [k, v] of Object.entries(db.globals)) vi.stubGlobal(k, v)
    mod = await import('../savedLeague')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('comes back as it was saved, to the version that saved it', async () => {
    await mod.saveLeague('one', about('v1', 1), league(3), null)
    await settle()
    const got = await mod.savedLeague('one', 'v1')
    expect(got?.about).toEqual(about('v1', 1))
    expect(got?.body()).toEqual(league(3))
    expect(await mod.savedLeague('one', 'v2')).toBeNull()
    expect(await mod.savedLeague('two', 'v1')).toBeNull()
  })

  it('takes a patch over the one saved, and saves nothing over none', async () => {
    const trending = [{ player_id: '9', count: 4 }]
    await mod.saveLeague('one', about('v1', 1), league(3), null)
    await mod.saveLeague('one', about('v1', 2, 'b2'), 'b1', { trending })
    await mod.saveLeague('two', about('v1', 3, 'b2'), 'b1', { trending })
    await settle()
    expect((await mod.savedLeague('one', 'v1'))?.body()).toEqual({ ...league(3), trending })
    expect(await mod.savedLeague('two', 'v1')).toBeNull()
  })

  it("moves on what it was made from without the league's copy", async () => {
    await mod.saveLeague('one', about('v1', 1), league(3), null)
    await mod.saveLeague('one', { ...about('v1', 2), uses: [['a', '1:y', 1000]] }, 'b1', null)
    await settle()
    const got = await mod.savedLeague('one', 'v1')
    expect(got?.about.uses).toEqual([['a', '1:y', 1000]])
    expect(got?.body()).toEqual(league(3))
  })

  it('is not drawn when the copy it describes never landed', async () => {
    await mod.saveLeague('one', about('v1', 1), league(3), null)
    // The next one's copy failed to be written; what says so, and a patch meant for it, come after.
    await mod.saveLeague('one', about('v1', 3, 'b3'), 'b2', { trending: [] })
    await settle()
    expect((await mod.savedLeague('one', 'v1'))?.body()).toEqual(league(3))
    await mod.saveLeague('one', about('v1', 2, 'b2'), 'b2', null)
    await settle()
    expect((await mod.savedLeague('one', 'v1'))?.body()).toBeNull()
  })

  it('keeps the last four, and none of another version', async () => {
    await mod.saveLeague('old', about('v0', 99), league(0), null)
    for (let i = 1; i <= 5; i++) await mod.saveLeague(`l${i}`, about('v1', i), league(i), null)
    await settle()
    expect([...db.store('ff-league', 'body').keys()].sort()).toEqual(['l2', 'l3', 'l4', 'l5'])
    expect([...db.store('ff-league', 'about').keys()].sort()).toEqual(['l2', 'l3', 'l4', 'l5'])
    await mod.forgetLeagues()
    expect(db.store('ff-league', 'body').size).toBe(0)
  })
})

describe('what a league was made from', () => {
  let mod: typeof import('../sleeper')
  let body: unknown
  let up: boolean
  const scope = (more: Partial<CacheScope> = {}): CacheScope & { uses: Uses } => ({ usedStale: false, changed: false, uses: new Map(), ...more })
  beforeEach(async () => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
    body = { season: '2026', week: 14 }
    up = true
    vi.stubGlobal('fetch', async (url: string) =>
      url.startsWith('/data/') || !up ? { ok: false, status: 503, statusText: 'Down', json: async () => null, text: async () => '' } : { ok: true, text: async () => JSON.stringify(body) },
    )
    mod = await import('../sleeper')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('holds while the cache has the same responses, and is due a check once one is old', async () => {
    const s = scope()
    await mod.getState(s)
    await mod.getLeague('7', s)
    const uses = mod.listUses(s.uses)!
    expect(uses).toHaveLength(2)
    expect(await mod.usesHold(uses)).toEqual({ stale: false, staleAt: new Map() })
    const read = Date.now()
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    const held = await mod.usesHold(uses)
    expect(held?.stale).toBe(true)
    expect([...held!.staleAt.values()]).toEqual([read, read])
    // Read again and the same: it still holds, and is fresh.
    await mod.getState()
    await mod.getLeague('7')
    expect(await mod.usesHold(uses)).toEqual({ stale: false, staleAt: new Map() })
  })

  it('does not hold once a response has changed, or the cache is cleared', async () => {
    const s = scope()
    await mod.getState(s)
    const uses = mod.listUses(s.uses)!
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    body = { season: '2026', week: 15 }
    await mod.getState()
    expect(await mod.usesHold(uses)).toBeNull()
    const t = scope()
    await mod.getState(t)
    const next = mod.listUses(t.uses)!
    expect(await mod.usesHold(next)).not.toBeNull()
    mod.clearFantasyCache()
    expect(await mod.usesHold(next)).toBeNull()
  })

  it('remembers a request that failed: due a check while it is missing, and void once it is there', async () => {
    const s = scope()
    up = false
    await expect(mod.getState(s)).rejects.toThrow()
    const uses = mod.listUses(s.uses)!
    expect(uses[0][1]).toBeNull()
    expect((await mod.usesHold(uses))?.stale).toBe(true)
    up = true
    await mod.getState()
    expect(await mod.usesHold(uses)).toBeNull()
  })

  it('counts what another reader has read again since as a change', async () => {
    const s = scope()
    await mod.getState(s)
    const [[key]] = mod.listUses(s.uses)!
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    body = { season: '2026', week: 15 }
    await mod.getState()
    const check = scope({ uses: s.uses, changedKeys: new Set(), skip: () => true })
    await mod.getState(check)
    expect(check.changed).toBe(true)
    expect([...check.changedKeys!]).toEqual([key])
  })

  it('keeps what was drawn when a check cannot read it', async () => {
    const s = scope()
    await mod.getState(s)
    const drawn = mod.listUses(s.uses)
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    up = false
    const check = scope({ uses: s.uses })
    await expect(mod.getState(check)).rejects.toThrow()
    expect(check.changed).toBe(false)
    expect(mod.listUses(check.uses)).toEqual(drawn)
  })

  it('leaves a fresh copy the reader does not want in the cache, but still notes it', async () => {
    await mod.getState()
    const s = scope({ skip: () => true })
    expect(await mod.getState(s)).toBeUndefined()
    expect(mod.listUses(s.uses)).toHaveLength(1)
    // An old one is still read again.
    vi.setSystemTime(new Date('2026-12-10T13:00:00Z'))
    body = { season: '2026', week: 15 }
    await mod.getState(s)
    expect(s.changed).toBe(true)
  })
})
