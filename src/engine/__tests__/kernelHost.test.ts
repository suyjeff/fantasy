import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testKernel } from '@/__tests__/testKernel'
import { lockKey, type Forecast, type SimInput } from '../forecast'
import { setKernel } from '../kernelHost'
import { bankFor } from '../playoffOdds'
import { bankSteps, drawSteps, leverSteps, newBank, playOne, reachSteps, releaseBank, seasonSteps, simulateSeason } from '../seasonBank'
import { runSteps } from '../simRunner'
import { drain } from '../trades'

// Ten teams with uneven ids, three weeks left, six in the playoffs: two byes, and halves in the standings.
const teams = [3, 1, 12, 7, 20, 5, 9, 2, 15, 4]
const schedule = [12, 13, 14].flatMap((week, w) => teams.slice(0, 5).map((a, i) => ({ week, a, b: teams[5 + ((i + w) % 5)] })))
const [g0, g1, , g3] = schedule
const base: SimInput = {
  teams,
  record: Object.fromEntries(teams.map((t, i) => [t, { wins: 7 - (i >> 1), losses: 4, ties: i % 3 === 0 ? 1 : 0, pf: 1200.35 - i * 7.7 }])),
  schedule,
  playoffWeeks: [15, 16, 17],
  playoffTeams: 6,
  mean: (t, w) => 118 + ((t * 7) % 13) + (w % 2) * 1.3,
  sigma: 21.7,
  tau: 6.4,
  weeksLeft: 3,
  sims: 300,
  seed: 20240917,
}
const divisions = Object.fromEntries(teams.map((t, i) => [t, 10 + (i % 3)]))
const { [teams[9]]: _none, ...someDivisions } = divisions
const locks = { [lockKey(g0)]: g0.b, [lockKey(g3)]: g3.a }
const cases: Record<string, Partial<SimInput>> = {
  'byes and ties': {},
  'no byes': { playoffTeams: 4 },
  divisions: { divisions },
  'a team in no division': { divisions: someDivisions },
  'median games': { median: true },
  'two-week rounds': { playoffRounds: [[15], [16, 17], []] },
  'locked results': { locks },
  'all of it': { divisions, median: true, playoffRounds: [[15, 16], [17], [18, 19]], locks },
  'a high seed, further along the stream': { seed: 0xfedcba98, from: 5000 },
  'the season over': { schedule: [], weeksLeft: 0 },
  'no playoffs': { playoffTeams: 0 },
  'a team with no record': { record: {} },
}

/** Every answer the app asks the seasons for. */
const answers = (input: SimInput) => {
  const b = drain(drawSteps(newBank({ ...input, locks: undefined })))
  const out = {
    runs: [null, ...teams.slice(0, 3), 99].map((me) => drain(bankSteps(b, input, me))),
    picked: drain(bankSteps(b, { ...input, locks: { ...input.locks, [lockKey(g1)]: g1.a }, sigma: 30, tau: 0 }, 7)),
    levers: [b.sims, 120, 1e4].flatMap((sims) => [7, 4, 99].map((me) => drain(leverSteps(b, input, me, sims)))),
    reach: drain(reachSteps(b, input)),
    sim: simulateSeason(input),
    one: playOne(input, 17).sc,
  }
  releaseBank(b)
  return out
}
const forecast = (simInput: SimInput) => ({ simInput, nextWeek: schedule.slice(0, 5) }) as unknown as Forecast

describe('seasons played by a host', () => {
  let host = testKernel()
  beforeEach(() => void (host = testKernel()))
  afterEach(() => setKernel(null))

  it.each(Object.entries(cases))('come out the same: %s', (_, extra) => {
    const input = { ...base, ...extra }
    const want = answers(input)
    const asked = (['draw', 'play', 'levers', 'reach', 'sim'] as const).map((k) => vi.spyOn(host, k))
    setKernel(host)
    expect(answers(input)).toEqual(want)
    for (const f of asked) expect(f).toHaveBeenCalled()
    expect(host.held.size).toBe(0)
  })

  it('stay on the host, and are released when done with', () => {
    const want = drain(seasonSteps(forecast(base)))
    setKernel(host)
    const b = drain(drawSteps(newBank(base)))
    expect([b.level, b.game, b.playoff].map((x) => x.length)).toEqual([0, 0, 0])
    drain(drawSteps(b))
    expect(host.held.size).toBe(1)
    releaseBank(b)
    releaseBank(b)
    expect(() => drain(bankSteps(b, base))).toThrow('release')
    expect(drain(seasonSteps(forecast(base)))).toEqual(want)
    expect(host.held.size).toBe(0)
  })

  it('are released when their job is dropped, or a newer forecast replaces theirs', async () => {
    setKernel(host)
    const steps = seasonSteps(forecast(base))
    for (let i = 0; i < 3; i++) steps.next()
    expect(host.held.size).toBe(1)
    await runSteps(steps, { signal: AbortSignal.abort() }).done
    expect(host.held.size).toBe(0)
    await bankFor(forecast({ ...base }), true).ready
    await bankFor(forecast({ ...base, sigma: 20 }), true).ready
    expect(host.held.size).toBe(1)
  })
})
