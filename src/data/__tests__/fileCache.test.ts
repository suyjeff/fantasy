import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RECORDINGS } from '../../../scripts/golden/recordings'
import type { KeyStore } from '../host'

/** Files as the iPhone keeps them, with what was done to them in order. */
const disk = () => {
  const m = new Map<string, string>()
  const did: string[] = []
  const store: KeyStore = {
    get: (k) => m.get(k) ?? null,
    set: (k, v) => (did.push(`+${k}`), void m.set(k, v)),
    remove: (k) => (did.push(`-${k}`), void m.delete(k)),
    keys: () => [...m.keys()],
  }
  return { m, did, store }
}
const none = () => disk().store
/** The app opened again on the same files. */
const open = async (replies: KeyStore) => {
  vi.resetModules()
  const { setHost } = await import('../host')
  setHost({ site: null, digest: async () => '', kept: none(), session: none(), files: { replies, leagues: none(), builds: none() } })
  return import('../idbCache')
}
const quiet = () => vi.runAllTimersAsync()

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('responses in files', () => {
  it('come back in the next run, with when they were read', async () => {
    const d = disk()
    const c = await open(d.store)
    c.idbSet('a', { t: 1, f: 'x' }, { n: 1 })
    c.idbSet('b', { t: 1 }, [2])
    expect([await c.idbMeta('a'), await c.idbGet('a')]).toEqual([{ t: 1, f: 'x' }, { n: 1 }])
    await quiet()
    const next = await open(d.store)
    expect([await next.idbMeta('a'), await next.idbGet('a'), await next.idbGet('b'), await next.idbGet('c')]).toEqual([{ t: 1, f: 'x' }, { n: 1 }, [2], undefined])
  })

  it('that have not changed are not written again', async () => {
    const d = disk()
    const c = await open(d.store)
    c.idbSet('a', { t: 1, f: 'x' }, { n: 1 })
    await quiet()
    d.did.length = 0
    c.idbTouch('a', { t: 2, f: 'x' }, { n: 1 })
    await quiet()
    expect(d.did).toEqual(['+index'])
    expect(await (await open(d.store)).idbMeta('a')).toEqual({ t: 2, f: 'x' })
  })

  it('are named only once written, and an old one goes after that', async () => {
    const d = disk()
    const c = await open(d.store)
    c.idbSet('a', { t: 1, f: 'x' }, 1)
    await quiet()
    d.did.length = 0
    c.idbSet('a', { t: 2, f: 'y' }, 2)
    await quiet()
    expect(d.did).toEqual(['+a y', '+index', '-a x'])
    // A file lost since is a miss, and is written when it is next read.
    d.m.delete('a y')
    const next = await open(d.store)
    expect([await next.idbGet('a'), await next.idbMeta('a')]).toEqual([undefined, undefined])
    next.idbTouch('a', { t: 3, f: 'y' }, 2)
    await quiet()
    expect(d.m.get('a y')).toBe('2')
  })

  it('go when they are old, with any no entry names', async () => {
    const d = disk()
    d.m.set('left z', '0')
    const c = await open(d.store)
    c.idbSet('a', { t: 1, f: 'x' }, 1)
    c.idbSet('b', { t: 9, f: 'x' }, 2)
    await quiet()
    await c.idbPrune(5)
    await quiet()
    expect([...d.m.keys()].sort()).toEqual(['b x', 'index'])
    await c.idbClear()
    expect([d.m.size, await c.idbGet('b')]).toEqual([0, undefined])
  })

  it('are none when the disk is full or the index unreadable', async () => {
    const d = disk()
    const full = { ...d.store, set: () => { throw new Error('full') } } // prettier-ignore
    const c = await open(full)
    c.idbSet('a', { t: 1, f: 'x' }, 1)
    await quiet()
    expect(await c.idbMeta('a')).toBeUndefined()
    d.m.set('index', '{')
    expect(await (await open(d.store)).idbMeta('a')).toBeUndefined()
  })

  it('make the same league as the network did', async () => {
    const from = RECORDINGS.wk13.read()
    vi.setSystemTime(from.at)
    const d = disk()
    const load = async () => (await import('../loadLeague')).loadLeagueData({ username: from.username, leagueId: from.leagueId })
    vi.stubGlobal('fetch', async (url: string) => from.reply(url))
    await open(d.store)
    const first = await load()
    await quiet()
    vi.setSystemTime(from.at)
    const missed: string[] = []
    vi.stubGlobal('fetch', async (url: string) => (missed.push(url), { ...from.reply('none') }))
    await open(d.store)
    const { loadId: _, ...again } = await load()
    expect(again).toEqual({ ...first, loadId: undefined })
    expect(missed.filter((u) => !u.endsWith('_bracket'))).toEqual([])
  }, 30_000)
})
