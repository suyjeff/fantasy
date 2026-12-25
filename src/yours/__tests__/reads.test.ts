import { describe, expect, it } from 'vitest'
import type { Horizon } from '@/engine/trades'
import { liveAdjustments, readFactor, withReads, type Adjustments } from '../reads'

const horizon = [
  { week: 11, pts: { a: 10, b: 8, out: 0 } },
  { week: 12, pts: { a: 12, b: 9, out: 0 } },
] as unknown as Horizon

describe('your reads on players', () => {
  it('scale one week, or every week from the one they were set in', () => {
    const adj: Adjustments = { a: { pct: -0.25, scope: 'week', week: 11 }, b: { pct: 0.5, scope: 'season', week: 12 } }
    expect(withReads(horizon, adj).map((h) => h.pts)).toEqual([{ a: 7.5, b: 8, out: 0 }, { a: 12, b: 13.5, out: 0 }])
    expect(readFactor(adj, 'a', 12)).toBe(1)
    expect(readFactor(adj, 'nobody', 11)).toBe(1)
  })

  it('leave the league as it was, and share the weeks they do not touch', () => {
    const before = structuredClone(horizon)
    const out = withReads(horizon, { a: { pct: 0.1, scope: 'week', week: 11 } })
    expect(horizon).toEqual(before)
    expect(out[0]).not.toBe(horizon[0])
    expect(out[1]).toBe(horizon[1])
  })

  it('never take a player below zero, or give points to one projected for none', () => {
    const adj: Adjustments = { a: { pct: -2, scope: 'season', week: 1 }, out: { pct: 0.5, scope: 'season', week: 1 } }
    expect(withReads(horizon, adj)[0].pts).toEqual({ a: 0, b: 8, out: 0 })
  })

  it('lapse once their week is past', () => {
    const adj: Adjustments = { a: { pct: 0.1, scope: 'week', week: 10 }, b: { pct: 0.1, scope: 'season', week: 10 } }
    expect(Object.keys(liveAdjustments(adj, 11))).toEqual(['b'])
    expect(Object.keys(liveAdjustments(adj, 10))).toEqual(['a', 'b'])
  })
})
