import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { warningsOf } from '../warnings'

const source = ['loadLeague.ts', 'espn.ts'].map((f) => readFileSync(`src/data/${f}`, 'utf8')).join('\n')

test('what didn’t load is said short, and what nobody can use is left out', () => {
  expect(
    warningsOf([
      'Player stats are missing for 1 week. That week counts rostered players only.',
      'Player stats are missing for 2 weeks. Those weeks count rostered players only.',
      '3 ESPN scoring rules have no match in Sleeper’s stats and are left out of projections (stat ids 1, 2, 3).',
      '1 ESPN scoring rule has no match in Sleeper’s stats and is left out of projections (stat ids 1).',
      'ESPN lineup slots with no counterpart here are left out: P, HC.',
      'ESPN stat 25 scores 6 for slot 4 rather than 4; it is scored 4 for everyone here.',
      'Expert rankings aren’t available right now.',
    ]),
  ).toEqual([
    'Player stats are missing for 1 week.',
    'Player stats are missing for 2 weeks.',
    '3 scoring rules aren’t in projections.',
    '1 scoring rule isn’t in projections.',
    'Some lineup slots aren’t supported: P, HC.',
    'Expert rankings aren’t available right now.',
  ])
})

test('every one it words again is still said that way where it comes from', () => {
  for (const start of ['Sleeper’s stats didn’t load', 'Player stats are missing for ', 'Last year’s stats didn’t load', 'No scoring data available yet', 'Season not started', 'Injury history unavailable', 'Projections unavailable', 'This ESPN league scores by categories', 'ESPN lineup slots with no counterpart here are left out: ', 'has no separate Sleeper stat', 'ESPN stat ', 'ESPN scoring '])
    expect(source).toContain(start)
})
