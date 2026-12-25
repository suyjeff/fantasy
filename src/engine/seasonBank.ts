// The forecast's seasons, drawn once and replayed for any locks and luck. Drawing (a hash and an inverse normal per
// draw, src/engine/forecast simNormal) is most of a simulation's cost; adding the kept draws up is cheap. A banked run is the
// arithmetic of src/engine/forecast playSeason on the same numbers, so it equals simulateSeason exactly.

import { compile, finishSim, lockedScores, lockKey, LEVEL_SLOT, seedOrder, simNormal, SIM, stakesOf, stakesRuns, type Forecast, type SimCounts, type SimInput, type SimTeam, type Stakes } from './forecast'

type Compiled = ReturnType<typeof compile>

export type Bank = {
  /** The run the draws are for, without locks; luck and locks are applied when it is played. */
  input: SimInput
  c: Compiled
  sims: number
  n: number
  /** Regular-season games, in compile() order. */
  G: number
  /** Playoff weeks across all rounds (placeholders included). */
  W: number
  roundAt: number[]
  level: Float64Array
  game: Float64Array
  playoff: Float64Array
  drawn: number
}

export const newBank = (input: SimInput): Bank => {
  const c = compile({ ...input, locks: undefined })
  const roundAt: number[] = []
  let W = 0
  for (const ws of c.rounds) {
    roundAt.push(W)
    W += ws.length
  }
  const sims = input.sims
  return { input, c, sims, n: c.n, G: c.games.length, W, roundAt, level: new Float64Array(sims * c.n), game: new Float64Array(sims * c.games.length * 2), playoff: new Float64Array(sims * W * c.n), drawn: 0 }
}

const drawBank = (b: Bank, upTo: number) => {
  const { input, c, n, G, W, roundAt } = b
  const seed = input.seed ?? SIM.seed
  const from = input.from ?? 0
  const end = Math.min(upTo, b.sims)
  for (let k = b.drawn; k < end; k++) {
    const s = from + k
    for (let i = 0; i < n; i++) b.level[k * n + i] = simNormal(seed, s, LEVEL_SLOT, input.teams[i])
    for (let gi = 0; gi < G; gi++) {
      const g = c.games[gi]
      b.game[(k * G + gi) * 2] = simNormal(seed, s, g.week, g.a)
      b.game[(k * G + gi) * 2 + 1] = simNormal(seed, s, g.week, g.b)
    }
    c.rounds.forEach((ws, r) =>
      ws.forEach((w, j) => {
        for (let i = 0; i < n; i++) b.playoff[(k * W + roundAt[r] + j) * n + i] = simNormal(seed, s, w, input.teams[i])
      }),
    )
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

/** Season k's regular season, as playSeason plays it; `flipGi` locks one more game, to `flipTo`, for this season. */
const playRegular = (b: Bank, p: Play, k: number, s: Season, flipGi = -1, flipTo = 0) => {
  const { c, input, sigma, tau, sd } = p
  const { n, G } = b
  const { teams, record } = input
  const { wins, pf, level, sc, won } = s
  for (let i = 0; i < n; i++) {
    const r = record[teams[i]] ?? { wins: 0, losses: 0, ties: 0, pf: 0 }
    wins[i] = r.wins + r.ties * 0.5
    pf[i] = r.pf
    level[i] = tau * b.level[k * n + i]
  }
  let start = 0
  const week: { i: number; x: number }[] = []
  for (let gi = 0; gi < G; gi++) {
    const g = c.games[gi]
    let sa = g.ma + level[g.ia] + sigma * b.game[(k * G + gi) * 2]
    let sb = g.mb + level[g.ib] + sigma * b.game[(k * G + gi) * 2 + 1]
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

/** Season k's bracket, as playSeason plays it. */
const playBracket = (b: Bank, p: Play, k: number, standings: number[], level: Float64Array, mine: MineStats | null) => {
  const { c, sigma, mi } = p
  const { n, W } = b
  if (!c.size) return { finalists: [] as number[], champion: null as number | null }
  let alive: (number | null)[] = c.order.map((seedNo) => (seedNo <= c.nPlayoff ? standings[seedNo - 1] : null))
  let finalists: number[] = []
  let round = 0
  const mySeed = mi >= 0 ? standings.indexOf(mi) + 1 : 0
  while (alive.length > 1) {
    if (alive.length === 2) finalists = alive.filter((x): x is number => x !== null)
    const ws = c.rounds[round]
    const at = b.roundAt[round]
    const score = (i: number) => {
      let x = c.roundMean[round][i]
      for (let j = 0; j < ws.length; j++) x += level[i] + sigma * b.playoff[(k * W + at + j) * n + i]
      return x
    }
    const next: (number | null)[] = []
    for (let m = 0; m < alive.length; m += 2) {
      const x = alive[m]
      const y = alive[m + 1]
      const mineHere = mine && (x === mi || y === mi)
      if (x === null || y === null) {
        next.push(x ?? y)
        if (mineHere) {
          const rd = mine.rounds[round]
          rd.reach++
          rd.win++
          rd.opp[-1] = (rd.opp[-1] ?? 0) + 1
          if (round === 0) {
            const f = (mine.firstBySeed[mySeed] ??= {})
            f[-1] = (f[-1] ?? 0) + 1
          }
        }
        continue
      }
      const sx = score(x)
      const sy = score(y)
      const w = sx >= sy ? x : y
      next.push(w)
      if (mineHere) {
        const other = p.input.teams[x === mi ? y : x]
        const rd = mine.rounds[round]
        rd.reach++
        if (w === mi) rd.win++
        rd.opp[other] = (rd.opp[other] ?? 0) + 1
        if (round === 0) {
          const f = (mine.firstBySeed[mySeed] ??= {})
          f[other] = (f[other] ?? 0) + 1
        }
      }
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
  let k = 0
  const step = (count: number) => {
    const end = Math.min(b.sims, k + count)
    for (; k < end; k++) {
      playRegular(b, p, k, s)
      const standings = standingsOf(p, s)
      const { finalists, champion } = playBracket(b, p, k, standings, s.level, mine)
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
        const rank = standings.indexOf(p.mi)
        if (rank < c.nPlayoff && c.size) rec.in++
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
  const result = (): Lever[] =>
    open.map((gi) => {
      const g = c.games[gi]
      const ifA = Math.round((inA[gi] / Math.max(1, k)) * 1000) / 1000
      const ifB = Math.round((inB[gi] / Math.max(1, k)) * 1000) / 1000
      return { key: lockKey(g), week: g.week, a: g.a, b: g.b, ifA, ifB, swing: Math.abs(ifA - ifB) }
    })
  return { step, result, weight }
}

/** Biggest swing first; ties keep the calendar order. */
export const byLeverage = (levers: Lever[]) => [...levers].sort((x, y) => y.swing - x.swing || x.week - y.week)

/**
 * Every team's chance to play in each playoff round and to win it, over the bank's seasons with `input`'s locks: the
 * bracket odds for everyone, the same seasons as the odds. Index r of `reach` is round r; `title` is the last win.
 */
export type ReachRun = { sims: number; reach: Record<number, number[]>; win: Record<number, number[]> }

export function* reachSteps(b: Bank, input: SimInput, slice = 200): Generator<void, ReachRun> {
  const p = prepare(b, input, null)
  const { c } = p
  const { n, W } = b
  const teams = input.teams
  const nR = c.rounds.length
  const reach = teams.map(() => new Float64Array(nR))
  const win = teams.map(() => new Float64Array(nR))
  const s = season(b)
  let k = 0
  while (k < b.sims) {
    const end = Math.min(b.sims, k + slice)
    for (; k < end; k++) {
      playRegular(b, p, k, s)
      if (!c.size) continue
      const standings = standingsOf(p, s)
      let alive: (number | null)[] = c.order.map((seedNo) => (seedNo <= c.nPlayoff ? standings[seedNo - 1] : null))
      let round = 0
      while (alive.length > 1) {
        const ws = c.rounds[round]
        const at = b.roundAt[round]
        const score = (i: number) => {
          let x = c.roundMean[round][i]
          for (let j = 0; j < ws.length; j++) x += s.level[i] + p.sigma * b.playoff[(k * W + at + j) * n + i]
          return x
        }
        const next: (number | null)[] = []
        for (let m = 0; m < alive.length; m += 2) {
          const x = alive[m]
          const y = alive[m + 1]
          if (x === null || y === null) {
            // A bye reaches and wins its round, as playBracket counts it.
            const t = x ?? y
            if (t !== null) {
              reach[t][round]++
              win[t][round]++
            }
            next.push(t)
            continue
          }
          reach[x][round]++
          reach[y][round]++
          const w = score(x) >= score(y) ? x : y
          win[w][round]++
          next.push(w)
        }
        alive = next
        round++
      }
    }
    if (k < b.sims) yield
  }
  const out: ReachRun = { sims: k, reach: {}, win: {} }
  teams.forEach((t, i) => {
    out.reach[t] = Array.from(reach[i], (x) => x / Math.max(1, k))
    out.win[t] = Array.from(win[i], (x) => x / Math.max(1, k))
  })
  return out
}

// Generators for src/engine/simRunner runSteps.

export function* drawSteps(b: Bank): Generator<void, Bank> {
  while (b.drawn < b.sims) {
    drawBank(b, b.drawn + 16)
    yield
  }
  return b
}

export function* bankSteps(b: Bank, input: SimInput, me: number | null = null, slice = 120): Generator<void, BankRun> {
  const r = bankRunner(b, input, me)
  while (!r.step(slice)) yield
  return r.result()
}

export function* leverSteps(b: Bank, input: SimInput, me: number, sims = b.sims): Generator<void, Lever[]> {
  const r = leverRunner(b, input, me, sims)
  const per = Math.max(1, Math.floor(120 / r.weight))
  while (!r.step(per)) yield
  return r.result()
}

/** What the page asks of a forecast's seasons as it opens: what each of this week's games is worth, and the round odds. */
export type SeasonRead = { stakes: Record<number, Stakes>; reach: ReachRun }

/** Both from one drawing of the forecast's seasons: the numbers weekStakes and a run of reachSteps give. */
export function* seasonSteps(f: Forecast): Generator<void, SeasonRead> {
  const b = newBank(f.simInput)
  yield* drawSteps(b)
  const stakes: Record<number, Stakes> = {}
  for (const r of stakesRuns(f)) {
    const a = yield* bankSteps(b, r.aWins)
    const c = yield* bankSteps(b, r.bWins)
    Object.assign(stakes, stakesOf(r.game, bankOdds(a), bankOdds(c)))
  }
  return { stakes, reach: yield* reachSteps(b, f.simInput) }
}
