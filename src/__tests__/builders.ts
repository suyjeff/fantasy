// Small builders two or more test files use.
import type { AcceptRead } from '@/engine/behavior'
import { seedsFrom } from '@/engine/bracket'
import type { Currency } from '@/engine/currency'
import type { Momentum } from '@/engine/momentum'
import type { TradeIdea } from '@/engine/trades'
import fx from './fixtures/bracket2025.json'

// The 2025 season of a real 12-team league (fixtures/bracket2025.json): points by week and team, and the seeds.
export const bracketPoints = Object.fromEntries(Object.entries(fx.points).map(([w, m]) => [Number(w), Object.fromEntries(Object.entries(m).map(([t, x]) => [Number(t), x as number]))]))
const div = Object.fromEntries(Object.entries(fx.div).map(([t, d]) => [Number(t), d as number]))
export const bracketOrder = seedsFrom(fx.rows, div)

export const idea = (partnerId: number, give: string[], get: string[]) => ({ partnerId, give, get }) as unknown as TradeIdea
export const read = (logit: number, perceivedAsk: number | null = 0): AcceptRead => ({
  index: Math.round(100 / (1 + Math.exp(-logit))),
  tier: 'fair',
  cap: null,
  capped: false,
  perceivedAsk,
  faab: null,
  reasons: [],
  signals: [],
  logit,
})

/** A league with nothing to say about who its players are, or how anyone is doing. */
export const PLAIN: Currency = { factor: {}, attached: new Set() }
export const CALM: Momentum = { form: {}, teams: {}, market: {} }

export const permutations = (xs: number[]): number[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])))
