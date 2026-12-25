// Seasons played by the host instead of by this code. The iPhone app runs the engine without a JIT, where playing seasons
// is nearly all of the cost, so it sets a kernel (ios/Packages/Engine/Sources/Kernel, in Swift) that draws, plays and counts
// them. The schedule, the clinches and every division and rounding stay in seasonBank.ts, on its counts. Nothing sets one on
// the web.
//
// Numbers cross as two typed arrays in and one back, laid out as below. A change here is a change to the Swift.
//
// A run, `ints` (Int32) then `nums` (Float64), each list straight after the one before:
//
//   ints  seed (the unsigned 32 bits, reinterpreted), from, sims, n (teams), nPlayoff, size (bracket slots, 0: no
//         playoffs), G (games), R (rounds: log2 size), W (weeks in all rounds), median (0 or 1)
//         n     roster ids
//         n     wins so far, doubled (a tie is half a win)
//         n     division, numbered from 0; -1: none
//         size  the seed in each bracket slot, from 1; a seed past nPlayoff is an empty slot, and its opponent has a bye
//         R     weeks in each round
//         W     those weeks, round after round
//         G×4   week, team a, team b (indices into the roster ids), result: -1 open, 1 a wins, 0 b wins. In week order
//   nums  sigma, tau
//         n     points so far
//         R×n   expected points over all of a round's weeks, round by round
//         G×2   expected points, a then b
//
// Every number is finite. Counts come back as Int32:
//
//   play, sim   n rows of 5 + n: wins doubled, playoffs, byes, finals, titles, then seasons as seed 1..n.
//               With a team to follow (`me`), then, where "whom" is 1 + n counts, a bye first and then each opponent by index:
//                 (its open games + 1) × 2   by wins in those games: seasons, and those that made the playoffs
//                 R × (1 + whom)             seasons it won the round (a bye is a win), and whom it met there
//                 n × whom                   by its seed from 1: whom it met in the first round
//   levers      G×2: seasons `me` made the playoffs with a winning, then with b winning; a locked game's are 0
//   reach       n×R×2: seasons the team was in the round, and won it. A bye is in it and wins it
//
// Teams are ordered by wins, then points, then index (seedOrder in forecast.ts puts division winners first).

import { SIM, type Compiled, type SimInput } from './forecast'
import type { BankRun } from './seasonBank'

/**
 * Plays flattened runs; throws on one it can't read. `draw` keeps a run's seasons under a handle until `release`; the runs
 * played from it have its teams, games and rounds, and may differ in results, record, expectations, sigma and tau. Its
 * seed, from and sims are the ones that count. `me` is a team's index; -1 follows nobody (in `levers`, it is always in).
 */
export type KernelHost = {
  draw(ints: Int32Array, nums: Float64Array): number
  play(bank: number, ints: Int32Array, nums: Float64Array, me: number): Int32Array
  /** `sims` caps the seasons at the bank's first so many. */
  levers(bank: number, ints: Int32Array, nums: Float64Array, me: number, sims: number): Int32Array
  reach(bank: number, ints: Int32Array, nums: Float64Array): Int32Array
  /** draw, play for nobody and release in one, without keeping the seasons. */
  sim(ints: Int32Array, nums: Float64Array): Int32Array
  release(bank: number): void
}

export let kernel: KernelHost | null = null
/** Banks already made stay with the side that made them. */
export const setKernel = (host: KernelHost | null) => void (kernel = host)

/** A run as the kernel reads it, from its input and what `compile` made of it. */
export const flatten = (input: SimInput, c: Compiled): [Int32Array, Float64Array] => {
  const { teams, record, divisions } = input
  const rec = teams.map((t) => record[t] ?? { wins: 0, ties: 0, pf: 0 })
  const named = teams.map((t) => divisions?.[t])
  const known = [...new Set(named)].filter((d) => d != null)
  const weeks = c.rounds.flat()
  return [
    Int32Array.from([
      ...[input.seed ?? SIM.seed, input.from ?? 0, input.sims, c.n, c.nPlayoff, c.size, c.games.length, c.rounds.length, weeks.length, input.median ? 1 : 0],
      ...teams,
      ...rec.map((r) => r.wins * 2 + r.ties),
      ...named.map((d) => (d == null ? -1 : known.indexOf(d))),
      ...c.order,
      ...c.rounds.map((ws) => ws.length),
      ...weeks,
      ...c.games.flatMap((g) => [g.week, g.ia, g.ib, g.lock === undefined ? -1 : g.lock === g.a ? 1 : 0]),
    ]),
    Float64Array.from([input.sigma, input.tau, ...rec.map((r) => r.pf), ...c.roundMean.flatMap((m) => [...m]), ...c.games.flatMap((g) => [g.ma, g.mb])]),
  ]
}

/** `play`'s counts as the run they are; `mi` is the team followed, -1 for none. */
export const readPlay = (counts: Int32Array, sims: number, input: SimInput, c: Compiled, mi: number): BankRun => {
  const { teams } = input
  const { n } = c
  let at = 0
  const next = () => counts[at++]
  const tally: BankRun['counts']['teams'] = {}
  for (const t of teams) tally[t] = { wins: next() / 2, playoffs: next(), bye: next(), final: next(), title: next(), seeds: [0, ...teams.map(next)] }
  const run: BankRun = { counts: { sims, clinch: c.clinch, teams: tally }, mine: null }
  if (mi < 0) return run
  /** Only those it met, as the TypeScript counts them. */
  const whom = () => {
    const met: Record<number, number> = {}
    let total = 0
    for (const id of [-1, ...teams]) {
      const x = next()
      total += x
      if (x) met[id] = x
    }
    return { met, total }
  }
  const open = c.games.filter((g) => (g.ia === mi || g.ib === mi) && g.lock === undefined).map(({ week, a, b }) => ({ week, a, b }))
  const byRecord = Array.from({ length: open.length + 1 }, () => ({ n: next(), in: next() }))
  const rounds = c.rounds.map(() => {
    const win = next()
    const { met, total } = whom()
    return { reach: total, win, opp: met }
  })
  const firstBySeed: Record<number, Record<number, number>> = {}
  for (let seed = 1; seed <= n; seed++) {
    const { met, total } = whom()
    if (total) firstBySeed[seed] = met
  }
  run.mine = { sims, open, byRecord, rounds, firstBySeed }
  return run
}
