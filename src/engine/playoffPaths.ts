// Your ways into the playoffs. Every number is a banked run with some results locked (src/engine/seasonBank), so it is
// exactly what the What if picker shows for the same picks.

import { compile, isPlaceholderWeek, lockKey, winProb, type Forecast, type SimTeam } from './forecast'
import { roundName } from './playoffSim'
import { bankOdds, bankSteps, byLeverage, leverSteps, type Bank, type Lever } from './seasonBank'

type Game = { week: number; a: number; b: number }

/** The chance `a` beats `b` in a game, as the picker shows it: next week's from the forecast, later ones from the ratings. */
export const gameWinProb = (f: Forecast, g: Game) =>
  Math.round((f.nextWeek.find((x) => x.week === g.week && x.a === g.a && x.b === g.b)?.pA ?? winProb(f.mean(g.a, g.week), f.mean(g.b, g.week), f.sigma)) * 100) / 100

const myWinProb = (f: Forecast, g: Game, me: number) => {
  const p = gameWinProb(f, g)
  return g.a === me ? p : 1 - p
}

/** Locks for your games: a win in each of `wins` (lock keys), a loss in the rest. */
const recordLocks = (games: Game[], me: number, wins: Set<string>) => {
  const out: Record<string, number> = {}
  for (const g of games) {
    const k = lockKey(g)
    out[k] = wins.has(k) ? me : g.a === me ? g.b : g.a
  }
  return out
}

/** The likeliest way to win `k` of your games: the `k` you are likeliest to win. */
export const likeliestWins = (f: Forecast, games: Game[], me: number, k: number) =>
  new Set(
    [...games]
      .sort((x, y) => myWinProb(f, y, me) - myWinProb(f, x, me) || x.week - y.week)
      .slice(0, k)
      .map(lockKey),
  )

/** Every way to pick `k` of `n` indices. */
export const combos = (n: number, k: number): number[][] => {
  const out: number[][] = []
  const go = (start: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc)
    for (let i = start; i < n; i++) go(i + 1, [...acc, i])
  }
  go(0, [])
  return out
}
const choose = (n: number, k: number) => {
  let r = 1
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i
  return Math.round(r)
}

/** Which records to show, best first: every one with few games left, else the ends and the likeliest. */
export const recordsToShow = (open: number, likeliest: number) => {
  if (open <= 4) return Array.from({ length: open + 1 }, (_, i) => open - i)
  return [...new Set([open, likeliest + 1, likeliest, likeliest - 1, 0].map((k) => Math.max(0, Math.min(open, k))))].sort((a, b) => b - a)
}

/** The seed you most often get when you get in, and how often of the times you get in. */
export const likeliestSeed = (s: SimTeam, nPlayoff: number) => {
  let best = 0
  for (let i = 1; i <= nPlayoff; i++) if ((s.seeds[i] ?? 0) > (s.seeds[best] ?? 0)) best = i
  return best && s.playoffs > 0 ? { seed: best, share: Math.min(1, (s.seeds[best] ?? 0) / s.playoffs) } : null
}

export type PathRow = {
  wins: number
  losses: number
  /** The games won and lost in this path, by opponent. */
  beat: number[]
  lostTo: number[]
  locks: Record<string, number>
  odds: SimTeam
  seed: { seed: number; share: number } | null
  /** How often you finish the games left with this record. */
  chance: number
  /** The same record another way, when it changes the odds by 5 points or more. */
  alt: { beat: number[]; lostTo: number[]; odds: number } | null
  /** The other result that helps this path most, and the odds with it. */
  need: { week: number; winner: number; loser: number; odds: number } | null
}

export type PathRound = {
  name: string
  weeks: number[]
  /** Your chance to play in this round, and to win it. */
  reach: number
  win: number
  /** The round is a bye for you more often than not. */
  bye: boolean
  /** Your likeliest opponent when you play in it, and how often it is them. */
  opp: { id: number; share: number } | null
}

export type Paths = {
  me: number
  nPlayoff: number
  byes: number
  odds: SimTeam
  seed: { seed: number; share: number } | null
  /**
   * Wins in your games left that put you in whatever else happens: 0 once in, null if none does. `exact` is false when
   * some counts had too many ways to check, so `wins` is an upper bound or, when null, not worked out.
   */
  clinch: { wins: number | null; exact: boolean }
  open: Game[]
  rows: PathRow[]
  keyGames: Lever[]
  /** Your first playoff game from your likeliest seed. */
  first: { seed: number; oppSeed: number | null; opp: { id: number; share: number } | null } | null
  rounds: PathRound[]
}

const argmax = (counts: Record<number, number>, skip?: number) => {
  let id: number | null = null
  let best = 0
  let total = 0
  for (const [k, v] of Object.entries(counts)) {
    if (Number(k) === skip) continue
    total += v
    if (v > best) {
      best = v
      id = Number(k)
    }
  }
  return id == null ? null : { id, share: best / Math.max(1, total) }
}

/** Your paths, a step at a time. Every run is exact; which other game helps a path most is chosen on a quick pass. */
export function* pathsSteps(bank: Bank, f: Forecast, me: number): Generator<void, Paths> {
  const base = f.simInput
  const input = (locks: Record<string, number> = {}) => ({ ...base, locks: Object.keys(locks).length ? locks : undefined })
  const run = function* (locks: Record<string, number>) {
    const r = yield* bankSteps(bank, input(locks), me)
    return { odds: bankOdds(r)[me], mine: r.mine! }
  }

  const c = compile(base)
  const nPlayoff = c.nPlayoff
  const first = yield* run({})
  const odds = first.odds
  const mine = first.mine
  const open = mine.open
  const sims = Math.max(1, mine.sims)

  // Wins to clinch by the arithmetic of wins, checked over every way to win that many. A count with too many ways is
  // skipped, not a stop, so winning out (one way) is always tried.
  const clinch: Paths['clinch'] = { wins: odds.clinch === 'in' ? 0 : null, exact: true }
  if (clinch.wins == null && odds.clinch !== 'out')
    for (let k = 1; k <= open.length; k++) {
      if (choose(open.length, k) > 128) {
        clinch.exact = false
        continue
      }
      const all = combos(open.length, k).every((ix) => compile({ ...base, locks: recordLocks(open, me, new Set(ix.map((i) => lockKey(open[i])))) }).clinch[me] === 'in')
      yield
      if (all) {
        clinch.wins = k
        break
      }
    }

  const levers = yield* leverSteps(bank, input({}), me)
  const keyGames = byLeverage(levers).filter((g) => g.swing >= 0.005).slice(0, 6)

  // Each record in your games left, played the likeliest way.
  const rows: PathRow[] = []
  if (odds.clinch !== 'out' && open.length) {
    const likeliest = mine.byRecord.reduce((best, x, i) => (x.n > mine.byRecord[best].n ? i : best), 0)
    for (const k of recordsToShow(open.length, likeliest)) {
      const wins = likeliestWins(f, open, me, k)
      const locks = recordLocks(open, me, wins)
      const r = yield* run(locks)
      const opp = (g: Game) => (g.a === me ? g.b : g.a)
      const row: PathRow = {
        wins: k,
        losses: open.length - k,
        beat: open.filter((g) => wins.has(lockKey(g))).map(opp),
        lostTo: open.filter((g) => !wins.has(lockKey(g))).map(opp),
        locks,
        odds: r.odds,
        seed: likeliestSeed(r.odds, nPlayoff),
        chance: mine.byRecord[k].n / sims,
        alt: null,
        need: null,
      }
      if (k > 0 && k < open.length && choose(open.length, k) <= 6)
        for (const ix of combos(open.length, k)) {
          const w = new Set(ix.map((i) => lockKey(open[i])))
          if ([...w].every((x) => wins.has(x))) continue
          const o = (yield* run(recordLocks(open, me, w))).odds.playoffs
          if (Math.abs(o - r.odds.playoffs) >= 0.05 && (!row.alt || Math.abs(o - r.odds.playoffs) > Math.abs(row.alt.odds - r.odds.playoffs)))
            row.alt = { beat: open.filter((g) => w.has(lockKey(g))).map(opp), lostTo: open.filter((g) => !w.has(lockKey(g))).map(opp), odds: o }
        }
      rows.push(row)
    }
    // The other result that helps most, for at most two paths still in doubt (the shakiest still alive).
    const doubtful = rows.filter((r) => r.odds.clinch == null && r.odds.playoffs > 0.01 && r.odds.playoffs < 0.9).slice(-2)
    for (const row of doubtful) {
      const quick = byLeverage(yield* leverSteps(bank, input(row.locks), me, Math.min(1500, bank.sims)))[0]
      if (!quick || quick.swing < 0.03) continue
      const winner = quick.ifA >= quick.ifB ? quick.a : quick.b
      const loser = winner === quick.a ? quick.b : quick.a
      const o = (yield* run({ ...row.locks, [quick.key]: winner })).odds.playoffs
      if (o - row.odds.playoffs >= 0.03) row.need = { week: quick.week, winner, loser, odds: o }
    }
  }

  const size = c.size
  const rounds: PathRound[] = c.rounds.map((ws, r) => {
    const rd = mine.rounds[r]
    const byeN = rd.opp[-1] ?? 0
    return {
      name: roundName(size / 2 ** r),
      weeks: ws.filter((w) => !isPlaceholderWeek(w)),
      reach: rd.reach / sims,
      win: rd.win / sims,
      bye: byeN > rd.reach / 2,
      opp: argmax(rd.opp, -1),
    }
  })
  const seed = likeliestSeed(odds, nPlayoff)
  const firstOpp = seed ? mine.firstBySeed[seed.seed] : undefined
  const oppSeed = seed ? size + 1 - seed.seed : null
  return {
    me,
    nPlayoff,
    byes: c.byes,
    odds,
    seed,
    clinch,
    open,
    rows,
    keyGames,
    first: seed ? { seed: seed.seed, oppSeed: oppSeed != null && oppSeed <= nPlayoff ? oppSeed : null, opp: firstOpp ? argmax(firstOpp, -1) : null } : null,
    rounds,
  }
}
