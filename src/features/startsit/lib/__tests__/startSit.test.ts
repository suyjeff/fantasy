import { describe, expect, it } from 'vitest'
import {
  CLOSE_P,
  beats,
  calibrate,
  comboDiff,
  comboProblem,
  decide,
  eligibleSlots,
  gameFrom,
  histogram,
  ifPlays,
  isClose,
  lineupDraws,
  lineupDecides,
  finalGame,
  lateTip,
  linesFor,
  momentsOf,
  pairCorrelation,
  scenarios,
  seatsFor,
  seedOf,
  setKey,
  simulate,
  strengthOf,
  sumDraws,
  summarize,
  topShare,
  whyClose,
  winOdds,
  type Facts,
  type Outlook,
} from '../startSit'
import { startingSlots } from '@/engine/lineup'
import { terse } from '../../GmTake'
import { closestCall, closestCombo } from '../../useStartSit'
import { pronouns } from '@/shared/lib/pronoun'
import type { PlayerMap } from '@/data/types'

const O = (id: string, mean: number, extra: Partial<Outlook> = {}): Outlook => ({ id, pos: 'WR', team: id.toUpperCase(), opp: null, mean, play: 1, sd: mean * 0.6, ...extra })

const F = (id: string, extra: Partial<Facts> = {}): Facts => ({
  id,
  name: id,
  pos: 'WR',
  team: 'KC',
  status: null,
  play: 1,
  teammates: [],
  coveringFor: [],
  snaps: null,
  matchup: null,
  teamTotal: null,
  oppTotal: null,
  day: null,
  dayOrder: null,
  exposed: false,
  ...extra,
})

const mean = (a: Float64Array) => a.reduce((s, x) => s + x, 0) / a.length
const sd = (a: Float64Array) => {
  const m = mean(a)
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length)
}
const corr = (a: Float64Array, b: Float64Array) => {
  const ma = mean(a)
  const mb = mean(b)
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb)
  return s / a.length / (sd(a) * sd(b))
}

describe('a week as numbers', () => {
  it('takes the chance of a zero back out of the expectation', () => {
    expect(ifPlays({ mean: 9, play: 0.75 })).toBeCloseTo(12)
    expect(ifPlays({ mean: 0, play: 0 })).toBe(0)
  })
  it('adds the missed game to the spread', () => {
    const healthy = momentsOf({ mean: 12, play: 1, sd: 6 })
    const doubtful = momentsOf({ mean: 3, play: 0.25, sd: 6 })
    expect(healthy).toEqual({ mean: 12, variance: 36 })
    // A quarter of a 12-point game: mean 3, and the all-or-nothing adds far more spread than the game's own.
    expect(doubtful.mean).toBeCloseTo(3)
    expect(doubtful.variance).toBeCloseTo(0.25 * 36 + 0.25 * 0.75 * 144)
  })
  it('draws a game that never goes below zero and keeps its mean', () => {
    expect(gameFrom(10, 6, -5)).toBe(0)
    expect(gameFrom(10, 0, 2)).toBe(10)
    expect(gameFrom(0, 6, 2)).toBe(0)
    expect(gameFrom(10, 6, 1)).toBeGreaterThan(gameFrom(10, 6, 0))
  })
})

describe('simulate', () => {
  const draws = simulate([O('a', 14), O('b', 10, { play: 0.5 }), O('c', 8, { sd: 2 })], 6000)

  it('keeps each player’s expectation and spread', () => {
    expect(mean(draws.a)).toBeCloseTo(14, 0)
    expect(sd(draws.a)).toBeGreaterThan(14 * 0.6 * 0.9)
    expect(sd(draws.a)).toBeLessThan(14 * 0.6 * 1.1)
    // Half the weeks a zero, the rest a 20-point game on average.
    expect(mean(draws.b)).toBeCloseTo(10, 0)
    expect(draws.b.filter((x) => x === 0).length / 6000).toBeCloseTo(0.5, 1)
    expect(Math.min(...draws.a)).toBeGreaterThanOrEqual(0)
  })
  it('draws the same weeks for the same players, whatever the order', () => {
    const again = simulate([O('c', 8, { sd: 2 }), O('a', 14), O('b', 10, { play: 0.5 })], 6000)
    expect(again.a[17]).toBe(draws.a[17])
    expect(seedOf(['x', 'y'])).toBe(seedOf(['y', 'x']))
  })
  it('moves a quarterback with his receiver and against the defense he faces', () => {
    expect(pairCorrelation({ pos: 'QB', team: 'KC', opp: 'BUF' }, { pos: 'WR', team: 'KC', opp: 'BUF' })).toBeGreaterThan(0)
    expect(pairCorrelation({ pos: 'WR', team: 'KC', opp: 'BUF' }, { pos: 'WR', team: 'KC', opp: 'BUF' })).toBe(0)
    expect(pairCorrelation({ pos: 'DEF', team: 'BUF', opp: 'KC' }, { pos: 'QB', team: 'KC', opp: 'BUF' })).toBeLessThan(0)
    const stack = simulate([O('qb', 20, { pos: 'QB', team: 'KC' }), O('wr', 14, { team: 'KC' }), O('far', 14, { team: 'SF' })], 8000)
    expect(corr(stack.qb, stack.wr)).toBeGreaterThan(0.2)
    expect(Math.abs(corr(stack.qb, stack.far))).toBeLessThan(0.05)
    // A stack's week swings wider than the same points spread over two games.
    expect(sd(sumDraws([stack.qb, stack.wr]))).toBeGreaterThan(sd(sumDraws([stack.qb, stack.far])))
  })
})

describe('reading the draws', () => {
  const draws = simulate([O('a', 14), O('b', 12), O('c', 6), O('d', 14)], 6000)

  it('orders the percentiles and reads the boom and bust lines', () => {
    const s = summarize(draws.a, { boom: 20, bust: 6 })
    expect(s.p10).toBeLessThan(s.p25)
    expect(s.p25).toBeLessThan(s.p50)
    expect(s.p50).toBeLessThan(s.p75)
    expect(s.p75).toBeLessThan(s.p90)
    // Right-skewed: the median sits under the mean.
    expect(s.p50).toBeLessThan(s.mean)
    expect(s.boom).toBeGreaterThan(0.1)
    expect(s.boom).toBeLessThan(0.4)
    expect(s.bust).toBeGreaterThan(0.05)
  })
  it('splits head to head both ways, ties included', () => {
    expect(beats(draws.a, draws.c) + beats(draws.c, draws.a)).toBeCloseTo(1, 6)
    expect(beats(draws.a, draws.c)).toBeGreaterThan(0.7)
    expect(beats(draws.a, draws.a)).toBe(0.5)
    // Two equal players are a coin flip.
    expect(beats(draws.a, draws.d)).toBeCloseTo(0.5, 1)
  })
  it('shares out the top score among a group', () => {
    const shares = topShare([draws.a, draws.b, draws.c, draws.d])
    expect(shares.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 6)
    expect(shares[2]).toBeLessThan(shares[1])
    expect(shares[1]).toBeLessThan(shares[0])
  })
  it('bins a week on a shared axis, leaving off weeks past it', () => {
    const h = histogram(draws.a, 40, 20)
    expect(h).toHaveLength(20)
    expect(h.reduce((s, x) => s + x, 0)).toBeGreaterThan(0.98)
    const cut = histogram(Float64Array.from([1, 2, 50]), 10, 10)
    expect(cut.reduce((s, x) => s + x, 0)).toBeCloseTo(2 / 3)
    expect(cut[9]).toBe(0)
  })
  it('sets the boom and bust lines off the position’s average starter', () => {
    expect(linesFor(12, 'WR')).toEqual({ boom: 18, bust: 6 })
    expect(linesFor(undefined, 'TE')).toEqual({ boom: 14, bust: 5 })
  })
})

describe('your matchup', () => {
  it('reads win odds from both sides as normals', () => {
    expect(winOdds(100, 100, { mu: 100, sd: 10 })).toBeCloseTo(0.5)
    expect(winOdds(110, 100, { mu: 100, sd: 10 })).toBeGreaterThan(0.7)
  })
  it('sets the opponent so the lineup today reads the odds on the scoreboard', () => {
    const opp = calibrate(100, 144, { mu: 0, sd: 12 }, 0.62)
    expect(winOdds(100, 144, opp)).toBeCloseTo(0.62, 6)
    expect(calibrate(100, 144, { mu: 90, sd: 12 }, null)).toEqual({ mu: 90, sd: 12 })
  })
})

describe('the lineup around them', () => {
  const players: PlayerMap = Object.fromEntries(
    (
      [
        ['qb', 'QB'],
        ['rb1', 'RB'],
        ['rb2', 'RB'],
        ['wr1', 'WR'],
        ['wr2', 'WR'],
        ['wr3', 'WR'],
        ['te', 'TE'],
        ['fa', 'WR'],
      ] as const
    ).map(([id, pos]) => [id, { id, name: id.toUpperCase(), pos, fpos: [pos], team: 'KC', status: null, injury: null, age: null, exp: 3 }]),
  )
  const pts: Record<string, number> = { qb: 20, rb1: 15, rb2: 10, wr1: 16, wr2: 12, wr3: 9, te: 8, fa: 11 }
  const input = {
    slots: startingSlots(['QB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN', 'BN']),
    roster: ['qb', 'rb1', 'rb2', 'wr1', 'wr2', 'wr3', 'te'],
    players,
    moments: (id: string) => ({ mean: pts[id] ?? 0, variance: (pts[id] ?? 0) * 0.4 }),
  }

  it('puts each option in the slot it would take, from the roster without the others', () => {
    // RB2 starts in the flex today; the question is RB2 or WR3 there.
    const [rb2, wr3] = seatsFor(input, ['rb2', 'wr3'], [['rb2'], ['wr3']])
    expect(rb2.slot).toBe('FLEX')
    expect(wr3.slot).toBe('FLEX')
    expect(rb2.total - wr3.total).toBeCloseTo(1)
    expect(rb2.displaces).toEqual([])
    expect(wr3.displaces).toEqual(['rb2'])
  })
  it('reads a free agent as if you had him', () => {
    const [fa] = seatsFor(input, ['fa'], [['fa']])
    expect(fa.slot).toBe('FLEX')
    expect(fa.displaces).toEqual(['rb2'])
  })
  it('leaves out a player the lineup has no room for', () => {
    const [wr3] = seatsFor(input, ['wr3'], [['wr3']])
    expect(wr3.slot).toBeNull()
  })
  it('lists the slots a player can fill', () => {
    expect(eligibleSlots(input.slots, ['WR'])).toEqual(['WR', 'FLEX'])
    expect(eligibleSlots(input.slots, ['QB'])).toEqual(['QB'])
  })
  it('checks that each set of a combo can start together', () => {
    expect(comboProblem([['wr1', 'wr2'], ['wr1', 'fa']], input.slots, players)).toBeNull()
    expect(comboProblem([['wr1'], ['wr2', 'fa']], input.slots, players)).toBe('Fill both sets')
    expect(comboProblem([['wr1', 'wr2'], ['wr2', 'wr1']], input.slots, players)).toMatch(/same players/)
    expect(comboProblem([['qb', 'qb'], ['wr1', 'wr2']], input.slots, players)).toMatch(/twice/)
    const twoQbs = { ...players, qb2: { ...players.qb, id: 'qb2', name: 'QB2' } }
    expect(comboProblem([['qb', 'qb2'], ['wr1', 'wr2']], input.slots, twoQbs)).toMatch(/can’t both start/)
  })
  it('names a set the same whichever way it was picked, and what two sets differ by', () => {
    expect(setKey(['b', 'a'])).toBe(setKey(['a', 'b']))
    expect(comboDiff(['a', 'b'], ['a', 'c'])).toEqual({ onlyA: ['b'], onlyB: ['c'], shared: ['a'] })
  })
})

describe('the call on your lineup', () => {
  const sims = simulate([O('wr', 12), O('rb', 12, { pos: 'RB' }), O('qb', 20, { pos: 'QB' })], 4000)
  const mean = (id: string) => ({ wr: 12, rb: 12, qb: 20 })[id] ?? 0
  const own = (id: string) => sims[id]
  it('adds the rest of the lineup to a player it starts', () => {
    const d = lineupDraws(sims.wr, { total: 100, starters: ['wr', 'x'] }, ['wr'], mean, own)
    expect(d[5]).toBeCloseTo(sims.wr[5] + 88)
  })
  it('gives a player it leaves out nothing but the lineup without him', () => {
    const d = lineupDraws(sims.qb, { total: 95, starters: ['x', 'y'] }, ['qb'], mean, own)
    expect(Math.min(...d)).toBe(95)
    expect(Math.max(...d)).toBe(95)
  })
  it('weighs two players for one slot exactly as head to head', () => {
    const a = lineupDraws(sims.wr, { total: 100, starters: ['wr'] }, ['wr'], mean, own)
    const b = lineupDraws(sims.rb, { total: 100, starters: ['rb'] }, ['rb'], mean, own)
    expect(beats(a, b)).toBeCloseTo(beats(sims.wr, sims.rb), 9)
  })
})

describe('the call', () => {
  const draws = simulate([O('a', 15), O('b', 14.4), O('c', 9)], 6000)
  const opt = (key: string, m: number, win: number | null = null) => ({ key, draws: draws[key], mean: m, win })

  it('grades how sure a call is from the head-to-head share and whether it is close', () => {
    expect(strengthOf(0.52, true)).toBe('toss-up')
    expect(strengthOf(0.58, true)).toBe('lean')
    expect(strengthOf(CLOSE_P, false)).toBe('start')
    expect(strengthOf(0.8, false)).toBe('easy')
  })
  it('calls it close under 60%, or under 65% when the odds barely move', () => {
    expect(isClose(0.57, null)).toBe(true)
    expect(isClose(0.63, null)).toBe(false)
    expect(isClose(0.63, 0.004)).toBe(true)
    expect(isClose(0.63, 0.02)).toBe(false)
    expect(isClose(0.7, 0.001)).toBe(false)
  })
  it('makes a clear call when one is well ahead', () => {
    const v = decide([opt('a', 15), opt('c', 9)])!
    expect(v.pick).toBe('a')
    expect(v.close).toBe(false)
    expect(v.strength).toBe('easy')
    expect(v.basis).toBe('points')
  })
  it('says so when it is close', () => {
    const v = decide([opt('a', 15), opt('b', 14.4), opt('c', 9)])!
    expect(v.pick).toBe('a')
    expect(v.next).toBe('b')
    expect(v.close).toBe(true)
    expect(v.dMean).toBeCloseTo(0.6)
  })
  it('leans, never more, when neither choice changes your week', () => {
    const ahead = Float64Array.from({ length: 100 }, (_, i) => (i < 63 ? 12 : 8))
    const flat = new Float64Array(100).fill(10)
    const v = decide([{ key: 'a', draws: ahead, mean: 10.5, win: 0.5 }, { key: 'b', draws: flat, mean: 10, win: 0.496 }])!
    expect(v.close).toBe(true)
    expect(v.strength).toBe('lean')
  })
  it('lets your win odds overrule the points when they disagree by enough', () => {
    const v = decide([opt('a', 15, 0.4), opt('b', 14.4, 0.42)])!
    expect(v.pick).toBe('b')
    expect(v.basis).toBe('odds')
    expect(v.dWin).toBeCloseTo(0.02)
    // An underdog's odds call plays for the ceiling; a favourite's for the floor.
    expect(v.lean).toBe('ceiling')
    expect(decide([opt('a', 15, 0.7), opt('b', 14.4, 0.72)], 0.7)!.lean).toBe('floor')
    // Too small a gain in odds and the points stand.
    expect(decide([opt('a', 15, 0.4), opt('b', 14.4, 0.403)])!.pick).toBe('a')
  })
  it('needs two options', () => {
    expect(decide([opt('a', 15)])).toBeNull()
  })
  it('compares sets on their summed weeks', () => {
    const sims = simulate([O('x', 12), O('y', 12), O('z', 6)], 6000)
    const A = sumDraws([sims.x, sims.y])
    const B = sumDraws([sims.x, sims.z])
    const v = decide([
      { key: setKey(['x', 'y']), draws: A, mean: 24, win: null },
      { key: setKey(['x', 'z']), draws: B, mean: 18, win: null },
    ])!
    expect(v.pick).toBe('x+y')
    // The shared player cancels: the sets differ by y against z alone.
    expect(v.pBeat).toBeCloseTo(beats(sims.y, sims.z), 6)
  })
  it('says so when the points and the weeks won disagree', () => {
    const v = { pick: 'a', next: 'b', pBeat: 0.47, dMean: 1.8, dWin: null, strength: 'toss-up' as const, close: true, basis: 'points' as const, lean: null }
    const s = summarize(draws.a, { boom: 20, bust: 5 })
    expect(whyClose(v, { a: s, b: s }, (k) => k.toUpperCase(), () => null)).toBe('A projects 1.8 more, but B outscores him in 53% of simulated weeks: A’s average leans on his big games.')
  })
  it('explains a close call with the edge each side has', () => {
    const v = decide([opt('a', 15), opt('b', 14.4)])!
    const sum = { a: summarize(draws.a, { boom: 20, bust: 5 }), b: { ...summarize(draws.b, { boom: 20, bust: 5 }), p90: 40 } }
    const text = whyClose(v, sum, (k) => k.toUpperCase(), () => null)
    expect(text).toMatch(/^A projects 0\.6 more, but B has the higher ceiling \(40 vs \d+\)\. A wins \d+% of simulated weeks\.$/)
  })
})

describe('what would change a close call', () => {
  it('names injuries, teammates and game script for the side they help', () => {
    const a = F('Adams', { status: 'Questionable', play: 0.75, teammates: [{ name: 'Kelce', status: 'Doubtful' }] })
    const b = F('Pollard', { pos: 'RB', team: 'TEN', teamTotal: 17, oppTotal: 25 })
    const s = scenarios([
      { key: 'a', players: [a] },
      { key: 'b', players: [b] },
    ])
    const forA = s.filter((x) => x.toward === 'a').map((x) => x.text)
    const forB = s.filter((x) => x.toward === 'b').map((x) => x.text)
    expect(forA).toContain('Adams is active (questionable, 75% to play)')
    expect(forA).toContain('Kelce (doubtful) sits: more work for Adams')
    expect(forB).toContain('Adams sits or is limited')
    // Pollard's team is an eight-point underdog: falling behind costs a back his carries, which helps the other side.
    expect(forA).toContain('TEN falls behind and abandons the run')
  })
  it('keeps at most three a side, injuries first', () => {
    const busy = F('X', { status: 'Questionable', play: 0.6, teammates: [{ name: 'T', status: 'Out' }], coveringFor: ['C'], snaps: { season: 0.6, recent: 0.8 }, teamTotal: 20, oppTotal: 30, exposed: true })
    const s = scenarios([
      { key: 'x', players: [busy] },
      { key: 'y', players: [F('Y', { pos: 'RB' })] },
    ])
    expect(s.filter((x) => x.toward === 'x')).toHaveLength(3)
    expect(s.filter((x) => x.toward === 'x')[0].kind).toBe('injury')
    expect(s.filter((x) => x.toward === 'y').map((x) => x.kind)).toEqual(['injury', 'teammate', 'weather'])
  })
  it('suggests the flex for the later game', () => {
    const sun = F('Sun', { day: 'Sun', dayOrder: 1 })
    const mon = F('Mon', { day: 'Mon', dayOrder: 2 })
    expect(lateTip(sun, mon, () => true)).toBe('Mon plays Mon, after Sun: put him in your flex to keep a late swap open.')
    expect(lateTip(sun, mon, () => false)).toBeNull()
    expect(lateTip(sun, sun, () => true)).toBeNull()
  })
})

describe('the GM’s read, kept short', () => {
  it('keeps three sentences, never splitting a decimal or a name', () => {
    expect(terse('Start Smith. He projects 11.7 to 9.7 for A.J. Brown. Pitts Sr. is out. Risk: none.')).toBe('Start Smith. He projects 11.7 to 9.7 for A.J. Brown. Pitts Sr. is out.')
  })
  it('flattens lists and bold into prose', () => {
    expect(terse('**Start Smith.**\n- He projects more.\n- Softer matchup.')).toBe('Start Smith. He projects more. Softer matchup.')
  })
})

describe('who to compare first', () => {
  const mk = (id: string, pos: string): PlayerMap[string] => ({ id, name: `${id} ${id.toUpperCase()}`, pos, fpos: [pos], team: 'KC', status: null, injury: null, age: null, exp: 3 })
  const players: PlayerMap = Object.fromEntries((['qb:QB', 'rb1:RB', 'rb2:RB', 'rb3:RB', 'wr1:WR', 'wr2:WR', 'wr3:WR', 'wr4:WR', 'te:TE'] as const).map((x) => x.split(':')).map(([id, pos]) => [id, mk(id, pos)]))
  const pts: Record<string, number> = { qb: 20, rb1: 15, rb2: 11, rb3: 10.5, wr1: 16, wr2: 12, wr3: 8, wr4: 7, te: 8 }
  const env = { slots: startingSlots(['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'BN']), roster: Object.keys(players), players, pts: (id: string) => pts[id] ?? 0 }
  it('opens on the starter a reserve comes closest to', () => {
    // rb3 takes the flex; wr3 (8) is 2.5 behind him there, closer than to any other starter he could replace.
    expect(closestCall(env)).toEqual(['rb3', 'wr3'])
  })
  it('opens a combo on two slots and the reserves that would fill them', () => {
    // The flex and a receiver spot; both want wr3, so the second takes the next receiver.
    const c = closestCombo(env)!
    expect(c).toEqual([
      ['rb3', 'wr2'],
      ['wr3', 'wr4'],
    ])
    expect(comboProblem(c, env.slots, players)).toBeNull()
  })
})

describe('a defense in the prose', () => {
  it('is it, not him', () => {
    const sims = simulate([O('def', 9, { pos: 'DEF' }), O('wr', 8)], 4000)
    const v = { pick: 'def', next: 'wr', pBeat: 0.47, dMean: 1, dWin: null, strength: 'toss-up' as const, close: true, basis: 'points' as const, lean: null }
    const s = summarize(sims.def, { boom: 15, bust: 4 })
    expect(whyClose(v, { def: s, wr: s }, (k) => k.toUpperCase(), () => null, (k) => pronouns(k === 'def' ? 'DEF' : 'WR'))).toBe('DEF projects 1.0 more, but WR outscores it in 53% of simulated weeks: DEF’s average leans on its big games.')
  })
  it('names wind and snow against a passer outdoors, for the side indoors', () => {
    const s = scenarios([
      { key: 'out', players: [F('Out', { exposed: true })] },
      { key: 'in', players: [F('In', { team: 'DET' })] },
    ])
    expect(s).toContainEqual({ toward: 'in', kind: 'weather', text: 'Wind or snow at Out’s game' })
  })
})

describe('review fixes', () => {
  const sims = simulate([O('a', 14), O('b', 4), O('c', 13)], 4000)
  it('leaves the call to the players when none of them would start for you', () => {
    const bench = { total: 100, starters: ['x', 'y'] }
    expect(lineupDecides([bench, bench], [['a'], ['b']])).toBe(false)
    // One starts: the lineup decides.
    expect(lineupDecides([{ total: 104, starters: ['a', 'y'] }, bench], [['a'], ['b']])).toBe(true)
    // No roster of yours.
    expect(lineupDecides([null, null], [['a'], ['b']])).toBe(false)
    // And on their own weeks, 14 against 4 is no toss-up.
    const v = decide([
      { key: 'a', draws: sims.a, mean: 14, win: null },
      { key: 'b', draws: sims.b, mean: 4, win: null },
    ])!
    expect(v.strength).toBe('easy')
  })
  it('makes the same call whatever order the players were picked in', () => {
    const same = simulate([O('p', 10), O('q', 10)], 4000)
    const one = decide([
      { key: 'p', draws: same.p, mean: 10, win: null },
      { key: 'q', draws: same.q, mean: 10, win: null },
    ])!
    const two = decide([
      { key: 'q', draws: same.q, mean: 10, win: null },
      { key: 'p', draws: same.p, mean: 10, win: null },
    ])!
    expect(two.pick).toBe(one.pick)
    expect(two.next).toBe(one.next)
  })
  it('words an odds call by which way the points go', () => {
    // Three options: c wins on the odds, and the next best by odds (b) projects less than c.
    const v = decide(
      [
        { key: 'a', draws: sims.a, mean: 14, win: 0.5 },
        { key: 'b', draws: sims.b, mean: 4, win: 0.53 },
        { key: 'c', draws: sims.c, mean: 13, win: 0.56 },
      ],
      0.6,
    )!
    expect(v.pick).toBe('c')
    expect(v.next).toBe('b')
    expect(v.dMean).toBeGreaterThan(0)
    const sum = { a: summarize(sims.a, { boom: 20, bust: 5 }), b: summarize(sims.b, { boom: 20, bust: 5 }), c: summarize(sims.c, { boom: 20, bust: 5 }) }
    const text = whyClose({ ...v, close: true }, sum, (k) => k.toUpperCase(), () => null)
    expect(text).not.toMatch(/B projects/)
    expect(text).toMatch(/^C has the safer floor/)
    // Where the next best does project more, it says so.
    expect(whyClose({ ...v, dMean: -1.2, close: true }, sum, (k) => k.toUpperCase(), () => null)).toMatch(/^B projects 1\.2 more, but C has/)
  })
  it('counts a final game with no points posted as a zero, not his projection', () => {
    expect(finalGame(undefined)).toEqual({ mean: 0, play: 1, sd: 0 })
    expect(finalGame(null)).toEqual({ mean: 0, play: 1, sd: 0 })
    expect(finalGame(14.2)).toEqual({ mean: 14.2, play: 1, sd: 0 })
    // Drawn as exactly what happened.
    const d = simulate([O('dnp', 0, finalGame(undefined)), O('done', 14.2, finalGame(14.2))], 100)
    expect(Math.max(...d.dnp)).toBe(0)
    expect(Math.min(...d.done)).toBeCloseTo(14.2)
    expect(Math.max(...d.done)).toBeCloseTo(14.2)
  })
})
