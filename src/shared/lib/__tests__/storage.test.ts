// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetAll, readJson, readStored } from '../storage'

// A localStorage with a quota, in characters (keys included), like a browser's.
const fakeStorage = (quota: number) => {
  const m = new Map<string, string>()
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0)
  return {
    get length() {
      return m.size
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (used() - (m.has(k) ? k.length + m.get(k)!.length : 0) + k.length + v.length > quota) throw new DOMException('full', 'QuotaExceededError')
      m.set(k, v)
    },
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  }
}

const entry = (t: number, size: number) => JSON.stringify({ t, data: 'x'.repeat(size) })

describe('storage within its quota', () => {
  let store: ReturnType<typeof fakeStorage>
  let mod: typeof import('../storage')
  beforeEach(async () => {
    vi.resetModules()
    store = fakeStorage(5_000_000)
    vi.stubGlobal('window', { localStorage: store })
    mod = await import('../storage')
  })
  afterEach(() => vi.unstubAllGlobals())

  it('makes room for a mark that must stick by dropping the cache an older page left there', () => {
    // Filled to the brim before this page kept a budget.
    for (let i = 0; i < 9; i++) store.setItem(`ff:v3:week${i}`, entry(1000 + i, 550_000))
    let used = 0
    for (let i = 0; i < store.length; i++) used += store.key(i)!.length + store.getItem(store.key(i)!)!.length
    store.setItem('ff:v3:pad', entry(2000, 5_000_000 - used - 'ff:v3:pad'.length - entry(2000, 0).length))
    expect(() => store.setItem('ff:reveal:L:2026:7', '1')).toThrow()
    expect(mod.writeStored('ff:reveal:L:2026:7', '1')).toBe(true)
    expect(store.getItem('ff:reveal:L:2026:7')).toBe('1')
    for (let i = 0; i < store.length; i++) expect(store.key(i)).not.toMatch(/^ff:v\d+:/)
  })
})

describe('reading', () => {
  it('answers nothing kept, a value that does not parse and blocked storage with the fallback', () => {
    localStorage.clear()
    expect(readStored('ff:x')).toBeNull()
    expect(readJson('ff:x', { a: 1 })).toEqual({ a: 1 })
    localStorage.setItem('ff:x', '{oops')
    expect(readJson('ff:x', [])).toEqual([])
    localStorage.setItem('ff:x', '[2]')
    expect(readJson('ff:x', [])).toEqual([2])
    const blocked = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('blocked')
    })
    expect(readStored('ff:x')).toBeNull()
    expect(readJson('ff:x', [])).toEqual([])
    blocked.mockRestore()
  })
})

describe('starting over', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('drops the cached data as well as the settings, and nothing that is not the app\'s', async () => {
    localStorage.clear()
    localStorage.setItem('ff:prefs', '1')
    localStorage.setItem('other', '1')
    const dbs = new Set(['ff-cache', 'ff-engine', 'ff-league', 'someone-else'])
    vi.stubGlobal('indexedDB', {
      databases: async () => [...dbs].map((name) => ({ name })),
      deleteDatabase: (name: string) => {
        const req: { onsuccess?: () => void } = {}
        setTimeout(() => {
          dbs.delete(name)
          req.onsuccess?.()
        })
        return req
      },
    })
    await forgetAll()
    expect([...dbs]).toEqual(['someone-else'])
    expect(Object.keys(localStorage)).toEqual(['other'])
  })
})
