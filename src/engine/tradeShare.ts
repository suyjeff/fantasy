// Sharing a trade as a picture and a link, written for whoever reads it: pitched to one partner, it carries only what
// the deal does for them, so an offer can be sent without showing your own hand; for the league, what it does for every
// team. Your ask, the odds they say yes, and the model's tiers and signals never reach the card in any mode.
//
// The card holds only the blocks that are both allowed (in a pitch, only when good for the recipient) and switched on, and
// it is exactly what the link stores (workers/grades/src/trade.ts), so nothing hidden on the picture travels with it but
// the deal itself: the link opens the whole trade in the app.

import type { LeagueData } from '@/data/loadLeague'
import type { Analysis } from './analysis'
import { dealActive, type Deal, type DealRead } from './deal'
import type { Leverage } from './forecast'
import { formText } from './momentum'
import { makeLineupEval, slotFill, type TradeSearchInput } from './trades'
import { MAX_DEAL_PARTS, MAX_TRADE_META, parseTrade, tradeText } from '../../workers/grades/src/tradeLink'
import { fmtSigned, odds } from '@/shared/lib/format'
import { round, round2 } from '@/shared/lib/num'

export { parseTrade, tradeText }

export type ShareBlockKey = 'lineup' | 'weeks' | 'odds' | 'need' | 'value' | 'faab' | 'momentum'
const BLOCK_KEYS: ShareBlockKey[] = ['lineup', 'weeks', 'odds', 'need', 'value', 'faab', 'momentum']

/** Who the card is for: one partner, pitched to, or the whole league. */
export type Audience = { kind: 'pitch'; to: number } | { kind: 'league' }

type ShareForm = { kind: 'buy-low' | 'sell-high'; name: string; text: string }

/** What is known about a deal for one recipient. In the league view only `read` and `deal` matter. */
export type ShareFacts = {
  deal: Deal
  read: DealRead
  /**
   * The recipient's playoff and title odds change (two-team deals), with their playoff odds after it when known:
   * undefined while simulating, null when there is none.
   */
  leverage?: { playoffs: number; title: number; after?: number } | null
  /** False when the sender is not in the deal: odds are simulated only for two-team trades they are in. */
  mine?: boolean
  /** The recipient's starting slot that improves most this week. */
  fill?: { slot: string; before: number; after: number } | null
  /** The recipient's consensus value in minus out, pts/wk; null when there are no consensus prices. */
  consensus?: number | null
  /** Recent form, by player: only the ones that read as buy-low or sell-high. */
  form: Record<string, ShareForm>
}

export type CardStat = { key: ShareBlockKey; label: string; value: string; unit: string | null; sub: string | null; tone: 'pos' | 'neg' | 'neutral' }

/** One block in the export menu: what it would show, and whether it may. */
export type BlockState = {
  key: ShareBlockKey
  /** The menu's name for it. */
  label: string
  available: boolean
  /** Why it is off the card, when it is ("their lineup gets worse"). */
  reason: string | null
  /** What it puts on the card, when available. */
  stats: CardStat[]
}

const BLOCK_LABEL: Record<ShareBlockKey, string> = {
  lineup: 'Lineup gain',
  weeks: 'Week-by-week strip',
  odds: 'Playoff odds',
  need: 'Position filled',
  value: 'Consensus value',
  faab: 'FAAB received',
  momentum: 'Buy low / sell high',
}

/** A gain this small reads as no change. */
const EDGE = 0.1
/** Playoff odds must move half a point to count. */
const ODDS_EDGE = 0.005

const sideOf = (read: DealRead, rid: number) => read.sides.find((s) => s.rosterId === rid) ?? null

/** Buy-low players the recipient takes in and sell-high ones they send: timing on their side. */
const favourableForm = (facts: ShareFacts, rid: number) => {
  const side = sideOf(facts.read, rid)
  if (!side) return [] as { id: string; form: ShareForm }[]
  return [
    ...side.receives.filter((id) => facts.form[id]?.kind === 'buy-low').map((id) => ({ id, form: facts.form[id] })),
    ...side.sends.filter((id) => facts.form[id]?.kind === 'sell-high').map((id) => ({ id, form: facts.form[id] })),
  ]
}

/** Every block, for this audience: what it would show and whether it may be shown. */
export const shareBlocks = (audience: Audience, facts: ShareFacts, names: (rid: number) => string): BlockState[] => {
  const off = (key: ShareBlockKey, reason: string): BlockState => ({ key, label: BLOCK_LABEL[key], available: false, reason, stats: [] })
  const on = (key: ShareBlockKey, stats: CardStat[]): BlockState => ({ key, label: BLOCK_LABEL[key], available: true, reason: null, stats })

  if (audience.kind === 'league') {
    // The trade itself and every team's lineup change, as the league would see it: nothing is anyone's pitch.
    const sides = facts.read.sides.filter((s) => s.receives.length || s.sends.length || s.faab)
    const lineup = on(
      'lineup',
      sides.map((s) => ({ key: 'lineup', label: names(s.rosterId), value: fmtSigned(s.lineup), unit: '/wk', sub: `lineup, better in ${s.weeksBetter} of ${s.perWeek.length} weeks`, tone: s.lineup > EDGE ? 'pos' : s.lineup < -EDGE ? 'neg' : 'neutral' })),
    )
    const pitchOnly = 'only in a pitch to one team'
    return [lineup, off('weeks', pitchOnly), off('odds', pitchOnly), off('need', pitchOnly), off('value', pitchOnly), off('faab', pitchOnly), off('momentum', pitchOnly)]
  }

  const rid = audience.to
  const side = sideOf(facts.read, rid)
  if (!side) return BLOCK_KEYS.map((k) => off(k, 'not in this trade'))
  const two = facts.deal.teams.length === 2
  const m = side.perWeek.length
  const out: BlockState[] = []

  // Their lineup, per week over the horizon, and how many of those weeks it is better: said only when most are.
  const gain = side.lineup > EDGE
  out.push(
    gain
      ? on('lineup', [{ key: 'lineup', label: 'Lineup', value: fmtSigned(side.lineup), unit: 'pts/wk', sub: m > 1 && side.weeksBetter > m / 2 ? `better ${side.weeksBetter} of ${m} weeks` : null, tone: 'pos' }])
      : off('lineup', side.lineup < -EDGE ? 'their lineup gets worse' : 'their lineup barely moves'),
  )
  out.push(gain ? (m >= 2 ? on('weeks', []) : off('weeks', 'only one week left')) : off('weeks', 'shown only with a lineup gain'))

  // Playoff odds, from the same simulated seasons before and after: two teams only. The change is in percentage
  // points, written "pt" as the trade cards write it, and the odds themselves go underneath, so "+11.6" never reads
  // as fantasy points.
  const lev = facts.leverage
  if (!two || facts.mine === false) out.push(off('odds', 'odds show only for two-team trades you’re in'))
  else if (lev === undefined) out.push(off('odds', 'still calculating the odds'))
  else if (lev === null) out.push(off('odds', 'no season forecast for this league'))
  else if (lev.playoffs >= ODDS_EDGE) {
    const range = lev.after != null ? `was ${odds(lev.after - lev.playoffs)}, now ${odds(lev.after)}` : null
    const title = lev.title >= 0.0005 ? `title odds ${fmtSigned(lev.title * 100)}%` : null
    out.push(on('odds', [{ key: 'odds', label: 'Playoff odds', value: fmtSigned(lev.playoffs * 100), unit: 'pt', sub: [range, title].filter(Boolean).join('; ') || null, tone: 'pos' }]))
  } else if (lev.title >= ODDS_EDGE) out.push(on('odds', [{ key: 'odds', label: 'Title odds', value: fmtSigned(lev.title * 100), unit: 'pt', sub: null, tone: 'pos' }]))
  else out.push(off('odds', lev.playoffs <= -ODDS_EDGE ? 'their playoff odds drop' : 'their playoff odds hold steady'))

  const fill = facts.fill
  out.push(
    fill && fill.after - fill.before > 0.05
      ? on('need', [{ key: 'need', label: `Fills ${fill.slot}`, value: `${fill.before.toFixed(1)} → ${fill.after.toFixed(1)}`, unit: 'pts', sub: 'this week’s starter', tone: 'pos' }])
      : off('need', 'no starting spot of theirs improves'),
  )

  const value = facts.consensus
  out.push(
    value == null
      ? off('value', 'no expert rankings')
      : value > EDGE
        ? on('value', [{ key: 'value', label: 'Consensus value', value: fmtSigned(value), unit: '/wk', sub: 'by expert rankings', tone: 'pos' }])
        : off('value', value < -EDGE ? 'experts favor your side' : 'experts call it even'),
  )

  out.push(side.faab > 0 ? on('faab', [{ key: 'faab', label: 'FAAB in', value: `$${side.faab}`, unit: null, sub: null, tone: 'pos' }]) : off('faab', side.faab < 0 ? 'they would pay FAAB' : 'no FAAB comes their way'))

  const timing = favourableForm(facts, rid)
  if (timing.length) {
    const buys = timing.filter((t) => t.form.kind === 'buy-low')
    const sells = timing.filter((t) => t.form.kind === 'sell-high')
    const word = buys.length && sells.length ? 'Buy low, sell high' : buys.length ? 'Buy low' : 'Sell high'
    const lead = timing[0].form
    out.push(on('momentum', [{ key: 'momentum', label: 'Timing', value: word, unit: null, sub: `${lead.name}: ${lead.text}`, tone: 'pos' }]))
  } else out.push(off('momentum', 'no buy-low or sell-high on their side'))

  return out
}

// ---- The card ----

type CardPlayer = {
  id: string
  name: string
  pos: string
  team: string | null
  /** Expected points per week, when shown. */
  ppw: number | null
  /** Timing in the recipient's favour, when shown. */
  tag: 'buy low' | 'sell high' | null
  /** Who sends him, in a deal of three or more. */
  from: string | null
}
export type CardSide = {
  rosterId: number
  /** "Emillionaires get". */
  head: string
  avatar: string | null
  players: CardPlayer[]
  /** FAAB this side takes in, when shown. */
  faab: number
  /** The recipient's side, drawn first and marked. */
  focus: boolean
}
export type TradeCard = {
  v: 1
  kind: 'pitch' | 'league'
  league: string
  leagueId: string
  season: string
  week: number
  provider: 'sleeper' | 'espn'
  /** The recipient, in a pitch. */
  to: string | null
  /** The sender's team, when they chose to sign it. */
  from: string | null
  sides: CardSide[]
  stats: CardStat[]
  /** The recipient's lineup change week by week, when shown. */
  strip: { week: number; delta: number }[] | null
  /**
   * With the strip, the recipient's lineup change a week over those weeks, as the Lineup figure states it (near weeks
   * count for more, so it is not the plain average of the bars): the strip draws it as its dashed line.
   */
  net?: number | null
  note: string | null
  /** The whole deal, whatever the card shows, so the link opens the trade that was offered. */
  deal: { moves: [string, number, number][]; faab: [number, number, number][] }
}

export type ShareOptions = {
  audience: Audience
  /** Blocks switched on or off by hand; a block left out follows its default (on when allowed). */
  include: Partial<Record<ShareBlockKey, boolean>>
  ppw: boolean
  faab: boolean
  sender: boolean
  note: string
}

export const NOTE_MAX = 90

export type ShareContext = {
  league: string
  leagueId: string
  season: string
  week: number
  provider: 'sleeper' | 'espn'
  me: number
  teams: Record<number, { name: string; avatar: string | null }>
  players: Record<string, { name: string; pos: string; team: string | null } | undefined>
  /** Expected points per week, by player. */
  ppw: Record<string, number>
}

/** Whether a block is on: allowed, and not switched off by hand. A block that is not allowed is never on. */
export const blockOn = (b: BlockState, include: ShareOptions['include']) => b.available && include[b.key] !== false

/**
 * Whether per-week projections are on by default: always for the league; in a pitch, only when what the recipient
 * takes in projects at least as well as what they send, so the numbers never argue against the offer unasked.
 */
export const ppwDefault = (audience: Audience, read: DealRead, ppw: Record<string, number>) => {
  if (audience.kind === 'league') return true
  const side = sideOf(read, audience.to)
  if (!side) return false
  const sum = (ids: string[]) => ids.reduce((a, id) => a + (ppw[id] ?? 0), 0)
  return sum(side.receives) >= sum(side.sends)
}

/** A note as the card takes it: one line, no control characters, at most NOTE_MAX characters. */
export const cleanNote = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NOTE_MAX)

/** The card: the trade, and of the blocks only those that are allowed and on. */
export const buildCard = (ctx: ShareContext, facts: ShareFacts, blocks: BlockState[], opts: ShareOptions): TradeCard => {
  const { deal, read } = facts
  const pitch = opts.audience.kind === 'pitch' ? opts.audience.to : null
  const name = (rid: number) => ctx.teams[rid]?.name ?? `Team ${rid}`
  // Unsigned, a pitch names the sender nowhere; the league's view of a trade names every team in it.
  const anon = (rid: number) => !opts.sender && pitch != null && rid === ctx.me
  const on = new Map(blocks.map((b) => [b.key, blockOn(b, opts.include)]))
  const timing = pitch != null && on.get('momentum') ? new Map(favourableForm(facts, pitch).map((t) => [t.id, t.form.kind === 'buy-low' ? ('buy low' as const) : ('sell high' as const)])) : new Map()
  const many = deal.teams.length > 2

  // The recipient first, then the rest in the deal's order.
  const order = pitch != null ? [pitch, ...deal.teams.filter((t) => t !== pitch)] : [...deal.teams]
  const sides: CardSide[] = order
    .map((rid) => {
      const side = sideOf(read, rid)
      if (!side) return null
      let head = `${name(rid)} gets`
      if (anon(rid)) head = many ? 'Proposer gets' : `${name(pitch!)} sends`
      return {
        rosterId: rid,
        head,
        avatar: anon(rid) ? null : (ctx.teams[rid]?.avatar ?? null),
        players: side.receives.map((id) => {
          const p = ctx.players[id]
          const from = deal.moves.find((x) => x.player === id)?.from
          return {
            id,
            name: p?.name ?? id,
            pos: p?.pos ?? '',
            team: p?.team ?? null,
            ppw: opts.ppw && ctx.ppw[id] != null ? round(ctx.ppw[id], 1) : null,
            tag: timing.get(id) ?? null,
            from: many && from != null ? (anon(from) ? 'proposer' : name(from)) : null,
          }
        }),
        faab: opts.faab ? Math.max(0, deal.faab.filter((x) => x.to === rid).reduce((a, x) => a + x.dollars, 0)) : 0,
        focus: rid === pitch,
      }
    })
    // Every team in the deal has a side, even one whose only part is FAAB left off the card, so the picture and the
    // deal the link opens name the same teams.
    .filter((s): s is CardSide => !!s && (s.players.length > 0 || s.faab > 0 || deal.moves.some((m) => m.from === s.rosterId) || deal.faab.some((x) => (x.from === s.rosterId || x.to === s.rosterId) && x.dollars > 0)))

  const stats = blocks.filter((b) => on.get(b.key) && (opts.faab || b.key !== 'faab')).flatMap((b) => b.stats)
  const mine = pitch != null ? sideOf(read, pitch) : null
  const note = cleanNote(opts.note)
  return {
    v: 1,
    kind: pitch != null ? 'pitch' : 'league',
    league: ctx.league,
    leagueId: ctx.leagueId,
    season: ctx.season,
    week: ctx.week,
    provider: ctx.provider,
    to: pitch != null ? name(pitch) : null,
    from: opts.sender ? name(ctx.me) : null,
    sides,
    stats,
    strip: mine && on.get('weeks') ? mine.perWeek.map((w) => ({ week: w.week, delta: round(w.delta, 1) })) : null,
    net: mine && on.get('weeks') ? round2(mine.lineup) : null,
    note: note || null,
    // Always the whole deal, whatever the card shows: the link must open the trade that was offered.
    deal: {
      moves: deal.moves.map((m) => [m.player, m.from, m.to]),
      faab: deal.faab.filter((x) => x.dollars > 0).map((x) => [x.from, x.to, x.dollars]),
    },
  }
}

/** The image's file name: the recipient, or the league, never the sender. */
export const cardFileName = (card: TradeCard, format: 'square' | 'og' | 'story') => {
  const who = (card.to ?? card.league).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'trade'
  return `trade-${who}-wk${card.week}${format === 'square' ? '' : `-${format}`}.png`
}

// ---- Where a starting slot gets better ----

/** A side's starting slot that improves most in the first week, as the card prints it: "RB2 7.0 → 8.5", a repeated name numbered. */
export const cardFill = (input: Pick<TradeSearchInput, 'slots' | 'players' | 'horizon' | 'floor' | 'capacity' | 'pts'>, roster: string[], sends: string[], receives: string[]): ShareFacts['fill'] => {
  const { slots, players, horizon, floor, capacity, pts } = input
  if (!horizon.length || !receives.length) return null
  const fill = slotFill(makeLineupEval(slots, players, horizon[0].pts, floor), roster, sends, receives, capacity, pts)
  if (!fill) return null
  const { name } = slots[fill.index]
  const nth = slots.slice(0, fill.index + 1).filter((s) => s.name === name).length
  return { slot: slots.filter((s) => s.name === name).length > 1 ? `${name}${nth}` : name, before: round(fill.before, 1), after: round(fill.after, 1) }
}

/** Everything a card can say of a deal to one recipient, but how it moves their playoff odds, which each side simulates its own way. */
export const shareFacts = (
  { data, analysis }: { data: Pick<LeagueData, 'players' | 'horizon'>; analysis: Analysis },
  a: { deal: Deal; read: DealRead; to: number | null; me: number | null; accept: Record<number, { perceivedAsk: number | null }>; leverage: Leverage | null | undefined },
): ShareFacts => {
  const side = a.to == null ? null : sideOf(a.read, a.to)
  const roster = a.to == null ? [] : (analysis.teamById[a.to]?.players ?? [])
  const ask = a.to == null ? null : a.accept[a.to]?.perceivedAsk
  const form: ShareFacts['form'] = {}
  for (const [id, f] of Object.entries(analysis.form)) form[id] = { kind: f.kind, name: f.name, text: formText(f) }
  return {
    deal: a.deal,
    read: a.read,
    leverage: a.leverage && { playoffs: a.leverage.partner.playoffs, title: a.leverage.partner.title, after: a.leverage.after.partner.playoffs },
    mine: a.me != null && a.deal.teams.includes(a.me),
    fill: side
      ? cardFill({ slots: analysis.slots, players: data.players, horizon: data.horizon, floor: analysis.horizonReplacement, capacity: analysis.capacity, pts: analysis.horizon.perWeek }, roster, side.sends, side.receives)
      : null,
    // The trade card's "They get, to experts", so the two never give two figures for one deal.
    consensus: ask == null ? null : -ask,
    form,
  }
}

/** The league a card is from, and who is sending it. */
export const shareContext = (data: LeagueData, analysis: Analysis, me: number): ShareContext => ({
  league: data.league.name || 'Fantasy league',
  leagueId: data.league.league_id,
  season: String(data.league.season),
  week: Math.max(1, Math.min(30, data.horizon[0]?.week ?? Number(data.state.week) ?? 1)),
  provider: data.provider ?? 'sleeper',
  me,
  teams: Object.fromEntries(analysis.teams.map((t) => [t.rosterId, { name: t.name, avatar: t.avatar ?? null }])),
  players: data.players,
  ppw: analysis.horizon.perWeek,
})

// ---- The deal in a link ----

/** A deal as a link carries it: `from.to.player` for each move and `from.to.$dollars` for each payment, comma-joined. */
export const encodeDeal = (d: { moves: [string, number, number][]; faab: [number, number, number][] }) =>
  [...d.moves.map(([p, f, t]) => `${f}.${t}.${p}`), ...d.faab.map(([f, t, dollars]) => `${f}.${t}.$${dollars}`)].join(',')

/** The deal a shared link opens, without the players who have moved since, and what to say about it. No deal, and it can't be opened. */
export const openShared = (text: string, analysis: Pick<Analysis, 'teamById'>): { deal: Deal | null; note: string | null } => {
  const none = (note: string) => ({ deal: null, note })
  const deal = parseTrade(text)
  if (!deal) return none('That trade link is incomplete, so it can’t open. Ask whoever sent it for a new one.')
  if (deal.teams.some((t) => !analysis.teamById[t])) return none('A team in that trade has left the league, so it can’t open. Ask whoever sent it for a new one.')
  const moves = deal.moves.filter((m) => analysis.teamById[m.from]?.players.includes(m.player))
  const moved = deal.moves.length - moves.length
  const live: Deal = { ...deal, moves }
  if (!dealActive(live)) return none('Everyone in that trade has moved since it was shared, so there is nothing left to open.')
  return { deal: live, note: moved ? `${moved === 1 ? 'One player' : `${moved} players`} in that trade moved since it was shared, so ${moved === 1 ? 'he is' : 'they are'} left out.` : null }
}

/**
 * What a link stores: the card's words and numbers as printed, and the deal for the app. Pictures stay behind; roster
 * and player ids go only as far as the deal the link opens already carries them, so the worker can check that the
 * deal is the one pictured. The title and description are not sent: the worker writes them from these fields.
 */
export const linkMeta = (card: TradeCard) => ({
    kind: card.kind,
    league: card.league.slice(0, 80),
    leagueId: card.leagueId,
    season: card.season,
    week: card.week,
    provider: card.provider,
    to: card.to?.slice(0, 60) ?? null,
    from: card.from?.slice(0, 60) ?? null,
    note: card.note,
    sides: card.sides.map((s) => ({
      rosterId: s.rosterId,
      head: s.head.slice(0, 80),
      focus: s.focus,
      faab: s.faab,
      players: s.players.map((p) => ({ id: p.id, name: p.name.slice(0, 60), pos: p.pos, team: p.team, ppw: p.ppw, tag: p.tag, from: p.from?.slice(0, 60) ?? null })),
    })),
    stats: card.stats.map((s) => ({ label: s.label.slice(0, 60), value: s.value, unit: s.unit, sub: s.sub?.slice(0, 90) ?? null, tone: s.tone })),
    strip: card.strip,
    net: card.strip ? (card.net ?? null) : null,
    trade: encodeDeal(card.deal),
})

/** Why a card cannot become a link, in words for the sender, or null when it can. The worker holds the same limits. */
export const linkProblem = (card: TradeCard): string | null => {
  const parts = card.deal.moves.length + card.deal.faab.length
  if (parts > MAX_DEAL_PARTS) return `This trade moves ${parts} players and payments, more than the ${MAX_DEAL_PARTS} a link can carry. Copy or download the image instead.`
  if (!parseTrade(encodeDeal(card.deal)) || JSON.stringify(linkMeta(card)).length > MAX_TRADE_META) return 'This trade can’t be put in a link. Copy or download the image instead.'
  return null
}

// ---- Shorter ways to say a name ----
//
// The card is read as a chat thumbnail, so its type never shrinks past a floor; a name too long for its place says
// less instead, in steps that keep it recognisable. These give the steps, longest first; the card takes the first that
// fits. All are cut by whole characters as a reader sees them (an emoji, an accented letter), never mid-character.

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

/** The characters of a string as a reader counts them: "👨‍👩‍👧" is one, "é" written as e and an accent is one. */
const split = new Map<string, string[]>()
export const graphemes = (s: string): string[] => {
  let g = split.get(s)
  if (!g) {
    g = segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : Array.from(s)
    // The card asks for the same few names thousands of times as it tries layouts; kept, within reason.
    if (split.size > 2000) split.clear()
    split.set(s, g)
  }
  return g
}

/** Words that end a phrase badly when it is cut just after them ("Team Name Of…"). */
const TRAILING = /([\s,.:;·\-–—&+]+|\s+(of|the|and|a|an|to|in|on|for|de|la|el|von|van)\b)+$/i

/**
 * A team name, from the whole of it to the least that still says who: the name; without a leading "The"; its first
 * words with an ellipsis; its initials (two words or more); its first word. "The Mahomes Alone Crew" gives "Mahomes
 * Alone Crew", "Mahomes Alone…", "MAC", "Mahomes…".
 */
const variants = new Map<string, string[]>()
export const nameVariants = (raw: string): string[] => {
  const hit = variants.get(raw)
  if (hit) return hit
  const s = raw.trim().replace(/\s+/g, ' ')
  const out: string[] = []
  const add = (v: string) => {
    const t = v.trim()
    if (t && t !== '…' && !out.includes(t)) out.push(t)
  }
  add(s)
  const bare = s.replace(/^the\s+/i, '') || s
  add(bare)
  const words = bare.split(' ')
  for (let k = words.length - 1; k >= 2; k--) add(`${words.slice(0, k).join(' ').replace(TRAILING, '')}…`)
  if (words.length >= 2) {
    const initials = words.map((w) => graphemes(w.replace(/^[^\p{L}\p{N}\p{Extended_Pictographic}]+/u, ''))[0] ?? '').join('').toUpperCase()
    if (graphemes(initials).length >= 2) add(initials)
  }
  if (words.length >= 2) add(`${words[0].replace(TRAILING, '')}…`)
  if (variants.size > 500) variants.clear()
  variants.set(raw, out)
  return out
}

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i

/**
 * A player's name, longest first: "Amon-Ra St. Brown", "A. St. Brown", "St. Brown". A suffix stays with the
 * initialled form ("D. Samuel Sr.") and goes from the surname alone ("Samuel").
 */
export const playerNameVariants = (raw: string): string[] => {
  const s = raw.trim().replace(/\s+/g, ' ')
  const parts = s.split(' ')
  if (parts.length < 2) return [s]
  const [first, ...rest] = parts
  // "A.J." is already as short as a first name gets.
  const initial = /\./.test(first) ? first : `${graphemes(first)[0]}.`
  const core = rest.length > 1 && SUFFIX.test(rest[rest.length - 1]) ? rest.slice(0, -1) : rest
  return [...new Set([s, `${initial} ${rest.join(' ')}`, core.join(' ')])]
}

/**
 * A figure's note, longest first, by dropping its last part: "was 48%, now 60%; title odds +3.0%" gives "was 48%, now
 * 60%"; "St. Brown: scored 4.2, projected 14.0" gives "St. Brown"; "better 9 of 11 weeks" gives "better 9 of 11 wks".
 */
export const subVariants = (raw: string): string[] => {
  const out: string[] = []
  const add = (v: string) => {
    const t = v.trim()
    if (t && !out.includes(t)) out.push(t)
  }
  const short = (v: string) => v.replace(/\bweeks\b/g, 'wks')
  // A part of a single word ("lineup") says little alone, so it is the first to go.
  // A league note leads with what it is about ("lineup, better in…"), which goes first.
  const sep = raw.startsWith('lineup, ') ? ', ' : '; '
  const parts = raw.split(sep)
  const full = parts.filter((x) => x.includes(' ') || parts.length === 1)
  add(raw)
  add(short(raw))
  for (const ps of [full, parts]) {
    for (let k = ps.length; k >= 1; k--) {
      const v = ps.slice(0, k).join(sep)
      add(v)
      add(short(v))
    }
  }
  const clauses = (full[0] ?? parts[0]).split(': ')
  for (let k = clauses.length - 1; k >= 1; k--) add(clauses.slice(0, k).join(': '))
  return out
}
