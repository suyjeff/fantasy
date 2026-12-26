// A kernel host that plays with the engine's own TypeScript, given only what crosses to a host: it reads the flattened
// numbers back into an input of its own, plays that, and returns only counts. What it gets wrong, the format leaves out.
import { lockKey, type SimInput } from '@/engine/forecast'
import type { KernelHost } from '@/engine/kernelHost'
import { bankSteps, drawSteps, leverCountSteps, newBank, reachSteps, type Bank, type BankRun } from '@/engine/seasonBank'
import { drain } from '@/engine/trades'

/** The input a run was flattened from, as far as playing it goes. */
export const unflatten = (ints: Int32Array, nums: Float64Array): SimInput => {
  let i = 0
  let x = 0
  const int = () => ints[i++]
  const num = () => nums[x++]
  const list = <T>(count: number, one: () => T) => Array.from({ length: count }, one)
  const [seed, from, sims, n, nPlayoff, size, G, R, W, median] = list(10, int)
  const teams = list(n, int)
  const wins = list(n, int)
  const division = list(n, int)
  list(size, int)
  const lengths = list(R, int)
  const weeks = list(W, int)
  const games = list(G, () => ({ week: int(), a: teams[int()], b: teams[int()], lock: int() }))
  const [sigma, tau] = list(2, num)
  const pf = list(n, num)
  const roundMean = list(R, () => list(n, num))
  const means = new Map<string, number>()
  games.forEach((g) => {
    means.set(`${g.a}:${g.week}`, num())
    means.set(`${g.b}:${g.week}`, num())
  })
  if (i !== ints.length || x !== nums.length) throw new Error('not a flattened run')
  const playoffRounds = lengths.map((k) => weeks.splice(0, k))
  // A round's expectation is one number for all its weeks: it goes on the first.
  playoffRounds.forEach((ws, r) => ws.forEach((w, k) => teams.forEach((t, j) => means.set(`${t}:${w}`, k ? 0 : roundMean[r][j]))))
  return {
    teams,
    record: Object.fromEntries(teams.map((t, j) => [t, { wins: wins[j] / 2, losses: 0, ties: 0, pf: pf[j] }])),
    schedule: games.map(({ week, a, b }) => ({ week, a, b })),
    playoffWeeks: [],
    playoffRounds,
    playoffTeams: nPlayoff,
    mean: (t, w) => means.get(`${t}:${w}`)!,
    sigma,
    tau,
    sims,
    seed: seed >>> 0,
    from,
    locks: Object.fromEntries(games.flatMap((g) => (g.lock < 0 ? [] : [[lockKey(g), g.lock ? g.a : g.b]]))),
    divisions: division.some((d) => d >= 0) ? Object.fromEntries(teams.flatMap((t, j) => (division[j] < 0 ? [] : [[t, division[j]]]))) : undefined,
    median: median === 1,
  }
}

const counted = ({ counts, mine }: BankRun, teams: number[]) => {
  const out = teams.flatMap((t) => {
    const o = counts.teams[t]
    return [o.wins * 2, o.playoffs, o.bye, o.final, o.title, ...o.seeds.slice(1)]
  })
  if (mine) {
    const whom = (met: Record<number, number> = {}) => [-1, ...teams].map((t) => met[t] ?? 0)
    out.push(...mine.byRecord.flatMap((r) => [r.n, r.in]), ...mine.rounds.flatMap((r) => [r.win, ...whom(r.opp)]), ...teams.flatMap((_, i) => whom(mine.firstBySeed[i + 1])))
  }
  return Int32Array.from(out)
}

/** `held`: the banks not released yet. */
export const testKernel = (): KernelHost & { held: Map<number, Bank> } => {
  const held = new Map<number, Bank>()
  let last = 0
  const bank = (handle: number) => {
    const b = held.get(handle)
    if (!b) throw new Error(`no bank ${handle}`)
    return b
  }
  const drawn = (ints: Int32Array, nums: Float64Array) => {
    const input = unflatten(ints, nums)
    return drain(drawSteps(newBank(input, input.sims, null)))
  }
  const play = (b: Bank, ints: Int32Array, nums: Float64Array, me: number) => {
    const input = unflatten(ints, nums)
    return counted(drain(bankSteps(b, input, me < 0 ? null : input.teams[me])), input.teams)
  }
  return {
    held,
    draw: (ints, nums) => {
      held.set(++last, drawn(ints, nums))
      return last
    },
    play: (handle, ints, nums, me) => play(bank(handle), ints, nums, me),
    levers: (handle, ints, nums, me, sims) => {
      const input = unflatten(ints, nums)
      const { c, inA, inB } = drain(leverCountSteps(bank(handle), input, me < 0 ? NaN : input.teams[me], sims))
      return Int32Array.from(c.games.flatMap((_, gi) => [inA(gi), inB(gi)]))
    },
    reach: (handle, ints, nums) => {
      const b = bank(handle)
      const input = unflatten(ints, nums)
      const { reach, win } = drain(reachSteps(b, input))
      return Int32Array.from(input.teams.flatMap((t) => reach[t].flatMap((x, r) => [Math.round(x * b.sims), Math.round(win[t][r] * b.sims)])))
    },
    sim: (ints, nums) => play(drawn(ints, nums), ints, nums, -1),
    release: (handle) => {
      bank(handle)
      held.delete(handle)
    },
  }
}
