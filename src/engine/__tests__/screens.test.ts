import { describe, expect, it } from 'vitest'
import { fixtureLeague, fixtureNow } from '@/__tests__/assistantFixture'
import { availabilityReader } from '../availability'
import { findItems, findPlayers, finderPool, matchScore, norm, pageItems, readsAsQuestion, type Findable } from '../finder'
import { newMemo, takeReplies, weekFrom } from '../liveSlate'
import { checkLineup, lineupRowsOf, slotStrengths } from '../myTeam'
import { freeAgents, playerIds, startableAt, valueToYou } from '../playerList'
import { standingsOrder } from '../powerTable'
import { revealAsked } from '../reveal'
import { nextGameOf, playerCall, playerWeeks } from '../sheets'
import { bidNote, streamBoard, streamPicks, streamPositions, streamWeeks, weekSpan } from '../waiverRead'

// Each screen's own read, on the fixture league, with no page.

const lg = fixtureLeague()
const { data, analysis, models } = lg
const now = fixtureNow()
const status = availabilityReader(data, analysis, now)

describe('finder', () => {
  it('ranks a whole match over a start, a word, a part, and letters in order', () => {
    expect(['waivers', 'waivers left', 'my waivers', 'xwaivers', 'w a i v e r s'].map((t) => matchScore('waivers', t))).toEqual([100, 80, 60, 40, 10])
    expect(matchScore('waivers', 'trades')).toBe(0)
  })

  it('finds a player by surname, accents aside', () => {
    const pool = finderPool(data.players, analysis)
    const p = [...pool].sort((a, b) => b.weight - a.weight)[0].p
    expect(findPlayers(norm(p.name), pool)[0].p.id).toBe(p.id)
    expect(findPlayers('a', pool).length).toBeLessThanOrEqual(8)
  })

  it('groups what it finds, eight a group, a keyword under a label', () => {
    const items: Findable[] = [...Array.from({ length: 10 }, (_, i) => ({ group: 'Teams' as const, label: `odds ${i}` })), { group: 'Go to', label: 'Race', keywords: 'odds' }, { group: 'Go to', label: 'Odds' }]
    const found = findItems('odds', items, [])
    expect(found.slice(0, 2).map((x) => x.label)).toEqual(['Odds', 'Race'])
    expect(found.filter((x) => x.group === 'Teams')).toHaveLength(8)
  })

  it('drops the race once the bracket is set, and knows a question', () => {
    const tabs = (set: boolean) => pageItems(set).map((x) => x.page).filter((x) => x.startsWith('playoffs/'))
    expect(tabs(true)).toEqual(['playoffs/bracket', 'playoffs/history'])
    expect(tabs(false)).toContain('playoffs/race')
    expect([readsAsQuestion('who wins'), readsAsQuestion('trades'), readsAsQuestion('trade?')]).toEqual([true, false, true])
  })
})

describe('waivers', () => {
  it('lines up streamers for each position worth streaming', () => {
    const weeks = streamWeeks(data, null)
    for (const pos of streamPositions(analysis.slots)) {
      const { stream } = streamBoard({ data, analysis, pos, week: weeks[0], weeks, lines: null })
      const picks = streamPicks(stream.rows)
      if (picks) expect(picks.upside.boom).toBe(Math.max(...stream.rows.map((r) => r.boom)))
      expect(stream.rows.every((r) => analysis.rosteredBy[r.id] == null)).toBe(true)
    }
    expect(streamWeeks(data, [weeks[1]])).toEqual([weeks[1]])
  })

  it('says a bid and a span shortly', () => {
    expect([weekSpan([17]), weekSpan([15, 16, 17])]).toEqual(['wk 17', 'wks 15–17'])
    const bid = (low: number, high: number) => ({ bid: low, low, high, tier: 'depth' as const, reasons: [] })
    expect(bidNote(bid(1, 1), 1, 0)).toBe('the league minimum')
    expect(bidNote(bid(68, 106), 1, 12)).toBe('Players like him go for $68–106 here')
    // No bids on record: no price to quote.
    expect(bidNote(bid(68, 106), 1, 0)).toBe('')
  })
})

describe('your team, the lists and the sheets', () => {
  it('gives every slot a row, and a change count that matches them', () => {
    const check = checkLineup(data, analysis)!
    const rows = lineupRowsOf(analysis, check, slotStrengths(data, analysis, 'ahead'))
    expect(rows).toHaveLength(analysis.slots.length)
    expect(rows.filter((r) => r.swap || r.shift)).toHaveLength(check.changes)
    expect(rows.every((r) => r.strength.rank >= 1 && r.strength.rank <= analysis.teams.length)).toBe(true)
  })

  it('lists players best first, and what each adds only for those not yours', () => {
    const ids = playerIds(data, analysis, { basis: 'ahead', pos: 'ALL', own: 'all', query: '', trending: {}, status })
    const values = ids.map((id) => analysis.market[id] ?? -99)
    expect(values).toEqual([...values].sort((a, b) => b - a))
    const toYou = valueToYou(data, analysis)
    expect(toYou(analysis.teamById[analysis.myRosterId!].players[0])).toBeUndefined()
    const free = freeAgents(data.players, startableAt(analysis.slots).positions, status)
    expect(free.some((id) => analysis.rosteredBy[id] != null)).toBe(false)
    expect(toYou(free[0])).toBeTypeOf('number')
  })

  it('fills this week in once his game is final', () => {
    const id = analysis.teamById[analysis.myRosterId!].players[0]
    const week = data.horizon[0].week
    const { weeks, actual } = playerWeeks(data, id, { week, final: 12.3 })
    expect(actual[weeks.indexOf(week)]).toBe(12.3)
    expect(playerWeeks(data, id, { week, final: null }).actual[weeks.indexOf(week)]).toBeNull()
  })

  it('asks about a fringe player of yours or a free agent worth a claim', () => {
    const mine = { kind: 'mine', rosterId: 1 } as const
    expect([playerCall(mine, 1, false), playerCall(mine, 4, true), playerCall(mine, 4, false), playerCall({ kind: 'fa' }, 1, false), playerCall({ kind: 'team', rosterId: 2 }, 1, false)]).toEqual(['keep', 'keep', null, 'claim', null])
  })

  it('reads a game from either side', () => {
    const g = models.forecast?.nextWeek[0]
    if (!g) return
    expect(nextGameOf(models, g.a)!.p + nextGameOf(models, g.b)!.p).toBeCloseTo(1)
    expect(nextGameOf(models, g.b)!.opp).toBe(g.a)
  })

  it('stands every team once', () => {
    expect(new Set(standingsOrder(analysis, models).map((t) => t.rosterId)).size).toBe(analysis.teams.length)
  })
})

describe('live week', () => {
  it('reads a week with no replies as it was loaded, and keeps the last good reply when one fails', () => {
    const memo = newMemo()
    const none = takeReplies(data, memo, { board: null, schedule: null, stats: null }, now)
    const read = weekFrom(data, analysis, models, none, { now })
    expect(read.slate.week).toBe(weekFrom(data, analysis, models, memo, { now }).slate.week)
    const id = analysis.teamById[analysis.myRosterId!].players[0]
    const got = takeReplies(data, memo, { board: null, schedule: null, stats: { [id]: { gp: 1, rec_yd: 50 } } }, now)
    // A score the commissioner set is the score, live as well.
    const ruled = takeReplies(data, memo, { board: null, schedule: null, stats: null, matchups: [{ roster_id: 1, matchup_id: 1, points: 100, custom_points: 90.00000274, players: [], starters: [] }] }, now)
    expect(ruled.live.matchups?.matchups[0].points).toBe(90)
    const after = takeReplies(data, got, { board: null, schedule: null, stats: null }, now + 60_000)
    expect(after.live).toEqual(got.live)
  })
})

describe('reveal', () => {
  it('says why a week asked for can not be shown', () => {
    expect(revealAsked(data, { revealed: null, pending: null }, 'latest').note).toMatch(/No Power Rank/)
  })
})
