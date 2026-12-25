// Odds worked out in one call, for tests: the app runs the same pieces some seasons at a time.
import { leverageOf, leverageRun, stakesOf, stakesRuns, type Forecast, type ForecastInput, type Leverage, type Stakes, type TradeSides } from '@/engine/forecast'
import { simulateSeason } from '@/engine/seasonBank'
import { drain } from '@/engine/trades'
import { recapOddsSteps, type RecapOddsInput } from '@/engine/recap'

export const weekStakes = (base: Forecast): Record<number, Stakes> => {
  const out: Record<number, Stakes> = {}
  for (const r of stakesRuns(base)) Object.assign(out, stakesOf(r.game, simulateSeason(r.aWins), simulateSeason(r.bWins)))
  return out
}

export const tradeLeverage = (input: ForecastInput, base: Forecast, trade: TradeSides): Leverage | null => {
  const run = leverageRun(input, base, trade)
  return run ? leverageOf(base, trade, simulateSeason(run)) : null
}

export const recapOdds = (opts: RecapOddsInput) => drain(recapOddsSteps(opts, null))
