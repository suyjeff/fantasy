import { describe, expect, it } from 'vitest'
import { gameFrom, gameRange, gameSd, leanOf } from '../oneGame'

describe('one game', () => {
  it('runs wider for a bigger projection, though less than in proportion', () => {
    expect(gameSd('WR', 16)).toBeGreaterThan(gameSd('WR', 8))
    expect(gameSd('WR', 16) / 16).toBeLessThan(gameSd('WR', 8) / 8)
    expect(gameSd('QB', 0)).toBe(0)
  })

  it('reaches further up than down, and never below zero', () => {
    const { low, high } = gameRange('RB', 12)
    expect(low).toBeGreaterThan(0)
    expect(high - 12).toBeGreaterThan(12 - low)
    expect(gameRange('WR', 0)).toEqual({ low: 0, high: 0 })
  })

  it('draws a gamma: a floor of zero, a flat game with no spread', () => {
    expect(gameFrom(10, 6, -5)).toBe(0)
    expect(gameFrom(10, 0, 2)).toBe(10)
    expect(gameFrom(0, 6, 2)).toBe(0)
    expect(gameFrom(10, 6, 1)).toBeGreaterThan(gameFrom(10, 6, 0))
  })

  it('reads the lean from the odds', () => {
    expect(leanOf(0.3)).toBe('ceiling')
    expect(leanOf(0.5)).toBeNull()
    expect(leanOf(0.7)).toBe('floor')
  })
})
