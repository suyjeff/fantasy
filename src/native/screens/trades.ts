// The Trades tab: suggested trades, who would help, a deal put together by hand and trades side by side.

import { oddsCaveat, type AcceptRead } from '@/engine/behavior'
import { compareBase, compareCol, compareFlags, compareMarks, consensusOf, lineupOf, starterChanges, usable, yoursOf } from '@/engine/compareRead'
import { addDealTeam, dealActive, dealFromIdea, dealKey, redirectPlayer, removeDealTeam, rostersOf, setDealFaab, tidyDeal, togglePlayer, type Deal } from '@/engine/deal'
import { acceptOf, headline, leverageKey, tradeSides } from '@/engine/dealRead'
import type { Leverage } from '@/engine/forecast'
import { memo } from '@/engine/leagueRead'
import { slotName } from '@/engine/lineup'
import { formText } from '@/engine/momentum'
import { tradeWindow } from '@/engine/playoffMode'
import { rosterRows } from '@/engine/roster'
import { addCompare, type CompareSet } from '@/engine/tradeCompare'
import { buildCard, encodeDeal, linkProblem, ppwDefault, shareBlocks, shareContext, shareFacts, tradeText, type Audience, openShared } from '@/engine/tradeShare'
import { leagueNeeds, needPositions, situationsOf, SORT_TAG, topNeed, tradePage, tradeShapes, tradeTags, tradeTargets, type TradeMakeup, type TradeSort } from '@/engine/tradeLists'
import type { TradeIdea } from '@/engine/trades'
import { fmtSigned, listAnd } from '@/shared/lib/format'
import { ideaKey, WHY_LABEL } from '@/yours/grades'
import { gradesSummary, tradeCards } from '@/yours/tradeRead'
import { tradeAppUrl } from '../../../workers/grades/src/links'
import { capital, dollars, fig, maybePlayer, maybeTeam, NONE, nameOf, oddsRead, playerRef, rosterId, said, signals, signed, teamRef } from '../refs'
import { acceptReader, once, playoffsOf, pricer, yourGain, type Session } from '../session'
import type { CompareSlice, DealArg, DealPlayer, DealRosterSlice, DealSideRow, DealSlice, GradeWhy, LeverageRow, OpenTradeSlice, ReasonLine, ShareTradeSlice, TargetsSlice, TradeArg, TradeCard, TradeIdeasSlice } from '../types'
import { reasonsOn } from './team'

/** The league's last week for a trade has gone, or no weeks are left to price one over. */
const closedFor = (s: Session) => tradeWindow(s.data).closed || !s.data.horizon.length

/** Recent form where it favours you: a player you get off a dud, one you send off a spike. */
const formLine = (s: Session, id: string, getting: boolean | null): ReasonLine | null => {
  const f = s.analysis.form[id]
  if (!f || (getting != null && getting !== (f.kind === 'buy-low'))) return null
  return { tone: 'pos', label: f.kind === 'buy-low' ? 'Buy low' : 'Sell high', text: capital(formText(f)) }
}
const dealPlayer = (s: Session, id: string, from: number, to: number): DealPlayer => ({
  player: playerRef(s, id),
  from: String(from),
  to: String(to),
  perWeek: fig(s.analysis.horizon.perWeek[id]),
  // What you take on matters more than what you send: a role about to shrink, a hard playoff run.
  note: formLine(s, id, to === s.me) ?? (to === s.me ? (reasonsOn(s, id)[0] ?? null) : null),
})

/** The best of them first, so that a trade reads the same wherever it is. */
const inOrder = (s: Session, ids: string[]) => [...ids].sort((a, b) => (s.analysis.horizon.perWeek[b] ?? 0) - (s.analysis.horizon.perWeek[a] ?? 0) || a.localeCompare(b))

/** In how many of the weeks left: with one left, whether it is better says it all. */
const betterIn = (n: number, weeks: number) => (weeks > 1 ? `better in ${n} of ${weeks} weeks` : '')

// ---------- Suggested ----------

const card = (s: Session, idea: TradeIdea, read: AcceptRead): TradeCard => {
  const me = s.me!
  const them = idea.partnerId
  const reasons: ReasonLine[] = []
  if (idea.fills) reasons.push({ tone: 'pos', label: null, text: `Fills their ${slotName(idea.fills.slot)} hole, ${idea.fills.before.toFixed(1)} to ${idea.fills.after.toFixed(1)}` })
  if (idea.theirGain >= 0.25) reasons.push({ tone: 'pos', label: null, text: `They gain ${idea.theirGain.toFixed(1)} pts/wk` })
  else if (idea.theirGain <= -0.25) reasons.push({ tone: 'neg', label: null, text: `They lose ${Math.abs(idea.theirGain).toFixed(1)} pts/wk` })
  return {
    key: ideaKey(idea),
    partner: teamRef(s, them),
    give: inOrder(s, idea.give).map((id) => dealPlayer(s, id, me, them)),
    get: inOrder(s, idea.get).map((id) => dealPlayer(s, id, them, me)),
    faab: read.faab && s.models.faab && s.data.tradeFaab ? dollars(read.faab) : null,
    gain: signed(idea.myGain),
    theirGain: signed(idea.theirGain),
    better: betterIn(idea.weeksBetter, idea.weeks),
    odds: oddsRead(read.index),
    graded: read.graded ?? null,
    ruledOut: !!read.ruledOut,
    reasons: [...reasons, ...signals(read)],
  }
}

const SHAPES: [TradeMakeup, string][] = [['any', 'Any'], ['one-for-one', '1 for 1'], ['consolidate', 'Send More, Get Fewer'], ['depth', 'Send Fewer, Get More'], ['swap', 'Same Number, 2 or More']]
export type TradeIdeasArg = { sort: TradeSort; shape: TradeMakeup; partner: string | null; ruledOut: boolean; /** Deals graded after this stay in the list until you leave it. */ since: number | null; limit: number }

/** What the search has found, as cards: ask again as its job goes, and again with another sort or filter at no cost. */
export const tradeIdeas = (s: Session, a: TradeIdeasArg): TradeIdeasSlice => {
  const ideas = s.worked.trades?.ideas ?? []
  const readOf = acceptReader(s)
  const reads = once(s, 'ideaReads', () => new Map(ideas.map((i) => [i, readOf(i)])))
  const shown = s.me == null ? [] : tradeCards(ideas, { sort: a.sort, makeup: a.shape, partner: a.partner == null ? 'all' : rosterId(s, a.partner), reads, grades: s.grades, ruledOut: a.ruledOut, since: a.since ?? Infinity })
  const some = shown.slice(0, a.limit)
  const tags = tradeTags(ideas, some.map((v) => v[0]), (i) => reads.get(i)!.index)
  const shapes = tradeShapes(ideas)
  const by = new Map<number, number>()
  for (const i of ideas) by.set(i.partnerId, (by.get(i.partnerId) ?? 0) + 1)
  const n = s.lessons.n
  return {
    search: !s.worked.trades ? 'none' : s.worked.trades.done ? 'done' : s.worked.trades.on ? 'running' : 'none',
    sort: a.sort,
    total: shown.length,
    closed: closedFor(s),
    deadline: tradeWindow(s.data).deadline,
    shapes: SHAPES.map(([key, label]) => ({ key, label, count: shapes[key] ?? 0 })),
    partners: s.analysis.teams.filter((t) => t.rosterId !== s.me).map((t) => ({ team: teamRef(s, t.rosterId), count: by.get(t.rosterId) ?? 0 })),
    cards: tradePage(some, tags, a.sort).map((c) => ({ key: c.key, tag: c.tag === SORT_TAG.likely ? 'Most likely' : (c.tag ?? null), versions: c.versions.map((i) => card(s, i, reads.get(i)!)) })),
    lessons: n ? `${n === 1 ? 'Your grade' : `Your ${n} grades`} ${gradesSummary(s.lessons, nameOf(s))}` : null,
  }
}

// ---------- Targets and needs ----------

/** Players elsewhere who would add the most to your lineup, worked out once a build. */
export const targetsOf = (s: Session) => memo(s.lg, 'targets', () => tradeTargets(s.data, s.analysis))

export const targets = (s: Session, a: { limit: number }): TargetsSlice => {
  const { data, analysis } = s
  const open = s.me != null && data.horizon.length > 0
  const ideas = s.worked.trades?.ideas ?? []
  return {
    positions: needPositions(analysis),
    topNeed: topNeed(analysis.needs),
    rows: (open ? targetsOf(s) : []).slice(0, a.limit).map((t) => ({
      player: playerRef(s, t.id),
      team: maybeTeam(s, t.ownerId),
      add: signed(t.add),
      ownerCost: t.ownerId == null ? NONE : fig(t.ownerCost),
      surplus: t.ownerId == null ? NONE : signed(t.surplus),
      value: fig(t.market),
      slot: t.slot,
      form: formLine(s, t.id, true),
    })),
    needs: (open ? leagueNeeds(analysis, data.players, ideas) : []).sort((a, b) => Number(b.mine) - Number(a.mine) || (b.holes[0]?.pts ?? 0) - (a.holes[0]?.pts ?? 0)).map((c) => ({
      team: teamRef(s, c.team.rosterId),
      lineup: fig(c.lineup),
      holes: c.holes.map((h) => ({ pos: h.pos, pts: signed(h.pts), big: h.big })),
      strong: c.strong ? slotName(c.strong.slot) : null,
      supply: c.supply ? playerRef(s, c.supply.id) : null,
    })),
    news: situationsOf(data, analysis).slice(0, a.limit).map((r) => ({ player: playerRef(s, r.id), team: maybeTeam(s, r.owner), notes: reasonsOn(s, r.id) })),
  }
}

// ---------- One deal ----------

export const dealOf = (s: Session, a: DealArg): Deal =>
  tidyDeal({
    teams: a.teams.map((t) => rosterId(s, t)),
    moves: a.moves.map((m) => ({ player: m.player, from: Number(m.from), to: Number(m.to) })),
    faab: a.faab.map((f) => ({ from: Number(f.from), to: Number(f.to), dollars: f.dollars })),
  })
const dealArg = (d: Deal): DealArg => ({
  teams: d.teams.map(String),
  moves: d.moves.map((m) => ({ player: m.player, from: String(m.from), to: String(m.to) })),
  faab: d.faab.map((f) => ({ from: String(f.from), to: String(f.to), dollars: f.dollars })),
})
export const tradeDeal = (s: Session, a: TradeArg): Deal => dealFromIdea(s.me!, rosterId(s, a.partner), a.give, a.get)

/** Both rosters after it, where a forecast can say what it does to the playoffs: two teams, one of them yours. Not once the
 *  bracket is set: the seasons it plays don't know who has been knocked out. */
export const sidesOf = (s: Session, d: Deal) => {
  if (!s.models.forecast || playoffsOf(s).set || s.me == null || d.teams.length !== 2 || !d.teams.includes(s.me) || !d.moves.length) return null
  const from = (mine: boolean) => d.moves.filter((m) => (m.from === s.me) === mine).map((m) => m.player)
  return tradeSides(s.analysis, d.teams.find((t) => t !== s.me)!, from(true), from(false))
}
/** Undefined until its job has run. */
const leverageAt = (s: Session, d: Deal): Leverage | null | undefined => {
  const sides = sidesOf(s, d)
  return sides ? s.worked.leverage.get(leverageKey(sides)) : null
}
const points = (v: number) => said(v, `${fmtSigned(v * 100, 1)}%`)
const leverageRow = (l: Leverage): LeverageRow => ({ mine: points(l.me.playoffs), mineTitle: points(l.me.title), theirs: points(l.partner.playoffs), theirsTitle: points(l.partner.title) })
const index = (odds: number | null) => (odds == null ? null : oddsRead(Math.round(odds * 100)))

const wordFor = (v: number | null) => (v == null ? '' : v >= 0.25 ? 'Better for you' : v <= -0.25 ? 'Worse for you' : 'About even for you')
/** The two-team trade a deal is, for grading: none with money or a third team in it. */
const ideaIn = (s: Session, d: Deal) => {
  if (s.me == null || d.teams.length !== 2 || !d.teams.includes(s.me) || d.faab.some((f) => f.dollars > 0)) return null
  const give = d.moves.filter((m) => m.from === s.me).map((m) => m.player)
  const get = d.moves.filter((m) => m.to === s.me).map((m) => m.player)
  return give.length && get.length ? { partnerId: d.teams.find((t) => t !== s.me)!, give, get } : null
}

/** The deal in short, for the minimized builder: what moves and with whom, then what it brings you. The web's line
 *  (`dealSummary`) counted the same way, in parts. */
const summaryOf = (s: Session, d: Deal, me: number, lineup: number | null | undefined) => {
  const partners = d.teams.filter((t) => t !== me)
  const names = listAnd(partners.map(nameOf(s)))
  const out = d.moves.filter((m) => m.from === me).length
  const back = d.moves.filter((m) => m.to === me).length
  const what = partners.length > 1 ? `${d.moves.length} ${d.moves.length === 1 ? 'player' : 'players'} with ${names}` : out || back ? `${out} for ${back} with ${names}` : `Trade with ${names}`
  const paid = d.faab.reduce((a, x) => a + (x.to === me ? x.dollars : 0) - (x.from === me ? x.dollars : 0), 0)
  const parts = !partners.length
    ? ['Choose a team']
    : !dealActive(d)
      ? [`Trade with ${names}`, 'No players yet']
      : [what, ...(paid ? [`${paid > 0 ? '+' : '−'}$${Math.abs(paid)} FAAB`] : []), ...(lineup != null && Number.isFinite(lineup) ? [`${fmtSigned(lineup)} pts/wk`] : [])]
  return { summary: parts.join(', '), summaryParts: parts }
}

/** What the experts' prices say a side gains, as Compare and a shared trade have it; null until they price every side. */
const expertGain = (accept: Record<number, AcceptRead>, me: number, id: number): number | null => {
  const asks = Object.values(accept).map((a) => a.perceivedAsk)
  if (!asks.length || asks.some((x) => x == null)) return null
  if (id === me) return asks.reduce<number>((a, x) => a + x!, 0)
  const ask = accept[id]?.perceivedAsk
  return ask == null ? null : -ask
}

const priced = (s: Session, d: Deal): DealSlice => {
  const me = s.me ?? -1
  const active = dealActive(d) && d.teams.length > 1
  const read = active ? pricer(s)(d) : null
  const { accept, odds } = acceptOf(read, me, acceptReader(s))
  const mine = read?.sides.find((x) => x.rosterId === me)
  const net = headline(mine)
  const lev = active ? leverageAt(s, d) : null
  const idea = ideaIn(s, d)
  const rec = idea && s.grades[ideaKey(idea)]
  const givePos = idea ? [...new Set(idea.give.map((id) => s.data.players[id]?.pos).filter(Boolean))].join('/') : ''
  const why = (key: GradeWhy, label: string, player: string | null = null) => ({ key, label, player })
  return {
    deal: dealArg(d),
    key: dealKey(d),
    ...summaryOf(s, d, me, net),
    active,
    valid: !!read?.valid,
    unpriced: !s.data.horizon.length,
    word: wordFor(net),
    caution: odds == null ? null : oddsCaveat(Math.round(odds * 100), d.teams.length > 2),
    net: signed(net),
    yours: !active || s.me == null ? null : (yourGain(s)(d) == null ? null : signed(yourGain(s)(d))),
    odds: index(odds),
    sides: [...(read?.sides ?? [])].sort((a, b) => Number(b.rosterId === me) - Number(a.rosterId === me)).map((x): DealSideRow => ({
      team: teamRef(s, x.rosterId),
      sends: inOrder(s, x.sends).map((id) => dealPlayer(s, id, x.rosterId, d.moves.find((m) => m.player === id)!.to)),
      gets: inOrder(s, x.receives).map((id) => dealPlayer(s, id, d.moves.find((m) => m.player === id)!.from, x.rosterId)),
      faab: x.faab,
      net: signed(x.net.mid),
      lineup: signed(x.lineup),
      better: betterIn(x.weeksBetter, x.perWeek.length),
      value: signed(expertGain(accept, me, x.rosterId)),
      cuts: x.cuts.map((id) => playerRef(s, id)),
      problems: x.problems,
      weeks: x.perWeek.map((w) => ({ week: w.week, delta: signed(w.delta) })),
      odds: accept[x.rosterId] ? oddsRead(accept[x.rosterId].index) : null,
      reasons: signals(accept[x.rosterId]),
    })),
    leverage: lev ? leverageRow(lev) : null,
    leverageState: lev === undefined ? 'wanted' : lev ? 'done' : 'none',
    graded: rec?.grade ?? null,
    why: rec?.why ?? null,
    whyPlayer: rec?.player ?? null,
    whys: idea
      ? [
          ...idea.get.map((id) => why('untouchable', `Won’t move ${playerRef(s, id).short}`, id)),
          why('lopsided', capital(WHY_LABEL.lopsided)),
          why('fit', `Doesn’t need ${givePos || 'it'}`),
          why('dormant', capital(WHY_LABEL.dormant)),
        ]
      : [],
  }
}
/** A deal priced for every side: a suggested trade's tray, and the builder's review. */
export const deal = (s: Session, a: { deal: DealArg }): DealSlice => priced(s, dealOf(s, a.deal))

export type DealEdit = {
  deal: DealArg
  /** Put a player in or take him out, send him elsewhere, set a team's FAAB, bring a team in or drop one, or start over. */
  kind: 'toggle' | 'send' | 'faab' | 'addTeam' | 'dropTeam' | 'clear'
  player: string | null
  team: string | null
  to: string | null
  dollars: number | null
}
/** The same deal with one change, priced: the rules of what goes where stay here. */
export const editDeal = (s: Session, a: DealEdit): DealSlice => {
  const d = dealOf(s, a.deal)
  const need = (v: string | null, what: string) => {
    if (v == null) throw new Error(`A ${a.kind} needs a ${what}.`)
    return v
  }
  const team = () => rosterId(s, need(a.team, 'team'))
  const left = (id: number) => s.models.faab?.remaining[id] ?? 0
  switch (a.kind) {
    case 'toggle': return priced(s, togglePlayer(d, need(a.player, 'player'), rostersOf(s.analysis), s.me ?? -1))
    case 'send': return priced(s, redirectPlayer(d, need(a.player, 'player'), rosterId(s, need(a.to, 'destination'))))
    case 'faab': return priced(s, setDealFaab(d, team(), Math.max(0, Math.min(left(team()), Math.round(a.dollars ?? 0))), a.to == null ? undefined : rosterId(s, a.to)))
    case 'addTeam': return priced(s, addDealTeam(d, team()))
    case 'dropTeam': return priced(s, removeDealTeam(d, team()))
    case 'clear': return priced(s, { ...d, moves: [], faab: [] })
  }
}

/** A team's players to pick from, the most points a week first, with what each would add to your lineup. */
export const dealRoster = (s: Session, a: { deal: DealArg; team: string }): DealRosterSlice => {
  const { data, analysis } = s
  const id = rosterId(s, a.team)
  const inDeal = new Set(a.deal.moves.map((m) => m.player))
  const perWeek = analysis.horizon.perWeek
  const adds = new Map(s.me == null || !data.horizon.length ? [] : targetsOf(s).map((t) => [t.id, t.add]))
  const week = data.projections ?? {}
  const t = analysis.teamById[id]
  return {
    team: teamRef(s, id),
    faab: data.tradeFaab ? dollars(s.models.faab?.remaining[id]) : NONE,
    rows: rosterRows(t, data.league.roster_positions)
      .filter((r) => !r.empty && data.players[r.id])
      .sort((x, y) => (perWeek[y.id] ?? 0) - (perWeek[x.id] ?? 0))
      .map(({ id: p, slot }) => ({ player: playerRef(s, p), inDeal: inDeal.has(p), slot: slotName(slot), week: fig(week[p]), perWeek: fig(perWeek[p]), value: signed(analysis.market[p]), toYou: signed(adds.get(p)) })),
  }
}

// ---------- Side by side ----------

export const compare = (s: Session, a: { deals: DealArg[] }): CompareSlice => {
  const { data, analysis, models } = s
  if (s.me == null) return { verdict: '', gain: null, columns: [] }
  const me = s.me
  const set = a.deals.reduce((all: CompareSet, d) => addCompare(all, dealOf(s, d), 0), [])
  const rosters = rostersOf(analysis)
  const by = { read: pricer(s), yourGain: yourGain(s), tradeRead: acceptReader(s), startersOf: once(s, 'starterChanges', () => starterChanges(data.players, analysis)) }
  const cols = set.map((item) => compareCol(compareBase(item, analysis, rosters, models.faab?.remaining), leverageAt(s, item.deal), me, by))
  const { best, verdict, gain } = compareMarks(cols, !data.horizon.length, true)
  return {
    verdict,
    gain: gain == null ? null : signed(gain),
    columns: cols.map((c, i) => ({
      letter: c.letter,
      deal: dealArg(c.item.deal),
      partners: c.partners.map((id) => teamRef(s, id)),
      sends: inOrder(s, c.item.deal.moves.filter((m) => m.from === me).map((m) => m.player)).map((id) => playerRef(s, id)),
      gets: inOrder(s, c.item.deal.moves.filter((m) => m.to === me).map((m) => m.player)).map((id) => playerRef(s, id)),
      out: c.out,
      lineup: signed(lineupOf(c)),
      yours: c.yours == null ? null : signed(yoursOf(c)),
      weeks: usable(c) ? `${c.mine!.weeksBetter} of ${c.mine!.perWeek.length}` : '–',
      playoffs: usable(c) && c.lev ? points(c.lev.me.playoffs) : NONE,
      ask: usable(c) ? signed(c.mine!.value) : NONE,
      experts: signed(consensusOf(c)),
      odds: usable(c) ? index(c.odds) : null,
      starters: c.starters.map((x) => ({ kind: x.kind, slot: x.slot, player: maybePlayer(s, x.id) })),
      flags: compareFlags(c, data.players, analysis).map((f) => ({ tone: f.tone, label: null, text: f.said ?? f.text })),
      best: (Object.keys(best) as (keyof typeof best)[]).filter((k) => best[k].includes(i)),
    })),
  }
}

// ---------- To send ----------

/** The card a trade is shared as, and its link. Null while there is nothing in it to send. */
export const shareTrade = (s: Session, a: { deal: DealArg; to: string | null; sign: boolean; note: string }): ShareTradeSlice | null => {
  const { data, analysis } = s
  const d = dealOf(s, a.deal)
  const read = dealActive(d) && d.teams.length > 1 ? pricer(s)(d) : null
  if (!read || s.me == null) return null
  const to = a.to == null ? null : rosterId(s, a.to)
  const audience: Audience = to == null ? { kind: 'league' } : { kind: 'pitch', to }
  const facts = shareFacts({ data, analysis }, { deal: d, read, to, me: s.me, accept: acceptOf(read, s.me, acceptReader(s)).accept, leverage: leverageAt(s, d) })
  const ctx = shareContext(data, analysis, s.me)
  const ppw = ppwDefault(audience, read, analysis.horizon.perWeek)
  const card = buildCard(ctx, facts, shareBlocks(audience, facts, nameOf(s)), { audience, include: {}, ppw, faab: true, sender: a.sign, note: a.note })
  const { title, description } = tradeText(card)
  const plain = (t: string) => t.replaceAll(' · ', ', ').replaceAll(' → ', ' to ').replace(/(?<!pts)\/wk/g, ' pts/wk').replace(/(\d) pt\b/g, '$1%')
  const UNITS: Record<string, string> = { '/wk': 'pts/wk', pt: '%' }
  return {
    to: maybeTeam(s, to),
    partners: d.teams.filter((t) => t !== s.me).map((t) => teamRef(s, t)),
    title: plain(title),
    text: plain(description),
    league: card.league,
    week: card.week,
    from: card.from,
    note: card.note,
    sides: card.sides.map((x) => ({
      head: x.head,
      avatar: x.avatar,
      focus: x.focus,
      faab: x.faab,
      players: inOrder(s, x.players.map((p) => p.id)).map((id) => x.players.find((p) => p.id === id)!).map((p) => ({ player: playerRef(s, p.id), perWeek: fig(p.ppw), tag: p.tag, from: p.from })),
    })),
    stats: card.stats.map(({ label, value, unit, sub, tone }) => ({ label, value: plain(value), unit: unit && (UNITS[unit] ?? unit), sub: sub && plain(sub.replaceAll('; ', ', ')), tone })),
    weeks: (card.strip ?? []).map((w) => ({ week: w.week, delta: signed(w.delta) })),
    link: linkProblem(card) ? null : tradeAppUrl({ leagueId: card.leagueId, season: card.season, trade: encodeDeal(card.deal) }),
  }
}

/** The deal in a link someone shared (`encodeDeal`), as the builder takes it. */
export const openTrade = (s: Session, a: { text: string }): OpenTradeSlice => {
  const { deal, note } = openShared(a.text, s.analysis)
  return { deal: deal && dealArg(deal), note }
}
