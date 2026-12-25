// @vitest-environment jsdom
// The trade read's calibration: what its words mean on the offers the app actually makes, and the shape of each term.
// The fixture league (assistantFixture) is a real 10-team league; its suggestions and "Trade for him" packages are the
// deals people see, so the bands are checked there, tier by tier, alongside small synthetic reads for each term.
import { describe, expect, it } from 'vitest'
import { ACCEPT, acceptRead, bandOf, leagueBehavior, oddsCaveat, ODDS_MIN, ODDS_SCALE, oddsLabel, oddsPhrase, TIER_CAP, type AcceptRead, type Band, type LeagueBehavior, type TeamBehavior } from '../behavior'
import { applyLessons, learn } from '../grades'
import { tradeBase } from '../search'
import { targetPackages } from '../tradeFor'
import { DEFAULT_TRADE_CONFIG, findTrades, SUGGESTED_TRADE_CONFIG, type TradeIdea } from '../trades'
import { THEMES, contrast, midInk, midProblems, mix, oddsSurfaces, themeById, themeVars, type Tokens } from '@/shared/lib/themes'
import { fixtureLeague } from '@/__tests__/assistantFixture'

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

// ---- Synthetic reads: one partner (1), you (2), a player each way priced by `perceived` ----

const idea = (o: Partial<TradeIdea> = {}): TradeIdea => ({ partnerId: 1, give: ['g'], get: ['t'], theirGain: 0, valueAsk: 0, perWeek: [], ...o }) as unknown as TradeIdea
const team = (o: Partial<TeamBehavior> = {}): TeamBehavior => ({
  rosterId: 1,
  moves: 12,
  trades: 1,
  tradesLast: 0,
  partners: {},
  bought: {},
  sold: {},
  engagement: 0.5,
  lastWeek: 10,
  dormant: false,
  ...o,
})
const league = (t: Partial<TeamBehavior> = {}): LeagueBehavior => ({ teams: { 1: team(t) }, trades: [], shapes: {}, medianGap: null, movesTotal: 0 })
/** A read where they give a player worth `t` and get one worth `g` (pts/wk), at even standing. */
const at = (t: number, g: number, o: Partial<TradeIdea> = {}, b: LeagueBehavior | null = league()) => acceptRead(idea(o), 2, b, { t, g }, undefined, null, null)

describe('the scale the read is said in', () => {
  it('spans 0 to 100 with one word per index, lowest first, and keeps the anchors: 4 is unrealistic, 10 a long shot', () => {
    expect(ODDS_SCALE[0].min).toBe(0)
    for (let i = 1; i < ODDS_SCALE.length; i++) expect(ODDS_SCALE[i].min).toBeGreaterThan(ODDS_SCALE[i - 1].min)
    expect(oddsLabel(4).label).toBe('Unrealistic')
    expect(oddsLabel(10).label).toBe('Long shot')
    expect(oddsLabel(2).label).toBe('No chance')
    expect(oddsLabel(70).label).toBe('Very likely')
    for (let i = 0; i <= 100; i++) expect(oddsLabel(i).band).toBe(bandOf(i))
  })

  it('colours every band, the middle between amber and green, so the word carries it and the colour agrees', () => {
    const tones = Object.fromEntries(ODDS_SCALE.map((b) => [b.band, b.tone])) as Record<Band, string>
    expect(tones).toEqual({ 'no chance': 'neg', unrealistic: 'neg', 'long shot': 'warn', possible: 'mid', likely: 'pos', 'very likely': 'pos' })
    // Two bands share a colour only where the word differs in strength too.
    expect(oddsLabel(1).strong).toBe(true)
    expect(oddsLabel(5).strong).toBe(false)
    expect(oddsLabel(90).strong).toBe(true)
    expect(oddsLabel(60).strong).toBe(false)
    expect([1, 5, 15, 40, 60, 80].map(oddsPhrase)).toEqual([
      'no chance they accept',
      'unrealistic to expect a yes',
      'a long shot they accept',
      'possible they accept',
      'likely they accept',
      'very likely they accept',
    ])
  })

  it('reads every word, and its meter, at body-text contrast in every theme, on the panel, the page and its own wash', () => {
    const inkOf = (t: Tokens, tone: string) => (tone === 'mid' ? midInk(t) : tone === 'pos' ? t.pos : tone === 'warn' ? t.warn : t.neg)
    for (const theme of THEMES)
      for (const t of [theme.light, theme.dark].filter((x): x is Tokens => !!x))
        for (const b of ODDS_SCALE) {
          const ink = inkOf(t, b.tone)
          for (const surface of [...oddsSurfaces(t, ink), mix(t.sunken, ink, 0.08)]) expect(contrast(ink, surface), `${theme.id} ${b.band}`).toBeGreaterThanOrEqual(4.5)
        }
  })

  it('second-guesses only a coin flip or a "likely", in the band\'s own word, never a "very likely"', () => {
    expect([24, 25, 49, 50, 69, 70, 95].map((i) => oddsCaveat(i))).toEqual([
      null,
      'Possible they accept, but it could go either way.',
      'Possible they accept, but it could go either way.',
      'Likely they accept, but it is not a sure thing.',
      'Likely they accept, but it is not a sure thing.',
      null,
      null,
    ])
    for (let i = 0; i <= 100; i++) {
      const c = oddsCaveat(i, true)
      if (c) expect(c.startsWith(oddsLabel(i).label)).toBe(true)
    }
  })

  it("gives \"Possible\" a colour of its own between amber and green wherever one fits, and body text where none does", () => {
    const fallback: string[] = []
    for (const theme of THEMES)
      for (const [mode, t] of [['light', theme.light], ['dark', theme.dark]] as const) {
        if (!t) continue
        const mid = midInk(t)
        if (mid === t.text) fallback.push(`${theme.id}/${mode}`)
        else expect(midProblems(t, mid), `${theme.id}/${mode} ${mid}`).toEqual([])
        expect(themeVars(theme, mode)['--ff-mid']).toMatch(/^\d+ \d+ \d+$/)
      }
    // The default themes always get one; the editor themes whose amber and green leave no room between them (or
    // whose green is already olive) fall back, and the list only changes on purpose.
    expect(fallback).toEqual(['catppuccin/light', 'gruvbox/light', 'solarized-light/light'])
    expect(midInk(themeById('zinc').light!)).toBe('#4d5000')
    expect(midInk(themeById('zinc').dark!)).toBe('#aaba2f')
    // The checks catch what they are for: body text, the amber itself, a grey and a blue are all refused.
    const z = themeById('zinc').light!
    expect(midProblems(z, z.text)).toContain('too grey')
    expect(midProblems(z, z.warn)).toContain('too close to warn')
    expect(midProblems(z, '#6b6b6b')).toContain('too grey')
    expect(midProblems(z, z.accent)).toContain('hue not between warn and pos')
  })
})

describe('the read, term by term', () => {
  it('reads a neutral fair deal about a coin flip, and one that fills their need for an active manager likely', () => {
    const neutral = at(6, 6)
    expect(neutral.tier).toBe('fair')
    expect(neutral.index).toBeGreaterThanOrEqual(40)
    expect(neutral.index).toBeLessThanOrEqual(55)
    const need = at(6, 6, { theirGain: 1.5 }, league({ engagement: 0.8, trades: 2 }))
    expect(need.index).toBeGreaterThanOrEqual(55)
    expect(need.index).toBeLessThanOrEqual(75)
    expect(['likely', 'very likely']).toContain(need.band)
  })

  it('never reads a bigger ask likelier: down through fair, a clear overpay and its cap, and up as they win more', () => {
    let last = Infinity
    const seen = new Set<string>()
    // They give `t` for a player worth 6: from winning by 5 to giving away 14.
    for (let t = 1; t <= 20; t += 0.25) {
      const r = at(t, 6)
      expect(r.index, `t=${t}`).toBeLessThanOrEqual(last)
      last = r.index
      seen.add(r.tier)
    }
    expect([...seen]).toEqual(['fair', 'overpay'])
    // A small overpay to them reads better than an even deal; a clear one from them is a long shot at best.
    expect(at(4.5, 6).index).toBeGreaterThan(at(6, 6).index)
    expect(at(14, 6).tier).toBe('overpay')
    expect(at(14, 6).index).toBeLessThanOrEqual(TIER_CAP.overpay * 100)
    expect(at(30, 6).index).toBeLessThan(ODDS_MIN['long shot'])
  })

  it('never reads a bigger gain for them less likely, and caps what their lineup adds or takes away', () => {
    let last = -Infinity
    for (let g = -8; g <= 6; g += 0.25) {
      const r = at(6, 6, { theirGain: g })
      expect(r.index, `gain ${g}`).toBeGreaterThanOrEqual(last)
      last = r.index
    }
    const x = (g: number) => at(6, 6, { theirGain: g }).logit
    expect(x(6) - x(0)).toBeCloseTo(ACCEPT.gain.per * ACCEPT.gain.max, 9)
    expect(x(0) - x(-8)).toBeCloseTo(ACCEPT.loss.per * ACCEPT.loss.max, 9)
    // A loss weighs less than a gain, point for point: the value term already prices most of what they give up.
    expect(x(1) - x(0)).toBeGreaterThan(x(0) - x(-1))
  })

  it('reads a checked-out manager low, says so, and counts your own "checked out" only once on top', () => {
    const active = at(6, 6, { theirGain: 1 })
    const dormant = at(6, 6, { theirGain: 1 }, league({ dormant: true, moves: 1, engagement: 0 }))
    expect(dormant.dormant).toBe(true)
    expect(dormant.index).toBeLessThan(ODDS_MIN.possible)
    expect(active.logit - dormant.logit).toBeCloseTo(ACCEPT.dormant + ACCEPT.engagement * 0.5, 9)
    expect(dormant.signals.map((s) => s.text)).toContain('checked out: 1 roster move all season')
    // Your own mark says the same thing: it is shown, but the odds already count it.
    const grades = { k: { partnerId: 1, give: ['x'], get: ['y'], grade: 'no' as const, why: 'dormant' as const, x: 0, capped: true, ask: null, at: 1 } }
    const L = learn(grades, () => undefined)
    const name = (id: string) => id
    expect(applyLessons(dormant, idea(), L, name, () => undefined).logit).toBeCloseTo(dormant.logit, 9)
    expect(applyLessons(active, idea(), L, name, () => undefined).logit).toBeCloseTo(active.logit - 1.5, 9)
    expect(applyLessons(dormant, idea(), L, name, () => undefined).signals[0].text).toBe('you marked this manager as checked out')
  })

  it('marks a manager checked out from the log: next to no moves all season, or a quiet season gone still', () => {
    let n = 0
    const tx = (rid: number, leg: number, o: { drop?: boolean } = {}) =>
      ({ type: 'free_agent', status: 'complete', leg, roster_ids: [rid], adds: o.drop ? null : { [`p${n++}`]: rid }, drops: o.drop ? { [`d${n++}`]: rid } : null, picks: 0 }) as never
    const every = (rid: number) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => tx(rid, w))
    const lineup = (rid: number, w: number, set: string[]) => ({ roster_id: rid, starters: set })
    const transactions = [
      ...every(1),
      ...every(2),
      ...every(3),
      // 4: one add all season.
      tx(4, 3),
      // 5: the settled contender: a busy start (twelve adds), nothing since week 3, the same lineup every week.
      ...[1, 2, 3].flatMap((w) => [tx(5, w), tx(5, w), tx(5, w), tx(5, w)]),
      // 6: a quiet season gone still: three adds by week 2, nothing since.
      ...[1, 1, 2].map((w) => tx(6, w)),
      // 7: as quiet, but still setting a lineup every week.
      ...[1, 1, 2].map((w) => tx(7, w)),
      // 8: as quiet, but cut a player in week 9.
      ...[1, 1, 2].map((w) => tx(8, w)),
      tx(8, 9, { drop: true }),
    ]
    const matchupsByWeek = Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => [w, [lineup(5, w, ['a', 'b']), lineup(6, w, ['c', 'd']), lineup(7, w, [w % 2 ? 'e' : 'f', 'g'])]]),
    )
    const ids = [1, 2, 3, 4, 5, 6, 7, 8]
    const b = leagueBehavior({ rosterIds: ids, season: '2026', transactions, history: null, players: {}, market: {}, matchupsByWeek })
    expect(ids.map((r) => b.teams[r].dormant)).toEqual([false, false, false, true, false, true, false, false])
    expect(b.teams[5].lastWeek).toBe(3)
    expect(b.teams[7].lastWeek).toBe(10)
    expect(b.teams[8].lastWeek).toBe(9)
    // In a league that barely moves (an add every three weeks or so), the window stretches with it: seven quiet
    // weeks is past the five a busy league allows, but ordinary here.
    const sparse = [1, 4, 7, 10].flatMap((w) => [tx(11, w), tx(12, w), tx(13, w)])
    const quiet = leagueBehavior({ rosterIds: [11, 12, 13, 14], season: '2026', transactions: [...sparse, tx(14, 3)], history: null, players: {}, market: {} })
    expect(quiet.teams[14].dormant).toBe(false)
    const busy = leagueBehavior({ rosterIds: [11, 12, 13, 14], season: '2026', transactions: [...[1, 4, 7, 10].flatMap((w) => [...sparse, tx(11, w), tx(12, w), tx(13, w)]), tx(14, 1), tx(14, 2), tx(14, 3)], history: null, players: {}, market: {} })
    expect(busy.teams[14].dormant).toBe(true)
  })

  it('says how long a manager has been still, and falls back to the season count when no week is known', () => {
    const r = at(6, 6, {}, league({ dormant: true, moves: 9, lastWeek: 4 }))
    expect(r.signals.map((x) => x.text)).toContain('checked out: nothing since week 4')
    const none = at(6, 6, {}, league({ dormant: true, moves: 9, lastWeek: null }))
    expect(none.signals.map((x) => x.text)).toContain('checked out: 9 roster moves all season')
    expect(none.signals.some((x) => x.text.includes('null'))).toBe(false)
  })
})

describe('on the fixture league', () => {
  const lg = fixtureLeague()
  const { data, analysis, models } = lg
  const faab = data.tradeFaab ? models.faab : null
  const base = tradeBase(data, analysis)!
  const teams = analysis.teams.map((t) => t.rosterId)
  // Every team's suggestions, as the Trades page would make them with that team as yours, and each one read.
  const asTeam = (me: number) => ({ ...base, me: { rosterId: me, players: analysis.teamById[me].players } })
  const readFor = (me: number) => (i: TradeIdea) => acceptRead(i, me, models.behavior, models.perceived, analysis.currency, faab, models.momentum)
  const suggestedBy = new Map(teams.map((me) => [me, findTrades({ ...asTeam(me), others: analysis.teams.filter((t) => t.rosterId !== me), config: { ...DEFAULT_TRADE_CONFIG, ...SUGGESTED_TRADE_CONFIG } })]))
  const suggested = teams.flatMap((me) => suggestedBy.get(me)!.map((idea) => ({ idea, me })))
  // "Trade for him" from your roster for the 20 most valuable players on other rosters.
  const me = analysis.myRosterId!
  const targets = analysis.teams
    .filter((t) => t.rosterId !== me)
    .flatMap((t) => t.players.map((id) => ({ id, owner: t.rosterId })))
    .filter((x) => !['K', 'DEF'].includes(data.players[x.id]?.pos ?? ''))
    .sort((a, b) => (analysis.tradeMarket[b.id] ?? 0) - (analysis.tradeMarket[a.id] ?? 0))
    .slice(0, 20)
  const packages = targets.flatMap((t) => {
    const partner = analysis.teamById[t.owner]
    return targetPackages({ ...asTeam(me), partner: { rosterId: partner.rosterId, players: partner.players }, target: t.id, searched: suggestedBy.get(me) }).filter((i) => i.myGain > -0.5)
  })
  const sugg = suggested.map((x) => readFor(x.me)(x.idea))
  const pkgs = packages.map(readFor(me))
  const byTier = (rs: AcceptRead[], tier: string) => rs.filter((r) => r.tier === tier).map((r) => r.index)

  it('finds a fixture to judge: suggestions, and packages in every tier', () => {
    expect(sugg.length).toBeGreaterThan(20)
    for (const tier of ['fair', 'overpay', 'lopsided']) expect(byTier(pkgs, tier).length, tier).toBeGreaterThan(10)
  })

  it('reads fair suggestions mostly possible to likely, spread over the words rather than piled in one', () => {
    const fair = byTier(sugg, 'fair')
    expect(median(fair)).toBeGreaterThanOrEqual(45)
    expect(median(fair)).toBeLessThanOrEqual(70)
    const counts = new Map<Band, number>()
    for (const i of fair) counts.set(bandOf(i), (counts.get(bandOf(i)) ?? 0) + 1)
    expect(counts.size).toBeGreaterThanOrEqual(3)
    expect(Math.max(...counts.values()) / fair.length).toBeLessThan(0.6)
    expect(Math.max(...fair)).toBeLessThanOrEqual(ACCEPT.ceiling * 100)
  })

  it('reads fair packages for a target as long shots to possible, not near zero', () => {
    const fair = byTier(pkgs, 'fair')
    expect(median(fair)).toBeGreaterThanOrEqual(ODDS_MIN['long shot'])
    expect(median(fair)).toBeLessThan(ODDS_MIN.likely)
    // Fewer than one fair package in five reads under a long shot.
    expect(fair.filter((i) => i < ODDS_MIN['long shot']).length / fair.length).toBeLessThan(0.2)
  })

  it('holds each tier past fair under its cap: a clear overpay a long shot at best, lopsided and nonsense no chance', () => {
    for (const i of byTier(pkgs, 'overpay')) expect(i).toBeLessThanOrEqual(TIER_CAP.overpay * 100)
    expect(median(byTier(pkgs, 'overpay'))).toBeLessThan(ODDS_MIN['long shot'])
    for (const i of byTier(pkgs, 'lopsided')) expect(bandOf(i)).toBe('no chance')
    for (const i of byTier(pkgs, 'nonsense')) expect(i).toBeLessThanOrEqual(1)
  })

  it('reads the dormant manager in the fixture as checked out', () => {
    const dormant = Object.values(models.behavior.teams).filter((t) => t.dormant)
    expect(dormant.map((t) => t.moves)).toEqual([1])
    const theirs = sugg.filter((r, i) => suggested[i].idea.partnerId === dormant[0].rosterId)
    expect(theirs.length).toBeGreaterThan(0)
    for (const r of theirs) expect(r.signals.some((s) => s.text.startsWith('checked out'))).toBe(true)
  })
})
