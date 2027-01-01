import { describe, expect, it } from 'vitest'
import {
  addCompare,
  unmeasured,
  bestOf,
  findDeal,
  MAX_COMPARE,
  moveCompare,
  parseCompare,
  removeCompare,
  replaceCompare,
  serializeCompare,
  slotLetter,
  staleFaab,
  staleMoves,
  mostAdded, verdictText,
  bestOdds,
  type CompareSet,
} from '../tradeCompare'
import { dealFromIdea, dealKey, emptyDeal, type Deal } from '@/engine/deal'

const ME = 1
const deal = (partner: number, give = 'a1', get = `p${partner}`): Deal => dealFromIdea(ME, partner, [give], [get])
const fill = (n: number) => {
  let s: CompareSet = []
  for (let i = 0; i < n; i++) s = addCompare(s, deal(i + 2), 1000 + i)
  return s
}

describe('the comparison set', () => {
  it('adds deals up to the limit, each in the lowest free slot, and no more', () => {
    const s = fill(MAX_COMPARE)
    expect(s.map((i) => i.slot)).toEqual([0, 1, 2, 3])
    expect(s.map((i) => slotLetter(i.slot))).toEqual(['A', 'B', 'C', 'D'])
    expect(addCompare(s, deal(9))).toBe(s)
  })

  it('keeps the same deal once', () => {
    const s = fill(1)
    expect(addCompare(s, deal(2))).toBe(s)
    expect(findDeal(s, deal(2))?.id).toBe(s[0].id)
  })

  it('takes nothing empty', () => {
    expect(addCompare([], emptyDeal([ME, 2]))).toEqual([])
  })

  it('keeps colours with their trades: a removed slot is reused, moving keeps the slot', () => {
    let s = fill(3)
    s = removeCompare(s, s[1].id)
    expect(s.map((i) => i.slot)).toEqual([0, 2])
    s = addCompare(s, deal(7))
    expect(s.map((i) => i.slot)).toEqual([0, 2, 1])
    s = moveCompare(s, s[2].id, -1)
    expect(s.map((i) => i.slot)).toEqual([0, 1, 2])
    expect(moveCompare(s, s[0].id, -1)).toBe(s)
  })

  it('updates a trade in place, or merges it into the same deal already there', () => {
    let s = fill(2)
    const changed = deal(2, 'a1', 'q2')
    s = replaceCompare(s, s[0].id, changed)
    expect(s[0].slot).toBe(0)
    expect(dealKey(s[0].deal)).toBe(dealKey(changed))
    // The same deal again (in another order) changes nothing.
    const reordered = { ...changed, teams: [...changed.teams].reverse(), moves: [...changed.moves].reverse() }
    expect(replaceCompare(s, s[0].id, reordered)).toBe(s)
    s = replaceCompare(s, s[0].id, s[1].deal)
    expect(s).toHaveLength(1)
    expect(s[0].slot).toBe(1)
  })

  it('round-trips through storage, and reads bad storage as safely as it can', () => {
    const s = fill(3)
    expect(parseCompare(serializeCompare(s))).toEqual(s)
    // Sets saved with the time each trade was added.
    expect(parseCompare(JSON.stringify({ v: 1, items: s.map((i) => ({ ...i, at: 1000 })) }))).toEqual(s)
    expect(parseCompare(null)).toEqual([])
    expect(parseCompare('{oops')).toEqual([])
    expect(parseCompare(JSON.stringify({ items: [{ deal: { teams: 'x' } }, null, 4] }))).toEqual([])
    // Duplicates merge, clashing slots move, past the limit is dropped.
    const raw = JSON.stringify({
      items: [
        { id: 'a', deal: deal(2), slot: 1 },
        { id: 'b', deal: deal(2), slot: 2 },
        { id: 'c', deal: deal(3), slot: 1 },
        { id: 'd', deal: deal(4), slot: 3 },
        { id: 'e', deal: deal(5), slot: 0 },
        { id: 'f', deal: deal(6), slot: 0 },
      ],
    })
    const got = parseCompare(raw)
    expect(got.map((i) => i.id)).toEqual(['a', 'c', 'd', 'e'])
    expect(new Set(got.map((i) => i.slot)).size).toBe(4)
  })

  it('finds a trade out of date when a player has left the team sending him', () => {
    const d: Deal = {
      teams: [ME, 2],
      moves: [
        { player: 'x', from: ME, to: 2 },
        { player: 'y', from: 2, to: ME },
      ],
      faab: [],
    }
    expect(staleMoves(d, { [ME]: ['x'], 2: ['y'] })).toEqual([])
    expect(staleMoves(d, { [ME]: ['x'], 2: ['z'] }).map((m) => m.player)).toEqual(['y'])
    // Team 2 has left the league: nothing comes from it, and nothing can go to it (though x has not moved).
    expect(staleMoves(d, { [ME]: ['x'] }).map((m) => m.player)).toEqual(['x', 'y'])
  })

  it('finds FAAB that can no longer be paid: more than the payer has left, or a team gone', () => {
    const rosters = { [ME]: ['x'], 2: ['y'], 3: [] }
    const d: Deal = {
      teams: [ME, 2, 3],
      moves: [{ player: 'x', from: ME, to: 2 }],
      faab: [
        { from: ME, to: 2, dollars: 20 },
        { from: ME, to: 3, dollars: 15 },
        { from: 2, to: ME, dollars: 0 },
      ],
    }
    // $35 in all from a team with $40 left: fine. With $30: both payments.
    expect(staleFaab(d, rosters, { [ME]: 40, 2: 0 })).toEqual([])
    expect(staleFaab(d, rosters, { [ME]: 30, 2: 0 }).map((x) => x.to)).toEqual([2, 3])
    // Budgets unknown: only the teams are checked.
    expect(staleFaab(d, rosters)).toEqual([])
    expect(staleFaab(d, { [ME]: ['x'], 2: ['y'] }, null).map((x) => x.to)).toEqual([3])
  })
})

describe('the best in a row', () => {
  it('marks the highest, ties within the margin, and nothing when it cannot tell them apart', () => {
    expect(bestOf([1, 3, 2])).toEqual([1])
    expect(bestOf([1, 3, 2.97])).toEqual([1, 2])
    expect(bestOf([1, null, -2])).toEqual([0])
    expect(bestOf([2, 2])).toEqual([])
    expect(bestOf([5, null, undefined])).toEqual([])
    expect(bestOf([])).toEqual([])
  })
})

describe('the verdict', () => {
  const col = (label: string, lineup: number | null, odds: number | null, playoffs?: number | null, out = false) => ({ label: `Trade ${label}`, lineup, odds, playoffs, out })

  it('names the trade that adds most and the one likeliest to be accepted', () => {
    expect(verdictText([col('A', 1.2, 0.41), col('B', 3.1, 0.2)])).toBe('Trade B adds the most, 3.1 points a week. Trade A is the most likely to be accepted.')
  })

  it('says so in one clause when one trade leads both', () => {
    expect(verdictText([col('A', 3.1, 0.6), col('B', 1, 0.2)])).toBe('Trade A adds the most, 3.1 points a week, and is the most likely to be accepted.')
  })

  it('adds the playoff odds only when they point to a third trade', () => {
    expect(verdictText([col('A', 1, 0.6, 0.01), col('B', 3, 0.2, 0.02), col('C', 2, 0.3, 0.05)])).toBe(
      'Trade B adds the most, 3.0 points a week. Trade A is the most likely to be accepted. Trade C does the most for your playoff odds, +5.0%.',
    )
    expect(verdictText([col('A', 1, 0.6, 0.01), col('B', 3, 0.2, 0.05)])).not.toMatch(/playoff/)
  })

  it('shares a lead between trades that tie', () => {
    expect(verdictText([col('A', 3.05, 0.3), col('B', 3.1, 0.3), col('C', 1, 0.2)])).toBe('Trades A and B add the most, 3.1 points a week, and are the most likely to be accepted.')
  })

  it('says when your own reads put another trade first, and only then', () => {
    const cols = (a: number, b: number) => [{ ...col('A', 3, 0.6), yours: a }, { ...col('B', 2, 0.2), yours: b }]
    expect(verdictText(cols(-1, 2))).toBe('Trade A adds the most, 3.0 points a week, and is the most likely to be accepted. With your projections, Trade B does more for your lineup, +2.0 points a week.')
    expect(verdictText(cols(2.5, 2))).not.toMatch(/reads/)
  })

  it('says when none helps', () => {
    expect(verdictText([col('A', -0.4, 0.5), col('B', -1.2, 0.3)])).toBe('None of these makes your lineup better. Trade A costs it least, 0.4 points a week, and is the most likely to be accepted.')
  })

  it('gives a cost that rounds to nothing no sign', () => {
    expect(verdictText([col('A', -0.02, 0.5), col('B', -1.2, 0.3)])).toMatch(/costs it least, 0\.0 points a week/)
  })

  it('leaves out a trade that is out of date, and says what to do when they all are', () => {
    expect(verdictText([col('A', 9, 0.9, null, true), col('B', 1, 0.4), col('C', 2, 0.1)])).toBe('Trade C adds the most, 2.0 points a week. Trade B is the most likely to be accepted.')
    expect(verdictText([col('A', null, null, null, true)])).toMatch(/out of date/)
  })

  it('says "Calculating…" only while a figure is still to come', () => {
    const wait = (label: string, unpriced?: 'season' | 'yours') => ({ ...col(label, null, null), unpriced })
    expect(verdictText([wait('A'), wait('B', 'yours')])).toBe('Calculating…')
    // No weeks left to project: it never will be priced.
    expect(verdictText([wait('A', 'season'), wait('B', 'season')])).toBe('No games left this season.')
    expect(verdictText([wait('A', 'season')])).toBe('No games left this season.')
    // Deals that leave your team out.
    expect(verdictText([wait('A', 'yours')])).toBe('Trade A leaves your team out, so there is no lineup of yours to measure it against.')
    expect(verdictText([wait('A', 'yours'), wait('B', 'yours')])).toMatch(/^None of these trades includes your team/)
    // One that cannot be priced takes no part beside those that can.
    expect(verdictText([col('A', 1, 0.3), { ...col('B', null, 0.9), unpriced: 'yours' as const }, col('C', 2, 0.1)])).toBe(
      'Trade C adds the most, 2.0 points a week. Trade A is the most likely to be accepted.',
    )
  })

  it('compares odds by their words: one band is a tie, and an unrealistic best names no likeliest', () => {
    // 41 and 48 are both "possible": no winner between them, however the index falls.
    expect(verdictText([col('A', 1.2, 0.41), col('B', 3.1, 0.48)])).toBe('Trade B adds the most, 3.1 points a week.')
    expect(bestOdds([0.41, 0.48])).toEqual([])
    expect(bestOdds([0.41, 0.48, 0.2])).toEqual([0, 1])
    expect(verdictText([col('A', 1.2, 0.41), col('B', 3.1, 0.48), col('C', 2, 0.2)])).toBe('Trade B adds the most, 3.1 points a week. Trades A and B are the most likely to be accepted.')
    // The best is unrealistic, or no chance at all: no trade here is likely to be accepted, so none is called likeliest.
    expect(verdictText([col('A', 1.2, 0.08), col('B', 3.1, 0.01)])).toBe('Trade B adds the most, 3.1 points a week.')
    expect(bestOdds([0.08, 0.01])).toEqual([])
    expect(bestOdds([0.02, 0.01])).toEqual([])
  })

  it('leaves the points out for a caller that shows them apart, ties and all', () => {
    const tie = [col('A', 2.0, 0.5), col('B', 2.0, 0.5)]
    expect(verdictText(tie)).toMatch(/^Trades A and B add about the same, 2.0 points a week/)
    expect(verdictText(tie, true)).toMatch(/^Trades A and B add about the same[,.]/)
    expect(mostAdded(tie)).toBe(2)
    expect(verdictText([col('A', 1.2, 0.41), col('B', 3.1, 0.48)], true)).toBe('Trade B adds the most.')
    expect(mostAdded([col('A', 1.2, 0.41), { ...col('B', 3.1, 0.48), out: true }])).toBe(1.2)
    // Said in the sentence, or nothing to say.
    expect(mostAdded([col('A', 2, 0.5)])).toBeNull()
    expect(mostAdded([col('A', -1, 0.5), col('B', -2, 0.5)])).toBeNull()
  })

  it('reads one trade on its own, and asks for another', () => {
    expect(verdictText([col('A', 2.4, 0.31)])).toBe('Trade A adds 2.4 points a week to your lineup. Their odds of accepting: possible. Add another trade to compare it with.')
  })
})

describe('why a column has no figure of yours', () => {
  const deal = (teams: number[], moves = 1) => ({ teams, moves: Array.from({ length: moves }, (_, i) => ({ player: `p${i}`, from: teams[0], to: teams[1] })), faab: [] })
  it('names the actual reason, not one reason for all', () => {
    expect(unmeasured(deal([2, 3]), 1, 5)).toBe('you’re not in it')
    // Not yours stays not yours, whatever the calendar says.
    expect(unmeasured(deal([2, 3]), 1, 0)).toBe('you’re not in it')
    expect(unmeasured(deal([1, 3]), 1, 0)).toBe('no weeks left')
    expect(unmeasured(deal([1, 3], 0), 1, 5)).toBe('nothing moves yet')
    expect(unmeasured(deal([1, 3]), 1, 5)).toBeNull()
  })
})
