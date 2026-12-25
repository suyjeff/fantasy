import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { analyze } from '../analysis'
import { createBuilder, pack } from '../engine'
import { digest, inputsOf, leagueDigest } from '../engineCache'
import type { EngineIn, EngineOut } from '../engineClient'
import { tradeLeverage, weekStakes } from '@/__tests__/odds'
import { leverageSteps } from '../forecast'
import { DEFAULT_POWER_WEIGHTS } from '../power'
import { searchTrades } from '../search'
import { drawSteps, newBank, reachSteps, seasonSteps } from '../seasonBank'
import { strengthBefore } from '../strength'
import { tradeSteps } from '../tradeBase'
import { DEFAULT_TRADE_CONFIG, SUGGESTED_TRADE_CONFIG } from '../trades'
import { DEFAULT_MODEL } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'
import { fakeIdb } from '@/__tests__/fakeIdb'

// What the engine's worker works out from a build it holds, against the page's own way of getting the same numbers; the
// worker's side of an ask, and the page's when a league is opened whole from the last visit.

const drain = <T>(g: Generator<unknown, T>): T => {
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}
const data = fixtureData()
const built = createBuilder()(data, {}, DEFAULT_MODEL)
const f = built.models.forecast!
const config = { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG }
const [me, them] = built.core.teams
const trade = { me: me.rosterId, partner: them.rosterId, myRoster: [...me.players.slice(1), them.players[0]], theirRoster: [...them.players.slice(1), me.players[0]] }

describe('worked out from a build', () => {
  it("gives the season's stakes and round odds the page's own runs give", () => {
    const read = drain(seasonSteps(f))
    expect(read.stakes).toEqual(weekStakes(f))
    const b = newBank(f.simInput)
    drain(drawSteps(b))
    expect(read.reach).toEqual(drain(reachSteps(b, f.simInput)))
  })

  it('finds the trades the page finds', () => {
    expect(drain(tradeSteps(data, built.core, config))).toEqual(searchTrades(data, built.core, config).ideas)
  })

  it("gives a trade's effect on the odds, whole", () => {
    expect(drain(leverageSteps(built.models.forecastInput, f, trade))).toEqual(tradeLeverage(built.models.forecastInput, f, trade))
  })
})

describe('the worker', () => {
  let db: ReturnType<typeof fakeIdb>
  let out: EngineOut[]
  let scope: { onmessage: ((e: { data: EngineIn }) => void) | null; postMessage: (m: EngineOut) => void; location: { href: string } }
  const send = (m: EngineIn) => scope.onmessage!({ data: structuredClone(m) })
  const answer = async (id: number) => {
    await vi.waitFor(() => expect(out.some((m) => (m.type === 'answer' || m.type === 'done') && m.id === id)).toBe(true), { timeout: 20000, interval: 5 })
    return out.find((m) => (m.type === 'answer' || m.type === 'done') && m.id === id)!
  }
  beforeEach(async () => {
    vi.resetModules()
    db = fakeIdb()
    out = []
    scope = { onmessage: null, postMessage: (m) => void out.push(structuredClone(m)), location: { href: 'worker.js' } }
    vi.stubGlobal('self', scope)
    for (const [k, v] of Object.entries(db.globals)) vi.stubGlobal(k, v)
    await import('../engine.worker')
  })
  afterEach(() => vi.unstubAllGlobals())

  it("answers a changed search before the trades' odds waiting, and nothing for a build since replaced", async () => {
    send({ type: 'league', key: 1, data })
    const inputs = { key: 1, live: {}, model: DEFAULT_MODEL }
    for (const id of [5, 6, 7]) send({ type: 'ask', id, ...inputs, want: { what: 'leverage', trade } })
    send({ type: 'ask', id: 8, ...inputs, want: { what: 'trades', config } })
    await answer(7)
    expect(out.filter((m) => m.type === 'answer').map((m) => m.id)).toEqual([5, 8, 6, 7])
    send({ type: 'run', id: 9, key: 1, live: {}, model: { ...DEFAULT_MODEL, halfLife: DEFAULT_MODEL.halfLife + 1 } })
    await answer(9)
    send({ type: 'ask', id: 10, ...inputs, want: { what: 'leverage', trade } })
    expect(await answer(10)).toMatchObject({ value: undefined })
  })

  it('answers in the order it was asked, and not at all what was dropped', async () => {
    send({ type: 'league', key: 1, data })
    const inputs = { key: 1, live: {}, model: DEFAULT_MODEL }
    send({ type: 'ask', id: 5, ...inputs, want: { what: 'leverage', trade } })
    send({ type: 'ask', id: 6, ...inputs, want: { what: 'trades', config } })
    send({ type: 'ask', id: 7, ...inputs, want: { what: 'season' } })
    send({ type: 'drop', id: 6 })
    expect(await answer(7)).toMatchObject({ value: structuredClone(drain(seasonSteps(f))) })
    expect(await answer(5)).toMatchObject({ value: tradeLeverage(built.models.forecastInput, f, trade) })
    expect(out.filter((m) => m.type === 'answer').map((m) => m.id)).toEqual([5, 7])
  })

  it('answers with no value for a league it does not hold', async () => {
    send({ type: 'ask', id: 5, key: 9, live: {}, model: DEFAULT_MODEL, want: { what: 'season' } })
    expect(await answer(5)).toMatchObject({ value: undefined })
  })

  it("saves the next visit's league with its build and what every visit asks of it", async () => {
    send({ type: 'ready', league: 'one', v: 'v1', uses: [['a', '1:x', 5]], data, live: {}, model: DEFAULT_MODEL })
    await vi.waitFor(() => expect(db.store('ff-league', 'about').size).toBe(1), { timeout: 20000, interval: 5 })
    const about = db.store('ff-league', 'about').get('one') as { build: { inputs: string; key: string } }
    expect(about.build.inputs).toBe(inputsOf({}, DEFAULT_MODEL))
    expect(about.build.key).toBe(await digest(`${await leagueDigest(data)}|${about.build.inputs}|worker.js`))
    expect(db.store('ff-league', 'body').get('one')).toMatchObject({ league: structuredClone(data) })
    // Under the keys the page looks for them by.
    const cache = await import('../engineCache')
    expect(await cache.cachedPart(about.build.key, { what: 'season' })).toEqual(structuredClone(drain(seasonSteps(f))))
    expect(await cache.cachedPart(about.build.key, { what: 'trades', config })).toEqual(structuredClone(searchTrades(data, built.core, config).ideas))
  })
})

describe('a league opened whole', () => {
  const posted: EngineIn[] = []
  class Quiet {
    onmessage = null
    postMessage(m: EngineIn) {
      posted.push(m)
    }
    terminate() {}
  }
  beforeEach(() => {
    posted.length = 0
    vi.resetModules()
    vi.stubGlobal('Worker', Quiet)
    for (const [k, v] of Object.entries(fakeIdb().globals)) vi.stubGlobal(k, v)
  })
  afterEach(() => vi.unstubAllGlobals())

  const kept = async () => {
    const cache = await import('../engineCache')
    const strength = { key: 'x', value: null }
    await cache.keepBuild('k', structuredClone(pack({ core: built.core, history: built.history, models: built.models, strength }, built.data)))
    return import('../engineClient')
  }

  it('is drawn from the build kept with it, with nothing asked of the worker', async () => {
    const { openLeague, runEngine } = await kept()
    openLeague(data, 'one', { build: { inputs: inputsOf({}, DEFAULT_MODEL), key: 'k' }, body: 'b' })
    const got = await runEngine(data, data, {}, DEFAULT_MODEL).done
    expect(got!.models.forecast!.sim).toEqual(f.sim)
    expect(got!.core.power).toEqual(built.core.power)
    expect(posted).toEqual([])
  })

  it('is built when its nudges have moved since', async () => {
    const { openLeague, runEngine } = await kept()
    openLeague(data, 'one', { build: { inputs: 'older', key: 'k' }, body: 'b' })
    void runEngine(data, data, {}, DEFAULT_MODEL)
    expect(posted.map((m) => m.type)).toEqual(['league', 'run'])
  })

  it('is built when its build is gone', async () => {
    const { openLeague, runEngine } = await kept()
    openLeague(data, 'one', { build: { inputs: inputsOf({}, DEFAULT_MODEL), key: 'gone' }, body: 'b' })
    void runEngine(data, data, {}, DEFAULT_MODEL)
    await vi.waitFor(() => expect(posted.map((m) => m.type)).toEqual(['league', 'run']))
  })
})

describe('strength going into a week', () => {
  it('is worked out once for a build, whatever the power weights', () => {
    const core = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
    const week = Math.max(...data.regularWeeks)
    const first = strengthBefore(data, core, DEFAULT_MODEL, week)
    expect(first).not.toBeNull()
    expect(strengthBefore(data, { ...core, power: [] }, DEFAULT_MODEL, week)).toBe(first)
  })
})
