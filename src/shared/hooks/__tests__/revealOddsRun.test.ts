import { describe, expect, it } from 'vitest'
import { revealOdds } from '../revealOdds'
import { recapSource } from '../useReveal'
import { analyze } from '@/engine/analysis'
import { buildModels } from '@/engine/models'
import { DEFAULT_POWER_WEIGHTS } from '@/engine/power'
import { DEFAULT_MODEL } from '@/engine/war'
import { fixtureData } from '@/__tests__/assistantFixture'

// The reveal's odds run on the shared work queue: a run nobody holds any more stops, and asked for again it picks up
// from the slices it had done and lands on the same odds as a run left alone.
describe("the reveal's odds", () => {
  const setup = () => {
    const data = fixtureData()
    const analysis = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
    const models = buildModels(data, analysis)
    const week = Math.max(...data.regularWeeks)
    const source = recapSource(data, analysis, models, { weights: DEFAULT_POWER_WEIGHTS, model: DEFAULT_MODEL }, week)
    return { data, analysis, models, source }
  }

  it('stops when every holder lets go, and resumes to the same odds', async () => {
    const a = setup()
    const stop = new AbortController()
    const first = revealOdds(a.source, a.data, a.analysis, a.models, { signal: stop.signal })!
    stop.abort()
    expect(await first.done).toBeNull()
    const again = revealOdds(a.source, a.data, a.analysis, a.models, { urgent: true })!
    const odds = await again.done
    const b = setup()
    const alone = await revealOdds(b.source, b.data, b.analysis, b.models, { urgent: true })!.done
    expect(odds).toEqual(alone)
    expect(Object.keys(odds!).length).toBe(a.analysis.teams.length)
    // Done: every later ask reads it at once.
    expect(revealOdds(a.source, a.data, a.analysis, a.models)!.value).toBe(odds)
  }, 60000)

  it('keeps running while one holder still waits', async () => {
    const a = setup()
    const one = new AbortController()
    const p1 = revealOdds(a.source, a.data, a.analysis, a.models, { signal: one.signal })!
    const p2 = revealOdds(a.source, a.data, a.analysis, a.models, { urgent: true })!
    one.abort()
    expect(await p1.done).toBeNull()
    expect(await p2.done).not.toBeNull()
  }, 60000)
})
