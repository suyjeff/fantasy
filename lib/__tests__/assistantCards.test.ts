import { describe, expect, it } from 'vitest'
import { oddsWindow, pickCards, subjectOf, wantsCard, wantsFull, type CardCandidate } from '../assistant/cards'
import { planPreRuns, readQuestion } from '../assistant/pack'
import type { AsgmCard, AsgmContext } from '../assistant/types'
import { fixtureLeague } from './assistantFixture'

const lg = fixtureLeague()
const me = lg.myRosterId!
const other = lg.analysis.teams.find((t) => t.name === 'Fourth & Long')!.rosterId
const ids = (rid: number) => lg.analysis.teamById[rid].players.filter((id) => lg.data.players[id])

const odds: AsgmCard = {
  kind: 'odds',
  title: 'Playoff odds',
  rows: lg.analysis.teams.map((t, i) => ({ label: t.name, rosterId: t.rosterId, after: 1 - i / 12 })),
  focus: [me],
  cut: 6,
}
const core = (rid: number): AsgmCard => ({ kind: 'players', title: `${lg.analysis.teamById[rid].name} core`, team: rid, rows: ids(rid).slice(0, 6).map((id) => ({ id, value: '10/wk' })) })
const lineup = (rid: number): AsgmCard => ({ kind: 'lineup', title: 'Week 11 lineup', rosterId: rid, week: 11, changes: [{ out: ids(rid)[0], in: ids(rid)[1], slot: 'FLEX', gain: 1 }], total: { before: 100, after: 101 } })
const startSit = (players: string[]): AsgmCard => ({ kind: 'players', title: 'Week 11 start/sit', rows: players.map((id) => ({ id, value: '10 proj' })) })

const pick = (text: string, candidates: CardCandidate[], context?: AsgmContext) => pickCards(lg, text, readQuestion(lg, text, context), context, candidates)
const teamFocus = (rid: number): AsgmContext => ({ view: 'sheet/team', label: lg.analysis.teamById[rid].name, focus: { kind: 'team', rosterId: rid, label: lg.analysis.teamById[rid].name } })

describe('which cards an answer shows', () => {
  it("one team's playoff path: one compact odds card pointed at that team, not its roster", () => {
    const got = pick('Fourth & Long playoff path', [
      { card: odds, tool: 'playoff_odds', from: 'question' },
      { card: core(other), tool: 'team', args: { team: 'Fourth & Long' }, from: 'screen' },
    ], teamFocus(other))
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ kind: 'odds', focus: [other] })
    expect(got[0].full).toBeUndefined()
  })

  it('the team on screen is the subject of a question that names nobody, but never a card by itself', () => {
    expect(pick('playoff path?', [{ card: odds, tool: 'playoff_odds', from: 'question' }], teamFocus(other))[0]).toMatchObject({ focus: [other] })
    // Speaking for yourself beats the screen.
    expect(pick('what are my playoff odds?', [{ card: odds, tool: 'playoff_odds', from: 'question' }], teamFocus(other))[0]).toMatchObject({ focus: [me] })
    // The screen's own pre-run, for a question that asks nothing it answers: no card.
    expect(pick('thoughts?', [{ card: core(other), tool: 'team', from: 'screen' }], teamFocus(other))).toEqual([])
    expect(pick('Who should I start this week?', [{ card: core(other), tool: 'team', from: 'screen' }], teamFocus(other))).toEqual([])
  })

  it("what the model looks up to research an answer is not shown unless it is what was asked", () => {
    const hubbard = ids(me)[0]
    const got = pick(`Should I bench ${lg.data.players[hubbard].name}?`, [
      { card: startSit([hubbard]), tool: 'start_sit', from: 'question' },
      { card: lineup(me), tool: 'lineup', from: 'question' },
      { card: odds, tool: 'playoff_odds', from: 'model' },
      { card: core(me), tool: 'team', from: 'model' },
    ])
    expect(got.map((c) => c.kind)).toEqual(['players'])
    // A model look-up that is the thing asked about can be the card.
    expect(pick('Is Fourth & Long a playoff threat?', [{ card: odds, tool: 'playoff_odds', from: 'model' }]).map((c) => c.kind)).toEqual(['odds'])
  })

  it('one card by default; the whole table, and up to three, when asked for', () => {
    const cands: CardCandidate[] = [
      { card: odds, tool: 'playoff_odds', from: 'question' },
      { card: lineup(me), tool: 'lineup', from: 'question' },
    ]
    expect(pick('my playoff odds and who to start', cands)).toHaveLength(1)
    const full = pick("show me everyone's playoff odds and who to start", cands)
    expect(full.map((c) => c.kind)).toEqual(['odds', 'lineup'])
    expect(full.every((c) => c.full)).toBe(true)
    // Never two of a kind.
    expect(pick('show me the full playoff odds table', [...cands, { card: { ...odds, title: 'Playoff odds, what-if' }, tool: 'playoff_odds', from: 'model' }]).filter((c) => c.kind === 'odds')).toHaveLength(1)
  })

  it("drops a card whose subject isn't the question's", () => {
    // Your start question, another team's lineup: no card.
    expect(pick('Who should I start this week?', [{ card: lineup(other), tool: 'lineup', from: 'model' }])).toEqual([])
    // Their roster asked about from their sheet: their core, not yours.
    const got = pick("what's on their roster?", [
      { card: core(me), tool: 'team', from: 'question' },
      { card: core(other), tool: 'team', from: 'screen' },
    ], teamFocus(other))
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ team: other })
    // A comparison of players the question did not name.
    const [a, b, c] = ids(me)
    expect(pick(`${lg.data.players[a].name} or ${lg.data.players[b].name}?`, [{ card: { kind: 'compare', title: 'x', ids: [c, ids(other)[0]] }, tool: 'compare_players', from: 'model' }])).toEqual([])
  })

  it("an instant lookup's card is the lookup", () => {
    const card: AsgmCard = { kind: 'players', title: 'Owner', rows: [{ id: ids(other)[0] }] }
    expect(pick('who has him', [{ card, tool: 'lookup', from: 'lookup' }])).toEqual([card])
  })

  it('reads a request for the whole table, or for a card at all', () => {
    for (const q of ['show me the full odds table', "everyone's playoff odds", 'all 12 teams', 'the whole standings', 'break it down in detail']) expect(wantsFull(q)).toBe(true)
    for (const q of ['Who should I start this week?', 'Fourth & Long playoff path', 'what are my odds']) expect(wantsFull(q)).toBe(false)
    expect(wantsCard('show me my lineup')).toBe(true)
    expect(wantsCard('should I start Hubbard')).toBe(false)
  })

  it('the subject: teams named, you when you speak for yourself, else the screen, else you', () => {
    const s = (t: string, c?: AsgmContext) => subjectOf(lg, t, readQuestion(lg, t, c), c).teams
    expect(s('Fourth & Long playoff path')).toEqual([other])
    expect(s('can I catch Fourth & Long?')).toEqual([me, other])
    expect(s('playoff path', teamFocus(other))).toEqual([other])
    expect(s('playoff path')).toEqual([me])
  })
})

describe('what is run before the model, for the cards it may give', () => {
  it("reads the race for the team asked about, and marks what only the screen asked for", () => {
    const plan = (q: string, c?: AsgmContext) => planPreRuns(lg, q, c).map((p) => `${p.tool}(${JSON.stringify(p.args)})${p.screen ? ' screen' : ''}`)
    expect(plan('Fourth & Long playoff path')).toEqual(['playoff_odds({"team":"Fourth & Long"})'])
    expect(plan('playoff path?', teamFocus(other))).toEqual(['playoff_odds({"team":"Fourth & Long"})', 'team({"team":"Fourth & Long"}) screen'])
    expect(plan('what are my playoff odds?', teamFocus(other))[0]).toBe('playoff_odds({})')
  })
})

describe('the compact odds table', () => {
  it('the team asked about with its neighbours; an end of the table keeps three rows', () => {
    expect(oddsWindow(12, [6], false)).toEqual([5, 6, 7])
    expect(oddsWindow(12, [0], false)).toEqual([0, 1, 2])
    expect(oddsWindow(12, [11], false)).toEqual([9, 10, 11])
    expect(oddsWindow(12, [1, 9], false)).toEqual([0, 1, 2, 8, 9, 10])
    expect(oddsWindow(12, [], false)).toEqual([0, 1, 2])
    // Small tables, and an open one, show everything.
    expect(oddsWindow(4, [3], false)).toEqual([0, 1, 2, 3])
    expect(oddsWindow(12, [6], true)).toHaveLength(12)
  })
})

describe('wantsFull ignores ordinary words', () => {
  it('needs a table to be asked for', () => {
    for (const q of ['Should I start Hubbard every week?', 'Is he worth it in full PPR?', 'Should I complete this trade?', 'all the way to the title', 'give me a detailed answer about my lineup'])
      expect(wantsFull(q)).toBe(false)
    for (const q of ['show me the full playoff odds table', 'every team', 'all teams odds', 'league-wide odds']) expect(wantsFull(q)).toBe(true)
  })
})
