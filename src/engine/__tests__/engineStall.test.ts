import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_MODEL } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'

// A worker that goes silent is replaced and its build made on the main thread, but only a second hang keeps builds
// there for the visit; a worker that keeps saying it is working is never given up on, however long it takes.

class Silent {
  static made = 0
  static last: Silent | null = null
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: (() => void) | null = null
  onmessageerror: (() => void) | null = null
  terminated = false
  constructor() {
    Silent.made++
    Silent.last = this
  }
  postMessage() {}
  terminate() {
    this.terminated = true
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

const load = async () => {
  Silent.made = 0
  vi.stubGlobal('Worker', Silent)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] })
  return import('../engineClient')
}

describe('a silent worker', () => {
  it('is replaced after a long silence, and only two hangs keep builds on the main thread', async () => {
    const { runEngine } = await load()
    const league = fixtureData()
    const first = runEngine(league, league, {}, DEFAULT_MODEL)
    expect(Silent.made).toBe(1)
    await vi.advanceTimersByTimeAsync(14000)
    let landed = false
    void first.done.then(() => (landed = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(landed).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await first.done).not.toBeNull()

    // Not given up for good: the next build gets a new worker.
    const second = runEngine(league, league, {}, DEFAULT_MODEL)
    expect(Silent.made).toBe(2)
    await vi.advanceTimersByTimeAsync(16000)
    expect(await second.done).not.toBeNull()

    // Two hangs: the main thread from here on.
    const third = runEngine(league, league, {}, DEFAULT_MODEL)
    expect(Silent.made).toBe(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(await third.done).not.toBeNull()
  })

  it('is not given up on while it says it is working', async () => {
    const { runEngine } = await load()
    const league = fixtureData()
    const job = runEngine(league, league, {}, DEFAULT_MODEL)
    let landed = false
    void job.done.then(() => (landed = true))
    // Twenty seconds of progress pings, one a second.
    for (let i = 0; i < 20; i++) {
      await vi.advanceTimersByTimeAsync(1000)
      Silent.last!.onmessage!({ data: { type: 'alive' } } as MessageEvent)
    }
    expect(landed).toBe(false)
    expect(Silent.made).toBe(1)
    expect(Silent.last!.terminated).toBe(false)
    job.cancel()
  })
})
