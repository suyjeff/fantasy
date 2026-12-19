import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// src/data/idbCache writes what is queued a turn at a time: a turn stops once it has spent about 8ms copying payloads, and a
// large payload is written in a turn of its own. Against a stand-in database that records each transaction's puts and
// charges each put's copy to the clock.

type Store = Map<string, unknown>
const later = (f: () => void) => void Promise.resolve().then(f)

const fakeDb = (turns: string[][], cost: (v: unknown) => number, clock: { t: number }) => {
  const stores: Record<string, Store> = { data: new Map(), meta: new Map() }
  const store = (name: string, puts: string[]) => ({
    put(v: unknown, k: string) {
      if (name === 'data') {
        puts.push(k)
        clock.t += cost(v)
      }
      stores[name].set(k, v)
    },
    getKey(k: string) {
      const req: { result?: unknown; onsuccess?: () => void } = {}
      later(() => {
        req.result = stores[name].has(k) ? k : undefined
        req.onsuccess?.()
      })
      return req
    },
    getAllKeys() {
      const req: { result?: unknown[] } = {}
      req.result = [...stores[name].keys()]
      return req
    },
    getAll() {
      const req: { result?: unknown[]; onsuccess?: () => void } = {}
      later(() => {
        req.result = [...stores[name].values()]
        req.onsuccess?.()
      })
      return req
    },
    createIndex() {},
  })
  const db = {
    objectStoreNames: [] as string[],
    createObjectStore: (n: string) => store(n, []),
    deleteObjectStore() {},
    transaction() {
      const puts: string[] = []
      turns.push(puts)
      return { objectStore: (n: string) => store(n, puts) }
    },
  }
  return {
    stores,
    open: () => {
      const req: { result?: unknown; onupgradeneeded?: () => void; onsuccess?: () => void } = {}
      later(() => {
        req.result = db
        req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req
    },
  }
}

describe('writes to the cache database', () => {
  const idle: (() => void)[] = []
  const clock = { t: 0 }
  beforeEach(() => {
    idle.length = 0
    clock.t = 0
    vi.resetModules()
    vi.stubGlobal('requestIdleCallback', (cb: () => void) => idle.push(cb))
    vi.stubGlobal('cancelIdleCallback', () => {})
    vi.spyOn(performance, 'now').mockImplementation(() => clock.t)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const flushTurns = async () => {
    // Each idle callback is one turn; let its awaits settle before the next.
    for (let i = 0; i < 20 && idle.length; i++) {
      idle.shift()!()
      for (let j = 0; j < 5; j++) await Promise.resolve()
    }
  }

  it('spreads a load of writes over turns of about 8ms, a large payload alone in its turn, the latest write for a key last', async () => {
    const turns: string[][] = []
    const fake = fakeDb(turns, (v) => ((v as { big?: boolean }).big ? 30 : 3), clock)
    vi.stubGlobal('indexedDB', { open: fake.open })
    const idb = await import('../idbCache')
    const small = (k: string, n = 1) => idb.idbSet(k, { t: 1, f: '100:x' }, { n })
    const big = (k: string) => idb.idbSet(k, { t: 1, f: '600000:y' }, { big: true })
    small('s1')
    small('s2')
    big('B1')
    small('s3')
    small('s4')
    small('s5')
    big('B2')
    small('s6')
    // Written again while it waits: keeps its place, with the newer payload.
    small('s3', 2)
    await flushTurns()
    expect(turns).toEqual([['s1', 's2'], ['B1'], ['s3', 's4', 's5'], ['B2'], ['s6']])
    expect(fake.stores.data.get('s3')).toEqual({ n: 2 })
  })
})
