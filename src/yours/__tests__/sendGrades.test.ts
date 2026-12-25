// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ideaKey, type Grades } from '../grades'
import { sharingOn } from '@/data/worker'
import { hashKey, pending, shareGrades } from '../sendGrades'
import type { TradeIdea } from '@/engine/trades'
import { idea } from '@/__tests__/builders'

const grade = (i: TradeIdea, extra: Partial<Grades[string]> = {}): Grades => ({
  [ideaKey(i)]: { partnerId: i.partnerId, give: i.give, get: i.get, grade: 'no', x: 0.5, ask: 0, at: 1, ...extra },
})

describe('sending grades', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('does nothing at all when no worker is configured', async () => {
    vi.stubEnv('VITE_FF_GRADES_URL', '')
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect(sharingOn()).toBe(false)
    shareGrades('123', grade(idea(2, ['a'], ['b'])))
    await vi.advanceTimersByTimeAsync(5000)
    expect(f).not.toHaveBeenCalled()
  })

  it('pending sends new and changed grades and removals, with no player names or deal contents', () => {
    const i = idea(2, ['a'], ['b'])
    const g = grade(i, { why: 'untouchable', player: 'b' })
    const { send, remove } = pending(g, { gone: 1 })
    expect(remove).toEqual(['gone'])
    expect(send).toHaveLength(1)
    expect(send[0]).toMatchObject({ partnerId: 2, grade: 'no', why: 'untouchable', player: 'b' })
    expect(JSON.stringify(send)).not.toContain('a>b')
    expect(send[0].key).toBe(hashKey(ideaKey(i)))
    // The read version a grade was taken on goes with it, so the worker maps it as the app does; none is sent without one.
    expect(send[0]).not.toHaveProperty('m')
    expect(pending(grade(i, { m: 2 }), {}).send[0]).toMatchObject({ m: 2 })
    // Already sent at this time: nothing to do.
    expect(pending(g, { [hashKey(ideaKey(i))]: 1 })).toEqual({ send: [], remove: [] })
  })

  it('posts after a pause, once, with a stable client id, and remembers what it sent', async () => {
    vi.stubEnv('VITE_FF_GRADES_URL', 'https://example.workers.dev/')
    const f = vi.fn(async () => ({ ok: true }) as Response)
    vi.stubGlobal('fetch', f)
    const g = grade(idea(2, ['a'], ['b']))
    shareGrades('123', {})
    shareGrades('123', g)
    await vi.advanceTimersByTimeAsync(2000)
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://example.workers.dev/grades')
    const body = JSON.parse(init.body as string)
    expect(body.league).toBe('123')
    expect(body.client).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    expect(body.grades).toHaveLength(1)
    // Saving again with nothing new sends nothing.
    shareGrades('123', g)
    await vi.advanceTimersByTimeAsync(2000)
    expect(f).toHaveBeenCalledTimes(1)
    // Un-grading sends a removal under the same client id.
    shareGrades('123', {})
    await vi.advanceTimersByTimeAsync(2000)
    expect(f).toHaveBeenCalledTimes(2)
    const second = JSON.parse((f.mock.calls[1] as unknown as [string, RequestInit])[1].body as string)
    expect(second.client).toBe(body.client)
    expect(second.remove).toEqual([body.grades[0].key])
  })

  it('keeps unsent grades for next time when the worker is down', async () => {
    vi.stubEnv('VITE_FF_GRADES_URL', 'https://example.workers.dev')
    const f = vi.fn(async () => {
      throw new Error('offline')
    })
    vi.stubGlobal('fetch', f)
    const g = grade(idea(2, ['a'], ['b']))
    shareGrades('123', g)
    await vi.advanceTimersByTimeAsync(2000)
    expect(f).toHaveBeenCalledTimes(1)
    shareGrades('123', g)
    await vi.advanceTimersByTimeAsync(2000)
    expect(f).toHaveBeenCalledTimes(2)
  })
})
