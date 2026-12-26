// The bundle's life with one league: jobs a step at a time, what you say of players and trades, live scores, a refresh, and the
// one thing it must never do, which is give away a ranking before it drops.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { host, setHost } from '@/data/host'
import { setKernel } from '@/engine/kernelHost'
import { testKernel } from '@/__tests__/testKernel'
import engine from '..'
import { session } from '../session'
import type { JobSlice, PlayerSlice, PollSlice, PowerSlice, RevealSlice, RosterSlice, SettingsSlice, StandingsSlice, TeamSlice, TradeIdeasSlice, WeekSlice, WhatIfSlice } from '../types'
import { ask, everyScreenNow, openLeague, run } from './openLeague'
import { liveReplies } from './live13'

const before = host
beforeAll(() => void vi.useFakeTimers({ toFake: ['Date'] }))
afterEach(() => vi.unstubAllGlobals())
afterAll(() => {
  vi.useRealTimers()
  setHost(before)
})
const step = (id: string, ms = 0) => JSON.parse(engine.step(id, ms)) as JobSlice
const start = (kind: Parameters<typeof engine.start>[0], arg = {}) => JSON.parse(engine.start(kind, JSON.stringify(arg))) as JobSlice

describe('before the reveal drops', () => {
  /** Week 12's games are over and settled, and it is still an hour short of Tuesday 6 AM Eastern. */
  const early = async () => {
    await openLeague('wk13')
    const { games } = session().data.schedule!
    const last = games!.filter((g) => g.week === 12).map((g) => g.date!).sort().at(-1)!
    vi.setSystemTime(Date.parse(`${last}T10:00:00Z`) + 24 * 3600_000)
    engine.build()
  }

  it('says when, and holds back the ranking and everything told by it', async () => {
    await early()
    const power = ask<PowerSlice>('power')
    expect(power.hold).toMatchObject({ week: 12, drops: 'Tue 6 AM ET' })
    expect([power.rows, power.byElo, power.byForecast]).toEqual([[], [], []])
    expect(ask<StandingsSlice>('standings').rows.map((r) => [r.power, r.schedule.n])).toEqual(Array(12).fill([null, null]))
    expect(ask<TeamSlice>('team', { id: '1' })).toMatchObject({ powerRank: null, power: { n: null } })
    expect(ask<RevealSlice>('reveal', { week: 12 })).toMatchObject({ week: null, teams: [], games: [], awards: [], note: expect.stringContaining('drops Tue 6 AM ET') })
    expect(ask<RevealSlice>('reveal').week).toBe(11)
  }, 30_000)

  it('says the same on every screen whatever the new ranking is', async () => {
    const all = async (mix: boolean) => {
      await early()
      if (mix) {
        const { analysis } = session()
        const n = analysis.power.length
        analysis.power = analysis.power.map((r, i) => ({ ...analysis.power[n - 1 - i], rank: r.rank, score: 99 - i, margin: 77 + i, sos: 88 - i }))
        analysis.powerById = Object.fromEntries(analysis.power.map((r) => [r.rosterId, r]))
      }
      return everyScreenNow()
    }
    const plain = await all(false)
    expect(await all(true)).toEqual(plain)
  }, 60_000)

  it('has it all a minute after', async () => {
    await early()
    vi.setSystemTime(Date.now() + 61 * 60_000)
    engine.build()
    expect(ask<PowerSlice>('power')).toMatchObject({ hold: null, week: 12 })
    expect(ask<PowerSlice>('power').rows).toHaveLength(12)
    expect(ask<RevealSlice>('reveal')).toMatchObject({ week: 12, seen: false })
    engine.sawReveal(12)
    expect(ask<RevealSlice>('reveal').seen).toBe(true)
  }, 30_000)
})

describe('a league open', () => {
  beforeEach(() => openLeague('asgm11').then(() => {}), 30_000)

  it('shows trades as they are found, and ends on the whole list', () => {
    expect(ask<TradeIdeasSlice>('tradeIdeas').search).toBe('none')
    let j = start('trades')
    expect(start('trades').id).toBe(j.id)
    const seen: number[] = []
    while (j.state === 'running') {
      j = step(j.id)
      if (j.changed) seen.push(ask<TradeIdeasSlice>('tradeIdeas').total)
    }
    expect(j).toMatchObject({ state: 'done', error: null, screens: ['tradeIdeas', 'targets'] })
    // Something to look at before the end, from more than one team.
    expect(new Set(seen.slice(0, -1)).size).toBeGreaterThan(2)
    expect(ask<TradeIdeasSlice>('tradeIdeas').search).toBe('done')
    // Asked for again, there is nothing left to do.
    expect(step(start('trades').id)).toMatchObject({ state: 'done', changed: false })
  })

  it('stops a job, and one left behind by a new build', () => {
    const a = start('levers')
    step(a.id)
    expect(JSON.parse(engine.cancel(a.id))).toMatchObject({ state: 'cancelled' })
    expect(step(a.id).state).toBe('cancelled')
    const b = start('levers')
    step(b.id)
    engine.build()
    expect(step(b.id).state).toBe('cancelled')
    expect(ask<WhatIfSlice>('whatIf').games.every((g) => g.swing == null)).toBe(true)
    // The seasons a cancelled job had begun to draw are finished by the next.
    run('levers')
    expect(ask<WhatIfSlice>('whatIf').games.some((g) => g.swing != null)).toBe(true)
  })

  it('answers the same from a host that plays the seasons, two jobs drawing at once', () => {
    const picks = ask<WhatIfSlice>('whatIf').games.slice(0, 2).map((g) => ({ key: g.key, winner: g.b.id }))
    const both = () => {
      const jobs = [start('whatIf', { picks }), start('levers', { picks })]
      while (jobs.some((j) => j.state === 'running')) jobs.forEach((j, i) => j.state === 'running' && (jobs[i] = step(j.id)))
      expect(jobs.map((j) => j.state)).toEqual(['done', 'done'])
      return ask<WhatIfSlice>('whatIf', { picks })
    }
    const ours = both()
    const kernel = testKernel()
    const draw = vi.spyOn(kernel, 'draw')
    engine.setKernel(kernel)
    try {
      engine.build()
      expect(both()).toEqual(ours)
      expect(draw).toHaveBeenCalledTimes(1)
    } finally {
      setKernel(null)
      engine.build()
    }
  })

  it('counts your read on a player where it belongs, and forgets it', () => {
    const { rows } = ask<RosterSlice>('roster')
    const { id } = rows[0].player
    const was = ask<PlayerSlice>('player', { id })
    engine.setRead(JSON.stringify({ player: id, pct: 0.25, scope: 'season' }))
    const now = ask<PlayerSlice>('player', { id })
    expect(now.yours).toMatchObject({ pct: 0.25, scope: 'season' })
    expect(now.yours!.proj.n).toBeCloseTo(was.yours!.proj.n! * 1.25, 4)
    // His projection is ours, whatever you say.
    expect(now.proj).toEqual(was.proj)
    engine.build()
    expect(ask<SettingsSlice>('settings').reads).toHaveLength(1)
    engine.setRead(JSON.stringify({ player: id, pct: 0 }))
    expect(ask<PlayerSlice>('player', { id })).toEqual(was)
  })

  it('moves the odds by your grade of a trade, keeps it, and takes it back', () => {
    run('trades')
    const first = () => ask<TradeIdeasSlice>('tradeIdeas', { ruledOut: true }).cards[0].versions[0]
    const was = first()
    const idea = { partner: was.partner.id, give: was.give.map((p) => p.player.id), get: was.get.map((p) => p.player.id) }
    engine.grade(JSON.stringify({ ...idea, grade: 'no', why: 'untouchable', player: idea.get[0] }))
    expect(first()).toMatchObject({ graded: 'no', ruledOut: true })
    expect(first().odds.index).toBeLessThan(was.odds.index)
    expect(ask<TradeIdeasSlice>('tradeIdeas').cards.flatMap((c) => c.versions).some((v) => v.key === was.key)).toBe(false)
    engine.build()
    expect(ask<SettingsSlice>('settings').grades).toBe(1)
    engine.grade(JSON.stringify(idea))
    run('trades')
    expect(first()).toEqual(was)
  })

  it('says plainly what it was not asked right', () => {
    expect(() => engine.ask('nothing')).toThrow('No screen called nothing.')
    expect(() => ask('team', { id: '99' })).toThrow('No team 99 in this league.')
    expect(() => engine.start('nothing' as 'trades')).toThrow('No job called nothing.')
    expect(ask('player', { id: 'nobody' })).toBeNull()
  })
})

describe('the week as it is played', () => {
  it('takes scores in as they come, and one that failed changes nothing', async () => {
    const data = await openLeague('wk13')
    const on = (w: WeekSlice) => w.playing.filter((p) => p.score.kind === 'live').length
    expect(on(ask<WeekSlice>('week'))).toBe(0)
    const replies = await liveReplies(data)
    vi.setSystemTime(replies.at)
    expect(JSON.parse(engine.live(JSON.stringify(replies)))).toMatchObject({ poll: true, settled: false } satisfies Partial<PollSlice>)
    const live = ask<WeekSlice>('week')
    expect(live).toMatchObject({ phase: 'live', matchup: { started: true, over: false } })
    expect(on(live)).toBeGreaterThan(0)
    engine.live(JSON.stringify({ board: null, schedule: null, stats: null, matchups: null, at: replies.at }))
    expect(ask('week')).toEqual(live)
  }, 30_000)

  it('has nothing to do when nothing has changed', async () => {
    await openLeague('wk13')
    const was = engine.ask('week')
    expect(JSON.parse(await engine.refresh())).toEqual({ change: 'none' })
    expect(engine.ask('week')).toBe(was)
  }, 30_000)
})
