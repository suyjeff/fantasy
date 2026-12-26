// What the Swift tests run beside engine.js: the walk that wrote ios/Fixtures, and the reveal's gate, which no function of the
// engine's gives for a week of one's choosing. Built into the test target by recordings.test.ts.

import type { ScheduleGame } from '@/engine/context'
import { revealGate } from '@/engine/recap'
import type { Engine } from '../../src/native'
import { everyScreen, type League } from '../../src/native/__tests__/everyScreen'

const walk = {
  /** Every screen's cases for the league open now. */
  everyScreen: (league: string) => JSON.stringify(everyScreen((globalThis as unknown as { engine: Engine }).engine, JSON.parse(league) as League)),
  /** When each week's reveal unlocks, by Sleeper's schedule. */
  gates: (schedule: string) => {
    const games = JSON.parse(schedule) as ScheduleGame[]
    return JSON.stringify(Array.from({ length: 18 }, (_, i) => revealGate(games, i + 1)?.getTime() ?? null))
  },
}
export default walk
