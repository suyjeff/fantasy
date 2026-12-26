// The forecast's seasons, drawn once and replayed for any locks and luck. Drawing (a hash and an inverse normal per
// draw, src/engine/forecast simNormal) is most of a simulation's cost; adding the kept draws up is cheap. Every season the
// app plays is played here, whether its draws are kept for replays or used once, or by a host's kernel (kernelHost.ts).

import { compile, finishSim, lockedScores, lockKey, LEVEL_SLOT, seedOrder, simNormal, SIM, stakesOf, stakesRuns, type Compiled, type Forecast, type SimCounts, type SimInput, type SimTeam, type Stakes } from './forecast'
import { flatten, kernel, readPlay, type KernelHost } from './kernelHost'

export type Bank = {
  /** The run the draws are for, without locks; luck and locks are applied when it is played. */
  input: SimInput
  c: Compiled
  sims: number
  /** Seasons held at once: all of them, or a few for a run played once. */
  held: number
  n: number
  /** Regular-season games, in compile() order. */
  G: number
  /** Playoff weeks across all rounds (placeholders included). */
  W: number
  roundAt: number[]
  level: Float64Array
  game: Float64Array
  /** Drawn as a bracket first needs them (NaN until then): half the league never plays a playoff week. */
  playoff: Float64Array
  drawn: number
  /** The host that plays these seasons, and its handle on them once drawn; the arrays above are then empty. */
  host: KernelHost | null
  handle: number | null
}

/** Whoever makes a bank releases it (releaseBank) when nothing will play it again. */
export const newBank = (input: SimInput, held = input.sims, host = kernel): Bank => {
  const c = compile({ ...input, locks: undefined })
  const roundAt: number[] = []
  let W = 0
  for (const ws of c.rounds) {
    roundAt.push(W)
    W += ws.length
  }
  const room = host ? 0 : held
  return { input, c, sims: input.sims, held, n: c.n, G: c.games.length, W, roundAt, level: new Float64Array(room * c.n), game: new Float64Array(room * c.games.length * 2), playoff: new Float64Array(room * W * c.n), drawn: 0, host, handle: null }
}

/** The catch for a bank dropped without a release (a job abandoned between steps). */
const dropped = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry<{ host: KernelHost; handle: number }>(({ host, handle }) => host.release(handle))

/** Frees a host's seasons; nothing to do for a bank of our own, which is garbage like anything else. */
export const releaseBank = (b: Bank) => {
  if (b.handle === null) return
  dropped?.unregister(b)
  b.host!.release(b.handle)
  b.handle = null
}

const handleOf = (b: Bank) => {
  if (b.handle === null) throw new Error('a bank played before it was drawn, or after its release')
  return b.handle
}

const drawBank = (b: Bank, upTo: number) => {
  const { input, c, n, G, W, held } = b
  const seed = input.seed ?? SIM.seed
  const from = input.from ?? 0
  const end = Math.min(upTo, b.sims)
  for (let k = b.drawn; k < end; k++) {
    const s = from + k
    const h = k % held
    b.playoff.fill(NaN, h * W * n, (h + 1) * W * n)
    for (let i = 0; i < n; i++) b.level[h * n + i] = simNormal(seed, s, LEVEL_SLOT, input.teams[i])
    for (let gi = 0; gi < G; gi++) {
      const g = c.games[gi]
      b.game[(h * G + gi) * 2] = simNormal(seed, s, g.week, g.a)
      b.game[(h * G + gi) * 2 + 1] = simNormal(seed, s, g.week, g.b)
    }
  }
  b.drawn = Math.max(b.drawn, end)
}

/** One team followed through a run: its records in its open games and who it meets in each round. */
type MineStats = {
  sims: number
  /** The team's open games (not locked), in order. */
  open: { week: number; a: number; b: number }[]
  /** Indexed by wins in the open games: seasons with that record, and how many of them got in. */
  byRecord: { n: number; in: number }[]
  /** Each playoff round: seasons it played in it, won it, and against whom (−1: a bye). */
  rounds: { reach: number; win: number; opp: Record<number, number> }[]
  /** Its first playoff game by seed: the opponent's roster id (−1: a bye), counted. */
  firstBySeed: Record<number, Record<number, number>>
}

export type BankRun = { counts: SimCounts; mine: MineStats | null }

type Play = { c: Compiled; input: SimInput; sigma: number; tau: number; sd: number; mi: number; myGames: number[] }

const prepare = (b: Bank, input: SimInput, me: number | null): Play => {
  const c = compile(input)
  const mi = me == null ? -1 : input.teams.indexOf(me)
  const myGames: number[] = []
  if (mi >= 0) c.games.forEach((g, gi) => (g.a === me || g.b === me) && g.lock === undefined && myGames.push(gi))
  return { c, input, sigma: input.sigma, tau: input.tau, sd: Math.SQRT2 * input.sigma, mi, myGames }
}

/** Season k's regular season; `flipGi` locks one more game, to `flipTo`, for this season. */
const playRegular = (b: Bank, p: Play, k: number, s: Season, flipGi = -1, flipTo = 0) => {
  const { c, input, sigma, tau, sd } = p
  const { n, G } = b
  const { teams, record } = input
  const { wins, pf, level, sc, won } = s
  const h = k % b.held
  for (let i = 0; i < n; i++) {
    const r = record[teams[i]] ?? { wins: 0, losses: 0, ties: 0, pf: 0 }
    wins[i] = r.wins + r.ties * 0.5
    pf[i] = r.pf
    level[i] = tau * b.level[h * n + i]
  }
  let start = 0
  const week: { i: number; x: number }[] = []
  for (let gi = 0; gi < G; gi++) {
    const g = c.games[gi]
    let sa = g.ma + level[g.ia] + sigma * b.game[(h * G + gi) * 2]
    let sb = g.mb + level[g.ib] + sigma * b.game[(h * G + gi) * 2 + 1]
    const lock = gi === flipGi ? flipTo : g.lock
    if (lock !== undefined) [sa, sb] = lockedScores(lock === g.a, sa, sb, g.ma + level[g.ia] - g.mb - level[g.ib], sd)
    sc[gi * 2] = sa
    sc[gi * 2 + 1] = sb
    pf[g.ia] += sa
    pf[g.ib] += sb
    if (sa > sb) {
      wins[g.ia]++
      won[gi] = 1
    } else {
      wins[g.ib]++
      won[gi] = 0
    }
    if (input.median) {
      week.push({ i: g.ia, x: sa }, { i: g.ib, x: sb })
      if (gi + 1 === c.weekEnds[start]) {
        week.sort((x, y) => y.x - x.x)
        for (let j = 0; j < Math.floor(week.length / 2); j++) wins[week[j].i]++
        week.length = 0
        start++
      }
    }
  }
}

type Season = { wins: Float64Array; pf: Float64Array; level: Float64Array; sc: Float64Array; won: Uint8Array; order: number[] }
const season = (b: Bank): Season => ({
  wins: new Float64Array(b.n),
  pf: new Float64Array(b.n),
  level: new Float64Array(b.n),
  sc: new Float64Array(b.G * 2),
  won: new Uint8Array(b.G),
  order: Array.from({ length: b.n }, (_, i) => i),
})

/** seedOrder's standings; without divisions a stable insertion sort into a reused array, several times faster. */
const standingsOf = (p: Play, s: Season): number[] => {
  const { wins, pf, order } = s
  const { teams, divisions } = p.input
  if (divisions)
    return seedOrder(
      teams.map((_, i) => i),
      (i) => wins[i],
      (i) => pf[i],
      (i) => divisions[teams[i]],
    )
  for (let i = 0; i < order.length; i++) {
    let j = i - 1
    while (j >= 0 && (wins[i] > wins[order[j]] || (wins[i] === wins[order[j]] && pf[i] > pf[order[j]]))) {
      order[j + 1] = order[j]
      j--
    }
    order[j + 1] = i
  }
  return order
}

/** Team index `mi`'s place (0 is first): the teams the stable sort puts ahead of it. */
const rankOf = (p: Play, s: Season, mi: number) => {
  if (p.input.divisions) return standingsOf(p, s).indexOf(mi)
  const { wins, pf } = s
  let r = 0
  for (let j = 0; j < wins.length; j++)
    if (j !== mi && (wins[j] > wins[mi] || (wins[j] === wins[mi] && (pf[j] > pf[mi] || (pf[j] === pf[mi] && j < mi))))) r++
  return r
}

/** One playoff game: the round, its sides (y null: a bye), who won, their scores. */
type OnGame = (round: number, x: number, y: number | null, w: number, sx: number, sy: number) => void

/** Season k's bracket (fixed; empty slots are byes), each game told to `onGame`. */
const playBracket = (b: Bank, p: Play, k: number, standings: number[], level: Float64Array, onGame?: OnGame) => {
  const { c, sigma } = p
  const { n, W, input } = b
  if (!c.size) return { finalists: [] as number[], champion: null as number | null }
  let alive: (number | null)[] = c.order.map((seedNo) => (seedNo <= c.nPlayoff ? standings[seedNo - 1] : null))
  let finalists: number[] = []
  let round = 0
  while (alive.length > 1) {
    // The last two standing are the finalists, whatever the bracket size.
    if (alive.length === 2) finalists = alive.filter((x): x is number => x !== null)
    const ws = c.rounds[round]
    const score = (i: number) => {
      let x = c.roundMean[round][i]
      for (let j = 0; j < ws.length; j++) {
        const at = ((k % b.held) * W + b.roundAt[round] + j) * n + i
        if (b.playoff[at] !== b.playoff[at]) b.playoff[at] = simNormal(input.seed ?? SIM.seed, (input.from ?? 0) + k, ws[j], input.teams[i])
        x += level[i] + sigma * b.playoff[at]
      }
      return x
    }
    const next: (number | null)[] = []
    for (let m = 0; m < alive.length; m += 2) {
      const x = alive[m]
      const y = alive[m + 1]
      if (x === null || y === null) {
        const t = x ?? y
        next.push(t)
        if (t !== null) onGame?.(round, t, null, t, 0, 0)
        continue
      }
      const sx = score(x)
      const sy = score(y)
      const w = sx >= sy ? x : y
      next.push(w)
      onGame?.(round, x, y, w, sx, sy)
    }
    alive = next
    round++
  }
  return { finalists, champion: alive[0] ?? null }
}

/** A run from a drawn bank, in steps: `input` carries the locks and luck, `me` the team to follow. */
const bankRunner = (b: Bank, input: SimInput, me: number | null) => {
  const p = prepare(b, input, me)
  const { c } = p
  const { n } = b
  const teams = input.teams
  const tally: SimCounts['teams'] = {}
  for (const t of teams) tally[t] = { wins: 0, playoffs: 0, bye: 0, final: 0, title: 0, seeds: Array(n + 1).fill(0) }
  const mine: MineStats | null =
    p.mi >= 0
      ? {
          sims: 0,
          open: p.myGames.map((gi) => ({ week: c.games[gi].week, a: c.games[gi].a, b: c.games[gi].b })),
          byRecord: Array.from({ length: p.myGames.length + 1 }, () => ({ n: 0, in: 0 })),
          rounds: c.rounds.map(() => ({ reach: 0, win: 0, opp: {} })),
          firstBySeed: {},
        }
      : null
  const s = season(b)
  const { wins, won } = s
  let mySeed = 0
  const follow: OnGame | undefined = mine
    ? (round, x, y, w) => {
        if (x !== p.mi && y !== p.mi) return
        const other = y === null ? -1 : teams[x === p.mi ? y : x]
        const rd = mine.rounds[round]
        rd.reach++
        if (w === p.mi) rd.win++
        rd.opp[other] = (rd.opp[other] ?? 0) + 1
        if (round > 0) return
        const f = (mine.firstBySeed[mySeed] ??= {})
        f[other] = (f[other] ?? 0) + 1
      }
    : undefined
  let k = 0
  const step = (count: number) => {
    const end = Math.min(b.sims, k + count)
    for (; k < end; k++) {
      playRegular(b, p, k, s)
      const standings = standingsOf(p, s)
      if (mine) mySeed = standings.indexOf(p.mi) + 1
      const { finalists, champion } = playBracket(b, p, k, standings, s.level, follow)
      standings.forEach((i, rank) => {
        const o = tally[teams[i]]
        o.seeds[rank + 1]++
        o.wins += wins[i]
        if (rank < c.nPlayoff && c.size) o.playoffs++
        if (rank < c.byes) o.bye++
      })
      for (const f of finalists) tally[teams[f]].final++
      if (champion !== null) tally[teams[champion]].title++
      if (mine) {
        let w = 0
        for (const gi of p.myGames) if ((won[gi] === 1) === (c.games[gi].a === me)) w++
        const rec = mine.byRecord[w]
        rec.n++
        if (mySeed <= c.nPlayoff && c.size) rec.in++
        mine.sims++
      }
    }
    return k >= b.sims
  }
  const result = (): BankRun => ({ counts: { sims: k, clinch: c.clinch, teams: tally }, mine })
  return { step, result }
}

export const bankOdds = (r: BankRun): Record<number, SimTeam> => finishSim(r.counts)

/** A team's playoff odds if `a` wins one open game and if `b` does. */
export type Lever = { key: string; week: number; a: number; b: number; ifA: number; ifB: number; swing: number }

/**
 * Every open game priced for `me`, exactly as a run with that one more lock: in each season the side that won needs
 * nothing, so only the other side is played. `sims` caps the seasons (a quick first pass).
 */
const leverRunner = (b: Bank, input: SimInput, me: number, sims = b.sims) => {
  const p = prepare(b, input, me)
  const { c } = p
  const open: number[] = []
  c.games.forEach((g, gi) => g.lock === undefined && open.push(gi))
  const inA = new Float64Array(b.G)
  const inB = new Float64Array(b.G)
  const s = season(b)
  const s2 = season(b)
  const end = Math.min(sims, b.sims)
  const isIn = (x: Season) => c.size > 0 && rankOf(p, x, p.mi) < c.nPlayoff
  // A flipped score can change a week's median results, so a median league replays the season; otherwise only the
  // two teams' wins and points change, patched in place and put back.
  const replay = !!input.median
  let k = 0
  const step = (count: number) => {
    const stop = Math.min(end, k + Math.max(1, Math.ceil(count)))
    for (; k < stop; k++) {
      playRegular(b, p, k, s)
      const base = isIn(s) ? 1 : 0
      const { wins, pf, level, sc, won } = s
      for (const gi of open) {
        const g = c.games[gi]
        const aWon = won[gi] === 1
        let flipped: number
        if (replay) {
          playRegular(b, p, k, s2, gi, aWon ? g.b : g.a)
          flipped = isIn(s2) ? 1 : 0
        } else {
          const [sa, sb] = lockedScores(!aWon, sc[gi * 2], sc[gi * 2 + 1], g.ma + level[g.ia] - g.mb - level[g.ib], p.sd)
          const w0 = wins[g.ia]
          const w1 = wins[g.ib]
          const p0 = pf[g.ia]
          const p1 = pf[g.ib]
          wins[g.ia] += aWon ? -1 : 1
          wins[g.ib] += aWon ? 1 : -1
          pf[g.ia] = p0 - sc[gi * 2] + sa
          pf[g.ib] = p1 - sc[gi * 2 + 1] + sb
          flipped = isIn(s) ? 1 : 0
          wins[g.ia] = w0
          wins[g.ib] = w1
          pf[g.ia] = p0
          pf[g.ib] = p1
        }
        if (aWon) {
          inA[gi] += base
          inB[gi] += flipped
        } else {
          inB[gi] += base
          inA[gi] += flipped
        }
      }
    }
    return k >= end
  }
  /** Work per season, in plain seasons. */
  const weight = 1 + (replay ? open.length : open.length / 8)
  const result = (): LeverCounts => ({ c, sims: k, inA: (gi) => inA[gi], inB: (gi) => inB[gi] })
  return { step, result, weight }
}

/** Seasons `me` is in with a game's side a winning and with b, by game. */
type LeverCounts = { c: Compiled; sims: number; inA: (gi: number) => number; inB: (gi: number) => number }

const leversOf = ({ c, sims, inA, inB }: LeverCounts): Lever[] =>
  c.games.flatMap((g, gi) => {
    if (g.lock !== undefined) return []
    const ifA = Math.round((inA(gi) / Math.max(1, sims)) * 1000) / 1000
    const ifB = Math.round((inB(gi) / Math.max(1, sims)) * 1000) / 1000
    return [{ key: lockKey(g), week: g.week, a: g.a, b: g.b, ifA, ifB, swing: Math.abs(ifA - ifB) }]
  })

/** Biggest swing first; ties keep the calendar order. */
export const byLeverage = (levers: Lever[]) => [...levers].sort((x, y) => y.swing - x.swing || x.week - y.week)

/**
 * Every team's chance to play in each playoff round and to win it, over the bank's seasons with `input`'s locks: the
 * bracket odds for everyone, the same seasons as the odds. Index r of `reach` is round r; `title` is the last win.
 */
export type ReachRun = { reach: Record<number, number[]>; win: Record<number, number[]> }

/** A round's odds from its counts, by team index and round. */
const reachOf = (teams: number[], rounds: number, sims: number, reach: (i: number, r: number) => number, win: (i: number, r: number) => number): ReachRun => {
  const out: ReachRun = { reach: {}, win: {} }
  teams.forEach((t, i) => {
    out.reach[t] = Array.from({ length: rounds }, (_, r) => reach(i, r) / Math.max(1, sims))
    out.win[t] = Array.from({ length: rounds }, (_, r) => win(i, r) / Math.max(1, sims))
  })
  return out
}

export function* reachSteps(b: Bank, input: SimInput, slice = 200): Generator<void, ReachRun> {
  if (b.host) {
    yield
    const c = compile(input)
    const R = c.rounds.length
    const got = b.host.reach(handleOf(b), ...flatten(input, c))
    return reachOf(input.teams, R, b.sims, (i, r) => got[(i * R + r) * 2], (i, r) => got[(i * R + r) * 2 + 1])
  }
  const p = prepare(b, input, null)
  const teams = input.teams
  const reach = teams.map(() => new Float64Array(p.c.rounds.length))
  const win = teams.map(() => new Float64Array(p.c.rounds.length))
  const s = season(b)
  // A bye reaches and wins its round.
  const count: OnGame = (round, x, y, w) => {
    reach[x][round]++
    if (y !== null) reach[y][round]++
    win[w][round]++
  }
  let k = 0
  while (k < b.sims) {
    const end = Math.min(b.sims, k + slice)
    for (; k < end; k++) {
      playRegular(b, p, k, s)
      playBracket(b, p, k, standingsOf(p, s), s.level, count)
    }
    if (k < b.sims) yield
  }
  return reachOf(teams, p.c.rounds.length, k, (i, r) => reach[i][r], (i, r) => win[i][r])
}

// Generators for src/engine/simRunner runSteps. A host plays a whole run in one step, given a turn before it.

export function* drawSteps(b: Bank): Generator<void, Bank> {
  if (b.host && b.handle === null) {
    yield
    const handle = b.host.draw(...flatten(b.input, b.c))
    dropped?.register(b, { host: b.host, handle }, b)
    b.handle = handle
    b.drawn = b.sims
  }
  while (b.drawn < b.sims) {
    drawBank(b, b.drawn + 16)
    yield
  }
  return b
}

export function* bankSteps(b: Bank, input: SimInput, me: number | null = null, slice = 120): Generator<void, BankRun> {
  if (b.host) {
    yield
    const c = compile(input)
    const mi = me == null ? -1 : input.teams.indexOf(me)
    return readPlay(b.host.play(handleOf(b), ...flatten(input, c), mi), b.sims, input, c, mi)
  }
  const r = bankRunner(b, input, me)
  while (!r.step(slice)) yield
  return r.result()
}

/** A step at a time, `me`'s seasons in the playoffs either way of every open game: what leverSteps prices. */
export function* leverCountSteps(b: Bank, input: SimInput, me: number, sims = b.sims): Generator<void, LeverCounts> {
  if (b.host) {
    yield
    const c = compile(input)
    const cap = Math.min(sims, b.sims)
    const got = b.host.levers(handleOf(b), ...flatten(input, c), input.teams.indexOf(me), cap)
    return { c, sims: cap, inA: (gi) => got[gi * 2], inB: (gi) => got[gi * 2 + 1] }
  }
  const r = leverRunner(b, input, me, sims)
  const per = Math.max(1, Math.floor(120 / r.weight))
  while (!r.step(per)) yield
  return r.result()
}

export function* leverSteps(b: Bank, input: SimInput, me: number, sims = b.sims): Generator<void, Lever[]> {
  return leversOf(yield* leverCountSteps(b, input, me, sims))
}

/** What the page asks of a forecast's seasons as it opens: what each of this week's games is worth, and the round odds. */
export type SeasonRead = { stakes: Record<number, Stakes>; reach: ReachRun }

/** Both from one drawing of the forecast's seasons: the numbers weekStakes and a run of reachSteps give. */
export function* seasonSteps(f: Forecast): Generator<void, SeasonRead> {
  const b = newBank(f.simInput)
  try {
    yield* drawSteps(b)
    const stakes: Record<number, Stakes> = {}
    for (const r of stakesRuns(f)) {
      const a = yield* bankSteps(b, r.aWins)
      const c = yield* bankSteps(b, r.bWins)
      Object.assign(stakes, stakesOf(r.game, bankOdds(a), bankOdds(c)))
    }
    return { stakes, reach: yield* reachSteps(b, f.simInput) }
  } finally {
    releaseBank(b)
  }
}

/** Seasons a run played once holds at a time: few enough to stay in the processor's cache. */
const STRETCH = 64

/** A run played once, some seasons a step. */
export function* simSteps(input: SimInput): Generator<void, Record<number, SimTeam>> {
  if (kernel) {
    yield
    const c = compile(input)
    return bankOdds(readPlay(kernel.sim(...flatten(input, c)), input.sims, input, c, -1))
  }
  const b = newBank(input, Math.min(STRETCH, input.sims))
  const r = bankRunner(b, input, null)
  for (;;) {
    drawBank(b, b.drawn + STRETCH)
    if (r.step(STRETCH)) return bankOdds(r.result())
    yield
  }
}

export const simulateSeason = (input: SimInput): Record<number, SimTeam> => {
  const g = simSteps(input)
  for (;;) {
    const r = g.next()
    if (r.done) return r.value
  }
}

/** One season of a run kept whole, by index in its stream: what the playoff simulator shows. */
export const playOne = (input: SimInput, from: number) => {
  const b = newBank({ ...input, from, sims: 1 }, 1, null)
  drawBank(b, 1)
  const p = prepare(b, input, null)
  const s = season(b)
  playRegular(b, p, 0, s)
  const standings = standingsOf(p, s)
  const playoff: Parameters<OnGame>[] = []
  playBracket(b, p, 0, standings, s.level, (...g) => playoff.push(g))
  return { c: p.c, standings, sc: s.sc, playoff }
}
