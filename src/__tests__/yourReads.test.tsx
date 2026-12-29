// @vitest-environment jsdom
// Where a user's own player reads count, and where they must not: over the model's numbers in Start/Sit and on your side
// of a trade, each marked, with everything the model says left as it was.
import { renderHook } from '@testing-library/react'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { dealFromIdea } from '@/engine/deal'
import { useStartSitRead } from '@/features/startsit/useStartSit'
import { leagueBrief } from '@/features/assistant/lib/pack'
import { runTool } from '@/features/assistant/lib/tools'
import { useDealReader, useYourReader } from '@/shared/hooks/dealRead'
import { appStore } from '@/shared/store/appStore'
import type { FantasyCtx } from '@/shared/store/fantasy'
import type { Adjustments } from '@/yours/reads'
import { fixtureLeague, fixtureNow } from './assistantFixture'

const lg = fixtureLeague()
const me = lg.analysis.myRosterId!
const show = (all: Adjustments) =>
  appStore.set({ fantasy: { data: lg.data, analysis: lg.analysis, models: lg.models, adjust: { all } } as unknown as FantasyCtx })
const pts = lg.data.horizon[0].pts
const best = (ids: string[]) => [...ids].sort((a, b) => (pts[b] ?? 0) - (pts[a] ?? 0))
const mine = best(lg.analysis.teamById[me].players)
/** What a hook says now. It goes away again, or the next `show` sets off work in it that can outlast the test's page. */
const once = <T,>(hook: () => T): T => {
  const { result, unmount } = renderHook(hook)
  unmount()
  return result.current
}

beforeAll(() => {
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')))
  vi.useFakeTimers({ now: fixtureNow() })
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('count in Start/Sit, on the player and the call, against the same opponent', () => {
  const [a, b] = mine
  const read = () => once(() => useStartSitRead('players', [a, b], []))
  show({})
  const base = read()
  show({ [a]: { pct: -0.5, scope: 'week', week: base.week } })
  const yours = read()
  expect(base.reads).toEqual([])
  expect(yours.reads).toEqual([{ id: a, pct: -0.5 }])
  expect(yours.players[a].exp).toBeCloseTo(base.players[a].exp / 2, 10)
  expect(yours.players[a].sleeper).toBe(base.players[a].sleeper)
  expect(yours.players[a].model).toBe(base.players[a].exp)
  expect(yours.players[b].exp).toBe(base.players[b].exp)
  expect(yours.pNow!).toBeLessThan(base.pNow!)
  expect(yours.lineupReads).toEqual([{ id: a, pct: -0.5 }])
})

it("show as a line of their own on a trade, and leave the model's figure alone", () => {
  const other = lg.analysis.teams.find((t) => t.rosterId !== me)!
  const get = best(other.players)[0]
  const deal = dealFromIdea(me, other.rosterId, [mine[0]], [get])
  const gain = () => once(() => ({ model: useDealReader().read(deal)!.sides.find((s) => s.rosterId === me)!.net.mid, yours: useYourReader()(deal) }))
  show({})
  const base = gain()
  expect(base.yours).toBeNull()
  show({ [get]: { pct: 0.5, scope: 'season', week: lg.data.horizon[0].week } })
  const read = gain()
  expect(read.model).toBe(base.model)
  expect(read.yours!).toBeGreaterThan(base.model)
  // A read on somebody in neither lineup is not about this deal.
  const elsewhere = lg.analysis.teams.find((t) => t.rosterId !== me && t.rosterId !== other.rosterId)!.players[0]
  show({ [elsewhere]: { pct: 0.5, scope: 'season', week: lg.data.horizon[0].week } })
  expect(gain().yours).toBeNull()
})

it('reach Assistant GM as your opinion, with its numbers unchanged', () => {
  const plain = leagueBrief(lg)
  const told = leagueBrief({ ...lg, reads: { [mine[0]]: { pct: -0.25, scope: 'week', week: 11 } } })
  expect(told).toContain(`${lg.data.players[mine[0]].name} −25% in week 11`)
  expect(told.split('\n').filter((l) => !l.startsWith("The asking manager's own reads")).join('\n')).toBe(plain)
})

it("make Assistant GM's start/sit call the page's own, and say so", async () => {
  // Two of yours at one position, the better one marked down past the other.
  const name = (id: string) => lg.data.players[id].name
  const rb = mine.filter((id) => lg.data.players[id].pos === 'RB').slice(0, 2)
  const ask = async (all: Adjustments, players = rb) => (await runTool('start_sit', { players: players.map(name), week: 11 }, { ...lg, reads: all, memo: new Map() })).text
  const plain = await ask({})
  const read = await ask({ [rb[0]]: { pct: -0.5, scope: 'week', week: 11 } })
  expect(plain).not.toMatch(/own reads/)
  expect(read).toContain(`Counts the asking manager's own reads (say so): ${name(rb[0])} −50%`)
  expect(read).toMatch(new RegExp(`${name(rb[1])} outscores ${name(rb[0])}`))
  // Another team's call is theirs: your reads stay out of it.
  const other = lg.analysis.teams.find((t) => t.rosterId !== me)!
  const [theirs] = best(other.players)
  expect(await ask({ [theirs]: { pct: -0.5, scope: 'week', week: 11 } }, [theirs])).toBe(await ask({}, [theirs]))
})
