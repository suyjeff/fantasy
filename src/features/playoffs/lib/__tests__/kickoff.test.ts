import { describe, expect, it } from 'vitest'
import { countdown, zonedInstant } from '@/engine/gameTime'
import { firstKickoff } from '../kickoff'

describe('zonedInstant', () => {
  it('reads Eastern standard time in December, to the minute', () => {
    expect(zonedInstant(2026, 12, 17, 20, 15).toISOString()).toBe('2026-12-18T01:15:00.000Z')
  })
  it('reads Eastern daylight time in September', () => {
    expect(zonedInstant(2026, 9, 10, 20, 20).toISOString()).toBe('2026-09-11T00:20:00.000Z')
  })
})

describe('firstKickoff', () => {
  const games = [
    { week: 15, home: 'KC', away: 'LAC', date: '2026-12-20' },
    { week: 15, home: 'SEA', away: 'LAR', date: '2026-12-17' },
    { week: 14, home: 'BUF', away: 'NE', date: '2026-12-10' },
  ]
  it("takes ESPN's earliest kickoff first", () => {
    const espn = { 'LAR@SEA': { start: Date.parse('2026-12-18T01:15:00Z') }, 'LAC@KC': { start: Date.parse('2026-12-20T18:00:00Z') }, 'X@Y': {} }
    expect(firstKickoff(15, espn, games)).toBe(Date.parse('2026-12-18T01:15:00Z'))
  })
  it("falls back to 8:15 PM Eastern on the week's earliest listed date", () => {
    expect(new Date(firstKickoff(15, {}, games)!).toISOString()).toBe('2026-12-18T01:15:00.000Z')
    // A week whose first listed game is on the Saturday opens then, not on a Thursday nobody plays.
    const saturday = [{ week: 16, home: 'DEN', away: 'LV', date: '2026-12-26' }, { week: 16, home: 'NYG', away: 'DAL', date: '2026-12-27' }]
    expect(new Date(firstKickoff(16, null, saturday)!).toISOString()).toBe('2026-12-27T01:15:00.000Z')
  })
  it('leaves cancelled games out of the fallback', () => {
    const withCancelled = [...games, { week: 15, home: 'BUF', away: 'MIA', date: '2026-12-16', status: 'canceled' }]
    expect(new Date(firstKickoff(15, null, withCancelled)!).toISOString()).toBe('2026-12-18T01:15:00.000Z')
  })
  it('is null with nothing to go on', () => {
    expect(firstKickoff(16, {}, games)).toBeNull()
    expect(firstKickoff(15, null, null)).toBeNull()
  })
})

describe('countdown', () => {
  const M = 60_000
  const text = (ms: number) => countdown(ms).parts.map(([n, u]) => `${n}${u}`).join(' ')
  it('splits days, hours and minutes, dropping leading zero units', () => {
    expect(text((3 * 1440 + 4 * 60 + 12) * M)).toBe('3d 4h 12m')
    expect(text((3 * 1440 + 12) * M)).toBe('3d 0h 12m')
    expect(text((4 * 60 + 12) * M)).toBe('4h 12m')
    expect(text(12 * M)).toBe('12m')
  })
  it('rounds minutes up, so the last minute still reads 1m', () => {
    expect(text(30_000)).toBe('1m')
    expect(text(11 * M + 1)).toBe('12m')
  })
  it('gives an ISO duration for <time>', () => {
    expect(countdown((3 * 1440 + 4 * 60 + 12) * M).iso).toBe('P3DT4H12M')
    expect(countdown(12 * M).iso).toBe('PT0H12M')
  })
})
