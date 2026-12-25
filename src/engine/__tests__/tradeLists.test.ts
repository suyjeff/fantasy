import { describe, expect, it } from 'vitest'
import type { TradeIdea } from '@/engine/trades'
import { tradeTags } from '../tradeLists'

const idea = (myGain: number, theirGain: number, mutual: number) => ({ myGain, theirGain, mutual }) as TradeIdea

describe('the tags on suggested trades', () => {
  const best = idea(3, 0.2, 0.2)
  const helps = idea(2, 1.5, 1.5)
  const likely = idea(1, 0.4, 0.4)
  const hidden = idea(1.5, 0.3, 0.3)
  const chance = new Map([[best, 20], [helps, 35], [likely, 60], [hidden, 90]])
  const tags = (shown: TradeIdea[]) => tradeTags([best, helps, likely, hidden], shown, (i) => chance.get(i)!)

  it('calls the likeliest yes on show the easiest sell, not the one that helps them most', () => {
    const t = tags([best, helps, likely])
    expect(t.get(likely)).toBe('Easiest sell')
    expect(t.get(helps)).toBe('Most even')
    expect(t.get(best)).toBe('Best for you')
    expect(t.has(hidden)).toBe(false)
  })

  it('gives a trade one tag', () => {
    expect([...tags([best])]).toEqual([[best, 'Best for you'], [helps, 'Most even']])
    expect(tradeTags([], [], () => 0).size).toBe(0)
  })
})
