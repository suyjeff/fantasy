// The bundle's life with one league: jobs a step at a time, what you say of players and trades, live scores, a refresh, and the
// one thing it must never do, which is give away a ranking before it drops.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { RECORDINGS, type Recording } from '../../../scripts/golden/recordings'
import { host, setHost } from '@/data/host'
import { clearFantasyCache } from '@/data/sleeper'
import { setKernel } from '@/engine/kernelHost'
import { testKernel } from '@/__tests__/testKernel'
import engine from '..'
import { newMemo } from '@/engine/liveSlate'
import { winText } from '@/engine/matchupRead'
import { session, setLive } from '../session'
import { loadAdjustments, readFactor, saveAdjustments } from '@/yours/reads'
import { fmt } from '@/shared/lib/format'
import type { JobSlice, LineupSlice, MatchupSlice, PlayerSlice, PollSlice, PowerSlice, RaceSlice, RefreshSlice, RevealSlice, RosterSlice, SettingsSlice, StandingsSlice, TeamSlice, TradeIdeasSlice, WeekSlice, WhatIfSlice } from '../types'
import type { TradeIdea } from '@/engine/trades'
import { memoryHost } from './everyScreen'
import { ask, everyScreenNow, openLeague, run } from './openLeague'
import { liveReplies, sendLive } from './live13'

/** Set, a trade search finds these and fails in the same step. */
const lost = vi.hoisted(() => ({ ideas: null as unknown }))
vi.mock('@/engine/tradeBase', async (original) => {
  const real = await original<typeof import('@/engine/tradeBase')>()
  const tradeSteps: typeof real.tradeSteps = function* (...a) {
    if (!lost.ideas) return yield* real.tradeSteps(...a)
    a[3]?.(lost.ideas as TradeIdea[])
    throw new Error('lost')
  }
  return { ...real, tradeSteps }
})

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
    expect(ask<StandingsSlice>('standings').rows.map((r) => r.power)).toEqual(Array(12).fill(null))
    expect(ask<TeamSlice>('team', { id: '1' })).toMatchObject({ powerRank: null })
    expect(ask<RevealSlice>('reveal', { week: 12 })).toMatchObject({ week: null, teams: [], games: [], awards: [], note: expect.stringContaining('comes out Tue 6 AM ET') })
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

  // As the web's Power page does ("held until the reveal"). The app's race is drawn in its standings, so it holds them too; Week and matchups show them all week.
  it('says nothing of the new playoff odds where the ranking would be', async () => {
    await early()
    const all = () => [ask('power'), ask('standings'), ask('race'), ...session().analysis.teams.map((t) => ask('team', { id: String(t.rosterId) }))]
    expect(ask<StandingsSlice>('standings').rows.map((r) => r.playoffs)).toEqual(Array(12).fill({ n: null, text: '–' }))
    expect(ask<TeamSlice>('team', { id: '1' })).toMatchObject({ playoffs: { n: null }, title: { n: null } })
    const plain = all()
    const { sim } = session().models.forecast!
    for (const x of Object.values(sim)) Object.assign(x, { playoffs: 0.123, title: 0.045, bye: 0.067, final: 0.089, clinch: null })
    session().memo.clear()
    expect(all()).toEqual(plain)
    expect(ask<RaceSlice>('race').rows.map((r) => [r.playoffs.n, r.title.n, r.status])).toEqual(Array(12).fill([null, null, null]))
  }, 30_000)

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
  /** How many trades the search has come up with. */
  const found = () => ask<TradeIdeasSlice>('tradeIdeas').partners.reduce((n, p) => n + p.count, 0)
  beforeEach(() => openLeague('asgm11').then(() => {}), 30_000)

  it('shows trades as they are found, and ends on the whole list', () => {
    expect(ask<TradeIdeasSlice>('tradeIdeas').search).toBe('none')
    let j = start('trades')
    expect(start('trades').id).toBe(j.id)
    const seen: number[] = []
    while (j.state === 'running') {
      j = step(j.id)
      if (j.changed) seen.push(found())
    }
    expect(j).toMatchObject({ state: 'done', error: null })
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
    expect(ask<WhatIfSlice>('whatIf').games.every((g) => g.ifA == null)).toBe(true)
    // The seasons a cancelled job had begun to draw are finished by the next.
    run('levers')
    expect(ask<WhatIfSlice>('whatIf').games.some((g) => g.ifA != null)).toBe(true)
  })

  it('finishes levers left at their first pass', () => {
    const swings = () => ask<WhatIfSlice>('whatIf').games.map((g) => g.ifA?.n)
    let j = start('levers')
    while (!j.changed) j = step(j.id)
    const rough = swings()
    engine.cancel(j.id)
    // What it had shown stays.
    expect(swings()).toEqual(rough)
    run('levers')
    const whole = swings()
    expect(whole).not.toEqual(rough)
    engine.build()
    run('levers')
    expect(swings()).toEqual(whole)
    expect(step(start('levers').id)).toMatchObject({ state: 'done', changed: false })
  })

  it('says a trade search that stopped or failed is not going', () => {
    let j = start('trades')
    while (!found()) j = step(j.id)
    const before = found()
    expect(ask<TradeIdeasSlice>('tradeIdeas').search).toBe('running')
    engine.cancel(j.id)
    expect(ask<TradeIdeasSlice>('tradeIdeas')).toMatchObject({ search: 'none' })
    expect(found()).toBe(before)

    lost.ideas = session().worked.trades!.ideas.map((i) => ({ ...i }))
    try {
      expect(step(start('trades').id)).toMatchObject({ state: 'failed', changed: true, error: 'lost' })
    } finally {
      lost.ideas = null
    }
    expect(ask<TradeIdeasSlice>('tradeIdeas')).toMatchObject({ search: 'none' })
    expect(found()).toBe(before)
    run('trades')
    expect(ask<TradeIdeasSlice>('tradeIdeas').search).toBe('done')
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

  it("says what the web app does of a read, at every stop, and leaves the model's figure alone", () => {
    const { data } = session()
    const { week, pts } = data.horizon[0]
    for (const { player: { id } } of ask<RosterSlice>('roster').rows.slice(0, 4)) {
      const was = ask<PlayerSlice>('player', { id })
      const proj = data.projectionsByWeek[week]?.[id] ?? pts[id] ?? 0
      for (const { pct } of was.yours!.stops) {
        for (const scope of ['week', 'season'] as const) {
          // As the web app saves it, read by a phone opening the league.
          saveAdjustments(data.league.league_id, pct ? { [id]: { pct, scope, week } } : {})
          engine.build()
          const now = ask<PlayerSlice>('player', { id })
          // shared/ui/AdjustControl's figure.
          expect(now.yours!.proj.text).toBe(fmt(proj * readFactor(loadAdjustments(data.league.league_id), id, week)))
          expect({ ...now, yours: null }).toEqual({ ...was, yours: null })
          // And as the phone does.
          saveAdjustments(data.league.league_id, {})
          engine.setRead(JSON.stringify({ player: id, pct, scope }))
          expect(ask<PlayerSlice>('player', { id })).toEqual(now)
        }
      }
      engine.setRead(JSON.stringify({ player: id, pct: 0 }))
    }
  }, 60_000)

  it('moves the odds by your grade of a trade, keeps it, and takes it back', () => {
    run('trades')
    const first = () => ask<TradeIdeasSlice>('tradeIdeas', { ruledOut: true }).cards[0].versions[0]
    const was = first()
    const idea = { partner: was.partner.id, give: was.give.map((p) => p.player.id), get: was.get.map((p) => p.player.id) }
    engine.grade(JSON.stringify({ ...idea, grade: 'no', why: 'untouchable', player: idea.get[0] }))
    expect(first()).toMatchObject({ graded: 'no' })
    expect(first().odds).not.toEqual(was.odds)
    expect(ask<TradeIdeasSlice>('tradeIdeas').cards.flatMap((c) => c.versions).some((v) => v.key === was.key)).toBe(false)
    engine.build()
    run('trades')
    expect(first()).toMatchObject({ graded: 'no' })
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
    expect(JSON.parse(sendLive(engine, replies))).toMatchObject({ poll: true } satisfies Partial<PollSlice>)
    const live = ask<WeekSlice>('week')
    expect(live).toMatchObject({ phase: 'live', matchup: { over: false } })
    expect(on(live)).toBeGreaterThan(0)
    sendLive(engine, { ...replies, board: null, schedule: null, stats: null, matchups: null })
    // Half a reply, and an empty place for the other: scores came, and were no use.
    expect(JSON.parse(engine.live(JSON.stringify({ league: replies.league, week: replies.week, at: replies.at }), '', '', '{"a":{"b":1}', ''))).toMatchObject({ unread: true })
    expect(JSON.parse(engine.live(JSON.stringify({ league: replies.league, week: replies.week, at: replies.at }), '', '', '', ''))).toMatchObject({ unread: false })
    expect(ask('week')).toEqual(live)
  }, 30_000)

  it('stands still while only the scoreboard answers, and moves again with the points', async () => {
    const data = await openLeague('live13')
    const first = await liveReplies(data)
    const mine = () => ask<WeekSlice>('week').matchup!
    const was = mine()
    const at = first.at + 15 * 60_000
    // A quarter of an hour on by the clock, and nothing else came.
    const board = JSON.parse(JSON.stringify(first.board, (k, v: unknown) => (k === 'status' && (v as { type: { state: string } }).type.state === 'in' ? { ...(v as object), period: 4, displayClock: '1:00' } : v))) as unknown
    vi.setSystemTime(at)
    sendLive(engine, { ...first, at, board, stats: null, matchups: null })
    expect(mine().a.expect).toEqual(was.a.expect)
    expect(mine().a.win).toEqual(was.a.win)
    sendLive(engine, { ...first, at, board })
    expect(mine().a.expect).not.toEqual(was.a.expect)
  }, 30_000)

  it('lists who is starting now, not who was when the league was read', async () => {
    const data = await openLeague('live13')
    const first = await liveReplies(data)
    const s = session()
    const rows = first.matchups as { roster_id: number; starters: string[]; players: string[]; players_points: Record<string, number> }[]
    const mine = rows.find((m) => m.roster_id === s.me)!
    const wr = mine.starters.findIndex((id) => data.players[id]?.pos === 'WR')
    const inn = mine.players.find((id) => !mine.starters.includes(id) && data.players[id]?.pos === 'WR')!
    mine.starters[wr] = inn
    sendLive(engine, first)
    const m = ask<WeekSlice>('week').matchup!
    const page = ask<MatchupSlice>('matchup', { a: m.a.team.id, b: m.b.team.id })
    expect(page.pairs.map((p) => p.a?.player?.id)).toContain(inn)
  }, 30_000)

  it('never calls a matchup settled with somebody still to play', async () => {
    await openLeague('live13')
    const { week } = session().data.state
    for (const m of [...ask<WeekSlice>('week').others, ask<WeekSlice>('week').matchup!]) expect([m.a.win.text, m.b.win.text]).not.toContain('100%')
    expect(week).toBe(13)
    expect(winText({ started: true, kindA: 'live', kindB: 'banked' }, 1)).toBe('>99%')
    expect(winText({ started: true, kindA: 'live', kindB: 'banked' }, 0)).toBe('<1%')
    expect(winText({ started: true, kindA: 'final', kindB: 'final' }, 1)).toBe('100%')
  }, 30_000)

  it('ends on the last week you played, in the playoffs too', async () => {
    await openLeague('playoffs15')
    const w = ask<WeekSlice>('week')
    expect(w.last?.week).toBe(w.past.filter((p) => p.result).at(-1)!.week)
    const s = session()
    s.data.state.week = 18
    s.data.matchupsByWeek = { ...s.data.matchupsByWeek, 17: s.data.matchupsByWeek[14] }
    s.memo.clear()
    expect(ask<WeekSlice>('week').last?.week).toBe(17)
  }, 30_000)

  it('changes nothing in the lineup that has kicked off', async () => {
    const replies = await liveReplies(await openLeague('wk13'))
    vi.setSystemTime(replies.at)
    sendLive(engine, replies)
    // The bench would score the most by far, every one of them, and the starters nothing.
    const { data } = session()
    const { rows, bench } = ask<LineupSlice>('lineup')
    for (const r of rows) if (r.player) data.projections![r.player.id] = 0.1
    for (const b of bench) data.projections![b.player.id] = 40
    session().memo.clear()
    const after = ask<LineupSlice>('lineup')
    const kind = new Map([...after.rows, ...after.bench].flatMap((r) => (r.player ? [[r.player.id, r.score.kind]] : [])))
    const swaps = after.rows.filter((r) => r.swap)
    expect(swaps.length).toBeGreaterThan(0)
    for (const r of swaps) expect([r.player && kind.get(r.player.id), kind.get(r.swap!.player.id)]).toEqual(['proj', 'proj'])
    expect(after.changes).toBe(swaps.length)
  }, 30_000)

  it('says where the replies are, and only the ones with something to say', async () => {
    const data = await openLeague('wk13')
    const from = () => (JSON.parse(engine.poll()) as PollSlice).from
    const live = await liveReplies(data)
    vi.setSystemTime(live.at)
    expect(from()).toEqual({
      league: live.league,
      week: 13,
      board: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=13&dates=2026',
      schedule: 'https://api.sleeper.app/schedule/nfl/regular/2026',
      stats: 'https://api.sleeper.app/v1/stats/nfl/regular/2026/13',
      matchups: `https://api.sleeper.app/v1/league/${live.league}/matchups/13`,
      every: 60_000,
      gap: 30_000,
    })
    session().data.provider = 'espn'
    expect(from()).toMatchObject({ matchups: null, stats: expect.any(String) })
    session().data.provider = 'sleeper'
    // The Tuesday before: nothing has been played.
    setLive(newMemo())
    for (const g of session().data.schedule!.games ?? []) if (g.week === 13) g.status = 'pre_game'
    vi.setSystemTime(live.at - 5 * 24 * 3600_000)
    expect(from()).toMatchObject({ schedule: null, stats: null, matchups: null, board: expect.any(String) })
    await openLeague('preseason')
    expect(from()).toBeNull()
  }, 30_000)

  it('lets go of scores for another league, or another week', async () => {
    const replies = await liveReplies(await openLeague('wk13'))
    vi.setSystemTime(replies.at)
    // The same week keeps the scores of the test before.
    setLive(newMemo())
    const was = ask('week')
    sendLive(engine, { ...replies, league: '1' })
    sendLive(engine, { ...replies, week: replies.week - 1 })
    expect(ask('week')).toEqual(was)
  }, 30_000)

  it('settles two hours after the last game with no reply landing, says when, and keeps it', async () => {
    const replies = await liveReplies(await openLeague('wk13'))
    setLive(newMemo())
    const { events } = replies.board as { events: { competitions: { status: { type: object } }[] }[] }
    for (const e of events) e.competitions[0].status.type = { state: 'post', name: 'STATUS_FINAL', completed: true }
    const at = replies.at + 12 * 3600_000
    vi.setSystemTime(at)
    // Sleeper's schedule has yet to call its games complete.
    const first = JSON.parse(sendLive(engine, { ...replies, at })) as PollSlice
    expect(first).toMatchObject({ poll: false })
    expect(first.wake).toBeGreaterThan(at)
    const poll = () => JSON.parse(engine.poll()) as PollSlice
    vi.setSystemTime(first.wake! - 1)
    expect(poll()).toEqual(first)
    vi.setSystemTime(first.wake!)
    expect(poll()).toEqual({ ...first, wake: null })
    expect(session().live.settled).toBe(true)
  }, 30_000)

  it('has nothing to do when nothing has changed', async () => {
    await openLeague('wk13')
    const was = engine.ask('week')
    expect(JSON.parse(await engine.refresh())).toMatchObject({ change: 'none', unread: null })
    expect(engine.ask('week')).toBe(was)
  }, 30_000)
})

describe('loads and refreshes that overlap', () => {
  const OTHER = '99'
  let from: Recording
  let at: number
  /** What an address answers instead, and the addresses held up until let go. */
  let edits: [RegExp, (body: string) => string | null][]
  let held: { url: RegExp; go: Promise<void> }[]
  const hold = (url: RegExp) => {
    let go = () => {}
    held.push({ url, go: new Promise((r) => (go = () => r())) })
    return () => {
      held = held.filter((h) => h.url !== url)
      go()
    }
  }
  const later = (hours: number) => vi.setSystemTime(at + hours * 3600_000)
  const load = (leagueId = from.leagueId) => engine.load(JSON.stringify({ username: from.username, leagueId }))
  const refresh = async () => (JSON.parse(await engine.refresh()) as { change: string }).change
  const openNow = () => ask<SettingsSlice>('settings').leagueId
  const swap = (a: string, b: string) => (body: string) => body.replaceAll(a, b)

  /** The audit league, and a copy of it under another id. */
  beforeEach(() => {
    from = RECORDINGS.wk13.read()
    at = from.at
    edits = []
    held = []
    later(0)
    clearFantasyCache()
    engine.setHost(memoryHost())
    vi.stubGlobal('fetch', async (u: string) => {
      const url = String(u)
      await Promise.all(held.filter((h) => h.url.test(url)).map((h) => h.go))
      const got = await from.reply(url.replace(`/league/${OTHER}`, `/league/${from.leagueId}`))
      let body: string | null = got.ok ? await got.text() : null
      if (body && url.includes(`/league/${OTHER}`)) body = body.replaceAll(from.leagueId, OTHER)
      if (body && /\/leagues\/nfl\//.test(url)) body = JSON.stringify((JSON.parse(body) as { league_id: string }[]).flatMap((l) => (l.league_id === from.leagueId ? [l, { ...l, league_id: OTHER }] : [l])))
      for (const [re, f] of edits) if (body != null && re.test(url)) body = f(body)
      return { ok: body != null, status: body != null ? 200 : 500, statusText: '', text: async () => body ?? '', json: async () => JSON.parse(body ?? 'null') as unknown }
    })
  })

  it('opens the league asked for last, whichever is read first', async () => {
    const go = hold(new RegExp(`/league/${from.leagueId}/rosters`))
    const slow = load()
    await load(OTHER)
    go()
    await slow
    engine.build()
    expect(openNow()).toBe(OTHER)
  }, 30_000)

  it('leaves a league loaded during a refresh, or waiting for its build, to open', async () => {
    await load()
    engine.build()
    later(1)
    edits.push([/trending\/add/, () => '[]'])
    const go = hold(new RegExp(`/league/${from.leagueId}/rosters`))
    const slow = refresh()
    await load(OTHER)
    go()
    expect(await slow).toBe('none')
    expect(await refresh()).toBe('none')
    engine.build()
    expect(openNow()).toBe(OTHER)
  }, 30_000)

  it('builds again for new lines once the drawn ones are hours old, and not before', async () => {
    await load()
    engine.build()
    const pts = () => session().data.market
    const was = pts()
    edits.push([/lines\/available/, () => '[]'])
    later(1)
    expect(await refresh()).toBe('none')
    // Nothing else has changed since: the same new board, now that the drawn one is old.
    later(2)
    expect(await refresh()).toBe('none')
    later(3.5)
    expect(await refresh()).toBe('model')
    expect(await refresh()).toBe('model')
    expect(pts()).toBe(was)
    engine.build()
    expect(pts()).not.toEqual(was)
    expect(await refresh()).toBe('none')
  }, 30_000)

  it('reads lines that change after a day in memory as a model change', async () => {
    await load()
    engine.build()
    later(8)
    edits.push([/lines\/available/, () => '[]'])
    expect(await refresh()).toBe('model')
  }, 30_000)

  it('still draws what a failed refresh had read', async () => {
    await load()
    engine.build()
    later(1)
    edits.push([new RegExp(`/league/${from.leagueId}/rosters$`), swap('"waiver_budget_used":', '"waiver_budget_used":1')])
    const go = hold(/state\/nfl$/)
    edits.push([/state\/nfl$/, () => null])
    const slow = refresh()
    // The rosters land before the calendar fails.
    await new Promise((r) => setTimeout(r, 50))
    go()
    await expect(slow).rejects.toThrow()
    edits.pop()
    expect(await refresh()).toBe('model')
  }, 30_000)

  it('reads the league again for someone who asks, however lately it was, and is as old as what it holds', async () => {
    const now = async () => JSON.parse(await engine.refreshNow()) as RefreshSlice
    await load()
    engine.build()
    const mine = () => session().data.rosters.find((r) => r.roster_id === session().me)!.players!.length
    const had = mine()
    const gone = session().data.rosters.find((r) => r.roster_id === session().me)!.players!.at(-1)!
    edits.push([new RegExp(`/league/${from.leagueId}/rosters$`), swap(`"${gone}",`, '')], [new RegExp(`/league/${from.leagueId}/rosters$`), swap(`,"${gone}"`, '')])
    later(3 / 60)
    // Not due by the clock, and it says how old that leaves it.
    expect(JSON.parse(await engine.refresh())).toEqual({ change: 'none', unread: null, at })
    expect(await now()).toEqual({ change: 'model', unread: null, at: at + 180_000 })
    engine.build()
    expect(mine()).toBe(had - 1)
    // Asked again at once, what was just read stands.
    let rosters = 0
    edits = [[/\/rosters$/, (body) => (rosters++, body)]]
    expect(await now()).toMatchObject({ change: 'none', at: at + 180_000 })
    expect(rosters).toBe(0)
    later(4 / 60)
    await now()
    expect(rosters).toBe(1)
  }, 30_000)

  it('says how old what it could not read again is', async () => {
    const whole = async () => JSON.parse(await engine.refresh()) as RefreshSlice
    await load()
    engine.build()
    later(1)
    expect(await whole()).toMatchObject({ change: 'none', unread: null })
    later(2)
    edits.push([/matchups\/13$/, () => null])
    // Read last an hour ago, not when the league was opened.
    expect(await whole()).toMatchObject({ change: 'none', unread: at + 3600_000 })
    // With a change beside it.
    edits.push([/trending\/add/, () => '[]'])
    later(3)
    expect(await whole()).toMatchObject({ change: 'figures', unread: at + 3600_000 })
    // A change the model reads waits for its build, and what was not read stays so meanwhile.
    edits.shift()
    edits.push([/\/drafts$/, () => null], [new RegExp(`/league/${from.leagueId}/users$`), swap('"display_name":"', '"display_name":"X')])
    later(7)
    for (let i = 0; i < 2; i++) expect(await whole()).toMatchObject({ change: 'model', unread: at })
    engine.build()
    edits = []
    expect(await whole()).toMatchObject({ change: 'none', unread: null })
  }, 30_000)

  it('says what has never been read is missing since the league was opened', async () => {
    edits.push([/matchups\/13$/, () => null])
    await load()
    engine.build()
    later(1)
    expect(JSON.parse(await engine.refresh())).toMatchObject({ unread: at })
    engine.build()
    edits = []
    later(2)
    expect(JSON.parse(await engine.refresh())).toMatchObject({ unread: null })
  }, 30_000)

  it("asks for the site's list of snapshots again with each load and refresh", async () => {
    const site = 'https://site.test'
    let lists = 0
    const others = fetch
    vi.stubGlobal('fetch', async (u: string) => {
      if (!String(u).startsWith(site)) return others(u)
      lists++
      return { ok: true, status: 200, statusText: '', json: async () => ({ v: 1, builtAt: at, files: {} }) }
    })
    engine.setHost({ ...memoryHost(), site })
    await load()
    engine.build()
    expect(lists).toBe(1)
    // The projections are due.
    later(4)
    await refresh()
    expect(lists).toBe(2)
  }, 30_000)

  it('keeps the stat lines read while a refresh put the same week on screen again', async () => {
    await load()
    engine.build()
    later(1)
    edits.push([/trending\/add/, () => '[]'])
    session().statLines = null
    const go = hold(/espn/)
    const slow = engine.extras()
    expect(await refresh()).toBe('figures')
    go()
    await slow
    expect(session().statLines).not.toBeNull()
  }, 30_000)
})
