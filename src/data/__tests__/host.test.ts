// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeIdb } from '@/__tests__/fakeIdb'

// What the platform provides (src/data/host): the browser's own by default, and another's in its place once set.

let mod: typeof import('../host')
let cache: typeof import('@/engine/engineCache')
let storage: typeof import('@/shared/lib/storage')
beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  sessionStorage.clear()
  mod = await import('../host')
  cache = await import('@/engine/engineCache')
  storage = await import('@/shared/lib/storage')
})
afterEach(() => vi.unstubAllGlobals())

const TEXT = 'Ja’Marr Chase ✓'
const hashed = (algorithm: string) => createHash(algorithm).update(TEXT).digest('hex')

describe('the browser', () => {
  it('is on the site itself in a page, and reads no snapshots without one', () => {
    expect(mod.host.site).toBe('')
    vi.stubGlobal('window', undefined)
    expect(mod.host.site).toBeNull()
  })

  it('digests as SubtleCrypto does, and rejects without it', async () => {
    expect(await mod.host.digest('SHA-1', TEXT)).toBe(hashed('sha1'))
    expect(await mod.host.digest('SHA-256', TEXT)).toBe(hashed('sha256'))
    vi.stubGlobal('crypto', {})
    await expect(mod.host.digest('SHA-1', TEXT)).rejects.toThrow()
    expect(await cache.digest(TEXT)).toBeNull()
  })

  it('keeps settings in localStorage and marks in sessionStorage', () => {
    mod.host.kept.set('a', '1')
    mod.host.session.set('b', '2')
    expect([localStorage.getItem('a'), sessionStorage.getItem('b')]).toEqual(['1', '2'])
    expect([mod.host.kept.get('a'), mod.host.kept.get('b'), mod.host.kept.keys(), mod.host.session.keys()]).toEqual(['1', null, ['a'], ['b']])
    mod.host.kept.remove('a')
    expect(localStorage.length).toBe(0)
  })

  it('keeps nothing, and says so, with no window', () => {
    vi.stubGlobal('window', undefined)
    expect(storage.readStored('a')).toBeNull()
    expect(storage.writeStored('a', '1')).toBe(false)
    expect(() => storage.removeStored(() => true)).not.toThrow()
  })

  it('keeps the last four builds used in IndexedDB as they are, parts and all', async () => {
    const db = fakeIdb()
    for (const [k, v] of Object.entries(db.globals)) vi.stubGlobal(k, v)
    vi.useFakeTimers({ toFake: ['Date'], now: 1000 })
    try {
      const made = (n: number) => ({ n, attached: new Set([n]) }) as never
      const season = { what: 'season' } as const
      const tick = () => vi.setSystemTime(Date.now() + 1)
      for (const n of [1, 2, 3, 4]) {
        await cache.keepBuild(`k${n}`, made(n))
        await cache.keepPart(`k${n}`, season, { n })
        tick()
      }
      // Read again, so the second is now the oldest.
      expect(await cache.cachedBuild('k1')).toEqual(made(1))
      tick()
      await cache.keepBuild('k5', made(5))
      expect(await cache.cachedPart('k5', season)).toBeNull()
      expect([await cache.cachedBuild('k2'), await cache.cachedPart('k2', season)]).toEqual([null, null])
      expect([await cache.cachedBuild('k1'), await cache.cachedPart('k1', season)]).toEqual([made(1), { n: 1 }])
      // A part of a build that is gone is not kept.
      await cache.keepPart('k2', season, { n: 2 })
      expect(await cache.cachedPart('k2', season)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('another host', () => {
  const store = (over: Partial<import('../host').KeyStore> = {}) => {
    const m = new Map<string, string>()
    return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k), keys: () => [...m.keys()], ...over }
  }
  const other = (over: Partial<import('../host').Host> = {}) => ({ site: 'https://site.test', digest: async (a: string, t: string) => `${a}:${t}`, kept: store(), session: store(), ...over })

  it('takes over storage and digests', async () => {
    mod.setHost(other())
    expect(storage.writeStored('ff:a', '1')).toBe(true)
    expect([storage.readStored('ff:a'), localStorage.length]).toEqual(['1', 0])
    storage.removeStored((k) => k === 'ff:a')
    expect(storage.readStored('ff:a')).toBeNull()
    expect(await cache.digest('x')).toBe('SHA-256:x')
  })

  it('keeps builds as text, and its failures are misses', async () => {
    const builds = store()
    const files = { replies: store(), leagues: store(), builds }
    mod.setHost(other({ files }))
    const made = { n: 1, attached: new Set(['x']) } as never
    await cache.keepPart('k', { what: 'season' }, { n: 2 })
    await cache.keepBuild('k', made)
    await cache.keepPart('k', { what: 'season' }, { n: 2 })
    expect(builds.keys().sort()).toEqual(['k', 'k|season', 'when'])
    expect([await cache.cachedBuild('k'), await cache.cachedPart('k', { what: 'season' }), await cache.cachedBuild('none')]).toEqual([made, { n: 2 }, null])
    // Only the last four, each with its parts.
    vi.useFakeTimers({ toFake: ['Date'] })
    for (const k of ['l', 'm', 'n', 'o']) {
      vi.setSystemTime(Date.now() + 1)
      await cache.keepBuild(k, made)
    }
    vi.useRealTimers()
    expect(builds.keys().sort()).toEqual(['l', 'm', 'n', 'o', 'when'])
    const fails = () => {
      throw new Error('disk')
    }
    mod.setHost(other({ files: { ...files, builds: store({ get: fails, set: fails }) } }))
    await expect(cache.keepBuild('k', { n: 1 } as never)).resolves.toBeUndefined()
    expect(await cache.cachedBuild('k')).toBeNull()
  })
})

it('hashes as the iPhone does', async () => {
  // As ios/Packages/Engine/Tests/EngineTests/EngineTests.swift has them.
  const { fnv1a } = await import('../host')
  expect(['', 'foobar', 'naïve 🏈'].map(fnv1a)).toEqual([2166136261, 3214735720, 527596192])
})
