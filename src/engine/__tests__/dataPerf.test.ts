import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { applyAdjustments } from '../adjust'
import { analyze } from '../analysis'
import { backtest, type BacktestSeason } from '../forecast'
import { isPatch, mergeLeague, modelKey, patchLeague } from '@/data/leagueMerge'
import { buildHistory, buildModels } from '../models'
import { buildTeamSeasons, computePower, DEFAULT_POWER_WEIGHTS, type TeamWeek } from '../power'
import { scoreProjectionLine, scoreStatLine, statLinePlayed } from '@/data/scoring'
import { searchTrades, searchTradesAsync, tradeBase } from '../search'
import { trimProjectionLines, trimWeekStats } from '@/data/sleeper'
import { DEFAULT_TRADE_CONFIG, findTradesSteps, SUGGESTED_TRADE_CONFIG } from '../trades'
import type { WeekStats } from '@/data/types'
import type { LeagueData } from '@/data/useLeagueData'
import { DEFAULT_MODEL } from '../war'
import { fixtureData } from '@/__tests__/assistantFixture'
import { backtestPredsReference } from '@/__tests__/backtestReference'

// The data and compute work done to load faster gives the same numbers: trimmed stat and projection payloads score
// the same, the backtest predicts the same, the trade search run in steps finds the same deals, and a patched league
// (src/data/leagueMerge) reuses every model built for the league it patches, while a real change builds them again.

const sample = JSON.parse(gunzipSync(readFileSync(join(__dirname, '..', '..', '__tests__', 'fixtures', 'sleeper-lines-sample.json.gz'))).toString()) as {
  stats: WeekStats
  projections: WeekStats
  scoring: Record<string, number>[]
}

describe('trimmed week stats', () => {
  const raw = sample.stats
  const trimmed = trimWeekStats(raw)
  /** What the loader reads from a week (useLeagueData pointsFromStats, currentSeasonGames; context usageFromStats). */
  const read = (stats: WeekStats, scoring: Record<string, number>) => {
    const pts: Record<string, number> = {}
    const gp: Record<string, number> = {}
    const usage: Record<string, number[]> = {}
    for (const id of Object.keys(stats)) {
      const s = stats[id]
      if (statLinePlayed(s)) pts[id] = scoreStatLine(s, scoring)
      if (s?.gp) {
        gp[id] = s.gp
        usage[id] = [s.tm_off_snp ?? 0, s.off_snp ?? 0, s.rush_att ?? 0, s.rec_tgt ?? 0]
      }
    }
    return { pts, gp, usage }
  }

  it('scores every player the same in each league, with the same games and usage', () => {
    for (const scoring of sample.scoring) expect(read(trimmed, scoring)).toEqual(read(raw, scoring))
  })

  it('scores the same under any setting a league could have: every key either league lists, weighted', () => {
    const every: Record<string, number> = {}
    for (const s of sample.scoring) for (const k of Object.keys(s)) every[k] = 1 + (k.length % 7) / 10
    expect(read(trimmed, every)).toEqual(read(raw, every))
  })

  it('is a fraction of the payload', () => {
    expect(JSON.stringify(trimmed).length).toBeLessThan(0.5 * JSON.stringify(raw).length)
    expect(Object.keys(trimmed).length).toBeLessThan(Object.keys(raw).length)
  })
})

describe('trimmed projection lines', () => {
  const raw = sample.projections
  const trimmed = trimProjectionLines(raw)
  const scored = (lines: WeekStats, scoring: Record<string, number>) => {
    const out: Record<string, number> = {}
    for (const id of Object.keys(lines)) {
      const p = scoreProjectionLine(lines[id], scoring)
      if (p) out[id] = p
    }
    return out
  }
  const statLines = (lines: WeekStats) => Object.keys(lines).filter((id) => (lines[id]?.pts_ppr ?? 0) >= 2 || (lines[id]?.fgm ?? 0) > 0)

  it('scores every player the same in each league, and keeps the same stat lines for the props', () => {
    for (const scoring of sample.scoring) expect(scored(trimmed, scoring)).toEqual(scored(raw, scoring))
    expect(statLines(trimmed)).toEqual(statLines(raw))
    for (const id of statLines(raw)) for (const k of Object.keys(raw[id])) if (!/adp_/.test(k)) expect(trimmed[id][k]).toBe(raw[id][k])
  })

  it('drops the rows with nothing projected', () => {
    expect(Object.keys(trimmed).length).toBeLessThan(Object.keys(raw).length)
  })
})

describe('the backtest', () => {
  const data = fixtureData()
  const a = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
  const ctx = {
    slots: a.slots,
    players: data.players,
    floor: a.horizonReplacement,
    sigma: a.sigma,
    powerMargin: (tw: Record<number, TeamWeek[]>, ws: number[]) => {
      const ids = [...new Set(ws.flatMap((w) => (tw[w] ?? []).map((t) => t.rosterId)))]
      const out: Record<number, number> = {}
      for (const p of computePower(buildTeamSeasons(ids, tw, ws, {}), {}, DEFAULT_POWER_WEIGHTS, a.sigma)) out[p.rosterId] = p.margin
      return out
    },
  }

  it("predicts every game exactly as when each week re-solved every earlier week's lineups", () => {
    const seasons: BacktestSeason[] = [{ season: data.league.season, teamWeeks: a.teamWeeks, weeks: data.regularWeeks, pastProjections: data.pastProjections, eloStart: { 1: 1550, 2: 1450 } }]
    expect(backtest(seasons, ctx).preds).toEqual(backtestPredsReference(seasons, ctx))
  })

  it('does so over a long season and a second one without projections for some weeks', () => {
    const tw: Record<number, TeamWeek[]> = {}
    const pp: Record<number, Record<string, number>> = {}
    const weeks: number[] = []
    for (let i = 0; i < 17; i++) {
      const w = data.regularWeeks[i % data.regularWeeks.length]
      tw[i + 1] = a.teamWeeks[w]
      if (i % 5 !== 3) pp[i + 1] = data.pastProjections[w]
      weeks.push(i + 1)
    }
    const seasons: BacktestSeason[] = [
      { season: '2026', teamWeeks: tw, weeks, pastProjections: pp },
      { season: '2025', teamWeeks: tw, weeks: weeks.slice(0, 14) },
    ]
    const out = backtest(seasons, ctx)
    expect(out.preds).toEqual(backtestPredsReference(seasons, ctx))
    expect(out.preds.some((p) => p.p.form !== undefined)).toBe(true)
  })
})

describe('the trade search in steps', () => {
  it('finds the same deals run at once, in steps, or on the shared queue', async () => {
    const data = fixtureData()
    const a = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
    const base = tradeBase(data, a)!
    const others = a.teams.filter((t) => t.rosterId !== a.myRosterId).map((t) => ({ rosterId: t.rosterId, players: t.players }))
    const gen = findTradesSteps({ ...base, others, config: { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG } })
    let steps = 0
    let r = gen.next()
    while (!r.done) {
      steps++
      r = gen.next()
    }
    // Many small steps, so a turn of the main thread can stop between them.
    expect(steps).toBeGreaterThan(20)
    const queued = await searchTradesAsync(data, a, {}, { urgent: true })
    expect(queued!.ideas).toEqual(r.value)
    // Shared: the same answer, already worked out.
    expect(searchTrades(data, a, undefined, { cachedOnly: true })).toBe(queued)
    expect(r.value.length).toBeGreaterThan(0)
  })

  it('stops when no one waits for it any more, and picks up where it was when asked again', async () => {
    const data = fixtureData()
    const a = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
    const stop = new AbortController()
    const p = searchTradesAsync(data, a, { minTheirGain: 1 }, { signal: stop.signal })
    stop.abort()
    expect(await p).toBeNull()
    expect(searchTrades(data, a, { minTheirGain: 1 }, { cachedOnly: true })).toBeUndefined()
    // Run at once now: the same answer a fresh search gives.
    const atOnce = searchTrades(data, a, { minTheirGain: 1 })
    const fresh = searchTrades(fixtureData(), analyze(fixtureData(), DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS), { minTheirGain: 1 })
    expect(atOnce.ideas).toEqual(fresh.ideas)
  })
})

describe('a league patched by a background check', () => {
  const build = (data: LeagueData) => {
    const core = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
    const history = buildHistory(data, core)
    return { core, history, models: buildModels(data, core, history) }
  }
  const withWeek = () => ({ ...fixtureData(), currentWeek: 11, loadId: 1 })

  it('is nothing when the league came back the same', () => {
    const drawn = withWeek()
    const m = mergeLeague(drawn, { ...structuredClone(drawn), loadId: 2 })
    expect(m.kind).toBe('none')
    expect(m.data).toBe(drawn)
  })

  it('patches new trending adds: a new object, every model reused', () => {
    const drawn = withWeek()
    const before = build(drawn)
    const fresh = { ...structuredClone(drawn), loadId: 2, trending: [{ player_id: 'x', count: 9 }] }
    const m = mergeLeague(drawn, fresh)
    expect(m.kind).toBe('patch')
    expect(m.fields).toEqual(['trending'])
    expect(m.data).not.toBe(drawn)
    expect(m.data.trending).toEqual(fresh.trending)
    expect(m.data.players).toBe(drawn.players)
    expect(m.data.loadId).toBe(1)
    expect(modelKey(m.data)).toBe(drawn)
    const after = build(m.data)
    expect(after.core).toBe(before.core)
    expect(after.history).toBe(before.history)
    expect(after.models).toBe(before.models)
  })

  it('patches points in the week being played, but not a lineup change in it', () => {
    const drawn = withWeek()
    const fresh = structuredClone(drawn)
    fresh.matchupsByWeek[11] = fresh.matchupsByWeek[11].map((m) => ({ ...m, points: (m.points ?? 0) + 3 }))
    const m = mergeLeague(drawn, fresh)
    expect(m.kind).toBe('patch')
    expect(m.data.matchupsByWeek[11][0].points).toBe((drawn.matchupsByWeek[11][0].points ?? 0) + 3)
    expect(m.data.matchupsByWeek[10]).toBe(drawn.matchupsByWeek[10])
    const benched = structuredClone(drawn)
    benched.matchupsByWeek[11][0].starters = [...(benched.matchupsByWeek[11][0].starters ?? [])].reverse().slice(1)
    expect(mergeLeague(drawn, benched).kind).toBe('rebuild')
    // Points in a week already played are results: a rebuild.
    const corrected = structuredClone(drawn)
    corrected.matchupsByWeek[9][0].points = (corrected.matchupsByWeek[9][0].points ?? 0) + 1
    expect(mergeLeague(drawn, corrected).kind).toBe('rebuild')
  })

  it('patches a game status in the schedule, keeping the parts the models read', () => {
    const drawn = withWeek()
    const fresh = structuredClone(drawn)
    fresh.schedule!.games = fresh.schedule!.games!.map((g, i) => (i === 0 ? { ...g, status: g.status === 'in_game' ? 'complete' : 'in_game' } : g))
    const m = mergeLeague(drawn, fresh)
    expect(m.kind).toBe('patch')
    expect(m.data.schedule).not.toBe(drawn.schedule)
    expect(m.data.schedule!.opp).toBe(drawn.schedule!.opp)
  })

  it('rebuilds on a model input, keeping the identity of every part that did not move', () => {
    const drawn = withWeek()
    const before = build(drawn)
    const fresh = structuredClone(drawn)
    fresh.rosters[0] = { ...fresh.rosters[0], players: [...(fresh.rosters[0].players ?? [])].slice(1) }
    const m = mergeLeague(drawn, fresh)
    expect(m.kind).toBe('rebuild')
    expect(m.fields).toContain('rosters')
    expect(isPatch(m.data)).toBe(false)
    expect(m.data.players).toBe(drawn.players)
    expect(m.data.matchupsByWeek[3]).toBe(drawn.matchupsByWeek[3])
    const after = build(m.data)
    expect(after.core).not.toBe(before.core)
  })

  it('keeps your nudged copy and its models across a patch', () => {
    const drawn = withWeek()
    const id = Object.keys(drawn.horizon[0].pts)[0]
    const adj = { [id]: { pct: -0.5, scope: 'season' as const, week: drawn.horizon[0].week } }
    const nudged = applyAdjustments(drawn, adj)
    const before = build(nudged)
    const patched = patchLeague(drawn, { trending: [] })
    const again = applyAdjustments(patched, adj)
    expect(again).not.toBe(nudged)
    expect(again.trending).toBe(patched.trending)
    expect(again.horizon).toBe(nudged.horizon)
    expect(again.horizon[0].pts[id]).toBeCloseTo(drawn.horizon[0].pts[id] * 0.5)
    const after = build(again)
    expect(after.core).toBe(before.core)
    expect(after.models).toBe(before.models)
  })

  it('never reuses a model for a league that was not patched, even one edited in place', () => {
    const data = withWeek()
    const a1 = analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)
    expect(analyze(data, DEFAULT_MODEL, DEFAULT_POWER_WEIGHTS)).not.toBe(a1)
  })
})
