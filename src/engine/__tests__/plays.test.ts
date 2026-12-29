import { describe, expect, it } from 'vitest'
import type { GamePlay, GamePlays, PlayPart } from '@/data/plays'
import type { PlayerMap, StatLine } from '@/data/types'
import { begunGames, starterPlays } from '../plays'
import type { Slate } from '../slate'

const P = (id: string, name: string, pos: string, team: string, espnId?: string) => ({ id, name, pos, fpos: [pos], team, status: null, injury: null, age: null, exp: null, espnId })
const players = Object.fromEntries(
  [
    P('allen', 'Josh Allen', 'QB', 'BUF', '1'),
    P('cook', 'James Cook III', 'RB', 'BUF'),
    P('kincaid', 'Dalton Kincaid', 'TE', 'BUF', '3'),
    P('bass', 'Tyler Bass', 'K', 'BUF', '4'),
    P('BUF', 'Buffalo Bills', 'DEF', 'BUF'),
    P('taylor', 'Jonathan Taylor', 'RB', 'IND', '5'),
    P('IND', 'Indianapolis Colts', 'DEF', 'IND'),
    P('bijan', 'Bijan Robinson', 'RB', 'ATL'),
    P('brian', 'Brian Robinson Jr.', 'RB', 'ATL'),
  ].map((p) => [p.id, p]),
) as unknown as PlayerMap
const scoring = { pass_yd: 0.04, pass_td: 4, rush_yd: 0.1, rush_td: 6, rec: 0.5, rec_yd: 0.1, rec_td: 6, bonus_rec_te: 0.5, fgm_yds: 0.1, int: 2, def_td: 6, def_st_td: 6, sack: 1, safe: 2, def_kr_yd: 0 }

const part = (name: string, line: StatLine, over: Partial<PlayPart> = {}): PlayPart => ({ espnId: null, name, full: null, team: 'BUF', unit: false, line, ...over })
const unit = (team: string, line: StatLine) => part(team, line, { team, unit: true })
const play = (parts: PlayPart[], over: Partial<GamePlay> = {}): GamePlay => ({ id: '9', period: 2, clock: '1:02', at: 1000, away: 7, home: 3, off: 'BUF', snap: 40, lane: 0.8, back: null, parts, ...over })
const asked = (plays: GamePlay[], mine: string[], theirs: string[] = [], more: { scoring?: Record<string, number>; teams?: Pick<GamePlays, 'away' | 'home'> } = {}) =>
  starterPlays({ games: { g: { away: 'BUF', home: 'IND', ...more.teams, plays } }, sides: { mine, theirs }, players, scoring: more.scoring ?? scoring })

const toKincaid = play([part('J Allen', { pass_yd: 40, pass_td: 1 }, { espnId: '1' }), part('D Kincaid', { rec: 1, rec_yd: 40, rec_td: 1 }, { espnId: '3' })])

describe('starterPlays', () => {
  it('is one play for a passer and his receiver on the same side, by what each got', () => {
    const [p, ...more] = asked([toKincaid], ['allen', 'kincaid'])
    expect(more).toEqual([])
    expect(p).toMatchObject({ key: '9', side: 'mine', kind: 'td', what: '40-yd TD pass', points: 16.6, team: 'BUF', score: [7, 3], who: [{ id: 'kincaid', points: 11 }, { id: 'allen', points: 5.6 }] })
    expect(asked([toKincaid], ['kincaid'])[0]).toMatchObject({ what: '40-yd TD catch', points: 11 })
  })
  it('is one for each side where they are on both, with keys of their own', () => {
    expect(asked([toKincaid], ['allen'], ['kincaid']).map((p) => [p.key, p.side, p.points])).toEqual([['9', 'mine', 5.6], ['9:2', 'theirs', 11]])
  })
  it('scores by the league', () => {
    expect(asked([toKincaid], ['allen', 'kincaid'], [], { scoring: { pass_td: 6, rec_td: 6 } })[0].points).toBe(12)
    const run = play([part('J Allen', { rush_yd: 3, rush_td: 1, rush_fd: 1 }, { espnId: '1' })])
    expect(asked([run], ['allen'], [], { scoring: { rush_td: 6, bonus_rush_td_qb: 1, bonus_fd_qb: 0.5 } })[0].points).toBe(7.5)
  })
  it('knows a man by name only where he is the only one', () => {
    expect(asked([play([part('J Cook', { rush_yd: 22 })])], ['cook'])).toHaveLength(1)
    const at = { teams: { away: 'ATL', home: 'IND' } }
    const run = (full: string | null) => play([part('B Robinson', { rush_yd: 30 }, { team: 'ATL', full })], { off: 'ATL' })
    expect(asked([run(null)], ['bijan', 'brian'], [], at)).toEqual([])
    expect(asked([run('Brian Robinson')], ['bijan', 'brian'], [], at)[0].who).toEqual([{ id: 'brian', points: 3 }])
    // His id says otherwise.
    expect(asked([play([part('J Allen', { rush_yd: 30 }, { espnId: '77' })])], ['allen'])).toEqual([])
  })
  it('puts it on the field as the scoring team sees it', () => {
    const td = asked([toKincaid], ['kincaid'])[0]
    expect(td.from.x).toBe(60)
    expect(td.to.x).toBeGreaterThan(101)
    expect(td.to.x).toBeLessThan(109)
    expect(Math.abs(td.to.y - 0.8)).toBeLessThan(0.07)
    expect(asked([toKincaid], ['kincaid'])[0]).toEqual(td)
    const big = asked([play([part('J Cook', { rush_yd: 25 })])], ['cook'])[0]
    expect([big.kind, big.what, big.from.x, big.to.x]).toEqual(['big', '25-yd run', 60, 85])
    const kick = asked([play([part('T Bass', { fgm: 1, fgm_yds: 58 }, { espnId: '4' })])], ['bass'])[0]
    expect([kick.kind, kick.what, kick.points, kick.from.x, kick.to.x]).toEqual(['fg', '58-yd field goal', 5.8, 53, 110])
  })
  it('turns the field round for a defense', () => {
    const six = asked([play([unit('IND', { int: 1, int_ret_yd: 92, def_td: 1 })], { snap: 17, back: { from: 8, to: 100 }, away: 0, home: 7 })], [], ['IND'])[0]
    expect(six).toMatchObject({ side: 'theirs', kind: 'td', what: '92-yd interception TD', points: 8, team: 'IND', score: [7, 0] })
    expect(six.from.x).toBe(17)
    expect(six.to.x).toBeGreaterThan(101)
    expect(Math.abs(six.to.y - 0.2)).toBeLessThan(0.07)
    const pick = asked([play([unit('IND', { int: 1, int_ret_yd: 6 })], { snap: 30, back: { from: 20, to: 26 } })], ['IND'])[0]
    expect([pick.kind, pick.what, pick.from.x, pick.to.x]).toEqual(['takeaway', 'Interception', 30, 26])
    const safety = asked([play([unit('IND', { sack: 1, safe: 1 })], { snap: 93 })], ['IND'])[0]
    expect([safety.kind, safety.what, safety.points, safety.from.x]).toEqual(['safety', 'Safety', 3, 93])
    const back = asked([play([unit('BUF', { def_st_td: 1, def_kr_yd: 86 })], { back: { from: 14, to: 100 } })], ['BUF'])[0]
    expect(back.what).toBe('86-yd kick return TD')
  })
  it('leaves out the rest of what they did, and puts the newest first', () => {
    const plays = [
      play([part('J Cook', { rush_yd: 21 })], { id: '1', at: 1 }),
      play([part('J Cook', { rush_yd: 12 })], { id: '2', at: 2 }),
      play([part('J Cook', { rush_yd: 4, rush_td: 1 })], { id: '3', at: null }),
      play([unit('BUF', { sack: 1 }), part('J Taylor', { rush_yd: 9 }, { team: 'IND', espnId: '5' })], { id: '4', off: 'IND' }),
      play([part('J Taylor', { rush_yd: 44 }, { team: 'IND', espnId: '5' })], { id: '5', off: 'IND', at: 5 }),
    ]
    expect(asked(plays, ['cook', 'BUF'], ['taylor']).map((p) => p.key)).toEqual(['5', '3', '1'])
  })
})

it('asks after the games under way or over that a starter is in', () => {
  const g = (away: string, home: string, state: object) => ({ key: `${away}@${home}`, away, home, final: false, live: false, ...state })
  const slate = { games: [g('BUF', 'IND', { live: true }), g('ATL', 'NO', {}), g('NYJ', 'NE', { final: true })] } as unknown as Slate
  expect(begunGames(slate, players, ['allen', 'taylor', 'bijan']).map((x) => x.key)).toEqual(['BUF@IND'])
})
