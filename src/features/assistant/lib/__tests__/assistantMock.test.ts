import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runTurn } from '..'
import type { AsgmCard, AsgmEvent } from '../types'
import { fixtureLeague } from '@/__tests__/assistantFixture'

const run = async (text: string, signal = new AbortController().signal) => {
  const events: AsgmEvent[] = []
  let over = false
  const turn = runTurn({ history: [], text, league: fixtureLeague(), provider: 'mock' }, (e) => events.push(e), signal).finally(() => (over = true))
  while (!over) await vi.advanceTimersByTimeAsync(100)
  await turn
  return events
}

// The mock writes at a reader's pace: its pauses pass at once here.
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('mock provider', () => {
  const kinds = (events: AsgmEvent[]) => events.flatMap((e) => (e.type === 'card' ? [e.card] : []))

  it('previews every card kind with real ids, actions, text and done', async () => {
    const lg = fixtureLeague()
    const events = await run('!cards')
    expect(kinds(events).map((c) => c.kind).sort()).toEqual(['compare', 'lineup', 'odds', 'players', 'trade', 'waivers'])
    expect(kinds(events).some((c) => c.full)).toBe(false)
    expect(kinds(await run('!cards full')).every((c) => c.full)).toBe(true)
    const steps = events.filter((e) => e.type === 'step')
    expect(steps.filter((s) => s.type === 'step' && s.status === 'running').length).toBe(steps.filter((s) => s.type === 'step' && s.status === 'done').length)
    for (const e of events) if (e.type === 'card' && e.card.kind === 'players') for (const r of e.card.rows) expect(lg.data.players[r.id]).toBeTruthy()
    expect(events.some((e) => e.type === 'action' && e.action.kind === 'openTrade')).toBe(true)
    const text = events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('')
    expect(text).toMatch(/^Start /)
    expect(events[events.length - 1]).toMatchObject({ type: 'done', provider: 'mock' })
  }, 30_000)

  it('answers a question with the one card it asks about, under the answer', async () => {
    const start = await run('Who should I start?')
    expect(kinds(start).map((c) => c.kind)).toEqual(['lineup'])
    expect(start.findIndex((e) => e.type === 'card')).toBeGreaterThan(start.findLastIndex((e) => e.type === 'text'))
    // One team's playoff path: one compact odds card, pointed at that team; no roster, no lineup.
    const path = kinds(await run('Fourth & Long playoff path'))
    expect(path.map((c) => c.kind)).toEqual(['odds'])
    const odds = path[0] as Extract<AsgmCard, { kind: 'odds' }>
    expect(odds.full).toBeUndefined()
    expect(odds.focus).toEqual([4])
    expect(odds.rows.length).toBe(fixtureLeague().analysis.teams.length)
    // The whole table when it is asked for.
    expect(kinds(await run("Show me everyone's playoff odds"))[0]).toMatchObject({ kind: 'odds', full: true })
    // A question with no card in it gets none.
    expect(kinds(await run('Write me a poem about the stock market.'))).toEqual([])
  }, 30_000)

  it('ends in a forced error', async () => {
    const events = await run('!quota please')
    expect(events[events.length - 1]).toMatchObject({ type: 'error', code: 'quota' })
    const rate = await run('!rate')
    expect(rate[rate.length - 1]).toMatchObject({ type: 'error', code: 'rate' })
  }, 30_000)

  it('stops when aborted', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 400)
    const events = await run('Who should I start?', ac.signal)
    expect(events[events.length - 1]).toMatchObject({ type: 'error', code: 'aborted' })
  }, 30_000)
})
