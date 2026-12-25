import { describe, expect, it } from 'vitest'
import { startingSlots } from '../lineup'
import { gameRanges, leanOf, playerCV } from '../oneGame'
import type { PlayerMap } from '@/data/types'
import type { PlayerValue } from '../war'

const slots = startingSlots(['QB', 'RB', 'WR', 'WR', 'FLEX', 'BN', 'BN'])
const pl = (id: string, pos: string) => ({ id, name: id, pos, fpos: [pos], team: 'KC', status: null, injury: null, age: null, exp: null })
const players: PlayerMap = Object.fromEntries(
  [pl('q', 'QB'), pl('r1', 'RB'), pl('w1', 'WR'), pl('w2', 'WR'), pl('f', 'RB'), pl('boom', 'WR'), pl('steady', 'WR')].map((p) => [p.id, p]),
)
const roster = Object.keys(players)
// The two bench WRs project 12; boom swings wide, steady barely moves.
const proj: Record<string, number> = { q: 20, r1: 15, w1: 14, w2: 12.1, f: 13, boom: 12, steady: 12 }
const cvs: Record<string, number> = { q: 0.4, r1: 0.6, w1: 0.6, w2: 0.6, f: 0.6, boom: 1.2, steady: 0.25 }
const cv = (id: string) => cvs[id]

describe('one game', () => {
  it("runs each player's game as wide as his own spread, and nothing below zero", () => {
    const range = gameRanges(slots, roster, players, proj, cv, 25)
    expect(range('boom').high).toBeGreaterThan(range('steady').high)
    expect(range('boom').low).toBe(0)
    expect(range('steady').low).toBeGreaterThan(range('boom').low)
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
})
