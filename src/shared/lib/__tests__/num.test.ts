import { expect, it } from 'vitest'
import { mean, median, populationSd, quantile, sampleSd } from '../num'

it('answers an empty list the way its callers expect', () => {
  expect([mean([]), quantile([], 0.5), sampleSd([]), populationSd([]), median([])]).toEqual([0, 0, 0, 0, null])
})

it('spreads a sample over n - 1 and a whole group over n', () => {
  expect(sampleSd([2, 4, 6])).toBe(2)
  expect(populationSd([2, 4, 6])).toBeCloseTo(Math.sqrt(8 / 3), 12)
  expect(sampleSd([5])).toBe(0)
})

it('reads a quantile between the two nearest values', () => {
  expect(quantile([0, 10, 20], 0.25)).toBe(5)
  expect(quantile([0, 10, 20], 1)).toBe(20)
  expect(median([3, 1, 2, 10])).toBe(2.5)
})
