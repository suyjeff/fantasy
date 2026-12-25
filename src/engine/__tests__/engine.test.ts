import { describe, expect, it } from 'vitest'
import { applyAdjustments, type Adjustments } from '../adjust'
import { createBuilder, pack, unpack, type Built } from '../engine'
import { leagueDigest } from '../engineCache'
import { runEngine } from '../engineClient'
import { simulateSeason } from '../seasonBank'
import type { LeagueData } from '@/data/useLeagueData'
import { DEFAULT_MODEL, type ModelConfig } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'

// The model build off the main thread gives the page exactly what building it on the page did: the worker's own code
// path (its builder, then pack, a structured clone either way as postMessage makes, then unpack on the page's copy of
// the league) against the page's old in-render build, on the fixture league.

/** The worker's side: its own copy of the league, as postMessage delivers it, and the builder it keeps. */
const viaWorker = (league: LeagueData, runs: { live: Adjustments; model: ModelConfig }[]) => {
  const theirs = structuredClone(league)
  const run = createBuilder()
  return runs.map(({ live, model }) => {
    const { data, core, history, models } = run(theirs, live, model)
    return structuredClone(pack({ core, history, models }, data))
  })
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
  const starter = (league.rosters[0].starters ?? []).find((id) => league.horizon.some((h) => h.pts[id] > 0))!
  const week = league.horizon[0].week
  const nudge: Adjustments = { [starter]: { pct: -0.4, scope: 'season', week } }
  const tuned: ModelConfig = { ...DEFAULT_MODEL, halfLife: 6, riskAversion: 0.5 }
  const runs = [
    { live: {}, model: DEFAULT_MODEL },
    { live: nudge, model: DEFAULT_MODEL },
    { live: nudge, model: tuned },
  ]
  const packed = viaWorker(league, runs)

  runs.forEach(({ live, model }, i) => {
    it(`gives the same build as the page's own (${i ? (i === 1 ? 'a nudge' : 'a nudge, tuned model') : 'as loaded'})`, () => {
      // The page's league and its nudged copy: a fresh copy, so nothing the worker did could have touched it.
      const mine = fixtureData()
      const data = applyAdjustments(mine, live)
      const got = unpack(structuredClone(packed[i]), data)
      const ref = fixtureData()
      const { core, history, models } = createBuilder()(ref, live, model)
      const want = { core, history, models }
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
    const job = runEngine(loaded, loaded, {}, DEFAULT_MODEL)
    const got = (await job.done)!
    const { core, history, models } = createBuilder()(fixtureData(), {}, DEFAULT_MODEL)
    const weeks = weeksOf(loaded)
    expect(plain(got, weeks).out).toEqual(plain({ core, history, models }, weeks).out)
    // Cancelled before it runs: nothing.
    const gone = runEngine(loaded, loaded, {}, DEFAULT_MODEL)
    gone.cancel()
    expect(await gone.done).toBeNull()
  })
})
