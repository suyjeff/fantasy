import { describe, expect, it } from 'vitest'
import type { Analysis } from '../analysis'
import { startingSlots } from '../lineup'
import { bestFreeAgent, findMoves, freeAgentsByPos } from '../moves'
import type { LeagueData } from '@/data/loadLeague'
import type { PlayerMap } from '@/data/types'

const players = {
  a: { name: 'A', pos: 'K', fpos: ['K'] },
  b: { name: 'B', pos: 'K', fpos: ['K'] },
  c: { name: 'C', pos: 'RB', fpos: ['RB'] },
  d: { name: 'D', pos: 'WR', fpos: ['WR'] },
} as unknown as PlayerMap
const pts = { a: 8, b: 9, c: 12, d: 11 }

describe('free agents for a slot', () => {
  it('names the best free agent at any eligible position, skipping the rostered and the excluded', () => {
    expect(bestFreeAgent(players, {}, ['K'], pts)).toBe('b')
    expect(bestFreeAgent(players, { b: 1 }, ['K'], pts)).toBe('a')
    expect(bestFreeAgent(players, {}, ['K'], pts, new Set(['b']))).toBe('a')
    expect(bestFreeAgent(players, {}, ['RB', 'WR'], pts)).toBe('c')
    expect(bestFreeAgent(players, {}, ['TE'], pts)).toBeNull()
  })

  it('re-ranks when the rosters change, even on the same week of points', () => {
    const free = {}
    const taken = { c: 2 }
    expect(freeAgentsByPos(players, free, pts).RB).toEqual(['c'])
    expect(freeAgentsByPos(players, taken, pts).RB).toBeUndefined()
  })
})

describe('this week’s lineup moves', () => {
  // Starters in slot order, each player's position and projection, and the starts they call for.
  const starts = (positions: string[], starters: string[], roster: Record<string, [string, number]>) => {
    const pool = Object.fromEntries(Object.entries(roster).map(([id, [pos]]) => [id, { name: id, pos, fpos: [pos] }]))
    const pts = Object.fromEntries(Object.entries(roster).map(([id, [, p]]) => [id, p]))
    const team = { rosterId: 1, players: Object.keys(roster), roster: { starters } }
    const data = { players: pool, horizon: [{ week: 5, pts }], context: {} } as unknown as LeagueData
    const analysis = { slots: startingSlots(positions), teamById: { 1: team }, rosteredBy: Object.fromEntries(team.players.map((id) => [id, 1])) } as unknown as Analysis
    return findMoves(data, analysis, 1).map((m) => [m.inId, m.outId, m.slot, m.gain])
  }

  it('gives every starter coming in someone to replace, and counts the lineup’s real gain', () => {
    expect(starts(['WR', 'FLEX'], ['wr2', 'rb2'], { wr1: ['WR', 20], rb1: ['RB', 15], wr2: ['WR', 5], rb2: ['RB', 2] })).toEqual([
      ['wr1', 'wr2', 'WR', 15],
      ['rb1', 'rb2', 'FLEX', 13],
    ])
  })

  it('names who sits when a kept starter has to change slots', () => {
    expect(starts(['RB', 'FLEX'], ['rb2', 'rb1'], { rb1: ['RB', 15], rb2: ['RB', 2], wr1: ['WR', 12] })).toEqual([['wr1', 'rb2', 'FLEX', 10]])
  })

  it('says a doubtful starter coming in and who covers him as one move, not two that disagree', () => {
    const pool = Object.fromEntries(['te1', 'te2'].map((id) => [id, { name: id, pos: 'TE', fpos: ['TE'] }]))
    const pts = { te1: 15, te2: 7 }
    const team = { rosterId: 1, players: ['te1', 'te2'], roster: { starters: ['te2'] } }
    const data = { players: pool, horizon: [{ week: 15, pts }], context: { te1: { notes: [{ kind: 'status', status: 'Out', week: 15, play: 0.5 }] } } } as unknown as LeagueData
    const analysis = { slots: startingSlots(['TE']), teamById: { 1: team }, rosteredBy: { te1: 1, te2: 1 } } as unknown as Analysis
    expect(findMoves(data, analysis, 1)).toMatchObject([{ kind: 'start', inId: 'te1', outId: 'te2', gain: 8, play: 0.5, backup: 'te2' }])
  })

  it('has no cover to call for where the one who covers starts already', () => {
    const pool = Object.fromEntries(['wr1', 'wr2'].map((id) => [id, { name: id, pos: 'WR', fpos: ['WR'] }]))
    const team = { rosterId: 1, players: ['wr1', 'wr2'], roster: { starters: ['wr2'] } }
    // A tenth of a point apart: too little to call for the change itself.
    const data = { players: pool, horizon: [{ week: 17, pts: { wr1: 11.1, wr2: 11 } }], context: { wr1: { notes: [{ kind: 'status', status: 'Questionable', week: 17, play: 0.5 }] } } } as unknown as LeagueData
    const analysis = { slots: startingSlots(['WR']), teamById: { 1: team }, rosteredBy: { wr1: 1, wr2: 1 } } as unknown as Analysis
    expect(findMoves(data, analysis, 1)).toEqual([])
  })
})
