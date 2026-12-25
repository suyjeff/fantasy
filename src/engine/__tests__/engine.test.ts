import { describe, expect, it } from 'vitest'
import { buildEngine, pack, unpack, type Built } from '../engine'
import { leagueDigest } from '../engineCache'
import { runEngine } from '../engineClient'
import { simulateSeason } from '../seasonBank'
import type { LeagueData } from '@/data/useLeagueData'
import { DEFAULT_MODEL, type ModelConfig } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'

// The model build off the main thread gives the page exactly what building it on the page did: the worker's own code
// path (the build, then pack, a structured clone either way as postMessage makes, then unpack on the page's copy of
// the league) against the page's old in-render build, on the fixture league.

/** The worker's side: its own copy of the league, as postMessage delivers it. */
const viaWorker = (league: LeagueData, runs: ModelConfig[]) => {
  const theirs = structuredClone(league)
  return runs.map((model) => structuredClone(pack(buildEngine(theirs, model), theirs)))
}

/** Functions compared by what they give for every team and week, then left out of the deep comparison. */
const plain = (b: Built, weeks: number[]) => {
  const f = b.models.forecast
  const means = f ? f.simInput.teams.map((t) => weeks.map((w) => [f.mean(t, w), f.simInput.mean(t, w)])) : null
  const out = { ...b, models: { ...b.models, forecast: f ? { ...f, mean: null, simInput: { ...f.simInput, mean: null } } : null } }
  return { out, means }
}

const weeksOf = (d: LeagueData) => [...d.regularWeeks, ...d.futureWeeks, ...d.playoffWeeks]

describe('model build in the worker', () => {
  const league = fixtureData()
  const runs: ModelConfig[] = [DEFAULT_MODEL, { ...DEFAULT_MODEL, halfLife: 6 }]
  const packed = viaWorker(league, runs)

  runs.forEach((model, i) => {
    it(`gives the same build as the page's own (${i ? 'tuned model' : 'as loaded'})`, () => {
      // The page's league: a fresh copy, so nothing the worker did could have touched it.
      const data = fixtureData()
      const got = unpack(structuredClone(packed[i]), data)
      const ref = fixtureData()
      const want = buildEngine(ref, model)
      const weeks = weeksOf(ref)
      const a = plain(got, weeks)
      const b = plain(want, weeks)
      expect(a.means).toEqual(b.means)
      expect(a.out).toEqual(b.out)
      // The forecast's run, rebuilt on the page, plays the same seasons.
      expect(simulateSeason(got.models.forecast!.simInput)).toEqual(want.models.forecast!.sim)
      // The league's own objects are the page's, not copies.
      expect(got.core.teams[0].roster).toBe(data.rosters[0])
      expect(got.models.forecastInput.players).toBe(data.players)
      expect(got.models.forecastInput.pastProjections).toBe(data.pastProjections)
    })
  })

  it('takes the league out of what it sends, and only the forecast functions', () => {
    const p = packed[0]
    expect(p.refs.length).toBeGreaterThan(0)
    expect(p.fns.map((f) => f.join('.')).sort()).toEqual(['models.forecast.mean', 'models.forecast.simInput.mean'])
    // The players map does not cross: the build's copy is a fraction of the league.
    expect(JSON.stringify(p.built).length).toBeLessThan(JSON.stringify(league).length)
  })

  it('refuses what it cannot put back, so the page builds it itself', () => {
    const bad = { ...packed[0], fns: [...packed[0].fns, ['models', 'momentum', 'x']] }
    expect(() => unpack(structuredClone(bad), fixtureData())).toThrow()
    const lost = structuredClone(packed[0])
    lost.refs[0][1] = ['nowhere', 1]
    expect(() => unpack(lost, fixtureData())).toThrow()
  })
})

describe('the build cache key', () => {
  it('is the same for the same league, whatever no model reads, and moves with what one does', async () => {
    const a = fixtureData()
    const key = await leagueDigest(a)
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(await leagueDigest({ ...fixtureData(), loadId: 7, trending: [], warnings: ['x'] })).toBe(key)
    const b = fixtureData()
    b.rosters[0].players = (b.rosters[0].players ?? []).slice(1)
    expect(await leagueDigest(b)).not.toBe(key)
    expect(await leagueDigest({ ...a, odd: new Map() })).toBeNull()
  })
})

describe('without a worker', () => {
  it('builds on the main thread, the same build', async () => {
    expect(typeof Worker).toBe('undefined')
    const loaded = fixtureData()
    const job = runEngine(loaded, DEFAULT_MODEL)
    const got = (await job.done)!
    const weeks = weeksOf(loaded)
    expect(plain(got, weeks).out).toEqual(plain(buildEngine(fixtureData(), DEFAULT_MODEL), weeks).out)
    // Cancelled before it runs: nothing.
    const gone = runEngine(loaded, DEFAULT_MODEL)
    gone.cancel()
    expect(await gone.done).toBeNull()
  })
})
