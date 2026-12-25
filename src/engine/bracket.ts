// The fantasy playoffs as a bracket: who is in and where, each game's sides as they are known or where they will come
// from, scores and results as they are played, and every team's odds to get through each round from here.
//
// The layout is Sleeper's own when it has one (src/data/sleeper getBracket: the winners bracket and the losers' bowl,
// placement games included); otherwise it is drawn from the seeds the way Sleeper and ESPN draw it, the top seeds
// taking the byes and the top two meeting only in the final (src/engine/forecast bracketOrder). Pure, so every state of the
// playoffs can be tested.

import { bracketOrder, isPlaceholderWeek, phi, PLACEHOLDER_WEEK, rng, normals, seedOrder } from './forecast'
import { roundName } from './playoffSim'
import type { SleeperBracketGame, SleeperMatchup } from '@/data/types'
import { sum } from '@/shared/lib/num'

/** One side of a game: a team once known, its seed, and where it comes from (the winner or loser of an earlier game). */
export type Side = { team: number | null; seed: number | null; from: { game: number; take: 'w' | 'l' } | null }

export type GameState =
  /** A side is still to be decided. */
  | 'pending'
  /** Both sides known, not yet started. */
  | 'upcoming'
  | 'live'
  | 'final'

export type BGame = {
  id: number
  /** 0-based. */
  round: number
  /** A placement game's place (1: the title or the bowl's last game, 3: third, 5: fifth); null on the way to it. */
  place: number | null
  a: Side
  b: Side
  /** The weeks it is scored over (two for a two-week round). */
  weeks: number[]
  /** Points each side has over those weeks, as far as they are played. */
  pa: number | null
  pb: number | null
  /** The side that goes on (in a toilet bowl, the lower score), once decided. */
  winner: number | null
  loser: number | null
  state: GameState
}

export type BRound = { index: number; name: string; weeks: number[]; games: BGame[] }

export type Bracket = {
  kind: 'winners' | 'losers'
  /** The losers' bowl plays down: the lower score goes on, and its last game decides last place. */
  toilet: boolean
  /** Reseeded each round: the best seed left meets the worst. */
  reseed: boolean
  rounds: BRound[]
  /** Teams into round two without playing round one. */
  byes: number[]
  /** Every team in it by seed (its place in the final standings). */
  seeds: Record<number, number>
  /** The title game's winner; in the bowl, the team its last game leaves last. */
  champion: number | null
  runnerUp: number | null
  /** Sleeper's own layout, or one drawn from the seeds. */
  source: 'sleeper' | 'seeds'
}


/** Final standings order with the league's division rule (src/engine/forecast seedOrder): roster ids, seed 1 first. */
export const seedsFrom = (rows: { rosterId: number; wins: number; ties?: number; pf: number }[], divisions?: Record<number, number>) =>
  seedOrder(
    rows,
    (r) => r.wins + (r.ties ?? 0) * 0.5,
    (r) => r.pf,
    divisions ? (r) => divisions[r.rosterId] : undefined,
  ).map((r) => r.rosterId)

/** A round's name in a bracket of `size` slots; the bowl's rounds are named by their number, its last for what it decides. */
export const nameRound = (kind: Bracket['kind'], toilet: boolean, size: number, r: number, rounds: number) =>
  kind === 'winners' ? roundName(size / 2 ** r) : r === rounds - 1 ? (toilet ? 'Last place' : 'Consolation final') : `Round ${r + 1}`

/**
 * What the league's second bracket is called: a toilet bowl when it plays down (the loser goes on toward last place),
 * a consolation when it plays up.
 */
export const bowlName = (b: Pick<Bracket, 'toilet'> | null | undefined) => (b && !b.toilet ? 'Consolation' : 'Toilet bowl')

/** Each team's points in each week, from the week's matchups (custom points where the commissioner set them). */
export const weekPoints = (matchupsByWeek: Record<number, SleeperMatchup[]>, weeks: number[]) => {
  const out: Record<number, Record<number, number>> = {}
  for (const w of weeks) {
    const ms = matchupsByWeek[w]
    if (!ms) continue
    out[w] = {}
    for (const m of ms) out[w][m.roster_id] = m.custom_points ?? m.points ?? 0
  }
  return out
}

export type WeekClock = {
  /** The week being played now (the NFL's week in a current season), or past every week once the season is over. */
  week: number
  /** The current week's games have begun. */
  started: boolean
}

/** How far a set of weeks is played: none, under way, or all of it. */
const weeksState = (weeks: number[], clock: WeekClock): 'ahead' | 'live' | 'done' => {
  const real = weeks.filter((w) => !isPlaceholderWeek(w))
  if (!real.length) return 'ahead'
  if (real.every((w) => w < clock.week)) return 'done'
  if (real[0] < clock.week || (real.includes(clock.week) && clock.started)) return 'live'
  return 'ahead'
}

type Raw = { r: number; m: number; t1: number | null; t2: number | null; t1_from?: SleeperBracketGame['t1_from']; t2_from?: SleeperBracketGame['t2_from']; w: number | null; l: number | null; p?: number | null }

const fromOf = (f: SleeperBracketGame['t1_from']): Side['from'] => (f?.w != null ? { game: f.w, take: 'w' } : f?.l != null ? { game: f.l, take: 'l' } : null)

/**
 * The bowl plays down when its byes went to the worst seeds (a consolation bracket gives them to the best of the rest),
 * or, once games are decided, when the side recorded as going on scored less in most of them.
 */
const playsDown = (raw: Raw[], seeds: Record<number, number>, pts: (t: number, weeks: number[]) => number | null, weeksOf: (r: number) => number[]) => {
  let down = 0
  let up = 0
  for (const g of raw) {
    if (g.w == null || g.l == null) continue
    const pw = pts(g.w, weeksOf(g.r))
    const pl = pts(g.l, weeksOf(g.r))
    if (pw == null || pl == null || pw === pl) continue
    if (pw < pl) down++
    else up++
  }
  if (down + up >= 2) return down > up
  const r1 = new Set(raw.filter((g) => g.r === 1).flatMap((g) => [g.t1, g.t2]).filter((t): t is number => t != null))
  const byes = raw.filter((g) => g.r === 2).flatMap((g) => [g.t1_from ? null : g.t1, g.t2_from ? null : g.t2]).filter((t): t is number => t != null && !r1.has(t))
  if (!byes.length || !r1.size) return false
  const s = (t: number) => seeds[t] ?? 0
  return Math.min(...byes.map(s)) > Math.max(...[...r1].map(s))
}

export type BracketInput = {
  kind: Bracket['kind']
  /** Sleeper's layout, when it has one with its first round's teams set. */
  sleeper?: SleeperBracketGame[] | null
  /** Roster ids in final-standings order (seedsFrom), for seeds and for drawing a bracket without Sleeper's. */
  order: number[]
  nPlayoff: number
  /** The weeks of each round (src/data/useLeagueData playoffRounds). */
  rounds: number[][]
  /** Points by week, then roster (weekPoints). */
  points: Record<number, Record<number, number>>
  clock: WeekClock
  /** The league reseeds after each round (Sleeper's playoff_seed_type 1). */
  reseed?: boolean
  /** Whether the bowl plays down, when its layout cannot say (no Sleeper bracket). */
  toilet?: boolean
}

/** The teams a bracket is for: the top `nPlayoff` for the winners', the rest for the bowl. */
const fieldOf = (kind: Bracket['kind'], order: number[], nPlayoff: number) => (kind === 'winners' ? order.slice(0, nPlayoff) : order.slice(nPlayoff))

/** Sleeper's layout, when it is there and its first round names its teams. */
const usable = (raw: SleeperBracketGame[] | null | undefined) => !!raw?.length && raw.filter((g) => g.r === 1).every((g) => g.t1 != null && g.t2 != null)

/**
 * A bracket drawn from seeds: round one's real games only (a seed past the field is a bye, its team set straight into
 * round two, as Sleeper lays it out), every later game fed by the winners before it, and a third-place game in the
 * winners' bracket when it has semifinals.
 */
const drawn = (field: number[], kind: Bracket['kind']): Raw[] => {
  const n = field.length
  if (n < 2) return []
  const size = 2 ** Math.ceil(Math.log2(n))
  const order = bracketOrder(size)
  const out: Raw[] = []
  let m = 1
  // Slots for the next round: a team (a bye) or a game whose winner fills it.
  let slots: ({ team: number } | { game: number })[] = []
  for (let i = 0; i < size; i += 2) {
    const sa = order[i]
    const sb = order[i + 1]
    const ta = sa <= n ? field[sa - 1] : null
    const tb = sb <= n ? field[sb - 1] : null
    if (ta != null && tb != null) {
      out.push({ r: 1, m, t1: ta, t2: tb, w: null, l: null })
      slots.push({ game: m++ })
    } else slots.push({ team: (ta ?? tb)! })
  }
  let r = 2
  let semis: number[] = []
  while (slots.length > 1) {
    const next: typeof slots = []
    const games: number[] = []
    for (let i = 0; i < slots.length; i += 2) {
      const x = slots[i]
      const y = slots[i + 1]
      const g: Raw = { r, m, t1: 'team' in x ? x.team : null, t2: 'team' in y ? y.team : null, w: null, l: null }
      if ('game' in x) g.t1_from = { w: x.game }
      if ('game' in y) g.t2_from = { w: y.game }
      if (slots.length === 2) g.p = 1
      out.push(g)
      games.push(m)
      next.push({ game: m++ })
    }
    if (slots.length === 4) semis = games
    slots = next
    r++
  }
  if (kind === 'winners' && semis.length === 2) out.push({ r: r - 1, m: m++, t1: null, t2: null, t1_from: { l: semis[0] }, t2_from: { l: semis[1] }, w: null, l: null, p: 3 })
  return out
}

/**
 * The bracket as it stands: Sleeper's layout (or one drawn from the seeds), each game's sides filled in as earlier
 * games are decided, its points over its weeks, and its result. A result Sleeper has not posted yet is read off the
 * points once every week of the round is played.
 */
export const buildBracket = (input: BracketInput): Bracket | null => {
  const { kind, order, nPlayoff, rounds: roundWeeks, points, clock } = input
  const field = fieldOf(kind, order, nPlayoff)
  const seeds: Record<number, number> = {}
  order.forEach((t, i) => (seeds[t] = i + 1))
  const fromSleeper = usable(input.sleeper)
  // A toilet bowl's byes go to the worst teams: it is drawn from the bottom up.
  const raw: Raw[] = fromSleeper ? input.sleeper!.map((g) => ({ ...g })) : drawn(kind === 'losers' && input.toilet ? [...field].reverse() : field, kind)
  if (!raw.length) return null
  const nRounds = Math.max(...raw.map((g) => g.r))
  const weeksOf = (r: number) => (roundWeeks[r - 1] ?? []).filter((w) => !isPlaceholderWeek(w))
  const ptsOver = (t: number, weeks: number[]) => {
    const xs = weeks.map((w) => points[w]?.[t]).filter((x): x is number => x != null)
    return xs.length ? sum(xs) : null
  }
  const toilet = kind === 'losers' && (fromSleeper ? playsDown(raw, seeds, ptsOver, weeksOf) : !!input.toilet)
  const reseed = !!input.reseed && kind === 'winners'

  const byId = new Map<number, BGame>()
  const games: BGame[] = raw
    .sort((x, y) => x.r - y.r || (x.p ?? 0) - (y.p ?? 0) || x.m - y.m)
    .map((g) => {
      const side = (t: number | null, f: Raw['t1_from']): Side => ({ team: t, seed: t != null ? (seeds[t] ?? null) : null, from: fromOf(f) })
      const out: BGame = { id: g.m, round: g.r - 1, place: g.p ?? null, a: side(g.t1, g.t1_from), b: side(g.t2, g.t2_from), weeks: weeksOf(g.r), pa: null, pb: null, winner: g.w, loser: g.l, state: 'pending' }
      byId.set(g.m, out)
      return out
    })

  // Fill sides from decided games, round by round, and settle what the points already settle.
  for (let r = 0; r < nRounds; r++) {
    const here = games.filter((g) => g.round === r)
    if (reseed && r > 0) reseedRound(here, byId, seeds)
    for (const g of here) {
      for (const s of [g.a, g.b]) {
        if (s.team != null || !s.from) continue
        const src = byId.get(s.from.game)
        const t = src ? (s.from.take === 'w' ? src.winner : src.loser) : null
        if (t != null) {
          s.team = t
          s.seed = seeds[t] ?? null
        }
      }
      const known = g.a.team != null && g.b.team != null
      const st = weeksState(g.weeks, clock)
      if (known) {
        g.pa = st === 'ahead' ? null : ptsOver(g.a.team!, g.weeks)
        g.pb = st === 'ahead' ? null : ptsOver(g.b.team!, g.weeks)
      }
      if (g.winner == null && known && st === 'done' && g.pa != null && g.pb != null && g.pa !== g.pb) {
        const aOn = toilet ? g.pa < g.pb : g.pa > g.pb
        g.winner = aOn ? g.a.team : g.b.team
        g.loser = aOn ? g.b.team : g.a.team
      }
      g.state = g.winner != null ? 'final' : !known ? 'pending' : st === 'ahead' ? 'upcoming' : 'live'
    }
  }

  const r1 = new Set(games.filter((g) => g.round === 0).flatMap((g) => [g.a.team, g.b.team]))
  const byes = games
    .filter((g) => g.round === 1)
    .flatMap((g) => [g.a.from ? null : g.a.team, g.b.from ? null : g.b.team])
    .filter((t): t is number => t != null && !r1.has(t))
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, kind === 'winners' ? Math.min(nPlayoff, order.length) : field.length || games.filter((g) => g.round === 0).length * 2 + byes.length)))
  const rounds: BRound[] = Array.from({ length: nRounds }, (_, r) => ({
    index: r,
    name: nameRound(kind, toilet, size, r, nRounds),
    weeks: weeksOf(r + 1),
    games: games.filter((g) => g.round === r),
  }))
  const title = games.find((g) => g.place === 1) ?? rounds[nRounds - 1]?.games.find((g) => g.place == null) ?? null
  return {
    kind,
    toilet,
    reseed,
    rounds,
    byes,
    // Sleeper's games say who is in its bracket, whatever order the standings are read in here.
    seeds: Object.fromEntries([...new Set(games.flatMap((g) => [g.a.team, g.b.team]).filter((t): t is number => t != null).concat(fromSleeper ? [] : field))].map((t) => [t, seeds[t]])),
    champion: title?.winner ?? null,
    runnerUp: title?.loser ?? null,
    source: fromSleeper ? 'sleeper' : 'seeds',
  }
}

/**
 * A reseeded round: the teams coming in (byes and last round's winners) by seed, the best left meeting the worst.
 * Games already set by the league keep their sides; the rest take the reseeded pairs in order.
 */
const reseedRound = (here: BGame[], byId: Map<number, BGame>, seeds: Record<number, number>) => {
  const main = here.filter((g) => g.place == null || g.place === 1)
  if (main.every((g) => g.a.team != null && g.b.team != null)) return
  const teams: number[] = []
  for (const g of main)
    for (const s of [g.a, g.b]) {
      if (s.team != null) teams.push(s.team)
      else if (s.from?.take === 'w') {
        const w = byId.get(s.from.game)?.winner
        if (w != null) teams.push(w)
        else return // not all in yet: the pairs wait
      }
    }
  teams.sort((x, y) => (seeds[x] ?? 99) - (seeds[y] ?? 99))
  main.forEach((g, i) => {
    const hi = teams[i]
    const lo = teams[teams.length - 1 - i]
    g.a = { team: hi, seed: seeds[hi] ?? null, from: null }
    g.b = { team: lo, seed: seeds[lo] ?? null, from: null }
  })
}

// ---------- Projection ----------

/** A side under way: its points so far and what it is expected to add, with the spread of that (src/engine/slate SlateSide). */
export type LiveSide = { mu: number; sd: number }

export type ProjectInput = {
  /** A team's expected points in a week (src/engine/forecast Forecast.mean). */
  mean: (rosterId: number, week: number) => number
  /** Weekly noise in a team's score (Forecast.sigma). */
  sigma: number
  /** Season-level spread in a team's level, drawn once per run (Forecast.tau); 0 for none. */
  tau?: number
  /** Teams playing the current week now: where each is expected to finish it (slate side mu, sd). */
  live?: Record<number, LiveSide>
  /** The week being played (WeekClock.week): weeks before it count their points, it reads `live`, later ones the mean. */
  liveWeek?: number
  /** Points by week, then roster (weekPoints), for the weeks played. */
  points?: Record<number, Record<number, number>>
  sims?: number
  seed?: number
}

export type GameOdds = {
  /** P(side a goes on), when both sides are known. */
  pA: number | null
  /** Expected points over the game's weeks, when the sides are known. */
  muA: number | null
  muB: number | null
  /** The likeliest pairing while a side is undecided, and how often it is that pairing. */
  likely: { a: number; b: number; share: number } | null
}

export type BracketOdds = {
  sims: number
  /** Each team's chance to play in each round (index = round), and to win the bracket. */
  reach: Record<number, number[]>
  /** Chance to win the round it plays (goes on), by team and round. */
  win: Record<number, number[]>
  title: Record<number, number>
  /** Chance of finishing in each placement game's place (by place), when the bracket has them. */
  place: Record<number, Record<number, number>>
  games: Record<number, GameOdds>
}

/**
 * Every game left played out `sims` times: scores drawn around each team's expectation for the round's weeks (a week
 * under way from where its sides stand now), a level per team per run, results already in kept. Gives each team's
 * odds to reach and win every round, each game's odds and, while a side is open, its likeliest pairing.
 */
export const projectBracket = (b: Bracket, p: ProjectInput): BracketOdds => {
  const sims = p.sims ?? 4000
  const rand = normals(rng(p.seed ?? 20251215))
  const tau = p.tau ?? 0
  const teams = Object.keys(b.seeds).map(Number)
  const nR = b.rounds.length
  const reach: Record<number, number[]> = {}
  const win: Record<number, number[]> = {}
  const title: Record<number, number> = {}
  const place: Record<number, Record<number, number>> = {}
  for (const t of teams) {
    reach[t] = Array(nR).fill(0)
    win[t] = Array(nR).fill(0)
    title[t] = 0
  }
  const all = b.rounds.flatMap((r) => r.games)
  const pair: Record<number, Map<string, number>> = {}
  const aWins: Record<number, { n: number; a: number }> = {}
  for (const g of all) {
    pair[g.id] = new Map()
    aWins[g.id] = { n: 0, a: 0 }
  }
  // A side's expectation for a game: points already in for weeks played, where it stands in the week under way, the
  // mean for weeks ahead; the spread is the part still to be played.
  const before = p.liveWeek ?? -Infinity
  const expect = (t: number, g: BGame) => {
    let mu = 0
    let v = 0
    // A round past the calendar's last week is played as one week at the team's rating (src/engine/forecast compile).
    const weeks = g.weeks.length ? g.weeks : [PLACEHOLDER_WEEK]
    for (const w of weeks) {
      const got = p.points?.[w]?.[t]
      if (w < before && got != null) mu += got
      else if (w === before && p.live?.[t]) {
        mu += p.live[t].mu
        v += p.live[t].sd ** 2
      } else {
        mu += p.mean(t, w)
        v += p.sigma ** 2
      }
    }
    return { mu, sd: Math.sqrt(v), ahead: weeks.filter((w) => w > before || (w === before && !p.live?.[t])).length }
  }
  const memo = new Map<string, { mu: number; sd: number; ahead: number }>()
  const exp = (t: number, g: BGame) => {
    const k = `${g.id}:${t}`
    let e = memo.get(k)
    if (!e) memo.set(k, (e = expect(t, g)))
    return e
  }

  const level: Record<number, number> = {}
  const winner = new Map<number, number>()
  const loser = new Map<number, number>()
  for (let s = 0; s < sims; s++) {
    for (const t of teams) level[t] = tau * rand()
    winner.clear()
    loser.clear()
    for (const rd of b.rounds) {
      // Sides as this run has them: reseeded rounds pair whoever is in by seed.
      const sides = new Map<number, [number | null, number | null]>()
      const main = rd.games.filter((g) => g.place == null || g.place === 1)
      const resolve = (sd: Side) => (sd.team != null ? sd.team : sd.from ? ((sd.from.take === 'w' ? winner : loser).get(sd.from.game) ?? null) : null)
      if (b.reseed && rd.index > 0 && main.some((g) => g.a.team == null || g.b.team == null)) {
        const inn = main.flatMap((g) => [resolve(g.a), resolve(g.b)]).filter((t): t is number => t != null).sort((x, y) => (b.seeds[x] ?? 99) - (b.seeds[y] ?? 99))
        main.forEach((g, i) => sides.set(g.id, [inn[i] ?? null, inn[inn.length - 1 - i] ?? null]))
      }
      for (const g of rd.games) {
        const [ta, tb] = sides.get(g.id) ?? [resolve(g.a), resolve(g.b)]
        if (ta == null || tb == null) {
          const t = ta ?? tb
          if (t != null) {
            winner.set(g.id, t)
            if (g.place == null || g.place === 1) {
              reach[t][rd.index]++
              win[t][rd.index]++
            }
          }
          continue
        }
        pair[g.id].set(`${ta}:${tb}`, (pair[g.id].get(`${ta}:${tb}`) ?? 0) + 1)
        const path = g.place == null || g.place === 1
        if (path) {
          reach[ta][rd.index]++
          reach[tb][rd.index]++
        }
        let aOn: boolean
        if (g.winner != null && g.a.team === ta && g.b.team === tb) aOn = g.winner === ta
        else {
          const ea = exp(ta, g)
          const eb = exp(tb, g)
          const xa = ea.mu + level[ta] * ea.ahead + ea.sd * rand()
          const xb = eb.mu + level[tb] * eb.ahead + eb.sd * rand()
          aOn = b.toilet ? xa < xb : xa > xb
        }
        const w = aOn ? ta : tb
        const l = aOn ? tb : ta
        winner.set(g.id, w)
        loser.set(g.id, l)
        if (path) win[w][rd.index]++
        else if (g.place != null) {
          ;(place[g.place] ??= {})[w] = ((place[g.place] ??= {})[w] ?? 0) + 1
          ;(place[g.place + 1] ??= {})[l] = ((place[g.place + 1] ??= {})[l] ?? 0) + 1
        }
        if (g.place === 1 || (g.place == null && rd.index === nR - 1)) title[w]++
        if (ta === g.a.team && tb === g.b.team) {
          aWins[g.id].n++
          if (aOn) aWins[g.id].a++
        }
      }
    }
  }

  const games: Record<number, GameOdds> = {}
  for (const g of all) {
    const known = g.a.team != null && g.b.team != null
    let likely: GameOdds['likely'] = null
    if (!known) {
      let best: [string, number] | null = null
      let n = 0
      for (const e of pair[g.id]) {
        n += e[1]
        if (!best || e[1] > best[1]) best = e
      }
      if (best) {
        const [a, bb] = best[0].split(':').map(Number)
        likely = { a, b: bb, share: best[1] / Math.max(1, n) }
      }
    }
    const ea = known ? exp(g.a.team!, g) : null
    const eb = known ? exp(g.b.team!, g) : null
    const pA = g.winner != null ? (g.winner === g.a.team ? 1 : 0) : known && aWins[g.id].n ? aWins[g.id].a / aWins[g.id].n : ea && eb ? closedForm(ea.mu - eb.mu, Math.hypot(ea.sd, eb.sd), b.toilet) : null
    games[g.id] = { pA, muA: g.state === 'final' ? g.pa : (ea?.mu ?? null), muB: g.state === 'final' ? g.pb : (eb?.mu ?? null), likely }
  }
  const norm = (x: number) => Math.round((x / sims) * 1000) / 1000
  for (const t of teams) {
    reach[t] = reach[t].map(norm)
    win[t] = win[t].map(norm)
    title[t] = norm(title[t])
  }
  for (const k of Object.keys(place)) for (const t of Object.keys(place[+k])) place[+k][+t] = norm(place[+k][+t])
  return { sims, reach, win, title, place, games }
}

const closedForm = (d: number, sd: number, down: boolean) => {
  const p = phi(d / Math.max(1, sd))
  return down ? 1 - p : p
}

// ---------- Reading it ----------

/** A game on the way to the title (or the bowl's last game), rather than one for a lower place. */
export const onPath = (g: BGame) => g.place == null || g.place === 1

/** The game a team plays in a round (its main-path game, else a placement game), if any. */
export const gameOf = (b: Bracket, team: number, round: number) =>
  b.rounds[round]?.games.find((g) => (g.a.team === team || g.b.team === team) && onPath(g)) ??
  b.rounds[round]?.games.find((g) => g.a.team === team || g.b.team === team) ??
  null

/** Where a team stands in a bracket: still going, out (and in which round), or done with a place. */
export type Standing =
  | { kind: 'alive'; round: number; game: BGame | null; bye: boolean }
  | { kind: 'out'; round: number; by: number | null; game: BGame | null }
  | { kind: 'won' }
  | { kind: 'absent' }

/** A team's road through the bracket as it stands, judged at `round` (the round being played or next to be). */
export const standingOf = (b: Bracket, team: number, round: number): Standing => {
  if (b.seeds[team] == null) return { kind: 'absent' }
  if (b.champion === team) return { kind: 'won' }
  for (const rd of b.rounds) {
    const g = rd.games.find((x) => onPath(x) && (x.a.team === team || x.b.team === team))
    if (g && g.loser === team) return { kind: 'out', round: rd.index, by: g.winner, game: gameOf(b, team, round) }
  }
  const r = Math.min(round, b.rounds.length - 1)
  const g = gameOf(b, team, r)
  return { kind: 'alive', round: r, game: g, bye: !g && r === 0 && b.byes.includes(team) }
}

/** The round being played or next up: the first with a game not yet final, or the last. */
export const currentRound = (b: Bracket) => {
  const i = b.rounds.findIndex((r) => r.games.some((g) => onPath(g) && g.state !== 'final'))
  return i < 0 ? b.rounds.length - 1 : i
}

/** The last round whose main games are all final, for its recap; -1 for none. */
export const lastDoneRound = (b: Bracket) => {
  let out = -1
  for (const r of b.rounds) {
    const main = r.games.filter((g) => g.place == null || g.place === 1)
    if (main.length && main.every((g) => g.state === 'final')) out = r.index
    else break
  }
  return out
}

/** A game won by the lower seed by two or more, as the bracket reads it: an upset. */
export const isUpset = (g: BGame) => {
  if (g.state !== 'final' || g.winner == null) return false
  const sw = g.winner === g.a.team ? g.a.seed : g.b.seed
  const sl = g.winner === g.a.team ? g.b.seed : g.a.seed
  return sw != null && sl != null && sw - sl >= 2
}
