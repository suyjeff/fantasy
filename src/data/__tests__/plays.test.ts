import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canBe, loadPlays, parseSummary, type GamePlay } from '../plays'
import { clearFantasyCache } from '../sleeper'
import type { StatLine } from '../types'

// Ravens at Panthers, week 11 of 2026, as ESPN has it, cut to the fields read.
type Table = { name: string; athletes: { athlete: { id: string; displayName: string }; stats: string[] }[] }
const GAME = JSON.parse(gunzipSync(readFileSync(join(__dirname, '../../__tests__/fixtures/espn-game.json.gz'))).toString()) as { boxscore: { players: { team: { abbreviation: string }; statistics: Table[] }[] } }

/** One play between the Bills (away) and the Colts, the Bills with the ball unless said. */
const one = (text: string, { snap = 50, score = [0, 0], type = 'Rush', off = 'BUF', toGo = 10 } = {}): GamePlay | undefined =>
  parseSummary({
    header: { competitions: [{ competitors: [{ id: '1', homeAway: 'home', team: { abbreviation: 'IND' } }, { id: '2', homeAway: 'away', team: { abbreviation: 'BUF' } }] }] },
    drives: { previous: [{ plays: [{ id: '9', text, type: { text: type }, awayScore: score[0], homeScore: score[1], period: { number: 2 }, clock: { displayValue: '1:02' }, start: { distance: toGo, yardsToEndzone: snap, team: { id: off === 'BUF' ? '2' : '1' } } }] }] },
  }).plays[0]
const lineOf = (p: GamePlay | undefined, name: string): StatLine | undefined => p?.parts.find((x) => x.name === name)?.line

describe('a real game', () => {
  const { plays, away, home } = parseSummary(GAME)
  it('adds up to its box score', () => {
    const sum: Record<string, StatLine> = {}
    for (const p of plays) for (const x of p.parts) for (const [k, v] of Object.entries(x.line)) (sum[x.espnId ?? x.name] ??= {})[k] = (sum[x.espnId ?? x.name][k] ?? 0) + v
    const COLUMNS: Record<string, [number, string][]> = { passing: [[1, 'pass_yd'], [3, 'pass_td'], [4, 'pass_int']], rushing: [[0, 'rush_att'], [1, 'rush_yd'], [3, 'rush_td']], receiving: [[0, 'rec'], [1, 'rec_yd'], [3, 'rec_td']] }
    const wrong: string[] = []
    let read = 0
    for (const t of GAME.boxscore.players) for (const s of t.statistics) for (const a of s.athletes) for (const [i, k] of COLUMNS[s.name] ?? []) {
      read++
      if (Number(a.stats[i]) !== (sum[a.athlete.id]?.[k] ?? 0)) wrong.push(`${a.athlete.displayName} ${k}: ${a.stats[i]}, not ${sum[a.athlete.id]?.[k] ?? 0}`)
    }
    expect(read).toBeGreaterThan(50)
    expect(wrong).toEqual([])
  })
  it('has its defenses’ scores and takeaways, and who made them', () => {
    const unit = (team: string) => plays.flatMap((p) => p.parts.filter((x) => x.unit && x.team === team).map((x) => x.line))
    const total = (team: string, k: string) => unit(team).reduce((a, l) => a + (l[k] ?? 0), 0)
    expect([away, home].sort()).toEqual(['BAL', 'CAR'])
    expect(['safe', 'def_st_td', 'int', 'fum_rec', 'def_st_fum_rec'].map((k) => [total('BAL', k), total('CAR', k)])).toEqual([[1, 0], [1, 0], [1, 1], [0, 1], [0, 1]])
    expect(plays.find((p) => p.parts.some((x) => x.line.kr_td))).toMatchObject({ off: 'CAR', back: { from: 14, to: 100 }, parts: [{ full: expect.stringContaining('Walker') }, { name: 'BAL', unit: true }] })
  })
})

describe('what a play says', () => {
  it('a pass, by both ends of it', () => {
    const p = one('(Shotgun) J.Allen pass deep right to D.Moore for 43 yards, TOUCHDOWN. T.Bass extra point is GOOD, Center-R.Ferguson, Holder-T.Doman.', { snap: 43, score: [7, 0] })
    expect(p).toMatchObject({ off: 'BUF', snap: 43, lane: 0.8, away: 7, home: 0, period: 2, clock: '1:02', at: null })
    expect(lineOf(p, 'J Allen')).toEqual({ pass_att: 1, pass_cmp: 1, pass_yd: 43, pass_td: 1, pass_td_40p: 1, pass_cmp_40p: 1 })
    expect(lineOf(p, 'D Moore')).toEqual({ rec: 1, rec_tgt: 1, rec_yd: 43, rec_td: 1, rec_td_40p: 1, rec_40p: 1 })
    expect(p!.parts).toHaveLength(2)
  })
  it.each([
    ['J.Cook up the middle to IND 28 for 22 yards (Z.Franklin).', 'J Cook', { rush_att: 1, rush_yd: 22, rush_fd: 1 }],
    ['K.Walker III left end for 5 yards, TOUCHDOWN.', 'K Walker III', { rush_att: 1, rush_yd: 5, rush_td: 1 }],
    ['(Shotgun) Direct snap to P.Freiermuth.  P.Freiermuth up the middle for 1 yard, TOUCHDOWN.', 'P Freiermuth', { rush_att: 1, rush_yd: 1, rush_td: 1 }],
    ['J.Allen kneels to BUF 49 for -1 yards.', 'J Allen', { rush_att: 1, rush_yd: -1 }],
    ['C.Boswell 52 yard field goal is GOOD, Center-C.Kuntz, Holder-C.Johnston.', 'C Boswell', { fga: 1, fgm: 1, fgm_yds: 52, fgm_50_59: 1, fgm_50p: 1, fgm_yds_over_30: 22 }],
    ['J.Goff pass short left to A.St. Brown to IND 25 for 25 yards (N.Cross).', 'A St. Brown', { rec: 1, rec_tgt: 1, rec_yd: 25, rec_fd: 1, rec_20_29: 1 }],
    ['(Shotgun) J.Goff pass short left to Ja.Williams pushed ob at IND 45 for 5 yards.', 'Ja Williams', { rec: 1, rec_tgt: 1, rec_yd: 5, rec_5_9: 1 }],
  ])('%s', (text, name, line) => expect(lineOf(one(text), name)).toEqual(line))

  it('a lateral, with the score for whoever had it last', () => {
    const p = one('(Shotgun) B.Purdy pass short left to M.Evans to BUF 20 for 2 yards. Lateral to D.Samuel for 80 yards, TOUCHDOWN.', { snap: 82 })
    expect(lineOf(p, 'B Purdy')).toMatchObject({ pass_yd: 82, pass_td: 1 })
    expect(lineOf(p, 'M Evans')).toMatchObject({ rec: 1, rec_yd: 2 })
    expect(lineOf(p, 'M Evans')!.rec_td).toBeUndefined()
    expect(lineOf(p, 'D Samuel')).toMatchObject({ rec_yd: 80, rec_td: 1 })
  })
  it('the ruling after a review, not the one before', () => {
    const p = one('T.Pollard up the middle for 24 yards, TOUCHDOWN.The Replay Official reviewed the runner broke the plane ruling, and the play was REVERSED.(Shotgun) T.Pollard up the middle to IND 1 for 23 yards (S.Williams).', { snap: 24 })
    expect(lineOf(p, 'T Pollard')).toEqual({ rush_att: 1, rush_yd: 23, rush_fd: 1 })
    expect(one('J.Allen pass deep left to K.Coleman to IND 10 for 40 yards.Indianapolis challenged the pass completion ruling, and the play was REVERSED.J.Allen pass incomplete deep left to K.Coleman.')!.parts.map((x) => x.line)).toEqual([{ pass_att: 1 }])
  })
  it('nothing on a play that didn’t count, and no more than the foul left', () => {
    expect(one('(Shotgun) M.Willis pass short right to M.Washington for 14 yards, TOUCHDOWN NULLIFIED by Penalty.PENALTY on BUF, Illegal Shift, 5 yards, enforced at IND 14 - No Play.', { snap: 14 })).toBeUndefined()
    expect(lineOf(one('J.Taylor right tackle pushed ob at IND 6 for 44 yards (M.Edwards).PENALTY on BUF-L.Treadwell, Offensive Holding, 10 yards, enforced at IND 39.'), 'J Taylor')).toMatchObject({ rush_yd: 11 })
    expect(one('Z.Gonzalez 34 yard field goal is GOOD, NULLIFIED by Penalty, Center-T.Addington.PENALTY on IND, Defensive Holding, 5 yards, enforced at IND 16 - No Play.')).toBeUndefined()
  })
  it('a touchdown whose try had a flag on it', () => {
    const p = one('J.Cook left end for 5 yards, TOUCHDOWN. TWO-POINT CONVERSION ATTEMPT. J.Allen pass to D.Kincaid is complete. ATTEMPT SUCCEEDS.', { snap: 5 })
    expect([lineOf(p, 'J Cook')!.rush_td, lineOf(p, 'J Allen'), lineOf(p, 'D Kincaid')]).toEqual([1, { pass_2pt: 1 }, { rec_2pt: 1 }])
    const flagged = one('J.Cook left end for 5 yards, TOUCHDOWN. TWO-POINT CONVERSION ATTEMPT. J.Allen pass to D.Kincaid is complete. ATTEMPT SUCCEEDS. PENALTY on BUF, Illegal Shift, 5 yards, enforced at IND 2 - No Play.', { snap: 5 })
    expect(flagged!.parts.map((x) => x.line)).toEqual([{ rush_att: 1, rush_yd: 5, rush_td: 1 }])
  })
  it('a defense’s: an interception run back, a strip, a safety, a blocked punt', () => {
    const picked = one('(Shotgun) J.Allen pass short left intended for K.Shakir INTERCEPTED by R.Lane [R.Orhorhoro] at IND 8. R.Lane for 92 yards, TOUCHDOWN. S.Shrader extra point is GOOD.', { snap: 17, score: [0, 7] })
    expect(picked).toMatchObject({ off: 'BUF', back: { from: 8, to: 100 } })
    expect(lineOf(picked, 'IND')).toEqual({ int: 1, int_ret_yd: 92, def_td: 1 })
    expect(lineOf(picked, 'J Allen')).toEqual({ pass_att: 1, pass_int: 1 })
    const strip = one('(Shotgun) J.Allen sacked at BUF 45 for -5 yards (K.Paye). FUMBLES (K.Paye) [K.Paye], touched at BUF 44, RECOVERED by IND-Z.Franklin at BUF 40. Z.Franklin to BUF 30 for 10 yards.')
    expect(strip).toMatchObject({ back: { from: 60, to: 70 } })
    expect(lineOf(strip, 'IND')).toEqual({ sack: 1, ff: 1, fum_rec: 1, fum_ret_yd: 10 })
    expect(lineOf(strip, 'J Allen')).toEqual({ pass_sack: 1, fum: 1, fum_lost: 1 })
    expect(lineOf(one('(Shotgun) J.Allen sacked in End Zone for -7 yards, SAFETY (M.Sweat).', { snap: 93 }), 'IND')).toEqual({ sack: 1, safe: 1 })
    expect(lineOf(one('B.Anger punt is BLOCKED by T.Robinson, Center-T.Sieg, RECOVERED by IND-K.Moore at BUF 3. K.Moore for 3 yards, TOUCHDOWN.', { type: 'Blocked Punt Touchdown' }), 'IND')).toEqual({ blk_kick: 1, def_st_td: 1 })
  })
  it('a ball its own side fell on is nobody’s takeaway', () => {
    const p = one('J.Allen pass short left to J.Cook to IND 26 for 24 yards (N.Cross). FUMBLES (N.Cross), recovered by BUF-K.Shakir at IND 28.')
    expect(lineOf(p, 'IND')).toEqual({ ff: 1 })
    expect(lineOf(p, 'J Cook')).toMatchObject({ rec_yd: 22, fum: 1 })
    expect(lineOf(p, 'J Cook')!.fum_lost).toBeUndefined()
  })
  it('ESPN’s own words for a score until the league’s are in', () => {
    const p = one('Kevin Coleman Jr. 3 Yd pass from Malik Willis (Malik Willis Pass to Greg Dulcich for Two-Point Conversion)', { snap: 3, score: [8, 0], type: 'Passing Touchdown' })
    expect(lineOf(p, 'Kevin Coleman Jr.')).toMatchObject({ rec: 1, rec_yd: 3, rec_td: 1 })
    expect(lineOf(p, 'Malik Willis')).toMatchObject({ pass_yd: 3, pass_td: 1 })
    expect(lineOf(one('Josh Allen 1 Yd Run (Tyler Bass Kick)', { snap: 1, score: [7, 0] }), 'Josh Allen')).toEqual({ rush_att: 1, rush_yd: 1, rush_td: 1 })
    expect(lineOf(one('Jaden Dugger 35 Yd Interception Return (Eddy Pineiro Kick)', { score: [0, 7] }), 'IND')).toEqual({ int: 1, int_ret_yd: 35, def_td: 1 })
    expect(lineOf(one('Team Safety', { score: [0, 2] }), 'IND')).toEqual({ safe: 1 })
    expect(lineOf(one('Kirk Cousins Pass Complete for 25 Yds to Michael Mayer'), 'Michael Mayer')).toMatchObject({ rec: 1, rec_yd: 25 })
  })
  it('and nothing on one that says nothing we know', () => {
    for (const text of ['Timeout #2 by PHI at 02:32.', 'END QUARTER 1', 'Official Timeout at 13:53.', 'J.Allen, ignore this.', '']) expect(one(text)).toBeUndefined()
    expect(parseSummary(null)).toEqual({ away: '', home: '', plays: [] })
  })
})

it('names a man as two sources would', () => {
  expect(['Jameson Williams', 'Jamaal Williams', 'Jonah Williams'].map((n) => canBe('Ja Williams', n))).toEqual([true, true, false])
  expect(canBe('A St. Brown', 'Amon-Ra St. Brown')).toBe(true)
  expect(canBe('A Brown', 'Amon-Ra St. Brown')).toBe(false)
  expect(canBe('M Harrison', 'Marvin Harrison Jr.')).toBe(true)
  expect(canBe('T Hockenson', 'T.J. Hockenson')).toBe(true)
  expect(canBe('J Smith-Njigba', 'Jaxon Smith-Njigba')).toBe(true)
})

describe('loadPlays', () => {
  const asked: string[] = []
  let most = 0
  let out = 0
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.parse('2026-12-06T20:00:00Z'))
    clearFantasyCache()
    asked.length = most = out = 0
    vi.stubGlobal('fetch', async (url: string) => {
      const id = new URL(url).searchParams.get('event')!
      asked.push(id)
      most = Math.max(most, ++out)
      await new Promise((r) => setTimeout(r, 5))
      out--
      return id === 'gone' ? { ok: false, status: 500, json: async () => null } : { ok: true, status: 200, json: async () => GAME }
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  const game = (event: string, over = false) => ({ key: `k${event}`, event, over })

  it('reads three at once, and leaves out one that fails', async () => {
    const got = await loadPlays(['1', '2', 'gone', '3', '4'].map((e) => game(e)))
    expect(Object.keys(got)).toEqual(['k1', 'k2', 'k3', 'k4'])
    expect(most).toBe(3)
    // What is kept is small: the plays worth showing.
    expect(JSON.stringify(got.k1).length).toBeLessThan(15_000)
    expect(got.k1.plays.every((p) => p.parts.length)).toBe(true)
  })
  it('reads one under way again within a minute, and one that is over never', async () => {
    const both = [game('1'), game('2', true)]
    await loadPlays(both)
    vi.setSystemTime(Date.now() + 30_000)
    await loadPlays(both)
    expect(asked).toEqual(['1', '2'])
    vi.setSystemTime(Date.now() + 30_000)
    await loadPlays(both)
    expect(asked).toEqual(['1', '2', '1'])
    vi.setSystemTime(Date.now() + 5 * 24 * 3600_000)
    await loadPlays([both[1]])
    expect(asked).toHaveLength(3)
    // Its last reading under way is not its last word.
    await loadPlays([game('1', true)])
    expect(asked).toHaveLength(4)
  })
})
