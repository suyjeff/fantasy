import { describe, expect, it } from 'vitest'
import { acceptRead, bandOf } from '../behavior'
import { readDeal, rostersOf } from '../deal'
import { tradeForIdeas } from '../search'
import {
  EMPTY_TEXT,
  fewerNote,
  isViable,
  offerDeal,
  offerPrompt,
  packageGives,
  pickPrompt,
  pickTradeFor,
  ROLE_LABEL,
  sendText,
  whyOf,
  type TradeForEmpty,
  type TradeForOption,
  type TradeForRead,
} from '../tradeFor'
import { acceptOf } from '@/features/trades/TradeBuilder'
import type { TradeIdea } from '../trades'
import { fixtureLeague } from '@/__tests__/assistantFixture'

// A deal for the target ("T", on team 7), from what you send and what it does.
const idea = (give: string[], o: Partial<TradeIdea> = {}): TradeIdea => ({
  partnerId: 7,
  give,
  get: ['T'],
  shape: give.length === 1 ? 'one-for-one' : 'consolidate',
  myGain: 1,
  theirGain: 0,
  myCost: 0,
  valueAsk: 0,
  weeksBetter: 5,
  weeks: 6,
  fills: null,
  myCuts: [],
  theirCuts: [],
  mutual: 0,
  perWeek: [],
  ...o,
})
const read = (index: number, o: Partial<TradeForRead> = {}): TradeForRead => ({ index, band: bandOf(index), tier: 'fair', signals: [], ...o })
const opt = (give: string[], index: number, o: Partial<TradeIdea> = {}, r: Partial<TradeForRead> = {}): TradeForOption => ({ idea: idea(give, o), read: read(index, r) })
const gives = (p: { idea: TradeIdea }) => p.idea.give.join('+')

describe('trade for him: picking three', () => {
  it('picks three different deals: the likeliest, the best for you, then a consolidation', () => {
    const plan = pickTradeFor([
      opt(['a'], 70, { myGain: 0.4, theirGain: 1.2, mutual: 0.4 }),
      opt(['b'], 30, { myGain: 3.1, theirGain: -0.8, mutual: -0.8 }),
      opt(['c', 'd'], 45, { myGain: 1.5, theirGain: 0.6, mutual: 0.6 }),
      opt(['e'], 40, { myGain: 1.2, theirGain: 0.9, mutual: 0.9 }),
    ])
    expect(plan.picks.map(gives)).toEqual(['a', 'b', 'c+d'])
    expect(plan.picks.map((p) => p.roles)).toEqual([['likeliest'], ['value'], ['consolidate']])
    expect(new Set(plan.picks.map(gives)).size).toBe(3)
    expect(plan.empty).toBeNull()
    expect(plan.priced).toBe(4)
    expect(plan.viable).toBe(4)
  })

  it('takes the most even deal third when a consolidation is already shown', () => {
    const plan = pickTradeFor([
      opt(['a', 'x'], 75, { myGain: 0.5, theirGain: 1.5, mutual: 0.5 }),
      opt(['b'], 30, { myGain: 3, theirGain: -1, mutual: -1 }),
      opt(['c', 'd'], 40, { myGain: 1.1, theirGain: 0.2, mutual: 0.2 }),
      opt(['e'], 40, { myGain: 1.2, theirGain: 0.9, mutual: 0.9 }),
    ])
    expect(plan.picks.map(gives)).toEqual(['a+x', 'b', 'e'])
    expect(plan.picks[2].roles).toEqual(['even'])
    expect(plan.picks[2].why).toEqual({ sign: '+', text: 'both lineups gain: you +1.2, them +0.9/wk' })
  })

  it('gives one deal both labels when the likeliest is also the best for you, and fills the third place', () => {
    const plan = pickTradeFor([
      opt(['a'], 80, { myGain: 2.5, theirGain: 0.8, mutual: 0.8 }),
      opt(['b'], 40, { myGain: 1, theirGain: 0.1, mutual: 0.1 }),
      opt(['c'], 28, { myGain: 0.8, theirGain: 0.5, mutual: 0.5 }),
    ])
    expect(plan.picks.map(gives)).toEqual(['a', 'c', 'b'])
    expect(plan.picks[0].roles).toEqual(['likeliest', 'value'])
    expect(plan.picks.map((p) => p.roles[0])).toEqual(['likeliest', 'even', 'alt'])
    expect(plan.picks.map((p) => ROLE_LABEL[p.roles[0]])).toEqual(['Likeliest', 'Most even', 'Also worth a look'])
  })

  it('looks for the likeliest among deals that help you, and the best for you among ones with a real chance', () => {
    const plan = pickTradeFor([
      opt(['a', 'b'], 85, { myGain: -0.4, theirGain: 2, mutual: -0.4 }),
      opt(['c'], 50, { myGain: 0.6, theirGain: 0.5, mutual: 0.5 }),
      opt(['d'], 12, { myGain: 4, theirGain: -2, mutual: -2 }),
      opt(['e'], 30, { myGain: 2, theirGain: 0.1, mutual: 0.1 }),
    ])
    expect(plan.picks.map(gives)).toEqual(['c', 'e', 'a+b'])
    expect(plan.picks.map((p) => p.roles[0])).toEqual(['likeliest', 'value', 'consolidate'])
  })

  it('leaves out deals they would never take, ones you graded out, and ones that cost your lineup', () => {
    const plan = pickTradeFor([
      opt(['a'], 60, { myGain: 1 }, { tier: 'lopsided' }),
      opt(['b'], 60, { myGain: 1 }, { ruledOut: true }),
      opt(['c'], 60, { myGain: -0.8 }),
      opt(['d'], 3, { myGain: 1 }),
      opt(['e'], 50, { myGain: 0.6 }),
    ])
    expect(plan.picks.map(gives)).toEqual(['e'])
    expect(plan.picks[0].roles).toEqual(['likeliest', 'value'])
    expect(plan.viable).toBe(1)
    expect(isViable(opt(['f'], 12, {}, { tier: 'overpay' }))).toBe(true)
  })

  it('says why there is nothing to offer', () => {
    expect(pickTradeFor([])).toMatchObject({ picks: [], empty: 'none' })
    expect(pickTradeFor([opt(['a'], 60, {}, { ruledOut: true })]).empty).toBe('ruled-out')
    expect(pickTradeFor([opt(['a'], 1, {}, { tier: 'nonsense' }), opt(['b'], 2, {}, { tier: 'lopsided' })]).empty).toBe('short')
    expect(pickTradeFor([opt(['a'], 50, { myGain: -1.2 }), opt(['b'], 1, { myGain: -2 }, { tier: 'lopsided' })]).empty).toBe('costs-you')
    expect(pickTradeFor([opt(['a'], 2, { myGain: 1 }), opt(['b'], 4, { myGain: 0.2 })]).empty).toBe('long-shots')
    // A package that costs your lineup is a real chance: "none is even a long shot" would be false, so it says which.
    expect(pickTradeFor([opt(['a'], 2, { myGain: 1 }), opt(['b'], 40, { myGain: -1.5 })]).empty).toBe('chance-costs-you')
    // Long-shots only when nothing that spares your lineup, nor anything else they would read as fair, reaches one.
    expect(pickTradeFor([opt(['a'], 9, { myGain: 1 }), opt(['b'], 9, { myGain: -1.5 })]).empty).toBe('long-shots')
    
  })

  it('writes each pick a reason for the job it was picked for', () => {
    const fills = opt(['a'], 70, { fills: { slot: 'RB', index: 1, before: 8.14, after: 12.3 } })
    expect(whyOf(fills, 'likeliest')).toEqual({ sign: '+', text: 'fills their RB hole, 8.1 to 12.3' })
    expect(whyOf(opt(['a'], 70, { theirGain: 0.1 }, { signals: [{ text: 'one of the most active managers', tone: 'pos' }] }), 'likeliest').text).toBe('one of the most active managers')
    expect(whyOf(opt(['a'], 70, { myGain: 2.04, myCost: 0.43 }), 'value')).toEqual({ sign: '+', text: 'what you send costs your lineup only 0.4/wk' })
    expect(whyOf(opt(['a'], 70, { myGain: 2.04, myCost: 0 }), 'value').text).toBe('what you send is bench depth: your lineup doesn’t miss it')
    expect(whyOf(opt(['a'], 70, { myGain: 1, myCost: 3.2 }), 'value')).toEqual({ sign: '·', text: 'what you send costs your lineup 3.2/wk; he more than makes it up' })
    expect(whyOf(opt(['a'], 70, { myGain: -0.3 }), 'value').sign).toBe('−')
    expect(whyOf(opt(['a', 'b'], 70), 'consolidate').text).toBe('2 for 1: opens a roster spot for you')
  })

  it('builds packages from your ten most valuable tradeable players, alone and in pairs', () => {
    const players = Object.fromEntries(['a', 'b', 'c', 'k', 'T'].map((id) => [id, { pos: id === 'k' ? 'K' : 'WR' }])) as never
    const price = (id: string) => ({ a: 3, b: 9, c: 5, k: 20, T: 30 })[id] ?? 0
    expect(packageGives(['a', 'b', 'c', 'k', 'T'], 'T', price, players)).toEqual([['b'], ['c'], ['a'], ['b', 'c'], ['b', 'a'], ['c', 'a']])
    expect(packageGives(['a', 'b', 'c'], 'T', price, players, 2)).toEqual([['b'], ['c'], ['b', 'c']])
  })
})

describe('trade for him: on a real league', () => {
  const lg = fixtureLeague()
  const me = lg.analysis.myRosterId!
  const readOf = (i: TradeIdea) => acceptRead(i, me, lg.models.behavior, lg.models.perceived, lg.analysis.currency, lg.data.tradeFaab ? lg.models.faab : null, lg.models.momentum)

  it("prices deals for another team's starter and picks three distinct ones that all land him", () => {
    const target = Object.values(lg.data.players).find((p) => p.name === "Ja'Marr Chase")!.id
    const owner = lg.analysis.rosteredBy[target]
    expect(owner).not.toBe(me)
    const ideas = tradeForIdeas(lg.data, lg.analysis, target)
    // Every deal is with his team and gets him.
    expect(ideas.length).toBeGreaterThan(10)
    for (const i of ideas) {
      expect(i.partnerId).toBe(owner)
      expect(i.get).toContain(target)
    }
    // Asked again, it is the same list: worked out once per analysis.
    expect(tradeForIdeas(lg.data, lg.analysis, target, { cachedOnly: true })).toBe(ideas)
    const plan = pickTradeFor(ideas.map((idea) => ({ idea, read: readOf(idea) })))
    if (plan.empty) {
      expect(plan.picks).toEqual([])
      return
    }
    const keys = plan.picks.map((p) => `${[...p.idea.give].sort()}>${[...p.idea.get].sort()}`)
    expect(new Set(keys).size).toBe(plan.picks.length)
    expect(plan.picks[0].roles[0]).toBe('likeliest')
    for (const p of plan.picks) expect(isViable(p)).toBe(true)
  })

  it('offers nothing for a player of yours or a free agent', () => {
    const mine = lg.analysis.teamById[me].players[0]
    expect(tradeForIdeas(lg.data, lg.analysis, mine)).toEqual([])
    const fa = Object.keys(lg.data.players).find((id) => lg.analysis.rosteredBy[id] == null)!
    expect(tradeForIdeas(lg.data, lg.analysis, fa)).toEqual([])
  })

  it('opens an offer in the builder with the FAAB its card assumed, and the builder reads it at the card’s odds', () => {
    const faab = lg.data.tradeFaab ? lg.models.faab : null
    const read = (i: TradeIdea) => acceptRead(i, me, lg.models.behavior, lg.models.perceived, lg.analysis.currency, faab, lg.models.momentum)
    const input = {
      slots: lg.analysis.slots,
      players: lg.data.players,
      horizon: lg.data.horizon,
      floor: lg.analysis.horizonReplacement,
      capacity: lg.analysis.capacity,
      pts: lg.analysis.horizon.perWeek,
      tradeMarket: lg.analysis.tradeMarket,
      rosters: rostersOf(lg.analysis),
      currency: lg.analysis.currency,
      faab,
    }
    let checked = 0
    for (const p of Object.values(lg.data.players)) {
      if (checked >= 4) break
      const owner = lg.analysis.rosteredBy[p.id]
      if (owner == null || owner === me || (lg.analysis.market[p.id] ?? 0) < 3) continue
      const plan = pickTradeFor(tradeForIdeas(lg.data, lg.analysis, p.id).map((idea) => ({ idea, read: read(idea) })))
      for (const k of plan.picks.filter((x) => x.read.faab)) {
        const deal = offerDeal(me, k.idea, k.read.faab)
        expect(deal.faab).toEqual([{ from: me, to: k.idea.partnerId, dollars: k.read.faab }])
        const built = acceptOf(readDeal(deal, input), me, (i) => read(i)).accept[k.idea.partnerId]
        // The same odds, and no further sweetener asked for: the FAAB is already in.
        expect(built.index).toBe(k.read.index)
        expect(built.faab).toBeNull()
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('trade for him: words that leave the sheet', () => {
  const nm = (id: string) => ({ a: 'Al', b: 'Bo', T: 'Ty', x: 'Xu' })[id] ?? id

  it('counts an assumed FAAB sweetener in what the offer sends', () => {
    expect(offerDeal(1, { partnerId: 7, give: ['a'], get: ['T'] }, 12)).toEqual({
      teams: [1, 7],
      moves: [
        { player: 'a', from: 1, to: 7 },
        { player: 'T', from: 7, to: 1 },
      ],
      faab: [{ from: 1, to: 7, dollars: 12 }],
    })
    expect(offerDeal(1, { partnerId: 7, give: ['a'], get: ['T'] }, null).faab).toEqual([])
    expect(sendText(['a', 'b'], nm, 5)).toBe('Al + Bo + $5 FAAB')
    expect(sendText(['a'], nm)).toBe('Al')
    const o = opt(['a', 'b'], 40, { myGain: 1.2, myCost: 0.3 }, { faab: 5 })
    expect(offerPrompt(o, 'Team X', nm)).toBe('Should I offer Al + Bo + $5 FAAB to Team X for Ty?')
    expect(whyOf(o, 'likeliest')).toEqual({ sign: '+', text: 'with $5 FAAB added, it reads as fair to them' })
    expect(whyOf(o, 'value').text).toBe('what you send costs your lineup only 0.3/wk, plus $5 FAAB')
    expect(whyOf(o, 'consolidate').text).toBe('2 for 1 and $5 FAAB: opens a roster spot for you')
  })

  it('asks Assistant GM to pick among the offers, FAAB and labels included', () => {
    const plan = pickTradeFor([opt(['a'], 70, { myGain: 2, theirGain: 1, mutual: 1 }, { faab: 4 }), opt(['b'], 30, { myGain: 0.6, theirGain: 0.2, mutual: 0.2 })])
    expect(pickPrompt('Ty', 'Team X', plan, nm)).toBe(
      'Which offer for Ty should I send Team X? 1) Al + $4 FAAB (likeliest and best for you: very likely they accept, +2.0/wk for me); 2) Bo (most even: possible they accept, +0.6/wk for me).',
    )
  })

  it('asks how to get him, with the reason there is no offer, in your own words', () => {
    const kinds: TradeForEmpty[] = ['none', 'ruled-out', 'short', 'costs-you', 'chance-costs-you', 'long-shots']
    for (const empty of kinds) {
      const q = pickPrompt('Ty', 'Team X', { picks: [], empty }, nm)
      expect(q).toBe(`How could I get Ty from Team X? ${EMPTY_TEXT[empty].me('Team X')}`)
      // From you to the GM: never "your roster" or "you told".
      expect(q).not.toMatch(/\byou(r)?\b/i)
      expect(EMPTY_TEXT[empty].you('Team X')).not.toMatch(/\b(I|my)\b/)
    }
    expect(pickPrompt('Ty', 'Team X', { picks: [], empty: 'short' }, nm)).toContain('Nothing I could send matches')
  })

  it('says why fewer than three offers show in the terms of the filter', () => {
    expect(fewerNote(1, 55, 'Team X')).toBe('Only one of 55 possible offers reads as fair to Team X, is at least a long shot and doesn’t cost your lineup more than 0.5/wk.')
    expect(fewerNote(2, 55, 'Team X')).toBe('Only two of 55 possible offers read as fair to Team X, are at least long shots and don’t cost your lineup more than 0.5/wk.')
    // The words in the note are isViable's: a long shot (10 in 100) is the least shown.
    expect(isViable(opt(['a'], 10, { myGain: -0.49 }))).toBe(true)
    expect(isViable(opt(['a'], 9, { myGain: 1 }))).toBe(false)
    expect(isViable(opt(['a'], 50, { myGain: -0.5 }))).toBe(false)
  })
})
