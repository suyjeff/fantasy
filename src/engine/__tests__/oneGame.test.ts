import { describe, expect, it } from 'vitest'
import { startingSlots } from '../lineup'
import { leanOf, oneGame, playerCV, shownCalls, winGain, type OneGameCall } from '../oneGame'
import type { PlayerMap } from '@/data/types'
import type { PlayerValue } from '../war'

const slots = startingSlots(['QB', 'RB', 'WR', 'WR', 'FLEX', 'BN', 'BN'])
const pl = (id: string, pos: string) => ({ id, name: id, pos, fpos: [pos], team: 'KC', status: null, injury: null, age: null, exp: null })
const players: PlayerMap = Object.fromEntries(
  [pl('q', 'QB'), pl('r1', 'RB'), pl('w1', 'WR'), pl('w2', 'WR'), pl('f', 'RB'), pl('boom', 'WR'), pl('steady', 'WR')].map((p) => [p.id, p]),
)
const roster = Object.keys(players)
// w2 and the two bench WRs all project 12; boom swings wide, steady barely moves.
const proj: Record<string, number> = { q: 20, r1: 15, w1: 14, w2: 12.1, f: 13, boom: 12, steady: 12 }
const cvs: Record<string, number> = { q: 0.4, r1: 0.6, w1: 0.6, w2: 0.6, f: 0.6, boom: 1.2, steady: 0.25 }
const cv = (id: string) => cvs[id]

describe('one-game start/sit', () => {
  it('leans on ceiling as the underdog', () => {
    const g = oneGame({ slots, roster, players, proj, cv, opp: { mu: 95, sd: 18 }, sigma: 25 })!
    expect(g.lean).toBe('ceiling')
    expect(g.pBest).toBeGreaterThan(g.p)
    expect(g.calls[0]).toMatchObject({ start: 'boom', sit: 'w2', kind: 'ceiling' })
    expect(g.calls[0].dProj).toBeCloseTo(-0.1)
  })

  it('leans on floor as the favourite', () => {
    const g = oneGame({ slots, roster, players, proj, cv, opp: { mu: 55, sd: 18 }, sigma: 25 })!
    expect(g.lean).toBe('floor')
    expect(g.calls[0]).toMatchObject({ start: 'steady', sit: 'w2', kind: 'floor' })
  })

  it('keeps the projected lineup when nothing is close', () => {
    const far = { ...proj, boom: 4, steady: 4 }
    const g = oneGame({ slots, roster, players, proj: far, cv, opp: { mu: 95, sd: 18 }, sigma: 25 })!
    expect(g.calls).toEqual([])
    expect(g.pBest).toBeCloseTo(g.p)
  })

  it('never moves a player whose game has started', () => {
    const g = oneGame({ slots, roster, players, proj, cv, opp: { mu: 95, sd: 18 }, sigma: 25, locked: new Set(['w2']) })!
    expect(g.calls.every((c) => c.sit !== 'w2')).toBe(true)
  })

  it('reads the lean from the odds', () => {
    expect(leanOf(0.3)).toBe('ceiling')
    expect(leanOf(0.5)).toBeNull()
    expect(leanOf(0.7)).toBe('floor')
  })

  it("shrinks a player's own spread toward his position's", () => {
    const v = (games: number, ppg: number, sd: number) => ({ games, ppg, sd }) as PlayerValue
    const of = playerCV({ boom: v(12, 10, 10), rookie: v(2, 10, 10) }, { ...players, rookie: pl('rookie', 'WR') }, { WR: 0.6 })
    expect(of('boom')).toBeGreaterThan(0.75)
    expect(of('rookie')).toBe(0.6)
  })

  it('shows only the changes that gain on their own, and never rounds a gain up', () => {
    const c = (dWin: number): OneGameCall => ({ slot: 0, start: 'a', sit: 'b', kind: 'ceiling', dProj: 0, dWin })
    expect(shownCalls([c(0.03), c(0), c(-0.01), c(0.002)]).map((x) => x.dWin)).toEqual([0.03, 0.002])
    expect(winGain(0.002)).toBe('+<1%')
    expect(winGain(0.0049)).toBe('+<1%')
    expect(winGain(0.005)).toBe('+1%')
    expect(winGain(0.034)).toBe('+3%')
  })
})
